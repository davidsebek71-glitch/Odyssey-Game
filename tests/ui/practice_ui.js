// The practice island, browser test: the teacher opens it from the Toolbox and plays it from the
// grey beach to the lit hearth, with one wrong turn at each challenge on the way.
const ENV = require('../lib/env');
const { chromium } = require('playwright');
const SC = ENV.SHOTS + '/practice_shots';
require('fs').mkdirSync(SC, { recursive: true });
const B = ENV.BASE;
const call = async (t, m, p, b) => (await fetch(B + '/api' + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, body: b ? JSON.stringify(b) : undefined })).json();
const login = async (k, e) => (await call(null, 'POST', `/auth/${k}/login`, { email: e, password: ENV.PASSWORD })).token;
const results = []; const check = (ok, m) => { results.push((ok ? '✓ ' : '✗ ') + m); };

(async () => {
  const T = await login('teacher', 'teacher@test.local'), A = await login('student', 'stuA@test.local');
  const br = await chromium.launch();
  const pages = [];
  async function open(tok, type, url, viewport = { width: 1366, height: 900 }) {
    const ctx = await br.newContext({ viewport }); const p = await ctx.newPage(); p.setDefaultTimeout(15000);
    p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') p.errs.push(m.text()); });
    p.on('dialog', d => d.accept());
    await p.goto(B + '/index.html'); await p.evaluate(([t, ty]) => { localStorage.setItem('token', t); localStorage.setItem('userType', ty);
      if (ty === 'teacher') localStorage.setItem('user', JSON.stringify({ name: 'Test Teacher', type: 'teacher' })); }, [tok, type]);
    await p.goto(B + url); pages.push(p); return p;
  }

  // ── The door in the teacher portal
  const t = await open(T, 'teacher', '/teacher.html');
  await t.waitForSelector('#th-waiting');
  await t.getByRole('button', { name: /Toolbox/ }).first().click();
  await t.waitForSelector('#th-toolbox');
  const door = t.locator('#th-toolbox a', { hasText: 'Play the practice island' });
  check((await door.count()) === 1 && (await door.getAttribute('href')) === '/practice_island.html', 'the Toolbox on the teacher dashboard has "Play the practice island"');
  await door.click();
  await t.waitForSelector('#step-ashore');
  check(/an island someone built for you to play/.test(await t.textContent('#arrival')) && /Every answer is in something you can read/.test(await t.textContent('#arrival')), 'it opens on a card that says what the island is and that every answer can be read');
  await t.screenshot({ path: `${SC}/1-arrival.png` });
  await t.click('#step-ashore');
  await t.waitForSelector('#trouble');
  check(/The trouble on this island/.test(await t.textContent('#trouble')) && /hearth fire in the middle of my island has gone out/.test(await t.textContent('#trouble')) && /BRING WHAT HOLDS, WHAT FEEDS, AND WHAT WAKES\./.test(await t.textContent('#panel')) && /Three places still hold something you need/.test(await t.textContent('#beach-next')),
    'the beach shows the founding trouble, the carving, and that three places hold something');
  check((await t.locator('.spot').count()) === 4 && (await t.locator('.spot.shut').count()) === 1 && (await t.locator('#bag .slot.empty').count()) === 3, 'the map has three places and a shut hearth; the visitor carries nothing');
  await t.screenshot({ path: `${SC}/2-beach.png` });
  await t.locator('.spot[data-site="ending"]').click();
  await t.waitForSelector('#hearth-locked');
  check(/You have nothing yet to put in it/.test(await t.textContent('#hearth-locked')) && (await t.locator('#strike').count()) === 0, 'the hearth cannot be tried without the relics');

  // ── Site 1: the path
  await t.locator('.spot[data-site="yard"]').click();
  await t.waitForSelector('#puzzle .choice');
  check(/Still water hides what bites/.test(await t.textContent('#panel')) && (await t.locator('.story p.quote').count()) >= 3 && /Builder's notes/.test(await t.textContent('.notes')), 'the Potter\'s Yard shows the tablet as a found text, and the builder\'s notes for the teacher');
  await t.locator('.choice', { hasText: 'whispering reeds' }).click();
  await t.waitForSelector('#path-fail');
  check(/lying on the grey beach/.test(await t.textContent('#path-fail')) && (await t.locator('#bag .slot.empty').count()) === 3, 'a wrong turn: asleep, and back on the beach with nothing');
  await t.screenshot({ path: `${SC}/3-wrong-turn.png` });
  await t.click('#path-again');
  for (const label of ['stones in the running stream', 'noisy shallows', 'Watch your feet']) { await t.locator('.choice', { hasText: label }).click(); await t.waitForFunction(l => !document.querySelector('.choice') || ![...document.querySelectorAll('.choice')].some(b => b.textContent.includes(l)), label); }
  await t.waitForSelector('#relic-card');
  check(/The Ember Bowl/.test(await t.textContent('#relic-card')) && /The Ember Bowl/.test(await t.textContent('#bag')) && (await t.locator('.spot.done').count()) === 1, 'the three right turns: the Ember Bowl, now carried, and the place is marked done');
  await t.click('#onward');

  // ── Site 2: the stair
  await t.locator('.spot[data-site="stair"]').click();
  await t.waitForSelector('.stone');
  check((await t.locator('.stone').count()) === 12 && (await t.isDisabled('#climb')), 'the Olive Stair has twelve stones, and cannot be climbed until six are chosen');
  for (const label of ['+38', '+52', '+45', '+9', '+23', '+31']) await t.locator('.stone', { hasText: label }).first().click();
  check((await t.textContent('#sum-total')) === '198' && !(await t.isDisabled('#climb')), 'six stones chosen: the page says which step they reach (198)');
  await t.click('#climb');
  await t.waitForSelector('#sum-msg .msg.bad');
  check(/wrong step/.test(await t.textContent('#sum-msg')) && (await t.locator('.stone[aria-pressed="true"]').count()) === 0, 'the wrong step: the stones rattle back down');
  for (const label of ['+38', '−12', '+45', '−7', '+23', '+13']) await t.locator('.stone', { hasText: label }).first().click();
  check((await t.textContent('#sum-total')) === '100', '+38 −12 +45 −7 +23 +13 reaches step 100');
  await t.screenshot({ path: `${SC}/4-stair.png` });
  await t.click('#climb');
  await t.waitForSelector('#relic-card');
  check(/The Olive Tinder/.test(await t.textContent('#relic-card')), 'the Olive Tinder');
  await t.click('#onward');

  // ── Site 3: the wheels
  await t.locator('.spot[data-site="tower"]').click();
  await t.waitForSelector('.wheel');
  await t.click('#try-door');
  await t.waitForSelector('#dial-msg .msg.bad');
  check(/The door does not move/.test(await t.textContent('#dial-msg')), 'three owls: the door does not move');
  const turnTo = async (d, key) => { for (let i = 0; i < 7 && (await t.getAttribute('#wheel-' + d, 'data-key')) !== key; i++) await t.locator('.wheel').nth(d).locator('.next').click(); };
  await turnTo(1, 'dolphin'); await turnTo(2, 'star');
  await t.screenshot({ path: `${SC}/5-wheels.png` });
  await t.click('#try-door');
  await t.waitForSelector('#relic-card');
  check(/The Striking Stone/.test(await t.textContent('#relic-card')) && (await t.textContent('#onward')) === 'Go to the cold hearth' && (await t.locator('#bag .slot.empty').count()) === 0, 'owl, dolphin, star: the Striking Stone; all three carried, and the way on is the hearth');
  await t.click('#onward');

  // ── The ending
  await t.waitForSelector('.hollows');
  for (const k of ['flint', 'tinder', 'bowl']) await t.click(`.carry[data-relic="${k}"]`);
  await t.click('#strike');
  await t.waitForSelector('#end-msg .msg.bad');
  check(/Read the carving again/.test(await t.textContent('#end-msg')), 'the wrong order: the spark dies');
  for (const k of ['bowl', 'tinder', 'flint']) await t.click(`.carry[data-relic="${k}"]`);
  await t.screenshot({ path: `${SC}/6-hearth.png` });
  await t.click('#strike');
  await t.waitForSelector('#cost');
  check(/people breathe in at the same moment/.test(await t.textContent('#panel')) && /the three relics stay in the hearth/.test(await t.textContent('#cost')) && /THE ISLAND IS AWAKE/.test(await t.textContent('#panel')) && (await t.locator('#bag .slot', { hasText: 'Left in the hearth' }).count()) === 3,
    'what holds, what feeds, what wakes: the island wakes, the cost is named, and the relics are left in the hearth');
  await t.screenshot({ path: `${SC}/7-ending.png` });
  await t.reload(); await t.waitForSelector('#trouble');
  check(/The island is awake/.test(await t.textContent('#beach-next')) && (await t.locator('#arrival').count()) === 0, 'reloading keeps the finished island');
  await t.click('#restart');
  await t.waitForSelector('#step-ashore');
  check((await t.locator('#bag .slot.empty', { hasText: 'Nothing yet' }).count()) === 3, 'Start over puts everything back');

  // ── A student cannot open it yet
  const s = await open(A, 'student', '/practice_island.html');
  await s.waitForFunction(() => document.getElementById('fatal').style.display !== 'none');
  check(/not open yet/.test(await s.textContent('#fatal')) && (await s.locator('.spot').count()) === 0, 'a student who types the address is told it is not open yet');

  const errs = pages.flatMap(p => p.errs).filter(e => !/403/.test(e));
  check(errs.length === 0, `no page errors${errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''}`);
  await br.close();
  console.log(results.join('\n'));
  const failed = results.filter(r => r.startsWith('✗')).length;
  console.log(`\n${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(1); });
