// ============================================================================
// GODS — launch set, package P6: gods on display
// ----------------------------------------------------------------------------
// Thirteen gods. Each student wins them personally and they are shown, lit or
// dim, in a row on the student's island and on the world map. No ranked list.
//
// How a god is won is configuration: content/gods.json, read by the pure
// functions in lib/god_rules.js. David's rule (December 19, 2026) is the quiz
// plus one other item for that god: the god's quiz passed (required), and
// either the god's Comprehension Connection frame done, or the god's side quest
// approved or the god written into an approved piece. Hades and Ares have their
// own lists (see the file).
//
// Who has won what is worked out each time from what the student has done:
//   quiz_passes   (routes/quizzes.js)   a quiz passed
//   frame_marks                         a frame the teacher marked done
//   island_pins + island_quests.god     a god's side quest, once approved
//   pin_gods                            gods the teacher ticked when approving a piece
// Nothing is stored about the win itself, so loosening the rule in the file or
// with the period setting lights more gods at once, with no data to repair.
//
// A piece counts from the first time it is approved (published_at), so a piece
// reopened for revision later does not dim a god.
//
// Tables: frame_marks, pin_gods, god_settings. Column: island_quests.god.
// ============================================================================
const fs = require('fs');
const path = require('path');
const rules = require('../lib/god_rules');
const page = require('../lib/island_page');

const TEST_PERIOD = 'Test';
const REAL = '(s.is_ghost = 0 OR s.is_ghost IS NULL)';

module.exports = function registerGodRoutes(app, deps) {
  const { authenticateToken, query, run, quizzes } = deps;

  // ── Content ───────────────────────────────────────────────────────────────
  const quizByKey = quizzes && quizzes.content ? quizzes.content.byKey : null;
  let raw = {};
  try { raw = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'content', 'gods.json'), 'utf8')); }
  catch (e) { console.error('❌ gods.json could not be read:', e.message); }
  const content = rules.readGodContent(raw, quizByKey ? new Set(Object.keys(quizByKey)) : null, m => console.warn('gods.json:', m));
  const frameWeeks = {}; content.frames.forEach(f => { frameWeeks[f.key] = f.week; });
  const frameByKey = {}; content.frames.forEach(f => { frameByKey[f.key] = f; });
  console.log(`🏛️  Gods to win: ${content.gods.length} (${content.need} of each god's ways${content.must.length ? ', always including: ' + content.must.join(', ') : ''})`);

  const isTeacher = req => req.user && req.user.type === 'teacher';
  const nowIso = () => new Date().toISOString();
  const getStudent = id => query('SELECT student_id, name, class_period, is_ghost FROM students WHERE student_id = ?', [id])[0] || null;
  const face = g => ({ key: g.key, name: g.name, emoji: g.emoji, image: g.image });
  // The gods as a short list, for pages that tick or draw them
  const list = () => content.gods.map(face);

  // ── The period setting: does the weekly frame count toward every god read that week? ──
  function frameCountsForWeek(period) {
    const r = period ? query('SELECT frame_counts_for_week FROM god_settings WHERE class_period = ?', [period])[0] : null;
    return !!(r && r.frame_counts_for_week === 1);
  }
  const optsFor = period => ({ need: content.need, must: content.must, frameCountsForWeek: frameCountsForWeek(period), frameWeeks });

  // ── What students have done (read once for a whole list of students) ───────
  // returns { studentId: { quizzes, frames, sideQuests, sites } } (see lib/god_rules.js)
  function evidenceFor(studentIds) {
    const out = {};
    const ids = [...new Set(studentIds)].filter(Number.isInteger);
    ids.forEach(id => { out[id] = { quizzes: new Set(), frames: new Set(), sideQuests: new Set(), sites: new Set() }; });
    if (!ids.length) return out;
    const marks = ids.map(() => '?').join(',');
    query(`SELECT student_id, quiz_key FROM quiz_passes WHERE student_id IN (${marks})`, ids)
      .forEach(r => out[r.student_id].quizzes.add(r.quiz_key));
    query(`SELECT student_id, frame_key FROM frame_marks WHERE student_id IN (${marks})`, ids)
      .forEach(r => out[r.student_id].frames.add(r.frame_key));
    // A god's side quest, approved at least once
    query(`SELECT p.owner_student_id AS student_id, q.god FROM island_pins p JOIN island_quests q ON q.quest_id = p.quest_id
           WHERE p.published_at IS NOT NULL AND q.god IS NOT NULL AND p.owner_student_id IN (${marks})`, ids)
      .forEach(r => out[r.student_id].sideQuests.add(r.god));
    // A god's side quest done on paper or in Classroom and credited by the teacher (routes/credits.js). A score of 0 does not count.
    query(`SELECT student_id, item_key FROM work_credits WHERE kind = 'side_quest' AND score > 0 AND student_id IN (${marks})`, ids)
      .forEach(r => out[r.student_id].sideQuests.add(r.item_key));
    // Gods the teacher ticked on an approved piece. A god's own side quest is not "another piece".
    query(`SELECT p.owner_student_id AS student_id, g.god_key, q.god AS quest_god FROM pin_gods g
           JOIN island_pins p ON p.pin_id = g.pin_id LEFT JOIN island_quests q ON q.quest_id = p.quest_id
           WHERE p.published_at IS NOT NULL AND p.quest_id IS NOT NULL AND p.owner_student_id IN (${marks})`, ids)
      .forEach(r => { if (r.quest_god !== r.god_key) out[r.student_id].sites.add(r.god_key); });
    return out;
  }
  const statusAll = (evidence, opts) => content.gods.map(g => rules.godStatus(g, evidence, opts));

  // ── For other modules ─────────────────────────────────────────────────────
  // The gods each of these students has won: { studentId: [god keys] }. All the
  // students must be in `period` (its setting is the one applied).
  function wonBy(studentIds, period) {
    const ev = evidenceFor(studentIds), opts = optsFor(period), out = {};
    Object.keys(ev).forEach(id => { out[id] = statusAll(ev[id], opts).filter(s => s.won).map(s => s.key); });
    return out;
  }
  // The row anyone may see on a student's island: each god, lit or dim
  function displayFor(student) {
    const won = new Set(wonBy([student.student_id], student.class_period)[student.student_id] || []);
    return { total: content.gods.length, won_count: won.size, gods: content.gods.map(g => Object.assign(face(g), { won: won.has(g.key) })) };
  }

  // The myths this student is working through, one for each reading: a myth is finished when any god of
  // that reading is won, and counts once. Used by "finish two myths" (routes/steps.js) and the week's list.
  function mythsFor(student) {
    const status = {}; statusAll(evidenceFor([student.student_id])[student.student_id], optsFor(student.class_period)).forEach(s => { status[s.key] = s; });
    return rules.groupMyths(content.gods).map(m => {
      const st = m.gods.map(g => status[g.key]), did = (...ways) => st.some(s => s.ways.some(w => ways.includes(w.way) && w.done));
      return { key: m.key, gods: m.gods.map(g => g.key), name: quizByKey && quizByKey[m.key] ? quizByKey[m.key].title : m.gods.map(g => g.name).join(' and '),
        won: st.some(s => s.won), quiz: did('quiz'), frame: did('frame'), side_quest: did('work', 'side_quest'), other: did('frame', 'work', 'side_quest', 'site') };
    });
  }

  // Gods won whose celebration this student has not played yet, in the row's order (public/js/god_show.js)
  function newFor(studentId, wonKeys) {
    if (!wonKeys || !wonKeys.length) return [];
    const shown = new Set(query('SELECT god_key FROM god_shows WHERE student_id = ?', [studentId]).map(r => r.god_key));
    return content.gods.map(g => g.key).filter(k => wonKeys.includes(k) && !shown.has(k));
  }
  // The celebration has been played (or skipped). Only a god this student has won can be marked.
  app.post('/api/gods/shown', authenticateToken, (req, res) => {
    try {
      if (req.user.type !== 'student') return res.status(403).json({ error: 'Students only' });
      const me = getStudent(req.user.id), key = String((req.body || {}).god || '');
      if (!me) return res.status(404).json({ error: 'Student not found' });
      const won = wonBy([me.student_id], me.class_period)[me.student_id] || [];
      if (!won.includes(key)) return res.status(400).json({ error: 'You have not won this god yet.' });
      run('INSERT OR IGNORE INTO god_shows (student_id, god_key, shown_at) VALUES (?, ?, ?)', [me.student_id, key, nowIso()]);
      res.json({ gods_new: newFor(me.student_id, won) });
    } catch (e) { console.error('gods shown:', e); res.status(500).json({ error: 'Could not save that.' }); }
  });

  // ── What each way asks for, in words a student can act on ─────────────────
  // quest: the god's quest this student can see, { title, required } (or null). A required quest
  // (site 1 is Apollo's, P8) is named without the words "side quest".
  function wayText(god, way, quest, opts) {
    const sideQuest = quest ? quest.title : null;
    const finish = quest ? (quest.required ? `Finish "${quest.title}"` : `Finish the side quest "${quest.title}"`) : null;
    const quizTitle = god.quiz && quizByKey && quizByKey[god.quiz] ? quizByKey[god.quiz].title : god.name;
    const frameTitle = god.frame && frameByKey[god.frame] ? frameByKey[god.frame].title : god.name;
    switch (way) {
      case 'quiz': return `Pass the ${quizTitle} quiz.`;
      case 'frame': return opts.frameCountsForWeek && god.week !== null
        ? `Complete a Comprehension Connection from week ${god.week}.`
        : `Complete the ${frameTitle} Comprehension Connection, when your teacher assigns it.`;
      // With the older pieces hidden (content/island_page.json) only the side quest is left of this way
      case 'work': if (!page.show.pieces) return sideQuest ? `${finish}.` : `Finish ${god.name}'s side quest.`;
        return sideQuest ? `${finish}, or write ${god.name} into a piece your teacher approves.`
        : `Write ${god.name} into a piece your teacher approves.`;
      case 'side_quest': return sideQuest ? `${finish}.` : `Finish ${god.name}'s side quest. It is not open yet.`;
      case 'site': return god.ways.includes('side_quest') ? `Write ${god.name} into another piece your teacher approves.`
        : `Write ${god.name} into a piece your teacher approves.`;
      default: return '';
    }
  }
  // The gods' quests a student in this period can see: { godKey: { title, required } }
  function sideQuestTitles(period) {
    const out = {};
    query(`SELECT god, title, tier, test_only FROM island_quests WHERE god IS NOT NULL AND active = 1 ORDER BY sort_order, quest_id`)
      .forEach(q => { if ((!q.test_only || period === TEST_PERIOD) && !out[q.god]) out[q.god] = { title: q.title, required: q.tier === 'core' }; });
    return out;
  }
  // Everything the student (or the teacher looking at that student) is shown
  function mine(student) {
    const opts = optsFor(student.class_period);
    const ev = evidenceFor([student.student_id])[student.student_id];
    const quests = sideQuestTitles(student.class_period);
    const gods = content.gods.map(g => {
      const st = rules.godStatus(g, ev, opts);
      // A god with no side quest (Apollo, Artemis, Poseidon) has nothing to offer here while the older pieces are hidden
      const side = quests[g.key] && (page.show.pieces || !quests[g.key].required) ? quests[g.key] : null;
      const offered = page.show.pieces ? st.ways : st.ways.filter(w => w.way !== 'work' || w.done || side);
      return Object.assign(face(g), { won: st.won, done: st.done, need: st.need,
        ways: offered.map(w => ({ way: w.way, done: w.done, required: w.required, text: wayText(g, w.way, side, opts) })) });
    });
    return { total: gods.length, won_count: gods.filter(g => g.won).length, gods };
  }

  // ── Gods ticked on a piece (the teacher, when approving or afterwards) ────
  const pinGods = pinId => query('SELECT god_key FROM pin_gods WHERE pin_id = ?', [pinId]).map(r => r.god_key).filter(k => content.byKey[k]);
  function setPinGods(pinId, keys) {
    const want = [...new Set(Array.isArray(keys) ? keys : [])].filter(k => typeof k === 'string' && content.byKey[k]);
    const have = pinGods(pinId);
    have.filter(k => !want.includes(k)).forEach(k => run('DELETE FROM pin_gods WHERE pin_id = ? AND god_key = ?', [pinId, k]));
    want.filter(k => !have.includes(k)).forEach(k => run('INSERT OR IGNORE INTO pin_gods (pin_id, god_key) VALUES (?, ?)', [pinId, k]));
    return want;
  }

  // ── Frames (the teacher marks who has done one; P11 will call this when a frame is scored) ──
  function setFrame(studentId, frameKey, done, teacherId) {
    if (!frameByKey[frameKey]) throw new Error(`gods: no frame "${frameKey}"`);
    if (done) {
      run('INSERT OR IGNORE INTO frame_marks (student_id, frame_key, teacher_id, marked_at) VALUES (?, ?, ?, ?)', [studentId, frameKey, teacherId || null, nowIso()]);
    } else {
      run('DELETE FROM frame_marks WHERE student_id = ? AND frame_key = ?', [studentId, frameKey]);
    }
  }

  // ── STUDENT: my gods, and what each one still needs ───────────────────────
  app.get('/api/gods/display', authenticateToken, (req, res) => {
    try {
      if (req.user.type !== 'student') return res.status(403).json({ error: 'Students only' });
      const me = getStudent(req.user.id);
      if (!me) return res.status(404).json({ error: 'Student not found' });
      res.json(mine(me));
    } catch (e) { console.error('gods display:', e); res.status(500).json({ error: 'Could not load your gods.' }); }
  });

  // ── TEACHER: the gods of a period ─────────────────────────────────────────
  app.get('/api/teacher/gods', authenticateToken, (req, res) => {
    if (!isTeacher(req)) return res.status(403).json({ error: 'Teacher access required' });
    try {
      const period = req.query.period;
      if (!period) return res.status(400).json({ error: 'Choose a period.' });
      const students = query(
        `SELECT s.student_id, s.name, a.alliance_name AS crew_name FROM students s
         LEFT JOIN alliances a ON a.alliance_id = s.alliance_id AND (a.is_disbanded = 0 OR a.is_disbanded IS NULL)
         WHERE s.class_period = ? AND ${REAL} ORDER BY s.name`, [period]);
      const opts = optsFor(period), ev = evidenceFor(students.map(s => s.student_id));
      res.json({
        period, need: content.need, must: content.must, frame_counts_for_week: opts.frameCountsForWeek,
        gods: content.gods.map(g => Object.assign(face(g), { week: g.week, quiz: g.quiz, frame: g.frame, ways: g.ways, need: rules.needFor(g, content.need), must: rules.mustFor(g, content.must) })),
        frames: content.frames,
        students: students.map(s => {
          const st = statusAll(ev[s.student_id], opts), gods = {};
          st.forEach(x => { gods[x.key] = { won: x.won, done: x.done, need: x.need, ways: x.ways }; });
          return { student_id: s.student_id, name: s.name, crew_name: s.crew_name || null,
            frames: [...ev[s.student_id].frames].filter(k => frameByKey[k]), gods, won_count: st.filter(x => x.won).length };
        })
      });
    } catch (e) { console.error('teacher gods:', e); res.status(500).json({ error: 'Could not load the gods.' }); }
  });

  // ── TEACHER: mark a frame done (or not done) ──────────────────────────────
  // body: { frame_key, done: true|false, student_id }  one student
  //    or { frame_key, done, class_period }            every student in the period
  app.post('/api/teacher/gods/frames', authenticateToken, (req, res) => {
    if (!isTeacher(req)) return res.status(403).json({ error: 'Teacher access required' });
    try {
      const b = req.body || {};
      if (!frameByKey[b.frame_key]) return res.status(404).json({ error: 'Frame not found.' });
      if (typeof b.done !== 'boolean') return res.status(400).json({ error: 'done must be true or false' });
      let ids;
      if (b.student_id !== undefined && b.student_id !== null) {
        const s = getStudent(parseInt(b.student_id));
        if (!s || s.is_ghost === 1) return res.status(404).json({ error: 'Student not found.' });
        ids = [s.student_id];
      } else {
        if (!b.class_period || typeof b.class_period !== 'string') return res.status(400).json({ error: 'student_id or class_period is required' });
        ids = query(`SELECT s.student_id FROM students s WHERE s.class_period = ? AND ${REAL}`, [b.class_period]).map(r => r.student_id);
        if (!ids.length) return res.status(404).json({ error: 'No students in that period.' });
      }
      ids.forEach(id => setFrame(id, b.frame_key, b.done, req.user.id));
      res.json({ frame_key: b.frame_key, done: b.done, students: ids.length });
    } catch (e) { console.error('gods frames:', e); res.status(500).json({ error: 'Could not save that.' }); }
  });

  // ── TEACHER: the period setting ───────────────────────────────────────────
  app.post('/api/teacher/gods/settings', authenticateToken, (req, res) => {
    if (!isTeacher(req)) return res.status(403).json({ error: 'Teacher access required' });
    try {
      const { class_period } = req.body || {};
      const on = (req.body || {}).frame_counts_for_week;
      if (!class_period || typeof class_period !== 'string') return res.status(400).json({ error: 'class_period is required' });
      if (typeof on !== 'boolean') return res.status(400).json({ error: 'frame_counts_for_week must be true or false' });
      if (!query('SELECT 1 FROM students WHERE class_period = ? LIMIT 1', [class_period]).length) return res.status(404).json({ error: 'No students in that period.' });
      run('INSERT OR IGNORE INTO god_settings (class_period, frame_counts_for_week) VALUES (?, 0)', [class_period]);
      run('UPDATE god_settings SET frame_counts_for_week = ?, updated_at = CURRENT_TIMESTAMP WHERE class_period = ?', [on ? 1 : 0, class_period]);
      res.json({ class_period, frame_counts_for_week: frameCountsForWeek(class_period) });
    } catch (e) { console.error('gods settings:', e); res.status(500).json({ error: 'Could not save the setting.' }); }
  });

  // ── TEACHER: one student's approved pieces and the gods ticked on each ────
  app.get('/api/teacher/gods/pins', authenticateToken, (req, res) => {
    if (!isTeacher(req)) return res.status(403).json({ error: 'Teacher access required' });
    try {
      const s = getStudent(parseInt(req.query.student_id));
      if (!s) return res.status(404).json({ error: 'Student not found.' });
      const pins = query(
        `SELECT p.pin_id, p.title, p.status, q.title AS quest_title, q.god AS quest_god, q.tier AS quest_tier FROM island_pins p
         JOIN island_quests q ON q.quest_id = p.quest_id
         WHERE p.owner_student_id = ? AND p.published_at IS NOT NULL ORDER BY p.pin_id`, [s.student_id]);
      res.json({ student: { student_id: s.student_id, name: s.name }, gods: list(),
        pins: pins.map(p => ({ pin_id: p.pin_id, title: p.title || 'Untitled', quest_title: p.quest_title, side_quest_of: content.byKey[p.quest_god] ? p.quest_god : null, quest_required: p.quest_tier === 'core', gods: pinGods(p.pin_id) })) });
    } catch (e) { console.error('gods pins:', e); res.status(500).json({ error: 'Could not load the pieces.' }); }
  });
  // body: { gods: [god keys] }: the full list for this piece
  app.post('/api/teacher/gods/pins/:id', authenticateToken, (req, res) => {
    if (!isTeacher(req)) return res.status(403).json({ error: 'Teacher access required' });
    try {
      const pin = query('SELECT pin_id, quest_id FROM island_pins WHERE pin_id = ?', [parseInt(req.params.id)])[0];
      if (!pin || !pin.quest_id) return res.status(404).json({ error: 'Piece not found.' });
      if (!Array.isArray((req.body || {}).gods)) return res.status(400).json({ error: 'gods must be a list' });
      res.json({ pin_id: pin.pin_id, gods: setPinGods(pin.pin_id, req.body.gods) });
    } catch (e) { console.error('gods pin set:', e); res.status(500).json({ error: 'Could not save that.' }); }
  });

  // Test Period reset (called from routes/island.js BEFORE the pins are removed)
  function resetPeriod(period) {
    const STU = '(SELECT student_id FROM students WHERE class_period = ?)';
    const n = query(`SELECT COUNT(*) AS n FROM frame_marks WHERE student_id IN ${STU}`, [period])[0].n;
    run(`DELETE FROM pin_gods WHERE pin_id IN (SELECT pin_id FROM island_pins WHERE class_period = ?)`, [period]);
    run(`DELETE FROM frame_marks WHERE student_id IN ${STU}`, [period]);
    run('DELETE FROM god_settings WHERE class_period = ?', [period]);
    run(`DELETE FROM god_shows WHERE student_id IN ${STU}`, [period]);
    return n;
  }

  return { list, mine, mythsFor, newFor, displayFor, wonBy, pinGods, setPinGods, setFrame, resetPeriod, content };
};
