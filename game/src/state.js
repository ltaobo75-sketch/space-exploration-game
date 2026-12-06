// Game state: one object every other module reads and writes.
// Nothing here touches the DOM or the canvas.
import { makeRng } from './random.js';
import { generateWorld } from './world.js';

export const SITES_TO_WIN = 12;
export const BEACON_REVEAL_AT = 8;

export function createGameState(seed) {
  const rng = makeRng(seed);
  const world = generateWorld(rng);
  const home = world.homeStation;
  return {
    seed,
    rng,
    world,
    // Mission clock (seconds) and run status.
    time: 0,
    status: 'title', // title | playing | paused | won
    // Resources the HUD shows.
    credits: 40,
    fuel: 100,
    fuelMax: 100,
    hull: 100,
    hullMax: 100,
    sitesCharted: 0,
    sitesTotal: SITES_TO_WIN,
    beaconRevealed: false,
    beaconFound: false,
    // Ship: starts docked beside the home station.
    ship: {
      x: home.x + 130, y: home.y + 40,
      vx: 0, vy: 0, angle: -Math.PI / 2,
      thrusting: false, boosting: false,
      invulnerableUntil: 0,
    },
    // Autopilot waypoint set by clicking the map (null = manual flight).
    waypoint: null,
    dockedAt: null,
    // Active scan: { site, progress, need } or null.
    scan: null,
    // Discovery log entries: { t, text, kind }.
    log: [],
    // Toasts shown over the view: { text, until }.
    toasts: [],
    // Particles: { x, y, vx, vy, life, maxLife, size, color }.
    particles: [],
    // Scan rings: { x, y, radius, maxRadius, life }.
    rings: [],
    upgrades: { tank: 0, scanner: 0, engine: 0, plating: 0 },
    camera: { x: home.x + 130, y: home.y + 40, zoom: 1 },
    // Input snapshot, filled by main.js each frame.
    input: {
      up: false, down: false, left: false, right: false,
      boost: false, scan: false,
    },
    stats: { scans: 0, distance: 0, damageTaken: 0, dockings: 0 },
  };
}

export function missionClock(state) {
  const total = Math.floor(state.time);
  const m = String(Math.floor(total / 60)).padStart(2, '0');
  const s = String(total % 60).padStart(2, '0');
  return m + ':' + s;
}

export function addLog(state, text, kind) {
  state.log.unshift({ t: missionClock(state), text, kind: kind || 'info' });
  if (state.log.length > 40) state.log.length = 40;
}

export function addToast(state, text, seconds) {
  state.toasts.push({ text, until: state.time + (seconds || 4) });
  if (state.toasts.length > 3) state.toasts.shift();
}

export function finalScore(state) {
  const minutes = Math.max(1, Math.floor(state.time / 60));
  return state.credits + state.sitesCharted * 25 - minutes * 2;
}
