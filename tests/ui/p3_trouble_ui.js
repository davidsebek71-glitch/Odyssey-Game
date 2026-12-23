// Launch set P3 browser test: a student writes and submits the founding trouble on the island,
// the teacher returns it and then approves it in the same queue as everything else,
// and a second student sees it at the top of the island.
const ENV = require('../lib/env');
const { chromium } = require('playwright');
const SC = ENV.SHOTS + '/p3_trouble_shots';
require('fs').mkdirSync(SC, { recursive: true });
const B = ENV.BASE;
const call = async (t, m, p, b) => (await fetch(B + '/api' + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, body: b ? JSON.stringify(b) : undefined })).json();
const login = async (k, e) => (await call(null, 'POST', `/auth/${k}/login`, { email: e, password: ENV.PASSWORD })).token;
const results = []; const check = (ok, m) => { results.push((ok ? '✓ ' : '✗ ') + m); };
const MAP = 'data:image/png;base64,' + require('fs').readFileSync(ENV.REPO + '/public/images/classical/Psyche/palace_bg.png').toString('base64');
const TEXT = 'The great bronze bell that kept the sea monsters asleep has been stolen from the cliff temple.';

(async () => {
  const T = await login('teacher', 'teacher@test.local'), A = await login('student', 'stuA@test.local'), Bt = await login('student', 'stuB@test.local');
  await call(T, 'POST', '/teacher/island/reset-test', { confirm_period: 'Test' });
  await call(T, 'POST', '/teacher/home', { class_period: 'Test', island_home: true });
  await call(A, 'POST', '/student/upload-map', { map_image: MAP });
  const idA = (await call(A, 'GET', '/island/me')).student.student_id;

  const br = await chromium.launch();
  async function open(tok, type, url, viewport = { width: 1280, height: 900 }) {
    const ctx = await br.newContext({ viewport }); const p = await ctx.newPage(); p.setDefaultTimeout(15000);
    p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') p.errs.push(m.text()); });
    p.on('dialog', d => d.accept());
    await p.goto(B + '/index.html'); await p.evaluate(([t, ty]) => { localStorage.setItem('token', t); localStorage.setItem('userType', ty);
      if (ty === 'teacher') localStorage.setItem('user', JSON.stringify({ name: 'Test Teacher', type: 'teacher' })); }, [tok, type]);   // teacher.html greets the teacher by name
    await p.goto(B + url); return p;
  }
  const queueCard = p => p.locator('.trouble-card[data-student="Student A"]');

  // ── Student A writes it on the island
  const a = await open(A, 'student', '/island.html');
  await a.waitForSelector('#trouble-text');
  check(/Write your founding trouble/.test(await a.textContent('#next-step')), `next step: "${(await a.textContent('#next-step')).trim()}"`);
  check((await a.textContent('#trouble-status')) === 'Not written yet' && await a.isDisabled('#trouble-submit'), 'the box starts empty and Submit is off');
  await a.fill('#trouble-text', 'The bell is gone.');
  check(/4 words · At least 8 words/.test(await a.textContent('#trouble-count')) && await a.isDisabled('#trouble-submit'), `too short: "${await a.textContent('#trouble-count')}"`);
  await a.fill('#trouble-text', TEXT);
  check(/17 words · ready to submit/.test(await a.textContent('#trouble-count')) && await a.isEnabled('#trouble-submit'), `long enough: "${await a.textContent('#trouble-count')}"`);
  await a.waitForFunction(() => document.getElementById('trouble-msg').textContent === 'Saved');
  check((await call(A, 'GET', '/island/trouble')).trouble.body === TEXT, 'typing is saved by itself');
  await a.screenshot({ path: `${SC}/1-writing.png` });
  await a.click('#trouble-submit'); await a.waitForSelector('#trouble-waiting');
  check((await a.textContent('#trouble-status')) === 'Waiting for approval', 'after Submit the box shows it is waiting');
  await a.waitForFunction(() => !/founding trouble/i.test(document.getElementById('next-step').textContent));
  check(true, `the next step moves on: "${(await a.textContent('#next-step')).trim()}"`);

  // ── Opening a piece hides the box; going back shows it again
  await a.getByRole('button', { name: 'Start' }).first().click(); await a.waitForSelector('#f-title');
  check(!(await a.isVisible('#trouble')), 'the box is out of the way while a piece is open');
  await a.click('#back-btn'); await a.waitForSelector('#trouble-waiting');
  check(await a.isVisible('#trouble'), 'and back when the piece is closed');

  // ── Teacher dashboard: the old Pending Approvals box points to Island Approvals
  const t = await open(T, 'teacher', '/teacher.html');
  // (since December 19 the old Pending Approvals box is behind "Last year's panels"; the count is at the top of the dashboard)
  await t.locator('#th-count-troubles').waitFor({ state: 'visible' });
  await t.waitForFunction(() => /waiting in Island Approvals/.test((document.getElementById('island-pending') || {}).textContent || ''));
  check(/^Founding troubles1$/.test(await t.textContent('#th-count-troubles')) && /1 founding trouble waiting in Island Approvals/.test(await t.textContent('#island-pending')) && !(await t.isVisible('#island-pending')), `teacher dashboard: the count at the top says 1 founding trouble; the old box's line is tucked away`);
  check(await t.isVisible('#island-pending-badge') && (await t.textContent('#island-pending-badge')) === '1', 'and the Island Approvals card shows a count of 1');
  await t.screenshot({ path: `${SC}/2a-teacher-dashboard.png` });
  await t.click('#island-pending-badge'); await t.waitForURL('**/island_review.html');

  // ── Teacher: same queue; return with a note
  await queueCard(t).waitFor();
  check((await queueCard(t).textContent()).includes(TEXT) && /Founding trouble · 17 words/.test(await queueCard(t).textContent()), 'the teacher sees it in the approval queue');
  await queueCard(t).getByRole('button', { name: /Return with note/ }).click();
  check(/Write a note/.test(await queueCard(t).locator('.msg').textContent()), 'returning without a note asks for one');
  await queueCard(t).locator('textarea').fill('Who stole it?');
  await queueCard(t).getByRole('button', { name: /Return with note/ }).click();
  await t.waitForFunction(() => /Returned to the student/.test(document.querySelector('.trouble-card').textContent));
  check(true, 'teacher returns it');
  await t.screenshot({ path: `${SC}/2-teacher-queue.png` });

  // ── Student A sees the note, revises, resubmits
  // No reload: the island checks for news by itself
  await a.waitForSelector('#trouble-note', { timeout: 40000 });
  check(/returned your founding trouble with a note/.test(await a.textContent('#island-news')), `without a reload the student is told: "${(await a.textContent('#island-news li')).trim()}"`);
  check(/Who stole it\?/.test(await a.textContent('#trouble-note')) && /returned your founding trouble/.test(await a.textContent('#next-step')), 'the student sees the note and the next step says to revise');
  await a.fill('#trouble-text', TEXT + ' A jealous sea nymph took it.');
  await a.click('#trouble-submit'); await a.waitForSelector('#trouble-waiting');

  // ── Teacher approves
  await t.reload(); await queueCard(t).waitFor();
  await queueCard(t).getByRole('button', { name: /Approve/ }).click();
  await t.waitForFunction(() => /✓ Approved/.test(document.querySelector('.trouble-card').textContent));
  check(true, 'teacher approves the revision');

  // ── Student A: approved, with Revise
  await a.waitForSelector('#trouble-approved', { timeout: 40000 });
  check(/approved your founding trouble/.test(await a.textContent('#island-news')), 'the approval also shows without a reload');
  await a.locator('#island-news button').click();
  check(!(await a.isVisible('#island-news')), 'the news box can be dismissed');
  check((await a.textContent('#trouble-status')) === 'Approved' && await a.isVisible('#trouble-revise'), 'the author sees it approved, with a Revise button');
  await a.screenshot({ path: `${SC}/3-approved.png` });

  // ── A second account sees it at the top of A's island
  const b = await open(Bt, 'student', `/island.html?student=${idA}`);
  await b.waitForSelector('#trouble-approved');
  check((await b.textContent('#trouble')).includes('A jealous sea nymph took it.') && /The trouble on this island/.test(await b.textContent('#trouble')), 'a crewmate sees the approved trouble at the top of the island');
  check((await b.locator('#trouble-text, #trouble-revise').count()) === 0, 'and cannot edit it');
  const box = await b.locator('#trouble').boundingBox(), map = await b.locator('#map-area').boundingBox();
  check(box && map && box.y < map.y, 'it sits above the map');
  await b.screenshot({ path: `${SC}/4-visitor.png` });

  // ── Revise: the old wording stays up
  await a.click('#trouble-revise'); await a.waitForSelector('#trouble-text');
  await a.fill('#trouble-text', 'The bronze bell that kept the sea monsters asleep now rings by itself each night, and nobody knows why.');
  await a.waitForSelector('#trouble-still');
  check(/Visitors still see the approved wording/.test(await a.textContent('#trouble-still')), 'while revising, the author is told visitors still see the approved wording');
  await a.waitForFunction(() => document.getElementById('trouble-msg').textContent === 'Saved');
  await b.reload(); await b.waitForSelector('#trouble-approved');
  check((await b.textContent('#trouble-approved')).includes('A jealous sea nymph took it.'), 'the visitor still sees the approved wording');

  // ── Phone width
  const m = await open(A, 'student', '/island.html', { width: 390, height: 800 });
  await m.waitForSelector('#trouble-text');
  check(!(await m.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)), 'phone width (390px): no sideways scrolling');
  await m.screenshot({ path: `${SC}/5-phone.png`, fullPage: true });

  for (const [n, p] of [['A', a], ['teacher', t], ['B', b], ['phone', m]]) check(!p.errs.length, `${n} page errors: ${p.errs.length ? p.errs.join(' | ') : 'none'}`);
  console.log(results.join('\n'));
  await br.close();
})().catch(e => { console.log(results.join('\n')); console.error('FAIL', e.message.split('\n')[0]); process.exit(1); });
