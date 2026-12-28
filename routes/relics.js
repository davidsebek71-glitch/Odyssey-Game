// ============================================================================
// RELICS — launch set package P9: every site has a challenge and leaves a relic
// ----------------------------------------------------------------------------
// A quest piece's challenge is its question for visitors (pin_questions), which
// every piece already needs before it can be submitted. Its relic is a name and
// one line, kept on the piece (island_pins.relic_name, relic_line), written by
// the author and approved by the teacher with the piece.
//
// A reader who answers the question receives the relic (island_relics, one row
// for each reader and piece). Two kinds of reader answer in two places:
//   - a crewmate, who may already read the published piece, answers on the
//     piece itself:            POST /api/relics/pins/:id/answer
//   - a visitor from another crew answers inside a voyage visit
//     (routes/voyage.js), which calls answer() below.
// Both go through answer(), so the rule for a wrong answer is the same.
//
// The rule (content/relics.json, lib/relic_rules.js): real class periods play
// under rules.live, Test Period under rules.test. Nobody earns a relic from
// their own piece.
// ============================================================================
const fs = require('fs');
const path = require('path');
const R = require('../lib/relic_rules');

function loadConfig() {
  try { return R.readConfig(JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'content', 'relics.json'), 'utf8'))); }
  catch (e) { console.error('❌ relics.json could not be read; the built-in rules are used:', e.message); return R.readConfig(null); }
}
const clean = (v, max) => (typeof v === 'string' ? v.replace(/\u0000/g, '').replace(/\s+/g, ' ').slice(0, max) : '');

module.exports = function registerRelicRoutes(app, deps) {
  const { authenticateToken, query, run } = deps;
  const cfg = loadConfig();
  let island = null;   // routes/island.js, handed over by attach() once it exists

  const text = v => String(v || '').trim();
  // A piece's relic exists once both its name and its line are written
  const has = pin => !!(pin && pin.quest_id && text(pin.relic_name) && text(pin.relic_line));
  // What this piece needs: 'required', 'optional' or 'none'. A named place (no quest) never has one.
  const need = (pin, quest) => (!pin || !pin.quest_id || !quest ? 'none' : R.needFor(quest.relic, pin.pin_type, cfg));
  const problem = (pin, quest) => R.relicProblem(pin.relic_name, pin.relic_line, need(pin, quest), cfg);
  const rule = period => R.ruleFor(period, cfg);

  const holds = (studentId, pinId) => query('SELECT 1 FROM island_relics WHERE holder_student_id = ? AND pin_id = ? LIMIT 1', [studentId, pinId]).length > 0;
  const earnedBy = pinId => query('SELECT COUNT(*) AS n FROM island_relics WHERE pin_id = ?', [pinId])[0].n;
  const triesFor = (studentId, pinId) => {
    const t = query('SELECT misses, last_miss_at, shown FROM relic_tries WHERE student_id = ? AND pin_id = ?', [studentId, pinId])[0];
    return t ? { misses: t.misses || 0, last_miss_at: t.last_miss_at || null, shown: !!t.shown } : null;
  };
  const question = pinId => {
    const q = query('SELECT prompt, options, correct_index FROM pin_questions WHERE pin_id = ?', [pinId])[0];
    if (!q) return null;
    let options = []; try { options = JSON.parse(q.options || '[]'); } catch (e) { options = []; }
    return { prompt: q.prompt, options, correct_index: q.correct_index };
  };

  // Give a reader a piece's relic. Once, never to the author, and only when the piece has one.
  function grant(holderId, pin, how) {
    if (!has(pin) || holderId === pin.owner_student_id || holds(holderId, pin.pin_id)) return false;
    run('INSERT OR IGNORE INTO island_relics (holder_student_id, pin_id, owner_student_id, how) VALUES (?,?,?,?)',
      [holderId, pin.pin_id, pin.owner_student_id, how === 'shown' ? 'shown' : 'answer']);
    return true;
  }

  // One answer to a piece's question, by a reader who is allowed to read it (the caller checks that).
  // Returns { error } | { waiting, wait_seconds } | { correct, shown, earned, held, misses, wait_seconds, correct_index? }
  function answer(student, pin, answerIndex) {
    const q = question(pin.pin_id);
    if (!q) return { error: 'This piece has no question yet.' };
    const idx = parseInt(answerIndex);
    if (!Number.isInteger(idx) || idx < 0 || idx >= q.options.length) return { error: 'Choose an answer.' };
    const before = triesFor(student.student_id, pin.pin_id);
    const r = R.judge(rule(student.class_period), before, idx === q.correct_index, Date.now());
    if (r.waiting) return r;
    if (!r.closed && !r.correct) {
      run(`INSERT INTO relic_tries (student_id, pin_id, misses, last_miss_at, shown) VALUES (?,?,?,?,?)
           ON CONFLICT(student_id, pin_id) DO UPDATE SET misses = excluded.misses, last_miss_at = excluded.last_miss_at, shown = excluded.shown`,
        [student.student_id, pin.pin_id, r.misses, Date.now(), r.shown ? 1 : 0]);
    }
    const earned = r.earned ? grant(student.student_id, pin, r.correct ? 'answer' : 'shown') : false;
    return { correct: r.correct, shown: r.shown, earned, held: holds(student.student_id, pin.pin_id), misses: r.misses, wait_seconds: r.wait_seconds,
      correct_index: r.correct || r.shown ? q.correct_index : undefined };
  }

  // ── What each kind of viewer is told about a piece's relic ────────────────
  // The author and the teacher: the relic itself, what the piece needs, and how many readers hold it
  function ownerCard(pin, quest) {
    const n = need(pin, quest);
    if (n === 'none') return null;
    return { need: n, name: pin.relic_name || '', line: pin.relic_line || '', earned_by: has(pin) && pin.status === 'published' ? earnedBy(pin.pin_id) : 0 };
  }
  // A reader (a student who is not the author): whether there is a relic, and its name and line only once they hold it.
  // `challenge` is the question to answer on the piece itself; it is left out while the reader has a voyage visit
  // open on this piece (the visit asks it) and for anyone who already holds the relic.
  function readerView(pin, viewer) {
    const out = { has_relic: has(pin), relic_held: false, relic: null, challenge: null };
    if (!out.has_relic || !viewer || viewer.student_id === pin.owner_student_id) return out;
    out.relic_held = holds(viewer.student_id, pin.pin_id);
    if (out.relic_held) { out.relic = { name: pin.relic_name, line: pin.relic_line }; return out; }
    if (pin.status !== 'published') return out;
    const q = question(pin.pin_id);
    if (!q) return out;
    const inVisit = query(`SELECT 1 FROM island_visits WHERE visitor_student_id = ? AND pin_id = ? AND status = 'open' LIMIT 1`, [viewer.student_id, pin.pin_id]).length > 0;
    if (inVisit) return out;
    const t = triesFor(viewer.student_id, pin.pin_id), r = rule(viewer.class_period);
    out.challenge = { prompt: q.prompt, options: q.options, misses: t ? t.misses : 0, closed: !!(t && t.shown),
      correct_index: t && t.shown ? q.correct_index : undefined, wait_seconds: R.waitSeconds(r, t, Date.now()) };
    return out;
  }
  // In a voyage visit: the relic line for the visit screen
  function visitView(pin, visitor) {
    const held = has(pin) && holds(visitor.student_id, pin.pin_id);
    return { has_relic: has(pin), held, name: held ? pin.relic_name : undefined, line: held ? pin.relic_line : undefined,
      wait_seconds: R.waitSeconds(rule(visitor.class_period), triesFor(visitor.student_id, pin.pin_id), Date.now()) };
  }

  // ── Collections ───────────────────────────────────────────────────────────
  // How many of an island's relics a reader holds, of how many its published pieces leave
  function onIsland(viewerId, ownerId) {
    const total = query(`SELECT COUNT(*) AS n FROM island_pins WHERE owner_student_id = ? AND status = 'published' AND quest_id IS NOT NULL
      AND TRIM(COALESCE(relic_name, '')) != '' AND TRIM(COALESCE(relic_line, '')) != ''`, [ownerId])[0].n;
    const held = query(`SELECT COUNT(*) AS n FROM island_relics r JOIN island_pins p ON p.pin_id = r.pin_id
      WHERE r.holder_student_id = ? AND r.owner_student_id = ? AND p.status = 'published'`, [viewerId, ownerId])[0].n;
    return { held, total };
  }
  // A student's shelf: the relics their own published pieces leave, and the relics they hold, island by island
  function shelf(studentId) {
    const made = query(`SELECT p.pin_id, p.title, p.relic_name, p.relic_line, (SELECT COUNT(*) FROM island_relics r WHERE r.pin_id = p.pin_id) AS earned_by
      FROM island_pins p WHERE p.owner_student_id = ? AND p.status = 'published' AND p.quest_id IS NOT NULL
      AND TRIM(COALESCE(p.relic_name, '')) != '' AND TRIM(COALESCE(p.relic_line, '')) != '' ORDER BY p.published_at, p.pin_id`, [studentId])
      .map(p => ({ pin_id: p.pin_id, piece: p.title || 'Untitled', name: p.relic_name, line: p.relic_line, earned_by: p.earned_by }));
    const rows = query(`SELECT r.pin_id, r.owner_student_id, r.earned_at, p.title, p.relic_name, p.relic_line, s.name AS owner_name
      FROM island_relics r JOIN island_pins p ON p.pin_id = r.pin_id JOIN students s ON s.student_id = r.owner_student_id
      WHERE r.holder_student_id = ? AND p.status = 'published' ORDER BY s.name, r.earned_at, r.relic_id`, [studentId]);
    const islands = [];
    rows.forEach(r => {
      let i = islands.find(x => x.owner_student_id === r.owner_student_id);
      if (!i) { i = { owner_student_id: r.owner_student_id, owner_name: r.owner_name, relics: [] }; islands.push(i); }
      i.relics.push({ pin_id: r.pin_id, piece: r.title || 'Untitled', name: r.relic_name, line: r.relic_line });
    });
    return { made, held: islands, held_count: rows.length };
  }

  // Test Period reset: the relics its students hold, the relics held from its pieces, and their tries.
  // Called before the pieces themselves are removed.
  function resetPeriod(period) {
    const STU = '(SELECT student_id FROM students WHERE class_period = ?)', PINS = '(SELECT pin_id FROM island_pins WHERE class_period = ?)';
    const n = query(`SELECT COUNT(*) AS n FROM island_relics WHERE holder_student_id IN ${STU} OR pin_id IN ${PINS}`, [period, period])[0].n;
    run(`DELETE FROM island_relics WHERE holder_student_id IN ${STU} OR pin_id IN ${PINS}`, [period, period]);
    run(`DELETE FROM relic_tries WHERE student_id IN ${STU} OR pin_id IN ${PINS}`, [period, period]);
    return n;
  }

  const waitText = s => (s >= 90 ? `about ${Math.round(s / 60)} minutes` : s >= 45 ? 'about a minute' : `${s} seconds`);

  // ── A crewmate answers a published piece's question, on the piece ─────────
  app.post('/api/relics/pins/:id/answer', authenticateToken, (req, res) => {
    try {
      if (req.user.type !== 'student') return res.status(403).json({ error: 'Students only' });
      const me = island.getStudent(req.user.id);
      const pin = island.getPin(parseInt(req.params.id));
      if (!me || !pin || pin.status !== 'published' || !pin.quest_id) return res.status(404).json({ error: 'Piece not found' });
      if (pin.owner_student_id === me.student_id) return res.status(400).json({ error: 'That is your own piece. Its relic is for your readers.' });
      // Only someone who may already read the piece: the author's crew, or a visitor whose visit is finished
      const visit = island.myVisit(req, pin.pin_id);
      if (island.islandAccess(req, pin.owner_student_id) !== 'full' && !(visit && visit.status === 'completed')) {
        return res.status(visit ? 409 : 404).json({ error: visit ? 'Answer the question in your visit.' : 'Piece not found' });
      }
      if (!has(pin)) return res.status(409).json({ error: 'This piece leaves no relic.' });
      if (holds(me.student_id, pin.pin_id)) return res.json(Object.assign({ already: true }, readerView(pin, me)));
      const r = answer(me, pin, (req.body || {}).answer_index);
      if (r.error) return res.status(400).json({ error: r.error });
      if (r.waiting) return res.status(429).json({ error: `Read the piece again. You can try once more in ${waitText(r.wait_seconds)}.`, wait_seconds: r.wait_seconds });
      res.json(Object.assign({ correct: r.correct, shown: r.shown, earned: r.earned, wait_seconds: r.wait_seconds }, readerView(pin, me)));
    } catch (e) { console.error('relic answer:', e); res.status(500).json({ error: 'Could not check the answer. Try again.' }); }
  });

  // ── My relics: the ones my pieces leave and the ones I hold ───────────────
  app.get('/api/relics/mine', authenticateToken, (req, res) => {
    try {
      if (req.user.type !== 'student') return res.status(403).json({ error: 'Students only' });
      res.json(shelf(req.user.id));
    } catch (e) { console.error('relics mine:', e); res.status(500).json({ error: 'Could not load your relics.' }); }
  });

  return { config: cfg, attach(i) { island = i; }, has, need, problem, rule, holds, grant, answer, ownerCard, readerView, visitView, onIsland, shelf, resetPeriod, waitText, clean };
};
