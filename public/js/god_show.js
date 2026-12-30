// ============================================================================
// NEW UNLOCK — the celebration when a student wins a god, brought over from last year's student.html:
// a button in the god's color; four strikes about a second apart with the god's own effect and sound; the god
// lights on the second. Played once for each god (table god_shows), one god after another.
//   GodShow.offer(box, { el, api, gods, fresh: [god keys], onDone(left) })
// Each strike has one moment of impact, 125 ms in: the bolt lands, the screen flashes and shakes, and the sound hits.
// The sound is loaded before the show starts and played by the browser's audio clock, so it cannot drift from the picture.
// It can be skipped (button, click or Escape) and muted; the browser remembers the mute. With "reduce motion" on,
// nothing flashes, shakes or falls. Sprites and sounds are small copies in public/pixel.
// ============================================================================
(function () {
  var COLOR = { zeus: '#ffd700', poseidon: '#00bfff', prometheus: '#e0482e', apollo: '#22c55e', artemis: '#7caa98', athena: '#00ced1', hera: '#9370db', aphrodite: '#ff69b4', demeter: '#daa520', hermes: '#e0701a', hephaestus: '#cd5c5c', hades: '#7a3fd0', ares: '#dc143c' };
  var STRIKES = [0, 1040, 2080, 3120], IMPACT = 125, VOLUME = [1, 0.8, 0.6, 0.5], OVER = 4300, LOAD_WAIT = 800, KEY = 'odyssey-muted';
  var muted = function () { try { return localStorage.getItem(KEY) === '1'; } catch (e) { return false; } };
  var setMuted = function (v) { try { localStorage.setItem(KEY, v ? '1' : '0'); } catch (e) { /* this visit only */ } };
  var ink = function (hex) { var n = parseInt(hex.slice(1), 16); return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 > 125 ? '#14101e' : '#ffffff'; };
  var offered = '', playing = false, ctx = null, buffers = {};
  var never = function () { /* the show goes on without sound */ };
  // The audio clock. Made on the student's click, which is what lets a browser play sound at all.
  function clock() {
    try { ctx = ctx || new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { ctx = null; }
    return ctx ? ctx.resume().catch(never) : Promise.resolve();
  }
  // A god's sound, decoded and kept. Gives null when it cannot be had; never fails.
  function sound(key) {
    if (!ctx) return Promise.resolve(null);
    if (buffers[key]) return Promise.resolve(buffers[key]);
    return fetch('/pixel/sound/' + key + '.mp3').then(function (r) { if (!r.ok) throw new Error('no sound'); return r.arrayBuffer(); })
      .then(function (b) { return ctx.decodeAudioData(b); }).then(function (buf) { buffers[key] = buf; return buf; }).catch(function () { return null; });
  }

  function offer(box, o) {
    var key = playing ? null : o.fresh[0], god = key && o.gods.filter(function (g) { return g.key === key; })[0];
    if (!god) { box.style.display = 'none'; box.replaceChildren(); offered = ''; return; }
    if (offered === key && box.firstChild) return;      // already on the page: do not take the focus away
    offered = key; box.style.display = '';
    box.style.setProperty('--god', COLOR[key]); box.style.setProperty('--god-ink', ink(COLOR[key]));
    box.replaceChildren(o.el('button', { class: 'btn', id: 'new-unlock', type: 'button', 'data-god': key, onclick: function () { play(box, o, god); } }, god.emoji + ' NEW UNLOCK! ' + god.emoji));
  }

  function play(box, o, god) {
    var el = o.el, key = god.key, timers = [], sounds = [], master = null, over = false, closed = false;
    playing = true; box.style.display = 'none'; box.replaceChildren(); offered = '';
    var img = function (kind, cls, k) { return el('img', { class: cls, src: '/pixel/' + kind + '/' + (k || key) + '.png', alt: '' }); };
    var isNew = {}; o.fresh.forEach(function (k) { isNew[k] = true; });
    var row = el('div', { class: 'row', 'aria-hidden': 'true' }, o.gods.map(function (g) { return img('gods', g.won && !isNew[g.key] ? 'won' : g.key === key ? 'mine' : '', g.key); }));
    var mute = el('button', { class: 'btn', type: 'button', id: 'show-mute', onclick: function () { setMuted(!muted()); label(); if (master) master.gain.value = muted() ? 0 : 1; } });
    var label = function () { mute.textContent = muted() ? 'Sound: off' : 'Sound: on'; mute.setAttribute('aria-pressed', muted() ? 'true' : 'false'); };
    var next = el('button', { class: 'btn primary', type: 'button', id: 'show-close', onclick: function () { over ? close() : finish(); } }, 'Skip');
    var show = el('div', { class: 'god-show', id: 'god-show', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'You won ' + god.name, style: '--god:' + COLOR[key] },
      el('div', { class: 'stage-box' }, el('div', { class: 'duo' }, img('gods', 'hero'), img('fx', 'fx l'), img('fx', 'fx r'), img('fx', 'fx')),
        el('div', { class: 'title', role: 'status', text: god.name.toUpperCase() }), el('div', { class: 'line', text: 'You won ' + god.name + '!' }), row, next),
      el('div', { class: 'flash' }), el('div', { class: 'tools' }, mute));
    function hush() { sounds.forEach(function (s) { try { s.stop(); } catch (e) { /* already over */ } }); sounds = []; }
    // The four strikes: sound on the audio clock, picture on timers set from the same instant
    function begin(buf) {
      if (over || closed) return;
      var lead = 60;
      if (buf && ctx && ctx.state === 'running') {
        lead += Math.round((ctx.outputLatency || ctx.baseLatency || 0) * 1000);   // how long the speakers lag behind the clock
        master = ctx.createGain(); master.gain.value = muted() ? 0 : 1; master.connect(ctx.destination);
        var t0 = ctx.currentTime + 0.06;
        STRIKES.forEach(function (t, i) { var s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = buf; g.gain.value = VOLUME[i]; s.connect(g); g.connect(master); s.start(t0 + (t + IMPACT) / 1000); sounds.push(s); });
      }
      timers.push(setTimeout(function () { show.classList.add('play'); }, lead));
      timers.push(setTimeout(light, lead + STRIKES[1] + IMPACT));
      timers.push(setTimeout(finish, lead + OVER));
    }
    function light() { show.classList.add('lit'); var m = row.querySelector('.mine'); if (m) m.className = 'won'; }
    function finish() {   // the end of the show, reached in time or by skipping
      if (over) return; over = true; timers.forEach(clearTimeout); hush(); show.classList.remove('play'); light(); if (next.textContent === 'Skip') next.textContent = 'Continue';
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) for (var i = 0; i < 40; i++) show.append(el('div', { class: 'bit', style: 'left:' + Math.random() * 100 + '%;--c:' + [COLOR[key], '#ffcf4a', '#ffffff'][i % 3] + ';--t:' + (2 + Math.random() * 2) + 's;--d:' + Math.random() + 's' }));
      next.focus();
    }
    function close() {
      closed = true; hush(); document.removeEventListener('keydown', keys, true); show.remove(); playing = false;
      o.onDone(o.fresh.filter(function (k) { return k !== key; }));
    }
    function keys(e) {
      if (e.key === 'Escape') { e.preventDefault(); over ? close() : finish(); }
      if (e.key === 'Tab') { e.preventDefault(); (document.activeElement === next ? mute : next).focus(); }   // only two buttons to move between
    }
    label(); document.body.append(show); document.addEventListener('keydown', keys, true); next.focus();
    // Wait for the sound (a moment at most), then start picture and sound together. Muted: no wait and no download.
    var up = clock(), wait = new Promise(function (r) { setTimeout(function () { r(null); }, LOAD_WAIT); });
    (muted() ? Promise.resolve(null) : Promise.race([Promise.all([sound(key), up]).then(function (a) { return a[0]; }), wait])).then(begin);
    // Remembered as soon as it starts, so a closed lid does not play it again tomorrow
    o.api('POST', '/gods/shown', { god: key }).catch(function () { /* it is offered again next time */ });
  }
  window.GodShow = { offer: offer };
})();
