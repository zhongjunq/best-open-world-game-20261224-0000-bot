// Emberfall Vale — main loop and game logic.
// Explore a hand-grown open world: five landmarks on one loop road, a quest
// chain that crosses every biome, an embercart to drive, villagers to talk
// to, slimes to bonk, and a parchment map that always shows the route.
import { WORLD, LANDMARKS, QUESTS, NPC_NAMES, NPC_LINES, landmarkById } from './config.js';
import { generateWorld, buildSolids, biomeAt, isWater, roadDistance } from './world.js';
import { drawWorld } from './render.js';
import { drawHud, drawFullMap, drawTitle, drawPause, drawWin } from './hud.js';
import { initInput, moveVector, sprinting, takePress, endFrameInput, mouse, keys } from './input.js';
import { initAudio, sfx, updateMusic } from './audio.js';
import { parseShot, applyShot } from './shots.js';
import { clamp, dist, angleLerp, makeRng } from './random.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
let vw = 1280, vh = 720;

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  vw = window.innerWidth; vh = window.innerHeight;
  canvas.width = Math.round(vw * dpr);
  canvas.height = Math.round(vh * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

const { shot, seed } = parseShot();

function newGame() {
  const world = generateWorld(seed);
  const town = landmarkById('town');
  const rng = makeRng(seed * 31 + 7);
  // Villagers live around the landmarks they belong to.
  const homes = ['town', 'town', 'town', 'harbor', 'observatory', 'ruins', 'harbor', 'town', 'town', 'lighthouse'];
  const npcs = NPC_NAMES.map(([name, color], i) => {
    const home = landmarkById(homes[i]);
    return {
      name, color, homeX: home.x, homeY: home.y,
      x: home.x + (rng() - 0.5) * 420, y: home.y + (rng() - 0.5) * 340,
      dir: rng() * 6.28, walk: rng() * 6, speedNow: 0,
      tx: 0, ty: 0, waitT: rng() * 3, speech: '', speechT: 0, lineIdx: i,
    };
  });
  npcs.forEach((n) => { n.tx = n.x; n.ty = n.y; });
  return {
    mode: 'title', mapOpen: false, paused: false,
    time: 0, elapsed: 0, dayT: 0.08, weather: 'clear', weatherT: 40,
    world, solids: buildSolids(world),
    cam: { x: town.x - 500, y: town.y - 300 }, camSnap: true,
    player: {
      x: town.x - 40, y: town.y + 300, dir: -Math.PI / 2, walk: 0, speedNow: 0,
      hp: 100, maxHp: 100, stamina: 100, swing: 0, swingDir: 0, swingCd: 0,
      hurtT: 0, name: '',
    },
    cart: { x: town.x + 190, y: town.y + 330, angle: -0.4, speed: 0, wheel: 0, occupied: false },
    npcs,
    slimes: world.slimeSpawns.map((s, i) => ({
      x: s.x, y: s.y, hp: 3, maxHp: 3, seed: i, flash: 0, kx: 0, ky: 0, touchCd: 0,
    })),
    particles: [], floaters: [],
    questIdx: 0, questShards: 0, coins: 0, shards: 0, slimesBonked: 0,
    discovered: new Set(['town']), lighthouseLit: false,
    banner: '', bannerSub: '', bannerT: 0, toast: '', toastT: 0, prompt: '',
    splashT: 0,
  };
}

let G = newGame();
if (shot) applyShot(G, shot);
initInput(canvas, initAudio);

function announce(text) { statusEl.textContent = text; }
function banner(title, sub = '') { G.banner = title; G.bannerSub = sub; G.bannerT = 3.6; }
function toast(text) { G.toast = text; G.toastT = 4.2; }
function floater(x, y, text, color = '#ffcf5c') {
  G.floaters.push({ x, y, text, color, life: 1.4 });
}
function burst(x, y, color, n = 14, speed = 130) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, v = speed * (0.3 + Math.random() * 0.7);
    G.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40,
      r: 2 + Math.random() * 3.4, life: 0.5 + Math.random() * 0.6, maxLife: 1.1, color });
  }
}

// --- Movement & collision ---------------------------------------------------
function collideSolids(ent, radius) {
  for (const s of G.solids) {
    const d = dist(ent.x, ent.y, s.x, s.y);
    const min = s.r + radius;
    if (d > 0.01 && d < min) {
      ent.x = s.x + ((ent.x - s.x) / d) * min;
      ent.y = s.y + ((ent.y - s.y) / d) * min;
    }
  }
  ent.x = clamp(ent.x, 40, WORLD.w - 40);
  ent.y = clamp(ent.y, 40, WORLD.h - 40);
}

function tryMove(ent, dx, dy, radius, canSwim = false) {
  const nx = ent.x + dx, ny = ent.y + dy;
  if (!canSwim && isWater(nx, ny)) {
    if (ent === G.player && G.splashT <= 0) {
      toast('Too deep to wade — follow the road or the shore.');
      sfx.splash(); G.splashT = 3;
    }
    return false;
  }
  ent.x = nx; ent.y = ny;
  collideSolids(ent, radius);
  return true;
}

function updatePlayer(dt) {
  const p = G.player;
  p.swingCd = Math.max(0, p.swingCd - dt);
  p.swing = Math.max(0, p.swing - dt);
  p.hurtT = Math.max(0, p.hurtT - dt);
  G.splashT = Math.max(0, G.splashT - dt);
  p.hp = Math.min(p.maxHp, p.hp + dt * 1.1);

  if (G.cart.occupied) { updateCart(dt); p.x = G.cart.x; p.y = G.cart.y; p.speedNow = 0; return; }

  const mv = moveVector();
  const wantSprint = sprinting() && (mv.x || mv.y);
  const sprint = wantSprint && p.stamina > 1;
  p.stamina = clamp(p.stamina + (sprint ? -30 : 20) * dt, 0, 100);
  const speed = sprint ? 348 : 238;
  p.speedNow = (mv.x || mv.y) ? speed : 0;
  if (mv.x || mv.y) {
    p.dir = angleLerp(p.dir, Math.atan2(mv.y, mv.x), 1 - Math.pow(0.0001, dt));
    p.walk += dt * (sprint ? 13.5 : 10);
    const slow = biomeAt(p.x, p.y) === 'beach' ? 0.88 : 1;
    tryMove(p, mv.x * speed * slow * dt, mv.y * speed * slow * dt, 17);
    if (sprint && Math.random() < dt * 14)
      G.particles.push({ x: p.x, y: p.y + 6, vx: -mv.x * 30, vy: -14, r: 3.4,
        life: 0.45, maxLife: 0.45, color: 'rgba(230,220,195,0.8)' });
  }
  // Swing the staff toward the mouse (or Space toward facing).
  if ((mouse.clicked || takePress(' ')) && p.swingCd <= 0) {
    p.swing = 0.28; p.swingCd = 0.38;
    p.swingDir = mouse.clicked
      ? Math.atan2(mouse.y + G.cam.y - (p.y - 30), mouse.x + G.cam.x - p.x)
      : p.dir;
    sfx.swing();
    for (const s of G.slimes) {
      if (s.hp <= 0) continue;
      const d = dist(p.x, p.y, s.x, s.y);
      let da = Math.abs(Math.atan2(s.y - p.y, s.x - p.x) - p.swingDir) % (Math.PI * 2);
      if (da > Math.PI) da = Math.PI * 2 - da;
      if (d < 104 && da < 1.25) hitSlime(s, p.swingDir);
    }
  }
}

function updateCart(dt) {
  const cart = G.cart;
  const onRoad = roadDistance(cart.x, cart.y) < 62;
  const topSpeed = onRoad ? 452 : 252;
  if (keys.has('w') || keys.has('arrowup')) cart.speed += 340 * dt;
  else if (keys.has('s') || keys.has('arrowdown')) cart.speed -= 300 * dt;
  else cart.speed -= cart.speed * 1.15 * dt;
  cart.speed = clamp(cart.speed, -150, topSpeed);
  if (Math.abs(cart.speed) < 4 && !keys.has('w') && !keys.has('s')) cart.speed = 0;
  const steer = (keys.has('a') || keys.has('arrowleft') ? -1 : 0)
              + (keys.has('d') || keys.has('arrowright') ? 1 : 0);
  if (steer && Math.abs(cart.speed) > 8)
    cart.angle += steer * 1.85 * dt * Math.sign(cart.speed) * clamp(Math.abs(cart.speed) / 220, 0.35, 1);
  const dx = Math.cos(cart.angle) * cart.speed * dt;
  const dy = Math.sin(cart.angle) * cart.speed * dt;
  if (!tryMove(cart, dx, dy, 40)) cart.speed *= 0.25;
  cart.wheel += (cart.speed * dt) / 19;
  if (Math.abs(cart.speed) > 190 && Math.random() < dt * 22)
    G.particles.push({ x: cart.x - Math.cos(cart.angle) * 46, y: cart.y - Math.sin(cart.angle) * 46 + 18,
      vx: -Math.cos(cart.angle) * 50, vy: -26, r: 4.5, life: 0.6, maxLife: 0.6,
      color: 'rgba(226,205,165,0.85)' });
}

// --- Interact (E): cart first, then villagers, then a quest hint -----------
function nearestNpc(maxD) {
  let best = null, bd = maxD;
  for (const npc of G.npcs) {
    const d = dist(G.player.x, G.player.y, npc.x, npc.y);
    if (d < bd) { bd = d; best = npc; }
  }
  return best;
}

function updateInteract() {
  const p = G.player;
  G.prompt = '';
  if (G.cart.occupied) {
    if (Math.abs(G.cart.speed) < 40) G.prompt = 'E — step down from the embercart';
    if (takePress('e') && Math.abs(G.cart.speed) < 60) {
      G.cart.occupied = false;
      p.x = G.cart.x - Math.sin(G.cart.angle) * 64;
      p.y = G.cart.y + Math.cos(G.cart.angle) * 64 + 16;
      collideSolids(p, 17);
      sfx.cart(); toast('You hop down. The pony shakes its mane, unimpressed.');
    }
    return;
  }
  const cartD = dist(p.x, p.y, G.cart.x, G.cart.y);
  const npc = nearestNpc(104);
  if (cartD < 118) G.prompt = 'E — climb into the embercart (fast on roads!)';
  else if (npc) G.prompt = `E — talk to ${npc.name}`;
  if (!takePress('e')) return;
  if (cartD < 118) {
    G.cart.occupied = true;
    sfx.cart();
    banner('🛒 Embercart', 'W/S drive · A/D steer · the loop road is fastest');
    announce('Riding the embercart.');
  } else if (npc) {
    npc.speech = NPC_LINES[npc.lineIdx % NPC_LINES.length];
    npc.lineIdx += 3;
    npc.speechT = 4.4;
    npc.dir = Math.atan2(p.y - npc.y, p.x - npc.x);
    sfx.talk();
  } else {
    const quest = QUESTS[G.questIdx];
    if (quest) toast(`Route: ${quest.text}`);
  }
}

// --- Pickups, quests, discovery ---------------------------------------------
function updatePickups() {
  const focus = G.cart.occupied ? G.cart : G.player;
  const reach = G.cart.occupied ? 74 : 44;
  for (const c of G.world.coins) {
    if (!c.taken && dist(focus.x, focus.y, c.x, c.y) < reach) {
      c.taken = true; G.coins++;
      floater(c.x, c.y - 26, '+1 coin');
      burst(c.x, c.y, '#ffcf5c', 7, 80);
      sfx.coin();
    }
  }
  for (const s of G.world.shards) {
    if (!s.taken && dist(focus.x, focus.y, s.x, s.y) < reach + 8) {
      s.taken = true; G.shards++;
      if (s.quest) G.questShards++;
      floater(s.x, s.y - 34, '◆ ember shard', '#ffb37a');
      burst(s.x, s.y, '#ff8a3d', 20, 160);
      sfx.shard();
      const quest = QUESTS[G.questIdx];
      if (quest?.needShards)
        toast(`Ember shards: ${Math.min(G.questShards, quest.needShards)} / ${quest.needShards}`);
    }
  }
}

function completeQuest() {
  const quest = QUESTS[G.questIdx];
  toast(quest.done);
  sfx.quest();
  const target = landmarkById(quest.target);
  burst(target.x, target.y - 40, '#ffcf5c', 34, 220);
  burst(target.x, target.y - 40, '#ff8a3d', 24, 170);
  if (quest.target === 'lighthouse') G.lighthouseLit = true;
  if (quest.target === 'harbor') { G.coins += 25; floater(target.x, target.y - 90, '+25 coins'); }
  G.questIdx++;
  const next = QUESTS[G.questIdx];
  if (next) {
    banner(`Quest complete!`, `Next: ${next.title} — ${landmarkById(next.target).name}`);
    announce(`Quest complete. Next: ${next.title}. ${next.text}`);
  } else {
    G.mode = 'won';
    sfx.bell();
    banner('✦ Errand Complete ✦', 'The market bell rings over Emberfall');
    announce('Errand complete. You win.');
    for (let i = 0; i < 5; i++)
      burst(G.player.x + (Math.random() - 0.5) * 500, G.player.y - 120 - Math.random() * 160,
        ['#ffcf5c', '#ff8a3d', '#7ad48a', '#7ab8e8'][i % 4], 26, 240);
  }
}

function updateQuest() {
  const quest = QUESTS[G.questIdx];
  if (!quest) return;
  const target = landmarkById(quest.target);
  const focus = G.cart.occupied ? G.cart : G.player;
  if (dist(focus.x, focus.y, target.x, target.y) > 175) return;
  if (quest.needShards && G.questShards < quest.needShards) {
    if (G.splashT <= 0) {
      toast(`The rune circle needs ${quest.needShards} ember shards — you carry ${G.questShards}. They glow around the ruins.`);
      G.splashT = 5;
    }
    return;
  }
  completeQuest();
}

function updateDiscovery() {
  const focus = G.cart.occupied ? G.cart : G.player;
  for (const lm of LANDMARKS) {
    if (!G.discovered.has(lm.id) && dist(focus.x, focus.y, lm.x, lm.y) < 430) {
      G.discovered.add(lm.id);
      banner(`${lm.icon} ${lm.name}`, lm.blurb);
      sfx.shard();
      announce(`Discovered ${lm.name}. ${lm.blurb}`);
    }
  }
}

// --- Creatures & villagers ----------------------------------------------------
function hitSlime(s, dir) {
  s.hp--; s.flash = 0.18;
  s.kx += Math.cos(dir) * 330; s.ky += Math.sin(dir) * 330;
  sfx.hit();
  burst(s.x, s.y - 16, '#82dd7c', 12, 140);
  if (s.hp <= 0) {
    G.slimesBonked++;
    floater(s.x, s.y - 44, 'Bonked!', '#9fe89a');
    burst(s.x, s.y - 14, '#62c95e', 26, 200);
    if (Math.random() < 0.65) {
      G.coins += 3;
      floater(s.x, s.y - 70, '+3 coins');
      sfx.coin();
    }
    setTimeout(() => { // slimes ooze back after a while
      const spawn = G.world.slimeSpawns[Math.floor(Math.random() * G.world.slimeSpawns.length)];
      s.x = spawn.x; s.y = spawn.y; s.hp = s.maxHp;
    }, 45000);
  }
}

function updateSlimes(dt) {
  const p = G.player;
  for (const s of G.slimes) {
    if (s.hp <= 0) continue;
    s.flash = Math.max(0, s.flash - dt);
    s.touchCd = Math.max(0, s.touchCd - dt);
    s.x += s.kx * dt; s.y += s.ky * dt;
    s.kx *= Math.pow(0.001, dt); s.ky *= Math.pow(0.001, dt);
    const focus = G.cart.occupied ? G.cart : p;
    const d = dist(s.x, s.y, focus.x, focus.y);
    if (d < 360 && d > 6) {
      const hop = 0.55 + Math.abs(Math.sin(G.time * 3.4 + s.seed * 7)) * 0.9;
      const vx = ((focus.x - s.x) / d) * 96 * hop;
      const vy = ((focus.y - s.y) / d) * 96 * hop;
      if (!isWater(s.x + vx * dt, s.y + vy * dt)) { s.x += vx * dt; s.y += vy * dt; }
    }
    collideSolids(s, 20);
    if (!G.cart.occupied && d < 46 && s.touchCd <= 0 && p.hurtT <= 0) {
      p.hp -= 9; p.hurtT = 0.7; s.touchCd = 0.9;
      sfx.hurt();
      floater(p.x, p.y - 92, '-9', '#ff9a9a');
      burst(p.x, p.y - 30, '#e85d5d', 10, 120);
      if (p.hp <= 0) {
        const town = landmarkById('town');
        p.x = town.x; p.y = town.y + 300; p.hp = p.maxHp;
        G.coins = Math.max(0, G.coins - 10);
        banner('You wake at the inn', 'Mayor Brindle dragged you home. (-10 coins)');
        G.camSnap = true;
      }
    }
  }
}

function updateNpcs(dt) {
  for (const npc of G.npcs) {
    npc.speechT = Math.max(0, npc.speechT - dt);
    const d = dist(npc.x, npc.y, npc.tx, npc.ty);
    if (d < 14) {
      npc.speedNow = 0;
      npc.waitT -= dt;
      if (npc.waitT <= 0) {
        npc.waitT = 1.5 + Math.random() * 3.5;
        npc.tx = clamp(npc.homeX + (Math.random() - 0.5) * 560, 80, WORLD.w - 80);
        npc.ty = clamp(npc.homeY + (Math.random() - 0.5) * 460, 80, WORLD.h - 80);
        if (isWater(npc.tx, npc.ty)) { npc.tx = npc.homeX; npc.ty = npc.homeY; }
      }
    } else {
      npc.speedNow = 74;
      npc.dir = angleLerp(npc.dir, Math.atan2(npc.ty - npc.y, npc.tx - npc.x), 1 - Math.pow(0.001, dt));
      npc.walk += dt * 8;
      const nx = npc.x + Math.cos(npc.dir) * 74 * dt;
      const ny = npc.y + Math.sin(npc.dir) * 74 * dt;
      if (!isWater(nx, ny)) { npc.x = nx; npc.y = ny; }
      else { npc.tx = npc.homeX; npc.ty = npc.homeY; }
      collideSolids(npc, 16);
    }
    // Occasional ambient chatter when the player is close.
    if (npc.speechT <= 0 && Math.random() < dt * 0.012 &&
        dist(npc.x, npc.y, G.player.x, G.player.y) < 330) {
      npc.speech = NPC_LINES[Math.floor(Math.random() * NPC_LINES.length)];
      npc.speechT = 3.6;
    }
  }
}

// --- Sky, camera, effects -----------------------------------------------------
function updateSky(dt) {
  G.dayT = (G.dayT + dt / 300) % 1; // a full day in five minutes
  G.weatherT -= dt;
  const focus = G.cart.occupied ? G.cart : G.player;
  const b = biomeAt(focus.x, focus.y);
  if (b === 'snow') G.weather = 'snow';
  else if (G.weatherT <= 0) {
    G.weatherT = 42 + Math.random() * 30;
    G.weather = ['clear', 'clear', 'petals', 'rain'][Math.floor(Math.random() * 4)];
    if (G.weather === 'rain') toast('Rain sweeps in over the vale…');
    if (G.weather === 'petals') toast('A petal breeze drifts through.');
  } else if (G.weather === 'snow') G.weather = 'clear';
}

function updateCamera(dt) {
  const focus = G.cart.occupied ? G.cart : G.player;
  const lookX = G.cart.occupied ? Math.cos(G.cart.angle) * clamp(G.cart.speed, 0, 300) * 0.32 : 0;
  const lookY = G.cart.occupied ? Math.sin(G.cart.angle) * clamp(G.cart.speed, 0, 300) * 0.32 : 0;
  const tx = clamp(focus.x + lookX - vw / 2, 0, Math.max(0, WORLD.w - vw));
  const ty = clamp(focus.y + lookY - vh / 2, 0, Math.max(0, WORLD.h - vh));
  if (G.camSnap || G.mode === 'title') {
    if (G.mode !== 'title' || G.camSnap) { G.cam.x = tx; G.cam.y = ty; }
    if (G.mode === 'title' && !shot) {
      // Slow pan across the town behind the title.
      const town = landmarkById('town');
      G.cam.x = clamp(town.x - 560 + Math.sin(G.time * 0.07) * 190, 0, WORLD.w - vw);
      G.cam.y = clamp(town.y - 380 + Math.cos(G.time * 0.05) * 70, 0, WORLD.h - vh);
    }
    G.camSnap = false;
  } else {
    const k = 1 - Math.pow(0.0005, dt);
    G.cam.x += (tx - G.cam.x) * k;
    G.cam.y += (ty - G.cam.y) * k;
  }
}

function updateEffects(dt) {
  for (const p of G.particles) {
    p.x += p.vx * dt; p.y += p.vy * dt;
    p.vy += 190 * dt; p.vx *= Math.pow(0.2, dt);
    p.life -= dt;
  }
  G.particles = G.particles.filter((p) => p.life > 0);
  for (const f of G.floaters) { f.y -= 42 * dt; f.life -= dt; }
  G.floaters = G.floaters.filter((f) => f.life > 0);
  G.bannerT = Math.max(0, G.bannerT - dt);
  G.toastT = Math.max(0, G.toastT - dt);
}

// --- Frame --------------------------------------------------------------------
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = clamp((now - last) / 1000, 0, 0.05);
  last = now;
  G.time += dt;

  // Global keys.
  if (takePress('m')) { G.mapOpen = !G.mapOpen; if (G.mapOpen) G.paused = false; }
  if (takePress('p') || (takePress('escape') && !G.mapOpen)) {
    if (G.mode === 'play') G.paused = !G.paused;
  }
  if (takePress('escape')) G.mapOpen = false;
  if (takePress('r') && G.mode !== 'title') {
    const keepShot = shot;
    G = newGame();
    if (keepShot) applyShot(G, keepShot); else G.mode = 'play';
    banner('A new errand begins', QUESTS[0].text);
  }
  if (G.mode === 'title' && (takePress('enter') || mouse.clicked)) {
    G.mode = 'play';
    G.camSnap = true;
    banner('✦ Emberfall Town ✦', QUESTS[0].text);
    announce(`Emberfall Vale. ${QUESTS[0].text}`);
    sfx.quest();
  }

  const running = G.mode === 'play' && !G.paused && !G.mapOpen;
  if (running) {
    G.elapsed += dt;
    updatePlayer(dt);
    updateInteract();
    updatePickups();
    updateQuest();
    updateDiscovery();
    updateSlimes(dt);
    updateNpcs(dt);
    updateSky(dt);
  } else if (G.mode === 'title' || G.mode === 'won') {
    updateNpcs(dt);
    if (G.mode === 'won') updateSky(dt * 0.4);
  }
  updateCamera(dt);
  updateEffects(dt);
  updateMusic(dt, G.mode === 'play' && !G.paused);

  drawWorld(ctx, G, vw, vh);
  if (G.mode === 'title') drawTitle(ctx, G, vw, vh);
  else {
    if (G.mapOpen) drawFullMap(ctx, G, vw, vh);
    else drawHud(ctx, G, vw, vh);
    if (G.paused) drawPause(ctx, G, vw, vh);
    if (G.mode === 'won' && !G.mapOpen) drawWin(ctx, G, vw, vh);
  }
  endFrameInput();
}
requestAnimationFrame(frame);
announce('Emberfall Vale. Press Enter to begin the errand.');
