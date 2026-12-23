// Save pacing test (database.js): the whole database is written to disk at most once every
// two seconds however busy the game is, a change made while the game is quiet still reaches
// the disk quickly, everything typed during a busy spell is on disk afterwards, and the
// server saves what is waiting when it is told to stop (as Railway does on every deploy).
const ENV = require('../lib/env');
const fs = require('fs');
const path = require('path');
const { spawn, execSync } = require('child_process');
const B = ENV.API;
const call = async (t, m, p, b, base = B) => { const r = await fetch(base + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, body: b ? JSON.stringify(b) : undefined });
  let j = {}; try { j = await r.json(); } catch {} return { status: r.status, ...j }; };
const login = async (k, e, base) => (await call(null, 'POST', `/auth/${k}/login`, { email: e, password: ENV.PASSWORD }, base)).token;
const problems = []; const note = (ok, msg) => { console.log((ok ? '  ✓ ' : '  ✗ ') + msg); if (!ok) problems.push(msg); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
// tests/run.sh runs each test from its temporary folder; the app (and its database file) is in ./app
const APP = path.resolve('app'), DB_FILE = path.join(APP, 'odyssey_game.db');
const readDb = async file => { const SQL = await require(ENV.REPO + '/node_modules/sql.js')(); const db = new SQL.Database(fs.readFileSync(file));
  return (sql, params = []) => { const r = db.exec(sql, params); return r[0] ? r[0].values.map(row => Object.fromEntries(r[0].columns.map((c, i) => [c, row[i]]))) : []; }; };

(async () => {
  if (!fs.existsSync(DB_FILE)) { console.log('  ✗ database file not found at ' + DB_FILE + ' (run this through tests/run.sh)'); process.exit(1); }
  const T = await login('teacher', 'teacher@test.local');
  await call(T, 'POST', '/teacher/island/reset-test', { confirm_period: 'Test' });
  const toks = []; for (const l of 'ABCDEFGH') toks.push(await login('student', `stu${l}@test.local`));
  // Count how many times the file is rewritten: its modified time changes on every save
  let saves = 0, last = fs.statSync(DB_FILE).mtimeMs;
  const watch = setInterval(() => { const m = fs.statSync(DB_FILE).mtimeMs; if (m !== last) { last = m; saves++; } }, 10);

  console.log('== a quiet game: one change reaches the disk quickly');
  await sleep(2600); saves = 0;
  const t0 = Date.now();
  await call(toks[0], 'PUT', '/island/trouble', { body: 'A quiet change, made while nobody else is doing anything at all.' });
  while (saves === 0 && Date.now() - t0 < 1500) await sleep(10);
  note(saves === 1 && Date.now() - t0 < 1000, `saved ${Date.now() - t0} ms after the change`);

  console.log('== a busy class: eight students typing for six seconds');
  await sleep(2600); saves = 0;
  let writes = 0, failures = 0; const lastBody = {};
  const until = Date.now() + 6000;
  await Promise.all(toks.map(async (tok, i) => {
    let n = 0;
    while (Date.now() < until) {
      const body = `Student ${i} keeps typing a founding trouble, and this is version number ${++n} of it.`;
      const r = await call(tok, 'PUT', '/island/trouble', { body });
      if (r.status === 200) { writes++; lastBody[i] = body; } else failures++;
      await sleep(40);
    }
  }));
  const during = saves;
  note(failures === 0 && writes > 300, `${writes} changes were accepted, none refused`);
  note(during >= 2 && during <= 5, `the file was rewritten ${during} times in 6 seconds (at most once every 2 seconds; it would have been about ${Math.min(60, writes)} before)`);
  await sleep(2600);
  const q = await readDb(DB_FILE);
  const onDisk = q(`SELECT s.email, t.body FROM island_troubles t JOIN students s ON s.student_id = t.student_id`);
  const allThere = 'ABCDEFGH'.split('').every((l, i) => (onDisk.find(r => r.email === `stu${l}@test.local`) || {}).body === lastBody[i]);
  note(allThere, 'afterwards every student\'s last version is in the file on disk');
  clearInterval(watch);

  console.log('== stopping the server: what is waiting is saved first');
  // A second copy of the app on its own port and its own empty database, so it can be stopped
  const APP2 = path.resolve('app-stop-test'), PORT2 = String(parseInt(new URL(ENV.BASE).port, 10) + 7), BASE2 = `http://localhost:${PORT2}/api`;
  fs.rmSync(APP2, { recursive: true, force: true }); fs.mkdirSync(APP2);
  for (const f of ['server.js', 'database.js', 'package.json', 'routes', 'lib', 'content']) execSync(`cp -r "${path.join(APP, f)}" "${APP2}/"`);
  fs.symlinkSync(path.join(APP, 'public'), path.join(APP2, 'public')); fs.symlinkSync(path.join(ENV.REPO, 'node_modules'), path.join(APP2, 'node_modules'));
  const env = Object.assign({}, process.env, { PORT: PORT2, NODE_OPTIONS: '', SAVE_INTERVAL_MS: '60000' });   // a very long interval: only the shutdown save can write these changes
  const log = fs.openSync(path.join(APP2, 'server.log'), 'a');
  const child = spawn('node', ['server.js'], { cwd: APP2, env, stdio: ['ignore', log, log] });
  const exited = new Promise(res => child.on('exit', (code, sig) => res({ code, sig })));
  let ready = false;
  for (let i = 0; i < 60 && !ready; i++) { try { ready = /ready/.test(JSON.stringify(await call(null, 'GET', '/health', null, BASE2))); } catch {} if (!ready) await sleep(500); }
  note(ready, 'a second copy of the server started');
  if (ready) {
    await call(null, 'POST', '/auth/student/register', { name: 'First Saver', email: 'first@test.local', password: ENV.PASSWORD, class_period: 'Test' }, BASE2);
    await sleep(400);   // the first change after start-up is written quickly (quiet game)
    // These next changes fall inside the 60-second interval, so nothing writes them until shutdown
    await call(null, 'POST', '/auth/student/register', { name: 'Last Second', email: 'last@test.local', password: ENV.PASSWORD, class_period: 'Test' }, BASE2);
    const tok = await login('student', 'last@test.local', BASE2);
    const SENTENCE = 'Typed one moment before the server was stopped, and it must not be lost.';
    const put = await call(tok, 'PUT', '/island/trouble', { body: SENTENCE }, BASE2);
    const before = await readDb(path.join(APP2, 'odyssey_game.db'));
    note(put.status === 200 && before(`SELECT 1 FROM students WHERE email = 'last@test.local'`).length === 0, 'the change is accepted but not yet on disk (the interval has not passed)');
    child.kill('SIGTERM');
    const end = await Promise.race([exited, sleep(10000).then(() => null)]);
    note(end && end.code === 0, `the server stopped cleanly when told to (exit code ${end ? end.code : 'none — it did not stop'})`);
    const after = await readDb(path.join(APP2, 'odyssey_game.db'));
    const row = after(`SELECT t.body FROM island_troubles t JOIN students s ON s.student_id = t.student_id WHERE s.email = 'last@test.local'`)[0];
    note(row && row.body === SENTENCE, 'the last-second change is in the file after shutdown');
    note(/SIGTERM received — database saved/.test(fs.readFileSync(path.join(APP2, 'server.log'), 'utf8')), 'the server log records the final save');
  } else { child.kill('SIGKILL'); }
  fs.rmSync(APP2, { recursive: true, force: true });

  console.log(`\nPROBLEMS (${problems.length})` + (problems.length ? ':\n - ' + problems.join('\n - ') : ''));
})().catch(e => { console.error('CRASH', e); process.exit(1); });
