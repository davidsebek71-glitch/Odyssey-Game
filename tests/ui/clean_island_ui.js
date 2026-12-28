// The clean island page in the browser, at a Chromebook's window (1366 × 620): three things on the screen,
// Extras, the week's list as work is done, the place on the map, and no older feature in sight.
const ENV = require('../lib/env');
const { chromium } = require('playwright');
const { loadQuizContent } = require(ENV.REPO + '/routes/quizzes');
const { STORY } = require('../lib/place-sample');
const SC = ENV.SHOTS + '/clean_shots'; require('fs').mkdirSync(SC, { recursive: true });
const B = ENV.BASE, results = []; const check = (ok, m) => { results.push((ok ? '✓ ' : '✗ ') + m); };
const call = async (t, m, p, b) => (await fetch(B + '/api' + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, body: b ? JSON.stringify(b) : undefined })).json();
const login = async (k, e) => (await call(null, 'POST', `/auth/${k}/login`, { email: e, password: ENV.PASSWORD })).token;
const MAP = 'data:image/png;base64,' + require('fs').readFileSync(ENV.REPO + '/public/images/classical/Psyche/palace_bg.png').toString('base64');
const key = {}; loadQuizContent(ENV.REPO + '/content/quizzes.json').quizzes.forEach(q => q.questions.forEach(x => { key[x.id] = x; }));
const pass = async (tok, k) => { const s = await call(tok, 'POST', `/quizzes/${k}/start`); const answers = {}; s.attempt.questions.forEach(q => { answers[q.id] = key[q.id].correct_idx.slice(); });
  return call(tok, 'POST', `/quizzes/attempts/${s.attempt.attempt_id}/submit`, { answers }); };

(async () => {
  // A student of its own, new to the game: no map, no crew (a map survives the Test Period reset, so A to I may have one)
  const mail = `clean${Date.now()}@test.local`;
  await call(null, 'POST', '/auth/student/register', { name: 'Student Clean', email: mail, password: ENV.PASSWORD, class_period: 'Test' });
  const T = await login('teacher', 'teacher@test.local'), C = await login('student', mail);
  await call(T, 'POST', '/teacher/island/reset-test', { confirm_period: 'Test' });
  await call(T, 'POST', '/teacher/home', { class_period: 'Test', island_home: true });
  const br = await chromium.launch(), pages = [];
  async function open(tok, type, url) {
    const ctx = await br.newContext({ viewport: { width: 1366, height: 620 } }); const p = await ctx.newPage(); p.setDefaultTimeout(15000);
    p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') p.errs.push(m.text()); }); p.on('dialog', d => d.accept()); p.on('response', r => { if (r.status() >= 400) p.errs.push(r.status() + ' ' + r.url()); });
    await p.goto(B + '/index.html'); await p.evaluate(([t, ty]) => { localStorage.setItem('token', t); localStorage.setItem('userType', ty); if (ty === 'teacher') localStorage.setItem('user', JSON.stringify({ name: 'Test Teacher', type: 'teacher' })); }, [tok, type]);
    await p.goto(B + url); pages.push(p); return p;
  }
  const shot = (p, n) => p.screenshot({ path: `${SC}/${n}.png` });
  const reload = async p => { await p.reload(); await p.waitForSelector('#week-card h2'); };
  const seen = p => p.evaluate(() => document.body.innerText);
  const bottom = (p, sel) => p.evaluate(s => document.querySelector(s).getBoundingClientRect().bottom, sel);
  const OLD = /crew|settlement|\btown\b|relic|inkblot|origin myth|one more thing|\bwalk\b|terrain|🚶|⛰️ Terrain/i;

  // ── Day 5: no map yet
  const s = await open(C, 'student', '/island.html'); await s.waitForSelector('#week-card h2'); await s.waitForSelector('#who');
  check((await s.locator('#goal-card:visible, #week-card:visible, #map-card:visible').count()) === 3 && !(await s.isVisible('#panel')) && !(await s.isVisible('#extras')), 'three things on the screen: the goal, this week, the map');
  check((await s.locator('.topbar').innerText()).replace(/\s+/g, ' ').trim() === 'My Island 👤 Student Clean · Test 🏝️ Play the model island Extras Log out', 'the top bar holds only the student\'s name, the model island, Extras and Log out');
  check(await s.isVisible('#map-upload-btn') && /Upload a photo/.test(await s.textContent('#next-line')) && !OLD.test(await seen(s)), 'with no map: upload it, and no older feature is named');
  await shot(s, '1-no-map');
  await s.setInputFiles('#map-file', { name: 'map.png', mimeType: 'image/png', buffer: Buffer.from(MAP.split(',')[1], 'base64') }); await s.waitForSelector('.map-wrap img');
  await s.waitForFunction(() => /founding trouble/.test(document.getElementById('next-line').textContent));
  check((await s.getAttribute('#opening-list [data-key="map"]', 'data-done')) === '1', 'uploading the map ticks it off and the line moves on, without a reload');
  await s.fill('#trouble-text', 'The hearth fire has gone out and nobody on the island will say who let it die.'); await shot(s, '2-trouble');
  await s.click('#trouble-submit'); await s.waitForSelector('#trouble-waiting');
  await s.waitForFunction(() => /With your teacher/.test(document.getElementById('opening-list').textContent));
  const tr = (await call(T, 'GET', '/teacher/dashboard')).waiting.find(w => w.kind === 'trouble');
  await call(T, 'POST', `/teacher/island/troubles/${tr.id}/review`, { action: 'approve' });

  // ── The reading round
  await call(T, 'POST', '/teacher/quizzes/open', { class_period: 'Test', open: true, week: 1 }); await reload(s);
  check((await s.locator('#myth-list > li').count()) === 4 && (await s.locator('#myth-list a.btn').count()) === 4 && /Choose two/.test(await s.textContent('#next-line')), 'this week: four myths, each with its quiz');
  check((await bottom(s, '#week-card')) <= 620 && (await bottom(s, '#map-card')) <= 620, `goal, list and map fit a Chromebook window (list ends at ${Math.round(await bottom(s, '#week-card'))}, map at ${Math.round(await bottom(s, '#map-card'))} of 620)`);
  const ink = await s.evaluate(() => ['#goal-card', '#week-card'].map(q => { const c = getComputedStyle(document.querySelector(q)); return c.backgroundColor + c.color; }).join());
  check(ink === 'rgb(255, 255, 255)rgb(17, 17, 17),rgb(255, 255, 255)rgb(17, 17, 17)', 'black print on white');
  await shot(s, '3-round');
  await pass(C, 'zeus'); await reload(s);
  // ── Extras, from the side quest's name
  await s.click('[data-side="zeus"]'); await s.waitForSelector('#extras:visible');
  check((await s.evaluate(() => document.getElementById('side-zeus').open)) && /Turn your finished work in to your teacher/.test(await s.textContent('#side-zeus')) && !/place it on your island/.test(await s.textContent('#extras')), 'the side quest\'s name opens its directions, which end with turning it in');
  check(await s.isVisible('#map-card') && !(await s.isVisible('#goal-card')) && await s.isVisible('#gods-row') && await s.isVisible('#extra-names') && !OLD.test(await seen(s)), 'Extras holds the gods, side quests and naming places; the map stays; nothing hidden shows');
  await shot(s, '4-extras');
  await s.click('.god-coin[data-god="apollo"]'); await s.locator('#extra-gods').scrollIntoViewIfNeeded(); await shot(s, '5-extras-god');
  // naming a place from Extras
  await s.click('#extra-names button:has-text("River")'); await s.waitForSelector('#panel:visible');
  check(!(await s.isVisible('#extras')) && await s.isVisible('#map-card'), 'naming a river opens its form beside the map'); await shot(s, '6-river');
  await s.click('#panel button:has-text("Back to my island")'); await s.waitForSelector('#extras:visible');
  await s.click('#extras-btn'); await s.waitForSelector('#goal-card:visible'); check((await s.textContent('#extras-btn')) === 'Extras', 'and back again to the island');

  // ── Place 1 while scores are pending, on the map
  await pass(C, 'hera'); await reload(s);
  check((await s.textContent('#place-go')) === 'Build it' && /Turn in the Comprehension Connection or side quest for Zeus and Hera/.test(await s.textContent('#next-line')), 'two quizzes passed: Place 1 can be started while scores are pending');
  await s.click('#place-go'); await s.waitForSelector('#checklist');
  await s.fill('#f-place_name', 'The Loom House'); await s.waitForFunction(() => document.getElementById('save-state').textContent === 'Saved');
  check(/You can build and test now/.test(await s.textContent('#step-pending')) && (await s.isDisabled('#send-step')), 'the builder opens, saves, and says sending waits for the scores');
  await call(C, 'PUT', '/steps/mine/1', { data: { type: 'lock', place_name: 'The Loom House', x: 30, y: 40, myth: 'Hera', borrowed: 'Someone boasts and a goddess answers the boast.', story: STORY, question: 'What sits in the middle of the tapestry?', answer: 'spider',
    hint_text: 'Look again at the sentence about the tapestry.', carry_name: 'The Olive Shuttle', carry_line: 'A shuttle of pale olive wood, worn smooth.', plan: 'At the end only this shuttle can carry the thread.' } });
  await call(C, 'POST', '/steps/mine/1/solve', { attempt: 'spider' });
  for (const k of ['zeus', 'hera']) await call(T, 'POST', '/teacher/credits/apply', { class_period: 'Test', kind: 'frame', item_key: k, out_of: 12, rows: [{ email: mail, score: 10 }] });
  await s.goto(B + '/island.html'); await s.waitForSelector('#place-pin');
  // ── NEW UNLOCK: one god after another, each once
  await s.waitForSelector('#new-unlock'); await shot(s, 'a-unlock');
  check((await s.getAttribute('#new-unlock', 'data-god')) === 'zeus' && /NEW UNLOCK/.test(await s.textContent('#new-unlock')), 'winning two gods offers the first celebration');
  const heard = []; s.on('request', r => { if (/pixel\/sound/.test(r.url())) heard.push(r.url()); });
  // When will each sound be heard, and when does the picture start?
  await s.evaluate(() => { window.__t = { heard: [], play: null }; const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (when) { const c = this.context; window.__t.heard.push(performance.now() + (when - c.currentTime + (c.outputLatency || c.baseLatency || 0)) * 1000); return start.apply(this, arguments); };
    new MutationObserver(() => { const g = document.getElementById('god-show'); if (g && g.classList.contains('play') && !window.__t.play) window.__t.play = performance.now(); }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] }); });
  await s.click('#new-unlock'); await s.waitForSelector('#god-show.play'); await s.waitForTimeout(150); await shot(s, 'b-strike');
  const tm = await s.evaluate(() => window.__t), off = tm.heard.map((h, i) => Math.round(h - (tm.play + 125 + i * 1040)));
  check(off.length === 4 && off.every(x => Math.abs(x) <= 40), `each of the four sounds lands with its strike (off by ${off.join(', ')} ms)`);
  check(!(await s.locator('#god-show.lit').count()), 'the god is a dark shape at first'); await s.waitForSelector('#god-show.lit'); await s.waitForTimeout(500); await shot(s, 'c-lit');
  await s.waitForFunction(() => document.getElementById('show-close').textContent === 'Continue'); await s.waitForTimeout(900); await shot(s, 'd-end');
  check(heard.length >= 1 && /zeus\.mp3/.test(heard[0]) && (await s.locator('#god-show .row .won').count()) === 1, 'the god lights, with its own sound, and joins the row');
  await s.click('#show-mute'); await s.click('#show-close'); await s.waitForSelector('#new-unlock[data-god="hera"]'); heard.length = 0;
  await s.click('#new-unlock'); await s.waitForSelector('#god-show'); await s.keyboard.press('Escape'); await s.waitForSelector('#god-show.lit');
  check((await s.textContent('#show-close')) === 'Continue' && !heard.length && (await s.textContent('#show-mute')) === 'Sound: off', 'the next god can be skipped, and the mute is remembered');
  await s.keyboard.press('Escape'); check(!(await s.locator('#god-show').count()) && !(await s.isVisible('#god-unlock')), 'and it closes');
  await reload(s); await s.waitForSelector('#place-pin'); check(!(await s.isVisible('#god-unlock')), 'neither is offered again after a reload');
  check(/Place 1: The Loom House/.test(await s.textContent('#place-list')) && /1 of 5/.test(await s.textContent('#places-line')) && !(await s.evaluate(() => document.getElementById('bonus-myths').open)) && (await s.locator('#myth-list > li').count()) === 2, 'the place is on the list, counted, and marked on the map; the leftover myths fold away as a bonus');
  await shot(s, '7-place');
  // approval arrives without a reload
  await call(C, 'POST', '/steps/mine/1/submit'); await reload(s);
  const st = (await call(T, 'GET', '/teacher/steps?period=Test')).steps[0]; await call(T, 'POST', `/teacher/steps/${st.step_id}/review`, { action: 'approve' });
  await s.evaluate(() => pulse()); await s.waitForFunction(() => /approved Place 1/.test(document.getElementById('island-news').textContent));
  check(/Approved/.test(await s.textContent('#place-list')), 'an approval shows up by itself'); await shot(s, '8-approved');
  await s.click('#place-pin'); await s.waitForURL(/step_builder/); check(true, 'the marker on the map opens the builder');

  // ── Whose login is this? On every page a student opens, in the bar and on the browser tab
  for (const u of ['/island.html', '/quiz.html', '/practice_island.html', '/step_builder.html', '/world.html']) {
    await s.goto(B + u); await s.waitForSelector('#who');
    check(/Student Clean · Test/.test(await s.textContent('#who')) && (await s.title()).startsWith('Student Clean · '), 'the name is at the top and on the tab: ' + u);
    if (u === '/quiz.html' || u === '/step_builder.html') await shot(s, 'who' + u.replace(/\W/g, '_'));
  }
  // Another student logs in from a second tab of the same browser
  const s2 = await s.context().newPage(); await s2.goto(B + '/journey_closed.html'); const D = await login('student', 'stuD@test.local');
  await s2.evaluate(t => localStorage.setItem('token', t), D); await s.waitForSelector('#who.changed');
  
  check(/Student D/.test(await s.textContent('#who')), 'a tab left open says who the browser is logged in as now: ' + (await s.textContent('#who'))); await shot(s, 'who_changed');
  await s2.evaluate(t => localStorage.setItem('token', t), C); await s.waitForSelector('#who:not(.changed)'); await s2.close();

  // ── A phone-width window, and the teacher looking at the same island
  await s.goto(B + '/island.html'); await s.waitForSelector('#week-card h2'); await s.setViewportSize({ width: 600, height: 800 });
  check(await s.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.getElementById('goal-card').getBoundingClientRect().top < document.getElementById('map-card').getBoundingClientRect().top), 'a narrow window stacks goal, list, map with no sideways scrolling');
  const idC = (await call(C, 'GET', '/island/me')).student.student_id;
  const t = await open(T, 'teacher', '/island.html?student=' + idC); await t.waitForSelector('#trouble:visible'); await t.waitForSelector('#who'); check(/Teacher/.test(await t.textContent('#who')), 'the teacher\'s own login says Teacher');
  check(!/settlement|relic/i.test(await seen(t)) && !(await t.isVisible('#walk-link')) && await t.isVisible('#gods-row'), 'the teacher\'s view of the island shows no hidden feature'); await shot(t, '9-teacher');

  // A teacher is refused the encounter list on a student's island; the page expects it (true before this page too)
  t.errs = t.errs.filter(e => !/encounters\/island|status of 403/.test(e));
  for (const p of pages) check(p.errs.length === 0, 'no page errors' + (p.errs.length ? ': ' + p.errs.join(' | ') : ''));
  await call(T, 'POST', '/teacher/island/reset-test', { confirm_period: 'Test' });
  await br.close(); results.forEach(r => console.log(r));
  const failed = results.filter(r => r.startsWith('✗')).length; console.log(`\n${failed} failed`); process.exit(failed ? 1 : 0);
})().catch(e => { results.forEach(r => console.log(r)); console.log('CRASH', e); process.exit(1); });
