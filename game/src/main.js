// Bootstrap and game loop: input, update, render, HUD.
// Played with keyboard and mouse, offline, from static files.
import { createGameState, addLog, addToast } from './state.js';
import { updateShip, dockAt, undock, nearStation, nearFuelCache } from './ship.js';
import { updateScan } from './scan.js';
import { drawGame } from './render.js';
import { bindHud, updateHud, showOverlay, applyUpgrade } from './hud.js';
import { initAudio, playClick, playDiscovery, playBeacon, playDamage, playDock, playScanTick, toggleMute } from './audio.js';
import { applyShot } from './shots.js';

const canvas = document.getElementById('view');
const ctx = canvas.getContext('2d');

const params = new URLSearchParams(location.search);
const seedParam = params.get('seed');
const seed = seedParam ? parseInt(seedParam, 10) || 7 : Math.floor(Math.random() * 100000);
const shotParam = params.get('shot');

let state = createGameState(seed);

const actions = {
  start() {
    initAudio();
    playClick();
    state.status = 'playing';
    showOverlay(null);
    addLog(state, 'Survey launched from Holloway Station.', 'info');
    addToast(state, 'Chart 12 sites. Follow the green arrow.', 5);
  },
  toggleChart() {
    if (state.status !== 'playing') return;
    const chart = document.getElementById('overlay-chart');
    if (chart.classList.contains('open')) showOverlay(null);
    else { playClick(); showOverlay('overlay-chart'); }
  },
  closeOverlays() { playClick(); showOverlay(null); },
  undock() {
    if (!state.dockedAt) return;
    playClick();
    undock(state);
    showOverlay(null);
  },
  buyUpgrade(id) {
    if (applyUpgrade(state, id)) {
      playDiscovery();
      addLog(state, 'Upgrade installed: ' + id + '.', 'good');
    } else {
      playClick();
    }
  },
  flyToSystem(systemId) {
    const s = state.world.systems.find((x) => x.id === systemId);
    if (!s) return;
    state.waypoint = { x: s.x, y: s.y };
    playClick();
    showOverlay(null);
    addToast(state, 'Autopilot set: ' + s.name + ' system', 3);
  },
  restart() { location.reload(); },
  resume() {
    state.status = 'playing';
    showOverlay(null);
  },
};

bindHud(state, actions);
document.getElementById('btn-sound').addEventListener('click', (e) => {
  const muted = toggleMute();
  e.target.textContent = muted ? 'SOUND OFF' : 'SOUND ON';
});

// Keyboard.
const KEYMAP = {
  KeyW: 'up', ArrowUp: 'up',
  KeyS: 'down', ArrowDown: 'down',
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
  ShiftLeft: 'boost', ShiftRight: 'boost',
  KeyE: 'scan',
};
window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  initAudio();
  const mapped = KEYMAP[e.code];
  if (mapped) {
    state.input[mapped] = true;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    return;
  }
  if (e.code === 'KeyH') {
    if (state.status !== 'playing') return;
    if (state.dockedAt) { actions.undock(); return; }
    if (nearStation(state)) {
      dockAt(state, state.world.homeStation);
      playDock();
      showOverlay('overlay-shop');
    }
    return;
  }
  if (e.code === 'KeyF') {
    const cache = nearFuelCache(state);
    if (cache && state.status === 'playing' && !state.dockedAt) {
      state.fuel = state.fuelMax;
      playDock();
      addLog(state, 'Refuelled at ' + cache.name + '.', 'good');
      addToast(state, 'Fuel full.', 2.5);
    }
    return;
  }
  if (e.code === 'KeyM') { actions.toggleChart(); return; }
  if (e.code === 'KeyP') {
    if (state.status === 'playing') { state.status = 'paused'; showOverlay('overlay-pause'); }
    else if (state.status === 'paused') { actions.resume(); }
    return;
  }
  if (e.code === 'KeyR') { actions.restart(); return; }
  if (e.code === 'Escape') { showOverlay(null); return; }
});
window.addEventListener('keyup', (e) => {
  const mapped = KEYMAP[e.code];
  if (mapped) state.input[mapped] = false;
});

// Mouse: click the starfield to set an autopilot waypoint.
canvas.addEventListener('click', (e) => {
  initAudio();
  if (state.status !== 'playing' || state.dockedAt) return;
  const rect = canvas.getBoundingClientRect();
  const sx = ((e.clientX - rect.left) / rect.width) * 1280;
  const sy = ((e.clientY - rect.top) / rect.height) * 720;
  state.waypoint = {
    x: state.camera.x + (sx - 640),
    y: state.camera.y + (sy - 360),
  };
  state.rings.push({ x: state.waypoint.x, y: state.waypoint.y, radius: 4, maxRadius: 40, life: 0 });
});

// Screenshot stages jump straight into play.
if (shotParam) {
  state.status = 'playing';
  applyShot(state, shotParam);
  if (state.openChart) showOverlay('overlay-chart');
  if (state.openShop) showOverlay('overlay-shop');
} else {
  showOverlay('overlay-title');
}

// Test hook: the headless play-test drives the game through this.
window.__game = { state, version: 'lumen-reach-1.0' };

let last = performance.now();
let prevCharted = state.sitesCharted;
let prevHull = state.hull;
let scanTickAt = 0;

function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;

  if (state.status === 'playing' && !state.shotMode) {
    state.time += dt;
    updateShip(state, dt);
    updateScan(state, dt);
    if (state.sitesCharted > prevCharted) {
      if (state.beaconFound) playBeacon();
      else playDiscovery();
      prevCharted = state.sitesCharted;
    }
    if (state.hull < prevHull) { playDamage(); prevHull = state.hull; }
    if (state.scan && now - scanTickAt > 500) { playScanTick(); scanTickAt = now; }
  }

  // Particles and rings always animate, even on a frozen shot frame.
  for (const p of state.particles) {
    p.life += dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
  state.particles = state.particles.filter((p) => p.life < p.maxLife);
  for (const r of state.rings) r.life += dt * 0.9;
  state.rings = state.rings.filter((r) => r.life < 1);

  // Planets drift on their orbits.
  for (const site of state.world.sites) {
    if (site.kind !== 'planet') continue;
    site.orbitAngle += site.orbitSpeed * dt;
    const star = state.world.systems.find((s) => s.id === site.systemId);
    if (star) {
      site.x = star.x + Math.cos(site.orbitAngle) * site.orbitRadius;
      site.y = star.y + Math.sin(site.orbitAngle) * site.orbitRadius;
    }
  }
  for (const rock of state.world.asteroids) rock.angle += rock.spin * dt;

  drawGame(ctx, state);
  updateHud(state);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
