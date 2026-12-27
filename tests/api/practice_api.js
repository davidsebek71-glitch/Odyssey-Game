// The model island, API test: five places in order, a first choice that comes back at place 3,
// a journal, a last decision and two endings. Answers and endings stay on the server.
const ENV = require('../lib/env');
const fs = require('fs');
const { solved, puzzleOut } = require(ENV.REPO + '/routes/practice');
const B = ENV.API;
const call = async (t, m, p, b) => { const r = await fetch(B + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, body: b ? JSON.stringify(b) : undefined });
  let j = {}; try { j = await r.json(); } catch {} return { status: r.status, ...j }; };
const login = async (k, e) => (await call(null, 'POST', `/auth/${k}/login`, { email: e, password: ENV.PASSWORD })).token;
const problems = []; const note = (ok, msg) => { console.log((ok ? '  ✓ ' : '  ✗ ') + msg); if (!ok) problems.push(msg); };
const words = L => L.reduce((n, t) => n + t.trim().split(/\s+/).length, 0);

(async () => {
  console.log('== the content file');
  const f = JSON.parse(fs.readFileSync(ENV.REPO + '/content/practice_island.json', 'utf8'));
  const [yard, stair, marsh, tower] = f.places, fin = f.finale;
  note(f.places.length === 4 && words([f.trouble]) <= 60 && f.places.every(p => p.entry.name && p.entry.line) && new Set(f.places.map(p => p.entry.key)).size === 4, 'four places and a finale; each of the four leaves one journal entry');
  note(yard.choice.options.length === 2 && yard.choice.options.every(o => marsh.before[o.key] && Object.values(fin.endings).every(e => e.first[o.key])), 'both first choices come back at the marsh and in both endings');
  note(words(stair.story) >= 175 && words(tower.story) >= 175 && [stair, tower].every(p => words(p.story) <= 300) && Object.values(marsh.before).every(b => words(b) + words(marsh.story) >= 150), 'the later places are the length students are asked to write');
  let ways = 0; const s = stair.puzzle, n = s.stones.length;
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) for (let c = b + 1; c < n; c++) if (s.stones[a] + s.stones[b] + s.stones[c] === s.target) ways++;
  note(ways === 1, `exactly one set of three stones reaches ${s.target} (${ways})`);
  note(['netmaker', 'The Net-Maker', ' NET MAKER. '].every(a => solved(marsh.puzzle, a)) && ['', 'potter', 'net', null, ['netmaker']].every(a => !solved(marsh.puzzle, a)), 'the typed answer ignores capitals, spaces and punctuation, and nothing else passes');
  note(fin.puzzle.answer.every(k => f.places.some(p => p.entry.key === k)) && fin.puzzle.answer.length >= 2, 'the finale needs at least two journal entries, and all of them can be found');
  note([stair, marsh, tower, fin].every(p => p.puzzle.hint && !/"(answer|answers|target|miss|win)"/.test(JSON.stringify(puzzleOut(p.puzzle)))), 'every puzzle has a free hint, and none is sent with its answer');

  const T = await login('teacher', 'teacher@test.local'), A = await login('student', 'stuA@test.local');
  console.log('== who can play');
  note((await call(null, 'GET', '/practice/island')).status === 401 && (await call(null, 'POST', '/practice/ending', { first: 'took', end: 'tell' })).status === 401, 'nobody without a login');
  const isl = await call(A, 'GET', '/practice/island'), raw = JSON.stringify(isl);
  note(isl.status === 200 && isl.places.length === 5, 'a student gets the five places');
  note(!/Fire Bowl|Olive Branch|Striking Stone|WE ALL SAW IT|burns tonight|will be kept|wood being stacked|glad of the coal/.test(raw) && !/"notes"|"discuss"|"answer/.test(raw), 'without discoveries, consequences, endings, answers or the teacher\'s notes');
  const tr = await call(T, 'GET', '/practice/island');
  note(tr.places.every(p => p.notes) && tr.discuss.length === 5, 'the teacher also gets notes on each place and questions for the class');

  console.log('== playing it, all four ways');
  const solve = (place, answer) => call(A, 'POST', '/practice/solve', { place, answer });
  note((await call(A, 'POST', '/practice/choose', { choice: 'other' })).status === 400, 'a choice that is not offered is refused');
  const miss = await solve('stair', [0, 1, 2]), hit = await solve('stair', [0, 6, 2]);
  note(miss.ok === false && miss.message && !miss.entry && hit.ok === true && hit.entry.key === 'branch', 'the stair: a wrong set gives nothing; 27 + 31 − 8 gives the branch');
  note((await solve('marsh', 'potter')).ok === false && (await solve('marsh', 'Netmaker')).entry.key === 'promise', 'the marsh: the netmaker');
  note((await solve('tower', ['gull', 'fish', 'moon'])).ok === false && (await solve('tower', ['owl', 'dolphin', 'star'])).entry.key === 'stone', 'the tower: owl, dolphin, star');
  const h = await solve('hearth', ['bowl', 'branch', 'stone']);
  note((await solve('hearth', ['stone', 'branch', 'bowl'])).ok === false && h.ok === true && h.decision.options.length === 2 && !/burns tonight|will be kept/.test(JSON.stringify(h)), 'the hearth: bowl, branch, stone lights it and asks the last question');
  const texts = new Set();
  for (const first of ['took', 'left']) {
    const c = await call(A, 'POST', '/practice/choose', { choice: first }), b = await call(A, 'POST', '/practice/before', { place: 'marsh', first });
    note(c.result.length >= 1 && c.entry.key === 'bowl' && b.before.length >= 1, `"${first}": a result now, and a scene at the marsh later`); texts.add(b.before.join());
    for (const end of ['mark', 'tell']) { const e = await call(A, 'POST', '/practice/ending', { first, end }); note(e.status === 200 && e.title && e.text.length >= 3 && e.made.length >= 5, `"${first}" then "${end}": ${e.title}`); texts.add(e.text.join()); }
  }
  note(texts.size === 6, 'two different marsh scenes and four different endings');
  note((await call(A, 'POST', '/practice/ending', { first: 'took', end: 'x' })).status === 400 && (await call(A, 'POST', '/practice/ending', { end: 'tell' })).status === 400 && (await call(A, 'POST', '/practice/before', { place: 'tower', first: 'took' })).status === 400 && (await solve('nope', 1)).status === 404 && (await solve('yard', 1)).status === 404, 'missing or unknown choices and places are refused');

  console.log(`\nPROBLEMS (${problems.length})`); problems.forEach(p => console.log('  - ' + p));
  process.exit(problems.length ? 1 : 0);
})().catch(e => { console.log('CRASH', e); process.exit(1); });
