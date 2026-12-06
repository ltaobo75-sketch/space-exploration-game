// Screenshot stages: deterministic game states reached through the
// game's own systems, so the screenshots are real renders of live play.
// ?shot=cover | map | scan | dock   (with ?seed=, default 7)
import { chartSite } from './scan.js';
import { scanTime } from './ship.js';
import { applyUpgrade } from './hud.js';

function stageChart(state, site, atTime) {
  state.time = atTime;
  chartSite(state, site);
}

function placeShipNear(state, site, dist) {
  state.ship.x = site.x + site.r + dist;
  state.ship.y = site.y + 40;
  state.ship.vx = 0;
  state.ship.vy = 0;
  state.ship.angle = Math.atan2(site.y - state.ship.y, site.x - state.ship.x);
  state.camera.x = state.ship.x;
  state.camera.y = state.ship.y;
}

export function applyShot(state, name) {
  const world = state.world;
  const planets = world.sites.filter((s) => s.kind === 'planet');
  const anomaly = world.sites.find((s) => s.kind === 'anomaly');

  if (name === 'cover') {
    // Four real surveys, then a scan in progress on the ringed giant.
    stageChart(state, planets[0], 95);
    stageChart(state, planets[1], 190);
    stageChart(state, planets[3], 275);
    stageChart(state, planets[4], 350);
    state.time = 360;
    state.fuel = 68;
    const giant = planets[2];
    placeShipNear(state, giant, 130);
    state.scan = { site: giant, progress: 0.55, need: scanTime(state) };
    state.input.scan = true;
    state.shotMode = true;
    return 'cover';
  }

  if (name === 'map') {
    stageChart(state, planets[0], 120);
    stageChart(state, planets[1], 260);
    stageChart(state, planets[2], 400);
    stageChart(state, planets[3], 540);
    stageChart(state, planets[4], 660);
    stageChart(state, planets[5], 780);
    const derelict = world.sites.find((s) => s.kind === 'derelict');
    stageChart(state, derelict, 900);
    state.time = 920;
    state.fuel = 54;
    state.ship.x = 2800;
    state.ship.y = 1900;
    state.camera.x = 2800;
    state.camera.y = 1900;
    state.shotMode = true;
    state.openChart = true;
    return 'map';
  }

  if (name === 'scan') {
    stageChart(state, planets[0], 150);
    stageChart(state, planets[1], 320);
    stageChart(state, planets[5], 480);
    state.time = 500;
    state.fuel = 73;
    placeShipNear(state, anomaly, 120);
    state.scan = { site: anomaly, progress: 0.8, need: scanTime(state) };
    state.input.scan = true;
    state.shotMode = true;
    return 'scan';
  }

  if (name === 'dock') {
    stageChart(state, planets[0], 110);
    stageChart(state, planets[1], 240);
    state.time = 260;
    state.credits = 120;
    applyUpgrade(state, 'tank');
    state.dockedAt = world.homeStation;
    state.ship.x = world.homeStation.x + 130;
    state.ship.y = world.homeStation.y + 40;
    state.camera.x = state.ship.x;
    state.camera.y = state.ship.y;
    state.shotMode = true;
    state.openShop = true;
    return 'dock';
  }

  return null;
}
