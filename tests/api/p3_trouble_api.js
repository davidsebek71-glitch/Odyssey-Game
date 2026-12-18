// Launch set P3 API test: the founding trouble.
//   A student writes it, submits it, the teacher approves or returns it with a note,
//   and only approved wording is shown to someone else looking at the island.
const ENV = require('../lib/env');
const { nextStep } = require(ENV.REPO + '/lib/next_step');
const { troubleProblem } = require(ENV.REPO + '/routes/trouble');
const B = ENV.API;
const call = async (t, m, p, b) => { const r = await fetch(B + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, body: b ? JSON.stringify(b) : undefined });
  let j = {}; try { j = await r.json(); } catch {} return { status: r.status, ...j }; };
const login = async (k, e) => (await call(null, 'POST', `/auth/${k}/login`, { email: e, password: ENV.PASSWORD })).token;
const problems = []; const note = (ok, msg) => { console.log((ok ? '  ✓ ' : '  ✗ ') + msg); if (!ok) problems.push(msg); };
const words = n => Array.from({ length: n }, (_, i) => 'word' + i).join(' ');

(async () => {
  const T = await login('teacher', 'teacher@test.local');
  // A and B are crewmates (Test Argonauts); C is in another crew; X is in another period
  const A = await login('student', 'stuA@test.local'), Bt = await login('student', 'stuB@test.local'), C = await login('student', 'stuC@test.local'), X = await login('student', 'stuX@test.local');
  const rs = await call(T, 'POST', '/teacher/island/reset-test', { confirm_period: 'Test' });
  note(rs.reset && 'island_troubles' in rs.cleared, 'the Test Period reset clears founding troubles');
  const idA = (await call(A, 'GET', '/island/me')).student.student_id;
  const TEXT = 'A god of the sea was insulted here, and now no fish will come to the nets.';
  const TEXT2 = 'The spring at the heart of the island has turned to salt since the nymph who guarded it vanished.';

  console.log('== rules (pure functions)');
  note(troubleProblem('') !== null && troubleProblem(words(7)) !== null && troubleProblem(words(8)) === null, 'needs at least 8 words');
  note(troubleProblem(words(60)) === null && troubleProblem(words(61)) !== null, 'at most 60 words');
  const st = { has_map: true, quests: [{ title: 'One', unlocked: true, pin_status: null }], crew: { has_crew: true, locked: false, invitations: 0 } };
  note(nextStep({ ...st, trouble: { status: 'none', has_approved: false } }).key === 'trouble_write', 'next step: write the founding trouble');
  note(nextStep({ ...st, trouble: { status: 'returned', has_approved: false } }).key === 'trouble_revise', 'next step: revise a returned trouble');
  note(nextStep({ has_map: false, quests: [], trouble: { status: 'returned', has_approved: false } }).key === 'upload_map', 'the map still comes first');
  note(nextStep({ ...st, trouble: { status: 'submitted', has_approved: false } }).key === 'start_quest', 'a submitted trouble does not hold the student up');
  note(nextStep({ ...st, trouble: { status: 'draft', has_approved: true } }).key === 'start_quest', 'revising an approved trouble does not nag');

  console.log('== write and submit');
  const start = await call(A, 'GET', '/island/trouble');
  note(start.status === 200 && start.trouble.status === 'none' && start.trouble.body === '' && start.trouble.min_words === 8 && start.trouble.max_words === 60, 'a new island has no founding trouble');
  note((await call(A, 'POST', '/island/trouble/submit')).status === 400, 'nothing written → cannot submit');
  const short = await call(A, 'PUT', '/island/trouble', { body: 'Too short to count.' });
  note(short.status === 200 && short.trouble.status === 'draft', 'a short draft is saved');
  const sub0 = await call(A, 'POST', '/island/trouble/submit');
  note(sub0.status === 400 && /at least 8 words/.test(sub0.error), `a short draft cannot be submitted: "${sub0.error}"`);
  await call(A, 'PUT', '/island/trouble', { body: words(61) });
  note((await call(A, 'POST', '/island/trouble/submit')).status === 400, 'a draft over 60 words cannot be submitted');
  const saved = await call(A, 'PUT', '/island/trouble', { body: `  ${TEXT}\n\n ` });
  note(saved.trouble.body === TEXT, 'extra spaces and line breaks are tidied');
  note((await call(A, 'GET', '/island/me')).trouble.body === TEXT, 'the island page gets the draft');
  note((await call(T, 'PUT', '/island/trouble', { body: TEXT })).status === 403, 'the student endpoints are for students');
  const sub = await call(A, 'POST', '/island/trouble/submit');
  note(sub.status === 200 && sub.trouble.status === 'submitted', 'student A submits');
  note((await call(A, 'POST', '/island/trouble/submit')).already === true, 'submitting twice is harmless');
  note((await call(A, 'PUT', '/island/trouble', { body: TEXT2 })).status === 409, 'no editing while it is with the teacher');

  console.log('== nobody else sees it before approval');
  const bView0 = await call(Bt, 'GET', `/island/view/${idA}`);
  note(bView0.status === 200 && bView0.founding_trouble === null && bView0.trouble === undefined, 'a crewmate sees nothing yet');

  console.log('== teacher queue: return, then approve');
  note((await call(A, 'GET', '/teacher/island/troubles')).status === 403 && (await call(A, 'POST', `/teacher/island/troubles/${idA}/review`, { action: 'approve' })).status === 403, 'students cannot open or use the teacher queue');
  const w = await call(T, 'GET', '/teacher/island/waiting');
  note(w.status === 200 && w.troubles === 1 && w.total === w.pins + w.troubles && (await call(A, 'GET', '/teacher/island/waiting')).status === 403, `the teacher dashboard count: ${w.troubles} founding trouble, ${w.pins} pieces (teacher only)`);
  const q = await call(T, 'GET', '/teacher/island/troubles?period=Test');
  const mineQ = q.troubles.find(t => t.student_id === idA);
  note(mineQ && mineQ.body === TEXT && mineQ.student_name === 'Student A' && mineQ.crew_name === 'Test Argonauts' && mineQ.word_count === 17, 'teacher sees it with the student, crew and word count');
  note((await call(T, 'GET', '/teacher/island/troubles?period=1st')).troubles.length === 0, 'the period filter works');
  note((await call(T, 'POST', `/teacher/island/troubles/${idA}/review`, { action: 'return' })).status === 400, 'returning needs a note');
  note((await call(T, 'POST', `/teacher/island/troubles/${idA}/review`, { action: 'maybe' })).status === 400, 'an unknown action is refused');
  note((await call(T, 'POST', `/teacher/island/troubles/999999/review`, { action: 'approve' })).status === 404, 'an unknown student → not found');
  const ret = await call(T, 'POST', `/teacher/island/troubles/${idA}/review`, { action: 'return', note: 'Which god, and what was the insult?' });
  note(ret.status === 200 && ret.trouble.status === 'returned', 'teacher returns it with a note');
  const back = await call(A, 'GET', '/island/me');
  note(back.trouble.status === 'returned' && back.trouble.teacher_note === 'Which god, and what was the insult?', 'the student sees the note');
  note((await call(T, 'GET', '/teacher/island/troubles?period=Test')).troubles.every(t => t.student_id !== idA), 'it leaves the teacher queue');
  note((await call(T, 'POST', `/teacher/island/troubles/${idA}/review`, { action: 'approve' })).status === 409, 'a trouble that is not waiting cannot be approved');
  const again = await call(A, 'PUT', '/island/trouble', { body: TEXT });
  note(again.trouble.status === 'returned', 'editing a returned trouble keeps the note in view');
  await call(A, 'POST', '/island/trouble/submit');
  const ok = await call(T, 'POST', `/teacher/island/troubles/${idA}/review`, { action: 'approve' });
  note(ok.status === 200 && ok.trouble.status === 'approved' && ok.trouble.approved_body === TEXT, 'teacher approves');
  note((await call(T, 'POST', `/teacher/island/troubles/${idA}/review`, { action: 'approve' })).already === true, 'approving twice is harmless');

  console.log('== the island\'s news check');
  const pulse = await call(A, 'GET', '/island/pulse');
  note(pulse.status === 200 && pulse.trouble.status === 'approved' && pulse.next_step && Array.isArray(pulse.pins) && Number.isInteger(pulse.points) && pulse.crew && pulse.crew.has_crew === true,
    'the pulse carries the trouble status, next step, pins, points and crew');
  note(!('map_image' in pulse) && JSON.stringify(pulse).length < 5000, `it is small and carries no map image (${JSON.stringify(pulse).length} characters)`);
  note((await call(T, 'GET', '/island/pulse')).status === 403 && (await call(null, 'GET', '/island/pulse')).status === 401, 'it is for a logged-in student');

  console.log('== who sees the approved trouble');
  note((await call(Bt, 'GET', `/island/view/${idA}`)).founding_trouble === TEXT, 'a crewmate sees it at the top of the island');
  const tView = await call(T, 'GET', `/island/view/${idA}`);
  note(tView.founding_trouble === TEXT && tView.trouble && tView.trouble.status === 'approved', 'the teacher sees it, with its status');
  note((await call(X, 'GET', `/island/view/${idA}`)).status === 403, 'a student in another period still cannot open the island');
  note((await call(C, 'GET', '/island/trouble')).trouble.status === 'none', 'another student\'s own trouble is untouched');

  console.log('== revising an approved trouble');
  note((await call(A, 'POST', '/island/trouble/submit')).status === 409, 'an approved trouble cannot be re-submitted unchanged');
  const rev = await call(A, 'PUT', '/island/trouble', { body: TEXT2 });
  note(rev.trouble.status === 'draft' && rev.trouble.approved_body === TEXT, 'new wording becomes a draft; the approved wording is kept');
  note((await call(Bt, 'GET', `/island/view/${idA}`)).founding_trouble === TEXT, 'visitors keep seeing the approved wording');
  const undo = await call(A, 'PUT', '/island/trouble', { body: TEXT });
  note(undo.trouble.status === 'approved', 'typing the approved wording back cancels the revision');
  await call(A, 'PUT', '/island/trouble', { body: TEXT2 }); await call(A, 'POST', '/island/trouble/submit');
  const q2 = (await call(T, 'GET', '/teacher/island/troubles')).troubles.find(t => t.student_id === idA);
  note(q2 && q2.body === TEXT2 && q2.approved_body === TEXT, 'the teacher sees the new wording beside the approved one');
  note((await call(Bt, 'GET', `/island/view/${idA}`)).founding_trouble === TEXT, 'still the old wording while it waits');
  await call(T, 'POST', `/teacher/island/troubles/${idA}/review`, { action: 'approve' });
  note((await call(Bt, 'GET', `/island/view/${idA}`)).founding_trouble === TEXT2, 'after approval, visitors see the new wording');

  console.log(`\nPROBLEMS (${problems.length})` + (problems.length ? ':\n - ' + problems.join('\n - ') : ''));
})().catch(e => { console.error('CRASH', e); process.exit(1); });
