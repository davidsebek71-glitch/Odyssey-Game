// ============================================================================
// Credit rules — pure functions for bringing scores into the game (routes/credits.js).
// No database here. content/work_credit.json says what each kind of work is worth.
// ============================================================================

// Half points round up, as everywhere else in the launch set
const roundHalfUp = n => Math.floor(n + 0.5);

// A person's name with capitals, punctuation and extra spaces taken out; "Last, First" is turned round
function cleanName(name) {
  let s = String(name || '').trim();
  const comma = s.indexOf(',');
  if (comma !== -1) s = s.slice(comma + 1) + ' ' + s.slice(0, comma);
  return s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
}
const cleanEmail = email => String(email || '').trim().toLowerCase();

// A score as a number, or null when the cell is empty or not a number ("Missing", "—")
function scoreOf(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const s = String(value === null || value === undefined ? '' : value).trim().replace(/%$/, '');
  if (!s || !/^-?\d+(\.\d+)?$/.test(s)) return null;
  return Number(s);
}

// The points a score is worth.
//   scaled kinds: score out of `outOf`, turned into points out of `worth`
//   others:       the score is the points, never more than `max`
// Never below zero. Returns null when there is no score.
function pointsFor(kind, score, outOf, worth) {
  if (score === null || score === undefined || !kind) return null;
  if (kind.scale) {
    if (!(outOf > 0) || !(worth > 0)) return null;
    return Math.max(0, Math.min(worth, roundHalfUp((score / outOf) * worth)));
  }
  return Math.max(0, Math.min(kind.max || 0, roundHalfUp(score)));
}

// Match one row of a score sheet to a student of the period.
//   students: [{ student_id, name, email }]
// By email first; otherwise by name, and only when exactly one student has that name.
// Returns { student } or { problem }.
function matchStudent(row, students) {
  if (row.student_id) {
    const s = students.find(x => x.student_id === row.student_id);
    return s ? { student: s } : { problem: 'This student is not in the class period chosen.' };
  }
  const email = cleanEmail(row.email);
  if (email) {
    const s = students.find(x => cleanEmail(x.email) === email);
    if (s) return { student: s };
  }
  const name = cleanName(row.name);
  if (name) {
    const same = students.filter(x => cleanName(x.name) === name);
    if (same.length === 1) return { student: same[0] };
    if (same.length > 1) return { problem: 'More than one student in this period has this name. Add their email to the sheet.' };
  }
  return { problem: email || name ? 'No student in this period matches this row.' : 'This row has no name or email.' };
}

module.exports = { roundHalfUp, cleanName, cleanEmail, scoreOf, pointsFor, matchStudent };
