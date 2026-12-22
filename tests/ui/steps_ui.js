// Island steps, browser test: the card on a student's island (locked, then unlocked), building a step
// on the student's own map with the draft saved in the game, opening their own lock, sending it,
// the teacher approving from the dashboard, and an edit after approval that stays approved.
const ENV = require('../lib/env');
const { chromium } = require('playwright');
const { loadQuizContent } = require(ENV.REPO + '/routes/quizzes');
const SC = ENV.SHOTS + '/steps_shots';
require('fs').mkdirSync(SC, { recursive: true });
const B = ENV.BASE;
const call = async (t, m, p, b) => (await fetch(B + '/api' + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, body: b ? JSON.stringify(b) : undefined })).json();
const login = async (k, e) => (await call(null, 'POST', `/auth/${k}/login`, { email: e, password: ENV.PASSWORD })).token;
const results = []; const check = (ok, m) => { results.push((ok ? '✓ ' : '✗ ') + m); };
const MAP = 'data:image/png;base64,' + require('fs').readFileSync(ENV.REPO + '/public/images/classical/Psyche/palace_bg.png').toString('base64');
const quizContent = loadQuizContent(ENV.REPO + '/content/quizzes.json');
const key = {}; quizContent.quizzes.forEach(q => q.questions.forEach(x => { key[x.id] = x; }));
const pass = async (tok, quizKey) => { const s = await call(tok, 'POST', `/quizzes/${quizKey}/start`);
  const answers = {}; s.attempt.questions.forEach(q => { answers[q.id] = key[q.id].correct_idx.slice(); });
  return call(tok, 'POST', `/quizzes/attempts/${s.attempt.attempt_id}/submit`, { answers }); };
const STORY = 'You come down the cliff path to a ruined loom house. Half a tapestry still hangs on the frame, and a grey spider sits in the middle of it. A girl wove here once, better than anyone on the island, and she said so too loudly. The tapestry shows a goddess with an owl on her shoulder, tearing cloth in two. Under the frame lies a shuttle of pale olive wood, worn smooth. The thread on it has no end that you can find. Dust lies thick on the floor, and nobody has swept here since the weaving stopped. Wind comes in through a hole in the roof and moves the hanging cloth, so that the woven faces seem to breathe. On the wall someone has hung a row of wooden combs, each one carved with a different bird. Behind the frame there is a low door with no handle, and it will not open when you push. Whatever the weaver was proud of, and whatever it cost her, is still in this room. Read the cloth with care before you touch anything else.';

(async () => {
  const T = await login('teacher', 'teacher@test.local'), A = await login('student', 'stuA@test.local'), X = await login('student', 'stuX@test.local');
  await call(T, 'POST', '/teacher/island/reset-test', { confirm_period: 'Test' });
  await call(T, 'POST', '/teacher/home', { class_period: 'Test', island_home: true });
  await call(A, 'POST', '/student/upload-map', { map_image: MAP });
  const idA = (await call(A, 'GET', '/island/me')).student.student_id;
  await call(T, 'POST', '/teacher/quizzes/open', { class_period: 'Test', open: true, week: 1 });
  await pass(A, 'zeus'); await call(T, 'POST', '/teacher/gods/frames', { frame_key: 'zeus', done: true, student_id: idA });

  const br = await chromium.launch();
  const pages = [];
  async function open(tok, type, url) {
    const ctx = await br.newContext({ viewport: { width: 1366, height: 900 } }); const p = await ctx.newPage(); p.setDefaultTimeout(15000);
    p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') p.errs.push(m.text()); });
    p.on('dialog', d => d.accept());
    await p.goto(B + '/index.html'); await p.evaluate(([t, ty]) => { localStorage.setItem('token', t); localStorage.setItem('userType', ty);
      if (ty === 'teacher') localStorage.setItem('user', JSON.stringify({ name: 'Test Teacher', type: 'teacher' })); }, [tok, type]);
    await p.goto(B + url); pages.push(p); return p;
  }

  // ── A real class period sees nothing
  const x = await open(X, 'student', '/step_builder.html');
  await x.waitForSelector('#fatal:visible');
  check(/not open for your class yet/.test(await x.textContent('#fatal')), 'a student in a real class period is told the step builder is not open');

  // ── The card on the island, locked
  const s = await open(A, 'student', '/island.html');
  await s.waitForSelector('#step-card:visible');
  check(/build the first place on your island/.test(await s.textContent('#step-card-title')) && /finish 2 of these 4 myths/.test(await s.textContent('#step-card-lock')) && /You have finished 1 of 2/.test(await s.textContent('#step-card-lock')) && (await s.locator('#step-card-myths li').count()) === 4 && (await s.getAttribute('#step-card-myths li[data-myth="zeus"]', 'data-won')) === '1' && (await s.getAttribute('#step-card-myths li[data-myth="hera"]', 'data-won')) === '0' && (await s.locator('#step-card-myths li[data-myth="zeus"] [data-done="1"]').count()) === 2
    && (await s.evaluate(() => { const li = document.querySelectorAll('#step-card-myths li'); return li[1].getBoundingClientRect().top - li[0].getBoundingClientRect().top; })) > 30 && (await s.locator('#step-card-go').count()) === 0,
    'the island has a card for this week\'s build: locked, with what is needed and which myths are finished: ' + (await s.textContent('#step-card')).slice(0, 200));
  await s.screenshot({ path: `${SC}/1-card-locked.png` });
  await s.goto(B + '/step_builder.html'); await s.waitForSelector('#locked-line');
  check(/You have finished 1\./.test(await s.textContent('#locked-line')), 'opening the builder while locked says what is needed');

  // ── Unlocked
  await pass(A, 'athena'); await call(T, 'POST', '/teacher/gods/frames', { frame_key: 'athena', done: true, student_id: idA });
  await s.goto(B + '/island.html'); await s.waitForSelector('#step-card-go');
  check(/It is unlocked/.test(await s.textContent('#step-card-line')) && (await s.textContent('#step-card-go')) === 'Build your first place', 'with two myths finished the card offers "Build your first place"');
  await s.click('#step-card-go'); await s.waitForSelector('#checklist');
  check((await s.locator('#trial').isHidden()) && (await s.locator('#own-map img').count()) === 1 && /Tap your map where this place is\./.test(await s.textContent('#card-1')) && (await s.locator('#f-type option:not([disabled])').count()) === 5 && /Not sent yet/.test(await s.textContent('#step-status')) && (await s.isDisabled('#send-step')),
    'the builder opens on the student\'s own map, with no trial bar, the four kinds Test Period is offered, and "Not sent yet"');

  // ── Building, saved as they type
  const left = async k => !(await s.locator(`#checklist li[data-key="${k}"]`).getAttribute('class') || '').includes('ok');
  await s.fill('#f-place_name', 'The Loom House');
  await s.waitForFunction(() => document.getElementById('save-state').textContent === 'Saved');
  check((await call(A, 'GET', '/steps/mine')).step.data.place_name === 'The Loom House', 'a moment after typing, the draft is saved in the game and the page says "Saved"');
  const box = await s.locator('#own-map').boundingBox();
  await s.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.4);
  check((await s.locator('#own-map #spot').count()) === 1 && !(await left('spot')), 'tapping their own map sets the spot');
  await s.selectOption('#f-myth', 'Athena'); await s.fill('#f-borrowed', 'Someone boasts about a skill and a goddess answers the boast.');
  await s.fill('#f-story', STORY);
  await s.selectOption('#f-type', 'lock');
  await s.fill('#f-question', 'What sits in the middle of the tapestry?');
  await s.locator('#pick .w', { hasText: /^spider$/ }).first().click();
  await s.fill('#f-hint_text', 'Look again at the sentence about the tapestry on the frame.');
  await s.fill('#f-carry_name', 'The Olive Shuttle'); await s.fill('#f-carry_line', 'A weaving shuttle of pale olive wood, worn smooth by one hand.');
  await s.fill('#f-plan', 'At the end the player must mend a torn sail, and only this shuttle can carry the thread.');
  check(!(await s.isDisabled('#go-play')) && (await s.locator('#checklist li:not(.ok)').count()) === 1, 'with everything filled in only the author\'s own try is left');
  await s.waitForFunction(() => document.getElementById('save-state').textContent === 'Saved');
  await s.reload(); await s.waitForSelector('#checklist');
  check((await s.inputValue('#f-story')) === STORY && (await s.textContent('#answer-shown')) === 'spider' && (await s.locator('#own-map #spot').count()) === 1, 'reloading brings the whole draft back from the game');
  await s.screenshot({ path: `${SC}/2-build-own-map.png`, fullPage: true });

  // ── Opening their own lock, and sending it
  await s.click('#go-play'); await s.waitForSelector('#play-answer');
  check((await s.locator('#play #own-map img').count()) === 1, 'the play view shows their own map too');
  await s.fill('#play-answer', 'Spider'); await s.click('#try-lock'); await s.waitForSelector('#carried');
  await s.click('#tab-build'); await s.waitForSelector('#send-step:not([disabled])');
  check(/Ready to send/.test(await s.textContent('#step-status')) && (await call(A, 'GET', '/steps/mine')).step.has_live, 'opening their own lock is confirmed by the game, and the step is ready to send');
  await s.click('#send-step'); await s.waitForFunction(() => /With your teacher/.test(document.getElementById('step-status').textContent));
  check((await s.locator('#send-step').count()) === 0, 'sent: the page says it is with the teacher');
  await s.screenshot({ path: `${SC}/3-sent.png`, fullPage: true });

  // ── The teacher approves from the dashboard
  const t = await open(T, 'teacher', '/teacher.html');
  await t.waitForSelector('.th-wait[data-kind="step"]');
  check((await t.textContent('#th-count-steps')).includes('1') && /Student A · The Loom House/.test(await t.textContent('.th-wait[data-kind="step"]')), 'the dashboard shows the step under Waiting on you');
  await t.click('.th-wait[data-kind="step"] .th-read');
  check(/Answer: spider/.test(await t.textContent('.th-wait[data-kind="step"] .th-text')) && /ruined loom house/.test(await t.textContent('.th-wait[data-kind="step"] .th-text')), 'Read shows the story part and the answer');
  await t.screenshot({ path: `${SC}/4-teacher-waiting.png` });
  await t.click('.th-wait[data-kind="step"] .th-approve');
  await t.waitForFunction(() => !document.querySelector('.th-wait[data-kind="step"]'));
  check((await call(A, 'GET', '/steps/mine')).step.status === 'approved', 'Approve approves it');

  // ── Back on the island, then an edit that stays approved
  await s.goto(B + '/island.html'); await s.waitForSelector('#step-card-go');
  check(/"The Loom House"\. Approved/.test(await s.textContent('#step-card-line')) && (await s.textContent('#step-card-go')) === 'Open or change it', 'the island card says it is approved and still offers to change it');
  await s.screenshot({ path: `${SC}/5-card-approved.png` });
  await s.click('#step-card-go'); await s.waitForSelector('#step-status');
  check(/Approved\. This place is part of your island\./.test(await s.textContent('#step-status')), 'the builder says it is approved');
  await s.fill('#f-hint_text', 'Look at what is sitting on the cloth, right in the middle.');
  await s.waitForSelector('#step-changed');
  check(/You can change it any time/.test(await s.textContent('#step-changed')) && /stays approved/.test(await s.textContent('#step-changed')) && /Approved/.test(await s.textContent('#step-status')), 'changing the hint keeps it approved and says the change counts once the lock is opened again');
  await s.waitForFunction(() => document.getElementById('save-state').textContent === 'Saved');
  await s.click('#go-play'); await s.waitForSelector('#play-answer'); await s.fill('#play-answer', 'spider'); await s.click('#try-lock'); await s.waitForSelector('#carried');
  await s.click('#tab-build'); await s.waitForSelector('#step-status');
  const after = (await call(A, 'GET', '/steps/mine')).step;
  check(after.status === 'approved' && after.tested && !after.changed && (await s.locator('#step-changed').count()) === 0 && (await call(T, 'GET', '/teacher/dashboard')).counts.steps === 0, 'after opening the lock again the new hint stands, still approved, and nothing went back to the teacher');

  // ── A crewmate's mini game needs a play-test
  const Bt = await login('student', 'stuB@test.local'), idB = (await call(Bt, 'GET', '/island/me')).student.student_id;
  const R = require(ENV.REPO + '/public/js/step_rules'), MG = require(ENV.REPO + '/public/js/minigame.js');
  const games = JSON.parse(require('fs').readFileSync(ENV.REPO + '/content/game_templates.json', 'utf8')).templates;
  const crewName = 'Loom Crew ' + Date.now() % 100000;
  await call(T, 'POST', '/teacher/crews/move', { student_id: idB, new_crew_name: crewName });
  const crew = ((await call(T, 'GET', '/teacher/crews?period=Test')).crews || []).find(c => (c.name || c.crew_name) === crewName);
  await call(T, 'POST', '/teacher/crews/move', { student_id: idA, crew_id: crew.crew_id });
  for (const k of ['zeus', 'hera']) { await pass(Bt, k); await call(T, 'POST', '/teacher/gods/frames', { frame_key: k, done: true, student_id: idB }); }
  const CLUE = 'The old guide by the wall told every traveller the same thing: only the plain door leads out alive.';
  const game = R.cleanGame(Object.assign({}, JSON.parse(JSON.stringify(games.find(g => g.key === 'two_doors'))), { template: 'two_doors' }));
  await call(Bt, 'PUT', '/steps/mine/1', { data: { type: 'game', place_name: 'The Two Doors', x: 50, y: 50, myth: 'Hera', borrowed: 'Someone is punished for choosing what shines over what is true.', story: STORY + ' ' + CLUE, question: CLUE, game,
    hint_text: 'Read again what the old guide told every traveller.', carry_name: 'The Plain Key', carry_line: 'A dull iron key that opens only honest doors.', plan: 'At the end the player must open the last gate, and only this key fits it.' } });
  await call(Bt, 'POST', '/steps/mine/1/solve', { attempt: MG.findWin(game).moves });
  check((await call(Bt, 'POST', '/steps/mine/1/submit')).step.status === 'playtest', 'a crewmate\'s mini game is waiting for a play-test');
  await s.goto(B + '/island.html'); await s.waitForSelector('.step-card-playtest');
  check(/Your crew needs a play-test/.test(await s.textContent('#step-card-playtests')) && /Play-test Student B's place, "The Two Doors"/.test(await s.textContent('.step-card-playtest')), 'the island card tells the crewmate a play-test is waiting');
  await s.click('.step-card-playtest'); await s.waitForSelector('#playtest-card');
  check(/Play-test: Student B's place/.test(await s.textContent('#title')) && (await s.locator('#tab-build').isHidden()) && (await s.locator('#game-board .cell').count()) === 96 && (await s.isDisabled('#playtest-works')) && !(await s.isDisabled('#playtest-cant_survive')) && (await s.locator('#playtest-card button').count()) === 4,
    'the crewmate gets the place to play and four fixed answers; "It works" waits until they have survived');
  await s.screenshot({ path: `${SC}/6-playtest.png` });
  for (let i = 0; i < 5; i++) await s.click('#move-up');
  for (let i = 0; i < 4; i++) await s.click('#move-right');
  await s.waitForSelector('#carried'); await s.waitForSelector('#playtest-works:not([disabled])');
  await s.click('#playtest-works'); await s.waitForSelector('#playtest-done');
  check(/It now goes to your teacher/.test(await s.textContent('#playtest-done')) && (await call(Bt, 'GET', '/steps/mine')).step.status === 'submitted', 'surviving it and choosing "It works" sends it on to the teacher');

  for (const p of pages) check(p.errs.length === 0, 'no page errors' + (p.errs.length ? ': ' + p.errs.join(' | ') : ''));
  await br.close();
  results.forEach(r => console.log(r));
  const failed = results.filter(r => r.startsWith('✗')).length;
  console.log(`\n${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch(e => { results.forEach(r => console.log(r)); console.log('CRASH', e); process.exit(1); });
