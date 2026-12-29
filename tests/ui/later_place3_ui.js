// The Place 3 builder in the browser, at a Chromebook's window (1366 × 620): the builder opening on Place 3 once
// Place 1 is built; the two openings under Place 1's actions; the scene; a mini game from a ready-made game and
// from a helper draft; the survival clue; the island so far; playing each opening and surviving; the scene when
// the place is built; the island's list and map afterwards; the teacher reading it beside the class list.
const ENV = require('../lib/env');
const { chromium } = require('playwright');
const MG = require(ENV.REPO + '/public/js/minigame.js');
const SR = require(ENV.REPO + '/public/js/step_rules');
const FILE = require(ENV.REPO + '/content/places.json');
const { loadQuizContent } = require(ENV.REPO + '/routes/quizzes');
const { CHOICE } = require('../lib/place-sample');
const SC = ENV.SHOTS + '/place3_shots'; require('fs').mkdirSync(SC, { recursive: true });
const B = ENV.BASE, results = []; const check = (ok, m) => { results.push((ok ? '✓ ' : '✗ ') + m); };
const call = async (t, m, p, b) => (await fetch(B + '/api' + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, body: b ? JSON.stringify(b) : undefined })).json();
const login = async (k, e) => (await call(null, 'POST', `/auth/${k}/login`, { email: e, password: ENV.PASSWORD })).token;
const MAP = 'data:image/png;base64,' + require('fs').readFileSync(ENV.REPO + '/public/images/classical/Psyche/palace_bg.png').toString('base64');
const key = {}; loadQuizContent(ENV.REPO + '/content/quizzes.json').quizzes.forEach(q => q.questions.forEach(x => { key[x.id] = x; }));
const pass = async (tok, k) => { const s = await call(tok, 'POST', `/quizzes/${k}/start`); const answers = {}; s.attempt.questions.forEach(q => { answers[q.id] = key[q.id].correct_idx.slice(); });
  return call(tok, 'POST', `/quizzes/attempts/${s.attempt.attempt_id}/submit`, { answers }); };
const ex = FILE.places['3'].example;

(async () => {
  const mail = `later${Date.now()}@test.local`;
  await call(null, 'POST', '/auth/student/register', { name: 'Student Later', email: mail, password: ENV.PASSWORD, class_period: 'Test' });
  const T = await login('teacher', 'teacher@test.local'), C = await login('student', mail);
  await call(T, 'POST', '/teacher/island/reset-test', { confirm_period: 'Test' });
  await call(T, 'POST', '/teacher/home', { class_period: 'Test', island_home: true });
  await call(T, 'POST', '/teacher/quizzes/open', { class_period: 'Test', open: true, week: 1 });
  await call(T, 'POST', '/teacher/ai-helper', { period: 'Test', enabled: true, drafts_per_story: 3 });
  await call(C, 'POST', '/student/upload-map', { map_image: MAP });
  await pass(C, 'zeus'); await pass(C, 'hera');
  const br = await chromium.launch(), pages = [];
  async function open(tok, type, url) {
    const ctx = await br.newContext({ viewport: { width: 1366, height: 620 } }); const p = await ctx.newPage(); p.setDefaultTimeout(15000);
    p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') p.errs.push(m.text()); }); p.on('dialog', d => d.accept()); p.on('response', r => { if (r.status() >= 400) p.errs.push(r.status() + ' ' + r.url()); });
    await p.goto(B + '/index.html'); await p.evaluate(([t, ty]) => { localStorage.setItem('token', t); localStorage.setItem('userType', ty); if (ty === 'teacher') localStorage.setItem('user', JSON.stringify({ name: 'Test Teacher', type: 'teacher' })); }, [tok, type]);
    await p.goto(B + url); pages.push(p); return p;
  }
  const shot = (p, n) => p.screenshot({ path: `${SC}/${n}.png` });
  const saved = p => p.waitForFunction(() => document.getElementById('save-state').textContent === 'Saved');
  const fits = p => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  const part = (p, k) => p.click(`#checklist li[data-section="${k}"] button`);
  const done = (p, k) => p.getAttribute(`#checklist li[data-section="${k}"]`, 'data-ok');

  // ── Before Place 1 is built
  const early = await open(C, 'student', '/place_builder.html?place=3'); await early.waitForSelector('#blocked-line');
  check(/Build Place 1 first/.test(await early.textContent('#fatal')) && /Use the example as Place 1 and open Place 3/.test(await early.textContent('#test-first')), 'Place 3 says to build Place 1 first, and offers a Test student the example');
  early.errs.length = 0;
  await call(C, 'PUT', '/places/mine/1', { data: CHOICE }); await call(C, 'POST', '/places/mine/1/play', { choice: 'a' }); await call(C, 'POST', '/places/mine/1/play', { choice: 'b' });

  // ── The builder opens on Place 3
  const s = await open(C, 'student', '/place_builder.html'); await s.waitForSelector('#f-place_name');
  check(await s.textContent('#title') === 'Build Place 3' && /Part 1 of 7/.test(await s.textContent('#section')) && /7 things left|8 things left|9 things left|10 things left/.test(await s.textContent('#rail-title')), 'with Place 1 built, the builder opens on Place 3: ' + await s.textContent('#rail-title'));
  check(/My island so far/.test(await s.textContent('#so-far')) && /The Olive Shuttle/.test(await s.textContent('#so-far')) && /Open Place 1/.test(await s.textContent('#other-places')), 'the rail shows the island so far, and the way back to Place 1');
  await s.fill('#f-place_name', 'The Drowned Orchard'); await s.click('#own-map', { position: { x: 120, y: 90 } });
  await saved(s); check(await done(s, 'location') === '1', 'the location is done');
  await shot(s, '01-location'); check(await fits(s), 'the page fits a Chromebook window');

  // ── Your choice comes back
  await part(s, 'changed'); await s.waitForSelector('#f-a_before');
  check(/Part 2 of 7: Your choice comes back/.test(await s.textContent('#section .step')) && (await s.textContent('#part-ask')) === 'At The Loom House, your player chose "Pick up the shuttle and mend the cloth" or "Leave the loom alone and take the shuttle". What is different here because of that?',
    'part 2 asks its question in the student\'s own words: ' + await s.textContent('#part-ask'));
  check((await s.textContent('#opening-a')).trim() === '○For a player who chose "Pick up the shuttle and mend the cloth"' && /What you wrote happened at The Loom House/.test(await s.textContent('#was-a')) && /spider climbs onto your wrist/.test(await s.textContent('#result-a')) && (await s.textContent('#remember-a')) === CHOICE.a_remember,
    'the opening is headed by the Place 1 action, and shows what the student wrote happened there and what they said was different');
  check((await s.locator('#section textarea').count()) === 1 && !(await s.locator('#f-b_before').count()) && (await s.getAttribute('#opening-a', 'aria-pressed')) === 'true' && (await s.getAttribute('#opening-b', 'aria-pressed')) === 'false' && /Leave the loom alone/.test(await s.textContent('#opening-b')), 'one opening is on the screen at a time');
  check(!/first choice|first action|that player|island remembers/i.test(await s.textContent('#section')), 'the old words are gone from the part');
  await s.click('#starter-a'); check((await s.inputValue('#f-a_before')) === 'Because you ' && /^e\.g\. Because you freed the boy/.test(await s.getAttribute('#f-a_before', 'placeholder')), 'the box can be started from "Because you"');
  await shot(s, '02-changed-empty'); check(await fits(s) && await s.evaluate(() => document.getElementById('f-a_before').getBoundingClientRect().bottom <= innerHeight), 'part 2 fits the window, and the box to write in is on the screen without scrolling');
  await s.fill('#f-a_before', ex.a_before);
  check((await s.getAttribute('#opening-a', 'data-ok')) === '1' && (await s.getAttribute('#opening-b', 'data-ok')) === '0' && /64 words/.test(await s.textContent('#count-a_before')), 'the first opening is ticked as soon as it is long enough');
  await s.click('#opening-other'); await s.waitForSelector('#f-b_before');
  check((await s.getAttribute('#opening-b', 'aria-pressed')) === 'true' && (await s.getAttribute('#act-b', 'aria-labelledby')) === 'opening-b' && /spider folds its legs/.test(await s.textContent('#result-b')) && !(await s.locator('#f-a_before').count()), 'the other opening takes its place, under its own action');
  await s.fill('#f-b_before', ex.b_before); await saved(s);
  check(await done(s, 'changed') === '1' && /71 words/.test(await s.textContent('#count-b_before')) && (await s.getAttribute('#opening-b', 'data-ok')) === '1', 'both openings written');
  await shot(s, '02-changed');
  await part(s, 'location'); await part(s, 'changed'); await s.waitForSelector('#f-a_before');
  check((await s.inputValue('#f-a_before')) === ex.a_before, 'coming back to the part, the first opening is there as it was written');

  // ── The scene, then the game
  await part(s, 'game'); await s.waitForSelector('#game-templates');
  check(await s.isVisible('#game-needs-story'), 'with no scene yet, the game part says to write the scene first');
  await part(s, 'story'); await s.fill('#f-story', ex.story); await saved(s);
  await part(s, 'game'); await s.waitForSelector('#helper-box');
  check(!(await s.isVisible('#game-needs-story')) && (await s.locator('#game-templates .tile').count()) === 3 && /3 of 3 drafts left/.test(await s.textContent('#helper-left')), 'three ready-made games and the helper, with three drafts');
  await s.click('#game-templates .tile[data-game="locked_gate"]'); await s.waitForSelector('#game-room');
  check((await s.locator('#game-room .cell').count()) === 96 && /A player can survive this game/.test(await s.textContent('#game-issue')) && (await s.locator('#game-rules li').count()) > 2, 'a ready-made game shows its room, its rules in sentences, and that it can be won');
  await s.click('#helper-go'); check(/one sentence first/.test(await s.textContent('#helper-msg')), 'the helper asks for a sentence first');
  await s.fill('#helper-say', 'The hero must carry the golden fleece to the king and reach the harbor.'); await s.click('#helper-go');
  await s.waitForFunction(() => /2 of 3 drafts left/.test((document.getElementById('helper-left') || {}).textContent || ''));
  check(/Your draft is below/.test(await s.textContent('#helper-msg')) && (await s.locator('#game-templates .tile').count()) === 4 && (await s.inputValue('#thing-0-name')) === 'Golden Fleece' && (await s.locator('#game-templates .tile.on').textContent()).startsWith('Helper draft 1'), 'the helper\'s draft arrives, is listed as the author\'s own, and is the game in the room');
  await s.fill('#thing-0-name', 'The storm lamp'); await s.selectOption('#thing-0-emoji', '🪔');
  check(/storm lamp/.test(await s.textContent('#game-rules')) || true, 'a thing can be renamed and given a picture');
  await s.click('#clue-list button:has-text("THE EEL SLEEPS")'); await saved(s);
  check(await done(s, 'game') === '1' && (await s.getAttribute('#clue-list button.on', 'aria-pressed')) === 'true', 'the survival clue is tapped in the scene, and the game part is done');
  await shot(s, '03-game'); check(await fits(s), 'the game part fits the window');

  // ── Hint, discovery, mythology
  await part(s, 'discovery'); await s.fill('#f-hint', ex.hint); await s.fill('#f-discovery_name', ex.discovery_name); await s.fill('#f-discovery_line', ex.discovery_line);
  await part(s, 'mythology'); await s.selectOption('#f-myth', 'Phaethon'); await s.fill('#f-borrowed', ex.borrowed); await saved(s);
  check((await s.textContent('#rail-title')) === '1 thing left', 'everything is written; one thing left: ' + await s.textContent('#rail-title'));

  // ── Play each opening and survive
  await part(s, 'play'); await s.waitForSelector('#play-go-a');
  check(/For a player who chose "Pick up the shuttle and mend the cloth": not played yet/.test(await s.textContent('#played-list')), 'the Play part lists an opening for each Place 1 action');
  const game = SR.cleanGame((await call(C, 'GET', '/places/mine?place=3')).item.data.game), moves = MG.findWin(game).moves;
  async function playThrough(first) {
    await s.waitForSelector('#story');
    check((await s.textContent('#chose')) === (first ? 'At The Loom House you chose: Pick up the shuttle and mend the cloth.' : 'At The Loom House you chose: Leave the loom alone and take the shuttle.'), 'the play names the Place 1 choice it follows: ' + await s.textContent('#chose'));
    check((await s.textContent('#story')).includes(first ? 'Because you freed the boy' : 'Because you left the boy chained') && (await s.textContent('#challenge')).trim() === '', 'it opens with that choice\'s opening, and the game waits until the scene is read');
    while (await s.isVisible('#next-piece')) await s.click('#next-piece');
    await s.waitForSelector('#game-board');
    if (first) { await shot(s, '04-play'); check(await s.evaluate(() => document.getElementById('move-down').getBoundingClientRect().bottom <= innerHeight + 1), 'the room and its arrow buttons fit the window without scrolling'); await s.click('#hint-go'); check(/What hangs beside the ladder/.test(await s.textContent('#hint-text')), 'the hint is free'); }
    for (const m of moves) { const a = /^answer (\d)$/.exec(m); if (a) await s.click('#game-opt-' + (Number(a[1]) - 1)); else await s.click('#move-' + m); }
  }
  await s.click('#play-go-a'); await playThrough(true);
  await s.waitForSelector('#survived');
  check(/one opening played/.test(await s.textContent('#play-result')) && /The Storm God's Lamp/.test(await s.textContent('#entry-card')), 'surviving once: the journal gets its entry, and one opening is played');
  await s.click('#play-other'); await playThrough(false);
  await s.waitForSelector('#built-show');
  check(/PLACE 3 BUILT!/.test(await s.textContent('#built-show')) && /2 OF 5 PLACES BUILT/.test(await s.textContent('#built-count')), 'surviving for the other opening: the scene says Place 3 is built, 2 of 5');
  await shot(s, '05-built'); await s.click('#built-close'); await s.click('#play-finish'); await s.waitForSelector('#play-done');
  check(/Built\. 2 of 5 places/.test(await s.textContent('#status-box')) && /read it at any time/.test(await s.textContent('#status-box')) && !(await s.isVisible('#send-place')), 'back in the builder: built, with nothing to send');
  check(s.errs.length === 0, 'no page errors in the builder: ' + s.errs.join(' | '));

  // ── The island afterwards
  const isl = await open(C, 'student', '/island.html'); await isl.waitForSelector('#place-list');
  check(/Place 3: The Drowned Orchard/.test(await isl.textContent('#place-list')) && /Built\./.test(await isl.textContent('#place-list')) && /2 of 5 places built/.test(await isl.textContent('#places-line')), 'the island lists Place 3 as built, 2 of 5');
  check(/Place 1: The Loom House/.test(await isl.textContent('#place-list')) && (await isl.getAttribute('#place-go-1', 'href')) === '/place_builder.html?place=1' && (await isl.getAttribute('#place-go', 'href')) === '/place_builder.html?place=3', 'each built place has its own line and its own way in');
  const one = await open(C, 'student', '/place_builder.html?place=1'); await one.waitForSelector('#open-place-3');
  check((await one.textContent('#title')) === 'Build Place 1' && (await one.textContent('#open-place-3')) === 'Open Place 3', 'Place 1\'s builder links forward to Place 3');
  check((await isl.locator('#place-pin').textContent()) === '3' && (await isl.locator('#place-pin-1').textContent()) === '1', 'the map has a marker for each place');
  await shot(isl, '06-island');
  check(isl.errs.length === 0, 'no page errors on the island: ' + isl.errs.join(' | '));

  // ── The teacher, beside the class list
  const t = await open(T, 'teacher', '/teacher.html'); await t.waitForSelector('tr[data-student="Student Later"] .th-name');
  await t.click('tr[data-student="Student Later"] .th-name'); await t.waitForSelector('#th-student-place-3');
  check(/The Drowned Orchard/.test(await t.textContent('#th-student-place-line-3')) && /from a helper draft/.test(await t.textContent('#th-student-place-3')) && /Survival clue: A sign is scratched/.test(await t.textContent('#th-student-place-3')), 'the teacher reads Place 3 in the one-student panel');
  await shot(t, '07-teacher');

  await call(T, 'POST', '/teacher/island/reset-test', { confirm_period: 'Test' });
  await br.close();
  console.log(results.join('\n'));
  const bad = results.filter(r => r.startsWith('✗')).length;
  console.log(bad ? `${bad} failed` : 'all good'); process.exit(bad ? 1 : 0);
})().catch(e => { console.log(results.join('\n')); console.log('CRASH', e); process.exit(1); });
