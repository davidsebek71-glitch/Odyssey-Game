// Teacher dashboard home, API test.
//   GET /api/teacher/dashboard: what is waiting on the teacher (pieces, founding troubles,
//   locked quizzes) and the class tracker (map, trouble, quizzes by week, gods, pieces,
//   points, town steps). POST /api/teacher/points/adjust: the Toolbox's points adjuster.
const ENV = require('../lib/env');
const fs = require('fs');
const { loadQuizContent } = require(ENV.REPO + '/routes/quizzes');
const B = ENV.API;
const call = async (t, m, p, b) => { const r = await fetch(B + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, body: b ? JSON.stringify(b) : undefined });
  let j = {}; try { j = await r.json(); } catch {} return { status: r.status, ...j }; };
const login = async (k, e) => (await call(null, 'POST', `/auth/${k}/login`, { email: e, password: ENV.PASSWORD })).token;
const problems = []; const note = (ok, msg) => { console.log((ok ? '  ✓ ' : '  ✗ ') + msg); if (!ok) problems.push(msg); };
const words = n => Array.from({ length: n }, (_, i) => 'word' + i).join(' ');
const key = {}; loadQuizContent(ENV.REPO + '/content/quizzes.json').quizzes.forEach(q => q.questions.forEach(x => { key[x.id] = x; }));
// Take a quiz: every question right, or every question wrong
const take = async (tok, quizKey, right) => {
  const s = await call(tok, 'POST', `/quizzes/${quizKey}/start`);
  if (!s.attempt) return s;
  const answers = {}; s.attempt.questions.forEach(q => { const k = key[q.id]; answers[q.id] = right ? k.correct_idx.slice() : [k.options.findIndex((_, i) => !k.correct_idx.includes(i))]; });
  return call(tok, 'POST', `/quizzes/attempts/${s.attempt.attempt_id}/submit`, { answers });
};

(async () => {
  const T = await login('teacher', 'teacher@test.local');
  const [A, Bt, X] = await Promise.all(['A', 'B', 'X'].map(l => login('student', `stu${l}@test.local`)));
  await call(T, 'POST', '/teacher/island/reset-test', { confirm_period: 'Test' });
  await call(T, 'POST', '/teacher/home', { class_period: 'Test', island_home: true });
  const idA = (await call(A, 'GET', '/island/me')).student.student_id, idB = (await call(Bt, 'GET', '/island/me')).student.student_id, idX = (await call(X, 'GET', '/island/me')).student.student_id;
  const dash = p => call(T, 'GET', '/teacher/dashboard' + (p ? '?period=' + p : ''));
  const rowOf = (d, id) => d.students.find(s => s.student_id === id);

  console.log('== an empty class');
  note((await call(A, 'GET', '/teacher/dashboard')).status === 403 && (await call(null, 'GET', '/teacher/dashboard')).status >= 401, 'the dashboard is for the teacher only');
  let d = await dash('Test');
  note(d.status === 200 && d.period === 'Test' && d.periods.includes('Test') && d.periods.includes('1st') && d.students.length >= 9 && d.students.every(s => s.class_period === 'Test'), `Test period: ${d.students.length} students, and the list of periods`);
  note(d.weeks.map(w => w.week + ':' + w.total).join() === '1:4,2:4,3:3' && d.quiz_total === 11 && d.god_total === 13, 'the tracker counts the 11 required quizzes by week (4, 4, 3) and 13 gods; the optional Hades and Ares quizzes are left out');
  note(d.waiting.length === 0 && d.counts.pieces === 0 && d.counts.troubles === 0 && d.counts.locked === 0 && d.counts.longest_minutes === 0, 'nothing is waiting');
  let a = rowOf(d, idA);
  // (a map survives the Test Period reset, so A may already have one from an earlier test file)
  note(a.trouble === null && a.quizzes.join() === '0,0,0' && a.gods_won === 0 && a.points === 0 && a.pieces.published === 0 && a.town.done === (a.has_map ? 1 : 0) && a.town.total === 5 && !a.town.ready && !a.town.is_town && a.settlement === null && a.to_spend === 0 && a.town.steps[0].label === 'Settlement founded', 'student A starts with no work done: five town steps (the settlement first), none met but the map if there is one');
  const all = await dash();
  note(all.period === null && all.students.some(s => s.class_period === '1st') && all.students.length > d.students.length && rowOf(all, idX).class_period === '1st', 'with no period chosen every period is listed');

  console.log('== a map, a founding trouble, a quiz');
  const mapPng = fs.readFileSync(ENV.REPO + '/public/images/classical/Psyche/palace_bg.png').toString('base64');
  await call(A, 'POST', '/student/upload-map', { map_image: 'data:image/png;base64,' + mapPng });
  await call(A, 'PUT', '/island/trouble', { body: 'A sleeping giant under the mountain steals every boat that leaves my harbor at night.' });
  const sub = await call(A, 'POST', '/island/trouble/submit');
  d = await dash('Test'); a = rowOf(d, idA);
  note(sub.status === 200 && a.has_map && a.trouble === 'submitted' && d.counts.troubles === 1 && d.waiting.length === 1 && d.waiting[0].kind === 'trouble' && d.waiting[0].id === idA && /sleeping giant/.test(d.waiting[0].text) && d.waiting[0].minutes === 0,
    'A uploads a map and submits a founding trouble: it is waiting on the teacher, with its words, at 0 minutes');
  await call(T, 'POST', `/teacher/island/troubles/${idA}/review`, { action: 'approve' });
  await call(T, 'POST', '/teacher/quizzes/open', { class_period: 'Test', open: true, week: 1 });
  const pz = await take(A, 'zeus', true);
  d = await dash('Test'); a = rowOf(d, idA);
  note(pz.result.passed && d.waiting.length === 0 && a.trouble === 'approved' && a.quizzes.join() === '1,0,0' && a.quiz_passed === 1 && a.points === 40 && a.town.done === 2 && a.town.steps.filter(s => s.done).map(s => s.label).join('|') === 'Map uploaded|Founding trouble approved',
    'after the approval and the Zeus quiz: trouble approved, 1 of 4 in week 1, 40 points (30 for the map and founding trouble, 10 for the quiz), 2 of 5 town steps');

  console.log('== a piece to approve and a locked quiz');
  const zq = (await call(A, 'GET', '/island/me')).quests.find(q => q.god === 'zeus');
  const pin = (await call(A, 'POST', '/island/pins', { quest_id: zq.quest_id, x_pct: 30, y_pct: 40 })).pin;
  await call(A, 'PATCH', `/island/pins/${pin.pin_id}`, { title: 'Three Zeus Stories', body: words(30) });
  await call(A, 'PUT', `/island/pins/${pin.pin_id}/question`, { prompt: 'Who is it about?', options: ['A god', 'A goat'], correct_index: 0 });
  await call(A, 'PATCH', `/island/pins/${pin.pin_id}`, { relic_name: 'The Test Relic', relic_line: 'A thing left behind for readers.' });   // P9: every real quest piece leaves a relic
  await call(A, 'POST', `/island/pins/${pin.pin_id}/submit`);
  await call(T, 'POST', '/teacher/quizzes/settings', { class_period: 'Test', cooldown_minutes: 0 });
  const f1 = await take(Bt, 'hera', false), f2 = await take(Bt, 'hera', false);
  d = await dash('Test'); a = rowOf(d, idA);
  const piece = d.waiting.find(w => w.kind === 'piece'), lock = d.waiting.find(w => w.kind === 'quiz');
  note(piece && piece.id === pin.pin_id && piece.student_id === idA && piece.title === 'Three Zeus Stories' && piece.quest_title === 'Zeus: Three More Stories' && piece.points === 15 && piece.side_quest_of === 'zeus' && /word0 word1/.test(piece.text) && a.pieces.waiting === 1,
    "A's Zeus side quest is waiting, with its title, points and words");
  note(f1.result && !f1.result.passed && f2.result && !f2.result.passed && lock && lock.student_id === idB && lock.id === 'hera' && lock.title === 'Hera quiz locked' && lock.attempts === 2 && d.counts.locked === 1 && rowOf(d, idB).quiz_locked === 1,
    'B fails the Hera quiz twice: the lock is waiting on the teacher');
  note(d.counts.pieces === 1 && d.waiting.length === 2, 'two things are waiting: one piece and one locked quiz');
  const onlyFirst = await dash('1st');
  note(onlyFirst.waiting.length === 0 && onlyFirst.students.every(s => s.class_period === '1st'), 'another period sees none of it');
  await call(T, 'POST', `/teacher/island/pins/${pin.pin_id}/review`, { action: 'approve' });
  await call(T, 'POST', '/teacher/quizzes/clear', { student_id: idB, quiz_key: 'hera' });
  d = await dash('Test'); a = rowOf(d, idA);
  note(d.waiting.length === 0 && a.pieces.published === 1 && a.pieces.waiting === 0 && a.points === 55 && a.gods_won === 1 && rowOf(d, idB).quiz_locked === 0, 'approved and unlocked: nothing waits; A has 1 piece published, 55 points and Zeus (quiz + side quest)');

  console.log('== the points adjuster');
  const adj = b => call(T, 'POST', '/teacher/points/adjust', b);
  note((await call(A, 'POST', '/teacher/points/adjust', { student_id: idA, amount: 5, reason: 'self help' })).status === 403 && (await adj({ student_id: 999999, amount: 5, reason: 'nobody' })).status === 404 &&
    (await adj({ student_id: idA, amount: 0, reason: 'nothing' })).status === 400 && (await adj({ student_id: idA, amount: 2.5, reason: 'half' })).status === 400 && (await adj({ student_id: idA, amount: 501, reason: 'too many' })).status === 400 &&
    (await adj({ student_id: idA, amount: 5 })).status === 400, 'a student, an unknown student, zero, a fraction, more than 500 and a missing reason are all refused');
  const up = await adj({ student_id: idA, amount: 7, reason: 'Late work accepted' });
  note(up.status === 200 && up.changed === 7 && up.balance === 62 && rowOf(await dash('Test'), idA).points === 62, 'adding 7 points: balance 62, and the tracker shows it');
  const down = await adj({ student_id: idA, amount: -12, reason: 'Entered twice by mistake' });
  const over = await adj({ student_id: idB, amount: -50, reason: 'Nothing to take' });
  note(down.changed === -12 && down.balance === 50 && over.status === 200 && over.changed === 0 && over.balance === 0, 'removing 12 leaves 50; removing from an empty balance changes nothing and never goes below zero');
  const led = await call(T, 'GET', '/teacher/points/' + idA);
  note(led.entries[0].category === 'teacher_adjust' && led.entries[0].reason === 'Entered twice by mistake' && led.entries[0].amount === -12 && led.entries[1].reason === 'Late work accepted' && (await call(A, 'GET', '/points/me')).balance === 50,
    'both adjustments are in the ledger with their reasons, and the student sees the new balance');

  console.log('== town steps');
  d = await dash('Test'); a = rowOf(d, idA);
  note(d.town_rule.need_quizzes === 9 && d.town_rule.need_gods === 6 && d.town_rule.price === null && d.town_rule.how === 'automatic' && a.town.total === 5 && a.town.steps.some(s => /9 of 11 reading quizzes passed \(has 1\)/.test(s.label)) && a.town.steps.some(s => /6 gods won \(has 1\)/.test(s.label)),
    'the town rule is 9 of 11 quizzes and 6 gods, automatic, with no price; A is at 2 of 5');

  console.log('== speed');
  const t0 = Date.now(); for (let i = 0; i < 10; i++) await dash(); const ms = (Date.now() - t0) / 10;
  note(ms < 150, `the whole-school dashboard answers in about ${Math.round(ms)} ms`);

  await call(T, 'POST', '/teacher/island/reset-test', { confirm_period: 'Test' });
  console.log(`\nPROBLEMS (${problems.length})`); problems.forEach(p => console.log('  - ' + p));
  process.exit(problems.length ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(1); });
