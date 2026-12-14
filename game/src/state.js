// Shared game state. Every module reads and writes through G.
export const G = {
  scene: null, camera: null, renderer: null,
  world: null,         // city data from world.js
  player: null,        // on-foot player (player.js)
  vehicles: [],        // all cars (vehicles.js)
  peds: [],            // pedestrians + cops on foot
  time: 0,             // seconds since start
  dt: 0,
  clock: 9.5,          // in-game hour (0-24)
  cash: 250,
  health: 100,
  armor: 0,
  wanted: 0,           // 0-5 stars
  wantedHeat: 0,       // accumulates toward next star
  lastSeenByCops: -999,
  paused: true,
  started: false,
  state: 'play',       // 'play' | 'down' | 'arrested'
  weapon: 0,           // index into weapons
  ammo: [Infinity, 60, 120, 6],
  messages: [],
  stats: { carsStolen: 0, distance: 0, missions: 0 },
};

export const rand = (a, b) => a + Math.random() * (b - a);
export const randi = (a, b) => Math.floor(rand(a, b + 1));
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const angleDiff = (a, b) => {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
};
export const dist2 = (ax, az, bx, bz) => (ax - bx) ** 2 + (az - bz) ** 2;

// Seeded RNG so the city layout is the same every visit.
export function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function notify(text, secs = 3) {
  G.messages.push({ text, until: G.time + secs });
}
