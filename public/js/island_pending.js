// Teacher dashboard: island work (story pins and founding troubles) is approved on the
// Island Approvals page, not in the old "Pending Approvals" box. This adds one line to
// that box saying how much is waiting there, with a link, and a count badge on the
// "Island Approvals" card. It checks again once a minute
// and touches nothing else on the page.
(function () {
  var token = localStorage.getItem('token');
  var box = document.getElementById('pending-content');
  if (!token || !box) return;
  var line = document.createElement('a');
  line.id = 'island-pending';
  line.href = '/island_review.html';
  line.style.cssText = 'display:none;margin:0 0 14px;padding:12px 16px;border-radius:10px;text-decoration:none;font-weight:600;' +
    'border:1px solid rgba(240,199,94,0.6);background:rgba(240,199,94,0.12);color:#f0c75e;';
  box.parentNode.insertBefore(line, box);

  // The same count as a badge on the "Island Approvals" card at the top of the dashboard
  var card = document.querySelector('.action-card[onclick*="island_review"]');
  var badge = null;
  if (card) {
    badge = document.createElement('span');
    badge.id = 'island-pending-badge';
    badge.style.cssText = 'display:none;position:absolute;top:10px;right:10px;min-width:26px;padding:3px 8px;border-radius:999px;' +
      'background:#f0c75e;color:#1a0b2e;font-weight:800;font-size:0.9rem;text-align:center;';
    if (getComputedStyle(card).position === 'static') card.style.position = 'relative';
    card.appendChild(badge);
  }

  function check() {
    if (document.hidden) return;
    fetch('/api/teacher/island/waiting', { headers: { Authorization: 'Bearer ' + token } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (!d) return;
        if (badge) { badge.textContent = String(d.total); badge.title = d.total + ' waiting for approval'; badge.style.display = d.total ? 'block' : 'none'; }
        if (!d.total) { line.style.display = 'none'; return; }
        var parts = [];
        if (d.troubles) parts.push(d.troubles + ' founding trouble' + (d.troubles === 1 ? '' : 's'));
        if (d.pins) parts.push(d.pins + ' island piece' + (d.pins === 1 ? '' : 's'));
        line.textContent = '🏝️ ' + parts.join(' and ') + ' waiting in Island Approvals →';
        line.style.display = 'block';
      })
      .catch(function () { /* try again next time */ });
  }
  check();
  setInterval(check, 60000);   // one teacher, one small count: once a minute is plenty
  document.addEventListener('visibilitychange', function () { if (!document.hidden) check(); });
})();
