// World generation: biomes, the road loop, buildings, trees and pickups.
// All grown from one seed — no assets, no network, same vale every visit.
import { WORLD, LANDMARKS, ROAD_LOOP, FOOTPATHS } from './config.js';
import { makeRng, hash2, clamp, dist } from './random.js';

// --- Biomes ---------------------------------------------------------------
// Painted by region with wobbly hash-noise edges so borders feel grown,
// not ruled. Returns one of: water beach snow desert forest meadow rock.
export function biomeAt(x, y) {
  const wob = Math.sin(x / 390) * 95 + Math.sin(y / 310 + x / 760) * 75 + (hash2(Math.floor(x / 220), Math.floor(y / 220), 11) - 0.5) * 90;
  // The Brightwater sea on the east edge, and Mirror Lake in the middle.
  const coast = 4420 + Math.sin(y / 420) * 130 + wob * 0.4;
  if (x > coast) return 'water';
  const lake = ((x - 3020) / 560) ** 2 + ((y - 1720) / 380) ** 2;
  if (lake < 1) return 'water';
  if (x > coast - 90 || lake < 1.35) return 'beach';
  if (y + wob < 640) return 'snow';
  if (x + wob > 3250 && y - wob > 2250) return 'desert';
  if (x - wob < 1550 && y + wob < 1650) return 'forest';
  if (y + wob < 950 && x > 2100 && x < 3300) return 'rock';
  return 'meadow';
}
export const isWater = (x, y) => biomeAt(x, y) === 'water';

// --- Roads ----------------------------------------------------------------
function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1);
  return dist(px, py, ax + dx * t, ay + dy * t);
}
export function roadDistance(x, y) {
  let best = 1e9;
  for (let i = 0; i < ROAD_LOOP.length - 1; i++)
    best = Math.min(best, segDist(x, y, ...ROAD_LOOP[i], ...ROAD_LOOP[i + 1]));
  return best;
}
export function pathDistance(x, y) {
  let best = 1e9;
  for (const path of FOOTPATHS)
    for (let i = 0; i < path.length - 1; i++)
      best = Math.min(best, segDist(x, y, ...path[i], ...path[i + 1]));
  return best;
}
const nearLandmark = (x, y, r) => LANDMARKS.some((l) => dist(x, y, l.x, l.y) < r);

// --- Generation -----------------------------------------------------------
export function generateWorld(seed = 1) {
  const rng = makeRng(seed * 7919 + 13);
  const trees = [], rocks = [], flowers = [], tufts = [], lamps = [], cacti = [];

  for (let i = 0; i < 2600; i++) {
    const x = rng() * WORLD.w, y = rng() * WORLD.h;
    const b = biomeAt(x, y);
    if (b === 'water' || b === 'beach') continue;
    if (roadDistance(x, y) < 78 || pathDistance(x, y) < 44) continue;
    if (nearLandmark(x, y, 190)) continue;
    const density = { forest: 0.92, meadow: 0.30, snow: 0.42, rock: 0.10, desert: 0.02 }[b];
    if (rng() < density) trees.push({ x, y, s: 0.75 + rng() * 0.7, kind: b, hue: rng() });
    else if (b === 'desert' && rng() < 0.35) cacti.push({ x, y, s: 0.7 + rng() * 0.6 });
    else if (rng() < 0.30) rocks.push({ x, y, s: 0.6 + rng() * 1.1, rot: rng() * 6.28, snow: b === 'snow' });
  }
  for (let i = 0; i < 2200; i++) {
    const x = rng() * WORLD.w, y = rng() * WORLD.h;
    const b = biomeAt(x, y);
    if (b === 'water' || b === 'snow' || b === 'desert') continue;
    if (roadDistance(x, y) < 52) continue;
    if (rng() < 0.45) flowers.push({ x, y, c: ['#ffd166', '#ef7aa0', '#ffffff', '#b8a7ff'][Math.floor(rng() * 4)] });
    else tufts.push({ x, y, s: 0.7 + rng() * 0.8 });
  }
  // Lantern posts march along the great loop road.
  for (let i = 0; i < ROAD_LOOP.length - 1; i++) {
    const [ax, ay] = ROAD_LOOP[i], [bx, by] = ROAD_LOOP[i + 1];
    const len = dist(ax, ay, bx, by), steps = Math.floor(len / 340);
    for (let sIdx = 1; sIdx <= steps; sIdx++) {
      const t = sIdx / (steps + 1);
      const side = sIdx % 2 ? 1 : -1;
      const nx = -(by - ay) / len, ny = (bx - ax) / len;
      lamps.push({ x: ax + (bx - ax) * t + nx * 58 * side, y: ay + (by - ay) * t + ny * 58 * side });
    }
  }

  const houses = buildHouses(rng);
  const shards = placeShards(rng);
  const coins = placeCoins(rng);
  const slimeSpawns = placeSlimes(rng);
  return { trees, rocks, flowers, tufts, lamps, cacti, houses, shards, coins, slimeSpawns };
}

// Houses cluster around the town and harbor; the observatory and lighthouse
// are bespoke landmarks drawn by the renderer.
function buildHouses(rng) {
  const houses = [];
  const roofPalette = ['#b5523c', '#c96f4a', '#8a5a8e', '#4a7a8c', '#a8642f', '#7a8c4a'];
  const wallPalette = ['#f2e2c4', '#ecd9b8', '#f6ead2', '#e8d3ae'];
  const add = (x, y, w, h, label = '') => houses.push({
    x, y, w, h, label,
    roof: roofPalette[Math.floor(rng() * roofPalette.length)],
    wall: wallPalette[Math.floor(rng() * wallPalette.length)],
    chimney: rng() < 0.7, seed: rng(),
  });
  // Emberfall Town: a ring of cottages around the market square.
  const town = LANDMARKS[0];
  const townSpots = [
    [-300, -210], [-90, -270], [150, -250], [330, -150], [350, 90],
    [190, 260], [-60, 300], [-300, 210], [-370, -30], [455, -60],
  ];
  const townLabels = ['Bakery', 'Inn', 'Smithy', '', 'Cartwright', '', 'Herbalist', '', 'Mayor', 'Market'];
  townSpots.forEach(([dx, dy], i) =>
    add(town.x + dx, town.y + dy, 118 + rng() * 40, 92 + rng() * 30, townLabels[i]));
  // Gullhaven Harbor: warehouses and fisher cottages by the docks.
  const harbor = LANDMARKS[4];
  [[-320, -160], [-120, -230], [120, -210], [-260, 60], [-40, 190], [210, 60]]
    .forEach(([dx, dy], i) => add(harbor.x + dx, harbor.y + dy, 130 + rng() * 50, 96 + rng() * 30,
      ['Warehouse', '', 'Sail Loft', '', 'Fish Market', ''][i]));
  // A snow shed at the observatory, a keeper's cottage at the lighthouse.
  add(2480, 640, 110, 84, 'Shed');
  add(4080, 1020, 112, 88, "Keeper's Cottage");
  add(1010, 940, 104, 80, 'Ruins Camp');
  return houses;
}

// Ember shards: five for the quest near the ruins, plus bonus shards that
// reward wandering off the road.
function placeShards(rng) {
  const ruins = LANDMARKS[1];
  const shards = [];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.5;
    shards.push({ x: ruins.x + Math.cos(a) * (230 + rng() * 190),
                  y: ruins.y + Math.sin(a) * (210 + rng() * 170), taken: false, quest: true });
  }
  const bonus = [[2100, 1050], [3450, 1250], [1500, 3050], [3600, 3150], [620, 2650], [2900, 2350]];
  for (const [x, y] of bonus) shards.push({ x, y, taken: false, quest: false });
  return shards;
}

function placeCoins(rng) {
  const coins = [];
  // Coin trails reward following the road; rings reward exploring clearings.
  for (let i = 0; i < ROAD_LOOP.length - 1; i++) {
    const [ax, ay] = ROAD_LOOP[i], [bx, by] = ROAD_LOOP[i + 1];
    const len = dist(ax, ay, bx, by), n = Math.floor(len / 260);
    for (let sIdx = 1; sIdx <= n; sIdx++) {
      if (rng() < 0.45) continue;
      const t = sIdx / (n + 1);
      coins.push({ x: ax + (bx - ax) * t + (rng() - 0.5) * 60,
                   y: ay + (by - ay) * t + (rng() - 0.5) * 60, taken: false });
    }
  }
  for (const [cx, cy] of [[3020, 1320], [1900, 1900], [900, 3000], [3700, 1900]])
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      coins.push({ x: cx + Math.cos(a) * 90, y: cy + Math.sin(a) * 90, taken: false });
    }
  return coins;
}

function placeSlimes(rng) {
  const spawns = [];
  const dens = [[1500, 1250], [2300, 1500], [950, 1650], [3400, 2100], [2100, 2900], [1250, 850], [3750, 1150]];
  for (const [cx, cy] of dens)
    for (let i = 0; i < 3; i++)
      spawns.push({ x: cx + (rng() - 0.5) * 260, y: cy + (rng() - 0.5) * 260 });
  return spawns;
}

// Solid circles the player/cart/NPCs bump into (houses, big trees, pillars).
export function buildSolids(world) {
  const solids = [];
  for (const h of world.houses) solids.push({ x: h.x, y: h.y + 6, r: Math.max(h.w, h.h) * 0.42 });
  for (const t of world.trees) if (t.s > 1.05) solids.push({ x: t.x, y: t.y, r: 17 });
  const ruins = LANDMARKS[1];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    solids.push({ x: ruins.x + Math.cos(a) * 150, y: ruins.y + Math.sin(a) * 130, r: 26 });
  }
  solids.push({ x: LANDMARKS[3].x, y: LANDMARKS[3].y, r: 58 });   // lighthouse
  solids.push({ x: LANDMARKS[2].x, y: LANDMARKS[2].y, r: 92 });   // observatory dome
  return solids;
}
