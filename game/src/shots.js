// Screenshot states: ?shot=start|play|map|end&seed=1 stages a rich, honest
// scene from the real game (same world, same HUD) for shots.json renders.
import { landmarkById } from './config.js';

export function parseShot() {
  const params = new URLSearchParams(location.search);
  return { shot: params.get('shot'), seed: Number(params.get('seed')) || 1 };
}

export function applyShot(G, shot) {
  const town = landmarkById('town');
  G.discovered = new Set(['town', 'ruins', 'observatory', 'lighthouse', 'harbor']);
  if (shot === 'start') {
    G.mode = 'title';
    G.dayT = 0.10;                       // fresh morning light
    G.weather = 'petals';
    G.player.x = town.x + 130; G.player.y = town.y + 150; G.player.dir = -0.7;
    G.cart.x = town.x + 430; G.cart.y = town.y + 320; G.cart.angle = 0.65;
    G.cam.x = town.x - 210; G.cam.y = town.y - 320;   // town fills the right side
    G.coins = 12; G.shards = 1;
  } else if (shot === 'play') {
    G.mode = 'play';
    G.dayT = 0.16;
    G.weather = 'petals';
    G.questIdx = 1;                      // Cross the Vale -> harbor route
    G.player.x = town.x + 300; G.player.y = town.y + 190; G.player.dir = 0.55;
    G.cart.x = town.x + 480; G.cart.y = town.y + 365; G.cart.angle = 0.65;
    G.coins = 37; G.shards = 2; G.player.hp = 86;
    G.toast = 'Captain Sora: “Cinnamon and rope — that’s my parcel!”';
    G.toastT = 5;
    // A slime and villagers in frame make the world feel lived in.
    if (G.slimes[0]) { G.slimes[0].x = town.x + 640; G.slimes[0].y = town.y + 150; }
    const spots = [[-60, 170], [140, 130], [300, 40]];
    G.npcs.slice(0, 3).forEach((npc, i) => {
      npc.x = town.x + spots[i][0]; npc.y = town.y + spots[i][1];
      npc.tx = npc.x; npc.ty = npc.y; npc.waitT = 99;
      npc.dir = 0.8 - i * 0.7;
    });
    if (G.npcs[0]) { G.npcs[0].speech = 'The cart is faster than boots, friend!'; G.npcs[0].speechT = 6; }
  } else if (shot === 'map') {
    G.mode = 'play';
    G.mapOpen = true;
    G.dayT = 0.20;
    G.questIdx = 3;                      // relight the lighthouse: a long route
    G.questShards = 5; G.shards = 6; G.coins = 58;
    const ruins = landmarkById('ruins');
    G.player.x = ruins.x + 60; G.player.y = ruins.y + 190;
    G.cart.x = ruins.x + 300; G.cart.y = ruins.y + 320; G.cart.angle = 2.4;
  } else if (shot === 'end') {
    G.mode = 'won';
    G.dayT = 0.47;                       // lantern-lit dusk
    G.weather = 'petals';
    G.questIdx = 6;
    G.lighthouseLit = true;
    G.coins = 164; G.shards = 9; G.slimesBonked = 14; G.elapsed = 754;
    G.player.x = town.x + 40; G.player.y = town.y + 170; G.player.dir = -1.2;
    G.cart.x = town.x + 470; G.cart.y = town.y + 350; G.cart.angle = 0.65;
    for (let i = 0; i < 90; i++) {
      G.particles.push({
        x: town.x + (Math.random() - 0.5) * 900,
        y: town.y + (Math.random() - 0.5) * 560,
        vx: (Math.random() - 0.5) * 40, vy: -30 - Math.random() * 60,
        r: 2.5 + Math.random() * 3.5, life: 2 + Math.random() * 3, maxLife: 5,
        color: ['#ffcf5c', '#ff8a3d', '#7ad48a', '#7ab8e8', '#ef7aa0'][i % 5],
      });
    }
  }
  G.camSnap = true;
}
