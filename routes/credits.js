// ============================================================================
// WORK CREDITS — scores for work done on paper or in Google Classroom,
// brought into the game by the teacher [David, December 22, 2026]
// ----------------------------------------------------------------------------
// The teacher downloads an assignment's grades from Classroom (or types a few
// lines), the page public/work_credit.html reads the sheet in the browser, and
// this file matches each row to a student, shows what would change, and applies
// it when the teacher approves. Nothing reaches a student without that approval.
//
// One credit per student and item (table work_credits). Bringing the same sheet
// in twice changes nothing; a corrected score pays or takes back the difference.
//
//   frame        a Comprehension Connection: pays points and marks the frame done,
//                which counts toward its god (routes/gods.js)
//   side_quest   a god's side quest: pays points and counts toward the god
//   membean, citizenship   points only
//
//   GET  /api/teacher/credits/setup              the kinds, the items, the periods
//   POST /api/teacher/credits/preview            { class_period, kind, item_key, label, out_of, rows }
//   POST /api/teacher/credits/apply              the same body; applies it
//   GET  /api/teacher/credits?period=            what has been brought in
//
// Rules (matching, scaling) are pure functions in lib/credit_rules.js.
// ============================================================================
const fs = require('fs');
const path = require('path');
const rules = require('../lib/credit_rules');

function load() {
  try { return JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'content', 'work_credit.json'), 'utf8')); }
  catch (e) { console.error('❌ work_credit.json could not be read:', e.message); return null; }
}

module.exports = function registerCreditRoutes(app, deps) {
  const { authenticateToken, query, run, points, gods } = deps;
  const file = load();
  const isTeacher = req => req.user && req.user.type === 'teacher';

  // What can be credited: every Comprehension Connection, and every god's side quest with what it is now worth
  function items() {
    const frames = ((gods && gods.content && gods.content.frames) || []).map(f => ({ key: f.key, title: f.title, week: f.week, points: file.kinds.frame.points }));
    const worth = file.kinds.side_quest.points_by_old_value || {};
    const quests = query(`SELECT quest_key, title, god, points FROM island_quests WHERE god IS NOT NULL AND quest_key LIKE 'god\\_%' ESCAPE '\\' ORDER BY quest_id`)
      .map(q => ({ key: q.god, quest_key: q.quest_key, title: q.title, points: worth[String(q.points)] || q.points }));
    return { frame: frames, side_quest: quests };
  }
  const studentsOf = period => query('SELECT student_id, name, email FROM students WHERE class_period = ? AND (is_ghost = 0 OR is_ghost IS NULL) ORDER BY name', [period]);
  const creditOf = (studentId, kind, itemKey) => query('SELECT * FROM work_credits WHERE student_id = ? AND kind = ? AND item_key = ?', [studentId, kind, itemKey])[0] || null;
  // A side quest already approved as a piece on the island has been paid there
  const paidOnIsland = (studentId, godKey) => query(`SELECT 1 FROM island_pins p JOIN island_quests q ON q.quest_id = p.quest_id
    WHERE p.owner_student_id = ? AND q.god = ? AND q.quest_key LIKE 'god\\_%' ESCAPE '\\' AND p.published_at IS NOT NULL LIMIT 1`, [studentId, godKey]).length > 0;

  // Read a request into a plan: one line per row, with the student it matches and what would change. Never trusts points sent by the browser.
  function plan(body) {
    const b = body || {}, kind = file.kinds[b.kind], period = String(b.class_period || '').trim();
    if (!period) return { error: 'Choose a class period.' };
    if (!kind) return { error: 'Choose what this work is.' };
    const all = items(), item = kind.needs_item ? (all[b.kind] || []).find(i => i.key === b.item_key) : null;
    if (kind.needs_item && !item) return { error: `Choose which ${kind.label} this is.` };
    const label = String(b.label || '').replace(/\s+/g, ' ').trim().slice(0, 80);
    if (kind.needs_label && label.length < 2) return { error: `Give this ${kind.label} entry a short name, such as "Week 1".` };
    const outOf = kind.scale ? Number(b.out_of) : null;
    if (kind.scale && !(outOf > 0 && outOf <= 1000)) return { error: 'What is this work scored out of?' };
    const rows = Array.isArray(b.rows) ? b.rows : [];
    if (!rows.length) return { error: 'There are no rows to bring in.' };
    if (rows.length > (file.max_rows || 250)) return { error: `That is more than ${file.max_rows || 250} rows. Bring in one class period at a time.` };

    const worth = kind.scale ? (item ? item.points : kind.points) : null, itemKey = kind.needs_item ? item.key : label.toLowerCase();
    const students = studentsOf(period), seen = new Set();
    const lines = rows.map(raw => {
      const row = { student_id: Number.isInteger(raw && raw.student_id) ? raw.student_id : null, email: String((raw && raw.email) || '').slice(0, 200), name: String((raw && raw.name) || '').slice(0, 120) };
      const shown = row.name || row.email || '(no name)', score = rules.scoreOf(raw && raw.score), m = rules.matchStudent(row, students);
      if (m.problem) return { shown, status: 'no_match', note: m.problem };
      const s = m.student;
      if (seen.has(s.student_id)) return { shown, student_id: s.student_id, student_name: s.name, status: 'twice', note: 'This student is on the sheet more than once. Only the first row is used.' };
      seen.add(s.student_id);
      if (score === null) return { shown, student_id: s.student_id, student_name: s.name, status: 'no_score', note: 'No score on this row.' };
      if (kind.scale && (score < 0 || score > outOf)) return { shown, student_id: s.student_id, student_name: s.name, status: 'bad_score', note: `The score ${score} is not between 0 and ${outOf}.` };
      const had = creditOf(s.student_id, b.kind, itemKey), island = b.kind === 'side_quest' && !had && paidOnIsland(s.student_id, item.key);
      const pts = island ? 0 : rules.pointsFor(kind, score, outOf, worth);
      return { shown, student_id: s.student_id, student_name: s.name, score, points: pts, had_points: had ? had.points : null,
        status: !had ? 'new' : had.points === pts && had.score === score ? 'same' : 'change', note: island ? 'Already approved and paid as a piece on the island. Counted, with no more points.' : kind.needs_item && score === 0 ? 'A score of 0 is saved, but it does not finish the myth.' : '' };
    });
    return { period, kind_key: b.kind, kind, item, item_key: itemKey, label: kind.needs_item ? item.title : label, out_of: outOf, worth, lines };
  }
  const summary = p => ({ class_period: p.period, kind: p.kind_key, kind_label: p.kind.label, item_key: p.item_key, label: p.label, out_of: p.out_of, worth: p.worth, lines: p.lines,
    counts: p.lines.reduce((c, l) => { c[l.status] = (c[l.status] || 0) + 1; return c; }, {}) });

  app.get('/api/teacher/credits/setup', authenticateToken, (req, res) => {
    try {
      if (!isTeacher(req)) return res.status(403).json({ error: 'Teacher access required' });
      if (!file) return res.status(503).json({ error: 'The scores page could not be loaded.' });
      const periods = query('SELECT DISTINCT class_period FROM students WHERE class_period IS NOT NULL ORDER BY class_period').map(r => r.class_period);
      res.json({ kinds: file.kinds, items: items(), periods, max_rows: file.max_rows || 250 });
    } catch (e) { console.error('credits setup error:', e); res.status(500).json({ error: 'The scores page could not be loaded.' }); }
  });

  app.post('/api/teacher/credits/preview', authenticateToken, (req, res) => {
    try {
      if (!isTeacher(req)) return res.status(403).json({ error: 'Teacher access required' });
      const p = plan(req.body);
      if (p.error) return res.status(400).json({ error: p.error });
      res.json(summary(p));
    } catch (e) { console.error('credits preview error:', e); res.status(500).json({ error: 'The sheet could not be read.' }); }
  });

  app.post('/api/teacher/credits/apply', authenticateToken, (req, res) => {
    try {
      if (!isTeacher(req)) return res.status(403).json({ error: 'Teacher access required' });
      const p = plan(req.body);
      if (p.error) return res.status(400).json({ error: p.error });
      const teacherId = req.user.id || null, done = { added: 0, changed: 0, unchanged: 0, skipped: 0, points: 0 };
      p.lines.forEach(l => {
        if (l.status === 'same') { done.unchanged++; return; }
        if (l.status !== 'new' && l.status !== 'change') { done.skipped++; return; }
        const delta = l.points - (l.had_points || 0), reason = `${p.kind.label}: ${p.label}` + (p.out_of ? ` (${l.score} of ${p.out_of})` : '');
        if (delta > 0) points.award(l.student_id, delta, 'credit:' + p.kind_key, reason, { teacherId });
        if (delta < 0) points.takeBack(l.student_id, -delta, 'credit:' + p.kind_key, reason + ', corrected', { teacherId });
        if (l.status === 'new') run('INSERT INTO work_credits (student_id, kind, item_key, label, score, out_of, points, teacher_id) VALUES (?,?,?,?,?,?,?,?)', [l.student_id, p.kind_key, p.item_key, p.label, l.score, p.out_of, l.points, teacherId]);
        else run('UPDATE work_credits SET score = ?, out_of = ?, points = ?, label = ?, teacher_id = ?, updated_at = CURRENT_TIMESTAMP WHERE student_id = ? AND kind = ? AND item_key = ?', [l.score, p.out_of, l.points, p.label, teacherId, l.student_id, p.kind_key, p.item_key]);
        // A Comprehension Connection also marks its frame, which is what counts toward the god. A score of 0 marks
        // nothing, and a score corrected down to 0 takes the mark back (a mark the teacher made by hand is left alone).
        if (p.kind_key === 'frame' && gods && (l.score > 0 || l.status === 'change')) gods.setFrame(l.student_id, p.item_key, l.score > 0, teacherId);
        done[l.status === 'new' ? 'added' : 'changed']++; done.points += delta;
      });
      res.json(Object.assign({ success: true }, done));
    } catch (e) { console.error('credits apply error:', e); res.status(500).json({ error: 'The scores could not be saved.' }); }
  });

  app.get('/api/teacher/credits', authenticateToken, (req, res) => {
    try {
      if (!isTeacher(req)) return res.status(403).json({ error: 'Teacher access required' });
      const period = String(req.query.period || '').trim();
      if (!period) return res.status(400).json({ error: 'Which class period?' });
      res.json({ period, credits: query(`SELECT c.credit_id, c.student_id, s.name AS student_name, c.kind, c.item_key, c.label, c.score, c.out_of, c.points, c.updated_at
        FROM work_credits c JOIN students s ON s.student_id = c.student_id WHERE s.class_period = ? ORDER BY c.updated_at DESC, s.name`, [period]) });
    } catch (e) { console.error('credits list error:', e); res.status(500).json({ error: 'The list could not be loaded.' }); }
  });

  // For routes/steps.js: what a student has been credited with, as { frame: {key: credit}, side_quest: {godKey: credit} }
  function forStudent(studentId) {
    const out = { frame: {}, side_quest: {} };
    query(`SELECT kind, item_key, score, out_of, points FROM work_credits WHERE student_id = ? AND kind IN ('frame', 'side_quest')`, [studentId]).forEach(c => { out[c.kind][c.item_key] = c; });
    return out;
  }
  // Test Period reset (routes/island.js)
  function resetPeriod(period) {
    const n = query('SELECT COUNT(*) AS n FROM work_credits WHERE student_id IN (SELECT student_id FROM students WHERE class_period = ?)', [period])[0].n;
    run('DELETE FROM work_credits WHERE student_id IN (SELECT student_id FROM students WHERE class_period = ?)', [period]);
    return n;
  }
  return { forStudent, resetPeriod, items };
};
