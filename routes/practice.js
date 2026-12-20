// ============================================================================
// THE PRACTICE ISLAND — one finished island to play (content/practice_island.json)
// ----------------------------------------------------------------------------
// The model of what every student is building: a founding trouble, three
// challenges that each give the visitor a relic, and an ending that needs all
// three. Its page is public/practice_island.html.
//
// Nothing is stored. The page keeps the visitor's relics in the browser, and
// every answer is checked here, so the answers never reach the browser.
//
//   GET  /api/practice/island          the island without its answers
//   POST /api/practice/step            { site, at, choice }  → the next step of a "path" puzzle
//   POST /api/practice/solve           { site, answer }      → { ok, relic } or { ok: false, message }
//   POST /api/practice/ending          { order: [relic keys] } → { ok, resolution } or { ok: false, message }
//
// "open_to" in the content file: 'teacher' (the teacher only) or 'everyone'.
// ============================================================================
const fs = require('fs');
const path = require('path');

function load() {
  try { return JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'content', 'practice_island.json'), 'utf8')); }
  catch (e) { console.error('❌ practice_island.json could not be read:', e.message); return null; }
}

// One step of a path puzzle as the visitor sees it: its text and its choices, never where a choice leads
function stepOut(nodes, id) {
  const n = nodes[id];
  if (!n) return null;
  return { at: id, text: n.text, choices: (n.choices || []).map(c => c.label), fail: !!n.fail, win: !!n.win };
}
// A puzzle without its answer
function puzzleOut(p) {
  if (p.type === 'path') return { type: 'path', prompt: p.prompt, first: stepOut(p.nodes, p.start) };
  if (p.type === 'sum') return { type: 'sum', prompt: p.prompt, stones: p.stones, pick: p.pick, target: p.target };
  if (p.type === 'dials') return { type: 'dials', prompt: p.prompt, options: p.options, dials: p.dials };
  if (p.type === 'order') return { type: 'order', prompt: p.prompt, slots: p.answer.length };
  return { type: p.type, prompt: p.prompt };
}
// Is this answer right? (the "path" puzzle is solved step by step, in /step)
function solved(p, answer) {
  if (p.type === 'sum') {
    if (!Array.isArray(answer) || answer.length !== p.pick) return false;
    const idx = answer.map(Number);
    if (idx.some(i => !Number.isInteger(i) || i < 0 || i >= p.stones.length) || new Set(idx).size !== idx.length) return false;
    return idx.reduce((sum, i) => sum + p.stones[i], 0) === p.target;
  }
  if (p.type === 'dials' || p.type === 'order') {
    return Array.isArray(answer) && answer.length === p.answer.length && answer.every((a, i) => a === p.answer[i]);
  }
  return false;
}

module.exports = function registerPracticeRoutes(app, deps) {
  const { authenticateToken } = deps;
  const data = load();
  const site = key => (data ? data.sites.find(s => s.key === key) : null);
  // Who may play: the teacher always; students only when the content file opens it to everyone
  const allowed = (req, res) => {
    if (!data) { res.status(503).json({ error: 'The practice island could not be loaded.' }); return false; }
    if (req.user && req.user.type === 'teacher') return true;
    if (data.open_to === 'everyone') return true;
    res.status(403).json({ error: 'The practice island is not open yet.' }); return false;
  };

  app.get('/api/practice/island', authenticateToken, (req, res) => {
    if (!allowed(req, res)) return;
    const teacher = req.user.type === 'teacher';
    res.json({
      title: data.title, author: data.author, trouble: data.trouble, arrival: data.arrival, open_to: data.open_to,
      sites: data.sites.map(s => ({ key: s.key, name: s.name, x: s.x, y: s.y, story_title: s.story_title, story: s.story,
        notes: teacher ? s.notes : undefined, puzzle: puzzleOut(s.puzzle),
        // The relic is named only once it is earned: here just that there is one
        relic: { key: s.relic.key, icon: s.relic.icon } })),
      ending: { name: data.ending.name, x: data.ending.x, y: data.ending.y, locked: data.ending.locked, story: data.ending.story,
        notes: teacher ? data.ending.notes : undefined, puzzle: puzzleOut(data.ending.puzzle) }
    });
  });

  // A path puzzle, one choice at a time. A wrong turn ends it; the last right turn gives the relic.
  app.post('/api/practice/step', authenticateToken, (req, res) => {
    if (!allowed(req, res)) return;
    const s = site((req.body || {}).site);
    if (!s || s.puzzle.type !== 'path') return res.status(404).json({ error: 'No such path.' });
    const here = s.puzzle.nodes[(req.body || {}).at];
    const pick = here && (here.choices || [])[parseInt((req.body || {}).choice)];
    if (!pick) return res.status(400).json({ error: 'Choose one of the ways.' });
    const next = stepOut(s.puzzle.nodes, pick.to);
    if (!next) return res.status(500).json({ error: 'That way leads nowhere.' });
    if (next.fail) return res.json({ step: next, ok: false, message: data.sleep });
    if (next.win) return res.json({ step: next, ok: true, relic: s.relic });
    res.json({ step: next });
  });

  app.post('/api/practice/solve', authenticateToken, (req, res) => {
    if (!allowed(req, res)) return;
    const s = site((req.body || {}).site);
    if (!s || s.puzzle.type === 'path') return res.status(404).json({ error: 'No such puzzle.' });
    if (solved(s.puzzle, (req.body || {}).answer)) return res.json({ ok: true, relic: s.relic });
    res.json({ ok: false, message: s.puzzle.miss });
  });

  // The ending: every relic, placed in the right order
  app.post('/api/practice/ending', authenticateToken, (req, res) => {
    if (!allowed(req, res)) return;
    const e = data.ending;
    if (solved(e.puzzle, (req.body || {}).order)) return res.json({ ok: true, resolution: e.resolution, cost: e.cost });
    res.json({ ok: false, message: e.puzzle.miss });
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
