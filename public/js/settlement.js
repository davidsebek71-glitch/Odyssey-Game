// ============================================================================
// The settlement box (launch set P7) — used by island.html.
// One place per island that grows: settlement, then town (content/town.json).
// The owner founds it (a spot on the map, a name from the myths, a one-line
// reason, and its price in points) and sees the steps to the next level.
// Everyone else sees the level and its name. (The teacher can remove a name with a
// note; if name_rule.approval is on in town.json, a name waits for approval first.)
//   Settlement.render(box, { mode, data, ownerName, api, el, map, onChange })
//     mode      'own' (the owner) or 'view' (a visitor or the teacher)
//     data      own: the owner's full state; view: what a visitor may see
//               (the teacher is given the full state)
//     map       { begin(position, onMove), end() }: island.html lets the owner
//               choose the spot by tapping the map or with the arrow keys
//     onChange  called with the new state after founding or a change
//   Settlement.isEditing()   true while the owner has the form open
// ============================================================================
(function () {
  var STATUS = { none: '', submitted: 'Name waiting for approval', approved: 'Name approved', returned: 'Name removed — see note' };
  var CHIP = { submitted: 'submitted', approved: 'published', returned: 'returned' };
  var editing = false;
  var words = function (t) { return (t || '').trim().split(/\s+/).filter(Boolean).length; };

  function stepList(el, next, id) {
    return el('ul', { id: id, style: 'list-style:none;margin:6px 0 0;padding:0;line-height:1.7' }, next.steps.map(function (s) {
      return el('li', { 'data-step': s.key, 'data-done': s.done ? '1' : '0', style: s.done ? 'color:var(--green)' : '' },
        el('span', { 'aria-hidden': 'true', text: s.done ? '✓ ' : '○ ' }), s.label, el('span', { class: 'muted', style: 'font-size:0.85rem', text: s.done ? ' (done)' : '' }));
    }));
  }
  function title(d) {
    var c = d.current;
    var name = d.name || d.approved_name;
    return c.icon + ' ' + (name ? c.name + ' of ' + name : c.name);
  }

  function render(box, o) {
    var el = o.el, d = o.data;
    if (!d) { editing = false; box.style.display = 'none'; box.replaceChildren(); return; }
    var wrap = el('div', { class: 'box', id: 'settlement-box', style: 'border-color:var(--line);background:var(--panel)' });
    var approval = !!(d.name_rule && d.name_rule.approval);   // false: names show at once, so "approved" is not worth a label
    var head = function (text, status) {
      return el('div', { style: 'display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:8px' },
        el('h2', { id: 'settlement-title', style: 'margin:0;flex:1', text: text }),
        status && STATUS[status] && (approval || status !== 'approved') ? el('span', { class: 'chip ' + CHIP[status], id: 'settlement-status', text: STATUS[status] }) : null);
    };
    var quote = function (text) { return el('p', { id: 'settlement-reason-text', style: 'margin:0;line-height:1.5', text: text }); };

    // ── A visitor, or the teacher looking at a student's island ─────────────
    if (o.mode !== 'own') {
      editing = false;
      var full = d.name_status !== undefined;            // the teacher is given the owner's full state
      if (!d.level && !full) { box.style.display = 'none'; box.replaceChildren(); return; }
      if (!d.level) {
        wrap.append(head('No settlement yet'), el('div', { class: 'muted', style: 'font-size:0.9rem', text: 'Still needed to found one:' }));
        if (d.next) wrap.append(stepList(el, d.next, 'settlement-steps'));
      } else {
        wrap.append(head(title(full ? d : { current: d.current, name: d.name }), full ? d.name_status : null));
        var reason = full ? d.reason : d.reason;
        if (reason) wrap.append(quote(reason));
        if (!full && !d.name) wrap.append(el('div', { class: 'muted', id: 'settlement-unnamed', style: 'font-size:0.9rem', text: 'It has no name yet.' }));
        if (full && d.next) wrap.append(el('div', { class: 'muted', style: 'margin-top:8px;font-size:0.9rem', text: 'To become a ' + d.next.name.toLowerCase() + ':' }), stepList(el, d.next, 'settlement-steps'));
      }
      box.style.display = ''; box.replaceChildren(wrap);
      return;
    }

    // ── The owner ───────────────────────────────────────────────────────────
    box.style.display = ''; box.replaceChildren(wrap);
    var first = d.level === 0, unplaced = d.level >= 1 && !d.name;
    var rule = d.name_rule, price = first && d.next ? d.next.price : null;

    // The form: a name, a reason and a place. Used to found it and to change it later.
    function form() {
      editing = true;
      var pos = d.x_pct !== null && d.x_pct !== undefined ? { x: d.x_pct, y: d.y_pct } : null;
      var name = el('input', { type: 'text', id: 'settlement-name', maxlength: String(rule.max_chars), style: 'max-width:340px', 'aria-label': 'Name, from the myths', placeholder: 'A name from the myths' });
      var reason = el('input', { type: 'text', id: 'settlement-reason', maxlength: '300', 'aria-label': 'Why that name? One line', placeholder: 'Why that name? One line.' });
      name.value = d.name || ''; reason.value = d.reason || '';
      var where = el('span', { class: 'muted', id: 'settlement-where', style: 'font-size:0.9rem', 'aria-live': 'polite' });
      var msg = el('div', { class: 'muted', id: 'settlement-msg', style: 'font-size:0.9rem;margin-top:8px', role: 'status' });
      var go = el('button', { class: 'btn primary small', id: 'settlement-go', type: 'button' },
        first ? (price ? 'Found it for ' + price + ' points' : 'Found it') : 'Save');
      var place = el('button', { class: 'btn small', id: 'settlement-place', type: 'button' }, pos ? 'Move it on my map' : 'Choose the place on my map');
      var placing = false;
      function showWhere() { where.textContent = placing ? 'Tap your map where it stands. You can also select the marker and use the arrow keys.' : pos ? 'Placed on your map.' : 'Not placed yet.'; }
      function problem() {
        var n = name.value.trim().length, w = words(reason.value);
        if (n < rule.min_chars) return 'Give it a name from the myths.';
        if (d.name_status === 'returned' && name.value.trim().toLowerCase() === (d.name || '').toLowerCase()) return 'Your teacher asked for a different name. Choose another one from the myths.';
        if (w < rule.reason_min_words) return 'Say in one line why you chose that name (at least ' + rule.reason_min_words + ' words).';
        if (w > rule.reason_max_words) return 'Keep the reason to one line: ' + rule.reason_max_words + ' words at most.';
        if (!pos) return 'Choose the place on your map.';
        return null;
      }
      function close(next) { editing = false; if (o.map) o.map.end(); if (next) { o.data = next; if (o.onChange) o.onChange(next); } render(box, o); }
      place.addEventListener('click', function () {
        placing = true;
        if (o.map) o.map.begin(pos, function (x, y) { pos = { x: x, y: y }; showWhere(); });
        if (!pos) pos = { x: 50, y: 50 };
        place.textContent = 'Move it on my map'; msg.textContent = ''; showWhere();
      });
      go.addEventListener('click', function () {
        var p = problem();
        if (p) { msg.textContent = p; msg.style.color = 'var(--red)'; return; }
        go.disabled = true; msg.style.color = ''; msg.textContent = 'Saving…';
        var body = { name: name.value.trim(), reason: reason.value.trim(), x_pct: pos.x, y_pct: pos.y };
        (first ? o.api('POST', '/settlement/found', body) : o.api('PATCH', '/settlement', body))
          .then(function (r) { close(r.settlement); })
          .catch(function (e) { go.disabled = false; msg.style.color = 'var(--red)'; msg.textContent = e.message; });
      });
      var kids = [
        el('label', { for: 'settlement-name', style: 'display:block;font-weight:600;margin:6px 0 4px', text: 'Its name, from the myths' }), name,
        el('label', { for: 'settlement-reason', style: 'display:block;font-weight:600;margin:10px 0 4px', text: 'Why that name? One line.' }), reason,
        el('div', { style: 'display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:10px' }, place, where),
        el('div', { style: 'display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:12px' }, go,
          unplaced ? null : el('button', { class: 'btn small', id: 'settlement-cancel', type: 'button', onclick: function () { close(null); } }, 'Cancel')),
        msg];
      var seen = approval ? 'Your teacher will check the name before visitors see it.' : 'Everyone can see the name, so choose one that belongs in the myths. Your teacher can remove a name that does not.';
      kids.push(el('div', { class: 'muted', id: 'settlement-help', style: 'font-size:0.85rem;margin-top:6px', text: (first && price ? 'Spending points does not change your grade. ' : '') + seen }));
      showWhere();
      return el('div', { id: 'settlement-form' }, kids);
    }

    // Not founded yet
    if (first) {
      wrap.append(head('Your settlement'),
        el('p', { class: 'muted', style: 'margin:0;font-size:0.92rem', text: 'Every island has one place where its people live: the islanders caught up in your founding trouble. It starts as a settlement and grows into a town.' }));
      if (!d.next) { return; }
      if (editing && d.next.ready) { wrap.append(form()); return; }
      editing = false;
      wrap.append(el('div', { style: 'margin-top:8px;font-weight:600', text: 'To found it:' }), stepList(el, d.next, 'settlement-steps'));
      if (d.next.ready) wrap.append(el('div', { style: 'margin-top:10px' }, el('button', { class: 'btn primary small', id: 'settlement-start', type: 'button', onclick: function () { editing = true; render(box, o); var n = document.getElementById('settlement-name'); if (n) n.focus(); } }, 'Found my settlement')));
      else wrap.append(el('div', { class: 'muted', id: 'settlement-wait', style: 'margin-top:8px;font-size:0.9rem', text: 'When every step is done you can found it here.' }));
      return;
    }

    // Founded (or granted by the teacher and not yet placed)
    wrap.append(head(title(d), d.name_status));
    if (unplaced) {
      wrap.append(el('p', { class: 'muted', style: 'margin:0;font-size:0.92rem', text: 'Your teacher has given you a ' + d.current.name.toLowerCase() + '. Choose its place on your map and name it from the myths.' }), form());
      return;
    }
    if (editing) { wrap.append(form()); return; }
    if (d.name_status === 'returned') wrap.append(el('div', { class: 'banner bad', id: 'settlement-note' }, el('strong', { text: 'Your teacher removed this name. ' }), (d.teacher_note || '') + ' Choose a new one. Until you do, visitors see no name.'));
    if (d.reason) wrap.append(quote(d.reason));
    if (d.name_status === 'submitted') wrap.append(el('div', { class: 'muted', id: 'settlement-waiting', style: 'margin-top:6px;font-size:0.9rem',
      text: 'Your teacher will check the name before visitors see it.' + (d.approved_name ? ' Visitors still see: ' + d.approved_name + '.' : '') }));
    if (d.next) {
      wrap.append(el('div', { style: 'margin-top:10px;font-weight:600', text: 'To become a ' + d.next.name.toLowerCase() + ':' }), stepList(el, d.next, 'settlement-steps'));
      if (d.next.how === 'automatic') wrap.append(el('div', { class: 'muted', id: 'settlement-auto', style: 'margin-top:6px;font-size:0.9rem', text: 'It happens by itself when every step is done. It costs nothing.' }));
      if (d.next.how === 'buy') wrap.append(el('div', { style: 'margin-top:10px' }, el('button', { class: 'btn primary small', id: 'settlement-grow', type: 'button', disabled: !d.next.ready, onclick: function (e) {
        e.target.disabled = true;
        o.api('POST', '/settlement/upgrade').then(function (r) { o.data = r.settlement; if (o.onChange) o.onChange(r.settlement); render(box, o); })
          .catch(function (err) { e.target.disabled = false; alert(err.message); });
      } }, 'Grow into a ' + d.next.name.toLowerCase() + (d.next.price ? ' for ' + d.next.price + ' points' : ''))));
    } else if (d.level >= 2) {
      wrap.append(el('div', { id: 'settlement-grown', style: 'margin-top:8px;color:var(--green);font-weight:600', text: 'Your settlement has grown into a ' + d.current.name.toLowerCase() + '.' }));
    }
    wrap.append(el('div', { style: 'margin-top:10px' }, el('button', { class: 'btn small', id: 'settlement-edit', type: 'button', onclick: function () { editing = true; render(box, o); } },
      d.name_status === 'returned' ? 'Change the name' : 'Rename or move')));
  }

  window.Settlement = { render: render, isEditing: function () { return editing; } };
})();
