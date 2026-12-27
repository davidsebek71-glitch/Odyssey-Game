// Who may register as a teacher, use Athena grading, and reach the hero journey logs.
const { API, BASE, PASSWORD } = require('../lib/env');
const root = BASE || API.replace(/\/api$/, '');
let bad = 0;
const ok = (label, cond, got) => { console.log(`${cond ? '✓' : '✗'} ${label}${cond ? '' : ' — got ' + JSON.stringify(got)}`); if (!cond) bad++; };
const call = async (t, method, p, body) => {
  const r = await fetch(API + p, { method, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { http: r.status, ...(await r.json().catch(() => ({}))) };
};
const login = async (kind, email) => (await call(null, 'POST', `/auth/${kind}/login`, { email, password: PASSWORD })).token;

(async () => {
  let r = await call(null, 'POST', '/auth/teacher/register', { name: 'Stranger', email: 'stranger@test.local', password: PASSWORD });
  ok('a stranger cannot register as a teacher', r.http === 403 && !r.token, r);
  r = await call(null, 'POST', '/auth/teacher/register', { name: 'Stranger', email: 'stranger@test.local', password: PASSWORD, signup_code: '' });
  ok('an empty code does not help', r.http === 403, r);
  const T = await login('teacher', 'teacher@test.local'), S = await login('student', 'stuA@test.local');
  ok('the teacher and a student still sign in', !!T && !!S, { T: !!T, S: !!S });

  const answer = { student_name: 'A', question: 'Why?', answer: 'Theseus was brave because he entered the labyrinth, and this shows courage.', min_words: 5, max_pts: 9999 };
  const slugs = ['voyage-log', 'hercules-log', 'theseus-log', 'perseus-log'];
  for (const p of ['/athena-grade', ...slugs.map(s => `/${s}/athena-grade`)]) {
    ok(`${p}: no sign-in is refused`, (await call(null, 'POST', p, answer)).http === 401);
    ok(`${p}: a student is refused`, (await call(S, 'POST', p, answer)).http === 403);
  }
  r = await call(T, 'POST', '/athena-grade', answer);
  ok('the teacher can use Athena, and points are capped at 100', r.http === 200 && r.pts <= 100, r);
  ok('Athena status: no sign-in is refused', (await call(null, 'GET', '/athena-status')).http === 401);

  for (const s of slugs) {
    const open = [
      ['GET', `/${s}/period-alliances/Test`], ['GET', `/${s}/alliance-students/Test/1`], ['GET', `/${s}/load-progress-by-id/1`],
      ['GET', `/${s}/load-progress/Student%20A/Test`], ['GET', `/${s}/unlocks/Test`], ['GET', `/teacher/${s}-unlock-status`],
      ['POST', `/${s}/save-progress`], ['POST', `/${s}/submit`], ['POST', `/${s}/unlock`],
    ];
    const none = [], stu = [];
    for (const [m, p] of open) { none.push((await call(null, m, p, m === 'POST' ? {} : undefined)).http); stu.push((await call(S, m, p, m === 'POST' ? {} : undefined)).http); }
    ok(`${s}: every address refuses no sign-in`, none.every(x => x === 401), none);
    ok(`${s}: every address refuses a student`, stu.every(x => x === 403), stu);
    ok(`${s}: other spellings of the address are refused`, (await call(null, 'GET', `/${s.toUpperCase()}/unlocks/Test`)).http === 401);
    ok(`${s}: the teacher still sees records and unlocks`, (await call(T, 'GET', `/${s}/status/Test`)).http === 200 && Array.isArray((await call(T, 'GET', `/teacher/${s}-unlock-status`)).unlocks));
    ok(`${s}: the teacher can still set an unlock`, (await call(T, 'POST', `/teacher/${s}-unlock`, { class_period: 'Test', unlock_up_to: 1 })).http === 200);
  }
  for (const page of ['jason_voyage_log', 'jason_voyage_log_v9', 'hercules_12_labors', 'theseus_road_to_labyrinth', 'perseus_flight_of_destiny']) {
    const html = await (await fetch(`${root}/${page}.html`)).text();
    ok(`${page}.html shows the closed page`, /This journey log is closed/.test(html));
  }
  console.log(bad ? `PROBLEMS (${bad})` : 'all good');
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(1); });
