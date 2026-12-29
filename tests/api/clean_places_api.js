// Place 1 with a choice (routes/places.js, public/js/place_rules.js, content/places.json), on the page students get:
// the rules as pure functions; drafting, playing both actions, being built without waiting for the teacher;
// sending, returning and approving; a change to an approved place waiting for review; the teacher approving
// only the wording they read; who may build; the Test Period reset.
const ENV = require('../lib/env');
const R = require(ENV.REPO + '/public/js/place_rules');
const FILE = require(ENV.REPO + '/content/places.json');
const { loadQuizContent } = require(ENV.REPO + '/routes/quizzes');
const { nextStep } = require(ENV.REPO + '/lib/next_step');
const { CHOICE } = require('../lib/place-sample');
let bad = 0; const check = (ok, m) => { if (!ok) bad++; console.log((ok ? '✓ ' : '✗ ') + m); };
const call = async (t, m, p, b) => { const r = await fetch(ENV.API + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, body: b ? JSON.stringify(b) : undefined }); return { status: r.status, ...(await r.json().catch(() => ({}))) }; };
const login = async (k, e) => (await call(null, 'POST', `/auth/${k}/login`, { email: e, password: ENV.PASSWORD })).token;
const key = {}; loadQuizContent(ENV.REPO + '/content/quizzes.json').quizzes.forEach(q => q.questions.forEach(x => { key[x.id] = x; }));
const pass = async (tok, k) => { const s = await call(tok, 'POST', `/quizzes/${k}/start`); const answers = {}; s.attempt.questions.forEach(q => { answers[q.id] = key[q.id].correct_idx.slice(); });
  return call(tok, 'POST', `/quizzes/attempts/${s.attempt.attempt_id}/submit`, { answers }); };
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const many = (n, w) => Array.from({ length: n }, () => w || 'word').join(' ');

(async () => {
  // ── The rules, as pure functions
  const T = FILE.places['1'], ex = T.example, keys = c => c.filter(x => !x.ok).map(x => x.key).join();
  check(T.kind === 'choice' && T.story.min_words === 75 && T.story.max_words === 125 && T.result.min_words === 30 && T.result.max_words === 60, 'Place 1 is a choice: a story of 75 to 125 words and results of 30 to 60');
  check(T.sections.map(s => s.key).join() === 'location,story,choice,happens,discovery,mythology,play' && !/hint/i.test(JSON.stringify(T.sections)), 'seven parts in order, and no hint among them');
  check(keys(R.check(ex, T, { a: true, b: true })) === 'spot', 'the worked example passes every check but the spot on a map, which it does not have');
  check(keys(R.check(CHOICE, T, {})) === 'played' && keys(R.check(CHOICE, T, { a: true })) === 'played' && R.ready(CHOICE, T, { a: true, b: true }) && R.written(CHOICE, T), 'a finished place is ready only when both actions have been played');
  check(/what is different now/.test(T.remember.ask) && /Place 3/.test(T.remember.help) && T.remember.examples.length === 2 && /what is different afterwards/.test(T.sections.find(s => s.key === 'happens').help) && /Place 3/.test(T.sections.find(s => s.key === 'happens').help)
    && R.check(T.example, T, { a: true, b: true }).filter(c => !c.ok).map(c => c.key).join() === 'spot' && /what is different after the first action/.test(R.check({ ...CHOICE, a_remember: '' }, T, {}).find(c => c.key === 'remember').text),
    'each action is asked what is different afterwards, and told the line comes back at Place 3; the worked example still passes');
  check(/once more/.test(R.check(CHOICE, T, { b: true }).pop().text) && /twice/.test(R.check(CHOICE, T, {}).pop().text), 'the list says how many plays are left');
  check(keys(R.check({ ...CHOICE, story: many(74) }, T, {})) === 'story,played' && keys(R.check({ ...CHOICE, story: many(126) }, T, {})) === 'story,played' && /too long/.test(R.check({ ...CHOICE, story: many(126) }, T, {})[2].text), 'the story must be 75 to 125 words');
  check(keys(R.check({ ...CHOICE, b_action: ' pick up the SHUTTLE and mend the cloth! ' }, T, {})) === 'actions,played', 'two actions that differ only in capitals and punctuation are the same action');
  check(keys(R.check({ ...CHOICE, b_reason: '' }, T, {})) === 'reasons,played' && /second action/.test(R.check({ ...CHOICE, b_reason: '' }, T, {})[5].text), 'each action needs a reason, and the list says which one is missing');
  check(keys(R.check({ ...CHOICE, a_result: many(29) }, T, {})) === 'results,played' && keys(R.check({ ...CHOICE, b_result: many(61) }, T, {})) === 'results,played' && keys(R.check({ ...CHOICE, b_result: CHOICE.a_result }, T, {})) === 'results,played', 'each result is 30 to 60 words, and the two cannot be the same');
  check(keys(R.check({ ...CHOICE, a_remember: 'Gone.' }, T, {})) === 'remember,played' && keys(R.check({ ...CHOICE, discovery_line: '' }, T, {})) === 'discovery,played' && keys(R.check({ ...CHOICE, myth: 'Thor' }, T, {})) === 'myth,played' && keys(R.check({ ...CHOICE, borrowed: 'A spider.' }, T, {})) === 'myth,played', 'the island\'s memory, the discovery and what was borrowed are each checked');
  const dirty = R.tidy({ ...CHOICE, x: 430, y: 'up', tested: true, played: { a: true, b: true }, hint_text: 'x', story: 'a\u0000b', extra: { deep: 1 } });
  check(dirty.x === null && dirty.y === null && !('tested' in dirty) && !('played' in dirty) && !('hint_text' in dirty) && !('extra' in dirty) && dirty.story === 'ab', 'only the form\'s fields are stored, and "played" is never taken from the browser');
  check(R.playKey(CHOICE) === R.playKey({ ...CHOICE, x: 2, a_reason: 'Other.', borrowed: 'Other.', a_remember: 'Other.', story: CHOICE.story + '  ' }) && R.playKey(CHOICE) !== R.playKey({ ...CHOICE, a_result: CHOICE.a_result + ' More.' }), 'only a change a player would read asks for another play');
  check(R.changed(CHOICE, { ...CHOICE, story: CHOICE.story + ' More.', b_action: 'Run', x: 2 }).join() === 'the story,the second action,the spot on the map' && R.changed(CHOICE, CHOICE).length === 0, 'the parts that changed can be named');
  const pc = R.pieces(CHOICE.story), long = R.pieces(many(9, 'One two three four five six seven eight nine ten.'));
  check(pc.length === 3 && pc.flat().join(' ').split(/\s+/).length === 105 && long.length === 3 && long.every(p => R.count(p.join(' ')) <= 45), 'a story is read in short pieces, and a long paragraph is cut between sentences');
  check(/First action: Pick up/.test(R.summary(CHOICE)) && /What is different afterwards: The cloth is ruined/.test(R.summary(CHOICE)) && /Borrowed from Athena/.test(R.summary(CHOICE)), 'the teacher\'s reading has both actions, both results and the private lines');

  // ── Who may build
  const TT = await login('teacher', 'teacher@test.local'), A = await login('student', 'stuA@test.local'), B = await login('student', 'stuB@test.local'), X = await login('student', 'stuX@test.local');
  await call(TT, 'POST', '/teacher/island/reset-test', { confirm_period: 'Test' });
  await call(TT, 'POST', '/teacher/home', { class_period: 'Test', island_home: true });
  await call(TT, 'POST', '/teacher/quizzes/open', { class_period: 'Test', open: true, week: 1 });
  const credit = (item, score, mail) => call(TT, 'POST', '/teacher/credits/apply', { class_period: 'Test', kind: 'frame', item_key: item, out_of: 12, rows: [{ email: mail || 'stuA@test.local', score }] });
  const mine = () => call(A, 'GET', '/places/mine?map=1'), next = async () => (await call(A, 'GET', '/island/pulse')).next_step;
  check((await call(null, 'GET', '/places/mine')).status === 401 && (await call(TT, 'GET', '/places/mine')).status === 403 && (await call(A, 'GET', '/teacher/places?period=Test')).status === 403, 'a login is needed; the builder is for students and the reading for the teacher');
  check((await call(X, 'GET', '/places/mine')).open === false && (await call(X, 'PUT', '/places/mine/1', { data: CHOICE })).status === 403, 'a real class period is not open yet');
  let r = await mine();
  check(r.open && r.place === 1 && r.item === null && r.can_draft === false && r.total === 5 && r.built === 0 && r.template.kind === 'choice', 'a Test Period student gets the form, with nothing built');
  check((await call(A, 'PUT', '/places/mine/1', { data: CHOICE })).status === 403, 'Place 1 cannot be started before two quizzes are passed');
  check((await call(A, 'PUT', '/places/mine/2', { data: CHOICE })).status === 404, 'Place 2 cannot be built yet');
  await call(A, 'POST', '/student/upload-map', { map_image: PNG });
  await call(A, 'PUT', '/island/trouble', { body: 'A goddess tore the great weaving in two, and nothing made on my island has held together since.' });
  await call(A, 'POST', '/island/trouble/submit');
  const idA = (await call(A, 'GET', '/island/me')).student.student_id;
  check((await call(TT, 'POST', `/teacher/island/troubles/${idA}/review`, { action: 'approve' })).status === 200 && /tore the great weaving/.test((await mine()).trouble), 'the approved founding trouble comes with the form');
  await pass(A, 'zeus'); await pass(A, 'hera');

  // ── Drafting and playing
  r = await call(A, 'PUT', '/places/mine/1', { data: { place_name: 'The Loom House' } });
  check(r.status === 200 && r.item.status === 'draft' && r.item.left === 9 && !r.item.built && r.item.can_send === false, 'two quizzes passed: a draft saves, with nine things left on its list');
  check((await call(A, 'PUT', '/places/mine/1', { data: 'x' })).status === 400 && (await call(A, 'POST', '/places/mine/1/play', { choice: 'a' })).status === 400, 'an unfinished place cannot be played');
  r = await call(A, 'PUT', '/places/mine/1', { data: { ...CHOICE, played: { a: true, b: true } } });
  check(r.item.left === 0 && !r.item.tested && !r.item.built, 'a finished draft is not built until it is played');
  check((await call(A, 'POST', '/places/mine/1/play', { choice: 'c' })).status === 400, 'a play names one of the two actions');
  r = await call(A, 'POST', '/places/mine/1/play', { choice: 'a' });
  check(r.item.played.a && !r.item.played.b && !r.item.built && r.just_built === false, 'one action played: not built yet');
  r = await call(A, 'POST', '/places/mine/1/play', { choice: 'a' }); check(!r.item.built, 'playing the same action twice does not build it');
  // a change a player would read starts the count again; a change nobody reads does not
  r = await call(A, 'PUT', '/places/mine/1', { data: { ...CHOICE, a_reason: 'The spider looks as if it is asking you for help.' } }); check(r.item.played.a, 'changing a reason keeps the play');
  r = await call(A, 'PUT', '/places/mine/1', { data: { ...CHOICE, a_result: CHOICE.a_result + ' You hear it.' } }); check(!r.item.played.a, 'changing a result asks for the play again');
  await call(A, 'PUT', '/places/mine/1', { data: CHOICE });
  r = await call(A, 'POST', '/places/mine/1/play', { choice: 'b' });
  check(r.just_built === true && r.item.built && r.item.tested && r.item.status === 'draft' && r.built === 1 && !r.item.changed, 'both actions played: the place is built, with no teacher involved');
  r = await call(A, 'GET', '/island/me');
  check(r.week.places.built === 1 && r.week.place.has_live && r.week.place.kind === 'choice' && r.week.place.href === '/place_builder.html' && r.week.place.name === 'The Loom House' && r.week.place.x === 30, 'the island counts 1 of 5 places built and marks it on the map');
  let n = await next(); check(n.key === 'work_turn_in', 'the Next line goes back to the myth work: ' + n.text);
  r = await call(A, 'POST', '/places/mine/1/submit'); check(r.status === 403 && /built and saved/.test(r.error), 'sending waits for the myths: ' + r.error);
  check((await call(TT, 'GET', '/teacher/dashboard')).waiting.filter(w => w.kind === 'place').length === 0, 'nothing is waiting on the teacher');

  // ── Sending, returning, sending again
  await credit('zeus', 10); await credit('hera', 10);
  n = await next(); check(n.key === 'step_build' && /built\. Open it and send/.test(n.text), 'with two myths finished: ' + n.text);
  r = await call(A, 'POST', '/places/mine/1/submit'); check(r.item.status === 'submitted', 'now it can be sent');
  n = await next(); check(n.key === 'waiting' && /built and with your teacher/.test(n.text), n.text);
  let d = await call(TT, 'GET', '/teacher/dashboard'), w = d.waiting.find(x => x.kind === 'place');
  check(d.counts.places === 1 && w && w.title === 'The Loom House' && w.place === 1 && !w.is_change && /Second action: Leave the loom alone/.test(w.text) && /What happens: You slide the shuttle/.test(w.text) && w.version.length === 12, 'the teacher\'s dashboard has it, with both actions and both results to read');
  const id = w.id, review = (action, extra) => call(TT, 'POST', `/teacher/places/${id}/review`, { action, ...extra });
  check((await call(A, 'POST', `/teacher/places/${id}/review`, { action: 'approve', version: w.version })).status === 403, 'a student cannot review');
  check((await review('approve')).status === 409 && (await review('return', { version: w.version })).status === 400 && (await review('maybe', { version: w.version })).status === 400, 'approving needs the version that was read; returning needs a note');
  // the student changes it while the teacher has it open
  r = await call(A, 'PUT', '/places/mine/1', { data: { ...CHOICE, b_remember: 'The cloth is ruined and the spider stays behind in the dust.' } });
  check(r.item.built && !r.item.changed && r.item.status === 'submitted', 'a change nobody plays goes straight into the built place');
  r = await review('approve', { version: w.version }); check(r.status === 409 && r.changed === true && /changed this place after you opened it/.test(r.error), 'the teacher cannot approve wording they have not read: ' + r.error);
  w = (await call(TT, 'GET', '/teacher/dashboard')).waiting.find(x => x.kind === 'place'); check(/stays behind in the dust/.test(w.text), 'the dashboard shows the new wording');
  check((await review('return', { note: 'Say what the player sees first.', version: w.version })).status === 'returned', 'returned with a note');
  n = await next(); r = (await mine()).item;
  check(n.key === 'step_revise' && r.status === 'returned' && r.note === 'Say what the player sees first.' && r.built, 'the student sees the note; the place is still built');
  await call(A, 'PUT', '/places/mine/1', { data: CHOICE });
  r = await call(A, 'POST', '/places/mine/1/submit'); check(r.item.status === 'submitted' && r.item.note === '', 'sent again');
  await credit('zeus', 0); check((await call(A, 'POST', '/places/mine/1/submit')).status === 200, 'a score taken back does not stop a place that was sent before'); await credit('zeus', 10);
  w = (await call(TT, 'GET', '/teacher/dashboard')).waiting.find(x => x.kind === 'place');
  check((await review('approve', { version: w.version })).status === 'approved' && (await review('approve', { version: w.version })).status === 409, 'approved, once');
  r = (await mine()).item; check(r.status === 'approved' && r.is_approved && !r.unsent && !r.changed, 'the student sees it approved');
  check((await next()).key === 'caught_up', 'and the line moves on');

  // ── A change to an approved place waits for review
  const NEW = { ...CHOICE, a_result: CHOICE.a_result + ' The spider hums as it works.' };
  r = await call(A, 'PUT', '/places/mine/1', { data: NEW });
  check(r.item.status === 'approved' && r.item.changed && !r.item.unsent && !r.item.tested, 'an edit does not un-approve the place, and does not count until it is played');
  let list = (await call(TT, 'GET', '/teacher/places?period=Test')).places;
  check(list.length === 1 && list[0].status === 'approved' && !/hums as it works/.test(list[0].text), 'the teacher still has the approved wording');
  check((await call(A, 'POST', '/places/mine/1/submit')).item.status === 'approved', 'a change that has not been played cannot be sent');
  await call(A, 'POST', '/places/mine/1/play', { choice: 'a' }); r = await call(A, 'POST', '/places/mine/1/play', { choice: 'b' });
  check(r.just_built === false && r.item.status === 'approved' && r.item.unsent && !r.item.changed, 'played again: the change is built and waits to be sent');
  n = await next(); check(n.key === 'step_resend', n.text);
  check((await call(TT, 'GET', '/teacher/dashboard')).counts.places === 0, 'the teacher is not asked until the student sends it');
  r = await call(A, 'POST', '/places/mine/1/submit'); check(r.item.status === 'submitted' && r.item.is_approved, 'the change is sent');
  w = (await call(TT, 'GET', '/teacher/dashboard')).waiting.find(x => x.kind === 'place');
  check(w.is_change && /A change to a place you already approved/.test(w.text) && /Changed: what happens after the first action\./.test(w.text) && /hums as it works/.test(w.text), 'the teacher is told it is a change, and which part changed');
  check((await review('return', { note: 'The first version was stronger.' })).status === 'returned', 'the change is returned');
  r = (await mine()).item; check(r.status === 'returned' && r.is_approved, 'the approved version stands while the change is revised');
  await call(A, 'POST', '/places/mine/1/submit');
  w = (await call(TT, 'GET', '/teacher/dashboard')).waiting.find(x => x.kind === 'place'); await review('approve', { version: w.version });
  list = (await call(TT, 'GET', '/teacher/places?period=Test')).places;
  check(list[0].status === 'approved' && /hums as it works/.test(list[0].text) && !list[0].is_change && (await mine()).item.unsent === false, 'approved: the change is now the approved version');

  // ── Another student's place is their own
  await pass(B, 'zeus'); await pass(B, 'athena');
  r = await call(B, 'PUT', '/places/mine/1', { data: { ...CHOICE, place_name: 'The Salt Gate' } });
  check(r.item.place_id !== id && (await mine()).item.data.place_name === 'The Loom House' && (await call(B, 'GET', '/places/mine')).item.data.place_name === 'The Salt Gate', 'each student has their own Place 1');

  // ── The older step is left alone, and the classic page's line is unchanged
  check((await call(A, 'GET', '/steps/mine')).open === true && (await call(A, 'GET', '/steps/mine')).step === null, 'the older lock-and-riddle step is still there, untouched');
  const P = { kind: 'choice', unlocked: true, can_draft: true, can_send: true, need: 2, done: 2, unfinished: [], left: 0, has_live: true, changed: false, unsent: false };
  const Rd = { need: 2, done: 2, finished: true, quizzes_passed: 2, can_take: 0, must_wait: 0, unscored: [] }, line = step => nextStep({ clean: true, has_map: true, trouble: { status: 'approved', has_approved: true }, round: Rd, step }).text;
  check(/play both actions\.$/.test(line({ ...P, status: 'draft', has_live: false })) && /play both actions again/.test(line({ ...P, status: 'draft', changed: true })) && /3 things left/.test(line({ ...P, status: 'draft', has_live: false, left: 3 }))
    && /once two myths are finished/.test(line({ ...P, status: 'draft', can_send: false })) && /first choice/.test(line({ ...P, status: null, has_live: false })), 'the Next line has words for each stage of a choice place');

  // ── Test Period reset
  r = await call(TT, 'POST', '/teacher/island/reset-test', { confirm_period: 'Test' });
  check(r.cleared.island_places === 2 && (await mine()).item === null && (await call(TT, 'GET', '/teacher/places?period=Test')).places.length === 0, 'a Test Period reset clears the places');

  console.log(bad ? `${bad} failed` : 'all good');
  process.exit(bad ? 1 : 0);
})().catch(e => { console.log('CRASH', e); process.exit(1); });
