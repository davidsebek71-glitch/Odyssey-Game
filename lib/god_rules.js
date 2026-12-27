// ============================================================================
// God rules (launch set P6) — pure functions, no database.
// ----------------------------------------------------------------------------
// How a student wins a god (David, December 18 and 19, 2026):
//   A god is won by doing `need` of the god's `ways` (two, unless the file says
//   otherwise). The ways each god offers are listed in content/gods.json.
//
//   Since December 19, 2026 (evening) the rule is "the quiz plus one other":
//   the file's rule.must lists ways that have to be among the ones done. A god
//   who does not offer a must-way is not held to it (the file warns instead),
//   so a slip in the file cannot make a god impossible to win.
//
//   The ways:
//
//     quiz        the god's reading quiz is passed
//     frame       the god's Comprehension Connection frame is done (the teacher
//                 marks it). With the period setting "the weekly frame counts
//                 toward every god read that week", any frame from the god's
//                 week counts.
//     work        the god's side quest is approved, OR the god is written into
//                 an approved site (the teacher ticks the god when approving)
//     side_quest  only the god's side quest
//     site        only an approved site the god is written into. The god's own
//                 side quest is not counted here, so for a god who lists
//                 side_quest and site as two ways (Ares) they are two pieces.
//
//   Gods are personal: nothing here looks at a student's crew.
//
// "Evidence" is what one student has done:
//   { quizzes:    Set of quiz keys passed,
//     frames:     Set of frame keys the teacher has marked done,
//     sideQuests: Set of god keys whose side quest is approved,
//     sites:      Set of god keys written into an approved site (other than
//                 that god's own side quest) }
// ============================================================================
const WAYS = ['quiz', 'frame', 'work', 'side_quest', 'site'];
const DEFAULT_WAYS = ['quiz', 'frame', 'work'];

const has = (set, key) => !!(set && key && set.has(key));

// opts: { frameCountsForWeek: boolean, frameWeeks: { frameKey: week } }
function wayDone(god, way, evidence, opts) {
  const ev = evidence || {}, o = opts || {};
  switch (way) {
    case 'quiz': return has(ev.quizzes, god.quiz);
    case 'frame':
      if (has(ev.frames, god.frame)) return true;
      if (o.frameCountsForWeek && god.week !== null && god.week !== undefined && ev.frames) {
        const weeks = o.frameWeeks || {};
        for (const f of ev.frames) if (weeks[f] === god.week) return true;
      }
      return false;
    case 'work': return has(ev.sideQuests, god.key) || has(ev.sites, god.key);
    case 'side_quest': return has(ev.sideQuests, god.key);
    case 'site': return has(ev.sites, god.key);
    default: return false;
  }
}

// How many ways a god asks for: never more than the god offers, never fewer than one
function needFor(god, defaultNeed) {
  const n = Number.isInteger(god.need) && god.need > 0 ? god.need : defaultNeed;
  return Math.max(1, Math.min(n, god.ways.length));
}

// The must-ways that apply to this god: the ones it offers
function mustFor(god, must) {
  return (Array.isArray(must) ? must : []).filter(w => god.ways.includes(w));
}

// opts.must: ways that have to be among the ones done (content/gods.json, rule.must)
// returns { key, won, done, need, must: [way], ways: [{ way, done, required }] }
function godStatus(god, evidence, opts) {
  const o = opts || {};
  const must = mustFor(god, o.must);
  const ways = god.ways.map(way => ({ way, done: wayDone(god, way, evidence, o), required: must.includes(way) }));
  const done = ways.filter(w => w.done).length;
  const need = needFor(god, Number.isInteger(o.need) && o.need > 0 ? o.need : 2);
  const mustDone = ways.every(w => !w.required || w.done);
  return { key: god.key, won: done >= need && mustDone, done, need, must, ways };
}

// Reads the "rule", "frames" and "gods" parts of content/gods.json into a checked
// shape. Anything not well formed is left out with a warning, so one typo cannot
// take the whole row of gods down.
//   quizKeys: Set of the quiz keys that exist (a god whose quiz is not offered
//             cannot ask for it), or null to skip that check
// returns { need, must: [way], frames: [{ key, title, week }], gods: [...], byKey }
function readGodContent(data, quizKeys, warn) {
  const say = warn || (() => {});
  const d = data || {};
  const out = { need: 2, must: [], frames: [], gods: [], byKey: {} };
  if (d.rule && Number.isInteger(d.rule.need) && d.rule.need > 0) out.need = d.rule.need;
  if (d.rule && Array.isArray(d.rule.must)) {
    out.must = [...new Set(d.rule.must)].filter(w => {
      if (!WAYS.includes(w)) { say(`rule.must: unknown way "${w}" left out`); return false; }
      return true;
    });
  }
  const frameKeys = new Set();
  for (const f of (d.frames || [])) {
    if (!f || !f.key || frameKeys.has(f.key)) { say('frame skipped (needs a key of its own): ' + (f && f.key)); continue; }
    frameKeys.add(f.key);
    out.frames.push({ key: f.key, title: f.title || f.key, week: Number.isInteger(f.week) ? f.week : null });
  }
  for (const g of (d.gods || [])) {
    if (!g || !g.key || !g.name || out.byKey[g.key]) { say('god skipped (needs a key of its own and a name): ' + (g && g.key)); continue; }
    const quiz = g.quiz || null, frame = g.frame || null;
    let ways = Array.isArray(g.ways) && g.ways.length ? g.ways.slice() : DEFAULT_WAYS.slice();
    ways = [...new Set(ways)].filter(w => {
      if (!WAYS.includes(w)) { say(`god ${g.key}: unknown way "${w}" left out`); return false; }
      if (w === 'quiz' && (!quiz || (quizKeys && !quizKeys.has(quiz)))) { say(`god ${g.key}: no quiz "${quiz}" is offered, so the quiz way is left out`); return false; }
      if (w === 'frame' && (!frame || !frameKeys.has(frame))) { if (Array.isArray(g.ways)) say(`god ${g.key}: no frame "${frame}", so the frame way is left out`); return false; }
      return true;
    });
    if (!ways.length) { say(`god ${g.key}: no way to win, skipped`); continue; }
    const god = {
      key: g.key, name: g.name, emoji: g.emoji || '✨', image: g.image || null,
      week: Number.isInteger(g.week) ? g.week : null, quiz: ways.includes('quiz') ? quiz : null, frame: ways.includes('frame') ? frame : null,
      ways, need: Number.isInteger(g.need) && g.need > 0 ? g.need : null, note: g.note || null
    };
    out.gods.push(god); out.byKey[god.key] = god;
    out.must.forEach(w => { if (!ways.includes(w)) say(`god ${g.key}: does not offer "${w}", so the rule's "${w}" requirement does not apply to it`); });
  }
  return out;
}

// The myths behind the gods: gods who share a reading (the same quiz) are one myth, so Apollo and
// Artemis count once toward "finish two myths" (David, December 26, 2026). They stay two gods in the row.
// returns [{ key: quiz key (or the god's own key when it has no quiz), gods: [god] }] in reading order
function groupMyths(gods) {
  const out = [], byKey = {};
  (gods || []).forEach(g => {
    const key = g.quiz || g.key;
    if (!byKey[key]) { byKey[key] = { key, gods: [] }; out.push(byKey[key]); }
    byKey[key].gods.push(g);
  });
  return out;
}

module.exports = { groupMyths, WAYS, DEFAULT_WAYS, wayDone, needFor, mustFor, godStatus, readGodContent };
