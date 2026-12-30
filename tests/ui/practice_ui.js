// The model island, browser test: a student plays it start to finish, leaves and comes back, goes
// back to a finished place, plays again the other way; the teacher sees the notes.
const ENV = require('../lib/env');
const { chromium } = require('playwright');
const SC = ENV.SHOTS + '/practice_shots';
require('fs').mkdirSync(SC, { recursive: true });
const B = ENV.BASE;
const login = async (k, e) => (await (await fetch(`${B}/api/auth/${k}/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: e, password: ENV.PASSWORD }) })).json()).token;
const results = []; const check = (ok, m) => { results.push((ok ? '✓ ' : '✗ ') + m); };

(async () => {
  const T = await login('teacher', 'teacher@test.local'), A = await login('student', 'stuA@test.local'), C = await login('student', 'stuC@test.local');
  const br = await chromium.launch(); const pages = [];
  const sign = (p, tok, type) => p.evaluate(([t, ty]) => { localStorage.setItem('token', t); localStorage.setItem('userType', ty); if (ty === 'teacher') localStorage.setItem('user', JSON.stringify({ name: 'Test Teacher', type: 'teacher' })); }, [tok, type]);
  async function open(tok, type, url, viewport = { width: 1366, height: 620 }, keepWait) {
    const ctx = await br.newContext({ viewport }); const p = await ctx.newPage(); p.setDefaultTimeout(15000);
    p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') p.errs.push(m.text()); }); p.on('dialog', d => d.accept());
    // The wait on Next is checked once below; everywhere else it is taken off
    if (!keepWait) await p.route('**/api/practice/island', async r => { const a = await r.fetch(); r.fulfill({ response: a, json: { ...(await a.json()), next_wait_seconds: 0 } }); });
    await p.goto(B + '/index.html'); await sign(p, tok, type); await p.goto(B + url); pages.push(p); return p;
  }
  const all = async p => { await p.waitForSelector('#next-piece, #challenge > *'); if (await p.locator('#show-all').count()) await p.click('#show-all'); };   // read to the end of this place
  const txt = (p, s) => p.textContent(s);
  const turn = async (p, d, key) => { for (let i = 0; i < 7 && (await p.getAttribute('#wheel-' + d, 'data-key')) !== key; i++) await p.locator('.wheel').nth(d).locator('.next').click(); };
  const stones = async (p, L) => { for (const l of L) await p.locator('.stone', { hasText: l }).first().click(); };

  const s = await open(A, 'student', '/island.html');
  await s.waitForSelector('#model-link');
  await s.click('#model-link'); await s.waitForSelector('#step-ashore');
  check(/Soon you will build one/.test(await txt(s, '#arrival')), 'a student opens it from their island, and is told they will build one');
  await s.screenshot({ path: `${SC}/1-arrival.png` });
  await s.keyboard.press('Enter'); await s.waitForSelector('#trouble');
  check((await s.locator('#places button:not([disabled])').count()) === 1 && (await s.locator('.spot[role="button"]').count()) === 1 && /hearth fire/.test(await txt(s, '#trouble')), 'only the first place is open, and the trouble is shown');
  await s.screenshot({ path: `${SC}/2-yard.png` });
  check(/^1 of \d$/.test(await txt(s, '.count')) && (await s.locator('.choice').count()) === 0 && (await s.locator('#story p').count()) <= 2, 'the story starts with one short piece, and the choice is not shown yet');
  const p1 = await txt(s, '#story'); await s.click('#next-piece'); const p2 = await txt(s, '#story');
  check(p2.startsWith(p1) && p2.length > p1.length && (await s.locator('#story p.new').count()) >= 1, 'Next adds a piece and keeps what was already read');
  await s.reload(); await s.waitForSelector('#next-piece'); check(/^2 of/.test(await txt(s, '.count')), 'a refresh keeps the reader\'s place in the story');
  while (await s.locator('#next-piece').count()) { await s.focus('#next-piece'); await s.keyboard.press('Enter'); }
  await s.waitForSelector('.choice');
  check(await s.evaluate(() => { const c = document.querySelector('.choice').getBoundingClientRect(); return c.top >= 0 && c.bottom <= innerHeight; }), 'after the last piece the choice appears beside the story, on screen');
  await s.screenshot({ path: `${SC}/2b-choice.png` });
  await s.locator('.choice[data-choice="took"]').focus(); await s.keyboard.press('Enter'); await s.waitForSelector('#entry-card');
  check(/small red eye/.test(await txt(s, '#win')) && /The Fire Bowl/.test(await txt(s, '#journal')) && (await s.locator('.choice').count()) === 0, 'the choice has an immediate result, cannot be made twice, and the bowl is in the journal');
  await s.screenshot({ path: `${SC}/3-result.png` });

  await s.click('#onward'); await s.waitForSelector('#next-piece'); await all(s); await s.waitForSelector('.stone');
  await stones(s, ['+40', '+19', '+12']); await s.click('#try'); await s.waitForSelector('#miss .msg.bad');
  await s.click('.hint summary'); check(/bring you back down/.test(await txt(s, '.hint')), 'a wrong set can be tried again, and the hint is free');
  await stones(s, ['+27', '+31', '−8']); check((await txt(s, '#sum-total')) === '50', '27 + 31 − 8 is step 50');
  await s.screenshot({ path: `${SC}/4-stair.png` });
  await s.click('#try'); await s.waitForSelector('#entry-card');

  await s.click('#onward'); await s.waitForSelector('#next-piece');
  check(await s.evaluate(() => { const y = document.getElementById('story').getBoundingClientRect().top; return y >= 0 && y < innerHeight / 2; }), 'a new place opens at its first line');
  await all(s); await s.waitForSelector('#word');
  check(await s.evaluate(() => { const y = document.getElementById('word').getBoundingClientRect(); return y.top >= 0 && y.bottom <= innerHeight; }), 'the puzzle is on screen while the story can be scrolled');
  check(/glad of the coal/.test(await txt(s, '#story')) && !/no light to cross/.test(await txt(s, '#panel')), 'the marsh: the coal comes back');
  await s.fill('#word', 'potter'); await s.keyboard.press('Enter'); await s.waitForSelector('#miss .msg.bad');
  await s.waitForTimeout(800); check((await s.evaluate(() => getComputedStyle(document.body, '::before').backgroundImage)).includes('marsh.webp'), 'each place has its own scene behind it');
  await s.screenshot({ path: `${SC}/5-marsh.png` });
  // Leave in the middle, and come back
  await s.goto(B + '/island.html'); await s.goto(B + '/practice_island.html'); await s.waitForSelector('#word');
  check((await s.locator('#arrival').count()) === 0 && (await s.locator('#journal li.full').count()) === 2 && /glad of the coal/.test(await txt(s, '#story')), 'leaving and coming back: same place, same journal, same consequence');
  await s.locator('#places button').first().click(); await s.waitForSelector('#chose');
  check(/Take the bowl/.test(await txt(s, '#chose')) && (await s.locator('.choice').count()) === 0, 'a finished place can be read again without changing the choice');
  await s.locator('#places button[data-place="marsh"]').click(); await s.waitForSelector('#word');
  await s.fill('#word', 'The net maker'); await s.keyboard.press('Enter'); await s.waitForSelector('#entry-card');

  await s.click('#onward'); await s.waitForSelector('#next-piece'); await all(s); await s.waitForSelector('.wheel');
  await turn(s, 0, 'owl'); await turn(s, 1, 'dolphin'); await turn(s, 2, 'star');
  await s.screenshot({ path: `${SC}/6-tower.png` });
  await s.click('#try'); await s.waitForSelector('#entry-card');
  await s.click('#onward'); await all(s); await s.waitForSelector('.hollows');
  for (const k of ['promise', 'branch', 'stone']) await s.click(`.carry[data-entry="${k}"]`);
  await s.click('#try'); await s.waitForSelector('#miss .msg.bad');
  for (const k of ['bowl', 'branch', 'stone']) await s.click(`.carry[data-entry="${k}"]`);
  await s.screenshot({ path: `${SC}/7-hearth.png` });
  await s.click('#try'); await s.waitForSelector('.decide');
  await s.reload(); await s.waitForSelector('.decide');
  check((await s.locator('.decide').count()) === 2, 'the hearth is lit; the last decision is still waiting after a refresh');
  await s.screenshot({ path: `${SC}/8-decision.png` });
  await s.click('.decide[data-choice="mark"]'); await s.waitForSelector('#ending'); await all(s); await s.waitForSelector('#made');
  check(/burns tonight/.test(await txt(s, '#ending-title')) && /gone blue/.test(await txt(s, '#ending')) && /one of the two endings/.test(await txt(s, '#seen')) && (await s.locator('#made details').count()) === 6 && (await s.locator('.notes').count()) === 0, 'the first ending remembers the first choice, says there is another, and shows how the island was built; no teacher notes');
  await s.screenshot({ path: `${SC}/9-ending.png`, fullPage: true });
  await s.reload(); await s.waitForSelector('#ending'); check(true, 'the ending is kept after a refresh');

  // The other way
  await s.click('#again'); await s.waitForSelector('#step-ashore'); await s.click('#step-ashore');
  check((await s.locator('#journal li.full').count()) === 0, 'playing again empties the journal'); await all(s);
  await s.click('.choice[data-choice="left"]'); await s.waitForSelector('#onward'); await s.click('#onward'); await s.waitForSelector('#next-piece'); await all(s);
  await stones(s, ['+27', '+31', '−8']); await s.click('#try'); await s.waitForSelector('#entry-card'); await s.click('#onward'); await s.waitForSelector('#next-piece'); await all(s); await s.waitForSelector('#word');
  check(/no light to cross/.test(await txt(s, '#story')) && !/glad of the coal/.test(await txt(s, '#panel')), 'the other choice: a different scene at the marsh');
  await s.fill('#word', 'netmaker'); await s.click('#try'); await s.waitForSelector('#entry-card'); await s.click('#onward'); await all(s);
  await turn(s, 0, 'owl'); await turn(s, 1, 'dolphin'); await turn(s, 2, 'star'); await s.click('#try'); await s.waitForSelector('#entry-card'); await s.click('#onward'); await all(s);
  for (const k of ['bowl', 'branch', 'stone']) await s.click(`.carry[data-entry="${k}"]`);
  await s.click('#try'); await s.waitForSelector('.decide'); await s.click('.decide[data-choice="tell"]'); await s.waitForSelector('#ending'); await all(s); await s.waitForSelector('#seen');
  check(/will be kept/.test(await txt(s, '#ending-title')) && /met before/.test(await txt(s, '#ending')) && /both endings/.test(await txt(s, '#seen')), 'the second ending, and both are now found');

  // A second student on the same Chromebook
  await sign(s, C, 'student'); await s.goto(B + '/practice_island.html'); await s.waitForSelector('#step-ashore');
  check((await s.locator('#journal li.full').count()) === 0, 'another student on the same computer starts their own game');

  // A failed connection loses nothing
  await s.click('#step-ashore'); await all(s); await s.route('**/api/practice/choose', r => r.abort()); const before = s.errs.length;
  await s.click('.choice[data-choice="took"]'); await s.waitForSelector('.msg.bad');
  check(/could not be reached/.test(await txt(s, '.msg.bad')) && !(await s.isDisabled('.choice[data-choice="took"]')), 'a lost connection says so and can be tried again'); s.errs.length = before;

  // Next stays unlit for 12 seconds after each piece, whatever the student does
  const w = await open(await login('student', 'stuD@test.local'), 'student', '/practice_island.html', undefined, true); await w.waitForSelector('#step-ashore'); await w.click('#step-ashore');
  await w.reload(); await w.waitForSelector('#next-piece'); const t0 = Date.now();
  check((await w.isDisabled('#next-piece')) && (await w.locator('#show-all').count()) === 0, 'a first-time reader gets an unlit Next and no way to show it all');
  await w.screenshot({ path: `${SC}/11-unlit.png` });
  for (let i = 0; i < 5; i++) await w.click('#next-piece', { force: true }).catch(() => {});
  check(/^1 of/.test(await txt(w, '.count')), 'clicking an unlit Next does nothing');
  await w.waitForSelector('#next-piece:not([disabled])', { timeout: 20000 }); const took = Date.now() - t0;
  await w.screenshot({ path: `${SC}/12-lit.png` });
  await w.click('#next-piece'); check(took > 10500 && took < 16000 && /^2 of/.test(await txt(w, '.count')) && (await w.isDisabled('#next-piece')), `it lights after about 12 seconds (${(took / 1000).toFixed(1)}), works, and the next one waits again`);
  await w.evaluate(() => { const k = Object.keys(localStorage).find(x => x.startsWith('model-island')); const v = JSON.parse(localStorage.getItem(k)); v.seen = ['mark']; localStorage.setItem(k, JSON.stringify(v)); });
  await w.reload(); await w.waitForSelector('#next-piece'); check(!(await w.isDisabled('#next-piece')) && (await w.locator('#show-all').count()) === 1, 'a student who has reached an ending can read again at their own speed');

  // Narrow and zoomed screens do not scroll sideways
  const z = await open(C, 'student', '/practice_island.html', { width: 683, height: 384 }); await z.waitForSelector('#step-ashore'); await z.click('#step-ashore'); await all(z);
  check(await z.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'at 200% zoom on a Chromebook nothing runs off the side'); await z.screenshot({ path: `${SC}/10-zoom.png`, fullPage: true });

  const t = await open(T, 'teacher', '/teacher.html'); await t.waitForSelector('#th-waiting');
  await t.getByRole('button', { name: /Toolbox/ }).first().click(); await t.waitForSelector('#th-toolbox');
  await t.locator('#th-toolbox a', { hasText: 'Play the model island' }).click(); await t.waitForSelector('#step-ashore'); await t.click('#step-ashore');
  check(/teacher only/.test(await txt(t, '.notes')), 'the teacher opens it from the Toolbox and sees how each place is built');

  const errs = pages.flatMap(p => p.errs);
  check(errs.length === 0, `no page errors${errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''}`);
  await br.close(); console.log(results.join('\n'));
  const failed = results.filter(r => r.startsWith('✗')).length; console.log(`\n${failed} failed`); process.exit(failed ? 1 : 0);
})().catch(e => { console.log(results.join('\n')); console.error('CRASH', e); process.exit(1); });
