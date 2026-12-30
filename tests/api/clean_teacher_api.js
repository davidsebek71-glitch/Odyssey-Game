// The teacher dashboard's data as the clean page uses it (routes/dashboard.js; "teacher" in content/island_page.json):
// which page to draw, this week for each period, each student's myths and Place 1 by the student page's own rules,
// one student whole, and how long the answer takes.
const ENV = require('../lib/env');
const { loadQuizContent } = require(ENV.REPO + '/routes/quizzes');
const { readPage } = require(ENV.REPO + '/lib/island_page');
const { CHOICE } = require('../lib/place-sample');
let bad = 0; const check = (ok, m) => { if (!ok) bad++; console.log((ok ? '✓ ' : '✗ ') + m); };
const call = async (t, m, p, b) => { const r = await fetch(ENV.API + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, body: b ? JSON.stringify(b) : undefined }); return { status: r.status, ...(await r.json().catch(() => ({}))) }; };
const login = async (k, e) => (await call(null, 'POST', `/auth/${k}/login`, { email: e, password: ENV.PASSWORD })).token;
const key = {}; loadQuizContent(ENV.REPO + '/content/quizzes.json').quizzes.forEach(q => q.questions.forEach(x => { key[x.id] = x; }));
const pass = async (tok, k) => { const s = await call(tok, 'POST', `/quizzes/${k}/start`); const answers = {}; s.attempt.questions.forEach(q => { answers[q.id] = key[q.id].correct_idx.slice(); });
  return call(tok, 'POST', `/quizzes/attempts/${s.attempt.attempt_id}/submit`, { answers }); };
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

(async () => {
  // ── The setting
  check(readPage(null).teacher === 'clean' && readPage({ teacher: 'classic' }).teacher === 'classic' && readPage({ teacher: 'old' }).teacher === 'clean' && readPage({}, true).teacher === 'classic', 'the teacher page is clean unless the setting says classic; the older tests get classic');
  const T = await login('teacher', 'teacher@test.local'), A = await login('student', 'stuA@test.local'), B = await login('student', 'stuB@test.local'), X = await login('student', 'stuX@test.local');
  check((await call(T, 'GET', '/teacher/page')).layout === 'clean' && (await call(A, 'GET', '/teacher/page')).status === 403 && (await call(null, 'GET', '/teacher/page')).status === 401, 'the page asks which dashboard to draw; only a teacher may ask');
  await call(T, 'POST', '/teacher/island/reset-test', { confirm_period: 'Test' });
  await call(T, 'POST', '/teacher/home', { class_period: 'Test', island_home: true }); await call(T, 'POST', '/teacher/home', { class_period: '1st', island_home: false });
  for (const p of ['Test', '1st']) for (const w of [1, 2, 3]) await call(T, 'POST', '/teacher/quizzes/open', { class_period: p, open: false, week: w });
  const dash = p => call(T, 'GET', '/teacher/dashboard' + (p ? '?period=' + p : '')), row = (d, n) => d.students.find(s => s.name === n), wk = (d, p) => d.this_week.find(w => w.class_period === p);
  const credit = (item, score) => call(T, 'POST', '/teacher/credits/apply', { class_period: 'Test', kind: 'frame', item_key: item, out_of: 12, rows: [{ email: 'stuA@test.local', score }] });
  const idA = (await call(A, 'GET', '/island/me')).student.student_id, one = () => call(T, 'GET', '/teacher/dashboard/student/' + idA);

  // ── Before any quiz is open
  let d = await dash();
  check(d.layout === 'clean' && Object.values(d.show).every(v => v === false) && d.this_week.map(w => w.class_period).join() === '1st,Test', 'the dashboard says which features are hidden, and has a line for each period in view');
  check(wk(d, 'Test').week === null && wk(d, 'Test').next_week === 1 && wk(d, 'Test').next_titles.join() === 'Zeus,Hera,Athena,Prometheus' && wk(d, 'Test').island_home === true && wk(d, '1st').island_home === false, 'nothing is open: week 1 is next, with its myths named; 1st period still opens on last year\'s dashboard');
  check(row(d, 'Student A').round === null && row(d, 'Student A').place.state === 'none' && row(d, 'Student X').place === null && wk(d, 'Test').places_open && !wk(d, '1st').places_open, 'a student has no round yet; Place 1 is "not started" where places are open, and absent where they are not');
  check((await dash('Test')).this_week.length === 1, 'with one period chosen there is one line');

  // ── Week 1
  await call(T, 'POST', '/teacher/quizzes/open', { class_period: 'Test', open: true, week: 1 });
  d = await dash('Test');
  check(wk(d, 'Test').week === 1 && wk(d, 'Test').titles.length === 4 && wk(d, 'Test').next_week === 2 && wk(d, 'Test').need === 2 && /Muses/.test(wk(d, 'Test').next_titles.join()), 'week 1 is open and week 2 is next');
  check(JSON.stringify(row(d, 'Student A').round) === JSON.stringify({ week: 1, need: 2, done: 0, to_score: 0 }), 'each student starts the week at 0 of 2');
  await call(A, 'POST', '/student/upload-map', { map_image: PNG });
  await call(A, 'PUT', '/island/trouble', { body: 'A goddess tore the great weaving in two, and nothing made on my island has held together since.' }); await call(A, 'POST', '/island/trouble/submit');
  await call(T, 'POST', `/teacher/island/troubles/${idA}/review`, { action: 'approve' });
  await pass(A, 'zeus'); await pass(A, 'hera'); await pass(B, 'zeus');
  d = await dash('Test');
  check(row(d, 'Student A').round.done === 0 && row(d, 'Student A').round.to_score === 2 && row(d, 'Student B').round.to_score === 1 && wk(d, 'Test').to_score === 2 && wk(d, 'Test').myths_done === 0, 'quizzes passed with nothing scored show as waiting on a score: two students');
  await credit('zeus', 10); d = await dash('Test');
  check(row(d, 'Student A').round.done === 1 && row(d, 'Student A').round.to_score === 1 && wk(d, 'Test').myths_done === 0, 'one myth scored: 1 of 2');
  await credit('hera', 10); d = await dash('Test');
  check(row(d, 'Student A').round.done === 2 && row(d, 'Student A').round.to_score === 0 && wk(d, 'Test').myths_done === 1 && row(d, 'Student A').gods_won === 2, 'two myths scored: 2 of 2, and one student has finished the week');

  // ── Place 1, state by state, and the counts
  const states = [], see = async () => { const x = await dash('Test'); states.push(row(x, 'Student A').place.state + (row(x, 'Student A').place.unsent ? '*' : '')); return wk(x, 'Test'); };
  await call(A, 'PUT', '/places/mine/1', { data: CHOICE }); let w = await see(); check(w.built === 0, 'a draft is not built');
  for (const s of ['a', 'b']) await call(A, 'POST', '/places/mine/1/play', { choice: s }); w = await see(); check(w.built === 1 && w.sent === 0, 'played both ways: built');
  await call(A, 'POST', '/places/mine/1/submit'); w = await see(); check(w.built === 1 && w.sent === 1 && w.approved === 0, 'sent: with the teacher');
  let s = await one();
  check(s.place.waiting && s.place.built && /Second action: Leave the loom alone/.test(s.place.text) && s.place.version.length === 12 && s.place.draft_text === null && s.place.title === 'The Loom House', 'one student: their place to read, and the version to approve');
  check((await call(T, 'POST', `/teacher/places/${s.place.place_id}/review`, { action: 'return', note: 'Say what the player sees first.', version: s.place.version })).status === 'returned', 'returned from there'); await see();
  await call(A, 'POST', '/places/mine/1/submit'); s = await one(); await call(T, 'POST', `/teacher/places/${s.place.place_id}/review`, { action: 'approve', version: s.place.version }); w = await see(); check(w.approved === 1 && w.sent === 0 && w.built === 1, 'approved');
  await call(A, 'PUT', '/places/mine/1', { data: { ...CHOICE, a_result: CHOICE.a_result + ' The spider hums as it works.' } }); await see(); s = await one();
  check(/hums as it works/.test(s.place.draft_text) && !/hums/.test(s.place.text) && s.place.status === 'approved', 'a change that is not built yet is shown apart from the approved place');
  for (const x of ['a', 'b']) await call(A, 'POST', '/places/mine/1/play', { choice: x }); await see();
  await call(A, 'POST', '/places/mine/1/submit'); w = await see(); check(w.approved === 1 && w.sent === 1, 'a change sent in: still approved, and with the teacher again');
  check(states.join() === 'writing,built,sent,returned,approved,approved,approved*,change', 'the class list follows Place 1 through every state: ' + states.join());

  // ── One student whole, by the student's own rules
  s = await one(); const hers = await call(A, 'GET', '/island/me');
  check(s.next_step.text === hers.next_step.text && s.next_step.key === hers.next_step.key, 'the teacher is shown the same Next line the student sees: ' + s.next_step.text);
  check(JSON.stringify(s.week.round) === JSON.stringify(hers.week.round) && s.week.round.myths.length === 4 && s.week.places.built === 1, 'and the same week, myth by myth');
  check(s.student.name === 'Student A' && s.student.email === 'stuA@test.local' && s.student.class_period === 'Test' && s.student.has_map && s.student.island_home === true && /tore the great weaving/.test(s.trouble.approved_body), 'with who they are and their founding trouble');
  check(s.quizzes.find(q => q.key === 'zeus').state === 'passed' && s.quizzes.find(q => q.key === 'zeus').attempts === 1 && s.quizzes.find(q => q.key === 'athena').state === 'ready' && s.quizzes.find(q => q.key === 'poseidon').state === 'closed', 'their quizzes, each with its state');
  check(s.gods_won.join() === 'Zeus,Hera' && s.god_total === 13 && s.points.earned === row(await dash('Test'), 'Student A').points && s.points.earned > 50, 'their gods and points match the class list (' + s.points.earned + ' points)');
  check((await call(A, 'GET', '/teacher/dashboard/student/' + idA)).status === 403 && (await call(T, 'GET', '/teacher/dashboard/student/999999')).status === 404 && (await call(null, 'GET', '/teacher/dashboard/student/' + idA)).status === 401, 'only a teacher, and only a real student');
  const idX = (await call(X, 'GET', '/island/me')).student.student_id, x = await call(T, 'GET', '/teacher/dashboard/student/' + idX);
  check(x.places_open === false && x.place === null && x.student.island_home === false && x.week.round === null, 'a student in a period that is not switched on yet: no place, no round, and it says the period is still on last year\'s dashboard');

  // ── How long it takes (it is asked for about every 30 seconds while the page is open)
  const t0 = Date.now(); for (let i = 0; i < 10; i++) await dash(); const each = (Date.now() - t0) / 10, n = (await dash()).students.length;
  check(each < 150, `the whole school's dashboard answers in ${each.toFixed(0)} ms for ${n} students`);
  const t1 = Date.now(); for (let i = 0; i < 10; i++) await one(); check((Date.now() - t1) / 10 < 100, `one student answers in ${((Date.now() - t1) / 10).toFixed(0)} ms`);

  await call(T, 'POST', '/teacher/island/reset-test', { confirm_period: 'Test' });
  for (const wkn of [1, 2, 3]) await call(T, 'POST', '/teacher/quizzes/open', { class_period: 'Test', open: false, week: wkn });
  console.log(bad ? `${bad} failed` : 'all good');
  process.exit(bad ? 1 : 0);
})().catch(e => { console.log('CRASH', e); process.exit(1); });
