// ============================================================================
// Step templates: the checks, as pure functions (content/step_templates.json).
// Used by public/step_builder.html in the browser and by the tests in Node.
// A step is one place on an island: a story part, a lock whose answer is a
// word from that story part, a hint a player can buy, and something the player
// carries forward to the island's final puzzle.
// ============================================================================
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.StepRules = factory(); })(this, function () {
  var words = function (t) { return String(t || '').trim().split(/\s+/).filter(Boolean); };
  var count = function (t) { return words(t).length; };
  // Letters and numbers only, lower case, single spaces: "The Flock!" and "the flock" are the same answer
  var norm = function (t) { return String(t || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim(); };
  // Does `needle` appear in `hay` as whole words?
  var holds = function (hay, needle) { var n = norm(needle); return !!n && (' ' + norm(hay) + ' ').indexOf(' ' + n + ' ') !== -1; };
  // "an echo", "the echo" and "echo" are the same answer
  var bare = function (t) { return norm(t).replace(/^(a|an|the) /, ''); };
  var matches = function (given, answer) { var a = bare(answer); return !!a && bare(given) === a; };

  // Which kinds of puzzle a student may choose for this step: every kind opened by this week, less the kinds
  // already used on earlier steps, and only kinds that are built. `opens` is { "1": ["lock","riddle"], "2": [...] }.
  function choices(opens, types, week, used) {
    var out = [], done = used || [];
    Object.keys(opens || {}).map(Number).sort(function (a, b) { return a - b; }).forEach(function (w) {
      if (w > week) return;
      (opens[w] || []).forEach(function (k) { if (types[k] && types[k].built && done.indexOf(k) === -1 && out.indexOf(k) === -1) out.push(k); });
    });
    return out;
  }

  // Every check for the week 1 template, in the order the form asks for things.
  // Returns [{ key, ok, text }]: text says what is still needed, or what is done.
  // `allowed` (optional) is the list of puzzle kinds this student may choose; without it only a plain lock is checked.
  function check(step, t, allowed) {
    var s = step || {}, out = [];
    var kind = allowed ? (allowed.indexOf(s.type) !== -1 ? s.type : '') : 'lock';
    var add = function (key, ok, need, done) { out.push({ key: key, ok: !!ok, text: ok ? done : need }); };
    var name = String(s.place_name || '').trim();
    add('place_name', name.length >= t.place_name.min_chars && name.length <= t.place_name.max_chars, 'Name this place. The name is yours to choose.', 'The place has a name.');
    add('spot', typeof s.x === 'number' && typeof s.y === 'number', 'Tap your map to show where this place is.', 'It has a spot on the map.');
    add('myth', t.myths.indexOf(s.myth) !== -1 && count(s.borrowed) >= t.borrowed.min_words && count(s.borrowed) <= t.borrowed.max_words, 'Choose the myth you are borrowing from, and say in a sentence what you borrowed.', 'You said which myth you borrowed from, and what.');
    var n = count(s.story);
    add('story', n >= t.story.min_words && n <= t.story.max_words, n < t.story.min_words ? 'Write your story part: at least ' + t.story.min_words + ' words (you have ' + n + ').' : 'Your story part is too long: ' + t.story.max_words + ' words at most (you have ' + n + ').', 'Your story part is written (' + n + ' words).');
    if (allowed) add('type', !!kind, 'Choose which kind of puzzle this place has.', 'You chose the kind of puzzle.');
    var q = String(s.question || '').trim();
    var a = norm(s.answer), an = a ? a.split(' ').length : 0;
    if (kind === 'riddle') {
      // The rules of the puzzle must be in the story part: the riddle is asked there, word for word
      var rw = count(q), lim = t.riddle || { min_words: 6, max_words: 60 };
      add('question', rw >= lim.min_words && rw <= lim.max_words && holds(s.story, q), rw < lim.min_words ? 'Write your riddle (at least ' + lim.min_words + ' words).' : rw > lim.max_words ? 'Keep your riddle to ' + lim.max_words + ' words.' : 'Your riddle has to be asked in your story part, word for word. Copy it in where someone asks it.', 'The riddle is asked in your story part.');
      add('answer', an >= 1 && an <= t.answer.max_words, !an ? 'Type the answer to your riddle.' : 'Keep the answer to ' + t.answer.max_words + ' words.', 'The riddle has its answer.');
      add('fair', !(an && (holds(q, a) || holds(q, bare(a)))), 'Your riddle says its own answer. Take the answer out of the riddle.', 'The riddle does not say its own answer.');
    } else {
      add('question', q.length >= t.question.min_chars && q.length <= t.question.max_chars, 'Write the question that is the lock.', 'The lock has its question.');
      add('answer', an >= 1 && an <= t.answer.max_words && holds(s.story, a), !an ? 'Choose the answer: tap a word in your story part.' : an > t.answer.max_words ? 'Keep the answer to ' + t.answer.max_words + ' words.' : 'The answer has to be in your story part, word for word. A player can only find what you wrote.', 'The answer is in your story part.');
      add('fair', !(an && holds(q, a)), 'Your question gives the answer away. Take the answer out of the question.', 'The question does not give the answer away.');
    }
    var h = count(s.hint_text);
    add('hint', h >= t.hint_text.min_words && h <= t.hint_text.max_words && !(an && holds(s.hint_text, a)), an && holds(s.hint_text, a) ? 'Your hint gives the answer away. Point the player to the place, not the word.' : 'Write a hint a stuck player can buy (' + t.hint_text.min_words + ' to ' + t.hint_text.max_words + ' words).', 'There is a hint that does not give the answer away.');
    var cn = String(s.carry_name || '').trim(), cl = count(s.carry_line);
    add('carry', cn.length >= t.carry_name.min_chars && cn.length <= t.carry_name.max_chars && cl >= t.carry_line.min_words && cl <= t.carry_line.max_words, 'Say what the player carries forward from here: its name and one line on what it is.', 'The player carries something forward.');
    var p = count(s.plan);
    add('plan', p >= t.plan.min_words && p <= t.plan.max_words, 'Think ahead: how will the player need it at the end of your island? (Only you and your teacher see this.)', 'You have thought ahead to the ending.');
    add('tested', !!s.tested, 'Play your own step and open your own lock.', 'You opened your own lock.');
    return out;
  }
  var ready = function (step, t, allowed) { return check(step, t, allowed).every(function (c) { return c.ok; }); };

  return { words: words, count: count, norm: norm, bare: bare, holds: holds, matches: matches, choices: choices, check: check, ready: ready };
});
