// Makes the small pixel copies in public/pixel from last year's full-size art and sounds.
// Run by hand when a picture changes: needs ffmpeg and Playwright with Chrome. The game itself never runs this.
//   scenes  1366-wide WebP copies of last year's backgrounds
//   gods    the thirteen gods as 56 × 56 pixel sprites        fx   each god's effect as a 40 × 40 pixel sprite
//   sound   the first second of each god's sound               map  the model island, drawn in pixels
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process'), { chromium } = require('playwright');
const PUB = path.join(__dirname, '..', 'public'), OUT = path.join(PUB, 'pixel'), H = PUB + '/images/heroic/';
const GODS = ['zeus', 'hera', 'athena', 'prometheus', 'apollo', 'artemis', 'aphrodite', 'hermes', 'poseidon', 'demeter', 'hephaestus', 'hades', 'ares'];
// name: [file, share of the height to keep from the top (some pictures end in an empty band)]
const SCENES = { coast: [H + 'hercules/transitions/4_fields_to_coast.png', 0.78], sea: [H + 'perseus/transitions/1_oracle_to_ocean.png', 1], village: [H + 'perseus/transitions/2_ocean_to_island.png', 1],
  hill: [H + 'perseus/transitions/3_island_to_sky.png', 1], marsh: [H + 'hercules/transitions/2_cave_to_swamp.png', 0.78], night: [H + 'voyage_log/transitions/vl_open_water_night.png', 1],
  hall: [PUB + '/images/classical/Psyche/scene_arena_background.png', 1] };
const uri = f => `data:image/${f.endsWith('.svg') ? 'svg+xml' : 'jpeg'};base64,` + fs.readFileSync(f).toString('base64');
const ff = (...a) => execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...a]);

// A god's sound for NEW UNLOCK: just under a second, starting right where the sound itself starts, so it can be
// played on the beat. Last year's files open with silence of different lengths (Athena's is 1.3 seconds).
// The start is the first moment within 12 dB of the loudest point in the first 8 seconds; every clip is brought to the same peak.
function cutSound(g) {
  const src = ['mp3', 'wav'].map(x => `${PUB}/audio/${g}.${x}`).find(fs.existsSync), RATE = 22050, WIN = 110;   // 5 ms windows
  const raw = execFileSync('ffmpeg', ['-loglevel', 'error', '-t', '8', '-i', src, '-ac', '1', '-ar', String(RATE), '-f', 's16le', '-'], { maxBuffer: 1 << 26 });
  const n = Math.floor(raw.length / 2 / WIN), env = [];
  for (let w = 0; w < n; w++) { let sum = 0; for (let i = 0; i < WIN; i++) { const v = raw.readInt16LE((w * WIN + i) * 2) / 32768; sum += v * v; } env.push(Math.sqrt(sum / WIN)); }
  const loud = Math.max(...env), first = env.findIndex(v => v >= loud * 0.25), LEN = 0.95, span = Math.round(LEN * RATE / WIN);
  let at = Math.max(0, first * WIN / RATE - 0.01), swell = false;
  // A sound that swells slowly would peak well after the strike: start it later, 40 ms before it reaches half its own loudest
  const here = env.slice(first, first + span), half = here.findIndex(v => v >= Math.max(...here) * 0.5);
  if (half * WIN / RATE > 0.06) { at = (first + half) * WIN / RATE - 0.04; swell = true; }
  let peak = 0; for (let i = Math.floor(at * RATE); i < Math.min(raw.length / 2, Math.floor((at + LEN) * RATE)); i++) peak = Math.max(peak, Math.abs(raw.readInt16LE(i * 2)) / 32768);
  const gain = Math.min(30, 20 * Math.log10(0.6 / (peak || 1)));   // room to spare: four of them overlap a little
  ff('-ss', at.toFixed(3), '-t', String(LEN), '-i', src, '-af', `volume=${gain.toFixed(1)}dB,afade=t=in:d=${swell ? 0.03 : 0.004},afade=t=out:st=0.78:d=0.17`, '-ac', '1', '-ar', '44100', '-b:a', '64k', `${OUT}/sound/${g}.mp3`);
  console.log(`${g}: starts ${at.toFixed(2)} s into last year's file, ${gain >= 0 ? '+' : ''}${gain.toFixed(0)} dB`);
}
const only = process.argv[2];   // "sound" re-cuts the sounds and nothing else

(async () => {
  if (!only) for (const [k, [f, keep]] of Object.entries(SCENES)) ff('-i', f, '-vf', `crop=iw:ih*${keep}:0:0,scale=1366:-2:flags=area`, '-quality', '62', `${OUT}/scenes/${k}.webp`);
  if (!only || only === 'sound') for (const g of GODS) cutSound(g);
  if (only === 'sound') return;
  const br = await chromium.launch(), p = await br.newPage();
  // Shrinks a picture to n × n, keeps it to a few colors and hard edges, and hands it back as a PNG
  const sprite = (src, n, levels, edge = 110, cut = false) => p.evaluate(async ([src, n, levels, edge, cut]) => {
    const im = new Image(); im.src = src; await im.decode();
    const big = Object.assign(document.createElement('canvas'), { width: n * 8, height: n * 8 }), b = big.getContext('2d'); b.drawImage(im, 0, 0, n * 8, n * 8);
    const c = Object.assign(document.createElement('canvas'), { width: n, height: n }), x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(big, 0, 0, n, n);
    const d = x.getImageData(0, 0, n, n), s = 255 / (levels - 1);
    for (let i = 0; i < d.data.length; i += 4) { for (let k = 0; k < 3; k++) d.data[i + k] = Math.round(d.data[i + k] / s) * s; d.data[i + 3] = d.data[i + 3] > edge ? 255 : 0; }
    // A picture on a white page (Prometheus): clear the white that touches the edge
    if (cut) { const todo = []; for (let i = 0; i < n; i++) todo.push(i, (n - 1) * n + i, i * n, i * n + n - 1);
      while (todo.length) { const q = todo.pop(), o = q * 4; if (!d.data[o + 3] || Math.min(d.data[o], d.data[o + 1], d.data[o + 2]) < 215) continue; d.data[o + 3] = 0;
        if (q % n) todo.push(q - 1); if (q % n < n - 1) todo.push(q + 1); if (q >= n) todo.push(q - n); if (q < n * (n - 1)) todo.push(q + n); } }
    x.putImageData(d, 0, 0); return c.toDataURL('image/png');
  }, [src, n, levels, edge, cut]);
  const write = (f, url) => fs.writeFileSync(`${OUT}/${f}.png`, Buffer.from(url.split(',')[1], 'base64'));
  const page = fs.readFileSync(PUB + '/student.html', 'utf8');
  for (const g of GODS) {
    write('gods/' + g, await sprite(uri(PUB + (g === 'prometheus' ? '/prometheus.png' : `/${g}.svg`)), 56, 8, 110, g === 'prometheus'));
    // The effect is the drawing inside last year's <div id="zeus-bolt">, without its soft glow
    const at = page.indexOf(`id="${g}-bolt"`), a = page.indexOf('<svg', at), svg = page.slice(a, page.indexOf('</svg>', a) + 6);
    const plain = svg.replace(/ filter="[^"]*"/g, '').replace(/<filter[\s\S]*?<\/filter>/g, '').replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="320"');
    write('fx/' + g, await sprite('data:image/svg+xml;base64,' + Buffer.from(plain).toString('base64'), 40, 6, 50));
  }
  write('model_map', await p.evaluate(() => {
    const N = 150, c = Object.assign(document.createElement('canvas'), { width: N, height: N }), x = c.getContext('2d'), k = N / 100;
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const shape = (d, color, m) => { x.save(); x.scale(k, k); if (m) x.translate(...m); x.fillStyle = color; x.fill(new Path2D(d)); x.restore(); };
    const LAND = 'M17 69 C10 53 19 33 36 25 C51 16 72 16 83 28 C92 39 88 57 79 70 C70 84 50 90 35 85 C26 83 20 78 17 69 Z';
    shape('M12 71 C4 52 14 28 33 19 C50 9 76 9 88 24 C99 38 94 60 84 74 C73 91 50 97 33 91 C22 88 15 81 12 71 Z', '#2f8fb8');
    shape('M14 70 C6 52 16 30 34 22 C50 12 74 12 86 26 C96 38 92 58 82 72 C72 88 50 94 34 88 C24 86 18 80 14 70 Z', '#e6cf8a');
    shape(LAND, '#4f9a45'); shape('M24 66 C20 52 28 38 40 32 C54 24 70 26 77 36 C82 46 78 58 71 67 C62 78 46 82 36 78 C28 76 26 72 24 66 Z', '#6cb552');
    shape('M18 62 C22 54 32 54 36 62 C38 70 30 76 22 72 Z', '#3d7f78', [40, -10]); shape('M62 24 C70 18 82 22 84 32 C80 36 70 36 64 32 Z', '#a89a7c');
    const PAL = ['#2f8fb8', '#e6cf8a', '#4f9a45', '#6cb552', '#3d7f78', '#a89a7c'].map(h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)));
    const d = x.getImageData(0, 0, N, N), kind = [];
    for (let i = 0; i < d.data.length; i += 4) { if (d.data[i + 3] < 128) { d.data[i + 3] = 0; kind.push(-1); continue; }
      let best = 0, bd = 1e9; PAL.forEach((q, j) => { const e = (q[0] - d.data[i]) ** 2 + (q[1] - d.data[i + 1]) ** 2 + (q[2] - d.data[i + 2]) ** 2; if (e < bd) { bd = e; best = j; } });
      PAL[best].forEach((v, j) => { d.data[i + j] = v; }); d.data[i + 3] = 255; kind.push(best); }
    x.putImageData(d, 0, 0);
    const on = (a, b, ks) => ks.includes(kind[b * N + a]), dot = (a, b, w, h, col) => { x.fillStyle = col; x.fillRect(a, b, w, h); };
    for (let i = 0; i < 260; i++) { const a = Math.floor(rnd() * N), b = Math.floor(rnd() * N); if (on(a, b, [2, 3])) dot(a, b, 2, 1, '#3f8238'); else if (on(a, b, [0])) dot(a, b, 3, 1, '#8fd3e8'); else if (on(a, b, [4])) dot(a, b, 1, 3, '#a8c96a'); else if (on(a, b, [5])) dot(a, b, 2, 2, '#7d705a'); }
    const trees = []; for (let i = 0; i < 300 && trees.length < 34; i++) { const a = 10 + Math.floor(rnd() * (N - 20)), b = 10 + Math.floor(rnd() * (N - 20));
      if (on(a, b, [2, 3]) && on(a - 4, b, [2, 3]) && on(a + 4, b + 4, [2, 3]) && !trees.some(t => Math.abs(t[0] - a) < 7 && Math.abs(t[1] - b) < 7) && ![[24, 73], [70, 29], [68, 53], [57, 77], [42, 43]].some(q => Math.hypot(q[0] * k - a, q[1] * k - b) < 13)) trees.push([a, b]); }
    trees.sort((m, n) => m[1] - n[1]).forEach(([a, b]) => { dot(a, b + 3, 2, 3, '#6b4a2a'); dot(a - 2, b, 6, 3, '#1f5a34'); dot(a - 1, b - 2, 4, 2, '#1f5a34'); dot(a - 1, b - 1, 2, 2, '#38884a'); });
    return c.toDataURL('image/png');
  }));
  await br.close();
})();
