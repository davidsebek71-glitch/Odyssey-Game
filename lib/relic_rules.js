// ============================================================================
// RELICS — the rules, as pure functions (launch set package P9)
// ----------------------------------------------------------------------------
// The numbers and choices live in content/relics.json. Nothing here reads the
// database, so every rule can be tested by itself (tests/api/p9_relics_api.js).
// ============================================================================
const TEST_PERIOD = 'Test';
const NEEDS = ['required', 'optional', 'none'];
const WRONG = ['retry', 'show_and_give', 'show'];

const countWords = text => String(text || '').trim().split(/\s+/).filter(Boolean).length;
const whole = (v, fallback, min) => (Number.isInteger(v) && v >= min ? v : fallback);

// The configuration with every gap filled, so a damaged file cannot loosen a rule by accident
function readConfig(raw) {
  const c = raw && typeof raw === 'object' ? raw : {};
  const rule = (r, fallback) => {
    const x = r && typeof r === 'object' ? r : {};
    const wrong = WRONG.includes(x.wrong_answer) ? x.wrong_answer : fallback;
    return { wrong_answer: wrong, wait_minutes: whole(x.wait_minutes, 3, 0), tries: whole(x.tries, 2, 1) };
  };
  const rules = c.rules && typeof c.rules === 'object' ? c.rules : {};
  const name = c.name_rule || {}, line = c.line_rule || {};
  const live = rule(rules.live, 'retry');
  return {
    default_need: NEEDS.includes(c.default_need) ? c.default_need : 'required',
    sample_quests: NEEDS.includes(c.sample_quests) ? c.sample_quests : 'optional',
    no_relic_pin_types: Array.isArray(c.no_relic_pin_types) ? c.no_relic_pin_types.filter(t => typeof t === 'string') : ['guardian', 'lair', 'monster'],
    name_rule: { min_chars: whole(name.min_chars, 2, 1), max_chars: whole(name.max_chars, 40, 2) },
    line_rule: { min_words: whole(line.min_words, 3, 1), max_words: whole(line.max_words, 25, 1) },
    // A missing test rule falls back to the live rule, never the other way round
    rules: { live, test: rules.test ? rule(rules.test, live.wrong_answer) : live }
  };
}

// The rule a reader plays under: Test Period has its own, every real period has the live one
function ruleFor(period, cfg) { return period === TEST_PERIOD ? cfg.rules.test : cfg.rules.live; }

// What a quest's pieces need: 'required', 'optional' or 'none'
function needFor(questNeed, pinType, cfg) {
  if (cfg.no_relic_pin_types.includes(pinType)) return 'none';
  return NEEDS.includes(questNeed) ? questNeed : cfg.default_need;
}

// Why a relic is not ready (null = ready). An optional relic left wholly empty is ready.
function relicProblem(name, line, need, cfg) {
  if (need === 'none') return null;
  const n = String(name || '').trim(), l = String(line || '').trim();
  if (need === 'optional' && !n && !l) return null;
  if (n.length < cfg.name_rule.min_chars) return 'Name the relic this piece leaves behind.';
  if (n.length > cfg.name_rule.max_chars) return `Keep the relic's name to ${cfg.name_rule.max_chars} letters.`;
  const words = countWords(l);
  if (words < cfg.line_rule.min_words) return `Write one line on what the relic is (at least ${cfg.line_rule.min_words} words).`;
  if (words > cfg.line_rule.max_words) return `Keep the relic's line to ${cfg.line_rule.max_words} words (you have ${words}).`;
  return null;
}

// How long a reader must still wait before trying again, in whole seconds (0 = may answer now)
function waitSeconds(rule, tries, now) {
  if (rule.wrong_answer !== 'retry' || !tries || !tries.misses || !tries.last_miss_at) return 0;
  const left = tries.last_miss_at + rule.wait_minutes * 60000 - now;
  return left > 0 ? Math.ceil(left / 1000) : 0;
}

// One answer, judged. tries = { misses, last_miss_at, shown } before this answer (or null).
// Returns { waiting, wait_seconds } when it is too soon, otherwise
//   { correct, earned, shown, misses, wait_seconds }
//   earned: the reader receives the relic now. shown: the right answer is shown from now on.
function judge(rule, tries, correct, now) {
  const before = tries || { misses: 0, last_miss_at: null, shown: false };
  const wait = waitSeconds(rule, before, now);
  if (wait > 0) return { waiting: true, wait_seconds: wait };
  if (before.shown) return { correct: false, earned: false, shown: true, misses: before.misses, wait_seconds: 0, closed: true };
  if (correct) return { correct: true, earned: true, shown: false, misses: before.misses, wait_seconds: 0 };
  const misses = before.misses + 1;
  if (rule.wrong_answer === 'retry') return { correct: false, earned: false, shown: false, misses, wait_seconds: rule.wait_minutes * 60 };
  const shown = misses >= rule.tries;
  return { correct: false, earned: shown && rule.wrong_answer === 'show_and_give', shown, misses, wait_seconds: 0 };
}

module.exports = { TEST_PERIOD, NEEDS, readConfig, ruleFor, needFor, relicProblem, waitSeconds, judge, countWords };
