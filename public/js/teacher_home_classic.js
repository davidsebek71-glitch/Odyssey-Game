// Teacher dashboard home, as it was before December 28, 2026 ("teacher": "classic" in content/island_page.json; loaded by public/js/teacher_home.js).
// Teacher dashboard home (December 19, 2026).
// Puts the most important information at the top of teacher.html, with nothing to click
// first: what is waiting on the teacher (approve, return and unlock right there) and the
// class tracker (one row per student). Also a Toolbox (adjust a student's points, and
// shortcuts to the other administrative tools) and one "Journey logs" button that holds
// the four hero log cards, and one "Last year's tools" button that holds every card this
// year's unit does not use (KEEP_CARDS below lists the ones that stay on the page) and
// the five old boxes from under the cards. Data: GET /api/teacher/dashboard (routes/dashboard.js).
// It checks again about every 30 seconds while the page is on screen, redraws only when
// something changed, and never while you are typing in one of its boxes.
(function () {
  var token = localStorage.getItem('token');
  var grid = document.querySelector('.quick-actions');
  if (!token || !grid || document.getElementById('teacher-home')) return;

  var EVERY = 30000, MAX_GAP = 240000;
  var PERIOD_KEY = 'teacherHomePeriod';
  var period = localStorage.getItem(PERIOD_KEY) || '';
  var data = null, lastJson = '', lastAt = 0, gap = EVERY, busy = false;
  var sortKey = 'name', sortDir = 1, openPanel = null, openText = {}, readVersion = {}, rereadNote = {}, returning = null, scoring = null, scoreDraft = {}, flash = null;
  var RETURN_REASONS = ['Add more detail from the myth.', 'Check your spelling and punctuation.', 'This does not answer the task yet. Reread the directions.',
    'Add your question for visitors.', 'The photo is missing or hard to read.'];

  function el(tag, attrs, kids) {
    var n = document.createElement(tag), k;
    for (k in (attrs || {})) {
      if (k === 'text') n.textContent = attrs[k];
      else if (k === 'style') n.style.cssText = attrs[k];
      else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] !== null && attrs[k] !== undefined && attrs[k] !== false) n.setAttribute(k, attrs[k] === true ? '' : attrs[k]);
    }
    [].concat(kids || []).forEach(function (c) { if (c !== null && c !== undefined && c !== false) n.append(c); });
    return n;
  }
  function api(method, url, body) {
    return fetch('/api' + url, { method: method, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: body ? JSON.stringify(body) : undefined })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok) throw new Error(d.error || 'Something went wrong.'); return d; }); });
  }

  var S = {
    card: 'background:rgba(20,14,40,0.75);border:1px solid rgba(255,255,255,0.14);border-radius:12px;padding:14px 16px;margin-bottom:14px;',
    btn: 'padding:6px 12px;border-radius:8px;border:1px solid rgba(255,255,255,0.3);background:rgba(255,255,255,0.06);color:#fff;font:inherit;font-size:0.9rem;cursor:pointer;',
    go: 'padding:6px 14px;border-radius:8px;border:1px solid #f0c75e;background:#f0c75e;color:#1a0b2e;font:inherit;font-size:0.9rem;font-weight:700;cursor:pointer;',
    input: 'width:auto;max-width:100%;padding:7px 10px;border-radius:8px;border:1px solid rgba(255,255,255,0.3);background:rgba(10,6,22,0.9);color:#fff;font:inherit;font-size:0.9rem;',
    muted: 'color:rgba(255,255,255,0.62);font-size:0.85rem;',
    h: 'margin:0 0 8px;font-size:1.05rem;color:#f0c75e;font-weight:700;'
  };
  var root = el('section', { id: 'teacher-home', 'aria-label': 'Class at a glance', style: 'margin:0 0 22px;color:#fff;text-align:left;' });
  grid.parentNode.insertBefore(root, grid);
  // Three parts: the bar and the Toolbox (redrawn), the tucked-away boxes (never removed
  // from the page, only shown or hidden, because the dashboard's own code keeps writing
  // into them), and the waiting list and tracker (redrawn).
  var top = el('div', { id: 'th-top' }), slots = el('div', { id: 'th-slots' }), main = el('div', { id: 'th-main' });
  root.append(top, slots, main);

  // ── The four hero log cards go behind one button (moved, not removed) ──────
  var logs = el('div', { id: 'journey-logs', style: 'display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:14px;' });
  ['openVoyageLogModal', 'openHerculesLogModal', 'openTheseusLogModal', 'openPerseusLogModal'].forEach(function (fn) {
    var c = grid.querySelector('.action-card[onclick*="' + fn + '"]');
    if (c) logs.append(c);
  });

  // ── Cards this year's unit does not use go behind one button (moved, not removed).
  // David, December 19: with the new section on top, the cards it replaces made the page
  // look busy. Only the cards named in KEEP_CARDS stay on the page. To bring one back,
  // add a piece of its onclick text here. Manage Students and Alliance Doctor are also
  // buttons in the Toolbox; Award and Deduct Points are replaced by the Toolbox adjuster.
  var KEEP_CARDS = ['island_review.html', 'reading_admin.html', 'monsters_admin.html', 'openFateWheelModal'];
  var oldCards = el('div', { id: 'old-cards', style: 'display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:14px;margin-bottom:14px;' });
  [].slice.call(grid.querySelectorAll('.action-card')).forEach(function (c) {
    var on = c.getAttribute('onclick') || '';
    if (!KEEP_CARDS.some(function (k) { return on.indexOf(k) >= 0; })) oldCards.append(c);
  });

  // ── Last year's boxes under the cards go behind the same button (moved, not removed).
  // They read the old alliance pool, buildings and side quests. Manage Alliances goes in
  // the Toolbox. This script runs before those boxes exist in the page, so it waits.
  var old = el('div', { id: 'old-panels', style: 'display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:14px;align-items:start;' });
  var alliCard = null;
  function tuck() {
    var cardOf = function (id) { var n = document.getElementById(id); return n ? n.closest('.card') : null; };
    var modal = document.getElementById('side-quest-modal');
    var side = modal && modal.previousElementSibling && modal.previousElementSibling.classList.contains('card') ? modal.previousElementSibling : null;
    var lower = document.querySelector('.dashboard-grid');
    if (modal) document.body.appendChild(modal);            // a full-screen pop-up: it must not sit inside a hidden box
    [cardOf('leaderboard-content'), cardOf('pending-content'), side, cardOf('building-requests-content'), cardOf('transactions-content')].forEach(function (c) {
      if (c) { c.style.marginBottom = '0'; old.append(c); }
    });
    alliCard = cardOf('alliance-summary');
    if (alliCard) { alliCard.style.marginBottom = '14px'; alliWrap.append(alliCard); }
    if (lower && !lower.querySelector('.card')) lower.style.display = 'none';
    if (data) draw();
  }
  var logsWrap = el('div', { id: 'th-logs', style: S.card + 'display:none' }, [el('h2', { style: S.h, text: 'Journey logs' }), logs]);
  var oldWrap = el('div', { id: 'th-old', style: S.card + 'display:none' }, [el('h2', { style: S.h, text: 'Last year\'s tools' }),
    el('p', { style: S.muted + 'margin:0 0 10px', text: 'These still read last year\'s alliance points, buildings, grades and side quests, or belong to later ages. Nothing here has been removed. This year\'s approvals are in "Waiting on you", this year\'s progress is in the class tracker, and points are adjusted in the Toolbox.' }),
    oldCards, old]);
  var alliWrap = el('div', { id: 'th-alliances', style: 'display:none' });
  slots.append(alliWrap, logsWrap, oldWrap);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', tuck); else tuck();

  function wait(m) { return m === null || m === undefined ? '' : m < 1 ? 'just now' : m < 60 ? 'waiting ' + m + ' min' : m < 1440 ? 'waiting ' + Math.round(m / 60) + ' hr' : 'waiting ' + Math.round(m / 1440) + ' days'; }
  function holding() {
    var a = document.activeElement;
    return !!(a && a.closest && a.closest('#teacher-home') && a.matches('select, textarea, input:not([type=checkbox]):not([type=radio])'));
  }
  function setPeriod(p) { period = p; localStorage.setItem(PERIOD_KEY, p); lastJson = ''; load(true); }

  function act(promise, okText) {
    return promise.then(function () { flash = { ok: true, text: okText }; returning = null; lastJson = ''; return load(true); })
      // (a place that changed while it was open is fetched again, so its new wording is what shows)
      .catch(function (e) { flash = { ok: false, text: e.message }; if (/changed this place/.test(e.message)) { lastJson = ''; return load(true); } draw(); });
  }
  function review(w, action, note, scores) {
    var url = w.kind === 'place' ? '/teacher/places/' + w.id + '/review' : w.kind === 'step' ? '/teacher/steps/' + w.id + '/review' : w.kind === 'piece' ? '/teacher/island/pins/' + w.id + '/review' : w.kind === 'name' ? '/teacher/settlement/' + w.id + '/review' : '/teacher/island/troubles/' + w.id + '/review';
    var body = { action: action, note: note || '' };
    if (scores) body.scores = scores;
    // A place is approved in the wording the teacher opened under Read, so nothing unread is ever approved
    if (w.kind === 'place') body.version = readVersion[w.kind + ':' + w.id + ':' + w.student_id] || w.version;
    return act(api('POST', url, body).then(function (r) { var key = w.kind + ':' + w.id + ':' + w.student_id; if (scores) { delete scoreDraft[key]; scoring = null; }
      delete openText[key]; delete readVersion[key]; delete rereadNote[key];   // if it comes back later, it comes back closed and unread
      return r; }),
      action === 'approve' ? 'Approved: ' + w.student_name + ', ' + w.title + (scores ? ' (' + (function () { var n = scores.reduce(function (a, b) { return a + b; }, 0), max = (w.rubric || []).reduce(function (a, p) { return a + p.max; }, 0);
        return w.points && max && w.points !== max ? Math.floor(n * w.points / max + 0.5) : n; })() + ' points).' : '.') : 'Sent back to ' + w.student_name + ' with your note.');
  }

  // ── Waiting on you ─────────────────────────────────────────────────────────
  function waitingCard() {
    var c = data.counts, list = data.waiting;
    var tile = function (n, label, hot, id) {
      return el('div', { id: id, style: 'flex:1;min-width:130px;border-radius:10px;padding:10px 12px;border:1px solid ' + (hot && n ? 'rgba(240,199,94,0.7)' : 'rgba(255,255,255,0.14)') + ';background:' + (hot && n ? 'rgba(240,199,94,0.12)' : 'rgba(255,255,255,0.04)') },
        [el('div', { style: S.muted, text: label }), el('div', { style: 'font-size:1.6rem;font-weight:700;color:' + (hot && n ? '#f0c75e' : '#fff'), text: String(n) })]);
    };
    var tiles = el('div', { style: 'display:flex;gap:10px;flex-wrap:wrap;margin-bottom:12px' }, [
      tile(c.pieces, 'Pieces to approve', true, 'th-count-pieces'), tile(c.places || 0, 'Places to read', true, 'th-count-places'), c.steps ? tile(c.steps, 'Island steps', true, 'th-count-steps') : null, tile(c.troubles, 'Founding troubles', true, 'th-count-troubles'),
      data.names_need_approval ? tile(c.names || 0, 'Settlement names', true, 'th-count-names') : null,
      tile(c.locked, 'Locked quizzes', true, 'th-count-locked'),
      tile(list.length ? (c.longest_minutes < 60 ? c.longest_minutes + ' min' : Math.round(c.longest_minutes / 60) + ' hr') : '0 min', 'Longest wait', false, 'th-count-wait')]);
    var rows = list.map(function (w) {
      var key = w.kind + ':' + w.id + ':' + w.student_id, kids = [];
      var sub = [w.class_period + ' period', w.kind === 'piece' ? (w.crew_task ? 'crew task' : w.side_quest_of && !w.required ? 'side quest' : 'island piece') + (w.points ? ', ' + (w.rubric ? 'up to ' : '') + w.points + ' points' + (w.crew_task ? ' for each crew member' : '') : '') : w.kind === 'place' ? (w.is_change ? 'a change to Place ' + w.place + ', which you approved (classmates keep the approved version)' : 'Place ' + w.place + ' of their island, built (both results are under Read)') : w.kind === 'step' ? 'a step of their island, week ' + w.week + ' (the answer is shown under Read)' : w.kind === 'trouble' ? 'founding trouble' : w.kind === 'name' ? 'name and reason, shown to visitors once approved' : w.attempts + ' failed tries', wait(w.minutes)].filter(Boolean).join(' · ');
      var buttons = [];
      if (w.kind !== 'quiz') {
        if (w.text || w.relic) buttons.push(el('button', { type: 'button', style: S.btn, class: 'th-read', onclick: function () { openText[key] = !openText[key]; rereadNote[key] = false; if (openText[key] && w.version) readVersion[key] = w.version; draw(); } }, openText[key] ? 'Hide' : 'Read'));
        buttons.push(el('button', { type: 'button', style: S.btn, class: 'th-return', onclick: function () { returning = returning === key ? null : key; scoring = null; draw(); } }, 'Return'));
        // A rubric piece (P8) is scored first: Approve opens the four scores
        buttons.push(el('button', { type: 'button', style: S.go, class: 'th-approve', onclick: function () {
          // A place is read before it is approved: the first press opens it
          if (w.kind === 'place' && !openText[key]) { openText[key] = true; readVersion[key] = w.version; flash = { ok: false, text: 'Read ' + w.student_name + '\'s place first. Then approve it or return it.' }; draw(); return; }
          if (w.kind === 'piece' && w.rubric) { scoring = scoring === key ? null : key; returning = null; draw(); } else review(w, 'approve');
        } }, w.kind === 'piece' && w.rubric ? 'Score and approve' : 'Approve'));
      } else {
        buttons.push(el('a', { style: S.btn + 'text-decoration:none', href: '/island_review.html?tab=quizzes&period=' + encodeURIComponent(w.class_period) }, 'See attempts'));
        buttons.push(el('button', { type: 'button', style: S.go, class: 'th-unlock', onclick: function () {
          act(api('POST', '/teacher/quizzes/clear', { student_id: w.student_id, quiz_key: w.id }), 'Unlocked the ' + w.title.replace(' locked', '') + ' for ' + w.student_name + '.');
        } }, 'Unlock'));
      }
      kids.push(el('div', { style: 'display:flex;gap:10px;align-items:center;flex-wrap:wrap' }, [
        el('div', { style: 'flex:1;min-width:220px' }, [el('div', { style: 'font-weight:600', text: w.student_name + ' · ' + w.title }), el('div', { style: S.muted, text: sub })]),
        el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' }, buttons)]));
      if (openText[key] && (w.text || w.relic)) {
        // A place that changed while it was open: say so, and from here on it is the new wording that is being read
        if (w.kind === 'place' && readVersion[key] && readVersion[key] !== w.version) { readVersion[key] = w.version; rereadNote[key] = true; }
        if (rereadNote[key]) { kids.push(el('div', { class: 'th-changed', role: 'status', style: 'margin-top:8px;padding:8px 12px;border-radius:8px;border:1px solid rgba(240,199,94,0.7);color:#f0c75e;font-size:0.9rem', text: 'The student changed this place after you opened it. This is the new wording.' })); }
        if (w.text) kids.push(el('div', { class: 'th-text', style: 'margin-top:8px;padding:10px 12px;border-radius:8px;background:rgba(255,255,255,0.05);white-space:pre-wrap;line-height:1.5;font-size:0.92rem', text: w.text }));
        // P9: the relic the piece leaves is approved with it
        if (w.relic) kids.push(el('div', { class: 'th-relic', style: 'margin-top:6px;font-size:0.92rem', text: '🏺 Relic: ' + w.relic.name + '. ' + w.relic.line }));
        if (w.has_photo) kids.push(el('a', { style: S.muted + 'display:inline-block;margin-top:6px;color:#f0c75e', href: '/island_review.html', text: 'This piece has a photo. Open it in Island Approvals to see it.' }));
      }
      if (scoring === key && w.rubric) {
        var draft = scoreDraft[key] || (scoreDraft[key] = w.rubric.map(function () { return ''; }));
        var max = w.rubric.reduce(function (n, p) { return n + p.max; }, 0);
        var sum = el('strong', { class: 'th-score-sum' });
        // A quest worth a different number of points than its rubric adds up to is scaled (halves up)
        var total = function () { var n = draft.reduce(function (a, v) { return a + (parseInt(v) || 0); }, 0);
          sum.textContent = n + ' of ' + max + (w.points && w.points !== max ? ', which is ' + Math.floor(n * w.points / max + 0.5) + ' of ' + w.points + ' points' : ' points'); };
        total();
        kids.push(el('div', { class: 'th-scores', style: 'display:grid;gap:6px;margin-top:8px' }, w.rubric.map(function (p, i) {
          var box = el('input', { type: 'number', min: '0', max: String(p.max), step: '1', class: 'th-score', style: S.input + 'width:70px', 'aria-label': p.label + ', 0 to ' + p.max,
            oninput: function () { draft[i] = box.value; total(); } });
          box.value = draft[i];
          return el('label', { style: 'display:flex;gap:10px;align-items:center' }, [box, el('span', { text: p.label + ' (0 to ' + p.max + ')' })]);
        }).concat([el('div', { style: 'display:flex;gap:10px;align-items:center;flex-wrap:wrap' }, [sum,
          el('button', { type: 'button', style: S.go, class: 'th-approve-scored', onclick: function () {
            if (draft.some(function (v) { return String(v).trim() === ''; })) { flash = { ok: false, text: 'Give all ' + w.rubric.length + ' scores before approving.' }; drawFlash(); return; }
            review(w, 'approve', '', draft.map(Number));
          } }, 'Approve with these scores')])])));
      }
      if (returning === key) {
        var note = el('input', { type: 'text', class: 'th-note', style: S.input + 'flex:1;min-width:220px', placeholder: 'Tell the student what to change', 'aria-label': 'Note to the student' });
        var pick = el('select', { style: S.input, 'aria-label': 'Ready-made reasons', onchange: function () { if (pick.value) { note.value = pick.value; note.focus(); } } },
          [el('option', { value: '', text: 'Ready-made reasons…' })].concat(RETURN_REASONS.map(function (r) { return el('option', { value: r, text: r }); })));
        kids.push(el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;margin-top:8px' }, [pick, note,
          el('button', { type: 'button', style: S.go, class: 'th-send-back', onclick: function () {
            if (!note.value.trim()) { flash = { ok: false, text: 'Add a note telling the student what to change.' }; note.focus(); drawFlash(); return; }
            review(w, 'return', note.value.trim());
          } }, 'Send back')]));
      }
      return el('div', { class: 'th-wait', 'data-kind': w.kind, 'data-student': w.student_name, style: 'padding:10px 0;border-top:1px solid rgba(255,255,255,0.1)' }, kids);
    });
    return el('div', { id: 'th-waiting', style: S.card }, [
      el('h2', { style: S.h, text: 'Waiting on you' }), tiles,
      el('div', { id: 'th-flash', role: 'status', style: 'min-height:0' }),
      list.length ? el('div', {}, [el('div', { style: S.muted, text: 'Oldest first.' })].concat(rows))
        : el('div', { id: 'th-nothing', style: S.muted, text: 'Nothing is waiting on you.' })]);
  }
  function drawFlash() {
    var f = document.getElementById('th-flash');
    if (!f) return;
    f.replaceChildren();
    if (flash) f.append(el('div', { style: 'margin:0 0 8px;padding:8px 12px;border-radius:8px;font-size:0.9rem;border:1px solid ' + (flash.ok ? 'rgba(110,231,160,0.6)' : 'rgba(248,113,113,0.7)') + ';color:' + (flash.ok ? '#6ee7a0' : '#fca5a5'), text: flash.text }));
  }

  // ── Class tracker ──────────────────────────────────────────────────────────
  function trackerCard() {
    var weeks = data.weeks, rows = data.students.slice();
    var val = {
      name: function (s) { return s.name.toLowerCase(); }, period: function (s) { return s.class_period || ''; }, crew: function (s) { return (s.crew_name || '~').toLowerCase(); },
      map: function (s) { return s.has_map ? 1 : 0; }, trouble: function (s) { return { approved: 3, submitted: 2, returned: 1 }[s.trouble] || 0; },
      quizzes: function (s) { return s.quiz_passed; }, gods: function (s) { return s.gods_won; }, pieces: function (s) { return s.pieces.published; },
      points: function (s) { return s.points; }, town: function (s) { return (s.town.is_town ? 100 : 0) + (s.settlement ? 50 : 0) + s.town.done; }
    };
    weeks.forEach(function (w, i) { val['w' + w.week] = function (s) { return s.quizzes[i]; }; });
    var f = val[sortKey] || val.name;
    rows.sort(function (a, b) { var x = f(a), y = f(b); return (x < y ? -1 : x > y ? 1 : a.name.localeCompare(b.name)) * sortDir; });
    var th = function (key, label, title) {
      return el('th', { style: 'padding:6px 8px;text-align:' + (key === 'name' || key === 'crew' ? 'left' : 'center') + ';white-space:nowrap', 'aria-sort': sortKey === key ? (sortDir > 0 ? 'ascending' : 'descending') : null },
        el('button', { type: 'button', class: 'th-sort', 'data-key': key, title: title || 'Sort by ' + label, style: 'background:none;border:none;color:' + (sortKey === key ? '#f0c75e' : 'rgba(255,255,255,0.8)') + ';font:inherit;font-weight:700;font-size:0.85rem;cursor:pointer;padding:0',
          onclick: function () { if (sortKey === key) sortDir = -sortDir; else { sortKey = key; sortDir = key === 'name' || key === 'crew' || key === 'period' ? 1 : -1; } draw(); } },
          label + (sortKey === key ? (sortDir > 0 ? ' ▲' : ' ▼') : '')));
    };
    var td = function (kids, attrs) { return el('td', Object.assign({ style: 'padding:6px 8px;text-align:center;border-top:1px solid rgba(255,255,255,0.08);white-space:nowrap' }, attrs || {}), kids); };
    var yes = function () { return el('span', { style: 'color:#6ee7a0;font-weight:700', 'aria-label': 'done', text: '✓' }); };
    var no = function () { return el('span', { style: 'color:rgba(255,255,255,0.35)', 'aria-label': 'not yet', text: '·' }); };
    var head = [th('name', 'Student')];
    if (!period) head.push(th('period', 'Period'));
    head.push(th('crew', 'Crew'), th('map', 'Map'), th('trouble', 'Trouble', 'Founding trouble'));
    weeks.forEach(function (w) { head.push(th('w' + w.week, 'Wk ' + w.week, 'Required reading quizzes passed in week ' + w.week)); });
    head.push(th('gods', 'Gods'), th('pieces', 'Pieces', 'Published, with any waiting or returned'), th('points', 'Points', 'Points earned. This is the grade. Spending on a settlement does not lower it.'), th('town', 'Town', 'The settlement, and the steps met toward a town (the Classical Age)'));
    var body = rows.map(function (s) {
      var cells = [el('td', { style: 'padding:6px 8px;border-top:1px solid rgba(255,255,255,0.08);white-space:nowrap' },
        el('a', { href: '/island.html?student=' + s.student_id, style: 'color:#fff;font-weight:600;text-decoration:none', target: '_blank', title: 'Open this student\'s island', text: s.name }))];
      if (!period) cells.push(td(s.class_period || ''));
      cells.push(el('td', { style: 'padding:6px 8px;border-top:1px solid rgba(255,255,255,0.08);' + S.muted, text: s.crew_name || 'none' }));
      cells.push(td(s.has_map ? yes() : no(), { 'data-col': 'map' }));
      cells.push(td(s.trouble === 'approved' ? yes() : s.trouble === 'submitted' ? el('span', { style: 'color:#f0c75e', text: 'waiting' }) : s.trouble === 'returned' ? el('span', { style: 'color:#fca5a5', text: 'returned' }) : s.trouble === 'draft' ? el('span', { style: S.muted, text: 'draft' }) : no(), { 'data-col': 'trouble' }));
      weeks.forEach(function (w, i) {
        var n = s.quizzes[i];
        cells.push(td(el('span', { style: n >= w.total ? 'color:#6ee7a0;font-weight:700' : n ? '' : 'color:rgba(255,255,255,0.35)', text: n + ' of ' + w.total }), { 'data-col': 'w' + w.week }));
      });
      cells.push(td([String(s.gods_won) + ' of ' + data.god_total], { 'data-col': 'gods' }));
      var pc = [String(s.pieces.published)];
      if (s.pieces.waiting) pc.push(el('span', { style: 'color:#f0c75e', title: 'waiting for you', text: ' +' + s.pieces.waiting + ' waiting' }));
      if (s.pieces.returned) pc.push(el('span', { style: 'color:#fca5a5', title: 'returned to the student', text: ' ' + s.pieces.returned + ' returned' }));
      cells.push(td(pc, { 'data-col': 'pieces' }));
      cells.push(td([String(s.points)].concat(
        s.to_spend !== s.points ? [el('span', { style: S.muted, title: 'Points left to spend. The grade is the first number.', text: ' (' + s.to_spend + ' to spend)' })] : [],
        s.quiz_locked ? [el('span', { style: 'color:#fca5a5', title: 'has a locked quiz', text: ' 🔒' })] : []), { 'data-col': 'points' }));
      var stepText = s.town.steps.map(function (x) { return (x.done ? '✓ ' : '○ ') + x.label; }).join('\n');
      var townCell = s.town.is_town
        ? el('span', { style: 'padding:2px 8px;border-radius:999px;background:rgba(110,231,160,0.15);color:#6ee7a0;font-weight:700', text: '🏘️ Town' + (s.town.by_hand ? ' (by hand)' : '') })
        : [s.settlement ? el('span', { title: 'Settlement founded', text: s.settlement.icon + ' ' }) : null, s.town.done + ' of ' + s.town.total];
      cells.push(td(townCell, { 'data-col': 'town', title: (s.settlement ? s.settlement.level_name + (s.settlement.name ? ' of ' + s.settlement.name : (s.settlement.name_removed ? ' (name removed; waiting for a new one)' : ' (no name)')) + '\n' : 'No settlement yet\n') + stepText }));
      return el('tr', { class: 'th-student', 'data-student': s.name }, cells);
    });
    return el('div', { id: 'th-tracker', style: S.card + 'overflow-x:auto' }, [
      el('h2', { style: S.h, text: 'Class tracker' + (period ? ', ' + period + ' period' : ', all periods') + ' (' + rows.length + ' students)' }),
      rows.length ? el('table', { style: 'width:100%;border-collapse:collapse;font-size:0.9rem' }, [el('thead', {}, el('tr', {}, head)), el('tbody', {}, body)])
        : el('div', { style: S.muted, text: 'No students in this period.' }),
      rows.length ? el('p', { style: S.muted + 'margin:10px 0 0', text: 'Click a column heading to sort. Hover over Town to see which steps are met; a town is granted by itself when all are. Click a name to open that student\'s island. Points earned are the grade; spending does not lower it.' }) : null]);
  }

  // ── Toolbox ────────────────────────────────────────────────────────────────
  var adjustMsg = null, grantMsg = null, nameMsg = null, removing = null;
  function toolboxPanel() {
    var who = el('select', { id: 'th-adjust-student', style: S.input + 'min-width:200px', 'aria-label': 'Student' },
      [el('option', { value: '', text: 'Choose a student…' })].concat(data.students.slice().sort(function (a, b) { return a.name.localeCompare(b.name); })
        .map(function (s) { return el('option', { value: s.student_id, text: s.name + (period ? '' : ' (' + s.class_period + ')') + ' · ' + s.points + ' points' + (s.to_spend !== s.points ? ', ' + s.to_spend + ' to spend' : '') }); })));
    var dir = el('select', { id: 'th-adjust-dir', style: S.input, 'aria-label': 'Add or remove' }, [el('option', { value: '1', text: 'Add' }), el('option', { value: '-1', text: 'Remove' })]);
    var amt = el('input', { id: 'th-adjust-amount', type: 'number', min: '1', max: '500', step: '1', style: S.input + 'width:90px', placeholder: 'Points', 'aria-label': 'Points' });
    var why = el('input', { id: 'th-adjust-reason', type: 'text', maxlength: '300', style: S.input + 'flex:1;min-width:220px', placeholder: 'Reason (kept with the adjustment)', 'aria-label': 'Reason' });
    var msg = el('div', { id: 'th-adjust-msg', role: 'status', style: 'margin-top:8px;font-size:0.9rem' });
    var show = function () {
      msg.replaceChildren();
      if (!adjustMsg) return;
      msg.append(el('span', { style: 'color:' + (adjustMsg.ok ? '#6ee7a0' : '#fca5a5'), text: adjustMsg.text }));
      if (adjustMsg.undo) msg.append(' ', el('button', { type: 'button', id: 'th-adjust-undo', style: S.btn, onclick: function () { var u = adjustMsg.undo; send(u.student_id, u.amount, u.reason, true); } }, 'Undo'));
    };
    var send = function (studentId, amount, reason, isUndo) {
      api('POST', '/teacher/points/adjust', { student_id: studentId, amount: amount, reason: reason }).then(function (r) {
        var ch = r.changed;
        adjustMsg = { ok: true, text: (isUndo ? 'Undone. ' : '') + r.student.name + ': ' + (ch > 0 ? 'added ' + ch : ch < 0 ? 'removed ' + (-ch) : 'nothing to remove') + (ch ? ' point' + (Math.abs(ch) === 1 ? '' : 's') : '') + '. Balance is now ' + r.balance + '.' +
          (ch !== amount ? ' (A balance cannot go below zero.)' : ''), undo: !isUndo && ch ? { student_id: studentId, amount: -ch, reason: 'Undo: ' + reason } : null };
        lastJson = ''; return load(true);
      }).catch(function (e) { adjustMsg = { ok: false, text: e.message }; show(); });
    };
    var go = el('button', { type: 'button', id: 'th-adjust-go', style: S.go, onclick: function () {
      var n = Number(amt.value);
      if (!who.value) { adjustMsg = { ok: false, text: 'Choose a student.' }; return show(); }
      if (!Number.isInteger(n) || n < 1 || n > 500) { adjustMsg = { ok: false, text: 'Enter a whole number of points from 1 to 500.' }; return show(); }
      if (why.value.trim().length < 3) { adjustMsg = { ok: false, text: 'Add a short reason.' }; return show(); }
      send(parseInt(who.value), n * Number(dir.value), why.value.trim(), false);
    } }, 'Adjust');
    // Grant a town by hand (or take a hand grant back). A town a student earned is never taken away.
    var sorted = data.students.slice().sort(function (a, b) { return a.name.localeCompare(b.name); });
    var gWho = el('select', { id: 'th-grant-student', style: S.input + 'min-width:200px', 'aria-label': 'Student for the town' },
      [el('option', { value: '', text: 'Choose a student…' })].concat(sorted.map(function (s) {
        return el('option', { value: s.student_id, text: s.name + (period ? '' : ' (' + s.class_period + ')') + ' · ' + (s.town.is_town ? 'town' + (s.town.by_hand ? ', by hand' : '') : s.town.done + ' of ' + s.town.total + ' steps') });
      })));
    var gMsg = el('span', { id: 'th-grant-msg', role: 'status', style: 'font-size:0.9rem' });
    var gShow = function () { gMsg.textContent = grantMsg ? grantMsg.text : ''; gMsg.style.color = grantMsg && !grantMsg.ok ? '#fca5a5' : '#6ee7a0'; };
    var grant = function (undo) {
      if (!gWho.value) { grantMsg = { ok: false, text: 'Choose a student.' }; return gShow(); }
      api('POST', '/teacher/settlement/' + gWho.value + '/grant', { level: 'town', undo: !!undo }).then(function (r) {
        grantMsg = { ok: true, text: r.undone ? 'Taken back from ' + r.student.name + '.' : r.already ? r.student.name + ' already has a town.' : r.student.name + ' now has a town.' };
        lastJson = ''; return load(true);
      }).catch(function (e) { grantMsg = { ok: false, text: e.message }; gShow(); });
    };
    var grantRow = data.town_rule ? [
      el('div', { style: 'font-weight:600;margin:14px 0 6px', text: 'Give a student a town by hand (the Classical Age)' }),
      el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;align-items:center' }, [gWho,
        el('button', { type: 'button', id: 'th-grant-go', style: S.go, onclick: function () { grant(false); } }, 'Give a town'),
        el('button', { type: 'button', id: 'th-grant-undo', style: S.btn, onclick: function () { grant(true); } }, 'Take it back'), gMsg]),
      el('p', { style: S.muted + 'margin:6px 0 0', text: 'A town comes by itself when a student meets every step. Use this only for an exception. "Take it back" undoes a town given by hand, never one a student earned.' })] : [];
    // Settlement names: every name in view, newest first. Names show to everyone at once
    // (David, December 19); Remove takes one down with a note so the student tries again.
    var named = data.students.filter(function (s) { return s.settlement && (s.settlement.name || s.settlement.name_removed); })
      .sort(function (a, b) { var x = a.settlement.named_minutes, y = b.settlement.named_minutes; return (x === null ? 1e9 : x) - (y === null ? 1e9 : y); });
    var nameRows = named.map(function (s) {
      var st = s.settlement, kids = [];
      kids.push(el('div', { style: 'display:flex;gap:10px;align-items:center;flex-wrap:wrap' }, [
        el('div', { style: 'flex:1;min-width:220px' }, st.name_removed
          ? [el('span', { style: 'font-weight:600', text: s.name }), el('span', { style: 'color:#fca5a5', text: ' · name removed; waiting for a new one' })]
          : [el('span', { style: 'font-weight:700;color:#f0c75e', text: st.name }), el('span', { style: 'font-weight:600', text: ' · ' + s.name + (period ? '' : ' (' + s.class_period + ')') }),
             el('div', { style: S.muted, text: st.reason || '' })]),
        st.name_removed ? null : el('button', { type: 'button', class: 'th-name-remove', style: S.btn, onclick: function () { removing = removing === s.student_id ? null : s.student_id; draw(); } }, 'Remove')]));
      if (removing === s.student_id && !st.name_removed) {
        var why = el('input', { type: 'text', class: 'th-name-note', maxlength: '300', style: S.input + 'flex:1;min-width:220px', 'aria-label': 'Note to the student', value: 'Choose a name that comes from the myths we have read.' });
        kids.push(el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;margin-top:6px' }, [why,
          el('button', { type: 'button', class: 'th-name-send', style: S.go, onclick: function () {
            if (!why.value.trim()) { nameMsg = { ok: false, text: 'Add a note telling the student what to change.' }; return draw(); }
            api('POST', '/teacher/settlement/' + s.student_id + '/review', { action: 'return', note: why.value.trim() }).then(function () {
              nameMsg = { ok: true, text: 'Removed "' + st.name + '". ' + s.name + ' has been told to choose a new name.' }; removing = null; lastJson = ''; return load(true);
            }).catch(function (e) { nameMsg = { ok: false, text: e.message }; draw(); });
          } }, 'Remove and tell the student')]));
      }
      return el('div', { class: 'th-name', 'data-student': s.name, style: 'padding:8px 0;border-top:1px solid rgba(255,255,255,0.1)' }, kids);
    });
    var namesBlock = data.town_rule ? [
      el('div', { style: 'font-weight:600;margin:14px 0 6px', text: 'Settlement names (' + named.length + ')' }),
      el('div', { id: 'th-names' }, nameRows.length ? nameRows : el('div', { style: S.muted, text: 'No student has named a settlement yet.' })),
      nameMsg ? el('div', { id: 'th-name-msg', role: 'status', style: 'margin-top:6px;font-size:0.9rem;color:' + (nameMsg.ok ? '#6ee7a0' : '#fca5a5'), text: nameMsg.text }) : null,
      el('p', { style: S.muted + 'margin:6px 0 0', text: 'Names show to everyone as soon as a student chooses one. Newest first. Remove takes a name down and tells the student to try again.' })] : [];
    var q = period ? '&period=' + encodeURIComponent(period) : '';
    var link = function (label, href) { return el('a', { style: S.btn + 'text-decoration:none;display:inline-block', href: href, text: label }); };
    var call = function (label, fn) { return typeof window[fn] === 'function' ? el('button', { type: 'button', style: S.btn, onclick: function () { window[fn](); } }, label) : null; };
    var panel = el('div', { id: 'th-toolbox', style: S.card }, [
      el('h2', { style: S.h, text: 'Toolbox' }),
      el('div', { style: 'font-weight:600;margin-bottom:6px', text: 'Adjust a student\'s points (points are the grade)' }),
      el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;align-items:center' }, [who, dir, amt, why, go]), msg].concat(grantRow, namesBlock, [
      el('div', { style: 'font-weight:600;margin:14px 0 6px', text: 'Other tools' }),
      el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' }, [
        call('Alliance Doctor', 'openAllianceDoctor'), call('Manage students', 'openStudentManagementModal'),
        link('Open or close quizzes, unlock a quiz', '/island_review.html?tab=quizzes' + q), link('Gods and frames', '/island_review.html?tab=gods' + q),
        link('Crews', '/island_review.html?tab=crews' + q), link('Home screen and all islands', '/island_review.html?tab=students' + q),
        // The model island: a finished island to play (content/practice_island.json)
        link('Play the model island', '/practice_island.html'),
        // The week 1 step template, to fill in and play as a student would (teacher only for now; content/step_templates.json)
        link('Try the week 1 step template', '/step_builder.html'), link('Bring in scores from Classroom or paper', '/work_credit.html')]),
      el('p', { style: S.muted + 'margin:10px 0 0', text: 'The old Award Points and Deduct Points cards (now under "Last year\'s tools") still change last year\'s alliance pool, not a student\'s points. Use the adjuster here for this year\'s points. Manage Alliances is just below.' })]));
    show(); gShow();
    return panel;
  }

  function draw() {
    if (!data) return;
    var x = window.scrollX, y = window.scrollY;
    var tab = function (p, label) {
      return el('button', { type: 'button', class: 'th-period', 'data-period': p, 'aria-pressed': period === p ? 'true' : 'false', style: S.btn + (period === p ? 'background:#f0c75e;color:#1a0b2e;border-color:#f0c75e;font-weight:700;' : ''), onclick: function () { setPeriod(p); } }, label);
    };
    var toggle = function (name, label) {
      return el('button', { type: 'button', id: 'th-open-' + name, 'aria-expanded': openPanel === name ? 'true' : 'false', style: S.btn + (openPanel === name ? 'border-color:#f0c75e;color:#f0c75e;' : ''), onclick: function () { openPanel = openPanel === name ? null : name; draw(); } }, label);
    };
    var bar = el('div', { style: 'display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:12px' }, [
      el('span', { style: S.muted, text: 'Period' }), tab('', 'All')].concat(data.periods.map(function (p) { return tab(p, p); }), [
      el('span', { style: 'flex:1' }), toggle('toolbox', '🧰 Toolbox'), toggle('logs', '📜 Journey logs (' + logs.children.length + ')'), toggle('old', '🗄️ Last year\'s tools (' + (oldCards.children.length + old.children.length) + ')')]));
    top.replaceChildren.apply(top, openPanel === 'toolbox' ? [bar, toolboxPanel()] : [bar]);
    alliWrap.style.display = openPanel === 'toolbox' ? '' : 'none';
    logsWrap.style.display = openPanel === 'logs' ? '' : 'none';
    oldWrap.style.display = openPanel === 'old' ? '' : 'none';
    main.replaceChildren(waitingCard(), trackerCard());
    drawFlash();
    window.scrollTo(x, y);
  }

  function load(force) {
    if (busy) return Promise.resolve(false);
    busy = true;
    return api('GET', '/teacher/dashboard' + (period ? '?period=' + encodeURIComponent(period) : '')).then(function (d) {
      lastAt = Date.now(); gap = EVERY;
      if (period && d.periods.indexOf(period) < 0) { period = ''; localStorage.removeItem(PERIOD_KEY); lastJson = ''; busy = false; return load(true); }
      var json = JSON.stringify(d);
      if (!force && (json === lastJson || holding())) return false;
      data = d; lastJson = json; draw();
      return true;
    }).catch(function (e) {
      lastAt = Date.now(); gap = Math.min(gap * 2, MAX_GAP);
      if (!data) main.replaceChildren(el('div', { style: S.card + S.muted, text: 'The class view could not load: ' + e.message }));
      return false;
    }).then(function (r) { busy = false; return r; });
  }
  // Returns true when the screen was redrawn. Also called by the tests.
  window.teacherHomeCheck = function () { if (document.hidden || holding()) return Promise.resolve(false); flash = null; return load(false); };
  main.append(el('div', { style: S.card + S.muted, text: 'Loading the class view…' }));
  load(true);
  setInterval(function () { if (!document.hidden && Date.now() - lastAt >= gap && !holding()) load(false); }, 5000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden && Date.now() - lastAt > 10000 && !holding()) load(false); });
})();
