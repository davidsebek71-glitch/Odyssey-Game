// Work credits, API test: scores for paper and Classroom work, brought in by the teacher (routes/credits.js).
//   Matching a sheet's rows to students, scaling a score to what the work is worth, nothing saved by a preview,
//   the same sheet twice changing nothing, a corrected score paying the difference, a Comprehension Connection
//   and a side quest counting toward their god, and that finishing two myths this way unlocks the step.
const ENV = require('../lib/env');
const fs = require('fs');
const rules = require(ENV.REPO + '/lib/credit_rules');
const { loadQuizContent } = require(ENV.REPO + '/routes/quizzes');
const B = ENV.API;
const call = async (t, m, p, b) => { const r = await fetch(B + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, body: b ? JSON.stringify(b) : undefined });
  let j = {}; try { j = await r.json(); } catch {} return { status: r.status, ...j }; };
const login = async (k, e) => (await call(null, 'POST', `/auth/${k}/login`, { email: e, password: ENV.PASSWORD })).token;
const problems = []; const note = (ok, msg) => { console.log((ok ? '  ✓ ' : '  ✗ ') + msg); if (!ok) problems.push(msg); };
const quizContent = loadQuizContent(ENV.REPO + '/content/quizzes.json');
const key = {}; quizContent.quizzes.forEach(q => q.questions.forEach(x => { key[x.id] = x; }));
const pass = async (tok, quizKey) => { const s = await call(tok, 'POST', `/quizzes/${quizKey}/start`); if (!s.attempt) return s;
  const answers = {}; s.attempt.questions.forEach(q => { answers[q.id] = key[q.id].correct_idx.slice(); });
  return call(tok, 'POST', `/quizzes/attempts/${s.attempt.attempt_id}/submit`, { answers }); };

(async () => {
  const file = JSON.parse(fs.readFileSync(ENV.REPO + '/content/work_credit.json', 'utf8')), K = file.kinds;
  console.log('== the rules (lib/credit_rules.js)');
  note(rules.pointsFor(K.frame, 12, 12, 15) === 15 && rules.pointsFor(K.frame, 9, 12, 15) === 11 && rules.pointsFor(K.frame, 10, 12, 15) === 13 && rules.pointsFor(K.frame, 0, 12, 15) === 0 && rules.pointsFor(K.frame, 7, 10, 15) === 11 && rules.pointsFor(K.frame, 9, 0, 15) === null && rules.pointsFor(K.frame, null, 12, 15) === null,
    'a score is turned into points out of what the work is worth: 9 of 12 on a 15-point item is 11; halves round up');
  note(rules.pointsFor(K.membean, 30) === 30 && rules.pointsFor(K.membean, 60) === 45 && rules.pointsFor(K.citizenship, 5) === 5 && rules.pointsFor(K.membean, -3) === 0, 'Membean and citizenship scores are the points, up to the most one entry allows');
  note(rules.scoreOf('11') === 11 && rules.scoreOf(' 9.5 ') === 9.5 && rules.scoreOf('80%') === 80 && rules.scoreOf('') === null && rules.scoreOf('Missing') === null && rules.scoreOf(undefined) === null && rules.scoreOf(7) === 7, 'a score is read from a cell; an empty cell or a word is no score');
  const roster = [{ student_id: 1, name: 'Maya Alvarez', email: 'maya@school.org' }, { student_id: 2, name: 'Eli Brooks', email: 'eli@school.org' }, { student_id: 3, name: 'Eli Brooks', email: 'eli2@school.org' }, { student_id: 4, name: "Zoë O'Neil-Park", email: 'zoe@school.org' }];
  const who = row => { const m = rules.matchStudent(row, roster); return m.student ? m.student.student_id : m.problem; };
  note(who({ email: ' MAYA@School.org ' }) === 1 && who({ name: 'Alvarez, Maya' }) === 1 && who({ name: 'maya  alvarez' }) === 1 && who({ name: "Zoe O'Neil Park" }) === 4 && who({ email: 'eli2@school.org', name: 'Eli Brooks' }) === 3 && /More than one/.test(who({ name: 'Eli Brooks' })) && /No student/.test(who({ name: 'Sam Lee' })) && /no name or email/.test(who({})) && who({ student_id: 2 }) === 2,
    'a row is matched by email first, then by name ("Last, First" and accents allowed); two students with one name need an email');

  const T = await login('teacher', 'teacher@test.local'), A = await login('student', 'stuA@test.local'), Bt = await login('student', 'stuB@test.local');
  await call(T, 'POST', '/teacher/island/reset-test', { confirm_period: 'Test' });
  const meA = (await call(A, 'GET', '/island/me')).student, meB = (await call(Bt, 'GET', '/island/me')).student, idA = meA.student_id;
  const pts = async tok => (await call(tok, 'GET', '/points/me')).balance;

  console.log('== who may use it, and what is on offer');
  note((await call(A, 'GET', '/teacher/credits/setup')).status === 403 && (await call(A, 'POST', '/teacher/credits/apply', {})).status === 403 && (await call(A, 'POST', '/teacher/credits/preview', {})).status === 403 && (await call(A, 'GET', '/teacher/credits?period=Test')).status === 403 && (await call(null, 'GET', '/teacher/credits/setup')).status === 401, 'the teacher only');
  let r = await call(T, 'GET', '/teacher/credits/setup');
  const zeusQ = r.items.side_quest.find(q => q.key === 'zeus'), promQ = r.items.side_quest.find(q => q.key === 'prometheus');
  note(Object.keys(r.kinds).join() === 'frame,side_quest,membean,citizenship' && !('reading' in r.kinds) && r.items.frame.length === 10 && r.items.frame.every(f => f.points === 15) && r.periods.includes('Test') && zeusQ.points === 20 && promQ.points === 15 && r.items.side_quest.length === 10 && /Three More Stories/.test(zeusQ.title),
    'four kinds of work (no independent reading); ten Comprehension Connections at 15; ten side quests at 15 or 20');

  console.log('== a sheet is checked before anything is saved');
  const sheet = { class_period: 'Test', kind: 'frame', item_key: 'zeus', out_of: 12, rows: [
    { email: 'STUA@test.local', name: 'Somebody Else', score: '9' }, { name: meB.name, score: '12' }, { name: 'Nobody Here', score: '10' }, { email: 'stuC@test.local', score: '' }, { email: 'stuD@test.local', score: '14' }, { email: 'stuA@test.local', score: '3' }, { email: 'stuX@test.local', score: '12' }] };
  const bad = change => call(T, 'POST', '/teacher/credits/preview', Object.assign({}, sheet, change));
  note((await bad({ class_period: '' })).status === 400 && (await bad({ kind: 'reading' })).status === 400 && (await bad({ item_key: 'nope' })).status === 400 && (await bad({ out_of: 0 })).status === 400 && (await bad({ rows: [] })).status === 400 && (await bad({ rows: new Array(300).fill({ name: 'x', score: 1 }) })).status === 400 && (await bad({ kind: 'membean', label: '' })).status === 400,
    'a period, a kind, which one, what it is out of and some rows are all needed; a Membean entry needs a name');
  r = await call(T, 'POST', '/teacher/credits/preview', sheet);
  const st = r.lines.map(l => l.status).join();
  note(r.status === 200 && st === 'new,new,no_match,no_score,bad_score,twice,no_match' && r.lines[0].points === 11 && r.lines[0].student_name === meA.name && r.lines[1].points === 15 && r.counts.new === 2 && r.worth === 15 && r.label === 'Zeus' && /not between 0 and 12/.test(r.lines[4].note),
    'the check matches by email and by name, turns 9 of 12 into 11 points, and leaves out a stranger, an empty score, a score over the top, a second row for one student and a student from another period');
  note((await pts(A)) === 0 && (await call(T, 'GET', '/teacher/credits?period=Test')).credits.length === 0, 'checking saves nothing');

  console.log('== approving it');
  await call(T, 'POST', '/teacher/quizzes/open', { class_period: 'Test', open: true, week: 1 });
  await pass(A, 'zeus');
  const before = await pts(A);
  let un = (await call(A, 'GET', '/steps/mine')).unlock.gods.find(g => g.key === 'zeus');
  note(un.quiz && !un.frame && !un.side_quest && !un.won && /Three More Stories/.test(un.side_quest_title), 'before: the quiz is passed, and the card names the Comprehension Connection and the side quest by its title, neither done');
  r = await call(T, 'POST', '/teacher/credits/apply', sheet);
  note(r.success && r.added === 2 && r.changed === 0 && r.skipped === 5 && r.points === 26 && (await pts(A)) === before + 11 && (await pts(Bt)) === 15, 'approving pays each matched student their points and nobody else');
  un = (await call(A, 'GET', '/steps/mine')).unlock;
  note(un.gods.find(g => g.key === 'zeus').frame && un.gods.find(g => g.key === 'zeus').won && un.done === 1, 'the Comprehension Connection is marked, so Zeus is finished (quiz plus the Comprehension Connection)');
  r = await call(T, 'POST', '/teacher/credits/apply', sheet);
  note(r.added === 0 && r.changed === 0 && r.unchanged === 2 && r.points === 0 && (await pts(A)) === before + 11, 'bringing the same sheet in again changes nothing');
  const fixed = Object.assign({}, sheet, { rows: [{ email: 'stuA@test.local', score: '12' }, { email: 'stuB@test.local', score: '6' }] });
  r = await call(T, 'POST', '/teacher/credits/preview', fixed);
  note(r.lines[0].status === 'change' && r.lines[0].had_points === 11 && r.lines[0].points === 15 && r.lines[1].points === 8, 'a corrected sheet shows what each score was and will be');
  r = await call(T, 'POST', '/teacher/credits/apply', fixed);
  note(r.changed === 2 && r.points === 4 - 7 && (await pts(A)) === before + 15 && (await pts(Bt)) === 8, 'and pays or takes back only the difference');
  r = await call(T, 'GET', '/teacher/credits?period=Test');
  note(r.credits.length === 2 && r.credits.every(c => c.kind === 'frame' && c.label === 'Zeus' && c.out_of === 12) && (await call(T, 'GET', '/teacher/credits')).status === 400, 'the teacher can list what has been brought in for a period');

  console.log('== a side quest on paper, and the step unlocks');
  await pass(A, 'athena');
  r = await call(T, 'POST', '/teacher/credits/apply', { class_period: 'Test', kind: 'side_quest', item_key: 'athena', out_of: 20, rows: [{ student_id: idA, score: 18 }] });
  un = (await call(A, 'GET', '/steps/mine')).unlock;
  note(r.added === 1 && r.points === 18 && un.gods.find(g => g.key === 'athena').side_quest && !un.gods.find(g => g.key === 'athena').frame && un.done === 2 && un.unlocked, 'a side quest scored on paper pays its points and finishes its myth; with two myths finished the step is unlocked');
  r = await call(T, 'POST', '/teacher/credits/apply', { class_period: 'Test', kind: 'side_quest', item_key: 'prometheus', out_of: 10, rows: [{ student_id: idA, score: 10 }] });
  note(r.points === 15, 'a side quest that was worth 10 is now worth 15');

  console.log('== Membean and citizenship');
  const mb = { class_period: 'Test', kind: 'membean', label: 'Week 1', rows: [{ student_id: idA, score: 60 }] };
  r = await call(T, 'POST', '/teacher/credits/apply', mb);
  note(r.points === 45 && (await call(T, 'POST', '/teacher/credits/apply', mb)).unchanged === 1 && (await call(T, 'POST', '/teacher/credits/apply', Object.assign({}, mb, { label: 'Week 2', rows: [{ student_id: idA, score: 20 }] }))).points === 20, 'a Membean entry pays up to 45; the same week twice pays once; another week is another entry');
  r = await call(T, 'POST', '/teacher/credits/apply', { class_period: 'Test', kind: 'citizenship', label: 'Helped set up', rows: [{ student_id: idA, score: 5 }] });
  note(r.points === 5 && (await call(T, 'GET', '/teacher/credits?period=Test')).credits.length === 7, 'citizenship points are brought in the same way');

  console.log('== the Test Period reset');
  r = await call(T, 'POST', '/teacher/island/reset-test', { confirm_period: 'Test' });
  note(r.cleared.work_credits === 7 && (await call(T, 'GET', '/teacher/credits?period=Test')).credits.length === 0, 'the reset clears Test Period\'s credits');

  console.log(`\nPROBLEMS (${problems.length})`); problems.forEach(p => console.log('  - ' + p));
  process.exit(problems.length ? 1 : 0);
})().catch(e => { console.log('CRASH', e); process.exit(1); });
