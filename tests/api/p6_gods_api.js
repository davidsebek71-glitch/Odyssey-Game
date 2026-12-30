// Launch set P6 API test: gods on display.
//   Thirteen gods, Prometheus among them. A student wins a god personally by passing
//   its quiz and doing one other of that god's ways (content/gods.json): its
//   Comprehension Connection frame (marked by the teacher), or its side quest or an
//   appearance in an approved piece. The quiz is required (December 19, 2026).
//   Hades and Ares: the god's optional quiz and his side quest. The row is shown on
//   the island and on the world map.
const ENV = require('../lib/env');
const fs = require('fs');
const rules = require(ENV.REPO + '/lib/god_rules');
const { loadQuizContent } = require(ENV.REPO + '/routes/quizzes');
const { nextStep } = require(ENV.REPO + '/lib/next_step');
const B = ENV.API;
const call = async (t, m, p, b) => { const r = await fetch(B + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, body: b ? JSON.stringify(b) : undefined });
  let j = {}; try { j = await r.json(); } catch {} return { status: r.status, ...j }; };
const login = async (k, e) => (await call(null, 'POST', `/auth/${k}/login`, { email: e, password: ENV.PASSWORD })).token;
const problems = []; const note = (ok, msg) => { console.log((ok ? '  ✓ ' : '  ✗ ') + msg); if (!ok) problems.push(msg); };
const words = n => Array.from({ length: n }, (_, i) => 'word' + i).join(' ');

const quizContent = loadQuizContent(ENV.REPO + '/content/quizzes.json');
const key = {}; quizContent.quizzes.forEach(q => q.questions.forEach(x => { key[x.id] = x; }));
// Take a quiz and get every question right
const pass = async (tok, quizKey) => {
  const s = await call(tok, 'POST', `/quizzes/${quizKey}/start`);
  if (!s.attempt) return s;
  const answers = {}; s.attempt.questions.forEach(q => { answers[q.id] = key[q.id].correct_idx.slice(); });
  return call(tok, 'POST', `/quizzes/attempts/${s.attempt.attempt_id}/submit`, { answers });
};
const god = (d, k) => d.gods.find(g => g.key === k);
const won = d => d.gods.filter(g => g.won).map(g => g.key).sort().join(',');

(async () => {
  const T = await login('teacher', 'teacher@test.local');
  const [A, Bt, C, X] = await Promise.all(['A', 'B', 'C', 'X'].map(l => login('student', `stu${l}@test.local`)));
  const rs = await call(T, 'POST', '/teacher/island/reset-test', { confirm_period: 'Test' });
  note(rs.reset && 'frame_marks' in rs.cleared, 'the Test Period reset clears the frames marked for students');
  const meA = await call(A, 'GET', '/island/me'), idA = meA.student.student_id;
  const idB = (await call(Bt, 'GET', '/island/me')).student.student_id, idX = (await call(X, 'GET', '/island/me')).student.student_id;

  console.log('== the gods file');
  const warnings = [];
  const content = rules.readGodContent(JSON.parse(fs.readFileSync(ENV.REPO + '/content/gods.json', 'utf8')), new Set(Object.keys(quizContent.byKey)), m => warnings.push(m));
  note(content.gods.length === 13 && content.byKey.prometheus && content.need === 2 && content.must.join() === 'quiz' && warnings.length === 0, `13 gods with Prometheus; two ways win a god and the quiz must be one; the file reads without warnings (${warnings.join(' | ') || 'none'})`);
  note(content.gods.filter(g => g.ways.join() === 'quiz,frame,work').length === 11, 'eleven gods offer the quiz, the frame, and the side quest or a piece');
  note(content.byKey.apollo.quiz === 'apollo_and_artemis' && content.byKey.artemis.quiz === 'apollo_and_artemis' && content.byKey.apollo.frame === content.byKey.artemis.frame, 'Apollo and Artemis share one quiz and one frame');
  note(content.byKey.hades.ways.join() === 'quiz,side_quest' && content.byKey.hades.quiz === 'hades' && content.byKey.hades.frame === null, 'Hades: his own quiz and his side quest; no frame');
  note(content.byKey.ares.ways.join() === 'quiz,side_quest' && content.byKey.ares.quiz === 'ares' && content.byKey.ares.frame === null, 'Ares: his own quiz and his side quest; no frame');
  note(content.gods.every(g => g.ways.includes('quiz') && rules.mustFor(g, content.must).join() === 'quiz'), 'every god offers a quiz, so the quiz is required for every god');
  note(!content.gods.some(g => g.quiz === 'nine_muses') && content.frames.length === 10, 'the Nine Muses quiz counts toward no god; ten frames');

  console.log('== rules (pure functions)');
  const ev = o => ({ quizzes: new Set(o.quizzes || []), frames: new Set(o.frames || []), sideQuests: new Set(o.sideQuests || []), sites: new Set(o.sites || []) });
  const frameWeeks = {}; content.frames.forEach(f => { frameWeeks[f.key] = f.week; });
  const st = (k, e, more) => rules.godStatus(content.byKey[k], ev(e), Object.assign({ need: content.need, must: content.must, frameWeeks }, more));
  note(!st('zeus', {}).won && !st('zeus', { quizzes: ['zeus'] }).won && st('zeus', { quizzes: ['zeus'] }).done === 1, 'the quiz alone is one of two: not won');
  note(st('zeus', { quizzes: ['zeus'], frames: ['zeus'] }).won && st('zeus', { quizzes: ['zeus'], sites: ['zeus'] }).won && st('zeus', { quizzes: ['zeus'], sideQuests: ['zeus'] }).won, 'the quiz plus the frame, a piece, or the side quest wins the god');
  const noQuiz = st('zeus', { frames: ['zeus'], sideQuests: ['zeus'] });
  note(!noQuiz.won && noQuiz.done === 2 && noQuiz.need === 2 && noQuiz.ways[0].required && !noQuiz.ways[1].required && !st('zeus', { frames: ['zeus'], sideQuests: ['zeus'], sites: ['zeus'] }).won, 'the frame and the side quest without the quiz do not win the god: the quiz is required');
  note(rules.godStatus(content.byKey.zeus, ev({ frames: ['zeus'], sideQuests: ['zeus'] }), { need: 2, frameWeeks }).won, 'with no "must" in the file the old rule (any two) still holds');
  note(rules.godStatus({ key: 'x', ways: ['side_quest', 'site'] }, ev({ sideQuests: ['x'], sites: ['x'] }), { need: 2, must: ['quiz'] }).won && rules.readGodContent({ rule: { need: 2, must: ['quiz', 'fly'] }, gods: [] }, null, () => {}).must.join() === 'quiz', 'a god that offers no quiz is not held to it; an unknown must-way is left out');
  note(st('zeus', { sideQuests: ['zeus'], sites: ['zeus'] }).done === 1, 'a side quest and a piece together are still one way (work) for an Olympian');
  note(!st('zeus', { quizzes: ['hera', 'nine_muses'], frames: ['hera'], sites: ['hera'] }).won, "another god's work, and the Nine Muses quiz, count for nothing toward Zeus");
  note(st('apollo', { quizzes: ['apollo_and_artemis'], frames: ['apollo_and_artemis'] }).won && st('artemis', { quizzes: ['apollo_and_artemis'], frames: ['apollo_and_artemis'] }).won, 'the shared quiz and frame win both Apollo and Artemis');
  note(!st('ares', { sideQuests: ['ares'] }).won && !st('ares', { quizzes: ['ares'] }).won && !st('ares', { quizzes: ['aphrodite'], sideQuests: ['ares'], sites: ['ares'] }).won && st('ares', { quizzes: ['ares'], sideQuests: ['ares'] }).won, 'Ares needs his own quiz and his side quest; the Aphrodite quiz and a piece do not stand in');
  note(!st('hades', { quizzes: ['hades'] }).won && !st('hades', { quizzes: ['demeter'], sideQuests: ['hades'] }).won && st('hades', { quizzes: ['hades'], sideQuests: ['hades'] }).won && !st('hades', { quizzes: ['hades'], sites: ['hades'] }).won,
    'Hades needs his own quiz and his side quest; the Demeter quiz and a piece do not stand in');
  const loose = { frameCountsForWeek: true };
  note(!st('hera', { quizzes: ['hera'], frames: ['zeus'] }).won && st('hera', { quizzes: ['hera'], frames: ['zeus'] }, loose).won, 'loosened: a week 1 frame counts toward every week 1 god');
  note(!st('aphrodite', { quizzes: ['aphrodite'], frames: ['zeus'] }, loose).won && !st('hades', { quizzes: ['hades'], frames: ['poseidon'] }, loose).won && !st('ares', { sideQuests: ['ares'], frames: ['zeus'] }, loose).won,
    'loosened: not toward a god of another week, nor Hades or Ares, who have no frame');
  note(rules.needFor({ ways: ['quiz'] }, 2) === 1 && rules.needFor({ ways: ['quiz', 'frame', 'work'], need: 3 }, 2) === 3 && rules.needFor({ ways: ['quiz', 'frame'] }, 5) === 2, 'a god never asks for more ways than it offers; a god can carry its own number');
  const bad = rules.readGodContent({ gods: [{ key: 'x', name: 'X', quiz: 'gone', ways: ['quiz', 'fly', 'work'] }, { key: 'x', name: 'Twice' }, { name: 'No key' }] }, new Set(['zeus']), () => {});
  note(bad.gods.length === 1 && bad.gods[0].ways.join() === 'work' && bad.gods[0].quiz === null, 'a mistake in the file drops only the broken part (unknown way, missing quiz, repeated key)');

  console.log('== a student starts with thirteen dim gods');
  const d0 = await call(A, 'GET', '/gods/display');
  note(d0.status === 200 && d0.total === 13 && d0.won_count === 0 && d0.gods.every(g => !g.won && g.done === 0 && g.need === 2 && g.image), 'student A: 13 gods, none won, each needs two');
  note(god(d0, 'zeus').ways.map(w => w.text).join(' | ') === 'Pass the Zeus quiz. | Complete the Zeus Comprehension Connection, when your teacher assigns it. | Finish the side quest "Zeus: Three More Stories", or write Zeus into a piece your teacher approves.',
    `Zeus says what to do: "${god(d0, 'zeus').ways.map(w => w.text).join(' | ')}"`);
  note(/Pass the Apollo and Artemis quiz/.test(god(d0, 'artemis').ways[0].text), 'Artemis points at the Apollo and Artemis quiz');
  note(god(d0, 'ares').ways.length === 2 && god(d0, 'ares').ways[0].text === 'Pass the Ares quiz.' && /Finish the side quest "Ares: The Children of Aphrodite and Ares"\./.test(god(d0, 'ares').ways[1].text) && d0.gods.every(g => g.ways[0].way === 'quiz' && g.ways[0].required && g.ways.slice(1).every(w => !w.required)), `Ares names his quiz and his side quest, and every god's quiz is marked required: "${god(d0, 'ares').ways.map(w => w.text).join(' | ')}"`);
  const dx = await call(X, 'GET', '/gods/display');
  note(/"Hades: A Map of the Underworld"/.test(god(dx, 'hades').ways[1].text) && !/SAMPLE/.test(JSON.stringify(dx)) && /^Write Artemis into a piece your teacher approves\.$/.test(god(dx, 'artemis').ways[2].text) && god(dx, 'apollo').ways[2].text === 'Finish "The Inkblot Poem", or write Apollo into a piece your teacher approves.' && god(dx, 'poseidon').ways[2].text === 'Finish "A New Origin Myth", or write Poseidon into a piece your teacher approves.',
    'a student in period 1st sees the real side quests; Artemis has none, so hers says to write the god into a piece; Apollo\'s and Poseidon\'s name their required pieces, not a side quest');

  console.log('== the side quests: David\'s bonus assignments');
  const q0 = (await call(A, 'GET', '/island/me')).quests.filter(q => q.god && q.tier === 'optional');
  note(q0.length === 10 && q0.map(q => q.god).sort().join() === 'aphrodite,ares,athena,demeter,hades,hephaestus,hera,hermes,prometheus,zeus' && q0.every(q => q.tier === 'optional' && !q.unlocked),
    'ten god side quests, all optional, all locked before any quiz is passed');
  note(q0.reduce((n, q) => n + q.points, 0) === 140 && q0.find(q => q.god === 'prometheus').points === 10 && q0.find(q => q.god === 'aphrodite').points === 10 && q0.find(q => q.god === 'zeus').points === 15, 'points as in the old bonus list: 15 each, 10 for Prometheus and Aphrodite (140 in all)');
  const zq = q0.find(q => q.god === 'zeus');
  note(zq.lock_reason === 'Pass the Zeus quiz to unlock this quest.' && zq.links.length === 0 && /^Read "Zeus: Four Stories\." Choose three of the four stories\./.test(zq.directions) && /three-column chart/.test(zq.directions) && /Photograph your finished work/.test(zq.directions),
    "Zeus's side quest waits on the Zeus quiz, points at the short reading, and has no links");
  const readings = { zeus: 'Zeus: Four Stories', athena: 'Athena: Five Stories', aphrodite: 'Aphrodite: Five Stories', hephaestus: 'Hephaestus: The Golden Trap', hades: 'Hades: A Tour of the Underworld', ares: 'Ares: The Children of War and Love' };
  note(Object.keys(readings).every(k => { const q = q0.find(x => x.god === k); return q.directions.startsWith(`Read "${readings[k]}." `) && !/Percy Jackson|Riordan|audio|page \d|pages \d/i.test(q.directions) && !q.links.some(l => /anyflip|youtu/.test(l.url)) && /Photograph your finished work/.test(q.directions); })
    && ['zeus', 'athena', 'aphrodite', 'hephaestus', 'hades'].every(k => q0.find(x => x.god === k).links.length === 0) && q0.find(x => x.god === 'ares').links.length === 4,
    'the six reading quests name their short reading and carry no book or audio link (Ares keeps his four website links)');
  note(['hera', 'hermes', 'demeter', 'prometheus'].every(k => q0.find(x => x.god === k).links.length === 1), 'Hera, Hermes, Demeter and Prometheus keep their website links');
  note(q0.find(q => q.god === 'ares').lock_reason === 'Pass the Ares quiz to unlock this quest.' && q0.find(q => q.god === 'hades').lock_reason === 'Pass the Hades quiz to unlock this quest.', "Ares's waits on the Ares quiz; Hades's on the Hades quiz");
  note((await call(A, 'POST', '/island/pins', { quest_id: zq.quest_id })).status === 403, 'a locked side quest cannot be started');
  const req = (t, u, s, tier) => ({ title: t, unlocked: u, pin_status: s || null, tier: tier || 'core', lock_reason: u ? null : 'Pass the Zeus quiz to unlock this quest.' });
  note(nextStep({ has_map: true, quests: [req('Site', true, 'published'), req('Zeus extra', false, null, 'optional')] }).key === 'caught_up', 'Next line: a locked side quest is never the next step');
  note(nextStep({ has_map: true, quests: [req('Zeus extra', true, null, 'optional'), req('Site', true)] }).text === 'Start "Site".', 'Next line: required work comes before an open side quest');
  const ns = nextStep({ has_map: true, quests: [req('Site', true, 'published'), req('Zeus extra', true, null, 'optional')] });
  note(ns.key === 'side_quest' && /A side quest is open if you want one: "Zeus extra"/.test(ns.text), `Next line when caught up: "${ns.text}"`);
  note(/waiting for your teacher\. A side quest is open/.test(nextStep({ has_map: true, quests: [req('Site', true, 'submitted'), req('Zeus extra', true, null, 'optional')] }).text), 'Next line while waiting on the teacher also offers the side quest');
  note((await call(T, 'GET', '/gods/display')).status === 403 && (await call(A, 'GET', '/teacher/gods?period=Test')).status === 403 && (await call(T, 'GET', '/teacher/gods')).status === 400, 'students only / teacher only / a period is required');
  const old = await call(A, 'GET', '/gods');
  note(old.status === 200 && old.gods.length === 13 && old.gods.every(g => g.power), 'the monster editor still gets its list of gods, now with Prometheus');

  console.log('== the quiz is one way; the frame makes two');
  await call(T, 'POST', '/teacher/quizzes/open', { class_period: 'Test', open: true, week: 1 });
  const pz = await pass(A, 'zeus');
  note(pz.result && pz.result.passed, 'A passes the Zeus quiz');
  const afterZ = (await call(A, 'GET', '/island/me')).quests;
  note(afterZ.find(q => q.god === 'zeus').unlocked && !afterZ.find(q => q.god === 'hera').unlocked && !(await call(Bt, 'GET', '/island/me')).quests.find(q => q.god === 'zeus').unlocked, "passing the Zeus quiz opens Zeus's side quest for A only");
  let d = await call(A, 'GET', '/gods/display');
  note(!god(d, 'zeus').won && god(d, 'zeus').done === 1 && god(d, 'zeus').ways[0].done && d.won_count === 0, 'Zeus: one of two done, still dim');
  note((await call(T, 'POST', '/teacher/gods/frames', { frame_key: 'nope', done: true, student_id: idA })).status === 404 &&
    (await call(T, 'POST', '/teacher/gods/frames', { frame_key: 'zeus', done: 'yes', student_id: idA })).status === 400 &&
    (await call(T, 'POST', '/teacher/gods/frames', { frame_key: 'zeus', done: true, student_id: 999999 })).status === 404 &&
    (await call(T, 'POST', '/teacher/gods/frames', { frame_key: 'zeus', done: true })).status === 400 &&
    (await call(A, 'POST', '/teacher/gods/frames', { frame_key: 'zeus', done: true, student_id: idA })).status === 403, 'marking a frame: unknown frame, bad value, unknown student, nobody named, and a student trying are all refused');
  const fm = await call(T, 'POST', '/teacher/gods/frames', { frame_key: 'zeus', done: true, student_id: idA });
  await call(T, 'POST', '/teacher/gods/frames', { frame_key: 'zeus', done: true, student_id: idA });   // twice is harmless
  d = await call(A, 'GET', '/gods/display');
  note(fm.students === 1 && god(d, 'zeus').won && d.won_count === 1 && won(d) === 'zeus', 'the teacher marks the Zeus frame for A → A wins Zeus');

  console.log('== gods are personal and on display');
  const dB = await call(Bt, 'GET', '/gods/display');
  note(dB.won_count === 0 && god(dB, 'zeus').done === 0, "A's crewmate B has won nothing: gods are not shared with the crew");
  const me1 = await call(A, 'GET', '/island/me'), pulse = await call(A, 'GET', '/island/pulse');
  note(me1.gods.won_count === 1 && JSON.stringify(me1.gods_won) === '["zeus"]' && JSON.stringify(pulse.gods_won) === '["zeus"]' && pulse.gods === undefined, 'the island carries the row; the frequent check carries only the keys of the gods won');
  const viewB = await call(Bt, 'GET', '/island/view/' + idA), viewT = await call(T, 'GET', '/island/view/' + idA);
  note(viewB.gods.won_count === 1 && viewB.gods.gods.find(g => g.key === 'zeus').won && viewB.gods.gods.every(g => g.ways === undefined && g.done === undefined), "B sees A's row, lit or dim only");
  note(viewT.gods.gods.find(g => g.key === 'zeus').ways.length === 3, 'the teacher also sees what each god still needs');
  const world = await call(C, 'GET', '/voyage/world');
  const everyone = world.alliances.flatMap(a => a.members);
  note(world.gods.length === 13 && everyone.every(m => Array.isArray(m.gods_won)) && everyone.find(m => m.student_id === idA).gods_won.join() === 'zeus' && everyone.find(m => m.student_id === idB).gods_won.length === 0,
    'the world map shows every student of the period their gods: C, in another crew, sees that A has Zeus');
  const worldX = await call(X, 'GET', '/voyage/world');
  note(worldX.unassigned.length >= 1 && worldX.unassigned.find(m => m.student_id === idX).is_me && Array.isArray(worldX.unassigned.find(m => m.student_id === idX).gods_won) && !everyone.concat(world.unassigned).some(m => m.student_id === idX),
    'a student in no crew is on their own period\'s world map with a row of gods, and on no other period\'s');

  console.log('== the setting that loosens the rule');
  await pass(A, 'hera');
  d = await call(A, 'GET', '/gods/display');
  note(!god(d, 'hera').won && god(d, 'hera').done === 1, 'A passes the Hera quiz: one of two');
  note((await call(T, 'POST', '/teacher/gods/settings', { class_period: 'Test', frame_counts_for_week: 1 })).status === 400 && (await call(T, 'POST', '/teacher/gods/settings', { class_period: 'Nope', frame_counts_for_week: true })).status === 404 &&
    (await call(A, 'POST', '/teacher/gods/settings', { class_period: 'Test', frame_counts_for_week: true })).status === 403, 'the setting: bad value, unknown period and a student are refused');
  let tg = await call(T, 'GET', '/teacher/gods?period=Test');
  note(tg.frame_counts_for_week === false, 'the setting is off unless the teacher turns it on');
  const on = await call(T, 'POST', '/teacher/gods/settings', { class_period: 'Test', frame_counts_for_week: true });
  d = await call(A, 'GET', '/gods/display');
  note(on.frame_counts_for_week === true && god(d, 'hera').won && /Complete a Comprehension Connection from week 1\./.test(god(d, 'hera').ways[1].text), 'on: the Zeus frame (week 1) now counts toward Hera, and the wording says so');
  await call(T, 'POST', '/teacher/gods/settings', { class_period: 'Test', frame_counts_for_week: false });
  d = await call(A, 'GET', '/gods/display');
  note(!god(d, 'hera').won && god(d, 'zeus').won, 'off again: Hera is back to one of two; Zeus is untouched');

  console.log('== marking a frame for the whole period');
  const all = await call(T, 'POST', '/teacher/gods/frames', { frame_key: 'athena', done: true, class_period: 'Test' });
  tg = await call(T, 'GET', '/teacher/gods?period=Test');
  note(all.students === tg.students.length && tg.students.length >= 9 && tg.students.every(s => s.frames.includes('athena') && s.gods.athena.done === 1 && !s.gods.athena.won), `the Athena frame is marked for all ${all.students} Test students: one of two each`);
  note(!(await call(T, 'GET', '/teacher/gods?period=1st')).students.find(s => s.student_id === idX).frames.length, 'no one in another period is marked');
  await call(T, 'POST', '/teacher/gods/frames', { frame_key: 'athena', done: false, student_id: idB });
  tg = await call(T, 'GET', '/teacher/gods?period=Test');
  note(!tg.students.find(s => s.student_id === idB).frames.includes('athena') && tg.students.find(s => s.student_id === idA).frames.includes('athena'), 'the mark can be taken off one student');

  console.log('== a god written into an approved piece; side quests');
  const mapPng = fs.readFileSync(ENV.REPO + '/public/images/classical/Psyche/palace_bg.png').toString('base64');
  await call(A, 'POST', '/student/upload-map', { map_image: 'data:image/png;base64,' + mapPng });
  await call(T, 'POST', '/teacher/quizzes/open', { class_period: 'Test', open: true, quiz_key: 'aphrodite' });
  await pass(A, 'aphrodite');
  const beforeHades = (await call(A, 'GET', '/island/me')).quiz.ready_count;
  await call(T, 'POST', '/teacher/quizzes/open', { class_period: 'Test', open: true, quiz_key: 'hades' });
  const afterOpen = await call(A, 'GET', '/island/me');
  note(afterOpen.quiz.ready_count === beforeHades && !/Hades/.test(afterOpen.next_step.text), 'opening the optional Hades quiz does not become the student\'s next step');
  const ph = await pass(A, 'hades');
  d = await call(A, 'GET', '/gods/display');
  note(ph.result.passed && ph.result.points_awarded === 10 && god(d, 'hades').done === 1 && !god(d, 'hades').won, 'A passes the Hades quiz (10 points): Hades is one of two');
  const quests = (await call(A, 'GET', '/island/me')).quests;
  let qAres = quests.find(q => q.god === 'ares'); const qHades = quests.find(q => q.god === 'hades');
  note(!qAres.unlocked && qHades.unlocked && god(d, 'ares').done === 0, "with the Aphrodite and Hades quizzes passed, Hades's side quest is open; Ares's is not, and Ares has nothing done");
  await call(T, 'POST', '/teacher/quizzes/open', { class_period: 'Test', open: true, quiz_key: 'ares' });
  const afterAresOpen = await call(A, 'GET', '/island/me');
  note(afterAresOpen.quiz.ready_count === beforeHades && !/Ares/.test(afterAresOpen.next_step.text), 'opening the optional Ares quiz does not become the student\'s next step');
  const pa = await pass(A, 'ares');
  d = await call(A, 'GET', '/gods/display');
  qAres = (await call(A, 'GET', '/island/me')).quests.find(q => q.god === 'ares');
  note(pa.result.passed && pa.result.points_awarded === 10 && qAres.unlocked && god(d, 'ares').done === 1 && !god(d, 'ares').won, "A passes the Ares quiz (10 points): his side quest opens and Ares is one of two");
  const piece = async (quest, title, x) => {
    const p = (await call(A, 'POST', '/island/pins', { quest_id: quest.quest_id, x_pct: x, y_pct: 40 })).pin;
    await call(A, 'PATCH', `/island/pins/${p.pin_id}`, { title, body: words(30) });
    await call(A, 'PUT', `/island/pins/${p.pin_id}/question`, { prompt: 'Who is it about?', options: ['A god', 'A goat'], correct_index: 0 });
    await call(A, 'PATCH', `/island/pins/${p.pin_id}`, { relic_name: 'The Test Relic', relic_line: 'A thing left behind for readers.' });   // P9: every real quest piece leaves a relic
    const s = await call(A, 'POST', `/island/pins/${p.pin_id}/submit`);
    if (!s.pin || s.pin.status !== 'submitted') note(false, `could not submit "${title}": ${JSON.stringify(s).slice(0, 200)}`);
    return p.pin_id;
  };
  const pAres = await piece(qAres, 'The Children of Ares', 30);
  let queue = await call(T, 'GET', '/teacher/island/queue?period=Test');
  note(queue.god_list.length === 13 && queue.pins[0].side_quest_of === 'ares' && queue.pins[0].gods.length === 0, 'the approval queue lists the 13 gods to tick, and says whose side quest the piece is');
  d = await call(A, 'GET', '/gods/display');
  note(god(d, 'ares').done === 1 && !god(d, 'ares').won, 'a side quest that is only waiting for approval counts for nothing yet');
  const ap1 = await call(T, 'POST', `/teacher/island/pins/${pAres}/review`, { action: 'approve', gods: ['ares', 'athena', 'not_a_god'] });
  d = await call(A, 'GET', '/gods/display');
  note(ap1.pin.status === 'published' && ap1.gods.join() === 'ares,athena', 'the teacher approves it and ticks Ares and Athena (an unknown name is dropped)');
  note(god(d, 'ares').won && god(d, 'ares').done === 2, 'Ares: his quiz plus his approved side quest → won');
  note(!god(d, 'athena').won && god(d, 'athena').done === 2 && !god(d, 'athena').ways[0].done, 'Athena: the frame plus an appearance in an approved piece is two items, but without the quiz she is not won');
  await pass(A, 'athena');
  d = await call(A, 'GET', '/gods/display');
  note(god(d, 'athena').won, 'A passes the Athena quiz → Athena is won');
  const ptsBefore = (await call(A, 'GET', '/points/me')).balance;
  const pHades = await piece(qHades, 'The Way Down', 60);
  const apH = await call(T, 'POST', `/teacher/island/pins/${pHades}/review`, { action: 'approve', gods: ['ares'] });
  d = await call(A, 'GET', '/gods/display');
  note(apH.points_awarded === 15 && (await call(A, 'GET', '/points/me')).balance === ptsBefore + 15 && god(d, 'hades').won, 'the Underworld map is approved: 15 points to A, and with his quiz Hades is won');
  note(won(d) === 'ares,athena,hades,zeus' && d.won_count === 4, `A has won ${won(d)}`);

  console.log('== the teacher can fix a tick afterwards');
  const pins = await call(T, 'GET', '/teacher/gods/pins?student_id=' + idA);
  note(pins.pins.length === 2 && pins.pins.find(p => p.pin_id === pAres).side_quest_of === 'ares' && pins.pins.find(p => p.pin_id === pHades).gods.join() === 'ares' && pins.gods.length === 13, "the teacher sees A's two approved pieces and the gods ticked on each");
  const fix = await call(T, 'POST', `/teacher/gods/pins/${pHades}`, { gods: ['hera'] });
  d = await call(A, 'GET', '/gods/display');
  note(fix.gods.join() === 'hera' && god(d, 'ares').won && god(d, 'hera').won, 'unticking Ares and ticking Hera on that piece: Ares stays won (quiz + side quest), and Hera (quiz + piece) is won');
  note((await call(T, 'POST', `/teacher/gods/pins/${pHades}`, { gods: 'hera' })).status === 400 && (await call(T, 'POST', '/teacher/gods/pins/999999', { gods: [] })).status === 404 && (await call(A, 'POST', `/teacher/gods/pins/${pHades}`, { gods: [] })).status === 403, 'bad list, unknown piece and a student are refused');
  tg = await call(T, 'GET', '/teacher/gods?period=Test');
  const rowA = tg.students.find(s => s.student_id === idA);
  note(rowA.won_count === 5 && rowA.gods.zeus.won && rowA.gods.ares.done === 2 && rowA.gods.ares.ways.length === 2 && tg.gods.length === 13 && tg.need === 2 && tg.must.join() === 'quiz' && tg.gods.every(g => g.must.join() === 'quiz'), "the teacher's table: A has won 5 of 13, with what is done toward each");

  console.log('== reset');
  await call(T, 'POST', '/teacher/gods/settings', { class_period: 'Test', frame_counts_for_week: true });
  const rs2 = await call(T, 'POST', '/teacher/island/reset-test', { confirm_period: 'Test' });
  d = await call(A, 'GET', '/gods/display');
  tg = await call(T, 'GET', '/teacher/gods?period=Test');
  note(rs2.cleared.frame_marks >= 9 && d.won_count === 0 && d.gods.every(g => g.done === 0) && tg.frame_counts_for_week === false, 'the Test Period reset dims every god and turns the setting off');

  console.log(`\nPROBLEMS (${problems.length})`); problems.forEach(p => console.log('  - ' + p));
  process.exit(problems.length ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(1); });
