// Place 3, the complication (routes/places.js, public/js/place_rules.js, content/places.json), with every place
// that has a form switched on: the rules as pure functions; Place 3 waiting for Place 1; the island moving on to it;
// a mini game from a ready-made game; surviving it for each opening, checked by the server; a game that is not one
// of the author's own; one player arriving already holding something from the room, and each opening replayed from
// its own start; building on the room (walls, another of a gate, a wall taken out); the helper (off, on, its limits,
// what is sent, a maze of walls); the teacher reading it; the Test Period reset.
const fs = require('fs');
const ENV = require('../lib/env');
const R = require(ENV.REPO + '/public/js/place_rules');
const SR = require(ENV.REPO + '/public/js/step_rules');
const MG = require(ENV.REPO + '/public/js/minigame.js');
const FILE = require(ENV.REPO + '/content/places.json');
const GAMES = require(ENV.REPO + '/content/game_templates.json').templates;
const { loadQuizContent } = require(ENV.REPO + '/routes/quizzes');
const { nextStep } = require(ENV.REPO + '/lib/next_step');
const { CHOICE } = require('../lib/place-sample');
let bad = 0; const check = (ok, m) => { if (!ok) bad++; console.log((ok ? '✓ ' : '✗ ') + m); };
const call = async (t, m, p, b) => { const r = await fetch(ENV.API + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, body: b ? JSON.stringify(b) : undefined }); return { status: r.status, ...(await r.json().catch(() => ({}))) }; };
const login = async (k, e) => (await call(null, 'POST', `/auth/${k}/login`, { email: e, password: ENV.PASSWORD })).token;
const key = {}; loadQuizContent(ENV.REPO + '/content/quizzes.json').quizzes.forEach(q => q.questions.forEach(x => { key[x.id] = x; }));
const pass = async (tok, k) => { const s = await call(tok, 'POST', `/quizzes/${k}/start`); const answers = {}; s.attempt.questions.forEach(q => { answers[q.id] = key[q.id].correct_idx.slice(); });
  return call(tok, 'POST', `/quizzes/attempts/${s.attempt.attempt_id}/submit`, { answers }); };
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const many = (n, w) => Array.from({ length: n }, () => w || 'word').join(' ');
const gate = () => SR.cleanGame(Object.assign({}, JSON.parse(JSON.stringify(GAMES[0])), { template: GAMES[0].key }));

const T = FILE.places['3'], ex = T.example;
// A finished Place 3, made from the worked example and the first ready-made game. A player who chose the first action
// of Place 1 arrives already holding the game's key, and their opening says so.
const holding = name => ex.a_before + ' You still have ' + name + '.';
const LATER = { place_name: 'The Drowned Orchard', x: 60, y: 55, a_before: holding('the bronze key'), b_before: ex.b_before, story: ex.story, clue: ex.clue, hint: ex.hint,
  discovery_name: ex.discovery_name, discovery_line: ex.discovery_line, myth: ex.myth, borrowed: ex.borrowed, game: gate(), carry_side: 'a', carry_thing: 'key' };

(async () => {
  // ── The rules, as pure functions
  const keys = c => c.filter(x => !x.ok).map(x => x.key).join(), ctx = { games: GAMES };
  check(T.kind === 'consequence' && T.before.min_words === 40 && T.before.max_words === 80 && T.story.min_words === 100 && T.story.max_words === 200 && T.send === false && T.needs.join() === '1', 'Place 3 is a consequence: openings of 40 to 80 words, a scene of 100 to 200, built on Place 1, not sent by itself');
  check(T.sections.map(s => s.key).join() === 'location,changed,story,game,discovery,mythology,play', 'seven parts in order');
  const part2 = T.sections[1], said = JSON.stringify([T.goal, T.sections, T.before]);
  check(part2.title === 'Your choice comes back' && /\{place1\}/.test(part2.ask) && /"\{a\}" or "\{b\}"/.test(part2.ask) && /Because you/.test(part2.help) && T.before.starter === 'Because you ' && !/first choice|first action|that player/i.test(said),
    'part 2 is "Your choice comes back": its question names the student\'s Place 1 and both actions, and the old words are gone');
  const named = R.check({ ...LATER, a_before: '' }, T, {}, { games: GAMES, first: CHOICE }).find(c => c.key === 'before').text, named2 = R.check({ ...LATER, b_before: many(81) }, T, {}, { games: GAMES, first: { ...CHOICE, b_action: 'Leave it.' } }).find(c => c.key === 'before').text;
  check(named === 'Write the opening for a player who chose "Pick up the shuttle and mend the cloth".' && /^Shorten the opening for a player who chose "Leave it": 80 words at most/.test(named2) && R.quoted('  Lift the chalice!  ') === '"Lift the chalice"' && R.quoted('') === '',
    'the list names each opening by the Place 1 action it follows: ' + named);
  check(/^Because you freed the boy/.test(ex.a_before) && /^Because you left the boy chained/.test(ex.b_before) && ex.first.place_name === FILE.places['1'].example.place_name && ex.first.a_action === FILE.places['1'].example.a_action && ex.first.b_action === FILE.places['1'].example.b_action,
    'the worked example starts each opening from "Because you", and names the example Place 1 it follows');
  check(keys(R.check(ex, T, { a: true, b: true }, ctx)) === 'spot,game,carried', 'the worked example passes every check but the spot, the game and who arrives holding what, which it describes in words');
  check(keys(R.check(LATER, T, {}, ctx)) === 'played' && R.written(LATER, T, ctx) && R.ready(LATER, T, { a: true, b: true }, ctx) && !R.ready(LATER, T, { a: true }, ctx), 'a finished place is ready only when both openings have been played');
  check(keys(R.check({ ...LATER, b_before: many(39) }, T, {}, ctx)) === 'before,played' && keys(R.check({ ...LATER, a_before: many(39) }, T, {}, ctx)) === 'before,named,played' && keys(R.check({ ...LATER, b_before: many(81) }, T, {}, ctx)) === 'before,played' && keys(R.check({ ...LATER, b_before: LATER.a_before }, T, {}, ctx)) === 'before,played', 'each opening is 40 to 80 words, and the two cannot be the same');
  check(keys(R.check({ ...LATER, story: many(99) }, T, {}, ctx)) === 'story,clue,played' && keys(R.check({ ...LATER, clue: 'The eel is asleep by the old well.' }, T, {}, ctx)) === 'clue,played' && keys(R.check({ ...LATER, clue: 'Never step.' }, T, {}, ctx)) === 'clue,played', 'the survival clue is a sentence of the scene, word for word, at least five words long');
  check(keys(R.check({ ...LATER, hint: '' }, T, {}, ctx)) === 'hint,played' && keys(R.check({ ...LATER, myth: 'Zeus' }, T, {}, ctx)) === 'myth,played' && keys(R.check({ ...LATER, discovery_name: '' }, T, {}, ctx)) === 'discovery,played', 'the hint, the discovery and the myth of this round are each checked');
  const extra = gate(); extra.rules.push({ when: { event: 'touches', thing: 'key' }, then: { do: 'survive' } });
  const own = gate(); own.template = 'draft:999';
  const stuck = gate(); stuck.things.find(t => t.id === 'key').x = 10; stuck.things.find(t => t.id === 'key').y = 0;
  check(keys(R.check({ ...LATER, game: null }, T, {}, ctx)) === 'game,played' && /no longer matches/.test(R.gameIssues(extra, GAMES)[0]) && /Choose a mini game/.test(R.gameIssues(own, GAMES)[0]) && R.gameIssues(own, GAMES.concat(Object.assign({}, gate(), { key: 'draft:999' }))).length === 0,
    'a game must keep the shape of a ready-made game or of one of the author\'s own drafts');
  check(/No one can survive/.test(R.gameIssues(stuck, GAMES)[0]), 'moving the key behind the wall is caught: ' + R.gameIssues(stuck, GAMES)[0]);
  const renamed = gate(); renamed.things[0].name = 'Dried figs'; renamed.things[0].emoji = '🍎'; renamed.things[0].x = 3;
  check(R.gameIssues(renamed, GAMES).length === 0 && R.playKey(LATER, 'consequence') !== R.playKey({ ...LATER, game: renamed }, 'consequence') && R.playKey(LATER, 'consequence') === R.playKey({ ...LATER, x: 3, clue: 'x', borrowed: 'y' }, 'consequence'),
    'names, pictures and positions may change, and a change to the game asks for another play');
  const win = MG.findWin(LATER.game).moves;
  check(R.won(LATER, win) && !R.won(LATER, ['up', 'up']) && !R.won(LATER, null) && !R.won({ ...LATER, game: null }, win), 'surviving is worked out by replaying the moves');

  // ── Building on the room: walls, another of something already there, a wall taken out
  const BUILD = T.game.build, FROM = GAMES[0], wallAt = (g, x, y) => g.things.push({ id: R.newId(g), name: 'Wall', emoji: '🧱', type: 'obstacle', x, y, hidden: false, of: R.WALL });
  const room = () => R.cleanGame(LATER.game), issues = (g, b) => R.gameIssues(R.cleanGame(g), GAMES, T.game.limits, b === undefined ? BUILD : b);
  const big = { ...FROM, things: FROM.things.concat(Array.from({ length: 12 }, (_, i) => ({ id: 'more' + i, name: 'Wall', emoji: '🧱', type: 'obstacle', x: i, y: 0, hidden: false, of: R.WALL }))) };
  check(BUILD.max_added === 40 && BUILD.helper_walls === 30 && SR.cleanGame(big).things.length === 12 && SR.cleanGame(big).things.every(t => !('of' in t)) && R.cleanGame(big).things.length === 22 && R.cleanGame(big).things[21].of === 'WALL' && !('of' in R.cleanGame(big).things[0]),
    'a place keeps a bigger game and the mark on each added thing; the older mini games still keep twelve things and no mark');
  check(R.parts(room(), FROM).map(p => p.key + ':' + p.count).join() === 'wall:Wall|🧱:7,copy:gate:1,copy:exit:1' && R.plain(room(), room().things[2]) && !R.plain(room(), room().things[1]) && R.copyable(room(), room().things[1]) && !R.copyable(room(), room().things[0]),
    'the menu for The Locked Gate: walls, another Gate, another Way out. The key cannot be added again');
  const built = room(); wallAt(built, 4, 4); wallAt(built, 4, 5); built.things.push({ id: R.newId(built), name: '', emoji: '⭐', type: 'obstacle', x: 5, y: 6, hidden: false, of: 'gate' }); R.rebuild(built, FROM);
  check(built.things.length === 13 && built.rules.length === 5 && built.things[12].name === 'Gate' && built.things[12].emoji === '🚪' && built.rules[3].when.thing === 'x3' && built.rules[3].then.thing === 'x3' && built.rules[3].if.carrying === 'key' && built.rules[4].then.text === built.rules[1].then.text,
    'another Gate takes the first one\'s name and picture, and follows the same rules');
  check(issues(built).length === 0 && /no longer matches/.test(issues(built, null)[0]) && R.shapeIssue(room(), FROM, null) === '' && keys(R.check({ ...LATER, game: built }, T, {}, ctx)) === 'played', 'a room that was built on passes the list, where the form allows building');
  let held2 = MG.newState(built, ['key']); held2.px = 4; held2.py = 6; held2 = MG.step(built, held2, 1, 0);
  check(held2.things.x3.visible === false && held2.things.gate.visible === true && MG.step(built, { ...MG.newState(built), px: 4, py: 6 }, 1, 0).messages[0] === built.rules[1].then.text, 'the second gate opens for a player carrying the key, and says the same words to one who is not');
  built.rules[1].then.text = 'Locked. Read the sign again.'; built.things[1].name = 'Bronze door'; R.rebuild(built, FROM);
  check(built.rules[4].then.text === 'Locked. Read the sign again.' && built.things[12].name === 'Bronze door' && issues(built).length === 0, 'reworded and renamed, the copy follows');
  const shut = room(); [[0, 5], [1, 5], [2, 5], [2, 6], [2, 7], [0, 7]].forEach(([x, y]) => wallAt(shut, x, y)); R.rebuild(shut, FROM);
  check(/No one can survive/.test(issues(shut)[0]), 'walls that shut the player in are caught: ' + issues(shut)[0]);
  const crowd = room(); for (let i = 0; i < 41; i++) wallAt(crowd, i % 7, 0 + Math.floor(i / 7)); R.rebuild(crowd, FROM);
  check(issues(crowd)[0] === 'You have added 41 things to the room. 40 is the most. Take some away.', 'no more than 40 things can be added: ' + issues(crowd)[0]);
  const noWall = room(); noWall.things = noWall.things.filter(t => t.id !== 'wall3'); const noGate = room(); noGate.things = noGate.things.filter(t => t.id !== 'gate');
  check(issues(noWall).length === 0 && /no longer matches/.test(issues(noWall, null)[0]) && /no longer matches/.test(issues(noGate)[0]) && R.removable(built, FROM, built.things[10]) && R.removable(built, FROM, built.things[2]) && !R.removable(built, FROM, built.things[1]) && !R.removable(built, FROM, built.things[0]),
    'a wall that came with the game can be taken out; the gate and the key cannot');
  const secondKey = room(); secondKey.things.push({ id: 'x1', name: 'Bronze key', emoji: '🗝️', type: 'item', x: 3, y: 3, hidden: false, of: 'key' });
  const noRules = room(); noRules.things.push({ id: 'x1', name: 'Gate', emoji: '🚪', type: 'obstacle', x: 5, y: 6, hidden: false, of: 'gate' });
  const hiddenWall = room(); hiddenWall.things.push({ id: 'x1', name: 'Wall', emoji: '🧱', type: 'obstacle', x: 5, y: 6, hidden: true, of: 'WALL' });
  const sameId = room(); sameId.things.push({ id: 'key', name: 'Wall', emoji: '🧱', type: 'obstacle', x: 5, y: 6, hidden: false, of: 'WALL' });
  check([secondKey, noRules, hiddenWall, sameId].every(g => /no longer matches/.test(issues(g)[0])), 'a second key, a copy without its rules, a hidden wall and a borrowed id are all refused');
  const sumBuilt = R.summary({ ...LATER, game: built }, 'consequence', { first: CHOICE });
  check(/Things in it: Bronze key, Bronze door ×2, Wall ×9, Way out\./.test(sumBuilt) && /Words in it: Locked\. Read the sign again\.\n/.test(sumBuilt + '\n'), 'the teacher\'s reading counts the walls and says a copy\'s words once');

  // ── The Place 1 choice reaches the room: one player arrives already holding something
  const short = MG.findWin(LATER.game, undefined, ['key']).moves, bare = { ...LATER, carry_side: '', carry_thing: '' };
  const st = MG.newState(LATER.game, ['key', 'gate', 'nope', 'key']);
  check(st.carrying.join() === 'key' && st.things.key.visible === false && st.things.gate.visible === true && MG.newState(LATER.game).carrying.length === 0 && MG.newState(LATER.game).things.key.visible === true,
    'the engine can start a game with an item already in hand and out of the room; left out, nothing is carried');
  check(short.length < win.length && SR.gameWon(LATER.game, short, ['key']) && !SR.gameWon(LATER.game, short) && SR.gameWon(LATER.game, win, ['key']), `arriving with the key is a shorter game (${short.length} moves, not ${win.length}), and those moves do not survive without it`);
  check(T.game.carried === 'required' && R.carried(LATER).thing === 'key' && R.carried({ ...LATER, carry_thing: '' }) === null && R.startFor(LATER, 'a').join() === 'key' && R.startFor(LATER, 'b').length === 0 && R.carriedThing(LATER).name === 'Bronze key',
    'who arrives holding what is kept on the place, beside the game');
  check(R.won(LATER, short, 'a') && !R.won(LATER, short, 'b') && R.won(LATER, win, 'b') && R.won(LATER, win, 'a'), 'each opening is replayed from its own start');
  check(GAMES.map(g => R.carryChoices(SR.cleanGame({ ...g, template: g.key })).map(x => x.id + ':' + x.ok).join()).join('|') === 'key:true||', 'of the ready-made games, only The Locked Gate has something a player can arrive holding');
  check(keys(R.check(bare, T, {}, ctx)) === 'carried,played' && /Choose which player/.test(R.carryIssue(bare, true)) && keys(R.check({ ...bare, carry_side: 'b' }, T, {}, ctx)) === 'carried,played' && R.carryIssue(bare, false) === '', 'a place must say who arrives holding something, and what');
  const told = R.check({ ...LATER, a_before: ex.a_before }, T, {}, { games: GAMES, first: CHOICE });
  check(keys(told) === 'named,played' && told.find(c => c.key === 'named').text === 'Name "Bronze key" in the opening for a player who chose "Pick up the shuttle and mend the cloth", spelled the same way. That player arrives already holding it.' && told.find(c => c.key === 'named').section === 'changed'
    && keys(R.check({ ...LATER, a_before: holding('the BRONZE KEY!') }, T, {}, ctx)) === 'played' && keys(R.check({ ...LATER, a_before: holding('the bronze keys') }, T, {}, ctx)) === 'named,played',
    'that player\'s opening has to name the thing, spelled the same way: ' + told.find(c => c.key === 'named').text);
  check(keys(R.check({ ...LATER, carry_side: 'b' }, T, {}, ctx)) === 'named,played' && keys(R.check({ ...LATER, carry_side: 'b', b_before: ex.b_before + ' The bronze key is yours.' }, T, {}, ctx)) === 'played', 'either player can be the one');
  const riddle = SR.cleanGame({ ...GAMES[1], template: GAMES[1].key });
  check(/nothing a player can arrive already holding/.test(R.check({ ...LATER, game: riddle }, T, {}, ctx).find(c => c.key === 'carried').text) && /not in this game/.test(R.carryIssue({ ...LATER, carry_thing: 'wall1' }, true)), 'a game with nothing to pick up cannot be used, and only a thing of the game can be held');
  const lampWins = { template: '', start: { x: 0, y: 0 }, things: [{ id: 'lamp', name: 'Lamp', emoji: '🪔', type: 'item', x: 3, y: 0, hidden: false }, { id: 'figs', name: 'Figs', emoji: '🍎', type: 'item', x: 1, y: 0, hidden: false }, { id: 'eel', name: 'Eel', emoji: '🐍', type: 'obstacle', x: 2, y: 0, hidden: false },
    { id: 'w1', name: 'Wall', emoji: '🧱', type: 'obstacle', x: 2, y: 1, hidden: false }, { id: 'w2', name: 'Wall', emoji: '🧱', type: 'obstacle', x: 1, y: 1, hidden: false }, { id: 'w3', name: 'Wall', emoji: '🧱', type: 'obstacle', x: 0, y: 1, hidden: false }],
    rules: [{ when: { event: 'touches', thing: 'eel' }, if: { carrying: 'figs' }, then: { do: 'vanish', thing: 'eel' } }, { when: { event: 'picks_up', thing: 'lamp' }, then: { do: 'survive' } }] };
  check(R.carryChoices(lampWins).map(x => x.id + ':' + x.ok).join() === 'lamp:false,figs:true' && /arrives already holding "Lamp" cannot survive/.test(R.carryIssue({ game: lampWins, carry_side: 'a', carry_thing: 'lamp' }, true)),
    'a thing is offered only if a player who arrives holding it can still survive: the figs, but not the lamp that is picked up to win');
  const opt = { ...T, game: { ...T.game, carried: 'optional' } }, off = { ...T, game: { limits: T.game.limits } };
  check(keys(R.check(bare, opt, {}, ctx)) === 'played' && keys(R.check({ ...LATER, a_before: ex.a_before }, opt, {}, ctx)) === 'named,played' && keys(R.check({ ...bare, carry_side: 'a' }, opt, {}, ctx)) === 'carried,played' && keys(R.check({ ...LATER, a_before: ex.a_before, game: riddle }, off, {}, ctx)) === 'played',
    'the content file can make it optional, or leave it out');
  check(R.playKey(bare, 'consequence') === R.playKey({ ...bare, carry_side: 'a' }, 'consequence') && R.playKey(bare, 'consequence') !== R.playKey(LATER, 'consequence') && R.playKey(LATER, 'consequence') !== R.playKey({ ...LATER, carry_side: 'b' }, 'consequence')
    && JSON.parse(R.playKey(bare, 'consequence')).length === 8, 'changing who holds what asks for both plays again; a place with nobody chosen keeps the plays it had');
  const odd = R.tidy({ ...LATER, carry_side: 'z', carry_thing: 'ke y!<b>' }, 'consequence');
  check(odd.carry_side === '' && odd.carry_thing === 'keyb' && !('carry_side' in R.tidy(CHOICE)) && R.changed(LATER, { ...LATER, carry_side: 'b' }, 'consequence').join() === 'who arrives already holding something', 'the two fields are stored tidily, only for a place with a mini game, and a change to them can be named');
  const dirty = R.tidy({ ...LATER, a_action: 'x', tested: true, game: { ...gate(), things: gate().things.concat([{ id: 'z z', name: many(30), emoji: 'nope', type: 'laser', x: 'a', y: 2 }]), secret: 1 } }, 'consequence');
  check(!('a_action' in dirty) && !('tested' in dirty) && !('secret' in dirty.game) && dirty.game.things.length === 11 && dirty.game.things[10].type === 'item' && dirty.game.things[10].emoji === '⭐' && dirty.game.things[10].id === 'zz', 'only the form\'s fields are stored, and a game is stored as the engine understands it');
  check(R.changed(LATER, { ...LATER, b_before: LATER.b_before + ' More.', game: renamed, hint: 'Look up.' }, 'consequence').join() === 'the opening after the second action,the hint,the mini game', 'the parts that changed can be named');
  const sum = R.summary(LATER, 'consequence', { first: CHOICE });
  check(/If the player chose "Pick up the shuttle and mend the cloth":/.test(sum) && /Then, for both:/.test(sum) && /from "locked_gate"/.test(sum) && /Things in it: Bronze key/.test(sum) && /A player who chose "Pick up the shuttle and mend the cloth" arrives already holding: Bronze key\. The other player finds it in the room\./.test(sum) && /nobody arrives holding anything/.test(R.summary(bare, 'consequence', { first: CHOICE })) && /Survival clue: A sign is scratched/.test(sum) && /Borrowed from Phaethon/.test(sum), 'the teacher\'s reading has both openings under the actions they follow, the game\'s things and words, and the private lines');
  check(R.check(CHOICE, FILE.places['1'], { a: true, b: true }).every(c => c.ok) && R.playKey(CHOICE) === R.playKey(CHOICE, 'choice') && Object.keys(R.tidy(CHOICE)).indexOf('game') === -1, 'Place 1\'s rules are as they were');
  const line = p => (nextStep({ clean: true, has_map: true, trouble: { status: 'approved', has_approved: true }, round: null, step: p }) || {}).text || '';
  const P = { place: 3, kind: 'consequence', can_draft: true, status: null };
  check(/Place 3 is open/.test(line(P)) && /the choice from Place 1 comes back/.test(line(P)) && !/first choice/.test(line(P)) && /Keep building Place 3: 2 things left/.test(line({ ...P, status: 'draft', left: 2 })) && /once for each opening/.test(line({ ...P, status: 'draft', left: 0 })) && /changed Place 3/.test(line({ ...P, status: 'draft', left: 0, has_live: true, changed: true }))
    && !/Place 3/.test(line({ ...P, status: 'draft', left: 0, has_live: true })), 'the Next line has words for each stage of a later place, and none once it is built');

  // ── Place 3 waits for Place 1
  const TT = await login('teacher', 'teacher@test.local'), A = await login('student', 'stuA@test.local'), B = await login('student', 'stuB@test.local'), X = await login('student', 'stuX@test.local');
  await call(TT, 'POST', '/teacher/island/reset-test', { confirm_period: 'Test' });
  await call(TT, 'POST', '/teacher/home', { class_period: 'Test', island_home: true });
  await call(TT, 'POST', '/teacher/quizzes/open', { class_period: 'Test', open: true, week: 1 });
  await call(TT, 'POST', '/teacher/ai-helper', { period: 'Test', enabled: false, drafts_per_story: 2 });
  const me = () => call(A, 'GET', '/island/me'), three = () => call(A, 'GET', '/places/mine?place=3&map=1'), save = data => call(A, 'PUT', '/places/mine/3', { data });
  await call(A, 'POST', '/student/upload-map', { map_image: PNG });
  await pass(A, 'zeus'); await pass(A, 'hera');
  let r = await call(A, 'GET', '/places/mine');
  check(r.place === 1 && r.kind === 'choice' && r.sends === true && r.places.map(p => p.place).join() === '1,3', 'a student starts on Place 1, and the game knows Place 3 comes later');
  r = await three();
  check(r.status === 200 && /Build Place 1 first/.test(r.blocked) && r.can_draft === false && (await save(LATER)).status === 403, 'Place 3 cannot be started before Place 1 is built: ' + r.blocked);
  check((await call(X, 'GET', '/places/mine?place=3')).open === false && (await call(X, 'PUT', '/places/mine/3', { data: LATER })).status === 403 && (await call(A, 'GET', '/places/mine?place=2')).status === 404, 'a real period cannot build, and a place with no form cannot be opened');
  await call(A, 'PUT', '/places/mine/1', { data: CHOICE }); await call(A, 'POST', '/places/mine/1/play', { choice: 'a' });
  r = await call(A, 'POST', '/places/mine/1/play', { choice: 'b' });
  check(r.just_built === true && r.built === 1, 'Place 1 is built');

  // ── The island moves on
  r = await me();
  check(r.week.places.built === 1 && r.week.place.place === 3 && r.week.place.kind === 'consequence' && r.week.place.sends === false && r.week.place.href === '/place_builder.html?place=3' && r.week.place.status === null && r.week.place.can_draft === true, 'with Place 1 built, the island\'s list is on Place 3');
  check(r.week.place.others.length === 1 && r.week.place.others[0].place === 1 && r.week.place.others[0].name === 'The Loom House' && r.week.place.others[0].x === 30, 'and Place 1 keeps its marker on the map');
  check(!/Place 1/.test(r.next_step.text), 'the Next line has nothing more to say about Place 1: ' + r.next_step.text);
  r = await call(A, 'GET', '/places/mine');
  check(r.place === 3, 'the builder opens on Place 3 when no place is named');
  r = await three();
  check(r.blocked === null && r.can_draft && r.template.kind === 'consequence' && r.first.a_action === CHOICE.a_action && r.first.b_remember === CHOICE.b_remember && r.first.name === 'The Loom House' && r.first.a_result === CHOICE.a_result && r.first.b_result === CHOICE.b_result && r.games.length === GAMES.length && r.games.map(g => g.carry).join() === 'true,false,false' && r.template.game.carried === 'required' && r.helper.available === false
    && r.so_far.length === 1 && r.so_far[0].discovery_name === 'The Olive Shuttle' && r.item === null, 'Place 3 opens with Place 1\'s name, its two actions and what happened after each, the island so far, the ready-made games, and the helper off');

  // ── Writing it, and surviving the mini game for each opening
  r = await save({ ...LATER, game: null, carry_side: '', carry_thing: '' });
  check(r.item.left === 2 && !r.item.built && r.item.status === 'draft', 'a draft with no game has two things left: the game, and who arrives holding something from it');
  r = await save({ ...LATER, carry_thing: '' });
  check(r.item.left === 1 && r.item.data.carry_side === 'a' && r.item.data.carry_thing === '', 'with a game and nobody holding anything yet, one thing is left');
  r = await save(LATER);
  check(r.item.left === 0 && !r.item.tested && r.item.data.game.template === 'locked_gate' && r.item.data.game.things.length === 10, 'with a ready-made game the list is finished');
  check((await call(A, 'POST', '/places/mine/3/play', { choice: 'a' })).status === 400 && (await call(A, 'POST', '/places/mine/3/play', { choice: 'a', moves: ['up', 'left'] })).status === 400 && (await call(A, 'POST', '/places/mine/3/play', { choice: 'c', moves: win })).status === 400,
    'an opening counts as played only with moves that survive the game');
  check((await call(A, 'POST', '/places/mine/3/play', { choice: 'b', moves: short })).status === 400, 'the moves of a player who arrives holding the key do not count for the player who has to find it');
  r = await call(A, 'POST', '/places/mine/3/play', { choice: 'a', moves: short });
  check(r.status === 200 && r.item.played.a && !r.item.played.b && !r.item.built && r.just_built === false && r.item.data.carry_thing === 'key', 'one opening played, from that player\'s own start: not built yet');
  r = await call(A, 'POST', '/places/mine/3/play', { choice: 'b', moves: win });
  check(r.just_built === true && r.item.built && r.built === 2 && r.item.status === 'draft' && r.item.can_send === false, 'both openings played: Place 3 is built, 2 of 5');
  r = await call(A, 'POST', '/places/mine/3/submit'); check(r.status === 400 && /not sent by itself/.test(r.error), 'it is not sent to the teacher by itself: ' + r.error);
  r = await me();
  check(r.week.places.built === 2 && r.week.place.place === 3 && r.week.place.has_live && r.week.place.others.length === 1 && !/Place 3/.test(r.next_step.text), 'the island counts 2 of 5, and the Next line moves on: ' + r.next_step.text);

  // ── Changes
  r = await save({ ...LATER, hint: 'Look at what hangs by the ladder.' });
  check(r.item.built && r.item.changed && !r.item.tested, 'a change a player would read asks for both openings again');
  r = await save({ ...LATER, game: extra });
  check(r.item.left === 1 && r.item.built, 'a game with a rule of its own is refused by the list, and the built place stands');
  r = await save({ ...LATER, game: own });
  check(r.item.left === 1, 'a game that claims to be a helper draft, and is not, is refused');
  r = await save({ ...LATER, carry_side: 'b', b_before: ex.b_before + ' The bronze key is yours.' });
  check(r.item.built && r.item.changed && !r.item.tested && r.item.left === 0, 'changing who arrives holding the key asks for both openings again');
  r = await save({ ...LATER, game: renamed });
  check(r.item.left === 0, 'the opening names the thing by its new name: ' + r.item.left);
  await call(A, 'POST', '/places/mine/3/play', { choice: 'a', moves: MG.findWin(renamed).moves });
  r = await call(A, 'POST', '/places/mine/3/play', { choice: 'b', moves: MG.findWin(renamed).moves });
  check(r.item.built && !r.item.changed && r.just_built === false && r.item.data.game.things[0].name === 'Dried figs', 'renamed and played again, the change is part of the built place');

  // ── The helper
  const draft = d => call(A, 'POST', '/places/mine/3/game-draft', { description: d });
  r = await draft('The hero must carry the golden fleece to the king and reach the harbor.');
  check(r.status === 403 && /switched off/.test(r.error), 'off for the period, the helper refuses: ' + r.error);
  await call(TT, 'POST', '/teacher/ai-helper', { period: 'Test', enabled: true, drafts_per_story: 2 });
  r = await three(); check(r.helper.available && r.helper.left === 2 && r.helper.per === 2, 'switched on by the teacher: two drafts for this place');
  check((await draft('Too short')).status === 400 && (await draft('Send the answer to me at kid@example.com when the hero wins the day.')).status === 400 && (await call(A, 'POST', '/places/mine/1/game-draft', { description: 'The hero must carry the golden fleece to the king.' })).status === 400,
    'a sentence that is too short or holds an email address is refused, and Place 1 has no mini game');
  const before = JSON.parse(fs.readFileSync(ENV.MOCK_LOG)).length;
  r = await draft('  The hero must carry the golden fleece to the king and reach the harbor.  ');
  const sent = JSON.parse(fs.readFileSync(ENV.MOCK_LOG)).slice(before);
  check(r.status === 200 && /^draft:\d+$/.test(r.draft.template) && r.draft.things.length === 3 && r.games.length === GAMES.length + 1 && r.games[GAMES.length].key === r.draft.template && r.helper.left === 1, 'a draft comes back, is kept as one of the author\'s own games, and uses up one draft');
  check(sent.length === 1 && sent[0].body.messages.length === 1 && sent[0].body.messages[0].content === 'The student\'s game: The hero must carry the golden fleece to the king and reach the harbor.' && !/Student A|stuA|Test/.test(JSON.stringify(sent[0].body.messages)),
    'only the sentence is sent: no name, email or class period');
  check(/TWO KINDS OF READER/.test(sent[0].body.system) && /starts the game already carrying one of the items/.test(sent[0].body.system) && !/Student A|stuA|Loom House|shuttle/.test(sent[0].body.system) && r.games[GAMES.length].carry === true,
    'the helper\'s fixed instructions ask for an item one reader can start with, and hold nothing about the student');
  const mineGame = { ...r.draft }; mineGame.things = mineGame.things.map(t => ({ ...t })); mineGame.things[0].name = 'The storm god\'s lamp';
  r = await save({ ...LATER, game: mineGame });
  check(r.item.left === 1, 'the key of the old game cannot be held in the new one');
  const MINE = { ...LATER, game: mineGame, carry_thing: 'fleece', a_before: holding('the storm god\'s lamp') };
  r = await save(MINE);
  check(r.item.left === 0 && r.item.data.game.template === mineGame.template, 'the draft, renamed, with its own thing held and named, passes the list');
  await call(A, 'POST', '/places/mine/3/play', { choice: 'a', moves: MG.findWin(SR.cleanGame(mineGame)).moves });
  r = await call(A, 'POST', '/places/mine/3/play', { choice: 'b', moves: MG.findWin(SR.cleanGame(mineGame)).moves });
  check(r.item.built && !r.item.changed, 'and is built by surviving it for each opening');
  r = await draft('A stubborn game about the fleece that nobody could ever win at all.');
  check(r.status === 422 && /nobody could survive/.test(r.error) && r.helper.left === 1, 'a draft nobody could survive is thrown away and does not use one up');
  const before2 = JSON.parse(fs.readFileSync(ENV.MOCK_LOG)).length;
  r = await draft('An itemless game where the hero only answers the king and leaves.');
  const sent2 = JSON.parse(fs.readFileSync(ENV.MOCK_LOG)).slice(before2);
  check(r.status === 422 && /nothing a player could arrive already holding/.test(r.error) && r.helper.left === 1 && sent2.length === 2 && /needs at least one item/.test(JSON.stringify(sent2[1].body.messages[2])), 'a draft with nothing to pick up is sent back to the helper once, then thrown away without using one up: ' + r.error);
  r = await draft('Please refuse this game about the fleece and the king today.');
  check(r.status === 502, 'when the helper declines, the student is told: ' + r.error);
  const before3 = JSON.parse(fs.readFileSync(ENV.MOCK_LOG)).length;
  r = await draft('The hero carries the fleece through a hedgemaze past the king to the harbor.');
  const sent3 = JSON.parse(fs.readFileSync(ENV.MOCK_LOG)).slice(before3);
  check(r.status === 200 && r.helper.left === 0 && r.games.length === GAMES.length + 2, 'the second draft is the last');
  check(r.draft.things.length === 19 && r.draft.things.filter(t => t.name === 'Hedge').length === 16 && r.draft.things.every(t => !('of' in t)) && sent3.length === 1 && /WALLS AND MAZES/.test(sent3[0].body.system) && /up to 30 plain walls/.test(sent3[0].body.system) && /TWO KINDS OF READER/.test(sent3[0].body.system),
    'the helper may lay out a maze: plain walls do not count toward its twelve things, and its instructions say so');
  const mazeGame = R.cleanGame(r.draft); mazeGame.things[0].name = 'The storm god\'s lamp'; mazeGame.things = mazeGame.things.filter(t => t.id !== 'hedge5'); mazeGame.things.push({ id: 'x1', name: 'Hedge', emoji: '🌳', type: 'obstacle', x: 9, y: 2, hidden: false, of: 'WALL' });
  r = await save({ ...MINE, game: mazeGame });
  check(r.item.left === 0 && r.item.data.game.things.length === 19 && r.item.data.game.things[18].of === 'WALL' && r.item.changed, 'a student can take a hedge out of the helper\'s maze and plant one somewhere else: ' + r.item.left);
  r = await save(MINE); check(!r.item.changed, 'put back as it was built, nothing is waiting to be played');
  r = await draft('The hero carries the fleece past the king one more time today.');
  check(r.status === 429 && /used your 2 helper drafts/.test(r.error), 'then the helper says so: ' + r.error);
  r = await call(TT, 'GET', '/teacher/ai-helper?period=Test');
  check(r.log.some(l => /golden fleece to the king/.test(l.description) && l.student_name === 'Student A' && l.outcome === 'ok') && r.log.some(l => l.outcome === 'problems'), 'the teacher\'s list shows what was sent to the helper and how it came out');

  // ── The teacher reads it at any time
  const rows = (await call(TT, 'GET', '/teacher/places?period=Test')).places, row3 = rows.find(p => p.place === 3);
  check(rows.length === 2 && row3 && row3.built && row3.status === 'draft' && /If the player chose "Pick up the shuttle and mend the cloth":/.test(row3.text) && /from a helper draft/.test(row3.text) && /The storm god's lamp/.test(row3.text) && /arrives already holding: The storm god's lamp\./.test(row3.text), 'the teacher\'s list of places has Place 3, with both openings, the game in words, and who arrives holding what');
  r = await call(TT, 'GET', '/teacher/dashboard/student/' + row3.student_id);
  check(r.place && r.place.place === 1 && r.place.more.length === 1 && r.place.more[0].place === 3 && r.place.more[0].built && /Survival clue/.test(r.place.more[0].text) && r.place.more[0].draft_text === null, 'the one-student panel has Place 1 and, under it, Place 3 to read');
  await save({ ...MINE, story: LATER.story + ' The water is very cold.' });
  r = await call(TT, 'GET', '/teacher/dashboard/student/' + row3.student_id);
  check(/very cold/.test(r.place.more[0].draft_text) && !/very cold/.test(r.place.more[0].text), 'and what the student is changing right now, apart from the built place');
  check((await call(TT, 'GET', '/teacher/dashboard')).waiting.filter(w => w.kind === 'place').length === 0, 'nothing about Place 3 waits on the teacher');

  // ── Test Period only: the worked example as Place 1, to try Place 3 without writing one
  r = await call(B, 'GET', '/places/mine?place=3');
  check(/Build Place 1 first/.test(r.blocked) && r.test_shortcut && r.test_shortcut.has_draft === false && (await three()).test_shortcut === null, 'a Test student with no Place 1 is offered the shortcut; one with a Place 1 is not');
  check((await call(X, 'POST', '/places/mine/test-first', { replace: true })).status === 403 && (await call(TT, 'POST', '/places/mine/test-first', {})).status === 403, 'a real period and a teacher cannot use it');
  await pass(B, 'zeus'); await pass(B, 'hera');
  check((await call(B, 'PUT', '/places/mine/1', { data: { ...CHOICE, story: 'Started.' } })).status === 200 && (await call(B, 'GET', '/places/mine?place=3')).test_shortcut.has_draft === true, 'the student starts a Place 1 of their own');
  check((await call(B, 'POST', '/places/mine/test-first', {})).status === 409, 'a Place 1 already started is replaced only when asked');
  r = await call(B, 'POST', '/places/mine/test-first', { replace: true });
  check(r.success && r.name === 'The Wet Steps' && (await call(B, 'POST', '/places/mine/test-first', {})).already === true, 'the example becomes a built Place 1, once');
  r = await call(B, 'GET', '/places/mine?place=3&map=1');
  check(r.blocked === null && r.can_draft && r.first.a_action === FILE.places['1'].example.a_action && r.built === 1 && (await call(B, 'GET', '/island/me')).week.place.place === 3, 'and Place 3 opens for that student, written from the example\'s two actions');

  // ── Place 1 never holds the island back unless it is returned
  const frame = k => call(TT, 'POST', '/teacher/credits/apply', { class_period: 'Test', kind: 'frame', item_key: k, out_of: 12, rows: [{ email: 'stuA@test.local', score: 10 }] });
  await frame('zeus'); await frame('hera'); r = await me();
  check(r.week.place.place === 3 && r.week.place.others[0].place === 1 && r.week.place.others[0].ask === 'send', 'with two myths finished, Place 1 can be sent: its line says so, and the island stays on Place 3');
  check((await call(A, 'GET', '/places/mine')).place === 3 && (await call(A, 'GET', '/places/mine?place=3')).places.map(p => p.can_open).join() === 'true,true', 'the builder still opens on Place 3, and both places can be opened');
  r = await call(A, 'POST', '/places/mine/1/submit'); check(r.item.status === 'submitted' && (await me()).week.place.others[0].ask === null && (await me()).week.place.others[0].status === 'submitted', 'sent: Place 1\'s line says it is with the teacher');
  const w1 = (await call(TT, 'GET', '/teacher/dashboard')).waiting.find(x => x.kind === 'place');
  await call(TT, 'POST', `/teacher/places/${w1.id}/review`, { action: 'return', note: 'Say what the player sees first.', version: w1.version }); r = await me();
  check(r.week.place.place === 1 && r.week.place.status === 'returned' && r.week.place.others.length === 1 && r.week.place.others[0].place === 3 && r.next_step.key === 'step_revise', 'returned by the teacher, Place 1 comes back to the top, and Place 3 keeps its line');

  // ── Test Period reset
  r = await call(TT, 'POST', '/teacher/island/reset-test', { confirm_period: 'Test' });
  check(r.cleared.island_places === 3 && /Build Place 1 first/.test((await three()).blocked), 'a Test Period reset clears the places');
  await call(TT, 'POST', '/teacher/quizzes/open', { class_period: 'Test', open: true, week: 1 });
  await pass(A, 'zeus'); await pass(A, 'hera');
  await call(A, 'PUT', '/places/mine/1', { data: CHOICE }); await call(A, 'POST', '/places/mine/1/play', { choice: 'a' }); await call(A, 'POST', '/places/mine/1/play', { choice: 'b' });
  r = await three(); check(r.blocked === null && r.games.length === GAMES.length && r.helper.available === false, 'and the helper drafts with them; the reset also switches the helper off for Test Period, as it always has');
  await call(TT, 'POST', '/teacher/ai-helper', { period: 'Test', enabled: false, drafts_per_story: 3 });
  await call(TT, 'POST', '/teacher/island/reset-test', { confirm_period: 'Test' });

  console.log(bad ? `${bad} failed` : 'all good');
  process.exit(bad ? 1 : 0);
})().catch(e => { console.log('CRASH', e); process.exit(1); });
