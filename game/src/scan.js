// Scanning and discoveries: hold the scan key near a site, the scan
// channel runs, and the find is logged with its resource and value.
// Charting eight sites reveals the Ancient Beacon; charting all twelve
// completes the survey.
import { addLog, addToast, BEACON_REVEAL_AT } from './state.js';
import { scanRange, scanTime } from './ship.js';

export function nearestScannableSite(state) {
  const ship = state.ship;
  const range = scanRange(state);
  let best = null, bestDist = Infinity;
  for (const site of state.world.sites) {
    if (site.charted) continue;
    if (site.hidden && !state.beaconRevealed) continue;
    const d = Math.hypot(site.x - ship.x, site.y - ship.y) - site.r;
    if (d < range && d < bestDist) { best = site; bestDist = d; }
  }
  return best;
}

export function updateScan(state, dt) {
  if (state.status !== 'playing' || state.dockedAt) { state.scan = null; return; }
  const ship = state.ship;
  const target = nearestScannableSite(state);

  if (!state.input.scan || !target) {
    state.scan = null;
    return;
  }

  // Keep the channel only while the ship stays in range.
  const d = Math.hypot(target.x - ship.x, target.y - ship.y) - target.r;
  if (d > scanRange(state)) { state.scan = null; return; }

  if (!state.scan || state.scan.site !== target) {
    state.scan = { site: target, progress: 0, need: scanTime(state) };
  }
  state.scan.progress += dt / state.scan.need;

  // Scan sparkles drift from the ship toward the site.
  if (Math.random() < 0.35) {
    state.particles.push({
      x: ship.x + (Math.random() - 0.5) * 20,
      y: ship.y + (Math.random() - 0.5) * 20,
      vx: (target.x - ship.x) * 0.6 + (Math.random() - 0.5) * 30,
      vy: (target.y - ship.y) * 0.6 + (Math.random() - 0.5) * 30,
      life: 0, maxLife: 0.6,
      size: 1.5 + Math.random() * 2,
      color: '#8affd1',
    });
  }

  if (state.scan.progress >= 1) {
    chartSite(state, target);
    state.scan = null;
  }
}

export function chartSite(state, site) {
  site.charted = true;
  state.sitesCharted += 1;
  state.credits += site.value;
  state.stats.scans += 1;

  // Discovery burst + expanding ring at the site.
  state.rings.push({ x: site.x, y: site.y, radius: site.r, maxRadius: site.r + 160, life: 0 });
  for (let i = 0; i < 26; i++) {
    const a = Math.random() * Math.PI * 2;
    state.particles.push({
      x: site.x, y: site.y,
      vx: Math.cos(a) * (40 + Math.random() * 120),
      vy: Math.sin(a) * (40 + Math.random() * 120),
      life: 0, maxLife: 0.7 + Math.random() * 0.5,
      size: 2 + Math.random() * 3,
      color: site.kind === 'beacon' ? '#ffd76a' : '#8affd1',
    });
  }

  const label = site.kind === 'planet'
    ? 'Surveyed ' + site.name + ' — ' + site.resource + ' (+' + site.value + ' cr)'
    : 'Charted ' + site.name + ' — ' + site.resource + ' (+' + site.value + ' cr)';
  addLog(state, label, 'good');
  addToast(state, site.name + ': ' + site.resource + ' +' + site.value + ' cr', 3.5);

  if (state.sitesCharted === BEACON_REVEAL_AT && !state.beaconRevealed) {
    state.beaconRevealed = true;
    state.world.beacon.hidden = false;
    addLog(state, 'Long-range array caught a signal: the Ancient Beacon, far spinward.', 'good');
    addToast(state, 'New objective: find the Ancient Beacon', 5);
  }

  if (site.kind === 'beacon') {
    state.beaconFound = true;
    state.status = 'won';
    addLog(state, 'The Ancient Beacon answers. Survey complete.', 'good');
  }
}
