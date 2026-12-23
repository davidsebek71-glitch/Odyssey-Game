// Launch set P9, browser test: the relic boxes in a draft, the relic on both of the teacher's
// approval screens, a crewmate earning it on the piece, a visitor earning it in a voyage visit,
// the shelf on the island's home screen, and the wait a real class period gets after a miss.
const ENV = require('../lib/env');
const { chromium } = require('playwright');
const SC = ENV.SHOTS + '/p9_shots';
require('fs').mkdirSync(SC, { recursive: true });
const B = ENV.BASE;
const call = async (t, m, p, b) => (await fetch(B + '/api' + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, body: b ? JSON.stringify(b) : undefined })).json();
const login = async (k, e) => (await call(null, 'POST', `/auth/${k}/login`, { email: e, password: ENV.PASSWORD })).token;
const results = []; const check = (ok, m) => { results.push((ok ? '✓ ' : '✗ ') + m); };
const MAP = 'data:image/png;base64,' + require('fs').readFileSync(ENV.REPO + '/public/images/classical/Psyche/palace_bg.png').toString('base64');

(async () => {
  const T = await login('teacher', 'teacher@test.local'), A = await login('student', 'stuA@test.local'), Bt = await login('student', 'stuB@test.local'), C = await login('student', 'stuC@test.local');
  await call(T, 'POST', '/teacher/island/reset-test', { confirm_period: 'Test' });
  await call(T, 'POST', '/teacher/home', { class_period: 'Test', island_home: true });
  await call(T, 'POST', '/teacher/voyage/settings', { class_period: 'Test', mode: 'build', tokens_per_publish: 2, visit_cap: 5, visitor_points: 5, author_points: 3, min_response_words: 5 });
  for (const tok of [A, Bt, C]) await call(tok, 'POST', '/student/upload-map', { map_image: MAP });
  const meA = await call(A, 'GET', '/island/me'), idA = meA.student.student_id;
  const shield = meA.quests.find(q => q.title === 'The Crew Shield');
  const pin = (await call(A, 'POST', '/island/pins', { quest_id: shield.quest_id, x_pct: 40, y_pct: 40 })).pin;
  await call(A, 'PATCH', `/island/pins/${pin.pin_id}`, { title: 'The Argonauts\' Shield', body: 'Our shield shows an owl because Athena guided the Argo.' });
  await call(A, 'PUT', `/island/pins/${pin.pin_id}/question`, { prompt: 'Which bird is on the shield?', options: ['An eagle', 'An owl', 'A crow'], correct_index: 1 });

  const br = await chromium.launch();
  const pages = [];
  async function open(tok, type, url, viewport = { width: 1280, height: 900 }) {
    const ctx = await br.newContext({ viewport }); const p = await ctx.newPage(); p.setDefaultTimeout(15000);
    p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') p.errs.push(m.text()); });
    p.on('dialog', d => d.accept());
    await p.goto(B + '/index.html'); await p.evaluate(([t, ty]) => { localStorage.setItem('token', t); localStorage.setItem('userType', ty);
      if (ty === 'teacher') localStorage.setItem('user', JSON.stringify({ name: 'Test Teacher', type: 'teacher' })); }, [tok, type]);
    await p.goto(B + url); pages.push(p); return p;
  }

  // ── The author's draft: the relic boxes, and Submit held back until they are filled
  const draft = await open(A, 'student', '/island.html?pin=' + pin.pin_id);
  await draft.waitForSelector('#relic-editor');
  check(/The relic this piece leaves/.test(await draft.textContent('#relic-editor')) && !/\(optional\)/.test(await draft.textContent('#relic-editor')) && /A reader who answers your question correctly receives this relic/.test(await draft.textContent('#relic-editor')),
    'the draft has a relic section under the question, and says a reader earns it by answering');
  check((await draft.isDisabled('#submit-btn')) && (await draft.textContent('#why-not')) === 'Name the relic this piece leaves behind.', 'Submit is held back: "Name the relic this piece leaves behind."');
  await draft.fill('#f-relic-name', 'The Bronze Owl');
  check((await draft.isDisabled('#submit-btn')) && /one line on what the relic is/.test(await draft.textContent('#why-not')), 'with a name only, it asks for the line');
  await draft.fill('#f-relic-line', 'A small owl that Athena left on the shield.');
  check(!(await draft.isDisabled('#submit-btn')) && (await draft.textContent('#why-not')) === '' && /^9 \/ 25 words at most$/.test(await draft.textContent('#relic-count')), 'with both written, Submit opens and the line shows its word count');
  await draft.screenshot({ path: `${SC}/1-draft-relic.png`, fullPage: true });
  await draft.click('#submit-btn');
  await draft.waitForFunction(() => /Waiting for teacher approval/.test(document.getElementById('panel').textContent));
  const saved = (await call(A, 'GET', `/island/pins/${pin.pin_id}`)).pin;
  check(saved.status === 'submitted' && saved.relic.name === 'The Bronze Owl' && saved.relic.line === 'A small owl that Athena left on the shield.', 'the piece is submitted with the relic that was typed');
  check(/The Bronze Owl/.test(await draft.textContent('#relic-own')) && (await draft.locator('#relic-editor').count()) === 0, 'while it waits, the author sees the relic and can no longer change it');

  // ── The teacher: the relic on the dashboard and in Island Approvals
  const t = await open(T, 'teacher', '/teacher.html', { width: 1366, height: 900 });
  await t.waitForSelector('#th-waiting .th-wait');
  const row = t.locator('.th-wait[data-kind="piece"][data-student="Student A"]');
  await row.locator('.th-read').click();
  await t.waitForSelector('.th-relic');
  check((await row.locator('.th-relic').textContent()) === '🏺 Relic: The Bronze Owl. A small owl that Athena left on the shield.', 'the dashboard\'s Read shows the relic under the writing');
  await t.screenshot({ path: `${SC}/2-dashboard-relic.png`, fullPage: false });
  const rv = await open(T, 'teacher', '/island_review.html?period=Test', { width: 1366, height: 1000 });
  await rv.waitForSelector('.q.relic');
  const card = rv.locator('.card', { hasText: 'The Argonauts\' Shield' });
  check(/Relic \(approved with the piece\): The Bronze Owl\. A small owl that Athena left on the shield\./.test(await card.locator('.q.relic').textContent()), 'Island Approvals shows the relic beside the question, to be approved with the piece');
  await rv.screenshot({ path: `${SC}/3-review-relic.png`, fullPage: true });
  await card.locator('.btn.approve').click();
  await rv.waitForFunction(() => /Published/.test(document.body.textContent));
  check((await call(A, 'GET', `/island/pins/${pin.pin_id}`)).pin.status === 'published', 'the teacher approves it there');

  // ── A crewmate earns the relic on the piece
  const mate = await open(Bt, 'student', `/island.html?student=${idA}`);
  await mate.waitForSelector('#relics-here');
  check(/You hold 0 of the 1 relic on this island\. Open a piece and answer its question to earn its relic\./.test(await mate.textContent('#relics-here')), 'a crewmate on the island is told: 0 of the 1 relic held');
  await mate.goto(B + `/island.html?student=${idA}&pin=${pin.pin_id}`);
  await mate.waitForSelector('#relic-reader .relic-opt');
  check(/Earn this piece's relic/.test(await mate.textContent('#relic-reader')) && /Which bird is on the shield\?/.test(await mate.textContent('#relic-reader')) && (await mate.locator('.relic-opt').count()) === 3 && !/Bronze Owl/.test(await mate.textContent('#panel')),
    'the published piece offers the question, and does not name the relic yet');
  await mate.screenshot({ path: `${SC}/4-crewmate-question.png`, fullPage: true });
  await mate.locator('.relic-opt', { hasText: 'An eagle' }).click();
  await mate.waitForFunction(() => document.querySelectorAll('.relic-opt:not([disabled])').length === 3);
  check((await mate.locator('#relic-held').count()) === 0, 'a wrong answer earns nothing; the choices open again (Test Period\'s rule)');
  await mate.locator('.relic-opt', { hasText: 'An owl' }).click();
  await mate.waitForSelector('#relic-held');
  check(/The Bronze Owl/.test(await mate.textContent('#relic-held')) && /A small owl that Athena left on the shield\./.test(await mate.textContent('#relic-held')) && /Right! The relic is yours\./.test(await mate.textContent('#relic-msg')) && (await mate.locator('.relic-opt').count()) === 0,
    'the right answer: "The relic is yours", and the relic is shown by name');
  await mate.screenshot({ path: `${SC}/5-crewmate-relic.png`, fullPage: true });
  await mate.goto(B + `/island.html?student=${idA}`);
  await mate.waitForSelector('#relics-here');
  check(/You hold every relic on this island \(1\)\./.test(await mate.textContent('#relics-here')), 'back on the island: every relic held');

  // ── A visitor from another crew earns it inside a voyage visit
  await call(T, 'POST', '/teacher/voyage/settings', { class_period: 'Test', mode: 'voyage' });
  await call(T, 'POST', '/teacher/voyage/tokens', { alliance_id: 2, delta: 3 });
  const vis = await open(C, 'student', `/island.html?student=${idA}&pin=${pin.pin_id}`);
  await vis.waitForSelector('#start-visit');
  await vis.click('#start-visit');
  await vis.waitForSelector('#relic-waits');
  check(/This piece leaves a relic for a reader who answers its question\./.test(await vis.textContent('#relic-waits')) && (await vis.locator('#relic-reader').count()) === 0, 'in a visit the piece says a relic waits, and the visit asks the question');
  await vis.locator('.opt', { hasText: 'A crow' }).click();
  await vis.waitForFunction(() => /Not quite/.test((document.getElementById('answer-msg') || {}).textContent || ''));
  await vis.locator('.opt', { hasText: 'An eagle' }).click();
  await vis.waitForSelector('#relic-held');
  check(/The answer is "An owl"\. You can keep going\./.test(await vis.textContent('#answer-msg')) && /The Bronze Owl/.test(await vis.textContent('#relic-held')) && (await vis.locator('#resp').count()) === 1, 'two misses in Test Period: the answer is shown, the relic is given, and the response box opens');
  await vis.screenshot({ path: `${SC}/6-visit-relic.png`, fullPage: true });

  // ── The author's shelf, and the collector's
  const home = await open(A, 'student', '/island.html');
  await home.waitForSelector('#relics-shelf');
  check(/The Bronze Owl: A small owl that Athena left on the shield\./.test(await home.textContent('#relics-made')) && /from "The Argonauts' Shield"; 2 readers hold it/.test(await home.textContent('#relics-made')), 'the author\'s island lists the relic the piece leaves and says 2 readers hold it');
  await home.screenshot({ path: `${SC}/7-author-shelf.png`, fullPage: true });
  const own = await open(Bt, 'student', '/island.html');
  await own.waitForSelector('#relics-shelf');
  check(/Student A's island: The Bronze Owl/.test(await own.textContent('#relics-held')), 'the crewmate\'s own island lists the relic under "earned on other islands"');
  const done = await open(A, 'student', '/island.html?pin=' + pin.pin_id);
  await done.waitForSelector('#relic-earned-by');
  check((await done.textContent('#relic-earned-by')) === '2 readers have earned it.', 'opening the published piece tells the author the same');

  // ── A real class period: after a miss the choices close for the wait, and nothing is shown
  const stamp = Date.now();
  const fresh = async name => { const email = `stuP9u${name}${stamp}@test.local`;
    await call(null, 'POST', '/auth/student/register', { name: `P9u ${name} ${stamp}`, email, password: ENV.PASSWORD, class_period: '1st' });
    const tok = await login('student', email); return { tok, id: (await call(tok, 'GET', '/island/me')).student.student_id }; };
  const Y = await fresh('Y'), Z = await fresh('Z');
  await call(Y.tok, 'POST', '/alliance/create', { alliance_name: 'P9u Crew ' + stamp });
  await call(Y.tok, 'POST', '/alliance/invite', { invited_student_id: Z.id });
  const inv = (await call(Z.tok, 'GET', '/student/invitations'))[0];
  await call(Z.tok, 'POST', '/alliance/respond-invitation', { invitation_id: inv.invitation_id, accept: true });
  for (const s of [Y, Z]) await call(s.tok, 'POST', '/student/upload-map', { map_image: MAP });
  const sy = (await call(Y.tok, 'GET', '/island/me')).quests.find(q => q.title === 'The Crew Shield');
  const py = (await call(Y.tok, 'POST', '/island/pins', { quest_id: sy.quest_id, x_pct: 50, y_pct: 50 })).pin;
  await call(Y.tok, 'PATCH', `/island/pins/${py.pin_id}`, { title: 'Shield of the First', body: 'A trident for Poseidon, who shook our island.', relic_name: 'The Coral Trident', relic_line: 'A trident of red coral from the sea floor.' });
  await call(Y.tok, 'PUT', `/island/pins/${py.pin_id}/question`, { prompt: 'Whose sign is on the shield?', options: ['Poseidon', 'Hermes'], correct_index: 0 });
  await call(Y.tok, 'POST', `/island/pins/${py.pin_id}/submit`);
  await call(T, 'POST', `/teacher/island/pins/${py.pin_id}/review`, { action: 'approve' });
  const live = await open(Z.tok, 'student', `/island.html?student=${Y.id}&pin=${py.pin_id}`);
  await live.waitForSelector('#relic-reader .relic-opt');
  await live.locator('.relic-opt', { hasText: 'Hermes' }).click();
  await live.waitForSelector('#relic-wait');
  check(/Not quite\. Read the piece again\. You can try once more in about 3 minutes\./.test(await live.textContent('#relic-wait')) && (await live.locator('.relic-opt:not([disabled])').count()) === 0 && (await live.locator('.relic-opt.right').count()) === 0 && !/Coral Trident/.test(await live.textContent('#panel')),
    'in period 1st a miss closes the choices for about 3 minutes; the answer and the relic are not shown');
  await live.screenshot({ path: `${SC}/8-live-wait.png`, fullPage: true });
  await live.reload(); await live.waitForSelector('#relic-wait');
  check((await live.locator('.relic-opt:not([disabled])').count()) === 0, 'reloading the page does not get around the wait');

  const errs = pages.flatMap(p => p.errs);
  check(errs.length === 0, `no page errors${errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''}`);
  await br.close();
  await call(T, 'POST', '/teacher/island/reset-test', { confirm_period: 'Test' });
  console.log(results.join('\n'));
  const failed = results.filter(r => r.startsWith('✗')).length;
  console.log(`\n${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(1); });
