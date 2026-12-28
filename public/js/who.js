// ============================================================================
// Whose login is this? The student's name and period at the top of every student page, and the name first on
// the browser tab ("Simon · Quizzes"), so a teacher can check a screen at a glance and tell open tabs apart.
// The name comes from the server for the login this page is using, not from what the browser remembers.
//
// Tabs of one browser share one login. When someone logs in from another tab, this page says so, because the
// next page opened here would belong to the new student.
// Pages with a name of their own (the hub and the old dashboards) get the tab title only.
// ============================================================================
(function () {
  var token = null; try { token = localStorage.getItem('token'); } catch (e) { /* no storage: nothing to show */ }
  if (!token) return;
  var h1 = document.querySelector('.topbar h1, .top h1'), title = document.title, chip = null;
  function ask(t) {
    return fetch('/api/whoami', { headers: { Authorization: 'Bearer ' + t } }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
  }
  var label = function (w) { return w.name + (w.period ? ' · ' + w.period : ''); };
  function show(text, spoken, changed) {
    if (!h1) return;
    if (!chip) {
      chip = document.createElement('span'); chip.id = 'who';
      chip.style.cssText = 'font:700 1rem/1.3 Inter,system-ui,sans-serif;padding:4px 10px;color:#14224a;border:2px solid #14224a;max-width:460px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;';
      h1.after(chip);
    }
    chip.textContent = text; chip.title = spoken; chip.setAttribute('aria-label', spoken);
    chip.className = changed ? 'changed' : ''; chip.style.background = changed ? '#ffcf4a' : '#ffffff';
  }
  ask(token).then(function (me) {
    if (!me) return;
    document.title = me.name + ' · ' + title;
    var mine = function () { show('👤 ' + label(me), 'Logged in as ' + label(me), false); };
    mine();
    window.addEventListener('storage', function (e) {
      if (e.key !== 'token' && e.key !== null) return;
      var now = null; try { now = localStorage.getItem('token'); } catch (x) { /* as above */ }
      if (now === token) return mine();
      if (!now) return show('⚠️ Logged out in another tab', 'Logged out in another tab', true);
      ask(now).then(function (w) {
        if (!w || (w.name === me.name && w.period === me.period)) return mine();
        show('⚠️ This browser is now ' + label(w), 'Another tab logged in as ' + label(w) + '. Reload this page to continue as that login.', true);
      });
    });
  });
})();
