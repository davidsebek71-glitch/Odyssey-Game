// The week 1 step template, browser test: the teacher opens it from the Toolbox, fills it in as a
// student would, is stopped by the checks, plays the step, buys a hint, and opens the lock.
const ENV = require('../lib/env');
const { chromium } = require('playwright');
const SC = ENV.SHOTS + '/step_shots';
require('fs').mkdirSync(SC, { recursive: true });
const B = ENV.BASE;
const call = async (t, m, p, b) => (await fetch(B + '/api' + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, body: b ? JSON.stringify(b) : undefined })).json();
const login = async (k, e) => (await call(null, 'POST', `/auth/${k}/login`, { email: e, password: ENV.PASSWORD })).token;
const results = []; const check = (ok, m) => { results.push((ok ? '✓ ' : '✗ ') + m); };
const STORY = 'You come down the cliff path to a ruined loom house. Half a tapestry still hangs on the frame, and a grey spider sits in the middle of it. A girl wove here once, better than anyone on the island, and she said so too loudly. The tapestry shows a goddess with an owl on her shoulder, tearing cloth in two. Under the frame lies a shuttle of pale olive wood, worn smooth. The thread on it has no end that you can find.';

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
  const t = await open(T, 'teacher', '/teacher.html');
  await t.waitForSelector('#th-waiting');
  await t.getByRole('button', { name: /Toolbox/ }).first().click();
  await t.waitForSelector('#th-toolbox');
  const door = t.locator('#th-toolbox a', { hasText: 'Try the week 1 step template' });
  check((await door.count()) === 1, 'the Toolbox has "Try the week 1 step template"');
  await door.click();
  await t.waitForSelector('#checklist');
  const left = async key => !(await t.locator(`#checklist li[data-key="${key}"]`).getAttribute('class') || '').includes('ok');
  check(/island that tells a story\. Classmates will play it/.test(await t.textContent('#goal-line')) && (await t.locator('#checklist li').count()) === 12 && (await t.locator('#checklist li.ok').count()) === 1 && (await t.isDisabled('#go-play')),
    'it opens on the goal, a six-part form, and a list of what is left; it cannot be played yet');
  check((await t.locator('#f-type option:not([disabled])').count()) === 3 && (await t.locator('#f-type option[disabled]').count()) === 4 && /A word puzzle \(opens later\)/.test(await t.textContent('#f-type')) && /choose from 2 kinds of puzzle/.test(await t.textContent('#card-4')),
    'the puzzle list offers two kinds this week and shows four more that open later');
  check(/The Ash Shelf/.test(await t.textContent('#example')) && /Opens with: flock/.test(await t.textContent('#example')), 'a finished example can be opened');
  await t.screenshot({ path: `${SC}/1-empty-form.png`, fullPage: true });

  await t.fill('#f-place_name', 'The Loom House');
  await t.locator('#map svg').click({ position: { x: 200, y: 120 } });
  check(!(await left('place_name')) && !(await left('spot')) && (await t.locator('#spot').count()) === 1 && /The Loom House/.test(await t.textContent('#map')), 'naming the place and tapping the map ticks both, and the name shows on the map');
  await t.selectOption('#f-myth', 'Athena');
  await t.fill('#f-borrowed', 'A mortal boasts that she is better than a goddess and is punished.');
  await t.fill('#f-story', 'A girl wove here once.');
  check((await left('story')) && /at least 60 words \(you have 5\)/.test(await t.textContent('#checklist li[data-key="story"]')), 'a short story part is counted and held back');
  await t.fill('#f-story', STORY);
  check(!(await left('story')) && !(await left('myth')), 'the full story part passes');
  await t.selectOption('#f-type', 'lock');
  check(/The answer has to be in your story part, word for word\./.test(await t.textContent('#type-blurb')), 'choosing "A lock to open" says what it is and gives its rule');
  await t.fill('#f-question', 'What kind of wood is the shuttle made of?');
  await t.locator('#pick .w', { hasText: /^olive$/ }).click();
  check((await t.textContent('#answer-shown')) === 'olive' && (await t.locator('#pick .w.sel').count()) === 1 && !(await left('answer')) && !(await left('fair')), 'tapping a word in the story part makes it the answer');
  await t.locator('#pick .w', { hasText: /^wood,$/ }).click();
  check((await t.textContent('#answer-shown')) === 'olive wood' && (await t.locator('#pick .w.sel').count()) === 2, 'tapping the next word makes it a two-word answer');
  await t.fill('#f-question', 'Is the shuttle made of olive wood or oak?');
  check((await left('fair')) && /gives the answer away/.test(await t.textContent('#checklist li[data-key="fair"]')), 'a question that contains the answer is held back');
  await t.fill('#f-question', 'What is the shuttle made of?');
  await t.fill('#f-hint_text', 'It is pale olive wood, look.');
  check((await left('hint')) && /Your hint gives the answer away/.test(await t.textContent('#checklist li[data-key="hint"]')), 'a hint that contains the answer is held back');
  await t.fill('#f-hint_text', 'Look again at the sentence that begins "Under the frame."');
  await t.fill('#f-carry_name', 'The Endless Shuttle');
  await t.fill('#f-carry_line', 'A shuttle whose thread never runs out.');
  check((await left('plan')) && (await t.isDisabled('#go-play')), 'without the thinking-ahead line it still cannot be played');
  await t.fill('#f-plan', 'The player will need the thread to find the way back out of the last place.');
  check((await t.locator('#checklist li.ok').count()) === 11 && (await left('tested')) && !(await t.isDisabled('#go-play')) && /Now open your own lock/.test(await t.textContent('#ready-line')), 'everything filled in: eleven of twelve ticked, and the author is told to open their own lock');
  await t.screenshot({ path: `${SC}/2-filled-form.png`, fullPage: true });

  // ── Play it
  await t.click('#go-play');
  await t.waitForSelector('#play-answer');
  check((await t.textContent('#play-place')) === 'The Loom House' && /grey spider/.test(await t.textContent('#play-story')) && (await t.textContent('#play-question')) === 'What is the shuttle made of?' && /You have 10 coins/.test(await t.textContent('#purse')) && !/olive wood\b.*olive wood/.test(await t.textContent('#play')),
    'the player sees the place, the story part, the question and a purse of 10 coins');
  await t.fill('#play-answer', 'oak'); await t.click('#try-lock');
  check(/The lock does not move/.test(await t.textContent('#play-msg')) && (await t.locator('#carried').count()) === 0, 'a wrong answer: the lock does not move');
  check((await t.textContent('#buy-hint')) === 'Buy a hint (costs 2 coins)', 'the hint is for sale at 2 coins');
  await t.click('#buy-hint');
  await t.waitForSelector('#hint-shown');
  check(/Look again at the sentence that begins "Under the frame\."/.test(await t.textContent('#hint-shown')) && /You have 8 coins/.test(await t.textContent('#purse')) && (await t.locator('#buy-hint').count()) === 0, 'buying it shows the author\'s hint and takes 2 coins; it cannot be bought twice');
  await t.screenshot({ path: `${SC}/3-play-hint.png`, fullPage: true });
  await t.fill('#play-answer', ' Olive Wood. '); await t.click('#try-lock');
  await t.waitForSelector('#carried');
  check(/The lock opens/.test(await t.textContent('#lock-open')) && /The Endless Shuttle/.test(await t.textContent('#carried')) && /A shuttle whose thread never runs out\./.test(await t.textContent('#carried')), 'the right answer, capitals and full stop aside: the lock opens and the player carries the shuttle forward');
  await t.screenshot({ path: `${SC}/4-play-open.png`, fullPage: true });
  await t.click('#tab-build');
  check((await t.locator('#checklist li.ok').count()) === 12 && /This step is ready/.test(await t.textContent('#ready-line')), 'back on the form, all twelve are ticked and the step is ready');
  await t.reload(); await t.waitForSelector('#checklist');
  check((await t.inputValue('#f-place_name')) === 'The Loom House' && (await t.locator('#checklist li.ok').count()) === 12, 'reloading keeps the draft');
  await t.fill('#f-question', 'What is the shuttle under the frame made of?');
  check((await left('tested')), 'changing the step after testing means it must be tested again');
  // ── The other kind this week: a riddle. Its rule: the riddle must be asked in the story part.
  const RIDDLE = 'I have a mouth but never speak and a bed but never sleep. What am I?';
  await t.selectOption('#f-type', 'riddle');
  check((await t.inputValue('#f-question')) === '' && (await t.locator('#pick').count()) === 0 && (await t.locator('.chip', { hasText: 'I have … but no …' }).count()) === 1 && /has to be asked in your story part, word for word/.test(await t.textContent('#type-blurb')),
    'switching to a riddle clears the lock, swaps in the riddle boxes and starters, and gives the riddle\'s rule');
  await t.fill('#f-question', RIDDLE); await t.fill('#f-answer', 'a river');
  check((await left('question')) && /has to be asked in your story part, word for word/.test(await t.textContent('#checklist li[data-key="question"]')), 'a riddle that is not yet in the story part is held back');
  await t.fill('#f-story', STORY + ' On the doorpost someone has carved: ' + RIDDLE);
  await t.fill('#f-hint_text', 'Think about what runs past the bottom of the cliff.');
  check(!(await left('question')) && !(await left('answer')) && !(await left('fair')) && !(await t.isDisabled('#go-play')), 'once the riddle is copied into the story part it passes');
  await t.screenshot({ path: `${SC}/5-riddle-form.png`, fullPage: true });
  await t.click('#go-play');
  await t.waitForSelector('#play-answer');
  check((await t.textContent('#play-question')) === 'Answer the riddle: ' + RIDDLE, 'the player is asked to answer the riddle');
  await t.fill('#play-answer', 'the sea'); await t.click('#try-lock');
  check(/That is not it\. Read the riddle again/.test(await t.textContent('#play-msg')), 'a wrong answer to a riddle');
  await t.fill('#play-answer', 'River'); await t.click('#try-lock');
  await t.waitForSelector('#carried');
  check(/The lock opens/.test(await t.textContent('#lock-open')), '"River" opens a riddle whose answer was written "a river"');
  await t.click('#tab-build');
  await t.click('#start-over');
  check((await t.inputValue('#f-place_name')) === '' && (await t.locator('#checklist li.ok').count()) === 1, 'Start over clears the form');

  const s = await open(A, 'student', '/step_builder.html');
  await s.waitForFunction(() => document.getElementById('fatal').style.display !== 'none');
  check(/not open yet/.test(await s.textContent('#fatal')), 'a student who types the address is told it is not open yet');

  const errs = pages.flatMap(p => p.errs).filter(e => !/403/.test(e));
  check(errs.length === 0, `no page errors${errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''}`);
  await br.close();
  console.log(results.join('\n'));
  const failed = results.filter(r => r.startsWith('✗')).length;
  console.log(`\n${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(1); });
