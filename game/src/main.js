// Palm Haven: entry point, renderer, day/night, spawning and the main loop.
import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { G, rand, pick, notify } from './state.js';
import { initInput, requestLock, endFrame, pressed, mouse } from './input.js';
import { buildWorld, roadPos, CELL, ROAD, N } from './world.js';
import { createPlayer, updatePlayer, updateCamera, exitCar } from './player.js';
import { spawnCar, updateTraffic, syncCarMesh, spawnTrafficNear, removeCar, carCarCollisions, damageCar } from './vehicles.js';
import { spawnPedsAround, updatePeds, damagePlayer } from './peds.js';
import { updatePolice, setWanted } from './police.js';
import { initFx, updateCombat } from './combat.js';
import { initMissions, updateMissions, loadSave, writeSave, resetSave, PLACES, onPackageCollected } from './missions.js';
import { initHud, updateHud } from './hud.js';
import { initAudio, setEngine, setSiren, radioToggle, sfx } from './audio.js';
import { initTouch, isTouchDevice } from './touch.js';

const $ = (id) => document.getElementById(id);

// ---------- renderer / scene ----------
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
// phones and tablets get a lighter setup: lower resolution, smaller shadows, fewer cars and people
const LOW = isTouchDevice();
renderer.setPixelRatio(Math.min(devicePixelRatio, LOW ? 1 : 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.55;
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(68, innerWidth / innerHeight, 0.3, 1400);
G.scene = scene; G.camera = camera; G.renderer = renderer;
scene.fog = new THREE.Fog(0xbfd9ea, 120, 620);

const sky = new Sky(); sky.scale.setScalar(4000); scene.add(sky);
const su = sky.material.uniforms;
su.turbidity.value = 6; su.rayleigh.value = 1.6; su.mieCoefficient.value = 0.006; su.mieDirectionalG.value = 0.85;
const hemi = new THREE.HemisphereLight(0xcfe8ff, 0x6b5b45, 0.9); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff0d8, 2.4);
sun.castShadow = true;
sun.shadow.mapSize.set(LOW ? 1024 : 2048, LOW ? 1024 : 2048);
Object.assign(sun.shadow.camera, { left: -90, right: 90, top: 90, bottom: -90, near: 1, far: 500 });
sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.04;
scene.add(sun, sun.target);
const headlight = new THREE.SpotLight(0xfff2cc, 0, 70, 0.55, 0.5, 1.2);
scene.add(headlight, headlight.target);

addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
});

// ---------- world ----------
G.world = buildWorld(scene);
initFx(scene);
loadSave();
initMissions();
G.onPackage = onPackageCollected;
const startPos = [roadPos(1) + CELL / 2 - 6, roadPos(4) + ROAD / 2 + 2];
createPlayer(startPos[0], startPos[1]);
G.player.camYaw = 0;
initHud();

// parked cars: lots plus curbside
for (const p of G.world.parking) { const c = spawnCar(pick(['sedan', 'suv', 'sports', 'van', 'sedan']), p.x, p.z, p.rot, false); c.driver = 'parked'; c.keep = true; }
for (let k = 0; k < 26; k++) {
  const i = Math.floor(rand(0, N)), j = Math.floor(rand(0, N + 1));
  const alongX = Math.random() < 0.5, side = Math.random() < 0.5 ? 1 : -1;
  const t = rand(0.25, 0.75);
  const x = alongX ? roadPos(i) + CELL * t : roadPos(j) + side * 7.4;
  const z = alongX ? roadPos(j) + side * 7.4 : roadPos(i) + CELL * t;
  const heading = alongX ? (side > 0 ? -Math.PI / 2 : Math.PI / 2) : (side > 0 ? 0 : Math.PI);
  const c = spawnCar(pick(['sedan', 'suv', 'sports', 'taxi', 'van', 'sedan']), x, z, heading, false);
  c.driver = 'parked'; c.keep = true;
}
// a sports car waiting right by the start
{ const c = spawnCar('sports', startPos[0] + 10, roadPos(4) + 7.4, -Math.PI / 2, false); c.driver = 'parked'; c.keep = true; }

// ---------- menus ----------
const menu = $('menu');
function play() {
  initAudio();
  menu.hidden = true; $('hud').hidden = false; $('touch').hidden = false;
  G.paused = false; G.started = true;
  if (G.touch) {
    // full screen and landscape where the browser allows it
    try {
      const fs = document.documentElement.requestFullscreen?.();
      fs?.then?.(() => screen.orientation?.lock?.('landscape').catch(() => {})).catch(() => {});
    } catch { /* not allowed here */ }
  } else requestLock(renderer.domElement);
}
$('play').addEventListener('click', play);
$('reset').addEventListener('click', () => { resetSave(); location.reload(); });
renderer.domElement.addEventListener('click', () => { if (G.started && !G.paused && !mouse.locked) requestLock(renderer.domElement); });
let everLocked = false;
initInput(renderer.domElement, (locked) => {
  if (locked) everLocked = true;
  else if (everLocked && G.started) pause();
});
function pause() { G.paused = true; menu.hidden = false; $('play').textContent = 'Resume'; $('hud').hidden = true; $('touch').hidden = true; writeSave(); }
initTouch({ onPause: pause });
addEventListener('keydown', (e) => { if (e.code === 'Escape' && G.started && !mouse.locked && !G.paused) pause(); else if (e.code === 'Escape' && G.paused && G.started) play(); });
addEventListener('beforeunload', writeSave);
setInterval(() => G.started && writeSave(), 15000);

// ---------- day / night ----------
const sunDir = new THREE.Vector3(), lightDir = new THREE.Vector3();
const dayFog = new THREE.Color(0xbfd9ea), duskFog = new THREE.Color(0xf2a07b), nightFog = new THREE.Color(0x16224a);
const hemiDay = new THREE.Color(0xcfe8ff), hemiNight = new THREE.Color(0x8aa0e0);
const warm = new THREE.Color(0xffe2bf), moonCol = new THREE.Color(0xa8bcff);
scene.background = new THREE.Color(0x0c1638);
const stars = (() => {
  const n = 900, p = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const u = Math.random() * Math.PI * 2, v = Math.random() * 0.45 + 0.05;
    p[i * 3] = Math.cos(u) * Math.cos(v) * 1200; p[i * 3 + 1] = Math.sin(v) * 1200; p[i * 3 + 2] = Math.sin(u) * Math.cos(v) * 1200;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const m = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 2, sizeAttenuation: false, transparent: true, fog: false, depthWrite: false }));
  m.renderOrder = -1; scene.add(m); return m;
})();
function updateSky() {
  const h = G.clock;
  const ang = ((h - 6) / 24) * Math.PI * 2; // sunrise 6, sunset 18
  const elev = Math.sin(ang);
  sunDir.set(Math.cos(ang) * 0.8, elev, 0.35).normalize();
  su.sunPosition.value.copy(sunDir);
  const day = THREE.MathUtils.smoothstep(elev, -0.1, 0.22);
  const dusk = Math.max(0, 1 - Math.abs(elev) / 0.25) * 0.9;
  const night = 1 - day;
  // the key light is the sun by day and the moon by night
  const isSun = elev > -0.04;
  lightDir.copy(sunDir); if (!isSun) lightDir.set(-sunDir.x, -sunDir.y, sunDir.z).normalize();
  sun.intensity = isSun ? 0.4 + 2.2 * day : 0.75 * night;
  sun.color.copy(isSun ? warm : moonCol);
  if (isSun) sun.color.lerp(duskFog, dusk * 0.5);
  hemi.intensity = 0.75 + day * 0.4;
  hemi.color.copy(hemiNight).lerp(hemiDay, day);
  renderer.toneMappingExposure = 0.5 + day * 0.07;
  sky.visible = elev > -0.05;
  stars.visible = night > 0.4;
  stars.material.opacity = Math.min(1, (night - 0.4) * 2);
  scene.fog.color.copy(nightFog).lerp(dayFog, day).lerp(duskFog, dusk * 0.6);
  for (const m of G.world.windowMats) m.emissiveIntensity = night * 1.1;
  G.world.lampMat.emissiveIntensity = night * 3;
  su.rayleigh.value = 0.6 + day * 1.2;
  G.night = night;
  return day;
}

// ---------- spawning / cleanup ----------
let spawnT = 0;
function population() {
  const px = G.player.pos.x, pz = G.player.pos.z;
  const traffic = G.vehicles.filter((v) => v.driver === 'npc');
  for (const v of [...G.vehicles]) {
    const d = Math.hypot(v.x - px, v.z - pz);
    if (v === G.player.car || v.keep) continue;
    if ((v.driver === 'npc' && d > 220) || (!v.driver && d > 200) || (v.dead && d > 120 && G.time - v.deadAt > 20)) removeCar(v);
  }
  if (traffic.length < (LOW ? 16 : 26)) spawnTrafficNear(px, pz, 60, 190);
  const peds = G.peds.filter((p) => !p.cop).length;
  if (peds < (LOW ? 26 : 45)) spawnPedsAround(px, pz, 3);
}

// ---------- death / arrest ----------
function respawn() {
  const arrested = G.state === 'arrested';
  if (G.player.car) exitCar(G.player, true);
  const at = arrested ? [roadPos(3) + 30, roadPos(6) + ROAD / 2 + 2] : [PLACES.hospital[0] + 4, PLACES.hospital[1]];
  G.player.pos.set(at[0], 0.25, at[1]);
  G.cash = Math.max(0, G.cash - (arrested ? 200 : 100));
  if (arrested) { G.ammo = [Infinity, 0, 0, 0]; G.weapon = 0; }
  G.health = 100; G.armor = 0; setWanted(0); G.state = 'play';
  for (const p of [...G.peds]) if (p.cop) { scene.remove(p.mesh); G.peds.splice(G.peds.indexOf(p), 1); }
  for (const v of [...G.vehicles]) if (v.police && v.driver === 'cop') removeCar(v);
  notify(arrested ? 'Released from Palm Haven PD. Fine: $200' : 'Patched up at Bayview General. Bill: $100', 4);
}

// ---------- main loop ----------
let last = performance.now(), showBig = false, frameT = 0;
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (G.paused) { renderer.render(scene, camera); endFrame(); return; }
  step(dt);
  frameT += dt;
  if (frameT > 0.05) { updateHud(showBig); frameT = 0; }
  renderer.render(scene, camera);
  endFrame();
}
function step(dt) {
  G.dt = dt; G.time += dt;
  G.clock = (G.clock + dt / 40) % 24;
  const pl = G.player;

  if (pressed.has('KeyM')) showBig = !showBig;
  if (pressed.has('KeyR')) { const s = radioToggle(); if (s) notify('Radio: ' + s, 2); }
  if (pressed.has('KeyP')) { pause(); try { document.exitPointerLock(); } catch {} }

  updatePlayer(dt);
  updateTraffic(dt);
  updatePolice(dt);
  carCarCollisions((A, B, imp) => {
    if (imp > 7) { damageCar(A, (imp - 5) * 0.9); damageCar(B, (imp - 5) * 0.9); }
    const pc = pl.car;
    if (pc && (A === pc || B === pc) && imp > 4) {
      const other = A === pc ? B : A;
      sfx('crash', Math.min(1, imp / 25)); G.shake = Math.min(1, imp / 20);
      if (other.police) setWanted(Math.max(G.wanted, 1)), (G.lastSeenByCops = G.time);
      else if (imp > 10 && other.driver === 'npc') G.wantedHeat += 0.15;
    }
  });
  updatePeds(dt);
  updateCombat(dt);
  updateMissions(dt);

  // player on foot hit by a moving car
  if (!pl.car && G.state === 'play') {
    for (const c of G.vehicles) {
      const sp = Math.hypot(c.vx, c.vz);
      if (sp < 5) continue;
      const dx = pl.pos.x - c.x, dz = pl.pos.z - c.z;
      const fx = Math.sin(c.heading), fz = Math.cos(c.heading);
      if (Math.abs(dx * fx + dz * fz) < c.spec.l / 2 + 0.4 && Math.abs(dx * fz - dz * fx) < c.spec.w / 2 + 0.4) {
        damagePlayer(sp * 1.4);
        pl.pos.x += c.vx * 0.15; pl.pos.z += c.vz * 0.15; pl.vy = 5;
        c.vx *= 0.6; c.vz *= 0.6;
      }
    }
  }
  if (pl.car && pl.car.dead && G.state === 'play') damagePlayer(100);
  if ((G.arrestT || 0) > 1.5 && G.state === 'play') {
    G.state = 'arrested'; G.stateT = 0; G.arrestT = 0;
    if (G.player.car) exitCar(G.player, true);
  }
  if (G.state !== 'play') {
    G.stateT = (G.stateT || 0) + dt;
    const big = G.state === 'down' ? 'HOSPITALIZED' : 'ARRESTED';
    if (!G.banner || G.banner.big !== big) G.banner = { big, small: G.banner?.big === 'MISSION FAILED' && G.banner.until > G.time ? 'Mission failed' : '', until: G.time + 3.6, good: false };
    if (G.stateT > 3.5) respawn();
  }

  spawnT -= dt;
  if (spawnT <= 0) { population(); spawnT = 0.25; }

  for (const c of G.vehicles) syncCarMesh(c, dt);
  updateCamera(dt);

  // lights follow the player
  updateSky();
  sun.position.set(pl.pos.x + lightDir.x * 200, Math.max(30, lightDir.y * 200), pl.pos.z + lightDir.z * 200);
  sun.target.position.set(pl.pos.x, 0, pl.pos.z);
  const pc = pl.car;
  for (const c of G.vehicles) {
    if (c.dead) continue;
    c.mesh.userData.lightFront.emissiveIntensity = 0.3 + G.night * 2.5;
    c.mesh.userData.lightBack.emissiveIntensity = 0.4 + G.night * 1.5 + (c.speed < -0.1 ? 1 : 0);
  }
  if (pc && !pc.dead) {
    headlight.intensity = G.night * 140;
    headlight.position.set(pc.x + Math.sin(pc.heading) * 2.4, 1.1, pc.z + Math.cos(pc.heading) * 2.4);
    headlight.target.position.set(pc.x + Math.sin(pc.heading) * 20, 0, pc.z + Math.cos(pc.heading) * 20);
  } else headlight.intensity = 0;

  // audio
  setEngine(!!pc && !pc.dead, pc ? pc.speed : 0, pc ? pc.spec.top : 1);
  let sirenVol = 0;
  for (const c of G.vehicles) if (c.siren && c.driver) sirenVol = Math.max(sirenVol, 1 - Math.hypot(c.x - pl.pos.x, c.z - pl.pos.z) / 120);
  setSiren(sirenVol);

}
G.clock = 16.8;
updateSky();
updateCamera(1);
$('loading').hidden = true;
menu.hidden = false;
requestAnimationFrame(loop);

// hooks for automated checks: inspect state, advance the simulation without rendering
window.__palm = G;
window.__palmStep = (secs) => { for (let t = 0; t < secs; t += 1 / 30) { step(1 / 30); endFrame(); } updateHud(showBig); };
