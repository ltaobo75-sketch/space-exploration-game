// World generation: eight star systems across one charted reach,
// twelve survey sites, a home station, fuel caches and asteroid belts.
// Everything is placed from the seeded RNG, so a seed replays the map.
export const WORLD_WIDTH = 5600;
export const WORLD_HEIGHT = 3800;

const SYSTEM_NAMES = ['Alden', 'Briar', 'Caelum', 'Drava', 'Ember', 'Fenna', 'Garr', 'Halcyon'];
const PLANET_NAMES = ['Tess', 'Ivo', 'Mara', 'Sable', 'Pell', 'Rook', 'Veda', 'Wren'];
const STAR_COLORS = ['#ffd9a0', '#fff3c4', '#ffc46b', '#ffe9b8', '#ffb37a', '#fff8e0'];
const PLANET_TYPES = [
  { type: 'rocky', colors: ['#b0724f', '#8a5a3c'], ring: false },
  { type: 'ocean', colors: ['#3f7fb8', '#2b5d8a'], ring: false },
  { type: 'gas', colors: ['#c9a35f', '#a8843f'], ring: true },
  { type: 'ice', colors: ['#a8c8d8', '#7ba3b8'], ring: false },
  { type: 'ember', colors: ['#c25a3a', '#8a3423'], ring: false },
  { type: 'verdant', colors: ['#5f9e6a', '#3f7a4c'], ring: false },
];

export function generateWorld(rng) {
  const systems = [];
  const sites = [];
  const asteroids = [];
  const nebulae = [];

  // Nebula clouds for the backdrop, placed once per map.
  const nebulaColors = ['rgba(88, 60, 160, 0.20)', 'rgba(30, 110, 130, 0.18)', 'rgba(170, 80, 60, 0.14)', 'rgba(60, 90, 180, 0.16)'];
  for (let i = 0; i < 7; i++) {
    nebulae.push({
      x: rng.range(300, WORLD_WIDTH - 300),
      y: rng.range(300, WORLD_HEIGHT - 300),
      r: rng.range(420, 900),
      color: nebulaColors[i % nebulaColors.length],
    });
  }

  // Eight systems on a loose 4x2 grid with jitter.
  const cols = 4, rows = 2;
  for (let i = 0; i < 8; i++) {
    const col = i % cols, row = Math.floor(i / cols);
    const cx = 500 + col * 1500 + rng.range(-260, 260);
    const cy = 700 + row * 1900 + rng.range(-320, 320);
    const starColor = rng.pick(STAR_COLORS);
    const system = {
      id: 'sys-' + i,
      name: SYSTEM_NAMES[i],
      x: cx, y: cy,
      starColor,
      starRadius: rng.range(46, 64),
      planets: [],
    };
    systems.push(system);

    // One survey planet per system, on an orbit around its star.
    const spec = PLANET_TYPES[i % PLANET_TYPES.length];
    const orbit = rng.range(300, 520);
    const angle = rng.range(0, Math.PI * 2);
    const planet = {
      id: 'planet-' + i,
      kind: 'planet',
      name: PLANET_NAMES[i],
      systemId: system.id,
      x: cx + Math.cos(angle) * orbit,
      y: cy + Math.sin(angle) * orbit,
      r: rng.range(34, 58),
      colors: spec.colors,
      ring: spec.ring,
      orbitRadius: orbit,
      orbitAngle: angle,
      orbitSpeed: rng.range(0.008, 0.02) * (rng.chance(0.5) ? 1 : -1),
      value: 20 + i * 3,
      resource: ['Helium-3', 'Rare earths', 'Water ice', 'Silicate ore', 'Methane lakes', 'Iron-nickel', 'Exotic crystals', 'Organic spores'][i],
      flavor: 'Survey complete. Composition logged.',
      charted: false,
    };
    system.planets.push(planet.id);
    sites.push(planet);

    // Three of the systems also hold an asteroid belt.
    if (i === 1 || i === 4 || i === 6) {
      const beltAngle = rng.range(0, Math.PI * 2);
      const beltRadius = rng.range(620, 780);
      for (let a = 0; a < 16; a++) {
        const aa = beltAngle + rng.range(-0.5, 0.5);
        const rr = beltRadius + rng.range(-70, 70);
        asteroids.push({
          x: cx + Math.cos(aa) * rr,
          y: cy + Math.sin(aa) * rr,
          r: rng.range(10, 26),
          angle: rng.range(0, Math.PI * 2),
          spin: rng.range(-0.3, 0.3),
          seed: rng.int(0, 9999),
        });
      }
    }
  }

  // Two derelict stations in the outer systems.
  const derelictSpots = [
    { system: 3, name: 'Derelict K-7', resource: 'Salvage cache', value: 55 },
    { system: 6, name: 'Derelict Voss', resource: 'Black-box archive', value: 60 },
  ];
  for (const d of derelictSpots) {
    const s = systems[d.system];
    sites.push({
      id: 'derelict-' + d.system,
      kind: 'derelict',
      name: d.name,
      systemId: s.id,
      x: s.x + rng.range(-420, 420),
      y: s.y + rng.range(-420, 420),
      r: 30,
      value: d.value,
      resource: d.resource,
      flavor: 'Hull breached, cargo intact. Recovered.',
      charted: false,
    });
  }

  // One anomaly drifting between systems.
  sites.push({
    id: 'anomaly-1',
    kind: 'anomaly',
    name: 'The Whisper Anomaly',
    systemId: systems[5].id,
    x: systems[5].x + 640,
    y: systems[5].y - 480,
    r: 34,
    value: 70,
    resource: 'Exotic matter',
    flavor: 'Readings defy the charts. Sample secured.',
    charted: false,
  });

  // The Ancient Beacon: hidden until eight sites are charted.
  const far = systems[7];
  const beacon = {
    id: 'beacon-1',
    kind: 'beacon',
    name: 'The Ancient Beacon',
    systemId: far.id,
    x: far.x + 560,
    y: far.y + 420,
    r: 36,
    value: 120,
    resource: 'First-light archive',
    flavor: 'A signal older than the Reach itself.',
    charted: false,
    hidden: true,
  };
  sites.push(beacon);

  // Home station sits beside the first system's star.
  const homeStation = {
    id: 'home',
    name: 'Holloway Station',
    x: systems[0].x - 260,
    y: systems[0].y + 180,
    r: 46,
  };

  // Two fuel caches out in the dark between systems.
  const fuelCaches = [
    { id: 'fuel-1', name: 'Fuel Cache Alpha', x: 2750, y: 900, r: 26 },
    { id: 'fuel-2', name: 'Fuel Cache Beta', x: 2900, y: 2950, r: 26 },
  ];

  return { systems, sites, asteroids, nebulae, homeStation, fuelCaches, beacon, bounds: { w: WORLD_WIDTH, h: WORLD_HEIGHT } };
}
