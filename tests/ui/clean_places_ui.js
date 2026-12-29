// The Place 1 builder in the browser, at a Chromebook's window (1366 × 620): the seven parts one at a time, the
// checklist, saving and getting unsaved words back, playing both actions, the scene when the place is built,
// sending, and the teacher reading and approving from the dashboard.
const ENV = require('../lib/env');
const { chromium } = require('playwright');
const { loadQuizContent } = require(ENV.REPO + '/routes/quizzes');
const { CHOICE } = require('../lib/place-sample');
const SC = ENV.SHOTS + '/place_shots'; require('fs').mkdirSync(SC, { recursive: true });
const B = ENV.BASE, results = []; const check = (ok, m) => { results.push((ok ? '✓ ' : '✗ ') + m); };
const call = async (t, m, p, b) => (await fetch(B + '/api' + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, body: b ? JSON.stringify(b) : undefined })).json();
const login = async (k, e) => (await call(null, 'POST', `/auth/${k}/login`, { email: e, password: ENV.PASSWORD })).token;
const MAP = 'data:image/png;base64,' + require('fs').readFileSync(ENV.REPO + '/public/images/classical/Psyche/palace_bg.png').toString('base64');
const key = {}; loadQuizContent(ENV.REPO + '/content/quizzes.json').quizzes.forEach(q => q.questions.forEach(x => { key[x.id] = x; }));
const pass = async (tok, k) => { const s = await call(tok, 'POST', `/quizzes/${k}/start`); const answers = {}; s.attempt.questions.forEach(q => { answers[q.id] = key[q.id].correct_idx.slice(); });
  return call(tok, 'POST', `/quizzes/attempts/${s.attempt.attempt_id}/submit`, { answers }); };

(async () => {
  const mail = `place${Date.now()}@test.local`;
  await call(null, 'POST', '/auth/student/register', { name: 'Student Place', email: mail, password: ENV.PASSWORD, class_period: 'Test' });
  const T = await login('teacher', 'teacher@test.local'), C = await login('student', mail), X = await login('student', 'stuX@test.local');
  await call(T, 'POST', '/teacher/island/reset-test', { confirm_period: 'Test' });
  await call(T, 'POST', '/teacher/home', { class_period: 'Test', island_home: true });
  await call(T, 'POST', '/teacher/quizzes/open', { class_period: 'Test', open: true, week: 1 });
  const idC = (await call(C, 'GET', '/island/me')).student.student_id;
  const br = await chromium.launch(), pages = [];
  async function open(tok, type, url) {
    const ctx = await br.newContext({ viewport: { width: 1366, height: 620 } }); const p = await ctx.newPage(); p.setDefaultTimeout(15000);
    p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') p.errs.push(m.text()); }); p.on('dialog', d => d.accept()); p.on('response', r => { if (r.status() >= 400) p.errs.push(r.status() + ' ' + r.url()); });
    await p.goto(B + '/index.html'); await p.evaluate(([t, ty]) => { localStorage.setItem('token', t); localStorage.setItem('userType', ty); if (ty === 'teacher') localStorage.setItem('user', JSON.stringify({ name: 'Test Teacher', type: 'teacher' })); }, [tok, type]);
    await p.goto(B + url); pages.push(p); return p;
  }
  const shot = (p, n) => p.screenshot({ path: `${SC}/${n}.png` });
  const saved = p => p.waitForFunction(() => document.getElementById('save-state').textContent === 'Saved');
  const left = p => p.textContent('#rail-title');
  const fits = p => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

  // ── Before it opens
  const x = await open(X, 'student', '/place_builder.html'); await x.waitForSelector('#not-open');
  check(/not open for your class yet/.test(await x.textContent('#fatal')), 'a real class period is told the builder is not open yet');
  const s = await open(C, 'student', '/place_builder.html'); await s.waitForSelector('#locked-line');
  check(/opens when you pass the quizzes for 2/.test(await s.textContent('#locked-line')) && /○ Zeus/.test(await s.textContent('#fatal')), 'before two quizzes: what is needed, and a way back');
  await call(C, 'POST', '/student/upload-map', { map_image: MAP });
  await call(C, 'PUT', '/island/trouble', { body: 'A goddess tore the great weaving in two, and nothing made on my island has held together since.' });
  await call(C, 'POST', '/island/trouble/submit'); await call(T, 'POST', `/teacher/island/troubles/${idC}/review`, { action: 'approve' });
  await pass(C, 'zeus'); await pass(C, 'hera');

  // ── From the island into the builder
  await s.goto(B + '/island.html'); await s.waitForSelector('#place-go');
  check((await s.textContent('#place-go')) === 'Build it' && /place_builder/.test(await s.getAttribute('#place-go', 'href')), 'the island\'s Place 1 row leads to the new builder');
  await s.click('#place-go'); await s.waitForSelector('#checklist'); await s.waitForSelector('#who');
  check(/Student Place · Test/.test(await s.textContent('#who')) && (await s.title()).startsWith('Student Place · '), 'the student\'s name is at the top and on the tab');
  check((await s.evaluate(() => document.body.className)) === 'px px-coast' && (await s.evaluate(() => getComputedStyle(document.querySelector('.top h1')).fontFamily)).includes('Press Start 2P'), 'the page has the pixel look');
  check((await s.textContent('.paper .step')) === 'Part 1 of 7: Location' && (await s.textContent('#part-ask')) === 'Where has the player arrived?' && (await left(s)) === '11 things left' && (await s.locator('#checklist > li').count()) === 7, 'it opens on part 1 of 7, with the checklist beside it');
  check(await fits(s) && (await s.evaluate(() => document.getElementById('rail').getBoundingClientRect().bottom <= innerHeight)), 'the part and the whole checklist fit a Chromebook window');
  await shot(s, '1-location');

  // Part 1: name and map
  await s.fill('#f-place_name', CHOICE.place_name);
  const box = await s.locator('#own-map').boundingBox(); await s.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.4); await s.waitForSelector('#spot');
  await s.focus('#own-map'); await s.keyboard.press('ArrowRight'); await s.keyboard.press('Shift+ArrowDown');
  const spot = await s.evaluate(() => { const d = document.getElementById('spot'); return [parseFloat(d.style.left), parseFloat(d.style.top)]; });
  check(Math.abs(spot[0] - 31) < 1.5 && Math.abs(spot[1] - 45) < 1.5, 'a tap marks the place on the student\'s own map, and the arrow keys move the marker');
  await saved(s); check((await s.getAttribute('#checklist > li[data-section="location"]', 'data-ok')) === '1' && (await left(s)) === '9 things left', 'the name and the spot tick part 1');
  await shot(s, '1b-location-done');

  // Part 2: the story, with the founding trouble above it
  await s.click('#part-next'); await s.waitForSelector('#f-story');
  check(/tore the great weaving/.test(await s.textContent('#trouble-note')) && /0 words\. Aim for 75 to 125\./.test(await s.textContent('#count-story')), 'part 2 shows the island\'s trouble above the story box');
  await s.fill('#f-story', 'You come down the cliff path.'); check(/Add|Write the arrival: at least 75 words \(you have 6\)/.test(await s.textContent('#checklist .todo')), 'the checklist says how many words are missing');
  await s.fill('#f-story', CHOICE.story); check((await s.getAttribute('#count-story', 'class')) === 'count ok' && /105 words/.test(await s.textContent('#count-story')), 'the counter turns green inside the limits');
  await s.click('#example-story summary'); check(/storm has circled my island/.test(await s.textContent('#example-story')), 'the finished example can be opened for this part'); await shot(s, '2-story');

  // A save that fails: the words stay, and come back after a reload
  await s.click('#example-story summary'); await saved(s);
  await s.route('**/api/places/mine/1', r => (r.request().method() === 'PUT' ? r.abort() : r.continue()));
  await s.fill('#f-story', CHOICE.story + ' KEPT');
  await s.waitForFunction(() => /Not saved yet/.test(document.getElementById('save-state').textContent)); await shot(s, '2b-not-saved');
  check(/Keep this page open/.test(await s.textContent('#save-state')), 'a failed save says so and keeps trying');
  await s.unroute('**/api/places/mine/1'); s.errs = s.errs.filter(e => !/ERR_FAILED|Failed to load resource/.test(e));
  s.removeAllListeners('dialog'); s.on('dialog', d => d.accept()); await s.reload(); await s.waitForSelector('#checklist'); await saved(s);
  check((await s.inputValue('#f-story')).endsWith(' KEPT') && /story$/.test(await s.evaluate(() => location.hash)) && (await call(C, 'GET', '/places/mine')).item.data.story.endsWith(' KEPT'), 'after a reload the unsaved words are back, on the same part, and saved');
  await s.fill('#f-story', CHOICE.story);

  // Part 3: the choice
  await s.click('#checklist > li[data-section="choice"] button'); await s.waitForSelector('#f-prompt');
  await s.click('.chips .chip >> nth=0'); check((await s.inputValue('#f-prompt')) === 'What do you do?', 'a starter fills in the question');
  await s.fill('#f-a_action', CHOICE.a_action); await s.fill('#f-b_action', CHOICE.a_action.toUpperCase());
  check(/two actions are the same/.test(await s.textContent('#checklist .todo')), 'two actions that are the same are caught');
  await s.fill('#f-b_action', CHOICE.b_action); await s.fill('#f-a_reason', CHOICE.a_reason);
  check(/reason a player might pick the second action/.test(await s.textContent('#checklist .todo')), 'each action needs a reason a player might pick it');
  await s.fill('#f-b_reason', CHOICE.b_reason); await shot(s, '3-choice');

  // Part 4: what happens
  await s.click('#part-next'); await s.waitForSelector('#f-a_result');
  check((await s.textContent('#label-a')) === CHOICE.a_action && (await s.textContent('#label-b')) === CHOICE.b_action, 'part 4 shows each action above its result');
  check(/what is different now because of this action/.test(await s.textContent('#act-a label[for="f-a_remember"]')) && /Who is with the player now\?/.test(await s.textContent('#remember-help-b')) && /again at Place 3/.test(await s.textContent('#remember-help-a')) && /^e\.g\. The boy is free/.test(await s.getAttribute('#f-a_remember', 'placeholder')),
    'each action is asked in one line what is different now, and told the line comes back at Place 3');
  for (const k of ['a_result', 'a_remember', 'b_result', 'b_remember']) await s.fill('#f-' + k, CHOICE[k]);
  check(await fits(s), 'the two results sit side by side'); await shot(s, '4-happens');

  // Parts 5 and 6
  await s.click('#part-next'); await s.fill('#f-discovery_name', CHOICE.discovery_name); await s.fill('#f-discovery_line', CHOICE.discovery_line);
  check(/The Olive Shuttle/.test(await s.textContent('#entry-preview')), 'part 5 shows the journal entry as the player will get it'); await shot(s, '5-discovery');
  await s.click('#part-next'); await s.waitForSelector('#f-myth');
  check(/What did you borrow from Greek mythology, and how did you change it/.test(await s.textContent('#part-ask')) && /Only you and your teacher see this/.test(await s.textContent('#part-help')), 'part 6 asks the one private question');
  await s.selectOption('#f-myth', 'Athena'); await s.fill('#f-borrowed', CHOICE.borrowed); await shot(s, '6-mythology');
  check((await left(s)) === '1 thing left' && !(await s.locator('input[id*=hint], textarea[id*=hint]').count()), 'one thing is left: to play it. Nowhere is a hint asked for');

  // ── Part 7: play both actions
  await s.click('#part-next'); await s.waitForSelector('#play-go'); await saved(s);
  check((await s.textContent('#play-go')) === 'Play my place' && (await s.locator('#played-list li[data-played="0"]').count()) === 2 && /built when you have played both/.test(await s.textContent('#status-box')), 'part 7 lists both actions as not played'); await shot(s, '7-play');
  await s.click('#play-go'); await s.waitForSelector('#next-piece');
  check((await s.evaluate(() => document.body.className)) === 'px px-village' && (await s.textContent('#play-name')) === CHOICE.place_name && /tore the great weaving/.test(await s.textContent('#play-trouble')), 'playing: the scene changes, with the island\'s trouble above the story');
  check((await s.locator('#story p').count()) === 1 && !(await s.locator('#challenge button').count()) && !(await s.isDisabled('#next-piece')), 'the story comes one short piece at a time, and the choice waits until it is read'); await shot(s, '8-reading');
  await s.click('#next-piece'); await s.click('#next-piece'); await s.waitForSelector('#challenge [data-choice="a"]');
  check((await s.locator('#story p').count()) === 3 && (await s.textContent('#play-prompt')) === 'What do you do?' && (await s.textContent('#challenge [data-choice="b"]')).trim() === CHOICE.b_action, 'with the story read, the question and both actions appear beside it'); await shot(s, '9-choice');
  await s.click('#challenge [data-choice="a"]'); await s.waitForSelector('#result');
  check(/spider climbs onto your wrist/.test(await s.textContent('#result')) && /The Olive Shuttle/.test(await s.textContent('#entry-card')) && /Only you see this/.test(await s.textContent('#remember-card')) && /What is different now: The cloth is mended/.test(await s.textContent('#remember-card')) && /comes back at Place 3/.test(await s.textContent('#remember-card')) && /one action played/.test(await s.textContent('#play-result')), 'the first action: its result, the journal entry, and the line saying what is different now');
  check(!(await s.locator('#built-show').count()), 'nothing is celebrated after one action'); await shot(s, '10-result');
  await s.click('#play-other'); await s.waitForSelector('#show-all'); await s.click('#show-all'); await s.waitForSelector('#challenge [data-choice="b"]');
  check(/✓/.test(await s.textContent('#challenge [data-choice="a"]')) && !/✓/.test(await s.textContent('#challenge [data-choice="b"]')), 'the action already played is ticked');
  await s.click('#challenge [data-choice="b"]'); await s.waitForSelector('#built-show'); await s.waitForTimeout(1100); await shot(s, '11-built');
  check(/PLACE 1 BUILT!/.test(await s.textContent('#built-show')) && /The Loom House/.test(await s.textContent('#built-show')) && (await s.textContent('#built-count')) === '1 OF 5 PLACES BUILT' && (await s.locator('#built-show .dots .on').count()) === 1, 'both actions played: the scene says Place 1 is built, 1 of 5');
  check(await s.evaluate(() => document.activeElement.id === 'built-close'), 'the keyboard is on Continue');
  await s.keyboard.press('Escape'); check(!(await s.locator('#built-show').count()) && /picture falls in a heap/.test(await s.textContent('#result')) && /This place is built/.test(await s.textContent('#play-result')), 'Escape closes it, and the second result is there to read');
  await s.click('#play-finish'); await s.waitForSelector('#play-done');
  check((await left(s)) === 'All done' && (await s.locator('#checklist > li[data-ok="1"]').count()) === 7 && /Built\. 1 of 5 places\./.test(await s.textContent('#status-box')), 'back in the builder everything is ticked');
  check((await s.isDisabled('#send-place')) && /Sending opens when 2 myths are finished/.test(await s.textContent('#place-pending')), 'sending waits for the myths, and says so'); await shot(s, '12-built-rail');

  // ── On the island: built counts at once, without the teacher
  await s.click('#leave'); await s.waitForSelector('#place-pin');
  check(/1 of 5/.test(await s.textContent('#places-line')) && /Place 1: The Loom House/.test(await s.textContent('#place-list')) && /Built\. You can send it once your myths are finished/.test(await s.textContent('#place-list')) && (await s.getAttribute('#place-list li', 'data-done')) === '1', 'the island counts the place as built before any approval'); await shot(s, '13-island');
  for (const k of ['zeus', 'hera']) await call(T, 'POST', '/teacher/credits/apply', { class_period: 'Test', kind: 'frame', item_key: k, out_of: 12, rows: [{ email: mail, score: 10 }] });
  for (const g of ['zeus', 'hera']) await call(C, 'POST', '/gods/shown', { god: g });
  await s.click('#place-pin'); await s.waitForURL(/place_builder/); await s.waitForSelector('#send-place:not([disabled])'); check(true, 'the marker on the map opens the builder, and sending is open once two myths are finished');
  await s.click('#send-place'); await s.waitForFunction(() => /with your teacher/.test(document.getElementById('status-box').textContent));
  check(!(await s.locator('#send-place').count()), 'sent: the button is gone and the place is with the teacher');

  // ── The teacher reads it and approves it from the dashboard
  const t = await open(T, 'teacher', '/teacher.html'); await t.waitForSelector('.th-wait[data-kind="place"]');
  check((await t.textContent('#th-count-places')).includes('1') && /Student Place · The Loom House/.test(await t.textContent('.th-wait[data-kind="place"]')) && /Place 1 of their island, built/.test(await t.textContent('.th-wait[data-kind="place"]')), 'the teacher\'s dashboard lists the place under Waiting on you');
  await t.click('.th-wait[data-kind="place"] .th-approve'); await t.waitForSelector('.th-wait[data-kind="place"] .th-text');
  check(/Read Student Place's place first/.test(await t.textContent('#th-flash')) && (await call(C, 'GET', '/places/mine')).item.status === 'submitted', 'Approve opens the place to read first');
  check(/Second action: Leave the loom alone/.test(await t.textContent('.th-wait[data-kind="place"] .th-text')) && /Borrowed from Athena/.test(await t.textContent('.th-wait[data-kind="place"] .th-text')), 'the reading has both actions and the private lines'); await t.locator('.th-wait[data-kind="place"]').scrollIntoViewIfNeeded(); await shot(t, '14-teacher');
  // the student changes it while it is open on the teacher's screen
  await call(C, 'PUT', '/places/mine/1', { data: { ...CHOICE, x: 31, y: 45, b_remember: 'The cloth is ruined and the spider stays behind in the dust.' } });
  await t.click('.th-wait[data-kind="place"] .th-approve'); await t.waitForSelector('.th-changed');
  check(/changed this place after you opened it/.test(await t.textContent('#th-flash')) && /stays behind in the dust/.test(await t.textContent('.th-wait[data-kind="place"] .th-text')) && (await call(C, 'GET', '/places/mine')).item.status === 'submitted', 'a place changed while it was open is not approved; the new wording is shown');
  t.errs = t.errs.filter(e => !/409/.test(e)); await shot(t, '15-teacher-changed');
  await t.click('.th-wait[data-kind="place"] .th-approve'); await t.waitForFunction(() => !document.querySelector('.th-wait[data-kind="place"]'));
  check((await call(C, 'GET', '/places/mine')).item.status === 'approved' && /Approved: Student Place, The Loom House/.test(await t.textContent('#th-flash')), 'read again, it is approved');

  // ── After approval: a change waits for review
  await s.reload(); await s.waitForSelector('#status-box');
  check(/Built and approved/.test(await s.textContent('#status-box')) && /play$/.test(await s.evaluate(() => location.hash) || 'play') , 'the student sees it approved');
  await s.click('#checklist > li[data-section="happens"] button'); await s.fill('#f-a_result', CHOICE.a_result + ' The spider hums as it works.');
  await s.waitForFunction(() => /Play both actions again/.test(document.getElementById('status-box').textContent));
  check((await left(s)) === '1 thing left' && /play/.test(await s.getAttribute('#checklist > li[data-ok="0"]', 'data-section')), 'a change a player would read asks for both plays again'); await shot(s, '16-changed');
  await s.click('#checklist > li[data-section="play"] button'); await s.click('#play-go'); await s.click('#show-all'); await s.click('#challenge [data-choice="a"]'); await s.waitForSelector('#result');
  await s.click('#play-other'); await s.click('#show-all'); await s.click('#challenge [data-choice="b"]'); await s.waitForSelector('#play-result.good');
  check(!(await s.locator('#built-show').count()), 'the scene plays only the first time a place is built');
  await s.click('#play-finish'); await s.waitForSelector('#send-place');
  check(/Classmates keep the approved one/.test(await s.textContent('#status-box')) && (await s.textContent('#send-place')) === 'Send my change to my teacher', 'the change is built and waits to be sent'); await shot(s, '17-unsent');
  await s.click('#send-place'); await s.waitForFunction(() => /with your teacher/.test(document.getElementById('status-box').textContent));
  await t.evaluate(() => window.teacherHomeCheck()); await t.waitForSelector('.th-wait[data-kind="place"]');
  check(/a change to Place 1, which you approved/.test(await t.textContent('.th-wait[data-kind="place"]')), 'the teacher sees it as a change to an approved place');
  check(!(await t.locator('.th-wait[data-kind="place"] .th-text').count()), 'it comes back closed, to be read again');
  await t.click('.th-wait[data-kind="place"] .th-read'); check(/Changed: what happens after the first action\./.test(await t.textContent('.th-wait[data-kind="place"] .th-text')), 'and which part changed');

  // ── The teacher's own login, and a narrow window
  const tp = await open(T, 'teacher', '/place_builder.html'); await tp.waitForSelector('#fatal p'); check(/log in as a student in Test Period/.test(await tp.textContent('#fatal')), 'the teacher is told to try it as a Test student');
  await s.setViewportSize({ width: 600, height: 800 }); await s.click('#checklist > li[data-section="happens"] button');
  check(await fits(s) && await s.evaluate(() => document.getElementById('section').getBoundingClientRect().bottom <= document.getElementById('rail').getBoundingClientRect().top + 1), 'a narrow window stacks the part above the checklist with no sideways scrolling'); await shot(s, '18-narrow');

  for (const p of pages) check(p.errs.length === 0, 'no page errors' + (p.errs.length ? ': ' + p.errs.join(' | ') : ''));
  await call(T, 'POST', '/teacher/island/reset-test', { confirm_period: 'Test' });
  await br.close(); results.forEach(r => console.log(r));
  const failed = results.filter(r => r.startsWith('✗')).length; console.log(`\n${failed} failed`); process.exit(failed ? 1 : 0);
})().catch(e => { results.forEach(r => console.log(r)); console.log('CRASH', e); process.exit(1); });
