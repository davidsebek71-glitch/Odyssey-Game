// ============================================================================
// SETTLEMENT RULES — launch set, package P7. Pure functions: no database, no
// clock. routes/settlement.js gathers the facts about a student and asks here.
// ----------------------------------------------------------------------------
// Each island has ONE place that grows through levels (content/town.json):
// settlement, town, city, capital. A level has steps; when every step is met
// the level can be taken. The steps and prices are configuration.
//
//   facts = { level,              the level the student holds now (0 = none)
//             has_map, trouble_approved,
//             quizzes_passed, quizzes_total,     required reading quizzes only
//             gods_won, sites_published,
//             balance }                          points the student can spend
// ============================================================================
const HOWS = ['found', 'automatic', 'buy', 'off'];
const DEFAULT_NAME_RULE = { min_chars: 2, max_chars: 40, reason_min_words: 3, reason_max_words: 30, approval: false };

// Checks the file's shape and returns { levels, name_rule, warnings }.
// A broken level is switched off rather than guessed at.
function readConfig(data) {
  const warnings = [];
  const raw = data && Array.isArray(data.levels) ? data.levels : [];
  if (!raw.length) warnings.push('town.json has no "levels" list; the settlement is switched off');
  const levels = raw.map((l, i) => {
    const out = Object.assign({}, l, { level: i + 1 });
    if (!out.key || !out.name) { warnings.push(`level ${i + 1} needs a key and a name; switched off`); out.how = 'off'; out.key = out.key || 'level' + (i + 1); out.name = out.name || 'Level ' + (i + 1); }
    if (!HOWS.includes(out.how)) { warnings.push(`level "${out.key}": how must be one of ${HOWS.join(', ')}; switched off`); out.how = 'off'; }
    if (i === 0 && out.how !== 'found' && out.how !== 'off') { warnings.push('the first level must be "found" (the student places and names it); switched off'); out.how = 'off'; }
    if (i > 0 && out.how === 'found') { warnings.push(`level "${out.key}": only the first level can be "found"; switched off`); out.how = 'off'; }
    const price = out.price === null || out.price === undefined ? null : Number(out.price);
    if (price !== null && (!Number.isInteger(price) || price < 0)) { warnings.push(`level "${out.key}": price must be a whole number or null; treated as no price`); out.price = null; }
    else out.price = price || null;
    if (out.how === 'automatic' && out.price) { warnings.push(`level "${out.key}" is automatic, so its price of ${out.price} is ignored; set how to "buy" to charge it`); out.price = null; }
    ['need_quizzes', 'need_gods', 'need_sites'].forEach(k => { const n = Number(out[k]); out[k] = Number.isInteger(n) && n > 0 ? n : null; });
    out.icon = out.icon || '📍';
    return out;
  });
  const name_rule = Object.assign({}, DEFAULT_NAME_RULE, (data && data.name_rule) || {});
  name_rule.approval = name_rule.approval === true;
  return { levels, name_rule, warnings };
}

const levelByKey = (cfg, key) => cfg.levels.find(l => l.key === key) || null;
const levelByNumber = (cfg, n) => cfg.levels.find(l => l.level === n) || null;
// The next level a student could reach, or null when there is none on offer
function nextLevel(cfg, current) {
  const l = levelByNumber(cfg, (current || 0) + 1);
  return l && l.how !== 'off' ? l : null;
}

// The steps toward one level, each { key, label, done }
function steps(cfg, level, facts) {
  const f = facts || {}, out = [];
  if (!level) return out;
  if (level.level > 1) {
    const prev = levelByNumber(cfg, level.level - 1);
    out.push({ key: 'previous', label: prev.level === 1 ? `${prev.name} founded` : `${prev.name} reached`, done: (f.level || 0) >= prev.level });
  }
  if (level.need_map) out.push({ key: 'map', label: 'Map uploaded', done: !!f.has_map });
  if (level.need_trouble) out.push({ key: 'trouble', label: 'Founding trouble approved', done: !!f.trouble_approved });
  if (level.need_quizzes) out.push({ key: 'quizzes', label: `${level.need_quizzes} of ${f.quizzes_total || 0} reading quizzes passed (has ${f.quizzes_passed || 0})`, done: (f.quizzes_passed || 0) >= level.need_quizzes });
  if (level.need_gods) out.push({ key: 'gods', label: `${level.need_gods} gods won (has ${f.gods_won || 0})`, done: (f.gods_won || 0) >= level.need_gods });
  if (level.need_sites) out.push({ key: 'sites', label: `${level.need_sites} sites published (has ${f.sites_published || 0})`, done: (f.sites_published || 0) >= level.need_sites });
  if (level.price) out.push({ key: 'price', label: `${level.price} points to spend (has ${f.balance || 0})`, done: (f.balance || 0) >= level.price });
  return out;
}
const ready = list => list.length > 0 && list.every(s => s.done);

const countWords = t => (t || '').trim().split(/\s+/).filter(Boolean).length;
const clean = (v, max) => typeof v === 'string' ? v.replace(/\u0000/g, '').replace(/\s+/g, ' ').trim().slice(0, max) : '';
// Why this name or reason cannot be used yet (null when it can)
function nameProblem(name, rule) {
  const n = (name || '').trim().length;
  if (n === 0) return 'Give your settlement a name from the myths.';
  if (n < rule.min_chars) return `The name needs at least ${rule.min_chars} letters.`;
  if (n > rule.max_chars) return `Keep the name to ${rule.max_chars} letters or fewer.`;
  return null;
}
function reasonProblem(reason, rule) {
  const n = countWords(reason);
  if (n === 0) return 'Say in one line why you chose that name.';
  if (n < rule.reason_min_words) return `Say a little more about the name: at least ${rule.reason_min_words} words (you have ${n}).`;
  if (n > rule.reason_max_words) return `Keep the reason to one line: ${rule.reason_max_words} words at most (you have ${n}).`;
  return null;
}
function positionProblem(x, y) {
  const ok = v => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100;
  return ok(x) && ok(y) ? null : 'Choose the place on your map where it stands.';
}

module.exports = { readConfig, levelByKey, levelByNumber, nextLevel, steps, ready, nameProblem, reasonProblem, positionProblem, countWords, clean, HOWS };
