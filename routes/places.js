// ============================================================================
// ISLAND PLACES — the five places of a student's island, saved in the game
// ----------------------------------------------------------------------------
// Place 1 is the arrival and the player's first choice (content/places.json). The form is
// public/place_builder.html; every rule is a pure function in public/js/place_rules.js, used by the
// page and by this file alike. Locks and riddles (routes/steps.js) belong to Place 2 and are not linked in yet;
// work saved there (table island_steps) is left as it is.
//
// Table island_places, one row per student and place:
//   data      the working draft: whatever the student last typed (saved as they type)
//   played    which actions the author has played, and for which wording: { v, a, b }
//   live      the last complete version whose author played both actions. With it the place is BUILT:
//             the student moves on without waiting for the teacher [David, December 27, 2026].
//   approved  the version the teacher approved. This is what classmates will be given, and nothing else.
//   status    draft → submitted → approved, or returned → submitted again.
//
// A change to an approved place waits for the teacher [David, December 26, 2026]: the approved version stays as
// it is until the author sends the change and the teacher approves it.
// The teacher approves exactly what they read: the review carries the version that was on their screen, and it
// is refused if the place has changed since.
//
//   GET  /api/places/mine[?map=1]            the student's state (form, unlock, place)
//   PUT  /api/places/mine/:place             { data }     save the working draft
//   POST /api/places/mine/:place/play        { choice }   the author played one action: 'a' or 'b'
//   POST /api/places/mine/:place/submit                   send it (or a change to it) to the teacher
//   GET  /api/teacher/places?period=         every place in a period
//   POST /api/teacher/places/:id/review      { action: 'approve' | 'return', note, version }
//
// Drafting is never locked by grading [David, December 26, 2026]: a student may write and play as soon as the
// quizzes of enough myths are passed, or once a draft exists. Sending waits until the myths are finished; a
// place sent once can always be sent again. The round's rule is the one routes/steps.js already keeps.
//
// "students" in the content file says who may build: 'off', 'test' (Test Period only) or 'everyone'.
// ============================================================================
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const R = require('../public/js/place_rules');
const page = require('../lib/island_page');   // how many places an island has

const TEST_PERIOD = 'Test';
const BUILDER = '/place_builder.html';

function load() {
  try { return JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'content', 'places.json'), 'utf8')); }
  catch (e) { console.error('❌ places.json could not be read:', e.message); return null; }
}
const parse = text => { try { return text ? JSON.parse(text) : null; } catch (e) { return null; } };
// A short name for one exact wording, so a review can say which one it read
const versionOf = text => crypto.createHash('sha1').update(String(text || '')).digest('hex').slice(0, 12);

module.exports = function registerPlaceRoutes(app, deps) {
  const { authenticateToken, query, run, steps, trouble } = deps;
  const file = load();
  const templates = (file && file.places) || {};
  const placeOf = v => { const n = parseInt(v, 10); return templates[n] ? n : null; };
  // Place 1 is the only one built so far. The island's list and Next line follow the first place not yet built.
  const FIRST = 1;

  const getStudent = id => query('SELECT student_id, name, class_period FROM students WHERE student_id = ?', [id])[0] || null;
  const openTo = period => !!file && (file.students === 'everyone' || (file.students === 'test' && period === TEST_PERIOD));
  const rowFor = (studentId, place) => query('SELECT * FROM island_places WHERE student_id = ? AND place = ?', [studentId, place])[0] || null;

  // How many of a student's places are built, for "N of 5 places built"
  const builtCount = studentId => query('SELECT COUNT(*) AS n FROM island_places WHERE student_id = ? AND live IS NOT NULL', [studentId])[0].n;
  // "Finish two myths": the round's rule, kept by routes/steps.js
  const unlock = (student, place) => (steps ? steps.unlock(student, templates[place].round) : { need: 0, done: 0, gods: [], unlocked: true });
  // May this student write and play (draft), and may they send it (send)? See the note at the top.
  const doors = (un, row) => ({ draft: un.unlocked || !!row || un.gods.filter(g => g.quiz).length >= un.need, send: un.unlocked || !!(row && row.submitted_at) });

  // Which actions the author has played for the wording as it stands
  function playedFor(row, data) {
    const p = parse(row && row.played) || {};
    return p.v === R.playKey(data) ? { a: !!p.a, b: !!p.b } : { a: false, b: false };
  }
  // When the draft is complete and both of its actions have been played, it becomes the built version
  function settle(row, t) {
    const data = parse(row.data) || {}, played = playedFor(row, data);
    if (row.live === row.data || !(played.a && played.b) || !R.written(data, t)) return false;
    run(`UPDATE island_places SET live = data, built_at = COALESCE(built_at, CURRENT_TIMESTAMP), updated_at = CURRENT_TIMESTAMP WHERE place_id = ?`, [row.place_id]);
    return true;
  }

  // A row as its author sees it
  function placeOut(row, t, may) {
    if (!row) return null;
    const data = parse(row.data) || {}, played = playedFor(row, data), checks = R.check(data, t, played);
    const built = !!row.live, same = built && row.live === row.data;
    return { place_id: row.place_id, place: row.place, status: row.status, data, played, tested: played.a && played.b, built,
      // changes that are not part of the built version yet (something is unfinished, or both actions have to be played again)
      changed: built && !same,
      // a built version the teacher has not been sent: a change to an approved place waits here until it is sent
      unsent: row.status === 'approved' && !!row.approved && row.live !== row.approved,
      is_approved: !!row.approved, can_send: may.send, left: checks.filter(c => !c.ok && c.key !== 'played').length,
      note: row.status === 'returned' ? row.review_note || '' : '', updated_at: row.updated_at, built_at: row.built_at, submitted_at: row.submitted_at, reviewed_at: row.reviewed_at };
  }
  function stateFor(student, place, withForm) {
    const t = templates[place], un = unlock(student, place), row = rowFor(student.student_id, place), may = doors(un, row);
    const out = { open: true, place, unlock: un, can_draft: may.draft, can_send: may.send, item: placeOut(row, t, may), built: builtCount(student.student_id), total: page.places };
    if (withForm) {
      const m = query('SELECT map_image FROM students WHERE student_id = ?', [student.student_id])[0];
      Object.assign(out, { template: t, map_image: (m && m.map_image) || null, trouble: trouble ? trouble.approvedText(student.student_id) : null });
    }
    return out;
  }

  // Who is asking: a student. Answers the request itself when not.
  function studentFor(req, res) {
    if (!file) { res.status(503).json({ error: 'The place builder could not be loaded.' }); return null; }
    if (req.user.type !== 'student') { res.status(403).json({ error: 'Students only' }); return null; }
    const me = getStudent(req.user.id);
    if (!me) { res.status(404).json({ error: 'Student not found' }); return null; }
    return me;
  }
  // A student working on one place: open for their period, a real place, and allowed to draft
  function builderFor(req, res) {
    const me = studentFor(req, res); if (!me) return null;
    const place = placeOf(req.params.place);
    if (!openTo(me.class_period)) { res.status(403).json({ error: 'Building a place is not open for your class yet.' }); return null; }
    if (!place) { res.status(404).json({ error: 'That place cannot be built yet.' }); return null; }
    const un = unlock(me, place), may = doors(un, rowFor(me.student_id, place));
    if (!may.draft) { res.status(403).json({ error: `Pass the quizzes for ${un.need} of this week's myths to start this place.` }); return null; }
    return { me, place, t: templates[place], un, may };
  }
  const answer = b => { const row = rowFor(b.me.student_id, b.place); return { item: placeOut(row, b.t, doors(b.un, row)), built: builtCount(b.me.student_id), total: page.places }; };

  app.get('/api/places/mine', authenticateToken, (req, res) => {
    try {
      const me = studentFor(req, res); if (!me) return;
      if (!openTo(me.class_period)) return res.json({ open: false });
      res.json(stateFor(me, FIRST, req.query.map === '1'));
    } catch (e) { console.error('places/mine error:', e); res.status(500).json({ error: 'Your place could not be loaded.' }); }
  });

  // Save the working draft. The status never changes here. The built version follows only when the draft is
  // complete and both of its actions have been played (a change no player would see needs no second play).
  app.put('/api/places/mine/:place', authenticateToken, (req, res) => {
    try {
      const b = builderFor(req, res); if (!b) return;
      const raw = (req.body || {}).data;
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return res.status(400).json({ error: 'Nothing to save.' });
      const text = JSON.stringify(R.tidy(raw));
      const row = rowFor(b.me.student_id, b.place);
      if (row) { if (row.data !== text) run('UPDATE island_places SET data = ?, updated_at = CURRENT_TIMESTAMP WHERE place_id = ?', [text, row.place_id]); }
      else run('INSERT INTO island_places (student_id, place, status, data) VALUES (?,?,?,?)', [b.me.student_id, b.place, 'draft', text]);
      settle(rowFor(b.me.student_id, b.place), b.t);
      res.json(answer(b));
    } catch (e) { console.error('places save error:', e); res.status(500).json({ error: 'Your place could not be saved.' }); }
  });

  // The author played one action to its end. Everything else must be written first.
  // The second action played makes this version the built one.
  app.post('/api/places/mine/:place/play', authenticateToken, (req, res) => {
    try {
      const b = builderFor(req, res); if (!b) return;
      const choice = String((req.body || {}).choice || '');
      if (R.SIDES.indexOf(choice) === -1) return res.status(400).json({ error: 'Which action did you play?' });
      const row = rowFor(b.me.student_id, b.place), data = row && parse(row.data);
      if (!data) return res.status(404).json({ error: 'Save your place first.' });
      const left = R.check(data, b.t, {}).filter(c => !c.ok && c.key !== 'played');
      if (left.length) return res.status(400).json({ error: 'Finish the list first: ' + left[0].text });
      const played = Object.assign({ v: R.playKey(data) }, playedFor(row, data)); played[choice] = true;
      run('UPDATE island_places SET played = ?, updated_at = CURRENT_TIMESTAMP WHERE place_id = ?', [JSON.stringify(played), row.place_id]);
      const first = !row.live, became = settle(rowFor(b.me.student_id, b.place), b.t);
      // just_built: the first time this place is built, for the scene on the page
      res.json(Object.assign({ just_built: first && became }, answer(b)));
    } catch (e) { console.error('places play error:', e); res.status(500).json({ error: 'Your play could not be saved.' }); }
  });

  app.post('/api/places/mine/:place/submit', authenticateToken, (req, res) => {
    try {
      const b = builderFor(req, res); if (!b) return;
      const row = rowFor(b.me.student_id, b.place);
      if (!row || !row.live) return res.status(400).json({ error: 'Play both actions first. Then you can send your place.' });
      if (!b.may.send) return res.status(403).json({ error: `Your place is built and saved. You can send it once ${b.un.need} myths are finished. You have finished ${b.un.done}.` });
      const out = placeOut(row, b.t, b.may);
      if (row.status === 'draft' || row.status === 'returned' || out.unsent) {
        run(`UPDATE island_places SET status = 'submitted', submitted_at = CURRENT_TIMESTAMP, review_note = NULL WHERE place_id = ?`, [row.place_id]);
      }
      res.json(answer(b));
    } catch (e) { console.error('places submit error:', e); res.status(500).json({ error: 'Your place could not be sent.' }); }
  });

  // ── Teacher ───────────────────────────────────────────────────────────────
  // What the teacher reads: the built version in words. For a change to an approved place, what changed comes first.
  function reading(row) {
    const live = parse(row.live) || {}, was = row.approved && row.approved !== row.live ? parse(row.approved) : null;
    const parts = was ? R.changed(was, live) : [];
    return { title: live.place_name || 'A place', version: versionOf(row.live), is_change: !!was, changed: parts,
      text: (was ? 'A change to a place you already approved. Classmates keep the approved version until you approve this one.\nChanged: ' + (parts.join(', ') || 'nothing a reader would notice') + '.\n\n' : '') + R.summary(live) };
  }
  // Places waiting on the teacher, for the dashboard (routes/dashboard.js)
  function waiting() {
    return query(`SELECT * FROM island_places WHERE status = 'submitted' AND live IS NOT NULL`).map(r =>
      Object.assign({ place_id: r.place_id, student_id: r.student_id, place: r.place, submitted_at: r.submitted_at }, reading(r)));
  }

  app.get('/api/teacher/places', authenticateToken, (req, res) => {
    try {
      if (req.user.type !== 'teacher') return res.status(403).json({ error: 'Teachers only' });
      const period = String(req.query.period || '').trim();
      if (!period) return res.status(400).json({ error: 'Which class period?' });
      const rows = query(`SELECT p.*, s.name FROM island_places p JOIN students s ON s.student_id = p.student_id WHERE s.class_period = ? ORDER BY s.name, p.place`, [period]);
      res.json({ period, places: rows.map(r => { const read = r.live ? reading(r) : null;
        return { place_id: r.place_id, student_id: r.student_id, student_name: r.name, place: r.place, status: r.status, built: !!r.live, is_approved: !!r.approved,
          title: read ? read.title : (parse(r.data) || {}).place_name || '', text: read ? read.text : null, version: read ? read.version : null, is_change: read ? read.is_change : false, changed: read ? read.changed : [],
          built_at: r.built_at, submitted_at: r.submitted_at, reviewed_at: r.reviewed_at, note: r.review_note || '' }; }) });
    } catch (e) { console.error('teacher places error:', e); res.status(500).json({ error: 'The places could not be loaded.' }); }
  });

  app.post('/api/teacher/places/:id/review', authenticateToken, (req, res) => {
    try {
      if (req.user.type !== 'teacher') return res.status(403).json({ error: 'Teachers only' });
      const row = query('SELECT * FROM island_places WHERE place_id = ?', [parseInt(req.params.id, 10) || 0])[0];
      if (!row) return res.status(404).json({ error: 'Place not found' });
      const body = req.body || {}, action = body.action, note = String(body.note || '').replace(/\s+/g, ' ').trim().slice(0, 500);
      if (action !== 'approve' && action !== 'return') return res.status(400).json({ error: 'Approve or return?' });
      if (row.status !== 'submitted' || !row.live) return res.status(409).json({ error: 'This place is not waiting for you.' });
      if (action === 'return' && !note) return res.status(400).json({ error: 'Add a note so the student knows what to change.' });
      // Approve exactly what was read: the version on the teacher's screen must still be the built one
      if (String(body.version || '') !== versionOf(row.live) && (action === 'approve' || body.version)) {
        return res.status(409).json({ error: 'The student changed this place after you opened it. Read it again, then approve or return it.', changed: true });
      }
      if (action === 'approve') run(`UPDATE island_places SET status = 'approved', approved = live, approved_at = CURRENT_TIMESTAMP, review_note = ?, reviewed_by = ?, reviewed_at = CURRENT_TIMESTAMP WHERE place_id = ?`, [note || null, req.user.id || null, row.place_id]);
      else run(`UPDATE island_places SET status = 'returned', review_note = ?, reviewed_by = ?, reviewed_at = CURRENT_TIMESTAMP WHERE place_id = ?`, [note, req.user.id || null, row.place_id]);
      res.json({ success: true, status: action === 'approve' ? 'approved' : 'returned' });
    } catch (e) { console.error('places review error:', e); res.status(500).json({ error: 'The review could not be saved.' }); }
  });

  // What the island's list and Next line need to know (lib/week_list.js, lib/next_step.js); null when places are
  // not switched on for this student. The same shape routes/steps.js gives, with where the builder is.
  function nextState(student) {
    if (!file || !student || !openTo(student.class_period)) return null;
    const place = FIRST, t = templates[place], un = unlock(student, place), row = rowFor(student.student_id, place), may = doors(un, row), p = placeOut(row, t, may), d = p ? p.data : {};
    const spot = v => (typeof v === 'number' && v >= 0 && v <= 100 ? v : null);
    return { place, kind: t.kind, href: BUILDER, week: t.round, unlocked: un.unlocked, can_draft: may.draft, can_send: may.send, need: un.need, done: un.done, unfinished: un.gods.filter(g => !g.won).map(g => g.name),
      status: p ? p.status : null, left: p ? p.left : null, tested: p ? p.tested : false, has_live: p ? p.built : false, changed: p ? p.changed : false, unsent: p ? p.unsent : false,
      is_approved: p ? p.is_approved : false, note: p ? p.note : '', name: String(d.place_name || '').trim().slice(0, 60), x: spot(d.x), y: spot(d.y) };
  }

  // Every student's Place 1 in one read, for the teacher's class list (routes/dashboard.js): { student_id: { place_id, state, name, unsent, is_approved } }
  //   state: 'writing' (a draft, not built), 'built', 'sent' (with the teacher), 'change' (a change to an approved place, with the teacher), 'returned', 'approved'
  function overview() {
    const out = {};
    query('SELECT place_id, student_id, status, data, live, approved FROM island_places WHERE place = ?', [FIRST]).forEach(r => {
      const built = !!r.live, name = String((parse(r.live) || parse(r.data) || {}).place_name || '').trim().slice(0, 60);
      const state = !built ? 'writing' : r.status === 'submitted' ? (r.approved ? 'change' : 'sent') : r.status === 'returned' ? 'returned' : r.status === 'approved' ? 'approved' : 'built';
      out[r.student_id] = { place_id: r.place_id, state, name, unsent: r.status === 'approved' && r.live !== r.approved, is_approved: !!r.approved };
    });
    return out;
  }
  // One student's place for the teacher to read at any time: the built version, and a draft that is not built yet
  function forTeacher(studentId) {
    const r = rowFor(studentId, FIRST); if (!r) return null;
    const read = r.live ? reading(r) : null, draft = parse(r.data) || {};
    return { place_id: r.place_id, place: r.place, status: r.status, built: !!r.live, is_approved: !!r.approved, waiting: r.status === 'submitted' && !!r.live,
      title: read ? read.title : String(draft.place_name || '').trim(), text: read ? read.text : null, version: read ? read.version : null, is_change: read ? read.is_change : false,
      draft_text: r.live === r.data ? null : R.summary(draft), note: r.review_note || '', built_at: r.built_at, submitted_at: r.submitted_at, reviewed_at: r.reviewed_at };
  }

  // Test Period reset (routes/island.js): clear that period's places
  function resetPeriod(period) {
    const n = query('SELECT COUNT(*) AS n FROM island_places WHERE student_id IN (SELECT student_id FROM students WHERE class_period = ?)', [period])[0].n;
    run('DELETE FROM island_places WHERE student_id IN (SELECT student_id FROM students WHERE class_period = ?)', [period]);
    return n;
  }

  return { waiting, resetPeriod, openTo, nextState, builtCount, overview, forTeacher };
};
