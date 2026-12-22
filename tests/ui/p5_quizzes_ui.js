// Launch set P5 browser test: the teacher opens a quiz, a student fails it once (cool-down),
// fails again (locked), is unlocked by the teacher and passes; the grade is the average and
// shows for the teacher; passing the whole week's quizzes unlocks the quest on the island.
const ENV = require('../lib/env');
const { chromium } = require('playwright');
const { loadQuizContent } = require(ENV.REPO + '/routes/quizzes');
const SC = ENV.SHOTS + '/p5_quizzes_shots';
require('fs').mkdirSync(SC, { recursive: true });
const B = ENV.BASE;
const call = async (t, m, p, b) => (await fetch(B + '/api' + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, body: b ? JSON.stringify(b) : undefined })).json();
const login = async (k, e) => (await call(null, 'POST', `/auth/${k}/login`, { email: e, password: ENV.PASSWORD })).token;
const results = []; const check = (ok, m) => { results.push((ok ? '✓ ' : '✗ ') + m); };
const MAP = 'data:image/png;base64,' + require('fs').readFileSync(ENV.REPO + '/public/images/classical/Psyche/palace_bg.png').toString('base64');
const key = {}; loadQuizContent(ENV.REPO + '/content/quizzes.json').quizzes.forEach(q => q.questions.forEach(x => { key[x.id] = x; }));

(async () => {
  const T = await login('teacher', 'teacher@test.local'), A = await login('student', 'stuA@test.local');
  await call(T, 'POST', '/teacher/island/reset-test', { confirm_period: 'Test' });
  await call(T, 'POST', '/teacher/home', { class_period: 'Test', island_home: true });
  await call(A, 'POST', '/student/upload-map', { map_image: MAP });

  const br = await chromium.launch();
  async function open(tok, type, url, viewport = { width: 1280, height: 900 }) {
    const ctx = await br.newContext({ viewport }); const p = await ctx.newPage(); p.setDefaultTimeout(15000);
    p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') p.errs.push(m.text()); });
    p.on('dialog', d => d.accept());
    await p.goto(B + '/index.html'); await p.evaluate(([t, ty]) => { localStorage.setItem('token', t); localStorage.setItem('userType', ty);
      if (ty === 'teacher') localStorage.setItem('user', JSON.stringify({ name: 'Test Teacher', type: 'teacher' })); }, [tok, type]);
    await p.goto(B + url); return p;
  }
  // Answer the quiz on screen with exactly `right` questions correct, then hand it in
  async function answerAndHandIn(p, right) {
    await p.waitForSelector('fieldset.question');
    const ids = await p.$$eval('fieldset.question', fs => fs.map(f => f.dataset.question));
    for (let n = 0; n < ids.length; n++) {
      const k = key[ids[n]];
      const picks = n < right ? k.correct_idx : k.kind === 'many' ? k.correct_idx.slice(0, -1) : [k.options.findIndex((_, i) => !k.correct_idx.includes(i))];
      for (const i of picks) await p.locator(`fieldset[data-question="${ids[n]}"] input[value="${i}"]`).check();
    }
    await p.click('#hand-in'); await p.waitForSelector('#result');
  }
  const row = (p, quiz) => p.locator(`.quiz-row[data-quiz="${quiz}"]`);
  const cell = (p, quiz) => p.locator(`.quiz-student[data-student="Student A"] .quiz-cell[data-quiz="${quiz}"]`);
  const teacherQuizzes = async p => { await p.reload(); await p.selectOption('#period', 'Test'); await p.click('#tab-quizzes'); await p.waitForSelector('#quiz-open'); };

  // ── Student A's island before any quiz is open
  const a = await open(A, 'student', '/island.html');
  await a.waitForSelector('#quiz-link', { state: 'visible' });
  check((await a.textContent('#quiz-link')).trim() === '📜 Quizzes', 'the island has a Quizzes button');

  // ── Teacher: Quizzes tab, open Zeus for Test Period
  const t = await open(T, 'teacher', '/island_review.html');
  await t.click('#tab-quizzes');
  await t.waitForFunction(() => /Choose a period/.test(document.getElementById('main').textContent));
  check(true, 'the Quizzes tab asks for a period first');
  await t.selectOption('#period', 'Test'); await t.waitForSelector('#quiz-open');
  check((await t.locator('.quiz-toggle').count()) === 13 && (await t.locator('.quiz-toggle .quiz-state').allTextContents()).every(x => x === 'Closed') && /Extra reading/.test(await t.locator('.quiz-week[data-week=""]').textContent()), 'the teacher sees 13 quizzes, all closed, with Hades and Ares under Extra reading');
  check(/Open a quiz above/.test(await t.textContent('#quiz-grades')), 'no grade columns until a quiz is open');
  await t.locator('.quiz-toggle[data-quiz="zeus"] button').click();
  await t.waitForFunction(() => (document.querySelector('.quiz-toggle[data-quiz="zeus"] .quiz-state') || {}).textContent === 'Open');   // the tab redraws after the change
  check((await t.locator('#quiz-grades th').allTextContents()).join('|') === 'Student|Zeus|Quiz points', 'opening Zeus adds its column to the grade table');
  await t.screenshot({ path: `${SC}/1-teacher-open.png`, fullPage: true });

  // ── The island says so without a reload (coming back to the tab asks once)
  await a.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await a.waitForFunction(() => /1 to take/.test(document.getElementById('quiz-link').textContent));
  check(/The Zeus quiz is open/.test(await a.textContent('#island-news')), `the island news: "${(await a.textContent('#island-news li')).trim()}"`);
  await a.screenshot({ path: `${SC}/2-island-news.png` });
  await a.click('#quiz-link'); await a.waitForURL('**/quiz.html'); await a.waitForSelector('.quiz-row');

  // ── The list
  check((await row(a, 'zeus').getAttribute('data-state')) === 'ready' && await row(a, 'zeus').getByRole('button', { name: 'Start' }).isVisible(), 'Zeus is open, with a Start button');
  check((await row(a, 'hera').getAttribute('data-state')) === 'closed' && (await row(a, 'hera').locator('button').count()) === 0 && /Not open yet/.test(await row(a, 'hera').textContent()), 'Hera is not open yet and cannot be started');
  check(/80% or better on one attempt/.test(await a.textContent('#rules')) && /average of all your attempts/.test(await a.textContent('#rules')), 'the rules are stated at the top');
  check((await a.locator('.card.week').count()) === 4 && /0 of 4 passed/.test(await a.locator('.card.week[data-week="1"] .week-count').textContent()), 'quizzes are grouped by week, with a count');
  check((await a.locator('.card.week.extra h2').textContent()) === 'Extra reading' && /Optional/.test(await a.locator('.card.week.extra .week-count').textContent()) && (await a.locator('.card.week.extra .quiz-row[data-quiz="hades"]').count()) === 1 && (await a.locator('.card.week.extra .quiz-row[data-quiz="ares"]').count()) === 1, 'Hades and Ares are listed last, under Extra reading, as optional');
  await a.screenshot({ path: `${SC}/3-list.png`, fullPage: true });

  // ── First attempt: 2 of 5
  await row(a, 'zeus').getByRole('button', { name: 'Start' }).click(); await a.waitForSelector('fieldset.question');
  check((await a.locator('fieldset.question').count()) === 5 && await a.isDisabled('#hand-in') && /0 of 5 answered/.test(await a.textContent('#answered')), 'five questions; Hand in is off until all are answered');
  check((await a.locator('fieldset.question input[type=checkbox]').count()) > 0 && (await a.locator('fieldset.question input[type=radio]').count()) > 0 && /Choose every answer/.test(await a.textContent('main')), 'questions with several right answers use checkboxes and say so');
  await a.screenshot({ path: `${SC}/4-taking.png`, fullPage: true });
  await a.reload(); await a.waitForSelector('.quiz-row');
  check(await row(a, 'zeus').getByRole('button', { name: 'Continue' }).isVisible(), 'after a reload the started quiz says Continue');
  await row(a, 'zeus').getByRole('button', { name: 'Continue' }).click();
  await answerAndHandIn(a, 2);
  check((await a.textContent('#score')).trim() === '2 of 5 · 40%' && /Not passed yet/.test(await a.textContent('#outcome')), `first attempt: "${(await a.textContent('#score')).trim()}", not passed`);
  check(/Go back and reread\. You can try again at \d/.test(await a.textContent('#what-next')), `then: "${(await a.textContent('#what-next')).trim()}"`);
  check((await a.locator('#missed li').count()) === 3, 'the three missed questions are listed, without answers');
  await a.screenshot({ path: `${SC}/5-failed.png`, fullPage: true });
  await a.click('#to-list'); await a.waitForSelector('.quiz-row');
  check((await row(a, 'zeus').getAttribute('data-state')) === 'cooldown' && (await row(a, 'zeus').locator('button').count()) === 0 && /Your attempts: 40%/.test(await row(a, 'zeus').textContent()), 'on the list Zeus shows the cool-down and no button');

  // ── Teacher sees the cool-down and lets the student retry
  await teacherQuizzes(t);
  check(/40% so far/.test(await cell(t, 'zeus').textContent()) && /Rereading until/.test(await cell(t, 'zeus').textContent()), `teacher sees: "${(await cell(t, 'zeus').textContent()).replace(/\s+/g, ' ').trim()}"`);
  check(await cell(t, 'zeus').getByRole('button', { name: 'Let them retry now' }).isVisible(), 'with a button to let the student retry now');
  await call(T, 'POST', '/teacher/quizzes/settings', { class_period: 'Test', cooldown_minutes: 0 });     // the wait is over, the failed attempt still counts

  // ── Second attempt: 3 of 5 → locked
  await a.reload(); await a.waitForSelector('.quiz-row');
  await row(a, 'zeus').getByRole('button', { name: 'Try again' }).click();
  await answerAndHandIn(a, 3);
  check(/second try today/.test(await a.textContent('#what-next')) && /next school day/.test(await a.textContent('#what-next')), `second failed attempt: "${(await a.textContent('#what-next')).trim()}"`);
  await a.click('#to-list'); await a.waitForSelector('.quiz-row');
  check((await row(a, 'zeus').getAttribute('data-state')) === 'locked' && /grade so far 50%/.test(await row(a, 'zeus').textContent()), 'on the list Zeus is locked; the grade so far is 50%');
  await teacherQuizzes(t);
  check(/Locked until the next school day/.test(await cell(t, 'zeus').textContent()) && /1 locked/.test(await t.textContent('#quiz-locked-count')), 'the teacher sees the lock and a count of locked students');
  await t.screenshot({ path: `${SC}/6-teacher-locked.png`, fullPage: true });
  await cell(t, 'zeus').getByRole('button', { name: 'Unlock' }).click();
  await t.waitForFunction(() => document.querySelector('.quiz-student[data-student="Student A"]') && !document.querySelector('.quiz-student[data-student="Student A"] .quiz-lock'));

  // ── Third attempt: 5 of 5 → passed; the grade is the average
  await a.reload(); await a.waitForSelector('.quiz-row');
  await row(a, 'zeus').getByRole('button', { name: 'Try again' }).click();
  await answerAndHandIn(a, 5);
  check((await a.textContent('#score')).trim() === '5 of 5 · 100%' && /You passed/.test(await a.textContent('#outcome')), 'third attempt: 5 of 5, passed');
  check(/Your grade is 66\.7%, the average of your 3 attempts \(40%, 60%, 100%\)\. You earned 7 of 10 points\./.test(await a.textContent('#grade')), `"${(await a.textContent('#grade')).trim()}"`);
  await a.screenshot({ path: `${SC}/7-passed.png`, fullPage: true });
  await a.click('#to-list'); await a.waitForSelector('.quiz-row');
  check((await row(a, 'zeus').getAttribute('data-state')) === 'passed' && (await row(a, 'zeus').locator('button').count()) === 0 && /7 of 10 points/.test(await row(a, 'zeus').textContent()), 'Zeus is passed and cannot be retaken');

  // ── Teacher: the grade, the attempts, the cool-down setting, a whole week
  await teacherQuizzes(t);
  check(/7 pts · 66\.7%/.test(await cell(t, 'zeus').textContent()) && (await t.locator('.quiz-student[data-student="Student A"] .quiz-total').textContent()) === '7', 'the teacher sees the final grade and 7 quiz points');
  await cell(t, 'zeus').locator('.quiz-grade').click(); await t.waitForSelector('#quiz-detail .q');
  check((await t.locator('#quiz-detail .q').count()) === 3 && /Attempt 1: 2 of 5 \(40%\)/.test(await t.textContent('#quiz-detail')) && /chose:/.test(await t.textContent('#quiz-detail')), 'clicking the grade lists the three attempts and what was missed');
  await t.screenshot({ path: `${SC}/8-teacher-grades.png`, fullPage: true });
  await t.fill('#quiz-cooldown', '5'); await t.click('#quiz-cooldown-save');
  await t.waitForFunction(() => /Saved/.test(document.getElementById('quiz-cooldown-card').textContent));
  check((await call(T, 'GET', '/teacher/quizzes?period=Test')).cooldown_minutes === 5, 'the teacher changes the cool-down to 5 minutes');
  await t.locator('.quiz-week[data-week="1"] .week-toggle').click();
  await t.waitForFunction(() => { const s = [...document.querySelectorAll('.quiz-week[data-week="1"] .quiz-state')]; return s.length === 4 && s.every(e => e.textContent === 'Open'); });
  check((await t.locator('.quiz-week[data-week="2"] .quiz-state').allTextContents()).every(x => x === 'Closed'), 'one button opens all of week 1; week 2 stays closed');

  // ── The week 1 cluster unlocks the quest on the island
  const isl = await open(A, 'student', '/island.html');
  await isl.waitForSelector('.quest');
  const site = isl.locator('.quest', { hasText: 'Week 1 Readings' });
  check(/Locked/.test(await site.textContent()) && /Pass these quizzes to unlock this quest: Hera, Athena, Prometheus\./.test(await site.textContent()), 'on the island the week 1 quest is locked and names the quizzes still to pass');
  check(/3 to take/.test(await isl.textContent('#quiz-link')), 'the Quizzes button counts 3 to take');
  for (const q of ['hera', 'athena']) {      // two through the API, the last one on screen
    const s = await call(A, 'POST', `/quizzes/${q}/start`); const ans = {}; s.attempt.questions.forEach(x => { ans[x.id] = key[x.id].correct_idx; });
    await call(A, 'POST', `/quizzes/attempts/${s.attempt.attempt_id}/submit`, { answers: ans });
  }
  // ── The teacher's Quizzes tab picks the new scores up without a reload
  await cell(t, 'zeus').locator('.quiz-grade').click(); await t.waitForSelector('#quiz-detail .q');
  await t.waitForTimeout(800);   // let the smooth scroll to the attempts finish
  await t.evaluate(() => { document.getElementById('quiz-grades').dataset.mark = 'old'; window.scrollTo(0, 200); });
  const heraBefore = await cell(t, 'hera').textContent(), yBefore = await t.evaluate(() => window.scrollY);
  const redrew = await t.evaluate(() => window.quietCheck());
  check(!/pts/.test(heraBefore) && redrew === true && /10 pts · 100%/.test(await cell(t, 'hera').textContent()) && /10 pts/.test(await cell(t, 'athena').textContent()) && (await t.locator('.quiz-student[data-student="Student A"] .quiz-total').textContent()) === '27',
    "the teacher's Quizzes tab shows A's Hera and Athena scores without a reload");
  check((await t.locator('#quiz-detail .q').count()) === 3 && (await t.evaluate(() => window.scrollY)) === yBefore && !/Loading/.test(await t.textContent('#main')), `the open list of attempts and the scroll position are kept when it updates (${await t.locator('#quiz-detail .q').count()} attempts, scroll ${yBefore} → ${await t.evaluate(() => window.scrollY)})`);
  await t.evaluate(() => { document.getElementById('quiz-grades').dataset.mark = 'new'; });
  check((await t.evaluate(() => window.quietCheck())) === false && (await t.evaluate(() => document.getElementById('quiz-grades').dataset.mark)) === 'new', 'when nothing has changed the tab is not redrawn');
  await t.focus('#quiz-cooldown');
  await call(T, 'POST', '/teacher/quizzes/open', { class_period: 'Test', quiz_key: 'nine_muses', open: true });
  check((await t.evaluate(() => window.quietCheck())) === false && (await t.locator('.quiz-toggle[data-quiz="nine_muses"] .quiz-state').textContent()) === 'Closed', 'it does not redraw while the teacher is typing in a box');
  await t.evaluate(() => document.activeElement.blur());
  check((await t.evaluate(() => window.quietCheck())) === true && (await t.locator('.quiz-toggle[data-quiz="nine_muses"] .quiz-state').textContent()) === 'Open', 'and catches up once the teacher has left the box');
  await call(T, 'POST', '/teacher/quizzes/open', { class_period: 'Test', quiz_key: 'nine_muses', open: false });

  await a.reload(); await a.waitForSelector('.quiz-row');
  await row(a, 'prometheus').getByRole('button', { name: 'Start' }).click();
  await a.waitForSelector('fieldset.question');
  check((await a.locator('fieldset.question').count()) === 10, 'Prometheus has ten questions');
  await answerAndHandIn(a, 8);
  check(/8 of 10 · 80%/.test(await a.textContent('#score')) && /last quiz of the Week 1 readings/.test(await a.textContent('#cluster-done')), '8 of 10 passes, and the student is told the week is complete');
  await isl.reload(); await isl.waitForSelector('.quest');
  check(await isl.locator('.quest', { hasText: 'Week 1 Readings' }).getByRole('button', { name: 'Start' }).isVisible(), 'back on the island the quest is open');
  check(/⭐ 35 points/.test(await isl.textContent('#my-points')), `the island shows the points earned: "${(await isl.textContent('#my-points')).trim()}"`);
  await isl.screenshot({ path: `${SC}/9-island-unlocked.png`, fullPage: true });

  // ── Phone width
  await call(T, 'POST', '/teacher/quizzes/open', { class_period: 'Test', quiz_key: 'poseidon', open: true });
  const m = await open(A, 'student', '/quiz.html', { width: 390, height: 800 });
  await m.waitForSelector('.quiz-row');
  check(!(await m.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)), 'phone width (390px): the list does not scroll sideways');
  await row(m, 'poseidon').getByRole('button', { name: 'Start' }).click(); await m.waitForSelector('fieldset.question');
  check(!(await m.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)), 'nor does a quiz');
  await m.screenshot({ path: `${SC}/10-phone.png`, fullPage: true });

  for (const [n, p] of [['A', a], ['teacher', t], ['island', isl], ['phone', m]]) check(!p.errs.length, `${n} page errors: ${p.errs.length ? p.errs.join(' | ') : 'none'}`);
  console.log(results.join('\n'));
  await br.close();
})().catch(e => { console.log(results.join('\n')); console.error('FAIL', e.message.split('\n')[0]); process.exit(1); });
