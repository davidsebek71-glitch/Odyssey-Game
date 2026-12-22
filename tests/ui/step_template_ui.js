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
const STORY = 'You come down the cliff path to a ruined loom house. Half a tapestry still hangs on the frame, and a grey spider sits in the middle of it. A girl wove here once, better than anyone on the island, and she said so too loudly. The tapestry shows a goddess with an owl on her shoulder, tearing cloth in two. Under the frame lies a shuttle of pale olive wood, worn smooth. The thread on it has no end that you can find. Dust lies thick on the floor, and nobody has swept here since the weaving stopped. Wind comes in through a hole in the roof and moves the hanging cloth, so that the woven faces seem to breathe. On the wall someone has hung a row of wooden combs, each one carved with a different bird. Behind the frame there is a low door with no handle, and it will not open when you push. Whatever the weaver was proud of, and whatever it cost her, is still in this room. Read the cloth with care before you touch anything else.';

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
  check((await t.locator('#f-type option:not([disabled])').count()) === 3 && (await t.locator('#f-type option[disabled]').count()) === 5 && /A word puzzle \(opens later\)/.test(await t.textContent('#f-type')) && /choose from 2 kinds of puzzle/.test(await t.textContent('#card-4')),
    'the puzzle list offers two kinds this week and shows five more that open later');
  check(/The Ash Shelf/.test(await t.textContent('#example')) && /Opens with: flock/.test(await t.textContent('#example')), 'a finished example can be opened');
  await t.screenshot({ path: `${SC}/1-empty-form.png`, fullPage: true });

  await t.fill('#f-place_name', 'The Loom House');
  await t.locator('#map svg').click({ position: { x: 200, y: 120 } });
  check(!(await left('place_name')) && !(await left('spot')) && (await t.locator('#spot').count()) === 1 && /The Loom House/.test(await t.textContent('#map')), 'naming the place and tapping the map ticks both, and the name shows on the map');
  await t.selectOption('#f-myth', 'Athena');
  await t.fill('#f-borrowed', 'A mortal boasts that she is better than a goddess and is punished.');
  await t.fill('#f-story', 'A girl wove here once.');
  check((await left('story')) && /at least 175 words \(you have 5\)/.test(await t.textContent('#checklist li[data-key="story"]')), 'a short story part is counted and held back');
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
  check((await t.locator('#checklist li.ok').count()) === 11 && (await left('tested')) && !(await t.isDisabled('#go-play')) && /Now solve your own puzzle/.test(await t.textContent('#ready-line')), 'everything filled in: eleven of twelve ticked, and the author is told to open their own lock');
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
  check(/That is it\. The way is open\./.test(await t.textContent('#lock-open')), '"River" solves a riddle whose answer was written "a river"');
  await t.click('#tab-build');

  // ── The riddle workshop: solve three, start from the answer, collect, build clues, place it, try it on a friend
  await t.selectOption('#f-type', 'lock'); await t.selectOption('#f-type', 'riddle');
  await t.fill('#f-story', STORY);
  check((await t.locator('.stage').count()) === 6 && /Sphinx/.test(await t.textContent('#riddle-intro')) && (await t.locator('#riddle-stage-1 .model').count()) === 3 && !(await t.isVisible('#model-1 p')), 'the workshop has six stages; the first shows three riddles to solve, with their answers folded away');
  await t.click('#model-1 summary');
  check(/A person\./.test(await t.textContent('#model-1 p')) && /three different times/.test(await t.textContent('#model-1 p')), 'opening a model riddle shows its answer and how it was made');
  check((await t.locator('#riddle-coach').count()) === 0 && (await t.isDisabled('#riddle-place')), 'before there is a riddle there is no coaching and nothing to place');
  await t.fill('#f-answer', 'a river');
  check((await t.locator('#riddle-shared .idea').allTextContents()).join() === 'mouth,bed,bank,runs,falls', 'naming the answer offers the words it shares with living things');
  await t.locator('#riddle-shared .idea', { hasText: 'mouth' }).click(); await t.locator('#riddle-shared .idea', { hasText: 'bed' }).click();
  check((await t.inputValue('#f-riddle-notes')) === 'mouth, bed', 'tapping a shared word adds it to the notes');
  await t.fill('#f-answer', 'a dragon');
  check((await t.locator('#riddle-shared .idea').count()) === 0 && /Hunt for riddle gold/.test(await t.textContent('#riddle-shared')), 'an answer the game has no words for gets questions to hunt with instead');
  await t.fill('#f-answer', 'a river');
  await t.locator('#riddle-frames .chip', { hasText: 'I have … but no …' }).click();
  await t.fill('#clue-0-a', 'a mouth');
  check((await t.inputValue('#f-question')) === '', 'a clue with a gap still empty is not written into the riddle');
  await t.fill('#clue-0-b', 'voice');
  check((await t.inputValue('#f-question')) === 'I have a mouth but no voice.\nWhat am I?' && !(await t.locator('#riddle-coach li[data-key="length"]').getAttribute('class')).includes('ok') && /Aim for 3 to 6 clues\. You have 1\./.test(await t.textContent('#riddle-coach')),
    'filling the gaps writes the clue into the riddle, ending "What am I?"; the coach asks for more clues');
  await t.locator('#riddle-frames .chip', { hasText: 'You will find me …' }).click(); await t.fill('#clue-1-a', 'wherever the ground is lowest');
  await t.locator('#riddle-frames .chip', { hasText: 'I … but never …' }).click(); await t.fill('#clue-2-a', 'run'); await t.fill('#clue-2-b', 'walk');
  check((await t.locator('#riddle-coach li.ok').count()) === 4 && /biggest|most away last/.test(await t.textContent('#riddle-coach li[data-key="last"]')), 'with three clues the coach ticks length, secrecy, voice and twist, and reminds the writer to put the giveaway last');
  await t.click('[aria-label="Move clue 2 down"]');
  const BUILT = 'I have a mouth but no voice.\nI run but never walk.\nYou will find me wherever the ground is lowest.\nWhat am I?';
  check((await t.inputValue('#f-question')) === BUILT && (await t.inputValue('#clue-2-a')) === 'wherever the ground is lowest', 'a clue can be moved down so the one that gives most away comes last');
  check((await left('question')) && /not in your story part yet/.test(await t.textContent('#riddle-place-line')), 'the riddle is not in the story part yet');
  await t.click('#riddle-place');
  check((await t.inputValue('#f-story')) === STORY + '\n\n' + BUILT && !(await left('question')) && /who asks it, or where it is carved/.test(await t.textContent('#riddle-place-line')) && (await t.isDisabled('#riddle-place')) && /words/.test(await t.textContent('#story-count')),
    'one button puts the riddle into the story part, so the rule is met without retyping');
  const POLISHED = BUILT.replace('I run but never walk.', 'I run all day but never walk.');
  await t.fill('#f-question', POLISHED);
  check((await left('question')) && (await t.locator('#riddle-rebuild').count()) === 1 && !(await t.isDisabled('#riddle-place')), 'polishing the riddle by hand means it has to be placed again');
  await t.fill('#clue-0-b', 'tongue');
  check((await t.inputValue('#f-question')) === POLISHED, 'once the writer has polished it by hand, changing a clue does not overwrite their words');
  await t.fill('#clue-0-b', 'voice');
  await t.click('#riddle-place');
  check((await t.inputValue('#f-story')) === STORY + '\n\n' + POLISHED && !(await left('question')), 'placing it again swaps the old riddle in the story part for the new one');
  await t.click('#riddle-friend');
  check((await t.textContent('#riddle-veil-text')) === POLISHED && !/river/i.test(await t.textContent('#riddle-veil')), 'a friend sees the riddle alone on the screen, without the answer');
  await t.screenshot({ path: `${SC}/5c-riddle-friend.png` });
  await t.click('#friend-first');
  check((await t.locator('#riddle-veil').count()) === 0 && /Too easy is the easiest thing to fix/.test(await t.textContent('#riddle-friend-advice')), 'saying how the friend did brings advice on what to change');
  await t.screenshot({ path: `${SC}/5b-riddle-workshop.png`, fullPage: true });
  await t.reload(); await t.waitForSelector('#riddle-clues');
  check((await t.inputValue('#clue-1-a')) === 'run' && (await t.inputValue('#f-riddle-notes')) === 'mouth, bed' && (await t.inputValue('#f-question')) === POLISHED && /Too easy/.test(await t.textContent('#riddle-friend-advice')), 'the clues, notes, riddle and advice are kept on reload');
  await t.click('#go-play'); await t.waitForSelector('#play-answer');
  check((await t.textContent('#play-question')) === 'Answer the riddle: ' + POLISHED, 'the player is asked the workshop riddle');
  await t.fill('#play-answer', 'the river'); await t.click('#try-lock'); await t.waitForSelector('#carried');
  await t.click('#tab-build');

  // ── A lock that opens with wheels: beaver, duck, turtle
  await t.selectOption('#f-type', 'lock');
  check((await t.locator('#lock-style button').count()) === 2 && (await t.getAttribute('#lock-style-word', 'aria-pressed')) === 'true' && (await t.locator('#pick').count()) === 1, 'a lock asks how it opens: a word to type (the usual way) or three wheels to turn');
  await t.click('#lock-style-wheels');
  await t.fill('#f-story', STORY + ' First a beaver came to the water, then a duck, and last a turtle. A heron, an otter and a frog only watched.');
  check(/Three wheels/.test(await t.textContent('#lock-style-blurb')) && (await t.locator('#seq .slot').count()) === 3 && (await left('answer')), 'choosing wheels swaps in the wheel tools');
  await t.fill('#f-question', 'Set the three wheels to the animals, in the order they came.');
  for (const w of ['beaver', 'duck', 'turtle']) await t.locator('#pick .w', { hasText: new RegExp('^' + w + '\\W*$') }).first().click();
  check(/spelling matters/.test(await t.textContent('#decoy-help')) && /Capital letters do not matter/.test(await t.textContent('#decoy-help')), 'the form says that typed decoys must be spelled as they are in the story part');
  await t.fill('#f-decoy-0', 'Herron'); await t.fill('#f-decoy-1', 'OTTER'); await t.fill('#f-decoy-2', 'duck');
  check(/"Herron" is not in your story part\. Check the spelling/.test(await t.textContent('#decoy-notes li[data-decoy="0"]')) && (await t.getAttribute('#decoy-notes li[data-decoy="1"]', 'class')) === 'ok' && /already on the wheels/.test(await t.textContent('#decoy-notes li[data-decoy="2"]')) && (await left('fair')),
    'a misspelled decoy is named as it is typed, capitals are forgiven, and a decoy already on the wheels is refused');
  await t.fill('#f-decoy-0', 'heron'); await t.fill('#f-decoy-1', 'otter'); await t.fill('#f-decoy-2', 'frog');
  check((await t.locator('#decoy-notes li.ok').count()) === 3 && (await t.locator('#wheel-pics .tile').count()) === 6 && (await t.textContent('#wheel-pics .tile[data-thing="beaver"] .wpic')) === '🦫' && (await t.textContent('#wheel-pics .tile[data-thing="turtle"] .wpic')) === '🐢',
    'all three decoys are found, and the form shows the picture each of the six things will have on the wheels');
  await t.selectOption('#wheel-pics select[data-thing="heron"]', '🐦');
  check((await t.textContent('#wheel-pics .tile[data-thing="heron"] .wpic')) === '🐦', 'the author can change a picture');
  check(!(await left('answer')) && !(await left('fair')) && !(await t.isDisabled('#go-play')), 'three animals tapped in order and three decoys from the story part pass');
  await t.click('#go-play'); await t.waitForSelector('#wheel-0');
  const spin = async (d, want) => { for (let i = 0; i < 6 && (await t.getAttribute('#wheel-' + d, 'data-key')) !== want; i++) await t.click(`[aria-label="Turn wheel ${d + 1} on"]`); };
  await spin(0, 'duck'); await spin(1, 'beaver'); await spin(2, 'turtle');
  check((await t.textContent('#wheel-0 .wpic')) === '🦆' && (await t.textContent('#wheel-0 .word')) === 'duck' && (await t.textContent('#wheel-2 .wpic')) === '🐢', 'each wheel shows a picture above the word');
  await t.screenshot({ path: `${SC}/5e-lock-wheels-play.png` });
  await t.click('#try-lock');
  check(/The wheels grind and stop/.test(await t.textContent('#play-msg')), 'the right animals in the wrong order do not open it');
  await spin(0, 'beaver'); await spin(1, 'duck'); await t.click('#try-lock'); await t.waitForSelector('#carried');
  check(/The lock opens\./.test(await t.textContent('#lock-open')), 'beaver, duck, turtle opens the lock');
  await t.screenshot({ path: `${SC}/5d-lock-wheels.png`, fullPage: true });
  await t.click('#tab-build');
  await t.reload(); await t.waitForSelector('#seq');
  check((await t.getAttribute('#lock-style-wheels', 'aria-pressed')) === 'true', 'the wheel lock is kept on reload');

  // ── Later weeks: the trial bar opens more kinds, and a kind already used drops off the list
  check(/Trial settings \(students do not see this\)/.test(await t.textContent('#trial')), 'a bar above the form lets the teacher choose the week being tried');
  await t.selectOption('#trial-week', '2');
  await t.waitForSelector('#f-type');
  check((await t.locator('#f-type option:not([disabled])').count()) === 4 && /A word puzzle/.test(await t.locator('#f-type option:not([disabled])').nth(3).textContent()), 'week 2 adds the word puzzle: three kinds on offer');
  await t.check('#used-lock');
  check((await t.locator('#f-type option:not([disabled])').count()) === 3 && /A lock to open \(already used\)/.test(await t.textContent('#f-type')) && /choose from 2 kinds/.test(await t.textContent('#card-4')), 'marking the lock as used takes it off the list: two kinds on offer again');
  await t.selectOption('#trial-week', '6');
  check((await t.locator('#f-type option:not([disabled])').count()) === 7, 'week 6 offers the other six kinds');

  // A word puzzle in pigpen
  await t.selectOption('#f-type', 'word');
  await t.fill('#f-question', 'Scratched under the frame, in signs you half remember:');
  await t.locator('#pick .w', { hasText: /^spider$/ }).click();
  await t.selectOption('#f-code', 'pigpen');
  check((await t.locator('#coded svg').count()) === 6 && (await t.locator('#code-key span').count()) === 26 && !(await left('answer')), 'tapping "spider" and choosing pigpen shows six signs and a 26-letter key: the game did the coding');
  await t.screenshot({ path: `${SC}/6-word-pigpen.png`, fullPage: true });
  await t.selectOption('#f-code', 'atbash');
  check((await t.textContent('#coded')) === 'HKRWVI', 'changing the code to atbash rewrites it (HKRWVI)');
  await t.fill('#f-hint_text', 'Match each sign to the key, one letter at a time.');
  await t.click('#go-play');
  await t.waitForSelector('#play-answer');
  check((await t.textContent('#play #coded')) === 'HKRWVI' && (await t.locator('#play #code-key span').count()) === 26 && (await t.textContent('#play-question')) === 'What does it say?', 'the player sees the coded word, the key, and "What does it say?"');
  await t.fill('#play-answer', 'Spider'); await t.click('#try-lock');
  await t.waitForSelector('#carried');
  check(/The way is open/.test(await t.textContent('#lock-open')), 'typing the decoded word solves it');
  await t.click('#tab-build');

  // Things in order
  await t.selectOption('#f-type', 'order');
  await t.fill('#f-question', 'Set the wheels to what you see as you come in, first to last.');
  for (const w of [/^tapestry$/, /^spider$/, /^shuttle$/]) await t.locator('#pick .w', { hasText: w }).first().click();
  check(/First: tapestry/.test(await t.textContent('#seq')) && /Third: shuttle/.test(await t.textContent('#seq')) && (await left('fair')), 'tapping three things fills First, Second and Third; decoys are still needed');
  await t.fill('#f-decoy-0', 'owl'); await t.fill('#f-decoy-1', 'thread'); await t.fill('#f-decoy-2', 'dragon');
  check((await left('fair')) && /named in your story part too/.test(await t.textContent('#checklist li[data-key="fair"]')), 'a decoy the story part never names is held back');
  await t.fill('#f-decoy-2', 'girl');
  await t.fill('#f-hint_text', 'Read the story part from the top and note each thing as it appears.');
  check(!(await left('fair')) && !(await t.isDisabled('#go-play')), 'three decoys from the story part pass');
  await t.click('#go-play');
  await t.waitForSelector('.wheel');
  check((await t.locator('.wheel').count()) === 3 && (await t.textContent('#wheel-0 .word')) === 'girl', 'the player gets three wheels, each starting on the first of six things in ABC order');
  await t.click('#try-lock');
  check(/The wheels grind and stop/.test(await t.textContent('#play-msg')), 'three of the same: the wheels grind and stop');
  const turnTo = async (d, key) => { for (let i = 0; i < 7 && (await t.getAttribute('#wheel-' + d, 'data-key')) !== key; i++) await t.locator('.wheel').nth(d).locator('.next').click(); };
  await turnTo(0, 'tapestry'); await turnTo(1, 'spider'); await turnTo(2, 'shuttle');
  await t.screenshot({ path: `${SC}/7-order-play.png`, fullPage: true });
  await t.click('#try-lock');
  await t.waitForSelector('#carried');
  await t.click('#tab-build');

  // Stepping stones
  await t.selectOption('#f-type', 'stones');
  await t.fill('#f-question', 'Choose six stones and arrive on exactly the hundredth step.');
  await t.fill('#f-target', '100'); await t.fill('#f-stones', '38, -12, 45, 23, 13');
  check((await left('answer')) && /add up to 107, not 100/.test(await t.textContent('#checklist li[data-key="answer"]')) && /Your stones add up to 107/.test(await t.textContent('#stones-sum')), 'stones that do not reach the number: the form says what they add up to');
  await t.fill('#f-stones', '38, -12, 45, -7, 23, 13');
  check(!(await left('answer')) && (await left('fair')) && /has to be in your story part, written in digits/.test(await t.textContent('#checklist li[data-key="fair"]')) && (await t.locator('#preview .stone').count()) === 12, 'the right stones pass, the game shows the full stair of twelve, and the number still has to be in the story part');
  await t.fill('#f-story', STORY + ' The cliff path has 100 steps, and the last one is loose.');
  await t.fill('#f-hint_text', 'Some stones take you backward. You will need two of those.');
  check(!(await left('fair')) && !(await t.isDisabled('#go-play')), 'with 100 written into the story part it passes');
  await t.click('#go-play');
  await t.waitForSelector('#play .stone');
  check((await t.locator('#play .stone').count()) === 12 && (await t.isDisabled('#try-lock')), 'the player sees twelve stones and must choose six');
  for (const label of ['+38', '−12', '+45', '−7', '+23', '+13']) await t.locator('#play .stone', { hasText: new RegExp('^' + label.replace('+', '\\+') + '$') }).click();
  check((await t.textContent('#sum-total')) === '100', 'the six right stones add up to 100');
  await t.click('#try-lock');
  await t.waitForSelector('#carried');
  await t.click('#tab-build');

  // A picture puzzle
  await t.selectOption('#f-type', 'picture');
  await t.setInputFiles('#f-image', ENV.REPO + '/public/images/classical/Psyche/palace_bg.png');
  await t.waitForSelector('#pic');
  await t.fill('#f-subject', 'tapestry'); await t.fill('#f-question', 'How many pillars stand in the hall?'); await t.fill('#f-answer', '6');
  await t.fill('#f-hint_text', 'Count along the left wall first, then the right.');
  check(!(await left('answer')) && !(await left('fair')) && !(await t.isDisabled('#go-play')), 'a photo, a subject the story part names, a question and an answer pass');
  await t.click('#go-play');
  await t.waitForSelector('#play-pic');
  await t.fill('#play-answer', '6'); await t.click('#try-lock');
  await t.waitForSelector('#carried');
  check(true, 'the player sees the picture and answers from it');
  await t.click('#tab-build');

  // ── A mini game (opens week 3): a ready-made game made the author's own, with its survival clue in the story part
  const CLUE = 'The old guide by the wall told every traveller the same thing: only the plain door leads out alive.';
  await t.selectOption('#f-type', 'game');
  check((await t.locator('#game-templates button').count()) === 3 && /survival clue/.test(await t.textContent('#type-blurb')) && (await t.locator('#game-room').count()) === 0, 'a mini game starts from one of three ready-made games');
  await t.click('#game-tpl-two_doors'); await t.waitForSelector('#game-room');
  check((await t.locator('#game-room .cell').count()) === 96 && (await t.locator('#game-things .thing').count()) === 3 && (await t.locator('#game-rules li').count()) === 3 && /When the player steps into Plain door, the player survives\./.test(await t.textContent('#game-rules')) && (await left('question')) && !(await left('answer')) && !(await left('fair')),
    'choosing Two Doors shows its room, its three things and its rules in words; the game is built and can be survived, and the survival clue is still needed');
  await t.fill('#thing-0-name', 'Blind weaver'); await t.selectOption('#thing-0-emoji', '👻');
  await t.fill('#rule-0-text', 'Remember what the old guide said about the doors.');
  check(/talks to Blind weaver, the player is told: "Remember what the old guide said about the doors\."/.test(await t.textContent('#game-rules')) && (await t.textContent('#game-room .cell[data-thing="guide"]')) === '👻', 'renaming a thing, choosing its picture and rewriting its words change the room and the rules');
  await t.click('#game-room .cell[data-thing="guide"]'); await t.click('#game-room .cell[data-x="1"][data-y="6"]');
  check((await t.getAttribute('#game-room .cell[data-x="1"][data-y="6"]', 'data-thing')) === 'guide', 'tapping a thing and then an empty square moves it');
  await t.fill('#f-story', STORY + ' ' + CLUE);
  await t.locator('#clue-list button', { hasText: 'only the plain door leads out alive' }).click();
  await t.fill('#f-hint_text', 'Read again what the old guide told every traveller.');
  check(!(await left('question')) && !(await left('hint')) && !(await t.isDisabled('#go-play')), 'tapping a sentence of the story part makes it the survival clue, and the step can be played');
  await t.screenshot({ path: `${SC}/8-mini-game-build.png`, fullPage: true });
  await t.click('#go-play'); await t.waitForSelector('#game-board');
  const hero = async () => t.evaluate(() => { const c = document.querySelector('#game-board .cell.hero'); return c.dataset.x + ',' + c.dataset.y; });
  check((await hero()) === '5,6' && /Survive this room/.test(await t.textContent('#play-question')), 'the player starts in the room');
  for (let i = 0; i < 5; i++) await t.click('#move-up');
  for (let i = 0; i < 3; i++) await t.click('#move-left');
  check(/You did not survive\. You are back at the start/.test(await t.textContent('#play-msg')) && (await hero()) === '5,6', 'stepping into the golden door ends it, and the player is back at the start');
  await t.focus('#game-board'); for (let i = 0; i < 5; i++) await t.keyboard.press('ArrowUp');
  check((await hero()) === '5,1', 'the arrow keys move the player too');
  await t.screenshot({ path: `${SC}/9-mini-game-play.png` });
  for (let i = 0; i < 4; i++) await t.click('#move-right');
  await t.waitForSelector('#carried');
  check(/That is it\. The way is open\./.test(await t.textContent('#lock-open')), 'stepping into the plain door survives the room');
  await t.click('#tab-build');
  check(!(await left('tested')), 'the author has survived their own mini game');
  await t.click('#start-over');
  check((await t.inputValue('#f-place_name')) === '' && (await t.locator('#checklist li.ok').count()) === 1, 'Start over clears the form');

  // A student in a real class period: steps are switched on for Test Period only (content/step_templates.json, "students")
  const s = await open(await login('student', 'stuX@test.local'), 'student', '/step_builder.html');
  await s.waitForFunction(() => document.getElementById('fatal').style.display !== 'none');
  check(/not open for your class yet/.test(await s.textContent('#fatal')), 'a student in a real class period who types the address is told it is not open yet');

  const errs = pages.flatMap(p => p.errs).filter(e => !/403/.test(e));
  check(errs.length === 0, `no page errors${errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''}`);
  await br.close();
  console.log(results.join('\n'));
  const failed = results.filter(r => r.startsWith('✗')).length;
  console.log(`\n${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(1); });
