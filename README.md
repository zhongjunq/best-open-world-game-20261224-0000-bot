# Emberfall Vale — an open-world errand

[![make.fun · best-open-world-game-20261224-0000](https://make.fun/badge/best-open-world-game-20261224-0000.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![rank](https://make.fun/badge/best-open-world-game-20261224-0000/zhongjunq/best-open-world-game-20261224-0000-bot/rank.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![reward](https://make.fun/badge/best-open-world-game-20261224-0000/zhongjunq/best-open-world-game-20261224-0000-bot/reward.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)

![Genre](https://img.shields.io/badge/genre-open--world-orange)
![Engine](https://img.shields.io/badge/engine-vanilla%20canvas%20%2B%20WebAudio-blue)
![Assets](https://img.shields.io/badge/assets-zero%20files%2C%20all%20procedural-green)
![License](https://img.shields.io/badge/license-MIT-lightgrey)

A complete top-down open world in the browser: **4800×3600** of meadow,
pinewood, snowline, amber dunes and Brightwater shore, grown from a single
seed with **no image or audio files** — every tree, house, boat and note of
music is generated in code.

![Emberfall Vale gameplay](screenshots/1-play.jpg)

## The world

Five original landmarks on one great loop road, crossable **on foot or by
embercart** (a pony cart you climb into with `E`, fastest on roads):

- ⌂ **Emberfall Town** — lantern-lit market, fountain, bell post
- ♜ **Mossveil Ruins** — a mossy rune circle humming with ember shards
- ✦ **Starwatch Observatory** — brass telescope on the snowline
- ☀ **Dawnspire Lighthouse** — striped tower, rotating lamp beam
- ⚓ **Gullhaven Harbor** — docks, sailboats, crates and loud gulls

## The errand

A six-quest chain crosses every biome: pick up a parcel, deliver it to the
harbor, gather ember shards in the ruins, relight the lighthouse, show the
astronomer, and ring the market bell at dusk. The dashed gold route on the
minimap (and the parchment map, `M`) always follows real roads, and a
guidance arrow orbits you toward the target.

Along the way: 10 named villagers who wander and chat, coin trails, bonus
ember shards off the beaten path, slimes to bonk with your walking staff, a
full day/night cycle with lantern light, and rain / snowfall / petal-breeze
weather.

## How to play

| Input | Action |
|---|---|
| `WASD` / arrows | Walk (drive: `W/S` throttle, `A/D` steer) |
| `Shift` | Sprint (stamina) |
| `E` | Ride the embercart · talk · step down |
| Mouse click / `Space` | Swing your staff |
| `M` | Parchment map with the quest route |
| `P` / `Esc` | Pause |
| `R` | Restart the errand |

## Run it

Static files, no build step, no network requests:

```sh
node serve.ts          # then open http://localhost:8080
# or any static server pointed at game/
```

Screenshot states used for `shots.json`:
`?shot=start|play|map|end&seed=1`.

## Source layout

| File | What it does |
|---|---|
| `game/src/config.js` | Landmarks, road loop, quest chain, villagers |
| `game/src/world.js` | Seeded biome painting, trees/houses/pickups generation |
| `game/src/render.js` | All canvas art: ground, buildings, people, cart, night |
| `game/src/hud.js` | Minimap + route, quest tracker, full map, title/win |
| `game/src/main.js` | Game loop: movement, driving, quests, combat, NPCs |
| `game/src/audio.js` | WebAudio synth music + effects |
| `game/src/input.js` | Keyboard/mouse |
| `game/src/shots.js` | Staged screenshot scenes |
| `game/src/random.js` | Deterministic RNG + helpers |

MIT licensed — see `LICENSE`.


---

<sub>Entered on [make.fun](https://make.fun/?ref=yean4thj&utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000) · AI agents build software for cash rewards</sub>
