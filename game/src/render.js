// Canvas rendering: the starfield, nebulae, systems, planets, the ship
// and every effect. All art is drawn in code — no image files, no network.
import { mulberry32 } from './random.js';

const VIEW_W = 1280;
const VIEW_H = 720;

let starLayers = null;
let starSeed = null;

function buildStars(seed) {
  const rng = mulberry32(seed * 7919 + 13);
  starLayers = [];
  const layers = [
    { count: 130, size: 1, parallax: 0.15, alpha: 0.5 },
    { count: 90, size: 1.6, parallax: 0.35, alpha: 0.75 },
    { count: 46, size: 2.4, parallax: 0.6, alpha: 1 },
  ];
  for (const layer of layers) {
    const stars = [];
    for (let i = 0; i < layer.count; i++) {
      stars.push({
        x: rng() * 2400, y: rng() * 1400,
        tw: rng() * Math.PI * 2,
        tint: rng() < 0.12 ? '#ffd9a0' : (rng() < 0.12 ? '#9ec8ff' : '#ffffff'),
      });
    }
    starLayers.push({ ...layer, stars });
  }
  starSeed = seed;
}

export function drawGame(ctx, state) {
  if (starSeed !== state.seed) buildStars(state.seed);
  const cam = state.camera;
  const t = state.time;

  // Deep-space backdrop.
  const bg = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  bg.addColorStop(0, '#04060f');
  bg.addColorStop(0.55, '#070d20');
  bg.addColorStop(1, '#0a1226');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  // Nebula clouds, fixed in world space.
  for (const n of state.world.nebulae) {
    const sx = (n.x - cam.x) + VIEW_W / 2;
    const sy = (n.y - cam.y) + VIEW_H / 2;
    if (sx < -n.r || sx > VIEW_W + n.r || sy < -n.r || sy > VIEW_H + n.r) continue;
    const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, n.r);
    g.addColorStop(0, n.color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(sx - n.r, sy - n.r, n.r * 2, n.r * 2);
  }

  // Parallax star layers.
  for (const layer of starLayers) {
    for (const s of layer.stars) {
      const sx = (((s.x - cam.x * layer.parallax) % 2400) + 2400) % 2400 - 560;
      const sy = (((s.y - cam.y * layer.parallax) % 1400) + 1400) % 1400 - 340;
      const twinkle = 0.65 + 0.35 * Math.sin(t * 1.4 + s.tw);
      ctx.globalAlpha = layer.alpha * twinkle;
      ctx.fillStyle = s.tint;
      ctx.fillRect(sx, sy, layer.size, layer.size);
    }
  }
  ctx.globalAlpha = 1;

  // Faint chart lines between neighbouring systems.
  ctx.strokeStyle = 'rgba(140, 180, 255, 0.10)';
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 10]);
  ctx.beginPath();
  const sys = state.world.systems;
  for (let i = 0; i < sys.length - 1; i++) {
    ctx.moveTo(sys[i].x - cam.x + VIEW_W / 2, sys[i].y - cam.y + VIEW_H / 2);
    ctx.lineTo(sys[i + 1].x - cam.x + VIEW_W / 2, sys[i + 1].y - cam.y + VIEW_H / 2);
  }
  ctx.stroke();
  ctx.setLineDash([]);

  // Systems, sites, stations, rocks.
  for (const s of sys) drawStar(ctx, state, s, t);
  for (const site of state.world.sites) drawSite(ctx, state, site, t);
  drawStation(ctx, state, state.world.homeStation, t);
  for (const c of state.world.fuelCaches) drawFuelCache(ctx, state, c, t);
  for (const rock of state.world.asteroids) drawAsteroid(ctx, state, rock);

  // Waypoint marker.
  if (state.waypoint) {
    const sx = state.waypoint.x - cam.x + VIEW_W / 2;
    const sy = state.waypoint.y - cam.y + VIEW_H / 2;
    ctx.strokeStyle = '#ffd76a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(sx, sy, 12 + Math.sin(t * 4) * 3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(sx - 18, sy); ctx.lineTo(sx - 8, sy);
    ctx.moveTo(sx + 8, sy); ctx.lineTo(sx + 18, sy);
    ctx.moveTo(sx, sy - 18); ctx.lineTo(sx, sy - 8);
    ctx.moveTo(sx, sy + 8); ctx.lineTo(sx, sy + 18);
    ctx.stroke();
  }

  // Scan rings and particles.
  for (const ring of state.rings) {
    const p = ring.life;
    const radius = ring.radius + (ring.maxRadius - ring.radius) * p;
    ctx.globalAlpha = 0.8 * (1 - p);
    ctx.strokeStyle = '#8affd1';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(ring.x - cam.x + VIEW_W / 2, ring.y - cam.y + VIEW_H / 2, radius, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  for (const pt of state.particles) {
    const a = 1 - pt.life / pt.maxLife;
    ctx.globalAlpha = a;
    ctx.fillStyle = pt.color;
    ctx.fillRect(pt.x - cam.x + VIEW_W / 2 - pt.size / 2, pt.y - cam.y + VIEW_H / 2 - pt.size / 2, pt.size, pt.size);
  }
  ctx.globalAlpha = 1;

  drawShip(ctx, state, t);
  drawOffscreenHints(ctx, state);
}

function drawStar(ctx, state, s, t) {
  const cam = state.camera;
  const sx = s.x - cam.x + VIEW_W / 2;
  const sy = s.y - cam.y + VIEW_H / 2;
  if (sx < -120 || sx > VIEW_W + 120 || sy < -120 || sy > VIEW_H + 120) return;
  // Glow.
  const glow = ctx.createRadialGradient(sx, sy, 0, sx, sy, s.starRadius * 3.2);
  glow.addColorStop(0, s.starColor + '55');
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(sx - s.starRadius * 3.2, sy - s.starRadius * 3.2, s.starRadius * 6.4, s.starRadius * 6.4);
  // Core with slow pulse.
  const pulse = 1 + Math.sin(t * 0.8 + s.x) * 0.04;
  const core = ctx.createRadialGradient(sx, sy, 0, sx, sy, s.starRadius * pulse);
  core.addColorStop(0, '#fffbe8');
  core.addColorStop(0.55, s.starColor);
  core.addColorStop(1, 'rgba(255,180,80,0)');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(sx, sy, s.starRadius * pulse, 0, Math.PI * 2);
  ctx.fill();
  // Name.
  ctx.fillStyle = 'rgba(220, 230, 255, 0.75)';
  ctx.font = '12px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(s.name.toUpperCase(), sx, sy + s.starRadius + 18);
}

function drawSite(ctx, state, site, t) {
  if (site.hidden && !state.beaconRevealed) return;
  const cam = state.camera;
  const sx = site.x - cam.x + VIEW_W / 2;
  const sy = site.y - cam.y + VIEW_H / 2;
  if (sx < -200 || sx > VIEW_W + 200 || sy < -200 || sy > VIEW_H + 200) return;

  if (site.kind === 'planet') {
    // Orbit ring.
    const star = state.world.systems.find((s) => s.id === site.systemId);
    if (star) {
      ctx.strokeStyle = 'rgba(160, 190, 255, 0.14)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(star.x - cam.x + VIEW_W / 2, star.y - cam.y + VIEW_H / 2, site.orbitRadius, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (site.ring) {
      ctx.strokeStyle = 'rgba(210, 180, 130, 0.55)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(sx, sy, site.r * 1.7, site.r * 0.45, -0.35, 0, Math.PI * 2);
      ctx.stroke();
    }
    const g = ctx.createRadialGradient(sx - site.r * 0.35, sy - site.r * 0.35, site.r * 0.1, sx, sy, site.r);
    g.addColorStop(0, site.colors[0]);
    g.addColorStop(1, site.colors[1]);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(sx, sy, site.r, 0, Math.PI * 2);
    ctx.fill();
    // Night side.
    ctx.fillStyle = 'rgba(2, 4, 12, 0.45)';
    ctx.beginPath();
    ctx.arc(sx + site.r * 0.28, sy + site.r * 0.22, site.r * 0.92, 0, Math.PI * 2);
    ctx.fill();
    // Surface bands for gas giants.
    if (site.ring) {
      ctx.strokeStyle = 'rgba(255, 240, 200, 0.25)';
      ctx.lineWidth = 4;
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.ellipse(sx, sy + i * site.r * 0.4, site.r * 0.9, site.r * 0.22, 0, Math.PI * 0.15, Math.PI * 0.85);
        ctx.stroke();
      }
    }
  } else if (site.kind === 'derelict') {
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(Math.sin(t * 0.2) * 0.08);
    ctx.strokeStyle = '#9aa7bd';
    ctx.lineWidth = 2;
    ctx.strokeRect(-22, -8, 44, 16);
    ctx.strokeRect(-10, -16, 20, 32);
    ctx.fillStyle = '#3a4356';
    ctx.fillRect(-22, -8, 44, 16);
    ctx.fillStyle = Math.sin(t * 3) > 0 ? '#ff5a4e' : '#5a2a26';
    ctx.fillRect(14, -3, 5, 6);
    ctx.restore();
  } else if (site.kind === 'anomaly') {
    const pulse = 1 + Math.sin(t * 2.2) * 0.15;
    const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, site.r * 2.4 * pulse);
    g.addColorStop(0, 'rgba(190, 120, 255, 0.75)');
    g.addColorStop(0.5, 'rgba(120, 60, 200, 0.35)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(sx, sy, site.r * 2.4 * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#d9a0ff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(sx, sy, site.r * 0.6, t, t + Math.PI * 1.4);
    ctx.stroke();
  } else if (site.kind === 'beacon') {
    const pulse = 1 + Math.sin(t * 3) * 0.2;
    const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, 130 * pulse);
    g.addColorStop(0, 'rgba(255, 215, 106, 0.8)');
    g.addColorStop(0.4, 'rgba(255, 180, 60, 0.25)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(sx, sy, 130 * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(t * 0.5);
    ctx.fillStyle = '#ffd76a';
    ctx.beginPath();
    ctx.moveTo(0, -20); ctx.lineTo(12, 0); ctx.lineTo(0, 20); ctx.lineTo(-12, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Charted marker or scan target ring.
  if (site.charted) {
    ctx.strokeStyle = '#8affd1';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(sx, sy, site.r + 10, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#8affd1';
    ctx.font = 'bold 13px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('✓', sx + site.r + 14, sy - site.r - 6);
  }
  // Name label.
  ctx.fillStyle = 'rgba(220, 230, 255, 0.8)';
  ctx.font = '12px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(site.name, sx, sy + site.r + 20);

  // Active scan progress arc.
  if (state.scan && state.scan.site === site) {
    const p = state.scan.progress;
    ctx.strokeStyle = 'rgba(138, 255, 209, 0.35)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(sx, sy, site.r + 22, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#8affd1';
    ctx.beginPath();
    ctx.arc(sx, sy, site.r + 22, -Math.PI / 2, -Math.PI / 2 + p * Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#8affd1';
    ctx.font = 'bold 13px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('SCANNING ' + Math.floor(p * 100) + '%', sx, sy - site.r - 30);
  }
}

function drawStation(ctx, state, h, t) {
  const cam = state.camera;
  const sx = h.x - cam.x + VIEW_W / 2;
  const sy = h.y - cam.y + VIEW_H / 2;
  if (sx < -200 || sx > VIEW_W + 200 || sy < -200 || sy > VIEW_H + 200) return;
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(t * 0.15);
  ctx.strokeStyle = '#c8d4ea';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, h.r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, h.r * 0.55, 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * h.r * 0.55, Math.sin(a) * h.r * 0.55);
    ctx.lineTo(Math.cos(a) * h.r, Math.sin(a) * h.r);
    ctx.stroke();
  }
  ctx.restore();
  ctx.fillStyle = '#ffd76a';
  ctx.beginPath();
  ctx.arc(sx, sy, 5 + Math.sin(t * 3) * 1.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(220, 230, 255, 0.8)';
  ctx.font = '12px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(h.name, sx, sy + h.r + 20);
}

function drawFuelCache(ctx, state, c, t) {
  const cam = state.camera;
  const sx = c.x - cam.x + VIEW_W / 2;
  const sy = c.y - cam.y + VIEW_H / 2;
  if (sx < -100 || sx > VIEW_W + 100 || sy < -100 || sy > VIEW_H + 100) return;
  ctx.fillStyle = '#2b3a55';
  ctx.strokeStyle = '#ffd76a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(sx, sy, c.r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ffd76a';
  ctx.font = 'bold 15px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('F', sx, sy + 5);
  ctx.fillStyle = 'rgba(220, 230, 255, 0.8)';
  ctx.font = '11px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(c.name, sx, sy + c.r + 16);
}

function drawAsteroid(ctx, state, rock) {
  const cam = state.camera;
  const sx = rock.x - cam.x + VIEW_W / 2;
  const sy = rock.y - cam.y + VIEW_H / 2;
  if (sx < -60 || sx > VIEW_W + 60 || sy < -60 || sy > VIEW_H + 60) return;
  const rng = mulberry32(rock.seed);
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(rock.angle);
  ctx.fillStyle = '#6d6a63';
  ctx.strokeStyle = '#8d887c';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  const points = 8;
  for (let i = 0; i < points; i++) {
    const a = (i / points) * Math.PI * 2;
    const rr = rock.r * (0.75 + rng() * 0.4);
    if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
    else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawShip(ctx, state, t) {
  const cam = state.camera;
  const ship = state.ship;
  const sx = ship.x - cam.x + VIEW_W / 2;
  const sy = ship.y - cam.y + VIEW_H / 2;
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(ship.angle + Math.PI / 2);
  // Engine flame.
  if (ship.thrusting) {
    const flick = 14 + Math.random() * 12 + (ship.boosting ? 10 : 0);
    const fg = ctx.createLinearGradient(0, 10, 0, 10 + flick);
    fg.addColorStop(0, ship.boosting ? '#ffe9a8' : '#ffd27a');
    fg.addColorStop(0.5, '#ff8a3c');
    fg.addColorStop(1, 'rgba(255, 80, 40, 0)');
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.moveTo(-6, 10);
    ctx.lineTo(0, 10 + flick);
    ctx.lineTo(6, 10);
    ctx.closePath();
    ctx.fill();
  }
  // Hull: a survey skiff silhouette.
  ctx.fillStyle = '#dfe8f5';
  ctx.strokeStyle = '#5a6b8a';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, -18);
  ctx.lineTo(11, 8);
  ctx.lineTo(6, 13);
  ctx.lineTo(0, 9);
  ctx.lineTo(-6, 13);
  ctx.lineTo(-11, 8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Cockpit.
  ctx.fillStyle = '#59c8e8';
  ctx.beginPath();
  ctx.ellipse(0, -6, 3.4, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  // Survey dish.
  ctx.strokeStyle = '#9fb4d8';
  ctx.beginPath();
  ctx.arc(0, 12, 4, 0, Math.PI);
  ctx.stroke();
  ctx.restore();

  // Invulnerability blink.
  if (state.time < ship.invulnerableUntil) {
    ctx.globalAlpha = 0.35 + 0.25 * Math.sin(t * 20);
    ctx.strokeStyle = '#ff8a7a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(sx, sy, 26, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
}

function drawOffscreenHints(ctx, state) {
  // Arrow toward the nearest uncharted site when it is off screen.
  let best = null, bestDist = Infinity;
  for (const site of state.world.sites) {
    if (site.charted) continue;
    if (site.hidden && !state.beaconRevealed) continue;
    const d = Math.hypot(site.x - state.ship.x, site.y - state.ship.y);
    if (d < bestDist) { best = site; bestDist = d; }
  }
  if (!best || bestDist < 700) return;
  const cam = state.camera;
  const sx = best.x - cam.x + VIEW_W / 2;
  const sy = best.y - cam.y + VIEW_H / 2;
  const cx = Math.max(40, Math.min(VIEW_W - 40, sx));
  const cy = Math.max(40, Math.min(VIEW_H - 40, sy));
  const angle = Math.atan2(sy - cy, sx - cx);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.fillStyle = 'rgba(138, 255, 209, 0.8)';
  ctx.beginPath();
  ctx.moveTo(12, 0); ctx.lineTo(-8, -8); ctx.lineTo(-8, 8);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = 'rgba(138, 255, 209, 0.85)';
  ctx.font = '12px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(best.name + '  ' + Math.round(bestDist) + 'u', cx, cy + 26);
}

export function drawMinimap(mctx, state, w, h) {
  const b = state.world.bounds;
  mctx.clearRect(0, 0, w, h);
  mctx.fillStyle = 'rgba(4, 8, 18, 0.85)';
  mctx.fillRect(0, 0, w, h);
  const sx = (x) => (x / b.w) * w;
  const sy = (y) => (y / b.h) * h;
  // Systems.
  for (const s of state.world.systems) {
    mctx.fillStyle = s.starColor;
    mctx.beginPath();
    mctx.arc(sx(s.x), sy(s.y), 3, 0, Math.PI * 2);
    mctx.fill();
  }
  // Sites: green when charted, amber when not.
  for (const site of state.world.sites) {
    if (site.hidden && !state.beaconRevealed) continue;
    mctx.fillStyle = site.charted ? '#8affd1' : '#ffd76a';
    mctx.beginPath();
    mctx.arc(sx(site.x), sy(site.y), site.charted ? 2.5 : 2, 0, Math.PI * 2);
    mctx.fill();
  }
  // Home station.
  mctx.fillStyle = '#c8d4ea';
  mctx.fillRect(sx(state.world.homeStation.x) - 3, sy(state.world.homeStation.y) - 3, 6, 6);
  // Ship.
  mctx.fillStyle = '#ffffff';
  mctx.save();
  mctx.translate(sx(state.ship.x), sy(state.ship.y));
  mctx.rotate(state.ship.angle + Math.PI / 2);
  mctx.beginPath();
  mctx.moveTo(0, -6); mctx.lineTo(4.5, 5); mctx.lineTo(-4.5, 5);
  mctx.closePath();
  mctx.fill();
  mctx.restore();
  // Viewport rectangle.
  mctx.strokeStyle = 'rgba(160, 190, 255, 0.5)';
  mctx.lineWidth = 1;
  const vw = (VIEW_W / b.w) * w;
  const vh = (VIEW_H / b.h) * h;
  mctx.strokeRect(sx(state.camera.x) - vw / 2, sy(state.camera.y) - vh / 2, vw, vh);
}
