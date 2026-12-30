// ============================================================================
// The clean island page (content/island_page.json, layout "clean") — used by island.html.
// Three things on the screen: the goal with the founding trouble, this week's list, the map.
// Everything else waits behind the Extras button. The map stays put; the left column shows
// one thing at a time: the home cards, Extras, or an open piece.
//
//   CleanIsland.start(ctx)    once, when the owner's island has loaded. ctx: { el, icons, statusText,
//                             openPin(id), newFeature(type), startQuest(quest) }
//   CleanIsland.draw(island, { pieceOpen })   the goal, the list and which column shows
//   CleanIsland.extras(island)                what is inside Extras
//   CleanIsland.pin(island)                   the marker of the student's place, or null
//   CleanIsland.on()                          is the clean page in use?
// ============================================================================
(function () {
  var c = null, goal, weekCard, extras, extrasOpen = false, listShown = '';
  var $ = function (id) { return document.getElementById(id); };
  var plural = function (n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); };

  function start(ctx) {
    c = ctx; var el = c.el, layout = $('layout');
    document.body.classList.add('clean', 'px', 'px-coast');
    goal = el('section', { class: 'paper', id: 'goal-card', 'aria-label': 'Your goal' },
      el('div', {}, el('h2', { text: 'Your goal' }),
        el('div', { text: 'Make an island that tells a story. Classmates will explore it and try to escape.' }),
        el('div', { class: 'places', id: 'places-line' })),
      el('div', {}, $('trouble'), el('p', { id: 'trouble-tie', text: 'Everything you write ties back to this trouble. You can revise it at any time.' })));
    weekCard = el('section', { class: 'paper', id: 'week-card', 'aria-label': 'This week' });
    extras = el('section', { class: 'paper', id: 'extras', 'aria-label': 'Extras' });
    layout.prepend(goal, weekCard, extras);
    // How much room the bar and the goal take, so the map can be sized to fit under them
    new ResizeObserver(function () { layout.style.setProperty('--above', (document.querySelector('.topbar').offsetHeight + (goal.offsetHeight ? goal.offsetHeight + 10 : 0)) + 'px'); }).observe(goal);
    $('panel').classList.add('paper');
    $('extras-btn').style.display = '';
    $('extras-btn').onclick = function () { toggle(!extrasOpen); };
  }

  function toggle(open, focusId) {
    extrasOpen = open; show(false);
    window.scrollTo(0, 0);
    var to = focusId && $(focusId);
    if (to) { to.open = true; to.scrollIntoView({ block: 'nearest' }); to.querySelector('summary').focus(); }
    else if (open) $('extras-title').focus();
  }
  function show(pieceOpen) {
    goal.style.display = weekCard.style.display = pieceOpen || extrasOpen ? 'none' : '';
    extras.style.display = !pieceOpen && extrasOpen ? '' : 'none';
    $('panel').style.display = pieceOpen ? '' : 'none';
    var b = $('extras-btn');
    b.style.display = pieceOpen ? 'none' : '';
    b.textContent = extrasOpen ? '← Back to my island' : 'Extras';
    b.setAttribute('aria-expanded', extrasOpen ? 'true' : 'false');
  }

  // ── The list ──────────────────────────────────────────────────────────────
  function when(iso) { var d = new Date(iso); return isNaN(d) ? 'soon' : 'at ' + d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); }
  function row(done, what, right, sub, key) {
    var el = c.el;
    return el('li', { class: done ? 'done' : '', 'data-key': key, 'data-done': done ? '1' : '0' },
      el('span', { class: 'tick', 'aria-hidden': 'true', text: done ? '✓' : '○' }),
      el('span', { class: 'what' }, what, done ? el('span', { class: 'sr-only', text: ' (done)' }) : null), right || el('span', {}), sub && sub.length ? el('div', { class: 'sub' }, sub) : null);
  }
  function mythRow(m) {
    var el = c.el, right = null, sub = [];
    if (m.quiz_state === 'ready') right = el('a', { class: 'btn small', href: '/quiz.html', text: 'Take the quiz', 'aria-label': 'Take the ' + m.name + ' quiz' });
    else if (m.quiz_state === 'in_progress') right = el('a', { class: 'btn small', href: '/quiz.html', text: 'Finish the quiz', 'aria-label': 'Finish the ' + m.name + ' quiz' });
    else if (m.quiz_state === 'cooldown') sub.push('Reread it. The quiz opens again ' + when(m.retry_at) + '.');
    else if (m.quiz_state === 'locked') sub.push('Reread it. The quiz opens the next school day, or when your teacher unlocks it.');
    else if (m.quiz_state === 'closed') sub.push('The quiz is not open yet.');
    if (!m.counts) { if (m.quiz) sub.push(el('b', { text: '✓ Quiz' })); sub.push(m.quiz ? '' : ' A reading check: just the quiz.'); return row(m.quiz, m.name, right, sub, m.key); }
    if (m.quiz) sub.push(el('b', { text: '✓ Quiz' }), '  ·  ');
    if (m.frame || m.side_quest) sub.push(el('b', { text: '✓ ' + (m.frame ? 'Comprehension Connection' : 'Side quest') }));
    else if (m.quiz) {   // named once the quiz is passed, when it is the next thing to do
      sub.push('○ Comprehension Connection');
      if (m.side_quest_title) sub.push(' or side quest ', el('button', { class: 'linkish', type: 'button', 'data-side': m.key, onclick: function () { toggle(true, 'side-' + m.key); } }, m.side_quest_title.replace(/^[^:]+:\s*/, '')));
    }
    return row(m.won, m.name, right, sub, m.key);
  }
  function placeRow(p) {
    var el = c.el, no = p.place || 1, name = p.name ? 'Place ' + no + ': ' + p.name : 'Place ' + no, sub, label = null, done = false, href = p.href || '/step_builder.html';
    if (p.kind === 'choice' || p.kind === 'consequence') return choiceRow(p, name, href);
    var fix = p.changed ? ' Your changes count once you solve your own puzzle again.' : '';
    if (p.status === 'approved') { done = true; sub = 'Approved.' + fix; label = 'Open'; }
    else if (p.status === 'submitted' || p.status === 'playtest') { sub = (p.status === 'playtest' ? 'With your crew for a play-test.' : 'With your teacher.') + fix; label = 'Open'; }
    else if (p.status === 'returned') { sub = 'Your teacher sent it back' + (p.note ? ': "' + p.note + '"' : '.'); label = 'Revise'; }
    else if (p.status) { sub = p.tested ? (p.can_send ? 'Ready to send to your teacher.' : 'Ready. You can send it once your myths are finished.') : p.left ? plural(p.left, 'thing') + ' left on its list.' : 'Now solve your own puzzle.'; label = p.tested && p.can_send ? 'Open and send' : 'Keep building'; }
    else if (p.can_draft) { sub = p.unlocked ? 'Unlocked.' : 'You can start now, while your teacher scores your work.'; label = 'Build it'; }
    else sub = 'Opens when you pass the quizzes for ' + p.need + ' myths.';
    return row(done, name, label ? el('a', { class: 'btn small' + (done || p.status === 'submitted' ? '' : ' primary'), id: 'place-go', href: href, text: label }) : null, sub, 'place');
  }
  // Place 1 as a choice (routes/places.js). It is ticked as soon as it is built, which is when its author has played
  // both actions; the teacher's reading goes on beside it and nobody waits for it.
  function choiceRow(p, name, href) {
    var el = c.el, sub, label = null, strong = false, done = p.has_live && p.status !== 'returned';
    var later = p.kind === 'consequence', both = later ? 'play it once for each opening' : 'play both actions';
    var fix = p.changed ? ' Your changes count once you ' + both + ' again.' : '';
    if (p.status === 'returned') { sub = 'Your teacher sent it back' + (p.note ? ': "' + p.note + '"' : '.'); label = 'Revise'; strong = true; }
    else if (p.status === 'approved') { sub = p.unsent ? 'Built. You changed it after it was approved. Send the change to your teacher.' : 'Built and approved.' + fix; label = p.unsent ? 'Open and send' : 'Open'; strong = p.unsent; }
    else if (p.status === 'submitted') { sub = 'Built. With your teacher.' + fix; label = 'Open'; }
    else if (p.status && p.has_live && p.sends === false) { sub = 'Built.' + (p.changed ? fix : ' Your teacher can read it at any time.'); label = 'Open'; strong = !!p.changed; }
    else if (p.status && p.has_live) { sub = 'Built.' + (p.changed ? fix : p.can_send ? ' Send it to your teacher.' : ' You can send it once your myths are finished.'); label = !p.changed && p.can_send ? 'Open and send' : 'Open'; strong = !p.changed && p.can_send; }
    else if (p.status) { sub = p.left ? plural(p.left, 'thing') + ' left on its list.' : 'Now ' + both + '.'; label = 'Keep building'; strong = true; }
    else if (p.can_draft) { sub = p.unlocked ? 'Unlocked.' : 'You can start now, while your teacher scores your work.'; label = 'Build it'; strong = true; }
    else sub = later && !p.need ? 'Opens when the place before it is built.' : 'Opens when you pass the quizzes for ' + p.need + ' myths.';
    return row(done, name, label ? el('a', { class: 'btn small' + (strong ? ' primary' : ''), id: 'place-go', href: href, text: label }) : null, sub, 'place');
  }

  function drawWeek(island) {
    var el = c.el, w = island.week || { opening: [], round: null, place: null }, r = w.round, kids = [], n = island.next_step;
    // Redrawn only when something changed, so a list being read (or tabbed through) stays put
    var now = JSON.stringify([w, n]); if (now === listShown) return; listShown = now;
    kids.push(el('h2', { text: 'This week' }));
    if (n && n.text) kids.push(el('p', { id: 'next-line', 'data-key': n.key, 'aria-live': 'polite' }, el('strong', { text: 'Next: ' }), n.text));
    if (w.opening.length) kids.push(el('ul', { class: 'week-list', id: 'opening-list' }, w.opening.map(function (o) { return row(o.done, o.label, o.state ? el('span', { class: 'muted', style: 'font-size:0.88rem', text: o.state }) : null, null, o.key); })));
    if (r) {
      // Once the round is finished, the myths left over are a bonus and fold away
      var main = r.finished ? r.myths.filter(function (m) { return m.won; }) : r.myths, bonus = r.finished ? r.myths.filter(function (m) { return !m.won; }) : [];
      var total = r.myths.filter(function (m) { return m.counts; }).length;
      kids.push(el('p', { class: 'week-count', id: 'week-count', text: r.finished ? 'You have finished ' + r.done + ' myth' + (r.done === 1 ? '' : 's') + '. That is all you need.' : 'Finish any ' + r.need + ' of these ' + total + ' myths. For each one, pass its quiz, then do its Comprehension Connection or side quest. You have finished ' + r.done + '.' }));
      kids.push(el('ul', { class: 'week-list', id: 'myth-list' }, main.map(mythRow)));
      if (bonus.length) kids.push(el('details', { id: 'bonus-myths' }, el('summary', { text: 'More myths (bonus)' }), el('ul', { class: 'week-list' }, bonus.map(mythRow))));
    }
    // The places already built each keep a line, with what is still to do for them; then the place being built
    var built = ((w.place && w.place.others) || []).map(function (o) {
      var sub = o.ask === 'send' ? 'Built. Send it to your teacher.' : o.ask === 'resend' ? 'Built. You changed it after it was approved. Send the change to your teacher.' : o.status === 'submitted' ? 'Built. With your teacher.' : o.status === 'approved' ? 'Built and approved.' : 'Built.';
      return row(true, 'Place ' + o.place + (o.name ? ': ' + o.name : ''), el('a', { class: 'btn small' + (o.ask ? ' primary' : ''), id: 'place-go-' + o.place, href: o.href, text: o.ask ? 'Open and send' : 'Open' }), sub, 'place-' + o.place); });
    if (w.place && (r || w.place.status || built.length)) kids.push(el('ul', { class: 'week-list', id: 'place-list', style: 'border-top:2px solid #111' }, built.concat([placeRow(w.place)])));
    weekCard.replaceChildren.apply(weekCard, kids);
  }

  function draw(island, o) {
    var el = c.el, p = (island.week || {}).places;
    if (p) $('places-line').replaceChildren.apply($('places-line'), Array.from({ length: p.total }, function (_, i) { return el('i', { class: i < p.built ? 'built' : '', 'aria-hidden': 'true' }); })
      .concat(el('span', { text: p.built + ' of ' + p.total + ' places built' })));
    // The trouble's own editor explains itself; the reminder belongs under wording that is finished
    $('trouble-tie').style.display = island.trouble && island.trouble.status === 'approved' ? '' : 'none';
    var paid = $('trouble-points'); if (paid && island.founding_points && island.founding_points.paid) paid.style.display = 'none';   // said once, in the news
    drawWeek(island);
    var pts = $('extras-points'); if (pts && Number.isInteger(island.points)) pts.textContent = plural(island.points, 'point') + ' to spend. Points are for spending; they are not a rank.';
    show(!!o.pieceOpen);
  }

  // ── Extras ────────────────────────────────────────────────────────────────
  function directions(q) {
    var el = c.el;
    return el('details', { id: 'side-' + q.god, class: 'side-quest' }, el('summary', { text: q.title + ' (' + q.points + ' points)' + (q.unlocked ? '' : ' 🔒') }),
      q.unlocked ? el('div', { class: 'directions', style: 'color:#111;margin-bottom:8px', text: q.directions }) : el('p', { class: 'muted', style: 'margin:0 0 8px', text: q.lock_reason }),
      q.unlocked && q.links.length ? el('ul', { style: 'margin:0 0 8px;padding-left:20px;line-height:1.6' }, q.links.map(function (l) { return el('li', {}, el('a', { href: l.url, target: '_blank', rel: 'noopener noreferrer', text: l.label })); })) : null,
      q.unlocked && q.images.length ? el('div', { class: 'ref-images' }, q.images.map(function (s) { return el('img', { src: s, alt: 'Reference picture for this side quest' }); })) : null);
  }
  function drawExtras(island) {
    var el = c.el, show = (island.page || {}).show || {}, kids = [], openIds = Array.from(extras.querySelectorAll('details[open]')).map(function (d) { return d.id; });
    var part = function (id, title) { var s = el('div', { class: 'extra', id: id }, title ? el('h3', { text: title }) : null); for (var i = 2; i < arguments.length; i++) if (arguments[i]) s.append(arguments[i]); return s; };
    var link = function (href, text) { return el('a', { class: 'btn small', href: href, text: text }); };
    // The older boxes are moved in whole, not rebuilt; island.html still draws and shows them
    var gods = $('gods-row'), town = $('settlement'), relics = $('relics');
    kids.push(el('h2', { id: 'extras-title', tabindex: '-1', style: 'margin:0 0 10px;font-size:1.1rem', text: 'Extras' }));
    kids.push(part('extra-links', null, el('div', { class: 'feature-row' }, link('/quiz.html', 'All quizzes'), link('/world.html', 'World map'),
      show.crews ? link('/crew.html', 'Crew') : null, show.walk ? link('/walk.html', 'Walk') : null, show.terrain ? link('/terrain.html', 'Terrain') : null), el('p', { id: 'extras-points', class: 'muted', style: 'margin:10px 0 0;font-size:0.9rem' })));
    kids.push(part('extra-gods', null, gods));
    if (show.settlement) kids.push(part('extra-settlement', null, town));
    if (show.relics) kids.push(part('extra-relics', null, relics));
    var sq = island.side_quests || [];
    if (sq.length) kids.push(part('extra-side', 'Side quests', el('p', { class: 'muted', style: 'margin:0 0 6px;font-size:0.9rem', text: 'A side quest can take the place of a Comprehension Connection.' }), el('div', {}, sq.map(directions))));
    // With the older pieces switched on, their list is here; with them hidden, only work already started
    var quests = island.quests || [];
    if (quests.length) kids.push(part('extra-pieces', show.pieces ? 'Pieces' : 'Work you already started', el('div', {}, quests.map(function (q) {
      return el('div', { class: 'quest' }, el('div', { class: 'row' }, el('span', { class: 'title', text: q.title }), el('span', { class: 'chip ' + (q.pin_status || (q.unlocked ? 'ready' : 'locked')), text: q.pin_status ? c.statusText[q.pin_status] : q.unlocked ? 'Ready to start' : 'Locked' })),
        q.pin_id || q.unlocked ? el('button', { class: 'btn small', onclick: function () { c.startQuest(q); } }, q.pin_id ? 'Open' : 'Start') : el('div', { class: 'meta', text: q.lock_reason })); }))));
    var named = (island.pins || []).filter(function (p) { return !p.quest_id; });
    if (island.map_image) kids.push(part('extra-names', 'Name a place on your map', el('p', { class: 'muted', style: 'margin:0 0 8px;font-size:0.9rem', text: 'Label a river, mountain, or city, with one sentence from the text explaining why it is there.' }),
      el('div', { class: 'feature-row' }, (island.feature_types || []).map(function (t) { return el('button', { class: 'btn small', onclick: function () { c.newFeature(t); } }, c.icons[t] + ' ' + t[0].toUpperCase() + t.slice(1)); })),
      named.length ? el('div', { style: 'margin-top:10px' }, named.map(function (p) { return el('div', { class: 'quest' }, el('div', { class: 'row' }, el('span', { class: 'title', text: p.title || 'Unnamed ' + p.pin_type }), el('span', { class: 'chip ' + p.status, text: c.statusText[p.status] })),
        el('button', { class: 'btn small', onclick: function () { c.openPin(p.pin_id); } }, 'Open')); })) : null));
    extras.replaceChildren.apply(extras, kids);
    openIds.forEach(function (id) { var d = id && $(id); if (d) d.open = true; });
  }

  // The student's own place, on their map. It opens the builder.
  function pin(island) {
    var p = (island.week || {}).place, others = (p && p.others) || [];
    // Built places other than the one being worked on keep their own markers
    var more = others.filter(function (o) { return o.x !== null && o.y !== null; }).map(function (o) { var l = 'Place ' + o.place + (o.name ? ': ' + o.name : '');
      return c.el('button', { class: 'place-pin', id: 'place-pin-' + o.place, type: 'button', style: 'left:' + o.x + '%;top:' + o.y + '%', title: l, 'aria-label': l + '. Open it.', onclick: function (e) { e.stopPropagation(); location.href = o.href; } }, String(o.place)); });
    var wrap = function (main) { if (!more.length) return main; var f = document.createDocumentFragment(); more.forEach(function (m) { f.appendChild(m); }); if (main) f.appendChild(main); return f; };
    if (!p || !p.status || p.x === null || p.y === null) return wrap(null);
    var label = 'Place ' + (p.place || 1) + (p.name ? ': ' + p.name : '');
    return wrap(c.el('button', { class: 'place-pin' + (p.has_live ? '' : ' draft'), id: 'place-pin', type: 'button', style: 'left:' + p.x + '%;top:' + p.y + '%', title: label, 'aria-label': label + '. Open it.',
      onclick: function (e) { e.stopPropagation(); location.href = p.href || '/step_builder.html'; } }, String(p.place || 1)));
  }

  window.CleanIsland = { start: start, draw: draw, extras: drawExtras, pin: pin, on: function () { return !!c; } };
})();
