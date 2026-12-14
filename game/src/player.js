// The player: walking, sprinting, jumping, entering/exiting cars, driving, camera.
import * as THREE from 'three';
import { G, clamp, angleDiff, lerp, notify } from './state.js';
import { keys, pressed, mouse, axis, stick } from './input.js';
import { makeHuman, animateHuman } from './models.js';
import { driveCar, collideCar } from './vehicles.js';
import { addHeat } from './police.js';
import { ejectDriver } from './peds.js';
import { sfx } from './audio.js';

export function createPlayer(x, z) {
  const mesh = makeHuman({ shirt: 0xff3d7f, pants: 0x1d3557, skin: 0xc68642, hair: 0x1b1b1b });
  G.scene.add(mesh);
  const p = {
    mesh, pos: new THREE.Vector3(x, 0.25, z), vy: 0, yaw: 0, camYaw: Math.PI, camPitch: 0.25, camDist: 7,
    car: null, phase: 0, speed: 0, lastMouse: 0, punch: 0, hurtFlash: 0,
  };
  G.player = p;
  return p;
}

const camTarget = new THREE.Vector3();
const camPos = new THREE.Vector3();

export function updatePlayer(dt) {
  const p = G.player, w = G.world;
  {
    p.camYaw -= mouse.dx * 0.0025;
    p.camPitch = clamp(p.camPitch + mouse.dy * 0.002, -0.35, 1.2);
    if (mouse.dx || mouse.dy) p.lastMouse = G.time;
  }
  p.camDist = clamp(p.camDist + mouse.wheel * 0.8, 4, 16);
  if (G.state !== 'play') return;

  if (pressed.has('KeyF')) toggleCar(p);

  if (p.car) {
    const c = p.car;
    const throttle = axis('KeyS', 'KeyW') || axis('ArrowDown', 'ArrowUp');
    const steer = -(axis('KeyA', 'KeyD') || axis('ArrowLeft', 'ArrowRight'));
    driveCar(c, throttle, steer, keys.has('Space'), dt);
    c.x += c.vx * dt; c.z += c.vz * dt;
    const impact = collideCar(c, dt);
    if (impact > 8) { G.shake = Math.min(1, impact / 25); sfx('crash', Math.min(1, impact / 30)); c.hp -= impact * 0.6; }
    if (pressed.has('KeyH')) sfx('horn');
    if (c.police && pressed.has('KeyG')) c.siren = !c.siren;
    p.pos.set(c.x, 0.25, c.z);
    p.yaw = c.heading;
    G.stats.distance += Math.abs(c.speed) * dt;
    if (c.dead) { exitCar(p, true); }
    // camera auto-follows behind the car when the mouse is idle
    if (G.time - p.lastMouse > 1.2 && Math.abs(c.speed) > 2) {
      const behind = c.heading + (c.speed < -1 ? 0 : Math.PI);
      p.camYaw += angleDiff(p.camYaw, behind) * Math.min(1, dt * 2.5);
      p.camPitch += (0.22 - p.camPitch) * Math.min(1, dt * 2);
    }
  } else {
    const f = axis('KeyS', 'KeyW'), s = axis('KeyA', 'KeyD');
    // on touch, pushing the stick all the way sprints
    const sprint = keys.has('ShiftLeft') || keys.has('ShiftRight') || Math.hypot(stick.x, stick.y) > 0.93;
    const aiming = mouse.aim || mouse.down;
    const max = sprint && !aiming ? 9 : aiming ? 3.2 : 4.6;
    // camera looks from camYaw toward the player; forward = away from camera
    const fwdYaw = p.camYaw + Math.PI;
    let mx = Math.sin(fwdYaw) * f + Math.sin(fwdYaw - Math.PI / 2) * s;
    let mz = Math.cos(fwdYaw) * f + Math.cos(fwdYaw - Math.PI / 2) * s;
    const ml = Math.hypot(mx, mz);
    if (ml > 0) { mx /= ml; mz /= ml; }
    const target = ml > 0 ? max * Math.min(1, ml) : 0; // a light push on the stick walks slowly
    p.speed += (target - p.speed) * Math.min(1, dt * 10);
    p.pos.x += mx * p.speed * dt; p.pos.z += mz * p.speed * dt;
    if (aiming) p.yaw += angleDiff(p.yaw, fwdYaw) * Math.min(1, dt * 15);
    else if (ml > 0) p.yaw += angleDiff(p.yaw, Math.atan2(mx, mz)) * Math.min(1, dt * 12);
    w.collideCircle(p.pos, 0.45);
    // jump + gravity; sidewalks are slightly raised
    const groundY = w.onRoad(p.pos.x, p.pos.z) ? 0 : 0.25;
    if (pressed.has('Space') && p.pos.y <= groundY + 0.01) p.vy = 6.5;
    p.vy -= 20 * dt;
    p.pos.y += p.vy * dt;
    if (p.pos.y < groundY) { p.pos.y = groundY; p.vy = 0; }
    p.phase += p.speed * dt * 2.2;
    animateHuman(p.mesh, p.phase, p.speed, aiming && G.weapon > 0);
    p.mesh.userData.parts.gun.visible = G.weapon > 0;
    p.mesh.position.copy(p.pos);
    p.mesh.rotation.y = p.yaw;
    G.stats.distance += p.speed * dt * 0.1;
  }
  p.mesh.visible = !p.car;
  G.nearCar = !p.car && !!nearestCar(p, 5.5);
}

function nearestCar(p, range) {
  let best = null, bd = range;
  for (const c of G.vehicles) {
    if (c.dead) continue;
    const d = Math.hypot(c.x - p.pos.x, c.z - p.pos.z);
    if (d < bd) { bd = d; best = c; }
  }
  return best;
}

function toggleCar(p) {
  if (p.car) { exitCar(p); return; }
  const best = nearestCar(p, 5.5);
  if (!best) return;
  if (best.driver === 'npc' || best.driver === 'cop') {
    ejectDriver(best);
    addHeat(best.police ? 2 : 0.6, best.x, best.z);
    notify(best.police ? 'You stole a police cruiser!' : 'Carjacked!', 2);
  }
  if (best.driver !== 'player') G.stats.carsStolen++;
  best.driver = 'player'; best.ai = false; best.path = null; best.siren = false;
  p.car = best;
  p.camYaw = best.heading + Math.PI;
  sfx('door');
}

export function exitCar(p, forced = false) {
  const c = p.car;
  if (!c) return;
  if (!forced && Math.abs(c.speed) > 12) { notify('Slow down to get out', 1.5); return; }
  const side = c.heading + Math.PI / 2;
  p.pos.set(c.x + Math.sin(side) * 2.2, 0.25, c.z + Math.cos(side) * 2.2);
  G.world.collideCircle(p.pos, 0.45);
  c.driver = null; c.ai = false;
  p.car = null; p.speed = 0;
  sfx('door');
}

export function updateCamera(dt) {
  const p = G.player, cam = G.camera, w = G.world;
  const inCar = !!p.car;
  const dist = inCar ? p.camDist + 3 : p.camDist;
  camTarget.set(p.pos.x, p.pos.y + (inCar ? 2.2 : 1.7), p.pos.z);
  const aim = !inCar && (mouse.aim || mouse.down) && G.weapon > 0;
  const d = aim ? 3.2 : dist;
  const shoulder = aim ? 0.9 : 0;
  const cy = Math.cos(p.camPitch);
  camPos.set(
    camTarget.x + Math.sin(p.camYaw) * d * cy + Math.cos(p.camYaw) * shoulder,
    camTarget.y + Math.sin(p.camPitch) * d,
    camTarget.z + Math.cos(p.camYaw) * d * cy - Math.sin(p.camYaw) * shoulder,
  );
  // pull the camera in front of buildings
  const steps = 10;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const x = lerp(camTarget.x, camPos.x, t), z = lerp(camTarget.z, camPos.z, t), y = lerp(camTarget.y, camPos.y, t);
    let blocked = false;
    for (const c of w.query(x, z, 0.5)) {
      if (c.kind === 'building' && x > c.minX - 0.3 && x < c.maxX + 0.3 && z > c.minZ - 0.3 && z < c.maxZ + 0.3 && y < c.h) { blocked = true; break; }
    }
    if (blocked) { const tt = Math.max(0.15, (i - 1) / steps); camPos.lerpVectors(camTarget, camPos, tt); break; }
  }
  if (camPos.y < 0.6) camPos.y = 0.6;
  cam.position.lerp(camPos, Math.min(1, dt * (inCar ? 10 : 18)));
  if (G.shake > 0) {
    cam.position.x += (Math.random() - 0.5) * G.shake * 0.6;
    cam.position.y += (Math.random() - 0.5) * G.shake * 0.6;
    G.shake = Math.max(0, G.shake - dt * 2.5);
  }
  cam.lookAt(camTarget);
  const targetFov = inCar ? 70 + Math.min(18, Math.abs(p.car.speed) * 0.4) : aim ? 55 : 68;
  cam.fov += (targetFov - cam.fov) * Math.min(1, dt * 4);
  cam.updateProjectionMatrix();
}
