// Cars: arcade physics for the driven car, lane-following AI for traffic.
import * as THREE from 'three';
import { G, rand, pick, clamp, angleDiff } from './state.js';
import { makeCar, CAR_TYPES } from './models.js';
import { N, CELL, ROAD, LANE, roadPos } from './world.js';

const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]]; // +x, +z, -x, -z
const headingOf = (d) => Math.atan2(DIRS[d][0], DIRS[d][1]);
const right = (d) => [-DIRS[d][1], DIRS[d][0]]; // right-hand side of travel (driving on the right)

export function spawnCar(type, x, z, heading, ai = true) {
  const mesh = makeCar(type);
  mesh.position.set(x, 0, z);
  mesh.rotation.y = heading;
  G.scene.add(mesh);
  const car = {
    mesh, type, spec: CAR_TYPES[type], x, z, heading, speed: 0, vx: 0, vz: 0,
    steer: 0, hp: CAR_TYPES[type].hp, dead: false, fire: 0, ai, driver: ai ? 'npc' : null,
    path: null, wheelSpin: 0, police: type === 'police', siren: false, horn: 0,
    tag: null, lastHit: 0,
  };
  G.vehicles.push(car);
  return car;
}

// ---- traffic path following --------------------------------------------------
function segmentStart(ni, nj, d) {
  const r = right(d);
  return [roadPos(ni) + r[0] * LANE + DIRS[d][0] * (ROAD / 2), roadPos(nj) + r[1] * LANE + DIRS[d][1] * (ROAD / 2)];
}
function segmentEnd(ni, nj, d) { // arriving at node (ni,nj) travelling d
  const r = right(d);
  return [roadPos(ni) + r[0] * LANE - DIRS[d][0] * (ROAD / 2), roadPos(nj) + r[1] * LANE - DIRS[d][1] * (ROAD / 2)];
}
const validDir = (ni, nj, d) => { const a = ni + DIRS[d][0], b = nj + DIRS[d][1]; return a >= 0 && a <= N && b >= 0 && b <= N; };

export function placeOnRoad(car, ni, nj, d, t = Math.random()) {
  const a = segmentStart(ni, nj, d), b = segmentEnd(ni + DIRS[d][0], nj + DIRS[d][1], d);
  car.x = a[0] + (b[0] - a[0]) * t; car.z = a[1] + (b[1] - a[1]) * t;
  car.heading = headingOf(d);
  car.path = { mode: 'seg', ni: ni + DIRS[d][0], nj: nj + DIRS[d][1], d, tx: b[0], tz: b[1] };
  car.speed = car.spec.top * 0.35;
}

function nextTurn(car) {
  const { ni, nj, d } = car.path;
  const opts = [d, (d + 1) % 4, (d + 3) % 4].filter((k) => validDir(ni, nj, k));
  const d2 = opts.length ? (Math.random() < 0.55 && opts.includes(d) ? d : pick(opts)) : (d + 2) % 4;
  const p0 = [car.x, car.z];
  const p2 = segmentStart(ni, nj, d2);
  const r1 = right(d), r2 = right(d2);
  const p1 = d2 === d ? [(p0[0] + p2[0]) / 2, (p0[1] + p2[1]) / 2]
    : [roadPos(ni) + (r1[0] + r2[0]) * LANE, roadPos(nj) + (r1[1] + r2[1]) * LANE];
  const len = Math.hypot(p2[0] - p0[0], p2[1] - p0[1]) * 1.15 + 0.1;
  car.path = { mode: 'turn', ni, nj, d: d2, p0, p1, p2, t: 0, len };
}

function aiDrive(car, dt) {
  const p = car.path;
  if (!p) return;
  // look ahead for cars / player / peds and brake
  const fx = Math.sin(car.heading), fz = Math.cos(car.heading);
  let block = 99;
  const check = (x, z, rad) => {
    const dx = x - car.x, dz = z - car.z;
    const ahead = dx * fx + dz * fz, side = Math.abs(dx * fz - dz * fx);
    if (ahead > 0 && ahead < 16 && side < rad) block = Math.min(block, ahead);
  };
  for (const o of G.vehicles) if (o !== car && !o.dead) check(o.x, o.z, 2.4);
  const pl = G.player;
  if (pl && !pl.car) check(pl.pos.x, pl.pos.z, 1.8);
  for (const ped of G.peds) if (!ped.down) check(ped.x, ped.z, 1.4);
  let target = car.spec.top * (car.taxiFare ? 0.6 : 0.42);
  if (p.mode === 'turn') target *= 0.6;
  // if stuck behind something for a while, creep through (breaks intersection deadlocks)
  car.waitT = block < 8 && car.speed < 0.5 ? (car.waitT || 0) + dt : 0;
  if (car.waitT > 4) car.pushT = 1.5;
  if (car.pushT > 0) { car.pushT -= dt; block = 99; }
  if (block < 16) target = Math.min(target, Math.max(0, (block - 6) * 1.2));
  const acc = target > car.speed ? 6 : 14;
  car.speed += clamp(target - car.speed, -acc * dt, acc * dt);
  const step = car.speed * dt;
  if (p.mode === 'seg') {
    const dx = p.tx - car.x, dz = p.tz - car.z, dd = Math.hypot(dx, dz);
    if (dd <= step + 0.01) { car.x = p.tx; car.z = p.tz; nextTurn(car); return; }
    car.x += (dx / dd) * step; car.z += (dz / dd) * step;
    car.heading += angleDiff(car.heading, Math.atan2(dx, dz)) * Math.min(1, dt * 8);
  } else {
    p.t = Math.min(1, p.t + step / p.len);
    const t = p.t, u = 1 - t;
    const x = u * u * p.p0[0] + 2 * u * t * p.p1[0] + t * t * p.p2[0];
    const z = u * u * p.p0[1] + 2 * u * t * p.p1[1] + t * t * p.p2[1];
    if (Math.hypot(x - car.x, z - car.z) > 0.001) car.heading = Math.atan2(x - car.x, z - car.z);
    car.x = x; car.z = z;
    if (p.t >= 1) {
      const d = p.d;
      const b = segmentEnd(p.ni + DIRS[d][0], p.nj + DIRS[d][1], d);
      car.path = { mode: 'seg', ni: p.ni + DIRS[d][0], nj: p.nj + DIRS[d][1], d, tx: b[0], tz: b[1] };
    }
  }
  car.vx = Math.sin(car.heading) * car.speed; car.vz = Math.cos(car.heading) * car.speed;
}

// ---- physics for a car under player / chase control --------------------------
const tmp = { x: 0, z: 0 };
export function driveCar(car, throttle, steer, handbrake, dt) {
  const s = car.spec;
  const fx = Math.sin(car.heading), fz = Math.cos(car.heading);
  let fwd = car.vx * fx + car.vz * fz;         // forward speed
  let lat = car.vx * fz - car.vz * fx;          // sideways speed
  if (car.dead) throttle = 0;
  if (throttle > 0) fwd += (fwd < -0.5 ? s.acc * 2 : s.acc) * throttle * dt;
  else if (throttle < 0) fwd += (fwd > 0.5 ? -s.acc * 2.2 : -s.acc * 0.6) * -throttle * dt;
  else fwd -= Math.sign(fwd) * Math.min(Math.abs(fwd), 4 * dt);
  if (handbrake) fwd -= Math.sign(fwd) * Math.min(Math.abs(fwd), 12 * dt);
  fwd = clamp(fwd, -s.top * 0.35, s.top);
  const grip = handbrake ? 1.2 : s.grip;
  lat -= lat * Math.min(1, grip * dt);
  car.steer += (steer - car.steer) * Math.min(1, dt * 6);
  const turnRate = car.steer * clamp(Math.abs(fwd) / 8, 0, 1) * (1.9 - Math.min(0.9, Math.abs(fwd) / s.top)) * (handbrake ? 1.5 : 1);
  car.heading += turnRate * Math.sign(fwd || 1) * dt;
  const nfx = Math.sin(car.heading), nfz = Math.cos(car.heading);
  car.vx = nfx * fwd + nfz * lat; car.vz = nfz * fwd - nfx * lat;
  car.speed = fwd;
  car.drift = Math.abs(lat);
}

export function collideCar(car, dt) {
  const w = G.world;
  const fx = Math.sin(car.heading), fz = Math.cos(car.heading);
  const off = car.spec.l / 2 - 1.0, r = car.spec.w / 2 + 0.05;
  let impact = 0;
  for (const k of [-1, 0, 1]) {
    tmp.x = car.x + fx * off * k; tmp.z = car.z + fz * off * k;
    const ox = tmp.x, oz = tmp.z;
    const hit = w.collideCircle(tmp, r);
    if (hit) {
      car.x += tmp.x - ox; car.z += tmp.z - oz;
      const vn = car.vx * hit.x + car.vz * hit.z;
      if (vn < 0) {
        impact = Math.max(impact, -vn);
        car.vx -= hit.x * vn * 1.4; car.vz -= hit.z * vn * 1.4;
        car.vx *= 0.8; car.vz *= 0.8;
      }
    }
  }
  return impact;
}

export function carCarCollisions(onImpact) {
  const vs = G.vehicles;
  for (let a = 0; a < vs.length; a++) for (let b = a + 1; b < vs.length; b++) {
    const A = vs[a], B = vs[b];
    const dx = B.x - A.x, dz = B.z - A.z;
    if (dx * dx + dz * dz > 49) continue;
    // three circles each
    for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) {
      const ax = A.x + Math.sin(A.heading) * (A.spec.l / 2 - 1) * i, az = A.z + Math.cos(A.heading) * (A.spec.l / 2 - 1) * i;
      const bx = B.x + Math.sin(B.heading) * (B.spec.l / 2 - 1) * j, bz = B.z + Math.cos(B.heading) * (B.spec.l / 2 - 1) * j;
      const ex = bx - ax, ez = bz - az, d = Math.hypot(ex, ez), R = (A.spec.w + B.spec.w) / 2;
      if (d < R && d > 0.001) {
        const nx = ex / d, nz = ez / d, pen = (R - d) / 2;
        A.x -= nx * pen; A.z -= nz * pen; B.x += nx * pen; B.z += nz * pen;
        const rel = (B.vx - A.vx) * nx + (B.vz - A.vz) * nz;
        if (rel < 0) {
          const imp = -rel;
          A.vx -= nx * imp * 0.6; A.vz -= nz * imp * 0.6; B.vx += nx * imp * 0.6; B.vz += nz * imp * 0.6;
          if (A.ai && A.driver === 'npc') A.speed *= 0.3;
          if (B.ai && B.driver === 'npc') B.speed *= 0.3;
          onImpact?.(A, B, imp);
        }
      }
    }
  }
}

export function damageCar(car, amount) {
  if (car.dead) return;
  car.hp -= amount;
  if (car.hp < 30 && !car.fire) car.fire = 6; // burning: explodes when the timer runs out
}

export function syncCarMesh(car, dt) {
  car.mesh.position.set(car.x, 0, car.z);
  car.mesh.rotation.y = car.heading;
  const ud = car.mesh.userData;
  car.wheelSpin += car.speed * dt / 0.42;
  ud.wheels.forEach((w, i) => { w.rotation.x = car.wheelSpin; if (i < 2) w.rotation.y = car.steer * 0.5; });
  ud.body.rotation.z = clamp((car.drift || 0) * 0.01 * Math.sign(car.steer), -0.06, 0.06);
  if (ud.sirens) {
    const on = car.siren && Math.floor(G.time * 6) % 2 === 0;
    ud.sirens[0].material.color.setHex(car.siren ? (on ? 0xff2020 : 0x400000) : 0x661111);
    ud.sirens[1].material.color.setHex(car.siren ? (!on ? 0x3060ff : 0x000840) : 0x112266);
  }
}

export function updateTraffic(dt) {
  for (const car of G.vehicles) {
    if (car.dead) continue;
    if (car.ai && car.driver === 'npc' && car.path) {
      aiDrive(car, dt);
    } else if (!car.driver || car.driver === 'parked') {
      // coasting / pushed cars slow down
      driveCar(car, 0, 0, true, dt);
      car.x += car.vx * dt; car.z += car.vz * dt;
      collideCar(car, dt);
    }
  }
}

const DIR_COUNT = 4;
export function spawnTrafficNear(px, pz, minD, maxD, type) {
  for (let tries = 0; tries < 20; tries++) {
    const ni = Math.floor(Math.random() * (N + 1)), nj = Math.floor(Math.random() * (N + 1));
    const d = Math.floor(Math.random() * DIR_COUNT);
    if (!validDir(ni, nj, d)) continue;
    const t = rand(0.15, 0.85);
    const ax = roadPos(ni) + DIRS[d][0] * CELL * t, az = roadPos(nj) + DIRS[d][1] * CELL * t;
    const dd = Math.hypot(ax - px, az - pz);
    if (dd < minD || dd > maxD) continue;
    if (G.vehicles.some((v) => Math.hypot(v.x - ax, v.z - az) < 10)) continue;
    const car = spawnCar(type ?? pick(['sedan', 'sedan', 'sedan', 'suv', 'sports', 'taxi', 'van']), ax, az, 0, true);
    placeOnRoad(car, ni, nj, d, t);
    return car;
  }
  return null;
}

export function removeCar(car) {
  G.scene.remove(car.mesh);
  const i = G.vehicles.indexOf(car);
  if (i >= 0) G.vehicles.splice(i, 1);
}

export { DIRS, headingOf, validDir, segmentStart };
export const _v = new THREE.Vector3();
