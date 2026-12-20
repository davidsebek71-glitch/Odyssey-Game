// Launch set P8, API test: real quests and rubric scoring.
//   Site 1 is the Apollo inkblot poem: required, 16 lines, opened by the Nine Muses and the
//   Apollo and Artemis quizzes (not the whole week 2 set), and it counts toward Apollo.
//   On approval the teacher gives four scores of 0 to 10; the sum is what the student is paid.
//   The map and the founding trouble pay 30 points together, once, when both are done.
const ENV = require('../lib/env');
const fs = require('fs');
const { rubricParts, readScores } = require(ENV.REPO + '/routes/island');
const { loadQuizContent } = require(ENV.REPO + '/routes/quizzes');
const B = ENV.API;
const call = async (t, m, p, b) => { const r = await fetch(B + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, body: b ? JSON.stringify(b) : undefined });
  let j = {}; try { j = await r.json(); } catch {} return { status: r.status, ...j }; };
const login = async (k, e) => (await call(null, 'POST', `/auth/${k}/login`, { email: e, password: ENV.PASSWORD })).token;
const problems = []; const note = (ok, msg) => { console.log((ok ? '  ✓ ' : '  ✗ ') + msg); if (!ok) problems.push(msg); };
const key = {}; loadQuizContent(ENV.REPO + '/content/quizzes.json').quizzes.forEach(q => q.questions.forEach(x => { key[x.id] = x; }));
const pass = async (tok, quizKey) => {
  const s = await call(tok, 'POST', `/quizzes/${quizKey}/start`);
  if (!s.attempt) return s;
  const answers = {}; s.attempt.questions.forEach(q => { answers[q.id] = key[q.id].correct_idx.slice(); });
  return call(tok, 'POST', `/quizzes/attempts/${s.attempt.attempt_id}/submit`, { answers });
};
const lines = n => Array.from({ length: n }, (_, i) => `A line of the poem, number ${i + 1}`).join('\n');
const TROUBLE = 'A sleeping giant under the mountain steals every boat that leaves my harbor at night.';

(async () => {
  console.log('== the content file and the rules, as pure functions');
  const file = JSON.parse(fs.readFileSync(ENV.REPO + '/content/island_quests.json', 'utf8'));
  const poemFile = file.quests.find(q => q.quest_key === 'site1_apollo_poem');
  const site = file.rubrics.site.parts;
  note(file.milestones.map_and_trouble.points === 30, 'the map and founding trouble are worth 30 points');
  note(site.length === 4 && site.every(p => p.max === 10) && site.reduce((n, p) => n + p.max, 0) === 40, 'the site rubric has four parts of 10 points: 40 in all');
  note(poemFile && poemFile.tier === 'core' && poemFile.god === 'apollo' && poemFile.rubric === 'site' && poemFile.points === 40 && poemFile.min_lines === 16 && poemFile.pin_type === 'poem' && !poemFile.test_only &&
    poemFile.unlock_quiz.join() === 'nine_muses,apollo_and_artemis' && !poemFile.unlock_cluster, 'site 1 is the inkblot poem: required, 16 lines, 40 points on the rubric, Apollo\'s, opened by the Nine Muses and Apollo and Artemis quizzes');
  note(/four stanzas of four lines/.test(poemFile.directions) && /Invocation \/ Introduction/.test(poemFile.directions) && /Meaning \/ Theme/.test(poemFile.directions) && /The Thing That Woke Beneath the Ink/.test(poemFile.directions) && /founding trouble/.test(poemFile.directions),
    'its directions give the stanza pattern, the exemplar and the founding trouble');
  const parts = rubricParts(JSON.stringify(site));
  note(parts.length === 4 && parts[0].key === 'myth' && rubricParts(null) === null && rubricParts('[]') === null && rubricParts('not json') === null && rubricParts(JSON.stringify([{ label: 'x', max: 0 }])) === null, 'a rubric needs parts, each with a label and a whole-number max');
  note(readScores(parts, [9, 8, 7, 6]).total === 30 && readScores(parts, ['10', '0', '5', '5']).total === 20 && readScores(parts, [0, 0, 0, 0]).total === 0, 'four scores add up (30, 20, 0)');
  note(/all 4 scores/.test(readScores(parts, undefined).error) && /all 4 scores/.test(readScores(parts, [9, 8, 7]).error) && /Score 2/.test(readScores(parts, [9, 11, 7, 6]).error) && /Score 1/.test(readScores(parts, [2.5, 1, 1, 1]).error) &&
    /Score 4/.test(readScores(parts, [1, 1, 1, -1]).error) && /Score 3/.test(readScores(parts, [1, 1, '', 1]).error) && /Score 3/.test(readScores(parts, [1, 1, null, 1]).error), 'missing, too few, over 10, a fraction, a negative, a blank and a null score are all refused');

  const T = await login('teacher', 'teacher@test.local');
  const [A, Bt, C, X] = await Promise.all(['A', 'B', 'C', 'X'].map(l => login('student', `stu${l}@test.local`)));
  await call(T, 'POST', '/teacher/island/reset-test', { confirm_period: 'Test' });
  await call(T, 'POST', '/teacher/home', { class_period: 'Test', island_home: true });
  const idOf = async t => (await call(t, 'GET', '/island/me')).student.student_id;
  const idA = await idOf(A), idB = await idOf(Bt);
  const balance = async t => (await call(t, 'GET', '/points/me')).balance;
  const poem = async t => (await call(t, 'GET', '/island/me')).quests.find(q => q.title === 'The Inkblot Poem');
  const mapPng = 'data:image/png;base64,' + fs.readFileSync(ENV.REPO + '/public/images/classical/Psyche/palace_bg.png').toString('base64');

  console.log('== the map and the founding trouble pay 30 points, once');
  await call(A, 'POST', '/student/upload-map', { map_image: mapPng });
  let me = await call(A, 'GET', '/island/me');
  note(me.founding_points && me.founding_points.points === 30 && me.founding_points.paid === false && me.points === 0, 'with only a map, nothing is paid yet, and the island says what the pair is worth');
  await call(A, 'PUT', '/island/trouble', { body: TROUBLE });
  await call(A, 'POST', '/island/trouble/submit');
  note((await call(A, 'GET', '/island/pulse')).points === 0, 'submitting the founding trouble pays nothing');
  let r = await call(T, 'POST', `/teacher/island/troubles/${idA}/review`, { action: 'approve' });
  me = await call(A, 'GET', '/island/pulse');
  note(r.points_awarded === 30 && me.points === 30 && me.founding_points.paid === true, 'the teacher approves it: 30 points, paid at once');
  let led = await call(T, 'GET', '/teacher/points/' + idA);
  note(led.entries.length === 1 && led.entries[0].category === 'map_and_trouble' && led.entries[0].kind === 'award' && led.entries[0].amount === 30 && /map/.test(led.entries[0].reason), 'the ledger has one row for it');
  r = await call(T, 'POST', `/teacher/island/troubles/${idA}/review`, { action: 'approve' });
  await call(A, 'GET', '/island/me'); await call(A, 'GET', '/island/pulse');
  note(r.already === true && (await balance(A)) === 30, 'approving again, and looking again, pays nothing more');
  await call(A, 'PUT', '/island/trouble', { body: TROUBLE + ' Nobody has seen its face.' });
  await call(A, 'POST', '/island/trouble/submit');
  r = await call(T, 'POST', `/teacher/island/troubles/${idA}/review`, { action: 'approve' });
  note(r.points_awarded === 0 && (await balance(A)) === 30, 'a revised founding trouble, approved again, pays nothing more');

  // The other order: the trouble is approved before any map is uploaded
  const email = `stuP8${Date.now()}@test.local`;
  await call(null, 'POST', '/auth/student/register', { name: `Fresh P8 ${Date.now()}`, email, password: ENV.PASSWORD, class_period: 'Test' });
  const N = await login('student', email), idN = await idOf(N);
  await call(N, 'PUT', '/island/trouble', { body: TROUBLE });
  await call(N, 'POST', '/island/trouble/submit');
  r = await call(T, 'POST', `/teacher/island/troubles/${idN}/review`, { action: 'approve' });
  note(r.points_awarded === 0 && (await balance(N)) === 0 && (await call(N, 'GET', '/island/pulse')).founding_points.paid === false, 'a founding trouble approved before the map is uploaded pays nothing yet');
  await call(N, 'POST', '/student/upload-map', { map_image: mapPng });
  me = await call(N, 'GET', '/island/pulse');
  note(me.points === 30 && me.founding_points.paid === true && (await call(N, 'GET', '/island/pulse')).points === 30 && (await balance(N)) === 30, 'once the map is up, the island\'s next check for news pays the 30, once');

  console.log('== site 1 opens on two quizzes');
  const xq = await poem(X);
  note(xq && xq.tier === 'core' && xq.points === 40 && xq.god === 'apollo' && xq.min_lines === 16 && xq.rubric.length === 4 && xq.rubric.every(p => p.max === 10) && !xq.unlocked, 'a student in period 1st sees the Inkblot Poem: required, up to 40 points, four parts to score, locked');
  let q = await poem(A);
  note(!q.unlocked && q.lock_reason === 'Pass these quizzes to unlock this quest: Nine Muses, Apollo and Artemis.', `before the quizzes: "${q.lock_reason}"`);
  note((await call(A, 'POST', '/island/pins', { quest_id: q.quest_id, x_pct: 50, y_pct: 50 })).status === 403, 'and it cannot be started');
  for (const k of ['nine_muses', 'apollo_and_artemis']) await call(T, 'POST', '/teacher/quizzes/open', { class_period: 'Test', open: true, quiz_key: k });
  await pass(A, 'nine_muses');
  q = await poem(A);
  note(!q.unlocked && q.lock_reason === 'Pass the Apollo and Artemis quiz to unlock this quest.', `after the Nine Muses quiz: "${q.lock_reason}"`);
  await pass(A, 'apollo_and_artemis');
  q = await poem(A);
  me = await call(A, 'GET', '/island/me');
  note(q.unlocked && q.lock_reason === null && me.next_step.key === 'settlement_found', 'with both passed it is open, without the Aphrodite or Hermes quiz (the Next line still puts the affordable settlement first)');
  const { nextStep } = require(ENV.REPO + '/lib/next_step');
  note(nextStep({ has_map: true, quests: me.quests.map(x => ({ title: x.title, tier: x.tier, unlocked: x.unlocked, lock_reason: x.lock_reason, pin_status: x.pin_status })).filter(x => !/^SAMPLE/.test(x.title)) }).text === 'Start "The Inkblot Poem".', 'and with nothing else to do the Next line says: Start "The Inkblot Poem".');
  note((await poem(Bt)).unlocked === false, 'for that student only');
  const godsOf = async t => (await call(t, 'GET', '/island/pulse')).gods_won;
  note(!(await godsOf(A)).includes('apollo'), 'the quiz alone has not won Apollo');

  console.log('== writing and submitting the poem');
  const pin = (await call(A, 'POST', '/island/pins', { quest_id: q.quest_id, x_pct: 30, y_pct: 40 })).pin;
  await call(A, 'PATCH', `/island/pins/${pin.pin_id}`, { title: 'The Thing in the Ink', body: lines(15) });
  await call(A, 'PUT', `/island/pins/${pin.pin_id}/question`, { prompt: 'What woke beneath the ink?', options: ['A giant', 'A goat'], correct_index: 0 });
  r = await call(A, 'POST', `/island/pins/${pin.pin_id}/submit`);
  note(r.status === 400 && /at least 16 lines \(you have 15\)/.test(r.error), `fifteen lines are not enough: "${r.error}"`);
  await call(A, 'PATCH', `/island/pins/${pin.pin_id}`, { body: lines(16) });
  r = await call(A, 'POST', `/island/pins/${pin.pin_id}/submit`);
  note(r.status === 200 && r.pin.status === 'submitted' && r.pin.rubric.total === null && r.pin.rubric.max === 40 && r.pin.rubric.parts.every(p => p.score === null), 'sixteen lines, a title and a question: submitted, not yet scored');

  console.log('== the teacher scores it');
  const queue = await call(T, 'GET', '/teacher/island/queue?period=Test');
  const inQueue = queue.pins.find(p => p.pin_id === pin.pin_id);
  note(inQueue && inQueue.quest_points === 40 && inQueue.rubric.parts.length === 4 && inQueue.rubric.parts[3].label === 'It touches the island\'s founding trouble' && inQueue.side_quest_of === 'apollo' && inQueue.quest_required === true, 'Island Approvals lists it with its four parts, as a required piece that counts for Apollo');
  let d = await call(T, 'GET', '/teacher/dashboard?period=Test');
  const waiting = d.waiting.find(w => w.kind === 'piece' && w.id === pin.pin_id);
  note(waiting && waiting.points === 40 && waiting.required === true && waiting.rubric.length === 4 && waiting.rubric[0].max === 10, 'the dashboard\'s "Waiting on you" has it too, with the parts to score');
  const review = (id, b, t) => call(t || T, 'POST', `/teacher/island/pins/${id}/review`, b);
  const before = await balance(A);
  const refused = [await review(pin.pin_id, { action: 'approve' }), await review(pin.pin_id, { action: 'approve', scores: [9, 8, 7] }), await review(pin.pin_id, { action: 'approve', scores: [9, 8, 7, 11] }), await review(pin.pin_id, { action: 'approve', scores: [9, 8, 7.5, 6] })];
  note(refused.every(x => x.status === 400 && x.needs_scores === true) && (await call(T, 'GET', `/island/pins/${pin.pin_id}`)).pin.status === 'submitted' && (await balance(A)) === before, 'approving with no scores, three scores, a score over 10 or a fraction is refused: nothing is published or paid');
  note((await review(pin.pin_id, { action: 'approve', scores: [9, 8, 7, 6] }, A)).status === 403, 'a student cannot score a piece');
  r = await review(pin.pin_id, { action: 'approve', scores: [9, 8, 7, 6], note: 'Strong imagery.' });
  note(r.status === 200 && r.points_awarded === 30 && r.pin.status === 'published' && r.pin.points_awarded === 30 && r.pin.rubric.total === 30 && r.pin.rubric.parts.map(p => p.score).join() === '9,8,7,6' && (await balance(A)) === before + 30,
    'scores of 9, 8, 7 and 6: published, and the student is paid 30 of 40');
  led = await call(T, 'GET', '/teacher/points/' + idA);
  note(led.entries[0].category === 'island_quest' && led.entries[0].amount === 30 && /The Inkblot Poem \(9 \+ 8 \+ 7 \+ 6\)/.test(led.entries[0].reason), `the ledger keeps the four scores: "${led.entries[0].reason}"`);
  r = await review(pin.pin_id, { action: 'approve', scores: [10, 10, 10, 10] });
  note(r.already === true && (await balance(A)) === before + 30 && (await call(A, 'GET', `/island/pins/${pin.pin_id}`)).pin.rubric.total === 30, 'approving again with higher scores changes nothing');
  const own = (await call(A, 'GET', `/island/pins/${pin.pin_id}`)).pin, mate = (await call(Bt, 'GET', `/island/pins/${pin.pin_id}`)).pin;
  note(own.rubric.total === 30 && own.teacher_note === 'Strong imagery.' && mate && mate.title === 'The Thing in the Ink' && mate.rubric === undefined && mate.points_awarded === undefined, 'the author sees the scores; a crewmate reads the poem and sees no scores');
  const won = await godsOf(A);
  note(won.includes('apollo') && !won.includes('artemis'), 'with the quiz and the approved poem, A has won Apollo (and not Artemis)');
  d = await call(T, 'GET', '/teacher/dashboard?period=Test');
  const row = d.students.find(s => s.student_id === idA);
  note(row.points === 30 + 10 + 10 + 30 && row.pieces.published === 1 && !d.waiting.some(w => w.kind === 'piece'), 'the tracker shows 80 points: 30 for the map and founding trouble, two quizzes, and 30 for the poem');

  console.log('== a poem scored at zero; a flat-points quest');
  await pass(Bt, 'nine_muses'); await pass(Bt, 'apollo_and_artemis');
  const qb = await poem(Bt);
  const pinB = (await call(Bt, 'POST', '/island/pins', { quest_id: qb.quest_id, x_pct: 10, y_pct: 10 })).pin;
  await call(Bt, 'PATCH', `/island/pins/${pinB.pin_id}`, { title: 'Blot', body: lines(16) });
  await call(Bt, 'PUT', `/island/pins/${pinB.pin_id}/question`, { prompt: 'What is it?', options: ['Ink', 'Milk'], correct_index: 0 });
  await call(Bt, 'POST', `/island/pins/${pinB.pin_id}/submit`);
  const bBefore = await balance(Bt);
  r = await review(pinB.pin_id, { action: 'return', note: 'Add your stanzas.' });
  note(r.status === 200 && r.pin.status === 'returned' && r.pin.rubric.total === null, 'returning a rubric piece needs no scores');
  await call(Bt, 'POST', `/island/pins/${pinB.pin_id}/submit`);
  r = await review(pinB.pin_id, { action: 'approve', scores: [0, 0, 0, 0] });
  note(r.status === 200 && r.points_awarded === 0 && r.pin.status === 'published' && r.pin.rubric.total === 0 && (await balance(Bt)) === bBefore, 'four zeros: published, scored 0, nothing paid');
  note((await review(pinB.pin_id, { action: 'approve', scores: [10, 10, 10, 10] })).already === true && (await balance(Bt)) === bBefore, 'and it cannot be scored again by approving again');
  await call(T, 'POST', '/teacher/quizzes/open', { class_period: 'Test', open: true, quiz_key: 'zeus' });
  await pass(A, 'zeus');
  const zq = (await call(A, 'GET', '/island/me')).quests.find(x => x.god === 'zeus');
  const pinZ = (await call(A, 'POST', '/island/pins', { quest_id: zq.quest_id, x_pct: 60, y_pct: 60 })).pin;
  await call(A, 'PATCH', `/island/pins/${pinZ.pin_id}`, { title: 'Three Zeus Stories', body: 'Zeus did three more things worth judging here.' });
  await call(A, 'PUT', `/island/pins/${pinZ.pin_id}/question`, { prompt: 'Who is it about?', options: ['A god', 'A goat'], correct_index: 0 });
  await call(A, 'POST', `/island/pins/${pinZ.pin_id}/submit`);
  r = await review(pinZ.pin_id, { action: 'approve' });
  note(zq.rubric === null && r.status === 200 && r.points_awarded === 15 && r.pin.rubric === null, 'a side quest with flat points is approved without scores and still pays its 15');

  console.log('== speed and the reset');
  const began = Date.now(); for (let i = 0; i < 20; i++) await call(A, 'GET', '/island/pulse'); const ms = (Date.now() - began) / 20;
  note(ms < 60, `the island's check for news still answers in about ${Math.round(ms)} ms`);
  const rs = await call(T, 'POST', '/teacher/island/reset-test', { confirm_period: 'Test' });
  me = await call(A, 'GET', '/island/me');
  note(rs.reset && me.points === 0 && me.founding_points.paid === false && me.pins.length === 0, 'the Test Period reset clears the points and the pieces; the 30 can be earned again');

  console.log(`\nPROBLEMS (${problems.length})`); problems.forEach(x => console.log('  - ' + x));
  process.exit(problems.length ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(1); });
