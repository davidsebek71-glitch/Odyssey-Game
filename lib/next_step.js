// ============================================================================
// "What to do next" — one line shown at the top of a student's island.
// ----------------------------------------------------------------------------
// A pure function: it is given what the island knows and returns the single
// most useful next action, so a student never has to ask "what now?".
// Later packages (founding trouble, crew, settlement) add their own steps to
// the ordered list below. First match wins.
//
//   state = { has_map: boolean,
//             clean: true on the clean page (content/island_page.json): the line then ends in cleanStep() below,
//             quests: [{ title, tier, unlocked, lock_reason, pin_status }],   (tier 'optional' = a side quest)
//             crew: { has_crew, locked, invitations } | null,    (null = crews not in play)
//             trouble: { status, has_approved } | null,          (null = founding trouble not in play)
//             quiz: { ready_count, ready_title } | null,         (null = quizzes not in play)
//             settlement: { level, name_status, placed, can_found, can_buy } | null,   (null = not in play)
//             step: { unlocked, can_draft, can_send, need, done, status, left, tested, has_live } | null,  (the student's own step of their island, routes/steps.js; null = not in play.
//                      On the clean page it is Place 1 with a choice, routes/places.js: kind 'choice', with changed and unsent.)
//             round: { need, done, finished, quizzes_passed, can_take, must_wait, unscored: [names] } | null }   (the clean page: this week's myths, lib/week_list.js.
//                      With it, the line leads through the round, and quests, crews and the settlement are not handed in at all.)
//   returns { key, text }
// ============================================================================
const listNames = n => (n.length < 2 ? n.join('') : n.slice(0, -1).join(', ') + ' and ' + n[n.length - 1]);
const NUMBER = ['no', 'one', 'two', 'three', 'four', 'five'];
const inWords = n => NUMBER[n] || String(n);

// The clean page's line for this week's myths, or null when the round asks nothing more right now
function roundStep(round, step) {
  if (!round || round.finished) return null;
  const more = round.need - round.quizzes_passed;
  if (more > 0 && round.can_take > 0) {
    return { key: 'quiz_choose', text: round.quizzes_passed === 0 ? `Choose ${inWords(more)} of this week's myths. Read each one, then take its quiz.`
      : `Choose ${inWords(more)} more of this week's myths. Read it, then take its quiz.` };
  }
  if (more > 0 && round.must_wait > 0) return { key: 'quiz_reread', text: 'Reread the myth before you try its quiz again. The list shows when it opens.' };
  if (round.unscored.length) {
    // (a choice place that is already built has nothing left to build)
    const building = step && step.can_draft && (!step.status || step.status === 'draft') && !(step.kind === 'choice' && step.has_live && !step.changed);
    return { key: 'work_turn_in', text: `Turn in the Comprehension Connection or side quest for ${listNames(round.unscored)}.`
      + (building ? ` Already turned in? ${step.status ? 'Keep building' : 'Start'} Place ${step.place || 1} while your teacher scores it.` : '') };
  }
  return null;
}

// Place 1 as a choice (routes/places.js): it is built once its author has played both actions, without waiting
// for the teacher. null when the place asks nothing right now.
function choiceStep(p, s) {
  if (p.status === 'draft') {
    if (p.has_live && !p.changed) return p.can_send ? { key: 'step_build', text: 'Place 1 is built. Open it and send it to your teacher.' }
      : { key: 'step_unlock', text: `Place 1 is built. You can send it to your teacher once ${inWords(p.need)} myths are finished.` };
    if (p.left) return { key: 'step_build', text: `Keep building Place 1: ${p.left} thing${p.left === 1 ? '' : 's'} left on its list.` };
    return { key: 'step_build', text: p.has_live ? 'You changed Place 1. Open it and play both actions again so your changes count.' : 'Place 1 is written. Open it and play both actions.' };
  }
  if (!p.status && s.round && p.unlocked) return { key: 'step_start', text: 'Place 1 is unlocked. Build it: the arrival on your island and the player\'s first choice.' };
  if (p.status === 'submitted') return { key: 'waiting', text: 'Place 1 is built and with your teacher. While you wait, read over your story. You can still change it.' };
  if (p.status === 'approved' && p.unsent) return { key: 'step_resend', text: 'You changed Place 1 after your teacher approved it. Open it and send the change.' };
  return null;
}

// A later place (routes/places.js, kind 'consequence'): built once its author has played it for each opening.
// It is not sent to the teacher by itself. null when the place asks nothing right now.
function laterStep(p) {
  const n = p.place;
  if (!p.status) return p.can_draft ? { key: 'step_start', text: `Place ${n} is open. Build it: the choice from Place 1 comes back, and there is a mini game to survive.` } : null;
  if (p.has_live && !p.changed) return null;
  if (p.left) return { key: 'step_build', text: `Keep building Place ${n}: ${p.left} thing${p.left === 1 ? '' : 's'} left on its list.` };
  return { key: 'step_build', text: p.has_live ? `You changed Place ${n}. Open it and play it again so your changes count.` : `Place ${n} is written. Open it and play it once for each opening.` };
}

// The clean page, once the opening jobs and this week's myths ask nothing more: Place 1, then waiting, then done.
// It never names a crew, the settlement or an older piece.
function cleanStep(s) {
  const t = s.trouble;
  if (s.step && s.step.kind === 'consequence') { const later = laterStep(s.step); if (later) return later; }
  // (the lines below are Place 1's and the older step's; a later place has said all it has to say)
  const p = s.step && s.step.kind === 'consequence' ? null : s.step;
  if (p && p.kind === 'choice') { const line = choiceStep(p, s); if (line) return line; }
  if (p && p.status === 'draft') {
    if (!p.can_send) return { key: 'step_unlock', text: `Keep building Place 1. You can send it once ${inWords(p.need)} myths are finished.` };
    return { key: 'step_build', text: p.tested ? 'Place 1 is ready. Open it and send it to your teacher.'
      : p.left ? `Keep building Place 1: ${p.left} thing${p.left === 1 ? '' : 's'} left on its list.` : 'Place 1 is filled in. Open it and solve your own puzzle.' };
  }
  if (p && !p.status && s.round) {
    if (p.unlocked) return { key: 'step_start', text: 'Place 1 is unlocked. Build it: a place on your map, a story part and a puzzle.' };
    const more = p.need - p.done, names = p.unfinished || [];
    return { key: 'step_unlock', text: `Finish ${inWords(more)} more of these myths to unlock Place 1: ${names.slice(0, -1).join(', ')}${names.length > 1 ? ' or ' : ''}${names[names.length - 1] || ''}.` };
  }
  if (p && (p.status === 'submitted' || p.status === 'playtest')) return { key: 'waiting', text: 'Place 1 is with your teacher. While you wait, read over your story part. You can still change it.' };
  if (t && t.status === 'submitted' && !t.has_approved) return { key: 'waiting', text: 'Your founding trouble is with your teacher. While you wait, play the model island.' };
  if (!s.round) return { key: 'reading_soon', text: 'Your island is started. Reading the myths comes next.' };
  return { key: 'caught_up', text: 'You are caught up. Make your story stronger, or take a bonus myth.' };
}

function nextStep(state) {
  const s = state || {};
  const quests = Array.isArray(s.quests) ? s.quests : [];
  const withStatus = st => quests.find(q => q.pin_status === st);

  if (!s.has_map) {
    return { key: 'upload_map', text: 'Upload a photo of your hand-drawn island map to begin.' };
  }
  const trouble = s.trouble;
  if (trouble && trouble.status === 'returned') {
    return { key: 'trouble_revise', text: 'Your teacher returned your founding trouble with a note. Revise it and submit again.' };
  }
  const place = s.settlement;
  if (place && place.name_status === 'returned') {
    return { key: 'settlement_rename', text: 'Your teacher removed your settlement\'s name and left a note. Choose a new name from the myths.' };
  }
  const step = s.step;
  if (step && step.status === 'returned') {
    return { key: 'step_revise', text: 'Your teacher sent back the place you built, with a note. Open it, change it, and send it again.' };
  }
  // Finding a crew is quick and other students are waiting on it, so it comes before the writing
  const crew = s.crew;
  if (crew && !crew.has_crew) {
    if (crew.invitations > 0) return { key: 'crew_invited', text: 'A crew has invited you. Open Crew to answer.' };
    if (crew.locked) return { key: 'crew_ask', text: 'You are not in a crew yet. Ask your teacher to place you in one.' };
    return { key: 'crew_join', text: 'Open Crew to start a crew or invite classmates. A crew is three or four students.' };
  }
  if (trouble && (trouble.status === 'none' || trouble.status === 'draft') && !trouble.has_approved) {
    return { key: 'trouble_write', text: 'Write your founding trouble: in one or two sentences, what is wrong on your island?' };
  }
  const returned = withStatus('returned');
  if (returned) {
    return { key: 'revise', text: `Your teacher returned "${returned.title}" with a note. Open it, revise, and submit again.` };
  }
  // A quiz the teacher has opened is short and unlocks what comes next, so it comes before unfinished writing
  const lead = roundStep(s.round, s.step);
  if (lead) return lead;
  if (s.clean) return cleanStep(s);
  const quiz = s.round ? null : s.quiz;
  if (quiz && quiz.ready_count > 0) {
    return { key: 'quiz_ready', text: quiz.ready_count === 1 ? `Take the ${quiz.ready_title} quiz. Open Quizzes.`
      : `You have ${quiz.ready_count} quizzes to take. Open Quizzes and start with ${quiz.ready_title}.` };
  }
  // The settlement is only ever suggested when the student can have it right now
  if (place && place.can_found) {
    return { key: 'settlement_found', text: 'You can found your settlement. Choose its place on your map and name it from the myths.' };
  }
  if (place && place.level >= 1 && !place.placed) {
    return { key: 'settlement_place', text: 'Choose a place on your map for your settlement and name it from the myths.' };
  }
  if (place && place.can_buy) {
    return { key: 'settlement_grow', text: 'Your settlement is ready to grow. Open it on your island.' };
  }
  // This week's build leads the week's other writing: first the two myths that unlock it, then the place itself.
  // Once it is with the teacher or approved it is no longer what to do next.
  if (step && !step.unlocked && !step.can_send) {
    const more = step.need - step.done;
    return { key: 'step_unlock', text: `Finish ${more === step.need ? step.need : more + ' more'} of this week's myths to unlock the first place on your island. For each one: pass its quiz, then do its Comprehension Connection or side quest.`
      + (step.can_draft ? ` You can ${step.status ? 'keep building' : 'start'} your first place while your teacher scores your work.` : '') };
  }
  if (step && !step.status) {
    return { key: 'step_start', text: 'Your first place is unlocked. Build it: a place on your map, a story part and a puzzle.' };
  }
  if (step && step.status === 'draft') {
    return { key: 'step_build', text: step.tested ? 'Your first place is ready. Open it and send it to your teacher.'
      : step.left ? `Keep building your first place: ${step.left} thing${step.left === 1 ? '' : 's'} left on its list.` : 'Your first place is filled in. Open it and solve your own puzzle.' };
  }
  const draft = withStatus('draft');
  if (draft) {
    return { key: 'finish_draft', text: `Finish "${draft.title}" and submit it.` };
  }
  // Required quests lead. An optional quest (a side quest) is never "what you must do next":
  // a locked one is not mentioned, and an open one is offered only when nothing is required.
  const required = quests.filter(q => q.tier !== 'optional');
  const ready = required.find(q => q.unlocked && !q.pin_status);
  if (ready) {
    return { key: 'start_quest', text: `Start "${ready.title}".` };
  }
  const locked = required.find(q => !q.unlocked && !q.pin_status);
  if (locked) {
    return { key: 'unlock', text: locked.lock_reason || `"${locked.title}" is locked for now.` };
  }
  const side = quests.find(q => q.tier === 'optional' && q.unlocked && !q.pin_status);
  if (withStatus('submitted')) {
    return { key: 'waiting', text: side ? `Your work is waiting for your teacher. A side quest is open if you want one: "${side.title}".`
      : 'Your work is waiting for your teacher. Nothing else to do right now.' };
  }
  if (side) {
    return { key: 'side_quest', text: `You are caught up on required work. A side quest is open if you want one: "${side.title}".` };
  }
  return { key: 'caught_up', text: 'You are caught up. Explore the world map or polish your island.' };
}

module.exports = { nextStep };
