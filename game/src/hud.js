// HUD and screens: minimap with the dashed quest route, quest tracker,
// health/stamina, compass arrow, the full parchment map (M), title,
// pause and victory screens.
import { WORLD, LANDMARKS, ROAD_LOOP, QUESTS, COLORS, landmarkById } from './config.js';
import { biomeAt } from './world.js';
import { clamp, dist } from './random.js';
import { darknessAt } from './render.js';

// --- Route along the loop road between two points -------------------------
// Finds the nearest road vertices and walks the shorter arc, so the dashed
// route on both maps follows real roads instead of cutting through lakes.
export function routePoints(fromX, fromY, toX, toY) {
  const verts = ROAD_LOOP.slice(0, -1);
  const nearest = (x, y) => {
    let best = 0, bd = 1e18;
    verts.forEach(([vx, vy], i) => { const d = dist(x, y, vx, vy); if (d < bd) { bd = d; best = i; } });
    return best;
  };
  const a = nearest(fromX, fromY), b = nearest(toX, toY);
  const arc = (dir) => {
    const pts = []; let i = a;
    while (true) { pts.push(verts[i]); if (i === b) break; i = (i + dir + verts.length) % verts.length; }
    return pts;
  };
  const arcLen = (pts) => pts.reduce((s, p, i) => i ? s + dist(p[0], p[1], pts[i - 1][0], pts[i - 1][1]) : 0, 0);
  const cw = arc(1), ccw = arc(-1);
  const chosen = arcLen(cw) <= arcLen(ccw) ? cw : ccw;
  return [[fromX, fromY], ...chosen, [toX, toY]];
}

// --- Pre-rendered parchment terrain for both maps -------------------------
let terrainCanvas = null;
function terrain() {
  if (terrainCanvas) return terrainCanvas;
  const c = document.createElement('canvas');
  c.width = 480; c.height = 360;
  const g = c.getContext('2d');
  const paint = { meadow: '#8fbf6a', forest: '#5d8a52', snow: '#eef3f8', desert: '#eccf92',
                  beach: '#f0dcab', rock: '#a49e94', water: '#5aa8d4' };
  for (let y = 0; y < 360; y += 3)
    for (let x = 0; x < 480; x += 3) {
      g.fillStyle = paint[biomeAt(x * 10 + 15, y * 10 + 15)];
      g.fillRect(x, y, 3, 3);
    }
  terrainCanvas = c;
  return c;
}

function drawMapBase(ctx, x, y, w, h, G, detailed) {
  const sx = w / WORLD.w, sy = h / WORLD.h;
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 14); ctx.clip();
  ctx.drawImage(terrain(), x, y, w, h);
  // Roads.
  ctx.strokeStyle = '#e8d5a8'; ctx.lineWidth = detailed ? 7 : 3.4;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ROAD_LOOP.forEach(([px, py], i) =>
    i === 0 ? ctx.moveTo(x + px * sx, y + py * sy) : ctx.lineTo(x + px * sx, y + py * sy));
  ctx.stroke();
  ctx.strokeStyle = 'rgba(150,116,66,0.8)'; ctx.lineWidth = detailed ? 2 : 1;
  ctx.setLineDash([6, 6]); ctx.stroke(); ctx.setLineDash([]);
  // Quest route: bold dashed gold along the road.
  const quest = QUESTS[G.questIdx];
  if (quest && G.mode !== 'won') {
    const target = landmarkById(quest.target);
    const focus = G.cart.occupied ? G.cart : G.player;
    const pts = routePoints(focus.x, focus.y, target.x, target.y);
    ctx.strokeStyle = '#ff8a3d'; ctx.lineWidth = detailed ? 5 : 3;
    ctx.setLineDash([11, 8]); ctx.lineDashOffset = -G.time * 34;
    ctx.beginPath();
    pts.forEach(([px, py], i) =>
      i === 0 ? ctx.moveTo(x + px * sx, y + py * sy) : ctx.lineTo(x + px * sx, y + py * sy));
    ctx.stroke(); ctx.setLineDash([]);
    // Pulsing target ring + flag.
    const tx = x + target.x * sx, ty = y + target.y * sy;
    const pulse = (G.time % 1.4) / 1.4;
    ctx.strokeStyle = `rgba(255,120,40,${1 - pulse})`; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(tx, ty, 8 + pulse * 20, 0, 7); ctx.stroke();
    ctx.fillStyle = '#ff8a3d';
    ctx.beginPath(); ctx.moveTo(tx, ty - 26); ctx.lineTo(tx + 17, ty - 19); ctx.lineTo(tx, ty - 12);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#7a4a1e'; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.moveTo(tx, ty - 27); ctx.lineTo(tx, ty + 2); ctx.stroke();
  }
  // Landmarks.
  for (const lm of LANDMARKS) {
    const lx = x + lm.x * sx, ly = y + lm.y * sy;
    const known = G.discovered.has(lm.id) || detailed;
    ctx.fillStyle = 'rgba(24,30,42,0.88)';
    ctx.beginPath(); ctx.arc(lx, ly, detailed ? 15 : 10.5, 0, 7); ctx.fill();
    ctx.strokeStyle = lm.color; ctx.lineWidth = 2.4; ctx.stroke();
    ctx.fillStyle = '#fff6e0';
    ctx.font = `${detailed ? 16 : 12}px Georgia, serif`; ctx.textAlign = 'center';
    ctx.fillText(known ? lm.icon : '?', lx, ly + (detailed ? 6 : 4.5));
    if (detailed) {
      ctx.font = '700 17px Georgia, serif';
      const tw = ctx.measureText(lm.name).width + 16;
      ctx.fillStyle = 'rgba(244,227,187,0.94)';
      ctx.beginPath(); ctx.roundRect(lx - tw / 2, ly + 19, tw, 24, 8); ctx.fill();
      ctx.fillStyle = '#33302a'; ctx.fillText(lm.name, lx, ly + 37);
    }
  }
  // Cart + player markers.
  const cxp = x + G.cart.x * sx, cyp = y + G.cart.y * sy;
  ctx.fillStyle = '#c96f4a';
  ctx.beginPath(); ctx.roundRect(cxp - 6, cyp - 4.5, 12, 9, 3); ctx.fill();
  ctx.strokeStyle = '#fff6e0'; ctx.lineWidth = 1.8; ctx.stroke();
  const focus = G.cart.occupied ? G.cart : G.player;
  const px = x + focus.x * sx, py = y + focus.y * sy;
  const ang = G.cart.occupied ? G.cart.angle : G.player.dir;
  ctx.save(); ctx.translate(px, py); ctx.rotate(ang);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.moveTo(13, 0); ctx.lineTo(-8, -8); ctx.lineTo(-4, 0); ctx.lineTo(-8, 8);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#1c7a7a'; ctx.lineWidth = 2.6; ctx.stroke();
  ctx.restore();
  ctx.restore();
  // Frame.
  ctx.strokeStyle = '#6d4a2f'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 14); ctx.stroke();
  ctx.strokeStyle = COLORS.gold; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(x + 4, y + 4, w - 8, h - 8, 11); ctx.stroke();
}

function panel(ctx, x, y, w, h, fill = 'rgba(28,34,46,0.82)') {
  ctx.fillStyle = fill;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 14); ctx.fill();
  ctx.strokeStyle = 'rgba(255,207,92,0.55)'; ctx.lineWidth = 2; ctx.stroke();
}

function bar(ctx, x, y, w, frac, color, label) {
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.beginPath(); ctx.roundRect(x, y, w, 15, 7); ctx.fill();
  ctx.fillStyle = color;
  if (frac > 0.01) { ctx.beginPath(); ctx.roundRect(x + 2, y + 2, (w - 4) * clamp(frac, 0, 1), 11, 5); ctx.fill(); }
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.fillRect(x + 4, y + 3.5, Math.max(0, (w - 10) * clamp(frac, 0, 1)), 3.5);
  ctx.font = '700 12px Georgia, serif'; ctx.textAlign = 'left';
  ctx.fillStyle = '#fff6e0'; ctx.fillText(label, x + 8, y + 12);
}

export function drawHud(ctx, G, vw, vh) {
  // Top-left: vitals + purse.
  panel(ctx, 16, 16, 252, 104);
  ctx.font = '700 17px Georgia, serif'; ctx.textAlign = 'left';
  ctx.fillStyle = '#ffe9b8'; ctx.fillText('✦ Emberfall Vale', 32, 42);
  bar(ctx, 32, 52, 218, G.player.hp / G.player.maxHp, COLORS.hp,
      `♥ ${Math.ceil(G.player.hp)} / ${G.player.maxHp}`);
  bar(ctx, 32, 74, 218, G.player.stamina / 100, COLORS.stamina, 'Stamina');
  ctx.font = '700 16px Georgia, serif';
  ctx.fillStyle = COLORS.gold; ctx.fillText(`● ${G.coins} coins`, 32, 112);
  ctx.fillStyle = '#ffb37a'; ctx.fillText(`◆ ${G.shards} ember shards`, 138, 112);

  // Top-centre: quest tracker.
  const quest = QUESTS[G.questIdx];
  if (quest && G.mode !== 'won') {
    const target = landmarkById(quest.target);
    const focus = G.cart.occupied ? G.cart : G.player;
    const metres = Math.round(dist(focus.x, focus.y, target.x, target.y) / 10);
    const w = Math.min(560, vw - 620);
    const x = (vw - w) / 2;
    panel(ctx, x, 16, w, 92, 'rgba(52,40,24,0.88)');
    ctx.textAlign = 'center';
    ctx.font = '700 13px Georgia, serif'; ctx.fillStyle = COLORS.gold;
    ctx.fillText(`QUEST ${G.questIdx + 1} / ${QUESTS.length}  ·  ${target.icon} ${target.name}  ·  ${metres} m`, vw / 2, 40);
    ctx.font = '700 21px Georgia, serif'; ctx.fillStyle = '#fff6e0';
    ctx.fillText(quest.title, vw / 2, 66);
    ctx.font = '15px Georgia, serif'; ctx.fillStyle = '#f4e3bb';
    let line = quest.text;
    if (quest.needShards) line += `  (${Math.min(G.questShards, quest.needShards)}/${quest.needShards} shards)`;
    wrapText(ctx, line, vw / 2, 88, w - 36, 18, 1);
  }

  // Top-right: minimap + clock.
  const mw = 264, mh = 198;
  drawMapBase(ctx, vw - mw - 16, 16, mw, mh, G, false);
  const clock = clockText(G.dayT);
  panel(ctx, vw - mw - 16, 16 + mh + 8, mw, 34);
  ctx.font = '700 15px Georgia, serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#ffe9b8';
  ctx.fillText(`${darknessAt(G.dayT) > 0.3 ? '☾' : '☀'} ${clock}   ·   ${weatherLabel(G)}   ·   M = map`, vw - mw / 2 - 16, 16 + mh + 31);

  drawGuidanceArrow(ctx, G, vw, vh);

  // Bottom-left: controls. Bottom-right: where you are.
  panel(ctx, 16, vh - 62, 430, 46);
  ctx.font = '14.5px Georgia, serif'; ctx.textAlign = 'left'; ctx.fillStyle = '#f4e3bb';
  ctx.fillText(G.cart.occupied
    ? 'W/S drive · A/D steer · E step down · M map · P pause'
    : 'WASD walk · Shift sprint · E ride/talk · Click swing staff · M map', 32, vh - 34);
  const place = currentPlace(G);
  ctx.font = '700 17px Georgia, serif'; ctx.textAlign = 'right';
  const tw = ctx.measureText(place).width + 34;
  panel(ctx, vw - tw - 16, vh - 62, tw, 46);
  ctx.fillStyle = '#ffe9b8'; ctx.fillText(place, vw - 33, vh - 34);

  if (G.prompt) {
    ctx.font = '700 18px Georgia, serif'; ctx.textAlign = 'center';
    const pw = ctx.measureText(G.prompt).width + 40;
    panel(ctx, (vw - pw) / 2, vh - 128, pw, 42, 'rgba(52,40,24,0.92)');
    ctx.fillStyle = '#fff6e0'; ctx.fillText(G.prompt, vw / 2, vh - 101);
  }
  if (G.banner && G.bannerT > 0) {
    const a = clamp(G.bannerT, 0, 1);
    ctx.globalAlpha = a;
    ctx.textAlign = 'center';
    ctx.font = '700 34px Georgia, serif';
    ctx.fillStyle = 'rgba(24,30,42,0.75)';
    ctx.fillText(G.banner, vw / 2 + 2, 168 + 2);
    ctx.fillStyle = COLORS.gold;
    ctx.fillText(G.banner, vw / 2, 168);
    if (G.bannerSub) {
      ctx.font = 'italic 18px Georgia, serif'; ctx.fillStyle = '#fff6e0';
      ctx.fillText(G.bannerSub, vw / 2, 196);
    }
    ctx.globalAlpha = 1;
  }
  if (G.toast && G.toastT > 0) {
    ctx.globalAlpha = clamp(G.toastT, 0, 1);
    ctx.font = 'italic 17px Georgia, serif'; ctx.textAlign = 'center';
    const tw2 = Math.min(vw - 80, ctx.measureText(G.toast).width + 44);
    panel(ctx, (vw - tw2) / 2, vh - 196, tw2, 40, 'rgba(28,34,46,0.9)');
    ctx.fillStyle = '#f4e3bb';
    wrapText(ctx, G.toast, vw / 2, vh - 171, tw2 - 30, 20, 1);
    ctx.globalAlpha = 1;
  }
}

function drawGuidanceArrow(ctx, G, vw, vh) {
  const quest = QUESTS[G.questIdx];
  if (!quest || G.mode !== 'play') return;
  const target = landmarkById(quest.target);
  const focus = G.cart.occupied ? G.cart : G.player;
  const dx = target.x - focus.x, dy = target.y - focus.y;
  const d = Math.hypot(dx, dy);
  if (d < 260) return;
  // Arrow orbits the player, always pointing down the route.
  const sx = focus.x - G.cam.x, sy = focus.y - G.cam.y - 34;
  const a = Math.atan2(dy, dx);
  const ax = sx + Math.cos(a) * 86, ay = sy + Math.sin(a) * 86;
  const bob = Math.sin(G.time * 4) * 4;
  ctx.save(); ctx.translate(ax + Math.cos(a) * bob, ay + Math.sin(a) * bob); ctx.rotate(a);
  ctx.fillStyle = '#ff8a3d';
  ctx.beginPath(); ctx.moveTo(20, 0); ctx.lineTo(-12, -12); ctx.lineTo(-5, 0); ctx.lineTo(-12, 12);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#fff6e0'; ctx.lineWidth = 2.6; ctx.stroke();
  ctx.restore();
  ctx.font = '700 14px Georgia, serif'; ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(24,30,42,0.75)';
  const label = `${Math.round(d / 10)} m`;
  const tw = ctx.measureText(label).width + 14;
  ctx.beginPath(); ctx.roundRect(ax - tw / 2, ay + 16, tw, 20, 8); ctx.fill();
  ctx.fillStyle = '#ffe9b8'; ctx.fillText(label, ax, ay + 31);
}

export function currentPlace(G) {
  const focus = G.cart.occupied ? G.cart : G.player;
  for (const lm of LANDMARKS)
    if (dist(focus.x, focus.y, lm.x, lm.y) < 430) return `${lm.icon} ${lm.name}`;
  const b = biomeAt(focus.x, focus.y);
  return { meadow: '🌼 Sunmeadow', forest: '🌲 Pinewood', snow: '❄ Snowline',
           desert: '☀ Amber Dunes', beach: '🐚 Brightwater Shore',
           water: '🌊 Brightwater', rock: '⛰ Grey Crags' }[b];
}

function clockText(dayT) {
  const hours = (6 + dayT * 24) % 24; // dayT 0 = 06:00 dawn
  const hh = Math.floor(hours), mm = Math.floor((hours - hh) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}
function weatherLabel(G) {
  return { clear: 'clear skies', rain: 'rain', snow: 'snowfall', petals: 'petal breeze' }[G.weather];
}

export function wrapText(ctx, text, cx, y, maxW, lineH, maxLines = 3) {
  const words = text.split(' ');
  const lines = []; let line = '';
  for (const w of words) {
    if (ctx.measureText(line + ' ' + w).width > maxW && line) { lines.push(line); line = w; }
    else line = line ? line + ' ' + w : w;
  }
  lines.push(line);
  lines.slice(0, maxLines).forEach((l, i) => ctx.fillText(l, cx, y + i * lineH));
  return Math.min(lines.length, maxLines);
}

// --- Full map overlay ------------------------------------------------------
export function drawFullMap(ctx, G, vw, vh) {
  ctx.fillStyle = 'rgba(14,18,28,0.72)'; ctx.fillRect(0, 0, vw, vh);
  const w = Math.min(vw - 90, (vh - 150) * (WORLD.w / WORLD.h));
  const h = w * (WORLD.h / WORLD.w);
  const x = (vw - w) / 2, y = (vh - h) / 2 - 18;
  ctx.textAlign = 'center';
  ctx.font = '700 34px Georgia, serif'; ctx.fillStyle = COLORS.gold;
  ctx.fillText('✦  Map of Emberfall Vale  ✦', vw / 2, y - 22);
  drawMapBase(ctx, x, y, w, h, G, true);
  const quest = QUESTS[G.questIdx];
  ctx.font = '17px Georgia, serif'; ctx.fillStyle = '#f4e3bb';
  ctx.fillText(quest
    ? `Dashed route → ${landmarkById(quest.target).name}: ${quest.title}   ·   M / Esc to close`
    : 'Every errand done. The vale is yours.   ·   M / Esc to close', vw / 2, y + h + 38);
}

// --- Title / pause / victory ----------------------------------------------
export function drawTitle(ctx, G, vw, vh) {
  const grad = ctx.createLinearGradient(0, 0, vw * 0.72, 0);
  grad.addColorStop(0, 'rgba(16,22,36,0.88)');
  grad.addColorStop(0.62, 'rgba(16,22,36,0.55)');
  grad.addColorStop(1, 'rgba(16,22,36,0)');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, vw, vh);
  const x = 72;
  ctx.textAlign = 'left';
  ctx.font = '700 19px Georgia, serif'; ctx.fillStyle = COLORS.gold;
  ctx.fillText('A N   O P E N - W O R L D   E R R A N D', x, vh * 0.20);
  ctx.font = '700 84px Georgia, serif'; ctx.fillStyle = '#fff6e0';
  ctx.fillText('Emberfall', x - 4, vh * 0.20 + 88);
  ctx.fillStyle = '#ffb347';
  ctx.fillText('Vale', x - 4, vh * 0.20 + 172);
  ctx.font = 'italic 20px Georgia, serif'; ctx.fillStyle = '#f4e3bb';
  wrapTextLeft(ctx, 'Cross meadow, pinewood, snowline and dunes — on foot or by embercart — ' +
    'delivering parcels, gathering ember shards and relighting the Dawnspire.',
    x, vh * 0.20 + 216, 520, 28);
  ctx.font = '16.5px Georgia, serif'; ctx.fillStyle = '#dfe8f2';
  const controls = [
    'WASD / arrows — walk        Shift — sprint',
    'E — ride the cart · talk · use      Click — swing staff',
    'M — parchment map      P — pause      R — restart',
  ];
  controls.forEach((c, i) => ctx.fillText(c, x, vh * 0.20 + 302 + i * 27));
  // Landmark legend.
  ctx.font = '700 16px Georgia, serif'; ctx.fillStyle = COLORS.gold;
  ctx.fillText('FIVE LANDMARKS, ONE LOOP ROAD', x, vh * 0.20 + 402);
  ctx.font = '16px Georgia, serif';
  LANDMARKS.forEach((lm, i) => {
    ctx.fillStyle = lm.color;
    ctx.fillText(`${lm.icon}  ${lm.name}`, x + (i % 2) * 280, vh * 0.20 + 428 + Math.floor(i / 2) * 25);
  });
  const pulse = 0.72 + Math.sin(G.time * 3.2) * 0.28;
  ctx.globalAlpha = pulse;
  ctx.font = '700 25px Georgia, serif'; ctx.fillStyle = '#ffffff';
  ctx.fillText('▶  Press Enter or click to begin', x, vh - 64);
  ctx.globalAlpha = 1;
}

function wrapTextLeft(ctx, text, x, y, maxW, lineH) {
  const words = text.split(' ');
  let line = '', yy = y;
  for (const w of words) {
    if (ctx.measureText(line + ' ' + w).width > maxW && line) { ctx.fillText(line, x, yy); yy += lineH; line = w; }
    else line = line ? line + ' ' + w : w;
  }
  if (line) ctx.fillText(line, x, yy);
}

export function drawPause(ctx, G, vw, vh) {
  ctx.fillStyle = 'rgba(14,18,28,0.62)'; ctx.fillRect(0, 0, vw, vh);
  panel(ctx, vw / 2 - 260, vh / 2 - 170, 520, 340, 'rgba(28,34,46,0.94)');
  ctx.textAlign = 'center';
  ctx.font = '700 42px Georgia, serif'; ctx.fillStyle = COLORS.gold;
  ctx.fillText('Paused', vw / 2, vh / 2 - 104);
  ctx.font = '18px Georgia, serif'; ctx.fillStyle = '#f4e3bb';
  const lines = [
    'WASD walk · Shift sprint · Click swing staff',
    'E ride the embercart / talk to villagers',
    'M parchment map · follow the dashed route',
    'Gather coins and ember shards; mind the slimes.',
    '',
    'P / Esc resume · R restart the errand',
  ];
  lines.forEach((l, i) => ctx.fillText(l, vw / 2, vh / 2 - 52 + i * 34));
}

export function drawWin(ctx, G, vw, vh) {
  ctx.fillStyle = 'rgba(20,16,34,0.45)'; ctx.fillRect(0, 0, vw, vh);
  for (let i = 0; i < 110; i++) {
    const fx = ((i * 173.3) % vw) + Math.sin(G.time * 1.6 + i) * 22;
    const fy = ((i * 97.7 + G.time * (36 + (i % 5) * 13)) % (vh + 30)) - 15;
    ctx.fillStyle = ['#ffcf5c', '#ff8a3d', '#7ad48a', '#7ab8e8', '#ef7aa0'][i % 5];
    ctx.save(); ctx.translate(fx, fy); ctx.rotate(G.time * 2 + i);
    ctx.fillRect(-4.5, -2.5, 9, 5);
    ctx.restore();
  }
  const w = 640, h = 470, x = (vw - w) / 2, y = (vh - h) / 2;
  panel(ctx, x, y, w, h, 'rgba(34,28,48,0.94)');
  ctx.textAlign = 'center';
  ctx.font = '700 20px Georgia, serif'; ctx.fillStyle = COLORS.gold;
  ctx.fillText('✦  THE BELL RINGS OVER EMBERFALL  ✦', vw / 2, y + 58);
  ctx.font = '700 54px Georgia, serif'; ctx.fillStyle = '#fff6e0';
  ctx.fillText('Errand Complete!', vw / 2, y + 122);
  ctx.font = 'italic 18px Georgia, serif'; ctx.fillStyle = '#f4e3bb';
  wrapText(ctx, 'Parcel delivered, shards gathered, Dawnspire relit, a new star named. ' +
    'The whole vale glows by lanternlight — because you crossed it.',
    vw / 2, y + 160, w - 90, 26, 3);
  const mins = Math.floor(G.elapsed / 60), secs = Math.floor(G.elapsed % 60);
  const stats = [
    ['Time on the road', `${mins}:${String(secs).padStart(2, '0')}`],
    ['Coins gathered', `${G.coins}`],
    ['Ember shards', `${G.shards} / ${G.world.shards.length}`],
    ['Slimes bonked', `${G.slimesBonked}`],
    ['Landmarks found', `${G.discovered.size} / ${LANDMARKS.length}`],
  ];
  ctx.font = '19px Georgia, serif';
  stats.forEach(([k, v], i) => {
    ctx.textAlign = 'left'; ctx.fillStyle = '#dfe8f2';
    ctx.fillText(k, x + 110, y + 248 + i * 36);
    ctx.textAlign = 'right'; ctx.fillStyle = COLORS.gold;
    ctx.fillText(v, x + w - 110, y + 248 + i * 36);
  });
  ctx.textAlign = 'center';
  ctx.font = '700 21px Georgia, serif'; ctx.fillStyle = '#ffffff';
  ctx.fillText('Press R to wander again · M for the map', vw / 2, y + h - 34);
}
