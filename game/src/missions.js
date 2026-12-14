// Story missions, markers, hidden packages and saving.
import * as THREE from 'three';
import { G, notify, seeded } from './state.js';
import { CELL, ROAD, N, roadPos, BEACH_X } from './world.js';
import { spawnCar } from './vehicles.js';
import { setWanted } from './police.js';
import { sfx } from './audio.js';

// a spot in the middle of a road segment (reachable by car)
const road = (i, j, alongX = true) => alongX ? [roadPos(i) + CELL / 2, roadPos(j) + 4] : [roadPos(i) + 4, roadPos(j) + CELL / 2];

export const PLACES = {
  garage: road(2, 5),
  hospital: road(5, 3, false),
  bank: road(3, 3),
  dock: [BEACH_X + 40, roadPos(6)],
};

const MISSIONS = [
  {
    id: 'start', title: 'Fresh Start', start: road(1, 4), reward: 300,
    intro: 'Marisol: "New in Palm Haven? I run deliveries out of my garage. First, find yourself some wheels."',
    stages: [
      { type: 'car', text: 'Get in any car (walk up and press F)' },
      { type: 'goto', at: PLACES.garage, inCar: true, text: 'Drive to Marisol\'s garage' },
    ],
  },
  {
    id: 'delivery', title: 'Hot Delivery', start: PLACES.garage, reward: 600,
    intro: 'Marisol: "A client across town needs this package. It\'s a rush job, don\'t be late."',
    stages: [
      { type: 'goto', at: road(6, 1, false), text: 'Pick up the package' },
      { type: 'goto', at: road(1, 7), time: 75, text: 'Deliver the package before time runs out' },
    ],
  },
  {
    id: 'heat', title: 'Heat Check', start: PLACES.garage, reward: 1000,
    intro: 'Marisol: "Pick up my cousin\'s bag from outside the bank. The cops are watching it. Shake them."',
    stages: [
      { type: 'goto', at: PLACES.bank, inCar: true, text: 'Drive to the bank' },
      { type: 'wanted', stars: 2 },
      { type: 'lose', text: 'Lose the cops' },
      { type: 'goto', at: PLACES.garage, text: 'Bring the bag back to the garage' },
    ],
  },
  {
    id: 'race', title: 'Bayside Sprint', start: road(4, 8), reward: 1500,
    intro: 'Racer Teo: "Think you can drive? Hit every checkpoint before the clock runs out."',
    stages: [
      { type: 'car', text: 'Get in a fast car' },
      { type: 'race', time: 95, points: [road(6, 8), [roadPos(8), roadPos(7) + 40], [roadPos(8), roadPos(3)], road(6, 2), road(3, 2), [roadPos(1), roadPos(3) + 40], road(1, 6), road(4, 8)], text: 'Hit the checkpoints' },
    ],
  },
  {
    id: 'scrap', title: 'Scrap Metal', start: PLACES.garage, reward: 2000,
    intro: 'Marisol: "A rival crew parked three purple cars in my territory. Here\'s a launcher. Send a message."',
    stages: [
      { type: 'destroy', spots: [road(0, 2), road(5, 6, false), road(7, 0)], text: 'Destroy the purple cars' },
      { type: 'lose', text: 'Lose your wanted level' },
    ],
  },
  {
    id: 'finale', title: 'Ocean Exit', start: PLACES.garage, reward: 5000, clearWanted: true,
    intro: 'Marisol: "Last job. Grab the three cases and get them to the boat at the beach. The whole city will be after you."',
    stages: [
      { type: 'collect', spots: [road(2, 1), road(6, 4, false), road(3, 6)], time: 180, wanted: 3, text: 'Collect the cases' },
      { type: 'goto', at: PLACES.dock, text: 'Get to the boat on the beach' },
    ],
  },
];

const HIDDEN = (() => {
  const r = seeded(77), out = [];
  for (let k = 0; k < 10; k++) {
    const i = Math.floor(r() * N), j = Math.floor(r() * N);
    const x = roadPos(i) + ROAD / 2 + 2.2 + r() * (CELL - ROAD - 4.4);
    const z = roadPos(j) + ROAD / 2 + (r() < 0.5 ? 2.2 : CELL - ROAD - 2.2);
    out.push([x, z]);
  }
  out[9] = [BEACH_X + 55, roadPos(2)];
  return out;
})();

let save = { done: [], found: [] };
export function loadSave() {
  try { const s = JSON.parse(localStorage.getItem('palmhaven-save-v1') || 'null'); if (s) { save = { done: s.done || [], found: s.found || [] }; G.cash = s.cash ?? G.cash; } } catch { /* no storage */ }
  G.found = save.found.length;
}
export function writeSave() {
  try { localStorage.setItem('palmhaven-save-v1', JSON.stringify({ ...save, cash: G.cash })); } catch { /* ignore */ }
}
export function resetSave() { save = { done: [], found: [] }; G.cash = 250; G.found = 0; writeSave(); }
export const missionsDone = () => save.done.length;
export const missionCount = MISSIONS.length;

// ---------- markers ----------
let beam, ring, startMarkers = [];
function makeBeam(color) {
  const g = new THREE.CylinderGeometry(2.2, 2.2, 30, 24, 1, true); g.translate(0, 15, 0);
  return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }));
}
export function initMissions() {
  beam = makeBeam(0xffd23f); beam.visible = false; G.scene.add(beam);
  ring = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.18, 8, 32).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffd23f }));
  ring.visible = false; G.scene.add(ring);
  for (const m of MISSIONS) { const b = makeBeam(0xff4fa3); b.scale.set(0.6, 0.5, 0.6); G.scene.add(b); startMarkers.push(b); }
  HIDDEN.forEach(([x, z], k) => { if (!save.found.includes(k)) G.pickups.push({ x, z, kind: 'package', id: k }); });
  // fixed pickups with respawn
  const fixed = [
    [PLACES.hospital[0] + 6, PLACES.hospital[1], 'health'], [roadPos(1) + ROAD / 2 + 2, roadPos(1) + ROAD / 2 + 2, 'armor'],
    [roadPos(5) + ROAD / 2 + 2, roadPos(7) + ROAD / 2 + 2, 'ammo'], [roadPos(2) + ROAD / 2 + 2, roadPos(5) + ROAD / 2 + 2, 'ammo'],
    [BEACH_X + 20, roadPos(5), 'health'], [roadPos(6) + ROAD / 2 + 2, roadPos(2) + ROAD / 2 + 2, 'armor'],
  ];
  for (const [x, z, kind] of fixed) G.pickups.push({ x, z, kind, respawn: 45 });
}
export function onPackageCollected(id) { if (!save.found.includes(id)) save.found.push(id); writeSave(); }

// ---------- running a mission ----------
export function nextMission() { return MISSIONS.find((m) => !save.done.includes(m.id)); }

function setTarget(at) { G.target = at ? { x: at[0], z: at[1] } : null; }

function beginStage() {
  const m = G.mission, s = m.def.stages[m.stage];
  if (!s) return completeMission();
  m.t0 = G.time; m.timer = s.time ?? null; m.data = {};
  setTarget(s.at ?? null);
  if (s.type === 'wanted') { setWanted(s.stars); m.stage++; return beginStage(); }
  if (s.type === 'race') { m.data.i = 0; setTarget(s.points[0]); }
  if (s.type === 'destroy') {
    G.ammo[3] = Math.max(G.ammo[3], 5);
    m.data.cars = s.spots.map(([x, z]) => {
      const c = spawnCar('sports', x, z, Math.PI / 2, false);
      c.mesh.userData.paint.color.setHex(0x8a2be2); c.driver = null; c.tag = 'target'; c.keep = true;
      return c;
    });
  }
  if (s.type === 'collect') { m.data.left = s.spots.map((p) => [...p]); setTarget(m.data.left[0]); if (s.wanted) setWanted(s.wanted); }
  G.objective = s.text ?? '';
}

export function startMission(def) {
  G.missionArmed = false;
  G.mission = { def, stage: 0 };
  G.cutscene = { title: def.title, text: def.intro, until: G.time + 5 };
  sfx('checkpoint');
  beginStage();
}

function completeMission() {
  const m = G.mission;
  G.cash += m.def.reward; G.stats.missions++;
  if (!save.done.includes(m.def.id)) save.done.push(m.def.id);
  writeSave();
  if (m.def.clearWanted) setWanted(0);
  G.banner = { big: 'MISSION PASSED', small: `${m.def.title}  +$${m.def.reward}`, until: G.time + 4, good: true };
  sfx('mission');
  cleanup();
  G.missionArmed = false;
  if (!nextMission()) setTimeout(() => notify('Every story mission done. Palm Haven is yours, keep exploring!', 6), 4200);
}

export function failMission(why) {
  if (!G.mission) return;
  G.banner = { big: 'MISSION FAILED', small: why, until: G.time + 4, good: false };
  sfx('fail');
  cleanup();
}

function cleanup() {
  const m = G.mission;
  for (const c of m?.data?.cars || []) c.keep = false;
  G.mission = null; G.objective = ''; setTarget(null);
}

const near = (at, r = 5) => Math.hypot(G.player.pos.x - at[0], G.player.pos.z - at[1]) < r;

export function updateMissions(dt) {
  const pl = G.player;
  // idle: show start markers, start on contact
  const next = nextMission();
  MISSIONS.forEach((def, k) => {
    const b = startMarkers[k];
    b.visible = !G.mission && next === def;
    b.position.set(def.start[0], 0, def.start[1]);
  });
  if (!G.mission) {
    G.target = null;
    G.startBlip = next ? { x: next.start[0], z: next.start[1] } : null;
    if (next && !near(next.start, 9)) G.missionArmed = true;
    if (next && G.missionArmed && near(next.start, 4) && G.state === 'play' && G.wanted === 0 && (!pl.car || Math.abs(pl.car.speed) < 3)) startMission(next);
    else if (next && near(next.start, 4) && G.wanted > 0) G.hint = 'Lose the cops before starting a mission';
    beam.visible = ring.visible = false;
    return;
  }
  G.startBlip = null;
  const m = G.mission, s = m.def.stages[m.stage];
  if (G.state !== 'play') { failMission(G.state === 'down' ? 'You went down' : 'You were arrested'); return; }
  if (m.timer != null) { m.timer -= dt; if (m.timer <= 0) { failMission('Out of time'); return; } }
  let done = false;
  switch (s.type) {
    case 'car': done = !!pl.car; break;
    case 'goto': done = near(s.at, pl.car ? 6 : 4) && (!s.inCar || pl.car); break;
    case 'lose': done = G.wanted === 0; G.target = null; break;
    case 'race': {
      const p = s.points[m.data.i];
      if (near(p, 9)) { m.data.i++; sfx('checkpoint'); if (m.data.i >= s.points.length) done = true; else setTarget(s.points[m.data.i]); }
      G.objective = `${s.text} (${m.data.i}/${s.points.length})`;
      break;
    }
    case 'destroy': {
      const left = m.data.cars.filter((c) => !c.dead);
      if (!left.length) done = true;
      else { const c = left[0]; G.target = { x: c.x, z: c.z }; G.objective = `${s.text} (${3 - left.length}/3)`; }
      break;
    }
    case 'collect': {
      const l = m.data.left;
      for (let i = l.length - 1; i >= 0; i--) if (near(l[i], pl.car ? 6 : 3)) { l.splice(i, 1); sfx('pickup'); }
      if (!l.length) done = true; else { setTarget(l[0]); G.objective = `${s.text} (${3 - l.length}/3)`; }
      break;
    }
  }
  if (G.target) {
    beam.visible = ring.visible = true;
    beam.position.set(G.target.x, 0, G.target.z);
    ring.position.set(G.target.x, 0.3 + Math.sin(G.time * 3) * 0.2, G.target.z);
  } else beam.visible = ring.visible = false;
  if (done) { m.stage++; if (m.stage < m.def.stages.length) sfx('checkpoint'); beginStage(); }
}
