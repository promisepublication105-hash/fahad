// Keyboard + mouse input with pointer lock.
export const keys = new Set();
export const pressed = new Set();   // keys pressed this frame
export const mouse = { dx: 0, dy: 0, down: false, clicked: false, wheel: 0, locked: false };

export function initInput(canvas, onLockChange) {
  addEventListener('keydown', (e) => {
    if (['Space', 'ArrowUp', 'ArrowDown', 'Tab'].includes(e.code)) e.preventDefault();
    if (!keys.has(e.code)) pressed.add(e.code);
    keys.add(e.code);
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());
  canvas.addEventListener('mousedown', (e) => {
    if (e.button === 0) { mouse.down = true; mouse.clicked = true; }
    if (e.button === 2) mouse.aim = true;
  });
  addEventListener('mouseup', (e) => {
    if (e.button === 0) mouse.down = false;
    if (e.button === 2) mouse.aim = false;
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  addEventListener('mousemove', (e) => {
    // without pointer lock (some embeds refuse it) drag with the right button to look
    if (!mouse.locked && !(e.buttons & 2)) return;
    mouse.dx += e.movementX; mouse.dy += e.movementY;
  });
  addEventListener('wheel', (e) => { mouse.wheel += Math.sign(e.deltaY); }, { passive: true });
  document.addEventListener('pointerlockchange', () => {
    mouse.locked = document.pointerLockElement === canvas;
    onLockChange?.(mouse.locked);
  });
}

export function requestLock(canvas) {
  try {
    const p = canvas.requestPointerLock?.();
    if (p && p.catch) p.catch(() => {});
  } catch { /* sandbox may refuse */ }
}

export function endFrame() {
  pressed.clear();
  mouse.dx = mouse.dy = 0;
  mouse.clicked = false;
  mouse.wheel = 0;
}

// on-screen joystick (touch.js writes it): x right, y down, each -1..1
export const stick = { x: 0, y: 0 };
const STICK_AXES = { KeyW: () => -stick.y, KeyD: () => stick.x };

// keys pressed by on-screen buttons
export function vDown(code) { if (!keys.has(code)) pressed.add(code); keys.add(code); }
export function vUp(code) { keys.delete(code); }
export function vTap(code) { pressed.add(code); }

// keyboard first; when no key is held, the joystick gives an analog value
export const axis = (neg, pos) => {
  const k = (keys.has(pos) ? 1 : 0) - (keys.has(neg) ? 1 : 0);
  if (k || !STICK_AXES[pos]) return k;
  const v = STICK_AXES[pos]();
  return Math.abs(v) < 0.12 ? 0 : v;
};
