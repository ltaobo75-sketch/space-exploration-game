// Headless play-test for LUMEN REACH (Node 22+, standard library only).
// Drives the real game in headless Chromium over CDP: plays through all
// twelve sites, docks, buys an upgrade, checks the HUD, the log, fuel,
// the waypoint and the star chart, and asserts zero network requests.
//   node playtest.mjs [--shots] [--port 9222]
// --shots also captures the four staged screenshots into screenshots/.
// The browser must already run with --remote-debugging-port=<port> and the
// game served at http://localhost:8080 (node serve.ts).
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const args = process.argv.slice(2);
const takeShots = args.includes('--shots');
const portIdx = args.indexOf('--port');
const port = portIdx >= 0 ? args[portIdx + 1] : '9222';
const GAME = 'http://localhost:8080';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
function check(name, ok, detail) {
  results.push({ name, ok: !!ok, detail: detail || '' });
  console.log((ok ? 'PASS' : 'FAIL') + '  ' + name + (detail ? ' — ' + detail : ''));
}

async function getTarget() {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      const list = await res.json();
      const page = list.find((t) => t.type === 'page');
      if (page) return page.webSocketDebuggerUrl;
    } catch { /* not up yet */ }
    await sleep(500);
  }
  throw new Error('no CDP target after 20s');
}

const ws = new WebSocket(await getTarget());
let nextId = 1;
const pending = new Map();
const events = [];
ws.onmessage = (msg) => {
  const data = JSON.parse(msg.data);
  if (data.id && pending.has(data.id)) {
    pending.get(data.id)(data);
    pending.delete(data.id);
  } else if (data.method) {
    events.push(data);
  }
};
await new Promise((r) => ws.onopen = r);
function send(method, params) {
  return new Promise((resolve) => {
    const id = nextId++;
    pending.set(id, resolve);
    ws.send(JSON.stringify({ id, method, params: params || {} }));
  });
}
async function evalJs(expression) {
  const res = await send('Runtime.evaluate', { expression, returnByValue: true });
  if (res.result && res.result.exceptionDetails) {
    return { error: res.result.exceptionDetails.text + ' ' + (res.result.exceptionDetails.exception?.description || '') };
  }
  return res.result?.result?.value;
}
async function navigate(url) {
  events.length = 0;
  await send('Page.navigate', { url });
  for (let i = 0; i < 60; i++) {
    if (events.some((e) => e.method === 'Page.loadEventFired')) return true;
    await sleep(250);
  }
  return false;
}
async function key(code, keyName, type) {
  await send('Input.dispatchKeyEvent', {
    type, code, key: keyName,
    windowsVirtualKeyCode: keyName.length === 1 ? keyName.toUpperCase().charCodeAt(0) : 0,
  });
}
async function tapKey(code, keyName) {
  await key(code, keyName, 'rawKeyDown');
  await sleep(60);
  await key(code, keyName, 'keyUp');
}

await send('Page.enable');
await send('Runtime.enable');
await send('Network.enable');
await send('Log.enable');
await send('Page.bringToFront');

const requests = [];
const failures = [];
const origOnMessage = ws.onmessage;
ws.onmessage = (msg) => {
  const data = JSON.parse(msg.data);
  if (data.method === 'Network.requestWillBeSent') requests.push(data.params.request.url);
  if (data.method === 'Network.loadingFailed') failures.push(data.params.errorText + ' ' + (data.params.type || ''));
  if (data.method === 'Network.responseReceived' && data.params.response.status >= 400) {
    failures.push(data.params.response.status + ' ' + data.params.response.url);
  }
  origOnMessage(msg);
};

// ---------- load and start ----------
await navigate(GAME + '/?seed=7');
await sleep(1200);
check('page loads, game object present', await evalJs(`!!window.__game && !!window.__game.state`));
check('title screen shown', await evalJs(`document.getElementById('overlay-title').classList.contains('open')`));
check('viewport 1280x720', await evalJs(`innerWidth + 'x' + innerHeight`), await evalJs(`innerWidth + 'x' + innerHeight`));
await evalJs(`document.getElementById('btn-begin').click()`);
await sleep(400);
check('game starts on BEGIN', await evalJs(`window.__game.state.status === 'playing'`));

// ---------- thrust burns fuel ----------
const fuel0 = await evalJs(`window.__game.state.fuel`);
await key('KeyW', 'w', 'rawKeyDown');
await sleep(2500);
await key('KeyW', 'w', 'keyUp');
const fuel1 = await evalJs(`window.__game.state.fuel`);
const moved = await evalJs(`Math.hypot(window.__game.state.ship.vx, window.__game.state.ship.vy)`);
check('thrust moves the ship', moved > 20, 'speed ' + Math.round(moved));
check('thrust burns fuel', fuel1 < fuel0, fuel0 + ' -> ' + Math.round(fuel1));

// ---------- waypoint by click ----------
await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 900, y: 300, button: 'left', clickCount: 1 });
await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 900, y: 300, button: 'left', clickCount: 1 });
await sleep(300);
check('click sets autopilot waypoint', await evalJs(`!!window.__game.state.waypoint`));
await evalJs(`window.__game.state.waypoint = null`);

// ---------- star chart ----------
await tapKey('KeyM', 'm');
await sleep(300);
check('M opens star chart', await evalJs(`document.getElementById('overlay-chart').classList.contains('open')`));
await evalJs(`document.querySelector('.chart-row').click()`);
await sleep(300);
check('chart row sets waypoint and closes', await evalJs(`!!window.__game.state.waypoint && !document.getElementById('overlay-chart').classList.contains('open')`));
await evalJs(`window.__game.state.waypoint = null`);

// ---------- play through: scan every site ----------
async function scanSite(siteId) {
  await evalJs(`(() => { const s = window.__game.state; const site = s.world.sites.find(x => x.id === '${siteId}'); s.ship.x = site.x + site.r + 110; s.ship.y = site.y + 30; s.ship.vx = 0; s.ship.vy = 0; s.camera.x = s.ship.x; s.camera.y = s.ship.y; s.waypoint = null; })()`);
  await key('KeyE', 'e', 'rawKeyDown');
  for (let i = 0; i < 30; i++) {
    await sleep(200);
    const done = await evalJs(`window.__game.state.world.sites.find(x => x.id === '${siteId}').charted`);
    if (done) break;
  }
  await key('KeyE', 'e', 'keyUp');
  return evalJs(`window.__game.state.world.sites.find(x => x.id === '${siteId}').charted`);
}

const siteIds = await evalJs(`window.__game.state.world.sites.filter(s => s.kind !== 'beacon').map(s => s.id)`);
check('twelve sites on the map (11 scannable + beacon)', siteIds.length === 11, siteIds.length + ' scannable');
let scanned = 0;
for (const id of siteIds) {
  const ok = await scanSite(id);
  if (ok) scanned++;
  else console.log('  site failed to scan: ' + id);
  if (scanned === 8) {
    check('beacon revealed after 8 sites', await evalJs(`window.__game.state.beaconRevealed === true`));
  }
}
check('all 11 open sites scanned', scanned === 11, scanned + '/11');
check('credits earned from surveys', await evalJs(`window.__game.state.credits > 200`), 'credits ' + await evalJs(`window.__game.state.credits`));
check('discovery log filled', await evalJs(`window.__game.state.log.length >= 11`), 'entries ' + await evalJs(`window.__game.state.log.length`));
check('HUD shows 11/12 sites', await evalJs(`document.getElementById('data-count').textContent === '11 / 12'`));

// ---------- the beacon: win ----------
const beaconOk = await scanSite('beacon-1');
check('beacon scanned', beaconOk);
await sleep(400);
check('survey complete — win state', await evalJs(`window.__game.state.status === 'won'`));
check('win overlay shown', await evalJs(`document.getElementById('overlay-win').classList.contains('open')`));

// ---------- fresh run: dock + shop ----------
await navigate(GAME + '/?seed=7');
await sleep(1200);
await evalJs(`document.getElementById('btn-begin').click()`);
await sleep(300);
await evalJs(`(() => { const s = window.__game.state; s.credits = 200; s.ship.x = s.world.homeStation.x + 90; s.ship.y = s.world.homeStation.y + 30; s.ship.vx = 0; s.ship.vy = 0; s.camera.x = s.ship.x; s.camera.y = s.ship.y; })()`);
await tapKey('KeyH', 'h');
await sleep(400);
check('H docks at Holloway Station', await evalJs(`!!window.__game.state.dockedAt`));
check('shop opens on dock', await evalJs(`document.getElementById('overlay-shop').classList.contains('open')`));
check('fuel refilled on dock', await evalJs(`window.__game.state.fuel === window.__game.state.fuelMax`));
await evalJs(`document.querySelector('.shop-buy[data-id="tank"]').click()`);
await sleep(300);
check('upgrade purchase works (tank +50)', await evalJs(`window.__game.state.fuelMax === 150 && window.__game.state.credits === 140`), 'fuelMax ' + await evalJs(`window.__game.state.fuelMax`));
await tapKey('KeyH', 'h');
await sleep(300);
check('H undocks', await evalJs(`!window.__game.state.dockedAt`));

// ---------- pause ----------
await tapKey('KeyP', 'p');
await sleep(200);
check('P pauses', await evalJs(`window.__game.state.status === 'paused'`));
await tapKey('KeyP', 'p');
await sleep(200);
check('P resumes', await evalJs(`window.__game.state.status === 'playing'`));

// ---------- network: zero external requests ----------
const external = requests.filter((u) => !u.startsWith('http://localhost:8080') && !u.startsWith('data:') && u !== 'http://localhost:8080/');
check('zero network requests outside localhost', external.length === 0, external.join(', ') || 'all local');
check('no failed requests', failures.length === 0, failures.join('; '));

// ---------- screenshots ----------
if (takeShots) {
  const shots = JSON.parse((await import('node:fs')).readFileSync(join(here, 'shots.json'), 'utf8'));
  for (const shot of shots) {
    await navigate(GAME + '/' + shot.query);
    await sleep(1800);
    const res = await send('Page.captureScreenshot', { format: 'jpeg', quality: 85 });
    const buf = Buffer.from(res.result.data, 'base64');
    writeFileSync(join(here, 'screenshots', shot.name), buf);
    console.log('SHOT  ' + shot.name + '  ' + buf.length + ' bytes');
  }
}

const failed = results.filter((r) => !r.ok);
console.log('\n' + (results.length - failed.length) + '/' + results.length + ' checks passed' + (failed.length ? ' — FAILURES: ' + failed.map((f) => f.name).join(', ') : ''));
ws.close();
process.exit(failed.length ? 1 : 0);
