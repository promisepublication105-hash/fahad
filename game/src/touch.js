// Touch controls: floating joystick (left), drag to look (right), context buttons.
import { G } from './state.js';
import { mouse, stick, vDown, vUp, vTap } from './input.js';

const $ = (id) => document.getElementById(id);
const R = 52; // joystick travel in px

// phones and tablets (a touchscreen laptop switches on the first time it is touched)
export const isTouchDevice = () => matchMedia('(pointer: coarse)').matches;

export function enableTouchUi() {
  if (G.touch) return;
  G.touch = true;
  document.body.classList.add('touch');
}

export function initTouch({ onPause }) {
  if (isTouchDevice()) enableTouchUi();
  addEventListener('touchstart', enableTouchUi, { passive: true, once: true });

  const layer = $('touch'), base = $('stickBase'), knob = $('stickKnob');
  let stickId = null, ox = 0, oy = 0, lookId = null, lx = 0, ly = 0;

  const restStick = () => {
    stickId = null; stick.x = stick.y = 0;
    Object.assign(base.style, { left: '', top: '', bottom: '' }); knob.style.transform = '';
    base.classList.remove('live');
  };

  layer.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' || e.target.closest('button')) return;
    e.preventDefault();
    if (e.clientX < innerWidth * 0.45 && stickId === null) {
      stickId = e.pointerId; ox = e.clientX; oy = e.clientY;
      const half = base.offsetWidth / 2;
      Object.assign(base.style, { left: ox - half + 'px', top: oy - half + 'px', bottom: 'auto' });
      base.classList.add('live');
    } else if (lookId === null) {
      lookId = e.pointerId; lx = e.clientX; ly = e.clientY;
    }
    try { layer.setPointerCapture(e.pointerId); } catch { /* ignore */ }
  });
  layer.addEventListener('pointermove', (e) => {
    if (e.pointerId === stickId) {
      let dx = e.clientX - ox, dy = e.clientY - oy;
      const d = Math.hypot(dx, dy);
      if (d > R) { dx *= R / d; dy *= R / d; }
      stick.x = dx / R; stick.y = dy / R;
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
    } else if (e.pointerId === lookId) {
      mouse.dx += (e.clientX - lx) * 2.2; mouse.dy += (e.clientY - ly) * 1.6;
      lx = e.clientX; ly = e.clientY;
    }
  });
  const end = (e) => {
    if (e.pointerId === stickId) restStick();
    if (e.pointerId === lookId) lookId = null;
  };
  layer.addEventListener('pointerup', end);
  layer.addEventListener('pointercancel', end);

  // buttons: data-hold keeps a key down, data-tap presses it once
  for (const b of layer.querySelectorAll('button')) {
    const hold = b.dataset.hold, tap = b.dataset.tap;
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      try { b.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      b.classList.add('on');
      if (hold) vDown(hold);
      if (tap) vTap(tap);
      if (b.id === 'tFire') { mouse.down = true; mouse.clicked = true; mouse.touchFire = true; }
      if (b.id === 'tPause') onPause();
    });
    const up = () => {
      b.classList.remove('on');
      if (hold) vUp(hold);
      if (b.id === 'tFire') { mouse.down = false; mouse.touchFire = false; }
    };
    b.addEventListener('pointerup', up);
    b.addEventListener('pointercancel', up);
    b.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  // don't leave anything held down if the app loses focus mid-touch
  addEventListener('blur', () => { restStick(); lookId = null; mouse.down = false; });
}

// show the buttons that make sense right now
let lastMode = '';
export function updateTouchUi(weaponName) {
  if (!G.touch) return;
  const pl = G.player;
  const mode = pl.car ? 'car' : G.nearCar ? 'near' : 'foot';
  if (mode !== lastMode) {
    document.body.classList.toggle('incar', mode === 'car');
    document.body.classList.toggle('nearcar', mode === 'near');
    $('tCar').textContent = mode === 'car' ? 'Get out' : 'Get in';
    lastMode = mode;
  }
  const w = $('tWeapon');
  if (w.textContent !== weaponName) w.textContent = weaponName;
}
