// Which teacher dashboard to draw at the top of teacher.html (content/island_page.json, "teacher"):
//   'clean'    public/js/teacher_home_clean.js    what is waiting, this week, the class, the Fate Wheel; everything else under More tools
//   'classic'  public/js/teacher_home_classic.js  the dashboard exactly as it was before December 28, 2026
// The cards under it stay out of sight for the moment it takes to ask, so the old page never flashes by.
(function () {
  var token = localStorage.getItem('token'), grid = document.querySelector('.quick-actions');
  if (!token || !grid || document.getElementById('teacher-home')) return;
  var started = false;
  grid.style.visibility = 'hidden';
  function start(layout) {
    if (started) return; started = true;
    var s = document.createElement('script');
    s.src = '/js/teacher_home_' + (layout === 'classic' ? 'classic' : 'clean') + '.js';
    s.onload = s.onerror = function () { grid.style.visibility = ''; };
    document.body.appendChild(s);
  }
  fetch('/api/teacher/page', { headers: { Authorization: 'Bearer ' + token } })
    .then(function (r) { return r.ok ? r.json() : {}; }).then(function (d) { start(d.layout); }).catch(function () { start('clean'); });
})();
