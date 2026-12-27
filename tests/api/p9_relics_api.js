// Launch set P9, API test: every site has a challenge and leaves a relic.
//   A quest piece cannot be submitted until its relic (a name and one line) is written; the teacher
//   sees the relic with the piece. A reader who answers the piece's question receives the relic:
//   a crewmate on the piece itself, a visitor from another crew inside a voyage visit.
//   Test Period plays under the testing rule (two tries, then the answer is shown and the relic is
//   given anyway). Every real period plays under the live rule (only a right answer earns it; a
//   miss means a wait). The switch is the reader's class period, so nothing has to be changed by hand.
const ENV = require('../lib/env');
const fs = require('fs');
const R = require(ENV.REPO + '/lib/relic_rules');
const B = ENV.API;
const call = async (t, m, p, b) => { const r = await fetch(B + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, body: b ? JSON.stringify(b) : undefined });
  let j = {}; try { j = await r.json(); } catch {} return { status: r.status, ...j }; };
const login = async (k, e) => (await call(null, 'POST', `/auth/${k}/login`, { email: e, password: ENV.PASSWORD })).token;
const problems = []; const note = (ok, msg) => { console.log((ok ? '  ✓ ' : '  ✗ ') + msg); if (!ok) problems.push(msg); };
const words = n => Array.from({ length: n }, (_, i) => 'word' + i).join(' ');
const RELIC = { relic_name: 'The Bronze Owl', relic_line: 'A small owl that Athena left on the shield.' };

(async () => {
  console.log('== the settings file and the rules, as pure functions');
  const raw = JSON.parse(fs.readFileSync(ENV.REPO + '/content/relics.json', 'utf8'));
  const cfg = R.readConfig(raw);
  note(cfg.default_need === 'required' && cfg.sample_quests === 'optional' && cfg.no_relic_pin_types.join() === 'guardian,lair,monster', 'a quest piece needs a relic unless its quest says otherwise; the finale pieces never have one');
  note(raw.rules.live.wrong_answer === 'retry' && raw.rules.live.wait_minutes === 3 && raw.rules.test.wrong_answer === 'show_and_give' && raw.rules.test.tries === 2, 'the file: live = reread and try again after 3 minutes; Test Period = two tries, then shown and given');
  const live = R.ruleFor('1st', cfg), test = R.ruleFor('Test', cfg);
  note(live.wrong_answer === 'retry' && R.ruleFor('3rd', cfg) === live && R.ruleFor('4th', cfg) === live && R.ruleFor(undefined, cfg) === live && test.wrong_answer === 'show_and_give', 'only Test Period gets the testing rule; every other period, and an unknown one, gets the live rule');
  const broken = R.readConfig({ rules: { live: { wrong_answer: 'anything' } } });
  note(broken.rules.live.wrong_answer === 'retry' && broken.rules.test.wrong_answer === 'retry' && R.readConfig(null).default_need === 'required', 'a damaged or missing file falls back to the strict rule and to "required"');
  note(R.needFor(null, 'poem', cfg) === 'required' && R.needFor('optional', 'shrine', cfg) === 'optional' && R.needFor('none', 'shrine', cfg) === 'none' && R.needFor('required', 'monster', cfg) === 'none' && R.needFor(null, 'guardian', cfg) === 'none', 'what a piece needs: the default, the quest\'s own setting, and never on a guardian, lair or monster');
  note(/Name the relic/.test(R.relicProblem('', '', 'required', cfg)) && /Name the relic/.test(R.relicProblem(' x ', 'a fine old thing', 'required', cfg)) && /one line/.test(R.relicProblem('The Owl', 'too short', 'required', cfg)) &&
    /25 words/.test(R.relicProblem('The Owl', words(26), 'required', cfg)) && R.relicProblem('The Owl', 'a small bronze owl', 'required', cfg) === null, 'a required relic needs a name and a line of 3 to 25 words');
  note(R.relicProblem('', '', 'optional', cfg) === null && /one line/.test(R.relicProblem('The Owl', '', 'optional', cfg)) && R.relicProblem('', '', 'none', cfg) === null, 'an optional relic may be left empty, but not half written');
  const t0 = 1000000;
  let j = R.judge(live, null, false, t0);
  note(j.correct === false && j.earned === false && j.shown === false && j.misses === 1 && j.wait_seconds === 180, 'live rule, a miss: no relic, nothing shown, a 3-minute wait');
  note(R.judge(live, { misses: 1, last_miss_at: t0, shown: false }, true, t0 + 60000).waiting === true && R.judge(live, { misses: 1, last_miss_at: t0, shown: false }, true, t0 + 60000).wait_seconds === 120, 'live rule: one minute later even a right answer has to wait two more minutes');
  j = R.judge(live, { misses: 1, last_miss_at: t0, shown: false }, true, t0 + 180000);
  note(j.correct && j.earned && !j.shown, 'live rule: after the wait a right answer earns the relic');
  j = R.judge(live, { misses: 7, last_miss_at: t0, shown: false }, false, t0 + 999999);
  note(!j.earned && !j.shown && j.misses === 8, 'live rule: the answer is never shown, however many misses');
  j = R.judge(test, null, false, t0);
  note(!j.earned && !j.shown && j.misses === 1 && j.wait_seconds === 0, 'testing rule, first miss: try again at once');
  j = R.judge(test, { misses: 1, last_miss_at: t0, shown: false }, false, t0 + 5);
  note(j.earned && j.shown && j.misses === 2, 'testing rule, second miss: the answer is shown and the relic is given');
  j = R.judge({ wrong_answer: 'show', tries: 2, wait_minutes: 0 }, { misses: 1, last_miss_at: t0, shown: false }, false, t0 + 5);
  note(!j.earned && j.shown, 'the third rule ("show"): the answer is shown and no relic is given');
  note(R.judge(test, null, true, t0).earned === true && R.judge(live, null, true, t0).earned === true, 'a right first answer earns the relic under either rule');

  const T = await login('teacher', 'teacher@test.local');
  const [A, Bt, C] = await Promise.all(['A', 'B', 'C'].map(l => login('student', `stu${l}@test.local`)));
  await call(T, 'POST', '/teacher/island/reset-test', { confirm_period: 'Test' });
  await call(T, 'POST', '/teacher/home', { class_period: 'Test', island_home: true });
  await call(T, 'POST', '/teacher/voyage/settings', { class_period: 'Test', mode: 'build', tokens_per_publish: 2, visit_cap: 5, visitor_points: 5, author_points: 3, min_response_words: 5 });
  const me = async t => call(t, 'GET', '/island/me');
  const idA = (await me(A)).student.student_id;
  const quest = async (t, title) => (await me(t)).quests.find(q => q.title === title);

  console.log('== Submit is blocked until the relic is written');
  let m = await me(A);
  note(m.relic_rules && m.relic_rules.name_rule.max_chars === 40 && m.relic_rules.line_rule.min_words === 3 && m.relics && m.relics.made.length === 0 && m.relics.held_count === 0, 'the island is sent the relic limits and an empty shelf');
  const shield = await quest(A, 'The Crew Shield');
  const pin = (await call(A, 'POST', '/island/pins', { quest_id: shield.quest_id, x_pct: 40, y_pct: 40 })).pin;
  note(pin.relic && pin.relic.need === 'required' && pin.relic.name === '' && pin.relic.earned_by === 0, 'a new quest piece has an empty, required relic');
  await call(A, 'PATCH', `/island/pins/${pin.pin_id}`, { title: 'The Argonauts\' Shield', body: 'Our shield shows an owl because Athena guided the Argo.' });
  let r = await call(A, 'POST', `/island/pins/${pin.pin_id}/submit`);
  note(r.status === 400 && /question/.test(r.error), `no question yet: "${r.error}"`);
  await call(A, 'PUT', `/island/pins/${pin.pin_id}/question`, { prompt: 'Which bird is on the shield?', options: ['An eagle', 'An owl', 'A crow'], correct_index: 1 });
  r = await call(A, 'POST', `/island/pins/${pin.pin_id}/submit`);
  note(r.status === 400 && r.error === 'Name the relic this piece leaves behind.', `a question but no relic: "${r.error}"`);
  await call(A, 'PATCH', `/island/pins/${pin.pin_id}`, { relic_name: RELIC.relic_name });
  r = await call(A, 'POST', `/island/pins/${pin.pin_id}/submit`);
  note(r.status === 400 && /one line on what the relic is/.test(r.error), `a name but no line: "${r.error}"`);
  await call(A, 'PATCH', `/island/pins/${pin.pin_id}`, { relic_line: words(26) });
  r = await call(A, 'POST', `/island/pins/${pin.pin_id}/submit`);
  note(r.status === 400 && /25 words/.test(r.error), `a line that runs on: "${r.error}"`);
  r = await call(A, 'PATCH', `/island/pins/${pin.pin_id}`, { relic_name: '  The   Bronze Owl ' + 'x'.repeat(60), relic_line: RELIC.relic_line });
  note(r.pin.relic.name.length === 40 && !/\s{2}/.test(r.pin.relic.name), 'a name is trimmed to 40 letters and its spaces tidied');
  await call(A, 'PATCH', `/island/pins/${pin.pin_id}`, RELIC);
  r = await call(A, 'POST', `/island/pins/${pin.pin_id}/submit`);
  note(r.status === 200 && r.pin.status === 'submitted' && r.pin.relic.name === RELIC.relic_name && r.pin.relic.line === RELIC.relic_line, 'with a question and a relic it is submitted');
  note((await call(A, 'PATCH', `/island/pins/${pin.pin_id}`, { relic_name: 'Changed' })).status === 409, 'and the relic cannot be changed while it waits');

  console.log('== the teacher sees the relic with the piece');
  const queue = await call(T, 'GET', '/teacher/island/queue?period=Test');
  const qp = queue.pins.find(p => p.pin_id === pin.pin_id);
  note(qp && qp.relic && qp.relic.name === RELIC.relic_name && qp.relic.line === RELIC.relic_line && qp.submit_problem === null, 'Island Approvals lists the piece with its relic');
  const dash = await call(T, 'GET', '/teacher/dashboard?period=Test');
  const w = (dash.waiting || []).find(x => x.kind === 'piece' && x.id === pin.pin_id);
  note(w && w.relic && w.relic.name === RELIC.relic_name && w.relic.line === RELIC.relic_line, 'the dashboard\'s "Waiting on you" has the relic too');
  // Before approval a crewmate sees nothing of it
  let viewB = await call(Bt, 'GET', '/island/view/' + idA);
  note(!viewB.pins.some(p => p.pin_id === pin.pin_id) && viewB.relics_here.total === 0, 'a crewmate sees neither the piece nor a relic before it is approved');
  r = await call(Bt, 'POST', `/relics/pins/${pin.pin_id}/answer`, { answer_index: 1 });
  note(r.status === 404, 'and cannot answer for it');
  r = await call(T, 'POST', `/teacher/island/pins/${pin.pin_id}/review`, { action: 'approve' });
  note(r.pin.status === 'published' && r.pin.relic.earned_by === 0, 'the teacher approves the piece, relic and all');
  m = await me(A);
  note(m.relics.made.length === 1 && m.relics.made[0].name === RELIC.relic_name && m.relics.made[0].earned_by === 0 && m.relics.made[0].piece === 'The Argonauts\' Shield', 'the author\'s shelf lists the relic the piece leaves; no reader holds it yet');
  r = await call(A, 'POST', `/relics/pins/${pin.pin_id}/answer`, { answer_index: 1 });
  note(r.status === 400 && /your own piece/.test(r.error), 'the author cannot earn their own relic');

  console.log('== a crewmate answers on the piece (Test Period: two tries, then shown and given)');
  viewB = await call(Bt, 'GET', '/island/view/' + idA);
  let vp = viewB.pins.find(p => p.pin_id === pin.pin_id);
  note(vp.has_relic === true && vp.relic_held === false && vp.relic === null && vp.challenge && vp.challenge.prompt === 'Which bird is on the shield?' && vp.challenge.options.length === 3 && vp.challenge.correct_index === undefined && vp.question === undefined,
    'the crewmate is told a relic waits and is given the question, without the answer or the relic\'s name');
  note(viewB.relics_here.held === 0 && viewB.relics_here.total === 1, 'the island says: 0 of 1 relics held');
  note((await call(Bt, 'POST', `/relics/pins/${pin.pin_id}/answer`, { answer_index: 9 })).status === 400, 'an answer that is not one of the choices is refused');
  r = await call(Bt, 'POST', `/relics/pins/${pin.pin_id}/answer`, { answer_index: 0 });
  note(r.status === 200 && r.correct === false && r.shown === false && r.earned === false && r.relic_held === false && r.challenge.misses === 1 && r.challenge.wait_seconds === 0 && r.challenge.correct_index === undefined, 'first miss: no relic, no answer shown, try again at once');
  r = await call(Bt, 'POST', `/relics/pins/${pin.pin_id}/answer`, { answer_index: 2 });
  note(r.correct === false && r.shown === true && r.earned === true && r.relic_held === true && r.relic.name === RELIC.relic_name && r.relic.line === RELIC.relic_line && r.challenge === null, 'second miss: the answer is shown and the relic is given anyway (the testing rule)');
  r = await call(Bt, 'POST', `/relics/pins/${pin.pin_id}/answer`, { answer_index: 1 });
  note(r.already === true && r.relic_held === true, 'answering again changes nothing');
  viewB = await call(Bt, 'GET', '/island/view/' + idA);
  vp = viewB.pins.find(p => p.pin_id === pin.pin_id);
  note(vp.relic_held && vp.relic.name === RELIC.relic_name && vp.challenge === null && viewB.relics_here.held === 1 && viewB.relics_here.total === 1, 'the crewmate now sees the relic by name: 1 of 1 held on that island');
  const mineB = await call(Bt, 'GET', '/relics/mine');
  note(mineB.held_count === 1 && mineB.held.length === 1 && mineB.held[0].owner_name === 'Student A' && mineB.held[0].relics[0].name === RELIC.relic_name, 'it is in the crewmate\'s collection, under Student A\'s island');
  note((await me(A)).relics.made[0].earned_by === 1, 'and the author is told one reader holds it');
  note((await call(T, 'GET', '/relics/mine')).status === 403, 'the collection is for students');

  console.log('== a visitor from another crew answers inside a voyage visit');
  await call(T, 'POST', '/teacher/voyage/settings', { class_period: 'Test', mode: 'voyage' });
  await call(T, 'POST', '/teacher/voyage/tokens', { alliance_id: 2, delta: 3 });
  let viewC = await call(C, 'GET', '/island/view/' + idA);
  vp = viewC.pins.find(p => p.pin_id === pin.pin_id);
  note(vp.locked === true && vp.has_relic === true && vp.relic === undefined && vp.challenge === undefined && viewC.relics_here.total === 1 && viewC.relics_here.held === 0, 'before visiting, a visitor sees only that the piece leaves a relic');
  note((await call(C, 'POST', `/relics/pins/${pin.pin_id}/answer`, { answer_index: 1 })).status === 404, 'and cannot answer without visiting');
  let v = await call(C, 'POST', '/voyage/visits', { pin_id: pin.pin_id });
  note(v.visit && v.visit.relic && v.visit.relic.has_relic === true && v.visit.relic.held === false && v.visit.relic.name === undefined && v.visit.pin.challenge === null, 'the visit says a relic waits; the question is asked in the visit, not beside it');
  note((await call(C, 'POST', `/relics/pins/${pin.pin_id}/answer`, { answer_index: 1 })).status === 409, 'while the visit is open the question is answered in the visit');
  r = await call(C, 'POST', `/voyage/visits/${v.visit.visit_id}/answer`, { answer_index: 1 });
  note(r.correct === true && r.revealed === false && r.relic_earned === true && r.visit.relic.held === true && r.visit.relic.name === RELIC.relic_name && r.visit.step === 'respond', 'a right answer earns the relic, and the visit moves on to the response');
  r = await call(C, 'POST', `/voyage/visits/${v.visit.visit_id}/complete`, { response_text: 'The owl on the shield made me think of Athena helping Jason.' });
  note(r.visit.status === 'completed' && r.visit.pin.relic_held === true && r.visit.pin.relic.name === RELIC.relic_name, 'the finished visit still shows the relic');
  note((await call(C, 'GET', '/relics/mine')).held_count === 1 && (await me(A)).relics.made[0].earned_by === 2, 'the visitor holds it too: two readers now');

  console.log('== a piece whose quest makes the relic optional, and a finale piece');
  await call(T, 'POST', '/teacher/force-pass-quiz', { student_name: 'Student B', class_period: 'Test', portal_id: 1, score: 9, total_questions: 10 });
  const pandora = (await me(Bt)).quests.find(q => q.title.includes('Pandora'));
  const p2 = (await call(Bt, 'POST', '/island/pins', { quest_id: pandora.quest_id, x_pct: 60, y_pct: 30 })).pin;
  note(p2.relic && p2.relic.need === 'optional', 'a sample quest\'s piece has an optional relic');
  await call(Bt, 'PATCH', `/island/pins/${p2.pin_id}`, { title: 'Shrine of B', body: words(85) });
  await call(Bt, 'PUT', `/island/pins/${p2.pin_id}/question`, { prompt: 'What stayed in the jar?', options: ['Hope', 'Gold'], correct_index: 0 });
  await call(Bt, 'PATCH', `/island/pins/${p2.pin_id}`, { relic_name: 'The Jar Lid' });
  r = await call(Bt, 'POST', `/island/pins/${p2.pin_id}/submit`);
  note(r.status === 400 && /one line/.test(r.error), 'an optional relic that is half written still blocks Submit');
  await call(Bt, 'PATCH', `/island/pins/${p2.pin_id}`, { relic_name: '' });
  r = await call(Bt, 'POST', `/island/pins/${p2.pin_id}/submit`);
  note(r.status === 200 && r.pin.status === 'submitted', 'left empty, the piece is submitted without one');
  await call(T, 'POST', `/teacher/island/pins/${p2.pin_id}/review`, { action: 'approve' });
  const idB = (await me(Bt)).student.student_id;
  const viewA = await call(A, 'GET', '/island/view/' + idB);
  vp = viewA.pins.find(p => p.pin_id === p2.pin_id);
  note(vp.has_relic === false && vp.challenge === null && viewA.relics_here.total === 0, 'a piece with no relic offers no question to a crewmate');
  note((await call(A, 'POST', `/relics/pins/${p2.pin_id}/answer`, { answer_index: 0 })).status === 409, 'and answering it earns nothing');
  const guardian = (await me(A)).quests.find(q => q.title.includes('Guardian'));
  const p3 = (await call(A, 'POST', '/island/pins', { quest_id: guardian.quest_id, x_pct: 20, y_pct: 70 })).pin;
  r = await call(A, 'PATCH', `/island/pins/${p3.pin_id}`, { title: 'The Gate Keeper', relic_name: 'Should not stick', relic_line: 'this is not kept at all' });
  note(p3.relic === null && r.pin.relic === null && r.pin.title === 'The Gate Keeper', 'a guardian has no relic, and one sent for it is not kept');

  console.log('== a real class period plays under the live rule');
  const stamp = Date.now();
  const fresh = async (name) => { const email = `stuP9${name}${stamp}@test.local`;
    await call(null, 'POST', '/auth/student/register', { name: `P9 ${name} ${stamp}`, email, password: ENV.PASSWORD, class_period: '1st' });
    const tok = await login('student', email); return { tok, id: (await me(tok)).student.student_id }; };
  const Y = await fresh('Y'), Z = await fresh('Z'), W = await fresh('W');
  const made = await call(Y.tok, 'POST', '/alliance/create', { alliance_name: 'P9 Crew ' + stamp });
  for (const s of [Z, W]) {
    await call(Y.tok, 'POST', '/alliance/invite', { invited_student_id: s.id });
    const inv = (await (await fetch(B + '/student/invitations', { headers: { Authorization: 'Bearer ' + s.tok } })).json())[0];
    await call(s.tok, 'POST', '/alliance/respond-invitation', { invitation_id: inv.invitation_id, accept: true });
  }
  const shieldY = await quest(Y.tok, 'The Crew Shield');
  note((made.alliance || made.success) && shieldY && shieldY.unlocked, 'three students in period 1st are a crew, and the Crew Shield is open to them');
  const py = (await call(Y.tok, 'POST', '/island/pins', { quest_id: shieldY.quest_id, x_pct: 50, y_pct: 50 })).pin;
  await call(Y.tok, 'PATCH', `/island/pins/${py.pin_id}`, { title: 'Shield of the First', body: 'A trident for Poseidon, who shook our island.', relic_name: 'The Coral Trident', relic_line: 'A trident of red coral from the sea floor.' });
  await call(Y.tok, 'PUT', `/island/pins/${py.pin_id}/question`, { prompt: 'Whose sign is on the shield?', options: ['Poseidon', 'Hermes'], correct_index: 0 });
  r = await call(Y.tok, 'POST', `/island/pins/${py.pin_id}/submit`);
  note(r.status === 200 && r.pin.status === 'submitted', 'the piece is submitted with its relic');
  await call(T, 'POST', `/teacher/island/pins/${py.pin_id}/review`, { action: 'approve' });
  r = await call(Z.tok, 'POST', `/relics/pins/${py.pin_id}/answer`, { answer_index: 1 });
  note(r.status === 200 && r.correct === false && r.shown === false && r.earned === false && r.wait_seconds === 180 && r.challenge.wait_seconds > 170 && r.challenge.correct_index === undefined && r.relic === null, 'a miss: no relic, nothing shown, and a 3-minute wait');
  r = await call(Z.tok, 'POST', `/relics/pins/${py.pin_id}/answer`, { answer_index: 0 });
  note(r.status === 429 && /Read the piece again/.test(r.error) && r.wait_seconds > 170, `trying again at once, even with the right answer, is refused: "${r.error}"`);
  r = await call(Z.tok, 'POST', `/relics/pins/${py.pin_id}/answer`, { answer_index: 1 });
  note(r.status === 429, 'a second wrong answer during the wait is not counted and shows nothing');
  const viewZ = await call(Z.tok, 'GET', '/island/view/' + Y.id);
  vp = viewZ.pins.find(p => p.pin_id === py.pin_id);
  note(vp.relic_held === false && vp.relic === null && vp.challenge.wait_seconds > 160 && vp.challenge.closed === false && vp.challenge.correct_index === undefined && (await call(Z.tok, 'GET', '/relics/mine')).held_count === 0, 'coming back to the piece shows the wait, not the answer; nothing is in the collection');
  r = await call(W.tok, 'POST', `/relics/pins/${py.pin_id}/answer`, { answer_index: 0 });
  note(r.correct === true && r.earned === true && r.relic.name === 'The Coral Trident' && (await call(W.tok, 'GET', '/relics/mine')).held_count === 1, 'another crewmate who answers correctly the first time receives the relic');

  console.log('== the Test Period reset clears Test Period\'s relics and nobody else\'s');
  r = await call(T, 'POST', '/teacher/island/reset-test', { confirm_period: 'Test' });
  note(r.reset && r.cleared.island_relics === 2, 'the reset reports two relics cleared (the crewmate\'s and the visitor\'s)');
  note((await call(Bt, 'GET', '/relics/mine')).held_count === 0 && (await call(C, 'GET', '/relics/mine')).held_count === 0 && (await me(A)).relics.made.length === 0, 'Test Period students hold none, and their pieces are gone');
  note((await call(W.tok, 'GET', '/relics/mine')).held_count === 1 && (await me(Y.tok)).relics.made.length === 1, 'the relic earned in period 1st is untouched');

  console.log(`\nPROBLEMS (${problems.length})`); problems.forEach(p => console.log('  - ' + p));
  process.exit(problems.length ? 1 : 0);
})().catch(e => { console.log('CRASH', e); process.exit(1); });
