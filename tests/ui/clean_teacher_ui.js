// The teacher dashboard as the teacher gets it ("teacher": "clean" in content/island_page.json), in the browser:
// what is waiting, this week, the class, the Fate Wheel button, More tools, and one student beside the list.
// Nothing from the old page is removed: its cards and boxes are counted under More tools.
const ENV = require('../lib/env');
const { chromium } = require('playwright');
const { loadQuizContent } = require(ENV.REPO + '/routes/quizzes');
const { CHOICE } = require('../lib/place-sample');
const SC = ENV.SHOTS + '/teacher_shots'; require('fs').mkdirSync(SC, { recursive: true });
const B = ENV.BASE, results = []; const check = (ok, m) => { results.push((ok ? '✓ ' : '✗ ') + m); };
const call = async (t, m, p, b) => (await fetch(B + '/api' + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, body: b ? JSON.stringify(b) : undefined })).json();
const login = async (k, e) => (await call(null, 'POST', `/auth/${k}/login`, { email: e, password: ENV.PASSWORD })).token;
const MAP = 'data:image/png;base64,' + require('fs').readFileSync(ENV.REPO + '/public/images/classical/Psyche/palace_bg.png').toString('base64');
const key = {}; loadQuizContent(ENV.REPO + '/content/quizzes.json').quizzes.forEach(q => q.questions.forEach(x => { key[x.id] = x; }));
const take = async (tok, k, right) => { const s = await call(tok, 'POST', `/quizzes/${k}/start`); const answers = {}; s.attempt.questions.forEach(q => { const ok = key[q.id].correct_idx; answers[q.id] = right ? ok.slice() : [q.options.map(o => o.i).find(i => !ok.includes(i))]; });
  return call(tok, 'POST', `/quizzes/attempts/${s.attempt.attempt_id}/submit`, { answers }); };

(async () => {
  const stamp = Date.now(), mailA = `teachA${stamp}@test.local`, mailB = `teachB${stamp}@test.local`;
  await call(null, 'POST', '/auth/student/register', { name: 'Ada Lovelace', email: mailA, password: ENV.PASSWORD, class_period: 'Test' });
  await call(null, 'POST', '/auth/student/register', { name: 'Ben Zephyr', email: mailB, password: ENV.PASSWORD, class_period: 'Test' });
  const T = await login('teacher', 'teacher@test.local'), A = await login('student', mailA), Bn = await login('student', mailB);
  await call(T, 'POST', '/teacher/island/reset-test', { confirm_period: 'Test' });
  await call(T, 'POST', '/teacher/home', { class_period: 'Test', island_home: true });
  await call(T, 'POST', '/teacher/home', { class_period: '1st', island_home: false });
  for (const w of [1, 2, 3]) await call(T, 'POST', '/teacher/quizzes/open', { class_period: 'Test', open: false, week: w });
  const idA = (await call(A, 'GET', '/island/me')).student.student_id;
  // Ada: a map, an approved trouble
  await call(A, 'POST', '/student/upload-map', { map_image: MAP });
  await call(A, 'PUT', '/island/trouble', { body: 'A goddess tore the great weaving in two, and nothing made on my island has held together since.' });
  await call(A, 'POST', '/island/trouble/submit'); await call(T, 'POST', `/teacher/island/troubles/${idA}/review`, { action: 'approve' });

  const br = await chromium.launch(), pages = [];
  const ctx = await br.newContext({ viewport: { width: 1366, height: 768 } }), t = await ctx.newPage(); t.setDefaultTimeout(15000); pages.push(t);
  t.errs = []; t.on('pageerror', e => t.errs.push(e.message)); t.on('console', m => { if (m.type() === 'error') t.errs.push(m.text()); }); t.on('dialog', d => d.accept()); t.on('response', r => { if (r.status() >= 400) t.errs.push(r.status() + ' ' + r.url()); });
  await t.goto(B + '/index.html'); await t.evaluate(tok => { localStorage.setItem('token', tok); localStorage.setItem('userType', 'teacher'); localStorage.setItem('user', JSON.stringify({ name: 'Test Teacher', type: 'teacher' })); localStorage.removeItem('teacherHomePeriod'); }, T);
  await t.goto(B + '/teacher.html'); await t.waitForSelector('#th-tracker');
  const shot = n => t.screenshot({ path: `${SC}/${n}.png` });
  const fresh = async () => { await t.evaluate(() => window.teacherHomeCheck()); };
  const text = sel => t.textContent(sel);

  // ── The front page: four things, and no wall of cards
  check((await t.locator('#th-waiting:visible, #th-week:visible, #th-tracker:visible').count()) === 3 && await t.isVisible('#th-fate') && await t.isVisible('#th-open-more'), 'the page opens on what is waiting, this week and the class, with the Fate Wheel and More tools in the bar');
  check((await t.locator('.action-card:visible').count()) === 0 && !(await t.isVisible('.quick-actions')) && !(await t.isVisible('#th-toolbox')) && !(await t.isVisible('#th-old')), 'no card or old box is on the page until More tools is opened');
  check((await t.locator('.action-card').count()) === 20 && (await t.locator('#old-cards .action-card').count()) === 13 && (await t.locator('#journey-logs .action-card').count()) === 4 && (await t.locator('#th-spare .action-card').count()) === 3, 'all twenty cards of the old page are still in it: thirteen and the four logs under Last year, three with links of their own');
  const tiles = (await t.locator('#th-waiting [id^="th-count-"]').evaluateAll(n => n.map(x => x.id.replace('th-count-', '')))).join();
  check(tiles === 'places,troubles,locked,wait', 'Waiting on you counts only what this year uses: ' + tiles);
  const heads = (await t.locator('#th-tracker th').allInnerTexts()).map(x => x.replace(/[▲▼]/g, '').trim()).join('|');
  check(heads === 'Student|Period|Map|Trouble|Myths this week|Place 1|Gods|Points', 'the class list has the student page\'s columns, with gods, and none for crews, pieces or the town: ' + heads);
  await shot('1-front');

  // ── This week: open a week from the dashboard; a period still on last year's dashboard is flagged
  await t.click('.th-period[data-period="Test"]'); await t.waitForFunction(() => document.querySelectorAll('.th-week').length === 1 && document.querySelector('.th-week[data-period="Test"]'));
  check((await t.locator('.th-week').count()) === 1 && /no quizzes are open yet/.test(await text('.th-week-open')) && (await text('.th-open-week')) === 'Open week 1\'s quizzes', 'with a period chosen, This week has its one line: nothing open, and a button for week 1');
  await t.click('.th-open-week'); await t.waitForFunction(() => /week 1 is open/.test(document.querySelector('.th-week-open').textContent));
  check(/Zeus, Hera, Athena and Prometheus/.test(await text('.th-week-open')) && (await text('.th-open-week')) === 'Open week 2\'s quizzes' && /Week 1's quizzes are open for Test period/.test(await text('#th-flash'))
    && (await call(A, 'GET', '/quizzes')).quizzes.find(q => q.key === 'zeus').state === 'ready', 'one press opens week 1 for that period, and the students have it');
  await t.click('.th-period[data-period=""]'); await t.waitForSelector('.th-week[data-period="1st"]');
  check(/still open on last year's dashboard/.test(await text('.th-week[data-period="1st"] .th-week-home')) && !(await t.locator('.th-week[data-period="Test"] .th-week-home').count()), 'a period that still opens on last year\'s dashboard says so; Test Period does not');
  await t.click('.th-week[data-period="1st"] .th-home-on'); await t.waitForFunction(() => !document.querySelector('.th-week[data-period="1st"] .th-week-home'));
  check((await call(T, 'GET', '/teacher/home')).periods.find(p => p.class_period === '1st').island_home === true, 'and one press switches that period to the island');
  await call(T, 'POST', '/teacher/home', { class_period: '1st', island_home: false });
  await t.click('.th-period[data-period="Test"]'); await t.waitForFunction(() => document.querySelectorAll('.th-week').length === 1);

  // ── The class follows the students' work
  await call(T, 'POST', '/teacher/quizzes/settings', { class_period: 'Test', cooldown_minutes: 0 });
  await take(A, 'zeus', true); await take(A, 'hera', true); await take(Bn, 'zeus', false); await take(Bn, 'zeus', false);
  await call(A, 'PUT', '/places/mine/1', { data: CHOICE }); await fresh();
  const cell = (name, col) => t.textContent(`tr[data-student="${name}"] td[data-col="${col}"]`);
  check(/0 of 2\s+\+2 to score/.test(await cell('Ada Lovelace', 'myths')) && (await cell('Ada Lovelace', 'place')) === 'writing' && (await cell('Ben Zephyr', 'place')) === 'not started' && /🔒/.test(await cell('Ben Zephyr', 'points')), 'two quizzes passed and nothing scored shows as "+2 to score"; a draft shows as writing; a locked quiz is marked');
  check(/2 with a quiz passed and nothing scored|1 with a quiz passed and nothing scored/.test(await text('.th-week-counts')), 'This week says how many students are waiting on a score');
  for (const k of ['zeus', 'hera']) await call(T, 'POST', '/teacher/credits/apply', { class_period: 'Test', kind: 'frame', item_key: k, out_of: 12, rows: [{ email: mailA, score: 10 }] });
  for (const side of ['a', 'b']) await call(A, 'POST', '/places/mine/1/play', { choice: side });
  await call(A, 'POST', '/places/mine/1/submit'); await fresh();
  check(/2 of 2/.test(await cell('Ada Lovelace', 'myths')) && (await cell('Ada Lovelace', 'place')) === 'with you' && /2 of 13/.test(await cell('Ada Lovelace', 'gods')), 'scored and sent: 2 of 2 myths, Place 1 with you, 2 of 13 gods');
  const counts = await t.locator('.th-week-counts [data-count]').evaluateAll(n => Object.fromEntries(n.map(x => [x.dataset.count, parseInt(x.textContent, 10)])));
  check(counts.myths === 1 && counts.built === 1 && counts.sent === 1 && counts.approved === 0, 'This week counts them: ' + JSON.stringify(counts));
  await t.click('.th-sort[data-key="place"]'); check((await t.locator('tr.th-student').first().getAttribute('data-student')) === 'Ada Lovelace', 'sorting by Place 1 puts the furthest along first');
  await t.click('.th-sort[data-key="place"]'); check((await t.locator('tr.th-student').first().getAttribute('data-student')) !== 'Ada Lovelace', 'and again, whoever is behind');
  await t.click('.th-sort[data-key="name"]');
  // find a student
  await t.fill('#th-find', 'zeph');
  check((await t.locator('tr.th-student:visible').count()) === 1 && await t.isVisible('tr[data-student="Ben Zephyr"]') && await t.evaluate(() => document.activeElement.id === 'th-find'), 'the search box narrows the list as you type, and keeps the cursor');
  await t.fill('#th-find', 'nobody'); check(await t.isVisible('#th-find-none'), 'a name nobody has says so'); await t.fill('#th-find', '');
  await shot('2-class');

  // ── One student beside the list: what their island says, their place, their quizzes, the fixes
  await t.click('tr[data-student="Ada Lovelace"] .th-name'); await t.waitForSelector('#th-student-next');
  const hers = (await call(A, 'GET', '/island/pulse')).next_step.text;
  check((await text('#th-student-next')) === hers && /built and with your teacher/.test(hers), 'the panel shows the same Next line the student sees: ' + hers);
  check(/Ada Lovelace/.test(await text('#th-student-name')) && await t.isVisible('#th-tracker') && (await t.getAttribute('#th-student-island', 'href')) === '/island.html?student=' + idA, 'it opens beside the list, with a button to visit her island');
  check(/2 of 2 myths finished/.test(await text('#th-student-week')) && (await t.locator('.th-student-myth').count()) === 4 && /✓ quiz/.test(await text('.th-student-myth[data-myth="zeus"]')) && /✓ Comprehension Connection/.test(await text('.th-student-myth[data-myth="zeus"]')), 'her week is there, myth by myth');
  check(/The Loom House\. Built, and waiting on you/.test(await text('#th-student-place-line')) && /Second action: Leave the loom alone/.test(await text('#th-student-place')) && /tore the great weaving/.test(await text('#th-student-trouble')), 'her place can be read here, with her founding trouble');
  await shot('3-student');
  // approve from the panel: refused if she changed it meanwhile, then accepted
  await call(A, 'PUT', '/places/mine/1', { data: { ...CHOICE, b_remember: 'The cloth is ruined and the spider stays behind in the dust.' } });
  await t.click('#th-student-approve'); await t.waitForFunction(() => /changed this place after you opened it/.test(document.getElementById('th-student-msg').textContent));
  await t.waitForFunction(() => /stays behind in the dust/.test(document.getElementById('th-student-place').textContent));
  check((await call(A, 'GET', '/places/mine')).item.status === 'submitted', 'a place changed while it was open is not approved from the panel either; the new wording loads'); t.errs = t.errs.filter(e => !/409/.test(e));
  await t.click('#th-student-approve'); await t.waitForFunction(() => /Built and approved/.test(document.getElementById('th-student-place-line').textContent));
  check((await cell('Ada Lovelace', 'place')) === '✓ approved' && !(await t.locator('.th-wait[data-kind="place"]').count()) && /stays behind/.test(await text('#th-student-place')), 'approved from the panel: the list and Waiting on you follow, and the place can still be read');
  // a draft that is ahead of the built place
  await call(A, 'PUT', '/places/mine/1', { data: { ...CHOICE, a_result: CHOICE.a_result + ' The spider hums as it works.' } }); await fresh();
  await t.waitForSelector('#th-student-draft'); check(/What they are changing/.test(await text('#th-student-draft summary')) && /hums as it works/.test(await t.locator('#th-student-draft').textContent()) && !/hums/.test(await text('#th-student-place')), 'a change she has not built yet is shown apart from the approved place');
  // points
  await t.fill('#th-student-amount', '5'); await t.click('#th-student-adjust'); check(/Add a short reason/.test(await text('#th-student-msg')), 'adjusting points needs a reason');
  await t.fill('#th-student-reason', 'Helped set up the room'); await t.click('#th-student-adjust'); await t.waitForFunction(() => /Added 5/.test(document.getElementById('th-student-msg').textContent));
  const pts = (await call(T, 'GET', '/teacher/dashboard/student/' + idA)).points.earned;
  check(pts > 5 && (await text('#th-student-msg')).includes('Balance is now ' + pts) && (await text('#th-student-points')).startsWith(pts + ' earned') && (await cell('Ada Lovelace', 'points')).startsWith(String(pts)), 'points are adjusted beside the student, and the list follows (' + pts + ')');
  // another student: a locked quiz, its tries, unlock
  await t.click('tr[data-student="Ben Zephyr"] .th-name'); await t.waitForFunction(() => /Ben Zephyr/.test(document.getElementById('th-student-name').textContent)); await t.waitForSelector('.th-student-quiz[data-quiz="zeus"]');
  check(/locked · 2 tries/.test(await text('.th-student-quiz[data-quiz="zeus"]')) && /Not started/.test(await t.locator('#th-student').textContent()), 'another name swaps the panel: his Zeus quiz is locked after two tries');
  await t.click('.th-tries[data-quiz="zeus"]'); await t.waitForSelector('.th-tries-list ul'); check(/Try 2: 0 of 5/.test(await text('.th-tries-list')) && /Chose: \S/.test(await text('.th-tries-list')), 'his tries, with what he missed');
  await shot('4-quiz');
  await t.click('.th-student-unlock[data-quiz="zeus"]'); await t.waitForFunction(() => /Unlocked the Zeus quiz/.test(document.getElementById('th-student-msg').textContent));
  check((await call(Bn, 'GET', '/quizzes')).quizzes.find(q => q.key === 'zeus').state === 'ready' && !/🔒/.test(await cell('Ben Zephyr', 'points')), 'unlocked from the panel');
  await t.click('#th-student-edit'); await t.waitForSelector('#edit-student-modal.show'); check((await t.inputValue('#edit-student-name')) === 'Ben Zephyr', 'name, period or password opens last year\'s edit box for this student');
  await t.keyboard.press('Escape'); check(await t.isVisible('#th-student'), 'Escape leaves the panel alone while that box is open'); await t.evaluate(() => closeEditStudentModal());
  await t.keyboard.press('Escape'); check(!(await t.isVisible('#th-student')) && await t.evaluate(() => document.activeElement.classList.contains('th-name')), 'Escape closes the panel and returns to the name');

  // ── The Fate Wheel: one press, last year's wheel as it was
  await t.click('#th-fate'); await t.waitForSelector('#fate-wheel-modal.show'); check(true, 'the Fate Wheel opens from the front page'); await shot('5-wheel');
  await t.evaluate(() => document.getElementById('fate-wheel-modal').classList.remove('show'));

  // ── More tools: four groups, and everything from the old page
  await t.click('#th-open-more'); await t.waitForSelector('#th-toolbox');
  const groups = (await t.locator('#th-toolbox .th-group > div:first-child').allInnerTexts()).join('|');
  check(groups === 'Show the class|Reading practice|Fix|Set-up and progress', 'More tools has four groups: ' + groups);
  check(/Oracle Trials and Labyrinth Logic/.test(await text('#th-g-reading')) && /World map, Test period/.test(await text('#th-g-show')) && /Bring in scores/.test(await text('#th-g-setup')) && /Reset Test Period/.test(await text('#th-g-fix')), 'Oracle and Labyrinth, the world map, scores and the Test reset are each one press away');
  check(/crews/.test(await text('#th-off')) && /settlement/.test(await text('#th-off')) && !(await t.locator('#th-g-crews, #th-g-settlement, #th-grant-go').count()) && /Island Approvals, every tab/.test(await text('#th-g-setup')), 'tools for features students do not see are put away, and the page says so and how to reach them');
  check(/Last year \(22 tools and boxes/.test(await text('#th-old-summary')) && await t.isVisible('#th-old-summary') && !(await t.isVisible('#old-cards')), 'Last year is there, closed, with all 22 cards and boxes');
  await shot('6-more');
  await t.click('#th-old-summary'); check((await t.locator('#old-cards .action-card:visible').count()) === 13 && (await t.locator('#journey-logs .action-card:visible').count()) === 4 && /Revenge/.test(await text('#old-cards')) && /Gods & Monsters/.test(await text('#old-cards')), 'opened, it shows them: Revenge and Gods & Monsters among them');
  await t.locator('#old-cards .action-card[onclick*="openGradeOverviewModal"]').click(); await t.waitForSelector('#grade-overview-modal.show'); check(true, 'and a card from last year still opens its screen');
  await t.evaluate(() => document.getElementById('grade-overview-modal').classList.remove('show')); await shot('7-last-year');
  // the adjuster under Fix still works
  await t.selectOption('#th-adjust-student', { label: await t.locator('#th-adjust-student option', { hasText: 'Ben Zephyr' }).first().textContent() });
  await t.fill('#th-adjust-amount', '3'); await t.fill('#th-adjust-reason', 'Returned a lost book'); await t.click('#th-adjust-go'); await t.waitForSelector('#th-adjust-undo');
  check(/Ben Zephyr: added 3/.test(await text('#th-adjust-msg')), 'the points adjuster is under Fix, with Undo');
  await t.click('#th-open-more'); check(!(await t.isVisible('#th-toolbox')) && !(await t.isVisible('#th-old')), 'More tools closes again');

  // ── A narrow window
  await t.setViewportSize({ width: 700, height: 800 }); await t.click('tr[data-student="Ada Lovelace"] .th-name'); await t.waitForSelector('#th-student-next');
  check(await t.evaluate(() => document.getElementById('th-student').getBoundingClientRect().width <= innerWidth), 'on a narrow window the panel fits the screen'); await t.click('#th-student-close');

  t.errs = t.errs.filter(e => !/favicon/.test(e));
  for (const p of pages) check(p.errs.length === 0, 'no page errors' + (p.errs.length ? ': ' + p.errs.slice(0, 4).join(' | ') : ''));
  await call(T, 'POST', '/teacher/island/reset-test', { confirm_period: 'Test' });
  for (const w of [1, 2, 3]) await call(T, 'POST', '/teacher/quizzes/open', { class_period: 'Test', open: false, week: w });
  await br.close(); results.forEach(r => console.log(r));
  const failed = results.filter(r => r.startsWith('✗')).length; console.log(`\n${failed} failed`); process.exit(failed ? 1 : 0);
})().catch(e => { results.forEach(r => console.log(r)); console.log('CRASH', e); process.exit(1); });
