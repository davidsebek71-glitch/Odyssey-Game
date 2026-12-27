// Work credits, browser test: the teacher pastes a Classroom grades sheet, says what the work is, checks the
// list, approves it, and the student's island card shows the Comprehension Connection done.
const ENV = require('../lib/env');
const { chromium } = require('playwright');
const SC = ENV.SHOTS + '/credits_shots';
require('fs').mkdirSync(SC, { recursive: true });
const B = ENV.BASE;
const call = async (t, m, p, b) => (await fetch(B + '/api' + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, body: b ? JSON.stringify(b) : undefined })).json();
const login = async (k, e) => (await call(null, 'POST', `/auth/${k}/login`, { email: e, password: ENV.PASSWORD })).token;
const results = []; const check = (ok, m) => { results.push((ok ? '✓ ' : '✗ ') + m); };

(async () => {
  const T = await login('teacher', 'teacher@test.local'), A = await login('student', 'stuA@test.local'), Bt = await login('student', 'stuB@test.local');
  await call(T, 'POST', '/teacher/island/reset-test', { confirm_period: 'Test' });
  await call(T, 'POST', '/teacher/home', { class_period: 'Test', island_home: true });
  const nameB = (await call(Bt, 'GET', '/island/me')).student.name, [firstB, ...restB] = nameB.split(' ');
  // A sheet in the shape Classroom downloads: a header, a Date row, a Points row, then one row per student
  const SHEET = ['Last Name,First Name,Email Address,"Zeus: Comprehension Connection"', 'Date,,,2027-01-12', 'Points,,,12', 'Tester,Stu,stuA@test.local,9', `"${restB.join(' ')}",${firstB},,12`, 'Stranger,A,nobody@test.local,10', 'Late,Lee,stuC@test.local,'].join('\n');

  const br = await chromium.launch();
  const pages = [];
  async function open(tok, type, url) {
    const ctx = await br.newContext({ viewport: { width: 1280, height: 900 } }); const p = await ctx.newPage(); p.setDefaultTimeout(15000);
    p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') p.errs.push(m.text()); });
    await p.goto(B + '/index.html'); await p.evaluate(([t, ty]) => { localStorage.setItem('token', t); localStorage.setItem('userType', ty);
      if (ty === 'teacher') localStorage.setItem('user', JSON.stringify({ name: 'Test Teacher', type: 'teacher' })); }, [tok, type]);
    await p.goto(B + url); pages.push(p); return p;
  }

  const t = await open(T, 'teacher', '/teacher.html');
  await t.waitForSelector('#th-open-toolbox'); await t.click('#th-open-toolbox');
  const linkText = await t.textContent('a[href="/work_credit.html"]');
  await t.click('a[href="/work_credit.html"]'); await t.waitForSelector('#kind option', { state: 'attached' });
  check((await t.locator('#kind option').allTextContents()).join() === 'Comprehension Connection,Side quest,Membean,Citizenship' && (await t.locator('#preview-card').isHidden()) && /Bring in scores from Classroom or paper/.test(linkText), 'the Toolbox has a link to the scores page, which offers four kinds of work');
  await t.selectOption('#period', 'Test');
  await t.selectOption('#item', 'zeus');
  check(/"Zeus" is worth 15 points in the game\./.test(await t.textContent('#worth')), 'choosing the work says what it is worth');
  await t.click('#check');
  check(/No student rows were found/.test(await t.textContent('#check-msg')), 'checking with no sheet says what is missing');
  await t.fill('#sheet', SHEET);
  check((await t.inputValue('#out-of')) === '12' && /4 student rows found/.test(await t.textContent('#read-line')) && (await t.locator('#col-score option').allTextContents()).join() === 'Zeus: Comprehension Connection' && /turned into points out of 15/.test(await t.textContent('#worth')),
    'a pasted Classroom sheet is read: the score column, four student rows, and "out of 12" from its Points row');
  await t.click('#check'); await t.waitForSelector('#preview tbody tr');
  const rows = await t.locator('#preview tbody tr').evaluateAll(trs => trs.map(tr => tr.dataset.status + '|' + tr.children[3].textContent));
  check(rows.join() === 'new|11,new|15,no_match|,no_score|' && /2 to bring in/.test(await t.textContent('#count-will')) && /2 left out/.test(await t.textContent('#count-skip')) && (await t.textContent('#approve')) === 'Approve 2 scores',
    'the list shows who matched and what each score is worth, and what is left out and why');
  await t.screenshot({ path: `${SC}/1-check.png`, fullPage: true });
  await t.fill('#out-of', '10');
  check(await t.locator('#preview-card').isHidden(), 'changing anything above the list means checking it again');
  await t.fill('#out-of', '12'); await t.click('#check'); await t.waitForSelector('#preview tbody tr');
  await t.click('#approve'); await t.waitForSelector('#apply-msg .msg.good');
  await t.waitForFunction(() => /Nothing to approve/.test(document.getElementById('approve').textContent) && document.querySelectorAll('#history-table tbody tr').length === 2);   // the list is redrawn just after the message
  check(/Done\. 2 brought in, 0 changed, 0 already there, 2 left out\. 26 points given in all\./.test(await t.textContent('#apply-msg')) && /Nothing to approve/.test(await t.textContent('#approve')) && (await t.locator('#history-table tbody tr').count()) === 2 && /9 of 12/.test(await t.textContent('#history-table')),
    'approving brings them in, and the page then shows there is nothing left to approve and lists what was brought in');
  await t.screenshot({ path: `${SC}/2-approved.png`, fullPage: true });
  check((await call(A, 'GET', '/points/me')).balance === 11, 'the student has the points');

  const s = await open(A, 'student', '/island.html');
  await s.waitForSelector('#step-card-myths li[data-myth="zeus"]');
  const zeus = await s.textContent('#step-card-myths li[data-myth="zeus"]');
  check(/○ Quiz/.test(zeus) && /✓ Comprehension Connection/.test(zeus) && /○ Side quest: Three More Stories/.test(zeus) && !/One more thing/.test(await s.textContent('#step-card')), 'the island card names each item: the quiz, the Comprehension Connection (now done) and the side quest by its title');
  await s.locator('#step-card').screenshot({ path: `${SC}/3-card.png` });

  for (const p of pages) check(p.errs.length === 0, 'no page errors' + (p.errs.length ? ': ' + p.errs.join(' | ') : ''));
  await br.close();
  results.forEach(r => console.log(r));
  const failed = results.filter(r => r.startsWith('✗')).length;
  console.log(`\n${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch(e => { results.forEach(r => console.log(r)); console.log('CRASH', e); process.exit(1); });
