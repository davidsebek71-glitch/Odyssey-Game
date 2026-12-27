// Launch set P5 API test: reading quizzes.
//   The teacher opens a quiz for a period. A student passes with 80% on one attempt;
//   the grade is the average of every attempt and is paid once, at the pass.
//   A first failed attempt in a day means a cool-down, a second means a lock until
//   the next school day or the teacher's clear. Passing every quiz in a reading
//   cluster unlocks the quest that waits on it.
const ENV = require('../lib/env');
const rules = require(ENV.REPO + '/lib/quiz_rules');
const { nextStep } = require(ENV.REPO + '/lib/next_step');
const { loadQuizContent } = require(ENV.REPO + '/routes/quizzes');
const B = ENV.API;
const call = async (t, m, p, b) => { const r = await fetch(B + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, body: b ? JSON.stringify(b) : undefined });
  let j = {}; try { j = await r.json(); } catch {} return { status: r.status, ...j }; };
const login = async (k, e) => (await call(null, 'POST', `/auth/${k}/login`, { email: e, password: ENV.PASSWORD })).token;
const problems = []; const note = (ok, msg) => { console.log((ok ? '  ✓ ' : '  ✗ ') + msg); if (!ok) problems.push(msg); };

const content = loadQuizContent(ENV.REPO + '/content/quizzes.json');
const key = {}; content.quizzes.forEach(q => q.questions.forEach(x => { key[x.id] = x; }));
// Answers for an attempt with exactly `right` questions correct (the first ones shown) and the rest wrong
function answersFor(attempt, right) {
  const out = {};
  attempt.questions.forEach((q, n) => {
    const k = key[q.id];
    if (n < right) out[q.id] = k.correct_idx.slice();
    else if (k.kind === 'many') out[q.id] = k.correct_idx.slice(0, k.correct_idx.length - 1);      // all but one of the right choices: no point
    else out[q.id] = [k.options.findIndex((_, i) => !k.correct_idx.includes(i))];
  });
  return out;
}
const take = async (tok, quizKey, right) => {
  const s = await call(tok, 'POST', `/quizzes/${quizKey}/start`);
  if (!s.attempt) return s;
  return call(tok, 'POST', `/quizzes/attempts/${s.attempt.attempt_id}/submit`, { answers: answersFor(s.attempt, right) });
};
const mine = async (tok, quizKey) => (await call(tok, 'GET', '/quizzes')).quizzes.find(q => q.key === quizKey);

(async () => {
  const T = await login('teacher', 'teacher@test.local');
  const [A, Bt, C, D, E, X] = await Promise.all(['A', 'B', 'C', 'D', 'E', 'X'].map(l => login('student', `stu${l}@test.local`)));
  const rs = await call(T, 'POST', '/teacher/island/reset-test', { confirm_period: 'Test' });
  note(rs.reset && 'quiz_attempts' in rs.cleared, 'the Test Period reset clears quiz attempts');
  const idA = (await call(A, 'GET', '/island/me')).student.student_id, idD = (await call(D, 'GET', '/island/me')).student.student_id;

  console.log('== the quiz file');
  note(content.quizzes.length === 13 && content.quizzes.reduce((n, q) => n + q.questions.length, 0) === 75, `13 quizzes and 75 questions are offered (${content.quizzes.length}, ${content.quizzes.reduce((n, q) => n + q.questions.length, 0)})`);
  note(content.byKey.hades.extra === true && content.byKey.hades.week === null && content.byKey.ares.extra === true && content.byKey.ares.week === null && content.quizzes.filter(q => q.extra).length === 2 && !content.clusters.some(c => c.quizzes.includes('ares')) && content.byKey.ares.questions.every(q => /\(Look back: Story \d, paragraphs? [\d and]+\)$/.test(q.text)) && !content.clusters.some(c => c.quizzes.includes('hades')) && !content.byKey.demeter.extra,
    'Hades and Ares are offered as extra reading: in no week and no reading cluster, and every Ares question says where to look back. Demeter is a week 3 quiz');
  note(content.quizzes.every(q => q.questions.length === (['prometheus', 'nine_muses'].includes(q.key) ? 10 : 5)), 'every quiz has 5 questions, except Prometheus and the Nine Muses with 10');
  note(Object.values(key).filter(x => x.kind === 'many').length === 8 && Object.values(key).every(x => x.correct_idx.length >= 1 && !x.correct_idx.includes(-1)), 'every answer key matches its choices (8 questions have several right answers)');
  note(JSON.stringify(content.clusters.map(c => c.quizzes.length)) === '[4,4,3]' && content.settings.points === 10 && content.settings.pass_percent === 80 && content.settings.cooldown_minutes === 15,
    'three reading clusters (4, 4 and 3 quizzes); 10 points, 80% to pass, 15-minute cool-down');

  console.log('== rules (pure functions)');
  const many = { id: 'm', correct_idx: [1, 2, 5] }, one = { id: 'o', correct_idx: [0] };
  note(rules.isCorrect(many, [5, 1, 2]) && !rules.isCorrect(many, [1, 2]) && !rules.isCorrect(many, [1, 2, 5, 0]) && !rules.isCorrect(many, []), 'several right answers: the point needs every right choice and no wrong one');
  note(rules.isCorrect(one, [0]) && !rules.isCorrect(one, [1]) && !rules.isCorrect(one, undefined), 'one right answer');
  note(rules.passes(4, 5, 80) && !rules.passes(3, 5, 80) && rules.passes(8, 10, 80) && !rules.passes(7, 10, 80), 'passing is 4 of 5 or 8 of 10');
  const att = (correct, total, at) => ({ correct, total, passed: rules.passes(correct, total, 80), finished_at: at || '2027-01-12T15:00:00.000Z' });
  note(rules.averagePercent([att(1, 10), att(8, 10)]) === 45 && rules.pointsFor([att(1, 10), att(8, 10)], 10) === 5, "David's example: 10% then 80% is a grade of 45%, paid as 5 points (halves round up)");
  note(rules.pointsFor([att(5, 5)], 10) === 10 && rules.pointsFor([att(4, 5)], 10) === 8 && rules.pointsFor([att(2, 5), att(3, 5), att(4, 5)], 10) === 6 && rules.pointsFor([att(0, 5), att(0, 5), att(4, 5)], 10) === 3, 'points: 100% → 10, 80% → 8, average 60% → 6, average 26.7% → 3');
  note(rules.averagePercent([]) === null && rules.pointsFor([], 10) === 0, 'no attempts: no grade and no points');
  const cfg = { cooldownMinutes: 15, timeZone: 'America/Chicago' };
  const f1 = att(2, 5, '2027-01-12T15:00:00.000Z'), f2 = att(3, 5, '2027-01-12T15:20:00.000Z');     // 9:00 and 9:20 am Central
  note(rules.lockState([], null, '2027-01-12T15:00:00Z', cfg).state === 'ready', 'no attempts → ready');
  const cd = rules.lockState([f1], null, '2027-01-12T15:05:00Z', cfg);
  note(cd.state === 'cooldown' && cd.retry_at === '2027-01-12T15:15:00.000Z', 'one failed attempt → a cool-down that ends 15 minutes later');
  note(rules.lockState([f1], null, '2027-01-12T15:15:00Z', cfg).state === 'ready', 'when the cool-down is over the student may try again');
  note(rules.lockState([f1], null, '2027-01-12T15:05:00Z', { ...cfg, cooldownMinutes: 0 }).state === 'ready', 'a cool-down of 0 minutes means no wait');
  note(rules.lockState([f1, f2], null, '2027-01-12T21:00:00Z', cfg).state === 'locked', 'a second failed attempt the same day → locked');
  note(rules.lockState([f1, f2], null, '2027-01-13T14:00:00Z', cfg).state === 'ready', 'the next day the lock is gone');
  note(rules.lockState([f1, f2], '2027-01-12T15:30:00Z', '2027-01-12T15:31:00Z', cfg).state === 'ready', "the teacher's clear unlocks it the same day");
  note(rules.lockState([f1, f2, att(1, 5, '2027-01-12T15:40:00Z')], '2027-01-12T15:30:00Z', '2027-01-12T15:41:00Z', cfg).state === 'cooldown', 'after a clear the count starts again: the next failed attempt is a cool-down');
  // 5:30 pm and 7:00 pm Central on January 12 are January 12 and 13 in UTC: still one school day
  const eve = [att(2, 5, '2027-01-12T23:30:00.000Z'), att(2, 5, '2027-01-13T01:00:00.000Z')];
  note(rules.lockState(eve, null, '2027-01-13T02:00:00Z', cfg).state === 'locked' && rules.lockState(eve, null, '2027-01-13T14:00:00Z', cfg).state === 'ready', 'the school day follows Central time, not the server clock');
  note(rules.lockState([f1, f2, att(4, 5, '2027-01-13T15:00:00Z')], null, '2027-01-13T15:01:00Z', cfg).state === 'passed', 'a pass ends it');
  const st = { has_map: true, crew: { has_crew: true }, trouble: { status: 'approved', has_approved: true }, quests: [{ title: 'One', unlocked: true, pin_status: 'draft' }] };
  note(nextStep({ ...st, quiz: { ready_count: 1, ready_title: 'Zeus' } }).key === 'quiz_ready' && /Take the Zeus quiz/.test(nextStep({ ...st, quiz: { ready_count: 1, ready_title: 'Zeus' } }).text), 'next step: take the open quiz');
  note(/2 quizzes/.test(nextStep({ ...st, quiz: { ready_count: 2, ready_title: 'Hera' } }).text) && nextStep({ ...st, quiz: { ready_count: 0, ready_title: null } }).key === 'finish_draft', 'two open quizzes are counted; none open → on to the writing');
  note(nextStep({ ...st, quests: [{ title: 'One', unlocked: true, pin_status: 'returned' }], quiz: { ready_count: 1, ready_title: 'Zeus' } }).key === 'revise', 'returned work still comes first');

  console.log('== closed until the teacher opens it');
  const list0 = await call(A, 'GET', '/quizzes');
  note(list0.status === 200 && list0.quizzes.length === 13 && list0.quizzes.every(q => q.state === 'closed' && q.points === 10) && list0.pass_percent === 80, 'a student sees 13 quizzes, all closed, each worth 10 points');
  note(!/correct/.test(JSON.stringify(list0)), 'the list carries no answer key');
  note((await call(A, 'POST', '/quizzes/zeus/start')).status === 403, 'a closed quiz cannot be started');
  note((await call(A, 'POST', '/quizzes/nope/start')).status === 404 && (await call(A, 'POST', '/quizzes/hades/start')).status === 403, 'an unknown quiz → not found; Hades is closed until the teacher opens it');
  note((await call(T, 'GET', '/quizzes')).status === 403 && (await call(null, 'GET', '/quizzes')).status === 401, 'the student list is for a logged-in student');
  note((await call(A, 'GET', '/teacher/quizzes?period=Test')).status === 403 && (await call(A, 'POST', '/teacher/quizzes/open', { class_period: 'Test', quiz_key: 'zeus', open: true })).status === 403
    && (await call(A, 'POST', '/teacher/quizzes/clear', { student_id: idA, quiz_key: 'zeus' })).status === 403 && (await call(A, 'POST', '/teacher/quizzes/settings', { class_period: 'Test', cooldown_minutes: 0 })).status === 403
    && (await call(A, 'GET', `/teacher/quizzes/attempts?student_id=${idA}&quiz_key=zeus`)).status === 403, 'students cannot use the teacher endpoints');
  note((await call(T, 'POST', '/teacher/quizzes/open', { class_period: 'Test', quiz_key: 'zeus' })).status === 400 && (await call(T, 'POST', '/teacher/quizzes/open', { class_period: 'Test', quiz_key: 'nope', open: true })).status === 404
    && (await call(T, 'POST', '/teacher/quizzes/open', { class_period: '9th', quiz_key: 'zeus', open: true })).status === 404, 'opening needs true or false, a real quiz and a real period');
  const op = await call(T, 'POST', '/teacher/quizzes/open', { class_period: 'Test', quiz_key: 'zeus', open: true });
  note(op.status === 200 && op.quiz_keys.length === 1 && (await mine(A, 'zeus')).state === 'ready' && (await mine(A, 'hera')).state === 'closed', 'the teacher opens Zeus for Test Period: Zeus is ready, Hera still closed');
  note((await mine(X, 'zeus')).state === 'closed', 'another period is not affected');
  const pulse = await call(A, 'GET', '/island/pulse');
  note(pulse.quiz && pulse.quiz.ready_count === 1 && pulse.quiz.ready_title === 'Zeus', 'the island news check says one quiz is ready');

  console.log('== taking a quiz');
  const s1 = await call(A, 'POST', '/quizzes/zeus/start');
  note(s1.status === 200 && s1.attempt.questions.length === 5 && s1.resumed === false && !/correct/.test(JSON.stringify(s1)), 'starting gives 5 questions and no answer key');
  const full = s1.attempt.questions.every(q => q.options.length === key[q.id].options.length && q.options.every(o => key[q.id].options[o.i] === o.text));
  note(full, 'every question comes with all of its choices');
  const s1b = await call(A, 'POST', '/quizzes/zeus/start');
  note(s1b.resumed === true && JSON.stringify(s1b.attempt) === JSON.stringify(s1.attempt) && (await mine(A, 'zeus')).state === 'in_progress', 'leaving and coming back returns the same attempt, in the same order');
  const sub = id => `/quizzes/attempts/${id}/submit`;
  note((await call(A, 'POST', sub(s1.attempt.attempt_id), { answers: {} })).status === 400, 'every question must be answered');
  const oneQ = s1.attempt.questions.find(q => q.kind === 'one');
  note((await call(A, 'POST', sub(s1.attempt.attempt_id), { answers: { ...answersFor(s1.attempt, 5), [oneQ.id]: [0, 1] } })).status === 400, 'two answers to a one-answer question are refused');
  note((await call(Bt, 'POST', sub(s1.attempt.attempt_id), { answers: answersFor(s1.attempt, 5) })).status === 404 && (await call(A, 'POST', sub(999999), { answers: {} })).status === 404, "another student's attempt cannot be handed in");
  const r1 = await call(A, 'POST', sub(s1.attempt.attempt_id), { answers: answersFor(s1.attempt, 2) });
  note(r1.status === 200 && r1.result.correct === 2 && r1.result.total === 5 && r1.result.percent === 40 && r1.result.passed === false && r1.result.points_awarded === 0, 'first attempt: 2 of 5 is 40%, not passed, no points');
  note(r1.result.missed.length === 3 && r1.result.missed.every(m => m.text) && !/correct_idx|"correct":\[/.test(JSON.stringify(r1)), 'the student is told which 3 questions were missed, not the answers');
  note(r1.quiz.state === 'cooldown' && Math.abs(new Date(r1.quiz.retry_at) - Date.now() - 15 * 60000) < 30000, 'then a 15-minute cool-down');
  note((await call(A, 'POST', sub(s1.attempt.attempt_id), { answers: answersFor(s1.attempt, 5) })).status === 409, 'an attempt cannot be handed in twice');
  const blocked = await call(A, 'POST', '/quizzes/zeus/start');
  note(blocked.status === 423 && /reread/.test(blocked.error), `during the cool-down: "${blocked.error}"`);

  console.log('== cool-down setting, lock and clear');
  note((await call(T, 'POST', '/teacher/quizzes/settings', { class_period: 'Test', cooldown_minutes: -1 })).status === 400 && (await call(T, 'POST', '/teacher/quizzes/settings', { class_period: 'Test', cooldown_minutes: 999 })).status === 400
    && (await call(T, 'POST', '/teacher/quizzes/settings', { class_period: 'Test', cooldown_minutes: 2.5 })).status === 400, 'the cool-down is a whole number of minutes from 0 to 240');
  note((await call(T, 'POST', '/teacher/quizzes/settings', { class_period: 'Test', cooldown_minutes: 0 })).cooldown_minutes === 0 && (await mine(A, 'zeus')).state === 'ready', 'the teacher sets the cool-down to 0: the student may try again');
  const r2 = await take(A, 'zeus', 3);
  note(r2.result.percent === 60 && r2.result.passed === false && r2.quiz.state === 'locked' && r2.quiz.average_percent === 50, 'second attempt: 60%, still not passed → locked; grade so far 50%');
  const lockedTry = await call(A, 'POST', '/quizzes/zeus/start');
  note(lockedTry.status === 423 && /next school day/.test(lockedTry.error), `locked: "${lockedTry.error}"`);
  const tbl = await call(T, 'GET', '/teacher/quizzes?period=Test');
  const rowA = tbl.students.find(s => s.student_id === idA);
  note(tbl.status === 200 && tbl.cooldown_minutes === 0 && tbl.quizzes.find(q => q.key === 'zeus').open === true && tbl.quizzes.find(q => q.key === 'hera').open === false, 'the teacher table shows what is open and the cool-down');
  note(rowA && rowA.results.zeus.state === 'locked' && rowA.results.zeus.attempts === 2 && JSON.stringify(rowA.results.zeus.scores) === '[40,60]' && rowA.results.zeus.average_percent === 50 && rowA.quiz_points === 0 && rowA.crew_name === 'Test Argonauts',
    'student A: locked, attempts 40% and 60%, running average 50%, no points yet');
  note((await call(T, 'GET', '/teacher/quizzes')).status === 400 && (await call(T, 'GET', '/teacher/quizzes?period=1st')).students.every(s => s.name === 'Student X'), 'the table is per period');
  note((await call(T, 'POST', '/teacher/quizzes/clear', { student_id: 999999, quiz_key: 'zeus' })).status === 404, 'clearing an unknown student → not found');
  const clr = await call(T, 'POST', '/teacher/quizzes/clear', { student_id: idA, quiz_key: 'zeus' });
  note(clr.cleared === true && clr.quiz.state === 'ready' && (await mine(A, 'zeus')).state === 'ready', 'the teacher clears the lock');

  console.log('== passing: the grade is the average, paid once');
  const before = (await call(A, 'GET', '/points/me')).balance;
  const r3 = await take(A, 'zeus', 4);
  note(r3.result.percent === 80 && r3.result.passed === true && r3.quiz.state === 'passed' && r3.quiz.average_percent === 60, 'third attempt: 80% passes; the grade is the average, 60%');
  note(r3.result.points_awarded === 6 && r3.quiz.points_earned === 6 && r3.result.balance === before + 6, 'paid 6 of 10 points');
  const led = await call(A, 'GET', '/points/me');
  note(led.balance === before + 6 && led.entries[0].category === 'quiz' && /Zeus quiz: average 60% over 3 attempts/.test(led.entries[0].reason), `the ledger says why: "${led.entries[0].reason}"`);
  const again = await call(A, 'POST', '/quizzes/zeus/start');
  note(again.status === 409 && (await call(A, 'GET', '/points/me')).balance === before + 6, 'a passed quiz is closed: no retake to raise the grade');
  const det = await call(T, 'GET', `/teacher/quizzes/attempts?student_id=${idA}&quiz_key=zeus`);
  note(det.attempts.length === 3 && det.attempts[0].missed.length === 3 && det.attempts[0].missed.every(m => m.text && Array.isArray(m.chose) && m.chose.length) && det.attempts[2].passed === true, 'the teacher can see each attempt and what the student chose on the questions missed');
  const b1 = await take(Bt, 'zeus', 5);
  note(b1.result.passed && b1.result.points_awarded === 10 && b1.quiz.attempts === 1, 'student B passes first time with 100%: 10 points');
  note((await call(A, 'GET', '/points/me')).balance === before + 6, "and student A's points are untouched");

  console.log("== David's examples on a 10-question quiz");
  await call(T, 'POST', '/teacher/quizzes/open', { class_period: 'Test', quiz_key: 'prometheus', open: true });
  note((await call(C, 'POST', '/quizzes/prometheus/start')).attempt.questions.length === 10, 'Prometheus has 10 questions');
  const c1 = await take(C, 'prometheus', 1), c2 = await take(C, 'prometheus', 8);
  note(c1.result.percent === 10 && c2.result.percent === 80 && c2.result.passed && c2.quiz.average_percent === 45 && c2.result.points_awarded === 5, '10% then 80%: passed, grade 45%, paid 5 points');
  const d1 = await take(D, 'prometheus', 3), d2 = await take(D, 'prometheus', 7);
  note(d1.result.percent === 30 && d2.result.percent === 70 && !d2.result.passed && d2.quiz.state === 'locked' && d2.result.points_awarded === 0, '30% then 70%: not passed (no attempt reached 80%), locked, nothing paid');
  note((await call(T, 'GET', '/teacher/quizzes?period=Test')).students.find(s => s.student_id === idD).results.prometheus.average_percent === 50, 'the teacher sees the running average, 50%');

  console.log('== closing a quiz');
  const e0 = await call(E, 'POST', '/quizzes/zeus/start');
  await call(T, 'POST', '/teacher/quizzes/open', { class_period: 'Test', quiz_key: 'zeus', open: false });
  note((await mine(Bt, 'zeus')).state === 'passed' && (await mine(C, 'zeus')).state === 'closed' && (await call(C, 'POST', '/quizzes/zeus/start')).status === 403, 'closed again: nobody new can start, and a pass stays a pass');
  const e1 = await call(E, 'POST', sub(e0.attempt.attempt_id), { answers: answersFor(e0.attempt, 5) });
  note(e1.status === 200 && e1.result.passed, 'a student who had already started may finish');

  console.log('== a reading cluster unlocks its quest');
  const quest = async tok => (await call(tok, 'GET', '/island/me')).quests.find(q => q.unlock_cluster === 'week1');
  const q0 = await quest(Bt);
  note(q0 && q0.unlocked === false && /Hera, Athena, Prometheus/.test(q0.lock_reason) && !/Zeus/.test(q0.lock_reason), `student B (Zeus passed): "${q0 && q0.lock_reason}"`);
  note((await call(Bt, 'POST', '/island/pins', { quest_id: q0.quest_id, x_pct: 50, y_pct: 50 })).status === 403, 'and cannot start the quest yet');
  const wk = await call(T, 'POST', '/teacher/quizzes/open', { class_period: 'Test', week: 1, open: true });
  note(wk.quiz_keys.length === 4 && (await call(T, 'POST', '/teacher/quizzes/open', { class_period: 'Test', week: 9, open: true })).status === 404, 'the teacher opens all of week 1 at once');
  await take(Bt, 'hera', 5); await take(Bt, 'athena', 4);
  const q1 = await quest(Bt);
  note(q1.unlocked === false && /Pass the Prometheus quiz/.test(q1.lock_reason), `two more passed: "${q1.lock_reason}"`);
  const last = await take(Bt, 'prometheus', 9);
  note(last.result.passed && last.clusters.find(c => c.key === 'week1').passed === true && last.clusters.find(c => c.key === 'week2').passed === false, 'passing the last one completes the week 1 cluster');
  const q2 = await quest(Bt);
  note(q2.unlocked === true && q2.lock_reason === null, 'the quest is unlocked');
  note((await quest(A)).unlocked === false && (await quest(C)).unlocked === false, 'for that student only');
  const total = (await call(T, 'GET', '/teacher/quizzes?period=Test')).students.find(s => s.name === 'Student B');
  note(total.quiz_points === 10 + 10 + 8 + 9 && (await call(Bt, 'GET', '/points/me')).entries.filter(e => e.category === 'quiz').length === 4, 'student B: four quizzes, four payments, 37 quiz points');

  console.log('== another period, and the reset');
  await call(T, 'POST', '/teacher/quizzes/open', { class_period: '1st', quiz_key: 'hera', open: true });
  const x1 = await take(X, 'hera', 1);
  note(x1.result.passed === false && x1.quiz.state === 'cooldown', 'period 1st keeps the 15-minute cool-down (the Test Period setting is its own)');
  const rs2 = await call(T, 'POST', '/teacher/island/reset-test', { confirm_period: 'Test' });
  const after = await call(A, 'GET', '/quizzes');
  note(rs2.cleared.quiz_attempts > 0 && after.quizzes.every(q => q.state === 'closed' && q.attempts === 0) && after.cooldown_minutes === 15, 'the Test Period reset removes attempts and passes, closes the quizzes and restores the cool-down');
  note((await mine(X, 'hera')).attempts === 1, 'and leaves period 1st alone');

  console.log(`\nPROBLEMS (${problems.length})` + (problems.length ? ':\n - ' + problems.join('\n - ') : ''));
})().catch(e => { console.error('CRASH', e); process.exit(1); });
