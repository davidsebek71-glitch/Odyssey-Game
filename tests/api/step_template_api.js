// The week 1 step template, API test: the template is served to the teacher only, and the checks
// (public/js/step_rules.js) hold a step back until it is complete, fair and tested.
const ENV = require('../lib/env');
const fs = require('fs');
const R = require(ENV.REPO + '/public/js/step_rules.js');
const B = ENV.API;
const call = async (t, m, p, b) => { const r = await fetch(B + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, body: b ? JSON.stringify(b) : undefined });
  let j = {}; try { j = await r.json(); } catch {} return { status: r.status, ...j }; };
const login = async (k, e) => (await call(null, 'POST', `/auth/${k}/login`, { email: e, password: ENV.PASSWORD })).token;
const problems = []; const note = (ok, msg) => { console.log((ok ? '  ✓ ' : '  ✗ ') + msg); if (!ok) problems.push(msg); };

(async () => {
  console.log('== the template file');
  const file = JSON.parse(fs.readFileSync(ENV.REPO + '/content/step_templates.json', 'utf8')), t = file.week1, ex = t.example;
  note(file.open_to === 'teacher' && file.hint.cost === 2 && file.hint.purse === 10 && file.hint.unit === 'coins', 'it is open to the teacher only; a hint costs 2 coins of a purse of 10');
  note(t.myths.join() === 'Zeus,Hera,Athena,Prometheus' && t.answer.max_words === 3 && t.story.min_words === 175 && t.story.max_words === 300 && t.hint_starters.length >= 3, 'week 1: the four week 1 myths, a story part of 175 to 300 words, an answer of up to three words, hint starters');
  const done = Object.assign({ x: 30, y: 40, tested: true }, ex);
  note(R.ready(done, t) && R.check(done, t).length === 11, 'the worked example in the file passes all eleven checks');

  console.log('== kinds of puzzle, and which are offered when');
  const { types, opens } = file;
  note(opens['1'].join() === 'lock,riddle' && Object.keys(types).join() === 'lock,riddle,word,game,order,stones,picture' && Object.values(types).every(x => x.built && x.name && x.blurb && x.rule) && [opens['2'], opens['3'], opens['4'], opens['5'], opens['6']].join() === 'word,game,stones,picture,order',
    'week 1 opens two kinds, a lock and a riddle; then a word puzzle, things in order, stepping stones and a picture puzzle open one a week; every kind has a rule');
  note(R.choices(opens, types, 1, []).join() === 'lock,riddle' && R.choices(opens, types, 1, ['lock']).join() === 'riddle' && R.choices(opens, types, 1, ['lock', 'riddle']).length === 0, 'week 1 offers both; a kind already used is not offered again');
  const allBuilt = JSON.parse(JSON.stringify(types)); Object.values(allBuilt).forEach(x => { x.built = true; });
  note(R.choices(opens, allBuilt, 2, ['lock']).join() === 'riddle,word' && R.choices(opens, allBuilt, 3, ['lock', 'riddle']).join() === 'word,game' && R.choices(opens, allBuilt, 6, ['lock', 'riddle', 'word', 'game', 'stones']).join() === 'picture,order' && R.choices(opens, allBuilt, 0, []).length === 0,
    'once every kind is built: one more opens each week, so a student who uses one a week always has two to choose from');
  const both = ['lock', 'riddle'];
  note(R.ready(done, t, both) && R.check(done, t, both).length === 12 && /Choose which kind of puzzle/.test(R.check(Object.assign({}, done, { type: '' }), t, both).find(c => c.key === 'type').text) && !R.check(Object.assign({}, done, { type: 'stones' }), t, both).find(c => c.key === 'type').ok,
    'with kinds on offer there is a twelfth check: a kind must be chosen, and it must be one on offer');
  const RIDDLE = 'I have a mouth but never speak and a bed but never sleep. What am I?';
  const rid = Object.assign({}, done, { type: 'riddle', question: RIDDLE, answer: 'a river', story: done.story + ' On the doorpost someone has carved: ' + RIDDLE, hint_text: 'Think about what runs past the bottom of the hill.' });
  note(R.ready(rid, t, both), 'a riddle that is asked in the story part, with an answer and a fair hint, is ready');
  const rf = (change, key) => R.check(Object.assign({}, rid, change), t, both).find(c => c.key === key);
  note(!rf({ story: done.story }, 'question').ok && /has to be asked in your story part, word for word/.test(rf({ story: done.story }, 'question').text), 'a riddle that is not in the story part is held back: the rules of the puzzle must be in the story');
  note(!rf({ question: 'What am I?' }, 'question').ok && !rf({ answer: '' }, 'answer').ok && !rf({ question: RIDDLE + ' A river?', story: rid.story + ' A river?' }, 'fair').ok && !rf({ hint_text: 'It is a river, obviously, look.' }, 'hint').ok, 'too short a riddle, no answer, a riddle that says its own answer, and a hint that says it are all held back');
  // A lock that opens with three wheels in place of a typed word
  const wl = Object.assign({}, done, { type: 'lock', lock_style: 'wheels', question: 'Set the three wheels to the animals, in the order they came.', answer: '', items: ['beaver', 'duck', 'turtle'], decoys: ['heron', 'otter', 'frog'],
    story: done.story + ' First a beaver came to the water, then a duck, and last a turtle. A heron, an otter and a frog only watched.' });
  note(types.lock.styles.wheels && R.ready(wl, t, both) && !R.check(Object.assign({}, wl, { items: ['beaver', 'duck'] }), t, both).find(c => c.key === 'answer').ok && !R.check(Object.assign({}, wl, { decoys: ['heron', 'otter', 'lion'] }), t, both).find(c => c.key === 'fair').ok && !R.ready(Object.assign({}, wl, { lock_style: '' }), t, both),
    'a lock can open with three wheels: three things in order and three decoys, all named in the story part; it is on offer in week 1 as a lock');
  const P = types.lock.pictures;
  note(R.picture('beaver', P) === '🦫' && R.picture('The Turtles', P) === '🐢' && R.picture('a duck', P) === '🦆' && R.picture('minotaur', P) === '' && Object.keys(P).length >= 120, 'the game has a picture for common things on a wheel (a beaver, a duck, a turtle) and none for the rest');
  // ── A mini game: a ready-made game made the author's own
  const MG = require(ENV.REPO + '/public/js/minigame.js'), games = JSON.parse(fs.readFileSync(ENV.REPO + '/content/game_templates.json', 'utf8')).templates;
  const tg = Object.assign({}, t, { game_templates: games, types_game: types.game }), fromTpl = k => R.cleanGame(Object.assign({}, JSON.parse(JSON.stringify(games.find(g => g.key === k))), { template: k }));
  note(types.game.built && types.game.playtest === true && Object.keys(types.game.playtest_results).join() === 'works,cant_survive,unexpected,words' && games.length === 3 && games.every(g => R.gameProblems(fromTpl(g.key), games).length === 0 && R.gameWon(fromTpl(g.key), MG.findWin(fromTpl(g.key)).moves)),
    'the mini game kind needs a crew play-test with four fixed answers; each of the three ready-made games is sound and can be survived');
  const two = fromTpl('two_doors');
  note(JSON.stringify(R.cleanGame(two)) === JSON.stringify(two) && R.cleanGame(null) === null && R.cleanGame({ things: [{ id: 'a<b>', name: 'x'.repeat(99), emoji: 'nope', type: 'bomb', x: 'q' }], rules: [{ when: { event: 'talks_to', thing: 'a' }, then: { do: 'message', text: 5, code: 'alert(1)' } }] }).things[0].id === 'ab',
    'a mini game is stored as plain data the engine understands; cleaning a clean game changes nothing');
  const mine = JSON.parse(JSON.stringify(two)); mine.things[0].name = 'Blind weaver'; mine.things[0].emoji = '👻'; mine.things[2].x = 10; mine.rules[0].then.text = 'Think of what the story says about gold.'; mine.start = { x: 6, y: 6 };
  const extra = JSON.parse(JSON.stringify(two)); extra.rules.push({ when: { event: 'talks_to', thing: 'guide' }, then: { do: 'survive' } });
  const flipped = JSON.parse(JSON.stringify(two)); flipped.rules[1].then.do = 'survive';
  const retyped = JSON.parse(JSON.stringify(two)); retyped.things[1].type = 'item';
  note(R.gameProblems(mine, games).length === 0 && /no longer matches/.test(R.gameProblems(extra, games)[0]) && /no longer matches/.test(R.gameProblems(flipped, games)[0]) && /no longer matches/.test(R.gameProblems(retyped, games)[0]) && /Choose a mini game/.test(R.gameProblems(null, games)[0]) && /Choose a mini game/.test(R.gameProblems(Object.assign({}, two, { template: 'nope' }), games)[0]),
    'names, pictures, words and positions may change; adding a rule, changing what a rule does or what kind of thing something is may not');
  const deadly = JSON.parse(JSON.stringify(games.find(g => g.key === 'two_doors'))); deadly.rules[2].then.do = 'perish'; deadly.rules.push({ when: { event: 'talks_to', thing: 'guide' }, if: { carrying: 'door_a' }, then: { do: 'survive' } });
  note(/carrying/.test(R.gameProblems(R.cleanGame(Object.assign({}, deadly, { template: 'two_doors' })), [deadly])[0] || ''), 'a ready-made game with a broken rule is caught by the engine\'s own check');
  const win = MG.findWin(mine).moves;
  note(R.gameWon(mine, win) && !R.gameWon(mine, ['up', 'up', 'up', 'up', 'up', 'left', 'left', 'left', 'left']) && !R.gameWon(mine, ['fly']) && !R.gameWon(mine, 'up') && !R.gameWon(mine, win.slice(0, -1)) && R.solves({ type: 'game', game: mine }, win) && !R.solves({ type: 'game', game: mine }, 'plain door'),
    'the author\'s own try is a list of moves the game replays: the winning walk survives, the golden door does not, and nonsense is refused');
  const CLUE = 'The old guide by the wall told every traveller the same thing: only the plain door leads out alive.';
  const gstep = Object.assign({}, done, { type: 'game', question: CLUE, answer: '', game: mine, story: done.story + ' ' + CLUE, hint_text: 'Read again what the old guide told every traveller.' });
  const gf = (change, key) => R.check(Object.assign({}, gstep, change), tg, ['game']).find(c => c.key === key);
  note(R.ready(gstep, tg, ['game']) && !gf({ story: done.story }, 'question').ok && /word for word/.test(gf({ story: done.story }, 'question').text) && !gf({ question: 'Go left.' }, 'question').ok && !gf({ game: null }, 'answer').ok && /Choose a mini game/.test(gf({ game: null }, 'answer').text) && !gf({ game: extra }, 'answer').ok && !gf({ game: extra }, 'fair').ok,
    'a mini game step is ready when its survival clue is a sentence of the story part, the game is built from a ready-made one, and a player can survive it');
  note(JSON.stringify(R.tidy(gstep).game) === JSON.stringify(mine) && R.tidy(done).game === null, 'a step keeps its mini game when it is stored');

  // The riddle workshop: clue shapes with gaps, model riddles to solve first, shared words, and coaching
  const W = types.riddle.workshop, fr = W.frames;
  note(W.models.length === 3 && W.models.every(m => m.riddle && m.answer && m.how && !R.holds(m.riddle, R.bare(m.answer))) && /four legs in the morning/.test(W.models[1].riddle) && fr.length === 7 && fr.every(f => f.label && f.tip && f.text.includes('{a}')) && W.lines.min === 3 && W.lines.max === 6 && ['first', 'thinking', 'never'].every(k => W.friend[k]) && !types.riddle.starters,
    'the riddle workshop has three model riddles that never say their answers (one is the Sphinx\'s), seven clue shapes with gaps, a length of three to six clues, and advice for each way a friend\'s try can go');
  note(R.clue({ f: 'has', a: ' a mouth ', b: 'voice' }, fr) === 'I have a mouth but no voice.' && R.clue({ f: 'own', a: 'i am older than the hills' }, fr) === 'I am older than the hills.' && R.clue({ f: 'has', a: 'a mouth', b: '' }, fr) === '' && R.clue({ f: 'nope', a: 'x' }, fr) === '',
    'a clue is its shape with the student\'s words in the gaps, capitalised and ended; an unfinished clue is left out');
  const made = R.riddle([{ f: 'has', a: 'a mouth', b: 'voice' }, { f: 'like', a: 'glass', b: '' }, { f: 'does', a: 'run', b: 'walk' }, { f: 'find', a: 'wherever the ground is lowest' }], fr);
  note(made === 'I have a mouth but no voice.\nI run but never walk.\nYou will find me wherever the ground is lowest.\nWhat am I?' && R.riddle([], fr) === '' && R.holds('She says: ' + made.replace(/\n/g, ' '), made),
    'the riddle is the finished clues, one to a line, ending "What am I?"; line breaks do not stop it being found in the story part');
  note(R.wordplay('a river', W.wordplay).includes('mouth') && R.wordplay('The Rivers', W.wordplay).includes('bed') && R.wordplay('a dragon', W.wordplay).length === 0 && Object.keys(W.wordplay).length >= 60, 'shared words are offered for common answers ("a river" has a mouth and a bed), and nothing is made up for the rest');
  const co = (text, ans) => Object.fromEntries(R.coach(text, ans, W.lines).map(c => [c.key, c.ok]));
  const good = co(made, 'a river'), weak = co('The river is wet.', 'river');
  note(good.length && good.secret && good.voice && good.twist && !weak.length && !weak.secret && !weak.voice && !weak.twist && co(W.models[0].riddle, 'a river').twist && R.coach(made, 'a river', W.lines).find(c => c.key === 'last').tip,
    'coaching: three to six clues, never says the answer, speaks as the thing, has a twist; and a standing tip to put the biggest giveaway last');
  note(R.ready(Object.assign({}, rid, { question: made, story: done.story + '\n\n' + made }), t, both) && t.riddle.max_words === 80, 'a riddle built in the workshop and placed in the story part is ready');
  note(R.matches('River', 'a river') && R.matches('the river', 'a river') && R.matches('a river!', 'river') && !R.matches('rivers', 'a river'), 'a player may leave off or add "a", "an" or "the"');

  console.log('== the checks, one at a time');
  const fails = (change, key) => { const c = R.check(Object.assign({}, done, change), t); const bad = c.filter(x => !x.ok).map(x => x.key); return bad.includes(key) ? c.find(x => x.key === key).text : null; };
  note(/Name this place/.test(fails({ place_name: ' ' }, 'place_name')), 'no name: "Name this place…"');
  note(/Tap your map/.test(fails({ x: null }, 'spot')), 'no spot on the map');
  note(/Choose the myth/.test(fails({ myth: 'Ares' }, 'myth')) && /Choose the myth/.test(fails({ borrowed: 'Fire.' }, 'myth')), 'a myth that is not this week\'s, or nothing said about what was borrowed');
  note(/at least 175 words \(you have 4\)/.test(fails({ story: 'It took my flock.' }, 'story')), 'a story part that is too short says how many words there are');
  note(/tap a word in your story part/.test(fails({ answer: '' }, 'answer')) && /has to be in your story part, word for word/.test(fails({ answer: 'goats' }, 'answer')) && /Keep the answer to 3 words/.test(fails({ answer: 'it took my flock' }, 'answer')), 'no answer, an answer that is not in the story part, and an answer that is too long');
  note(fails({ answer: 'Flock!' }, 'answer') === null && fails({ answer: 'my flock' }, 'answer') === null && /word for word/.test(fails({ answer: 'floc' }, 'answer')), 'capitals and punctuation do not matter; part of a word does not count');
  note(/gives the answer away/.test(fails({ question: 'Did the mountain take his flock or his house?' }, 'fair')), 'a question that contains the answer is refused');
  note(/Your hint gives the answer away/.test(fails({ hint_text: 'The answer is his flock of sheep.' }, 'hint')) && /Write a hint/.test(fails({ hint_text: 'Reread.' }, 'hint')), 'a hint that contains the answer, or is too short, is refused');
  note(/what the player carries forward/.test(fails({ carry_name: '' }, 'carry')) && /what the player carries forward/.test(fails({ carry_line: 'A stalk.' }, 'carry')), 'what the player carries needs a name and a line');
  note(/Think ahead/.test(fails({ plan: '' }, 'plan')), 'the author must say how it will be needed at the end');
  note(/open your own lock/.test(fails({ tested: false }, 'tested')) && !R.ready(Object.assign({}, done, { tested: false }), t), 'a step is not ready until its author has opened the lock');
  note(R.matches(' FLOCK. ', 'flock') && R.matches('the Flock', 'The flock') && !R.matches('flocks', 'flock') && !R.matches('', 'flock') && !R.matches('anything', ''), 'a player\'s answer is matched without capitals or punctuation, and must be the whole answer');

  console.log('== a word puzzle: the game writes the secret word in code');
  note(R.encode('Olive wood', 'morse') === '---  .-..  ..  ...-  .   /   .--  ---  ---  -..' && R.encode('olive wood', 'atbash') === 'LOREV DLLW' && R.encode('chariot', 'numbers') === '3 8 1 18 9 15 20' && R.encode('flock', 'pigpen') === 'flock',
    'Morse, atbash and numbers-for-letters come out right (atbash and A=1 match David\'s own puzzles); pigpen is drawn from the plain letters');
  const sc = R.encode('grapes', 'scramble');
  note(sc !== 'GRAPES' && sc.split('').sort().join('') === 'AEGPRS' && sc === R.encode('grapes', 'scramble'), `a scramble keeps every letter, changes the order, and is the same every time (${sc})`);
  const word = Object.assign({}, done, { type: 'word', question: 'Scratched into the doorpost in dots and dashes:', answer: 'flock', code: 'morse' }), six = ['lock', 'riddle', 'word', 'order', 'stones', 'picture'];
  const wf = (change, key) => R.check(Object.assign({}, word, change), t, six).find(c => c.key === key);
  note(R.ready(word, t, six) && !wf({ code: '' }, 'answer').ok && /Choose which code/.test(wf({ code: '' }, 'answer').text) && /has to be in your story part/.test(wf({ answer: 'goats' }, 'answer').text) && !wf({ question: 'It says flock in code here:' }, 'fair').ok,
    'a word puzzle needs a secret word from the story part and a code, and what the player is told may not give the word away');

  console.log('== things in order: three from the story part, and three decoys from it');
  const ord = Object.assign({}, done, { type: 'order', question: 'Set the wheels to what the shepherd lost, in the order he lost them.', items: ['flock', 'ember', 'hut'], decoys: ['village', 'table', 'mountain'] });
  const of = (change, key) => R.check(Object.assign({}, ord, change), t, six).find(c => c.key === key);
  note(R.ready(ord, t, six) && /2 of 3 chosen/.test(of({ items: ['flock', 'ember'] }, 'answer').text) && !of({ items: ['flock', 'ember', 'goats'] }, 'answer').ok, 'three things, each in the story part');
  note(/named in your story part too/.test(of({ decoys: ['village', 'table', 'dragon'] }, 'fair').text) && /cannot be the same/.test(of({ decoys: ['village', 'table', 'flock'] }, 'fair').text) && /1 of 3/.test(of({ decoys: ['village', '', ''] }, 'fair').text), 'a decoy must be in the story part too, and may not repeat a choice');
  note(R.check(Object.assign({}, ord, { hint_text: 'Look at the order the flock and ember are named.' }), t, six).find(c => c.key === 'hint').ok, 'a hint for this kind may name the things (there is no single answer word to give away)');

  console.log('== stepping stones: a bit of math, with the number in the story part');
  const stn = Object.assign({}, done, { type: 'stones', question: 'Choose six stones and arrive on exactly the hundredth step.', target: 100, stones: [38, -12, 45, -7, 23, 13], story: done.story + ' The path down has 100 steps, no more.' });
  const sf = (change, key) => R.check(Object.assign({}, stn, change), t, six).find(c => c.key === key);
  note(R.ready(stn, t, six) && /add up to 107, not 100/.test(sf({ stones: [38, -12, 45, 23, 13] }, 'answer').text) && !sf({ stones: [50, 50] }, 'answer').ok && !sf({ stones: [50, 50, 0] }, 'answer').ok && !sf({ stones: [25, 25, 50] }, 'answer').ok && !sf({ target: null }, 'answer').ok,
    'the stones must be 3 to 6 different whole numbers that add up to the number; the game says what they add up to');
  note(/has to be in your story part, written in digits/.test(sf({ story: done.story }, 'fair').text), 'the number to reach must be in the story part: the rules of the puzzle are in the story');
  const st = R.stair(100, stn.stones, 12);
  note(st.length === 12 && new Set(st).size === 12 && stn.stones.every(n => st.includes(n)) && !st.includes(0) && JSON.stringify(st) === JSON.stringify(R.stair(100, stn.stones, 12)) && JSON.stringify(st.slice(0, 6)) !== JSON.stringify(stn.stones),
    'the game adds stones to make twelve different ones, keeps the author\'s six, mixes them, and gives the same stair every time');
  note(JSON.stringify(R.numbers('38, -12,45 −7')) === '[38,-12,45,-7]' && isNaN(R.numbers('3.5')[0]) && isNaN(R.numbers('ten')[0]), 'stones are typed with commas; a typed minus sign of either kind works; fractions and words do not');

  console.log('== a picture puzzle: the story part names what the picture shows');
  const pic = Object.assign({}, done, { type: 'picture', question: 'How many sheep are left in the drawing?', answer: '3', image: 'data:image/jpeg;base64,AAAA', subject: 'flock' });
  const pf = (change, key) => R.check(Object.assign({}, pic, change), t, six).find(c => c.key === key);
  note(R.ready(pic, t, six) && /Add a photo/.test(pf({ image: '' }, 'answer').text) && /has to name what the picture shows/.test(pf({ subject: 'dragon' }, 'fair').text) && /Say what your picture shows/.test(pf({ subject: '' }, 'fair').text), 'a picture, a question, an exact answer, and a subject the story part names');

  console.log('== who can open it');
  const T = await login('teacher', 'teacher@test.local'), A = await login('student', 'stuA@test.local');
  note((await call(null, 'GET', '/practice/template')).status === 401, 'nobody without a login');
  let r = await call(A, 'GET', '/practice/template');
  note(r.status === 403 && r.error === 'The step builder is not open yet.', 'a student is told it is not open yet');
  r = await call(T, 'GET', '/practice/template');
  note(r.status === 200 && r.template.key === 'week1_lock' && r.hint.cost === 2 && r.template.example.answer === 'flock' && /island that tells a story/.test(r.template.goal) && r.types.riddle.name === 'A riddle to answer' && r.opens['1'].length === 2, 'the teacher gets the template, the hint cost and the worked example');

  console.log(`\nPROBLEMS (${problems.length})`); problems.forEach(p => console.log('  - ' + p));
  process.exit(problems.length ? 1 : 0);
})().catch(e => { console.log('CRASH', e); process.exit(1); });
