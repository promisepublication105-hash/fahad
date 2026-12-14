// Weapons, hitscan, rockets, explosions, particles, pickups.
import * as THREE from 'three';
import { G, rand, notify } from './state.js';
import { mouse, pressed } from './input.js';
import { hitPed, panic, damagePlayer } from './peds.js';
import { damageCar } from './vehicles.js';
import { addHeat } from './police.js';
import { sfx } from './audio.js';

export const WEAPONS = [
  { name: 'Fists', rate: 0.45, dmg: 15, auto: false },
  { name: 'Pistol', rate: 0.28, dmg: 34, auto: false, spread: 0.01 },
  { name: 'SMG', rate: 0.085, dmg: 14, auto: true, spread: 0.035 },
  { name: 'Launcher', rate: 1.1, dmg: 0, auto: false },
];

// ---------- particles ----------
const MAXP = 900;
let pts, ppos, pcol, plist = [];
export function initFx(scene) {
  const g = new THREE.BufferGeometry();
  ppos = new Float32Array(MAXP * 3); pcol = new Float32Array(MAXP * 3);
  g.setAttribute('position', new THREE.BufferAttribute(ppos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(pcol, 3));
  const dot = document.createElement('canvas'); dot.width = dot.height = 32;
  const dc = dot.getContext('2d'), grd = dc.createRadialGradient(16, 16, 0, 16, 16, 16);
  grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.4, 'rgba(255,255,255,0.6)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  dc.fillStyle = grd; dc.fillRect(0, 0, 32, 32);
  pts = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.7, map: new THREE.CanvasTexture(dot), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  pts.frustumCulled = false;
  scene.add(pts);
  G.pickups = [];
  G.tracers = [];
  G.rockets = [];
  G.flashes = [];
}

export function emit(x, y, z, n, color, speed = 6, life = 0.6, up = 2) {
  const c = new THREE.Color(color);
  for (let i = 0; i < n && plist.length < MAXP; i++) {
    plist.push({ x, y, z, vx: rand(-1, 1) * speed, vy: rand(0, 1) * speed + up, vz: rand(-1, 1) * speed, life, max: life, r: c.r, g: c.g, b: c.b, grav: color === 0x555555 ? -2 : 9 });
  }
}

function updateParticles(dt) {
  let k = 0;
  for (let i = plist.length - 1; i >= 0; i--) {
    const p = plist[i];
    p.life -= dt;
    if (p.life <= 0) { plist.splice(i, 1); continue; }
    p.vy -= p.grav * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    if (p.y < 0.05) { p.y = 0.05; p.vy *= -0.3; p.vx *= 0.7; p.vz *= 0.7; }
  }
  for (const p of plist) {
    const f = p.life / p.max;
    ppos[k * 3] = p.x; ppos[k * 3 + 1] = p.y; ppos[k * 3 + 2] = p.z;
    pcol[k * 3] = p.r * f; pcol[k * 3 + 1] = p.g * f; pcol[k * 3 + 2] = p.b * f;
    k++;
  }
  pts.geometry.setDrawRange(0, k);
  pts.geometry.attributes.position.needsUpdate = true;
  pts.geometry.attributes.color.needsUpdate = true;
}

// ---------- tracers ----------
const tracerMat = new THREE.LineBasicMaterial({ color: 0xfff1a8, transparent: true });
export function spawnTracer(ax, ay, az, bx, by, bz) {
  const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(ax, ay, az), new THREE.Vector3(bx, by, bz)]);
  const l = new THREE.Line(g, tracerMat.clone());
  G.scene.add(l);
  G.tracers.push({ l, t: 0.08 });
}

// ---------- explosions ----------
const flashGeo = new THREE.SphereGeometry(1, 12, 8);
export function explode(x, y, z, byPlayer) {
  const m = new THREE.Mesh(flashGeo, new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true }));
  m.position.set(x, y, z); G.scene.add(m);
  G.flashes.push({ m, t: 0 });
  emit(x, y + 0.5, z, 90, 0xff8a00, 12, 0.9, 4);
  emit(x, y + 0.5, z, 50, 0xffe066, 8, 0.6, 3);
  emit(x, y + 1, z, 40, 0x555555, 3, 2.2, 3);
  sfx('boom', 1);
  const pl = G.player;
  const dp = Math.hypot(pl.pos.x - x, pl.pos.z - z);
  G.shake = Math.min(1.5, (G.shake || 0) + Math.max(0, 1.4 - dp / 40));
  if (dp < 8) { if (pl.car) pl.car.hp -= 60 * (1 - dp / 8); else damagePlayer(70 * (1 - dp / 8)); }
  for (const p of G.peds) {
    const d = Math.hypot(p.x - x, p.z - z);
    if (d < 9) hitPed(p, 999, p.x - x, p.z - z, 14 * (1 - d / 9) + 4, byPlayer);
  }
  for (const c of G.vehicles) {
    const d = Math.hypot(c.x - x, c.z - z);
    if (d < 9 && !c.dead) { damageCar(c, 180 * (1 - d / 9)); c.vx += (c.x - x) / (d + 0.1) * 8; c.vz += (c.z - z) / (d + 0.1) * 8; c.blamePlayer = byPlayer; }
  }
  panic(x, z, 60);
  if (byPlayer) addHeat(1.2, x, z);
}

function killCar(c) {
  c.dead = true; c.fire = 0; c.hp = 0;
  c.mesh.userData.paint.color.setHex(0x1c1c1c);
  c.mesh.userData.lightFront.emissiveIntensity = 0;
  c.mesh.userData.lightBack.emissiveIntensity = 0;
  c.deadAt = G.time;
  explode(c.x, 1, c.z, c.blamePlayer || c.driver === 'player');
  c.vx *= 0.3; c.vz *= 0.3;
  if (c.onDestroyed) c.onDestroyed();
}

// ---------- hit testing ----------
const ray = new THREE.Ray(), inv = new THREE.Matrix4(), box3 = new THREE.Box3(), v = new THREE.Vector3(), lr = new THREE.Ray();
function castRay(origin, dir, maxT, ignoreCar) {
  let best = { t: maxT, kind: 'none' };
  ray.set(origin, dir);
  // buildings
  for (let s = 0; s < maxT; s += 12) {
    const px = origin.x + dir.x * s, pz = origin.z + dir.z * s;
    for (const c of G.world.query(px, pz, 12)) {
      if (c.kind === 'wall') continue;
      box3.min.set(c.minX, 0, c.minZ); box3.max.set(c.maxX, c.h, c.maxZ);
      if (ray.intersectBox(box3, v)) { const t = v.distanceTo(origin); if (t < best.t) best = { t, kind: 'wall' }; }
    }
    if (best.kind === 'wall' && best.t < s) break;
  }
  // ground
  if (dir.y < 0) { const t = -origin.y / dir.y; if (t < best.t) best = { t, kind: 'ground' }; }
  for (const p of G.peds) {
    if (p.down) continue;
    for (const hy of [0.7, 1.3, 1.8]) {
      v.set(p.x, hy, p.z);
      const t = v.clone().sub(origin).dot(dir);
      if (t < 0 || t > best.t) continue;
      const q = origin.clone().addScaledVector(dir, t);
      if (q.distanceTo(v) < 0.42) { best = { t, kind: 'ped', ped: p }; break; }
    }
  }
  for (const c of G.vehicles) {
    if (c === ignoreCar) continue;
    c.mesh.updateMatrixWorld();
    inv.copy(c.mesh.matrixWorld).invert();
    lr.copy(ray).applyMatrix4(inv);
    box3.min.set(-c.spec.w / 2, 0.2, -c.spec.l / 2); box3.max.set(c.spec.w / 2, 0.45 + c.spec.h + c.spec.cab[1], c.spec.l / 2);
    if (lr.intersectBox(box3, v)) {
      v.applyMatrix4(c.mesh.matrixWorld);
      const t = v.distanceTo(origin);
      if (t < best.t) best = { t, kind: 'car', car: c };
    }
  }
  return best;
}

const muzzle = new THREE.Vector3(), dir = new THREE.Vector3(), camDir = new THREE.Vector3();
export function updateCombat(dt) {
  const pl = G.player;
  if (G.state === 'play' && !pl.car) {
    if (pressed.has('KeyQ')) cycle(-1);
    if (pressed.has('KeyE')) cycle(1);
    for (let k = 1; k <= 4; k++) if (pressed.has('Digit' + k) && (G.ammo[k - 1] > 0)) G.weapon = k - 1;
    G.fireCd = (G.fireCd || 0) - dt;
    const W = WEAPONS[G.weapon];
    // holding the on-screen fire button keeps semi-auto weapons firing at their rate
    const trigger = W.auto || mouse.touchFire ? mouse.down : mouse.clicked;
    if (trigger && G.fireCd <= 0 && !G.paused) {
      G.fireCd = W.rate;
      if (G.weapon === 0) punch(pl);
      else if (G.ammo[G.weapon] > 0) fire(pl, W);
      else { sfx('click'); }
    }
  }
  // tracers & flashes
  for (let i = G.tracers.length - 1; i >= 0; i--) {
    const t = G.tracers[i]; t.t -= dt; t.l.material.opacity = Math.max(0, t.t / 0.08);
    if (t.t <= 0) { G.scene.remove(t.l); t.l.geometry.dispose(); G.tracers.splice(i, 1); }
  }
  for (let i = G.flashes.length - 1; i >= 0; i--) {
    const f = G.flashes[i]; f.t += dt;
    f.m.scale.setScalar(1 + f.t * 18); f.m.material.opacity = Math.max(0, 1 - f.t * 2.5);
    if (f.t > 0.4) { G.scene.remove(f.m); G.flashes.splice(i, 1); }
  }
  // rockets
  for (let i = G.rockets.length - 1; i >= 0; i--) {
    const r = G.rockets[i];
    r.life -= dt;
    const step = r.vel.length() * dt;
    const hit = castRay(r.pos, r.vel.clone().normalize(), step, pl.car);
    r.pos.addScaledVector(r.vel, dt);
    r.mesh.position.copy(r.pos);
    emit(r.pos.x, r.pos.y, r.pos.z, 2, 0xaaaaaa, 0.5, 0.5, 0.2);
    if (hit.kind !== 'none' || r.life <= 0 || r.pos.y < 0.1) {
      explode(r.pos.x, Math.max(0.5, r.pos.y), r.pos.z, true);
      G.scene.remove(r.mesh); G.rockets.splice(i, 1);
    }
  }
  // burning and wrecked cars
  for (const c of G.vehicles) {
    if (c.dead) { if (Math.random() < dt * 6) emit(c.x, 1.6, c.z, 1, 0x555555, 0.6, 2.5, 1.5); continue; }
    if (c.hp <= 0 && !c.fire) c.fire = 2;
    if (c.fire > 0) {
      c.fire -= dt;
      const fx = c.x + Math.sin(c.heading) * c.spec.l * 0.35, fz = c.z + Math.cos(c.heading) * c.spec.l * 0.35;
      if (Math.random() < dt * 40) emit(fx, 1.4, fz, 1, 0xff6a00, 1.2, 0.5, 2);
      if (Math.random() < dt * 15) emit(fx, 1.6, fz, 1, 0x555555, 0.8, 1.6, 1.5);
      if (c.fire <= 0) killCar(c);
    }
  }
  updateParticles(dt);
  updatePickups(dt);
}

function cycle(d) {
  for (let k = 1; k <= 4; k++) {
    const w = (G.weapon + d * k + 8) % 4;
    if (G.ammo[w] > 0) { G.weapon = w; return; }
  }
}

function punch(pl) {
  pl.mesh.userData.parts.armR.rotation.x = -1.6;
  const fx = Math.sin(pl.yaw), fz = Math.cos(pl.yaw);
  for (const p of G.peds) {
    if (p.down) continue;
    const dx = p.x - pl.pos.x, dz = p.z - pl.pos.z;
    if (dx * dx + dz * dz < 3.2 && dx * fx + dz * fz > 0) {
      hitPed(p, WEAPONS[0].dmg, dx, dz, 5, true);
      sfx('punch');
      if (!p.down && !p.cop) addHeat(0.25, p.x, p.z);
      return;
    }
  }
  sfx('whoosh');
}

function fire(pl, W) {
  const cam = G.camera;
  cam.getWorldDirection(camDir);
  muzzle.set(pl.pos.x + Math.sin(pl.yaw) * 0.6 + Math.cos(pl.yaw) * -0.35, pl.pos.y + 1.45, pl.pos.z + Math.cos(pl.yaw) * 0.6 - Math.sin(pl.yaw) * -0.35);
  // aim point: what the crosshair looks at, beyond the player
  const startT = Math.max(0, v.copy(pl.pos).sub(cam.position).dot(camDir)) + 0.8;
  const o = cam.position.clone().addScaledVector(camDir, startT);
  const aim = castRay(o, camDir, 160);
  const aimPt = o.clone().addScaledVector(camDir, aim.t);
  G.ammo[G.weapon]--;
  if (G.weapon === 3) {
    dir.copy(aimPt).sub(muzzle).normalize();
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.6, 6).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffaa33 }));
    mesh.position.copy(muzzle); mesh.lookAt(aimPt); G.scene.add(mesh);
    G.rockets.push({ pos: muzzle.clone(), vel: dir.clone().multiplyScalar(55), mesh, life: 3 });
    sfx('rocket');
    panic(pl.pos.x, pl.pos.z, 40);
    return;
  }
  dir.copy(aimPt).sub(muzzle).normalize();
  dir.x += rand(-1, 1) * W.spread; dir.y += rand(-1, 1) * W.spread; dir.z += rand(-1, 1) * W.spread; dir.normalize();
  const hit = castRay(muzzle, dir, 160);
  const end = muzzle.clone().addScaledVector(dir, hit.t);
  spawnTracer(muzzle.x, muzzle.y, muzzle.z, end.x, end.y, end.z);
  emit(muzzle.x, muzzle.y, muzzle.z, 3, 0xffe9a0, 2, 0.08, 0);
  sfx('shot', 1);
  if (hit.kind === 'ped') hitPed(hit.ped, W.dmg, dir.x, dir.z, 5, true);
  else if (hit.kind === 'car') { damageCar(hit.car, W.dmg * 0.6); hit.car.blamePlayer = true; emit(end.x, end.y, end.z, 6, 0xffd27a, 4, 0.3, 1); if (hit.car.driver === 'npc') { hit.car.speed *= 1.0; } }
  else if (hit.kind !== 'none') emit(end.x, end.y, end.z, 5, 0xcccccc, 3, 0.3, 1);
  panic(pl.pos.x, pl.pos.z, 45);
  // shooting near cops or in view of them is a crime
  addHeat(0.12, pl.pos.x, pl.pos.z);
}

// ---------- pickups ----------
const PICK_COL = { cash: 0x2ecc71, health: 0xff3b5c, armor: 0x3aa0ff, ammo: 0xffc93c, package: 0xff7a00 };
const pickGeo = new THREE.OctahedronGeometry(0.45);
function updatePickups(dt) {
  const pl = G.player;
  for (let i = G.pickups.length - 1; i >= 0; i--) {
    const p = G.pickups[i];
    if (!p.mesh) {
      p.mesh = new THREE.Mesh(pickGeo, new THREE.MeshStandardMaterial({ color: PICK_COL[p.kind], emissive: PICK_COL[p.kind], emissiveIntensity: 0.6 }));
      G.scene.add(p.mesh);
    }
    p.mesh.position.set(p.x, 1 + Math.sin(G.time * 3 + i) * 0.2, p.z);
    p.mesh.rotation.y += dt * 2;
    const d = Math.hypot(pl.pos.x - p.x, pl.pos.z - p.z);
    const expired = p.kind === 'cash' && G.time - p.born > 30;
    if (d < (pl.car ? 3 : 1.6) || expired) {
      if (!expired) collect(p);
      G.scene.remove(p.mesh); G.pickups.splice(i, 1);
    }
  }
}

function collect(p) {
  if (p.kind === 'cash') { G.cash += p.amount; sfx('cash'); notify(`+$${p.amount}`, 1.2); }
  if (p.kind === 'health') { G.health = 100; sfx('pickup'); notify('Health restored', 1.5); }
  if (p.kind === 'armor') { G.armor = 100; sfx('pickup'); notify('Body armor', 1.5); }
  if (p.kind === 'ammo') { G.ammo[1] += 36; G.ammo[2] += 90; G.ammo[3] += 2; sfx('pickup'); notify('Ammo', 1.5); }
  if (p.kind === 'package') { G.cash += 500; G.found = (G.found || 0) + 1; sfx('cash'); notify(`Hidden package ${G.found}/10  +$500`, 3); G.onPackage?.(p.id); }
  if (p.respawn) setTimeout(() => G.pickups.push({ ...p, mesh: null }), p.respawn * 1000);
}
