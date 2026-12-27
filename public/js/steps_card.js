// ── The step card on a student's island (routes/steps.js, public/step_builder.html) ──────────────
// One box that says what this week's build is, what is left to unlock it, and where the student's
// step stands, with one button into the step builder. It asks the server once when the island opens
// and again when the student comes back to the tab. It shows nothing when steps are not switched on
// for the student's class period, or when the island being looked at is someone else's.
(function () {
  'use strict';
  var box = document.getElementById('step-card');
  var token = localStorage.getItem('token');
  if (!box || !token || localStorage.getItem('userType') === 'teacher') return;
  if (/[?&](student|view|owner)=/.test(location.search)) return;   // looking at another student's island

  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) { if (k === 'text') n.textContent = attrs[k]; else n.setAttribute(k, attrs[k]); });
    (kids || []).forEach(function (k) { if (k) n.appendChild(typeof k === 'string' ? document.createTextNode(k) : k); });
    return n;
  }
  var STATUS = {
    approved: 'Approved. This place is part of your island.',
    submitted: 'With your teacher.',
    playtest: 'With your crew for a play-test.',
    returned: 'Your teacher sent it back.',
    draft: ''
  };

  var tests = [];
  function draw(d) {
    if (!d || !d.open) { box.style.display = 'none'; return; }
    var kids = [el('strong', { id: 'step-card-title', text: 'This week: build the first place on your island' })];
    var u = d.unlock, s = d.step;
    if (!u.unlocked) {
      // A list, one myth to a line, each with its two parts
      var part = function (ok, label) { return el('span', { 'data-done': ok ? '1' : '0', style: 'display:inline-block;margin-right:18px;' + (ok ? 'color:#a9dcb4' : 'opacity:0.85'), text: (ok ? '✓ ' : '○ ') + label }); };
      kids.push(el('div', { id: 'step-card-lock', style: 'margin:6px 0 2px', text: 'To unlock it, finish ' + u.need + ' of these ' + u.gods.length + ' myths. You have finished ' + u.done + ' of ' + u.need + '.' }));
      kids.push(el('ul', { id: 'step-card-myths', style: 'list-style:none;margin:8px 0 0;padding:0;max-width:560px' }, u.gods.map(function (g) {
        return el('li', { 'data-myth': g.key, 'data-won': g.won ? '1' : '0', style: 'display:flex;flex-wrap:wrap;align-items:center;gap:4px 0;padding:9px 12px;margin:0 0 6px;border-radius:8px;border:1px solid ' + (g.won ? 'rgba(169,220,180,0.6)' : 'rgba(255,255,255,0.16)') + ';background:rgba(255,255,255,0.04)' }, [
          el('strong', { style: 'min-width:120px;' + (g.won ? 'color:#a9dcb4' : ''), text: (g.won ? '✓ ' : '') + g.name }), part(g.quiz, 'Quiz'),
          el('span', { style: 'opacity:0.7;margin-right:18px', text: 'and' }), part(g.frame, 'Comprehension Connection'),
          g.side_quest_title ? el('span', { style: 'opacity:0.7;margin-right:18px', text: 'or' }) : null, g.side_quest_title ? part(g.side_quest, 'Side quest: ' + g.side_quest_title.replace(/^[^:]+:\s*/, '')) : null]);
      })));
      kids.push(el('div', { id: 'step-card-help', style: 'margin-top:4px;opacity:0.8;font-size:0.9em', text: 'A myth is finished when its quiz is passed and your teacher has scored its Comprehension Connection or its side quest.' }));
    } else {
      var name = s && s.data && String(s.data.place_name || '').trim();
      var line = !s ? 'It is unlocked. A place, a story part, a puzzle, a hint, and what the player carries forward.'
        : (name ? '"' + name + '". ' : '') + (STATUS[s.status] || (s.tested ? 'Ready to send to your teacher.' : s.left ? s.left + ' thing' + (s.left === 1 ? '' : 's') + ' left on the list.' : 'Now open your own lock.'))
          + (s.status === 'returned' && s.note ? ' "' + s.note + '"' : '') + (s.changed && s.status !== 'draft' ? ' You have changes that do not count until you open your own lock again.' : '');
      kids.push(el('div', { id: 'step-card-line', style: 'margin-top:4px', text: line }));
      kids.push(el('div', { style: 'margin-top:8px' }, [el('a', { id: 'step-card-go', href: '/step_builder.html', style: 'display:inline-block;padding:6px 14px;border-radius:6px;background:#c9a25a;color:#1a1408;font-weight:600;text-decoration:none',
        text: !s ? 'Build your first place' : s.status === 'draft' || s.status === 'returned' ? 'Keep building' : 'Open or change it' })]));
    }
    // Crewmates' mini games waiting for a play-test
    if (tests.length) kids.push(el('div', { id: 'step-card-playtests', style: 'margin-top:12px;padding-top:10px;border-top:1px solid rgba(255,255,255,0.16)' }, [el('strong', { text: 'Your crew needs a play-test' })].concat(tests.map(function (t) {
      return el('div', { style: 'margin-top:6px' }, [el('a', { class: 'step-card-playtest', href: '/step_builder.html?playtest=' + t.step_id, style: 'color:#f0c75e', text: 'Play-test ' + t.student_name + '\'s place, "' + t.title + '"' })]); }))));
    while (box.firstChild) box.removeChild(box.firstChild);
    kids.forEach(function (k) { box.appendChild(k); });
    box.style.display = ''; box.style.border = '1px solid rgba(201,162,90,0.45)'; box.style.borderRadius = '12px'; box.style.padding = '14px 16px'; box.style.background = 'rgba(201,162,90,0.06)';
  }
  function load() {
    var get = function (path) { return fetch(path, { headers: { Authorization: 'Bearer ' + token } }).then(function (r) { return r.ok ? r.json() : null; }); };
    Promise.all([get('/api/steps/mine'), get('/api/steps/playtests')]).then(function (a) { tests = (a[1] && a[1].playtests) || []; draw(a[0]); })
      .catch(function () { /* the island works without this box */ });
  }
  // Started by island.html on the classic page only; the clean page has its own list (public/js/island_clean.js)
  window.StepsCard = { start: function () { load(); document.addEventListener('visibilitychange', function () { if (!document.hidden) load(); }); } };
})();
