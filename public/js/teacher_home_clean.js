// Teacher dashboard, the clean page (December 28, 2026; content/island_page.json, "teacher": "clean").
// Four things with nothing to click first: what is waiting on the teacher, this week for each period, the class
// (one row per student, matching what the student sees on their island), and a Fate Wheel button. A name in the class
// list opens that student beside the list: their Next line and week, their place to read, their quizzes, and the fixes.
// Everything else is under one "More tools" button. Nothing from the old page is removed: its cards and boxes are moved
// under More tools, "Last year". Tools for a feature students no longer see (crews, the settlement, older pieces) are
// left out until that feature is switched back on in the same file.
// The page as it was is public/js/teacher_home_classic.js ("teacher": "classic"). Loaded by public/js/teacher_home.js.
// Data: GET /api/teacher/dashboard and /api/teacher/dashboard/student/:id (routes/dashboard.js).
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
  var sortKey = 'name', sortDir = 1, find = '', openPanel = null, openStudent = null, studentData = null, studentJson = '', studentErr = null, triesOpen = {}, tries = {}, pointsMsg = null, openText = {}, readVersion = {}, rereadNote = {}, returning = null, scoring = null, scoreDraft = {}, flash = null;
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

  // ── Every card of the old page is moved, never removed. The Fate Wheel is a button in the bar; Island Approvals and
  // Oracle & Labyrinth are links under More tools, so those three cards wait in a holder that is not shown. Every other
  // card, the four journey logs and the five old boxes go under More tools, "Last year".
  var GRID = 'display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:14px;';
  var spare = el('div', { id: 'th-spare', style: 'display:none' });
  var logs = el('div', { id: 'journey-logs', style: GRID });
  ['openVoyageLogModal', 'openHerculesLogModal', 'openTheseusLogModal', 'openPerseusLogModal'].forEach(function (fn) {
    var c = grid.querySelector('.action-card[onclick*="' + fn + '"]');
    if (c) logs.append(c);
  });
  var HAVE_LINKS = ['island_review.html', 'reading_admin.html', 'openFateWheelModal'];
  var oldCards = el('div', { id: 'old-cards', style: GRID + 'margin-bottom:14px;' });
  [].slice.call(grid.querySelectorAll('.action-card')).forEach(function (c) {
    var on = c.getAttribute('onclick') || '';
    (HAVE_LINKS.some(function (k) { return on.indexOf(k) >= 0; }) ? spare : oldCards).append(c);
  });
  grid.style.display = 'none';

  // ── Last year's boxes under the cards go to the same place (moved, not removed).
  // They read the old alliance pool, buildings and side quests. This script may run before those boxes exist, so it waits.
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
  // "Last year" stays in the page, closed, and is only shown or hidden: the old page's own code keeps writing into its boxes
  var oldSummary = el('summary', { id: 'th-old-summary', style: 'cursor:pointer;font-weight:700;color:#f0c75e' });
  var oldWrap = el('details', { id: 'th-old', style: S.card + 'display:none' }, [oldSummary,
    el('p', { style: S.muted + 'margin:10px 0', text: 'These read last year\'s alliance points, buildings, grades and side quests, or belong to last year\'s later ages. Nothing has been removed. This year\'s approvals are in "Waiting on you", this year\'s progress is in the class list, and points are adjusted under Fix or beside a student.' }),
    oldCards, el('div', { style: 'font-weight:600;margin:0 0 8px', text: 'Journey logs' }), logs, el('div', { style: 'height:14px' }), old]);
  var alliWrap = el('div', { id: 'th-alliances', style: 'display:none' });
  slots.append(spare, alliWrap, oldWrap);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', tuck); else tuck();

  function wait(m) { return m === null || m === undefined ? '' : m < 1 ? 'just now' : m < 60 ? 'waiting ' + m + ' min' : m < 1440 ? 'waiting ' + Math.round(m / 60) + ' hr' : 'waiting ' + Math.round(m / 1440) + ' days'; }
  function holding() {
    var a = document.activeElement;
    return !!(a && a.closest && a.closest('#teacher-home, #th-student') && a.matches('select, textarea, input:not([type=checkbox]):not([type=radio])'));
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
    var on = data.show || {};
    var tiles = el('div', { style: 'display:flex;gap:10px;flex-wrap:wrap;margin-bottom:12px' }, [
      tile(c.places || 0, 'Places to read', true, 'th-count-places'), tile(c.troubles, 'Founding troubles', true, 'th-count-troubles'),
      tile(c.locked, 'Locked quizzes', true, 'th-count-locked'),
      // older kinds of work show a tile only while that feature is on, or while something of that kind is waiting
      on.pieces || c.pieces ? tile(c.pieces, 'Pieces to approve', true, 'th-count-pieces') : null, c.steps ? tile(c.steps, 'Island steps', true, 'th-count-steps') : null,
      data.names_need_approval && on.settlement ? tile(c.names || 0, 'Settlement names', true, 'th-count-names') : null,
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

  // ── This week ──────────────────────────────────────────────────────────────
  // One line for each period in view: the week that is open, a button that opens the next one, and four counts.
  function weekCard() {
    var names = function (list) { return list.length < 3 ? list.join(' and ') : list.slice(0, -1).join(', ') + ' and ' + list[list.length - 1]; };
    var count = function (n, label, id) { return el('span', { 'data-count': id, style: 'white-space:nowrap' }, [el('strong', { style: 'font-size:1.15rem;color:#fff', text: String(n) }), ' ' + label]); };
    var rows = (data.this_week || []).map(function (w) {
      var q = '&period=' + encodeURIComponent(w.class_period);
      var open = w.next_week === null ? null : el('button', { type: 'button', class: 'th-open-week', 'data-week': w.next_week, style: w.week === null ? S.go : S.btn, onclick: function () {
        if (!window.confirm('Open week ' + w.next_week + '\'s quizzes for ' + w.class_period + ' period?\n\n' + names(w.next_titles) + '\n\nStudents in that period can take them at once.')) return;
        act(api('POST', '/teacher/quizzes/open', { class_period: w.class_period, open: true, week: w.next_week }), 'Week ' + w.next_week + '\'s quizzes are open for ' + w.class_period + ' period.');
      } }, 'Open week ' + w.next_week + '\'s quizzes');
      var kids = [el('div', { style: 'display:flex;gap:10px;align-items:center;flex-wrap:wrap' }, [
        el('div', { style: 'flex:1;min-width:260px' }, [
          el('span', { style: 'font-weight:700', text: w.class_period + ' period: ' }),
          el('span', { class: 'th-week-open', text: w.week === null ? 'no quizzes are open yet.' : 'week ' + w.week + ' is open (' + names(w.titles) + ').' })]),
        open, el('a', { class: 'th-scores', style: S.btn + 'text-decoration:none', href: '/work_credit.html', text: 'Bring in scores' })])];
      var counts = [count(w.students, w.students === 1 ? 'student' : 'students', 'students')];
      if (w.week !== null) counts.push(count(w.myths_done, 'finished ' + w.need + ' myths', 'myths'), w.to_score ? el('span', { 'data-count': 'to_score', style: 'white-space:nowrap;color:#f0c75e', text: w.to_score + ' with a quiz passed and nothing scored beside it' }) : null);
      if (w.places_open) counts.push(count(w.built, 'built Place 1', 'built'), count(w.sent, 'with you', 'sent'), count(w.approved, 'approved', 'approved'));
      kids.push(el('div', { class: 'th-week-counts', style: S.muted + 'display:flex;gap:6px 18px;flex-wrap:wrap;margin-top:4px' }, counts));
      // Two set-up jobs that stop a class cold if they are missed: the period's home screen, and places being switched on
      if (w.island_home === false) kids.push(el('div', { class: 'th-week-home', style: 'margin-top:6px;color:#f0c75e;font-size:0.9rem' }, [
        'Students in this period still open on last year\'s dashboard, not their island. ',
        el('button', { type: 'button', class: 'th-home-on', style: S.btn, onclick: function () {
          if (!window.confirm('Send ' + w.class_period + ' period to the island when they log in?\n\nYou can switch it back under More tools, Set-up.')) return;
          act(api('POST', '/teacher/home', { class_period: w.class_period, island_home: true }), w.class_period + ' period now opens on the island.');
        } }, 'Switch this period to the island')]));
      if (w.week !== null && !w.places_open) kids.push(el('div', { class: 'th-week-places', style: S.muted + 'margin-top:6px', text: 'Building a place is not open for this period yet ("students" in content/places.json).' }));
      return el('div', { class: 'th-week', 'data-period': w.class_period, style: 'padding:10px 0;border-top:1px solid rgba(255,255,255,0.1)' }, kids);
    });
    return el('div', { id: 'th-week', style: S.card }, [el('h2', { style: S.h, text: 'This week' })].concat(rows.length ? rows : el('div', { style: S.muted, text: 'No students in this period.' })));
  }

  // ── The class ──────────────────────────────────────────────────────────────
  // One row per student, with what the student's own island shows: map, founding trouble, this week's myths, Place 1.
  // A name opens that student beside the list. Columns for hidden features come back with the feature.
  var PLACE = { none: ['not started', 'color:rgba(255,255,255,0.4)'], writing: ['writing', ''], built: ['built', 'color:#6ee7a0;font-weight:700'], sent: ['with you', 'color:#f0c75e;font-weight:700'],
    change: ['change with you', 'color:#f0c75e;font-weight:700'], returned: ['returned', 'color:#fca5a5'], approved: ['✓ approved', 'color:#6ee7a0;font-weight:700'] };
  var PLACE_ORDER = { none: 0, writing: 1, returned: 2, built: 3, sent: 4, change: 5, approved: 6 };
  function trackerCard() {
    var rows = data.students.slice(), on = data.show || {};
    var val = {
      name: function (s) { return s.name.toLowerCase(); }, period: function (s) { return s.class_period || ''; }, crew: function (s) { return (s.crew_name || '~').toLowerCase(); },
      map: function (s) { return s.has_map ? 1 : 0; }, trouble: function (s) { return { approved: 3, submitted: 2, returned: 1 }[s.trouble] || 0; },
      myths: function (s) { return s.round ? s.round.done * 10 + s.round.to_score : -1; }, place: function (s) { return s.place ? PLACE_ORDER[s.place.state] : -1; },
      gods: function (s) { return s.gods_won; }, pieces: function (s) { return s.pieces.published; },
      points: function (s) { return s.points; }, town: function (s) { return (s.town.is_town ? 100 : 0) + (s.settlement ? 50 : 0) + s.town.done; }
    };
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
    head.push(th('map', 'Map'), th('trouble', 'Trouble', 'Founding trouble'), th('myths', 'Myths this week', 'Myths finished this week, of the number needed. A myth is finished when its quiz is passed and its Comprehension Connection or side quest is scored.'),
      th('place', 'Place 1', 'Built means the student has played both actions. It does not wait for you.'), th('gods', 'Gods'), th('points', 'Points', 'Points earned. This is the grade.'));
    if (on.crews) head.push(th('crew', 'Crew'));
    if (on.pieces) head.push(th('pieces', 'Pieces', 'Published, with any waiting or returned'));
    if (on.settlement) head.push(th('town', 'Town', 'The settlement, and the steps met toward a town'));
    var body = rows.map(function (s) {
      var cells = [el('td', { style: 'padding:6px 8px;border-top:1px solid rgba(255,255,255,0.08);white-space:nowrap' },
        el('button', { type: 'button', class: 'th-name', 'data-id': s.student_id, 'aria-expanded': openStudent === s.student_id ? 'true' : 'false', title: 'Open ' + s.name + ' beside the list',
          style: 'background:none;border:none;padding:0;font:inherit;font-weight:600;cursor:pointer;text-decoration:underline;text-underline-offset:3px;color:' + (openStudent === s.student_id ? '#f0c75e' : '#fff'),
          onclick: function () { showStudent(s.student_id); } }, s.name))];
      if (!period) cells.push(td(s.class_period || ''));
      cells.push(td(s.has_map ? yes() : no(), { 'data-col': 'map' }));
      cells.push(td(s.trouble === 'approved' ? yes() : s.trouble === 'submitted' ? el('span', { style: 'color:#f0c75e', text: 'with you' }) : s.trouble === 'returned' ? el('span', { style: 'color:#fca5a5', text: 'returned' }) : s.trouble === 'draft' ? el('span', { style: S.muted, text: 'draft' }) : no(), { 'data-col': 'trouble' }));
      var r = s.round;
      cells.push(td(!r ? el('span', { style: 'color:rgba(255,255,255,0.35)', text: 'no quizzes open' }) : [
        el('span', { style: r.done >= r.need ? 'color:#6ee7a0;font-weight:700' : r.done ? '' : 'color:rgba(255,255,255,0.4)', text: r.done + ' of ' + r.need }),
        r.to_score && r.done < r.need ? el('span', { style: 'color:#f0c75e', title: 'A quiz is passed and nothing is scored beside it yet', text: '  +' + r.to_score + ' to score' }) : null], { 'data-col': 'myths' }));
      var pl = s.place ? PLACE[s.place.state] : null;
      cells.push(td(pl ? el('span', { style: pl[1], title: s.place.name || null, text: pl[0] + (s.place.unsent ? ' (changed since)' : '') }) : el('span', { style: 'color:rgba(255,255,255,0.35)', text: 'not open' }), { 'data-col': 'place' }));
      cells.push(td([String(s.gods_won) + ' of ' + data.god_total], { 'data-col': 'gods' }));
      cells.push(td([String(s.points)].concat(
        s.to_spend !== s.points ? [el('span', { style: S.muted, title: 'Points left to spend. The grade is the first number.', text: ' (' + s.to_spend + ' to spend)' })] : [],
        s.quiz_locked ? [el('span', { style: 'color:#fca5a5', title: 'has a locked quiz', text: ' 🔒' })] : []), { 'data-col': 'points' }));
      if (on.crews) cells.push(el('td', { style: 'padding:6px 8px;border-top:1px solid rgba(255,255,255,0.08);' + S.muted, text: s.crew_name || 'none' }));
      if (on.pieces) { var pc = [String(s.pieces.published)];
        if (s.pieces.waiting) pc.push(el('span', { style: 'color:#f0c75e', text: ' +' + s.pieces.waiting + ' waiting' }));
        if (s.pieces.returned) pc.push(el('span', { style: 'color:#fca5a5', text: ' ' + s.pieces.returned + ' returned' }));
        cells.push(td(pc, { 'data-col': 'pieces' })); }
      if (on.settlement) cells.push(td(s.town.is_town ? '🏘️ Town' + (s.town.by_hand ? ' (by hand)' : '') : (s.settlement ? s.settlement.icon + ' ' : '') + s.town.done + ' of ' + s.town.total,
        { 'data-col': 'town', title: s.town.steps.map(function (x) { return (x.done ? '✓ ' : '○ ') + x.label; }).join('\n') }));
      return el('tr', { class: 'th-student', 'data-student': s.name, style: openStudent === s.student_id ? 'background:rgba(240,199,94,0.1)' : '' }, cells);
    });
    // The search box hides rows as you type; the list itself is not redrawn, so the cursor stays put
    var none = el('div', { id: 'th-find-none', style: S.muted + 'display:none;margin-top:8px', text: 'No student by that name in this view.' });
    var filter = function () { var q = find.trim().toLowerCase(), any = false;
      body.forEach(function (tr) { var hit = !q || tr.getAttribute('data-student').toLowerCase().indexOf(q) !== -1; tr.style.display = hit ? '' : 'none'; any = any || hit; });
      none.style.display = any || !rows.length ? 'none' : ''; };
    var box = el('input', { id: 'th-find', type: 'search', maxlength: '40', style: S.input + 'width:220px', placeholder: 'Find a student…', 'aria-label': 'Find a student by name', oninput: function () { find = box.value; filter(); } });
    box.value = find; filter();
    return el('div', { id: 'th-tracker', style: S.card + 'overflow-x:auto' }, [
      el('div', { style: 'display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:8px' }, [
        el('h2', { style: S.h + 'margin:0;flex:1', text: 'The class' + (period ? ', ' + period + ' period' : ', all periods') + ' (' + rows.length + ')' }), rows.length ? box : null]),
      rows.length ? el('table', { style: 'width:100%;border-collapse:collapse;font-size:0.9rem' }, [el('thead', {}, el('tr', {}, head)), el('tbody', {}, body)])
        : el('div', { style: S.muted, text: 'No students in this period.' }), none,
      rows.length ? el('p', { style: S.muted + 'margin:10px 0 0', text: 'Click a name to open that student beside the list. Click a heading to sort: sort by Place 1 or Myths to see who is behind.' }) : null]);
  }

  // ── One student, beside the list ───────────────────────────────────────────
  // What their own island tells them, their place to read at any time, their quizzes, and the fixes. It stays open while
  // the class list is used, and closes with its button or Escape.
  var drawer = el('aside', { id: 'th-student', 'aria-label': 'One student', tabindex: '-1',
    style: 'display:none;position:fixed;top:0;right:0;bottom:0;width:min(520px,100vw);z-index:900;overflow-y:auto;background:#150d2b;color:#fff;text-align:left;border-left:2px solid #f0c75e;box-shadow:-12px 0 30px rgba(0,0,0,0.5);padding:16px 18px 28px;font-size:0.93rem;line-height:1.5;' });
  document.body.appendChild(drawer);
  function showStudent(id) {
    if (openStudent === id) return closeStudent();
    openStudent = id; studentData = null; studentJson = ''; studentErr = null; triesOpen = {}; tries = {}; pointsMsg = null;
    drawStudent(); draw(); loadStudent(); drawer.focus({ preventScroll: true });
  }
  function closeStudent() {
    var id = openStudent; openStudent = null; studentData = null; studentJson = ''; drawStudent(); draw();
    var back = id && root.querySelector('.th-name[data-id="' + id + '"]'); if (back) back.focus({ preventScroll: true });
  }
  function loadStudent() {
    if (!openStudent) return Promise.resolve();
    var id = openStudent;
    return api('GET', '/teacher/dashboard/student/' + id).then(function (d) {
      if (openStudent !== id) return;
      var json = JSON.stringify(d), same = json === studentJson && !studentErr;
      studentData = d; studentJson = json; studentErr = null;
      if (!same && !typingIn(drawer)) drawStudent();          // redrawn only when something changed, so an open list stays open
    })
      .catch(function (e) { if (openStudent !== id) return; studentErr = e.message; drawStudent(); });
  }
  function typingIn(box) { var a = document.activeElement; return !!(a && box.contains(a) && a.matches('select, textarea, input:not([type=checkbox]):not([type=radio])') && a.value); }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && openStudent && !document.querySelector('.modal.show')) closeStudent(); });
  var WHEN = function (iso) { var d = new Date(iso); return isNaN(d) ? 'soon' : d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); };
  var QUIZ = { passed: 'passed', closed: 'not open', ready: 'open, not taken', in_progress: 'started', cooldown: 'rereading', locked: 'locked' };
  function drawStudent() {
    // On a wide screen the page makes room, so the whole class list stays in view beside the panel
    document.body.style.marginRight = openStudent && window.innerWidth >= 1100 ? '520px' : '';
    if (!openStudent) { drawer.style.display = 'none'; drawer.replaceChildren(); return; }
    drawer.style.display = '';
    var row = (data ? data.students : []).filter(function (s) { return s.student_id === openStudent; })[0], d = studentData;
    var name = d ? d.student.name : row ? row.name : 'Student';
    var H = function (t) { return el('h3', { style: 'margin:18px 0 6px;font-size:0.8rem;letter-spacing:0.08em;text-transform:uppercase;color:#f0c75e', text: t }); };
    var paper = function (t, id) { return el('div', { id: id || null, style: 'background:#fff;color:#111;border-radius:8px;padding:10px 12px;white-space:pre-wrap;line-height:1.5', text: t }); };
    var tick = function (ok, t) { return el('span', { style: 'margin-right:14px;' + (ok ? 'color:#6ee7a0' : 'color:rgba(255,255,255,0.6)'), text: (ok ? '✓ ' : '○ ') + t }); };
    var kids = [el('div', { style: 'display:flex;gap:8px;align-items:flex-start' }, [
      el('div', { style: 'flex:1' }, [el('h2', { id: 'th-student-name', style: 'margin:0;font-size:1.25rem;color:#fff', text: name }),
        el('div', { style: S.muted, text: d ? d.student.class_period + ' period · ' + d.student.email : '' })]),
      el('button', { type: 'button', id: 'th-student-close', style: S.btn, 'aria-label': 'Close ' + name, onclick: closeStudent }, 'Close ✕')])];
    if (studentErr) kids.push(el('p', { style: 'color:#fca5a5', role: 'alert', text: studentErr }));
    if (!d) { if (!studentErr) kids.push(el('p', { style: S.muted, text: 'Loading…' })); drawer.replaceChildren.apply(drawer, kids); return; }
    var st = d.student, again = function () { lastJson = ''; studentJson = ''; return load(true); };
    kids.push(el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;margin-top:10px' }, [
      el('a', { id: 'th-student-island', style: S.go + 'text-decoration:none', href: '/island.html?student=' + st.student_id, target: '_blank', rel: 'noopener', text: 'Visit their island ↗' }),
      typeof window.openEditStudentModal === 'function' ? el('button', { type: 'button', id: 'th-student-edit', style: S.btn, onclick: function () { window.openEditStudentModal(st.student_id, st.name, st.class_period, st.alliance_id); } }, 'Name, period or password') : null]));
    var said = el('div', { id: 'th-student-msg', role: 'status', style: 'margin-top:8px;min-height:0' });
    var say = function () { said.replaceChildren(); if (pointsMsg) said.append(el('div', { style: 'padding:8px 12px;border-radius:8px;border:1px solid ' + (pointsMsg.ok ? 'rgba(110,231,160,0.6)' : 'rgba(248,113,113,0.7)') + ';color:' + (pointsMsg.ok ? '#6ee7a0' : '#fca5a5'), text: pointsMsg.text })); };
    say(); kids.push(said);
    if (st.island_home === false) kids.push(el('p', { style: 'color:#f0c75e;margin:8px 0 0', text: 'This period still opens on last year\'s dashboard, so this student does not see what is below yet.' }));

    // What their island tells them
    kids.push(H('What their island says to do next'), paper(d.next_step.text, 'th-student-next'));
    var w = d.week, list = [];
    w.opening.forEach(function (o) { list.push(el('div', {}, tick(o.done, o.label + (o.state ? ' (' + o.state.toLowerCase() + ')' : '')))); });
    if (w.round) {
      list.push(el('div', { style: 'margin:4px 0', text: 'Week ' + w.round.week + ': ' + w.round.done + ' of ' + w.round.need + ' myths finished.' }));
      w.round.myths.forEach(function (m) {
        list.push(el('div', { class: 'th-student-myth', 'data-myth': m.key, style: 'padding:3px 0' }, [el('span', { style: 'display:inline-block;min-width:150px;font-weight:600;' + (m.won ? 'color:#6ee7a0' : ''), text: m.name }),
          tick(m.quiz, 'quiz' + (m.quiz ? '' : m.quiz_state === 'locked' ? ' (locked)' : m.quiz_state === 'cooldown' ? ' (rereading until ' + WHEN(m.retry_at) + ')' : m.quiz_state === 'closed' ? ' (not open)' : '')),
          m.counts ? tick(m.frame || m.side_quest, m.frame ? 'Comprehension Connection' : m.side_quest ? 'side quest' : 'Comprehension Connection or side quest' + (m.side_quest_title ? ' (' + m.side_quest_title.replace(/^[^:]+:\s*/, '') + ')' : '')) : el('span', { style: S.muted, text: 'a reading check' })]));
      });
    } else if (!w.opening.length) list.push(el('div', { style: S.muted, text: 'No quizzes are open for this period yet.' }));
    kids.push(H('This week'), el('div', { id: 'th-student-week' }, list));

    // Their place, to read at any time
    var p = d.place, pk = [];
    if (!d.places_open) pk.push(el('div', { style: S.muted, text: 'Building a place is not open for this period yet.' }));
    else if (!p) pk.push(el('div', { style: S.muted, text: 'Not started.' }));
    else {
      var where = !p.built ? 'Writing. Not built yet: both actions have not been played.' : p.waiting ? (p.is_change ? 'A change to the place you approved is waiting on you. Classmates keep the approved version.' : 'Built, and waiting on you.')
        : p.status === 'returned' ? 'Built. You sent it back' + (p.note ? ': "' + p.note + '"' : '.') : p.status === 'approved' ? 'Built and approved.' : 'Built. Not sent to you yet.';
      pk.push(el('div', { id: 'th-student-place-line', style: 'margin-bottom:6px' }, [el('strong', { text: (p.title || 'No name yet') + '. ' }), where]));
      if (p.text) pk.push(paper(p.text, 'th-student-place'));
      if (p.waiting) {
        var note = el('input', { type: 'text', id: 'th-student-note', maxlength: '500', style: S.input + 'flex:1;min-width:200px', placeholder: 'A note, if you send it back', 'aria-label': 'Note to the student' });
        var review = function (action) {
          if (action === 'return' && !note.value.trim()) { pointsMsg = { ok: false, text: 'Add a note telling the student what to change.' }; say(); note.focus(); return; }
          var val = note.value.trim(); note.value = '';
          api('POST', '/teacher/places/' + p.place_id + '/review', { action: action, note: val, version: p.version }).then(function () {
            pointsMsg = { ok: true, text: action === 'approve' ? 'Approved: ' + p.title + '.' : 'Sent back with your note.' }; return again();
          }).catch(function (e) { pointsMsg = { ok: false, text: e.message }; again(); });
        };
        pk.push(el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;margin-top:8px' }, [note,
          el('button', { type: 'button', id: 'th-student-return', style: S.btn, onclick: function () { review('return'); } }, 'Return'),
          el('button', { type: 'button', id: 'th-student-approve', style: S.go, onclick: function () { review('approve'); } }, 'Approve')]));
      }
      if (p.draft_text) pk.push(el('details', { id: 'th-student-draft', style: 'margin-top:8px' }, [el('summary', { style: 'cursor:pointer;color:#f0c75e', text: p.built ? 'What they are changing (not part of the built place yet)' : 'Their draft so far' }), el('div', { style: 'margin-top:6px' }, paper(p.draft_text))]));
    }
    kids.push(H('Place 1'), el('div', {}, pk));
    // The later places (routes/places.js, forTeacher().more): read at any time, never sent one by one
    ((p && p.more) || []).forEach(function (m) {
      var mk = [el('div', { id: 'th-student-place-line-' + m.place, style: 'margin-bottom:6px' }, [el('strong', { text: (m.title || 'No name yet') + '. ' }),
        m.built ? 'Built. It is not sent to you by itself; you read the whole island when it is published.' : 'Writing. Not built yet.'])];
      if (m.text) mk.push(paper(m.text, 'th-student-place-' + m.place));
      if (m.draft_text) mk.push(el('details', { id: 'th-student-draft-' + m.place, style: 'margin-top:8px' }, [el('summary', { style: 'cursor:pointer;color:#f0c75e', text: m.built ? 'What they are changing (not part of the built place yet)' : 'Their draft so far' }), el('div', { style: 'margin-top:6px' }, paper(m.draft_text))]));
      kids.push(H('Place ' + m.place), el('div', {}, mk));
    });

    // Founding trouble
    if (d.trouble && (d.trouble.approved_body || d.trouble.body)) kids.push(H('Founding trouble' + (d.trouble.status === 'approved' ? '' : ' (' + (d.trouble.status === 'submitted' ? 'waiting on you' : d.trouble.status) + ')')), paper(d.trouble.approved_body || d.trouble.body, 'th-student-trouble'));

    // Quizzes: this year's weeks first; tries on request; unlock right here
    var quizRows = d.quizzes.filter(function (q) { return q.state !== 'closed' || q.attempts; }).map(function (q) {
      var k = q.key, out = [el('div', { style: 'display:flex;gap:8px;align-items:center;flex-wrap:wrap' }, [
        el('span', { style: 'flex:1;min-width:140px' }, [el('strong', { text: q.title }), el('span', { style: S.muted, text: q.extra ? '  extra reading' : q.week ? '  week ' + q.week : '' })]),
        el('span', { 'data-state': q.state, style: q.state === 'passed' ? 'color:#6ee7a0' : q.state === 'locked' ? 'color:#fca5a5;font-weight:700' : S.muted,
          text: QUIZ[q.state] + (q.state === 'cooldown' ? ' until ' + WHEN(q.retry_at) : '') + (q.attempts ? ' · ' + q.attempts + (q.attempts === 1 ? ' try' : ' tries') + (q.average_percent !== null ? ', average ' + q.average_percent + '%' : '') : '') }),
        q.attempts ? el('button', { type: 'button', class: 'th-tries', 'data-quiz': k, style: S.btn, 'aria-expanded': triesOpen[k] ? 'true' : 'false', onclick: function () {
          triesOpen[k] = !triesOpen[k]; drawStudent();
          if (triesOpen[k] && !tries[k]) api('GET', '/teacher/quizzes/attempts?student_id=' + st.student_id + '&quiz_key=' + encodeURIComponent(k)).then(function (r) { tries[k] = r.attempts; drawStudent(); }).catch(function (e) { tries[k] = e.message; drawStudent(); });
        } }, triesOpen[k] ? 'Hide tries' : 'See tries') : null,
        q.state === 'locked' || q.state === 'cooldown' ? el('button', { type: 'button', class: 'th-student-unlock', 'data-quiz': k, style: S.go, onclick: function () {
          api('POST', '/teacher/quizzes/clear', { student_id: st.student_id, quiz_key: k }).then(function () { pointsMsg = { ok: true, text: 'Unlocked the ' + q.title + ' quiz.' }; return again(); }).catch(function (e) { pointsMsg = { ok: false, text: e.message }; drawStudent(); });
        } }, 'Unlock') : null])];
      if (triesOpen[k]) out.push(el('div', { class: 'th-tries-list', style: 'margin:4px 0 6px 12px;' + S.muted }, typeof tries[k] === 'string' ? tries[k] : !tries[k] ? 'Loading…' : tries[k].map(function (a, i) {
        return el('div', { style: 'margin-bottom:4px' }, [el('span', { style: 'color:#fff', text: 'Try ' + (i + 1) + ': ' + a.correct + ' of ' + a.total + ' (' + a.percent + '%)' + (a.passed ? ', passed' : '') }),
          a.missed.length ? el('ul', { style: 'margin:2px 0 0;padding-left:18px' }, a.missed.map(function (m) { return el('li', { text: m.text + '  Chose: ' + (m.chose.join('; ') || 'nothing') }); })) : null]); })));
      return el('div', { class: 'th-student-quiz', 'data-quiz': k, style: 'padding:5px 0;border-top:1px solid rgba(255,255,255,0.1)' }, out);
    });
    kids.push(H('Quizzes'), el('div', { id: 'th-student-quizzes' }, quizRows.length ? quizRows : el('div', { style: S.muted, text: 'No quiz is open for this student yet.' })));

    kids.push(H('Gods'), el('div', { id: 'th-student-gods', text: d.gods_won.length + ' of ' + d.god_total + (d.gods_won.length ? ': ' + d.gods_won.join(', ') + '.' : '.') }));

    // Points, and the adjuster
    var dir = el('select', { id: 'th-student-dir', style: S.input, 'aria-label': 'Add or remove' }, [el('option', { value: '1', text: 'Add' }), el('option', { value: '-1', text: 'Remove' })]);
    var amt = el('input', { id: 'th-student-amount', type: 'number', min: '1', max: '500', step: '1', style: S.input + 'width:84px', placeholder: 'Points', 'aria-label': 'Points' });
    var why = el('input', { id: 'th-student-reason', type: 'text', maxlength: '300', style: S.input + 'flex:1;min-width:160px', placeholder: 'Reason (kept with it)', 'aria-label': 'Reason' });
    kids.push(H('Points'), el('div', { id: 'th-student-points', text: d.points.earned + ' earned. This is the grade.' + (d.points.to_spend !== d.points.earned ? ' ' + d.points.to_spend + ' left to spend.' : '') }),
      el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;margin-top:6px' }, [dir, amt, why, el('button', { type: 'button', id: 'th-student-adjust', style: S.btn, onclick: function () {
        var n = Number(amt.value);
        if (!Number.isInteger(n) || n < 1 || n > 500) { pointsMsg = { ok: false, text: 'Enter a whole number of points from 1 to 500.' }; return say(); }
        if (why.value.trim().length < 3) { pointsMsg = { ok: false, text: 'Add a short reason.' }; return say(); }
        var reason = why.value.trim(), by = n * Number(dir.value); amt.value = ''; why.value = '';
        api('POST', '/teacher/points/adjust', { student_id: st.student_id, amount: by, reason: reason }).then(function (r) {
          pointsMsg = { ok: true, text: (r.changed > 0 ? 'Added ' + r.changed : r.changed < 0 ? 'Removed ' + (-r.changed) : 'Nothing to remove') + '. Balance is now ' + r.balance + '.' }; return again();
        }).catch(function (e) { pointsMsg = { ok: false, text: e.message }; drawStudent(); });
      } }, 'Adjust')]),
      null);
    var y = drawer.scrollTop; drawer.replaceChildren.apply(drawer, kids); drawer.scrollTop = y;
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
    var on = data.show || {};
    var q = period ? '&period=' + encodeURIComponent(period) : '';
    var link = function (label, href) { return el('a', { style: S.btn + 'text-decoration:none;display:inline-block', href: href, text: label }); };
    var call = function (label, fn) { return typeof window[fn] === 'function' ? el('button', { type: 'button', style: S.btn, onclick: function () { window[fn](); } }, label) : null; };
    var group = function (id, title, kids, note) {
      return el('div', { id: id, class: 'th-group', style: 'padding:12px 0 4px;border-top:1px solid rgba(255,255,255,0.1)' }, [el('div', { style: 'font-weight:700;margin-bottom:6px', text: title }),
        note ? el('p', { style: S.muted + 'margin:0 0 8px', text: note }) : null].concat(kids));
    };
    var line = function (kids) { return el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:8px' }, kids); };
    var FEATURE = { pieces: 'older island pieces, mini games and voyages', crews: 'crews', settlement: 'the settlement and the town', relics: 'the relic shelf' };
    var off = Object.keys(FEATURE).filter(function (k) { return !on[k]; }).map(function (k) { return FEATURE[k]; });
    var panel = el('div', { id: 'th-toolbox', style: S.card }, [
      el('h2', { style: S.h, text: 'More tools' }),
      group('th-g-show', 'Show the class', [line([link('Play the model island', '/practice_island.html'),
        period ? link('World map, ' + period + ' period', '/world.html?period=' + encodeURIComponent(period)) : el('span', { style: S.muted, text: 'Choose a period above for its world map.' })])]),
      group('th-g-reading', 'Reading practice', [line([link('Oracle Trials and Labyrinth Logic', '/reading_admin.html')])]),
      group('th-g-fix', 'Fix', [el('div', { style: 'margin-bottom:6px', text: 'Adjust a student\'s points (points are the grade). The same adjuster is beside each student.' }),
        line([who, dir, amt, why, go]), msg, el('div', { style: 'height:8px' }),
        line([call('Manage students: name, period, password', 'openStudentManagementModal'), link('Reset Test Period', '/island_review.html?tab=students&period=Test')])]),
      group('th-g-setup', 'Set-up and progress', [line([
        link('Quizzes: open or close, every try, cool-down', '/island_review.html?tab=quizzes' + q), link('Bring in scores from Classroom or paper', '/work_credit.html'),
        link('Gods and Comprehension Connections', '/island_review.html?tab=gods' + q), link('Home screen for each period', '/island_review.html?tab=students' + q),
        link('Mini game helper: on or off, drafts for each place, what was sent', '/island_review.html?tab=games' + q),
        link('Island Approvals, every tab', '/island_review.html' + (period ? '?period=' + encodeURIComponent(period) : '')),
        // The lock and riddle builder, to fill in and play as a student would (content/step_templates.json). It waits for Place 2.
        link('The lock and riddle builder (for Place 2)', '/step_builder.html')])]),
      on.crews ? group('th-g-crews', 'Crews', [line([link('Crews', '/island_review.html?tab=crews' + q), call('Alliance Doctor', 'openAllianceDoctor')])], 'Manage Alliances is just below.') : null,
      on.settlement && data.town_rule ? group('th-g-settlement', 'The settlement and the town', grantRow.concat(namesBlock)) : null,
      off.length ? el('p', { id: 'th-off', style: S.muted + 'margin:10px 0 0;padding-top:10px;border-top:1px solid rgba(255,255,255,0.1)', text: 'Switched off for students, so the teacher tools for them are put away too: ' + off.join('; ') + '. Each comes back when its feature is switched on in content/island_page.json. Until then "Island Approvals, every tab" still reaches them.' }) : null]);
    show(); gShow();
    return panel;
  }

  function draw() {
    if (!data) return;
    var x = window.scrollX, y = window.scrollY;
    var tab = function (p, label) {
      return el('button', { type: 'button', class: 'th-period', 'data-period': p, 'aria-pressed': period === p ? 'true' : 'false', style: S.btn + (period === p ? 'background:#f0c75e;color:#1a0b2e;border-color:#f0c75e;font-weight:700;' : ''), onclick: function () { setPeriod(p); } }, label);
    };
    var more = el('button', { type: 'button', id: 'th-open-more', 'aria-expanded': openPanel === 'more' ? 'true' : 'false', style: S.btn + (openPanel === 'more' ? 'border-color:#f0c75e;color:#f0c75e;' : ''), onclick: function () { openPanel = openPanel === 'more' ? null : 'more'; draw(); } }, '🧰 More tools');
    // The Fate Wheel is last year's wheel, kept as it is (David, December 28): one press, from the front page
    var wheel = typeof window.openFateWheelModal === 'function' ? el('button', { type: 'button', id: 'th-fate', style: S.btn, onclick: function () { window.openFateWheelModal(); } }, '🎡 Spin Fate Wheel') : null;
    var bar = el('div', { style: 'display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:12px' }, [
      el('span', { style: S.muted, text: 'Period' }), tab('', 'All')].concat(data.periods.map(function (p) { return tab(p, p); }), [el('span', { style: 'flex:1' }), wheel, more]));
    var n = oldCards.children.length + logs.children.length + old.children.length;
    oldSummary.textContent = 'Last year (' + n + ' tools and boxes, kept as they were)';
    top.replaceChildren.apply(top, openPanel === 'more' ? [bar, toolboxPanel()] : [bar]);
    alliWrap.style.display = openPanel === 'more' && (data.show || {}).crews ? '' : 'none';
    oldWrap.style.display = openPanel === 'more' ? '' : 'none';
    main.replaceChildren(waitingCard(), weekCard(), trackerCard());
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
      if (!force && (json === lastJson || holding())) { if (!holding()) loadStudent(); return false; }
      data = d; lastJson = json; draw(); loadStudent();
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
