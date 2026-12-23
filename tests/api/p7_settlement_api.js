// Launch set P7, API test: the settlement and the town.
//   One place per island (content/town.json). The settlement is founded by the student:
//   a spot on the map, a name, a one-line reason and 40 points. The name shows to everyone
//   at once; the teacher can remove one with a note so the student tries again. The town is automatic and free when every
//   step is met (map, founding trouble, 9 of 11 quizzes, 6 gods); the teacher can also
//   grant it by hand. Spending never lowers the grade (points earned).
const ENV = require('../lib/env');
const fs = require('fs');
const rules = require(ENV.REPO + '/lib/settlement_rules');
const { nextStep } = require(ENV.REPO + '/lib/next_step');
const { loadQuizContent } = require(ENV.REPO + '/routes/quizzes');
const B = ENV.API;
const call = async (t, m, p, b) => { const r = await fetch(B + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, body: b ? JSON.stringify(b) : undefined });
  let j = {}; try { j = await r.json(); } catch {} return { status: r.status, ...j }; };
const login = async (k, e) => (await call(null, 'POST', `/auth/${k}/login`, { email: e, password: ENV.PASSWORD })).token;
const problems = []; const note = (ok, msg) => { console.log((ok ? '  ✓ ' : '  ✗ ') + msg); if (!ok) problems.push(msg); };
const key = {}; loadQuizContent(ENV.REPO + '/content/quizzes.json').quizzes.forEach(q => q.questions.forEach(x => { key[x.id] = x; }));
const pass = async (tok, quizKey) => {
  const s = await call(tok, 'POST', `/quizzes/${quizKey}/start`);
  if (!s.attempt) return s;
  const answers = {}; s.attempt.questions.forEach(q => { answers[q.id] = key[q.id].correct_idx.slice(); });
  return call(tok, 'POST', `/quizzes/attempts/${s.attempt.attempt_id}/submit`, { answers });
};
const stepsDone = n => n.steps.filter(s => s.done).map(s => s.key).join();

(async () => {
  console.log('== the rules, as pure functions');
  const file = JSON.parse(fs.readFileSync(ENV.REPO + '/content/town.json', 'utf8'));
  const cfg = rules.readConfig(file);
  const L = k => rules.levelByKey(cfg, k);
  note(cfg.warnings.length === 0 && cfg.levels.map(l => `${l.key}:${l.how}`).join() === 'settlement:found,town:automatic,city:off,capital:off', 'town.json: a settlement the student founds, an automatic town, and the city and capital switched off');
  note(L('settlement').price === 40 && L('town').price === null && L('town').need_quizzes === 9 && L('town').need_gods === 6 && L('town').need_sites === null, 'the settlement costs 40; the town is free and needs 9 quizzes and 6 gods');
  note(rules.nextLevel(cfg, 0).key === 'settlement' && rules.nextLevel(cfg, 1).key === 'town' && rules.nextLevel(cfg, 2) === null, 'after the town there is nothing on offer yet');
  const s0 = rules.steps(cfg, L('settlement'), { level: 0, has_map: true, trouble_approved: false, balance: 39 });
  note(s0.map(s => s.key + (s.done ? '+' : '-')).join() === 'map+,trouble-,price-' && !rules.ready(s0) && /40 points to spend \(has 39\)/.test(s0[2].label), 'settlement steps: map, founding trouble, 40 points; 39 is not enough');
  const t1 = rules.steps(cfg, L('town'), { level: 1, has_map: true, trouble_approved: true, quizzes_passed: 9, quizzes_total: 11, gods_won: 6 });
  const t0 = rules.steps(cfg, L('town'), { level: 0, has_map: true, trouble_approved: true, quizzes_passed: 11, quizzes_total: 11, gods_won: 13 });
  note(t1.map(s => s.key).join() === 'previous,map,trouble,quizzes,gods' && rules.ready(t1) && !rules.ready(t0) && t0[0].label === 'Settlement founded' && !t0[0].done, 'town steps: the settlement first, then map, trouble, 9 quizzes, 6 gods; no settlement, no town');
  const odd = rules.readConfig({ levels: [{ key: 'a', name: 'A', how: 'found', price: 10 }, { key: 'b', name: 'B', how: 'automatic', price: 50 }, { key: 'c', name: 'C', how: 'sideways' }, { key: 'd', name: 'D', how: 'buy', price: 25, need_gods: 2 }] });
  note(odd.levels[1].price === null && odd.levels[2].how === 'off' && odd.warnings.length === 2 && rules.steps(odd, odd.levels[3], { level: 3, gods_won: 2, balance: 25 }).every(s => s.done), 'a price on an automatic level is ignored with a warning, an unknown "how" is switched off, and a "buy" level asks for its price');
  note(rules.readConfig({}).levels.length === 0 && rules.readConfig({ levels: [{ key: 'x', name: 'X', how: 'automatic' }] }).levels[0].how === 'off', 'an empty file, or a first level that is not "found", switches the settlement off');
  const nr = cfg.name_rule;
  note(rules.nameProblem('', nr) && rules.nameProblem('A', nr) && !rules.nameProblem('Ithaka', nr) && rules.nameProblem('x'.repeat(41), nr) && rules.reasonProblem('', nr) && rules.reasonProblem('Because', nr) && !rules.reasonProblem('Odysseus sailed home there', nr) && rules.reasonProblem(Array(31).fill('w').join(' '), nr),
    'a name is 2 to 40 letters; a reason is 3 to 30 words');
  note(nr.approval === false && rules.readConfig({ levels: file.levels, name_rule: { approval: true } }).name_rule.approval === true && rules.readConfig({ levels: file.levels, name_rule: { approval: 'yes' } }).name_rule.approval === false,
    'names do not wait for approval (David, December 19); only "approval": true in town.json switches approval on');
  note(rules.positionProblem(50, NaN) && rules.positionProblem(101, 5) && !rules.positionProblem(0, 100), 'a place is two numbers from 0 to 100');
  note(nextStep({ has_map: true, quests: [], settlement: { level: 0, can_found: true } }).key === 'settlement_found' && nextStep({ has_map: true, quests: [], settlement: { level: 0, can_found: false } }).key === 'caught_up' &&
    nextStep({ has_map: true, quests: [], quiz: { ready_count: 1, ready_title: 'Zeus' }, settlement: { level: 0, can_found: true } }).key === 'quiz_ready' &&
    nextStep({ has_map: true, quests: [], settlement: { level: 1, name_status: 'returned', placed: true } }).key === 'settlement_rename' && nextStep({ has_map: true, quests: [], settlement: { level: 2, placed: false } }).key === 'settlement_place',
    'the Next line offers the settlement only when it can be founded, after an open quiz; a returned name comes first');

  const T = await login('teacher', 'teacher@test.local');
  const [A, Bt, C, X] = await Promise.all(['A', 'B', 'C', 'X'].map(l => login('student', `stu${l}@test.local`)));
  await call(T, 'POST', '/teacher/island/reset-test', { confirm_period: 'Test' });
  await call(T, 'POST', '/teacher/home', { class_period: 'Test', island_home: true });
  const idOf = async t => (await call(t, 'GET', '/island/me')).student.student_id;
  const idA = await idOf(A), idB = await idOf(Bt), idC = await idOf(C), idX = await idOf(X);
  const mine = async t => (await call(t, 'GET', '/settlement/me')).settlement;
  const dash = async () => call(T, 'GET', '/teacher/dashboard?period=Test');
  const rowOf = (d, id) => d.students.find(s => s.student_id === id);
  const PLACE = { name: 'New Ithaka', reason: 'Odysseus spent ten years trying to get home to Ithaka.', x_pct: 41.5, y_pct: 62.25 };

  console.log('== before anything is done');
  let s = await mine(C);
  note(s.level === 0 && s.current === null && s.next.key === 'settlement' && s.next.how === 'found' && s.next.price === 40 && !s.next.ready && s.next.steps.map(x => x.key).join() === 'map,trouble,price' && s.name_status === 'none' && s.balance === 0, 'a student starts with no settlement and three steps to found one');
  let f = await call(C, 'POST', '/settlement/found', PLACE);
  note(f.status === 400 && /Still needed/.test(f.error) && /Founding trouble approved/.test(f.error) && /40 points/.test(f.error), `founding too early is refused with what is missing: "${f.error}"`);
  note((await call(T, 'GET', '/settlement/me')).status === 403 && (await call(null, 'GET', '/settlement/me')).status >= 401 && (await call(C, 'PATCH', '/settlement', { x_pct: 1, y_pct: 1 })).status === 409, 'the teacher has no settlement of their own, and nothing can be moved before it is founded');

  console.log('== map and founding trouble, then the points');
  const mapPng = fs.readFileSync(ENV.REPO + '/public/images/classical/Psyche/palace_bg.png').toString('base64');
  await call(A, 'POST', '/student/upload-map', { map_image: 'data:image/png;base64,' + mapPng });
  await call(A, 'PUT', '/island/trouble', { body: 'A sleeping giant under the mountain steals every boat that leaves my harbor at night.' });
  await call(A, 'POST', '/island/trouble/submit');
  await call(T, 'POST', `/teacher/island/troubles/${idA}/review`, { action: 'approve' });
  s = await mine(A);
  note(stepsDone(s.next) === 'map,trouble' && !s.next.ready, 'with the map up and the trouble approved, only the points are missing');
  let me = await call(A, 'GET', '/island/me');
  note(me.settlement && me.settlement.level === 0 && me.settlement_state.can_found === false && me.next_step.key !== 'settlement_found', 'the island does not offer the settlement while it cannot be afforded');
  // Only the Zeus quiz is opened for now, so that no open quiz comes ahead of the settlement on the Next line
  await call(T, 'POST', '/teacher/quizzes/open', { class_period: 'Test', open: true, quiz_key: 'zeus' });
  // P8: the map and the founding trouble paid 30 points together when the trouble was approved
  f = await call(A, 'POST', '/settlement/found', PLACE);
  note(f.status === 400 && /40 points to spend \(has 30\)/.test(f.error), 'the 30 points for the map and founding trouble are not enough alone');
  await pass(A, 'zeus');
  me = await call(A, 'GET', '/island/me');
  note(me.points === 40 && me.settlement.next.ready && me.settlement_state.can_found && me.next_step.key === 'settlement_found', `those 30 and one quiz make 40 points; the Next line says: "${me.next_step.text}"`);

  console.log('== founding it');
  const bad = [[{ ...PLACE, name: '' }, /name/], [{ ...PLACE, reason: 'Because' }, /at least 3 words/], [{ ...PLACE, x_pct: undefined }, /place on your map/], [{ ...PLACE, y_pct: 140 }, /place on your map/]];
  let allRefused = true;
  for (const [body, re] of bad) { const r = await call(A, 'POST', '/settlement/found', body); if (r.status !== 400 || !re.test(r.error)) allRefused = false; }
  note(allRefused && (await call(A, 'GET', '/points/me')).balance === 40, 'no name, a one-word reason, no place, or a place off the map are refused, and no points are taken');
  f = await call(A, 'POST', '/settlement/found', { ...PLACE, name: '  New   Ithaka ' });
  s = f.settlement;
  note(f.status === 200 && f.spent === 40 && s.level === 1 && s.current.key === 'settlement' && s.name === 'New Ithaka' && s.name_status === 'approved' && s.approved_name === 'New Ithaka' && s.name_rule.approval === false && s.x_pct === 41.5 && s.y_pct === 62.25 && s.balance === 0 && s.level_by === 'student',
    'A founds New Ithaka: level 1, placed, 40 points spent, and the name stands at once');
  note(s.next.key === 'town' && s.next.how === 'automatic' && s.next.price === null && stepsDone(s.next) === 'previous,map,trouble' && s.next.steps.length === 5, 'the next level is the town: 3 of its 5 steps are met');
  const again = await call(A, 'POST', '/settlement/found', PLACE);
  note(again.status === 409 && (await call(A, 'GET', '/points/me')).balance === 0, 'founding twice is refused and costs nothing more');
  const led = await call(T, 'GET', '/teacher/points/' + idA);
  note(led.balance === 0 && led.entries[0].kind === 'spend' && led.entries[0].amount === -40 && led.entries[0].category === 'settlement' && /New Ithaka/.test(led.entries[0].reason), 'the ledger has one spend of 40 for the settlement');

  console.log('== spending does not lower the grade');
  let d = await dash(), a = rowOf(d, idA);
  note(a.points === 40 && a.to_spend === 0 && a.settlement && a.settlement.level === 1 && a.settlement.name === 'New Ithaka' && /ten years/.test(a.settlement.reason) && a.settlement.named_minutes === 0 && !a.settlement.name_removed && d.names_need_approval === false && d.counts.names === 0 && d.waiting.length === 0 && !a.town.is_town && a.town.total === 5 && a.town.done === 3 && a.town.steps[0].label === 'Settlement founded' && a.town.steps[0].done,
    'the teacher sees 40 points earned (the grade), 0 left to spend, the settlement with its name and reason, nothing waiting, and 3 of 5 town steps');
  note(rowOf(d, idC).town.total === 5 && rowOf(d, idC).settlement === null && rowOf(d, idC).points === 0, 'a student with nothing has five town steps and no settlement');
  me = await call(A, 'GET', '/island/me');
  note(me.points === 0 && me.settlement_state.level === 1 && me.settlement_state.placed && !me.settlement_state.can_found && me.next_step.key !== 'settlement_found', 'the student sees 0 points left to spend and is no longer told to found it');

  console.log('== the name shows at once; the teacher can remove it');
  const viewAs = async t => call(t, 'GET', '/island/view/' + idA);
  let v = await viewAs(Bt);
  note(v.settlement && v.settlement.level === 1 && v.settlement.current.name === 'Settlement' && v.settlement.name === 'New Ithaka' && /ten years/.test(v.settlement.reason) && v.settlement.x_pct === 41.5 && v.settlement.name_status === undefined, 'a crewmate sees the settlement on the map with its name and reason straight away');
  let w = await call(Bt, 'GET', '/voyage/world');
  const inWorld = (world, id) => [...world.alliances.flatMap(al => al.members), ...(world.unassigned || [])].find(m => m.student_id === id);
  note(inWorld(w, idA).settlement.level === 1 && inWorld(w, idA).settlement.level_name === 'Settlement' && inWorld(w, idA).settlement.name === 'New Ithaka' && inWorld(w, idB).settlement === null, 'the world map shows A\'s settlement by name, and B has none');
  const tv = await viewAs(T);
  note(tv.settlement.name === 'New Ithaka' && tv.settlement.name_status === 'approved' && tv.settlement.next.key === 'town', 'the teacher, opening the island, sees the name and the steps to a town');
  const review = (id, b, t) => call(t || T, 'POST', `/teacher/settlement/${id}/review`, b);
  note((await review(idA, { action: 'return', note: 'no' }, A)).status === 403 && (await review(idC, { action: 'return', note: 'no' })).status === 404 && (await review(idA, { action: 'maybe' })).status === 400 && (await review(idA, { action: 'return' })).status === 400 && (await review(idA, { action: 'approve' })).already === true,
    'a student cannot remove a name; a student with no name is not found; removing needs a note');
  let r = await review(idA, { action: 'return', note: 'Choose a name from our readings.' });
  me = await call(A, 'GET', '/island/me'); v = await viewAs(Bt); w = await call(Bt, 'GET', '/voyage/world'); d = await dash();
  note(r.settlement.name_status === 'returned' && r.settlement.approved_name === null && me.settlement.teacher_note === 'Choose a name from our readings.' && me.next_step.key === 'settlement_rename' && me.settlement.level === 1 && me.points === 0,
    'the teacher removes the name with a note: the student is told to choose a new one and keeps the settlement and what was paid');
  note(v.settlement.level === 1 && v.settlement.name === null && v.settlement.reason === null && inWorld(w, idA).settlement.name === null && rowOf(d, idA).settlement.name === null && rowOf(d, idA).settlement.name_removed === true,
    'the removed name is gone for the crewmate, the world map and the dashboard, which shows that a new one is awaited');
  note((await review(idA, { action: 'return', note: 'Again.' })).status === 409 && (await review(idA, { action: 'approve' })).status === 409, 'a name already removed cannot be removed or approved again');
  let p = await call(A, 'PATCH', '/settlement', { name: 'new ithaka' });
  const p2 = await call(A, 'PATCH', '/settlement', { reason: 'A different reason for the same old name.' });
  note(p.status === 400 && /different name/.test(p.error) && p2.status === 400 && (await viewAs(Bt)).settlement.name === null, 'sending the removed name again, or only a new reason for it, is refused');
  note((await call(A, 'PATCH', '/settlement', { x_pct: 41.5, y_pct: 62.25 })).status === 200 && (await mine(A)).name_status === 'returned', 'the settlement can still be moved while a new name is awaited');
  p = await call(A, 'PATCH', '/settlement', { name: 'Olympia', reason: 'The gods of Olympus watch over my islanders.' });
  v = await viewAs(Bt); w = await call(Bt, 'GET', '/voyage/world');
  note(p.status === 200 && p.settlement.name === 'Olympia' && p.settlement.name_status === 'approved' && p.settlement.teacher_note === null && p.settlement.x_pct === 41.5 && p.settlement.balance === 0 && v.settlement.name === 'Olympia' && /Olympus/.test(v.settlement.reason) && inWorld(w, idA).settlement.name === 'Olympia',
    'the student chooses "Olympia": it shows at once, in the same place, at no charge');

  console.log('== moving and renaming later');
  p = await call(A, 'PATCH', '/settlement', { x_pct: 10, y_pct: 90 });
  note(p.settlement.x_pct === 10 && p.settlement.y_pct === 90 && p.settlement.name === 'Olympia' && (await viewAs(Bt)).settlement.x_pct === 10, 'moving it is immediate');
  note((await call(A, 'PATCH', '/settlement', { x_pct: 10 })).status === 400 && (await call(A, 'PATCH', '/settlement', { name: 'O' })).status === 400, 'half a position or a one-letter name is refused');
  p = await call(A, 'PATCH', '/settlement', { name: 'Delphi' });
  note(p.settlement.name === 'Delphi' && p.settlement.name_status === 'approved' && (await viewAs(Bt)).settlement.name === 'Delphi' && (await call(A, 'GET', '/points/me')).balance === 0, 'a rename shows at once and costs nothing');
  await call(A, 'PATCH', '/settlement', { name: 'Olympia' });

  console.log('== a town by hand');
  const grant = (id, b, t) => call(t || T, 'POST', `/teacher/settlement/${id}/grant`, b);
  note((await grant(idB, { level: 'town' }, A)).status === 403 && (await grant(999999, { level: 'town' })).status === 404 && (await grant(idB, { level: 'capital' })).status === 400 && (await grant(idB, { level: 'nowhere' })).status === 400,
    'only the teacher can grant; an unknown student or a level that is switched off is refused');
  let g = await grant(idB, { level: 'town' });
  d = await dash();
  note(g.status === 200 && g.settlement.level === 2 && g.settlement.level_by === 'teacher' && g.settlement.current.key === 'town' && g.settlement.next === null && rowOf(d, idB).town.is_town && rowOf(d, idB).town.by_hand && (await call(Bt, 'GET', '/points/me')).balance === 0,
    'B, who has done nothing, is given a town by hand: no cost, and the dashboard says "by hand"');
  let bme = await call(Bt, 'GET', '/island/me');
  note(bme.settlement.level === 2 && bme.settlement_state.placed === false && bme.settlement.name === '', 'B has a town with no name or place yet');
  note((await call(Bt, 'PATCH', '/settlement', { x_pct: 5, y_pct: 5 })).status === 400, 'the first time, B must give a name, a reason and a place together');
  p = await call(Bt, 'PATCH', '/settlement', { name: 'Thebes', reason: 'Cadmus founded Thebes after following a cow.', x_pct: 5, y_pct: 5 });
  note(p.status === 200 && p.settlement.name === 'Thebes' && p.settlement.name_status === 'approved' && p.settlement.level === 2, 'B names and places the town at no cost');
  note((await grant(idB, { level: 'town' })).already === true && (await grant(idA, { level: 'town', undo: true })).status === 409, 'granting twice changes nothing; there is nothing to take back from A, who was not given one by hand');
  g = await grant(idB, { level: 'town', undo: true });
  d = await dash();
  note(g.undone && g.settlement.level === 0 && g.settlement.name === '' && !rowOf(d, idB).town.is_town && d.counts.names === 0, 'taking it back returns B to where B was, and the name B chose goes with it');

  console.log('== the town comes by itself');
  await call(T, 'POST', '/teacher/quizzes/open', { class_period: 'Test', open: true, week: 1 });
  await call(T, 'POST', '/teacher/quizzes/open', { class_period: 'Test', open: true, week: 2 });
  await call(T, 'POST', '/teacher/quizzes/open', { class_period: 'Test', open: true, week: 3 });
  for (const q of ['hera', 'athena', 'prometheus', 'nine_muses', 'apollo_and_artemis', 'aphrodite', 'hermes']) await pass(A, q);
  const frame = (k, done) => call(T, 'POST', '/teacher/gods/frames', { frame_key: k, done, student_id: idA });
  for (const k of ['zeus', 'hera', 'athena', 'prometheus', 'aphrodite']) await frame(k, true);
  me = await call(A, 'GET', '/island/pulse');
  s = await mine(A);
  note(me.gods_won.length === 5 && me.settlement_state.level === 1 && stepsDone(s.next) === 'previous,map,trouble' && /9 of 11 reading quizzes passed \(has 8\)/.test(s.next.steps[3].label) && /6 gods won \(has 5\)/.test(s.next.steps[4].label),
    '8 quizzes and 5 gods: still a settlement, and the steps say how far along');
  await pass(A, 'poseidon');
  me = await call(A, 'GET', '/island/pulse');
  note(me.settlement_state.level === 1 && stepsDone((await mine(A)).next) === 'previous,map,trouble,quizzes', '9 quizzes but 5 gods: not yet');
  await frame('hermes', true);
  // The teacher's dashboard grants a town that is due, even if the student has not opened their island since
  d = await dash(); a = rowOf(d, idA);
  note(a.town.is_town && !a.town.by_hand && a.settlement.level === 2 && a.settlement.level_name === 'Town' && a.gods_won === 6 && a.quiz_passed === 9, 'with the sixth god the dashboard shows a town, granted by itself');
  me = await call(A, 'GET', '/island/me'); s = me.settlement;
  note(s.level === 2 && s.current.key === 'town' && s.level_by === 'auto' && s.name === 'Olympia' && s.next === null && me.points === 80 && a.points === 120 && a.to_spend === 80 && me.settlement_state.level === 2, 'A has the Town of Olympia; it cost nothing (120 points earned, 80 left to spend)');
  v = await viewAs(Bt); w = await call(Bt, 'GET', '/voyage/world');
  note(v.settlement.level === 2 && v.settlement.current.name === 'Town' && inWorld(w, idA).settlement.level === 2 && inWorld(w, idA).settlement.icon === '🏘️', 'the crewmate and the world map show a town');
  // The same grant on the student's own check for news
  await call(C, 'POST', '/student/upload-map', { map_image: 'data:image/png;base64,' + mapPng });
  note((await call(C, 'GET', '/island/pulse')).settlement_state.level === 0, 'C, with only a map, has nothing yet');
  note((await grant(idA, { level: 'town', undo: true })).status === 409, 'a town a student earned cannot be taken back');

  console.log('== a town is kept');
  await frame('hermes', false);
  me = await call(A, 'GET', '/island/pulse');
  d = await dash();
  note(me.gods_won.length === 5 && me.settlement_state.level === 2 && rowOf(d, idA).town.is_town && rowOf(d, idA).gods_won === 5, 'when a god goes dim again the town stays');

  console.log('== other periods, the reset, and speed');
  const xs = await mine(X);
  note(xs.level === 0 && xs.next.key === 'settlement' && !rowOf(await call(T, 'GET', '/teacher/dashboard'), idX).town.is_town, 'a student in another period has their own, separate settlement to earn');
  const began = Date.now(); for (let i = 0; i < 20; i++) await call(A, "GET", "/island/pulse"); const ms = (Date.now() - began) / 20;
  note(ms < 60, `the island's check for news still answers in about ${Math.round(ms)} ms`);
  const rs = await call(T, 'POST', '/teacher/island/reset-test', { confirm_period: 'Test' });
  s = await mine(A);
  note(rs.reset && rs.cleared.island_settlements >= 2 && s.level === 0 && s.name === '' && (await viewAs(Bt)).settlement === null, 'the Test Period reset removes the settlements');

  console.log(`\nPROBLEMS (${problems.length})`); problems.forEach(x => console.log('  - ' + x));
  process.exit(problems.length ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(1); });
