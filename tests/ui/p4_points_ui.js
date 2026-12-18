// Launch set P4 browser test: each student sees their own points on their island,
// and the teacher sees every student's points on the All islands tab.
const ENV = require('../lib/env');
const { chromium } = require('playwright');
const SC = ENV.SHOTS + '/p4_points_shots';
require('fs').mkdirSync(SC, { recursive: true });
const B = ENV.BASE;
const call = async (t, m, p, b) => (await fetch(B + '/api' + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, body: b ? JSON.stringify(b) : undefined })).json();
const login = async (k, e) => (await call(null, 'POST', `/auth/${k}/login`, { email: e, password: ENV.PASSWORD })).token;
const results = []; const check = (ok, m) => { results.push((ok ? '✓ ' : '✗ ') + m); };
const MAP = 'data:image/png;base64,' + require('fs').readFileSync(ENV.REPO + '/public/images/classical/Psyche/palace_bg.png').toString('base64');
const words = n => Array.from({ length: n }, (_, i) => 'word' + i).join(' ');

(async () => {
  const T = await login('teacher', 'teacher@test.local'), A = await login('student', 'stuA@test.local'), Bt = await login('student', 'stuB@test.local');
  await call(T, 'POST', '/teacher/island/reset-test', { confirm_period: 'Test' });
  await call(T, 'POST', '/teacher/home', { class_period: 'Test', island_home: true });
  for (const tok of [A, Bt]) await call(tok, 'POST', '/student/upload-map', { map_image: MAP });
  const idA = (await call(A, 'GET', '/island/me')).student.student_id;

  const br = await chromium.launch();
  async function open(tok, type, url, viewport = { width: 1280, height: 900 }) {
    const ctx = await br.newContext({ viewport }); const p = await ctx.newPage(); p.setDefaultTimeout(15000);
    p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') p.errs.push(m.text()); });
    p.on('dialog', d => d.accept());
    await p.goto(B + '/index.html'); await p.evaluate(([t, ty]) => { localStorage.setItem('token', t); localStorage.setItem('userType', ty); }, [tok, type]);
    await p.goto(B + url); return p;
  }

  // A publishes the 25-point sample shrine
  await call(T, 'POST', '/teacher/force-pass-quiz', { student_name: 'Student A', class_period: 'Test', portal_id: 1, score: 9, total_questions: 10 });
  const quest = (await call(A, 'GET', '/island/me')).quests.find(q => q.title.includes('Pandora'));
  const pid = (await call(A, 'POST', '/island/pins', { quest_id: quest.quest_id })).pin.pin_id;
  await fetch(B + `/api/island/pins/${pid}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + A }, body: JSON.stringify({ title: 'Shrine', body: words(85), x_pct: 40, y_pct: 50 }) });
  await fetch(B + `/api/island/pins/${pid}/question`, { method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + A }, body: JSON.stringify({ prompt: 'What stayed in the jar?', options: ['Greed', 'Hope', 'Fire', 'Gold'], correct_index: 1 }) });
  const sub = await call(A, 'POST', `/island/pins/${pid}/submit`);
  check(sub.pin && sub.pin.status === 'submitted', `A submits a piece (${sub.error || 'ok'})`);

  // A's island, open while the piece waits for the teacher
  const a = await open(A, 'student', '/island.html');
  await a.waitForSelector('#my-points');
  check(/⭐ 0 points/.test(await a.textContent('#my-points')), `A starts with: "${await a.textContent('#my-points')}"`);

  // Teacher approves in the queue and is told whose points they are
  const t = await open(T, 'teacher', '/island_review.html');
  await t.getByRole('button', { name: /Approve and publish/ }).first().click();
  await t.waitForFunction(() => /Published/.test(document.getElementById('main').textContent));
  check(/\+25 points to Student A/.test(await t.textContent('#main')), 'the approval says "+25 points to Student A"');

  // No reload: the island checks for news by itself
  await a.waitForFunction(() => /25 points/.test(document.getElementById('my-points').textContent), null, { timeout: 40000 });
  check(/was approved and is now published/.test(await a.textContent('#island-news')) && /You earned 25 points/.test(await a.textContent('#island-news')),
    `without a reload A is told: "${(await a.locator('#island-news li').allTextContents()).join(' / ')}"`);
  check((await a.locator('.map-wrap .pin.published').count()) === 1, 'and the pin on the map turns to published');
  check(/⭐ 25 points/.test(await a.textContent('#my-points')), `A's island now shows: "${await a.textContent('#my-points')}"`);
  await a.screenshot({ path: `${SC}/1-my-points.png` });

  const b = await open(Bt, 'student', '/island.html');
  await b.waitForSelector('#my-points');
  check(/⭐ 0 points/.test(await b.textContent('#my-points')), `crewmate B still shows: "${await b.textContent('#my-points')}"`);
  await b.goto(B + `/island.html?student=${idA}`); await b.waitForSelector('#map-area .map-wrap');
  check(!(await b.isVisible('#my-points')), 'B does not see a points total on A\'s island');

  // Teacher: Points column on All islands
  await t.selectOption('#period', 'Test'); await t.click('#tab-students'); await t.waitForSelector('td.points');
  const rowPts = async name => (await t.locator('tr', { hasText: name }).first().locator('td.points').textContent()).trim();
  check(await rowPts('Student A') === '25' && await rowPts('Student B') === '0', `teacher's table: Student A ${await rowPts('Student A')}, Student B ${await rowPts('Student B')}`);
  await t.screenshot({ path: `${SC}/2-teacher-points.png` });

  const m = await open(A, 'student', '/island.html', { width: 390, height: 800 });
  await m.waitForSelector('#my-points');
  check(!(await m.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)), 'phone width (390px): no sideways scrolling');

  for (const [n, p] of [['A', a], ['B', b], ['teacher', t], ['phone', m]]) check(!p.errs.length, `${n} page errors: ${p.errs.length ? p.errs.join(' | ') : 'none'}`);
  console.log(results.join('\n'));
  await br.close();
})().catch(e => { console.log(results.join('\n')); console.error('FAIL', e.message.split('\n')[0]); process.exit(1); });
