// ============================================================================
// THE SETTLEMENT — launch set, package P7
// ----------------------------------------------------------------------------
// Each island has ONE place, and it grows: settlement, town, city, capital.
// The levels, their steps and their prices are in content/town.json; the rules
// are the pure functions in lib/settlement_rules.js. This file gathers the
// facts about a student, stores the place, and applies the rules.
//
// Level 1, the settlement: the student chooses the spot on their map, names it
// from the myths, gives a one-line reason, and pays its price in their own
// points (routes/points.js, spend). It is founded at once.
//
// Names (David, December 19, 2026): a name shows to everyone at once; the
// teacher does not approve each one. The teacher can remove a name with a note
// (Toolbox on the dashboard): visitors then see an unnamed settlement and the
// student is told to try again. Setting name_rule.approval to true in
// town.json brings back approval before a name is shown.
//
// Level 2, the town: this is how the Classical Age opens for a student
// (David, December 19, 2026). It is judged for each student, never for a crew.
// It is automatic and free: the moment every step in town.json is met, the
// settlement becomes a town. The teacher can also grant it by hand, and take
// a hand grant back. A town is stored, so nothing can take it away later (a
// god going dim does not undo it).
//
// Spending never lowers the grade. The grade is points earned; a price lowers
// only what is left to spend (David, December 19, 2026).
//
// Table: island_settlements, one row per student.
//   name_status: none | submitted | approved | returned
//   level_by:    student | auto | teacher     (how the present level was reached)
// ============================================================================
const fs = require('fs');
const path = require('path');
const rules = require('../lib/settlement_rules');

const MAX_NOTE = 1000;

module.exports = function registerSettlementRoutes(app, deps) {
  const { authenticateToken, query, run, points, trouble, quizzes, gods } = deps;
  const isTeacher = req => req.user && req.user.type === 'teacher';

  let cfg;
  try { cfg = rules.readConfig(JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'content', 'town.json'), 'utf8'))); }
  catch (e) { console.error('❌ town.json could not be read:', e.message); cfg = rules.readConfig({}); }
  cfg.warnings.forEach(w => console.warn('⚠️  town.json:', w));
  const inPlay = cfg.levels.length > 0 && cfg.levels[0].how !== 'off';
  const needApproval = cfg.name_rule.approval === true;
  console.log(`🏕️ Settlement levels: ${cfg.levels.filter(l => l.how !== 'off').map(l => `${l.name} (${l.how}${l.price ? ', ' + l.price + ' points' : ''})`).join(', ') || 'none switched on'}`);

  // The reading quizzes that count: the required ones, not the optional extra reading
  const requiredQuizzes = quizzes ? quizzes.content.quizzes.filter(q => !q.extra && q.week !== null && q.week !== undefined).map(q => q.key) : [];

  const getRow = id => query('SELECT * FROM island_settlements WHERE student_id = ?', [id])[0] || null;
  const getStudent = id => query('SELECT student_id, name, class_period FROM students WHERE student_id = ?', [id])[0] || null;
  const ensureRow = id => { if (!getRow(id)) run('INSERT INTO island_settlements (student_id, level, name_status) VALUES (?, 0, ?)', [id, 'none']); return getRow(id); };
  const studentOnly = (req, res) => {
    if (req.user.type !== 'student') { res.status(403).json({ error: 'Students only' }); return null; }
    const me = getStudent(req.user.id);
    if (!me) { res.status(404).json({ error: 'Student not found' }); return null; }
    return me;
  };

  // ── The facts one level asks about. Only what that level needs is read, and anything
  //    the caller already knows (known) is not read again: the island asks often.
  function factsFor(student, row, level, known) {
    const k = known || {}, id = student.student_id, f = { level: row ? row.level : 0 };
    if (!level) return f;
    if (level.need_map) f.has_map = k.has_map !== undefined ? !!k.has_map
      : query(`SELECT 1 FROM students WHERE student_id = ? AND map_image IS NOT NULL AND map_image != ''`, [id]).length > 0;
    // Once a founding trouble has been approved it counts, even while a revision is being written
    if (level.need_trouble) f.trouble_approved = k.trouble_approved !== undefined ? !!k.trouble_approved : !!(trouble && trouble.troubleState(id).has_approved);
    if (level.need_quizzes) {
      f.quizzes_total = requiredQuizzes.length;
      f.quizzes_passed = k.quizzes_passed !== undefined ? k.quizzes_passed
        : query('SELECT quiz_key FROM quiz_passes WHERE student_id = ?', [id]).filter(r => requiredQuizzes.includes(r.quiz_key)).length;
    }
    if (level.need_gods) f.gods_won = k.gods_won !== undefined ? k.gods_won : (gods ? (gods.wonBy([id], student.class_period)[id] || []).length : 0);
    if (level.need_sites) f.sites_published = k.sites_published !== undefined ? k.sites_published
      : query(`SELECT pin_id FROM island_pins WHERE owner_student_id = ? AND quest_id IS NOT NULL AND status = 'published'`, [id]).length;
    if (level.price) f.balance = k.balance !== undefined && k.balance !== null ? k.balance : (points ? points.balance(id) : 0);
    return f;
  }

  // ── Automatic levels: take every one whose steps are all met. Returns the levels just reached.
  function refresh(student, known) {
    const reached = [];
    if (!inPlay) return reached;
    for (let guard = 0; guard < cfg.levels.length; guard++) {
      const row = getRow(student.student_id), next = rules.nextLevel(cfg, row ? row.level : 0);
      if (!next || next.how !== 'automatic') break;
      if (!rules.ready(rules.steps(cfg, next, factsFor(student, row, next, known)))) break;
      ensureRow(student.student_id);
      run(`UPDATE island_settlements SET level = ?, level_at = CURRENT_TIMESTAMP, level_by = 'auto', granted_from = NULL, updated_at = CURRENT_TIMESTAMP WHERE student_id = ?`, [next.level, student.student_id]);
      reached.push(next.key);
    }
    return reached;
  }

  const face = l => l ? { key: l.key, level: l.level, name: l.name, icon: l.icon } : null;
  function nextFor(student, row, known) {
    const next = rules.nextLevel(cfg, row ? row.level : 0);
    if (!next) return null;
    const list = rules.steps(cfg, next, factsFor(student, row, next, known));
    return Object.assign(face(next), { how: next.how, price: next.price, steps: list, ready: rules.ready(list) });
  }

  // Small and quick, for "what to do next" and the island's frequent check for news
  function state(student, known) {
    if (!inPlay) return null;
    refresh(student, known);
    const row = getRow(student.student_id), level = row ? row.level : 0, next = nextFor(student, row, known);
    return {
      level, level_key: level ? rules.levelByNumber(cfg, level).key : null, name_status: row ? row.name_status : 'none',
      placed: !!(row && row.name), can_found: !!(next && next.how === 'found' && next.ready), can_buy: !!(next && next.how === 'buy' && next.ready)
    };
  }

  // Everything the owner (or the teacher) may see
  function mine(student, known) {
    if (!inPlay) return null;
    refresh(student, known);
    const row = getRow(student.student_id), level = row ? row.level : 0, now = rules.levelByNumber(cfg, level);
    return {
      level, current: face(now),
      name: row ? row.name || '' : '', reason: row ? row.reason || '' : '', name_status: row ? row.name_status : 'none',
      approved_name: row ? row.approved_name || null : null, approved_reason: row ? row.approved_reason || null : null,
      teacher_note: row ? row.teacher_note || null : null,
      x_pct: row ? row.x_pct : null, y_pct: row ? row.y_pct : null, level_by: row ? row.level_by || null : null,
      next: nextFor(student, row, known),
      levels: cfg.levels.filter(l => l.how !== 'off').map(face), name_rule: cfg.name_rule,
      balance: points ? points.balance(student.student_id) : null
    };
  }
  // What a visitor sees: the level, and only a name and reason the teacher has approved
  function publicView(studentId) {
    if (!inPlay) return null;
    const row = getRow(studentId);
    if (!row || !row.level) return null;
    return Object.assign({ level: row.level, current: face(rules.levelByNumber(cfg, row.level)), name: row.approved_name || null, reason: row.approved_reason || null, x_pct: row.x_pct, y_pct: row.y_pct });
  }
  // For the world map and the teacher dashboard: every student's level, by student id
  function levelsFor() {
    const out = {};
    if (!inPlay) return out;
    query('SELECT student_id, level, approved_name, approved_reason, name, reason, name_status, submitted_at, level_by FROM island_settlements').forEach(r => {
      out[r.student_id] = { level: r.level, current: face(rules.levelByNumber(cfg, r.level)), name: r.approved_name || null, reason: r.approved_reason || null,
        name_removed: r.name_status === 'returned', named_at: r.submitted_at || null, level_by: r.level_by || null,
        waiting: r.level >= 1 && r.name_status === 'submitted' ? { name: r.name, reason: r.reason, submitted_at: r.submitted_at } : null };
    });
    return out;
  }

  // The wording a student sends: cleaned, with the first problem found (or null)
  function readPlace(body, need) {
    const b = body || {}, out = { problem: null };
    if (need.name || b.name !== undefined) { out.name = rules.clean(b.name, cfg.name_rule.max_chars + 20); out.problem = out.problem || rules.nameProblem(out.name, cfg.name_rule); }
    if (need.reason || b.reason !== undefined) { out.reason = rules.clean(b.reason, 400); out.problem = out.problem || rules.reasonProblem(out.reason, cfg.name_rule); }
    if (need.position || b.x_pct !== undefined || b.y_pct !== undefined) {
      const x = Number(b.x_pct), y = Number(b.y_pct);
      out.problem = out.problem || rules.positionProblem(b.x_pct === null || b.x_pct === undefined ? NaN : x, b.y_pct === null || b.y_pct === undefined ? NaN : y);
      out.x = Math.round(x * 100) / 100; out.y = Math.round(y * 100) / 100;
    }
    return out;
  }

  // ── STUDENT ───────────────────────────────────────────────────────────────
  app.get('/api/settlement/me', authenticateToken, (req, res) => {
    try {
      const me = studentOnly(req, res); if (!me) return;
      res.json({ settlement: mine(me) });
    } catch (e) { console.error('settlement/me:', e); res.status(500).json({ error: 'Could not load your settlement.' }); }
  });

  // Found the settlement: a place on the map, a name, a reason, and the price
  app.post('/api/settlement/found', authenticateToken, (req, res) => {
    try {
      const me = studentOnly(req, res); if (!me) return;
      const first = cfg.levels[0];
      if (!inPlay) return res.status(404).json({ error: 'Settlements are not open yet.' });
      const row = getRow(me.student_id);
      if (row && row.level >= 1) return res.status(409).json({ error: `You have already founded your ${rules.levelByNumber(cfg, row.level).name.toLowerCase()}.`, settlement: mine(me) });
      const list = rules.steps(cfg, first, factsFor(me, row, first));
      const missing = list.filter(s => !s.done);
      if (missing.length) return res.status(400).json({ error: 'Not yet. Still needed: ' + missing.map(s => s.label).join('; ') + '.', steps: list });
      const p = readPlace(req.body, { name: true, reason: true, position: true });
      if (p.problem) return res.status(400).json({ error: p.problem });
      if (first.price) {
        const paid = points.spend(me.student_id, first.price, 'settlement', `Founded the ${first.name.toLowerCase()} "${p.name}"`);
        if (!paid.ok) return res.status(400).json({ error: `You need ${paid.short_by} more point${paid.short_by === 1 ? '' : 's'} to found your ${first.name.toLowerCase()}.` });
      }
      ensureRow(me.student_id);
      run(`UPDATE island_settlements SET level = ?, name = ?, reason = ?, name_status = ?, approved_name = ?, approved_reason = ?, teacher_note = NULL, x_pct = ?, y_pct = ?,
             founded_at = CURRENT_TIMESTAMP, submitted_at = CURRENT_TIMESTAMP, level_at = CURRENT_TIMESTAMP, level_by = 'student', updated_at = CURRENT_TIMESTAMP
           WHERE student_id = ?`, [first.level, p.name, p.reason, needApproval ? 'submitted' : 'approved', needApproval ? null : p.name, needApproval ? null : p.reason, p.x, p.y, me.student_id]);
      res.json({ settlement: mine(me), spent: first.price || 0 });
    } catch (e) { console.error('settlement/found:', e); res.status(500).json({ error: 'Could not found your settlement. Try again.' }); }
  });

  // Move it, or change its name or reason. Moving is immediate. New wording goes to the
  // teacher; visitors keep seeing the last approved wording until it is approved.
  app.patch('/api/settlement', authenticateToken, (req, res) => {
    try {
      const me = studentOnly(req, res); if (!me) return;
      const row = getRow(me.student_id);
      if (!row || row.level < 1) return res.status(409).json({ error: 'Found your settlement first.' });
      // A place the teacher granted by hand has no name or spot yet: all three are needed the first time
      const firstTime = !row.name;
      const p = readPlace(req.body, { name: firstTime, reason: firstTime, position: firstTime });
      if (p.problem) return res.status(400).json({ error: p.problem });
      const sets = [], vals = [];
      if (p.x !== undefined) { sets.push('x_pct = ?', 'y_pct = ?'); vals.push(p.x, p.y); }
      const name = p.name !== undefined ? p.name : row.name, reason = p.reason !== undefined ? p.reason : row.reason;
      // A name the teacher removed has to change before it is sent again
      if (row.name_status === 'returned' && (p.name !== undefined || p.reason !== undefined) && name.toLowerCase() === (row.name || '').toLowerCase()) return res.status(400).json({ error: 'Your teacher asked for a different name. Choose another one from the myths.' });
      if (name !== row.name || reason !== row.reason) {
        const same = name === row.approved_name && reason === row.approved_reason;   // changed back to what is already approved
        const shown = same || !needApproval;                                         // names show at once unless approval is switched on
        sets.push('name = ?', 'reason = ?', 'name_status = ?', 'teacher_note = NULL'); vals.push(name, reason, shown ? 'approved' : 'submitted');
        if (shown) { sets.push('approved_name = ?', 'approved_reason = ?'); vals.push(name, reason); }
        if (!same) sets.push('submitted_at = CURRENT_TIMESTAMP');
      }
      if (sets.length) run(`UPDATE island_settlements SET ${sets.join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE student_id = ?`, [...vals, me.student_id]);
      res.json({ settlement: mine(me) });
    } catch (e) { console.error('settlement patch:', e); res.status(500).json({ error: 'Could not save. Try again.' }); }
  });

  // Take the next level when it is one the student buys (how: "buy" in town.json)
  app.post('/api/settlement/upgrade', authenticateToken, (req, res) => {
    try {
      const me = studentOnly(req, res); if (!me) return;
      const row = getRow(me.student_id), next = rules.nextLevel(cfg, row ? row.level : 0);
      if (!next || next.how !== 'buy') return res.status(409).json({ error: 'There is nothing to buy right now.' });
      const missing = rules.steps(cfg, next, factsFor(me, row, next)).filter(s => !s.done);
      if (missing.length) return res.status(400).json({ error: 'Not yet. Still needed: ' + missing.map(s => s.label).join('; ') + '.' });
      if (next.price) {
        const paid = points.spend(me.student_id, next.price, 'settlement', `Grew into a ${next.name.toLowerCase()}`);
        if (!paid.ok) return res.status(400).json({ error: `You need ${paid.short_by} more point${paid.short_by === 1 ? '' : 's'}.` });
      }
      run(`UPDATE island_settlements SET level = ?, level_at = CURRENT_TIMESTAMP, level_by = 'student', granted_from = NULL, updated_at = CURRENT_TIMESTAMP WHERE student_id = ?`, [next.level, me.student_id]);
      res.json({ settlement: mine(me), spent: next.price || 0 });
    } catch (e) { console.error('settlement/upgrade:', e); res.status(500).json({ error: 'Could not do that. Try again.' }); }
  });

  // ── TEACHER: remove a name with a note (action "return"), so the student tries again.
  //    Works on a name that is showing or one that is waiting. Visitors then see an unnamed
  //    place. "approve" is only needed when name_rule.approval is switched on. ──
  app.post('/api/teacher/settlement/:studentId/review', authenticateToken, (req, res) => {
    if (!isTeacher(req)) return res.status(403).json({ error: 'Teacher access required' });
    try {
      const student = getStudent(parseInt(req.params.studentId));
      const row = student ? getRow(student.student_id) : null;
      if (!row || !row.name) return res.status(404).json({ error: 'No settlement name found for that student.' });
      const { action } = req.body || {};
      const note = typeof (req.body || {}).note === 'string' ? req.body.note.replace(/\u0000/g, '').trim().slice(0, MAX_NOTE) : '';
      if (action !== 'approve' && action !== 'return') return res.status(400).json({ error: 'action must be approve or return' });
      if (action === 'approve' && row.name_status !== 'submitted') {
        if (row.name_status === 'approved') return res.json({ settlement: mine(student), already: true });
        return res.status(409).json({ error: 'This name is not waiting for approval.' });
      }
      if (action === 'return' && row.name_status === 'returned') return res.status(409).json({ error: 'This name has already been removed. The student has been asked for a new one.' });
      if (action === 'approve') {
        run(`UPDATE island_settlements SET name_status = 'approved', approved_name = name, approved_reason = reason, teacher_note = ?, reviewed_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
             WHERE student_id = ?`, [note || null, student.student_id]);
      } else {
        if (!note) return res.status(400).json({ error: 'Add a note telling the student what to change.' });
        run(`UPDATE island_settlements SET name_status = 'returned', approved_name = NULL, approved_reason = NULL, teacher_note = ?, reviewed_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE student_id = ?`, [note, student.student_id]);
      }
      res.json({ settlement: mine(student) });
    } catch (e) { console.error('settlement review:', e); res.status(500).json({ error: 'Could not save the review.' }); }
  });

  // ── TEACHER: grant a level by hand, or take a hand grant back ─────────────
  // { level: "town" }             the student holds at least that level from now on
  // { level: "town", undo: true } only undoes a grant made by hand; a level the
  //                               student earned or paid for is never taken away
  app.post('/api/teacher/settlement/:studentId/grant', authenticateToken, (req, res) => {
    if (!isTeacher(req)) return res.status(403).json({ error: 'Teacher access required' });
    try {
      const student = getStudent(parseInt(req.params.studentId));
      if (!student) return res.status(404).json({ error: 'Student not found' });
      const b = req.body || {}, target = rules.levelByKey(cfg, b.level);
      if (!inPlay || !target || target.how === 'off') return res.status(400).json({ error: 'That level is not switched on.' });
      const row = ensureRow(student.student_id);
      if (b.undo) {
        if (row.level_by !== 'teacher' || row.level !== target.level) return res.status(409).json({ error: `${student.name} did not get that level by hand, so there is nothing to take back.` });
        run(`UPDATE island_settlements SET level = ?, level_by = ?, granted_from = NULL, level_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE student_id = ?`,
          [row.granted_from || 0, row.founded_at ? 'student' : null, student.student_id]);
        // Back to no settlement at all: a name and place chosen for the hand-granted one go with it
        if (!row.granted_from) run(`UPDATE island_settlements SET name = NULL, reason = NULL, name_status = 'none', approved_name = NULL, approved_reason = NULL, teacher_note = NULL, x_pct = NULL, y_pct = NULL WHERE student_id = ?`, [student.student_id]);
        // (if the student has met every step in the meantime, the automatic grant gives it straight back)
        return res.json({ student, settlement: mine(student), undone: true });
      }
      if (row.level >= target.level) return res.json({ student, settlement: mine(student), already: true });
      run(`UPDATE island_settlements SET level = ?, level_by = 'teacher', granted_from = ?, granted_by = ?, level_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE student_id = ?`,
        [target.level, row.level, req.user.id || null, student.student_id]);
      res.json({ student, settlement: mine(student) });
    } catch (e) { console.error('settlement grant:', e); res.status(500).json({ error: 'Could not grant that.' }); }
  });

  // Test Period reset (called from routes/island.js)
  function resetPeriod(period) {
    const n = query('SELECT COUNT(*) AS n FROM island_settlements WHERE student_id IN (SELECT student_id FROM students WHERE class_period = ?)', [period])[0].n;
    run('DELETE FROM island_settlements WHERE student_id IN (SELECT student_id FROM students WHERE class_period = ?)', [period]);
    return n;
  }

  return { state, mine, publicView, levelsFor, refresh, resetPeriod, rules, config: cfg, inPlay, needApproval,
    // For the teacher dashboard, which already has the facts for the whole class
    stepsToward: (key, facts) => rules.steps(cfg, rules.levelByKey(cfg, key), facts), ready: rules.ready };
};
