// Launch set P6 browser test: the row of thirteen gods on a student's island, what each god
// still needs, a god lighting up without a reload, the row as a classmate and the world map
// show it, and the teacher's Gods tab (frames, the setting, ticks on an approved piece).
const ENV = require('../lib/env');
const { chromium } = require('playwright');
const { loadQuizContent } = require(ENV.REPO + '/routes/quizzes');
const SC = ENV.SHOTS + '/p6_gods_shots';
require('fs').mkdirSync(SC, { recursive: true });
const B = ENV.BASE;
const call = async (t, m, p, b) => (await fetch(B + '/api' + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, body: b ? JSON.stringify(b) : undefined })).json();
const login = async (k, e) => (await call(null, 'POST', `/auth/${k}/login`, { email: e, password: ENV.PASSWORD })).token;
const results = []; const check = (ok, m) => { results.push((ok ? '✓ ' : '✗ ') + m); };
const MAP = 'data:image/png;base64,' + require('fs').readFileSync(ENV.REPO + '/public/images/classical/Psyche/palace_bg.png').toString('base64');
const key = {}; loadQuizContent(ENV.REPO + '/content/quizzes.json').quizzes.forEach(q => q.questions.forEach(x => { key[x.id] = x; }));
const words = n => Array.from({ length: n }, (_, i) => 'word' + i).join(' ');

(async () => {
  const T = await login('teacher', 'teacher@test.local');
  const [A, Bt, C] = await Promise.all(['A', 'B', 'C'].map(l => login('student', `stu${l}@test.local`)));
  await call(T, 'POST', '/teacher/island/reset-test', { confirm_period: 'Test' });
  await call(T, 'POST', '/teacher/home', { class_period: 'Test', island_home: true });
  await call(A, 'POST', '/student/upload-map', { map_image: MAP });
  const idA = (await call(A, 'GET', '/island/me')).student.student_id;
  // A passes the Zeus quiz: one of the two ways Zeus needs
  await call(T, 'POST', '/teacher/quizzes/open', { class_period: 'Test', open: true, quiz_key: 'zeus' });
  const att = (await call(A, 'POST', '/quizzes/zeus/start')).attempt;
  const answers = {}; att.questions.forEach(q => { answers[q.id] = key[q.id].correct_idx.slice(); });
  await call(A, 'POST', `/quizzes/attempts/${att.attempt_id}/submit`, { answers });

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
  const lit = p => p.locator('#gods-row .god-coin.lit').count();

  // ── The island: thirteen dim gods, and what Zeus still needs
  const a = await open(A, 'student', '/island.html');
  await a.waitForSelector('#gods-row .god-coin');
  check((await a.locator('#gods-row .god-coin').count()) === 13 && (await lit(a)) === 0 && (await a.textContent('#gods-count')) === '0 of 13 won', 'the island shows a row of 13 gods, all dim: "0 of 13 won"');
  check(/Your gods/.test(await a.textContent('#gods-row h2')) && /Choose a god to see how to win it/.test(await a.textContent('#god-detail')), 'the row says to choose a god');
  check(await a.locator('#gods-row .god-coin[data-god="prometheus"] img').evaluate(i => i.complete && i.naturalWidth > 0) && await a.locator('#gods-row .god-coin[data-god="zeus"] img').evaluate(i => i.complete && i.naturalWidth > 0), 'the pictures load (Zeus, Prometheus)');
  await a.locator('#gods-row .god-coin[data-god="zeus"]').click();
  check(/Zeus: do 2 of these to win Zeus\. The one marked required must be one of them\. You have done 1; 1 to go\./.test(await a.textContent('#god-detail')) && (await a.locator('#god-detail .god-ways li[data-required="1"]').count()) === 1 && /Pass the Zeus quiz\. \(required\)/.test(await a.locator('#god-detail .god-ways li[data-required="1"]').textContent()) && (await a.locator('#god-detail .god-ways li').count()) === 3 && (await a.locator('#god-detail .god-ways li.done').count()) === 1
    && /Pass the Zeus quiz/.test(await a.locator('#god-detail .god-ways li.done').textContent()), `choosing Zeus: "${(await a.textContent('#god-detail strong')).trim()}" with the quiz ticked`);
  await a.screenshot({ path: `${SC}/1-island-zeus-one-of-two.png` });
  await a.locator('#gods-row .god-coin[data-god="ares"]').click();
  check(/Ares: do 2 of these/.test(await a.textContent('#god-detail')) && /side quest "Ares: The Children of Aphrodite and Ares"/.test(await a.textContent('#god-detail')) && /Pass the Ares quiz\. \(required\)/.test(await a.textContent('#god-detail')) && (await a.locator('#god-detail .god-ways li').count()) === 2, 'choosing Ares names his quiz (required) and his side quest');

  // ── Teacher: the Gods tab; mark the Zeus frame for A
  const t = await open(T, 'teacher', '/island_review.html');
  await t.click('#tab-gods');
  await t.waitForFunction(() => /Choose a period/.test(document.getElementById('main').textContent));
  await t.selectOption('#period', 'Test'); await t.waitForSelector('#gods-table .gods-student');
  check(/passing its quiz and doing 1 other item/.test(await t.textContent('#gods-rule')) && /The quiz is required\./.test(await t.textContent('#gods-rule')) && /Hades: quiz, plus side quest\./.test(await t.textContent('#gods-rule')) && /Ares: quiz, plus side quest\./.test(await t.textContent('#gods-rule')), 'the Gods tab states the rule (the quiz plus one other), with Hades and Ares');
  check(/OFF$/.test(await t.textContent('#gods-setting')), 'the loosening setting is off');
  const cellT = god => t.locator(`.gods-student[data-student="Student A"] .god-cell[data-god="${god}"]`);
  check((await cellT('zeus').textContent()) === '1/2' && /quiz \(required\) ✓ · frame ○/.test(await cellT('zeus').getAttribute('title')) && (await cellT('hera').textContent()) === '·', "the table shows A's Zeus at 1/2 (quiz done)");
  check((await t.locator('#gods-frame option').count()) === 10 && (await t.inputValue('#gods-frame')) === 'zeus', 'ten frames to choose from; Zeus first');
  await t.locator('.frame-student[data-student="Student A"] input').check();
  await t.waitForFunction(() => (document.querySelector('.gods-student[data-student="Student A"] .god-cell[data-god="zeus"]') || {}).textContent === '★');
  check(/^1 of \d+ done$/.test(await t.textContent('#gods-frame-count')) && (await t.textContent('.gods-student[data-student="Student A"] .gods-won')) === '1 of 13', 'ticking A for the Zeus frame lights Zeus in the table');
  await t.screenshot({ path: `${SC}/2-teacher-gods.png`, fullPage: true });

  // ── The island says so without a reload
  await a.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await a.waitForFunction(() => /You won Zeus/.test(document.getElementById('island-news').textContent));
  check((await lit(a)) === 1 && (await a.locator('#gods-row .god-coin[data-god="zeus"]').getAttribute('data-won')) === '1' && (await a.textContent('#gods-count')) === '1 of 13 won', `the island news: "${(await a.textContent('#island-news li')).trim()}" and Zeus is lit`);
  await a.locator('#gods-row .god-coin[data-god="zeus"]').click();
  check(/Zeus is won\./.test(await a.textContent('#god-detail')), 'choosing Zeus now says "Zeus is won."');
  await a.screenshot({ path: `${SC}/3-island-zeus-won.png` });

  // ── A narrow screen
  const phone = await open(A, 'student', '/island.html', { width: 390, height: 800 });
  await phone.waitForSelector('#gods-row .god-coin');
  check(await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'on a phone-width screen the row wraps and nothing runs off the side');
  await phone.screenshot({ path: `${SC}/4-phone.png` });

  // ── A crewmate sees the row, lit or dim only
  const b = await open(Bt, 'student', '/island.html?student=' + idA);
  await b.waitForSelector('#gods-row .god-coin');
  check(/Student A.s gods/.test(await b.textContent('#gods-row h2')) && (await lit(b)) === 1 && (await b.locator('#gods-row button.god-coin').count()) === 0 && (await b.locator('#god-detail').count()) === 0, "crewmate B sees A's row with Zeus lit, and nothing to click");

  // ── The world map: the whole period's gods, with no ranking
  const c = await open(C, 'student', '/world.html');
  await c.waitForSelector('#pantheon-card .god-line');
  const lineA = c.locator('.god-line[data-student="Student A"]'), lineB = c.locator('.god-line[data-student="Student B"]');
  check((await lineA.locator('.god-coin').count()) === 13 && (await lineA.locator('.god-coin.lit').count()) === 1 && (await lineB.locator('.god-coin.lit').count()) === 0, 'the world map shows C that A has one god lit and B none');
  check((await c.locator('#pantheon-card .god-line').count()) >= 9 && (await c.locator('.crew-gods h3').allTextContents()).includes('Test Argonauts') && (await c.locator('.god-line.me').getAttribute('data-student')) === 'Student C', 'every student of the period is listed by crew, and my own line is marked');
  const names = await c.locator('.crew-gods[data-crew="Test Minoans"] .god-line').evaluateAll(ls => ls.map(l => l.dataset.student));
  check(JSON.stringify(names) === JSON.stringify(names.slice().sort()) && !/\d+ of 13/.test(await c.textContent('#pantheon-card')), 'names are in ABC order within a crew, and no counts are shown');
  await c.screenshot({ path: `${SC}/5-world.png`, fullPage: true });

  // ── Approving a piece: tick the gods written into it
  // (Zeus's side quest: it opened for A when A passed the Zeus quiz)
  const meA = await call(A, 'GET', '/island/me');
  const quest = meA.quests.find(q => q.god === 'zeus'), aresQuest = meA.quests.find(q => q.god === 'ares');
  check(quest.unlocked && quest.tier === 'optional' && quest.points === 15 && !aresQuest.unlocked && /Pass the Ares quiz/.test(aresQuest.lock_reason), "Zeus's side quest is open for A (15 points); Ares's waits on the Ares quiz");
  const pin = (await call(A, 'POST', '/island/pins', { quest_id: quest.quest_id, x_pct: 30, y_pct: 40 })).pin;
  const draft = await open(A, 'student', '/island.html?pin=' + pin.pin_id);
  await draft.waitForSelector('.directions');
  check(/Read "Zeus: Four Stories\." Choose three of the four stories\./.test(await draft.textContent('.directions')) && /three-column chart/.test(await draft.textContent('.directions')) && (await draft.locator('.quest-links a').count()) === 0 && !/Percy Jackson|Audio Version/.test(await draft.textContent('body')),
    "the side quest shows the new directions (the short reading), with no book or audio link");
  await draft.screenshot({ path: `${SC}/5b-side-quest.png`, fullPage: true });
  await draft.close(); pages.splice(pages.indexOf(draft), 1);
  await call(A, 'PATCH', `/island/pins/${pin.pin_id}`, { title: 'Three Zeus Stories', body: words(30) });
  await call(A, 'PUT', `/island/pins/${pin.pin_id}/question`, { prompt: 'Who is it about?', options: ['A god', 'A goat'], correct_index: 0 });
  await call(A, 'PATCH', `/island/pins/${pin.pin_id}`, { relic_name: 'The Test Relic', relic_line: 'A thing left behind for readers.' });   // P9: every real quest piece leaves a relic
  await call(A, 'POST', `/island/pins/${pin.pin_id}/submit`);
  await t.click('#tab-queue'); await t.waitForSelector('.god-ticks');
  check((await t.locator('.god-ticks input[type=checkbox]').count()) === 13 && /This is Zeus's side quest\. It counts for Zeus without a tick\./.test(await t.textContent('.god-ticks')), 'a piece waiting for approval has 13 gods to tick, and says it is Zeus\'s side quest');
  await t.locator('.god-ticks input[value="athena"]').check();
  await t.screenshot({ path: `${SC}/6-approve-with-gods.png`, fullPage: true });
  await t.getByRole('button', { name: /Approve and publish/ }).click();
  await t.waitForFunction(() => /Published/.test(document.getElementById('main').textContent));
  const ticks = await call(T, 'GET', '/teacher/gods/pins?student_id=' + idA);
  check(ticks.pins.length === 1 && ticks.pins[0].gods.join() === 'athena', 'approving with Athena ticked records Athena on the piece');

  // ── Back on the Gods tab: mark a frame for everyone, open a student's pieces, turn the setting on
  await t.click('#tab-gods'); await t.waitForSelector('#gods-table .gods-student');
  // the tab keeps itself up to date: a frame marked elsewhere shows without a reload
  await call(T, 'POST', '/teacher/gods/frames', { frame_key: 'hermes', done: true, student_id: idA });
  check((await cellT('hermes').textContent()) === '·' && (await t.evaluate(() => window.quietCheck())) === true && (await cellT('hermes').textContent()) === '1/2' && (await t.evaluate(() => window.quietCheck())) === false,
    'the Gods tab picks up a change without a reload, and does not redraw when nothing changed');
  check((await cellT('athena').textContent()) === '1/2' && (await cellT('zeus').textContent()) === '★' && /quiz \(required\) ✓/.test(await cellT('zeus').getAttribute('title')) && /side quest or a piece ✓/.test(await cellT('zeus').getAttribute('title')), "after the approval A's Athena is at 1/2, and Zeus shows the quiz (required) and the side quest done");
  await t.selectOption('#gods-frame', 'athena');
  await t.waitForFunction(() => /^0 of/.test(document.getElementById('gods-frame-count').textContent));
  await t.click('#gods-frame-all');
  await t.waitForFunction(() => (document.querySelector('.gods-student[data-student="Student A"] .god-cell[data-god="athena"]') || {}).textContent === 'quiz?');
  check((await t.inputValue('#gods-frame')) === 'athena' && /^(\d+) of \1 done$/.test(await t.textContent('#gods-frame-count')) && (await t.locator('.gods-student[data-student="Student B"] .god-cell[data-god="athena"]').textContent()) === '1/2' && (await cellT('athena').getAttribute('data-won')) === '0' && /quiz \(required\) ○/.test(await cellT('athena').getAttribute('title')),
    '"Tick everyone" marks the Athena frame for the period: A (frame + piece, no quiz) shows "quiz?" and has not won Athena; B is at 1/2');
  await t.locator('.gods-student[data-student="Student A"] button').click(); await t.waitForSelector('#gods-pieces .piece');
  check(/Three Zeus Stories/.test(await t.textContent('#gods-pieces')) && await t.locator('#gods-pieces .piece input[value="athena"]').isChecked() && !(await t.locator('#gods-pieces .piece input[value="zeus"]').isChecked()), "clicking A's name lists the approved piece with Athena ticked");
  await call(T, 'POST', '/teacher/gods/frames', { frame_key: 'hermes', done: false, student_id: idA });
  check((await t.evaluate(() => window.quietCheck())) === false && (await cellT('hermes').textContent()) === '1/2', "while a student's pieces are open the Gods tab waits, so unsaved ticks are not lost");
  await t.click('#gods-setting-btn');
  await t.waitForFunction(() => /ON$/.test((document.getElementById('gods-setting') || {}).textContent || ''));
  check((await call(T, 'GET', '/teacher/gods?period=Test')).frame_counts_for_week === true && (await cellT('hera').textContent()) === '1/2', 'the setting turns on: the week 1 frames now count toward Hera too (1/2)');
  await t.screenshot({ path: `${SC}/7-teacher-gods-after.png`, fullPage: true });

  const errs = pages.flatMap(p => p.errs);
  check(errs.length === 0, `no page errors${errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''}`);
  await br.close();
  console.log(results.join('\n'));
  const failed = results.filter(r => r.startsWith('✗')).length;
  console.log(`\n${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(1); });
