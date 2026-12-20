// The week 1 step template, API test: the template is served to the teacher only, and the checks
// (public/js/step_rules.js) hold a step back until it is complete, fair and tested.
const ENV = require('../lib/env');
const fs = require('fs');
const R = require(ENV.REPO + '/public/js/step_rules.js');
const B = ENV.API;
const call = async (t, m, p, b) => { const r = await fetch(B + p, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, body: b ? JSON.stringify(b) : undefined });
  let j = {}; try { j = await r.json(); } catch {} return { status: r.status, ...j }; };
const login = async (k, e) => (await call(null, 'POST', `/auth/${k}/login`, { email: e, password: ENV.PASSWORD })).token;
const problems = []; const note = (ok, msg) => { console.log((ok ? '  ✓ ' : '  ✗ ') + msg); if (!ok) problems.push(msg); };

(async () => {
  console.log('== the template file');
  const file = JSON.parse(fs.readFileSync(ENV.REPO + '/content/step_templates.json', 'utf8')), t = file.week1, ex = t.example;
  note(file.open_to === 'teacher' && file.hint.cost === 2 && file.hint.purse === 10 && file.hint.unit === 'coins', 'it is open to the teacher only; a hint costs 2 coins of a purse of 10');
  note(t.myths.join() === 'Zeus,Hera,Athena,Prometheus' && t.answer.max_words === 3 && t.story.min_words === 60 && t.hint_starters.length >= 3, 'week 1: the four week 1 myths, a story part of at least 60 words, an answer of up to three words, hint starters');
  const done = Object.assign({ x: 30, y: 40, tested: true }, ex);
  note(R.ready(done, t) && R.check(done, t).length === 11, 'the worked example in the file passes all eleven checks');

  console.log('== the checks, one at a time');
  const fails = (change, key) => { const c = R.check(Object.assign({}, done, change), t); const bad = c.filter(x => !x.ok).map(x => x.key); return bad.includes(key) ? c.find(x => x.key === key).text : null; };
  note(/Name this place/.test(fails({ place_name: ' ' }, 'place_name')), 'no name: "Name this place…"');
  note(/Tap your map/.test(fails({ x: null }, 'spot')), 'no spot on the map');
  note(/Choose the myth/.test(fails({ myth: 'Ares' }, 'myth')) && /Choose the myth/.test(fails({ borrowed: 'Fire.' }, 'myth')), 'a myth that is not this week\'s, or nothing said about what was borrowed');
  note(/at least 60 words \(you have 4\)/.test(fails({ story: 'It took my flock.' }, 'story')), 'a story part that is too short says how many words there are');
  note(/tap a word in your story part/.test(fails({ answer: '' }, 'answer')) && /has to be in your story part, word for word/.test(fails({ answer: 'goats' }, 'answer')) && /Keep the answer to 3 words/.test(fails({ answer: 'it took my flock' }, 'answer')), 'no answer, an answer that is not in the story part, and an answer that is too long');
  note(fails({ answer: 'Flock!' }, 'answer') === null && fails({ answer: 'my flock' }, 'answer') === null && /word for word/.test(fails({ answer: 'floc' }, 'answer')), 'capitals and punctuation do not matter; part of a word does not count');
  note(/gives the answer away/.test(fails({ question: 'Did the mountain take his flock or his house?' }, 'fair')), 'a question that contains the answer is refused');
  note(/Your hint gives the answer away/.test(fails({ hint_text: 'The answer is his flock of sheep.' }, 'hint')) && /Write a hint/.test(fails({ hint_text: 'Reread.' }, 'hint')), 'a hint that contains the answer, or is too short, is refused');
  note(/what the player carries forward/.test(fails({ carry_name: '' }, 'carry')) && /what the player carries forward/.test(fails({ carry_line: 'A stalk.' }, 'carry')), 'what the player carries needs a name and a line');
  note(/Think ahead/.test(fails({ plan: '' }, 'plan')), 'the author must say how it will be needed at the end');
  note(/open your own lock/.test(fails({ tested: false }, 'tested')) && !R.ready(Object.assign({}, done, { tested: false }), t), 'a step is not ready until its author has opened the lock');
  note(R.matches(' FLOCK. ', 'flock') && R.matches('the Flock', 'The flock') && !R.matches('flocks', 'flock') && !R.matches('', 'flock') && !R.matches('anything', ''), 'a player\'s answer is matched without capitals or punctuation, and must be the whole answer');

  console.log('== who can open it');
  const T = await login('teacher', 'teacher@test.local'), A = await login('student', 'stuA@test.local');
  note((await call(null, 'GET', '/practice/template')).status === 401, 'nobody without a login');
  let r = await call(A, 'GET', '/practice/template');
  note(r.status === 403 && r.error === 'The step builder is not open yet.', 'a student is told it is not open yet');
  r = await call(T, 'GET', '/practice/template');
  note(r.status === 200 && r.template.key === 'week1_lock' && r.hint.cost === 2 && r.template.example.answer === 'flock' && /island that tells a story/.test(r.template.goal), 'the teacher gets the template, the hint cost and the worked example');

  console.log(`\nPROBLEMS (${problems.length})`); problems.forEach(p => console.log('  - ' + p));
  process.exit(problems.length ? 1 : 0);
})().catch(e => { console.log('CRASH', e); process.exit(1); });
