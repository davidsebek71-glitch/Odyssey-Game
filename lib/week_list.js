// ============================================================================
// "This week" — the list on a student's island (the clean page).
// ----------------------------------------------------------------------------
// Pure functions, no database. routes/island.js hands in what it knows and gets
// back what the page draws and what the Next line needs.
//
//   weekList({ has_map, trouble: { status, has_approved } | null,
//              week,                      the reading week now open (null = no reading is open yet)
//              quizzes: [{ key, title, week, extra, state, retry_at }],
//              myths:   [{ key, name, gods, quiz, frame, side_quest, side_quest_title, won }],   (one per quiz: routes/gods.js)
//              need,                      myths to finish each round
//              step, places })            the student's place (routes/steps.js nextState) or null; places on an island
//   returns { opening: [{ key, label, state, done }], round: {...} | null, place: step | null, places: { built, total } }
//
// A myth counts once, however many gods share its reading (Apollo and Artemis).
// A quiz with no god behind it (the Nine Muses) is a reading check: listed, never counted.
// ============================================================================
const CAN_TAKE = ['ready', 'in_progress'];
const MUST_WAIT = ['cooldown', 'locked'];

// The reading week the class is on: the latest week with a quiz the teacher has opened
function currentWeek(quizzes) {
  const open = (quizzes || []).filter(q => q.open && !q.extra && Number.isInteger(q.week)).map(q => q.week);
  return open.length ? Math.max(...open) : null;
}

const TROUBLE_STATE = { draft: 'Started', submitted: 'With your teacher', returned: 'Returned with a note', none: '' };

function weekList(o) {
  const t = o.trouble, out = { opening: [], round: null, place: o.step || null, places: { built: o.step && typeof o.step.built === 'number' ? o.step.built : o.step && o.step.has_live ? 1 : 0, total: o.places } };
  const mapDone = !!o.has_map, troubleDone = !t || !!t.has_approved;
  // The opening jobs stay on the list until both are done, or until reading starts and only the unfinished one matters
  const reading = o.week !== null && o.week !== undefined;
  if (!mapDone || !reading) out.opening.push({ key: 'map', label: 'Upload a photo of your island map', state: '', done: mapDone });
  if (t && (!troubleDone || !reading)) out.opening.push({ key: 'trouble', label: 'Write your founding trouble', state: troubleDone ? '' : TROUBLE_STATE[t.status] || '', done: troubleDone });
  if (!reading) return out;

  const byKey = {}; (o.myths || []).forEach(m => { byKey[m.key] = m; });
  const rows = (o.quizzes || []).filter(q => q.week === o.week && !q.extra).map(q => {
    const m = byKey[q.key];
    return { key: q.key, name: m ? m.name : q.title, counts: !!m, quiz: q.state === 'passed', quiz_state: q.state, retry_at: q.retry_at || null,
      frame: !!(m && m.frame), side_quest: !!(m && m.side_quest), side_quest_title: m ? m.side_quest_title : null, won: !!(m && m.won) };
  });
  const counted = rows.filter(r => r.counts);
  const need = Math.min(o.need, counted.length), done = counted.filter(r => r.won).length;
  out.round = { week: o.week, need, done, finished: done >= need, myths: rows,
    quizzes_passed: counted.filter(r => r.quiz).length,
    can_take: counted.filter(r => CAN_TAKE.includes(r.quiz_state)).length,
    must_wait: counted.filter(r => MUST_WAIT.includes(r.quiz_state)).length,
    // Quiz passed, but nothing scored beside it yet
    unscored: counted.filter(r => r.quiz && !r.won).map(r => r.name) };
  return out;
}

module.exports = { weekList, currentWeek };
