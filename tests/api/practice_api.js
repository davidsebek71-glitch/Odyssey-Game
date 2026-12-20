// The practice island, API test: a finished island to play, with a founding trouble, three
// challenges that each give a relic, and an ending that needs all three in the right order.
// The answers stay on the server, and for now only the teacher can open it.
const ENV = require('../lib/env');
const fs = require('fs');
const { solved, puzzleOut } = require(ENV.REPO + '/routes/practice');
const B = ENV.API;
const call = async (t, m, p, b) => { const r = await fetch(B + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, body: b ? JSON.stringify(b) : undefined });
  let j = {}; try { j = await r.json(); } catch {} return { status: r.status, ...j }; };
const login = async (k, e) => (await call(null, 'POST', `/auth/${k}/login`, { email: e, password: ENV.PASSWORD })).token;
const problems = []; const note = (ok, msg) => { console.log((ok ? '  ✓ ' : '  ✗ ') + msg); if (!ok) problems.push(msg); };

(async () => {
  console.log('== the content file');
  const file = JSON.parse(fs.readFileSync(ENV.REPO + '/content/practice_island.json', 'utf8'));
  const words = t => t.trim().split(/\s+/).length;
  note(file.open_to === 'teacher' && file.sites.length === 3 && words(file.trouble) >= 8 && words(file.trouble) <= 60, 'it is open to the teacher only, has three sites, and its founding trouble fits the students\' own limit (8 to 60 words)');
  note(file.sites.map(s => s.puzzle.type).join() === 'path,sum,dials' && file.ending.puzzle.type === 'order', 'the three challenges are three kinds of puzzle (a path, a number to reach, wheels to set), and the ending is an order');
  note(file.sites.every(s => s.relic.name && words(s.relic.line) >= 3 && words(s.relic.line) <= 25 && s.story.length >= 3) && new Set(file.sites.map(s => s.relic.key)).size === 3, 'every site has a story part and a relic with a name and a line of 3 to 25 words');
  note(file.ending.puzzle.answer.slice().sort().join() === file.sites.map(s => s.relic.key).sort().join(), 'the ending uses every relic, once');
  const pathSite = file.sites[0], nodes = pathSite.puzzle.nodes;
  const reach = (id, seen = new Set()) => { if (seen.has(id)) return seen; seen.add(id); (nodes[id].choices || []).forEach(c => reach(c.to, seen)); return seen; };
  note(Object.keys(nodes).every(k => reach(pathSite.puzzle.start).has(k)) && Object.values(nodes).every(n => n.fail || n.win || (n.choices.length >= 2 && n.choices.every(c => nodes[c.to]))) && Object.values(nodes).filter(n => n.win).length === 1,
    'the path has no dead ends: every step is reachable, every choice leads somewhere, and exactly one step wins');
  const sum = file.sites[1].puzzle; let ways = 0;
  (function rec(i, k, total) { if (k === 0) { if (total === sum.target) ways++; return; } if (i >= sum.stones.length) return; rec(i + 1, k - 1, total + sum.stones[i]); rec(i + 1, k, total); })(0, sum.pick, 0);
  note(ways >= 1 && new Set(sum.stones).size === sum.stones.length, `the stair can be climbed: ${ways} sets of ${sum.pick} stones reach ${sum.target}`);
  note(solved(sum, [0, 1, 3, 5, 7, 10]) === true && solved(sum, [0, 1, 3, 5, 7]) === false && solved(sum, [0, 0, 1, 3, 5, 7]) === false && solved(sum, [0, 1, 2, 3, 4, 5]) === false && solved(sum, 'x') === false && solved(sum, [0, 1, 3, 5, 7, 99]) === false,
    'six different stones that add to 100 are right; too few, a repeat, a wrong total, a stone that is not there are wrong');
  note(JSON.stringify(puzzleOut(file.sites[2].puzzle)).indexOf('answer') === -1 && puzzleOut(pathSite.puzzle).first.choices.length === 2 && JSON.stringify(puzzleOut(pathSite.puzzle)).indexOf('"to"') === -1, 'a puzzle sent to the browser carries no answer, and a path does not say where a choice leads');

  const T = await login('teacher', 'teacher@test.local'), A = await login('student', 'stuA@test.local');
  console.log('== who can open it');
  note((await call(null, 'GET', '/practice/island')).status === 401, 'nobody without a login');
  let r = await call(A, 'GET', '/practice/island');
  note(r.status === 403 && r.error === 'The practice island is not open yet.', 'a student is told it is not open yet');
  note((await call(A, 'POST', '/practice/solve', { site: 'tower', answer: ['owl', 'dolphin', 'star'] })).status === 403 && (await call(A, 'POST', '/practice/ending', { order: ['bowl', 'tinder', 'flint'] })).status === 403, 'and cannot check answers either');
  const isl = await call(T, 'GET', '/practice/island');
  note(isl.status === 200 && isl.title === 'The Sleeping Island' && /hearth fire/.test(isl.trouble) && isl.sites.length === 3 && isl.arrival.some(l => /WHAT HOLDS, WHAT FEEDS, AND WHAT WAKES/.test(l)), 'the teacher gets the island: its trouble, its arrival and three sites');
  const raw = JSON.stringify(isl);
  note(!/Ember Bowl|Olive Tinder|Striking Stone/.test(raw) && !/"answer"/.test(raw) && !/breathe in at the same moment/.test(raw) && isl.sites.every(s => s.relic.name === undefined && s.notes), 'without the relics\' names, the answers or the ending; with the builder\'s notes');

  console.log('== site 1: choose your path');
  let step = isl.sites[0].puzzle.first;
  r = await call(T, 'POST', '/practice/step', { site: 'yard', at: step.at, choice: 0 });
  note(r.ok === false && r.step.fail === true && /wake you are lying on the grey beach/.test(r.message) && r.relic === undefined, 'the whispering reeds: back to the beach, no relic');
  r = await call(T, 'POST', '/practice/step', { site: 'yard', at: step.at, choice: 1 });
  note(r.ok === undefined && r.step.choices.length === 2 && /still as glass/.test(r.step.text), 'the stones in the running stream: on to the pool');
  note((await call(T, 'POST', '/practice/step', { site: 'yard', at: r.step.at, choice: 0 })).ok === false, 'the bridge over still water: back to the beach');
  r = await call(T, 'POST', '/practice/step', { site: 'yard', at: r.step.at, choice: 1 });
  note((await call(T, 'POST', '/practice/step', { site: 'yard', at: r.step.at, choice: 0 })).ok === false, 'the voice in the fog: back to the beach');
  r = await call(T, 'POST', '/practice/step', { site: 'yard', at: r.step.at, choice: 1 });
  note(r.ok === true && r.step.win === true && r.relic.key === 'bowl' && r.relic.name === 'The Ember Bowl', 'watching your feet: the Ember Bowl');
  note((await call(T, 'POST', '/practice/step', { site: 'yard', at: 'edge', choice: 5 })).status === 400 && (await call(T, 'POST', '/practice/step', { site: 'yard', at: 'nowhere', choice: 0 })).status === 400 && (await call(T, 'POST', '/practice/step', { site: 'tower', at: 'edge', choice: 0 })).status === 404, 'a choice or a step that does not exist is refused');

  console.log('== site 2: reach the number');
  r = await call(T, 'POST', '/practice/solve', { site: 'stair', answer: [0, 1, 2, 3, 4, 5] });
  note(r.ok === false && /wrong step/.test(r.message) && r.relic === undefined, 'six stones that do not reach 100: the tree stays shut');
  r = await call(T, 'POST', '/practice/solve', { site: 'stair', answer: [0, 1, 3, 5, 7, 10] });
  note(r.ok === true && r.relic.key === 'tinder', '+38 −12 +45 −7 +23 +13 = 100: the Olive Tinder');

  console.log('== site 3: set the wheels');
  note((await call(T, 'POST', '/practice/solve', { site: 'tower', answer: ['gull', 'fish', 'moon'] })).ok === false && (await call(T, 'POST', '/practice/solve', { site: 'tower', answer: ['star', 'dolphin', 'owl'] })).ok === false, 'the things that did not come, or the right things in the wrong order: the door stays shut');
  r = await call(T, 'POST', '/practice/solve', { site: 'tower', answer: ['owl', 'dolphin', 'star'] });
  note(r.ok === true && r.relic.key === 'flint', 'owl, dolphin, star: the Striking Stone');
  note((await call(T, 'POST', '/practice/solve', { site: 'yard', answer: [] })).status === 404 && (await call(T, 'POST', '/practice/solve', { site: 'nope', answer: [] })).status === 404, 'a path cannot be solved in one go, and an unknown site is refused');

  console.log('== the ending');
  r = await call(T, 'POST', '/practice/ending', { order: ['flint', 'tinder', 'bowl'] });
  note(r.ok === false && /Read the carving again/.test(r.message) && r.resolution === undefined, 'the wrong order: the spark dies, and the ending is not told');
  r = await call(T, 'POST', '/practice/ending', { order: ['bowl', 'tinder', 'flint'] });
  note(r.ok === true && r.resolution.length === 5 && /people breathe in at the same moment/.test(r.resolution.join(' ')) && /relics stay in the hearth/.test(r.cost), 'what holds, what feeds, what wakes: the island wakes, and the ending says what it cost');

  console.log(`\nPROBLEMS (${problems.length})`); problems.forEach(p => console.log('  - ' + p));
  process.exit(problems.length ? 1 : 0);
})().catch(e => { console.log('CRASH', e); process.exit(1); });
