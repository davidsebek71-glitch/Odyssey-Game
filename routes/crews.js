// ============================================================================
// CREWS — launch set, package P2
// ----------------------------------------------------------------------------
// A crew is the student-facing name for an alliance: three or four students
// who playtest each other's islands. Crews use the existing membership data
// (students.alliance_id, alliances, alliance_invitations); nothing about them
// is competitive.
//
//   Students: start a crew, invite a classmate, accept or decline, leave.
//   Teacher:  see every crew in a period, move a student, lock the crews.
//
// Rules:
//   - A crew holds at most MAX_CREW real students. Ghost players never count
//     and are never shown.
//   - Everyone in a crew is in the same period.
//   - A crew with no students left is marked disbanded (its name is free again).
//   - When the teacher locks a period's crews, students can no longer start,
//     invite, join or leave; the teacher can still move students.
//
// Table: crew_settings (class_period, locked). No row = unlocked.
// ============================================================================
const MAX_CREW = 4;
const MIN_CREW = 3;          // shown as guidance; a smaller crew is allowed while it forms
const NAME_MIN = 3, NAME_MAX = 40;

function cleanName(v) {
  if (typeof v !== 'string') return '';
  return v.replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim();
}

module.exports = function registerCrewRoutes(app, deps) {
  const { authenticateToken, query, run } = deps;

  const REAL = '(is_ghost = 0 OR is_ghost IS NULL)';
  const isTeacher = req => req.user && req.user.type === 'teacher';
  const getStudent = id => query(
    'SELECT student_id, name, class_period, alliance_id, is_ghost FROM students WHERE student_id = ?', [id])[0] || null;
  const getCrew = id => id ? (query(
    'SELECT alliance_id, alliance_name, class_period FROM alliances WHERE alliance_id = ? AND (is_disbanded = 0 OR is_disbanded IS NULL)', [id])[0] || null) : null;
  const members = crewId => query(
    `SELECT student_id, name FROM students WHERE alliance_id = ? AND ${REAL} ORDER BY name`, [crewId]);
  const isLocked = period => {
    const row = period ? query('SELECT locked FROM crew_settings WHERE class_period = ?', [period])[0] : null;
    return !!(row && row.locked === 1);
  };
  const crewOut = c => { const m = members(c.alliance_id); return { crew_id: c.alliance_id, name: c.alliance_name, members: m, size: m.length, has_room: m.length < MAX_CREW }; };

  function nameProblem(name) {
    if (name.length < NAME_MIN) return `A crew name needs at least ${NAME_MIN} letters.`;
    if (name.length > NAME_MAX) return `A crew name can be at most ${NAME_MAX} letters.`;
    const taken = query('SELECT alliance_name FROM alliances WHERE (is_disbanded = 0 OR is_disbanded IS NULL)')
      .some(a => (a.alliance_name || '').trim().toLowerCase() === name.toLowerCase());
    return taken ? 'Another crew already has that name. Choose a different one.' : null;
  }
  function createCrew(name, period) {
    run('INSERT INTO alliances (alliance_name, class_period, buildings_owned) VALUES (?, ?, ?)', [name, period, '[]']);
    return query('SELECT alliance_id, alliance_name, class_period FROM alliances WHERE alliance_name = ? AND class_period = ? ORDER BY alliance_id DESC LIMIT 1', [name, period])[0];
  }
  // Put a student in a crew (or in none) and tidy up what that leaves behind
  function setCrew(studentId, crewId) {
    const before = getStudent(studentId).alliance_id;
    run('UPDATE students SET alliance_id = ? WHERE student_id = ?', [crewId || null, studentId]);
    if (crewId) run(`UPDATE alliance_invitations SET status = 'cancelled' WHERE invited_student_id = ? AND status = 'pending'`, [studentId]);
    if (before && before !== crewId) closeIfEmpty(before);
  }
  function closeIfEmpty(crewId) {
    if (members(crewId).length > 0) return;
    // Ghost players left in an empty crew go back to the pool
    run('UPDATE students SET alliance_id = NULL WHERE alliance_id = ? AND is_ghost = 1', [crewId]);
    run('UPDATE alliances SET is_disbanded = 1 WHERE alliance_id = ?', [crewId]);
    run(`UPDATE alliance_invitations SET status = 'cancelled' WHERE alliance_id = ? AND status = 'pending'`, [crewId]);
  }
  const studentOnly = (req, res) => {
    if (req.user.type !== 'student') { res.status(403).json({ error: 'Students only' }); return null; }
    const me = getStudent(req.user.id);
    if (!me) { res.status(404).json({ error: 'Student not found' }); return null; }
    return me;
  };
  // Students change crews themselves only while the period's crews are unlocked
  const unlockedOnly = (me, res) => {
    if (!isLocked(me.class_period)) return true;
    res.status(403).json({ error: 'Crews are set for now. Ask your teacher if something needs to change.' });
    return false;
  };

  // What the island needs to know about a student's crew (used by "what to do next")
  function crewState(studentId) {
    const me = getStudent(studentId);
    if (!me) return { has_crew: false, locked: false, invitations: 0 };
    const crew = getCrew(me.alliance_id);
    // Open invitations from crews that still exist, with who sent each one (shown on the island)
    const from = crew ? [] : query(
      `SELECT i.alliance_id, s.name AS invited_by FROM alliance_invitations i JOIN students s ON s.student_id = i.inviter_student_id
       WHERE i.invited_student_id = ? AND i.status = 'pending' ORDER BY i.invitation_id`, [studentId])
      .map(i => { const c = getCrew(i.alliance_id); return c ? { crew_name: c.alliance_name, invited_by: i.invited_by } : null; })
      .filter(Boolean);
    return { has_crew: !!crew, crew_name: crew ? crew.alliance_name : null, locked: isLocked(me.class_period),
      invitations: from.length, invitation_from: from };
  }

  // ── STUDENT: my crew, my invitations, who I can invite ────────────────────
  app.get('/api/crew', authenticateToken, (req, res) => {
    try {
      const me = studentOnly(req, res); if (!me) return;
      const crew = getCrew(me.alliance_id);
      const locked = isLocked(me.class_period);
      const out = { me: { student_id: me.student_id, name: me.name, class_period: me.class_period }, locked,
        max_size: MAX_CREW, min_size: MIN_CREW, crew: null, invitations: [], can_invite: [], sent: [] };
      if (crew) {
        out.crew = crewOut(crew);
        out.sent = query(
          `SELECT i.invitation_id, s.student_id, s.name FROM alliance_invitations i JOIN students s ON s.student_id = i.invited_student_id
           WHERE i.alliance_id = ? AND i.status = 'pending' ORDER BY s.name`, [crew.alliance_id]);
        if (!locked && out.crew.has_room) {
          const asked = new Set(out.sent.map(s => s.student_id));
          out.can_invite = query(
            `SELECT student_id, name FROM students WHERE alliance_id IS NULL AND class_period = ? AND student_id != ? AND ${REAL} ORDER BY name`,
            [me.class_period, me.student_id]).filter(s => !asked.has(s.student_id));
        }
      } else {
        out.invitations = query(
          `SELECT i.invitation_id, i.alliance_id, s.name AS invited_by FROM alliance_invitations i JOIN students s ON s.student_id = i.inviter_student_id
           WHERE i.invited_student_id = ? AND i.status = 'pending' ORDER BY i.invitation_id`, [me.student_id])
          .map(i => { const c = getCrew(i.alliance_id); return c ? { invitation_id: i.invitation_id, invited_by: i.invited_by, crew: crewOut(c) } : null; })
          .filter(Boolean);
      }
      res.json(out);
    } catch (e) { console.error('crew:', e); res.status(500).json({ error: 'Could not load your crew.' }); }
  });

  // ── STUDENT: start a crew ─────────────────────────────────────────────────
  app.post('/api/crew', authenticateToken, (req, res) => {
    try {
      const me = studentOnly(req, res); if (!me) return;
      if (!unlockedOnly(me, res)) return;
      if (getCrew(me.alliance_id)) return res.status(400).json({ error: 'You are already in a crew.' });
      const name = cleanName((req.body || {}).name);
      const problem = nameProblem(name);
      if (problem) return res.status(400).json({ error: problem });
      const crew = createCrew(name, me.class_period);
      setCrew(me.student_id, crew.alliance_id);
      res.json({ crew: crewOut(crew) });
    } catch (e) { console.error('crew start:', e); res.status(500).json({ error: 'Could not start the crew.' }); }
  });

  // ── STUDENT: invite a classmate who has no crew ───────────────────────────
  app.post('/api/crew/invite', authenticateToken, (req, res) => {
    try {
      const me = studentOnly(req, res); if (!me) return;
      if (!unlockedOnly(me, res)) return;
      const crew = getCrew(me.alliance_id);
      if (!crew) return res.status(400).json({ error: 'Start or join a crew before inviting someone.' });
      if (members(crew.alliance_id).length >= MAX_CREW) return res.status(400).json({ error: `Your crew is full (${MAX_CREW} is the most).` });
      const other = getStudent(parseInt((req.body || {}).student_id));
      if (!other || other.is_ghost === 1 || other.class_period !== me.class_period) return res.status(404).json({ error: 'That student is not in your class.' });
      if (other.student_id === me.student_id) return res.status(400).json({ error: 'You are already in this crew.' });
      if (getCrew(other.alliance_id)) return res.status(400).json({ error: `${other.name} is already in a crew.` });
      const pending = query(`SELECT 1 FROM alliance_invitations WHERE alliance_id = ? AND invited_student_id = ? AND status = 'pending'`,
        [crew.alliance_id, other.student_id]);
      if (pending.length) return res.status(400).json({ error: `${other.name} already has an invitation from your crew.` });
      run(`INSERT INTO alliance_invitations (alliance_id, inviter_student_id, invited_student_id, status) VALUES (?, ?, ?, 'pending')`,
        [crew.alliance_id, me.student_id, other.student_id]);
      res.json({ invited: { student_id: other.student_id, name: other.name } });
    } catch (e) { console.error('crew invite:', e); res.status(500).json({ error: 'Could not send the invitation.' }); }
  });

  // ── STUDENT: accept or decline an invitation ──────────────────────────────
  app.post('/api/crew/invitations/:id', authenticateToken, (req, res) => {
    try {
      const me = studentOnly(req, res); if (!me) return;
      const accept = (req.body || {}).accept;
      if (typeof accept !== 'boolean') return res.status(400).json({ error: 'accept must be true or false.' });
      const inv = query(`SELECT * FROM alliance_invitations WHERE invitation_id = ? AND invited_student_id = ? AND status = 'pending'`,
        [parseInt(req.params.id), me.student_id])[0];
      if (!inv) return res.status(404).json({ error: 'That invitation is no longer open.' });
      if (!accept) {
        run(`UPDATE alliance_invitations SET status = 'declined', responded_at = CURRENT_TIMESTAMP WHERE invitation_id = ?`, [inv.invitation_id]);
        return res.json({ joined: false });
      }
      if (!unlockedOnly(me, res)) return;
      if (getCrew(me.alliance_id)) return res.status(400).json({ error: 'You are already in a crew. Leave it first.' });
      const crew = getCrew(inv.alliance_id);
      if (!crew || crew.class_period !== me.class_period) {
        run(`UPDATE alliance_invitations SET status = 'cancelled' WHERE invitation_id = ?`, [inv.invitation_id]);
        return res.status(400).json({ error: 'That crew is no longer there.' });
      }
      if (members(crew.alliance_id).length >= MAX_CREW) return res.status(400).json({ error: `${crew.alliance_name} is full now.` });
      run(`UPDATE alliance_invitations SET status = 'accepted', responded_at = CURRENT_TIMESTAMP WHERE invitation_id = ?`, [inv.invitation_id]);
      setCrew(me.student_id, crew.alliance_id);
      res.json({ joined: true, crew: crewOut(crew) });
    } catch (e) { console.error('crew respond:', e); res.status(500).json({ error: 'Could not answer the invitation.' }); }
  });

  // ── STUDENT: leave my crew ────────────────────────────────────────────────
  app.post('/api/crew/leave', authenticateToken, (req, res) => {
    try {
      const me = studentOnly(req, res); if (!me) return;
      if (!unlockedOnly(me, res)) return;
      if (!getCrew(me.alliance_id)) return res.status(400).json({ error: 'You are not in a crew.' });
      setCrew(me.student_id, null);
      res.json({ left: true });
    } catch (e) { console.error('crew leave:', e); res.status(500).json({ error: 'Could not leave the crew.' }); }
  });

  // ── TEACHER: every crew in a period, and who has none ─────────────────────
  app.get('/api/teacher/crews', authenticateToken, (req, res) => {
    if (!isTeacher(req)) return res.status(403).json({ error: 'Teacher access required' });
    try {
      const period = req.query.period;
      if (!period) return res.status(400).json({ error: 'period required' });
      const crews = query(
        `SELECT alliance_id, alliance_name, class_period FROM alliances WHERE class_period = ? AND (is_disbanded = 0 OR is_disbanded IS NULL) ORDER BY alliance_name`,
        [period]).map(crewOut);
      const inCrew = new Set(crews.flatMap(c => c.members.map(m => m.student_id)));
      const without = query(`SELECT student_id, name FROM students WHERE class_period = ? AND ${REAL} ORDER BY name`, [period])
        .filter(s => !inCrew.has(s.student_id));
      res.json({ period, locked: isLocked(period), max_size: MAX_CREW, min_size: MIN_CREW, crews, without_crew: without });
    } catch (e) { console.error('teacher crews:', e); res.status(500).json({ error: 'Could not load the crews.' }); }
  });

  // ── TEACHER: move a student to a crew, to a new crew, or out of any crew ──
  // body: { student_id, crew_id }  or  { student_id, new_crew_name }  or  { student_id, crew_id: null }
  app.post('/api/teacher/crews/move', authenticateToken, (req, res) => {
    if (!isTeacher(req)) return res.status(403).json({ error: 'Teacher access required' });
    try {
      const body = req.body || {};
      const student = getStudent(parseInt(body.student_id));
      if (!student || student.is_ghost === 1) return res.status(404).json({ error: 'Student not found.' });
      if (typeof body.new_crew_name === 'string') {
        const name = cleanName(body.new_crew_name);
        const problem = nameProblem(name);
        if (problem) return res.status(400).json({ error: problem });
        const crew = createCrew(name, student.class_period);
        setCrew(student.student_id, crew.alliance_id);
        return res.json({ student_id: student.student_id, crew: crewOut(crew) });
      }
      if (body.crew_id === null) { setCrew(student.student_id, null); return res.json({ student_id: student.student_id, crew: null }); }
      const crew = getCrew(parseInt(body.crew_id));
      if (!crew) return res.status(404).json({ error: 'Crew not found.' });
      if (crew.class_period !== student.class_period) return res.status(400).json({ error: `${student.name} is in Period ${student.class_period}; that crew is in Period ${crew.class_period}.` });
      if (student.alliance_id === crew.alliance_id) return res.json({ student_id: student.student_id, crew: crewOut(crew) });
      if (members(crew.alliance_id).length >= MAX_CREW) return res.status(400).json({ error: `${crew.alliance_name} already has ${MAX_CREW} students.` });
      setCrew(student.student_id, crew.alliance_id);
      res.json({ student_id: student.student_id, crew: crewOut(crew) });
    } catch (e) { console.error('teacher crew move:', e); res.status(500).json({ error: 'Could not move the student.' }); }
  });

  // ── TEACHER: lock or unlock a period's crews ──────────────────────────────
  app.post('/api/teacher/crews/lock', authenticateToken, (req, res) => {
    if (!isTeacher(req)) return res.status(403).json({ error: 'Teacher access required' });
    try {
      const body = req.body || {};
      const period = typeof body.class_period === 'string' ? body.class_period : '';
      const known = query('SELECT 1 FROM students WHERE class_period = ? LIMIT 1', [period]).length > 0;
      if (!known) return res.status(400).json({ error: 'Choose a period that has students.' });
      if (typeof body.locked !== 'boolean') return res.status(400).json({ error: 'locked must be true or false.' });
      const value = body.locked ? 1 : 0;
      if (query('SELECT 1 FROM crew_settings WHERE class_period = ?', [period]).length) {
        run('UPDATE crew_settings SET locked = ?, updated_at = CURRENT_TIMESTAMP WHERE class_period = ?', [value, period]);
      } else {
        run('INSERT INTO crew_settings (class_period, locked) VALUES (?, ?)', [period, value]);
      }
      res.json({ class_period: period, locked: isLocked(period) });
    } catch (e) { console.error('teacher crew lock:', e); res.status(500).json({ error: 'Could not save the lock.' }); }
  });

  return { crewState, isLocked, MAX_CREW, MIN_CREW };
};
