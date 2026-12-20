// Launch set P8, browser test: the Inkblot Poem (site 1) on the student's island, the four
// scores on both of the teacher's approval screens, and the 30 points for the map and
// founding trouble.
const ENV = require('../lib/env');
const { chromium } = require('playwright');
const { loadQuizContent } = require(ENV.REPO + '/routes/quizzes');
const SC = ENV.SHOTS + '/p8_shots';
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
const lines = n => Array.from({ length: n }, (_, i) => `A line of the poem, number ${i + 1}`).join('\n');

(async () => {
  const T = await login('teacher', 'teacher@test.local'), A = await login('student', 'stuA@test.local'), Bt = await login('student', 'stuB@test.local');
  await call(T, 'POST', '/teacher/island/reset-test', { confirm_period: 'Test' });
  await call(T, 'POST', '/teacher/home', { class_period: 'Test', island_home: true });
  // A: a map, a founding trouble waiting, both quizzes passed, the poem started. B: both quizzes passed, the poem submitted.
  await call(A, 'POST', '/student/upload-map', { map_image: MAP });
  await call(A, 'PUT', '/island/trouble', { body: 'A sleeping giant under the mountain steals every boat that leaves my harbor at night.' });
  await call(A, 'POST', '/island/trouble/submit');
  for (const k of ['nine_muses', 'apollo_and_artemis']) await call(T, 'POST', '/teacher/quizzes/open', { class_period: 'Test', open: true, quiz_key: k });
  const pins = {};
  for (const [name, tok] of [['A', A], ['B', Bt]]) {
    await pass(tok, 'nine_muses'); await pass(tok, 'apollo_and_artemis');
    const q = (await call(tok, 'GET', '/island/me')).quests.find(x => x.title === 'The Inkblot Poem');
    const pin = (await call(tok, 'POST', '/island/pins', { quest_id: q.quest_id, x_pct: 30, y_pct: 40 })).pin;
    await call(tok, 'PATCH', `/island/pins/${pin.pin_id}`, { title: `What ${name} Saw in the Ink`, body: lines(16) });
    await call(tok, 'PUT', `/island/pins/${pin.pin_id}/question`, { prompt: 'What woke beneath the ink?', options: ['A giant', 'A goat'], correct_index: 0 });
    await call(tok, 'PATCH', `/island/pins/${pin.pin_id}`, { relic_name: 'The Test Relic', relic_line: 'A thing left behind for readers.' });   // P9: every real quest piece leaves a relic
    pins[name] = pin.pin_id;
  }
  await call(Bt, 'POST', `/island/pins/${pins.B}/submit`);

  const br = await chromium.launch();
  const pages = [];
  async function open(tok, type, url, viewport = { width: 1280, height: 900 }) {
    const ctx = await br.newContext({ viewport }); const p = await ctx.newPage(); p.setDefaultTimeout(15000);
    p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') p.errs.push(m.text()); });
    p.on('dialog', d => d.accept());
    await p.goto(B + '/index.html'); await p.evaluate(([t, ty]) => { localStorage.setItem('token', t); localStorage.setItem('userType', ty);
      if (ty === 'teacher') localStorage.setItem('user', JSON.stringify({ name: 'Test Teacher', type: 'teacher' })); }, [tok, type]);
    await p.goto(B + url); pages.push(p); return p;
  }

  // ── The student's island: the poem among the quests, and what the map and trouble are worth
  const a = await open(A, 'student', '/island.html');
  await a.waitForSelector('.quest');
  const poemCard = a.locator('.quest', { hasText: 'The Inkblot Poem' });
  check((await poemCard.count()) === 1 && /up to 40 points · 16\+ lines/.test(await poemCard.textContent()), 'the Inkblot Poem is among the quests: up to 40 points, 16 lines');
  check((await a.locator('.quest', { hasText: 'SAMPLE' }).count()) > 0, '(the sample quests are on for the automated tests only)');
  check(/worth 30 points together, once your teacher approves this/.test(await a.textContent('#trouble-points')), 'the founding trouble box says the map and the trouble are worth 30 points together');
  await a.screenshot({ path: `${SC}/1-island-quests.png`, fullPage: true });

  const draft = await open(A, 'student', '/island.html?pin=' + pins.A);
  await draft.waitForSelector('#quest-rubric');
  const dir = await draft.textContent('.directions');
  check(/inspired by your inkblot/.test(dir) && /four stanzas of four lines/.test(dir) && /Stanza 3: Action or Conflict/.test(dir) && /Metaphor: 3 points/.test(dir), 'the draft shows the directions: the inkblot, the four stanzas and the poetic elements menu');
  check(/How it is scored \(44 on the rubric, counted as up to 40 points\):/.test(await draft.textContent('#quest-rubric')) && (await draft.locator('#quest-rubric li').count()) === 4 && /Poetic Elements, from the menu, used on purpose: up to 22/.test(await draft.textContent('#quest-rubric')), 'and the four parts it will be scored on (8, 8, 22 and 6)');
  await draft.screenshot({ path: `${SC}/2-poem-draft.png`, fullPage: true });
  await draft.close(); pages.splice(pages.indexOf(draft), 1);
  await call(A, 'POST', `/island/pins/${pins.A}/submit`);

  // ── The teacher dashboard: score and approve from "Waiting on you"
  const t = await open(T, 'teacher', '/teacher.html', { width: 1366, height: 900 });
  await t.waitForSelector('#th-waiting .th-wait');
  const rowA = t.locator('.th-wait[data-kind="piece"][data-student="Student A"]');
  check(/Student A · What A Saw in the Ink/.test(await rowA.textContent()) && /island piece, up to 40 points/.test(await rowA.textContent()) && (await rowA.locator('.th-approve').textContent()) === 'Score and approve', 'the dashboard lists A\'s poem as an island piece worth up to 40 points, with "Score and approve"');
  await rowA.locator('.th-approve').click();
  await t.waitForSelector('.th-scores');
  check((await rowA.locator('.th-score').count()) === 4 && /sounds mythic or epic \(0 to 6\)/.test(await rowA.textContent()) && /^0 of 44, which is 0 of 40 points$/.test(await rowA.locator('.th-score-sum').textContent()), 'the button opens four score boxes with their labels and a running total');
  await rowA.locator('.th-approve-scored').click();
  check(/Give all 4 scores before approving/.test(await t.textContent('#th-flash')) && (await call(A, 'GET', `/island/pins/${pins.A}`)).pin.status === 'submitted', 'with a score missing nothing is approved');
  const boxes = rowA.locator('.th-score');
  for (const [i, v] of [7, 8, 10, 5].entries()) await boxes.nth(i).fill(String(v));
  check(/^30 of 44, which is 27 of 40 points$/.test(await rowA.locator('.th-score-sum').textContent()), 'typing 7, 8, 10 and 5 shows 30 of 44, which is 27 of 40 points');
  await t.screenshot({ path: `${SC}/3-dashboard-scoring.png`, fullPage: false });
  await rowA.locator('.th-approve-scored').click();
  await t.waitForFunction(() => /Approved: Student A/.test((document.getElementById('th-flash') || {}).textContent || ''));
  check(/Approved: Student A, What A Saw in the Ink \(27 points\)\./.test(await t.textContent('#th-flash')) && (await t.locator('.th-wait[data-kind="piece"][data-student="Student A"]').count()) === 0, 'approving says how many points were given, and the piece leaves the list');
  // The founding trouble, approved from the same list: 30 more points
  await t.locator('.th-wait[data-kind="trouble"][data-student="Student A"] .th-approve').click();
  await t.waitForFunction(() => /Founding trouble/.test((document.getElementById('th-flash') || {}).textContent || ''));
  const cellA = col => t.locator(`.th-student[data-student="Student A"] td[data-col="${col}"]`);
  await t.waitForFunction(() => /^77/.test((document.querySelector('.th-student[data-student="Student A"] td[data-col="points"]') || {}).textContent || ''));
  check(/^77/.test(await cellA('points').textContent()), 'the tracker shows 77 points for A: two quizzes, 27 for the poem, 30 for the map and founding trouble');

  // ── Island Approvals: the same four scores on the full review card
  const rv = await open(T, 'teacher', '/island_review.html?period=Test', { width: 1366, height: 1000 });
  await rv.waitForSelector('.rubric');
  const card = rv.locator('.card', { hasText: 'What B Saw in the Ink' });
  check(/Quest: The Inkblot Poem \(up to 40 pts\)/.test(await card.textContent()) && (await card.locator('.rubric-score').count()) === 4 && /This required piece counts for Apollo without a tick\./.test(await card.textContent()), 'Island Approvals shows B\'s poem with four score boxes, and says the required piece counts for Apollo');
  await card.locator('.btn.approve').click();
  check(/Give all 4 scores before approving/.test(await card.locator('.msg').textContent()) && (await call(Bt, 'GET', `/island/pins/${pins.B}`)).pin.status === 'submitted', 'with a score missing nothing is approved there either');
  const rb = card.locator('.rubric-score');
  for (const [i, v] of [8, 8, 14, 5].entries()) await rb.nth(i).fill(String(v));
  check(/^35 of 44, which is 32 of 40$/.test(await card.locator('.rubric-sum').textContent()), 'typing 8, 8, 14 and 5 shows 35 of 44, which is 32 of 40');
  await rv.screenshot({ path: `${SC}/4-review-scoring.png`, fullPage: true });
  await card.locator('.btn.approve').click();
  await rv.waitForFunction(() => /\+32 points to Student B/.test(document.body.textContent));
  check(/✓ Published · \+32 points to Student B/.test(await rv.textContent('body')) && (await call(Bt, 'GET', '/points/me')).balance === 20 + 32, 'approving pays B 32 points');

  // ── Back on the student's island: the news, the scores, and the 30 points
  await a.reload(); await a.waitForSelector('.quest');
  check(/You earned 30 points for your map and founding trouble\./.test(await a.textContent('#trouble-points')) && /77 points/.test(await a.textContent('#my-points')), 'A\'s island now says the 30 points were earned, and shows 77 points');
  const done = await open(A, 'student', '/island.html?pin=' + pins.A);
  await done.waitForSelector('#piece-scores');
  check(/Your score: 30 of 44 on the rubric, which is 27 of 40 points/.test(await done.textContent('#piece-scores')) && (await done.locator('#piece-scores li').count()) === 4 && /Poetic Elements, from the menu, used on purpose: 10 of 22/.test(await done.textContent('#piece-scores')), 'opening the published poem shows its score, part by part');
  await done.screenshot({ path: `${SC}/5-poem-scored.png`, fullPage: true });
  const mate = await open(Bt, 'student', `/island.html?student=${(await call(A, 'GET', '/island/me')).student.student_id}&pin=${pins.A}`);
  await mate.waitForSelector('.viewer-body');
  check((await mate.locator('#piece-scores').count()) === 0 && /A line of the poem, number 16/.test(await mate.textContent('.viewer-body')), 'a crewmate reads the poem and is not shown the scores');

  const errs = pages.flatMap(p => p.errs);
  check(errs.length === 0, `no page errors${errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''}`);
  await br.close();
  await call(T, 'POST', '/teacher/island/reset-test', { confirm_period: 'Test' });
  console.log(results.join('\n'));
  const failed = results.filter(r => r.startsWith('✗')).length;
  console.log(`\n${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(1); });
