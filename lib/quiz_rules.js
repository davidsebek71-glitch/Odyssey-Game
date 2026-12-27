// ============================================================================
// Quiz rules (launch set P5) — pure functions, no database.
// ----------------------------------------------------------------------------
// The rules David set on December 18, 2026:
//   * A question earns its point only with exactly the right choices: every
//     correct one and no wrong one.
//   * PASSING is one single attempt at the pass mark (80%) or better. The
//     average does not have to reach it.
//   * The GRADE is the average of every finished attempt, so retaking until a
//     perfect score does not pay.
//   * Once passed, a quiz is closed. No retakes to raise the grade.
//   * Points are paid once, at the pass: the average, as a share of the quiz's
//     points, rounded to the nearest whole point with halves rounded up.
//   * After a first failed attempt in a school day: a cool-down (15 minutes
//     unless the teacher changes it). After a second: locked until the next
//     school day. The teacher can clear either at any time, which also starts
//     the count again.
//
// An "attempt" here is a finished one: { correct, total, passed, finished_at }.
// finished_at and every other time are ISO strings (UTC).
// ============================================================================

// The calendar day in the school's time zone, as YYYY-MM-DD
function schoolDay(when, timeZone) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(when));
  const get = t => parts.find(p => p.type === t).value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

// chosen: the option numbers the student picked. question.correct_idx: the right ones.
function isCorrect(question, chosen) {
  const picked = [...new Set((Array.isArray(chosen) ? chosen : []).map(Number))];
  const right = question.correct_idx;
  return picked.length === right.length && picked.every(i => right.includes(i));
}

// answers: { questionId: [option numbers] }
function scoreAttempt(questions, answers) {
  const a = answers || {};
  const missed = questions.filter(q => !isCorrect(q, a[q.id])).map(q => q.id);
  return { correct: questions.length - missed.length, total: questions.length, missed };
}

const percentOf = (correct, total) => total > 0 ? (correct / total) * 100 : 0;
// Whole numbers on both sides, so 4 of 5 at 80% is a pass with no rounding doubt
const passes = (correct, total, passPercent) => total > 0 && correct * 100 >= passPercent * total;

// The grade so far: the average of the attempts' percentages (null with no attempts)
function averagePercent(attempts) {
  if (!attempts.length) return null;
  return attempts.reduce((sum, a) => sum + percentOf(a.correct, a.total), 0) / attempts.length;
}

// Points for a passed quiz: the average, out of quizPoints, halves rounded up (45% of 10 is 5)
function pointsFor(attempts, quizPoints) {
  const avg = averagePercent(attempts);
  if (avg === null) return 0;
  return Math.floor((avg * quizPoints) / 100 + 0.5 + 1e-9);
}

// Where a student stands on one quiz right now.
//   attempts   finished attempts, oldest first
//   clearedAt  when the teacher last cleared this student's lock on this quiz (or null)
//   now        Date or ISO string
//   cfg        { cooldownMinutes, timeZone }
// returns { state: 'passed' | 'ready' | 'cooldown' | 'locked', retry_at, fails_today }
//   retry_at is an ISO time for a cool-down; for a lock it is null (the next school day)
function lockState(attempts, clearedAt, now, cfg) {
  if (attempts.some(a => a.passed)) return { state: 'passed', retry_at: null, fails_today: 0 };
  const nowMs = new Date(now).getTime();
  const today = schoolDay(nowMs, cfg.timeZone);
  const clearedMs = clearedAt ? new Date(clearedAt).getTime() : 0;
  const fails = attempts.filter(a => !a.passed && new Date(a.finished_at).getTime() > clearedMs && schoolDay(a.finished_at, cfg.timeZone) === today);
  if (fails.length >= 2) return { state: 'locked', retry_at: null, fails_today: fails.length };
  if (fails.length === 1) {
    const until = new Date(fails[0].finished_at).getTime() + cfg.cooldownMinutes * 60000;
    if (nowMs < until) return { state: 'cooldown', retry_at: new Date(until).toISOString(), fails_today: 1 };
  }
  return { state: 'ready', retry_at: null, fails_today: fails.length };
}

module.exports = { schoolDay, isCorrect, scoreAttempt, percentOf, passes, averagePercent, pointsFor, lockState };
