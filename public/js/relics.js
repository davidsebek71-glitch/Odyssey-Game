// ============================================================================
// Relics (launch set P9) — used by island.html.
// Every quest piece leaves a relic: a name and one line. A reader who answers
// the piece's question receives it. See routes/relics.js.
//
//   Relics.problem(pin, rules)            why the relic is not ready to submit (null = ready); mirrors lib/relic_rules.js
//   Relics.editor({ el, pin, rules, onInput })   the two boxes in the author's draft
//   Relics.ownerLine({ el, pin })         the relic as its author or the teacher sees it
//   Relics.readerBox({ el, api, pin, ownerName, onChange })   a reader: the relic they hold, or the question to earn it
//   Relics.visitLine({ el, relic })       inside a voyage visit: the relic once it is earned
//   Relics.shelf(box, { el, mode, shelf, here, ownerName })   the box on the island's home screen
//   Relics.waitText(seconds)
// ============================================================================
(function () {
  var words = function (t) { return String(t || '').trim().split(/\s+/).filter(Boolean).length; };
  var waitText = function (s) { return s >= 90 ? 'about ' + Math.round(s / 60) + ' minutes' : s >= 45 ? 'about a minute' : s + ' seconds'; };

  function problem(pin, rules) {
    var r = pin && pin.relic;
    if (!r || r.need === 'none' || !rules) return null;
    var n = String(r.name || '').trim(), l = String(r.line || '').trim();
    if (r.need === 'optional' && !n && !l) return null;
    if (n.length < rules.name_rule.min_chars) return 'Name the relic this piece leaves behind.';
    if (n.length > rules.name_rule.max_chars) return 'Keep the relic\'s name to ' + rules.name_rule.max_chars + ' letters.';
    var w = words(l);
    if (w < rules.line_rule.min_words) return 'Write one line on what the relic is (at least ' + rules.line_rule.min_words + ' words).';
    if (w > rules.line_rule.max_words) return 'Keep the relic\'s line to ' + rules.line_rule.max_words + ' words (you have ' + w + ').';
    return null;
  }

  function card(el, name, line, id) {
    return el('div', { id: id || null, class: 'relic-card', style: 'border:1px solid var(--gold-dim);border-radius:10px;padding:10px 12px;margin-top:8px;background:rgba(240,199,94,0.07)' },
      el('div', { style: 'font-weight:700;color:var(--gold)', text: '🏺 ' + name }), el('div', { style: 'margin-top:2px;line-height:1.5', text: line }));
  }

  // The author's draft: two boxes under the question
  function editor(o) {
    var el = o.el, r = o.pin.relic;
    if (!r || r.need === 'none') return null;
    var max = o.rules ? o.rules.name_rule.max_chars : 40, maxWords = o.rules ? o.rules.line_rule.max_words : 25;
    var count = el('div', { class: 'counts', id: 'relic-count' });
    var showCount = function () { var w = words(r.line); count.textContent = w + ' / ' + maxWords + ' words at most'; };
    var box = el('div', { id: 'relic-editor' },
      el('h3', { text: '🏺 The relic this piece leaves' + (r.need === 'optional' ? ' (optional)' : '') }),
      el('p', { class: 'muted', style: 'font-size:0.88rem;margin:0 0 6px;line-height:1.5',
        text: 'A reader who answers your question correctly receives this relic. Choose an object from your piece.' }),
      el('label', { class: 'field', for: 'f-relic-name' }, 'Name of the relic'),
      el('input', { type: 'text', id: 'f-relic-name', maxlength: String(max), value: r.name || '', placeholder: 'e.g. The Ink-Black Feather',
        oninput: function (e) { r.name = e.target.value; o.onInput({ relic_name: r.name }); } }),
      el('label', { class: 'field', for: 'f-relic-line' }, 'One line: what is it?'),
      el('input', { type: 'text', id: 'f-relic-line', maxlength: '240', value: r.line || '', placeholder: 'e.g. A feather that writes only what is true.',
        oninput: function (e) { r.line = e.target.value; showCount(); o.onInput({ relic_line: r.line }); } }),
      count);
    showCount();
    return box;
  }

  // The author or the teacher reading a piece that is no longer a draft
  function ownerLine(o) {
    var el = o.el, r = o.pin.relic;
    if (!r || r.need === 'none' || !(String(r.name || '').trim() || String(r.line || '').trim())) return null;
    var kids = [el('h3', { text: 'The relic this piece leaves' }), card(el, r.name || '(no name)', r.line || '(no line)', 'relic-own')];
    if (o.pin.status === 'published') kids.push(el('div', { class: 'muted', id: 'relic-earned-by', style: 'font-size:0.85rem;margin-top:4px',
      text: r.earned_by === 0 ? 'No reader has earned it yet.' : r.earned_by === 1 ? '1 reader has earned it.' : r.earned_by + ' readers have earned it.' }));
    return el('div', {}, kids);
  }

  // A reader on someone else's published piece
  function readerBox(o) {
    var el = o.el, p = o.pin;
    if (!p.has_relic) return null;
    var box = el('div', { id: 'relic-reader' });
    var timer = null;
    function draw(msg, tone) {
      clearTimeout(timer);
      var kids = [];
      if (p.relic_held && p.relic) {
        kids.push(el('h3', { text: 'You hold this piece\'s relic' }), card(el, p.relic.name, p.relic.line, 'relic-held'));
      } else if (p.challenge) {
        var c = p.challenge, waiting = c.wait_seconds > 0;
        kids.push(el('h3', { text: '🏺 Earn this piece\'s relic' }),
          el('p', { class: 'muted', style: 'font-size:0.88rem;margin:0 0 6px', text: 'Answer ' + (o.ownerName || 'the author') + '\'s question. The piece holds the answer.' }),
          el('div', { style: 'margin-bottom:6px', text: c.prompt }));
        c.options.forEach(function (opt, i) {
          var cls = 'opt relic-opt' + (c.closed && i === c.correct_index ? ' right' : '');
          kids.push(el('button', { class: cls, disabled: waiting || c.closed, onclick: function () { send(i); } }, opt));
        });
        if (c.closed) kids.push(el('div', { class: 'muted', style: 'font-size:0.9rem', text: 'The answer was shown, so this relic was not earned.' }));
        else if (waiting) {
          kids.push(el('div', { id: 'relic-wait', style: 'font-size:0.9rem;color:var(--amber)', text: 'Not quite. Read the piece again. You can try once more in ' + waitText(c.wait_seconds) + '.' }));
          // Open the buttons again when the wait is over, without asking the server
          timer = setTimeout(function () { c.wait_seconds = 0; draw(); }, c.wait_seconds * 1000 + 500);
        }
      } else {
        kids.push(el('div', { class: 'muted', style: 'font-size:0.9rem;margin-top:10px', text: '🏺 This piece leaves a relic.' }));
      }
      if (msg) kids.push(el('div', { id: 'relic-msg', style: 'font-size:0.9rem;margin-top:4px;color:var(--' + (tone || 'amber') + ')', 'aria-live': 'polite', text: msg }));
      box.replaceChildren.apply(box, kids);
    }
    function send(i) {
      box.querySelectorAll('.relic-opt').forEach(function (b) { b.disabled = true; });
      o.api('POST', '/relics/pins/' + p.pin_id + '/answer', { answer_index: i }).then(function (r) {
        p.relic_held = r.relic_held; p.relic = r.relic; p.challenge = r.challenge;
        if (r.earned || r.relic_held) { draw(r.correct === false ? 'The answer was shown. You still receive the relic.' : '✓ Right! The relic is yours.', 'green'); if (o.onChange) o.onChange(p, true); }
        else draw();
      }).catch(function (e) {
        // Too soon after a miss: show the wait the server reports
        if (e && e.status === 429 && p.challenge) { p.challenge.wait_seconds = (e.data && e.data.wait_seconds) || 30; p.challenge.misses = Math.max(1, p.challenge.misses || 0); draw(); return; }
        draw((e && e.message) || 'Could not check the answer. Try again.', 'red');
      });
    }
    draw();
    return box;
  }

  function visitLine(o) {
    var r = o.relic;
    if (!r || !r.has_relic) return null;
    if (r.held) return o.el('div', {}, o.el('h3', { text: 'You earned this piece\'s relic' }), card(o.el, r.name, r.line, 'relic-held'));
    return o.el('div', { class: 'muted', id: 'relic-waits', style: 'font-size:0.9rem;margin:6px 0', text: '🏺 This piece leaves a relic for a reader who answers its question.' });
  }

  // The home-screen box. Own island: the relics my pieces leave and the ones I hold. Someone else's: what I hold of theirs.
  function shelf(box, o) {
    var el = o.el;
    if (o.mode !== 'own') {
      var h = o.here;
      if (!h || !h.total) { box.style.display = 'none'; box.replaceChildren(); return; }
      box.style.display = '';
      box.replaceChildren(el('div', { class: 'box', id: 'relics-here', style: 'border-color:var(--line);background:var(--panel)' },
        el('span', { class: 'label', text: 'Relics' }),
        h.held >= h.total ? 'You hold every relic on this island (' + h.total + ').'
          : 'You hold ' + h.held + ' of the ' + h.total + ' relic' + (h.total === 1 ? '' : 's') + ' on this island. Open a piece and answer its question to earn its relic.'));
      return;
    }
    var s = o.shelf;
    if (!s || (!s.made.length && !s.held_count)) { box.style.display = 'none'; box.replaceChildren(); return; }
    box.style.display = '';
    var kids = [el('h2', { style: 'margin:0 0 6px', text: '🏺 Relics' })];
    if (s.made.length) {
      kids.push(el('div', { class: 'muted', style: 'font-size:0.85rem', text: 'Your pieces leave these for readers who answer your questions:' }),
        el('ul', { id: 'relics-made', style: 'margin:4px 0 8px;padding-left:20px;line-height:1.6' }, s.made.map(function (r) {
          return el('li', {}, el('strong', { text: r.name }), ': ' + r.line, el('span', { class: 'muted', text: ' (from "' + r.piece + '"; ' + (r.earned_by === 1 ? '1 reader holds it' : r.earned_by + ' readers hold it') + ')' }));
        })));
    }
    if (s.held_count) {
      kids.push(el('div', { class: 'muted', style: 'font-size:0.85rem', text: 'Relics you have earned on other islands:' }),
        el('ul', { id: 'relics-held', style: 'margin:4px 0 0;padding-left:20px;line-height:1.6' }, s.held.map(function (i) {
          return el('li', {}, el('strong', { text: i.owner_name + '\'s island: ' }), i.relics.map(function (r) { return r.name; }).join(', '));
        })));
    }
    box.replaceChildren(el('div', { class: 'box', id: 'relics-shelf', style: 'border-color:var(--line);background:var(--panel)' }, kids));
  }

  window.Relics = { problem: problem, editor: editor, ownerLine: ownerLine, readerBox: readerBox, visitLine: visitLine, shelf: shelf, waitText: waitText };
})();
