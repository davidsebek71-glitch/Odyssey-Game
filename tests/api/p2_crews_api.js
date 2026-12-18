// Launch set P2 API test: crews.
//   Students start a crew, invite classmates, accept or decline, and leave.
//   A crew holds at most four real students, all in one period. Ghost players never count.
//   The teacher sees every crew, moves students, and can lock a period's crews.
// Uses brand-new students so the four standing test alliances are left alone.
const ENV = require('../lib/env');
const { nextStep } = require(ENV.REPO + '/lib/next_step');
const B = ENV.API;
const call = async (t, m, p, b) => { const r = await fetch(B + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, body: b ? JSON.stringify(b) : undefined });
  let j = {}; try { j = await r.json(); } catch {} return Array.isArray(j) ? { status: r.status, list: j } : { status: r.status, ...j }; };
const login = async (k, e) => (await call(null, 'POST', `/auth/${k}/login`, { email: e, password: ENV.PASSWORD })).token;
const problems = []; const note = (ok, msg) => { console.log((ok ? '  ✓ ' : '  ✗ ') + msg); if (!ok) problems.push(msg); };

(async () => {
  const T = await login('teacher', 'teacher@test.local');
  const A = await login('student', 'stuA@test.local'), X = await login('student', 'stuX@test.local');
  const run = Date.now();
  // Six new Test Period students: tok[1..6], id[1..6]
  const tok = {}, id = {}, nm = {};
  for (let i = 1; i <= 6; i++) {
    const email = `p2c${i}-${run}@test.local`; nm[i] = `Crew Kid ${i} ${run}`;
    await call(null, 'POST', '/auth/student/register', { name: nm[i], email, password: ENV.PASSWORD, class_period: 'Test' });
    tok[i] = await login('student', email);
    id[i] = (await call(tok[i], 'GET', '/crew')).me.student_id;
  }
  const idA = (await call(A, 'GET', '/crew')).me.student_id, idX = (await call(X, 'GET', '/crew')).me.student_id;
  const ghost = await call(T, 'POST', '/teacher/create-ghost', { name: `P2 Ghost ${run}` });
  await call(T, 'POST', '/teacher/crews/lock', { class_period: 'Test', locked: false });
  const NAME = `Argo ${run}`;

  console.log('== next step (pure function)');
  const base = { has_map: true, quests: [{ title: 'One', unlocked: true, pin_status: null }] };
  note(nextStep({ ...base, crew: { has_crew: false, locked: false, invitations: 0 } }).key === 'crew_join', 'no crew → start or join one');
  note(nextStep({ ...base, crew: { has_crew: false, locked: false, invitations: 2 } }).key === 'crew_invited', 'an invitation waiting → answer it');
  note(nextStep({ ...base, crew: { has_crew: false, locked: true, invitations: 0 } }).key === 'crew_ask', 'crews locked and no crew → ask the teacher');
  note(nextStep({ ...base, crew: { has_crew: true, locked: false, invitations: 0 } }).key === 'start_quest', 'in a crew → on to the quests');
  note(nextStep({ has_map: false, quests: [], crew: { has_crew: false, locked: false, invitations: 0 } }).key === 'upload_map', 'the map still comes first');

  console.log('== start a crew');
  const fresh = await call(tok[1], 'GET', '/crew');
  note(fresh.status === 200 && fresh.crew === null && fresh.max_size === 4 && fresh.min_size === 3 && fresh.locked === false, 'a new student has no crew; sizes are 3 to 4');
  note((await call(tok[1], 'POST', '/crew', { name: ' a ' })).status === 400, 'a one-letter name is refused');
  note((await call(tok[1], 'POST', '/crew', {})).status === 400, 'a missing name is refused');
  note((await call(tok[1], 'POST', '/crew', { name: 'x'.repeat(41) })).status === 400, 'a name over 40 letters is refused');
  note((await call(tok[1], 'POST', '/crew', { name: 'test argonauts' })).status === 400, 'a name already used (any capitals) is refused');
  const made = await call(tok[1], 'POST', '/crew', { name: `  ${NAME}  ` });
  note(made.status === 200 && made.crew.name === NAME && made.crew.size === 1, `student 1 starts "${made.crew && made.crew.name}" (name trimmed)`);
  note((await call(tok[1], 'POST', '/crew', { name: `Second ${run}` })).status === 400, 'cannot start a second crew while in one');
  note((await call(T, 'POST', '/crew', { name: `Teacher ${run}` })).status === 403, 'the student endpoints are for students');

  console.log('== invite');
  const mine = await call(tok[1], 'GET', '/crew');
  const canIds = mine.can_invite.map(s => s.student_id);
  note([2, 3, 4, 5, 6].every(i => canIds.includes(id[i])), 'classmates without a crew can be invited');
  note(!canIds.includes(idA) && !canIds.includes(idX) && !canIds.includes(id[1]), 'not shown: students already in a crew, other periods, yourself');
  note(!mine.can_invite.some(s => /Ghost/.test(s.name)), 'ghost players are never shown');
  note((await call(tok[1], 'POST', '/crew/invite', { student_id: id[2] })).status === 200, 'student 1 invites student 2');
  note((await call(tok[1], 'POST', '/crew/invite', { student_id: id[3] })).status === 200, 'and student 3');
  note((await call(tok[1], 'POST', '/crew/invite', { student_id: id[2] })).status === 400, 'the same invitation twice is refused');
  note((await call(tok[1], 'POST', '/crew/invite', { student_id: idX })).status === 404, 'a student in another period cannot be invited');
  note((await call(tok[1], 'POST', '/crew/invite', { student_id: idA })).status === 400, 'a student already in a crew cannot be invited');
  note((await call(tok[1], 'POST', '/crew/invite', { student_id: id[1] })).status === 400, 'you cannot invite yourself');
  note(!!(ghost.ghost && ghost.ghost.student_id) && (await call(tok[1], 'POST', '/crew/invite', { student_id: ghost.ghost.student_id })).status === 404, 'a ghost player cannot be invited');
  note((await call(tok[5], 'POST', '/crew/invite', { student_id: id[6] })).status === 400, 'a student with no crew cannot invite');
  const after = await call(tok[1], 'GET', '/crew');
  note(after.sent.length === 2 && !after.can_invite.some(s => s.student_id === id[2]), 'the crew sees who it is waiting on; they leave the invite list');

  console.log('== accept and decline');
  const inbox2 = await call(tok[2], 'GET', '/crew');
  note(inbox2.invitations.length === 1 && inbox2.invitations[0].crew.name === NAME && inbox2.invitations[0].invited_by === nm[1], 'student 2 sees the invitation, the crew and who sent it');
  const isl2 = (await call(tok[2], 'GET', '/island/me')).crew;
  note(isl2 && isl2.invitations === 1 && isl2.invitation_from[0].crew_name === NAME && isl2.invitation_from[0].invited_by === nm[1], 'the island page is told about the invitation and who sent it');
  const inv2 = inbox2.invitations[0].invitation_id, inv3 = (await call(tok[3], 'GET', '/crew')).invitations[0].invitation_id;
  note((await call(tok[3], 'POST', `/crew/invitations/${inv2}`, { accept: true })).status === 404, 'nobody can answer someone else\'s invitation');
  note((await call(tok[2], 'POST', `/crew/invitations/${inv2}`, {})).status === 400, 'an answer must be yes or no');
  const j2 = await call(tok[2], 'POST', `/crew/invitations/${inv2}`, { accept: true });
  note(j2.status === 200 && j2.joined === true && j2.crew.size === 2, 'student 2 joins');
  const d3 = await call(tok[3], 'POST', `/crew/invitations/${inv3}`, { accept: false });
  note(d3.status === 200 && d3.joined === false && (await call(tok[3], 'GET', '/crew')).crew === null, 'student 3 declines and stays without a crew');
  note((await call(tok[3], 'POST', `/crew/invitations/${inv3}`, { accept: true })).status === 404, 'a declined invitation cannot be accepted later');

  console.log('== the limit of four');
  for (const i of [3, 4, 5]) await call(tok[1], 'POST', '/crew/invite', { student_id: id[i] });
  const answer = async (i, accept) => { const inv = (await call(tok[i], 'GET', '/crew')).invitations.find(v => v.crew.name === NAME); return call(tok[i], 'POST', `/crew/invitations/${inv.invitation_id}`, { accept }); };
  await answer(3, true); const j4 = await answer(4, true);
  note(j4.crew && j4.crew.size === 4 && j4.crew.has_room === false, 'students 3 and 4 join: the crew is four');
  const full5 = await call(tok[5], 'GET', '/crew');
  note(full5.invitations[0].crew.has_room === false, 'student 5 still sees the invitation, marked full');
  note((await answer(5, true)).status === 400, 'a fifth student cannot join');
  note((await call(tok[1], 'POST', '/crew/invite', { student_id: id[6] })).status === 400, 'a full crew cannot invite');

  console.log('== leave');
  note((await call(tok[4], 'POST', '/crew/leave')).status === 200 && (await call(tok[4], 'GET', '/crew')).crew === null, 'student 4 leaves');
  note((await call(tok[4], 'POST', '/crew/leave')).status === 400, 'leaving twice is refused');
  note((await call(tok[1], 'GET', '/crew')).crew.size === 3, 'the crew is three again');
  const solo = `Solo ${run}`;
  await call(tok[6], 'POST', '/crew', { name: solo });
  await call(tok[6], 'POST', '/crew/invite', { student_id: id[4] });
  await call(tok[6], 'POST', '/crew/leave');
  const tc = await call(T, 'GET', '/teacher/crews?period=Test');
  note(!tc.crews.some(c => c.name === solo), 'a crew with nobody left is closed');
  note(!(await call(tok[4], 'GET', '/crew')).invitations.some(v => v.crew.name === solo), 'its open invitations disappear');
  note((await call(tok[6], 'POST', '/crew', { name: solo })).status === 200, 'and its name can be used again');

  console.log('== teacher: see, lock, move');
  note((await call(tok[1], 'GET', '/teacher/crews?period=Test')).status === 403 && (await call(tok[1], 'POST', '/teacher/crews/move', { student_id: id[4], crew_id: null })).status === 403
    && (await call(tok[1], 'POST', '/teacher/crews/lock', { class_period: 'Test', locked: true })).status === 403, 'students cannot use the teacher controls');
  const view = await call(T, 'GET', '/teacher/crews?period=Test');
  const argo = view.crews.find(c => c.name === NAME), soloCrew = view.crews.find(c => c.name === solo);
  note(argo && argo.size === 3 && view.without_crew.some(s => s.student_id === id[4]) && view.without_crew.some(s => s.student_id === id[5]), 'teacher sees each crew and who has none');
  note(view.crews.some(c => c.name === 'Test Argonauts' && c.size === 2), 'the standing crews are listed too, unchanged');
  note(!view.without_crew.some(s => /Ghost/.test(s.name)) && (await call(T, 'GET', '/teacher/crews')).status === 400, 'no ghosts in the list; a period is required');

  const lock = await call(T, 'POST', '/teacher/crews/lock', { class_period: 'Test', locked: true });
  note(lock.locked === true && (await call(tok[1], 'GET', '/crew')).locked === true, 'teacher locks Test Period crews');
  note((await call(tok[5], 'POST', '/crew', { name: `Late ${run}` })).status === 403, 'locked: cannot start a crew');
  note((await call(tok[6], 'POST', '/crew/invite', { student_id: id[5] })).status === 403, 'locked: cannot invite');
  note((await call(tok[2], 'POST', '/crew/leave')).status === 403, 'locked: cannot leave');
  note((await answer(5, true)).status === 403, 'locked: cannot accept an invitation');
  note((await call(tok[1], 'GET', '/crew')).can_invite.length === 0, 'locked: nobody is offered to invite');
  note((await call(T, 'POST', '/teacher/crews/lock', { class_period: 'Nope', locked: true })).status === 400 && (await call(T, 'POST', '/teacher/crews/lock', { class_period: 'Test', locked: 1 })).status === 400, 'bad lock requests are refused');

  const mv = await call(T, 'POST', '/teacher/crews/move', { student_id: id[5], crew_id: soloCrew.crew_id });
  note(mv.status === 200 && mv.crew.size === 2, 'teacher moves student 5 into a crew while crews are locked');
  note((await call(tok[5], 'GET', '/crew')).invitations.length === 0 && (await call(tok[1], 'GET', '/crew')).sent.length === 0, 'the moved student\'s open invitations are closed');
  await call(T, 'POST', '/teacher/crews/move', { student_id: id[4], crew_id: argo.crew_id });
  note((await call(T, 'POST', '/teacher/crews/move', { student_id: id[5], crew_id: argo.crew_id })).status === 400, 'teacher cannot put a fifth student in a crew');
  note((await call(T, 'POST', '/teacher/crews/move', { student_id: idX, crew_id: argo.crew_id })).status === 400, 'teacher cannot move a student into another period\'s crew');
  note((await call(T, 'POST', '/teacher/crews/move', { student_id: 999999, crew_id: argo.crew_id })).status === 404 && (await call(T, 'POST', '/teacher/crews/move', { student_id: id[5], crew_id: 999999 })).status === 404, 'unknown student or crew → not found');
  const nc = await call(T, 'POST', '/teacher/crews/move', { student_id: id[5], new_crew_name: `Fresh ${run}` });
  note(nc.status === 200 && nc.crew.name === `Fresh ${run}` && nc.crew.size === 1, 'teacher starts a new crew around a student');
  note((await call(T, 'POST', '/teacher/crews/move', { student_id: id[6], new_crew_name: NAME })).status === 400, 'a new crew still needs an unused name');
  const out = await call(T, 'POST', '/teacher/crews/move', { student_id: id[5], crew_id: null });
  note(out.status === 200 && out.crew === null && !(await call(T, 'GET', '/teacher/crews?period=Test')).crews.some(c => c.name === `Fresh ${run}`), 'teacher takes a student out of a crew; the empty crew closes');

  console.log('== Test Period reset and clean-up');
  await call(T, 'POST', '/teacher/island/reset-test', { confirm_period: 'Test' });
  const afterReset = await call(T, 'GET', '/teacher/crews?period=Test');
  note(afterReset.locked === false && afterReset.crews.some(c => c.name === NAME && c.size === 4), 'the reset unlocks crews and keeps the crews themselves');
  for (let i = 1; i <= 6; i++) await call(T, 'POST', '/teacher/crews/move', { student_id: id[i], crew_id: null });
  const end = await call(T, 'GET', '/teacher/crews?period=Test');
  note(!end.crews.some(c => c.name === NAME || c.name === solo) && ['Test Argonauts', 'Test Spartans', 'Test Minoans', 'Test Myrmidons'].every(n => end.crews.some(c => c.name === n)),
    'clean-up: this test\'s crews are gone, the four standing crews remain');
  const old = await call(A, 'GET', '/student/alliance');
  note(old.status === 200, 'the old alliance endpoint still answers for a standing crew');

  console.log(`\nPROBLEMS (${problems.length})` + (problems.length ? ':\n - ' + problems.join('\n - ') : ''));
})().catch(e => { console.error('CRASH', e); process.exit(1); });
