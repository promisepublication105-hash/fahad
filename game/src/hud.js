// HUD overlay: stats, wanted stars, minimap, full map, banners, messages.
import { G } from './state.js';
import { N, CELL, ROAD, ORIGIN, BEACH_X, roadPos, WORLD_MIN, WORLD_MAX_X, WORLD_MAX_Z } from './world.js';
import { WEAPONS } from './combat.js';
import { missionsDone, missionCount } from './missions.js';
import { updateTouchUi } from './touch.js';

const $ = (id) => document.getElementById(id);
let mapImg, mini, mctx, big, bctx;
const MAP_SCALE = 1; // px per world unit
const MX0 = WORLD_MIN, MZ0 = WORLD_MIN;

function renderMapImage() {
  const w = Math.ceil((WORLD_MAX_X - MX0 + 400) * MAP_SCALE), h = Math.ceil((WORLD_MAX_Z - MZ0) * MAP_SCALE);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d');
  const X = (v) => (v - MX0) * MAP_SCALE, Z = (v) => (v - MZ0) * MAP_SCALE;
  x.fillStyle = '#4e7a3a'; x.fillRect(0, 0, w, h);
  x.fillStyle = '#e8d49c'; x.fillRect(X(BEACH_X), 0, 70 * MAP_SCALE, h);
  x.fillStyle = '#1d7fa6'; x.fillRect(X(BEACH_X + 70), 0, w, h);
  x.fillStyle = '#2d3036';
  x.fillRect(X(ORIGIN - ROAD / 2), Z(ORIGIN - ROAD / 2), (N * CELL + ROAD) * MAP_SCALE, (N * CELL + ROAD) * MAP_SCALE);
  for (const b of G.world.blocks) {
    x.fillStyle = b.type === 'park' ? '#5aa548' : '#8b8f96';
    x.fillRect(X(b.x0), Z(b.z0), (b.x1 - b.x0) * MAP_SCALE, (b.z1 - b.z0) * MAP_SCALE);
  }
  x.fillStyle = '#b9bec7';
  for (const c2 of G.world.colliders) {
    if (c2.kind !== 'building') continue;
    x.fillRect(X(c2.minX), Z(c2.minZ), (c2.maxX - c2.minX) * MAP_SCALE, (c2.maxZ - c2.minZ) * MAP_SCALE);
  }
  x.strokeStyle = 'rgba(255,210,63,0.35)'; x.lineWidth = 1;
  for (let i = 0; i <= N; i++) {
    x.beginPath(); x.moveTo(X(roadPos(i)), Z(ORIGIN)); x.lineTo(X(roadPos(i)), Z(ORIGIN + N * CELL)); x.stroke();
    x.beginPath(); x.moveTo(X(ORIGIN), Z(roadPos(i))); x.lineTo(X(ORIGIN + N * CELL), Z(roadPos(i))); x.stroke();
  }
  return c;
}

export function initHud() {
  mapImg = renderMapImage();
  mini = $('mini'); mctx = mini.getContext('2d');
  big = $('bigmap'); bctx = big.getContext('2d');
}

function blip(ctx, x, z, color, r, shape = 'dot') {
  ctx.fillStyle = color; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5;
  ctx.beginPath();
  if (shape === 'sq') ctx.rect(x - r, z - r, r * 2, r * 2); else ctx.arc(x, z, r, 0, Math.PI * 2);
  ctx.fill(); ctx.stroke();
}

function drawMap(ctx, W, H, cx, cz, zoom, rot, clipCircle) {
  ctx.save();
  ctx.clearRect(0, 0, W, H);
  if (clipCircle) { ctx.beginPath(); ctx.arc(W / 2, H / 2, W / 2 - 2, 0, Math.PI * 2); ctx.clip(); }
  ctx.fillStyle = clipCircle ? '#4e7a3a' : '#0a1822'; ctx.fillRect(0, 0, W, H);
  ctx.translate(W / 2, H / 2); ctx.rotate(rot); ctx.scale(zoom, zoom); ctx.translate(-(cx - MX0) * MAP_SCALE, -(cz - MZ0) * MAP_SCALE);
  ctx.drawImage(mapImg, 0, 0);
  const P = (x, z) => [(x - MX0) * MAP_SCALE, (z - MZ0) * MAP_SCALE];
  const s = 1 / zoom;
  for (const v of G.vehicles) {
    if (v.police && !v.dead) { const [x, z] = P(v.x, v.z); blip(ctx, x, z, Math.floor(G.time * 4) % 2 ? '#ff3344' : '#3366ff', 4 * s); }
    else if (v.tag === 'target' && !v.dead) { const [x, z] = P(v.x, v.z); blip(ctx, x, z, '#b04dff', 5 * s, 'sq'); }
  }
  for (const p of G.peds) if (p.cop && !p.down) { const [x, z] = P(p.x, p.z); blip(ctx, x, z, '#3366ff', 2.5 * s); }
  if (G.startBlip) { const [x, z] = P(G.startBlip.x, G.startBlip.z); blip(ctx, x, z, '#ff4fa3', 6 * s, 'sq'); }
  if (G.target) { const [x, z] = P(G.target.x, G.target.z); blip(ctx, x, z, '#ffd23f', 6 * s); }
  // player arrow
  const pl = G.player, [px, pz] = P(pl.pos.x, pl.pos.z);
  ctx.translate(px, pz); ctx.rotate(-pl.yaw + Math.PI); ctx.scale(s, s);
  ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(6, 7); ctx.lineTo(0, 3); ctx.lineTo(-6, 7); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
}

function edgeArrow(ctx, W, rot, tx, tz, zoom) {
  // a pointer on the rim when the target is off the minimap
  const pl = G.player;
  const dx = tx - pl.pos.x, dz = tz - pl.pos.z;
  const rx = dx * Math.cos(rot) - dz * Math.sin(rot), rz = dx * Math.sin(rot) + dz * Math.cos(rot);
  const d = Math.hypot(rx, rz) * zoom;
  if (d < W / 2 - 10) return;
  const a = Math.atan2(rz, rx), r = W / 2 - 9;
  ctx.save(); ctx.translate(W / 2 + Math.cos(a) * r, W / 2 + Math.sin(a) * r); ctx.rotate(a);
  ctx.fillStyle = '#ffd23f'; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(7, 0); ctx.lineTo(-5, -6); ctx.lineTo(-5, 6); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
}

const fmtTime = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
let lastHtml = {};
const set = (id, v, prop = 'textContent') => { if (lastHtml[id] !== v) { lastHtml[id] = v; $(id)[prop] = v; } };

export function updateHud(showBig) {
  const pl = G.player;
  const h = Math.floor(G.clock), m = Math.floor((G.clock % 1) * 60);
  set('clock', `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`);
  set('cash', '$' + String(Math.floor(G.cash)).padStart(8, '0'));
  $('hp').style.width = Math.max(0, G.health) + '%';
  $('ar').style.width = G.armor + '%';
  $('arwrap').style.display = G.armor > 0 ? '' : 'none';
  const W = WEAPONS[G.weapon];
  updateTouchUi(W.name);
  set('weapon', pl.car ? (pl.car.police ? 'Police cruiser' : 'In vehicle') : W.name + (G.weapon ? ` · ${G.ammo[G.weapon]}` : ''));
  let stars = '';
  const blink = G.evading && Math.floor(G.time * 3) % 2;
  for (let i = 0; i < 5; i++) stars += `<span class="${i < G.wanted ? (blink ? 'on dim' : 'on') : ''}">★</span>`;
  set('stars', stars, 'innerHTML');
  set('timer', G.mission?.timer != null ? fmtTime(Math.max(0, G.mission.timer)) : '');
  set('objective', G.objective || G.hint || '');
  G.hint = '';
  const msg = G.messages.filter((x) => x.until > G.time);
  G.messages = msg;
  set('msgs', msg.slice(-3).map((x) => `<div>${x.text.replace(/</g, '&lt;')}</div>`).join(''), 'innerHTML');
  const showSpeed = pl.car && !pl.car.dead;
  set('speed', showSpeed ? `${Math.round(Math.abs(pl.car.speed) * 3.6)}<small>km/h</small>` : '', 'innerHTML');
  $('carhp').style.display = showSpeed ? '' : 'none';
  if (showSpeed) $('carhpbar').style.width = Math.max(0, (pl.car.hp / pl.car.spec.hp) * 100) + '%';
  const aiming = !pl.car && G.weapon > 0;
  $('cross').style.display = aiming ? '' : 'none';
  $('hurt').style.opacity = Math.max(0, pl.hurtFlash || 0) * 0.6;
  pl.hurtFlash = Math.max(0, (pl.hurtFlash || 0) - 0.05);
  set('progress', `Story ${missionsDone()}/${missionCount} · Packages ${G.found || 0}/10`);

  // banner + subtitles
  const b = G.banner && G.banner.until > G.time ? G.banner : null;
  $('banner').style.display = b ? '' : 'none';
  if (b) { set('bannerBig', b.big); set('bannerSmall', b.small); $('banner').className = b.good ? 'good' : 'bad'; }
  const cs = G.cutscene && G.cutscene.until > G.time ? G.cutscene : null;
  $('subtitle').style.display = cs ? '' : 'none';
  if (cs) { set('subTitle', cs.title); set('subText', cs.text); }

  // minimap: forward is up
  const fwd = pl.car ? pl.car.heading : pl.camYaw + Math.PI;
  const rot = -Math.PI / 2 - Math.atan2(Math.cos(fwd), Math.sin(fwd));
  const zoom = pl.car ? 1.1 + Math.max(0, 0.6 - Math.abs(pl.car.speed) / 50) : 1.6;
  drawMap(mctx, mini.width, mini.height, pl.pos.x, pl.pos.z, zoom, rot, true);
  const T = G.target || G.startBlip;
  if (T) edgeArrow(mctx, mini.width, rot, T.x, T.z, zoom);
  $('bigwrap').style.display = showBig ? '' : 'none';
  if (showBig) {
    const W2 = big.width = big.clientWidth * devicePixelRatio, H2 = big.height = big.clientHeight * devicePixelRatio;
    const z = Math.min(W2 / (WORLD_MAX_X - MX0 + 60), H2 / (WORLD_MAX_Z - MZ0));
    drawMap(bctx, W2, H2, (MX0 + WORLD_MAX_X + 60) / 2, (MZ0 + WORLD_MAX_Z) / 2, z, 0, false);
  }
}
