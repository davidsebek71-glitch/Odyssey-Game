// Launch set P4 API test: points belong to the student.
//   Part 1 runs the points helper (routes/points.js) against a real, empty SQL database:
//          award, spend, take back, and "the ledger adds up to the balance".
//   Part 2 runs the game: two crewmates each earn points on their own, a student with no
//          crew earns too, and the old crew pool is not touched.
const ENV = require('../lib/env');
const fs = require('fs');
const B = ENV.API;
const call = async (t, m, p, b) => { const r = await fetch(B + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, body: b ? JSON.stringify(b) : undefined });
  let j = {}; try { j = await r.json(); } catch {} return { status: r.status, ...j }; };
const login = async (k, e) => (await call(null, 'POST', `/auth/${k}/login`, { email: e, password: ENV.PASSWORD })).token;
const problems = []; const note = (ok, msg) => { console.log((ok ? '  ✓ ' : '  ✗ ') + msg); if (!ok) problems.push(msg); };
const words = n => Array.from({ length: n }, (_, i) => 'word' + i).join(' ');
const sum = entries => entries.reduce((s, e) => s + e.amount, 0);

(async () => {
  console.log('== the points helper on an empty database');
  const SQL = await require(ENV.REPO + '/node_modules/sql.js')();
  const db = new SQL.Database();
  // The real table definition, read from database.js so this test cannot drift from it
  const ddl = fs.readFileSync(ENV.REPO + '/database.js', 'utf8').match(/CREATE TABLE IF NOT EXISTS student_point_ledger \([\s\S]*?\n\s*\)\n/);
  note(!!ddl, 'found the student_point_ledger table definition in database.js');
  db.run('CREATE TABLE students (student_id INTEGER PRIMARY KEY, name TEXT, class_period TEXT, alliance_id INTEGER, is_ghost INTEGER)');
  db.run(ddl[0]);
  db.run(`INSERT INTO students VALUES (1,'Ada','Test',7,0), (2,'Ben','Test',7,0)`);   // two students in the same crew
  const query = (sql, params = []) => { const r = db.exec(sql, params); return r[0] ? r[0].values.map(row => Object.fromEntries(r[0].columns.map((c, i) => [c, row[i]]))) : []; };
  const run = (sql, params = []) => db.run(sql, params);
  const P = require(ENV.REPO + '/routes/points')({ get() {}, post() {} }, { authenticateToken: null, query, run });
  const ledger = id => query('SELECT amount, kind, category FROM student_point_ledger WHERE student_id = ? ORDER BY entry_id', [id]);
  const adds = id => sum(ledger(id)) === P.balance(id);
  const throws = fn => { try { fn(); return false; } catch (e) { return true; } };

  note(P.balance(1) === 0 && P.balance(2) === 0, 'everyone starts at zero');
  const a1 = P.award(1, 30, 'map', 'Map and founding trouble');
  note(a1.ok && a1.amount === 30 && a1.balance === 30, 'an award credits the student and returns the balance');
  P.award(1, 40, 'site', 'Site 1'); P.award(2, 10, 'quiz', 'Zeus quiz');
  note(P.balance(1) === 70 && P.balance(2) === 10, 'two crewmates have separate balances (70 and 10)');
  const s1 = P.spend(1, 40, 'settlement', 'Founded the settlement');
  note(s1.ok && s1.amount === 40 && s1.balance === 30 && P.balance(1) === 30, 'spending debits the student who spends');
  note(P.balance(2) === 10, 'a crewmate\'s spending does not touch the other student');
  const s2 = P.spend(2, 40, 'settlement', 'Founded the settlement');
  note(s2.ok === false && s2.amount === 0 && s2.balance === 10 && s2.short_by === 30 && ledger(2).length === 1, 'a student who cannot afford it is refused, told how many points short, and nothing is written');
  const s3 = P.spend(1, 30, 'settlement', 'Town');
  note(s3.ok && s3.balance === 0 && P.spend(1, 1, 'x', 'x').ok === false, 'a student can spend down to exactly zero and no further');
  P.award(1, 5, 'visit', 'Visited a site');
  const t1 = P.takeBack(1, 5, 'visit', 'Response hidden by teacher', { teacherId: 9 });
  note(t1.amount === 5 && t1.balance === 0, 'a teacher correction takes points back');
  const t2 = P.takeBack(2, 25, 'visit', 'Correction larger than the balance');
  note(t2.amount === 10 && t2.balance === 0 && P.balance(2) === 0, 'a correction stops at zero: the balance is never negative');
  const t3 = P.takeBack(2, 5, 'visit', 'Nothing left to take');
  note(t3.amount === 0 && ledger(2).length === 2, 'taking back from zero changes nothing and writes nothing');
  note(adds(1) && adds(2), 'for both students, every award, spend and correction in the ledger adds up to the balance');
  note(ledger(1).map(e => e.kind).join(',') === 'award,award,spend,spend,award,correction', `student 1's ledger in order: ${ledger(1).map(e => `${e.kind} ${e.amount}`).join(', ')}`);
  note(query('SELECT teacher_id FROM student_point_ledger WHERE kind = ?', ['correction'])[0].teacher_id === 9, 'a correction records which teacher made it');
  note([0, -5, 2.5, '10', null, undefined, NaN].every(v => throws(() => P.award(1, v, 'x', 'x')) && throws(() => P.spend(1, v, 'x', 'x')) && throws(() => P.takeBack(1, v, 'x', 'x'))),
    'amounts that are not positive whole numbers are refused everywhere');
  note(throws(() => P.award(999, 5, 'x', 'x')), 'an unknown student is refused');
  // A run of mixed operations: the balance never goes below zero and always matches the ledger
  let okRun = true, seed = 12345; const rnd = n => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return 1 + (seed % n); };
  for (let i = 0; i < 300; i++) {
    const id = 1 + (i % 2), op = rnd(3), amt = rnd(50);
    if (op === 1) P.award(id, amt, 'mix', 'mix'); else if (op === 2) P.spend(id, amt, 'mix', 'mix'); else P.takeBack(id, amt, 'mix', 'mix');
    if (P.balance(id) < 0 || !adds(id) || ledger(id).some(e => !Number.isInteger(e.amount))) { okRun = false; break; }
  }
  note(okRun, '300 mixed awards, spends and corrections: never negative, ledger always equals balance');

  console.log('== in the game: crewmates earn on their own');
  const T = await login('teacher', 'teacher@test.local');
  const A = await login('student', 'stuA@test.local'), Bt = await login('student', 'stuB@test.local');
  const rs = await call(T, 'POST', '/teacher/island/reset-test', { confirm_period: 'Test' });
  note(rs.reset && 'student_point_ledger' in rs.cleared, 'the Test Period reset clears Test Period points');
  const png = 'data:image/png;base64,' + fs.readFileSync(ENV.REPO + '/public/images/classical/Psyche/palace_bg.png').toString('base64');
  const pool0 = (await call(A, 'GET', '/olympus/state')).alliance.total_points;
  // Publish the 25-point sample shrine for a student; returns what the approval said
  const publish = async (tok, name) => {
    await call(tok, 'POST', '/student/upload-map', { map_image: png });
    await call(T, 'POST', '/teacher/force-pass-quiz', { student_name: name, class_period: 'Test', portal_id: 1, score: 9, total_questions: 10 });
    const quest = (await call(tok, 'GET', '/island/me')).quests.find(q => q.title.includes('Pandora'));
    const pid = (await call(tok, 'POST', '/island/pins', { quest_id: quest.quest_id })).pin.pin_id;
    await call(tok, 'PATCH', `/island/pins/${pid}`, { title: 'Shrine', body: words(85), x_pct: 40, y_pct: 50 });
    await call(tok, 'PUT', `/island/pins/${pid}/question`, { prompt: 'What stayed in the jar?', options: ['Greed', 'Hope', 'Fire', 'Gold'], correct_index: 1 });
    const sub = await call(tok, 'POST', `/island/pins/${pid}/submit`);
    note(sub.pin && sub.pin.status === 'submitted', `${name} submits a 25-point piece${sub.error ? ' — ' + sub.error : ''}`);
    return { pid, review: await call(T, 'POST', `/teacher/island/pins/${pid}/review`, { action: 'approve' }) };
  };
  const mine = async tok => call(tok, 'GET', '/points/me');
  note((await mine(A)).balance === 0 && (await mine(Bt)).balance === 0 && (await call(A, 'GET', '/island/me')).points === 0, 'after the reset A and B both have 0 points');
  const pa = await publish(A, 'Student A');
  note(pa.review.points_awarded === 25, 'teacher approves A\'s piece: 25 points');
  const a = await mine(A), b = await mine(Bt);
  note(a.balance === 25 && b.balance === 0, `the points are A's alone: A ${a.balance}, crewmate B ${b.balance}`);
  note(a.entries.length === 1 && a.entries[0].amount === 25 && a.entries[0].kind === 'award' && a.entries[0].category === 'island_quest' && /Pandora/.test(a.entries[0].reason), `A's ledger says why: "${a.entries[0].reason}"`);
  note((await call(A, 'GET', '/island/me')).points === 25, 'the island page shows A\'s 25 points');
  await call(T, 'POST', `/teacher/island/pins/${pa.pid}/review`, { action: 'approve' });
  note((await mine(A)).balance === 25, 'approving the same piece again pays nothing more');
  await publish(Bt, 'Student B');
  const a2 = await mine(A), b2 = await mine(Bt);
  note(a2.balance === 25 && b2.balance === 25 && sum(a2.entries) === a2.balance && sum(b2.entries) === b2.balance, 'B earns 25 separately; each ledger adds up to its balance');
  note((await call(A, 'GET', '/olympus/state')).alliance.total_points === pool0, `the old crew pool did not move (${pool0})`);

  console.log('== a student with no crew still earns');
  const email = `p4solo${Date.now()}@test.local`, name = `Solo Earner ${Date.now()}`;
  await call(null, 'POST', '/auth/student/register', { name, email, password: ENV.PASSWORD, class_period: 'Test' });
  const S = await login('student', email);
  const ps = await publish(S, name);
  note(ps.review.points_awarded === 25 && (await mine(S)).balance === 25, 'no crew, same 25 points');

  console.log('== who can see points');
  note((await call(T, 'GET', '/points/me')).status === 403 && (await call(null, 'GET', '/points/me')).status === 401, '/points/me is for a logged-in student');
  note((await call(A, 'GET', '/teacher/points')).status === 403 && (await call(A, 'GET', '/teacher/points/1')).status === 403, 'students cannot open the teacher\'s points pages');
  const all = await call(T, 'GET', '/teacher/points?period=Test');
  const rowA = all.students.find(s => s.name === 'Student A'), rowS = all.students.find(s => s.name === name);
  note(rowA && rowA.balance === 25 && rowA.earned === 25 && rowA.spent === 0 && rowA.crew_name === 'Test Argonauts', 'teacher sees A: 25 earned, 0 spent, crew named');
  note(rowS && rowS.balance === 25 && rowS.crew_name === null, 'and the student with no crew');
  note(all.students.every(s => s.class_period === 'Test') && (await call(T, 'GET', '/teacher/points')).students.some(s => s.class_period === '1st'), 'the period filter works');
  const one = await call(T, 'GET', `/teacher/points/${rowA.student_id}`);
  note(one.balance === 25 && one.entries.length === 1 && one.student.name === 'Student A', 'teacher can open one student\'s ledger');
  note((await call(T, 'GET', '/teacher/points/999999')).status === 404, 'an unknown student → not found');

  console.log(`\nPROBLEMS (${problems.length})` + (problems.length ? ':\n - ' + problems.join('\n - ') : ''));
})().catch(e => { console.error('CRASH', e); process.exit(1); });
