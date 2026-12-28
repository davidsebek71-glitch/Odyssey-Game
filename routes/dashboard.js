// ============================================================================
// Teacher dashboard home (December 19, 2026).
// ----------------------------------------------------------------------------
// One answer for the top of teacher.html (drawn by public/js/teacher_home.js):
//   waiting   what is waiting on the teacher, oldest first: island pieces,
//             founding troubles and settlement names to approve, and quizzes
//             that are locked
//   students  the class tracker: one row per student with map, founding
//             trouble, required quizzes passed by week, gods won, pieces,
//             points earned (the grade) and points left to spend, the
//             settlement, and the steps toward a town (content/town.json)
// It writes one thing only: a town that is due is granted on the way through
// (routes/settlement.js, refresh). Approving, returning and unlocking use the
// routes that already exist (routes/island.js, routes/trouble.js,
// routes/quizzes.js, routes/settlement.js).
// ============================================================================
const { rubricParts } = require('./island');

module.exports = function registerDashboardRoutes(app, deps) {
  const { authenticateToken, query, quizzes, gods, settlement, steps, places: placeRoutes } = deps;
  const isTeacher = req => req.user && req.user.type === 'teacher';

  // The town's steps come from content/town.json through routes/settlement.js (launch set P7)
  const townLevel = settlement && settlement.inPlay ? settlement.rules.levelByKey(settlement.config, 'town') : null;
  const town = townLevel && townLevel.how !== 'off' ? townLevel : null;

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
      query('SELECT student_id, status, body, approved_body, submitted_at FROM island_troubles').forEach(t => { if (ids.has(t.student_id)) trouble[t.student_id] = t; });

      // Island pieces (quest pins only), counted by status; the waiting ones are listed
      const quests = {};
      query('SELECT quest_id, title, points, god, rubric, tier, crew_task FROM island_quests').forEach(q => { quests[q.quest_id] = q; });
      const pieces = {}, waitingPins = [];
      query(`SELECT pin_id, quest_id, owner_student_id, title, body, image_path, status, submitted_at, relic_name, relic_line FROM island_pins WHERE quest_id IS NOT NULL`).forEach(p => {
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

      // Points. The grade is points EARNED (David, December 19): awards less any teacher corrections.
      // What a student spends on a settlement lowers only what is left to spend.
      const pts = {}, left = {};
      query('SELECT student_id, amount, kind FROM student_point_ledger').forEach(r => {
        if (!ids.has(r.student_id)) return;
        left[r.student_id] = (left[r.student_id] || 0) + r.amount;
        if (r.kind !== 'spend') pts[r.student_id] = (pts[r.student_id] || 0) + r.amount;
      });

      // Settlements (P7): each student's level, and any name waiting for approval
      let places = settlement ? settlement.levelsFor() : {};

      const rows = students.map(s => {
        const t = trouble[s.student_id], pc = pieces[s.student_id] || { published: 0, waiting: 0, returned: 0, drafts: 0 };
        const pw = passed[s.student_id] || {}, quizPassed = weeks.reduce((n, w) => n + (pw[w.week] || 0), 0);
        const godsWon = (won[s.student_id] || []).length, points = pts[s.student_id] || 0, toSpend = left[s.student_id] || 0;
        let place = places[s.student_id] || null, level = place ? place.level : 0;
        const facts = () => ({ level, has_map: !!s.has_map, trouble_approved: !!(t && t.approved_body), quizzes_passed: quizPassed, quizzes_total: required.length,
          gods_won: godsWon, sites_published: pc.published, balance: toSpend });
        let steps = town ? settlement.stepsToward('town', facts()) : [];
        // An automatic town that is due is granted here too, so the teacher never sees "ready" for
        // a student who simply has not opened their island since meeting the last step
        if (town && town.how === 'automatic' && level < town.level && settlement.ready(steps) && settlement.refresh(s).length) {
          places = settlement.levelsFor(); place = places[s.student_id]; level = place.level;
          steps = settlement.stepsToward('town', facts());
        }
        const isTown = !!town && level >= town.level;
        return {
          student_id: s.student_id, name: s.name, class_period: s.class_period, crew_name: s.crew_name || null,
          has_map: !!s.has_map, trouble: t ? t.status : null,
          quizzes: weeks.map(w => pw[w.week] || 0), quiz_passed: quizPassed, quiz_locked: lockedBy[s.student_id] || 0,
          gods_won: godsWon, pieces: pc, points, to_spend: toSpend,
          settlement: place && level ? { level, level_name: place.current.name, icon: place.current.icon, name: place.name, reason: place.reason, name_removed: place.name_removed,
            named_minutes: minutesSince(place.named_at, now), by_hand: place.level_by === 'teacher' } : null,
          town: { is_town: isTown, by_hand: isTown && place.level_by === 'teacher', done: steps.filter(x => x.done).length, total: steps.length, ready: settlement ? settlement.ready(steps) : false, steps }
        };
      });

      const waiting = [];
      waitingPins.forEach(p => {
        const s = byId[p.owner_student_id], q = quests[p.quest_id] || {};
        waiting.push({ kind: 'piece', id: p.pin_id, student_id: s.student_id, student_name: s.name, class_period: s.class_period,
          title: p.title || q.title || 'Untitled piece', quest_title: q.title || null, points: q.points || 0, side_quest_of: q.god || null, required: q.tier === 'core', crew_task: !!q.crew_task,
          rubric: rubricParts(q.rubric),   // P8: parts to score on approval (null for a flat-points quest)
          text: cut(p.body, 1500), has_photo: !!p.image_path, minutes: minutesSince(p.submitted_at, now),
          // P9: the relic the piece leaves, approved with it
          relic: (p.relic_name || '').trim() && (p.relic_line || '').trim() ? { name: p.relic_name, line: p.relic_line } : null });
      });
      Object.values(trouble).filter(t => t.status === 'submitted').forEach(t => {
        const s = byId[t.student_id];
        waiting.push({ kind: 'trouble', id: t.student_id, student_id: s.student_id, student_name: s.name, class_period: s.class_period,
          title: 'Founding trouble', text: cut(t.body, 600), minutes: minutesSince(t.submitted_at, now) });
      });
      // A settlement's name and reason, waiting to be approved before anyone else sees them
      Object.keys(places).forEach(id => {
        const s = byId[id], w = places[id].waiting;
        if (!s || !w) return;
        waiting.push({ kind: 'name', id: s.student_id, student_id: s.student_id, student_name: s.name, class_period: s.class_period,
          title: `${places[id].current ? places[id].current.name : 'Settlement'} name: ${w.name}`, text: `${w.name}: ${cut(w.reason, 400)}`, minutes: minutesSince(w.submitted_at, now) });
      });
      locks.filter(l => l.state === 'locked').forEach(l => {
        const s = byId[l.student_id];
        waiting.push({ kind: 'quiz', id: l.quiz_key, student_id: s.student_id, student_name: s.name, class_period: s.class_period,
          title: `${l.title} quiz locked`, attempts: l.attempts, minutes: minutesSince(l.since, now) });
      });
      // A student's own step of their island (routes/steps.js), sent after its author opened their own lock
      (steps ? steps.waiting() : []).forEach(st => {
        const s = byId[st.student_id]; if (!s) return;
        waiting.push({ kind: 'step', id: st.step_id, student_id: s.student_id, student_name: s.name, class_period: s.class_period,
          title: st.title, step_kind: st.kind, week: st.week, text: cut(st.text, 3000), minutes: minutesSince(st.submitted_at, now) });
      });
      // A place of a student's island (routes/places.js), sent after its author played both actions. `version` names the
      // exact wording shown here; the review sends it back, so the teacher approves what they read.
      (placeRoutes ? placeRoutes.waiting() : []).forEach(pl => {
        const s = byId[pl.student_id]; if (!s) return;
        waiting.push({ kind: 'place', id: pl.place_id, student_id: s.student_id, student_name: s.name, class_period: s.class_period,
          title: pl.title, place: pl.place, is_change: pl.is_change, version: pl.version, text: cut(pl.text, 4000), minutes: minutesSince(pl.submitted_at, now) });
      });
      waiting.sort((a, b) => (b.minutes === null ? -1 : b.minutes) - (a.minutes === null ? -1 : a.minutes) || a.student_name.localeCompare(b.student_name));

      res.json({
        period, periods, weeks, god_total: godTotal, quiz_total: required.length, town_rule: town, names_need_approval: !!(settlement && settlement.needApproval),
        counts: {
          pieces: waiting.filter(w => w.kind === 'piece').length, troubles: waiting.filter(w => w.kind === 'trouble').length,
          names: waiting.filter(w => w.kind === 'name').length, steps: waiting.filter(w => w.kind === 'step').length, places: waiting.filter(w => w.kind === 'place').length,
          locked: waiting.filter(w => w.kind === 'quiz').length, rereading: locks.filter(l => l.state === 'cooldown').length,
          longest_minutes: waiting.reduce((m, w) => Math.max(m, w.minutes || 0), 0), students: rows.length
        },
        waiting, students: rows
      });
    } catch (e) { console.error('teacher dashboard:', e); res.status(500).json({ error: 'Could not load the dashboard.' }); }
  });
};
