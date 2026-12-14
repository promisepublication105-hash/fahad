// Low-poly character and vehicle builders.
import * as THREE from 'three';
import { pick } from './state.js';

const matCache = new Map();
export function mat(color, opts = {}) {
  const key = color + JSON.stringify(opts);
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...opts }));
  return matCache.get(key);
}

const box = (w, h, d, ty = 0) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(0, ty, 0); return g; };
const G_LEG = box(0.26, 0.85, 0.28, -0.425);
const G_ARM = box(0.2, 0.75, 0.22, -0.36);
const G_TORSO = box(0.62, 0.72, 0.34);
const G_HEAD = box(0.36, 0.38, 0.36);
const G_HAIR = box(0.38, 0.14, 0.38);
const G_GUN = box(0.08, 0.14, 0.42);

const SKIN = [0x8d5524, 0xc68642, 0xe0ac69, 0xf1c27d, 0xffdbac, 0x5c3a21];
const SHIRT = [0xff4f8b, 0x2ec4b6, 0xffbf47, 0xffffff, 0x3a86ff, 0xff7f50, 0x8338ec, 0x06d6a0, 0xef476f, 0x222222];
const PANTS = [0x2b2d42, 0x3d5a80, 0x8d99ae, 0xd4a373, 0x1d3557, 0x6b705c];
const HAIR = [0x1b1b1b, 0x3b2314, 0x7a4a24, 0xd8b26e, 0x999999];

export function makeHuman({ shirt, pants, skin, hair, cop = false } = {}) {
  shirt = shirt ?? (cop ? 0x1f3a93 : pick(SHIRT));
  pants = pants ?? (cop ? 0x14213d : pick(PANTS));
  skin = skin ?? pick(SKIN);
  hair = hair ?? (cop ? 0x111827 : pick(HAIR));
  const root = new THREE.Group();
  const body = new THREE.Group(); // tilts when knocked down
  root.add(body);
  const mk = (g, m, x, y, z) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; body.add(o); return o; };
  const legL = mk(G_LEG, mat(pants), -0.16, 0.9, 0);
  const legR = mk(G_LEG, mat(pants), 0.16, 0.9, 0);
  const torso = mk(G_TORSO, mat(shirt), 0, 1.26, 0);
  const armL = mk(G_ARM, mat(shirt), -0.42, 1.58, 0);
  const armR = mk(G_ARM, mat(shirt), 0.42, 1.58, 0);
  const head = mk(G_HEAD, mat(skin), 0, 1.84, 0);
  mk(G_HAIR, mat(cop ? 0x111827 : hair), 0, 2.06, 0);
  if (cop) mk(box(0.42, 0.06, 0.46), mat(0x111827), 0, 2.13, 0.04);
  const gun = new THREE.Mesh(G_GUN, mat(0x1a1a1a));
  gun.position.set(0, -0.72, 0.18); gun.visible = false; armR.add(gun);
  root.userData.parts = { body, legL, legR, armL, armR, torso, head, gun };
  return root;
}

// Swing limbs. phase advances with distance walked.
export function animateHuman(h, phase, speed, aiming) {
  const p = h.userData.parts;
  const amp = Math.min(1, speed / 6) * 0.9;
  const s = Math.sin(phase) * amp;
  p.legL.rotation.x = s; p.legR.rotation.x = -s;
  p.armL.rotation.x = -s * 0.8;
  p.armR.rotation.x = aiming ? -Math.PI / 2 : s * 0.8;
  p.body.position.y = Math.abs(Math.cos(phase)) * amp * 0.06;
}

const WHEEL = new THREE.CylinderGeometry(0.42, 0.42, 0.32, 12); WHEEL.rotateZ(Math.PI / 2);
const CAR_COLORS = [0xd62828, 0xf77f00, 0xfcbf49, 0xeae2b7, 0x003049, 0x2a9d8f, 0xe76f51, 0xffffff, 0x222222, 0x8ecae6, 0xff70a6, 0x70d6ff, 0xa0a0a0];

export const CAR_TYPES = {
  sedan:  { w: 2.0, h: 0.75, l: 4.4, cab: [1.75, 0.62, 2.2, -0.2], top: 30, acc: 14, grip: 5.5, hp: 100 },
  sports: { w: 2.05, h: 0.6, l: 4.5, cab: [1.7, 0.5, 1.7, -0.35], top: 46, acc: 22, grip: 6.5, hp: 90 },
  suv:    { w: 2.2, h: 1.0, l: 4.8, cab: [2.0, 0.8, 2.9, -0.4], top: 28, acc: 12, grip: 5, hp: 140 },
  van:    { w: 2.2, h: 1.6, l: 5.2, cab: [2.1, 0.5, 1.2, 1.6], top: 24, acc: 10, grip: 4.5, hp: 150 },
  taxi:   { w: 2.0, h: 0.75, l: 4.4, cab: [1.75, 0.62, 2.2, -0.2], top: 32, acc: 14, grip: 5.5, hp: 100, color: 0xffc300 },
  police: { w: 2.05, h: 0.75, l: 4.6, cab: [1.75, 0.62, 2.2, -0.2], top: 44, acc: 20, grip: 6.5, hp: 160, color: 0xf4f4f4 },
};

export function makeCar(type = 'sedan', color) {
  const t = CAR_TYPES[type];
  color = color ?? t.color ?? pick(CAR_COLORS);
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);
  const paint = new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.45 });
  const add = (g, m, x, y, z) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; body.add(o); return o; };
  add(new THREE.BoxGeometry(t.w, t.h, t.l), paint, 0, 0.45 + t.h / 2, 0);
  const [cw, ch, cl, cz] = t.cab;
  const glass = mat(0x1d2b3a, { roughness: 0.1, metalness: 0.6 });
  add(new THREE.BoxGeometry(cw, ch, cl), glass, 0, 0.45 + t.h + ch / 2, cz);
  add(new THREE.BoxGeometry(cw + 0.02, 0.08, cl * 0.92), paint, 0, 0.45 + t.h + ch + 0.04, cz);
  if (type === 'police') {
    add(new THREE.BoxGeometry(t.w + 0.02, 0.35, 1.6), mat(0x111111), 0, 0.45 + t.h * 0.55, 0);
  }
  const lightFront = new THREE.MeshStandardMaterial({ color: 0xffffee, emissive: 0xfff2c0, emissiveIntensity: 0.3 });
  const lightBack = new THREE.MeshStandardMaterial({ color: 0x550000, emissive: 0xff1010, emissiveIntensity: 0.4 });
  for (const s of [-1, 1]) {
    add(new THREE.BoxGeometry(0.45, 0.18, 0.05), lightFront, s * (t.w / 2 - 0.35), 0.45 + t.h * 0.7, t.l / 2 + 0.01);
    add(new THREE.BoxGeometry(0.45, 0.16, 0.05), lightBack, s * (t.w / 2 - 0.35), 0.45 + t.h * 0.7, -t.l / 2 - 0.01);
  }
  let sirens = null;
  if (type === 'police') {
    const red = new THREE.MeshBasicMaterial({ color: 0xff2020 });
    const blue = new THREE.MeshBasicMaterial({ color: 0x2050ff });
    const y = 0.45 + t.h + cl * 0 + t.cab[1] + 0.2;
    sirens = [add(new THREE.BoxGeometry(0.6, 0.2, 0.35), red, -0.35, y, t.cab[3]), add(new THREE.BoxGeometry(0.6, 0.2, 0.35), blue, 0.35, y, t.cab[3])];
  }
  if (type === 'taxi') add(new THREE.BoxGeometry(0.8, 0.28, 0.35), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffe066, emissiveIntensity: 0.6 }), 0, 0.45 + t.h + t.cab[1] + 0.22, t.cab[3]);
  const wheels = [];
  const wm = mat(0x151515, { roughness: 0.9 });
  for (const [x, z] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
    const w = new THREE.Mesh(WHEEL, wm);
    w.position.set(x * (t.w / 2 - 0.1), 0.42, z * (t.l / 2 - 0.85));
    w.castShadow = true; root.add(w); wheels.push(w);
  }
  root.userData = { body, wheels, paint, lightFront, lightBack, sirens, spec: t };
  return root;
}
