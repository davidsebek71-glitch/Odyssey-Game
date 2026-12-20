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
    returned: 'Your teacher sent it back.',
    draft: ''
  };

  function draw(d) {
    if (!d || !d.open) { box.style.display = 'none'; return; }
    var kids = [el('strong', { id: 'step-card-title', text: 'This week: build the first place on your island' })];
    var u = d.unlock, s = d.step;
    if (!u.unlocked) {
      kids.push(el('div', { id: 'step-card-lock', style: 'margin-top:4px', text: 'To unlock it, finish ' + u.need + ' of this week\'s myths. For each one: pass its quiz and do one more thing (the Comprehension Connection or the side quest). You have finished ' + u.done + ' of ' + u.need + '.' }));
      kids.push(el('div', { id: 'step-card-myths', style: 'margin-top:4px;opacity:0.9', text: u.gods.map(function (g) { return (g.won ? '✓ ' : '○ ') + g.name; }).join('   ') }));
    } else {
      var name = s && s.data && String(s.data.place_name || '').trim();
      var line = !s ? 'It is unlocked. A place, a story part, a puzzle, a hint, and what the player carries forward.'
        : (name ? '"' + name + '". ' : '') + (STATUS[s.status] || (s.tested ? 'Ready to send to your teacher.' : s.left ? s.left + ' thing' + (s.left === 1 ? '' : 's') + ' left on the list.' : 'Now open your own lock.'))
          + (s.status === 'returned' && s.note ? ' "' + s.note + '"' : '') + (s.changed && s.status !== 'draft' ? ' You have changes that do not count until you open your own lock again.' : '');
      kids.push(el('div', { id: 'step-card-line', style: 'margin-top:4px', text: line }));
      kids.push(el('div', { style: 'margin-top:8px' }, [el('a', { id: 'step-card-go', href: '/step_builder.html', style: 'display:inline-block;padding:6px 14px;border-radius:6px;background:#c9a25a;color:#1a1408;font-weight:600;text-decoration:none',
        text: !s ? 'Build your first place' : s.status === 'draft' || s.status === 'returned' ? 'Keep building' : 'Open or change it' })]));
    }
    while (box.firstChild) box.removeChild(box.firstChild);
    kids.forEach(function (k) { box.appendChild(k); });
    box.style.display = '';
  }
  function load() {
    fetch('/api/steps/mine', { headers: { Authorization: 'Bearer ' + token } })
      .then(function (r) { return r.ok ? r.json() : null; }).then(draw).catch(function () { /* the island works without this box */ });
  }
  load();
  document.addEventListener('visibilitychange', function () { if (!document.hidden) load(); });
})();
