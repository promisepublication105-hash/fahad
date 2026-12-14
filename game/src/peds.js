// Pedestrians walking the sidewalks, fleeing, getting knocked down; cops on foot.
import { G, rand, pick, angleDiff, notify } from './state.js';
import { makeHuman, animateHuman } from './models.js';
import { addHeat } from './police.js';
import { sfx } from './audio.js';
import { spawnTracer } from './combat.js';

const INSET = 2.4;
const rectOf = (b) => ({ x0: b.x0 + INSET, z0: b.z0 + INSET, x1: b.x1 - INSET, z1: b.z1 - INSET });

function perimeterPos(r, t) {
  const w = r.x1 - r.x0, h = r.z1 - r.z0, L = 2 * (w + h);
  t = ((t % L) + L) % L;
  if (t < w) return [r.x0 + t, r.z0];
  if (t < w + h) return [r.x1, r.z0 + (t - w)];
  if (t < 2 * w + h) return [r.x1 - (t - w - h), r.z1];
  return [r.x0, r.z1 - (t - 2 * w - h)];
}

export function spawnPed(x, z, opts = {}) {
  const mesh = makeHuman({ cop: !!opts.cop });
  G.scene.add(mesh);
  const ped = {
    mesh, x, z, y: 0.25, heading: rand(0, 6.28), speed: 0, mode: opts.mode ?? 'walk', cop: !!opts.cop,
    hp: opts.cop ? 60 : 30, down: false, downT: 0, vx: 0, vz: 0, vy: 0, fleeT: 0, phase: rand(0, 6),
    block: null, t: 0, dir: Math.random() < 0.5 ? 1 : -1, walkSpeed: rand(1.2, 1.9), shootCd: rand(1, 2), fx: 0, fz: 0,
  };
  if (ped.cop) mesh.userData.parts.gun.visible = true;
  G.peds.push(ped);
  return ped;
}

function snapToSidewalk(ped) {
  let best = null, bd = 1e9;
  for (const b of G.world.blocks) {
    const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
    const d = (cx - ped.x) ** 2 + (cz - ped.z) ** 2;
    if (d < bd) { bd = d; best = b; }
  }
  const r = rectOf(best), w = r.x1 - r.x0, h = r.z1 - r.z0;
  // param of nearest point on the rectangle
  const cands = [
    [Math.min(Math.max(ped.x, r.x0), r.x1) - r.x0, Math.abs(ped.z - r.z0)],
    [w + Math.min(Math.max(ped.z, r.z0), r.z1) - r.z0, Math.abs(ped.x - r.x1)],
    [w + h + (r.x1 - Math.min(Math.max(ped.x, r.x0), r.x1)), Math.abs(ped.z - r.z1)],
    [2 * w + h + (r.z1 - Math.min(Math.max(ped.z, r.z0), r.z1)), Math.abs(ped.x - r.x0)],
  ].sort((a, b) => a[1] - b[1]);
  ped.block = best; ped.t = cands[0][0];
}

export function spawnPedsAround(px, pz, count) {
  for (let k = 0; k < count; k++) {
    const b = pick(G.world.blocks);
    const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, d = Math.hypot(cx - px, cz - pz);
    if (d > 170 || d < 40) continue;
    const r = rectOf(b), t = rand(0, 2 * (r.x1 - r.x0 + r.z1 - r.z0));
    const [x, z] = perimeterPos(r, t);
    const ped = spawnPed(x, z);
    ped.block = b; ped.t = t;
  }
}

export function ejectDriver(car) {
  const side = car.heading - Math.PI / 2;
  const ped = spawnPed(car.x + Math.sin(side) * 2.2, car.z + Math.cos(side) * 2.2, { cop: car.driver === 'cop', mode: car.driver === 'cop' ? 'cop' : 'flee' });
  ped.fleeT = 8; ped.fx = car.x; ped.fz = car.z;
  car.driver = null;
}

export function panic(x, z, r) {
  for (const p of G.peds) {
    if (p.cop || p.down) continue;
    if ((p.x - x) ** 2 + (p.z - z) ** 2 < r * r) { p.mode = 'flee'; p.fleeT = rand(6, 10); p.fx = x; p.fz = z; }
  }
}

export function hitPed(ped, dmg, dx, dz, force = 6, byPlayer = true) {
  if (ped.down) return;
  ped.hp -= dmg;
  if (ped.hp <= 0) {
    ped.down = true; ped.downT = 0;
    const l = Math.hypot(dx, dz) || 1;
    ped.vx = (dx / l) * force; ped.vz = (dz / l) * force; ped.vy = Math.min(8, force * 0.5);
    if (byPlayer) addHeat(ped.cop ? 1.6 : 0.8, ped.x, ped.z);
    sfx('hit');
    if (byPlayer && Math.random() < 0.6) dropCash(ped);
  } else if (!ped.cop) { ped.mode = 'flee'; ped.fleeT = 10; ped.fx = ped.x - dx; ped.fz = ped.z - dz; }
  panic(ped.x, ped.z, 25);
}

function dropCash(ped) {
  G.pickups?.push({ x: ped.x, z: ped.z, kind: 'cash', amount: Math.floor(rand(10, 60)), born: G.time });
}

export function updatePeds(dt) {
  const pl = G.player, w = G.world;
  const px = pl.pos.x, pz = pl.pos.z;
  for (let i = G.peds.length - 1; i >= 0; i--) {
    const p = G.peds[i];
    const dPl = Math.hypot(p.x - px, p.z - pz);
    if (dPl > 190 || (p.down && p.downT > 9)) {
      G.scene.remove(p.mesh); G.peds.splice(i, 1); continue;
    }
    if (p.down) {
      p.downT += dt;
      p.x += p.vx * dt; p.z += p.vz * dt; p.y += p.vy * dt; p.vy -= 20 * dt;
      if (p.y < 0.25) { p.y = 0.25; p.vy = 0; p.vx *= 0.85; p.vz *= 0.85; }
      const pos = { x: p.x, z: p.z }; w.collideCircle(pos, 0.4); p.x = pos.x; p.z = pos.z;
      const b = p.mesh.userData.parts.body;
      b.rotation.x += (-Math.PI / 2 - b.rotation.x) * Math.min(1, dt * 8);
      b.position.y = 0.2;
      p.mesh.position.set(p.x, p.y, p.z);
      continue;
    }
    // vehicles knock people down
    for (const c of G.vehicles) {
      const sp = Math.hypot(c.vx, c.vz);
      if (sp < 4) continue;
      const dx = p.x - c.x, dz = p.z - c.z;
      if (dx * dx + dz * dz > 16) continue;
      const fx = Math.sin(c.heading), fz = Math.cos(c.heading);
      const along = dx * fx + dz * fz, side = dx * fz - dz * fx;
      if (Math.abs(along) < c.spec.l / 2 + 0.3 && Math.abs(side) < c.spec.w / 2 + 0.3) {
        hitPed(p, 999, c.vx, c.vz, sp * 0.9, c.driver === 'player');
        if (c.driver === 'player') { G.shake = 0.3; }
        break;
      }
    }
    if (p.down) continue;

    let mvx = 0, mvz = 0, spd = 0;
    if (p.mode === 'walk') {
      if (!p.block) snapToSidewalk(p);
      const [tx, tz] = perimeterPos(rectOf(p.block), p.t + p.dir * p.walkSpeed * dt);
      const dx = tx - p.x, dz = tz - p.z, l = Math.hypot(dx, dz);
      if (l > 2) { mvx = dx / l; mvz = dz / l; spd = p.walkSpeed * 1.6; } // walk back onto the path
      else {
        p.t += p.dir * p.walkSpeed * dt;
        if (l > 1e-4) p.heading += angleDiff(p.heading, Math.atan2(dx, dz)) * Math.min(1, dt * 8);
        p.x = tx; p.z = tz;
      }
    } else if (p.mode === 'flee') {
      p.fleeT -= dt;
      mvx = p.x - p.fx; mvz = p.z - p.fz;
      const l = Math.hypot(mvx, mvz) || 1; mvx /= l; mvz /= l; spd = 6.5;
      if (p.fleeT <= 0) { p.mode = 'walk'; p.block = null; }
    } else if (p.mode === 'cop') {
      const target = pl.car ? pl.car : null;
      const tx = target ? target.x : px, tz = target ? target.z : pz;
      const d = Math.hypot(tx - p.x, tz - p.z);
      p.heading += angleDiff(p.heading, Math.atan2(tx - p.x, tz - p.z)) * Math.min(1, dt * 10);
      if (G.wanted === 0) { p.mode = 'walk'; p.block = null; }
      else if (d > 12 || (G.wanted <= 2 && !pl.car)) { mvx = (tx - p.x) / d; mvz = (tz - p.z) / d; spd = 5.8; }
      if (G.wanted >= 2 && d < 30 && G.state === 'play') {
        p.shootCd -= dt;
        if (p.shootCd <= 0) {
          p.shootCd = rand(0.7, 1.4);
          const accuracy = 0.55 - d * 0.01 - (pl.car ? 0.15 : Math.min(0.25, pl.speed * 0.03));
          spawnTracer(p.x, 1.5, p.z, tx + rand(-1, 1), 1.3, tz + rand(-1, 1));
          sfx('shot', Math.max(0.15, 1 - d / 40));
          if (Math.random() < accuracy) {
            if (pl.car) pl.car.hp -= 4; else damagePlayer(G.wanted >= 4 ? 9 : 6);
          }
        }
      }
      if (G.wanted <= 2 && !pl.car && d < 1.8 && G.state === 'play') { G.arrestT = (G.arrestT || 0) + dt; }
    }
    if (spd > 0 && (mvx || mvz)) {
      p.x += mvx * spd * dt; p.z += mvz * spd * dt;
      if (p.mode !== 'cop') p.heading += angleDiff(p.heading, Math.atan2(mvx, mvz)) * Math.min(1, dt * 10);
    }
    const pos = { x: p.x, z: p.z }; w.collideCircle(pos, 0.4); p.x = pos.x; p.z = pos.z;
    p.phase += (spd || p.walkSpeed) * dt * 2.2;
    animateHuman(p.mesh, p.phase, p.mode === 'cop' && spd === 0 ? 0 : spd || p.walkSpeed, p.mode === 'cop' && spd === 0);
    p.mesh.position.set(p.x, w.onRoad(p.x, p.z) ? 0 : 0.25, p.z);
    p.mesh.rotation.y = p.heading;
  }
}

export function damagePlayer(n) {
  if (G.state !== 'play') return;
  if (G.armor > 0) { const a = Math.min(G.armor, n * 0.7); G.armor -= a; n -= a; }
  G.health -= n;
  G.player.hurtFlash = 1;
  sfx('hurt');
  if (G.health <= 0) { G.health = 0; G.state = 'down'; G.stateT = 0; }
}
