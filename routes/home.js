// ============================================================================
// HOME — where a student lands after logging in (launch set, package P1)
// ----------------------------------------------------------------------------
// The island is the student's home screen. Because the game is live, the
// switch is per period: Test Period lands on the island by default, every
// other period keeps the old dashboard until the teacher turns the island on
// for it. Nothing in the old pages is edited; they are simply no longer linked
// for a period whose home is the island.
//
// Table: island_home_settings (class_period, island_home). No row = default.
// ============================================================================
const TEST_PERIOD = 'Test';
const ISLAND_HOME = '/island.html';
const OLD_HOME = '/hub.html';
const TEACHER_HOME = '/teacher.html';

module.exports = function registerHomeRoutes(app, deps) {
  const { authenticateToken, query, run } = deps;

  const isTeacher = req => req.user && req.user.type === 'teacher';

  // Is the island this period's home screen? Test Period: yes unless turned off.
  function isIslandHome(period) {
    if (!period) return false;
    const row = query('SELECT island_home FROM island_home_settings WHERE class_period = ?', [period])[0];
    if (row) return row.island_home === 1;
    return period === TEST_PERIOD;
  }
  function knownPeriods() {
    return query('SELECT DISTINCT class_period FROM students WHERE class_period IS NOT NULL ORDER BY class_period')
      .map(r => r.class_period);
  }

  // ── Anyone logged in: where is my home screen? ────────────────────────────
  app.get('/api/home', authenticateToken, (req, res) => {
    try {
      if (isTeacher(req)) return res.json({ type: 'teacher', home: TEACHER_HOME, island_home: false });
      const me = query('SELECT class_period FROM students WHERE student_id = ?', [req.user.id])[0];
      if (!me) return res.status(404).json({ error: 'Student not found' });
      const island = isIslandHome(me.class_period);
      res.json({ type: 'student', home: island ? ISLAND_HOME : OLD_HOME, island_home: island });
    } catch (e) { console.error('home:', e); res.status(500).json({ error: 'Could not find your home screen.' }); }
  });

  // ── Teacher: see and set the home screen for each period ──────────────────
  // Whose login is this? For the name at the top of each student page (public/js/who.js)
  app.get('/api/whoami', authenticateToken, (req, res) => {
    try {
      if (req.user.type === 'teacher') return res.json({ type: 'teacher', name: 'Teacher', period: null });
      const me = query('SELECT name, class_period FROM students WHERE student_id = ?', [req.user.id])[0];
      if (!me) return res.status(404).json({ error: 'Student not found' });
      res.json({ type: 'student', name: me.name, period: me.class_period });
    } catch (e) { console.error('whoami:', e); res.status(500).json({ error: 'Could not look up this login.' }); }
  });

  app.get('/api/teacher/home', authenticateToken, (req, res) => {
    if (!isTeacher(req)) return res.status(403).json({ error: 'Teacher access required' });
    try {
      res.json({ periods: knownPeriods().map(p => ({ class_period: p, island_home: isIslandHome(p) })) });
    } catch (e) { console.error('teacher home:', e); res.status(500).json({ error: 'Could not load home screen settings.' }); }
  });

  app.post('/api/teacher/home', authenticateToken, (req, res) => {
    if (!isTeacher(req)) return res.status(403).json({ error: 'Teacher access required' });
    try {
      const body = req.body || {};
      const period = typeof body.class_period === 'string' ? body.class_period : '';
      if (!knownPeriods().includes(period)) return res.status(400).json({ error: 'Choose a period that has students.' });
      if (typeof body.island_home !== 'boolean') return res.status(400).json({ error: 'island_home must be true or false.' });
      const value = body.island_home ? 1 : 0;
      const exists = query('SELECT 1 FROM island_home_settings WHERE class_period = ?', [period])[0];
      if (exists) run('UPDATE island_home_settings SET island_home = ?, updated_at = CURRENT_TIMESTAMP WHERE class_period = ?', [value, period]);
      else run('INSERT INTO island_home_settings (class_period, island_home) VALUES (?, ?)', [period, value]);
      res.json({ class_period: period, island_home: isIslandHome(period) });
    } catch (e) { console.error('teacher home set:', e); res.status(500).json({ error: 'Could not save the home screen setting.' }); }
  });

  return { isIslandHome };
};
