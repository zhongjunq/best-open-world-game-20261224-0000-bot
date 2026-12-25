// Emberfall Vale — world constants, landmarks, roads and the quest chain.
// Everything named here is original to this game.

export const WORLD = { w: 4800, h: 3600 };
export const TILE = 64;

// Five landmarks anchor the vale. `icon` is drawn on both maps; `blurb` is
// what the full map shows when you hover the marker.
export const LANDMARKS = [
  { id: 'town',       name: 'Emberfall Town',     x: 1180, y: 2050, icon: '⌂', color: '#ffb347',
    blurb: 'Lantern-lit market town. Mayor Brindle keeps the errand board.' },
  { id: 'ruins',      name: 'Mossveil Ruins',     x: 820,  y: 760,  icon: '♜', color: '#9fd48a',
    blurb: 'A drowned temple in the pinewood. Ember shards hum in the stones.' },
  { id: 'observatory',name: 'Starwatch Observatory', x: 2650, y: 520, icon: '✦', color: '#b8c8ff',
    blurb: 'Astronomer Pell charts the ember comet from the snowline.' },
  { id: 'lighthouse', name: 'Dawnspire Lighthouse',  x: 4250, y: 880, icon: '☀', color: '#ffe28a',
    blurb: 'Its lamp guides gull-boats home across the Brightwater.' },
  { id: 'harbor',     name: 'Gullhaven Harbor',   x: 3950, y: 2720, icon: '⚓', color: '#7ad4e8',
    blurb: 'Salt, rope and loud gulls. Captain Sora waits for her parcel.' },
];
export const landmarkById = (id) => LANDMARKS.find((l) => l.id === id);

// The cart road: one great loop through every landmark, so the whole world
// can be crossed by vehicle, with footpaths as shortcuts.
export const ROAD_LOOP = [
  [1180, 2050], [1500, 1600], [1150, 1100], [820, 760], [1400, 560],
  [2050, 470], [2650, 520], [3300, 620], [3900, 760], [4250, 880],
  [4300, 1500], [4150, 2150], [3950, 2720], [3200, 2900], [2400, 2750],
  [1750, 2500], [1180, 2050],
];
export const FOOTPATHS = [
  [[1180, 2050], [1900, 1900], [2500, 1600], [3100, 1500], [4150, 2150]],
  [[2650, 520], [2700, 1200], [2500, 1600]],
  [[820, 760], [700, 1400], [1180, 2050]],
];

// The errand chain. Each step points the route arrow + minimap dashed line at
// its target; `need` steps also require collecting shards first.
export const QUESTS = [
  { title: 'A Parcel for the Harbor', target: 'town',
    text: 'Pick up Captain Sora’s parcel at the Emberfall market stall.',
    done: 'Parcel tucked under your arm. It smells of cinnamon and rope.' },
  { title: 'Cross the Vale', target: 'harbor',
    text: 'Deliver the parcel to Captain Sora at Gullhaven Harbor. The cart is faster than boots!',
    done: 'Sora laughs, pays in bright coin, and points north: “The ruins are humming again.”' },
  { title: 'Shards in the Mossveil', target: 'ruins', needShards: 5,
    text: 'Gather 5 ember shards scattered around Mossveil Ruins, then stand in the old circle.',
    done: 'Five shards ring like struck bells. The Dawnspire lamp has gone dark — go!' },
  { title: 'Relight the Dawnspire', target: 'lighthouse',
    text: 'Carry the ember fire to Dawnspire Lighthouse and relight its lamp.',
    done: 'The lamp blooms gold across the Brightwater. Pell will want to see this.' },
  { title: 'Show the Astronomer', target: 'observatory',
    text: 'Take the last shard up the snowline to Pell at Starwatch Observatory.',
    done: 'Pell charts a new star and names it after you. One last walk home.' },
  { title: 'Home by Lanternlight', target: 'town',
    text: 'Return to Emberfall Town and ring the market bell.',
    done: 'The whole vale glows. Errand complete, wanderer.' },
];

export const NPC_NAMES = [
  ['Mayor Brindle', '#c96f4a'], ['Wren the Baker', '#e8b04b'], ['Old Tam', '#8a9a5b'],
  ['Captain Sora', '#4a90c9'], ['Pell the Astronomer', '#7a6fc9'], ['Moss the Herbalist', '#5b9a6f'],
  ['Fisher Jun', '#4aa3a2'], ['Cartwright Ada', '#b45a7a'], ['Shepherd Ilo', '#a08a5a'],
  ['Lantern-keeper Rue', '#d48a3a'],
];
export const NPC_LINES = [
  'Fine day for the loop road!', 'Mind the slimes past the pines.',
  'The cart? Ada keeps it by the well. Press E to climb in.',
  'Ember shards sing if you hold them to your ear.',
  'Press M for the big map, friend.', 'Gulls stole my lunch again.',
  'Snow up at Starwatch, desert past the harbor. Pack for both.',
  'Follow the dashed line — it never lies.', 'Shift to sprint, but watch your breath!',
  'Click to swing your walking staff. Slimes hate it.',
];

export const COLORS = {
  ink: '#1c2430', parchment: '#f4e3bb', parchmentDark: '#e2c98f',
  gold: '#ffcf5c', ember: '#ff8a3d', hp: '#e85d5d', stamina: '#7ad48a',
};
