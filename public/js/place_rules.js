// ============================================================================
// The places of a student's island: the checks, as pure functions (content/places.json).
// Used by public/place_builder.html in the browser, and by routes/places.js and the tests in Node.
//
// Place 1 is a choice: a short arrival, one question, two actions that are both worth taking, a result
// for each, one line for each saying what is different afterwards (the fields a_remember and b_remember), and a discovery
// for the player's journal.
// A choice has no wrong answer, so there is no lock to open and no hint. The author's own test is to
// play the place once for each action.
//
// Place 3 is a consequence (David, December 29, 2026): two short openings, one for each action of Place 1,
// then the scene both paths share, a mini game to survive, the survival clue as a sentence of that scene,
// a free hint and a discovery. The author's own test is to play it once for each opening and survive both times.
// The mini game is one of the ready-made games or a draft the helper made for this student (lib/ai_game.js);
// either way the author may change names, pictures, words, questions and positions, and nothing else.
// The Place 1 choice reaches the room too (David, December 29, 2026): one of the two players arrives already holding one
// item of the game, and the other finds it in the room. Who and what are kept on the place, beside the game
// (carry_side, carry_thing), never inside the game. Both players must be able to survive, and that player's opening
// has to name the thing. The form says whether this is asked for: game.carried is 'required', 'optional' or left out.
//
// Every function takes the kind of place ('choice' or 'consequence'); left out, it is a choice.
// ============================================================================
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./step_rules.js'), require('./minigame.js'));
  else root.PlaceRules = factory(root.StepRules, root.MiniGame);
})(this, function (SR, MG) {
  var words = function (t) { return String(t || '').trim().split(/\s+/).filter(Boolean); };
  var count = function (t) { return words(t).length; };
  // Letters and numbers only, lower case, single spaces: two actions that differ only in capitals are the same action
  var norm = function (t) { return String(t || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim(); };
  var SIDES = ['a', 'b'], NTH = { a: 'first', b: 'second' };

  // What the form holds, each field with the most it may hold. Nothing else is ever stored.
  var TEXT1 = { place_name: 80, story: 2000, prompt: 200, a_action: 160, a_reason: 400, a_result: 900, a_remember: 400, b_action: 160, b_reason: 400, b_result: 900, b_remember: 400,
    discovery_name: 80, discovery_line: 400, myth: 40, borrowed: 1200 };
  // What a player reads. A change to any of these means the author plays both choices again.
  var PLAYED1 = ['place_name', 'story', 'prompt', 'a_action', 'a_result', 'b_action', 'b_result', 'discovery_name', 'discovery_line'];
  // Each field, as the teacher is told about it when an approved place changes
  var LABEL1 = { place_name: 'the name', spot: 'the spot on the map', story: 'the story', prompt: 'the question', a_action: 'the first action', a_reason: 'the reason for the first action', a_result: 'what happens after the first action',
    a_remember: 'what is different after the first action', b_action: 'the second action', b_reason: 'the reason for the second action', b_result: 'what happens after the second action',
    b_remember: 'what is different after the second action', discovery_name: 'the discovery', discovery_line: 'the discovery', myth: 'the myth borrowed from', borrowed: 'what was borrowed' };
  // The same three lists for a consequence. Its mini game is kept beside the text (see tidy).
  var TEXT3 = { place_name: 80, a_before: 900, b_before: 900, story: 2400, clue: 400, hint: 300, discovery_name: 80, discovery_line: 400, myth: 40, borrowed: 1200, carry_side: 1, carry_thing: 20 };
  var PLAYED3 = ['place_name', 'a_before', 'b_before', 'story', 'hint', 'discovery_name', 'discovery_line'];
  var LABEL3 = { place_name: 'the name', spot: 'the spot on the map', a_before: 'the opening after the first action', b_before: 'the opening after the second action', story: 'the story', clue: 'the survival clue',
    hint: 'the hint', discovery_name: 'the discovery', discovery_line: 'the discovery', myth: 'the myth borrowed from', borrowed: 'what was borrowed', game: 'the mini game',
    carry_side: 'who arrives already holding something', carry_thing: 'what that player arrives holding' };
  var isLater = function (kind) { return kind === 'consequence'; };
  var TEXT = function (kind) { return isLater(kind) ? TEXT3 : TEXT1; }, PLAYED = function (kind) { return isLater(kind) ? PLAYED3 : PLAYED1; }, LABEL = function (kind) { return isLater(kind) ? LABEL3 : LABEL1; };
  var gameText = function (g) { return g ? JSON.stringify(g) : ''; };
  // An action as it is named on the page: in quotation marks, without the full stop it may end in ('' when there is none)
  var quoted = function (t) { var a = String(t || '').trim().replace(/[.!?]+$/, '').trim(); return a ? '"' + a + '"' : ''; };

  // A place as it is stored: only the form's fields, each of the right type and no longer than it could be.
  // Whether the author has played it is never taken from here; the server keeps that itself.
  function tidy(place, kind) {
    var p = place || {}, out = {}, TEXT = (isLater(kind) ? TEXT3 : TEXT1);
    var pct = function (v) { return typeof v === 'number' && isFinite(v) && v >= 0 && v <= 100 ? Math.round(v * 10) / 10 : null; };
    Object.keys(TEXT).forEach(function (k) { out[k] = typeof p[k] === 'string' ? p[k].replace(/\u0000/g, '').slice(0, TEXT[k]) : ''; });
    out.x = pct(p.x); out.y = pct(p.y);
    if (isLater(kind)) {
      out.game = SR && p.game ? SR.cleanGame(p.game) : null;
      out.carry_side = SIDES.indexOf(out.carry_side) !== -1 ? out.carry_side : '';
      out.carry_thing = out.carry_thing.replace(/[^a-z0-9_]/gi, '');
    }
    return out;
  }
  // One string that changes exactly when what a player reads changes (spaces at the ends do not count)
  function playKey(place, kind) { var p = place || {};
    var held = isLater(kind) ? carried(p) : null;
    return JSON.stringify(PLAYED(kind).map(function (k) { return String(p[k] || '').replace(/\s+/g, ' ').trim(); }).concat(isLater(kind) ? [gameText(SR && p.game ? SR.cleanGame(p.game) : null)] : [])
      .concat(held ? ['holding:' + held.side + ':' + held.thing] : [])); }
  // The parts that differ between two versions, in words, for the teacher: ['the story', 'the second action']
  function changed(before, after, kind) {
    var a = tidy(before, kind), b = tidy(after, kind), out = [], TEXT = (isLater(kind) ? TEXT3 : TEXT1), LABEL = (isLater(kind) ? LABEL3 : LABEL1);
    var add = function (label) { if (out.indexOf(label) === -1) out.push(label); };
    Object.keys(TEXT).forEach(function (k) { if (a[k].replace(/\s+/g, ' ').trim() !== b[k].replace(/\s+/g, ' ').trim()) add(LABEL[k]); });
    if (a.x !== b.x || a.y !== b.y) add(LABEL.spot);
    if (isLater(kind) && gameText(a.game) !== gameText(b.game)) add(LABEL.game);
    return out;
  }

  // A story as a player reads it: short pieces of about `size` words, one after another (the model island's reading
  // windows). A paragraph stays whole when it fits; a long paragraph is cut between sentences.
  function pieces(text, size) {
    var max = size || 45, out = [], n = 0;
    String(text || '').split(/\n+/).map(function (x) { return x.trim(); }).filter(Boolean).forEach(function (para) {
      var parts = count(para) <= max ? [para] : (para.match(/[^.!?]+[.!?]+["'”’)]*\s*|[^.!?]+$/g) || [para]).map(function (x) { return x.trim(); }).filter(Boolean);
      var whole = parts.length === 1, run = '';
      var push = function (t) { var last = out[out.length - 1]; if (last && n + count(t) <= max) { last.push(t); n += count(t); } else { out.push([t]); n = count(t); } };
      if (whole) return push(para);
      // sentences of one long paragraph: gathered into runs that fit, each run a paragraph of its own on the page
      parts.forEach(function (s) { if (run && count(run) + count(s) > max) { push(run); run = s; } else run = run ? run + ' ' + s : s; });
      if (run) push(run);
    });
    return out;
  }

  // Every check for a choice place, in the order the form asks for things.
  // `played` is { a, b }: which actions the author has played since the last change a player would see.
  // Returns [{ key, section, ok, text }]: text says what is still needed, or what is done.
  function check(place, t, played, ctx) {
    if (t && isLater(t.kind)) return checkLater(place, t, played, ctx);
    var p = place || {}, done = played || {}, out = [];
    var add = function (key, section, ok, need, good) { out.push({ key: key, section: section, ok: !!ok, text: ok ? good : need }); };
    var between = function (n, lim) { return n >= lim.min_words && n <= lim.max_words; };
    // The first thing wrong with a pair of fields, said for the action it belongs to; '' when both are fine.
    // `noun` names the thing, with {n} where "first" or "second" goes.
    var pair = function (field, lim, noun) {
      for (var i = 0; i < SIDES.length; i++) {
        var n = count(p[SIDES[i] + '_' + field]), what = noun.replace('{n}', NTH[SIDES[i]]);
        if (!n) return 'Write ' + what + '.';
        if (n < lim.min_words) return 'Add to ' + what + ': at least ' + lim.min_words + ' words (you have ' + n + ').';
        if (n > lim.max_words) return 'Shorten ' + what + ': ' + lim.max_words + ' words at most (you have ' + n + ').';
      }
      return '';
    };

    var name = String(p.place_name || '').trim();
    add('place_name', 'location', name.length >= t.place_name.min_chars && name.length <= t.place_name.max_chars, 'Name this place. The name is yours to choose.', 'The place has a name.');
    add('spot', 'location', typeof p.x === 'number' && typeof p.y === 'number', 'Tap your map to show where this place is.', 'It has a spot on the map.');

    var n = count(p.story);
    add('story', 'story', between(n, t.story), n < t.story.min_words ? 'Write the arrival: at least ' + t.story.min_words + ' words (you have ' + n + ').' : 'Your story is too long: ' + t.story.max_words + ' words at most (you have ' + n + '). Save some for the results.',
      'The arrival is written (' + n + ' words).');

    var q = String(p.prompt || '').trim();
    add('prompt', 'choice', q.length >= t.prompt.min_chars && q.length <= t.prompt.max_chars, 'Ask the question the player has to answer.', 'The player is asked a question.');
    var actionProblem = pair('action', t.action, 'the {n} action'), same = !actionProblem && norm(p.a_action) === norm(p.b_action);
    add('actions', 'choice', !actionProblem && !same, same ? 'Your two actions are the same. Give the player two different things to do.' : actionProblem, 'The player has two actions to choose from.');
    var reasonProblem = pair('reason', t.reason, 'a reason a player might pick the {n} action');
    add('reasons', 'choice', !reasonProblem, reasonProblem, 'Each action has a reason a player might pick it.');

    var resultProblem = pair('result', t.result, 'what happens after the {n} action'), sameResult = !resultProblem && norm(p.a_result) === norm(p.b_result);
    add('results', 'happens', !resultProblem && !sameResult, sameResult ? 'Both actions lead to the same words. Something has to change because of the choice.' : resultProblem, 'Each action has its own result.');
    var rememberProblem = pair('remember', t.remember, 'the line that says what is different after the {n} action');
    add('remember', 'happens', !rememberProblem, rememberProblem, 'You said what is different after each action.');

    var dn = String(p.discovery_name || '').trim(), dl = count(p.discovery_line);
    add('discovery', 'discovery', dn.length >= t.discovery_name.min_chars && dn.length <= t.discovery_name.max_chars && between(dl, t.discovery_line),
      dn.length < t.discovery_name.min_chars ? 'Name what goes into the player\'s journal here.' : 'Say in one line what the discovery is (' + t.discovery_line.min_words + ' to ' + t.discovery_line.max_words + ' words).', 'The player has a discovery for their journal.');

    var b = count(p.borrowed), mythOk = t.myths.indexOf(p.myth) !== -1;
    add('myth', 'mythology', mythOk && between(b, t.borrowed), !mythOk ? 'Choose the myth you borrowed from.' : b < t.borrowed.min_words ? 'Say what you borrowed and how you changed it: at least ' + t.borrowed.min_words + ' words (you have ' + b + ').' : 'Keep it to ' + t.borrowed.max_words + ' words.',
      'You said what you borrowed and how you changed it.');

    var both = !!done.a && !!done.b, one = !!done.a !== !!done.b;
    add('played', 'play', both, one ? 'Play your place once more and choose the other action.' : 'Play your place twice: once for each action.', 'You played both actions.');
    return out;
  }
  // ── A consequence (Place 3) ────────────────────────────────────────────────
  // The sentences of a story a survival clue can be: each at least `min` words long
  function sentences(text, min) {
    return String(text || '').split(/(?<=[.!?])\s+|\n+/).map(function (x) { return x.trim(); }).filter(function (x) { return count(x) >= (min || 1); });
  }
  // What is wrong with a place's mini game, first problem first; [] when a player can survive it.
  // `games` are the games this author may start from: the ready-made ones and their own helper drafts.
  function gameIssues(game, games, limits) {
    if (!MG || !SR) return ['The mini game engine is not loaded.'];
    if (!game || !game.template) return ['Choose a mini game to start from, or ask the helper for a draft.'];
    var from = (games || []).filter(function (x) { return x.key === game.template; })[0];
    if (!from) return ['Choose a mini game to start from, or ask the helper for a draft.'];
    if (!SR.sameShape(game, SR.cleanGame(from))) return ['This mini game no longer matches the one it started from. Choose it again to start over.'];
    return MG.check(game, limits || { maxRules: 10, maxThings: 12 }).problems;
  }
  // ── What one player arrives already holding ───────────────────────────────
  // Who arrives holding what: { side, thing }, or null until both are chosen
  function carried(place) { var p = place || {}; return SIDES.indexOf(p.carry_side) !== -1 && p.carry_thing ? { side: p.carry_side, thing: String(p.carry_thing) } : null; }
  // What a player who chose this side of Place 1 starts the mini game holding: a list of item ids, usually empty
  function startFor(place, side) { var c = carried(place); return c && c.side === side ? [c.thing] : []; }
  // The things of a game a player could arrive holding: every item that starts in the room in plain sight and that no
  // rule makes appear. `ok` says a player who arrives holding it can still survive (the engine searches for a way).
  // The last game asked about is kept, because the page asks again at every keystroke.
  var lastChoices = { key: null, list: [] };
  function carryChoices(game) {
    if (!MG || !game || !Array.isArray(game.things)) return [];
    var key = gameText(game);
    if (lastChoices.key === key) return lastChoices.list;
    var appears = {}; (game.rules || []).forEach(function (r) { if (r.then && r.then.do === 'appear') appears[r.then.thing] = true; });
    // (a game with something still wrong in it is not searched: nothing in it can be offered yet)
    var plain = MG.problems(game, { maxRules: 99, maxThings: 99 }).length === 0;
    var list = game.things.filter(function (t) { return t.type === 'item' && !t.hidden && !appears[t.id]; }).map(function (t) {
      return { id: t.id, name: t.name, emoji: t.emoji, ok: plain && MG.findWin(game, undefined, [t.id]).canWin };
    });
    lastChoices = { key: key, list: list };
    return list;
  }
  // What is wrong with who-holds-what, in words; '' when it is fine. `required`: every place must choose.
  function carryIssue(place, required) {
    var p = place || {}, c = carried(p);
    if (!p.game) return required ? 'Choose your mini game first. Then choose which player arrives already holding something from its room.' : '';
    var list = carryChoices(p.game), can = list.filter(function (x) { return x.ok; });
    if (!can.length) return required || c ? 'This game has nothing a player can arrive already holding. Start from a game with something to pick up.' : '';
    if (!c) return required || p.carry_side || p.carry_thing ? 'Choose which player arrives already holding something from the room, and what it is.' : '';
    var it = list.filter(function (x) { return x.id === c.thing; })[0];
    if (!it) return 'The thing you chose is not in this game. Choose what that player arrives holding again.';
    if (!it.ok) return 'A player who arrives already holding ' + quoted(it.name) + ' cannot survive this game. Choose a different thing.';
    return '';
  }
  // The thing one player arrives holding, as the game names it: { side, id, name, emoji }; null when none is chosen or it is not in the game
  function carriedThing(place) {
    var c = carried(place), t = c && place.game && (place.game.things || []).filter(function (x) { return x.id === c.thing; })[0];
    return t ? { side: c.side, id: t.id, name: t.name, emoji: t.emoji } : null;
  }
  // Did this list of moves survive the place's mini game? With a side, the game starts as it does for a player who
  // chose that side of Place 1: holding what they arrive holding.
  function won(place, moves, side) { return !!SR && !!place && SR.gameWon(place.game, moves, side ? startFor(place, side) : []); }

  // Every check for a consequence, in the order the form asks for things.
  // `ctx.games`: the games the author may start from (see gameIssues).
  function checkLater(place, t, played, ctx) {
    var p = place || {}, done = played || {}, out = [], c = ctx || {};
    var add = function (key, section, ok, need, good) { out.push({ key: key, section: section, ok: !!ok, text: ok ? good : need }); };
    var between = function (n, lim) { return n >= lim.min_words && n <= lim.max_words; };
    var name = String(p.place_name || '').trim();
    add('place_name', 'location', name.length >= t.place_name.min_chars && name.length <= t.place_name.max_chars, 'Name this place. The name is yours to choose.', 'The place has a name.');
    add('spot', 'location', typeof p.x === 'number' && typeof p.y === 'number', 'Tap your map to show where this place is.', 'It has a spot on the map.');

    // Each opening is named by the Place 1 action it follows, in the author's own words (`ctx.first`)
    var problem = '', first = c.first || {};
    SIDES.forEach(function (s) {
      var act = quoted(first[s + '_action']), n = count(p[s + '_before']), what = act ? 'the opening for a player who chose ' + act : 'the ' + NTH[s] + ' opening';
      if (problem) return;
      if (!n) problem = 'Write ' + what + '.';
      else if (n < t.before.min_words) problem = 'Add to ' + what + ': at least ' + t.before.min_words + ' words (you have ' + n + ').';
      else if (n > t.before.max_words) problem = 'Shorten ' + what + ': ' + t.before.max_words + ' words at most (you have ' + n + ').';
    });
    var same = !problem && norm(p.a_before) === norm(p.b_before);
    add('before', 'changed', !problem && !same, same ? 'Both openings are the same. Something has to be different because of the choice.' : problem, 'Each Place 1 action has its own opening.');
    // One player arrives already holding something from the mini game's room: that player's opening has to say so,
    // naming the thing as the game names it (a puzzle's rules are in the story: David, December 20, 2026)
    var mode = (t.game || {}).carried, asked = mode === 'required' || mode === 'optional', held = asked ? carriedThing(p) : null;
    if (held) {
      var whose = quoted(first[held.side + '_action']) ? 'the opening for a player who chose ' + quoted(first[held.side + '_action']) : 'the ' + NTH[held.side] + ' opening';
      add('named', 'changed', !!SR && !!String(held.name || '').trim() && SR.holds(p[held.side + '_before'], held.name), 'Name ' + quoted(held.name) + ' in ' + whose + ', spelled the same way. That player arrives already holding it.', 'The opening says what that player arrives holding.');
    }

    var n = count(p.story);
    add('story', 'story', between(n, t.story), n < t.story.min_words ? 'Write the scene: at least ' + t.story.min_words + ' words (you have ' + n + ').' : 'Your scene is too long: ' + t.story.max_words + ' words at most (you have ' + n + ').', 'The scene is written (' + n + ' words).');

    var issues = gameIssues(p.game, c.games, (t.game || {}).limits);
    add('game', 'game', !issues.length, issues[0], 'A player can survive your mini game.');
    if (asked && (mode === 'required' || p.carry_side || p.carry_thing)) {
      // (while the game itself has something wrong, only a choice not made yet is listed: whether both can survive cannot be told)
      var carryProblem = issues.length ? (carried(p) ? null : 'Then choose which player arrives already holding something from the room, and what it is.') : carryIssue(p, mode === 'required');
      if (carryProblem !== null) add('carried', 'game', !carryProblem, carryProblem, held ? 'One player arrives already holding ' + quoted(held.name) + ', and both players can survive.' : 'Nobody arrives holding anything.');
    }
    var minClue = (t.clue || {}).min_words || 5, clue = String(p.clue || '').trim();
    add('clue', 'game', count(clue) >= minClue && !!SR && SR.holds(p.story, clue), count(clue) < minClue ? 'Choose your survival clue: tap the sentence in your scene that tells a careful reader how to survive.' : 'Your survival clue has to be in your scene, word for word. Tap it again.', 'The survival clue is in your scene.');

    var h = count(p.hint);
    add('hint', 'discovery', between(h, t.hint), 'Write a hint for a stuck player (' + t.hint.min_words + ' to ' + t.hint.max_words + ' words). Point them to the place in your scene, not the answer.', 'There is a hint.');
    var dn = String(p.discovery_name || '').trim(), dl = count(p.discovery_line);
    add('discovery', 'discovery', dn.length >= t.discovery_name.min_chars && dn.length <= t.discovery_name.max_chars && between(dl, t.discovery_line),
      dn.length < t.discovery_name.min_chars ? 'Name what goes into the player\'s journal here.' : 'Say in one line what the discovery is (' + t.discovery_line.min_words + ' to ' + t.discovery_line.max_words + ' words).', 'The player has a discovery for their journal.');

    var b = count(p.borrowed), mythOk = t.myths.indexOf(p.myth) !== -1;
    add('myth', 'mythology', mythOk && between(b, t.borrowed), !mythOk ? 'Choose the myth you borrowed from.' : b < t.borrowed.min_words ? 'Say what you borrowed and how you changed it: at least ' + t.borrowed.min_words + ' words (you have ' + b + ').' : 'Keep it to ' + t.borrowed.max_words + ' words.',
      'You said what you borrowed and how you changed it.');

    var both = !!done.a && !!done.b, one = !!done.a !== !!done.b;
    add('played', 'play', both, one ? 'Play your place once more, with the other opening.' : 'Play your place twice: once for each opening. Survive your own mini game both times.', 'You played both openings and survived.');
    return out;
  }

  // Everything is written (playing it is the one thing that may be left)
  var written = function (place, t, ctx) { return check(place, t, { a: true, b: true }, ctx).every(function (c) { return c.ok; }); };
  var ready = function (place, t, played, ctx) { return check(place, t, played, ctx).every(function (c) { return c.ok; }); };

  // A place in words, for the teacher to read: the story, the choice, both results, and the author's private lines
  function summary(place, kind, ctx) {
    var p = place || {};
    if (isLater(kind)) {
      var first = (ctx && ctx.first) || {}, g = p.game || { things: [], rules: [] }, heldBy = carriedThing(p);
      var said = (g.rules || []).filter(function (r) { return r.then && r.then.text; }).map(function (r) { return r.then.text; })
        .concat((g.things || []).filter(function (x) { return x.question; }).map(function (x) { return x.question.prompt + ' [' + x.question.options.join(' / ') + ']'; }));
      return ['If the player chose "' + (first.a_action || 'the first action') + '":', p.a_before || '', '', 'If the player chose "' + (first.b_action || 'the second action') + '":', p.b_before || '', '', 'Then, for both:', p.story || '', '',
        'The mini game (' + (/^draft:/.test(g.template || '') ? 'from a helper draft' : 'from "' + (g.template || '?') + '"') + '). Things in it: ' + (g.things || []).map(function (x) { return x.name; }).join(', ') + '.',
        'Words in it: ' + (said.length ? said.join(' | ') : 'none'),
        heldBy ? 'A player who chose "' + (first[heldBy.side + '_action'] || 'the ' + NTH[heldBy.side] + ' action') + '" arrives already holding: ' + heldBy.name + '. The other player finds it in the room.' : 'Both players start the room the same way: nobody arrives holding anything.',
        'Survival clue: ' + (p.clue || ''), 'Hint: ' + (p.hint || ''), '',
        'Discovery for the journal: ' + (p.discovery_name || '') + '. ' + (p.discovery_line || ''), 'Borrowed from ' + (p.myth || '?') + ': ' + (p.borrowed || '')].join('\n');
    }
    var side = function (s, n) { return [n + ' action: ' + (p[s + '_action'] || ''), '   Why a player might pick it: ' + (p[s + '_reason'] || ''), '   What happens: ' + (p[s + '_result'] || ''), '   What is different afterwards: ' + (p[s + '_remember'] || '')]; };
    return [p.story || '', '', 'The choice: ' + (p.prompt || '')].concat(side('a', 'First'), side('b', 'Second'),
      ['', 'Discovery for the journal: ' + (p.discovery_name || '') + '. ' + (p.discovery_line || ''), 'Borrowed from ' + (p.myth || '?') + ': ' + (p.borrowed || '')]).join('\n');
  }

  return { words: words, count: count, norm: norm, tidy: tidy, playKey: playKey, changed: changed, pieces: pieces, check: check, written: written, ready: ready, summary: summary, quoted: quoted, sentences: sentences, gameIssues: gameIssues, won: won, carried: carried, carriedThing: carriedThing, startFor: startFor, carryChoices: carryChoices, carryIssue: carryIssue, SIDES: SIDES, FIELDS: Object.keys(TEXT1) };
});
