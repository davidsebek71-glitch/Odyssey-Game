// ============================================================================
// "What to do next" — one line shown at the top of a student's island.
// ----------------------------------------------------------------------------
// A pure function: it is given what the island knows and returns the single
// most useful next action, so a student never has to ask "what now?".
// Later packages (founding trouble, crew, settlement) add their own steps to
// the ordered list below. First match wins.
//
//   state = { has_map: boolean,
//             quests: [{ title, tier, unlocked, lock_reason, pin_status }],   (tier 'optional' = a side quest)
//             crew: { has_crew, locked, invitations } | null,    (null = crews not in play)
//             trouble: { status, has_approved } | null,          (null = founding trouble not in play)
//             quiz: { ready_count, ready_title } | null,         (null = quizzes not in play)
//             settlement: { level, name_status, placed, can_found, can_buy } | null,   (null = not in play)
//             step: { unlocked, need, done, status, left, tested, has_live } | null }  (the student's own step of their island, routes/steps.js; null = not in play)
//   returns { key, text }
// ============================================================================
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
  const quiz = s.quiz;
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
  if (step && !step.unlocked) {
    const more = step.need - step.done;
    return { key: 'step_unlock', text: `Finish ${more === step.need ? step.need : more + ' more'} of this week's myths to unlock the first place on your island. For each one: pass its quiz and do one more thing.` };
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
