// Wanted level, police dispatch and chase AI.
import { G, clamp, angleDiff, notify } from './state.js';
import { N, CELL, ORIGIN, roadPos } from './world.js';
import { spawnTrafficNear, driveCar, collideCar, removeCar } from './vehicles.js';
import { spawnPed } from './peds.js';
import { sfx } from './audio.js';

const COPS_FOR = [0, 1, 2, 3, 5, 7];

export function addHeat(amount, x, z) {
  if (G.state !== 'play') return;
  G.wantedHeat += amount;
  let need = 1 + G.wanted * 0.9;
  while (G.wantedHeat >= need && G.wanted < 5) {
    G.wantedHeat -= need; G.wanted++;
    need = 1 + G.wanted * 0.9;
    sfx('star');
  }
  G.lastSeenByCops = G.time;
  G.crimeAt = { x, z };
}

export function setWanted(n) { G.wanted = n; G.wantedHeat = 0; G.lastSeenByCops = G.time; }

function lineClear(ax, az, bx, bz) {
  const d = Math.hypot(bx - ax, bz - az), steps = Math.ceil(d / 4);
  for (let i = 1; i < steps; i++) {
    const t = i / steps, x = ax + (bx - ax) * t, z = az + (bz - az) * t;
    for (const c of G.world.query(x, z, 0.5)) if (c.kind === 'building' && x > c.minX && x < c.maxX && z > c.minZ && z < c.maxZ) return false;
  }
  return true;
}

const nodeXY = (i, j) => [roadPos(i), roadPos(j)];

function routeTarget(car, tx, tz) {
  const [ci, cj] = G.world.nearestNode(car.x, car.z);
  const [ti, tj] = G.world.nearestNode(tx, tz);
  const [nx, nz] = nodeXY(ci, cj);
  if (!car.wp || Math.hypot(car.wp[0] - car.x, car.wp[1] - car.z) < 7) {
    // at/near a junction: step one node toward the goal along the larger difference
    let ni = ci, nj = cj;
    const di = ti - ci, dj = tj - cj;
    if (di === 0 && dj === 0) return [tx, tz];
    const preferI = Math.abs(di) > Math.abs(dj) || (Math.abs(di) === Math.abs(dj) && Math.random() < 0.5);
    if (preferI && di) ni += Math.sign(di); else if (dj) nj += Math.sign(dj); else ni += Math.sign(di);
    const dNode = Math.hypot(nx - car.x, nz - car.z);
    car.wp = dNode > 9 ? [nx, nz] : nodeXY(clamp(ni, 0, N), clamp(nj, 0, N));
  }
  return car.wp;
}

function chase(car, tx, tz, dt) {
  const direct = Math.hypot(tx - car.x, tz - car.z) < 50 && lineClear(car.x, car.z, tx, tz);
  const [wx, wz] = direct ? [tx, tz] : routeTarget(car, tx, tz);
  if (direct) car.wp = null;
  const want = Math.atan2(wx - car.x, wz - car.z);
  let diff = angleDiff(car.heading, want);
  let throttle = 1, steer = clamp(diff * 2.2, -1, 1);
  if (Math.abs(diff) > 1.2 && Math.abs(car.speed) > 14) throttle = -0.6;
  const dTarget = Math.hypot(tx - car.x, tz - car.z);
  if (car.leaving === false && dTarget < 10 && !G.player.car) throttle = car.speed > 2 ? -1 : 0;
  // box the player in rather than ramming at full speed
  if (car.leaving === false && G.player.car && dTarget < 14) {
    const ps = Math.hypot(G.player.car.vx, G.player.car.vz);
    if (car.speed > ps + 6) throttle = -0.5;
  }
  // unstick: reverse briefly if not moving
  car.stuck = Math.abs(car.speed) < 1.5 && throttle > 0 ? (car.stuck || 0) + dt : 0;
  if (car.stuck > 1.5) car.reverseT = 1.2;
  if (car.reverseT > 0) { car.reverseT -= dt; throttle = -1; steer = -steer; car.stuck = 0; }
  driveCar(car, throttle, steer, false, dt);
  car.x += car.vx * dt; car.z += car.vz * dt;
  collideCar(car, dt);
}

export function updatePolice(dt) {
  const pl = G.player, px = pl.pos.x, pz = pl.pos.z;
  const cops = G.vehicles.filter((v) => v.police && v.driver === 'cop' && !v.dead);
  const active = cops.length + G.vehicles.filter((v) => v.police && v.deployed && !v.driver && !v.dead && Math.hypot(v.x - px, v.z - pz) < 60).length;
  let seen = false;
  for (const c of cops) if (Math.hypot(c.x - px, c.z - pz) < 70) seen = true;
  for (const p of G.peds) if (p.cop && !p.down && Math.hypot(p.x - px, p.z - pz) < 45) seen = true;
  if (G.wanted > 0) {
    if (seen) G.lastSeenByCops = G.time;
    G.evading = !seen;
    if (G.time - G.lastSeenByCops > 9 + G.wanted * 2.5) {
      G.wanted--; G.wantedHeat = 0; G.lastSeenByCops = G.time;
      if (G.wanted === 0) { notify('You lost the cops', 3); sfx('clear'); }
    }
    // dispatch
    const want = COPS_FOR[G.wanted];
    G.dispatchCd = (G.dispatchCd || 0) - dt;
    if (active < want && G.dispatchCd <= 0) {
      const car = spawnTrafficNear(px, pz, 70, 140, 'police');
      if (car) { car.driver = 'cop'; car.ai = false; car.path = null; car.siren = true; car.leaving = false; }
      G.dispatchCd = 2.5;
    }
  } else G.evading = false;

  G.arrestT = Math.max(0, (G.arrestT || 0) - dt * 0.5);

  for (const c of cops) {
    const d = Math.hypot(c.x - px, c.z - pz);
    if (G.wanted === 0) {
      c.siren = false; c.leaving = true;
      if (d > 110) { removeCar(c); continue; }
      const away = [ORIGIN + (c.x > px ? N * CELL : 0), ORIGIN + (c.z > pz ? N * CELL : 0)];
      chase(c, away[0], away[1], dt);
      continue;
    }
    if (d > 260) { removeCar(c); continue; }
    c.siren = true;
    const target = pl.car || { x: px, z: pz };
    chase(c, target.x, target.z, dt);
    // deploy officers when the player is on foot nearby
    if (!pl.car && d < 22 && Math.abs(c.speed) < 4 && !c.deployed) {
      c.deployed = true;
      const n = G.wanted >= 3 ? 2 : 1;
      for (let k = 0; k < n; k++) {
        const side = c.heading + (k ? -1 : 1) * Math.PI / 2;
        spawnPed(c.x + Math.sin(side) * 2, c.z + Math.cos(side) * 2, { cop: true, mode: 'cop' });
      }
      c.driver = null; c.siren = true;
    }
  }
  // empty cruisers with lights on still flash
  for (const v of G.vehicles) if (v.police && !v.driver) v.siren = G.wanted > 0 && Math.hypot(v.x - px, v.z - pz) < 120;
}
