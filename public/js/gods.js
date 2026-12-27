// ============================================================================
// The row of gods (launch set P6) — used by island.html and world.html.
// Thirteen gods, each lit (won) or dim. Never a ranking.
//
//   GodsRow.coins(el, gods, opts)   a row of coins
//       gods   [{ key, name, emoji, image, won }]
//       opts   { size: 'small' | undefined, onPick: fn(god) | undefined, picked: key | undefined }
//   GodsRow.render(box, { el, data, own, ownerName })   the card on an island
//       data   what /api/island/me or /api/island/view gives as "gods":
//              { total, won_count, gods: [{ ..., won, done, need, ways: [{ done, required, text }] }] }
//              (ways are present for the owner and the teacher only)
// ============================================================================
(function () {
  var CSS = '' +
    '.gods-coins{display:flex;flex-wrap:wrap;gap:8px;align-items:center}' +
    '.gods-coins.small{gap:4px}' +
    '.god-coin{width:46px;height:46px;border-radius:50%;padding:0;display:inline-flex;align-items:center;justify-content:center;overflow:hidden;' +
      'border:2px solid rgba(167,139,250,0.25);background:rgba(10,6,22,0.6);font-size:22px;line-height:1;color:inherit;flex:none}' +
    '.gods-coins.small .god-coin{width:28px;height:28px;border-width:1px;font-size:14px}' +
    '.god-coin img{width:100%;height:100%;object-fit:cover;display:block}' +
    '.god-coin.dim img,.god-coin.dim span{filter:grayscale(1);opacity:0.28}' +
    '.god-coin.lit{border-color:#f0c75e;box-shadow:0 0 10px rgba(240,199,94,0.55);background:rgba(60,35,5,0.9)}' +
    '.gods-coins.small .god-coin.lit{box-shadow:0 0 5px rgba(240,199,94,0.5)}' +
    'button.god-coin{cursor:pointer}' +
    'button.god-coin:focus-visible{outline:3px solid #f0c75e;outline-offset:2px}' +
    '.god-coin.picked{outline:3px solid #a78bfa;outline-offset:2px}' +
    '.god-ways{list-style:none;margin:8px 0 0;padding:0;line-height:1.55}' +
    '.god-ways li{padding-left:26px;position:relative}' +
    '.god-ways li::before{content:"○";position:absolute;left:4px;color:rgba(243,238,252,0.62)}' +
    '.god-ways li.done::before{content:"✓";color:#6ee7a0;font-weight:700}';
  function addStyle() {
    if (document.getElementById('gods-row-style')) return;
    var s = document.createElement('style'); s.id = 'gods-row-style'; s.textContent = CSS; document.head.appendChild(s);
  }

  function coins(el, gods, opts) {
    addStyle();
    var o = opts || {};
    return el('div', { class: 'gods-coins' + (o.size === 'small' ? ' small' : ''), role: 'list' }, (gods || []).map(function (g) {
      var label = g.name + (g.won ? ', won' : ', not won yet');
      var inside = g.image ? el('img', { src: g.image, alt: '', loading: 'lazy' }) : el('span', { text: g.emoji || '✨' });
      var cls = 'god-coin ' + (g.won ? 'lit' : 'dim') + (o.picked === g.key ? ' picked' : '');
      if (o.onPick) {
        return el('button', { class: cls, type: 'button', role: 'listitem', 'data-god': g.key, 'data-won': g.won ? '1' : '0', title: label, 'aria-label': label,
          'aria-pressed': o.picked === g.key ? 'true' : 'false', onclick: function () { o.onPick(g); } }, inside);
      }
      return el('span', { class: cls, role: 'listitem', 'data-god': g.key, 'data-won': g.won ? '1' : '0', title: label, 'aria-label': label }, inside);
    }));
  }

  var picked = null;   // the god whose ways are open (kept while the card is redrawn)
  function render(box, o) {
    var el = o.el, d = o.data;
    if (!d || !d.gods || !d.gods.length) { box.style.display = 'none'; box.replaceChildren(); return; }
    var detailed = d.gods.some(function (g) { return Array.isArray(g.ways); });
    var title = o.own ? 'Your gods' : (o.ownerName ? o.ownerName + '\u2019s gods' : 'Gods');
    var wrap = el('div', { class: 'box', style: 'border-color:var(--line);background:var(--panel)' });
    wrap.append(el('div', { style: 'display:flex;align-items:baseline;gap:10px;flex-wrap:wrap;margin-bottom:8px' },
      el('h2', { style: 'margin:0', text: title }),
      el('span', { class: 'muted', id: 'gods-count', text: d.won_count + ' of ' + d.total + ' won' })));
    var redraw = function () { render(box, o); };
    wrap.append(coins(el, d.gods, detailed ? { picked: picked, onPick: function (g) { picked = picked === g.key ? null : g.key; redraw(); } } : {}));
    if (detailed) {
      var g = d.gods.filter(function (x) { return x.key === picked; })[0];
      if (!g) {
        wrap.append(el('div', { class: 'muted', id: 'god-detail', style: 'margin-top:8px;font-size:0.9rem',
          text: o.own ? 'Choose a god to see how to win it.' : 'Choose a god to see what this student has done toward it.' }));
      } else {
        var left = Math.max(0, g.need - g.done);
        // "required" marks a way that must be one of the ones done (the quiz, since December 19, 2026)
        var hasReq = g.ways.some(function (w) { return w.required; });
        var reqOpen = g.ways.some(function (w) { return w.required && !w.done; });
        var soFar = !g.done ? 'None done yet.'
          : left > 0 ? 'You have done ' + g.done + '; ' + left + ' to go.'
          : 'You have done ' + g.done + ', but the required one is still to do.';
        var head = g.won ? g.name + ' is won.'
          : o.own ? g.name + ': do ' + g.need + ' of these to win ' + g.name + (hasReq ? '. The one marked required must be one of them. ' : '. ') + soFar
          : g.name + ': ' + g.done + ' of ' + g.need + ' needed' + (reqOpen ? ', and the required one is not done.' : '.');
        wrap.append(el('div', { id: 'god-detail', 'data-god': g.key, style: 'margin-top:10px' },
          el('strong', { text: head }),
          el('ul', { class: 'god-ways' }, g.ways.map(function (w) { return el('li', { class: w.done ? 'done' : '', 'data-required': w.required ? '1' : '0', text: w.text + (w.required ? ' (required)' : '') }); }))));
      }
    }
    box.style.display = ''; box.replaceChildren(wrap);
  }

  window.GodsRow = { coins: coins, render: render };
})();
