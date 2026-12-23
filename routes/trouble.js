// ============================================================================
// FOUNDING TROUBLE — launch set, package P3
// ----------------------------------------------------------------------------
// Every island starts with a problem to resolve: one or two sentences on what
// is wrong there (a curse, something stolen, a thing asleep under the
// mountain). The student writes it, the teacher approves it or returns it with
// a note, and the approved text is shown at the top of the island to everyone
// who may see that island.
//
// Status flow, the same as a story pin:
//   draft -> submitted -> approved
//                \-> returned -> (edit) -> submitted ...
// An approved trouble can be revised. While the new wording waits for the
// teacher, visitors keep seeing the last approved wording (approved_body).
//
// Table: island_troubles, one row per student.
// ============================================================================
const MIN_WORDS = 8;
const MAX_WORDS = 60;
const MAX_CHARS = 500;
const MAX_NOTE = 1000;

const countWords = t => (t || '').trim().split(/\s+/).filter(Boolean).length;
function cleanBody(v) {
  return typeof v === 'string' ? v.replace(/\u0000/g, '').replace(/\s+/g, ' ').trim().slice(0, MAX_CHARS) : '';
}
// Why this text can't be submitted yet (null when it can)
function troubleProblem(body) {
  const n = countWords(body);
  if (n === 0) return 'Write what is wrong on your island.';
  if (n < MIN_WORDS) return `Say a little more: at least ${MIN_WORDS} words (you have ${n}).`;
  if (n > MAX_WORDS) return `Keep it to one or two sentences: ${MAX_WORDS} words at most (you have ${n}).`;
  return null;
}

// What the map and the founding trouble are worth together: "milestones" in content/island_quests.json
function foundingPointsFromFile() {
  try {
    const data = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '..', 'content', 'island_quests.json'), 'utf8'));
    const n = ((data.milestones || {}).map_and_trouble || {}).points;
    return Number.isInteger(n) && n > 0 ? n : 0;
  } catch (e) { console.error('founding points could not be read from island_quests.json:', e.message); return 0; }
}
const FOUNDING_CATEGORY = 'map_and_trouble';

module.exports = function registerTroubleRoutes(app, deps) {
  const { authenticateToken, query, run, points } = deps;
  const FOUNDING_POINTS = foundingPointsFromFile();

  // P8: the map and the founding trouble are one piece of work and pay once, together, when the map
  // is uploaded and the founding trouble has been approved. The ledger is the record: a student with
  // a map_and_trouble row has been paid, so asking again never pays twice. `known` saves the reads
  // when the caller already has the facts.
  //   returns { points, paid, just_paid }   (null when no points are set or points are not in play)
  function payFounding(studentId, known) {
    if (!points || !FOUNDING_POINTS) return null;
    const k = known || {};
    const out = { points: FOUNDING_POINTS, paid: false, just_paid: false };
    const approved = k.trouble_approved !== undefined ? !!k.trouble_approved : !!approvedText(studentId);
    if (!approved) return out;
    const hasMap = k.has_map !== undefined ? !!k.has_map
      : query(`SELECT 1 FROM students WHERE student_id = ? AND map_image IS NOT NULL AND map_image != ''`, [studentId]).length > 0;
    if (!hasMap) return out;
    out.paid = query('SELECT 1 FROM student_point_ledger WHERE student_id = ? AND category = ? LIMIT 1', [studentId, FOUNDING_CATEGORY]).length > 0;
    if (!out.paid) {
      points.award(studentId, FOUNDING_POINTS, FOUNDING_CATEGORY, 'Island map uploaded and founding trouble approved');
      out.paid = true; out.just_paid = true;
    }
    return out;
  }
  const isTeacher = req => req.user && req.user.type === 'teacher';
  const getRow = studentId => query('SELECT * FROM island_troubles WHERE student_id = ?', [studentId])[0] || null;
  const getStudent = id => query('SELECT student_id, name, class_period, alliance_id FROM students WHERE student_id = ?', [id])[0] || null;

  // Everything the author (or the teacher) may see
  function mine(studentId) {
    const r = getRow(studentId);
    return {
      status: r ? r.status : 'none', body: r ? r.body || '' : '', approved_body: r ? r.approved_body || null : null,
      teacher_note: r ? r.teacher_note || null : null,
      min_words: MIN_WORDS, max_words: MAX_WORDS, max_chars: MAX_CHARS
    };
  }
  // What a visitor sees: only wording the teacher has approved
  function approvedText(studentId) {
    const r = getRow(studentId);
    return r && r.approved_body ? r.approved_body : null;
  }
  const studentOnly = (req, res) => {
    if (req.user.type !== 'student') { res.status(403).json({ error: 'Students only' }); return null; }
    const me = getStudent(req.user.id);
    if (!me) { res.status(404).json({ error: 'Student not found' }); return null; }
    return me;
  };

  // ── STUDENT: read mine ────────────────────────────────────────────────────
  app.get('/api/island/trouble', authenticateToken, (req, res) => {
    try {
      const me = studentOnly(req, res); if (!me) return;
      res.json({ trouble: mine(me.student_id) });
    } catch (e) { console.error('trouble get:', e); res.status(500).json({ error: 'Could not load your founding trouble.' }); }
  });

  // ── STUDENT: save my wording (a draft; nothing is sent to the teacher yet) ─
  app.put('/api/island/trouble', authenticateToken, (req, res) => {
    try {
      const me = studentOnly(req, res); if (!me) return;
      const body = cleanBody((req.body || {}).body);
      const row = getRow(me.student_id);
      if (row && row.status === 'submitted') return res.status(409).json({ error: 'Your founding trouble is with your teacher. You can change it once it comes back.' });
      if (!row) {
        run(`INSERT INTO island_troubles (student_id, class_period, body, status) VALUES (?, ?, ?, 'draft')`, [me.student_id, me.class_period, body]);
      } else if (row.approved_body && body === row.approved_body && row.status !== 'returned') {
        // The wording matches what is already approved: nothing to review
        run(`UPDATE island_troubles SET body = ?, status = 'approved', updated_at = CURRENT_TIMESTAMP WHERE student_id = ?`, [body, me.student_id]);
      } else {
        // Editing a returned or approved trouble makes it a draft again; the approved wording stays on show
        run(`UPDATE island_troubles SET body = ?, status = CASE WHEN status = 'returned' THEN 'returned' ELSE 'draft' END,
             class_period = ?, updated_at = CURRENT_TIMESTAMP WHERE student_id = ?`, [body, me.class_period, me.student_id]);
      }
      res.json({ trouble: mine(me.student_id) });
    } catch (e) { console.error('trouble save:', e); res.status(500).json({ error: 'Could not save. Try again.' }); }
  });

  // ── STUDENT: send it to the teacher ───────────────────────────────────────
  app.post('/api/island/trouble/submit', authenticateToken, (req, res) => {
    try {
      const me = studentOnly(req, res); if (!me) return;
      const row = getRow(me.student_id);
      if (row && row.status === 'submitted') return res.json({ trouble: mine(me.student_id), already: true });
      if (row && row.status === 'approved') return res.status(409).json({ error: 'Your founding trouble is already approved. Change the wording first if you want to revise it.' });
      const problem = troubleProblem(row ? row.body : '');
      if (problem) return res.status(400).json({ error: problem });
      run(`UPDATE island_troubles SET status = 'submitted', submitted_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE student_id = ?`, [me.student_id]);
      res.json({ trouble: mine(me.student_id) });
    } catch (e) { console.error('trouble submit:', e); res.status(500).json({ error: 'Could not submit. Try again.' }); }
  });

  // ── TEACHER: founding troubles waiting for approval ───────────────────────
  app.get('/api/teacher/island/troubles', authenticateToken, (req, res) => {
    if (!isTeacher(req)) return res.status(403).json({ error: 'Teacher access required' });
    try {
      const period = req.query.period || null;
      const rows = query(
        `SELECT t.student_id, t.body, t.approved_body, t.submitted_at, s.name AS student_name, s.class_period, a.alliance_name AS crew_name
         FROM island_troubles t
         JOIN students s ON s.student_id = t.student_id
         LEFT JOIN alliances a ON a.alliance_id = s.alliance_id
         WHERE t.status = 'submitted' AND (s.is_ghost = 0 OR s.is_ghost IS NULL) ${period ? 'AND s.class_period = ?' : ''}
         ORDER BY t.submitted_at, t.student_id`, period ? [period] : []);
      res.json({ troubles: rows.map(r => Object.assign(r, { word_count: countWords(r.body) })) });
    } catch (e) { console.error('trouble queue:', e); res.status(500).json({ error: 'Could not load the founding troubles.' }); }
  });

  // ── TEACHER: approve, or return with a note ───────────────────────────────
  app.post('/api/teacher/island/troubles/:studentId/review', authenticateToken, (req, res) => {
    if (!isTeacher(req)) return res.status(403).json({ error: 'Teacher access required' });
    try {
      const studentId = parseInt(req.params.studentId);
      const row = getRow(studentId);
      if (!row) return res.status(404).json({ error: 'No founding trouble found for that student.' });
      const { action } = req.body || {};
      const note = typeof (req.body || {}).note === 'string' ? req.body.note.replace(/\u0000/g, '').trim().slice(0, MAX_NOTE) : '';
      if (action !== 'approve' && action !== 'return') return res.status(400).json({ error: 'action must be approve or return' });
      if (row.status !== 'submitted') {
        if (action === 'approve' && row.status === 'approved') return res.json({ trouble: mine(studentId), already: true });
        return res.status(409).json({ error: 'This founding trouble is not waiting for approval.' });
      }
      let founding = null;
      if (action === 'approve') {
        run(`UPDATE island_troubles SET status = 'approved', approved_body = body, teacher_note = ?, reviewed_at = CURRENT_TIMESTAMP,
             approved_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE student_id = ?`, [note || null, studentId]);
        founding = payFounding(studentId, { trouble_approved: true });
      } else {
        if (!note) return res.status(400).json({ error: 'Add a note telling the student what to change.' });
        run(`UPDATE island_troubles SET status = 'returned', teacher_note = ?, reviewed_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
             WHERE student_id = ?`, [note, studentId]);
      }
      res.json({ trouble: mine(studentId), points_awarded: founding && founding.just_paid ? founding.points : 0 });
    } catch (e) { console.error('trouble review:', e); res.status(500).json({ error: 'Could not save the review.' }); }
  });

  // How many are waiting for the teacher (for the count on the teacher dashboard)
  function waitingCount() {
    return query(`SELECT t.student_id FROM island_troubles t JOIN students s ON s.student_id = t.student_id
                  WHERE t.status = 'submitted' AND (s.is_ghost = 0 OR s.is_ghost IS NULL)`).length;
  }
  // For "what to do next" on the island
  function troubleState(studentId) {
    const r = getRow(studentId);
    return { status: r ? r.status : 'none', has_approved: !!(r && r.approved_body) };
  }
  // Test Period reset (called from routes/island.js)
  function resetPeriod(period) {
    const n = query('SELECT COUNT(*) AS n FROM island_troubles WHERE student_id IN (SELECT student_id FROM students WHERE class_period = ?)', [period])[0].n;
    run('DELETE FROM island_troubles WHERE student_id IN (SELECT student_id FROM students WHERE class_period = ?)', [period]);
    return n;
  }

  return { mine, approvedText, troubleState, waitingCount, resetPeriod, troubleProblem, payFounding, FOUNDING_POINTS, MIN_WORDS, MAX_WORDS };
};
module.exports.troubleProblem = troubleProblem;
module.exports.countWords = countWords;
