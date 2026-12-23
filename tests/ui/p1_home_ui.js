// Launch set P1 browser test: a new student logs in, lands on their island,
// uploads a map and sees their empty island, without ever opening the old page.
const ENV = require('../lib/env');
const { chromium } = require('playwright');
const SC = ENV.SHOTS + '/p1_home_shots';
require('fs').mkdirSync(SC, { recursive: true });
const B = ENV.BASE;
const call = async (t, m, p, b) => (await fetch(B + '/api' + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, body: b ? JSON.stringify(b) : undefined })).json();
const login = async (k, e) => (await call(null, 'POST', `/auth/${k}/login`, { email: e, password: ENV.PASSWORD })).token;
const results = []; const check = (ok, m) => { results.push((ok ? '✓ ' : '✗ ') + m); };
const MAP = ENV.REPO + '/public/images/classical/Psyche/palace_bg.png';

(async () => {
  const T = await login('teacher', 'teacher@test.local');
  await call(T, 'POST', '/teacher/home', { class_period: 'Test', island_home: true });
  await call(T, 'POST', '/teacher/home', { class_period: '1st', island_home: false });
  const email = `p1ui${Date.now()}@test.local`;
  await call(null, 'POST', '/auth/student/register', { name: 'Fresh Islander', email, password: ENV.PASSWORD, class_period: 'Test' });

  const br = await chromium.launch();
  const visited = [];   // every page this student's browser opened
  async function page(viewport = { width: 1280, height: 900 }) {
    const ctx = await br.newContext({ viewport }); const p = await ctx.newPage(); p.setDefaultTimeout(15000);
    p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') p.errs.push(m.text()); });
    p.on('dialog', d => d.accept());
    return p;
  }
  async function loginForm(p, who, mail) {
    await p.goto(B + '/index.html');
    await p.click(`[data-type="${who}"]`);
    await p.fill('#email', mail); await p.fill('#password', ENV.PASSWORD);
    await p.click('#submit-btn');
  }

  // ── A new Test Period student logs in through the real login form
  const s = await page();
  s.on('framenavigated', f => { if (f === s.mainFrame()) visited.push(new URL(f.url()).pathname); });
  await loginForm(s, 'student', email);
  await s.waitForURL('**/island.html'); await s.waitForSelector('#next-step .box');
  check(true, 'login lands on the island');
  check(/Upload a photo of your hand-drawn island map/.test(await s.textContent('#next-step')), `next step: "${(await s.textContent('#next-step')).trim()}"`);
  check(await s.isVisible('#logout-btn') && !(await s.isVisible('#back-btn')), 'home screen shows Log out and no Back button');
  check((await s.locator('a[href*="student.html"], a[href*="hub.html"]').count()) === 0, 'no link to the old dashboard');
  await s.screenshot({ path: `${SC}/1-no-map.png` });

  // ── Upload the map from the island itself
  await s.setInputFiles('#map-file', MAP);
  await s.waitForSelector('.map-wrap img');
  check(await s.evaluate(() => { const i = document.querySelector('.map-wrap img'); return i.complete && i.naturalWidth > 0; }), 'the uploaded map shows on the island');
  check(!/Upload a photo/.test(await s.textContent('#next-step')), `next step moved on: "${(await s.textContent('#next-step')).trim()}"`);
  check((await s.locator('.map-wrap .pin').count()) === 0, 'the new island is empty');
  check(await s.isVisible('#map-upload-btn') && /Replace my map/.test(await s.textContent('#map-upload-btn')), 'the map can be replaced from the island');
  await s.screenshot({ path: `${SC}/2-empty-island.png` });

  // ── Replace it (the confirm dialog is accepted)
  await s.setInputFiles('#map-file', MAP);
  await s.waitForFunction(() => /Map replaced/.test((document.getElementById('map-msg') || {}).textContent || ''));
  check(true, 'replacing the map works and says so');

  // ── The world map leads back to the island, not the old dashboard
  await s.click('a[href="/world.html"]'); await s.waitForURL('**/world.html');
  await s.waitForFunction(() => document.getElementById('back').getAttribute('href') === '/island.html');
  check(/My Island/.test(await s.textContent('#back')) && !(await s.isVisible('#my-island')), 'world map: one "My Island" link, no Dashboard link');
  await s.click('#back'); await s.waitForURL('**/island.html'); await s.waitForSelector('.map-wrap img');
  check(true, 'back from the world map returns to the island');

  // ── Coming back later with a saved session also lands on the island
  await s.goto(B + '/index.html'); await s.waitForURL('**/island.html');
  check(true, 'returning with a saved login goes straight to the island');

  // ── Log out
  await s.waitForSelector('#logout-btn'); await s.click('#logout-btn'); await s.waitForURL('**/index.html');
  check(await s.evaluate(() => localStorage.getItem('token')) === null, 'Log out clears the login and returns to the login page');
  check(!visited.some(u => /student\.html|hub\.html/.test(u)), `the old pages were never opened (visited: ${[...new Set(visited)].join(', ')})`);

  // ── A live-period student is untouched: still the old hub
  const x = await page();
  await loginForm(x, 'student', 'stuX@test.local');
  await x.waitForURL('**/hub.html');
  check(true, 'a 1st period student still lands on the old dashboard');

  // ── Teacher: the switch on the All islands tab
  const t = await page();
  await loginForm(t, 'teacher', 'teacher@test.local');
  await t.waitForURL('**/teacher.html');
  check(true, 'teacher still lands on the teacher dashboard');
  await t.goto(B + '/island_review.html'); await t.click('#tab-students'); await t.waitForSelector('#home-card .home-row');
  const rowText = async per => (await t.textContent(`#home-card .home-row[data-period="${per}"] .home-state`)).trim();
  check(/Island/.test(await rowText('Test')) && /Old dashboard/.test(await rowText('1st')), `teacher sees: Test = ${await rowText('Test')}, 1st = ${await rowText('1st')}`);
  await t.click('#home-card .home-row[data-period="1st"] button');
  // (the tab shows "Loading…" for a moment while it refreshes, so the row may be briefly absent)
  const stateOf1st = () => (document.querySelector('#home-card .home-row[data-period="1st"] .home-state') || {}).textContent || '';
  await t.waitForFunction(`/Island/.test((${stateOf1st})())`);
  check((await call(await login('student', 'stuX@test.local'), 'GET', '/home')).home === '/island.html', 'teacher switches 1st to the island with one button');
  await t.click('#home-card .home-row[data-period="1st"] button');
  await t.waitForFunction(`/Old dashboard/.test((${stateOf1st})())`);
  check(true, 'and back to the old dashboard');
  await t.screenshot({ path: `${SC}/3-teacher-switch.png` });

  // ── Phone width
  const m = await page({ width: 390, height: 800 });
  await loginForm(m, 'student', email); await m.waitForURL('**/island.html'); await m.waitForSelector('.map-wrap img');
  check(!(await m.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)), 'phone width (390px): no sideways scrolling');
  await m.screenshot({ path: `${SC}/4-phone.png`, fullPage: true });

  for (const [n, p] of [['student', s], ['1st', x], ['teacher', t], ['phone', m]]) check(!p.errs.length, `${n} page errors: ${p.errs.length ? p.errs.join(' | ') : 'none'}`);
  console.log(results.join('\n'));
  await br.close();
})().catch(e => { console.log(results.join('\n')); console.error('FAIL', e.message.split('\n')[0]); process.exit(1); });
