// Ship flight: thrust with drift, fuel burn, hull damage, docking.
// The ship flies with inertia: thrust adds velocity, space adds no drag
// beyond a faint stabiliser, so every burn is a decision about fuel.
import { addLog, addToast } from './state.js';

const BASE_THRUST = 170;
const BASE_MAX_SPEED = 300;
const THRUST_FUEL_PER_SEC = 2.4;
const BOOST_MULTIPLIER = 1.8;
const BOOST_FUEL_MULTIPLIER = 2.6;

export function thrustPower(state) {
  return BASE_THRUST * (1 + state.upgrades.engine * 0.35);
}

export function maxSpeed(state) {
  return BASE_MAX_SPEED * (1 + state.upgrades.engine * 0.25);
}

export function scanRange(state) {
  return 230 * (1 + state.upgrades.scanner * 0.45);
}

export function scanTime(state) {
  return 2.4 / (1 + state.upgrades.scanner * 0.8);
}

export function updateShip(state, dt) {
  const ship = state.ship;
  const input = state.input;
  if (state.status !== 'playing' || state.dockedAt) return;

  // Keyboard thrust, or autopilot steering toward the waypoint.
  let ax = 0, ay = 0;
  if (input.up) ay -= 1;
  if (input.down) ay += 1;
  if (input.left) ax -= 1;
  if (input.right) ax += 1;
  if (state.waypoint) {
    const dx = state.waypoint.x - ship.x;
    const dy = state.waypoint.y - ship.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 26) {
      state.waypoint = null;
      addToast(state, 'Waypoint reached', 2);
    } else {
      ax = dx / dist;
      ay = dy / dist;
      // Brake as the waypoint closes in.
      const speed = Math.hypot(ship.vx, ship.vy);
      const want = Math.min(maxSpeed(state), dist * 0.9);
      if (speed > want) { ax = 0; ay = 0; }
    }
  }

  const mag = Math.hypot(ax, ay);
  ship.thrusting = false;
  ship.boosting = false;
  if (mag > 0 && state.fuel > 0) {
    const boost = input.boost && state.fuel > 1;
    const power = thrustPower(state) * (boost ? BOOST_MULTIPLIER : 1);
    ship.vx += (ax / mag) * power * dt;
    ship.vy += (ay / mag) * power * dt;
    ship.thrusting = true;
    ship.boosting = boost;
    state.fuel = Math.max(0, state.fuel - THRUST_FUEL_PER_SEC * (boost ? BOOST_FUEL_MULTIPLIER : 1) * dt);
    // Face the thrust direction.
    const target = Math.atan2(ay, ax);
    ship.angle = turnToward(ship.angle, target, dt * 7);
    spawnExhaust(state, boost);
  } else if (mag > 0 && state.fuel <= 0) {
    // Out of fuel: the ship keeps drifting, the helm is dead.
    if (!ship.outOfFuelWarned) {
      ship.outOfFuelWarned = true;
      addToast(state, 'Fuel empty — drifting. Rescue tug on the way.', 5);
      addLog(state, 'Fuel exhausted. Rescue tug dispatched (50 cr).', 'warn');
      state.credits = Math.max(0, state.credits - 50);
      state.fuel = 30;
      ship.outOfFuelWarned = false;
    }
  }

  // Faint stabiliser drag so the ship eventually settles.
  ship.vx *= Math.pow(0.4, dt);
  ship.vy *= Math.pow(0.4, dt);
  const speed = Math.hypot(ship.vx, ship.vy);
  const cap = maxSpeed(state) * (ship.boosting ? 1.25 : 1);
  if (speed > cap) {
    ship.vx = (ship.vx / speed) * cap;
    ship.vy = (ship.vy / speed) * cap;
  }

  ship.x += ship.vx * dt;
  ship.y += ship.vy * dt;
  state.stats.distance += speed * dt;

  // Soft bounce at the edge of the charted reach.
  const b = state.world.bounds;
  if (ship.x < 60) { ship.x = 60; ship.vx = Math.abs(ship.vx) * 0.6; }
  if (ship.x > b.w - 60) { ship.x = b.w - 60; ship.vx = -Math.abs(ship.vx) * 0.6; }
  if (ship.y < 60) { ship.y = 60; ship.vy = Math.abs(ship.vy) * 0.6; }
  if (ship.y > b.h - 60) { ship.y = b.h - 60; ship.vy = -Math.abs(ship.vy) * 0.6; }

  // Asteroid impacts.
  if (state.time > ship.invulnerableUntil) {
    for (const rock of state.world.asteroids) {
      const d = Math.hypot(rock.x - ship.x, rock.y - ship.y);
      if (d < rock.r + 14) {
        damageHull(state, 8);
        // Bounce off the rock.
        const nx = (ship.x - rock.x) / (d || 1);
        const ny = (ship.y - rock.y) / (d || 1);
        ship.vx = nx * 160;
        ship.vy = ny * 160;
        ship.invulnerableUntil = state.time + 1.2;
        break;
      }
    }
  }

  // Camera follows the ship.
  state.camera.x += (ship.x - state.camera.x) * Math.min(1, dt * 4);
  state.camera.y += (ship.y - state.camera.y) * Math.min(1, dt * 4);
}

export function damageHull(state, amount) {
  state.hull = Math.max(0, state.hull - amount);
  state.stats.damageTaken += amount;
  addLog(state, 'Hull impact —' + amount + ' integrity.', 'warn');
  addToast(state, 'Hull ' + Math.round(state.hull) + '% — impact!', 2.5);
  if (state.hull <= 0) {
    state.hull = 35;
    state.credits = Math.max(0, state.credits - 40);
    state.ship.x = state.world.homeStation.x + 130;
    state.ship.y = state.world.homeStation.y + 40;
    state.ship.vx = 0;
    state.ship.vy = 0;
    addLog(state, 'Hull critical. Towed to Holloway Station (40 cr).', 'warn');
    addToast(state, 'Recovered at Holloway Station.', 4);
  }
}

export function dockAt(state, station) {
  state.dockedAt = station;
  state.ship.vx = 0;
  state.ship.vy = 0;
  state.waypoint = null;
  state.scan = null;
  state.stats.dockings += 1;
  state.fuel = state.fuelMax;
  addLog(state, 'Docked at ' + station.name + '. Fuel replenished.', 'good');
  addToast(state, 'Docked — fuel full. Press H to undock.', 3);
}

export function undock(state) {
  if (!state.dockedAt) return;
  state.dockedAt = null;
  state.ship.x = state.world.homeStation.x + 130;
  state.ship.y = state.world.homeStation.y + 40;
}

export function nearStation(state) {
  const s = state.ship;
  const h = state.world.homeStation;
  return Math.hypot(h.x - s.x, h.y - s.y) < h.r + 70;
}

export function nearFuelCache(state) {
  const s = state.ship;
  for (const c of state.world.fuelCaches) {
    if (Math.hypot(c.x - s.x, c.y - s.y) < c.r + 60) return c;
  }
  return null;
}

function turnToward(angle, target, maxStep) {
  let diff = target - angle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  if (Math.abs(diff) <= maxStep) return target;
  return angle + Math.sign(diff) * maxStep;
}

function spawnExhaust(state, boost) {
  const ship = state.ship;
  const backX = ship.x - Math.cos(ship.angle) * 16;
  const backY = ship.y - Math.sin(ship.angle) * 16;
  for (let i = 0; i < (boost ? 3 : 2); i++) {
    state.particles.push({
      x: backX + (Math.random() - 0.5) * 6,
      y: backY + (Math.random() - 0.5) * 6,
      vx: -Math.cos(ship.angle) * 90 + (Math.random() - 0.5) * 40,
      vy: -Math.sin(ship.angle) * 90 + (Math.random() - 0.5) * 40,
      life: 0, maxLife: 0.5 + Math.random() * 0.3,
      size: 2 + Math.random() * 3,
      color: boost ? '#ffd27a' : '#7ab8ff',
    });
  }
  if (state.particles.length > 400) state.particles.splice(0, state.particles.length - 400);
}
