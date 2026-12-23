// ============================================================================
// Teacher dashboard home (December 19, 2026) — read only.
// ----------------------------------------------------------------------------
// One answer for the top of teacher.html (drawn by public/js/teacher_home.js):
//   waiting   what is waiting on the teacher, oldest first: island pieces and
//             founding troubles to approve, and quizzes that are locked
//   students  the class tracker: one row per student with map, founding
//             trouble, required quizzes passed by week, gods won, pieces,
//             points, and the steps toward a town (content/town.json)
// Nothing here writes. Approving, returning and unlocking use the routes that
// already exist (routes/island.js, routes/trouble.js, routes/quizzes.js).
// ============================================================================
const fs = require('fs');
const path = require('path');

module.exports = function registerDashboardRoutes(app, deps) {
  const { authenticateToken, query, quizzes, gods } = deps;
  const isTeacher = req => req.user && req.user.type === 'teacher';

  let town = { need_map: true, need_trouble: true, need_quizzes: 9, need_gods: 6, price: null, need_sites: null };
  try { town = Object.assign(town, JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'content', 'town.json'), 'utf8')).town || {}); }
  catch (e) { console.error('❌ town.json could not be read:', e.message); }

  // Times are stored two ways: "YYYY-MM-DD HH:MM:SS" (the database's clock, UTC) and ISO strings
  const when = t => { if (!t) return null; const d = new Date(/[TZ]/.test(t) ? t : t.replace(' ', 'T') + 'Z'); return isNaN(d) ? null : d; };
  const minutesSince = (t, now) => { const d = when(t); return d ? Math.max(0, Math.round((now - d) / 60000)) : null; };
  const cut = (s, n) => { const t = String(s || '').trim(); return t.length > n ? t.slice(0, n).trimEnd() + '…' : t; };

  app.get('/api/teacher/dashboard', authenticateToken, (req, res) => {
    if (!isTeacher(req)) return res.status(403).json({ error: 'Teacher access required' });
    try {
      const period = req.query.period || null, now = new Date();
      const all = query(
        `SELECT s.student_id, s.name, s.class_period, a.alliance_name AS crew_name,
                CASE WHEN s.map_image IS NOT NULL AND s.map_image != '' THEN 1 ELSE 0 END AS has_map
         FROM students s
         LEFT JOIN alliances a ON a.alliance_id = s.alliance_id AND (a.is_disbanded = 0 OR a.is_disbanded IS NULL)
         WHERE (s.is_ghost = 0 OR s.is_ghost IS NULL) ORDER BY s.class_period, s.name`);
      const periods = [...new Set(all.map(s => s.class_period).filter(Boolean))].sort();
      const students = period ? all.filter(s => s.class_period === period) : all;
      const ids = new Set(students.map(s => s.student_id)), byId = {};
      students.forEach(s => { byId[s.student_id] = s; });

      // Founding troubles
      const trouble = {};
      query('SELECT student_id, status, body, submitted_at FROM island_troubles').forEach(t => { if (ids.has(t.student_id)) trouble[t.student_id] = t; });

      // Island pieces (quest pins only), counted by status; the waiting ones are listed
      const quests = {};
      query('SELECT quest_id, title, points, god FROM island_quests').forEach(q => { quests[q.quest_id] = q; });
      const pieces = {}, waitingPins = [];
      query(`SELECT pin_id, quest_id, owner_student_id, title, body, image_path, status, submitted_at FROM island_pins WHERE quest_id IS NOT NULL`).forEach(p => {
        if (!ids.has(p.owner_student_id)) return;
        const c = pieces[p.owner_student_id] || (pieces[p.owner_student_id] = { published: 0, waiting: 0, returned: 0, drafts: 0 });
        if (p.status === 'published') c.published++; else if (p.status === 'submitted') { c.waiting++; waitingPins.push(p); }
        else if (p.status === 'returned') c.returned++; else c.drafts++;
      });

      // Required reading quizzes by week (the optional extra reading is left out)
      const required = quizzes.content.quizzes.filter(q => !q.extra && q.week !== null && q.week !== undefined);
      const weeks = [...new Set(required.map(q => q.week))].sort((a, b) => a - b).map(w => ({ week: w, total: required.filter(q => q.week === w).length }));
      const weekOf = {}; required.forEach(q => { weekOf[q.key] = q.week; });
      const passed = {};
      query('SELECT student_id, quiz_key FROM quiz_passes').forEach(r => {
        if (!ids.has(r.student_id) || !(r.quiz_key in weekOf)) return;
        const m = passed[r.student_id] || (passed[r.student_id] = {});
        m[weekOf[r.quiz_key]] = (m[weekOf[r.quiz_key]] || 0) + 1;
      });
      const locks = quizzes.locks(students);
      const lockedBy = {}; locks.forEach(l => { if (l.state === 'locked') lockedBy[l.student_id] = (lockedBy[l.student_id] || 0) + 1; });

      // Gods won (the rule and the loosening setting are per period)
      const won = {};
      [...new Set(students.map(s => s.class_period))].forEach(p => {
        Object.assign(won, gods.wonBy(students.filter(s => s.class_period === p).map(s => s.student_id), p));
      });
      const godTotal = gods.content.gods.length;

      // Points: the sum of each student's ledger
      const pts = {};
      query('SELECT student_id, amount FROM student_point_ledger').forEach(r => { if (ids.has(r.student_id)) pts[r.student_id] = (pts[r.student_id] || 0) + r.amount; });

      const rows = students.map(s => {
        const t = trouble[s.student_id], pc = pieces[s.student_id] || { published: 0, waiting: 0, returned: 0, drafts: 0 };
        const pw = passed[s.student_id] || {}, quizPassed = weeks.reduce((n, w) => n + (pw[w.week] || 0), 0);
        const godsWon = (won[s.student_id] || []).length, points = pts[s.student_id] || 0;
        const steps = [];
        if (town.need_map) steps.push({ label: 'Map uploaded', done: !!s.has_map });
        if (town.need_trouble) steps.push({ label: 'Founding trouble approved', done: !!t && t.status === 'approved' });
        if (town.need_quizzes) steps.push({ label: `${town.need_quizzes} of ${required.length} reading quizzes passed (has ${quizPassed})`, done: quizPassed >= town.need_quizzes });
        if (town.need_gods) steps.push({ label: `${town.need_gods} gods won (has ${godsWon})`, done: godsWon >= town.need_gods });
        if (town.need_sites) steps.push({ label: `${town.need_sites} sites published (has ${pc.published})`, done: pc.published >= town.need_sites });
        if (town.price) steps.push({ label: `${town.price} points (has ${points})`, done: points >= town.price });
        return {
          student_id: s.student_id, name: s.name, class_period: s.class_period, crew_name: s.crew_name || null,
          has_map: !!s.has_map, trouble: t ? t.status : null,
          quizzes: weeks.map(w => pw[w.week] || 0), quiz_passed: quizPassed, quiz_locked: lockedBy[s.student_id] || 0,
          gods_won: godsWon, pieces: pc, points,
          town: { done: steps.filter(x => x.done).length, total: steps.length, ready: steps.length > 0 && steps.every(x => x.done), steps }
        };
      });

      const waiting = [];
      waitingPins.forEach(p => {
        const s = byId[p.owner_student_id], q = quests[p.quest_id] || {};
        waiting.push({ kind: 'piece', id: p.pin_id, student_id: s.student_id, student_name: s.name, class_period: s.class_period,
          title: p.title || q.title || 'Untitled piece', quest_title: q.title || null, points: q.points || 0, side_quest_of: q.god || null,
          text: cut(p.body, 1500), has_photo: !!p.image_path, minutes: minutesSince(p.submitted_at, now) });
      });
      Object.values(trouble).filter(t => t.status === 'submitted').forEach(t => {
        const s = byId[t.student_id];
        waiting.push({ kind: 'trouble', id: t.student_id, student_id: s.student_id, student_name: s.name, class_period: s.class_period,
          title: 'Founding trouble', text: cut(t.body, 600), minutes: minutesSince(t.submitted_at, now) });
      });
      locks.filter(l => l.state === 'locked').forEach(l => {
        const s = byId[l.student_id];
        waiting.push({ kind: 'quiz', id: l.quiz_key, student_id: s.student_id, student_name: s.name, class_period: s.class_period,
          title: `${l.title} quiz locked`, attempts: l.attempts, minutes: minutesSince(l.since, now) });
      });
      waiting.sort((a, b) => (b.minutes === null ? -1 : b.minutes) - (a.minutes === null ? -1 : a.minutes) || a.student_name.localeCompare(b.student_name));

      res.json({
        period, periods, weeks, god_total: godTotal, quiz_total: required.length, town_rule: town,
        counts: {
          pieces: waiting.filter(w => w.kind === 'piece').length, troubles: waiting.filter(w => w.kind === 'trouble').length,
          locked: waiting.filter(w => w.kind === 'quiz').length, rereading: locks.filter(l => l.state === 'cooldown').length,
          longest_minutes: waiting.reduce((m, w) => Math.max(m, w.minutes || 0), 0), students: rows.length
        },
        waiting, students: rows
      });
    } catch (e) { console.error('teacher dashboard:', e); res.status(500).json({ error: 'Could not load the dashboard.' }); }
  });
};
