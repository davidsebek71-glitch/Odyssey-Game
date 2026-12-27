// Launch set P7 browser test: a student founds a settlement on the island (a name, a reason,
// a spot on the map, 40 points), a crewmate and the world map show its name at once, the teacher
// removes a name from the Toolbox and the student chooses another, and it grows into a town by
// itself when the steps are met.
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
  // P8: the map and the founding trouble pay 30 points together. Only the Zeus quiz is opened for now,
  // so that no open quiz comes ahead of the settlement on the Next line.
  await call(T, 'POST', '/teacher/quizzes/open', { class_period: 'Test', open: true, quiz_key: 'zeus' });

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
  await pass(A, 'zeus');
  await a.evaluate(() => pulse());
  await a.waitForSelector('#settlement-start');
  check(/You earned 10 points/.test(await text(a, '#island-news')) && /You can found your settlement/.test(await text(a, '#next-step')) && /40 points/.test(await text(a, '#my-points')), 'at 40 points the button appears, and the Next line says to found it');

  // ── The form: a name, a reason, a place
  await a.click('#settlement-start'); await a.waitForSelector('#settlement-name');
  await a.click('#settlement-go');
  check(/name from the myths/i.test(await text(a, '#settlement-msg')), 'with nothing typed it asks for a name');
  await a.fill('#settlement-name', 'Skibidi Island'); await a.fill('#settlement-reason', 'Because');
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
  check((await a.inputValue('#settlement-name')) === 'Skibidi Island' && /walls of Troy/.test(await a.inputValue('#settlement-reason')), 'what was typed is still in the form while placing');
  await a.screenshot({ path: `${SC}/2-placing.png` });
  check(/Found it for 40 points/.test(await text(a, '#settlement-go')) && /Everyone can see the name/.test(await text(a, '#settlement-help')) && /does not change your grade/.test(await text(a, '#settlement-help')), 'the button says what it costs, and the form says everyone will see the name');
  await a.click('#settlement-go'); await a.waitForSelector('#settlement-edit');
  check((await text(a, '#settlement-title')) === '🏕️ Settlement of Skibidi Island' && (await a.locator('#settlement-status').count()) === 0 && /walls of Troy/.test(await text(a, '#settlement-reason-text')), 'founded: the name and its reason stand at once, with nothing waiting');
  await a.waitForFunction(() => /0 points/.test(document.getElementById('my-points').textContent));
  check(!/found your settlement/i.test(await text(a, '#next-step')) && /published/.test(await a.getAttribute('#settlement-pin', 'class')) && Math.abs((await leftOf()) - (x1 + 1)) < 0.01, 'the 40 points are spent, the Next line moves on, and the marker stays where it was put');
  check((await a.locator('#settlement-steps li[data-done="1"]').count()) === 3 && (await a.locator('#settlement-steps li').count()) === 5 && /by itself/.test(await text(a, '#settlement-auto')) && /To become a town/.test(await text(a, '#settlement-box')),
    'the box now lists the five steps to a town, three of them done, and says it happens by itself');

  // ── Opening a piece hides the box; the marker stays on the map
  await a.getByRole('button', { name: 'Start' }).first().click(); await a.waitForSelector('#f-title');
  check(!(await a.isVisible('#settlement')) && await a.isVisible('#settlement-pin'), 'the box is out of the way while a piece is open; the marker stays');
  await a.click('#back-btn'); await a.waitForSelector('#settlement-title');

  // ── A crewmate and the world map show the name straight away
  const b = await open(Bt, 'student', '/island.html?student=' + idA);
  await b.waitForSelector('#settlement-title');
  check((await text(b, '#settlement-title')) === '🏕️ Settlement of Skibidi Island' && await b.isVisible('#settlement-pin') && (await b.locator('#settlement-edit').count()) === 0, 'a crewmate sees the settlement and its name at once, with nothing to edit');

  // ── The teacher is not asked to approve it, and can remove it from the Toolbox
  const t = await open(T, 'teacher', '/teacher.html');
  await t.locator('.th-period[data-period="Test"]').click();
  await t.waitForSelector('#th-tracker tr.th-student[data-student="Student A"]');
  const rowA = t.locator('#th-tracker tr.th-student[data-student="Student A"]');
  check((await t.locator('.th-wait').count()) === 0 && (await t.locator('#th-count-names').count()) === 0 && await t.isVisible('#th-nothing'), 'nothing is waiting on the teacher: names are not approved one by one');
  check(/^40\s*\(0 to spend\)/.test(await text(t, '#th-tracker tr.th-student[data-student="Student A"] td[data-col="points"]')) && /🏕️\s*3 of 5/.test(await rowA.locator('td[data-col="town"]').textContent()),
    'the tracker shows 40 points earned (0 to spend) and a settlement at 3 of 5 town steps');
  check(/Settlement of Skibidi Island/.test(await rowA.locator('td[data-col="town"]').getAttribute('title')) && /✓ Settlement founded/.test(await rowA.locator('td[data-col="town"]').getAttribute('title')), 'hovering over the Town cell shows the name and lists the steps');
  await t.click('#th-open-toolbox'); await t.waitForSelector('#th-names .th-name[data-student="Student A"]');
  const nameA = t.locator('#th-names .th-name[data-student="Student A"]');
  check(/Settlement names \(1\)/.test(await text(t, '#th-toolbox')) && /Skibidi Island · Student A/.test(await nameA.textContent()) && /walls of Troy/.test(await nameA.textContent()), 'the Toolbox lists every settlement name with its student and reason');
  await nameA.locator('.th-name-remove').click();
  check(/from the myths/.test(await nameA.locator('.th-name-note').inputValue()), 'Remove opens a note with a ready-made sentence that can be changed');
  await t.screenshot({ path: `${SC}/4-toolbox-names.png`, fullPage: true });
  await nameA.locator('.th-name-note').fill('That is not from the myths. Try again.');
  await nameA.locator('.th-name-send').click();
  await t.waitForFunction(() => /Removed "Skibidi Island"/.test((document.getElementById('th-name-msg') || {}).textContent || ''));
  check(/Student A · name removed; waiting for a new one/.test(await text(t, '#th-names .th-name[data-student="Student A"]')) && (await t.locator('#th-names .th-name-remove').count()) === 0, 'the name is removed, and the list says a new one is awaited');
  await t.click('#th-open-toolbox');

  // ── The student is told, and chooses another name
  await a.evaluate(() => pulse());
  await a.waitForSelector('#settlement-note');
  check(/removed your settlement's name/.test(await text(a, '#island-news')) && /That is not from the myths\. Try again\./.test(await text(a, '#settlement-note')) && (await text(a, '#settlement-status')) === 'Name removed — see note' && /removed your settlement's name/.test(await text(a, '#next-step')),
    'without reloading, the student sees the teacher\'s note and is told to choose a new name');
  await b.reload(); await b.waitForSelector('#settlement-title');
  check((await text(b, '#settlement-title')) === '🏕️ Settlement' && await b.isVisible('#settlement-unnamed') && !/Skibidi/.test(await text(b, 'body')), 'the crewmate now sees a settlement with no name');
  await a.click('#settlement-edit'); await a.waitForSelector('#settlement-name');
  await a.click('#settlement-go');
  await a.waitForFunction(() => /different name/.test(document.getElementById('settlement-msg').textContent));
  check(true, 'sending the same name again is refused');
  await a.fill('#settlement-name', 'Troy');
  await a.click('#settlement-go'); await a.waitForFunction(() => /Settlement of Troy/.test((document.getElementById('settlement-title') || {}).textContent || ''));
  check((await a.locator('#settlement-note').count()) === 0 && (await a.locator('#settlement-status').count()) === 0 && / 0 points/.test(await text(a, '#my-points')), 'the new name, Troy, stands at once and costs nothing');
  await a.evaluate(() => window.scrollTo(0, 0));
  await a.screenshot({ path: `${SC}/3-founded.png` });
  await b.reload(); await b.waitForSelector('#settlement-title');
  check((await text(b, '#settlement-title')) === '🏕️ Settlement of Troy' && /walls of Troy/.test(await text(b, '#settlement-reason-text')), 'the crewmate now sees "Settlement of Troy" and its reason');
  const w = await open(Bt, 'student', '/world.html');
  await w.waitForSelector('#pantheon-card .god-line[data-student="Student A"] .place');
  check((await text(w, '#pantheon-card .god-line[data-student="Student A"] .place')) === '🏕️ Settlement of Troy' && (await text(w, '#pantheon-card .god-line[data-student="Student B"] .place')) === '', 'the world map shows A\'s settlement beside the gods, and nothing for B');
  await w.screenshot({ path: `${SC}/5-world.png`, fullPage: true });

  // ── It grows into a town by itself
  await call(T, 'POST', '/teacher/quizzes/open', { class_period: 'Test', open: true, week: 1 });
  await call(T, 'POST', '/teacher/quizzes/open', { class_period: 'Test', open: true, week: 2 });
  await call(T, 'POST', '/teacher/quizzes/open', { class_period: 'Test', open: true, week: 3 });
  for (const q of ['hera', 'athena', 'prometheus', 'nine_muses', 'apollo_and_artemis', 'aphrodite', 'hermes', 'poseidon']) await pass(A, q);
  for (const k of ['zeus', 'hera', 'athena', 'prometheus', 'aphrodite', 'hermes']) await call(T, 'POST', '/teacher/gods/frames', { frame_key: k, done: true, student_id: idA });
  await a.evaluate(() => pulse());
  await a.waitForFunction(() => /Town of Troy/.test((document.getElementById('settlement-title') || {}).textContent || ''));
  check(/grown into a town/.test(await text(a, '#island-news')) && (await text(a, '#settlement-title')) === '🏘️ Town of Troy' && await a.isVisible('#settlement-grown') && (await a.locator('#settlement-steps').count()) === 0 && /80 points/.test(await text(a, '#my-points')),
    'with 9 quizzes and 6 gods the student is told the settlement has grown into a town; it cost nothing');
  check((await text(a, '#settlement-pin')) === '🏘️', 'the marker on the map becomes a town');
  await a.evaluate(() => window.scrollTo(0, 0));
  await a.screenshot({ path: `${SC}/6-town.png` });
  await t.evaluate(() => window.teacherHomeCheck());
  await t.waitForFunction(() => /Town/.test((document.querySelector('#th-tracker tr.th-student[data-student="Student A"] td[data-col="town"]') || {}).textContent || ''));
  check((await text(t, '#th-tracker tr.th-student[data-student="Student A"] td[data-col="town"]')) === '🏘️ Town' && /^120\s*\(80 to spend\)/.test(await text(t, '#th-tracker tr.th-student[data-student="Student A"] td[data-col="points"]')), 'the tracker shows a town and 120 points earned');

  // ── The teacher gives a town by hand, and takes it back
  await t.click('#th-open-toolbox'); await t.waitForSelector('#th-grant-student');
  check(/Troy · Student A/.test(await text(t, '#th-names .th-name[data-student="Student A"]')), 'the Toolbox list now shows Troy');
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

  // ── Renaming later, and typing is not interrupted by the page's own checks
  await a.click('#settlement-edit'); await a.waitForSelector('#settlement-name');
  await a.fill('#settlement-name', 'Sparta');
  await a.evaluate(() => pulse());
  check((await a.inputValue('#settlement-name')) === 'Sparta', 'the page checking for news does not wipe what is being typed');
  await a.click('#settlement-go'); await a.waitForFunction(() => /Town of Sparta/.test((document.getElementById('settlement-title') || {}).textContent || ''));
  check((await text(a, '#settlement-title')) === '🏘️ Town of Sparta' && (await a.locator('#settlement-waiting').count()) === 0, 'a rename shows at once');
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
