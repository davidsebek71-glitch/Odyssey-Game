// Launch set P7 browser test: a student founds a settlement on the island (a name, a reason,
// a spot on the map, 40 points), the teacher approves the name from the dashboard, a crewmate
// and the world map show it, and it grows into a town by itself when the steps are met.
const ENV = require('../lib/env');
const { chromium } = require('playwright');
const { loadQuizContent } = require(ENV.REPO + '/routes/quizzes');
const SC = ENV.SHOTS + '/p7_settlement_shots';
require('fs').mkdirSync(SC, { recursive: true });
const B = ENV.BASE;
const call = async (t, m, p, b) => (await fetch(B + '/api' + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, body: b ? JSON.stringify(b) : undefined })).json();
const login = async (k, e) => (await call(null, 'POST', `/auth/${k}/login`, { email: e, password: ENV.PASSWORD })).token;
const results = []; const check = (ok, m) => { results.push((ok ? '✓ ' : '✗ ') + m); };
const MAP = 'data:image/png;base64,' + require('fs').readFileSync(ENV.REPO + '/public/images/classical/Psyche/palace_bg.png').toString('base64');
const key = {}; loadQuizContent(ENV.REPO + '/content/quizzes.json').quizzes.forEach(q => q.questions.forEach(x => { key[x.id] = x; }));
const pass = async (tok, quizKey) => {
  const s = await call(tok, 'POST', `/quizzes/${quizKey}/start`);
  const answers = {}; s.attempt.questions.forEach(q => { answers[q.id] = key[q.id].correct_idx.slice(); });
  return call(tok, 'POST', `/quizzes/attempts/${s.attempt.attempt_id}/submit`, { answers });
};
const text = async (p, sel) => ((await p.textContent(sel)) || '').replace(/\s+/g, ' ').trim();

(async () => {
  const T = await login('teacher', 'teacher@test.local'), A = await login('student', 'stuA@test.local'), Bt = await login('student', 'stuB@test.local');
  await call(T, 'POST', '/teacher/island/reset-test', { confirm_period: 'Test' });
  await call(T, 'POST', '/teacher/home', { class_period: 'Test', island_home: true });
  await call(A, 'POST', '/student/upload-map', { map_image: MAP });
  await call(Bt, 'POST', '/student/upload-map', { map_image: MAP });
  const idA = (await call(A, 'GET', '/island/me')).student.student_id;
  await call(A, 'PUT', '/island/trouble', { body: 'The great bronze bell that kept the sea monsters asleep has been stolen from the cliff temple.' });
  await call(A, 'POST', '/island/trouble/submit');
  await call(T, 'POST', `/teacher/island/troubles/${idA}/review`, { action: 'approve' });
  await call(T, 'POST', '/teacher/quizzes/open', { class_period: 'Test', open: true, week: 1 });
  for (const q of ['zeus', 'hera', 'athena']) await pass(A, q);

  const br = await chromium.launch();
  const pages = [];
  async function open(tok, type, url, viewport = { width: 1280, height: 950 }) {
    const ctx = await br.newContext({ viewport }); const p = await ctx.newPage(); p.setDefaultTimeout(15000);
    p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') p.errs.push(m.text()); });
    p.on('dialog', d => d.accept());
    await p.goto(B + '/index.html'); await p.evaluate(([t, ty]) => { localStorage.setItem('token', t); localStorage.setItem('userType', ty);
      if (ty === 'teacher') localStorage.setItem('user', JSON.stringify({ name: 'Test Teacher', type: 'teacher' })); }, [tok, type]);
    await p.goto(B + url); pages.push([url, p]); return p;
  }
  const step = (p, k) => p.locator(`#settlement-steps li[data-step="${k}"]`);

  // ── Not enough points yet: the box says what is missing
  const a = await open(A, 'student', '/island.html');
  await a.waitForSelector('#settlement-box');
  check((await text(a, '#settlement-title')) === 'Your settlement' && (await step(a, 'map').getAttribute('data-done')) === '1' && (await step(a, 'trouble').getAttribute('data-done')) === '1' && (await step(a, 'price').getAttribute('data-done')) === '0'
    && /40 points to spend \(has 30\)/.test(await step(a, 'price').textContent()), 'with 30 points the box shows the map and the trouble done and "40 points to spend (has 30)"');
  check(await a.isVisible('#settlement-wait') && (await a.locator('#settlement-start').count()) === 0 && (await a.locator('#settlement-pin').count()) === 0, 'there is no button to found it yet and nothing on the map');
  await a.screenshot({ path: `${SC}/1-not-yet.png` });

  // ── The fourth quiz brings the points; the page catches up by itself
  await pass(A, 'prometheus');
  await a.evaluate(() => pulse());
  await a.waitForSelector('#settlement-start');
  check(/You earned 10 points/.test(await text(a, '#island-news')) && /You can found your settlement/.test(await text(a, '#next-step')) && /40 points/.test(await text(a, '#my-points')), 'at 40 points the button appears, and the Next line says to found it');

  // ── The form: a name, a reason, a place
  await a.click('#settlement-start'); await a.waitForSelector('#settlement-name');
  await a.click('#settlement-go');
  check(/name from the myths/i.test(await text(a, '#settlement-msg')), 'with nothing typed it asks for a name');
  await a.fill('#settlement-name', 'Troy'); await a.fill('#settlement-reason', 'Because');
  await a.click('#settlement-go');
  check(/at least 3 words/.test(await text(a, '#settlement-msg')), 'a one-word reason is not enough');
  await a.fill('#settlement-reason', 'My islanders build walls as strong as the walls of Troy.');
  await a.click('#settlement-go');
  check(/Choose the place on your map/.test(await text(a, '#settlement-msg')) && /Not placed yet/.test(await text(a, '#settlement-where')), 'it must be placed on the map before it can be founded');
  await a.click('#settlement-place'); await a.waitForSelector('#settlement-pin');
  check(/Tap your map where your settlement stands/.test(await text(a, '#map-hint')) && /left:\s*50%/.test(await a.getAttribute('#settlement-pin', 'style')), 'choosing a place puts a marker in the middle of the map and says to tap');
  const box = await a.locator('.map-wrap').boundingBox();
  await a.mouse.click(box.x + box.width * 0.25, box.y + box.height * 0.6);
  const leftOf = async () => parseFloat(/left:\s*([\d.]+)%/.exec(await a.getAttribute('#settlement-pin', 'style'))[1]);
  const topOf = async () => parseFloat(/top:\s*([\d.]+)%/.exec(await a.getAttribute('#settlement-pin', 'style'))[1]);
  const x1 = await leftOf(), y1 = await topOf();
  check(Math.abs(x1 - 25) < 1.5 && Math.abs(y1 - 60) < 1.5, `tapping the map moves the marker there (${x1}%, ${y1}%)`);
  await a.focus('#settlement-pin'); await a.keyboard.press('ArrowRight'); await a.keyboard.press('ArrowDown');
  check(Math.abs((await leftOf()) - (x1 + 1)) < 0.01 && Math.abs((await topOf()) - (y1 + 1)) < 0.01, 'the arrow keys move it one step at a time');
  check((await a.inputValue('#settlement-name')) === 'Troy' && /walls of Troy/.test(await a.inputValue('#settlement-reason')), 'what was typed is still in the form while placing');
  await a.screenshot({ path: `${SC}/2-placing.png` });
  check(/Found it for 40 points/.test(await text(a, '#settlement-go')), 'the button says what it costs');
  await a.click('#settlement-go'); await a.waitForSelector('#settlement-status');
  check((await text(a, '#settlement-title')) === '🏕️ Settlement of Troy' && (await text(a, '#settlement-status')) === 'Name waiting for approval' && /walls of Troy/.test(await text(a, '#settlement-reason-text')), 'founded: "Settlement of Troy", its reason, and the name waiting for the teacher');
  await a.waitForFunction(() => /0 points/.test(document.getElementById('my-points').textContent));
  check(!/found your settlement/i.test(await text(a, '#next-step')) && /published/.test(await a.getAttribute('#settlement-pin', 'class')) && Math.abs((await leftOf()) - (x1 + 1)) < 0.01, 'the 40 points are spent, the Next line moves on, and the marker stays where it was put');
  check((await a.locator('#settlement-steps li[data-done="1"]').count()) === 3 && (await a.locator('#settlement-steps li').count()) === 5 && /by itself/.test(await text(a, '#settlement-auto')) && /To become a town/.test(await text(a, '#settlement-box')),
    'the box now lists the five steps to a town, three of them done, and says it happens by itself');
  await a.evaluate(() => window.scrollTo(0, 0));
  await a.screenshot({ path: `${SC}/3-founded.png` });

  // ── Opening a piece hides the box; the marker stays on the map
  await a.getByRole('button', { name: 'Start' }).first().click(); await a.waitForSelector('#f-title');
  check(!(await a.isVisible('#settlement')) && await a.isVisible('#settlement-pin'), 'the box is out of the way while a piece is open; the marker stays');
  await a.click('#back-btn'); await a.waitForSelector('#settlement-title');

  // ── A crewmate sees a settlement with no name yet
  const b = await open(Bt, 'student', '/island.html?student=' + idA);
  await b.waitForSelector('#settlement-title');
  check((await text(b, '#settlement-title')) === '🏕️ Settlement' && await b.isVisible('#settlement-unnamed') && await b.isVisible('#settlement-pin') && !/Troy/.test(await text(b, 'body')), 'a crewmate sees a settlement on the map, but not its name before the teacher approves it');

  // ── The teacher approves the name from the dashboard
  const t = await open(T, 'teacher', '/teacher.html');
  await t.locator('.th-period[data-period="Test"]').click();
  await t.waitForSelector('.th-wait[data-kind="name"]');
  check(/^Settlement names\s*1$/.test(await text(t, '#th-count-names')) && /Student A · Settlement name: Troy/.test(await text(t, '.th-wait[data-kind="name"]')), 'the dashboard lists the name under "Waiting on you"');
  await t.locator('.th-wait[data-kind="name"] .th-read').click();
  check(/walls of Troy/.test(await text(t, '.th-wait[data-kind="name"] .th-text')), 'Read shows the name and its reason');
  const rowA = t.locator('#th-tracker tr.th-student[data-student="Student A"]');
  check(/^40\s*\(0 to spend\)/.test(await text(t, '#th-tracker tr.th-student[data-student="Student A"] td[data-col="points"]')) && /🏕️\s*3 of 5/.test(await rowA.locator('td[data-col="town"]').textContent()),
    'the tracker shows 40 points earned (0 to spend) and a settlement at 3 of 5 town steps');
  check(/Settlement \(name not approved yet\)/.test(await rowA.locator('td[data-col="town"]').getAttribute('title')) && /✓ Settlement founded/.test(await rowA.locator('td[data-col="town"]').getAttribute('title')), 'hovering over the Town cell lists the steps');
  await t.screenshot({ path: `${SC}/4-dashboard-name.png` });
  await t.locator('.th-wait[data-kind="name"] .th-approve').click();
  await t.waitForFunction(() => /Approved: Student A/.test(document.getElementById('th-flash').textContent));
  check((await t.locator('.th-wait[data-kind="name"]').count()) === 0 && /^Settlement names\s*0$/.test(await text(t, '#th-count-names')), 'Approve clears it from the list');

  await a.evaluate(() => pulse());
  await a.waitForFunction(() => /Name approved/.test((document.getElementById('settlement-status') || {}).textContent || ''));
  check(/approved your settlement's name/.test(await text(a, '#island-news')), 'the student is told the name was approved, without reloading');
  await b.reload(); await b.waitForSelector('#settlement-title');
  check((await text(b, '#settlement-title')) === '🏕️ Settlement of Troy' && /walls of Troy/.test(await text(b, '#settlement-reason-text')) && (await b.locator('#settlement-edit').count()) === 0, 'the crewmate now sees "Settlement of Troy" and its reason, with nothing to edit');
  const w = await open(Bt, 'student', '/world.html');
  await w.waitForSelector('#pantheon-card .god-line[data-student="Student A"] .place');
  check((await text(w, '#pantheon-card .god-line[data-student="Student A"] .place')) === '🏕️ Settlement of Troy' && (await text(w, '#pantheon-card .god-line[data-student="Student B"] .place')) === '', 'the world map shows A\'s settlement beside the gods, and nothing for B');
  await w.screenshot({ path: `${SC}/5-world.png`, fullPage: true });

  // ── It grows into a town by itself
  await call(T, 'POST', '/teacher/quizzes/open', { class_period: 'Test', open: true, week: 2 });
  await call(T, 'POST', '/teacher/quizzes/open', { class_period: 'Test', open: true, week: 3 });
  for (const q of ['nine_muses', 'apollo_and_artemis', 'aphrodite', 'hermes', 'poseidon']) await pass(A, q);
  for (const k of ['zeus', 'hera', 'athena', 'prometheus', 'aphrodite', 'hermes']) await call(T, 'POST', '/teacher/gods/frames', { frame_key: k, done: true, student_id: idA });
  await a.evaluate(() => pulse());
  await a.waitForFunction(() => /Town of Troy/.test((document.getElementById('settlement-title') || {}).textContent || ''));
  check(/grown into a town/.test(await text(a, '#island-news')) && (await text(a, '#settlement-title')) === '🏘️ Town of Troy' && await a.isVisible('#settlement-grown') && (await a.locator('#settlement-steps').count()) === 0 && /50 points/.test(await text(a, '#my-points')),
    'with 9 quizzes and 6 gods the student is told the settlement has grown into a town; it cost nothing');
  check((await text(a, '#settlement-pin')) === '🏘️', 'the marker on the map becomes a town');
  await a.evaluate(() => window.scrollTo(0, 0));
  await a.screenshot({ path: `${SC}/6-town.png` });
  await t.evaluate(() => window.teacherHomeCheck());
  await t.waitForFunction(() => /Town/.test((document.querySelector('#th-tracker tr.th-student[data-student="Student A"] td[data-col="town"]') || {}).textContent || ''));
  check((await text(t, '#th-tracker tr.th-student[data-student="Student A"] td[data-col="town"]')) === '🏘️ Town' && /^90\s*\(50 to spend\)/.test(await text(t, '#th-tracker tr.th-student[data-student="Student A"] td[data-col="points"]')), 'the tracker shows a town and 90 points earned');

  // ── The teacher gives a town by hand, and takes it back
  await t.click('#th-open-toolbox'); await t.waitForSelector('#th-grant-student');
  const idB = (await call(Bt, 'GET', '/island/me')).student.student_id;
  await t.click('#th-grant-go');
  check(/Choose a student/.test(await text(t, '#th-grant-msg')), 'giving a town needs a student chosen');
  await t.selectOption('#th-grant-student', String(idB)); await t.click('#th-grant-go');
  await t.waitForFunction(() => /Student B now has a town/.test(document.getElementById('th-grant-msg').textContent));
  check((await text(t, '#th-tracker tr.th-student[data-student="Student B"] td[data-col="town"]')) === '🏘️ Town (by hand)', 'B is given a town by hand, and the tracker says so');
  await t.screenshot({ path: `${SC}/7-toolbox-grant.png`, fullPage: true });
  await t.selectOption('#th-grant-student', String(idB)); await t.click('#th-grant-undo');
  await t.waitForFunction(() => /Taken back from Student B/.test(document.getElementById('th-grant-msg').textContent));
  check(!/Town/.test(await text(t, '#th-tracker tr.th-student[data-student="Student B"] td[data-col="town"]')), 'and taken back');
  await t.selectOption('#th-grant-student', String(idA)); await t.click('#th-grant-undo');
  await t.waitForFunction(() => /nothing to take back/.test(document.getElementById('th-grant-msg').textContent));
  check((await text(t, '#th-tracker tr.th-student[data-student="Student A"] td[data-col="town"]')) === '🏘️ Town', 'a town a student earned cannot be taken back');

  // ── Renaming later: the new name waits, and typing is not interrupted by the page's own checks
  await a.click('#settlement-edit'); await a.waitForSelector('#settlement-name');
  await a.fill('#settlement-name', 'Sparta');
  await a.evaluate(() => pulse());
  check((await a.inputValue('#settlement-name')) === 'Sparta', 'the page checking for news does not wipe what is being typed');
  await a.click('#settlement-go'); await a.waitForSelector('#settlement-waiting');
  check((await text(a, '#settlement-title')) === '🏘️ Town of Sparta' && /Visitors still see: Troy/.test(await text(a, '#settlement-waiting')), 'a new name waits for the teacher, and visitors keep seeing the approved one');
  await a.click('#settlement-edit'); await a.waitForSelector('#settlement-cancel'); await a.click('#settlement-cancel');
  check((await a.locator('#settlement-name').count()) === 0 && (await text(a, '#settlement-title')) === '🏘️ Town of Sparta', 'Cancel closes the form and changes nothing');

  // ── A phone-sized screen
  const m = await open(A, 'student', '/island.html', { width: 390, height: 800 });
  await m.waitForSelector('#settlement-title');
  check(await m.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'the box fits a phone-sized screen without sideways scrolling');
  await m.screenshot({ path: `${SC}/8-phone.png` });

  // (the refused "take it back" above is a 409 on purpose; the browser logs it as a failed request)
  t.errs = t.errs.filter(e => !/status of 409/.test(e));
  for (const [url, p] of pages) check(p.errs.length === 0, `no page errors on ${url}${p.errs.length ? ': ' + p.errs.join(' | ') : ''}`);
  await br.close();
  await call(T, 'POST', '/teacher/island/reset-test', { confirm_period: 'Test' });
  console.log(results.join('\n'));
  const failed = results.filter(r => r.startsWith('✗')).length;
  console.log(`\n${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(1); });
