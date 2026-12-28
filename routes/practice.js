// ============================================================================
// THE MODEL ISLAND — one finished island to play (content/practice_island.json)
// ----------------------------------------------------------------------------
// What every student is building: a founding trouble, five places in order, a
// first choice that comes back at place 3, a journal, and two endings.
// Its page is public/practice_island.html.
//
// Nothing is stored here. The page keeps the visitor's place in the browser,
// and every answer is checked here, so answers and endings are not sent early.
//
//   GET  /api/practice/island                      the island, without answers
//   POST /api/practice/choose  { choice }          → { result, entry }           place 1
//   POST /api/practice/before  { place, first }    → { before }                  how the first choice comes back
//   POST /api/practice/solve   { place, answer }   → { ok, win, entry } or { ok, win, decision } or { ok: false, message }
//   POST /api/practice/ending  { first, end }      → { title, text, made }
//
// "open_to" in the content file: 'everyone' or 'teacher' (the teacher only).
// ============================================================================
const fs = require('fs');
const path = require('path');

function load() {
  try { return JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'content', 'practice_island.json'), 'utf8')); }
  catch (e) { console.error('❌ practice_island.json could not be read:', e.message); return null; }
}

// A puzzle without its answer
function puzzleOut(p) {
  const out = { type: p.type, prompt: p.prompt, hint: p.hint };
  if (p.type === 'sum') Object.assign(out, { stones: p.stones, pick: p.pick });
  if (p.type === 'dials') Object.assign(out, { options: p.options, dials: p.dials });
  if (p.type === 'order') out.slots = p.answer.length;
  return out;
}
const plain = t => String(t).toLowerCase().replace(/[^a-z0-9]/g, '');
// Is this answer right?
function solved(p, answer) {
  if (p.type === 'sum') {
    if (!Array.isArray(answer) || answer.length !== p.pick) return false;
    const idx = answer.map(Number);
    if (idx.some(i => !Number.isInteger(i) || i < 0 || i >= p.stones.length) || new Set(idx).size !== idx.length) return false;
    return idx.reduce((sum, i) => sum + p.stones[i], 0) === p.target;
  }
  if (p.type === 'word') return typeof answer === 'string' && p.answers.includes(plain(answer));
  if (p.type === 'dials' || p.type === 'order') {
    return Array.isArray(answer) && answer.length === p.answer.length && answer.every((a, i) => a === p.answer[i]);
  }
  return false;
}

module.exports = function registerPracticeRoutes(app, deps) {
  const { authenticateToken } = deps;
  const data = load();
  const all = data ? data.places.concat(data.finale) : [];
  const options = data ? data.places[0].choice.options : [];
  const firstOf = v => options.find(o => o.key === v);
  // Who may play: the teacher always; students when the content file opens it to everyone
  const allowed = (req, res) => {
    if (!data) { res.status(503).json({ error: 'The model island could not be loaded.' }); return false; }
    if (req.user && req.user.type === 'teacher') return true;
    if (data.open_to === 'everyone') return true;
    res.status(403).json({ error: 'The model island is not open yet.' }); return false;
  };
  const labels = c => ({ prompt: c.prompt, options: c.options.map(o => ({ key: o.key, label: o.label })) });

  app.get('/api/practice/island', authenticateToken, (req, res) => {
    if (!allowed(req, res)) return;
    const teacher = req.user.type === 'teacher';
    res.json({
      title: data.title, trouble: data.trouble, discuss: teacher ? data.discuss : undefined,
      next_wait_seconds: teacher ? 0 : Math.min(60, Math.max(0, Number(data.next_wait_seconds) || 0)),
      places: all.map(p => ({ key: p.key, name: p.name, x: p.x, y: p.y, story: p.story, returns: !!p.before,
        choice: p.choice ? labels(p.choice) : undefined, puzzle: p.puzzle ? puzzleOut(p.puzzle) : undefined,
        notes: teacher ? p.notes : undefined }))
    });
  });

  app.post('/api/practice/choose', authenticateToken, (req, res) => {
    if (!allowed(req, res)) return;
    const pick = firstOf((req.body || {}).choice);
    if (!pick) return res.status(400).json({ error: 'Choose one of the two.' });
    res.json({ result: pick.result, entry: data.places[0].entry });
  });

  app.post('/api/practice/before', authenticateToken, (req, res) => {
    if (!allowed(req, res)) return;
    const p = all.find(x => x.key === (req.body || {}).place), first = firstOf((req.body || {}).first);
    if (!p || !p.before || !first) return res.status(400).json({ error: 'That part of the story could not be found.' });
    res.json({ before: p.before[first.key] });
  });

  app.post('/api/practice/solve', authenticateToken, (req, res) => {
    if (!allowed(req, res)) return;
    const p = all.find(x => x.key === (req.body || {}).place);
    if (!p || !p.puzzle) return res.status(404).json({ error: 'No such puzzle.' });
    if (!solved(p.puzzle, (req.body || {}).answer)) return res.json({ ok: false, message: p.puzzle.miss });
    res.json({ ok: true, win: p.puzzle.win, entry: p.entry, decision: p.decision ? labels(p.decision) : undefined });
  });

  app.post('/api/practice/ending', authenticateToken, (req, res) => {
    if (!allowed(req, res)) return;
    const first = firstOf((req.body || {}).first), end = (req.body || {}).end;
    const e = data.finale.decision.options.some(o => o.key === end) ? data.finale.endings[end] : null;
    if (!first || !e) return res.status(400).json({ error: 'Choose one of the two.' });
    res.json({ title: e.title, text: [e.first[first.key]].concat(e.text), made: data.made, of: data.finale.decision.options.length });
  });

  // ── The step template trial (content/step_templates.json): the fill-in form for one step of a student's island.
  //    The page (public/step_builder.html) keeps the draft in the browser; this only hands over the template.
  let templates = null;
  try { templates = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'content', 'step_templates.json'), 'utf8')); }
  catch (e) { console.error('❌ step_templates.json could not be read:', e.message); }
  app.get('/api/practice/template', authenticateToken, (req, res) => {
    if (!templates) return res.status(503).json({ error: 'The step template could not be loaded.' });
    if (!(req.user && req.user.type === 'teacher') && templates.open_to !== 'everyone') return res.status(403).json({ error: 'The step builder is not open yet.' });
    // The mini game kind needs the ready-made games and its limits beside the template (as routes/steps.js gives them to a student)
    let games = []; try { games = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'content', 'game_templates.json'), 'utf8')).templates || []; } catch (e) { games = []; }
    res.json({ open_to: templates.open_to, hint: templates.hint, template: Object.assign({}, templates.week1, { game_templates: games, types_game: (templates.types || {}).game || {} }), types: templates.types, opens: templates.opens });
  });

  return { data, solved, puzzleOut };
};
module.exports.solved = solved;
module.exports.puzzleOut = puzzleOut;
