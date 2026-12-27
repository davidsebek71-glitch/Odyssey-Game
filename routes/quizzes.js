// ============================================================================
// QUIZZES — launch set, package P5: a quiz for every reading
// ----------------------------------------------------------------------------
// Questions live in content/quizzes.json and are read when the server starts.
// The rules (passing, the grade, points, cool-down and lock) are pure functions
// in lib/quiz_rules.js; this file stores attempts and applies them.
//
//   * The teacher opens each quiz for a period. A quiz is closed until then.
//   * A student starts an attempt, answers every question and submits once.
//     Leaving and coming back returns the same unfinished attempt.
//   * The answer key never leaves the server. After an attempt the student is
//     told the score and which questions were missed, not the right answers.
//   * The grade is the average of the attempts. One attempt at the pass mark
//     passes; the quiz then closes for that student and the points are paid,
//     once, through routes/points.js.
//   * A reading cluster (week 1, week 2 …) is passed when every active quiz in
//     it is passed. Island quests can wait on a cluster ("unlock_cluster").
//   * A quiz marked "extra" is optional reading (Hades): in no cluster, opened
//     one at a time, and never the student's next step.
//
// Tables: quiz_attempts, quiz_passes, quiz_clears, quiz_open, quiz_settings.
// ============================================================================
const fs = require('fs');
const path = require('path');
const rules = require('../lib/quiz_rules');

const SCHOOL_TZ = process.env.SCHOOL_TZ || 'America/Chicago';
const MAX_COOLDOWN_MINUTES = 240;

// ── Content: read and check content/quizzes.json ────────────────────────────
// Returns { settings, quizzes: [...active], byKey, clusters }. A quiz or question
// that is not well formed is left out with a warning, so one typo cannot take
// every quiz down.
function loadQuizContent(file) {
  const out = { settings: { points: 10, pass_percent: 80, cooldown_minutes: 15 }, quizzes: [], byKey: {}, clusters: [] };
  let data;
  try { data = JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (e) { console.error('❌ quizzes.json could not be read:', e.message); return out; }
  const s = data.settings || {};
  if (Number.isInteger(s.points) && s.points > 0) out.settings.points = s.points;
  if (Number.isFinite(s.pass_percent) && s.pass_percent > 0 && s.pass_percent <= 100) out.settings.pass_percent = s.pass_percent;
  if (Number.isInteger(s.cooldown_minutes) && s.cooldown_minutes >= 0 && s.cooldown_minutes <= MAX_COOLDOWN_MINUTES) out.settings.cooldown_minutes = s.cooldown_minutes;
  const seenIds = new Set();
  for (const q of (data.quizzes || [])) {
    if (!q || !q.key || !q.title || out.byKey[q.key]) { console.warn('quiz skipped (needs a key of its own and a title):', q && q.key); continue; }
    if (q.active === false) continue;
    const questions = [];
    for (const x of (q.questions || [])) {
      const options = Array.isArray(x.options) ? x.options : [], correct = Array.isArray(x.correct) ? x.correct : [];
      const correct_idx = correct.map(c => options.indexOf(c));
      const kind = x.kind === 'many' ? 'many' : 'one';
      const ok = x.id && !seenIds.has(x.id) && x.text && options.length >= 2 && new Set(options).size === options.length &&
        correct.length >= 1 && !correct_idx.includes(-1) && (kind === 'many' || correct.length === 1);
      if (!ok) { console.warn(`quiz question skipped (${q.key}): check its id, choices and answer key:`, x && x.id); continue; }
      seenIds.add(x.id);
      questions.push({ id: x.id, text: x.text, kind, options, correct_idx });
    }
    if (!questions.length) { console.warn('quiz skipped (no usable questions):', q.key); continue; }
    const draw = Number.isInteger(q.draw) && q.draw > 0 && q.draw < questions.length ? q.draw : questions.length;
    const quiz = { key: q.key, title: q.title, week: Number.isInteger(q.week) ? q.week : null, extra: q.extra === true, questions, draw };
    out.quizzes.push(quiz); out.byKey[q.key] = quiz;
  }
  for (const c of (data.clusters || [])) {
    if (!c || !c.key) continue;
    out.clusters.push({ key: c.key, title: c.title || c.key, quizzes: (c.quizzes || []).filter(k => out.byKey[k]) });
  }
  return out;
}

function shuffled(list) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

module.exports = function registerQuizRoutes(app, deps) {
  const { authenticateToken, query, run, points } = deps;
  const content = loadQuizContent(path.join(__dirname, '..', 'content', 'quizzes.json'));
  console.log(`📜 Quizzes loaded: ${content.quizzes.length} (${content.quizzes.reduce((n, q) => n + q.questions.length, 0)} questions)`);
  const QUIZ_POINTS = content.settings.points, PASS_PERCENT = content.settings.pass_percent;

  const isTeacher = req => req.user && req.user.type === 'teacher';
  const nowIso = () => new Date().toISOString();
  const getStudent = id => query('SELECT student_id, name, class_period, is_ghost FROM students WHERE student_id = ?', [id])[0] || null;
  const studentOnly = (req, res) => {
    if (req.user.type !== 'student') { res.status(403).json({ error: 'Students only' }); return null; }
    const me = getStudent(req.user.id);
    if (!me) { res.status(404).json({ error: 'Student not found' }); return null; }
    return me;
  };
  const round1 = n => n === null ? null : Math.round(n * 10) / 10;

  // ── Settings and what is open, per period ─────────────────────────────────
  function cooldownMinutes(period) {
    const r = period ? query('SELECT cooldown_minutes FROM quiz_settings WHERE class_period = ?', [period])[0] : null;
    return r ? r.cooldown_minutes : content.settings.cooldown_minutes;
  }
  function openKeys(period) {
    const set = new Set();
    if (period) query('SELECT quiz_key FROM quiz_open WHERE class_period = ? AND is_open = 1', [period]).forEach(r => set.add(r.quiz_key));
    return set;
  }

  // ── One student's standing ────────────────────────────────────────────────
  // Everything the student has done, read once: finished attempts by quiz, the
  // unfinished attempt (if any) by quiz, passes and teacher clears.
  function record(studentId) {
    const rec = { finished: {}, unfinished: {}, passes: {}, clears: {} };
    query(`SELECT attempt_id, quiz_key, status, correct, total, passed, finished_at FROM quiz_attempts WHERE student_id = ? ORDER BY attempt_id`, [studentId])
      .forEach(a => {
        if (a.status === 'finished') (rec.finished[a.quiz_key] || (rec.finished[a.quiz_key] = [])).push(a);
        else rec.unfinished[a.quiz_key] = a;
      });
    query('SELECT quiz_key, points, passed_at FROM quiz_passes WHERE student_id = ?', [studentId]).forEach(p => { rec.passes[p.quiz_key] = p; });
    query('SELECT quiz_key, cleared_at FROM quiz_clears WHERE student_id = ?', [studentId]).forEach(c => { rec.clears[c.quiz_key] = c.cleared_at; });
    return rec;
  }
  // state: passed | closed | in_progress | ready | cooldown | locked
  function standing(quiz, rec, isOpen, cooldown, now) {
    const attempts = rec.finished[quiz.key] || [];
    const lock = rules.lockState(attempts, rec.clears[quiz.key] || null, now, { cooldownMinutes: cooldown, timeZone: SCHOOL_TZ });
    let state = lock.state;
    if (state !== 'passed') {
      if (rec.unfinished[quiz.key]) state = 'in_progress';         // a started attempt may always be finished
      else if (state === 'ready' && !isOpen) state = 'closed';
    }
    const pass = rec.passes[quiz.key];
    return {
      key: quiz.key, title: quiz.title, week: quiz.week, extra: quiz.extra, question_count: quiz.draw, points: QUIZ_POINTS,
      state, open: !!isOpen, retry_at: state === 'cooldown' ? lock.retry_at : null,
      attempts: attempts.length, scores: attempts.map(a => round1(rules.percentOf(a.correct, a.total))),
      average_percent: round1(rules.averagePercent(attempts)),
      points_earned: pass ? pass.points : null
    };
  }
  function clusterStanding(rec) {
    return content.clusters.map(c => {
      const remaining = c.quizzes.filter(k => !rec.passes[k]).map(k => content.byKey[k].title);
      return { key: c.key, title: c.title, quiz_count: c.quizzes.length, passed: c.quizzes.length > 0 && remaining.length === 0, remaining };
    });
  }
  function mine(me) {
    const rec = record(me.student_id), open = openKeys(me.class_period), cooldown = cooldownMinutes(me.class_period), now = new Date();
    return {
      quizzes: content.quizzes.map(q => standing(q, rec, open.has(q.key), cooldown, now)),
      clusters: clusterStanding(rec), pass_percent: PASS_PERCENT, cooldown_minutes: cooldown
    };
  }

  // What the student is shown of an attempt: the questions in this attempt's
  // order, each choice with its number in the quiz file. Never the answer key.
  function attemptOut(row, quiz) {
    const layout = JSON.parse(row.layout || '[]');
    const byId = {}; quiz.questions.forEach(q => { byId[q.id] = q; });
    return {
      attempt_id: row.attempt_id, quiz_key: quiz.key, title: quiz.title, pass_percent: PASS_PERCENT,
      questions: layout.filter(l => byId[l.id]).map(l => {
        const q = byId[l.id];
        return { id: q.id, text: q.text, kind: q.kind, options: l.options.filter(i => q.options[i] !== undefined).map(i => ({ i, text: q.options[i] })) };
      })
    };
  }

  // ── STUDENT: my quizzes ───────────────────────────────────────────────────
  app.get('/api/quizzes', authenticateToken, (req, res) => {
    try {
      const me = studentOnly(req, res); if (!me) return;
      res.json(mine(me));
    } catch (e) { console.error('quizzes list:', e); res.status(500).json({ error: 'Could not load your quizzes.' }); }
  });

  // ── STUDENT: start a quiz (or pick up the attempt already started) ────────
  app.post('/api/quizzes/:key/start', authenticateToken, (req, res) => {
    try {
      const me = studentOnly(req, res); if (!me) return;
      const quiz = content.byKey[req.params.key];
      if (!quiz) return res.status(404).json({ error: 'Quiz not found.' });
      const rec = record(me.student_id);
      const st = standing(quiz, rec, openKeys(me.class_period).has(quiz.key), cooldownMinutes(me.class_period), new Date());
      if (st.state === 'in_progress') {
        const row = query('SELECT * FROM quiz_attempts WHERE attempt_id = ?', [rec.unfinished[quiz.key].attempt_id])[0];
        return res.json({ attempt: attemptOut(row, quiz), resumed: true });
      }
      if (st.state === 'passed') return res.status(409).json({ error: 'You have already passed this quiz.', quiz: st });
      if (st.state === 'closed') return res.status(403).json({ error: 'Your teacher has not opened this quiz yet.', quiz: st });
      if (st.state === 'cooldown') return res.status(423).json({ error: 'Go back and reread before you try again.', quiz: st });
      if (st.state === 'locked') return res.status(423).json({ error: 'This quiz is locked until the next school day, or until your teacher unlocks it.', quiz: st });
      // A new attempt: draw the questions, then put them and their choices in a fresh order
      const drawn = shuffled(quiz.questions).slice(0, quiz.draw);
      const layout = drawn.map(q => ({ id: q.id, options: shuffled(q.options.map((_, i) => i)) }));
      run(`INSERT INTO quiz_attempts (student_id, class_period, quiz_key, status, layout, total, started_at) VALUES (?, ?, ?, 'open', ?, ?, ?)`,
        [me.student_id, me.class_period, quiz.key, JSON.stringify(layout), layout.length, nowIso()]);
      const row = query(`SELECT * FROM quiz_attempts WHERE student_id = ? AND quiz_key = ? AND status = 'open' ORDER BY attempt_id DESC LIMIT 1`, [me.student_id, quiz.key])[0];
      res.json({ attempt: attemptOut(row, quiz), resumed: false });
    } catch (e) { console.error('quiz start:', e); res.status(500).json({ error: 'Could not start the quiz. Try again.' }); }
  });

  // ── STUDENT: hand in an attempt ───────────────────────────────────────────
  // body: { answers: { questionId: [choice numbers] } }
  app.post('/api/quizzes/attempts/:id/submit', authenticateToken, (req, res) => {
    try {
      const me = studentOnly(req, res); if (!me) return;
      const row = query('SELECT * FROM quiz_attempts WHERE attempt_id = ?', [parseInt(req.params.id)])[0];
      if (!row || row.student_id !== me.student_id) return res.status(404).json({ error: 'Attempt not found.' });
      if (row.status !== 'open') return res.status(409).json({ error: 'This attempt was already handed in.' });
      const quiz = content.byKey[row.quiz_key];
      if (!quiz) return res.status(410).json({ error: 'This quiz is no longer available.' });
      const byId = {}; quiz.questions.forEach(q => { byId[q.id] = q; });
      const asked = JSON.parse(row.layout || '[]').map(l => byId[l.id]).filter(Boolean);
      if (!asked.length) return res.status(410).json({ error: 'This quiz has changed. Start it again.' });
      const given = (req.body || {}).answers;
      const answers = {};
      for (const q of asked) {
        const a = given && Array.isArray(given[q.id]) ? [...new Set(given[q.id].map(Number))].filter(i => Number.isInteger(i) && i >= 0 && i < q.options.length) : [];
        if (!a.length) return res.status(400).json({ error: 'Answer every question before you hand it in.' });
        if (q.kind === 'one' && a.length > 1) return res.status(400).json({ error: 'Choose one answer for each question that asks for one.' });
        answers[q.id] = a;
      }
      const score = rules.scoreAttempt(asked, answers);
      const passed = rules.passes(score.correct, score.total, PASS_PERCENT);
      run(`UPDATE quiz_attempts SET status = 'finished', answers = ?, correct = ?, total = ?, passed = ?, finished_at = ? WHERE attempt_id = ?`,
        [JSON.stringify(answers), score.correct, score.total, passed ? 1 : 0, nowIso(), row.attempt_id]);

      let pointsAwarded = 0;
      const attempts = query(`SELECT correct, total, passed, finished_at FROM quiz_attempts WHERE student_id = ? AND quiz_key = ? AND status = 'finished' ORDER BY attempt_id`, [me.student_id, quiz.key]);
      const already = query('SELECT 1 FROM quiz_passes WHERE student_id = ? AND quiz_key = ?', [me.student_id, quiz.key]).length > 0;
      if (passed && !already) {
        // Paid once, at the pass: the average of every attempt
        pointsAwarded = rules.pointsFor(attempts, QUIZ_POINTS);
        const avg = rules.averagePercent(attempts);
        run(`INSERT INTO quiz_passes (student_id, quiz_key, class_period, points, average_percent, attempts, passed_at) VALUES (?,?,?,?,?,?,?)`,
          [me.student_id, quiz.key, me.class_period, pointsAwarded, avg, attempts.length, nowIso()]);
        if (pointsAwarded > 0 && points) {
          points.award(me.student_id, pointsAwarded, 'quiz', `${quiz.title} quiz: average ${round1(avg)}% over ${attempts.length} attempt${attempts.length === 1 ? '' : 's'}`);
        }
      }
      const state = mine(me);
      res.json({
        result: {
          quiz_key: quiz.key, title: quiz.title, correct: score.correct, total: score.total, percent: round1(rules.percentOf(score.correct, score.total)), passed,
          missed: asked.filter(q => score.missed.includes(q.id)).map(q => ({ id: q.id, text: q.text })),
          points_awarded: pointsAwarded, balance: points ? points.balance(me.student_id) : null
        },
        quiz: state.quizzes.find(q => q.key === quiz.key), clusters: state.clusters
      });
    } catch (e) { console.error('quiz submit:', e); res.status(500).json({ error: 'Could not hand in the quiz. Try again.' }); }
  });

  // ── TEACHER: the grade table for a period ─────────────────────────────────
  app.get('/api/teacher/quizzes', authenticateToken, (req, res) => {
    if (!isTeacher(req)) return res.status(403).json({ error: 'Teacher access required' });
    try {
      const period = req.query.period;
      if (!period) return res.status(400).json({ error: 'Choose a period.' });
      const open = openKeys(period), cooldown = cooldownMinutes(period), now = new Date();
      const students = query(
        `SELECT s.student_id, s.name, a.alliance_name AS crew_name FROM students s
         LEFT JOIN alliances a ON a.alliance_id = s.alliance_id AND (a.is_disbanded = 0 OR a.is_disbanded IS NULL)
         WHERE s.class_period = ? AND (s.is_ghost = 0 OR s.is_ghost IS NULL) ORDER BY s.name`, [period]);
      res.json({
        period, cooldown_minutes: cooldown, default_cooldown_minutes: content.settings.cooldown_minutes, max_cooldown_minutes: MAX_COOLDOWN_MINUTES,
        pass_percent: PASS_PERCENT, quiz_points: QUIZ_POINTS,
        quizzes: content.quizzes.map(q => ({ key: q.key, title: q.title, week: q.week, extra: q.extra, question_count: q.draw, open: open.has(q.key) })),
        students: students.map(s => {
          const rec = record(s.student_id), results = {};
          let earned = 0;
          content.quizzes.forEach(q => {
            const st = standing(q, rec, open.has(q.key), cooldown, now);
            if (st.attempts || st.state === 'in_progress') {
              results[q.key] = { state: st.state, attempts: st.attempts, scores: st.scores, average_percent: st.average_percent, points_earned: st.points_earned, retry_at: st.retry_at };
            }
            earned += st.points_earned || 0;
          });
          return { student_id: s.student_id, name: s.name, crew_name: s.crew_name || null, results, quiz_points: earned };
        })
      });
    } catch (e) { console.error('teacher quizzes:', e); res.status(500).json({ error: 'Could not load the quizzes.' }); }
  });

  // ── TEACHER: one student's attempts at one quiz, with the questions missed ─
  app.get('/api/teacher/quizzes/attempts', authenticateToken, (req, res) => {
    if (!isTeacher(req)) return res.status(403).json({ error: 'Teacher access required' });
    try {
      const studentId = parseInt(req.query.student_id), quiz = content.byKey[req.query.quiz_key];
      const s = getStudent(studentId);
      if (!s || !quiz) return res.status(404).json({ error: 'Student or quiz not found.' });
      const byId = {}; quiz.questions.forEach(q => { byId[q.id] = q; });
      const rows = query(`SELECT attempt_id, layout, answers, correct, total, passed, finished_at FROM quiz_attempts
                          WHERE student_id = ? AND quiz_key = ? AND status = 'finished' ORDER BY attempt_id`, [studentId, quiz.key]);
      res.json({
        student: { student_id: s.student_id, name: s.name }, quiz: { key: quiz.key, title: quiz.title },
        attempts: rows.map(r => {
          const answers = JSON.parse(r.answers || '{}');
          const asked = JSON.parse(r.layout || '[]').map(l => byId[l.id]).filter(Boolean);
          return {
            attempt_id: r.attempt_id, correct: r.correct, total: r.total, percent: round1(rules.percentOf(r.correct, r.total)), passed: !!r.passed, finished_at: r.finished_at,
            missed: asked.filter(q => !rules.isCorrect(q, answers[q.id])).map(q => ({ text: q.text, chose: (answers[q.id] || []).map(i => q.options[i]).filter(Boolean) }))
          };
        })
      });
    } catch (e) { console.error('teacher quiz attempts:', e); res.status(500).json({ error: 'Could not load the attempts.' }); }
  });

  // ── TEACHER: open or close quizzes for a period ───────────────────────────
  // body: { class_period, open: true|false, quiz_key } or { class_period, open, week } for a whole week
  app.post('/api/teacher/quizzes/open', authenticateToken, (req, res) => {
    if (!isTeacher(req)) return res.status(403).json({ error: 'Teacher access required' });
    try {
      const { class_period, quiz_key, week } = req.body || {};
      const open = (req.body || {}).open;
      if (!class_period || typeof class_period !== 'string') return res.status(400).json({ error: 'class_period is required' });
      if (typeof open !== 'boolean') return res.status(400).json({ error: 'open must be true or false' });
      if (!query('SELECT 1 FROM students WHERE class_period = ? LIMIT 1', [class_period]).length) return res.status(404).json({ error: 'No students in that period.' });
      const keys = quiz_key ? (content.byKey[quiz_key] ? [quiz_key] : []) : content.quizzes.filter(q => q.week === Number(week)).map(q => q.key);
      if (!keys.length) return res.status(404).json({ error: 'Quiz not found.' });
      keys.forEach(k => {
        run('INSERT OR IGNORE INTO quiz_open (class_period, quiz_key, is_open) VALUES (?, ?, 0)', [class_period, k]);
        run('UPDATE quiz_open SET is_open = ?, updated_at = CURRENT_TIMESTAMP WHERE class_period = ? AND quiz_key = ?', [open ? 1 : 0, class_period, k]);
      });
      res.json({ class_period, open, quiz_keys: keys });
    } catch (e) { console.error('quiz open:', e); res.status(500).json({ error: 'Could not change that quiz.' }); }
  });

  // ── TEACHER: clear a student's cool-down or lock on one quiz ──────────────
  app.post('/api/teacher/quizzes/clear', authenticateToken, (req, res) => {
    if (!isTeacher(req)) return res.status(403).json({ error: 'Teacher access required' });
    try {
      const studentId = parseInt((req.body || {}).student_id), quiz = content.byKey[(req.body || {}).quiz_key];
      const s = getStudent(studentId);
      if (!s || !quiz) return res.status(404).json({ error: 'Student or quiz not found.' });
      run('INSERT OR IGNORE INTO quiz_clears (student_id, quiz_key, cleared_at) VALUES (?, ?, ?)', [studentId, quiz.key, nowIso()]);
      run('UPDATE quiz_clears SET cleared_at = ?, teacher_id = ? WHERE student_id = ? AND quiz_key = ?', [nowIso(), req.user.id || null, studentId, quiz.key]);
      res.json({ cleared: true, quiz: standing(quiz, record(studentId), openKeys(s.class_period).has(quiz.key), cooldownMinutes(s.class_period), new Date()) });
    } catch (e) { console.error('quiz clear:', e); res.status(500).json({ error: 'Could not clear the lock.' }); }
  });

  // ── TEACHER: the cool-down length for a period ────────────────────────────
  app.post('/api/teacher/quizzes/settings', authenticateToken, (req, res) => {
    if (!isTeacher(req)) return res.status(403).json({ error: 'Teacher access required' });
    try {
      const { class_period } = req.body || {};
      const minutes = (req.body || {}).cooldown_minutes;
      if (!class_period || typeof class_period !== 'string') return res.status(400).json({ error: 'class_period is required' });
      if (!Number.isInteger(minutes) || minutes < 0 || minutes > MAX_COOLDOWN_MINUTES) return res.status(400).json({ error: `The cool-down is a whole number of minutes from 0 to ${MAX_COOLDOWN_MINUTES}.` });
      run('INSERT OR IGNORE INTO quiz_settings (class_period, cooldown_minutes) VALUES (?, ?)', [class_period, minutes]);
      run('UPDATE quiz_settings SET cooldown_minutes = ?, updated_at = CURRENT_TIMESTAMP WHERE class_period = ?', [minutes, class_period]);
      res.json({ class_period, cooldown_minutes: minutes });
    } catch (e) { console.error('quiz settings:', e); res.status(500).json({ error: 'Could not save the setting.' }); }
  });

  // ── For the island (routes/island.js) ─────────────────────────────────────
  // Is this reading cluster passed? An unknown or empty cluster is never passed,
  // so a typo in a quest's unlock_cluster keeps the quest locked instead of open.
  function clusterStatus(studentId, clusterKey) {
    const c = content.clusters.find(x => x.key === clusterKey);
    if (!c || !c.quizzes.length) return { known: false, passed: false, remaining: [] };
    const passed = new Set(query('SELECT quiz_key FROM quiz_passes WHERE student_id = ?', [studentId]).map(r => r.quiz_key));
    const remaining = c.quizzes.filter(k => !passed.has(k)).map(k => content.byKey[k].title);
    return { known: true, passed: remaining.length === 0, remaining };
  }
  // Is this one quiz passed? An unknown quiz is never passed, so a typo in a quest's
  // unlock_quiz keeps the quest locked instead of open.
  function quizStatus(studentId, quizKey) {
    const quiz = content.byKey[quizKey];
    if (!quiz) return { known: false, passed: false, title: null };
    return { known: true, title: quiz.title, passed: query('SELECT 1 FROM quiz_passes WHERE student_id = ? AND quiz_key = ?', [studentId, quizKey]).length > 0 };
  }
  // For the "Next" line: the quizzes this student can take right now. An optional
  // quiz on extra reading is never the next step; it waits on the Quizzes page.
  function quizState(me) {
    const ready = mine(me).quizzes.filter(q => !q.extra && (q.state === 'ready' || q.state === 'in_progress'));
    return { ready_count: ready.length, ready_title: ready.length ? ready[0].title : null };
  }
  // Test Period reset (called from routes/island.js). The cool-down setting and what is open go back to the defaults.
  function resetPeriod(period) {
    const STU = '(SELECT student_id FROM students WHERE class_period = ?)';
    const n = query(`SELECT COUNT(*) AS n FROM quiz_attempts WHERE student_id IN ${STU}`, [period])[0].n;
    run(`DELETE FROM quiz_attempts WHERE student_id IN ${STU}`, [period]);
    run(`DELETE FROM quiz_passes WHERE student_id IN ${STU}`, [period]);
    run(`DELETE FROM quiz_clears WHERE student_id IN ${STU}`, [period]);
    run('DELETE FROM quiz_open WHERE class_period = ?', [period]);
    run('DELETE FROM quiz_settings WHERE class_period = ?', [period]);
    return n;
  }

  // For the teacher dashboard: every quiz these students cannot take right now because
  // of failed attempts. state is 'locked' (waits on the teacher or the next school day)
  // or 'cooldown' (rereading). Only students with a failed attempt are looked at.
  //   students: [{ student_id, class_period }]
  function locks(students) {
    const out = [], now = new Date(), cool = {}, open = {};
    const tried = new Set(query(`SELECT DISTINCT student_id FROM quiz_attempts WHERE status = 'finished' AND passed = 0`).map(r => r.student_id));
    (students || []).filter(s => tried.has(s.student_id)).forEach(s => {
      const p = s.class_period;
      if (!(p in cool)) { cool[p] = cooldownMinutes(p); open[p] = openKeys(p); }
      const rec = record(s.student_id);
      content.quizzes.forEach(q => {
        const done = rec.finished[q.key];
        if (!done || !done.length) return;
        const st = standing(q, rec, open[p].has(q.key), cool[p], now);
        if (st.state === 'locked' || st.state === 'cooldown') {
          out.push({ student_id: s.student_id, quiz_key: q.key, title: q.title, state: st.state, retry_at: st.retry_at, since: done[done.length - 1].finished_at, attempts: st.attempts });
        }
      });
    });
    return out;
  }

  return { clusterStatus, quizStatus, quizState, listFor: me => mine(me).quizzes, resetPeriod, content, locks };
};
module.exports.loadQuizContent = loadQuizContent;
