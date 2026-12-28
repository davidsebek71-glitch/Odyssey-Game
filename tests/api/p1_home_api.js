// Launch set P1 API test: the island is home.
//   - /api/home sends Test Period students to the island and other periods to the old dashboard
//   - the teacher can switch a period either way; students cannot
//   - a brand-new student can upload a map and /api/island/me says what to do next
//   - lib/next_step.js picks the right step for each situation
const ENV = require('../lib/env');
const fs = require('fs');
const { nextStep } = require(ENV.REPO + '/lib/next_step');
const B = ENV.API;
const call = async (t, m, p, b) => { const r = await fetch(B + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, body: b ? JSON.stringify(b) : undefined });
  let j = {}; try { j = await r.json(); } catch {} return { status: r.status, ...j }; };
const login = async (k, e) => (await call(null, 'POST', `/auth/${k}/login`, { email: e, password: ENV.PASSWORD })).token;
const problems = []; const note = (ok, msg) => { console.log((ok ? '  ✓ ' : '  ✗ ') + msg); if (!ok) problems.push(msg); };

(async () => {
  const T = await login('teacher', 'teacher@test.local');
  const A = await login('student', 'stuA@test.local'), X = await login('student', 'stuX@test.local');

  console.log('== next step (pure function)');
  const q = (title, unlocked, pin_status, lock_reason) => ({ title, unlocked, pin_status: pin_status || null, lock_reason: lock_reason || null });
  note(nextStep({ has_map: false, quests: [q('One', true)] }).key === 'upload_map', 'no map → upload the map first');
  note(nextStep({ has_map: true, quests: [q('One', true, 'draft'), q('Two', true, 'returned')] }).key === 'revise', 'returned work comes before a draft');
  note(nextStep({ has_map: true, quests: [q('One', true, 'draft'), q('Two', true)] }).key === 'finish_draft', 'a draft comes before starting something new');
  note(nextStep({ has_map: true, quests: [q('One', true, 'published'), q('Two', true)] }).text === 'Start "Two".', 'next unlocked quest is named');
  note(nextStep({ has_map: true, quests: [q('One', false, null, 'Pass the Zeus quiz to unlock this quest.')] }).text === 'Pass the Zeus quiz to unlock this quest.', 'locked quest → its lock reason');
  note(nextStep({ has_map: true, quests: [q('One', true, 'submitted')] }).key === 'waiting', 'everything submitted → waiting for the teacher');
  note(nextStep({ has_map: true, quests: [q('One', true, 'published')] }).key === 'caught_up', 'everything published → caught up');
  note(nextStep(undefined).key === 'upload_map' && nextStep({ has_map: true }).key === 'caught_up', 'missing input does not crash');

  console.log('== where login lands');
  // Start from the defaults whatever an earlier run left behind
  const base = await call(T, 'GET', '/teacher/home');
  note(base.status === 200 && Array.isArray(base.periods) && base.periods.some(p => p.class_period === 'Test') && base.periods.some(p => p.class_period === '1st'),
    `teacher sees every period with students (${(base.periods || []).map(p => p.class_period).join(', ')})`);
  await call(T, 'POST', '/teacher/home', { class_period: 'Test', island_home: true });
  await call(T, 'POST', '/teacher/home', { class_period: '1st', island_home: false });

  const hA = await call(A, 'GET', '/home'), hX = await call(X, 'GET', '/home'), hT = await call(T, 'GET', '/home');
  note(hA.home === '/island.html' && hA.island_home === true && hA.type === 'student', `Test Period student lands on the island (${hA.home})`);
  note(hX.home === '/hub.html' && hX.island_home === false, `a live-period student still lands on the old dashboard (${hX.home})`);
  note(hT.home === '/teacher.html' && hT.type === 'teacher', `teacher lands on the teacher dashboard (${hT.home})`);
  note((await call(null, 'GET', '/home')).status === 401, 'not logged in → 401');

  console.log('== teacher switch');
  note((await call(A, 'GET', '/teacher/home')).status === 403, 'students cannot read the setting');
  note((await call(A, 'POST', '/teacher/home', { class_period: 'Test', island_home: false })).status === 403, 'students cannot change the setting');
  note((await call(T, 'POST', '/teacher/home', { class_period: 'Nope', island_home: true })).status === 400, 'unknown period is refused');
  note((await call(T, 'POST', '/teacher/home', { class_period: '1st', island_home: 'yes' })).status === 400, 'island_home must be true or false');
  const on = await call(T, 'POST', '/teacher/home', { class_period: '1st', island_home: true });
  note(on.status === 200 && on.island_home === true && (await call(X, 'GET', '/home')).home === '/island.html', 'teacher turns the island on for 1st → that student lands on the island');
  note((await call(A, 'GET', '/home')).home === '/island.html', 'changing 1st leaves Test Period alone');
  const off = await call(T, 'POST', '/teacher/home', { class_period: 'Test', island_home: false });
  note(off.island_home === false && (await call(A, 'GET', '/home')).home === '/hub.html', 'teacher can turn the island off for Test Period too');
  // Back to the defaults for the tests that follow
  await call(T, 'POST', '/teacher/home', { class_period: 'Test', island_home: true });
  await call(T, 'POST', '/teacher/home', { class_period: '1st', island_home: false });
  const end = await call(T, 'GET', '/teacher/home');
  note(end.periods.find(p => p.class_period === 'Test').island_home === true && end.periods.find(p => p.class_period === '1st').island_home === false, 'settings restored to the defaults');

  console.log('== a brand-new student: map upload and next step');
  const email = `p1new${Date.now()}@test.local`;
  const reg = await call(null, 'POST', '/auth/student/register', { name: 'New Islander', email, password: ENV.PASSWORD, class_period: 'Test' });
  note(reg.status === 200, `new Test Period student registers (${reg.status})`);
  const N = await login('student', email);
  const before = await call(N, 'GET', '/island/me');
  note(before.status === 200 && before.map_image === null && before.next_step && before.next_step.key === 'upload_map', `no map yet → next step: "${before.next_step && before.next_step.text}"`);
  const png = 'data:image/png;base64,' + fs.readFileSync(ENV.REPO + '/public/images/classical/Psyche/palace_bg.png').toString('base64');
  note((await call(N, 'POST', '/student/upload-map', { map_image: 'not-an-image' })).status === 400, 'a file that is not a picture is refused');
  note((await call(N, 'POST', '/student/upload-map', { map_image: png })).status === 200, 'map uploads through the existing endpoint');
  const after = await call(N, 'GET', '/island/me');
  note(after.map_image === png && after.next_step.key !== 'upload_map', `map is on the island → next step: "${after.next_step.text}"`);
  note(Array.isArray(after.pins) && after.pins.length === 0, 'the new island is empty');

  console.log(`\nPROBLEMS (${problems.length})` + (problems.length ? ':\n - ' + problems.join('\n - ') : ''));
})().catch(e => { console.error('CRASH', e); process.exit(1); });
