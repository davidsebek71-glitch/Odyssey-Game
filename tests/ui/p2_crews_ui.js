// Launch set P2 browser test: two new students form a crew from the island,
// and the teacher fixes a mistake and locks the crews without the database.
const ENV = require('../lib/env');
const { chromium } = require('playwright');
const SC = ENV.SHOTS + '/p2_crews_shots';
require('fs').mkdirSync(SC, { recursive: true });
const B = ENV.BASE;
const call = async (t, m, p, b) => (await fetch(B + '/api' + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, body: b ? JSON.stringify(b) : undefined })).json();
const login = async (k, e) => (await call(null, 'POST', `/auth/${k}/login`, { email: e, password: ENV.PASSWORD })).token;
const results = []; const check = (ok, m) => { results.push((ok ? '✓ ' : '✗ ') + m); };
const MAP = 'data:image/png;base64,' + require('fs').readFileSync(ENV.REPO + '/public/images/classical/Psyche/palace_bg.png').toString('base64');

(async () => {
  const T = await login('teacher', 'teacher@test.local');
  await call(T, 'POST', '/teacher/home', { class_period: 'Test', island_home: true });
  await call(T, 'POST', '/teacher/crews/lock', { class_period: 'Test', locked: false });
  const run = Date.now(), CREW = `Sirens ${run}`;
  const kid = {};
  for (const k of ['one', 'two', 'three', 'four']) {
    const email = `p2ui-${k}-${run}@test.local`, name = `Sailor ${k} ${run}`;
    await call(null, 'POST', '/auth/student/register', { name, email, password: ENV.PASSWORD, class_period: 'Test' });
    const token = await login('student', email);
    if (k !== 'four') await call(token, 'POST', '/student/upload-map', { map_image: MAP });   // four has no map yet
    kid[k] = { name, token, id: (await call(token, 'GET', '/crew')).me.student_id };
  }

  const br = await chromium.launch();
  async function open(k, url, viewport = { width: 1280, height: 900 }) {
    const ctx = await br.newContext({ viewport }); const p = await ctx.newPage(); p.setDefaultTimeout(15000);
    p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') p.errs.push(m.text()); });
    p.on('dialog', d => d.accept(d.type() === 'prompt' ? `Harpies ${run}` : undefined));
    const tok = k === 'teacher' ? T : kid[k].token;
    await p.goto(B + '/index.html'); await p.evaluate(([t, ty]) => { localStorage.setItem('token', t); localStorage.setItem('userType', ty); }, [tok, k === 'teacher' ? 'teacher' : 'student']);
    await p.goto(B + url); return p;
  }

  // ── Student one: the island says to find a crew, and the Crew button leads there
  const a = await open('one', '/island.html');
  await a.waitForSelector('#next-step .box');
  check(/Open Crew to start a crew/.test(await a.textContent('#next-step')), `island next step: "${(await a.textContent('#next-step')).trim()}"`);
  await a.click('#crew-link'); await a.waitForURL('**/crew.html'); await a.waitForSelector('#start-card');
  check(true, 'the Crew button on the island opens the crew screen');
  await a.fill('#crew-name', 'x'); await a.click('#start-btn'); await a.waitForSelector('.msg.bad');
  check(/at least 3 letters/.test(await a.textContent('#msg')), `a too-short name is explained: "${(await a.textContent('#msg')).trim()}"`);
  await a.fill('#crew-name', CREW); await a.click('#start-btn'); await a.waitForSelector('#my-crew');
  check((await a.textContent('#my-crew h2')) === CREW && /1 of 4/.test(await a.textContent('#my-crew')) && /Invite 2 more/.test(await a.textContent('#my-crew')), 'student one starts a crew and is told to invite two more');
  await a.screenshot({ path: `${SC}/1-started.png` });
  await a.locator('.candidate', { hasText: kid.two.name }).getByRole('button', { name: 'Invite' }).click();
  await a.waitForSelector('#sent-list');
  check(/Invitation sent to/.test(await a.textContent('#msg')), `the sender is told: "${(await a.textContent('#msg')).trim()}"`);
  check((await a.locator('#sent-list .sent', { hasText: kid.two.name }).count()) === 1 && /waiting for their answer/.test(await a.textContent('#sent-list'))
    && (await a.locator('.candidate', { hasText: kid.two.name }).count()) === 0, 'student two moves to "Invitations sent", marked as waiting');
  await a.locator('.candidate', { hasText: kid.four.name }).getByRole('button', { name: 'Invite' }).click();
  await a.locator('#sent-list .sent', { hasText: kid.four.name }).waitFor();

  // ── Student four has no map yet: the invitation still shows on the island
  const f = await open('four', '/island.html');
  await f.waitForSelector('#crew-notice .box');
  check((await f.textContent('#crew-notice')).includes(kid.one.name) && (await f.textContent('#crew-notice')).includes(CREW), `an invited student with no map is told on the island: "${(await f.textContent('#crew-notice')).trim()}"`);
  check(/Upload a photo/.test(await f.textContent('#next-step')), 'and the Next line still says to upload the map');

  // ── Student two: sees the invitation on the island and joins
  const b = await open('two', '/island.html');
  await b.waitForSelector('#next-step .box');
  check(/A crew has invited you/.test(await b.textContent('#next-step')), `student two's island: "${(await b.textContent('#next-step')).trim()}"`);
  check(/1 invitation/.test(await b.textContent('#crew-link')) && (await b.textContent('#crew-notice')).includes(CREW), `the Crew button counts it: "${(await b.textContent('#crew-link')).trim()}"`);
  await b.click('#crew-link'); await b.waitForSelector('#invitations .invitation');
  check((await b.textContent('#invitations')).includes(CREW) && (await b.textContent('#invitations')).includes(kid.one.name), 'the invitation names the crew and who sent it');
  await b.screenshot({ path: `${SC}/2-invited.png` });
  await b.getByRole('button', { name: 'Join' }).click(); await b.waitForSelector('#my-crew');
  check((await b.locator('#my-crew .member').count()) === 2 && /\(you\)/.test(await b.textContent('#my-crew')), 'student two joins and sees both crewmates');
  // Student one's crew screen, left open, updates by itself
  await a.waitForFunction(n => (document.getElementById('msg').textContent || '').includes(n + ' joined your crew'), kid.two.name, { timeout: 20000 });
  check((await a.locator('#my-crew .member').count()) === 2, `student one's open screen updates without a reload: "${(await a.textContent('#msg')).trim()}"`);
  await b.goto(B + '/island.html'); await b.waitForSelector('#next-step .box');
  check(!/crew/i.test(await b.textContent('#next-step')) && !(await b.isVisible('#crew-notice')) && (await b.textContent('#crew-link')).trim() === '👥 Crew', `with a crew, the island moves on: "${(await b.textContent('#next-step')).trim()}"`);
  await b.goto(B + '/world.html'); await b.waitForSelector('.island.mine');
  check((await b.textContent('.island.mine')).includes(CREW) && /Your crew/.test(await b.textContent('.island.mine')), 'the world map shows the crew, called a crew');

  // ── Teacher: Crews tab
  const t = await open('teacher', '/island_review.html');
  await t.selectOption('#period', 'Test'); await t.click('#tab-crews'); await t.waitForSelector('#crew-lock');
  const card = name => t.locator(`.crew-card[data-crew="${name}"]`);   // (other cards mention this crew in their Move menus)
  check((await card(CREW).locator('.crew-student').count()) === 2, 'teacher sees the new crew with its two students');
  check((await t.locator('#crew-without .crew-student', { hasText: kid.three.name }).count()) === 1, 'and student three under "Not in a crew"');
  const crewId = (await call(T, 'GET', '/teacher/crews?period=Test')).crews.find(c => c.name === CREW).crew_id;
  await t.locator('#crew-without .crew-student', { hasText: kid.three.name }).locator('select').selectOption('c' + crewId);
  await card(CREW).locator(`.crew-student[data-student="${kid.three.name}"]`).waitFor();
  check(true, 'teacher moves student three into the crew with one menu');
  await card(CREW).locator(`.crew-student[data-student="${kid.three.name}"] select`).selectOption('new');
  await card(`Harpies ${run}`).locator(`.crew-student[data-student="${kid.three.name}"]`).waitFor();
  check(true, 'teacher starts a new crew around a student');
  await t.screenshot({ path: `${SC}/3-teacher-crews.png`, fullPage: true });
  await t.click('#crew-lock-btn'); await t.waitForFunction(() => /locked/.test((document.querySelector('#crew-lock h2') || {}).textContent || ''));
  check(true, 'teacher locks the crews');

  // ── Locked: students see their crew but can no longer change it
  await a.reload(); await a.waitForSelector('#locked-note');
  check((await a.locator('#leave-btn').count()) === 0 && (await a.locator('#invite-card').count()) === 0, 'locked: no Invite or Leave on the crew screen');
  await t.click('#crew-lock-btn'); await t.waitForFunction(() => /open/.test((document.querySelector('#crew-lock h2') || {}).textContent || ''));
  await a.reload(); await a.waitForSelector('#leave-btn');
  await a.click('#leave-btn'); await a.waitForSelector('#start-card');
  check(/You left/.test(await a.textContent('#msg')), 'unlocked again: student one can leave');

  // ── Phone width
  const m = await open('two', '/crew.html', { width: 390, height: 800 });
  await m.waitForSelector('#my-crew');
  check(!(await m.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)), 'phone width (390px): no sideways scrolling');
  await m.screenshot({ path: `${SC}/4-phone.png`, fullPage: true });

  // Clean up: take this test's students out of their crews
  for (const k of ['one', 'two', 'three', 'four']) await call(T, 'POST', '/teacher/crews/move', { student_id: kid[k].id, crew_id: null });

  // Student one tried a too-short name on purpose; the browser logs that refused request
  a.errs = a.errs.filter(e => !/status of 400/.test(e));
  for (const [n, p] of [['one', a], ['two', b], ['four', f], ['teacher', t], ['phone', m]]) check(!p.errs.length, `${n} page errors: ${p.errs.length ? p.errs.join(' | ') : 'none'}`);
  console.log(results.join('\n'));
  await br.close();
})().catch(e => { console.log(results.join('\n')); console.error('FAIL', e.message.split('\n')[0]); process.exit(1); });
