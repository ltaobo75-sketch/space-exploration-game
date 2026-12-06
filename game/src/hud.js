// HUD: the DOM panels around the canvas — resources, discovery log,
// hints, toasts and the title / chart / shop / win overlays.
import { missionClock, finalScore } from './state.js';
import { drawMinimap } from './render.js';
import { nearestScannableSite } from './scan.js';
import { nearStation, nearFuelCache } from './ship.js';

const UPGRADES = [
  { id: 'tank', name: 'Fuel Tank +50', cost: 60, max: 2, desc: 'Bigger tank, longer legs between stations.' },
  { id: 'scanner', name: 'Scanner Mk II', cost: 70, max: 2, desc: 'Scan faster, from further away.' },
  { id: 'engine', name: 'Engine Mk II', cost: 80, max: 2, desc: 'More thrust, higher top speed.' },
  { id: 'plating', name: 'Hull Plating +50', cost: 50, max: 2, desc: 'Thicker hull for the belts.' },
];

let lastLogLength = -1;
let lastToastKey = '';

export function bindHud(state, actions) {
  const $ = (id) => document.getElementById(id);
  $('btn-begin').addEventListener('click', () => actions.start());
  $('btn-chart').addEventListener('click', () => actions.toggleChart());
  $('btn-close-chart').addEventListener('click', () => actions.closeOverlays());
  $('btn-close-shop').addEventListener('click', () => actions.closeOverlays());
  $('btn-undock').addEventListener('click', () => actions.undock());
  $('btn-restart').addEventListener('click', () => actions.restart());
  $('btn-restart-win').addEventListener('click', () => actions.restart());
  $('btn-resume').addEventListener('click', () => actions.resume());
  const shopList = $('shop-list');
  for (const u of UPGRADES) {
    const row = document.createElement('div');
    row.className = 'shop-row';
    row.innerHTML =
      '<div class="shop-info"><div class="shop-name"></div><div class="shop-desc"></div></div>' +
      '<button class="shop-buy" data-id="' + u.id + '"></button>';
    row.querySelector('.shop-name').textContent = u.name;
    row.querySelector('.shop-desc').textContent = u.desc;
    shopList.appendChild(row);
  }
  shopList.addEventListener('click', (e) => {
    const btn = e.target.closest('.shop-buy');
    if (btn) actions.buyUpgrade(btn.dataset.id);
  });
  document.getElementById('chart-list').addEventListener('click', (e) => {
    const row = e.target.closest('.chart-row');
    if (row) actions.flyToSystem(row.dataset.system);
  });
}

export function updateHud(state) {
  const $ = (id) => document.getElementById(id);
  $('clock').textContent = missionClock(state);
  $('objective').textContent = 'Sites charted ' + state.sitesCharted + ' / ' + state.sitesTotal +
    (state.beaconRevealed && !state.beaconFound ? '  ·  Beacon signal found — go find it' : '');
  $('credits').textContent = state.credits + ' cr';
  $('data-count').textContent = state.sitesCharted + ' / ' + state.sitesTotal;
  $('fuel-bar').style.width = Math.max(0, (state.fuel / state.fuelMax) * 100) + '%';
  $('fuel-text').textContent = Math.round(state.fuel) + ' / ' + state.fuelMax;
  $('fuel-bar').className = 'bar-fill fuel' + (state.fuel < 25 ? ' low' : '');
  $('hull-bar').style.width = Math.max(0, (state.hull / state.hullMax) * 100) + '%';
  $('hull-text').textContent = Math.round(state.hull) + ' / ' + state.hullMax;
  $('hull-bar').className = 'bar-fill hull' + (state.hull < 30 ? ' low' : '');

  // Discovery log, rebuilt only when it grows.
  if (state.log.length !== lastLogLength) {
    lastLogLength = state.log.length;
    const list = $('log-list');
    list.innerHTML = '';
    if (state.log.length === 0) {
      const li = document.createElement('li');
      li.className = 'log-empty';
      li.textContent = 'No discoveries yet. Fly to a planet and hold E to scan.';
      list.appendChild(li);
    }
    for (const entry of state.log.slice(0, 9)) {
      const li = document.createElement('li');
      li.className = 'log-' + entry.kind;
      const time = document.createElement('span');
      time.className = 'log-time';
      time.textContent = entry.t;
      li.appendChild(time);
      li.appendChild(document.createTextNode(' ' + entry.text));
      list.appendChild(li);
    }
  }

  // Context hint.
  let hint = '';
  if (state.dockedAt) hint = 'Docked at Holloway Station — refuelled. H to undock.';
  else if (nearStation(state)) hint = 'Press H to dock at Holloway Station';
  else if (nearFuelCache(state)) hint = 'Fuel cache in range — press F to refuel';
  else {
    const target = nearestScannableSite(state);
    if (target) hint = 'Hold E to scan ' + target.name;
    else if (state.sitesCharted < state.sitesTotal) hint = 'Follow the green arrow — nearest uncharted site';
    else hint = 'Survey complete';
  }
  $('hint').textContent = hint;

  // Toasts.
  const now = state.time;
  const active = state.toasts.filter((t) => t.until > now);
  state.toasts = active;
  const key = active.map((t) => t.text).join('|');
  if (key !== lastToastKey) {
    lastToastKey = key;
    const box = $('toasts');
    box.innerHTML = '';
    for (const t of active) {
      const div = document.createElement('div');
      div.className = 'toast';
      div.textContent = t.text;
      box.appendChild(div);
    }
  }

  // Shop buttons.
  for (const u of UPGRADES) {
    const btn = document.querySelector('.shop-buy[data-id="' + u.id + '"]');
    if (!btn) continue;
    const level = state.upgrades[u.id];
    if (level >= u.max) { btn.textContent = 'MAXED'; btn.disabled = true; }
    else {
      btn.textContent = 'Buy · ' + u.cost + ' cr';
      btn.disabled = state.credits < u.cost;
    }
  }

  // Star chart list.
  const chart = document.getElementById('chart-list');
  if (document.getElementById('overlay-chart').classList.contains('open')) {
    let html = '';
    for (const s of state.world.systems) {
      const sites = state.world.sites.filter((x) => x.systemId === s.id);
      const done = sites.filter((x) => x.charted).length;
      const names = sites.map((x) => (x.charted ? '✓ ' : '○ ') + x.name).join(' · ');
      html += '<div class="chart-row" data-system="' + s.id + '">' +
        '<div class="chart-sys">' + s.name + ' <span class="chart-count">' + done + '/' + sites.length + '</span></div>' +
        '<div class="chart-sites">' + names + '</div></div>';
    }
    if (chart.dataset.html !== html) {
      chart.dataset.html = html;
      chart.innerHTML = html;
    }
  }

  // Win overlay.
  if (state.status === 'won') {
    document.getElementById('overlay-win').classList.add('open');
    document.getElementById('win-score').textContent = 'Final score: ' + finalScore(state) +
      '  ·  Credits ' + state.credits + '  ·  Time ' + missionClock(state) +
      '  ·  Sites ' + state.sitesCharted + '/' + state.sitesTotal;
  }

  // Minimap.
  const mini = document.getElementById('minimap');
  if (mini) drawMinimap(mini.getContext('2d'), state, mini.width, mini.height);
}

export function showOverlay(id) {
  for (const o of document.querySelectorAll('.overlay')) o.classList.remove('open');
  if (id) document.getElementById(id).classList.add('open');
}

export function applyUpgrade(state, id) {
  const u = UPGRADES.find((x) => x.id === id);
  if (!u || state.upgrades[id] >= u.max || state.credits < u.cost) return false;
  state.credits -= u.cost;
  state.upgrades[id] += 1;
  if (id === 'tank') { state.fuelMax += 50; state.fuel = state.fuelMax; }
  if (id === 'plating') { state.hullMax += 50; state.hull = state.hullMax; }
  return true;
}
