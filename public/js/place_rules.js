// ============================================================================
// The places of a student's island: the checks, as pure functions (content/places.json).
// Used by public/place_builder.html in the browser, and by routes/places.js and the tests in Node.
//
// Place 1 is a choice: a short arrival, one question, two actions that are both worth taking, a result
// for each, one line the island remembers for each, and a discovery for the player's journal.
// A choice has no wrong answer, so there is no lock to open and no hint. The author's own test is to
// play the place once for each action.
// ============================================================================
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.PlaceRules = factory(); })(this, function () {
  var words = function (t) { return String(t || '').trim().split(/\s+/).filter(Boolean); };
  var count = function (t) { return words(t).length; };
  // Letters and numbers only, lower case, single spaces: two actions that differ only in capitals are the same action
  var norm = function (t) { return String(t || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim(); };
  var SIDES = ['a', 'b'], NTH = { a: 'first', b: 'second' };

  // What the form holds, each field with the most it may hold. Nothing else is ever stored.
  var TEXT = { place_name: 80, story: 2000, prompt: 200, a_action: 160, a_reason: 400, a_result: 900, a_remember: 400, b_action: 160, b_reason: 400, b_result: 900, b_remember: 400,
    discovery_name: 80, discovery_line: 400, myth: 40, borrowed: 1200 };
  // What a player reads. A change to any of these means the author plays both choices again.
  var PLAYED = ['place_name', 'story', 'prompt', 'a_action', 'a_result', 'b_action', 'b_result', 'discovery_name', 'discovery_line'];
  // Each field, as the teacher is told about it when an approved place changes
  var LABEL = { place_name: 'the name', spot: 'the spot on the map', story: 'the story', prompt: 'the question', a_action: 'the first action', a_reason: 'the reason for the first action', a_result: 'what happens after the first action',
    a_remember: 'what the island remembers after the first action', b_action: 'the second action', b_reason: 'the reason for the second action', b_result: 'what happens after the second action',
    b_remember: 'what the island remembers after the second action', discovery_name: 'the discovery', discovery_line: 'the discovery', myth: 'the myth borrowed from', borrowed: 'what was borrowed' };

  // A place as it is stored: only the form's fields, each of the right type and no longer than it could be.
  // Whether the author has played it is never taken from here; the server keeps that itself.
  function tidy(place) {
    var p = place || {}, out = {};
    var pct = function (v) { return typeof v === 'number' && isFinite(v) && v >= 0 && v <= 100 ? Math.round(v * 10) / 10 : null; };
    Object.keys(TEXT).forEach(function (k) { out[k] = typeof p[k] === 'string' ? p[k].replace(/\u0000/g, '').slice(0, TEXT[k]) : ''; });
    out.x = pct(p.x); out.y = pct(p.y);
    return out;
  }
  // One string that changes exactly when what a player reads changes (spaces at the ends do not count)
  function playKey(place) { var p = place || {}; return JSON.stringify(PLAYED.map(function (k) { return String(p[k] || '').replace(/\s+/g, ' ').trim(); })); }
  // The parts that differ between two versions, in words, for the teacher: ['the story', 'the second action']
  function changed(before, after) {
    var a = tidy(before), b = tidy(after), out = [];
    var add = function (label) { if (out.indexOf(label) === -1) out.push(label); };
    Object.keys(TEXT).forEach(function (k) { if (a[k].replace(/\s+/g, ' ').trim() !== b[k].replace(/\s+/g, ' ').trim()) add(LABEL[k]); });
    if (a.x !== b.x || a.y !== b.y) add(LABEL.spot);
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
  function check(place, t, played) {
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
    var rememberProblem = pair('remember', t.remember, 'the line your island remembers after the {n} action');
    add('remember', 'happens', !rememberProblem, rememberProblem, 'Your island remembers what the player did.');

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
  // Everything is written (playing it is the one thing that may be left)
  var written = function (place, t) { return check(place, t, { a: true, b: true }).every(function (c) { return c.ok; }); };
  var ready = function (place, t, played) { return check(place, t, played).every(function (c) { return c.ok; }); };

  // A place in words, for the teacher to read: the story, the choice, both results, and the author's private lines
  function summary(place) {
    var p = place || {};
    var side = function (s, n) { return [n + ' action: ' + (p[s + '_action'] || ''), '   Why a player might pick it: ' + (p[s + '_reason'] || ''), '   What happens: ' + (p[s + '_result'] || ''), '   The island remembers: ' + (p[s + '_remember'] || '')]; };
    return [p.story || '', '', 'The choice: ' + (p.prompt || '')].concat(side('a', 'First'), side('b', 'Second'),
      ['', 'Discovery for the journal: ' + (p.discovery_name || '') + '. ' + (p.discovery_line || ''), 'Borrowed from ' + (p.myth || '?') + ': ' + (p.borrowed || '')]).join('\n');
  }

  return { words: words, count: count, norm: norm, tidy: tidy, playKey: playKey, changed: changed, pieces: pieces, check: check, written: written, ready: ready, summary: summary, SIDES: SIDES, FIELDS: Object.keys(TEXT) };
});
