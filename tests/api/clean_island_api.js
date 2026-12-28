// The clean island page as students get it (content/island_page.json): older features hidden everywhere the
// student looks, the Next line, this week's list, and the four rules fixed with it (December 27, 2026):
// a score of 0 does not finish a myth, Apollo and Artemis count once, grading never locks a draft,
// and the Next line names the work.
const ENV = require('../lib/env');
const { loadQuizContent } = require(ENV.REPO + '/routes/quizzes');
const { nextStep } = require(ENV.REPO + '/lib/next_step');
const { weekList, currentWeek } = require(ENV.REPO + '/lib/week_list');
const { groupMyths } = require(ENV.REPO + '/lib/god_rules');
const { readPage } = require(ENV.REPO + '/lib/island_page');
const { CHOICE } = require('../lib/place-sample');
let bad = 0; const check = (ok, m) => { if (!ok) bad++; console.log((ok ? '✓ ' : '✗ ') + m); };
const call = async (t, m, p, b) => { const r = await fetch(ENV.API + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, body: b ? JSON.stringify(b) : undefined }); return { status: r.status, ...(await r.json().catch(() => ({}))) }; };
const login = async (k, e) => (await call(null, 'POST', `/auth/${k}/login`, { email: e, password: ENV.PASSWORD })).token;
const key = {}; loadQuizContent(ENV.REPO + '/content/quizzes.json').quizzes.forEach(q => q.questions.forEach(x => { key[x.id] = x; }));
const pass = async (tok, k) => { const s = await call(tok, 'POST', `/quizzes/${k}/start`); const answers = {}; s.attempt.questions.forEach(q => { answers[q.id] = key[q.id].correct_idx.slice(); });
  return call(tok, 'POST', `/quizzes/attempts/${s.attempt.attempt_id}/submit`, { answers }); };
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const HIDDEN = /crew|settlement|town|relic|inkblot|origin myth|one more thing|walk|terrain/i;

(async () => {
  // ── The setting
  check(readPage(null).layout === 'clean' && Object.values(readPage(null).show).every(v => v === false), 'a missing or damaged setting gives the clean page with everything older hidden');
  check(readPage({ layout: 'clean', show: { settlement: true } }).show.settlement && !readPage({ show: { settlement: 'yes' } }).show.settlement, 'one feature can be brought back with true, and only with true');

  const T = await login('teacher', 'teacher@test.local'), A = await login('student', 'stuA@test.local'), X = await login('student', 'stuX@test.local');
  await call(T, 'POST', '/teacher/island/reset-test', { confirm_period: 'Test' });
  await call(T, 'POST', '/teacher/home', { class_period: 'Test', island_home: true });
  const me = () => call(A, 'GET', '/island/me'), lines = [];
  const next = async () => { const n = (await call(A, 'GET', '/island/pulse')).next_step; lines.push(n.text); return n; };
  const credit = (kind, item, score) => call(T, 'POST', '/teacher/credits/apply', { class_period: 'Test', kind, item_key: item, out_of: 12, rows: [{ email: 'stuA@test.local', score }] });

  // ── Hidden for the student
  let r = await me(); const idA = r.student.student_id;
  check(r.page.layout === 'clean' && r.crew === null && r.settlement === null && r.settlement_state === null && r.relics === null && r.quests.length === 0, 'crews, the settlement, the relic shelf and the older pieces are not sent to the page');
  check(r.side_quests.length === 10 && r.side_quests.every(q => !q.unlocked && !q.directions && /open these directions/.test(q.lock_reason)), 'the ten side quests are there to read, each waiting on its quiz');
  check(!(r.gods.gods.find(g => g.key === 'apollo').ways.some(w => /Inkblot|piece/.test(w.text))) && r.gods.gods.every(g => g.ways.length >= 2 && !g.ways.some(w => /piece your teacher|another piece/.test(w.text))), 'the gods row does not send anyone to an older piece, and every god still has its two ways');
  const DB = await call(T, 'GET', '/teacher/gods?period=Test'); check(DB.status === 200, 'the teacher\'s Gods tab still loads');
  let started = null; for (let id = 1; id <= 30; id++) { const p = await call(A, 'POST', '/island/pins', { quest_id: id }); if (p.pin) started = p; }
  check(started === null, 'no older piece can be started, even by asking the server directly');
  check((await call(A, 'POST', '/island/pins', { feature_type: 'river' })).pin.pin_type === 'river', 'naming a river still works');
  const w0 = await call(A, 'GET', '/voyage/world'); check(w0.status === 200 && w0.alliances.flatMap(a => a.members).every(m => !m.settlement), 'the world map shows no settlements');

  // ── The opening: map, trouble
  if (!r.map_image) check((await next()).key === 'upload_map' && r.week.opening.map(o => o.key).join() === 'map,trouble', 'first the map');
  await call(A, 'POST', '/student/upload-map', { map_image: PNG });
  check((await next()).key === 'trouble_write', 'then the founding trouble, with no stop at a crew');
  await call(A, 'PUT', '/island/trouble', { body: 'The hearth fire has gone out and nobody on the island will say who let it die.' });
  await call(A, 'POST', '/island/trouble/submit');
  check(/founding trouble is with your teacher/.test((await next()).text), 'while the trouble waits, the line says so');

  // ── Round 1
  await call(T, 'POST', '/teacher/quizzes/open', { class_period: 'Test', open: true, week: 1 });
  let n = await next(); r = await me();
  check(n.key === 'quiz_choose' && /Choose two of this week's myths/.test(n.text), 'with the quizzes open: ' + n.text);
  check(r.week.round.need === 2 && r.week.round.myths.map(m => m.key).join() === 'zeus,hera,athena,prometheus' && r.week.opening.map(o => o.key).join() === 'trouble', 'the list has this week\'s four myths, and only the opening job still waiting');
  check((await call(A, 'PUT', '/places/mine/1', { data: { place_name: 'Too soon' } })).status === 403, 'Place 1 cannot be drafted before two quizzes are passed');
  await pass(A, 'zeus'); check(/Choose one more/.test((await next()).text), 'after one quiz: one more');
  await pass(A, 'hera'); n = await next();
  check(n.key === 'work_turn_in' && /Zeus and Hera/.test(n.text) && /Start Place 1/.test(n.text), 'after two: ' + n.text);

  // ── Drafting is open while scores are pending; sending is not
  const data = CHOICE, playBoth = async () => { await call(A, 'POST', '/places/mine/1/play', { choice: 'a' }); return call(A, 'POST', '/places/mine/1/play', { choice: 'b' }); };
  let s = await call(A, 'PUT', '/places/mine/1', { data });
  check(s.status === 200 && s.item.left === 0 && s.item.can_send === false, 'with both quizzes passed and scores pending, a draft saves');
  check((await playBoth()).item.built === true, 'the author can play both actions, and the place is built');
  s = await call(A, 'POST', '/places/mine/1/submit'); check(s.status === 403 && /two|2 myths/.test(s.error), 'sending waits for the myths: ' + s.error);

  // ── A score of 0
  const pv = await call(T, 'POST', '/teacher/credits/preview', { class_period: 'Test', kind: 'frame', item_key: 'zeus', out_of: 12, rows: [{ email: 'stuA@test.local', score: 0 }] });
  check(/does not finish the myth/.test(pv.lines[0].note), 'the preview says a 0 does not finish the myth');
  await credit('frame', 'zeus', 0); await credit('side_quest', 'hera', 0); r = await me();
  check(r.week.round.done === 0 && !r.gods_won.length, 'a score of 0 finishes nothing, for a Comprehension Connection or a side quest');
  await credit('frame', 'zeus', 9); await credit('side_quest', 'hera', 10); r = await me();
  check(r.week.round.done === 2 && r.week.round.finished && r.gods_won.join() === 'zeus,hera', 'real scores finish both myths');
  check(r.gods_new.join() === 'zeus,hera' && (await call(A, 'POST', '/gods/shown', { god: 'ares' })).status === 400 && (await call(T, 'POST', '/gods/shown', { god: 'zeus' })).status === 403, 'both celebrations are waiting; a god not won cannot be marked');
  check((await call(A, 'POST', '/gods/shown', { god: 'zeus' })).gods_new.join() === 'hera' && (await call(A, 'GET', '/island/pulse')).gods_new.join() === 'hera', 'one played, one left');
  check((await next()).key === 'step_build', 'then the line leads to sending Place 1: ' + lines[lines.length - 1]);

  // ── A grading change never locks the draft
  await credit('frame', 'zeus', 0); r = await me();
  check(r.week.round.done === 1, 'a score corrected to 0 takes the myth back');
  s = await call(A, 'PUT', '/places/mine/1', { data: { ...data, a_result: data.a_result + ' The loom creaks.' } });
  check(s.status === 200, 'and the draft still saves');
  await credit('frame', 'zeus', 9); await playBoth();
  check((await call(A, 'POST', '/places/mine/1/submit')).item.status === 'submitted', 'with two myths finished it can be sent');
  check(/Place 1 is built and with your teacher/.test((await next()).text), 'the line says it is with the teacher');
  await credit('frame', 'zeus', 0);
  const st = (await call(T, 'GET', '/teacher/places?period=Test')).places[0];
  await call(T, 'POST', `/teacher/places/${st.place_id}/review`, { action: 'return', note: 'Say more about the door.' });
  check((await next()).key === 'step_revise', 'a returned place leads the line');
  s = await call(A, 'POST', '/places/mine/1/submit'); check(s.status === 200 && s.item.status === 'submitted', 'a place sent once can be sent again even if a score was taken back');
  await credit('frame', 'zeus', 9);

  // ── A mini game needs no crewmate while crews are hidden (Student A has one)
  const types = (await call(A, 'GET', '/steps/mine?map=1')).types; check(types.game && types.game.playtest === false && (await call(A, 'GET', '/steps/playtests')).playtests.length === 0, 'no kind of puzzle asks for a crew play-test');

  // ── Round 2: Apollo and Artemis count once
  await call(T, 'POST', '/teacher/quizzes/open', { class_period: 'Test', open: true, week: 2 });
  r = await me(); check(r.week.round.week === 2 && r.week.round.myths.map(m => m.key + (m.counts ? '' : '*')).join() === 'nine_muses*,apollo_and_artemis,aphrodite,hermes', 'week 2 lists the Nine Muses as a reading check and Apollo and Artemis as one myth');
  await pass(A, 'nine_muses'); await pass(A, 'apollo_and_artemis'); await credit('frame', 'apollo_and_artemis', 12); r = await me();
  check(r.week.round.done === 1 && !r.week.round.finished && r.gods_won.includes('apollo') && r.gods_won.includes('artemis'), 'Apollo and Artemis light two gods and count as one myth');
  check(/Choose one more/.test((await next()).text), 'and the line asks for one more');
  await pass(A, 'hermes'); await credit('frame', 'hermes', 8); check((await me()).week.round.finished, 'a second myth finishes the round');
  const now = (await call(T, 'GET', '/teacher/places?period=Test')).places[0];
  check((await call(T, 'POST', `/teacher/places/${st.place_id}/review`, { action: 'approve', version: now.version })).status === 'approved', 'and the place can be approved');
  await call(T, 'POST', '/teacher/island/reset-test', { confirm_period: 'Test' });

  // ── A real class period, where places are not switched on yet
  await call(T, 'POST', '/teacher/quizzes/open', { class_period: '1st', open: true, week: 1 });
  r = await call(X, 'GET', '/island/me'); check(r.status === 200 && r.week.round.need === 2 && r.week.place === null, 'a real period gets the list without Place 1');
  await call(T, 'POST', '/teacher/quizzes/open', { class_period: '1st', open: false, week: 1 });

  // ── The line in every state, as pure functions
  const states = [], P = { unlocked: true, can_draft: true, can_send: true, need: 2, done: 2, unfinished: [], left: 3, tested: false, has_live: false }, R = { need: 2, done: 2, finished: true, quizzes_passed: 2, can_take: 0, must_wait: 0, unscored: [] };
  [null, R, { ...R, finished: false, quizzes_passed: 1, can_take: 2 }, { ...R, finished: false, quizzes_passed: 1, must_wait: 1 }, { ...R, finished: false, done: 0, unscored: ['Zeus'] }].forEach(round =>
    [null, P, { ...P, unlocked: false, can_draft: false, can_send: false, done: 0, unfinished: ['Zeus', 'Hera'] }, ...['draft', 'submitted', 'approved', 'returned', 'playtest'].map(x => ({ ...P, status: x })), { ...P, status: 'draft', can_send: false, unlocked: false },
      ...['draft', 'submitted', 'approved', 'returned'].flatMap(x => [{ ...P, kind: 'choice', status: x, changed: false, unsent: false }, { ...P, kind: 'choice', status: x, has_live: true, left: 0, changed: x === 'draft', unsent: x === 'approved' }]), { ...P, kind: 'choice' }].forEach(step =>
      ['none', 'draft', 'submitted', 'returned', 'approved'].forEach(t => states.push(nextStep({ clean: true, has_map: true, trouble: { status: t, has_approved: t === 'approved' }, quiz: { ready_count: 2, ready_title: 'Zeus' }, round, step })))));
  check(states.every(x => x && x.key && x.text && !/undefined|null/.test(x.text)) && !states.concat(lines.map(text => ({ text }))).some(x => HIDDEN.test(x.text)), `in ${states.length} combinations the line never names a crew, the settlement, a relic or an older piece`);
  check(currentWeek([{ open: true, week: 1 }, { open: true, week: 2 }, { open: false, week: 3 }, { open: true, week: null, extra: true }]) === 2 && currentWeek([]) === null, 'the week on show is the latest one the teacher has opened');
  check(groupMyths([{ key: 'apollo', quiz: 'aa' }, { key: 'artemis', quiz: 'aa' }, { key: 'zeus', quiz: 'zeus' }]).map(m => m.gods.length).join() === '2,1', 'gods who share a reading are one myth');
  check(weekList({ has_map: true, trouble: { status: 'approved', has_approved: true }, week: null, quizzes: [], myths: [], need: 2, step: null, places: 5 }).opening.every(o => o.done), 'before any reading the finished opening jobs stay on the list, ticked');

  console.log(bad ? `${bad} failed` : 'all good');
  process.exit(bad ? 1 : 0);
})().catch(e => { console.log('CRASH', e); process.exit(1); });
