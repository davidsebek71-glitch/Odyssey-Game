// ============================================================================
// POINTS — launch set, package P4: points belong to the student
// ----------------------------------------------------------------------------
// This module is the ONLY way the islands layer gives, spends or takes back
// points. Every change is one row in student_point_ledger, and a student's
// balance is the sum of their rows, so the balance and the ledger can never
// disagree. Points are the student's grade and their currency.
//
//   award(studentId, amount, category, reason, opts)     the student earned points
//   spend(studentId, amount, category, reason, opts)     the student buys something;
//                                                        refused if they cannot afford it
//   takeBack(studentId, amount, category, reason, opts)  a teacher correction (for example
//                                                        a hidden visit response); never
//                                                        takes the balance below zero
//   balance(studentId)                                   current balance
//
// amount is always a positive whole number. A balance is never negative.
// The crew (alliance) pool is not touched: crews do not own or spend points.
// (Parked exception: the built-in monster battles in routes/monsters.js still
// use the old alliance pool. They are switched off for the launch set.)
// ============================================================================
const KINDS = ['award', 'spend', 'correction'];

module.exports = function registerPointRoutes(app, deps) {
  const { authenticateToken, query, run } = deps;
  const isTeacher = req => req.user && req.user.type === 'teacher';

  function checkAmount(amount) {
    if (!Number.isInteger(amount) || amount <= 0) throw new Error(`points: amount must be a positive whole number (got ${amount})`);
  }
  function checkStudent(studentId) {
    const s = query('SELECT student_id FROM students WHERE student_id = ?', [studentId])[0];
    if (!s) throw new Error(`points: no student ${studentId}`);
  }
  function rows(studentId) {
    return query('SELECT entry_id, amount, kind, category, reason, created_at FROM student_point_ledger WHERE student_id = ? ORDER BY entry_id', [studentId]);
  }
  // Summed here rather than in SQL: the ledger is the single source of truth
  function balance(studentId) {
    return rows(studentId).reduce((sum, r) => sum + r.amount, 0);
  }
  function write(studentId, signedAmount, kind, category, reason, opts) {
    const o = opts || {};
    run(`INSERT INTO student_point_ledger (student_id, amount, kind, category, reason, teacher_id) VALUES (?,?,?,?,?,?)`,
      [studentId, signedAmount, kind, String(category || 'other'), reason ? String(reason).slice(0, 300) : null, o.teacherId || null]);
  }

  function award(studentId, amount, category, reason, opts) {
    checkAmount(amount); checkStudent(studentId);
    write(studentId, amount, 'award', category, reason, opts);
    return { ok: true, amount, balance: balance(studentId) };
  }
  function spend(studentId, amount, category, reason, opts) {
    checkAmount(amount); checkStudent(studentId);
    const have = balance(studentId);
    if (have < amount) return { ok: false, amount: 0, balance: have, short_by: amount - have };
    write(studentId, -amount, 'spend', category, reason, opts);
    return { ok: true, amount, balance: have - amount };
  }
  function takeBack(studentId, amount, category, reason, opts) {
    checkAmount(amount); checkStudent(studentId);
    const have = balance(studentId);
    const taken = Math.min(amount, have);
    if (taken > 0) write(studentId, -taken, 'correction', category, reason, opts);
    return { ok: true, amount: taken, balance: have - taken };
  }

  // ── STUDENT: my points and where they came from ───────────────────────────
  app.get('/api/points/me', authenticateToken, (req, res) => {
    try {
      if (req.user.type !== 'student') return res.status(403).json({ error: 'Students only' });
      const all = rows(req.user.id);
      res.json({ balance: all.reduce((s, r) => s + r.amount, 0), entries: all.slice(-50).reverse() });
    } catch (e) { console.error('points/me:', e); res.status(500).json({ error: 'Could not load your points.' }); }
  });

  // ── TEACHER: every student's balance in a period (or all periods) ─────────
  app.get('/api/teacher/points', authenticateToken, (req, res) => {
    if (!isTeacher(req)) return res.status(403).json({ error: 'Teacher access required' });
    try {
      const period = req.query.period || null;
      const students = query(
        `SELECT s.student_id, s.name, s.class_period, a.alliance_name AS crew_name FROM students s
         LEFT JOIN alliances a ON a.alliance_id = s.alliance_id AND (a.is_disbanded = 0 OR a.is_disbanded IS NULL)
         WHERE (s.is_ghost = 0 OR s.is_ghost IS NULL) ${period ? 'AND s.class_period = ?' : ''} ORDER BY s.class_period, s.name`, period ? [period] : []);
      const totals = {};
      query('SELECT student_id, amount, kind FROM student_point_ledger').forEach(r => {
        const t = totals[r.student_id] || (totals[r.student_id] = { balance: 0, earned: 0, spent: 0 });
        t.balance += r.amount;
        if (r.kind === 'spend') t.spent -= r.amount; else t.earned += r.amount;   // corrections reduce what was earned
      });
      res.json({ students: students.map(s => Object.assign(s, totals[s.student_id] || { balance: 0, earned: 0, spent: 0 })) });
    } catch (e) { console.error('teacher points:', e); res.status(500).json({ error: 'Could not load points.' }); }
  });

  // ── TEACHER: one student's ledger ─────────────────────────────────────────
  app.get('/api/teacher/points/:studentId', authenticateToken, (req, res) => {
    if (!isTeacher(req)) return res.status(403).json({ error: 'Teacher access required' });
    try {
      const id = parseInt(req.params.studentId);
      const s = query('SELECT student_id, name, class_period FROM students WHERE student_id = ?', [id])[0];
      if (!s) return res.status(404).json({ error: 'Student not found' });
      const all = rows(id);
      res.json({ student: s, balance: all.reduce((sum, r) => sum + r.amount, 0), entries: all.reverse() });
    } catch (e) { console.error('teacher points one:', e); res.status(500).json({ error: 'Could not load that ledger.' }); }
  });

  // ── TEACHER: adjust one student's points by hand (dashboard Toolbox) ───────
  // amount is a whole number, positive to add or negative to remove; a reason is
  // required and is kept in the ledger. Removing never takes a balance below zero:
  // the answer says how much was actually removed. Points are the grade for now
  // (David, December 19, 2026), so this is also how a grade is corrected.
  app.post('/api/teacher/points/adjust', authenticateToken, (req, res) => {
    if (!isTeacher(req)) return res.status(403).json({ error: 'Teacher access required' });
    try {
      const b = req.body || {};
      const id = parseInt(b.student_id), amount = Number(b.amount), reason = String(b.reason || '').trim();
      const s = query('SELECT student_id, name, class_period FROM students WHERE student_id = ?', [id])[0];
      if (!s) return res.status(404).json({ error: 'Student not found' });
      if (!Number.isInteger(amount) || amount === 0 || Math.abs(amount) > 500) return res.status(400).json({ error: 'Enter a whole number of points, up to 500, to add or remove.' });
      if (reason.length < 3) return res.status(400).json({ error: 'Add a short reason. It is kept with the adjustment.' });
      const r = amount > 0
        ? award(id, amount, 'teacher_adjust', reason, { teacherId: req.user.id || null })
        : takeBack(id, -amount, 'teacher_adjust', reason, { teacherId: req.user.id || null });
      res.json({ student: s, asked: amount, changed: amount > 0 ? r.amount : -r.amount, balance: r.balance });
    } catch (e) { console.error('teacher points adjust:', e); res.status(500).json({ error: 'Could not adjust the points.' }); }
  });

  // Test Period reset (called from routes/island.js)
  function resetPeriod(period) {
    const n = query('SELECT COUNT(*) AS n FROM student_point_ledger WHERE student_id IN (SELECT student_id FROM students WHERE class_period = ?)', [period])[0].n;
    run('DELETE FROM student_point_ledger WHERE student_id IN (SELECT student_id FROM students WHERE class_period = ?)', [period]);
    return n;
  }

  return { award, spend, takeBack, balance, resetPeriod, KINDS };
};
