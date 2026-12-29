// ============================================================================
// The island page setting — which features a student sees (content/island_page.json).
// Read once, when the server starts. Every route that hides something asks here,
// so a feature is hidden or brought back in one place.
//   { layout: 'clean' | 'classic', teacher: 'clean' | 'classic', show: { pieces, crews, settlement, relics, walk, terrain },
//     myths_per_round, places }
// A missing or damaged file gives the clean page with the older features hidden.
// ISLAND_CLASSIC=1 (automated tests only) gives both pages as they were, with everything shown.
// ============================================================================
const fs = require('fs');
const path = require('path');

const FEATURES = ['pieces', 'crews', 'settlement', 'relics', 'walk', 'terrain'];
const whole = (v, fallback) => (Number.isInteger(v) && v > 0 ? v : fallback);

function readPage(data, classic) {
  const d = data || {}, given = d.show || {}, show = {};
  FEATURES.forEach(f => { show[f] = classic ? true : given[f] === true; });
  return { layout: classic || d.layout === 'classic' ? 'classic' : 'clean', teacher: classic || d.teacher === 'classic' ? 'classic' : 'clean', show, myths_per_round: whole(d.myths_per_round, 2), places: whole(d.places, 5) };
}

function load() {
  let data = null;
  try { data = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'content', 'island_page.json'), 'utf8')); }
  catch (e) { console.error('❌ island_page.json could not be read, so the clean page is used:', e.message); }
  return readPage(data, process.env.ISLAND_CLASSIC === '1');
}

module.exports = Object.assign(load(), { readPage });
