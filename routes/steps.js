// ============================================================================
// ISLAND STEPS — a student's own step of their island, saved in the game
// ----------------------------------------------------------------------------
// One step = a named place on the student's map, a story part, one puzzle, a
// hint, and what the player carries forward. The form is public/step_builder.html;
// its content is content/step_templates.json; every rule is a pure function in
// public/js/step_rules.js, used by the page and by this file alike.
//
// Table island_steps, one row per student and week:
//   data    the working draft: whatever the student last typed (saved as they type)
//   live    the last version whose author opened their own lock. This is the
//           version the teacher reads and approves, and the one players will get.
//   status  draft → submitted → approved, or returned → submitted again.
//
// Editing never un-approves a step [David, December 20, 2026]. Changes go into
// `data`; they replace `live` only when the author opens their own lock again,
// and the status stays as it was.
//
//   GET  /api/steps/mine[?map=1]            the student's state (template, unlock, step)
//   PUT  /api/steps/mine/:week              { data }     save the working draft
//   POST /api/steps/mine/:week/solve        { attempt }  the author opens their own lock
//   POST /api/steps/mine/:week/submit                    send it to the teacher
//   GET  /api/teacher/steps?period=         every step in a period
//   POST /api/teacher/steps/:id/review      { action: 'approve' | 'return', note }
//
// "students" in the content file says who may use it: 'off', 'test' (Test Period
// only) or 'everyone'.
// ============================================================================
const fs = require('fs');
const path = require('path');
const R = require('../public/js/step_rules');

const TEST_PERIOD = 'Test';
const MAX_BODY_CHARS = 700000;   // a step with a photo of a drawing, as JSON

function load() {
  try { return JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'content', 'step_templates.json'), 'utf8')); }
  catch (e) { console.error('❌ step_templates.json could not be read:', e.message); return null; }
}
const parse = text => { try { return text ? JSON.parse(text) : null; } catch (e) { return null; } };

module.exports = function registerStepRoutes(app, deps) {
  const { authenticateToken, query, run, gods } = deps;
  const file = load();
  // Week 1 is the only template so far. A later week adds its own entry here.
  const templates = file ? { 1: file.week1 } : {};
  const weekOf = v => { const n = parseInt(v, 10); return templates[n] ? n : null; };

  const getStudent = id => query('SELECT student_id, name, class_period FROM students WHERE student_id = ?', [id])[0] || null;
  const openTo = period => !!file && (file.students === 'everyone' || (file.students === 'test' && period === TEST_PERIOD));
  const rowFor = (studentId, week) => query('SELECT * FROM island_steps WHERE student_id = ? AND week = ?', [studentId, week])[0] || null;

  // "Finish two myths": the gods of this week's readings the student has won, against how many are needed
  function unlock(student, week) {
    const rule = (templates[week] || {}).unlock || { gods: [], need: 0 };
    // For each myth: its god, whether the quiz is passed, and whether one more thing (any other way of winning the god) is done
    const mine = {}; (gods ? gods.mine(student).gods : []).forEach(g => { mine[g.key] = g; });
    const list = rule.gods.map(k => { const g = mine[k] || { name: k, won: false, ways: [] };
      return { key: k, name: g.name, won: !!g.won, quiz: g.ways.some(w => w.way === 'quiz' && w.done), other: g.ways.some(w => w.way !== 'quiz' && w.done) }; });
    const done = list.filter(g => g.won).length;
    return { need: rule.need, done, gods: list, unlocked: done >= rule.need };
  }
  // The kinds of puzzle already used on this student's other weeks' live steps
  const usedKinds = (studentId, week) => query('SELECT live FROM island_steps WHERE student_id = ? AND week != ? AND live IS NOT NULL', [studentId, week])
    .map(r => (parse(r.live) || {}).type).filter(Boolean);
  const allowedKinds = (studentId, week) => R.choices(file.opens, file.types, week, usedKinds(studentId, week));

  // A row as the student sees it
  function stepOut(row, t, allowed) {
    if (!row) return null;
    const data = parse(row.data) || {}, live = parse(row.live), same = !!live && JSON.stringify(live) === JSON.stringify(data);
    const checks = R.check(Object.assign({}, data, { tested: same }), t, allowed);
    return { step_id: row.step_id, week: row.week, status: row.status, data, tested: same, has_live: !!live, changed: !!live && !same,
      left: checks.filter(c => !c.ok && c.key !== 'tested').length, note: row.status === 'returned' ? row.review_note || '' : '',
      updated_at: row.updated_at, submitted_at: row.submitted_at, reviewed_at: row.reviewed_at };
  }
  function stateFor(student, week, withMap) {
    const t = templates[week], un = unlock(student, week), allowed = allowedKinds(student.student_id, week);
    const out = { open: true, week, unlock: un, allowed, step: stepOut(rowFor(student.student_id, week), t, allowed) };
    if (withMap) {
      const m = query('SELECT map_image FROM students WHERE student_id = ?', [student.student_id])[0];
      Object.assign(out, { template: t, types: file.types, opens: file.opens, hint: file.hint, map_image: (m && m.map_image) || null });
    }
    return out;
  }

  // Who is asking: a student whose period has steps switched on. Answers the request itself when not.
  function studentFor(req, res) {
    if (!file) { res.status(503).json({ error: 'The step builder could not be loaded.' }); return null; }
    if (req.user.type !== 'student') { res.status(403).json({ error: 'Students only' }); return null; }
    const me = getStudent(req.user.id);
    if (!me) { res.status(404).json({ error: 'Student not found' }); return null; }
    return me;
  }
  // A student working on one week's step: open for their period, a real week, and unlocked
  function builderFor(req, res) {
    const me = studentFor(req, res); if (!me) return null;
    const week = weekOf(req.params.week);
    if (!openTo(me.class_period)) { res.status(403).json({ error: 'Building a step is not open for your class yet.' }); return null; }
    if (!week) { res.status(404).json({ error: 'There is no step for that week.' }); return null; }
    if (!unlock(me, week).unlocked) { res.status(403).json({ error: 'Finish two of this week\'s myths to unlock your step.' }); return null; }
    return { me, week, t: templates[week], allowed: allowedKinds(me.student_id, week) };
  }

  app.get('/api/steps/mine', authenticateToken, (req, res) => {
    try {
      const me = studentFor(req, res); if (!me) return;
      if (!openTo(me.class_period)) return res.json({ open: false });
      res.json(stateFor(me, 1, req.query.map === '1'));
    } catch (e) { console.error('steps/mine error:', e); res.status(500).json({ error: 'Your step could not be loaded.' }); }
  });

  // Save the working draft. Nothing here changes the live version or the status.
  app.put('/api/steps/mine/:week', authenticateToken, (req, res) => {
    try {
      const b = builderFor(req, res); if (!b) return;
      const raw = (req.body || {}).data;
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return res.status(400).json({ error: 'Nothing to save.' });
      const text = JSON.stringify(R.tidy(raw));
      if (text.length > MAX_BODY_CHARS) return res.status(413).json({ error: 'This step is too large to save. Use a smaller photo.' });
      const row = rowFor(b.me.student_id, b.week);
      if (row) run('UPDATE island_steps SET data = ?, updated_at = CURRENT_TIMESTAMP WHERE step_id = ?', [text, row.step_id]);
      else run('INSERT INTO island_steps (student_id, week, status, data) VALUES (?,?,?,?)', [b.me.student_id, b.week, 'draft', text]);
      res.json({ step: stepOut(rowFor(b.me.student_id, b.week), b.t, b.allowed) });
    } catch (e) { console.error('steps save error:', e); res.status(500).json({ error: 'Your step could not be saved.' }); }
  });

  // The author opens their own lock. Everything else must be finished first; a right answer makes this version the live one.
  app.post('/api/steps/mine/:week/solve', authenticateToken, (req, res) => {
    try {
      const b = builderFor(req, res); if (!b) return;
      const row = rowFor(b.me.student_id, b.week), data = row && parse(row.data);
      if (!data) return res.status(404).json({ error: 'Save your step first.' });
      const left = R.check(data, b.t, b.allowed).filter(c => !c.ok && c.key !== 'tested');
      if (left.length) return res.status(400).json({ error: 'Finish the list first: ' + left[0].text });
      if (!R.solves(data, (req.body || {}).attempt, (b.t.stones || {}).total)) return res.json({ ok: false });
      run('UPDATE island_steps SET live = data, tested_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE step_id = ?', [row.step_id]);
      res.json({ ok: true, step: stepOut(rowFor(b.me.student_id, b.week), b.t, b.allowed) });
    } catch (e) { console.error('steps solve error:', e); res.status(500).json({ error: 'Your answer could not be checked.' }); }
  });

  app.post('/api/steps/mine/:week/submit', authenticateToken, (req, res) => {
    try {
      const b = builderFor(req, res); if (!b) return;
      const row = rowFor(b.me.student_id, b.week);
      if (!row || !row.live) return res.status(400).json({ error: 'Open your own lock first. Then you can send your step.' });
      if (row.status === 'draft' || row.status === 'returned') {
        run(`UPDATE island_steps SET status = 'submitted', submitted_at = CURRENT_TIMESTAMP, review_note = NULL WHERE step_id = ?`, [row.step_id]);
      }
      res.json({ step: stepOut(rowFor(b.me.student_id, b.week), b.t, b.allowed) });
    } catch (e) { console.error('steps submit error:', e); res.status(500).json({ error: 'Your step could not be sent.' }); }
  });

  // ── Teacher ───────────────────────────────────────────────────────────────
  // A live step in words, for the teacher to read: the story part, then the puzzle with its answer
  function summary(live) {
    const k = R.kindOf(live), lines = [live.story || '', ''];
    if (k === 'order') lines.push('Puzzle (three wheels): ' + (live.question || ''), 'Opens with, in order: ' + (live.items || []).join(', '), 'Decoys: ' + (live.decoys || []).join(', '));
    else if (k === 'stones') lines.push('Puzzle (stepping stones): ' + (live.question || ''), 'Reach ' + live.target + ' with: ' + (live.stones || []).join(', '));
    else if (k === 'word') lines.push('Puzzle (a word in ' + live.code + '): ' + (live.question || ''), 'Secret word: ' + live.answer);
    else lines.push((k === 'riddle' ? 'Riddle: ' : k === 'picture' ? 'Picture puzzle: ' : 'Lock: ') + (live.question || ''), 'Answer: ' + live.answer);
    lines.push('Hint: ' + (live.hint_text || ''), 'Carried forward: ' + (live.carry_name || '') + '. ' + (live.carry_line || ''), 'Thinking ahead: ' + (live.plan || ''),
      'Borrowed from ' + (live.myth || '?') + ': ' + (live.borrowed || ''));
    if (live.image) lines.push('(This step has a drawing. Drawings are not shown on this screen yet.)');
    return lines.join('\n');
  }
  // Steps waiting on the teacher, for the dashboard (routes/dashboard.js)
  function waiting() {
    return query(`SELECT step_id, student_id, week, live, submitted_at FROM island_steps WHERE status = 'submitted' AND live IS NOT NULL`).map(r => {
      const live = parse(r.live) || {};
      return { step_id: r.step_id, student_id: r.student_id, week: r.week, title: live.place_name || 'A step', kind: R.kindOf(live), text: summary(live), submitted_at: r.submitted_at };
    });
  }

  app.get('/api/teacher/steps', authenticateToken, (req, res) => {
    try {
      if (req.user.type !== 'teacher') return res.status(403).json({ error: 'Teachers only' });
      const period = String(req.query.period || '').trim();
      if (!period) return res.status(400).json({ error: 'Which class period?' });
      const rows = query(`SELECT st.step_id, st.student_id, s.name, st.week, st.status, st.live, st.data, st.submitted_at, st.reviewed_at, st.review_note
        FROM island_steps st JOIN students s ON s.student_id = st.student_id WHERE s.class_period = ? ORDER BY s.name, st.week`, [period]);
      res.json({ period, steps: rows.map(r => { const live = parse(r.live);
        return { step_id: r.step_id, student_id: r.student_id, student_name: r.name, week: r.week, status: r.status, title: (live || parse(r.data) || {}).place_name || '',
          kind: live ? R.kindOf(live) : null, text: live ? summary(live) : null, changed: !!live && r.live !== r.data, submitted_at: r.submitted_at, reviewed_at: r.reviewed_at, note: r.review_note || '' }; }) });
    } catch (e) { console.error('teacher steps error:', e); res.status(500).json({ error: 'The steps could not be loaded.' }); }
  });

  app.post('/api/teacher/steps/:id/review', authenticateToken, (req, res) => {
    try {
      if (req.user.type !== 'teacher') return res.status(403).json({ error: 'Teachers only' });
      const row = query('SELECT * FROM island_steps WHERE step_id = ?', [parseInt(req.params.id, 10) || 0])[0];
      if (!row) return res.status(404).json({ error: 'Step not found' });
      const action = (req.body || {}).action, note = String((req.body || {}).note || '').replace(/\s+/g, ' ').trim().slice(0, 500);
      if (action !== 'approve' && action !== 'return') return res.status(400).json({ error: 'Approve or return?' });
      if (row.status !== 'submitted') return res.status(409).json({ error: 'This step is not waiting for you.' });
      if (action === 'return' && !note) return res.status(400).json({ error: 'Add a note so the student knows what to change.' });
      run('UPDATE island_steps SET status = ?, review_note = ?, reviewed_by = ?, reviewed_at = CURRENT_TIMESTAMP WHERE step_id = ?',
        [action === 'approve' ? 'approved' : 'returned', note || null, req.user.id || null, row.step_id]);
      res.json({ success: true, status: action === 'approve' ? 'approved' : 'returned' });
    } catch (e) { console.error('steps review error:', e); res.status(500).json({ error: 'The review could not be saved.' }); }
  });

  // What the island's Next line needs to know (lib/next_step.js); null when steps are not switched on for this student
  function nextState(student) {
    if (!file || !student || !openTo(student.class_period)) return null;
    const week = 1, un = unlock(student, week), s = un.unlocked ? stepOut(rowFor(student.student_id, week), templates[week], allowedKinds(student.student_id, week)) : null;
    return { unlocked: un.unlocked, need: un.need, done: un.done, status: s ? s.status : null, left: s ? s.left : null, tested: s ? s.tested : false, has_live: s ? s.has_live : false };
  }

  // Test Period reset (routes/island.js): clear that period's steps
  function resetPeriod(period) {
    const n = query('SELECT COUNT(*) AS n FROM island_steps WHERE student_id IN (SELECT student_id FROM students WHERE class_period = ?)', [period])[0].n;
    run('DELETE FROM island_steps WHERE student_id IN (SELECT student_id FROM students WHERE class_period = ?)', [period]);
    return n;
  }

  return { waiting, resetPeriod, openTo, unlock, nextState };
};
