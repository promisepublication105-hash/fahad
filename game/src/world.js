// Procedural coastal city: road grid, blocks, buildings, palms, lamps, beach, ocean.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { seeded } from './state.js';

export const N = 8;            // blocks per side
export const BLOCK = 64;       // block size
export const ROAD = 18;        // road width
export const CELL = BLOCK + ROAD;
export const ORIGIN = -(N * CELL) / 2;
export const LANE = 4.2;       // lane offset from road centre
export const BEACH_X = ORIGIN + N * CELL + ROAD / 2; // where the sand starts
export const WORLD_MIN = ORIGIN - 40;
export const WORLD_MAX_X = BEACH_X + 70;
export const WORLD_MAX_Z = ORIGIN + N * CELL + 40;

export const roadPos = (i) => ORIGIN + i * CELL;

function facadeTextures(rng) {
  const S = 256, W = 8; // 8x8 windows
  const mk = () => { const c = document.createElement('canvas'); c.width = c.height = S; return c; };
  const base = mk(), glow = mk();
  const b = base.getContext('2d'), g = glow.getContext('2d');
  b.fillStyle = '#ffffff'; b.fillRect(0, 0, S, S);
  g.fillStyle = '#000'; g.fillRect(0, 0, S, S);
  const cw = S / W;
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
    const px = x * cw + 6, py = y * cw + 7, w = cw - 12, h = cw - 12;
    b.fillStyle = '#3d5a73'; b.fillRect(px, py, w, h);
    b.fillStyle = 'rgba(255,255,255,0.25)'; b.fillRect(px, py, w, 3);
    if (rng() < 0.45) {
      g.fillStyle = rng() < 0.7 ? '#ffd890' : '#9fe8ff';
      g.fillRect(px, py, w, h);
    }
  }
  // keep a plain wall patch in the corner for roofs
  b.fillStyle = '#ffffff'; b.fillRect(0, 0, 5, 5);
  const t1 = new THREE.CanvasTexture(base), t2 = new THREE.CanvasTexture(glow);
  for (const t of [t1, t2]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
  }
  return [t1, t2];
}

function buildingGeom(w, h, d, x, z) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  // face order: +x,-x,+y,-y,+z,-z (4 verts each)
  for (let f = 0; f < 6; f++) {
    for (let k = 0; k < 4; k++) {
      const i = f * 4 + k;
      let u = uv.getX(i), v = uv.getY(i);
      if (f === 2 || f === 3) { u = 0.005; v = 0.995; }
      else {
        const span = f < 2 ? d : w;
        u = (u * span) / 32; v = (v * h) / 32;
      }
      uv.setXY(i, u, v);
    }
  }
  g.translate(x, h / 2, z);
  return g;
}

export function buildWorld(scene) {
  const rng = seeded(1987);
  const colliders = [];
  const blocks = [];
  const parking = [];
  const lampSpots = [];
  const palmSpots = [];
  const neon = [];
  const colorSets = [
    0xf7c6d0, 0x9fe3d9, 0xfff1d6, 0xffffff, 0xb9d7f2, 0xffc9a3, 0xc9c3bd, 0xe6d3f5,
  ];
  const geoms = colorSets.map(() => []);
  const [facade, facadeGlow] = facadeTextures(rng);
  const downtown = { x: roadPos(3) + CELL / 2, z: roadPos(3) + CELL / 2 };

  // ground (grass outside the city)
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(2000, 2000),
    new THREE.MeshStandardMaterial({ color: 0x6f9e4f, roughness: 1, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 }),
  );
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.4; ground.receiveShadow = true;
  scene.add(ground);

  // asphalt sheet under the whole grid
  const span = N * CELL + ROAD;
  const asphalt = new THREE.Mesh(
    new THREE.PlaneGeometry(span, span),
    new THREE.MeshStandardMaterial({ color: 0x3a3c40, roughness: 0.9 }),
  );
  asphalt.rotation.x = -Math.PI / 2;
  asphalt.position.set(ORIGIN + (N * CELL) / 2, 0, ORIGIN + (N * CELL) / 2);
  asphalt.receiveShadow = true;
  scene.add(asphalt);

  // beach and ocean
  const sand = new THREE.Mesh(
    new THREE.PlaneGeometry(70, span + 200),
    new THREE.MeshStandardMaterial({ color: 0xead6a4, roughness: 1 }),
  );
  sand.rotation.x = -Math.PI / 2;
  sand.position.set(BEACH_X + 35, 0.02, ORIGIN + (N * CELL) / 2);
  sand.receiveShadow = true;
  scene.add(sand);
  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(1600, 2400, 1, 1),
    new THREE.MeshStandardMaterial({ color: 0x1b8fb5, roughness: 0.15, metalness: 0.4, transparent: true, opacity: 0.92 }),
  );
  water.rotation.x = -Math.PI / 2;
  water.position.set(BEACH_X + 70 + 800, 0.1, 0);
  scene.add(water);

  // blocks
  const sidewalkGeoms = [], grassGeoms = [], lotGeoms = [];
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const x0 = roadPos(i) + ROAD / 2, z0 = roadPos(j) + ROAD / 2;
    const x1 = x0 + BLOCK, z1 = z0 + BLOCK;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const sw = new THREE.BoxGeometry(BLOCK, 0.25, BLOCK); sw.translate(cx, 0.125, cz);
    sidewalkGeoms.push(sw);
    const dd = Math.hypot(cx - downtown.x, cz - downtown.z);
    const beachSide = i === N - 1;
    let type = 'city';
    const r = rng();
    if (!beachSide && dd > 120 && r < 0.14) type = 'park';
    else if (!beachSide && r > 0.9) type = 'parking';
    blocks.push({ i, j, x0, z0, x1, z1, type });

    // lamps on corners + mid-edges
    for (const [lx, lz] of [[x0 + 1.2, z0 + 1.2], [x1 - 1.2, z0 + 1.2], [x0 + 1.2, z1 - 1.2], [x1 - 1.2, z1 - 1.2], [cx, z0 + 1.2], [cx, z1 - 1.2]]) lampSpots.push([lx, lz]);

    const inset = 6;
    if (type === 'park') {
      const g = new THREE.BoxGeometry(BLOCK - inset * 2, 0.1, BLOCK - inset * 2); g.translate(cx, 0.3, cz);
      grassGeoms.push(g);
      for (let k = 0; k < 9; k++) palmSpots.push([x0 + inset + 3 + rng() * (BLOCK - inset * 2 - 6), z0 + inset + 3 + rng() * (BLOCK - inset * 2 - 6)]);
      continue;
    }
    if (type === 'parking') {
      const g = new THREE.BoxGeometry(BLOCK - inset * 2, 0.05, BLOCK - inset * 2); g.translate(cx, 0.28, cz);
      lotGeoms.push(g);
      for (let k = 0; k < 4; k++) parking.push({ x: x0 + 14 + k * 12, z: z0 + 18, rot: 0 });
      for (let k = 0; k < 4; k++) parking.push({ x: x0 + 14 + k * 12, z: z1 - 18, rot: Math.PI });
      continue;
    }
    // split into 2x2 lots, sometimes one big tower
    const inner = BLOCK - inset * 2;
    const big = !beachSide && dd < 150 && rng() < 0.35;
    const lots = big ? [[cx, cz, inner]] : [
      [x0 + inset + inner / 4, z0 + inset + inner / 4, inner / 2],
      [x1 - inset - inner / 4, z0 + inset + inner / 4, inner / 2],
      [x0 + inset + inner / 4, z1 - inset - inner / 4, inner / 2],
      [x1 - inset - inner / 4, z1 - inset - inner / 4, inner / 2],
    ];
    for (const [lx, lz, ls] of lots) {
      if (!big && rng() < 0.08) { palmSpots.push([lx, lz]); continue; }
      const w = ls * (0.7 + rng() * 0.25), d = ls * (0.7 + rng() * 0.25);
      const towerBoost = Math.max(0, 220 - dd) / 220;
      let h = 8 + rng() * 14 + towerBoost * towerBoost * (40 + rng() * 90);
      if (beachSide) h = 8 + rng() * 22;
      h = Math.round(h / 4) * 4;
      const ci = Math.floor(rng() * colorSets.length);
      geoms[ci].push(buildingGeom(w, h, d, lx, lz));
      colliders.push({ minX: lx - w / 2, maxX: lx + w / 2, minZ: lz - d / 2, maxZ: lz + d / 2, h, kind: 'building' });
      if (rng() < 0.35) {
        const side = rng() < 0.5 ? 1 : -1;
        neon.push({ x: lx + side * (w / 2 + 0.15), y: 5 + rng() * 4, z: lz, w: 0.2, h: 1.4, d: Math.min(d * 0.6, 8), c: rng() < 0.5 ? 0xff3fa4 : 0x2ff3ff });
      }
      if (big && h > 60) { // rooftop antenna block
        const a = new THREE.BoxGeometry(w * 0.4, 6, d * 0.4); a.translate(lx, h + 3, lz);
        geoms[ci].push(a);
      }
    }
  }

  // beach boulevard palms and city edge palms
  for (let z = ORIGIN; z < ORIGIN + N * CELL; z += 14) palmSpots.push([BEACH_X + 4, z + 7]);
  for (let z = ORIGIN; z < ORIGIN + N * CELL; z += 26) palmSpots.push([BEACH_X + 30 + Math.sin(z) * 8, z + 3]);

  const mergeAdd = (list, mat, shadow = true) => {
    if (!list.length) return null;
    const m = new THREE.Mesh(mergeGeometries(list), mat);
    m.castShadow = shadow; m.receiveShadow = true; scene.add(m); return m;
  };
  mergeAdd(sidewalkGeoms, new THREE.MeshStandardMaterial({ color: 0xc8c2b8, roughness: 0.95 }), false);
  mergeAdd(grassGeoms, new THREE.MeshStandardMaterial({ color: 0x5fae4a, roughness: 1 }), false);
  mergeAdd(lotGeoms, new THREE.MeshStandardMaterial({ color: 0x2f3134, roughness: 0.9 }), false);
  const windowMats = [];
  geoms.forEach((list, ci) => {
    const mat = new THREE.MeshStandardMaterial({
      color: colorSets[ci], map: facade, emissiveMap: facadeGlow, emissive: 0xffffff,
      emissiveIntensity: 0, roughness: 0.75, metalness: 0.05,
    });
    windowMats.push(mat);
    mergeAdd(list, mat);
  });

  // road markings: centre dashes and crosswalks (instanced)
  const dashGeo = new THREE.PlaneGeometry(0.3, 3); dashGeo.rotateX(-Math.PI / 2);
  const dashes = [];
  for (let a = 0; a <= N; a++) for (let b = 0; b < N; b++) {
    const s = roadPos(b) + ROAD / 2 + 2, e = roadPos(b + 1) - ROAD / 2 - 2;
    for (let t = s; t < e; t += 6) {
      dashes.push([roadPos(a), t + 1.5, 0]);
      dashes.push([t + 1.5, roadPos(a), Math.PI / 2]);
    }
  }
  const dm = new THREE.InstancedMesh(dashGeo, new THREE.MeshBasicMaterial({ color: 0xf2c94c, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), dashes.length);
  const o = new THREE.Object3D();
  dashes.forEach(([x, z, r], k) => { o.position.set(x, 0.03, z); o.rotation.set(0, r, 0); o.updateMatrix(); dm.setMatrixAt(k, o.matrix); });
  scene.add(dm);
  const zebraGeo = new THREE.PlaneGeometry(0.9, 5); zebraGeo.rotateX(-Math.PI / 2);
  const zebras = [];
  for (let a = 0; a <= N; a++) for (let b = 0; b <= N; b++) {
    const x = roadPos(a), z = roadPos(b);
    for (let k = -3; k <= 3; k++) {
      zebras.push([x + k * 2, z - ROAD / 2 - 2.5, 0], [x + k * 2, z + ROAD / 2 + 2.5, 0]);
      zebras.push([x - ROAD / 2 - 2.5, z + k * 2, Math.PI / 2], [x + ROAD / 2 + 2.5, z + k * 2, Math.PI / 2]);
    }
  }
  const lim = (v) => v > ORIGIN - ROAD / 2 && v < ORIGIN + N * CELL + ROAD / 2;
  zebras.splice(0, zebras.length, ...zebras.filter(([x, z]) => lim(x) && lim(z)));
  const zm = new THREE.InstancedMesh(zebraGeo, new THREE.MeshBasicMaterial({ color: 0xe8e8e8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), zebras.length);
  zebras.forEach(([x, z, r], k) => { o.position.set(x, 0.03, z); o.rotation.set(0, r, 0); o.updateMatrix(); zm.setMatrixAt(k, o.matrix); });
  scene.add(zm);

  // palms
  const trunkGeo = new THREE.CylinderGeometry(0.22, 0.35, 9, 6); trunkGeo.translate(0, 4.5, 0);
  const leafParts = [];
  for (let k = 0; k < 7; k++) {
    const l = new THREE.ConeGeometry(0.9, 5, 4, 1); l.scale(1, 1, 0.25);
    l.translate(0, 2.5, 0); l.rotateZ(-1.25); l.rotateY((k / 7) * Math.PI * 2); l.translate(0, 9, 0);
    leafParts.push(l);
  }
  const leafGeo = mergeGeometries(leafParts);
  const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshStandardMaterial({ color: 0x8a6a45, roughness: 1 }), palmSpots.length);
  const leaves = new THREE.InstancedMesh(leafGeo, new THREE.MeshStandardMaterial({ color: 0x2f8f3a, roughness: 0.9, side: THREE.DoubleSide }), palmSpots.length);
  palmSpots.forEach(([x, z], k) => {
    const s = 0.8 + rng() * 0.5;
    o.position.set(x, 0.2, z); o.rotation.set((rng() - 0.5) * 0.15, rng() * 6, (rng() - 0.5) * 0.15); o.scale.set(s, s, s); o.updateMatrix();
    trunks.setMatrixAt(k, o.matrix); leaves.setMatrixAt(k, o.matrix);
    colliders.push({ minX: x - 0.4, maxX: x + 0.4, minZ: z - 0.4, maxZ: z + 0.4, h: 9 * s, kind: 'tree' });
  });
  trunks.castShadow = leaves.castShadow = true;
  scene.add(trunks, leaves);
  o.scale.set(1, 1, 1);

  // street lamps
  const poleGeo = new THREE.CylinderGeometry(0.09, 0.12, 6, 5); poleGeo.translate(0, 3, 0);
  const headGeo = new THREE.BoxGeometry(0.6, 0.25, 0.6); headGeo.translate(0, 6.1, 0);
  const poles = new THREE.InstancedMesh(poleGeo, new THREE.MeshStandardMaterial({ color: 0x2b2e33 }), lampSpots.length);
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xfff3c4, emissive: 0xffd27a, emissiveIntensity: 0 });
  const heads = new THREE.InstancedMesh(headGeo, lampMat, lampSpots.length);
  lampSpots.forEach(([x, z], k) => { o.position.set(x, 0.2, z); o.rotation.set(0, 0, 0); o.updateMatrix(); poles.setMatrixAt(k, o.matrix); heads.setMatrixAt(k, o.matrix); });
  scene.add(poles, heads);

  // neon signs
  const neonGeo = new THREE.BoxGeometry(1, 1, 1);
  const nm = new THREE.InstancedMesh(neonGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }), Math.max(1, neon.length));
  neon.forEach((n, k) => { o.position.set(n.x, n.y, n.z); o.scale.set(n.w, n.h, n.d); o.updateMatrix(); nm.setMatrixAt(k, o.matrix); nm.setColorAt(k, new THREE.Color(n.c)); });
  o.scale.set(1, 1, 1);
  scene.add(nm);

  // invisible world bounds
  colliders.push({ minX: WORLD_MIN - 10, maxX: WORLD_MIN, minZ: -2000, maxZ: 2000, h: 99, kind: 'wall' });
  colliders.push({ minX: WORLD_MAX_X, maxX: WORLD_MAX_X + 10, minZ: -2000, maxZ: 2000, h: 99, kind: 'wall' });
  colliders.push({ minX: -2000, maxX: 2000, minZ: WORLD_MIN - 10, maxZ: WORLD_MIN, h: 99, kind: 'wall' });
  colliders.push({ minX: -2000, maxX: 2000, minZ: WORLD_MAX_Z, maxZ: WORLD_MAX_Z + 10, h: 99, kind: 'wall' });

  // spatial hash for collider lookups
  const HC = 16, hash = new Map();
  colliders.forEach((c) => {
    if (c.kind === 'wall') return;
    for (let gx = Math.floor(c.minX / HC); gx <= Math.floor(c.maxX / HC); gx++)
      for (let gz = Math.floor(c.minZ / HC); gz <= Math.floor(c.maxZ / HC); gz++) {
        const key = gx * 10007 + gz;
        if (!hash.has(key)) hash.set(key, []);
        hash.get(key).push(c);
      }
  });
  const walls = colliders.filter((c) => c.kind === 'wall');
  function query(x, z, r) {
    const out = new Set(walls);
    for (let gx = Math.floor((x - r) / HC); gx <= Math.floor((x + r) / HC); gx++)
      for (let gz = Math.floor((z - r) / HC); gz <= Math.floor((z + r) / HC); gz++) {
        const l = hash.get(gx * 10007 + gz);
        if (l) for (const c of l) out.add(c);
      }
    return out;
  }

  // push a circle out of all boxes; returns normal of the last hit or null
  function collideCircle(p, r) {
    let hit = null;
    for (const c of query(p.x, p.z, r + 1)) {
      const nx = Math.max(c.minX, Math.min(p.x, c.maxX));
      const nz = Math.max(c.minZ, Math.min(p.z, c.maxZ));
      const dx = p.x - nx, dz = p.z - nz, d2 = dx * dx + dz * dz;
      if (d2 < r * r) {
        if (d2 > 1e-6) {
          const d = Math.sqrt(d2);
          p.x = nx + (dx / d) * r; p.z = nz + (dz / d) * r;
          hit = { x: dx / d, z: dz / d, c };
        } else { // centre inside the box: push out the short way
          const l = p.x - c.minX, rr = c.maxX - p.x, t = p.z - c.minZ, b = c.maxZ - p.z;
          const m = Math.min(l, rr, t, b);
          if (m === l) { p.x = c.minX - r; hit = { x: -1, z: 0, c }; }
          else if (m === rr) { p.x = c.maxX + r; hit = { x: 1, z: 0, c }; }
          else if (m === t) { p.z = c.minZ - r; hit = { x: 0, z: -1, c }; }
          else { p.z = c.maxZ + r; hit = { x: 0, z: 1, c }; }
        }
      }
    }
    return hit;
  }

  const nearestNode = (x, z) => [
    Math.max(0, Math.min(N, Math.round((x - ORIGIN) / CELL))),
    Math.max(0, Math.min(N, Math.round((z - ORIGIN) / CELL))),
  ];
  const onRoad = (x, z) => {
    const fx = (((x - ORIGIN) % CELL) + CELL) % CELL, fz = (((z - ORIGIN) % CELL) + CELL) % CELL;
    const inGrid = x > ORIGIN - ROAD / 2 && x < ORIGIN + N * CELL + ROAD / 2 && z > ORIGIN - ROAD / 2 && z < ORIGIN + N * CELL + ROAD / 2;
    return inGrid && (fx < ROAD / 2 || fx > CELL - ROAD / 2 || fz < ROAD / 2 || fz > CELL - ROAD / 2);
  };

  return {
    colliders, query, collideCircle, blocks, parking, nearestNode, onRoad,
    windowMats, lampMat, water, downtown,
  };
}
