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
//           A kind marked "playtest" in the content file (the mini game) goes to the author's crew first:
//           draft → playtest → (a crewmate says it works) submitted. Any other answer returns it with a fixed note.
//           An author with no crewmates skips the play-test.
//
// Editing never un-approves a step [David, December 20, 2026]. Changes go into
// `data`; they replace `live` only when the author opens their own lock again,
// and the status stays as it was.
//
//   GET  /api/steps/mine[?map=1]            the student's state (template, unlock, step)
//   PUT  /api/steps/mine/:week              { data }     save the working draft
//   POST /api/steps/mine/:week/solve        { attempt }  the author opens their own lock
//   POST /api/steps/mine/:week/submit                    send it to the teacher
//   GET  /api/steps/playtests               steps of my crewmates waiting for a play-test
//   GET  /api/steps/playtests/:id           one of them, to play
//   POST /api/steps/playtests/:id           { result }   one of the fixed answers
//   GET  /api/teacher/steps?period=         every step in a period
//   POST /api/teacher/steps/:id/review      { action: 'approve' | 'return', note }
//
// Drafting is never locked by grading [David, December 26, 2026]. A student may write and test as soon as the
// quizzes of enough myths are passed, or once a draft exists, whatever happens to a score afterwards. Sending
// the place to the teacher waits until the myths are finished; a place sent once can always be sent again.
//
// "students" in the content file says who may use it: 'off', 'test' (Test Period
// only) or 'everyone'.
// ============================================================================
const fs = require('fs');
const path = require('path');
const R = require('../public/js/step_rules');
const page = require('../lib/island_page');   // which older features are hidden (crews: no play-test)

const TEST_PERIOD = 'Test';
const MAX_BODY_CHARS = 700000;   // a step with a photo of a drawing, as JSON

function load() {
  try { return JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'content', 'step_templates.json'), 'utf8')); }
  catch (e) { console.error('❌ step_templates.json could not be read:', e.message); return null; }
}
function loadGameTemplates() {
  try { return JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'content', 'game_templates.json'), 'utf8')).templates || []; }
  catch (e) { console.error('❌ game_templates.json could not be read:', e.message); return []; }
}
// A week's template as the rules need it: with the ready-made mini games and the mini game's limits beside it
const withGames = (t, file) => Object.assign({}, t, { game_templates: loadGameTemplates(), types_game: (file.types || {}).game || {} });
const parse = text => { try { return text ? JSON.parse(text) : null; } catch (e) { return null; } };

module.exports = function registerStepRoutes(app, deps) {
  const { authenticateToken, query, run, gods, credits } = deps;
  const file = load();
  // Week 1 is the only template so far. A later week adds its own entry here.
  const templates = file ? { 1: withGames(file.week1, file) } : {};
  const weekOf = v => { const n = parseInt(v, 10); return templates[n] ? n : null; };

  const getStudent = id => query('SELECT student_id, name, class_period, alliance_id FROM students WHERE student_id = ?', [id])[0] || null;
  // The other members of a student's crew (ghost players left out)
  const crewmates = s => (s && s.alliance_id ? query('SELECT student_id FROM students WHERE alliance_id = ? AND student_id != ? AND (is_ghost = 0 OR is_ghost IS NULL)', [s.alliance_id, s.student_id]).map(r => r.student_id) : []);
  const needsPlaytest = live => page.show.crews && !!((file.types[R.kindOf(live)] || {}).playtest);
  // With crews hidden nobody can play-test, so a place left waiting on a crewmate is waiting on the teacher
  const statusOf = row => (row.status === 'playtest' && !page.show.crews ? 'submitted' : row.status);
  // The kinds as the student's page is given them: no kind asks for a play-test while crews are hidden
  const typesOut = () => { if (page.show.crews) return file.types; const out = {}; Object.keys(file.types).forEach(k => { out[k] = Object.assign({}, file.types[k], { playtest: false }); }); return out; };
  const openTo = period => !!file && (file.students === 'everyone' || (file.students === 'test' && period === TEST_PERIOD));
  const rowFor = (studentId, week) => query('SELECT * FROM island_steps WHERE student_id = ? AND week = ?', [studentId, week])[0] || null;

  // "Finish two myths": the myths of this week's readings the student has finished, against how many are needed.
  // Gods who share a reading are one myth and count once (gods.mythsFor).
  function unlock(student, week) {
    const rule = (templates[week] || {}).unlock || { gods: [], need: 0 };
    // For each myth: whether the quiz is passed, and whether anything else that wins its god is done
    // The two things that can stand beside the quiz are named: the Comprehension Connection, and the myth's side quest by its title
    const quests = {}; (credits ? credits.items().side_quest : []).forEach(q => { quests[q.key] = q.title; });
    const list = (gods ? gods.mythsFor(student) : []).filter(m => m.gods.some(k => rule.gods.includes(k))).map(m => ({ key: m.key, name: m.name, won: m.won, quiz: m.quiz, frame: m.frame,
      side_quest: m.side_quest, side_quest_title: m.gods.map(k => quests[k]).filter(Boolean)[0] || null, other: m.other }));
    const done = list.filter(g => g.won).length;
    return { need: rule.need, done, gods: list, unlocked: done >= rule.need };
  }
  // May this student write and test (draft), and may they send it (send)? See the note at the top.
  function doors(un, row) {
    return { draft: un.unlocked || !!row || un.gods.filter(g => g.quiz).length >= un.need, send: un.unlocked || !!(row && row.submitted_at) };
  }
  // The kinds of puzzle already used on this student's other weeks' live steps
  const usedKinds = (studentId, week) => query('SELECT live FROM island_steps WHERE student_id = ? AND week != ? AND live IS NOT NULL', [studentId, week])
    .map(r => (parse(r.live) || {}).type).filter(Boolean);
  // The kinds on offer: those open by the step's week, less any already used. Test Period can be put ahead (test_period_week) to try later kinds.
  const allowedKinds = (student, week) => R.choices(file.opens, file.types, student.class_period === TEST_PERIOD && file.test_period_week ? Math.max(week, file.test_period_week) : week, usedKinds(student.student_id, week));

  // A row as the student sees it
  function stepOut(row, t, allowed, un) {
    if (!row) return null;
    const data = parse(row.data) || {}, live = parse(row.live), same = !!live && JSON.stringify(live) === JSON.stringify(data);
    const checks = R.check(Object.assign({}, data, { tested: same }), t, allowed);
    return { step_id: row.step_id, week: row.week, status: statusOf(row), can_send: doors(un, row).send, data, tested: same, has_live: !!live, changed: !!live && !same,
      left: checks.filter(c => !c.ok && c.key !== 'tested').length, note: row.status === 'returned' ? row.review_note || '' : '',
      updated_at: row.updated_at, submitted_at: row.submitted_at, reviewed_at: row.reviewed_at };
  }
  function stateFor(student, week, withMap) {
    const t = templates[week], un = unlock(student, week), allowed = allowedKinds(student, week), row = rowFor(student.student_id, week), may = doors(un, row);
    const out = { open: true, week, unlock: un, can_draft: may.draft, can_send: may.send, allowed, step: stepOut(row, t, allowed, un) };
    if (withMap) {
      const m = query('SELECT map_image FROM students WHERE student_id = ?', [student.student_id])[0];
      Object.assign(out, { template: t, types: typesOut(), opens: file.opens, hint: file.hint, map_image: (m && m.map_image) || null });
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
  // A student working on one week's step: open for their period, a real week, and allowed to draft
  function builderFor(req, res) {
    const me = studentFor(req, res); if (!me) return null;
    const week = weekOf(req.params.week);
    if (!openTo(me.class_period)) { res.status(403).json({ error: 'Building a step is not open for your class yet.' }); return null; }
    if (!week) { res.status(404).json({ error: 'There is no step for that week.' }); return null; }
    const un = unlock(me, week), may = doors(un, rowFor(me.student_id, week));
    if (!may.draft) { res.status(403).json({ error: 'Pass the quizzes for two of this week\'s myths to start your step.' }); return null; }
    return { me, week, t: templates[week], allowed: allowedKinds(me, week), un, may };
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
      res.json({ step: stepOut(rowFor(b.me.student_id, b.week), b.t, b.allowed, b.un) });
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
      res.json({ ok: true, step: stepOut(rowFor(b.me.student_id, b.week), b.t, b.allowed, b.un) });
    } catch (e) { console.error('steps solve error:', e); res.status(500).json({ error: 'Your answer could not be checked.' }); }
  });

  app.post('/api/steps/mine/:week/submit', authenticateToken, (req, res) => {
    try {
      const b = builderFor(req, res); if (!b) return;
      const row = rowFor(b.me.student_id, b.week);
      if (!row || !row.live) return res.status(400).json({ error: 'Open your own lock first. Then you can send your step.' });
      if (!b.may.send) return res.status(403).json({ error: `Your place is saved. You can send it once ${b.un.need} myths are finished. You have finished ${b.un.done}.` });
      if (row.status === 'draft' || row.status === 'returned') {
        // A kind that needs a play-test goes to the crew first; with no crewmates it goes straight to the teacher
        const first = needsPlaytest(parse(row.live) || {}) && crewmates(b.me).length ? 'playtest' : 'submitted';
        run(`UPDATE island_steps SET status = ?, submitted_at = CURRENT_TIMESTAMP, review_note = NULL, playtested_by = NULL, playtest_result = NULL WHERE step_id = ?`, [first, row.step_id]);
      }
      res.json({ step: stepOut(rowFor(b.me.student_id, b.week), b.t, b.allowed, b.un) });
    } catch (e) { console.error('steps submit error:', e); res.status(500).json({ error: 'Your step could not be sent.' }); }
  });

  // ── A crewmate's play-test ────────────────────────────────────────────────
  // The step this student may play-test: a crewmate's, waiting for a play-test. Answers the request itself when not.
  function playtestFor(req, res) {
    const me = studentFor(req, res); if (!me) return null;
    const row = query('SELECT * FROM island_steps WHERE step_id = ?', [parseInt(req.params.id, 10) || 0])[0];
    const owner = row && getStudent(row.student_id);
    if (!row || !owner || row.status !== 'playtest' || !row.live || crewmates(me).indexOf(owner.student_id) === -1) { res.status(404).json({ error: 'There is no play-test here for you.' }); return null; }
    return { me, row, owner, live: parse(row.live) };
  }
  app.get('/api/steps/playtests', authenticateToken, (req, res) => {
    try {
      const me = studentFor(req, res); if (!me) return;
      const mates = crewmates(me);
      if (!page.show.crews || !openTo(me.class_period) || !mates.length) return res.json({ playtests: [] });
      const rows = query(`SELECT st.step_id, st.live, s.name FROM island_steps st JOIN students s ON s.student_id = st.student_id
        WHERE st.status = 'playtest' AND st.student_id IN (${mates.map(() => '?').join(',')}) ORDER BY st.submitted_at`, mates);
      res.json({ playtests: rows.map(r => ({ step_id: r.step_id, student_name: r.name, title: (parse(r.live) || {}).place_name || 'A place' })) });
    } catch (e) { console.error('steps playtests error:', e); res.status(500).json({ error: 'The play-tests could not be loaded.' }); }
  });
  app.get('/api/steps/playtests/:id', authenticateToken, (req, res) => {
    try {
      const p = playtestFor(req, res); if (!p) return;
      const m = query('SELECT map_image FROM students WHERE student_id = ?', [p.owner.student_id])[0];
      // The author's private "thinking ahead" line stays with the author and the teacher
      res.json({ step_id: p.row.step_id, student_name: p.owner.name, data: Object.assign({}, p.live, { plan: '' }), template: templates[p.row.week], types: file.types, opens: file.opens, hint: file.hint,
        map_image: (m && m.map_image) || null, results: (file.types[R.kindOf(p.live)] || {}).playtest_results || {} });
    } catch (e) { console.error('steps playtest error:', e); res.status(500).json({ error: 'The play-test could not be loaded.' }); }
  });
  app.post('/api/steps/playtests/:id', authenticateToken, (req, res) => {
    try {
      const p = playtestFor(req, res); if (!p) return;
      const type = file.types[R.kindOf(p.live)] || {}, result = String((req.body || {}).result || '');
      if (!type.playtest_results || !(result in type.playtest_results)) return res.status(400).json({ error: 'Choose how the play-test went.' });
      if (result === 'works') run(`UPDATE island_steps SET status = 'submitted', submitted_at = CURRENT_TIMESTAMP, playtested_by = ?, playtest_result = ? WHERE step_id = ?`, [p.me.student_id, result, p.row.step_id]);
      else run(`UPDATE island_steps SET status = 'returned', review_note = ?, playtested_by = ?, playtest_result = ? WHERE step_id = ?`, [(type.playtest_notes || {})[result] || 'A crewmate play-tested it and it needs another look.', p.me.student_id, result, p.row.step_id]);
      res.json({ status: result === 'works' ? 'submitted' : 'returned' });
    } catch (e) { console.error('steps playtest answer error:', e); res.status(500).json({ error: 'Your play-test could not be saved.' }); }
  });

  // ── Teacher ───────────────────────────────────────────────────────────────
  // A live step in words, for the teacher to read: the story part, then the puzzle with its answer
  function summary(live) {
    const k = R.kindOf(live), lines = [live.story || '', ''];
    if (k === 'order') lines.push('Puzzle (three wheels): ' + (live.question || ''), 'Opens with, in order: ' + (live.items || []).join(', '), 'Decoys: ' + (live.decoys || []).join(', '));
    else if (k === 'game') lines.push('Puzzle (a mini game, from "' + ((live.game || {}).template || '?') + '"). Survival clue: ' + (live.question || ''),
      'Things: ' + ((live.game || {}).things || []).map(t => t.name).join(', '), 'Words in it: ' + ((live.game || {}).rules || []).filter(r => r.then && r.then.text).map(r => r.then.text).concat(((live.game || {}).things || []).filter(t => t.question).map(t => t.question.prompt + ' [' + t.question.options.join(' / ') + ']')).join(' | '));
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
    return query(`SELECT step_id, student_id, week, live, submitted_at FROM island_steps WHERE ${page.show.crews ? "status = 'submitted'" : "status IN ('submitted', 'playtest')"} AND live IS NOT NULL`).map(r => {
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
        return { step_id: r.step_id, student_id: r.student_id, student_name: r.name, week: r.week, status: statusOf(r), title: (live || parse(r.data) || {}).place_name || '',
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
      if (statusOf(row) !== 'submitted') return res.status(409).json({ error: 'This step is not waiting for you.' });
      if (action === 'return' && !note) return res.status(400).json({ error: 'Add a note so the student knows what to change.' });
      run('UPDATE island_steps SET status = ?, review_note = ?, reviewed_by = ?, reviewed_at = CURRENT_TIMESTAMP WHERE step_id = ?',
        [action === 'approve' ? 'approved' : 'returned', note || null, req.user.id || null, row.step_id]);
      res.json({ success: true, status: action === 'approve' ? 'approved' : 'returned' });
    } catch (e) { console.error('steps review error:', e); res.status(500).json({ error: 'The review could not be saved.' }); }
  });

  // What the island's Next line needs to know (lib/next_step.js); null when steps are not switched on for this student
  function nextState(student) {
    if (!file || !student || !openTo(student.class_period)) return null;
    const week = 1, un = unlock(student, week), row = rowFor(student.student_id, week), may = doors(un, row), s = stepOut(row, templates[week], allowedKinds(student, week), un), d = s ? s.data : {};
    const spot = v => (typeof v === 'number' && v >= 0 && v <= 100 ? v : null);
    return { week, unlocked: un.unlocked, can_draft: may.draft, can_send: may.send, need: un.need, done: un.done, unfinished: un.gods.filter(g => !g.won).map(g => g.name),
      status: s ? s.status : null, left: s ? s.left : null, tested: s ? s.tested : false, has_live: s ? s.has_live : false, changed: s ? s.changed : false, note: s ? s.note : '',
      name: String(d.place_name || '').trim().slice(0, 60), x: spot(d.x), y: spot(d.y) };
  }

  // Test Period reset (routes/island.js): clear that period's steps
  function resetPeriod(period) {
    const n = query('SELECT COUNT(*) AS n FROM island_steps WHERE student_id IN (SELECT student_id FROM students WHERE class_period = ?)', [period])[0].n;
    run('DELETE FROM island_steps WHERE student_id IN (SELECT student_id FROM students WHERE class_period = ?)', [period]);
    return n;
  }

  return { waiting, resetPeriod, openTo, unlock, nextState };
};
