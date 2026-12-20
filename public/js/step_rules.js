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
  var matches = function (given, answer) { var a = norm(answer); return !!a && norm(given) === a; };

  // Every check for the week 1 template, in the order the form asks for things.
  // Returns [{ key, ok, text }]: text says what is still needed, or what is done.
  function check(step, t) {
    var s = step || {}, out = [];
    var add = function (key, ok, need, done) { out.push({ key: key, ok: !!ok, text: ok ? done : need }); };
    var name = String(s.place_name || '').trim();
    add('place_name', name.length >= t.place_name.min_chars && name.length <= t.place_name.max_chars, 'Name this place. The name is yours to choose.', 'The place has a name.');
    add('spot', typeof s.x === 'number' && typeof s.y === 'number', 'Tap your map to show where this place is.', 'It has a spot on the map.');
    add('myth', t.myths.indexOf(s.myth) !== -1 && count(s.borrowed) >= t.borrowed.min_words && count(s.borrowed) <= t.borrowed.max_words, 'Choose the myth you are borrowing from, and say in a sentence what you borrowed.', 'You said which myth you borrowed from, and what.');
    var n = count(s.story);
    add('story', n >= t.story.min_words && n <= t.story.max_words, n < t.story.min_words ? 'Write your story part: at least ' + t.story.min_words + ' words (you have ' + n + ').' : 'Your story part is too long: ' + t.story.max_words + ' words at most (you have ' + n + ').', 'Your story part is written (' + n + ' words).');
    var q = String(s.question || '').trim();
    add('question', q.length >= t.question.min_chars && q.length <= t.question.max_chars, 'Write the question that is the lock.', 'The lock has its question.');
    var a = norm(s.answer), an = a ? a.split(' ').length : 0;
    add('answer', an >= 1 && an <= t.answer.max_words && holds(s.story, a), !an ? 'Choose the answer: tap a word in your story part.' : an > t.answer.max_words ? 'Keep the answer to ' + t.answer.max_words + ' words.' : 'The answer has to be in your story part, word for word. A player can only find what you wrote.', 'The answer is in your story part.');
    add('fair', !(an && holds(q, a)), 'Your question gives the answer away. Take the answer out of the question.', 'The question does not give the answer away.');
    var h = count(s.hint_text);
    add('hint', h >= t.hint_text.min_words && h <= t.hint_text.max_words && !(an && holds(s.hint_text, a)), an && holds(s.hint_text, a) ? 'Your hint gives the answer away. Point the player to the place, not the word.' : 'Write a hint a stuck player can buy (' + t.hint_text.min_words + ' to ' + t.hint_text.max_words + ' words).', 'There is a hint that does not give the answer away.');
    var cn = String(s.carry_name || '').trim(), cl = count(s.carry_line);
    add('carry', cn.length >= t.carry_name.min_chars && cn.length <= t.carry_name.max_chars && cl >= t.carry_line.min_words && cl <= t.carry_line.max_words, 'Say what the player carries forward from here: its name and one line on what it is.', 'The player carries something forward.');
    var p = count(s.plan);
    add('plan', p >= t.plan.min_words && p <= t.plan.max_words, 'Think ahead: how will the player need it at the end of your island? (Only you and your teacher see this.)', 'You have thought ahead to the ending.');
    add('tested', !!s.tested, 'Play your own step and open your own lock.', 'You opened your own lock.');
    return out;
  }
  var ready = function (step, t) { return check(step, t).every(function (c) { return c.ok; }); };

  return { words: words, count: count, norm: norm, holds: holds, matches: matches, check: check, ready: ready };
});
