// ============================================================================
// Founding trouble box (launch set P3) — used by island.html.
// The owner writes and submits it; everyone else sees the approved wording.
//   FoundingTrouble.render(box, { mode, trouble, approved, ownerName, api, el, onChange })
//     mode      'own' (the author) or 'view' (a visitor or the teacher)
//     trouble   the author's full state (own mode; also given to the teacher)
//     approved  the approved wording (view mode)
//     founding  { points, paid }: what the map and the founding trouble are worth together (P8), or null
//     onChange  called with the new state after a submit or a revise
// ============================================================================
(function () {
  var STATUS = { none: 'Not written yet', draft: 'Draft', submitted: 'Waiting for approval', returned: 'Returned — see note', approved: 'Approved' };
  var CHIP = { none: 'locked', draft: 'draft', submitted: 'submitted', returned: 'returned', approved: 'published' };
  var words = function (t) { return (t || '').trim().split(/\s+/).filter(Boolean).length; };

  function render(box, o) {
    var el = o.el;
    var head = function (title, t) {
      return el('div', { style: 'display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:8px' },
        el('h2', { style: 'margin:0;flex:1', text: title }),
        t ? el('span', { class: 'chip ' + CHIP[t.status], id: 'trouble-status', text: STATUS[t.status] || t.status }) : null);
    };
    var quote = function (text, id) { return el('p', { id: id, style: 'margin:0;font-size:1.05rem;line-height:1.5;white-space:pre-wrap', text: text }); };

    // ── A visitor, or the teacher looking at a student's island ─────────────
    if (o.mode !== 'own') {
      var kids = [];
      if (o.approved) kids.push(head('The trouble on this island'), quote(o.approved, 'trouble-approved'));
      if (o.trouble && o.trouble.status !== 'approved' && o.trouble.status !== 'none') {
        // Teacher only: what the student is working on now
        kids.push(el('div', { class: 'muted', id: 'trouble-teacher', style: 'margin-top:8px;font-size:0.9rem',
          text: (STATUS[o.trouble.status] || o.trouble.status) + ': ' + (o.trouble.body || '(nothing written)') }));
      }
      if (!kids.length) { box.style.display = 'none'; box.replaceChildren(); return; }
      box.style.display = ''; box.replaceChildren(el('div', { class: 'box', style: 'border-color:var(--line);background:var(--panel)' }, kids));
      return;
    }

    // ── The author ──────────────────────────────────────────────────────────
    var t = o.trouble;
    if (!t) { box.style.display = 'none'; return; }
    var wrap = el('div', { class: 'box', style: 'border-color:var(--line);background:var(--panel)' });
    box.style.display = ''; box.replaceChildren(wrap);
    wrap.append(head('Founding trouble', t));
    // P8: the map and the founding trouble pay their points together, once
    var worth = o.founding && o.founding.points ? el('div', { class: 'muted', id: 'trouble-points', style: 'margin-top:8px;font-size:0.85rem',
      text: o.founding.paid ? 'You earned ' + o.founding.points + ' points for your map and founding trouble.'
        : 'Your map and founding trouble are worth ' + o.founding.points + ' points together, once your teacher approves this.' }) : null;

    if (t.status === 'approved') {
      wrap.append(quote(t.approved_body, 'trouble-approved'),
        el('div', { style: 'margin-top:10px' }, el('button', { class: 'btn small', id: 'trouble-revise', onclick: function () {
          // Start a revision: the approved wording stays on show until the teacher approves the new one
          t = Object.assign({}, t, { status: 'draft' }); o.trouble = t; render(box, o);
          var ta = document.getElementById('trouble-text'); if (ta) ta.focus();
        } }, 'Revise')));
      if (worth) wrap.append(worth);
      return;
    }
    if (t.status === 'submitted') {
      wrap.append(quote(t.body, 'trouble-waiting'),
        el('div', { class: 'muted', style: 'margin-top:8px;font-size:0.9rem', text: 'Waiting for your teacher. You can keep working on your island.' }));
      if (worth) wrap.append(worth);
      return;
    }

    // none, draft or returned: the editor
    if (t.status === 'returned' && t.teacher_note) wrap.append(el('div', { class: 'banner bad', id: 'trouble-note' }, el('strong', { text: 'Note from your teacher: ' }), t.teacher_note));
    wrap.append(el('p', { class: 'muted', style: 'margin:0 0 8px;font-size:0.92rem',
      text: 'What is wrong on your island? A curse, something stolen, a thing asleep under the mountain, an insulted god. One or two sentences. You need the question, not the answer.' }));
    var ta = el('textarea', { id: 'trouble-text', maxlength: String(t.max_chars), 'aria-label': 'Founding trouble', style: 'min-height:70px', placeholder: 'On my island…' });
    ta.value = t.body || '';
    var count = el('span', { class: 'muted', id: 'trouble-count', style: 'font-size:0.85rem' });
    var msg = el('span', { class: 'muted', id: 'trouble-msg', style: 'font-size:0.85rem', 'aria-live': 'polite' });
    var submit = el('button', { class: 'btn primary small', id: 'trouble-submit' }, 'Submit to my teacher');
    var timer = null, saved = ta.value, saving = null;

    function problem() {
      var n = words(ta.value);
      if (n < t.min_words) return 'At least ' + t.min_words + ' words.';
      if (n > t.max_words) return t.max_words + ' words at most.';
      return null;
    }
    function refresh() {
      var n = words(ta.value), p = problem();
      count.textContent = n + ' word' + (n === 1 ? '' : 's') + ' · ' + (p || 'ready to submit');
      submit.disabled = !!p;
    }
    function save() {
      clearTimeout(timer); timer = null;
      if (ta.value === saved) return saving || Promise.resolve();
      var sending = ta.value;
      saving = o.api('PUT', '/island/trouble', { body: sending }).then(function (r) {
        saved = sending; msg.textContent = 'Saved'; Object.assign(t, r.trouble, { body: ta.value });
      }).catch(function (e) { msg.textContent = e.message; throw e; });
      return saving;
    }
    ta.addEventListener('input', function () { msg.textContent = ''; refresh(); clearTimeout(timer); timer = setTimeout(function () { save().catch(function () {}); }, 800); });
    ta.addEventListener('blur', function () { save().catch(function () {}); });
    submit.addEventListener('click', function () {
      submit.disabled = true; msg.textContent = 'Sending…';
      save().then(function () { return o.api('POST', '/island/trouble/submit'); })
        .then(function (r) { o.trouble = r.trouble; render(box, o); if (o.onChange) o.onChange(r.trouble); })
        .catch(function (e) { msg.textContent = e.message; refresh(); });
    });
    wrap.append(ta, el('div', { style: 'display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:8px' }, submit, count, msg));
    if (t.approved_body) wrap.append(el('div', { class: 'muted', id: 'trouble-still', style: 'margin-top:8px;font-size:0.85rem', text: 'Visitors still see the approved wording: ' + t.approved_body }));
    if (worth && !o.founding.paid) wrap.append(worth);
    refresh();
  }

  window.FoundingTrouble = { render: render };
})();
