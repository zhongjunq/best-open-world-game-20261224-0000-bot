// Rendering: the whole vale is drawn with canvas shapes — no image assets.
// Ground tiles, roads, water, buildings, trees and characters are painted
// fresh each frame, culled to the camera view.
import { WORLD, TILE, LANDMARKS, ROAD_LOOP, FOOTPATHS } from './config.js';
import { biomeAt, roadDistance } from './world.js';
import { hash2, clamp, lerp } from './random.js';

const GROUND = {
  meadow: ['#7ab758', '#75b253', '#80bc5e', '#72ae50'],
  forest: ['#4f7e47', '#4a7942', '#54844c', '#47753f'],
  snow:   ['#eef3f8', '#e6eef6', '#f4f8fc', '#dde8f2'],
  desert: ['#e8c98a', '#e2bf7c', '#eed096', '#dbb671'],
  beach:  ['#eed9a4', '#e8d096', '#f2e0ae', '#e2c88c'],
  rock:   ['#9a958c', '#918b82', '#a39d94', '#87817a'],
  water:  ['#3d8fc4', '#3785ba', '#4398cc', '#337cb0'],
};

export function darknessAt(dayT) {
  // dayT: 0 dawn, 0.25 noon, 0.5 dusk, 0.75 midnight.
  const sun = Math.sin(dayT * Math.PI * 2); // 1 at noon-ish
  return clamp((0.35 - sun) * 0.9, 0, 0.62);
}

export function drawWorld(ctx, G, vw, vh) {
  const cam = G.cam;
  drawGround(ctx, G, vw, vh);
  drawRoads(ctx, cam);
  drawPickups(ctx, G, vw, vh);
  // Everything with height sorts by y so characters pass behind trees.
  const drawables = collectDrawables(G, vw, vh);
  drawables.sort((a, b) => a.y - b.y);
  for (const d of drawables) d.draw(ctx, G);
  drawParticles(ctx, G);
  drawWeather(ctx, G, vw, vh);
  drawNight(ctx, G, vw, vh);
  drawFloaters(ctx, G);
}

const inView = (G, x, y, m, vw, vh) =>
  x > G.cam.x - m && x < G.cam.x + vw + m && y > G.cam.y - m && y < G.cam.y + vh + m;

function drawGround(ctx, G, vw, vh) {
  const x0 = Math.floor(G.cam.x / TILE), y0 = Math.floor(G.cam.y / TILE);
  const x1 = Math.ceil((G.cam.x + vw) / TILE), y1 = Math.ceil((G.cam.y + vh) / TILE);
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      const wx = tx * TILE, wy = ty * TILE;
      const b = biomeAt(wx + 32, wy + 32);
      const palette = GROUND[b];
      ctx.fillStyle = palette[Math.floor(hash2(tx, ty, 3) * 4)];
      ctx.fillRect(wx - G.cam.x, wy - G.cam.y, TILE + 1, TILE + 1);
      // Speckle detail: grass blades, snow sparkle, sand ripples, wavelets.
      const h = hash2(tx, ty, 9);
      if (h < 0.55) {
        ctx.fillStyle = b === 'water' ? 'rgba(255,255,255,0.35)'
          : b === 'snow' ? 'rgba(255,255,255,0.8)'
          : 'rgba(0,0,0,0.10)';
        const sx = wx - G.cam.x + h * 90 % 52, sy = wy - G.cam.y + (h * 173 % 52);
        if (b === 'water') {
          const bob = Math.sin(G.time * 1.6 + tx * 1.3 + ty * 2.1) * 3;
          ctx.fillRect(sx, sy + bob, 16, 2.5);
        } else ctx.fillRect(sx, sy, 3, 3);
      }
    }
  }
  // Flowers and grass tufts (cheap, culled).
  for (const f of G.world.flowers) {
    if (!inView(G, f.x, f.y, 20, vw, vh)) continue;
    ctx.fillStyle = f.c;
    const x = f.x - G.cam.x, y = f.y - G.cam.y;
    ctx.beginPath(); ctx.arc(x, y, 3.2, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff6c9'; ctx.beginPath(); ctx.arc(x, y, 1.4, 0, 7); ctx.fill();
  }
  ctx.strokeStyle = 'rgba(46,94,40,0.55)'; ctx.lineWidth = 2;
  ctx.beginPath();
  for (const t of G.world.tufts) {
    if (!inView(G, t.x, t.y, 20, vw, vh)) continue;
    const x = t.x - G.cam.x, y = t.y - G.cam.y, s = t.s;
    ctx.moveTo(x, y); ctx.lineTo(x - 4 * s, y - 9 * s);
    ctx.moveTo(x + 3, y); ctx.lineTo(x + 3, y - 11 * s);
    ctx.moveTo(x + 6, y); ctx.lineTo(x + 10 * s, y - 8 * s);
  }
  ctx.stroke();
}

function strokePath(ctx, cam, points, width, color, dash = null) {
  ctx.strokeStyle = color; ctx.lineWidth = width;
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.setLineDash(dash || []);
  ctx.beginPath();
  points.forEach(([x, y], i) =>
    i === 0 ? ctx.moveTo(x - cam.x, y - cam.y) : ctx.lineTo(x - cam.x, y - cam.y));
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawRoads(ctx, cam) {
  for (const path of FOOTPATHS) {
    strokePath(ctx, cam, path, 30, 'rgba(196,164,110,0.75)');
    strokePath(ctx, cam, path, 20, 'rgba(214,182,128,0.8)');
  }
  strokePath(ctx, cam, ROAD_LOOP, 92, '#b08d57');          // road bed edge
  strokePath(ctx, cam, ROAD_LOOP, 78, '#cda96e');          // packed earth
  strokePath(ctx, cam, ROAD_LOOP, 62, '#dcbc82');          // worn centre
  strokePath(ctx, cam, ROAD_LOOP, 5, 'rgba(255,244,214,0.85)', [26, 30]); // centre dashes
}

function drawPickups(ctx, G, vw, vh) {
  for (const c of G.world.coins) {
    if (c.taken || !inView(G, c.x, c.y, 30, vw, vh)) continue;
    const x = c.x - G.cam.x, y = c.y - G.cam.y + Math.sin(G.time * 3 + c.x) * 2;
    const squash = Math.abs(Math.cos(G.time * 3.4 + c.x * 0.05));
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath(); ctx.ellipse(x, c.y - G.cam.y + 9, 8, 3, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#ffcf5c';
    ctx.beginPath(); ctx.ellipse(x, y, 4 + squash * 5, 9, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = '#c99327'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#fff3c4';
    ctx.beginPath(); ctx.ellipse(x - 2, y - 3, 2, 3.4, 0, 0, 7); ctx.fill();
  }
  for (const s of G.world.shards) {
    if (s.taken || !inView(G, s.x, s.y, 60, vw, vh)) continue;
    const x = s.x - G.cam.x, y = s.y - G.cam.y + Math.sin(G.time * 2.2 + s.x) * 4;
    const glow = ctx.createRadialGradient(x, y, 2, x, y, 42);
    glow.addColorStop(0, 'rgba(255,150,60,0.55)'); glow.addColorStop(1, 'rgba(255,150,60,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(x, y, 42, 0, 7); ctx.fill();
    ctx.fillStyle = '#ff8a3d';
    ctx.beginPath();
    ctx.moveTo(x, y - 17); ctx.lineTo(x + 9, y - 2); ctx.lineTo(x + 4, y + 14);
    ctx.lineTo(x - 4, y + 14); ctx.lineTo(x - 9, y - 2); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffd9a0';
    ctx.beginPath(); ctx.moveTo(x, y - 17); ctx.lineTo(x + 4, y); ctx.lineTo(x - 3, y); ctx.closePath(); ctx.fill();
  }
}

function collectDrawables(G, vw, vh) {
  const list = [];
  const push = (x, y, draw) => { if (inView(G, x, y, 260, vw, vh)) list.push({ y, draw }); };
  for (const t of G.world.trees) push(t.x, t.y, (c) => drawTree(c, G, t));
  for (const r of G.world.rocks) push(r.x, r.y, (c) => drawRock(c, G, r));
  for (const cactus of G.world.cacti) push(cactus.x, cactus.y, (c) => drawCactus(c, G, cactus));
  for (const lamp of G.world.lamps) push(lamp.x, lamp.y, (c) => drawLamp(c, G, lamp));
  for (const h of G.world.houses) push(h.x, h.y + h.h / 2, (c) => drawHouse(c, G, h));
  for (const lm of LANDMARKS) push(lm.x, lm.y + 40, (c) => drawLandmark(c, G, lm));
  for (const npc of G.npcs) push(npc.x, npc.y, (c) => drawPerson(c, G, npc, npc.color, false));
  for (const s of G.slimes) if (s.hp > 0) push(s.x, s.y, (c) => drawSlime(c, G, s));
  push(G.cart.x, G.cart.y, (c) => drawCart(c, G));
  if (!G.cart.occupied) push(G.player.x, G.player.y, (c) => drawPlayer(c, G));
  return list;
}

function shadow(ctx, x, y, rx, ry) {
  ctx.fillStyle = 'rgba(20,30,20,0.25)';
  ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, 7); ctx.fill();
}

function drawTree(ctx, G, t) {
  const x = t.x - G.cam.x, y = t.y - G.cam.y, s = t.s;
  shadow(ctx, x + 6, y + 4, 26 * s, 9 * s);
  ctx.fillStyle = '#6d4a2f';
  ctx.fillRect(x - 4 * s, y - 16 * s, 8 * s, 18 * s);
  if (t.kind === 'forest' || t.kind === 'snow') {
    // Pine: stacked triangles, snow dusting on the snowline.
    const greens = t.kind === 'snow' ? ['#3d6b57', '#45755f', '#4e8168'] : ['#2f6636', '#37753e', '#40854a'];
    for (let i = 0; i < 3; i++) {
      const w = (44 - i * 10) * s, top = y - (78 - i * 22) * s, bot = y - (30 - i * 16) * s;
      ctx.fillStyle = greens[i];
      ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x + w / 2, bot); ctx.lineTo(x - w / 2, bot);
      ctx.closePath(); ctx.fill();
      if (t.kind === 'snow') {
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x + w * 0.22, top + (bot - top) * 0.45);
        ctx.lineTo(x - w * 0.22, top + (bot - top) * 0.45); ctx.closePath(); ctx.fill();
      }
    }
  } else {
    // Round meadow canopy with a warm autumn tint on some trees.
    const base = t.hue < 0.22 ? '#d98a3d' : t.hue < 0.4 ? '#c9a83d' : '#4e9440';
    const lite = t.hue < 0.22 ? '#eda855' : t.hue < 0.4 ? '#dfc055' : '#63b051';
    ctx.fillStyle = base;
    for (const [dx, dy, r] of [[0, -46, 30], [-22, -32, 22], [22, -32, 22], [0, -26, 24]]) {
      ctx.beginPath(); ctx.arc(x + dx * s, y + dy * s, r * s, 0, 7); ctx.fill();
    }
    ctx.fillStyle = lite;
    ctx.beginPath(); ctx.arc(x - 9 * s, y - 52 * s, 17 * s, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,90,90,0.9)';
    if (t.hue >= 0.4) for (let i = 0; i < 5; i++) {
      const a = hash2(Math.floor(t.x) + i, Math.floor(t.y), 5) * 6.28;
      ctx.beginPath(); ctx.arc(x + Math.cos(a) * 22 * s, y - 38 * s + Math.sin(a) * 16 * s, 3, 0, 7); ctx.fill();
    }
  }
}

function drawRock(ctx, G, r) {
  const x = r.x - G.cam.x, y = r.y - G.cam.y, s = r.s;
  shadow(ctx, x + 4, y + 3, 20 * s, 7 * s);
  ctx.fillStyle = '#8d8a84';
  ctx.beginPath();
  ctx.moveTo(x - 18 * s, y); ctx.lineTo(x - 10 * s, y - 16 * s); ctx.lineTo(x + 6 * s, y - 20 * s);
  ctx.lineTo(x + 18 * s, y - 6 * s); ctx.lineTo(x + 14 * s, y); ctx.closePath(); ctx.fill();
  ctx.fillStyle = r.snow ? '#ffffff' : '#a8a49c';
  ctx.beginPath();
  ctx.moveTo(x - 10 * s, y - 16 * s); ctx.lineTo(x + 6 * s, y - 20 * s); ctx.lineTo(x + 10 * s, y - 10 * s);
  ctx.lineTo(x - 4 * s, y - 9 * s); ctx.closePath(); ctx.fill();
}

function drawCactus(ctx, G, c) {
  const x = c.x - G.cam.x, y = c.y - G.cam.y, s = c.s;
  shadow(ctx, x + 4, y + 2, 14 * s, 5 * s);
  ctx.fillStyle = '#4e8c5a';
  ctx.beginPath(); ctx.roundRect(x - 7 * s, y - 44 * s, 14 * s, 46 * s, 7 * s); ctx.fill();
  ctx.beginPath(); ctx.roundRect(x - 20 * s, y - 32 * s, 9 * s, 20 * s, 4 * s); ctx.fill();
  ctx.beginPath(); ctx.roundRect(x + 12 * s, y - 38 * s, 9 * s, 24 * s, 4 * s); ctx.fill();
  ctx.fillStyle = '#ef7aa0';
  ctx.beginPath(); ctx.arc(x, y - 47 * s, 4.5 * s, 0, 7); ctx.fill();
}

function drawLamp(ctx, G, lamp) {
  const x = lamp.x - G.cam.x, y = lamp.y - G.cam.y;
  ctx.fillStyle = '#4a3a28'; ctx.fillRect(x - 2.5, y - 40, 5, 42);
  ctx.fillStyle = '#2e2a24'; ctx.fillRect(x - 8, y - 52, 16, 14);
  ctx.fillStyle = darknessAt(G.dayT) > 0.08 ? '#ffd97a' : '#cfe4ee';
  ctx.fillRect(x - 5, y - 49, 10, 8);
}

function drawHouse(ctx, G, h) {
  const x = h.x - G.cam.x, y = h.y - G.cam.y;
  const w = h.w, hh = h.h;
  shadow(ctx, x + 10, y + hh / 2 + 8, w * 0.58, 16);
  ctx.fillStyle = h.wall;
  ctx.fillRect(x - w / 2, y - hh / 2 + 18, w, hh - 18);
  ctx.fillStyle = 'rgba(0,0,0,0.08)';
  ctx.fillRect(x - w / 2, y + hh / 2 - 14, w, 14);
  // Timber beams.
  ctx.strokeStyle = 'rgba(110,76,44,0.65)'; ctx.lineWidth = 4;
  ctx.strokeRect(x - w / 2 + 2, y - hh / 2 + 20, w - 4, hh - 22);
  ctx.beginPath(); ctx.moveTo(x, y - hh / 2 + 20); ctx.lineTo(x, y + hh / 2 - 2); ctx.stroke();
  // Roof: big warm trapezoid with ridge and shingle lines.
  ctx.fillStyle = h.roof;
  ctx.beginPath();
  ctx.moveTo(x - w / 2 - 16, y - hh / 2 + 26);
  ctx.lineTo(x - w * 0.30, y - hh / 2 - 34);
  ctx.lineTo(x + w * 0.30, y - hh / 2 - 34);
  ctx.lineTo(x + w / 2 + 16, y - hh / 2 + 26);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.18)'; ctx.lineWidth = 2;
  for (let i = 1; i <= 3; i++) {
    const t = i / 4;
    ctx.beginPath();
    ctx.moveTo(lerp(x - w / 2 - 16, x - w * 0.30, t), lerp(y - hh / 2 + 26, y - hh / 2 - 34, t));
    ctx.lineTo(lerp(x + w / 2 + 16, x + w * 0.30, t), lerp(y - hh / 2 + 26, y - hh / 2 - 34, t));
    ctx.stroke();
  }
  if (h.chimney) {
    ctx.fillStyle = '#9a6a58'; ctx.fillRect(x + w * 0.22, y - hh / 2 - 52, 16, 30);
    // Woodsmoke puffs drifting up.
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    for (let i = 0; i < 3; i++) {
      const ph = (G.time * 0.35 + h.seed + i / 3) % 1;
      ctx.beginPath();
      ctx.arc(x + w * 0.22 + 8 + ph * 22, y - hh / 2 - 56 - ph * 42, 5 + ph * 9, 0, 7);
      ctx.fill();
    }
  }
  // Door + windows (lit warm after dark).
  ctx.fillStyle = '#6d4a2f';
  ctx.beginPath(); ctx.roundRect(x - 13, y + hh / 2 - 46, 26, 46, [12, 12, 0, 0]); ctx.fill();
  ctx.fillStyle = '#ffcf5c'; ctx.beginPath(); ctx.arc(x + 7, y + hh / 2 - 22, 3, 0, 7); ctx.fill();
  const lit = darknessAt(G.dayT) > 0.10;
  for (const dx of [-w * 0.32, w * 0.32]) {
    ctx.fillStyle = lit ? '#ffd97a' : '#bfe0ea';
    ctx.fillRect(x + dx - 11, y - 6, 22, 24);
    ctx.strokeStyle = '#6d4a2f'; ctx.lineWidth = 3; ctx.strokeRect(x + dx - 11, y - 6, 22, 24);
    ctx.beginPath(); ctx.moveTo(x + dx, y - 6); ctx.lineTo(x + dx, y + 18); ctx.stroke();
  }
  if (h.label) {
    ctx.font = '600 15px Georgia, serif'; ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(28,36,48,0.75)';
    const tw = ctx.measureText(h.label).width + 16;
    ctx.beginPath(); ctx.roundRect(x - tw / 2, y - hh / 2 - 66, tw, 22, 8); ctx.fill();
    ctx.fillStyle = '#f4e3bb'; ctx.fillText(h.label, x, y - hh / 2 - 50);
  }
}

// Bespoke landmark set-pieces.
function drawLandmark(ctx, G, lm) {
  const x = lm.x - G.cam.x, y = lm.y - G.cam.y;
  if (lm.id === 'town') drawTownSquare(ctx, G, x, y);
  else if (lm.id === 'ruins') drawRuins(ctx, G, x, y);
  else if (lm.id === 'observatory') drawObservatory(ctx, G, x, y);
  else if (lm.id === 'lighthouse') drawLighthouse(ctx, G, x, y);
  else if (lm.id === 'harbor') drawHarbor(ctx, G, x, y);
  // Floating name plate so landmarks read in screenshots.
  ctx.font = '700 21px Georgia, serif'; ctx.textAlign = 'center';
  const label = `${lm.icon} ${lm.name}`;
  const tw = ctx.measureText(label).width + 28;
  const ly = y - (lm.id === 'lighthouse' ? 300 : lm.id === 'observatory' ? 205 : 175);
  ctx.fillStyle = 'rgba(24,30,42,0.78)';
  ctx.beginPath(); ctx.roundRect(x - tw / 2, ly - 24, tw, 34, 12); ctx.fill();
  ctx.strokeStyle = lm.color; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#fff6e0'; ctx.fillText(label, x, ly);
}

function drawTownSquare(ctx, G, x, y) {
  // Cobble plaza, fountain, market stalls with striped awnings, bell post.
  ctx.fillStyle = '#c9b18c';
  ctx.beginPath(); ctx.ellipse(x, y + 30, 230, 150, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(120,96,60,0.5)'; ctx.lineWidth = 3;
  for (const r of [70, 130, 190]) { ctx.beginPath(); ctx.ellipse(x, y + 30, r, r * 0.65, 0, 0, 7); ctx.stroke(); }
  shadow(ctx, x, y + 52, 74, 18);
  ctx.fillStyle = '#8d9aa8'; ctx.beginPath(); ctx.ellipse(x, y + 30, 72, 44, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#4fa8d8'; ctx.beginPath(); ctx.ellipse(x, y + 26, 60, 35, 0, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  for (let i = 0; i < 7; i++) {
    const a = G.time * 1.4 + i * 0.9;
    ctx.beginPath(); ctx.arc(x + Math.cos(a) * 34, y + 24 + Math.sin(a) * 18, 3, 0, 7); ctx.fill();
  }
  ctx.fillStyle = '#7a8896'; ctx.fillRect(x - 7, y - 34, 14, 58);
  ctx.fillStyle = '#ff8a3d'; ctx.beginPath(); ctx.arc(x, y - 44, 12, 0, 7); ctx.fill();
  ctx.fillStyle = '#ffd9a0'; ctx.beginPath(); ctx.arc(x - 3, y - 48, 5, 0, 7); ctx.fill();
  const stalls = [[-190, -40, '#c94a4a'], [185, -55, '#4a7ac9'], [-175, 120, '#4a9a6a'], [195, 110, '#c9862f']];
  for (const [dx, dy, c] of stalls) {
    shadow(ctx, x + dx, y + dy + 34, 62, 12);
    ctx.fillStyle = '#8a6238'; ctx.fillRect(x + dx - 52, y + dy, 104, 34);
    ctx.fillStyle = '#a87a48'; ctx.fillRect(x + dx - 52, y + dy, 104, 9);
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = i % 2 ? '#f6ead2' : c;
      ctx.beginPath();
      ctx.moveTo(x + dx - 62 + i * 21, y + dy - 6);
      ctx.lineTo(x + dx - 52 + i * 21, y + dy - 40);
      ctx.lineTo(x + dx - 31 + i * 21, y + dy - 40);
      ctx.lineTo(x + dx - 41 + i * 21, y + dy - 6);
      ctx.closePath(); ctx.fill();
    }
    // Goods: fruit piles.
    for (let i = 0; i < 8; i++) {
      ctx.fillStyle = ['#e85d5d', '#ffb347', '#9fd48a'][i % 3];
      ctx.beginPath(); ctx.arc(x + dx - 40 + i * 11, y + dy - 4 + (i % 2) * 5, 6, 0, 7); ctx.fill();
    }
  }
  // Bell post — the final quest rings this.
  ctx.fillStyle = '#5d4226'; ctx.fillRect(x + 96, y - 118, 10, 118);
  ctx.fillRect(x + 62, y - 128, 78, 10);
  ctx.fillStyle = '#e8b83d';
  ctx.beginPath(); ctx.moveTo(x + 86, y - 118); ctx.lineTo(x + 116, y - 118);
  ctx.lineTo(x + 122, y - 88); ctx.lineTo(x + 80, y - 88); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#c99327'; ctx.beginPath(); ctx.arc(x + 101, y - 84, 6, 0, 7); ctx.fill();
  // Bunting between poles.
  ctx.strokeStyle = 'rgba(60,50,40,0.6)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(x - 230, y - 120); ctx.quadraticCurveTo(x, y - 60, x + 230, y - 120); ctx.stroke();
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    const bx = lerp(x - 230, x + 230, t), by = lerp(y - 120, y - 120, t) + Math.sin(t * Math.PI) * 30;
    ctx.fillStyle = ['#e85d5d', '#ffb347', '#7ad48a', '#7ab8e8'][i % 4];
    ctx.beginPath(); ctx.moveTo(bx - 9, by); ctx.lineTo(bx + 9, by); ctx.lineTo(bx, by + 20); ctx.closePath(); ctx.fill();
  }
}

function drawRuins(ctx, G, x, y) {
  ctx.fillStyle = 'rgba(120,130,110,0.55)';
  ctx.beginPath(); ctx.ellipse(x, y + 10, 215, 165, 0, 0, 7); ctx.fill();
  // Glowing rune circle.
  const pulse = 0.55 + Math.sin(G.time * 2.4) * 0.25;
  ctx.strokeStyle = `rgba(255,150,60,${pulse})`; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.ellipse(x, y + 10, 120, 92, 0, 0, 7); ctx.stroke();
  ctx.strokeStyle = `rgba(255,210,130,${pulse * 0.8})`; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.ellipse(x, y + 10, 92, 70, 0, 0, 7); ctx.stroke();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + G.time * 0.08;
    ctx.fillStyle = `rgba(255,170,80,${pulse})`;
    ctx.save();
    ctx.translate(x + Math.cos(a) * 120, y + 10 + Math.sin(a) * 92);
    ctx.rotate(a + Math.PI / 2);
    ctx.fillRect(-3, -9, 6, 18);
    ctx.restore();
  }
  // Broken pillars, mossy.
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const px = x + Math.cos(a) * 150, py = y + Math.sin(a) * 130;
    const broken = i % 3 === 1;
    const hgt = broken ? 46 : 104;
    shadow(ctx, px + 6, py + 6, 30, 9);
    ctx.fillStyle = '#a9b09c'; ctx.fillRect(px - 17, py - hgt, 34, hgt);
    ctx.fillStyle = '#98a18c'; ctx.fillRect(px - 17, py - hgt, 10, hgt);
    ctx.fillStyle = '#6f9a52';
    ctx.beginPath(); ctx.ellipse(px - 6, py - hgt + 12, 13, 8, 0.4, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.ellipse(px + 10, py - 16, 10, 14, 0, 0, 7); ctx.fill();
    if (!broken) { ctx.fillStyle = '#b8bfa9'; ctx.fillRect(px - 22, py - hgt - 12, 44, 14); }
  }
  // Central altar with a floating ember.
  ctx.fillStyle = '#8d9682'; ctx.fillRect(x - 34, y - 16, 68, 34);
  ctx.fillStyle = '#a9b09c'; ctx.fillRect(x - 42, y - 26, 84, 14);
  const fy = y - 52 + Math.sin(G.time * 2) * 5;
  const glow = ctx.createRadialGradient(x, fy, 2, x, fy, 46);
  glow.addColorStop(0, 'rgba(255,170,70,0.8)'); glow.addColorStop(1, 'rgba(255,170,70,0)');
  ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(x, fy, 46, 0, 7); ctx.fill();
  ctx.fillStyle = '#ffb347'; ctx.beginPath(); ctx.arc(x, fy, 11, 0, 7); ctx.fill();
  ctx.fillStyle = '#fff0c9'; ctx.beginPath(); ctx.arc(x - 3, fy - 3, 5, 0, 7); ctx.fill();
}

function drawObservatory(ctx, G, x, y) {
  shadow(ctx, x + 14, y + 66, 130, 26);
  ctx.fillStyle = '#cfd6e2'; ctx.fillRect(x - 105, y - 40, 210, 104);
  ctx.fillStyle = '#b9c2d4'; ctx.fillRect(x - 105, y + 38, 210, 26);
  ctx.strokeStyle = 'rgba(90,104,130,0.6)'; ctx.lineWidth = 3;
  ctx.strokeRect(x - 105, y - 40, 210, 104);
  // Dome with open slit and brass telescope.
  ctx.fillStyle = '#7a8ab0';
  ctx.beginPath(); ctx.arc(x, y - 40, 96, Math.PI, 0); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#8fa0c4';
  ctx.beginPath(); ctx.arc(x - 26, y - 62, 62, Math.PI, 0); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#2c3550';
  ctx.beginPath(); ctx.moveTo(x + 6, y - 136); ctx.lineTo(x + 44, y - 128);
  ctx.lineTo(x + 40, y - 40); ctx.lineTo(x + 4, y - 40); ctx.closePath(); ctx.fill();
  ctx.save();
  ctx.translate(x + 24, y - 78); ctx.rotate(-0.62);
  ctx.fillStyle = '#c99327'; ctx.fillRect(-12, -13, 118, 26);
  ctx.fillStyle = '#e8b83d'; ctx.fillRect(88, -17, 24, 34);
  ctx.fillStyle = '#8a6238'; ctx.fillRect(-30, -8, 20, 16);
  ctx.restore();
  ctx.fillStyle = '#ffd97a';
  ctx.beginPath(); ctx.arc(x, y - 146, 8, 0, 7); ctx.fill();
  // Windows + door + star chart board.
  const lit = darknessAt(G.dayT) > 0.1;
  for (const dx of [-66, 66]) {
    ctx.fillStyle = lit ? '#ffd97a' : '#bfe0ea';
    ctx.beginPath(); ctx.arc(x + dx, y + 4, 17, 0, 7); ctx.fill();
    ctx.strokeStyle = '#5d6a86'; ctx.lineWidth = 4; ctx.stroke();
  }
  ctx.fillStyle = '#4a3a5e';
  ctx.beginPath(); ctx.roundRect(x - 17, y + 2, 34, 62, [16, 16, 0, 0]); ctx.fill();
  ctx.fillStyle = '#2c3550'; ctx.fillRect(x + 118, y - 6, 62, 48);
  ctx.fillStyle = '#fff6e0';
  for (let i = 0; i < 9; i++) {
    const sx = x + 126 + hash2(i, 4, 2) * 46, sy = y + 2 + hash2(i, 8, 2) * 34;
    ctx.beginPath(); ctx.arc(sx, sy, 2.2, 0, 7); ctx.fill();
  }
}

function drawLighthouse(ctx, G, x, y) {
  // Rocky point, striped tower, rotating lamp beam.
  ctx.fillStyle = '#8d8a84';
  ctx.beginPath(); ctx.ellipse(x, y + 44, 150, 62, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#a19d96';
  ctx.beginPath(); ctx.ellipse(x - 30, y + 30, 100, 44, 0, 0, 7); ctx.fill();
  shadow(ctx, x + 16, y + 52, 64, 16);
  for (let i = 0; i < 5; i++) {
    const wBot = 92 - i * 9, wTop = 92 - (i + 1) * 9;
    const yBot = y + 44 - i * 52, yTop = yBot - 52;
    ctx.fillStyle = i % 2 ? '#f2ead8' : '#d84a3d';
    ctx.beginPath();
    ctx.moveTo(x - wBot / 2, yBot); ctx.lineTo(x - wTop / 2, yTop);
    ctx.lineTo(x + wTop / 2, yTop); ctx.lineTo(x + wBot / 2, yBot);
    ctx.closePath(); ctx.fill();
  }
  const lampY = y - 44 - 5 * 52 + 44; // top of tower
  ctx.fillStyle = '#2e2a24'; ctx.fillRect(x - 40, lampY - 14, 80, 12);
  const lit = G.lighthouseLit || darknessAt(G.dayT) > 0.12;
  ctx.fillStyle = lit ? '#ffe28a' : '#cfe4ee';
  ctx.fillRect(x - 26, lampY - 52, 52, 40);
  ctx.strokeStyle = '#2e2a24'; ctx.lineWidth = 4; ctx.strokeRect(x - 26, lampY - 52, 52, 40);
  ctx.fillStyle = '#2e2a24';
  ctx.beginPath(); ctx.moveTo(x - 36, lampY - 52); ctx.lineTo(x, lampY - 92);
  ctx.lineTo(x + 36, lampY - 52); ctx.closePath(); ctx.fill();
  if (lit) {
    const a = G.time * 0.55;
    for (const dir of [a, a + Math.PI]) {
      const grad = ctx.createRadialGradient(x, lampY - 32, 10, x, lampY - 32, 560);
      grad.addColorStop(0, 'rgba(255,226,138,0.34)'); grad.addColorStop(1, 'rgba(255,226,138,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(x, lampY - 32);
      ctx.arc(x, lampY - 32, 560, dir - 0.13, dir + 0.13);
      ctx.closePath(); ctx.fill();
    }
    const glow = ctx.createRadialGradient(x, lampY - 32, 2, x, lampY - 32, 90);
    glow.addColorStop(0, 'rgba(255,226,138,0.75)'); glow.addColorStop(1, 'rgba(255,226,138,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(x, lampY - 32, 90, 0, 7); ctx.fill();
  }
  ctx.fillStyle = '#4a3220';
  ctx.beginPath(); ctx.roundRect(x - 14, y + 2, 28, 44, [13, 13, 0, 0]); ctx.fill();
}

function drawHarbor(ctx, G, x, y) {
  // Stone quay, wooden docks into the water, boats, crates, barrels, crane.
  ctx.fillStyle = '#b8ab90';
  ctx.beginPath(); ctx.ellipse(x + 60, y + 40, 270, 150, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(110,96,70,0.5)'; ctx.lineWidth = 3;
  for (const r of [90, 160, 230]) { ctx.beginPath(); ctx.ellipse(x + 60, y + 40, r, r * 0.55, 0, 0, 7); ctx.stroke(); }
  for (const [dx, dy, len] of [[250, -60, 240], [280, 90, 260], [180, 190, 200]]) {
    ctx.fillStyle = '#8a6238';
    ctx.fillRect(x + dx, y + dy - 20, len, 40);
    ctx.strokeStyle = 'rgba(70,48,26,0.7)'; ctx.lineWidth = 2;
    for (let i = 0; i < len / 28; i++) {
      ctx.beginPath(); ctx.moveTo(x + dx + i * 28, y + dy - 20); ctx.lineTo(x + dx + i * 28, y + dy + 20); ctx.stroke();
    }
    ctx.fillStyle = '#6d4a2f';
    for (const px of [10, len - 18]) {
      ctx.beginPath(); ctx.arc(x + dx + px, y + dy - 26, 7, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.arc(x + dx + px, y + dy + 26, 7, 0, 7); ctx.fill();
    }
  }
  const boats = [[430, -110, '#c94a4a'], [470, 40, '#4a7ac9'], [330, 250, '#4a9a6a']];
  for (const [dx, dy, c] of boats) {
    const bob = Math.sin(G.time * 1.5 + dx) * 4;
    const bx = x + dx, by = y + dy + bob;
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath(); ctx.ellipse(bx, by + 26, 74, 14, 0, 0, 7); ctx.fill();
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.moveTo(bx - 72, by); ctx.lineTo(bx + 72, by); ctx.lineTo(bx + 48, by + 30);
    ctx.lineTo(bx - 48, by + 30); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#f2e2c4'; ctx.fillRect(bx - 72, by - 8, 144, 10);
    ctx.fillStyle = '#6d4a2f'; ctx.fillRect(bx - 3, by - 96, 6, 92);
    ctx.fillStyle = '#fff8ea';
    ctx.beginPath(); ctx.moveTo(bx + 5, by - 94); ctx.lineTo(bx + 5, by - 16);
    ctx.lineTo(bx + 56, by - 16); ctx.closePath(); ctx.fill();
    ctx.fillStyle = c;
    ctx.beginPath(); ctx.moveTo(bx + 5, by - 94); ctx.lineTo(bx + 30, by - 86); ctx.lineTo(bx + 5, by - 78);
    ctx.closePath(); ctx.fill();
  }
  // Crates, barrels, rope coils, gulls.
  for (const [dx, dy] of [[-120, 90], [-84, 118], [-104, 52], [90, 130], [130, 104]]) {
    ctx.fillStyle = '#b08148'; ctx.fillRect(x + dx - 22, y + dy - 22, 44, 44);
    ctx.strokeStyle = '#7a5a30'; ctx.lineWidth = 3; ctx.strokeRect(x + dx - 22, y + dy - 22, 44, 44);
    ctx.beginPath(); ctx.moveTo(x + dx - 22, y + dy - 22); ctx.lineTo(x + dx + 22, y + dy + 22); ctx.stroke();
  }
  for (const [dx, dy] of [[40, -70], [76, -44], [-160, -20]]) {
    ctx.fillStyle = '#8a6238';
    ctx.beginPath(); ctx.ellipse(x + dx, y + dy, 19, 24, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = '#5d4226'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(x + dx, y + dy - 8, 19, 7, 0, 0, 7); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(x + dx, y + dy + 9, 19, 7, 0, 0, 7); ctx.stroke();
  }
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  for (let i = 0; i < 5; i++) {
    const gx = x + 180 + Math.cos(G.time * 0.4 + i * 1.7) * (120 + i * 26);
    const gy = y - 150 + Math.sin(G.time * 0.4 + i * 1.7) * 42 + Math.sin(G.time * 6 + i) * 3;
    const flap = Math.sin(G.time * 9 + i * 2) * 7;
    ctx.beginPath();
    ctx.moveTo(gx - 14, gy + flap); ctx.quadraticCurveTo(gx - 4, gy - 6, gx, gy);
    ctx.quadraticCurveTo(gx + 4, gy - 6, gx + 14, gy + flap);
    ctx.stroke();
  }
}

// --- People & creatures ---------------------------------------------------
export function drawPerson(ctx, G, p, cloak, isPlayer) {
  const x = p.x - G.cam.x, y = p.y - G.cam.y;
  const moving = p.speedNow > 12;
  const bob = moving ? Math.abs(Math.sin(p.walk)) * 4 : Math.sin(G.time * 2 + p.x * 0.01) * 1.2;
  const legSwing = moving ? Math.sin(p.walk) * 10 : 0;
  shadow(ctx, x, y + 4, 17, 6);
  // Legs + boots.
  ctx.strokeStyle = '#4a3a30'; ctx.lineWidth = 7; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x - 6, y - 16 - bob); ctx.lineTo(x - 6 + legSwing, y + 2); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x + 6, y - 16 - bob); ctx.lineTo(x + 6 - legSwing, y + 2); ctx.stroke();
  // Cloak body.
  ctx.fillStyle = cloak;
  ctx.beginPath();
  ctx.moveTo(x - 15, y - 14 - bob);
  ctx.quadraticCurveTo(x - 17, y - 46 - bob, x, y - 50 - bob);
  ctx.quadraticCurveTo(x + 17, y - 46 - bob, x + 15, y - 14 - bob);
  ctx.quadraticCurveTo(x, y - 7 - bob, x - 15, y - 14 - bob);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.beginPath(); ctx.ellipse(x - 6, y - 36 - bob, 6, 13, 0.3, 0, 7); ctx.fill();
  // Belt + satchel.
  ctx.fillStyle = '#6d4a2f'; ctx.fillRect(x - 14, y - 26 - bob, 28, 6);
  ctx.fillStyle = '#a87a48'; ctx.fillRect(x + 9, y - 24 - bob, 11, 12);
  // Arms swing opposite the legs.
  ctx.strokeStyle = cloak; ctx.lineWidth = 7;
  ctx.beginPath(); ctx.moveTo(x - 13, y - 42 - bob); ctx.lineTo(x - 18, y - 22 - bob - legSwing * 0.5); ctx.stroke();
  if (!(isPlayer && p.swing > 0)) {
    ctx.beginPath(); ctx.moveTo(x + 13, y - 42 - bob); ctx.lineTo(x + 18, y - 22 - bob + legSwing * 0.5); ctx.stroke();
  }
  // Head, hair/hat, face toward facing.
  const fx = Math.cos(p.dir), fy = Math.sin(p.dir);
  ctx.fillStyle = '#f2c79b';
  ctx.beginPath(); ctx.arc(x, y - 60 - bob, 12.5, 0, 7); ctx.fill();
  ctx.fillStyle = isPlayer ? '#2e7a7a' : cloak;
  ctx.beginPath(); ctx.arc(x, y - 64 - bob, 13.5, Math.PI * 0.95, Math.PI * 2.05); ctx.fill();
  ctx.fillRect(x - 17, y - 66 - bob, 34, 5);
  if (isPlayer) { // ember scarf
    ctx.fillStyle = '#ff8a3d';
    ctx.beginPath(); ctx.ellipse(x, y - 49 - bob, 11, 5, 0, 0, 7); ctx.fill();
    const sway = Math.sin(G.time * 5) * 3 - fx * 8;
    ctx.beginPath();
    ctx.moveTo(x - 8, y - 48 - bob); ctx.lineTo(x - 16 + sway, y - 26 - bob);
    ctx.lineTo(x - 6 + sway, y - 24 - bob); ctx.lineTo(x - 2, y - 46 - bob);
    ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = '#26303c';
  ctx.beginPath(); ctx.arc(x + fx * 6 - 4, y - 59 - bob + fy * 3, 1.9, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.arc(x + fx * 6 + 4, y - 59 - bob + fy * 3, 1.9, 0, 7); ctx.fill();
  ctx.strokeStyle = '#b0704f'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(x + fx * 6, y - 55 - bob + fy * 3, 3.4, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
  if (p.name) {
    ctx.font = '600 14px Georgia, serif'; ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(24,30,42,0.72)';
    const tw = ctx.measureText(p.name).width + 14;
    ctx.beginPath(); ctx.roundRect(x - tw / 2, y - 98 - bob, tw, 20, 8); ctx.fill();
    ctx.fillStyle = '#fff6e0'; ctx.fillText(p.name, x, y - 84 - bob);
  }
  if (p.speech && p.speechT > 0) drawSpeech(ctx, x, y - 108 - bob, p.speech);
}

function drawSpeech(ctx, x, y, text) {
  ctx.font = '15px Georgia, serif';
  const words = text.split(' ');
  const lines = []; let line = '';
  for (const w of words) {
    if (ctx.measureText(line + ' ' + w).width > 210 && line) { lines.push(line); line = w; }
    else line = line ? line + ' ' + w : w;
  }
  lines.push(line);
  const w = Math.max(...lines.map((l) => ctx.measureText(l).width)) + 24;
  const h = lines.length * 20 + 16;
  ctx.fillStyle = 'rgba(255,250,238,0.96)';
  ctx.beginPath(); ctx.roundRect(x - w / 2, y - h, w, h, 12); ctx.fill();
  ctx.beginPath(); ctx.moveTo(x - 8, y - 2); ctx.lineTo(x + 8, y - 2); ctx.lineTo(x, y + 12);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(120,96,60,0.5)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(x - w / 2, y - h, w, h, 12); ctx.stroke();
  ctx.fillStyle = '#33302a'; ctx.textAlign = 'center';
  lines.forEach((l, i) => ctx.fillText(l, x, y - h + 24 + i * 20));
}

function drawPlayer(ctx, G) {
  const p = G.player;
  drawPerson(ctx, G, p, '#2e8c8c', true);
  // Walking staff; swings in an arc toward the mouse when attacking.
  const x = p.x - G.cam.x, y = p.y - G.cam.y;
  if (p.swing > 0) {
    const t = 1 - p.swing / 0.28;
    const a = p.swingDir - 1.15 + t * 2.3;
    ctx.strokeStyle = 'rgba(255,240,200,0.55)'; ctx.lineWidth = 16; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(x, y - 30, 52, a - 0.5, a); ctx.stroke();
    ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * 14, y - 34 + Math.sin(a) * 14);
    ctx.lineTo(x + Math.cos(a) * 66, y - 34 + Math.sin(a) * 66); ctx.stroke();
    ctx.fillStyle = '#ff8a3d';
    ctx.beginPath(); ctx.arc(x + Math.cos(a) * 68, y - 34 + Math.sin(a) * 68, 7, 0, 7); ctx.fill();
  } else {
    const bob = p.speedNow > 12 ? Math.abs(Math.sin(p.walk)) * 4 : 0;
    ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x + 19, y - 46 - bob); ctx.lineTo(x + 23, y + 2); ctx.stroke();
    ctx.fillStyle = '#ff8a3d';
    ctx.beginPath(); ctx.arc(x + 19, y - 50 - bob, 6, 0, 7); ctx.fill();
    ctx.fillStyle = '#ffd9a0';
    ctx.beginPath(); ctx.arc(x + 17, y - 52 - bob, 2.6, 0, 7); ctx.fill();
  }
  if (p.hurtT > 0) {
    ctx.strokeStyle = `rgba(232,93,93,${p.hurtT * 1.6})`; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(x, y - 34, 30, 0, 7); ctx.stroke();
  }
}

function drawSlime(ctx, G, s) {
  const x = s.x - G.cam.x, y = s.y - G.cam.y;
  const squash = 1 + Math.sin(G.time * 7 + s.seed * 9) * 0.13;
  shadow(ctx, x, y + 4, 24 * squash, 7);
  ctx.fillStyle = s.flash > 0 ? '#d8ffd0' : '#62c95e';
  ctx.beginPath(); ctx.ellipse(x, y - 16 / squash, 25 * squash, 19 / squash, 0, 0, 7); ctx.fill();
  ctx.fillStyle = s.flash > 0 ? '#ffffff' : '#82dd7c';
  ctx.beginPath(); ctx.ellipse(x - 8, y - 26 / squash, 11, 8 / squash, -0.4, 0, 7); ctx.fill();
  ctx.fillStyle = '#1e3a24';
  ctx.beginPath(); ctx.arc(x - 8, y - 18 / squash, 3.2, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.arc(x + 8, y - 18 / squash, 3.2, 0, 7); ctx.fill();
  ctx.strokeStyle = '#1e3a24'; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.arc(x, y - 12 / squash, 6, 0.1 * Math.PI, 0.9 * Math.PI); ctx.stroke();
  if (s.hp < s.maxHp) {
    ctx.fillStyle = 'rgba(24,30,42,0.7)'; ctx.fillRect(x - 22, y - 46, 44, 7);
    ctx.fillStyle = '#7ad48a'; ctx.fillRect(x - 20, y - 44, 40 * (s.hp / s.maxHp), 3.5);
  }
}

// The embercart: pony, wooden bed, striped canopy, lanterns. The vehicle
// that crosses the whole vale on the loop road.
function drawCart(ctx, G) {
  const cart = G.cart;
  const x = cart.x - G.cam.x, y = cart.y - G.cam.y;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(cart.angle);
  shadow(ctx, 4, 16, 86, 20);
  // Pony (front, +x).
  const trot = Math.abs(cart.speed) > 20 ? Math.sin(G.time * 11) * 7 : 0;
  ctx.strokeStyle = '#7a5a44'; ctx.lineWidth = 7; ctx.lineCap = 'round';
  for (const [lx, ph] of [[58, 0], [74, Math.PI], [92, Math.PI], [106, 0]]) {
    ctx.beginPath(); ctx.moveTo(lx, 8); ctx.lineTo(lx + Math.sin(G.time * 11 + ph) * (Math.abs(cart.speed) > 20 ? 8 : 0), 30); ctx.stroke();
  }
  ctx.fillStyle = '#a87a5a';
  ctx.beginPath(); ctx.ellipse(80, -4, 40, 22, 0, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.ellipse(120, -22, 19, 14, -0.5, 0, 7); ctx.fill();   // head
  ctx.fillStyle = '#c99a76';
  ctx.beginPath(); ctx.ellipse(134, -16, 10, 8, -0.5, 0, 7); ctx.fill();    // muzzle
  ctx.fillStyle = '#5d4226';                                                // mane + tail
  ctx.beginPath(); ctx.ellipse(104, -30, 20, 9, -0.7, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.ellipse(38, -2 + trot * 0.3, 8, 20, 0.5, 0, 7); ctx.fill();
  ctx.fillStyle = '#26303c';
  ctx.beginPath(); ctx.arc(124, -26, 3, 0, 7); ctx.fill();
  ctx.fillStyle = '#c94a4a'; ctx.fillRect(66, -22, 26, 12);                 // saddle blanket
  // Shafts to the cart bed.
  ctx.strokeStyle = '#6d4a2f'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(52, -14); ctx.lineTo(6, -20); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(52, 12); ctx.lineTo(6, 20); ctx.stroke();
  // Bed + cargo.
  ctx.fillStyle = '#8a6238'; ctx.fillRect(-58, -34, 72, 68);
  ctx.strokeStyle = '#6d4a2f'; ctx.lineWidth = 3; ctx.strokeRect(-58, -34, 72, 68);
  ctx.beginPath(); ctx.moveTo(-58, -12); ctx.lineTo(14, -12); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-58, 12); ctx.lineTo(14, 12); ctx.stroke();
  ctx.fillStyle = '#b08148'; ctx.fillRect(-52, -28, 26, 24);
  ctx.fillStyle = '#c9a86a'; ctx.beginPath(); ctx.ellipse(-38, 16, 15, 12, 0, 0, 7); ctx.fill(); // sack
  ctx.fillStyle = '#7a9a4e'; ctx.beginPath(); ctx.arc(-14, -20, 10, 0, 7); ctx.fill();           // cabbages
  ctx.beginPath(); ctx.arc(-2, -12, 8, 0, 7); ctx.fill();
  // Striped canopy on four posts.
  ctx.fillStyle = '#5d4226';
  for (const [px, py] of [[-54, -32], [10, -32], [-54, 30], [10, 30]]) ctx.fillRect(px - 3, py - 3, 6, 6);
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = i % 2 ? '#f6ead2' : '#c96f4a';
    ctx.fillRect(-62 + i * 14, -42, 14, 84);
  }
  ctx.strokeStyle = 'rgba(90,55,30,0.6)'; ctx.lineWidth = 3; ctx.strokeRect(-62, -42, 84, 84);
  // Wheels with spokes, turning with travel.
  for (const wy of [-40, 40]) {
    ctx.save(); ctx.translate(-24, wy); ctx.rotate(cart.wheel);
    ctx.fillStyle = '#5d4226'; ctx.beginPath(); ctx.arc(0, 0, 19, 0, 7); ctx.fill();
    ctx.fillStyle = '#8a6238'; ctx.beginPath(); ctx.arc(0, 0, 14, 0, 7); ctx.fill();
    ctx.strokeStyle = '#5d4226'; ctx.lineWidth = 4;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI;
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * -13, Math.sin(a) * -13);
      ctx.lineTo(Math.cos(a) * 13, Math.sin(a) * 13); ctx.stroke();
    }
    ctx.fillStyle = '#e8b83d'; ctx.beginPath(); ctx.arc(0, 0, 5, 0, 7); ctx.fill();
    ctx.restore();
  }
  // Lanterns front and back.
  for (const [lx, ly] of [[20, -38], [20, 38], [-64, 0]]) {
    ctx.fillStyle = '#2e2a24'; ctx.fillRect(lx - 6, ly - 7, 12, 14);
    ctx.fillStyle = '#ffd97a'; ctx.fillRect(lx - 3.5, ly - 4, 7, 8);
  }
  ctx.restore();
  if (cart.occupied) {
    // Driver peeking over the canopy front.
    const dx = x + Math.cos(cart.angle) * 6, dy = y + Math.sin(cart.angle) * 6;
    ctx.fillStyle = '#f2c79b'; ctx.beginPath(); ctx.arc(dx, dy - 30, 12, 0, 7); ctx.fill();
    ctx.fillStyle = '#2e7a7a';
    ctx.beginPath(); ctx.arc(dx, dy - 34, 13, Math.PI, 0); ctx.fill();
    ctx.fillRect(dx - 16, dy - 36, 32, 5);
    ctx.fillStyle = '#ff8a3d';
    ctx.beginPath(); ctx.ellipse(dx, dy - 19, 10, 4.5, 0, 0, 7); ctx.fill();
  } else {
    ctx.font = '600 14px Georgia, serif'; ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(24,30,42,0.72)';
    const label = 'Embercart — E to ride';
    const tw = ctx.measureText(label).width + 16;
    ctx.beginPath(); ctx.roundRect(x - tw / 2, y - 92, tw, 22, 9); ctx.fill();
    ctx.fillStyle = '#ffe9b8'; ctx.fillText(label, x, y - 77);
  }
}

function drawParticles(ctx, G) {
  for (const p of G.particles) {
    const x = p.x - G.cam.x, y = p.y - G.cam.y;
    ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(x, y, p.r, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawWeather(ctx, G, vw, vh) {
  if (G.weather === 'rain') {
    ctx.strokeStyle = 'rgba(190,220,245,0.55)'; ctx.lineWidth = 2; ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i < 130; i++) {
      const rx = (hash2(i, 1, 21) * (vw + 200) + G.time * 260) % (vw + 200) - 100;
      const ry = (hash2(i, 2, 21) * vh + G.time * 720) % vh;
      ctx.moveTo(rx, ry); ctx.lineTo(rx - 7, ry + 20);
    }
    ctx.stroke();
  } else if (G.weather === 'snow') {
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    for (let i = 0; i < 110; i++) {
      const rx = (hash2(i, 3, 22) * vw + Math.sin(G.time + i) * 26 + G.time * 30) % vw;
      const ry = (hash2(i, 4, 22) * vh + G.time * 85) % vh;
      ctx.beginPath(); ctx.arc(rx, ry, 1.6 + hash2(i, 5, 22) * 2.4, 0, 7); ctx.fill();
    }
  } else if (G.weather === 'petals') {
    ctx.fillStyle = 'rgba(255,190,205,0.85)';
    for (let i = 0; i < 60; i++) {
      const rx = (hash2(i, 6, 23) * vw + G.time * 55 + Math.sin(G.time * 1.4 + i) * 34) % vw;
      const ry = (hash2(i, 7, 23) * vh + G.time * 42) % vh;
      ctx.save(); ctx.translate(rx, ry); ctx.rotate(G.time + i);
      ctx.beginPath(); ctx.ellipse(0, 0, 5, 3, 0, 0, 7); ctx.fill();
      ctx.restore();
    }
  }
}

// Dusk/night tint with warm pools of lantern light punched back in.
function drawNight(ctx, G, vw, vh) {
  const dark = darknessAt(G.dayT);
  // Golden-hour wash.
  const sun = Math.sin(G.dayT * Math.PI * 2);
  if (sun > -0.15 && sun < 0.42) {
    ctx.fillStyle = `rgba(255,150,70,${0.16 * (1 - Math.abs(sun - 0.1) / 0.4)})`;
    ctx.fillRect(0, 0, vw, vh);
  }
  if (dark <= 0.02) return;
  ctx.fillStyle = `rgba(16,22,52,${dark})`;
  ctx.fillRect(0, 0, vw, vh);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const pool = (x, y, r, a) => {
    const g = ctx.createRadialGradient(x, y, 4, x, y, r);
    g.addColorStop(0, `rgba(255,190,100,${a})`); g.addColorStop(1, 'rgba(255,190,100,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
  };
  for (const lamp of G.world.lamps)
    if (inView(G, lamp.x, lamp.y, 160, vw, vh)) pool(lamp.x - G.cam.x, lamp.y - G.cam.y - 44, 130, 0.30);
  for (const h of G.world.houses)
    if (inView(G, h.x, h.y, 220, vw, vh)) pool(h.x - G.cam.x, h.y - G.cam.y, 150, 0.20);
  const focus = G.cart.occupied ? G.cart : G.player;
  pool(focus.x - G.cam.x, focus.y - G.cam.y - 30, 170, 0.34);
  ctx.restore();
}

function drawFloaters(ctx, G) {
  ctx.font = '700 19px Georgia, serif'; ctx.textAlign = 'center';
  for (const f of G.floaters) {
    ctx.globalAlpha = clamp(f.life, 0, 1);
    ctx.fillStyle = 'rgba(24,30,42,0.65)';
    ctx.fillText(f.text, f.x - G.cam.x + 2, f.y - G.cam.y + 2);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, f.x - G.cam.x, f.y - G.cam.y);
  }
  ctx.globalAlpha = 1;
}

export { roadDistance };
