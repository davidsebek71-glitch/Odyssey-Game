// Launch set P1: on pages with a "← Dashboard" link (id="back"), point it at the
// student's island when the island is their home screen (routes/home.js).
// Teachers and periods still on the old dashboard are left exactly as they were.
(function () {
  var token = localStorage.getItem('token');
  if (!token) return;
  fetch('/api/home', { headers: { Authorization: 'Bearer ' + token } })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (d) {
      if (!d || d.type !== 'student' || !d.island_home) return;
      var back = document.getElementById('back');
      // Only replace the link while it still points at the old dashboard
      if (back && back.getAttribute('href') === '/student.html') {
        back.setAttribute('href', '/island.html');
        back.textContent = '← My Island';
        // world.html already has its own "My Island" button; don't show two
        var dup = document.getElementById('my-island');
        if (dup) dup.style.display = 'none';
      }
    })
    .catch(function () { /* leave the page as it was */ });
})();
