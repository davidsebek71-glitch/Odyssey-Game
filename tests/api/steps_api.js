// Island steps, API test: a student's own step of their island, saved in the game (routes/steps.js).
//   Open to Test Period only; unlocked by winning two of week 1's four gods; saved as a working draft;
//   made the live version only when its author opens their own lock; sent to the teacher; approved or
//   returned; and never un-approved by a later edit.
const ENV = require('../lib/env');
const fs = require('fs');
const R = require(ENV.REPO + '/public/js/step_rules');
const { loadQuizContent } = require(ENV.REPO + '/routes/quizzes');
const { nextStep } = require(ENV.REPO + '/lib/next_step');
const B = ENV.API;
const call = async (t, m, p, b) => { const r = await fetch(B + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, body: b ? JSON.stringify(b) : undefined });
  let j = {}; try { j = await r.json(); } catch {} return { status: r.status, ...j }; };
const login = async (k, e) => (await call(null, 'POST', `/auth/${k}/login`, { email: e, password: ENV.PASSWORD })).token;
const problems = []; const note = (ok, msg) => { console.log((ok ? '  ✓ ' : '  ✗ ') + msg); if (!ok) problems.push(msg); };
const quizContent = loadQuizContent(ENV.REPO + '/content/quizzes.json');
const key = {}; quizContent.quizzes.forEach(q => q.questions.forEach(x => { key[x.id] = x; }));
const pass = async (tok, quizKey) => { const s = await call(tok, 'POST', `/quizzes/${quizKey}/start`); if (!s.attempt) return s;
  const answers = {}; s.attempt.questions.forEach(q => { answers[q.id] = key[q.id].correct_idx.slice(); });
  return call(tok, 'POST', `/quizzes/attempts/${s.attempt.attempt_id}/submit`, { answers }); };

(async () => {
  const file = JSON.parse(fs.readFileSync(ENV.REPO + '/content/step_templates.json', 'utf8')), t = file.week1, ex = t.example;
  const T = await login('teacher', 'teacher@test.local'), A = await login('student', 'stuA@test.local'), X = await login('student', 'stuX@test.local');
  await call(T, 'POST', '/teacher/island/reset-test', { confirm_period: 'Test' });
  const idA = (await call(A, 'GET', '/island/me')).student.student_id;
  const good = R.tidy(Object.assign({ x: 30, y: 40, type: 'lock' }, ex));

  console.log('== the rules both sides share');
  note(R.kindOf({ type: 'lock' }) === 'lock' && R.kindOf({ type: 'lock', lock_style: 'wheels' }) === 'order' && R.kindOf({}) === '', 'a lock with wheels is played as things in order');
  note(R.solves(good, 'Flock') && R.solves(good, 'the flock!') && !R.solves(good, 'sheep') && !R.solves(good, ['flock']) && !R.solves({ type: 'lock', answer: '' }, ''), 'a typed answer opens a lock; capitals and "the" do not matter; an empty answer opens nothing');
  const wheels = { type: 'lock', lock_style: 'wheels', items: ['beaver', 'duck', 'turtle'] };
  note(R.solves(wheels, ['Beaver', 'duck', 'turtle']) && !R.solves(wheels, ['duck', 'beaver', 'turtle']) && !R.solves(wheels, 'beaver'), 'wheels open only with the three things in order');
  const stones = { type: 'stones', target: 100, stones: [38, -12, 45, -7, 23, 13] }, offered = R.stair(100, stones.stones, 12), other = offered.filter(n => stones.stones.indexOf(n) === -1);
  note(R.solves(stones, stones.stones, 12) && !R.solves(stones, [38, -12, 45, -7, 23, 12], 12) && !R.solves(stones, [100, 0, 0, 0, 0, 0], 12) && !R.solves(stones, stones.stones.slice(0, 5).concat(other[0]), 12), 'stones open only with stones from the stair that reach the number');
  const messy = R.tidy({ type: 'lock', place_name: 'x'.repeat(500), x: 250, y: 'no', tested: true, evil: '<script>', story: 5, decoys: ['a'], stones: [1, 'two', 3.5, 4], image: 'javascript:alert(1)', pics: { beaver: '🦫' }, riddle_lines: [{ f: 'has', a: 'a mouth', b: 'voice', extra: 1 }] });
  note(messy.place_name.length === 80 && messy.x === null && messy.y === null && !('tested' in messy) && !('evil' in messy) && messy.story === '' && messy.decoys.length === 3 && messy.stones.join() === '1,4' && messy.image === '' && messy.pics.beaver === '🦫' && Object.keys(messy.riddle_lines[0]).join() === 'f,a,b',
    'a step is stored with only the form\'s own fields, each of the right type and length; "tested" is never taken from the browser');
  note(JSON.stringify(R.tidy(good)) === JSON.stringify(good) && R.check(Object.assign({}, good, { tested: true }), t, ['lock', 'riddle']).every(c => c.ok), 'tidying a tidy step changes nothing, and the worked example is a complete step');

  console.log('== the Next line (lib/next_step.js)');
  const base = { has_map: true, quests: [{ title: 'The Crew Shield', tier: 'optional', unlocked: true, pin_status: 'draft' }] };
  const nx = step => nextStep(Object.assign({}, base, { step }));
  note(nextStep(base).key === 'finish_draft' && nx(null).key === 'finish_draft', 'with steps not in play the Next line is as it was');
  note(nx({ unlocked: false, need: 2, done: 0 }).key === 'step_unlock' && /Finish 2 of this week's myths/.test(nx({ unlocked: false, need: 2, done: 0 }).text) && /Finish 1 more of this week's myths/.test(nx({ unlocked: false, need: 2, done: 1 }).text), 'while the step is locked the Next line points at the myths, ahead of an unfinished side quest');
  note(nx({ unlocked: true, status: null }).key === 'step_start' && /3 things left/.test(nx({ unlocked: true, status: 'draft', left: 3 }).text) && /solve your own puzzle/.test(nx({ unlocked: true, status: 'draft', left: 0 }).text) && /send it to your teacher/.test(nx({ unlocked: true, status: 'draft', left: 0, tested: true }).text), 'unlocked, it points at the place: start it, keep building, solve it, send it');
  note(nx({ unlocked: true, status: 'returned' }).key === 'step_revise' && nx({ unlocked: true, status: 'submitted' }).key === 'finish_draft' && nx({ unlocked: true, status: 'approved' }).key === 'finish_draft', 'a returned place comes first; once it is with the teacher or approved the Next line moves on');
  note(nextStep(Object.assign({}, base, { quiz: { ready_count: 1, ready_title: 'Zeus' }, step: { unlocked: false, need: 2, done: 0 } })).key === 'quiz_ready', 'an open quiz still comes first, since it is the way to finish a myth');

  console.log('== who may build a step');
  note(file.students === 'test' && t.unlock.need === 2 && t.unlock.gods.join() === 'zeus,hera,athena,prometheus' && t.story.min_words === 175, 'the file: Test Period only; two of week 1\'s four gods unlock the step');
  let r = await call(X, 'GET', '/steps/mine');
  note(r.status === 200 && r.open === false && (await call(X, 'PUT', '/steps/mine/1', { data: good })).status === 403, 'a student in a real class period is told it is not open, and cannot save');
  note((await call(T, 'GET', '/steps/mine')).status === 403 && (await call(null, 'GET', '/steps/mine')).status === 401 && (await call(A, 'GET', '/teacher/steps?period=Test')).status === 403 && (await call(A, 'POST', '/teacher/steps/1/review', { action: 'approve' })).status === 403, 'students only on one side, the teacher only on the other, and nobody without signing in');
  r = await call(A, 'GET', '/steps/mine');
  note(r.open && r.week === 1 && r.unlock.need === 2 && r.unlock.done === 0 && !r.unlock.unlocked && r.unlock.gods.map(g => g.name).join() === 'Zeus,Hera,Athena,Prometheus' && r.unlock.gods.every(g => !g.quiz && !g.other) && r.step === null && !('template' in r), 'a Test Period student sees it locked: two myths needed, none finished; the short answer carries no template or map');
  r = await call(A, 'PUT', '/steps/mine/1', { data: good });
  note(r.status === 403 && /Pass the quizzes for two/.test(r.error), 'a locked step cannot be saved');

  console.log('== finishing two myths unlocks it');
  await call(T, 'POST', '/teacher/quizzes/open', { class_period: 'Test', open: true, week: 1 });
  await pass(A, 'zeus'); await call(T, 'POST', '/teacher/gods/frames', { frame_key: 'zeus', done: true, student_id: idA });
  r = await call(A, 'GET', '/steps/mine');
  note(r.unlock.done === 1 && !r.unlock.unlocked && r.unlock.gods.find(g => g.key === 'zeus').won, 'one myth finished (its quiz and its Comprehension Connection) is not enough');
  await pass(A, 'athena');
  r = await call(A, 'GET', '/steps/mine');
  note(r.unlock.done === 1 && r.unlock.gods.find(g => g.key === 'athena').quiz && !r.unlock.gods.find(g => g.key === 'athena').other && r.unlock.gods.find(g => g.key === 'zeus').other, 'a quiz alone does not finish a myth, and each myth reports its quiz and its one more thing separately');
  r = (await call(A, 'GET', '/island/me')).next_step;
  note(['upload_map', 'crew_join', 'crew_invited', 'trouble_write', 'step_unlock'].includes(r.key) && (await call(X, 'GET', '/island/me')).next_step.key !== 'step_unlock', 'the island\'s Next line is fed the step for Test Period (after the map, crew and founding trouble) and never for a real period');
  await call(T, 'POST', '/teacher/gods/frames', { frame_key: 'athena', done: true, student_id: idA });
  r = await call(A, 'GET', '/steps/mine?map=1');
  note(r.unlock.unlocked && r.unlock.done === 2 && r.allowed.join() === 'lock,riddle,word,game' && file.test_period_week === 3 && r.template.key === 'week1_lock' && r.types.riddle.workshop && r.hint.cost === 2 && 'map_image' in r && r.step === null, 'two myths finished unlocks it; the full answer carries the template, the kinds on offer (Test Period is put ahead to week 3 to try them), the hint and the map');

  console.log('== saving the working draft');
  note((await call(A, 'PUT', '/steps/mine/1', {})).status === 400 && (await call(A, 'PUT', '/steps/mine/1', { data: [1] })).status === 400 && (await call(A, 'PUT', '/steps/mine/9', { data: good })).status === 404 && (await call(A, 'POST', '/steps/mine/1/solve', { attempt: 'flock' })).status === 404, 'nothing to save, a week with no step, and a try before anything is saved are refused');
  r = await call(A, 'PUT', '/steps/mine/1', { data: { place_name: 'The Ash Shelf', tested: true, junk: 1 } });
  note(r.status === 200 && r.step.status === 'draft' && r.step.data.place_name === 'The Ash Shelf' && !('junk' in r.step.data) && r.step.tested === false && r.step.has_live === false && r.step.left >= 8, 'a first save makes a draft, tidied, not tested whatever the browser says, with most of the list still left');
  r = await call(A, 'POST', '/steps/mine/1/solve', { attempt: 'flock' });
  note(r.status === 400 && /Finish the list first/.test(r.error), 'an unfinished step cannot be opened');
  note((await call(A, 'POST', '/steps/mine/1/submit')).status === 400, 'and cannot be sent');
  r = await call(A, 'PUT', '/steps/mine/1', { data: good });
  note(r.step.left === 0 && !r.step.tested && r.step.status === 'draft', 'the finished draft has nothing left but the author\'s own try');
  note((await call(A, 'PUT', '/steps/mine/1', { data: Object.assign({}, good, { image: 'data:image/jpeg;base64,' + 'A'.repeat(800000) }) })).status === 413 && (await call(A, 'GET', '/steps/mine')).step.left === 0, 'a step too large to store is refused and the saved draft is untouched');

  console.log('== the author opens their own lock');
  r = await call(A, 'POST', '/steps/mine/1/solve', { attempt: 'sheep' });
  note(r.status === 200 && r.ok === false && !(await call(A, 'GET', '/steps/mine')).step.has_live, 'a wrong try opens nothing');
  r = await call(A, 'POST', '/steps/mine/1/solve', { attempt: 'The flock' });
  note(r.ok === true && r.step.tested && r.step.has_live && !r.step.changed && r.step.status === 'draft', 'the right answer makes this version the live one; it is still a draft until sent');
  note((await call(T, 'GET', '/teacher/dashboard')).counts.steps === 0, 'nothing waits on the teacher before it is sent');
  r = await call(A, 'POST', '/steps/mine/1/submit');
  note(r.step.status === 'submitted' && (await call(A, 'POST', '/steps/mine/1/submit')).step.status === 'submitted', 'sending it puts it with the teacher; sending twice changes nothing');

  console.log('== the teacher');
  let d = await call(T, 'GET', '/teacher/dashboard');
  const w = d.waiting.find(x => x.kind === 'step');
  note(d.counts.steps === 1 && w && w.student_id === idA && w.title === 'The Ash Shelf' && w.week === 1 && w.step_kind === 'lock' && /Answer: flock/.test(w.text) && /Hint: /.test(w.text) && /Carried forward: /.test(w.text) && /You climb the goat track/.test(w.text), 'the dashboard lists it under Waiting on you, with the story part, the answer, the hint and what is carried forward');
  r = await call(T, 'GET', '/teacher/steps?period=Test');
  note(r.steps.length === 1 && r.steps[0].status === 'submitted' && r.steps[0].student_name === 'Student A' && (await call(T, 'GET', '/teacher/steps')).status === 400 && (await call(T, 'GET', '/teacher/steps?period=1st')).steps.length === 0, 'the teacher can list a period\'s steps; a period is required');
  const sid = w.id;
  note((await call(T, 'POST', `/teacher/steps/${sid}/review`, { action: 'maybe' })).status === 400 && (await call(T, 'POST', `/teacher/steps/${sid}/review`, { action: 'return' })).status === 400 && (await call(T, 'POST', '/teacher/steps/99999/review', { action: 'approve' })).status === 404, 'a review needs approve or return, a note when returning, and a real step');
  r = await call(T, 'POST', `/teacher/steps/${sid}/review`, { action: 'return', note: 'Say who left the words on the table.' });
  note(r.status === 'returned' && (await call(T, 'GET', '/teacher/dashboard')).counts.steps === 0, 'returned with a note, it leaves the teacher\'s list');
  r = await call(A, 'GET', '/steps/mine');
  note(r.step.status === 'returned' && r.step.note === 'Say who left the words on the table.' && r.step.tested, 'the student sees the note');
  note((await call(T, 'POST', `/teacher/steps/${sid}/review`, { action: 'approve' })).status === 409, 'a step that is not waiting cannot be reviewed');
  const fixed = Object.assign({}, good, { story: good.story + ' The shepherd signed it with a mark like a crook.' });
  r = await call(A, 'PUT', '/steps/mine/1', { data: fixed });
  note(r.step.status === 'returned' && !r.step.tested && r.step.changed && r.step.has_live, 'changing it leaves the earlier version standing until the author opens the lock again');
  await call(A, 'POST', '/steps/mine/1/solve', { attempt: 'flock' });
  r = await call(A, 'POST', '/steps/mine/1/submit');
  note(r.step.status === 'submitted' && r.step.note === '' && /signed it with a mark/.test((await call(T, 'GET', '/teacher/dashboard')).waiting.find(x => x.kind === 'step').text), 'opened and sent again, the teacher gets the new version');
  r = await call(T, 'POST', `/teacher/steps/${sid}/review`, { action: 'approve' });
  note(r.status === 'approved' && (await call(A, 'GET', '/steps/mine')).step.status === 'approved', 'approved');

  console.log('== editing after approval: it stays approved [David, December 20]');
  const later = Object.assign({}, fixed, { hint_text: 'Read the scratched words again, near the end.', carry_name: 'The Burned Stalk' });
  r = await call(A, 'PUT', '/steps/mine/1', { data: later });
  note(r.step.status === 'approved' && r.step.changed && !r.step.tested, 'a change to the hint and to what is carried forward is saved, and the step is still approved');
  r = await call(T, 'GET', '/teacher/steps?period=Test');
  note(r.steps[0].status === 'approved' && r.steps[0].changed && !/The Burned Stalk/.test(r.steps[0].text) && (await call(T, 'GET', '/teacher/dashboard')).counts.steps === 0, 'until the author opens the lock again the earlier version stands, and nothing goes back to the teacher');
  r = await call(A, 'POST', '/steps/mine/1/solve', { attempt: 'flock' });
  note(r.ok && r.step.status === 'approved' && r.step.tested && !r.step.changed && /The Burned Stalk/.test((await call(T, 'GET', '/teacher/steps?period=Test')).steps[0].text) && (await call(T, 'GET', '/teacher/dashboard')).counts.steps === 0, 'once opened again the new version stands, still approved, with no second review');
  r = await call(A, 'PUT', '/steps/mine/1', { data: Object.assign({}, later, { type: 'riddle', question: '', answer: '' }) });
  note(r.step.status === 'approved' && r.step.left > 0 && r.step.changed, 'even the puzzle itself can be changed later; the approved version stands while the new one is unfinished');
  await call(A, 'PUT', '/steps/mine/1', { data: later });
  note((await call(A, 'GET', '/steps/mine')).step.tested, 'putting it back exactly as it was needs no new try');

  console.log('== a lock with wheels, saved and opened');
  const wl = Object.assign({}, later, { lock_style: 'wheels', question: 'Set the three wheels to the animals, in the order they came.', answer: '', items: ['beaver', 'duck', 'turtle'], decoys: ['heron', 'otter', 'frog'],
    story: later.story + ' First a beaver came to the water, then a duck, and last a turtle. A heron, an otter and a frog only watched.' });
  await call(A, 'PUT', '/steps/mine/1', { data: wl });
  note((await call(A, 'POST', '/steps/mine/1/solve', { attempt: ['duck', 'beaver', 'turtle'] })).ok === false && (await call(A, 'POST', '/steps/mine/1/solve', { attempt: ['beaver', 'duck', 'turtle'] })).ok === true, 'the server opens a wheel lock only with the right order');

  console.log('== a mini game: survived by its author, play-tested by a crewmate, then the teacher');
  const Bt = await login('student', 'stuB@test.local'), Ct = await login('student', 'stuC@test.local'), idB = (await call(Bt, 'GET', '/island/me')).student.student_id;
  const crewOf = async (tok, id, name) => { await call(T, 'POST', '/teacher/crews/move', { student_id: id, new_crew_name: name }); return ((await call(T, 'GET', '/teacher/crews?period=Test')).crews || []).find(c => (c.name || c.crew_name) === name); };
  await call(T, 'POST', '/teacher/crews/move', { student_id: idB, crew_id: null });
  for (const k of ['zeus', 'hera']) { await pass(Bt, k); await call(T, 'POST', '/teacher/gods/frames', { frame_key: k, done: true, student_id: idB }); }
  const MG = require(ENV.REPO + '/public/js/minigame.js'), games = JSON.parse(fs.readFileSync(ENV.REPO + '/content/game_templates.json', 'utf8')).templates;
  const game = R.cleanGame(Object.assign({}, JSON.parse(JSON.stringify(games.find(g => g.key === 'two_doors'))), { template: 'two_doors' })); game.things[0].name = 'Old shepherd';
  const CLUE = 'The old guide by the wall told every traveller the same thing: only the plain door leads out alive.';
  const gstep = Object.assign({}, good, { type: 'game', question: CLUE, answer: '', game, story: good.story + ' ' + CLUE, hint_text: 'Read again what the old guide told every traveller.' });
  r = await call(Bt, 'PUT', '/steps/mine/1', { data: gstep });
  note(r.status === 200 && r.step.left === 0 && r.step.data.game.things[0].name === 'Old shepherd' && r.step.data.game.template === 'two_doors', 'a mini game step is saved with its game');
  const cheat = JSON.parse(JSON.stringify(gstep)); cheat.game.rules[1].then.do = 'survive';
  r = await call(Bt, 'PUT', '/steps/mine/1', { data: cheat });
  note(r.step.left > 0 && (await call(Bt, 'POST', '/steps/mine/1/solve', { attempt: ['up'] })).status === 400, 'a game changed beyond what a ready-made game allows is held back by the server');
  await call(Bt, 'PUT', '/steps/mine/1', { data: gstep });
  const winMoves = MG.findWin(game).moves;
  note((await call(Bt, 'POST', '/steps/mine/1/solve', { attempt: ['up', 'up', 'up', 'up', 'up', 'left', 'left', 'left'] })).ok === false && (await call(Bt, 'POST', '/steps/mine/1/solve', { attempt: 'plain door' })).ok === false && (await call(Bt, 'POST', '/steps/mine/1/solve', { attempt: winMoves })).ok === true,
    'the server replays the author\'s moves: walking into the golden door does not count, surviving does');
  r = await call(Bt, 'POST', '/steps/mine/1/submit');
  note(r.step.status === 'submitted' && (await call(T, 'GET', '/teacher/dashboard')).waiting.some(x => x.kind === 'step' && x.step_kind === 'game' && /mini game/.test(x.text) && /Old shepherd/.test(x.text)), 'an author with no crew skips the play-test: it goes straight to the teacher, who can read the game\'s things and words');
  const bid = (await call(T, 'GET', '/teacher/dashboard')).waiting.find(x => x.kind === 'step' && x.step_kind === 'game').id;
  await call(T, 'POST', `/teacher/steps/${bid}/review`, { action: 'return', note: 'Find a crew first.' });
  const crew = await crewOf(Bt, idB, 'Step Testers ' + Date.now() % 100000);
  await call(T, 'POST', '/teacher/crews/move', { student_id: idA, crew_id: crew.crew_id });
  r = await call(Bt, 'POST', '/steps/mine/1/submit');
  note(r.step.status === 'playtest' && !(await call(T, 'GET', '/teacher/dashboard')).waiting.some(x => x.kind === 'step' && x.id === bid), 'with a crew, a mini game goes to the crew first and not yet to the teacher');
  r = await call(A, 'GET', '/steps/playtests');
  note(r.playtests.length === 1 && r.playtests[0].step_id === bid && r.playtests[0].student_name === 'Student B' && (await call(Bt, 'GET', '/steps/playtests')).playtests.length === 0 && (await call(Ct, 'GET', '/steps/playtests')).playtests.every(p => p.step_id !== bid) && (await call(X, 'GET', '/steps/playtests')).playtests.length === 0,
    'the crewmate is told a play-test is waiting; the author, another crew and a real class period are not');
  note((await call(Ct, 'GET', `/steps/playtests/${bid}`)).status === 404 && (await call(Bt, 'GET', `/steps/playtests/${bid}`)).status === 404 && (await call(Ct, 'POST', `/steps/playtests/${bid}`, { result: 'works' })).status === 404 && (await call(T, 'GET', `/steps/playtests/${bid}`)).status === 403, 'only a crewmate can open or answer it');
  r = await call(A, 'GET', `/steps/playtests/${bid}`);
  note(r.status === 200 && r.data.type === 'game' && r.data.game.things.length === 3 && r.data.plan === '' && r.student_name === 'Student B' && Object.keys(r.results).length === 4 && r.template.game_templates.length === 3, 'the crewmate gets the place to play, without the author\'s private thinking-ahead line');
  note((await call(A, 'POST', `/steps/playtests/${bid}`, { result: 'it was bad' })).status === 400 && (await call(A, 'POST', `/steps/playtests/${bid}`, {})).status === 400, 'a play-test answer must be one of the fixed four');
  r = await call(A, 'POST', `/steps/playtests/${bid}`, { result: 'cant_survive' });
  let mineB = (await call(Bt, 'GET', '/steps/mine')).step;
  note(r.status === 'returned' && mineB.status === 'returned' && /crewmate play-tested it and could not find a way to survive/.test(mineB.note) && (await call(A, 'POST', `/steps/playtests/${bid}`, { result: 'works' })).status === 404, '"I could not find a way to survive" sends it back to the author with that fixed note, and the play-test closes');
  r = await call(Bt, 'POST', '/steps/mine/1/submit');
  note(r.step.status === 'playtest', 'the author sends it to the crew again');
  r = await call(A, 'POST', `/steps/playtests/${bid}`, { result: 'works' });
  note(r.status === 'submitted' && (await call(Bt, 'GET', '/steps/mine')).step.status === 'submitted' && (await call(T, 'GET', '/teacher/dashboard')).waiting.some(x => x.kind === 'step' && x.id === bid), '"It works" sends it on to the teacher');
  note((await call(T, 'POST', `/teacher/steps/${bid}/review`, { action: 'approve' })).status === 'approved', 'and the teacher approves it');
  r = await call(Bt, 'PUT', '/steps/mine/1', { data: Object.assign({}, gstep, { hint_text: 'Remember the old guide and what he said about the doors.' }) });
  await call(Bt, 'POST', '/steps/mine/1/solve', { attempt: winMoves });
  note((await call(Bt, 'GET', '/steps/mine')).step.status === 'approved', 'a later change stays approved and needs no second play-test');

  console.log('== the Test Period reset');
  r = await call(T, 'POST', '/teacher/island/reset-test', { confirm_period: 'Test' });
  note(r.reset && r.cleared.island_steps === 2 && (await call(A, 'GET', '/steps/mine')).step === null, 'the reset clears Test Period\'s steps');

  console.log(`\nPROBLEMS (${problems.length})`); problems.forEach(p => console.log('  - ' + p));
  process.exit(problems.length ? 1 : 0);
})().catch(e => { console.log('CRASH', e); process.exit(1); });
