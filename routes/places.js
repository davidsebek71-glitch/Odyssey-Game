// ============================================================================
// ISLAND PLACES — the five places of a student's island, saved in the game
// ----------------------------------------------------------------------------
// Each place has a form in content/places.json and a kind. The page is public/place_builder.html; every rule
// is a pure function in public/js/place_rules.js, used by the page and by this file alike.
//   Place 1, kind 'choice':      the arrival and the player's first choice. Built when its author has played both actions.
//   Place 3, kind 'consequence': what that choice changed, a scene and a mini game to survive [David, December 29, 2026].
//                                Built when its author has played it once for each opening and survived both times.
// Locks and riddles (routes/steps.js) belong to Place 2 and are not linked in yet; work saved there
// (table island_steps) is left as it is.
//
// Table island_places, one row per student and place:
//   data      the working draft: whatever the student last typed (saved as they type)
//   played    which actions (or openings) the author has played, and for which wording: { v, a, b }
//   live      the last complete version its author played through. With it the place is BUILT:
//             the student moves on without waiting for the teacher [David, December 27, 2026].
//   approved  the version the teacher approved. This is what classmates will be given, and nothing else.
//   status    draft → submitted → approved, or returned → submitted again.
//
// A change to an approved place waits for the teacher [David, December 26, 2026]: the approved version stays as
// it is until the author sends the change and the teacher approves it.
// The teacher approves exactly what they read: the review carries the version that was on their screen, and it
// is refused if the place has changed since.
// A place whose form says "send": false is never sent by itself: the teacher can read it at any time and reads
// the whole island when it is published [David, December 29, 2026].
//
//   GET  /api/places/mine[?place=N][&map=1]  the student's state for one place (left out: the place they are on)
//   POST /api/places/mine/test-first         { replace }         Test Period only: a built Place 1 from the worked example
//   PUT  /api/places/mine/:place             { data }            save the working draft
//   POST /api/places/mine/:place/play        { choice[, moves] } the author played one action or opening: 'a' or 'b'.
//                                                                A consequence also sends the moves that survived its mini game;
//                                                                they are replayed from that opening's own start, since one
//                                                                player may arrive already holding something from the room.
//   POST /api/places/mine/:place/game-draft  { description }     ask the helper to draft a mini game from one sentence
//   POST /api/places/mine/:place/submit                          send it (or a change to it) to the teacher
//   GET  /api/teacher/places?period=         every place in a period
//   POST /api/teacher/places/:id/review      { action: 'approve' | 'return', note, version }
//
// Drafting is never locked by grading [David, December 26, 2026]: a student may write and play as soon as the
// quizzes of enough myths are passed, or once a draft exists. Sending waits until the myths are finished; a
// place sent once can always be sent again. The round's rule is the one routes/steps.js already keeps.
//
// "students" in the content file says who may build: 'off', 'test' (Test Period only) or 'everyone'. A place may
// narrow that for itself with its own "students".
//
// The mini game helper (lib/ai_game.js): only the student's one sentence is sent to the Claude API, with the
// teacher's key. It is off for a class period until the teacher switches it on (table ai_helper_settings, the
// same switch the older mini games use), and each student gets a set number of drafts for a place. A draft that
// can be won is kept in place_game_drafts, and a place's mini game must keep the shape of a ready-made game or of
// one of its author's own drafts, so a game is never built by hand outside those.
// ============================================================================
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const R = require('../public/js/place_rules');
const SR = require('../public/js/step_rules');
const MG = require('../public/js/minigame.js');
const AI = require('../lib/ai_game.js');
const page = require('../lib/island_page');   // how many places an island has

const TEST_PERIOD = 'Test';
const BUILDER = '/place_builder.html';

function load() {
  try { return JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'content', 'places.json'), 'utf8')); }
  catch (e) { console.error('❌ places.json could not be read:', e.message); return null; }
}
function loadGames() {
  try { return JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'content', 'game_templates.json'), 'utf8')).templates || []; }
  catch (e) { console.error('❌ game_templates.json could not be read:', e.message); return []; }
}
const parse = text => { try { return text ? JSON.parse(text) : null; } catch (e) { return null; } };
// A short name for one exact wording, so a review can say which one it read
const versionOf = text => crypto.createHash('sha1').update(String(text || '')).digest('hex').slice(0, 12);

module.exports = function registerPlaceRoutes(app, deps) {
  const { authenticateToken, query, run, steps, trouble } = deps;
  const file = load();
  const templates = Object.assign({}, (file && file.places) || {});
  // The older automated tests are about Place 1 alone: tests/run.sh starts the server with PLACES_ONLY=1 for them
  if (process.env.PLACES_ONLY) { const keep = process.env.PLACES_ONLY.split(',').map(x => x.trim()); Object.keys(templates).forEach(k => { if (!keep.includes(k)) delete templates[k]; }); }
  const READY = loadGames();
  // Does this place ask which player arrives already holding something from the mini game's room? ('required', 'optional' or '')
  const carryMode = t => { const m = (t.game || {}).carried; return m === 'required' || m === 'optional' ? m : ''; };
  // Could a player arrive holding something in this game and still survive? (public/js/place_rules.js, carryChoices)
  const canCarry = g => R.carryChoices(R.cleanGame(g)).some(x => x.ok);
  const READY_CARRY = READY.map(g => canCarry(Object.assign({}, g, { template: g.key })));
  // Added to the helper's fixed instructions for such a place. Nothing about the student is in it.
  const CARRY_NOTE = `THIS GAME HAS TWO KINDS OF READER. One reader starts the game already carrying one of the items; the other starts with nothing and has to pick that item up in the room.
- Include at least one item that the reader needs in order to survive. It must start in plain sight (not hidden, and never the target of an "appear" rule).
- The game must be winnable both ways: starting with nothing, and starting already carrying that item.
- What the item does must be a "carrying" condition on a touches, talks_to, answers or enters rule. Do not make "picks_up" of that item the rule that wins the game or opens the way, because a reader who starts with it never picks it up.`;
  // Building on the room (the form's game.build): the helper may use plain walls beyond the usual limit on things,
  // so that it can lay out a maze. Added to its fixed instructions; nothing about the student is in it.
  const wallNote = n => `WALLS AND MAZES. In this game, plain walls do not count toward the limit of 12 things. A plain wall is an obstacle that no rule mentions (not in "when", not in "then", not in "if_carrying"), that is not hidden and asks no question. You may use up to ${n} plain walls, each on its own square.
- Give every plain wall the same name and the same emoji: "Wall" and 🧱, unless the student's sentence calls for hedges (🌳), rocks (🪨) or the like.
- If the student asks for a maze, a labyrinth, a path, tunnels or corridors, build it from plain walls: corridors one square wide, with at least three turns and at least one dead end. Put the things the reader needs inside the corridors, and the way out at the far end.
- Before you answer, trace the route square by square from the start to everything the reader needs and then to the way out, and make sure no wall stands on it.
- If the student did not ask for anything like that, use few plain walls or none.`;
  const CARRY_PROBLEM = 'The game needs at least one item, in plain sight from the start, that a reader could also start the game already carrying and still survive. Make what the item does a "carrying" condition on a touches, talks_to, answers or enters rule, not a picks_up rule.';
  // The places that have a form, in order. The island's list and Next line follow the first one not yet built.
  const ORDER = Object.keys(templates).map(Number).filter(Number.isInteger).sort((a, b) => a - b);
  const FIRST = ORDER[0] || 1;
  const placeOf = v => { const n = parseInt(v, 10); return templates[n] ? n : null; };
  const isLater = t => t.kind === 'consequence';
  const sends = t => t.send !== false;

  const getStudent = id => query('SELECT student_id, name, class_period FROM students WHERE student_id = ?', [id])[0] || null;
  const lets = (rule, period) => rule === 'everyone' || (rule === 'test' && period === TEST_PERIOD);
  // Is building open for this period? With a place, is that place open for it too?
  const openTo = (period, place) => !!file && lets(file.students, period) && (!place || !templates[place] || templates[place].students === undefined || lets(templates[place].students, period));
  const rowFor = (studentId, place) => query('SELECT * FROM island_places WHERE student_id = ? AND place = ?', [studentId, place])[0] || null;

  // How many of a student's places are built, for "N of 5 places built"
  const builtCount = studentId => query('SELECT COUNT(*) AS n FROM island_places WHERE student_id = ? AND live IS NOT NULL', [studentId])[0].n;
  // "Finish two myths": the round's rule, kept by routes/steps.js
  const unlock = (student, place) => (steps ? steps.unlock(student, templates[place].round) : { need: 0, done: 0, gods: [], unlocked: true });
  // May this student write and play (draft), and may they send it (send)? See the note at the top.
  const doors = (un, row) => ({ draft: un.unlocked || !!row || un.gods.filter(g => g.quiz).length >= un.need, send: un.unlocked || !!(row && row.submitted_at) });
  // The places that must be built before this one, and the first of them that is not
  const missing = (studentId, place) => (templates[place].needs || []).find(n => { const r = rowFor(studentId, n); return !(r && r.live); }) || null;

  // ── What a later place is written from ─────────────────────────────────────
  // Place 1 as its author built it: its name, its two actions, what happened after each, and the line saying what is
  // different afterwards. A later place shows these back to the author in their own words [David, December 29, 2026].
  function firstChoice(studentId) {
    const r = rowFor(studentId, FIRST), d = r && parse(r.live);
    return d ? { name: d.place_name, a_action: d.a_action, b_action: d.b_action, a_result: d.a_result, b_result: d.b_result, a_remember: d.a_remember, b_remember: d.b_remember } : null;
  }
  // The mini games this student may start from: the ready-made ones, and their own helper drafts for this place
  function gamesFor(studentId, place) {
    const mine = query(`SELECT draft_id, description, game FROM place_game_drafts WHERE student_id = ? AND place = ? AND outcome = 'ok' ORDER BY draft_id`, [studentId, place]);
    // (`carry`: a player could arrive already holding something in this game. A place that requires that offers only these.)
    return READY.map((g, i) => Object.assign({}, g, { carry: READY_CARRY[i] })).concat(mine.map((d, i) => { const g = parse(d.game) || {};
      return Object.assign({}, g, { key: 'draft:' + d.draft_id, title: 'Helper draft ' + (i + 1), about: d.description, carry: canCarry(g) }); }));
  }
  // What the rules need to know beside the form itself
  const ctxFor = (studentId, place) => (isLater(templates[place]) ? { games: gamesFor(studentId, place), first: firstChoice(studentId) } : {});
  // The island so far, for the author to write forward from: each earlier place that is built, with its discovery
  function soFar(studentId, place) {
    return ORDER.filter(p => p < place).map(p => { const d = parse((rowFor(studentId, p) || {}).live); return d ? { place: p, name: d.place_name, discovery_name: d.discovery_name, discovery_line: d.discovery_line } : null; }).filter(Boolean);
  }

  // ── The mini game helper ───────────────────────────────────────────────────
  function helperFor(student, place) {
    const t = templates[place];
    if (!isLater(t)) return null;
    const s = query('SELECT enabled, drafts_per_story FROM ai_helper_settings WHERE class_period = ?', [student.class_period])[0];
    if (!(s && s.enabled) || !AI.status().ready) return { available: false };
    const per = s.drafts_per_story || 3;
    const rows = query('SELECT outcome FROM place_game_drafts WHERE student_id = ? AND place = ?', [student.student_id, place]);
    // A draft that could not be won does not use one up, but there is an end to trying
    const left = rows.length >= per * 3 ? 0 : Math.max(0, per - rows.filter(r => r.outcome === 'ok').length);
    return { available: true, left, per, describe: (t.game || {}).describe || { min_words: 5, max_chars: 300 } };
  }
  // Names of people in the class must not be sent to the helper
  const COMMON = new Set(['student', 'test', 'hero', 'king', 'queen', 'gate', 'key']);   // the same short list the older mini games use (routes/games.js)
  function namesAClassmate(text, period) {
    const said = new Set(String(text).toLowerCase().split(/[^a-z]+/).filter(Boolean));
    return query('SELECT name FROM students WHERE class_period = ?', [period]).some(s => String(s.name || '').toLowerCase().split(/[^a-z]+/).some(part => part.length >= 3 && said.has(part) && !COMMON.has(part)));
  }
  const busy = new Set();

  // Which actions the author has played for the wording as it stands
  function playedFor(row, data, t) {
    const p = parse(row && row.played) || {};
    return p.v === R.playKey(data, t.kind) ? { a: !!p.a, b: !!p.b } : { a: false, b: false };
  }
  // When the draft is complete and both of its actions have been played, it becomes the built version
  function settle(row, t, ctx) {
    const data = parse(row.data) || {}, played = playedFor(row, data, t);
    if (row.live === row.data || !(played.a && played.b) || !R.written(data, t, ctx)) return false;
    run(`UPDATE island_places SET live = data, built_at = COALESCE(built_at, CURRENT_TIMESTAMP), updated_at = CURRENT_TIMESTAMP WHERE place_id = ?`, [row.place_id]);
    return true;
  }

  // A row as its author sees it
  function placeOut(row, t, may, ctx) {
    if (!row) return null;
    const data = parse(row.data) || {}, played = playedFor(row, data, t), checks = R.check(data, t, played, ctx);
    const built = !!row.live, same = built && row.live === row.data;
    return { place_id: row.place_id, place: row.place, status: row.status, data, played, tested: played.a && played.b, built,
      // changes that are not part of the built version yet (something is unfinished, or both actions have to be played again)
      changed: built && !same,
      // a built version the teacher has not been sent: a change to an approved place waits here until it is sent
      unsent: row.status === 'approved' && !!row.approved && row.live !== row.approved,
      is_approved: !!row.approved, can_send: may.send && sends(t), left: checks.filter(c => !c.ok && c.key !== 'played').length,
      note: row.status === 'returned' ? row.review_note || '' : '', updated_at: row.updated_at, built_at: row.built_at, submitted_at: row.submitted_at, reviewed_at: row.reviewed_at };
  }
  // The place a student is on: a place the teacher sent back, or else the first one not built yet.
  // Nothing else holds a student on a built place [David, December 27, 2026: they move on once it is built].
  // A built place that could be sent, or whose change has not been sent, says so on its own line of the island's
  // list instead (`ask` below), beside the place being built.
  function asks(student, place, row) {
    const t = templates[place];
    if (!row || !row.live || !sends(t)) return null;
    if (row.status === 'approved') return row.live !== row.approved ? 'resend' : null;
    return row.status === 'draft' && row.live === row.data && doors(unlock(student, place), row).send ? 'send' : null;
  }
  function currentPlace(student) {
    const open = ORDER.filter(p => openTo(student.class_period, p));
    if (!open.length) return null;
    const rows = open.map(p => rowFor(student.student_id, p));
    const back = open.find((p, i) => rows[i] && rows[i].status === 'returned');
    if (back) return back;
    const next = open.find((p, i) => !(rows[i] && rows[i].live));
    return next || open[open.length - 1];
  }
  function stateFor(student, place, withForm) {
    const t = templates[place], un = unlock(student, place), row = rowFor(student.student_id, place), may = doors(un, row), ctx = ctxFor(student.student_id, place), first = missing(student.student_id, place);
    const out = { open: true, place, kind: t.kind, sends: sends(t), unlock: un, can_draft: may.draft && !first, can_send: may.send && sends(t), item: placeOut(row, t, may, ctx), built: builtCount(student.student_id), total: page.places,
      blocked: first ? `Build Place ${first} first. Place ${place} is written from it.` : null,
      // Test Period only: a way to try a later place without writing Place 1 first (POST /api/places/mine/test-first)
      test_shortcut: student.class_period === TEST_PERIOD && !((rowFor(student.student_id, FIRST) || {}).live) ? { has_draft: !!rowFor(student.student_id, FIRST) } : null,
      places: ORDER.filter(p => openTo(student.class_period, p)).map(p => ({ place: p, title: templates[p].title, built: !!((rowFor(student.student_id, p) || {}).live), can_open: !missing(student.student_id, p) })) };
    if (withForm) {
      const m = query('SELECT map_image FROM students WHERE student_id = ?', [student.student_id])[0];
      Object.assign(out, { template: t, map_image: (m && m.map_image) || null, trouble: trouble ? trouble.approvedText(student.student_id) : null, so_far: soFar(student.student_id, place) });
      if (isLater(t)) Object.assign(out, { first: ctx.first, games: ctx.games, helper: helperFor(student, place) });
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
    if (!openTo(me.class_period, place)) { res.status(403).json({ error: `Place ${place} is not open for your class yet.` }); return null; }
    const first = missing(me.student_id, place);
    if (first) { res.status(403).json({ error: `Build Place ${first} first. Place ${place} is written from it.` }); return null; }
    const un = unlock(me, place), may = doors(un, rowFor(me.student_id, place));
    if (!may.draft) { res.status(403).json({ error: `Pass the quizzes for ${un.need} of this week's myths to start this place.` }); return null; }
    return { me, place, t: templates[place], un, may, ctx: ctxFor(me.student_id, place) };
  }
  const answer = b => { const row = rowFor(b.me.student_id, b.place); return { item: placeOut(row, b.t, doors(b.un, row), b.ctx), built: builtCount(b.me.student_id), total: page.places }; };

  app.get('/api/places/mine', authenticateToken, (req, res) => {
    try {
      const me = studentFor(req, res); if (!me) return;
      if (!openTo(me.class_period)) return res.json({ open: false });
      const asked = req.query.place === undefined ? null : placeOf(req.query.place);
      if (req.query.place !== undefined && !(asked && openTo(me.class_period, asked))) return res.status(404).json({ error: 'That place cannot be built yet.' });
      res.json(stateFor(me, asked || currentPlace(me) || FIRST, req.query.map === '1'));
    } catch (e) { console.error('places/mine error:', e); res.status(500).json({ error: 'Your place could not be loaded.' }); }
  });

  // TEST PERIOD ONLY: give this student a built Place 1 made from the worked example, so a later place can be tried
  // without passing quizzes and writing an arrival first. It never runs for a real class period. A Place 1 the
  // student has started is replaced only when the request says so; a built one is left alone.
  app.post('/api/places/mine/test-first', authenticateToken, (req, res) => {
    try {
      const me = studentFor(req, res); if (!me) return;
      if (me.class_period !== TEST_PERIOD || !openTo(me.class_period, FIRST)) return res.status(403).json({ error: 'This shortcut is for Test Period only.' });
      const t = templates[FIRST], row = rowFor(me.student_id, FIRST);
      if (row && row.live) return res.json({ success: true, already: true });
      if (row && !(req.body || {}).replace) return res.status(409).json({ error: 'This student has started Place 1. Say so to replace it with the example.', has_draft: true });
      const data = R.tidy(Object.assign({}, t.example, { x: 30, y: 62 }), t.kind);
      if (!R.written(data, t, {})) return res.status(500).json({ error: 'The worked example in content/places.json is not a finished place.' });
      const text = JSON.stringify(data), played = JSON.stringify({ v: R.playKey(data, t.kind), a: true, b: true });
      if (row) run(`UPDATE island_places SET data = ?, played = ?, live = ?, status = 'draft', built_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE place_id = ?`, [text, played, text, row.place_id]);
      else run(`INSERT INTO island_places (student_id, place, status, data, played, live, built_at) VALUES (?,?,?,?,?,?,CURRENT_TIMESTAMP)`, [me.student_id, FIRST, 'draft', text, played, text]);
      res.json({ success: true, already: false, name: data.place_name });
    } catch (e) { console.error('places test-first error:', e); res.status(500).json({ error: 'The example could not be set up.' }); }
  });

  // Save the working draft. The status never changes here. The built version follows only when the draft is
  // complete and both of its actions have been played (a change no player would see needs no second play).
  app.put('/api/places/mine/:place', authenticateToken, (req, res) => {
    try {
      const b = builderFor(req, res); if (!b) return;
      const raw = (req.body || {}).data;
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return res.status(400).json({ error: 'Nothing to save.' });
      const text = JSON.stringify(R.tidy(raw, b.t.kind));
      const row = rowFor(b.me.student_id, b.place);
      if (row) { if (row.data !== text) run('UPDATE island_places SET data = ?, updated_at = CURRENT_TIMESTAMP WHERE place_id = ?', [text, row.place_id]); }
      else run('INSERT INTO island_places (student_id, place, status, data) VALUES (?,?,?,?)', [b.me.student_id, b.place, 'draft', text]);
      settle(rowFor(b.me.student_id, b.place), b.t, b.ctx);
      res.json(answer(b));
    } catch (e) { console.error('places save error:', e); res.status(500).json({ error: 'Your place could not be saved.' }); }
  });

  // The author played one action (or one opening) to its end. Everything else must be written first.
  // The second one played makes this version the built one. A consequence is played by surviving its mini game:
  // the moves are sent and replayed here, so "survived" is never taken from the browser.
  app.post('/api/places/mine/:place/play', authenticateToken, (req, res) => {
    try {
      const b = builderFor(req, res); if (!b) return;
      const body = req.body || {}, choice = String(body.choice || '');
      if (R.SIDES.indexOf(choice) === -1) return res.status(400).json({ error: isLater(b.t) ? 'Which opening did you play?' : 'Which action did you play?' });
      const row = rowFor(b.me.student_id, b.place), data = row && parse(row.data);
      if (!data) return res.status(404).json({ error: 'Save your place first.' });
      const left = R.check(data, b.t, {}, b.ctx).filter(c => !c.ok && c.key !== 'played');
      if (left.length) return res.status(400).json({ error: 'Finish the list first: ' + left[0].text });
      // (each opening is replayed from its own start: one player may arrive already holding something)
      if (isLater(b.t) && !R.won(data, body.moves, choice)) return res.status(400).json({ error: 'The game could not survive your mini game with those moves. Play it again.' });
      const played = Object.assign({ v: R.playKey(data, b.t.kind) }, playedFor(row, data, b.t)); played[choice] = true;
      run('UPDATE island_places SET played = ?, updated_at = CURRENT_TIMESTAMP WHERE place_id = ?', [JSON.stringify(played), row.place_id]);
      const first = !row.live, became = settle(rowFor(b.me.student_id, b.place), b.t, b.ctx);
      // just_built: the first time this place is built, for the scene on the page
      res.json(Object.assign({ just_built: first && became }, answer(b)));
    } catch (e) { console.error('places play error:', e); res.status(500).json({ error: 'Your play could not be saved.' }); }
  });

  // "Help me build this": one sentence in, a mini game out. The draft is kept, and handed back for the student to
  // make their own. Nothing but the sentence and fixed instructions is sent (lib/ai_game.js).
  app.post('/api/places/mine/:place/game-draft', authenticateToken, async (req, res) => {
    const b = builderFor(req, res); if (!b) return;
    const key = b.me.student_id + ':' + b.place;
    try {
      if (!isLater(b.t)) return res.status(400).json({ error: 'This place has no mini game.' });
      const info = helperFor(b.me, b.place);
      if (!info.available) return res.status(403).json({ error: 'The helper is switched off for your class. Start from a ready-made game.' });
      if (info.left <= 0) return res.status(429).json({ error: `You have used your ${info.per} helper drafts for this place. Use one of them, or start from a ready-made game.` });
      const description = String((req.body || {}).description || '').replace(/\u0000/g, '').slice(0, info.describe.max_chars).replace(/\s+/g, ' ').trim();
      if (description.split(' ').filter(Boolean).length < info.describe.min_words) return res.status(400).json({ error: `Describe your game in one sentence (at least ${info.describe.min_words} words).` });
      if (/[\w.+-]+@[\w-]+\.\w+|https?:\/\//i.test(description)) return res.status(400).json({ error: 'Leave out email addresses and links.' });
      if (namesAClassmate(description, b.me.class_period)) return res.status(400).json({ error: 'Leave out the names of people in your class. Myth names are fine.' });
      if (busy.has(key)) return res.status(409).json({ error: 'The helper is already working on your game.' });
      busy.add(key);
      const limits = (b.t.game || {}).limits || { maxRules: 10, maxThings: 12 };
      // (a draft is a game to start from: nothing in it is marked as added by the student)
      const tidyGame = g => { const c = R.cleanGame(Object.assign({}, g, { template: '' })); if (c) c.things.forEach(t => { delete t.of; }); return c; };
      // With building allowed, walls that only block the way do not count toward the limit on things
      const build = (b.t.game || {}).build, wallsMost = (build && build.helper_walls) || 0;
      const sized = g => { if (!build) return MG.check(g, limits);
        const walls = g.things.filter(t => R.plain(g, t)).length, others = g.things.length - walls;
        if (others > limits.maxThings) return { ok: false, problems: [`Use at most ${limits.maxThings} things, not counting plain walls. You used ${others}.`] };
        if (walls > wallsMost) return { ok: false, problems: [`Use at most ${wallsMost} plain walls. You used ${walls}.`] };
        return MG.check(g, { maxRules: limits.maxRules, maxThings: 999 }); };
      const log = (outcome, game) => {
        run('INSERT INTO place_game_drafts (student_id, place, class_period, description, outcome, game) VALUES (?,?,?,?,?,?)', [b.me.student_id, b.place, b.me.class_period, description, outcome, game ? JSON.stringify(game) : null]);
        // The teacher's list of everything sent to the helper (Island Approvals, Mini games) shows these too
        run('INSERT INTO game_ai_drafts (pin_id, student_id, class_period, description, outcome) VALUES (?,?,?,?,?)', [0, b.me.student_id, b.me.class_period, description, outcome]);
      };
      let made;
      const mustCarry = carryMode(b.t) === 'required';
      const notes = [carryMode(b.t) ? CARRY_NOTE : '', build ? wallNote(wallsMost) : ''].filter(Boolean).join('\n\n');
      try { made = await AI.draftGame(description, game => { const g = tidyGame(game), r = sized(g);
        return r.ok && mustCarry && !canCarry(g) ? { ok: false, problems: [CARRY_PROBLEM] } : { ok: r.ok, problems: r.problems }; }, notes); }
      catch (e) {
        log('error');
        if (e instanceof AI.HelperError) return res.status(502).json({ error: e.message });
        throw e;
      }
      if (!made.check.ok) { log('problems'); const noItem = made.check.problems[0] === CARRY_PROBLEM;
        return res.status(422).json({ error: noItem ? 'The helper made a game with nothing a player could arrive already holding, so it was thrown away. It did not use up a draft. Put something to pick up in your sentence, and try again.'
          : 'The helper made a game nobody could survive, so it was thrown away. It did not use up a draft. Say more plainly how the player gets through, and try again.', helper: helperFor(b.me, b.place) }); }
      const game = tidyGame(made.game);
      log('ok', game);
      const id = query(`SELECT MAX(draft_id) AS id FROM place_game_drafts WHERE student_id = ? AND place = ? AND outcome = 'ok'`, [b.me.student_id, b.place])[0].id;
      res.json({ draft: Object.assign({}, game, { template: 'draft:' + id }), games: gamesFor(b.me.student_id, b.place), helper: helperFor(b.me, b.place) });
    } catch (e) { console.error('places game-draft error:', e); res.status(500).json({ error: 'The helper had a problem. Try again, or start from a ready-made game.' }); }
    finally { busy.delete(key); }
  });

  app.post('/api/places/mine/:place/submit', authenticateToken, (req, res) => {
    try {
      const b = builderFor(req, res); if (!b) return;
      if (!sends(b.t)) return res.status(400).json({ error: 'This place is not sent by itself. Your teacher can read it at any time, and reads your whole island when you publish it.' });
      const row = rowFor(b.me.student_id, b.place);
      if (!row || !row.live) return res.status(400).json({ error: 'Play both actions first. Then you can send your place.' });
      if (!b.may.send) return res.status(403).json({ error: `Your place is built and saved. You can send it once ${b.un.need} myths are finished. You have finished ${b.un.done}.` });
      const out = placeOut(row, b.t, b.may, b.ctx);
      if (row.status === 'draft' || row.status === 'returned' || out.unsent) {
        run(`UPDATE island_places SET status = 'submitted', submitted_at = CURRENT_TIMESTAMP, review_note = NULL WHERE place_id = ?`, [row.place_id]);
      }
      res.json(answer(b));
    } catch (e) { console.error('places submit error:', e); res.status(500).json({ error: 'Your place could not be sent.' }); }
  });

  // ── Teacher ───────────────────────────────────────────────────────────────
  // What the teacher reads: the built version in words. For a change to an approved place, what changed comes first.
  function reading(row) {
    const t = templates[row.place] || templates[FIRST], kind = t.kind, ctx = isLater(t) ? { first: firstChoice(row.student_id) } : {};
    const live = parse(row.live) || {}, was = row.approved && row.approved !== row.live ? parse(row.approved) : null;
    const parts = was ? R.changed(was, live, kind) : [];
    return { title: live.place_name || 'A place', version: versionOf(row.live), is_change: !!was, changed: parts,
      text: (was ? 'A change to a place you already approved. Classmates keep the approved version until you approve this one.\nChanged: ' + (parts.join(', ') || 'nothing a reader would notice') + '.\n\n' : '') + R.summary(live, kind, ctx) };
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
  // not switched on for this student. The same shape routes/steps.js gives, with which place it is and where the builder is.
  function nextState(student) {
    if (!file || !student || !openTo(student.class_period)) return null;
    const place = currentPlace(student) || FIRST, t = templates[place], un = unlock(student, place), row = rowFor(student.student_id, place), may = doors(un, row),
      p = placeOut(row, t, may, ctxFor(student.student_id, place)), d = p ? p.data : {}, first = missing(student.student_id, place);
    const spot = v => (typeof v === 'number' && v >= 0 && v <= 100 ? v : null);
    // The student's other built places, so each keeps its marker on the map
    const others = ORDER.filter(n => n !== place && openTo(student.class_period, n)).map(n => { const r = rowFor(student.student_id, n), o = parse((r || {}).live);
      return o ? { place: n, name: String(o.place_name || '').trim().slice(0, 60), x: spot(o.x), y: spot(o.y), href: BUILDER + '?place=' + n, ask: asks(student, n, r), status: r.status } : null; }).filter(Boolean);
    return { others, place, kind: t.kind, sends: sends(t), href: BUILDER + (place === FIRST ? '' : '?place=' + place), week: t.round, unlocked: un.unlocked, can_draft: may.draft && !first, can_send: may.send && sends(t), need: un.need, done: un.done, unfinished: un.gods.filter(g => !g.won).map(g => g.name),
      status: p ? p.status : null, left: p ? p.left : null, tested: p ? p.tested : false, has_live: p ? p.built : false, changed: p ? p.changed : false, unsent: p ? p.unsent : false, built: builtCount(student.student_id),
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
  // One place of one student for the teacher to read at any time: the built version, and a draft that is not built yet
  function readFor(r) {
    const t = templates[r.place] || templates[FIRST], ctx = isLater(t) ? { first: firstChoice(r.student_id) } : {};
    const read = r.live ? reading(r) : null, draft = parse(r.data) || {};
    return { place_id: r.place_id, place: r.place, status: r.status, built: !!r.live, is_approved: !!r.approved, waiting: r.status === 'submitted' && !!r.live,
      title: read ? read.title : String(draft.place_name || '').trim(), text: read ? read.text : null, version: read ? read.version : null, is_change: read ? read.is_change : false,
      draft_text: r.live === r.data ? null : R.summary(draft, t.kind, ctx), note: r.review_note || '', built_at: r.built_at, submitted_at: r.submitted_at, reviewed_at: r.reviewed_at, updated_at: r.updated_at };
  }
  // One student's places for the teacher's one-student panel: Place 1 as before, with the later places under `more`
  function forTeacher(studentId) {
    const rows = query('SELECT * FROM island_places WHERE student_id = ? ORDER BY place', [studentId]), first = rows.find(r => r.place === FIRST);
    if (!first) return null;
    return Object.assign(readFor(first), { more: rows.filter(r => r.place !== FIRST).map(readFor) });
  }

  // Test Period reset (routes/island.js): clear that period's places and helper drafts
  function resetPeriod(period) {
    const n = query('SELECT COUNT(*) AS n FROM island_places WHERE student_id IN (SELECT student_id FROM students WHERE class_period = ?)', [period])[0].n;
    run('DELETE FROM island_places WHERE student_id IN (SELECT student_id FROM students WHERE class_period = ?)', [period]);
    run('DELETE FROM place_game_drafts WHERE student_id IN (SELECT student_id FROM students WHERE class_period = ?)', [period]);
    return n;
  }

  return { waiting, resetPeriod, openTo, nextState, builtCount, overview, forTeacher };
};
