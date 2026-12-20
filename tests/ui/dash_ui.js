// Teacher dashboard home, browser test: the top of teacher.html shows what is waiting
// (read, return, approve, unlock right there), the class tracker, the Toolbox with the
// points adjuster, and one button that holds the four hero log cards.
const ENV = require('../lib/env');
const { chromium } = require('playwright');
const { loadQuizContent } = require(ENV.REPO + '/routes/quizzes');
const SC = ENV.SHOTS + '/dash_shots';
require('fs').mkdirSync(SC, { recursive: true });
const B = ENV.BASE;
const call = async (t, m, p, b) => (await fetch(B + '/api' + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, body: b ? JSON.stringify(b) : undefined })).json();
const login = async (k, e) => (await call(null, 'POST', `/auth/${k}/login`, { email: e, password: ENV.PASSWORD })).token;
const results = []; const check = (ok, m) => { results.push((ok ? '✓ ' : '✗ ') + m); };
const MAP = 'data:image/png;base64,' + require('fs').readFileSync(ENV.REPO + '/public/images/classical/Psyche/palace_bg.png').toString('base64');
const key = {}; loadQuizContent(ENV.REPO + '/content/quizzes.json').quizzes.forEach(q => q.questions.forEach(x => { key[x.id] = x; }));
const words = n => Array.from({ length: n }, (_, i) => 'word' + i).join(' ');
const take = async (tok, quizKey, right) => {
  const s = await call(tok, 'POST', `/quizzes/${quizKey}/start`);
  const answers = {}; s.attempt.questions.forEach(q => { const k = key[q.id]; answers[q.id] = right ? k.correct_idx.slice() : [k.options.findIndex((_, i) => !k.correct_idx.includes(i))]; });
  return call(tok, 'POST', `/quizzes/attempts/${s.attempt.attempt_id}/submit`, { answers });
};

(async () => {
  const T = await login('teacher', 'teacher@test.local'), A = await login('student', 'stuA@test.local'), Bt = await login('student', 'stuB@test.local');
  await call(T, 'POST', '/teacher/island/reset-test', { confirm_period: 'Test' });
  await call(T, 'POST', '/teacher/home', { class_period: 'Test', island_home: true });
  const idA = (await call(A, 'GET', '/island/me')).student.student_id, idB = (await call(Bt, 'GET', '/island/me')).student.student_id;
  // A: a map, a founding trouble waiting, the Zeus quiz passed, the Zeus side quest waiting. B: the Hera quiz locked.
  await call(A, 'POST', '/student/upload-map', { map_image: MAP });
  await call(A, 'PUT', '/island/trouble', { body: 'A sleeping giant under the mountain steals every boat that leaves my harbor at night.' });
  await call(A, 'POST', '/island/trouble/submit');
  await call(T, 'POST', '/teacher/quizzes/open', { class_period: 'Test', open: true, week: 1 });
  await take(A, 'zeus', true);
  const zq = (await call(A, 'GET', '/island/me')).quests.find(q => q.god === 'zeus');
  const pin = (await call(A, 'POST', '/island/pins', { quest_id: zq.quest_id, x_pct: 30, y_pct: 40 })).pin;
  await call(A, 'PATCH', `/island/pins/${pin.pin_id}`, { title: 'Three Zeus Stories', body: words(30) });
  await call(A, 'PUT', `/island/pins/${pin.pin_id}/question`, { prompt: 'Who is it about?', options: ['A god', 'A goat'], correct_index: 0 });
  await call(A, 'PATCH', `/island/pins/${pin.pin_id}`, { relic_name: 'The Test Relic', relic_line: 'A thing left behind for readers.' });   // P9: every real quest piece leaves a relic
  await call(A, 'POST', `/island/pins/${pin.pin_id}/submit`);
  await call(T, 'POST', '/teacher/quizzes/settings', { class_period: 'Test', cooldown_minutes: 0 });
  await take(Bt, 'hera', false); await take(Bt, 'hera', false);

  const br = await chromium.launch();
  const ctx = await br.newContext({ viewport: { width: 1366, height: 900 } }); const t = await ctx.newPage(); t.setDefaultTimeout(15000);
  const errs = []; t.on('pageerror', e => errs.push(e.message)); t.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  t.on('dialog', d => d.accept());
  await t.goto(B + '/index.html');
  await t.evaluate(tok => { localStorage.setItem('token', tok); localStorage.setItem('userType', 'teacher'); localStorage.setItem('user', JSON.stringify({ name: 'Test Teacher', type: 'teacher' })); }, T);
  await t.goto(B + '/teacher.html');
  await t.waitForSelector('#th-waiting .th-wait');
  const rowW = (kind) => t.locator(`.th-wait[data-kind="${kind}"]`);
  const cellA = col => t.locator(`.th-student[data-student="Student A"] td[data-col="${col}"]`);

  // ── It is the first thing on the page, with nothing to click
  check(await t.evaluate(() => { const h = document.getElementById('teacher-home'), g = document.querySelector('.quick-actions'); return h.nextElementSibling === g && h.getBoundingClientRect().top < g.getBoundingClientRect().top; }), 'the class view sits above the dashboard cards');
  check(/^Pieces to approve1$/.test(await t.textContent('#th-count-pieces')) && /^Founding troubles1$/.test(await t.textContent('#th-count-troubles')) && /^Locked quizzes1$/.test(await t.textContent('#th-count-locked')) && (await t.locator('.th-wait').count()) === 3,
    'the counts show 1 piece, 1 founding trouble and 1 locked quiz, and all three are listed');
  check(/Student A · Three Zeus Stories/.test(await rowW('piece').textContent()) && /side quest, 15 points/.test(await rowW('piece').textContent()) && /Student B · Hera quiz locked/.test(await rowW('quiz').textContent()) && /2 failed tries/.test(await rowW('quiz').textContent()), 'each line names the student, the work, and what kind it is');
  check((await t.locator('#th-tracker .th-student').count()) >= 10 && /all periods/.test(await t.textContent('#th-tracker h2')) && (await t.locator('#th-tracker th').count()) === 12, 'the tracker lists every period with its twelve columns');
  await t.screenshot({ path: `${SC}/1-dashboard-top.png`, fullPage: false });

  // ── The four hero logs are behind one button, not removed
  check((await t.locator('.quick-actions .action-card[onclick*="LogModal"]').count()) === 0 && /Journey logs \(4\)/.test(await t.textContent('#th-open-logs')), 'the four hero log cards are off the main grid, behind "Journey logs (4)"');
  await t.click('#th-open-logs');
  check((await t.locator('#th-logs .action-card').count()) === 4 && await t.locator('#th-logs .action-card[onclick*="openHerculesLogModal"]').isVisible(), 'the button shows the four cards');
  await t.click('#th-open-logs');

  // ── Last year's boxes are behind one button too; Manage Alliances is in the Toolbox
  check(!(await t.isVisible('#leaderboard-content')) && !(await t.isVisible('#pending-content')) && !(await t.isVisible('#building-requests-content')) && !(await t.isVisible('#transactions-content')) && !(await t.isVisible('#alliance-summary')) && !(await t.isVisible('.dashboard-grid'))
    && /Last year's tools \(17\)/.test(await t.textContent('#th-open-old')), 'the five old boxes are off the page, behind "Last year\'s tools (17)"');
  // Only the four cards this year's unit uses stay on the page; the other twelve are tucked away with the boxes (David, December 19)
  const onGrid = await t.locator('.quick-actions .action-card .title').allTextContents();
  check(onGrid.join('|') === 'Spin Fate Wheel|Gods & Monsters|Oracle & Labyrinth|Island Approvals' && !(await t.locator('.action-card[onclick*="openAwardModal"]').isVisible()) && !(await t.locator('.action-card[onclick*="openGradeOverviewModal"]').isVisible()),
    `four cards are left on the page (${onGrid.join(', ')}); Award Points, Grade Overview and the rest are out of sight`);
  await t.click('#th-open-old');
  check((await t.locator('#th-old .action-card').count()) === 12 && await t.locator('#th-old .action-card[onclick*="openAgeGateModal"]').isVisible() && await t.locator('#th-old .action-card[onclick*="openQuestBonusTrackerModal"]').isVisible(), 'the button shows the twelve tucked cards, none removed');
  await t.locator('#th-old .action-card[onclick*="openGradeOverviewModal"]').click();
  check(await t.locator('#grade-overview-modal').isVisible(), 'a tucked card still opens its screen (Grade Overview)');
  await t.evaluate(() => closeGradeOverviewModal());
  check((await t.locator('#th-old .card').count()) === 5 && await t.isVisible('#leaderboard-content') && await t.isVisible('#pending-content') && await t.isVisible('#building-requests-content') && await t.isVisible('#transactions-content'), 'the button shows all five, still working');
  await t.locator('#th-old button', { hasText: 'Review Quests' }).click();
  check(await t.isVisible('#side-quest-modal'), 'the old Side Quest Approvals pop-up still opens from there');
  await t.evaluate(() => { document.getElementById('side-quest-modal').style.display = 'none'; });
  await t.click('#th-open-old');
  await t.click('#th-open-toolbox');
  check(await t.isVisible('#th-alliances #alliance-summary'), 'Manage Alliances is in the Toolbox');
  await t.click('#th-open-toolbox');

  // ── One period; sort
  await t.click('.th-period[data-period="Test"]');
  await t.waitForFunction(() => /Test period/.test(document.querySelector('#th-tracker h2').textContent));
  check((await t.locator('#th-tracker th').count()) === 11 && (await cellA('w1').textContent()) === '1 of 4' && (await cellA('trouble').textContent()) === 'waiting' && (await cellA('points').textContent()) === '10' && (await cellA('town').textContent()) === '1 of 5' && /✓ Map uploaded/.test(await cellA('town').getAttribute('title')),
    "choosing Test shows that period only; A's row: 1 of 4 quizzes, trouble waiting, 10 points, 1 of 5 town steps");
  await t.click('.th-sort[data-key="points"]');
  check((await t.locator('#th-tracker .th-student').first().getAttribute('data-student')) === 'Student A', 'clicking Points sorts the most points first');
  await t.click('.th-sort[data-key="name"]');

  // ── Read and return the founding trouble
  await rowW('trouble').locator('.th-read').click();
  check(/sleeping giant/.test(await rowW('trouble').locator('.th-text').textContent()), 'Read shows the founding trouble right there');
  await rowW('trouble').locator('.th-return').click();
  await rowW('trouble').locator('.th-send-back').click();
  check(/Add a note/.test(await t.textContent('#th-flash')), 'sending back with no note is refused');
  await rowW('trouble').locator('select').selectOption({ index: 1 });
  check((await rowW('trouble').locator('.th-note').inputValue()) === 'Add more detail from the myth.', 'a ready-made reason fills the note');
  await rowW('trouble').locator('.th-send-back').click();
  await t.waitForFunction(() => !document.querySelector('.th-wait[data-kind="trouble"]'));
  check(/Sent back to Student A/.test(await t.textContent('#th-flash')) && (await call(A, 'GET', '/island/trouble')).trouble.status === 'returned' && (await call(A, 'GET', '/island/trouble')).trouble.teacher_note === 'Add more detail from the myth.' && (await cellA('trouble').textContent()) === 'returned', 'the trouble goes back to A with the note, and the tracker says returned');

  // ── Approve the piece, unlock the quiz
  await rowW('piece').locator('.th-approve').click();
  await t.waitForFunction(() => !document.querySelector('.th-wait[data-kind="piece"]'));
  check(/Approved: Student A, Three Zeus Stories/.test(await t.textContent('#th-flash')) && (await cellA('pieces').textContent()) === '1' && (await cellA('points').textContent()) === '25' && (await cellA('gods').textContent()) === '1 of 13', 'one click approves the piece: 1 published, 25 points, and Zeus is won');
  await rowW('quiz').locator('.th-unlock').click();
  await t.waitForSelector('#th-nothing');
  check(/Unlocked the Hera quiz for Student B/.test(await t.textContent('#th-flash')) && /Nothing is waiting on you/.test(await t.textContent('#th-waiting')) && /^Locked quizzes0$/.test(await t.textContent('#th-count-locked')), 'Unlock clears the lock, and nothing is left waiting');
  await t.screenshot({ path: `${SC}/2-dashboard-clear.png`, fullPage: false });

  // ── It keeps itself up to date
  await call(T, 'POST', '/teacher/points/adjust', { student_id: idB, amount: 3, reason: 'Changed somewhere else' });
  check((await t.evaluate(() => window.teacherHomeCheck())) === true && (await t.locator('.th-student[data-student="Student B"] td[data-col="points"]').textContent()) === '3' && (await t.evaluate(() => window.teacherHomeCheck())) === false,
    "a change made elsewhere (3 points for B) shows without a reload, and nothing is redrawn when nothing changed");

  // ── Toolbox: adjust points, undo
  await t.click('#th-open-toolbox');
  await t.selectOption('#th-adjust-student', String(idA));
  await t.click('#th-adjust-go');
  check(/whole number of points/.test(await t.textContent('#th-adjust-msg')), 'the adjuster asks for a number');
  await t.fill('#th-adjust-amount', '5'); await t.fill('#th-adjust-reason', 'Late work accepted');
  await call(Bt, 'PUT', '/island/trouble', { body: 'The river on my island runs backwards every time someone tells a lie near it.' });
  await call(Bt, 'POST', '/island/trouble/submit');
  check((await t.evaluate(() => window.teacherHomeCheck())) === false && (await t.inputValue('#th-adjust-reason')) === 'Late work accepted' && (await t.locator('.th-wait').count()) === 0, 'while the teacher is typing the page does not redraw');
  await t.click('#th-adjust-go');
  await t.waitForFunction(() => /added 5 points\. Balance is now 30\./.test(document.getElementById('th-adjust-msg').textContent));
  check((await cellA('points').textContent()) === '30' && (await call(A, 'GET', '/points/me')).balance === 30 && (await t.locator('.th-wait[data-kind="trouble"]').count()) === 1, "adding 5 points gives A 30, on the tracker and for the student; B's new founding trouble now shows");
  await t.click('#th-adjust-undo');
  await t.waitForFunction(() => /Undone\..*removed 5 points\. Balance is now 25\./.test(document.getElementById('th-adjust-msg').textContent));
  check((await cellA('points').textContent()) === '25' && (await t.locator('#th-adjust-undo').count()) === 0, 'Undo takes the 5 points back');
  check((await t.locator('#th-toolbox a[href*="tab=quizzes&period=Test"]').count()) === 1 && (await t.locator('#th-toolbox button', { hasText: 'Alliance Doctor' }).count()) === 1 && (await t.locator('#th-toolbox button', { hasText: 'Manage students' }).count()) === 1, 'the Toolbox also holds Alliance Doctor, Manage students and links to quizzes, gods and crews');
  await t.screenshot({ path: `${SC}/3-toolbox.png`, fullPage: false });

  // ── A Toolbox link opens Island Approvals on the right tab and period
  await t.locator('#th-toolbox a[href*="tab=quizzes"]').click();
  await t.waitForSelector('#quiz-open');
  check((await t.inputValue('#period')) === 'Test' && /active/.test(await t.getAttribute('#tab-quizzes', 'class')), 'the quizzes link opens Island Approvals on the Quizzes tab for Test');
  await t.goBack(); await t.waitForSelector('#th-tracker .th-student');
  check(/Test period/.test(await t.textContent('#th-tracker h2')), 'coming back, the dashboard remembers the period');

  check(errs.length === 0, `no page errors${errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''}`);
  await br.close();
  await call(T, 'POST', '/teacher/island/reset-test', { confirm_period: 'Test' });
  console.log(results.join('\n'));
  const failed = results.filter(r => r.startsWith('✗')).length;
  console.log(`\n${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(1); });
