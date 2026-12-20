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

  // ── Codes for a word puzzle. The student types nothing but the word; the game writes it in code. ──
  var MORSE = { a: '.-', b: '-...', c: '-.-.', d: '-..', e: '.', f: '..-.', g: '--.', h: '....', i: '..', j: '.---', k: '-.-', l: '.-..', m: '--', n: '-.', o: '---', p: '.--.', q: '--.-', r: '.-.', s: '...', t: '-', u: '..-', v: '...-', w: '.--', x: '-..-', y: '-.--', z: '--..' };
  var letters = function (t) { return norm(t).replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim(); };
  // A small repeatable source of numbers, so the same word or stair always comes out the same way
  function seeded(text) { var h = 2166136261; String(text).split('').forEach(function (c) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); });
    return function () { h += 0x6D2B79F5; var x = Math.imul(h ^ (h >>> 15), 1 | h); x ^= x + Math.imul(x ^ (x >>> 7), 61 | x); return ((x ^ (x >>> 14)) >>> 0) / 4294967296; }; }
  function shuffle(list, rnd) { var a = list.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(rnd() * (i + 1)); var x = a[i]; a[i] = a[j]; a[j] = x; } return a; }
  // The word in code, as text. (Pigpen is drawn, so it comes back as the plain letters for the page to draw.)
  function encode(word, code) {
    var w = letters(word), parts = w.split(' ');
    if (code === 'morse') return parts.map(function (p) { return p.split('').map(function (c) { return MORSE[c]; }).join('  '); }).join('   /   ');
    if (code === 'atbash') return parts.map(function (p) { return p.split('').map(function (c) { return String.fromCharCode(219 - c.charCodeAt(0)); }).join(''); }).join(' ').toUpperCase();
    if (code === 'numbers') return parts.map(function (p) { return p.split('').map(function (c) { return c.charCodeAt(0) - 96; }).join(' '); }).join('   /   ');
    if (code === 'scramble') return parts.map(function (p) { var rnd = seeded(p), out = p, n = 0; while (out === p && p.length > 1 && n++ < 20) out = shuffle(p.split(''), rnd).join(''); return out; }).join(' ').toUpperCase();
    return w;
  }
  // The stair a player sees: the author's stones plus others the game adds, mixed, the same every time.
  // The added stones never repeat one of the author's.
  function stair(target, mine, total) {
    var own = (mine || []).map(Number), rnd = seeded(target + ':' + own.join(',')), out = own.slice(), tries = 0;
    while (out.length < (total || 12) && tries++ < 500) { var n = Math.round((rnd() * 2 - 0.7) * Math.max(20, Math.abs(target) * 0.6)); if (n !== 0 && out.indexOf(n) === -1) out.push(n); }
    return shuffle(out, rnd);
  }
  // Numbers typed as "38, -12, 45": whole numbers only
  function numbers(text) { return String(text || '').split(/[\s,;]+/).filter(Boolean).map(function (x) { return /^[+-]?\d+$/.test(x.replace('−', '-')) ? parseInt(x.replace('−', '-'), 10) : NaN; }); }

  // ── The riddle workshop (content/step_templates.json, types.riddle.workshop) ──
  // One clue from its frame: "I have {a} but no {b}." with the student's words in the gaps. An unfinished clue is ''.
  function clue(line, frames) {
    var f = null; (frames || []).forEach(function (x) { if (x.key === (line || {}).f) f = x; });
    if (!f) return '';
    var a = String((line || {}).a || '').trim(), b = String((line || {}).b || '').trim();
    if (!a || (f.text.indexOf('{b}') !== -1 && !b)) return '';
    var t = f.text.replace('{a}', a).replace('{b}', b).replace(/\s+/g, ' ').trim();
    t = t.charAt(0).toUpperCase() + t.slice(1);
    return /[.!?]$/.test(t) ? t : t.replace(/[.,;:]*$/, '') + '.';
  }
  // The whole riddle: each finished clue on its own line, then the question every riddle ends on
  function riddle(lines, frames) {
    var out = (lines || []).map(function (l) { return clue(l, frames); }).filter(Boolean);
    return out.length ? out.join('\n') + '\nWhat am I?' : '';
  }
  // Words a riddle's answer shares with living things or other meanings ("a river has a mouth and a bed")
  function wordplay(answer, dict) {
    var w = bare(answer).split(' ').pop() || '';
    return (dict && (dict[w] || dict[w.replace(/s$/, '')] || dict[w.replace(/es$/, '')])) || [];
  }
  // A small picture for a thing on a wheel ("turtle" → 🐢), or '' when the game has none for it
  function picture(word, dict) {
    var w = bare(word).split(' ').pop() || '';
    return (dict && (dict[w] || dict[w.replace(/s$/, '')] || dict[w.replace(/es$/, '')])) || '';
  }
  // Coaching on a riddle. Nothing here stops a step; it is advice shown beside the riddle.
  function coach(text, answer, limits) {
    var lim = limits || { min: 3, max: 6 }, body = String(text || '').replace(/what am i\??\s*$/i, '');
    var clues = body.split(/\n|(?<=[.!?])\s+/).map(function (x) { return x.trim(); }).filter(Boolean).length;
    var a = bare(answer), n = ' ' + norm(body) + ' ';
    return [
      { key: 'length', ok: clues >= lim.min && clues <= lim.max, text: clues < lim.min ? 'Aim for ' + lim.min + ' to ' + lim.max + ' clues. You have ' + clues + '.' : clues > lim.max ? 'That is ' + clues + ' clues. A riddle people can remember has ' + lim.max + ' at most.' : 'It has ' + clues + ' clues, a good length to remember.' },
      { key: 'secret', ok: !a || !holds(body, a), text: a && holds(body, a) ? 'It says the answer out loud. Take "' + a + '" out.' : 'It never says the answer.' },
      { key: 'voice', ok: /(^| )(i|me|my|im)( |$)/.test(n.trim()), text: /(^| )(i|me|my|im)( |$)/.test(n.trim()) ? 'It speaks as the thing itself.' : 'Let the thing speak: start a clue with I.' },
      { key: 'twist', ok: /( but | never | no | yet | without | cannot | cant | not | the more )/.test(n), text: /( but | never | no | yet | without | cannot | cant | not | the more )/.test(n) ? 'At least one clue has a twist in it.' : 'Give one clue a twist: something it has BUT lacks, or does BUT never does.' },
      { key: 'last', ok: true, tip: true, text: 'Put the clue that gives the most away last. If a friend guesses it at the first clue, move that clue down.' }
    ];
  }

  // The kind of puzzle a step really is: a lock that opens with wheels is checked and played as "things in order"
  function kindOf(step) { var s = step || {}; return s.type === 'lock' && s.lock_style === 'wheels' ? 'order' : String(s.type || ''); }
  // Does this attempt open the step's lock? The attempt is a typed answer, three things in order, or the stones chosen.
  function solves(step, attempt, total) {
    var s = step || {}, k = kindOf(s);
    if (k === 'order') {
      var items = (s.items || []).map(norm);
      return Array.isArray(attempt) && items.length === 3 && attempt.length === 3 && attempt.every(function (a, i) { return norm(a) === items[i]; });
    }
    if (k === 'stones') {
      if (!Array.isArray(attempt) || typeof s.target !== 'number' || !Array.isArray(s.stones) || attempt.length !== s.stones.length) return false;
      var offered = stair(s.target, s.stones, total || 12), picked = attempt.map(Number);
      if (picked.some(function (n, i) { return offered.indexOf(n) === -1 || picked.indexOf(n) !== i; })) return false;
      return picked.reduce(function (x, y) { return x + y; }, 0) === s.target;
    }
    return typeof attempt === 'string' && !!norm(s.answer) && matches(attempt, s.answer);
  }
  // A step as it is stored: only the fields the form has, each of the right type and no longer than it could be.
  // Whether the author has opened their own lock is never taken from here; the server works that out.
  function tidy(step) {
    var s = step || {}, str = function (v, max) { return typeof v === 'string' ? v.replace(/\u0000/g, '').slice(0, max) : ''; };
    var pct = function (v) { return typeof v === 'number' && isFinite(v) && v >= 0 && v <= 100 ? Math.round(v * 10) / 10 : null; };
    var list = function (v, n, max) { return (Array.isArray(v) ? v : []).slice(0, n).map(function (x) { return str(x, max); }); };
    var whole = function (v) { return typeof v === 'number' && isFinite(v) && Math.floor(v) === v && Math.abs(v) < 100000; };
    var pics = {}, given = s.pics && typeof s.pics === 'object' && !Array.isArray(s.pics) ? s.pics : {};
    Object.keys(given).slice(0, 8).forEach(function (k) { pics[str(k, 40)] = str(given[k], 16); });
    var decoys = list(s.decoys, 3, 40); while (decoys.length < 3) decoys.push('');
    return {
      type: str(s.type, 20), lock_style: s.lock_style === 'wheels' ? 'wheels' : '', place_name: str(s.place_name, 80), x: pct(s.x), y: pct(s.y),
      myth: str(s.myth, 40), borrowed: str(s.borrowed, 300), story: str(s.story, 4000), question: str(s.question, 700), answer: str(s.answer, 80), code: str(s.code, 20),
      items: list(s.items, 3, 40), decoys: decoys, target: whole(s.target) ? s.target : null, stones_text: str(s.stones_text, 100),
      stones: (Array.isArray(s.stones) ? s.stones : []).filter(whole).slice(0, 8),
      image: /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(s.image || '') ? s.image : '', subject: str(s.subject, 60),
      hint_text: str(s.hint_text, 300), carry_name: str(s.carry_name, 80), carry_line: str(s.carry_line, 300), plan: str(s.plan, 400), pics: pics,
      riddle_lines: (Array.isArray(s.riddle_lines) ? s.riddle_lines : []).slice(0, 6).map(function (l) { return { f: str((l || {}).f, 12), a: str((l || {}).a, 80), b: str((l || {}).b, 80) }; }),
      riddle_notes: str(s.riddle_notes, 700), riddle_hand: !!s.riddle_hand, riddle_placed: str(s.riddle_placed, 700), riddle_friend: str(s.riddle_friend, 20)
    };
  }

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
    // A lock can open two ways: a word to type, or three wheels to turn. The wheels are checked as "things in order" are.
    if (kind) kind = kindOf(Object.assign({}, s, { type: kind }));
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
      add('question', rw >= lim.min_words && rw <= lim.max_words && holds(s.story, q), rw < lim.min_words ? 'Write your riddle (at least ' + lim.min_words + ' words).' : rw > lim.max_words ? 'Keep your riddle to ' + lim.max_words + ' words.' : 'Your riddle has to be asked in your story part, word for word. Use the button under your riddle to put it in, then say who asks it.', 'The riddle is asked in your story part.');
      add('answer', an >= 1 && an <= t.answer.max_words, !an ? 'Type the answer to your riddle.' : 'Keep the answer to ' + t.answer.max_words + ' words.', 'The riddle has its answer.');
      add('fair', !(an && (holds(q, a) || holds(q, bare(a)))), 'Your riddle says its own answer. Take the answer out of the riddle.', 'The riddle does not say its own answer.');
    } else if (kind === 'word') {
      // A secret word from the story part, which the game writes in code
      var lead = t.lead || { min_chars: 10, max_chars: 200 }, codes = ['morse', 'pigpen', 'atbash', 'numbers', 'scramble'];
      add('question', q.length >= lead.min_chars && q.length <= lead.max_chars, 'Write what the player is told about the coded message (where it is, who left it).', 'The player is told about the coded message.');
      add('answer', an >= 1 && an <= t.answer.max_words && holds(s.story, a) && letters(a) === a && codes.indexOf(s.code) !== -1, !an ? 'Choose the secret word: tap it in your story part.' : !holds(s.story, a) ? 'The secret word has to be in your story part.' : letters(a) !== a ? 'A coded word can only have letters in it. Choose a word without numbers.' : 'Choose which code to write it in.', 'The secret word is in your story part, and has its code.');
      add('fair', !(an && holds(q, a)), 'What you tell the player gives the secret word away. Take it out.', 'The secret word is not given away.');
    } else if (kind === 'order') {
      // Three things from the story part in order, and three decoys the story part also names
      var items = (s.items || []).map(norm).filter(Boolean), decoys = (s.decoys || []).map(norm).filter(Boolean), all = items.concat(decoys);
      var lead2 = t.lead || { min_chars: 10, max_chars: 200 };
      add('question', q.length >= lead2.min_chars && q.length <= lead2.max_chars, 'Write what the player is told to do (what the wheels are, and what order means here).', 'The player is told what to set the wheels to.');
      add('answer', items.length === 3 && items.every(function (x) { return holds(s.story, x); }), items.length < 3 ? 'Tap three things in your story part, in the right order (' + items.length + ' of 3 chosen).' : 'All three things have to be in your story part.', 'Three things are chosen, in order.');
      add('fair', decoys.length === 3 && decoys.every(function (x) { return holds(s.story, x); }) && all.filter(function (x, i) { return all.indexOf(x) === i; }).length === 6,
        decoys.length < 3 ? 'Add three decoys: three other things your story part names (' + decoys.length + ' of 3).' : !decoys.every(function (x) { return holds(s.story, x); }) ? 'Each decoy has to be named in your story part too, or it is easy to rule out.' : 'A decoy cannot be the same as another choice.', 'Three decoys are named in your story part.');
    } else if (kind === 'stones') {
      // A number to reach, the stones that reach it, and the number named in the story part
      var lim2 = t.stones || { min: 3, max: 6 }, mine = Array.isArray(s.stones) ? s.stones : [], tg = s.target, isNum = typeof tg === 'number' && isFinite(tg) && Math.floor(tg) === tg;
      var lead3 = t.lead || { min_chars: 10, max_chars: 200 }, sum = mine.reduce(function (x, y) { return x + y; }, 0);
      var clean = mine.length >= lim2.min && mine.length <= lim2.max && mine.every(function (n) { return typeof n === 'number' && isFinite(n) && Math.floor(n) === n && n !== 0; }) && mine.filter(function (n, i) { return mine.indexOf(n) === i; }).length === mine.length;
      add('question', q.length >= lead3.min_chars && q.length <= lead3.max_chars, 'Write what the player is told to do with the stones.', 'The player is told what to do.');
      add('answer', isNum && clean && sum === tg, !isNum ? 'Give the number the player has to reach.' : !clean ? 'Give ' + lim2.min + ' to ' + lim2.max + ' different whole numbers for your stones, with commas between them. A stone that slides back is a minus number.' : 'Your stones add up to ' + sum + ', not ' + tg + '. Change a stone or the number.', 'Your stones add up to the number.');
      add('fair', isNum && holds(s.story, String(Math.abs(tg))), 'The number the player has to reach (' + (isNum ? tg : '?') + ') has to be in your story part, written in digits.', 'The number is in your story part.');
    } else if (kind === 'picture') {
      // A drawing, a question about it, and the thing it shows named in the story part
      var subj = norm(s.subject);
      add('question', q.length >= t.question.min_chars && q.length <= t.question.max_chars, 'Write the question the player answers from your picture.', 'The picture has its question.');
      add('answer', !!s.image && an >= 1 && an <= t.answer.max_words, !s.image ? 'Add a photo of your drawing.' : !an ? 'Type the exact answer.' : 'Keep the answer to ' + t.answer.max_words + ' words.', 'There is a picture and an answer.');
      add('fair', !!subj && holds(s.story, subj) && !(an && holds(q, a)), !subj ? 'Say what your picture shows, in a word or two from your story part.' : !holds(s.story, subj) ? 'Your story part has to name what the picture shows ("' + subj + '").' : 'Your question gives the answer away.', 'Your story part names what the picture shows.');
    } else {
      add('question', q.length >= t.question.min_chars && q.length <= t.question.max_chars, 'Write the question that is the lock.', 'The lock has its question.');
      add('answer', an >= 1 && an <= t.answer.max_words && holds(s.story, a), !an ? 'Choose the answer: tap a word in your story part.' : an > t.answer.max_words ? 'Keep the answer to ' + t.answer.max_words + ' words.' : 'The answer has to be in your story part, word for word. A player can only find what you wrote.', 'The answer is in your story part.');
      add('fair', !(an && holds(q, a)), 'Your question gives the answer away. Take the answer out of the question.', 'The question does not give the answer away.');
    }
    if (kind === 'order' || kind === 'stones') { a = ''; an = 0; }   // these have no single answer word for a hint to give away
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

  return { words: words, count: count, norm: norm, bare: bare, holds: holds, matches: matches, letters: letters, clue: clue, riddle: riddle, wordplay: wordplay, picture: picture, coach: coach, kindOf: kindOf, solves: solves, tidy: tidy, encode: encode, stair: stair, numbers: numbers, MORSE: MORSE, choices: choices, check: check, ready: ready };
});
