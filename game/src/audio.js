// Everything you hear is synthesised with WebAudio: no audio files.
let ctx = null, master = null, engine = null, siren = null, radio = null;
let noiseBuf = null;

export function initAudio() {
  if (ctx) { ctx.resume?.(); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
  } catch { return; }
  master = ctx.createGain(); master.gain.value = 0.55; master.connect(ctx.destination);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

  // engine: two detuned saws through a lowpass
  const eg = ctx.createGain(); eg.gain.value = 0;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 600;
  const o1 = ctx.createOscillator(), o2 = ctx.createOscillator();
  o1.type = 'sawtooth'; o2.type = 'square'; o1.frequency.value = 50; o2.frequency.value = 25;
  const g2 = ctx.createGain(); g2.gain.value = 0.4;
  o1.connect(lp); o2.connect(g2).connect(lp); lp.connect(eg).connect(master);
  o1.start(); o2.start();
  engine = { eg, o1, o2, lp };

  const sg = ctx.createGain(); sg.gain.value = 0;
  const so = ctx.createOscillator(); so.type = 'triangle'; so.frequency.value = 700;
  so.connect(sg).connect(master); so.start();
  siren = { sg, so };
}

function noise(dur, freq, q, vol, type = 'bandpass', decay = dur) {
  if (!ctx) return;
  const s = ctx.createBufferSource(); s.buffer = noiseBuf;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = ctx.createGain(); const t = ctx.currentTime;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + decay);
  s.connect(f).connect(g).connect(master); s.start(t, Math.random() * 0.5); s.stop(t + dur);
}
function tone(freq, dur, vol, type = 'sine', slide = 0, delay = 0) {
  if (!ctx) return;
  const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + delay;
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(master); o.start(t); o.stop(t + dur + 0.02);
}

export function sfx(name, vol = 1) {
  if (!ctx) return;
  switch (name) {
    case 'shot': noise(0.25, 1400, 0.7, 0.5 * vol, 'bandpass', 0.18); tone(140, 0.12, 0.3 * vol, 'square', -100); break;
    case 'boom': noise(1.6, 180, 0.5, 1.2 * vol, 'lowpass', 1.5); tone(60, 0.9, 0.8 * vol, 'sine', -40); break;
    case 'rocket': noise(0.5, 800, 1, 0.4, 'bandpass', 0.5); break;
    case 'crash': noise(0.5, 500, 0.6, 0.7 * vol, 'lowpass', 0.4); break;
    case 'hit': noise(0.15, 300, 1, 0.5, 'lowpass', 0.12); break;
    case 'punch': noise(0.12, 200, 1, 0.6, 'lowpass', 0.1); break;
    case 'whoosh': noise(0.2, 900, 2, 0.15, 'bandpass', 0.18); break;
    case 'hurt': tone(220, 0.15, 0.25, 'square', -120); break;
    case 'click': tone(1200, 0.03, 0.2, 'square'); break;
    case 'door': noise(0.15, 250, 1, 0.4, 'lowpass', 0.12); tone(90, 0.1, 0.2, 'square'); break;
    case 'horn': tone(392, 0.45, 0.18, 'square'); tone(494, 0.45, 0.14, 'square'); break;
    case 'cash': tone(988, 0.08, 0.2, 'square'); tone(1319, 0.3, 0.2, 'square', 0, 0.08); break;
    case 'pickup': tone(660, 0.1, 0.2, 'triangle'); tone(880, 0.2, 0.2, 'triangle', 0, 0.1); break;
    case 'star': tone(880, 0.12, 0.2, 'square'); tone(660, 0.25, 0.2, 'square', 0, 0.12); break;
    case 'clear': [523, 659, 784].forEach((f, i) => tone(f, 0.3, 0.18, 'triangle', 0, i * 0.1)); break;
    case 'mission': [392, 523, 659, 784, 1047].forEach((f, i) => tone(f, 0.4, 0.18, 'square', 0, i * 0.11)); break;
    case 'fail': [392, 311, 233].forEach((f, i) => tone(f, 0.45, 0.2, 'sawtooth', 0, i * 0.18)); break;
    case 'checkpoint': tone(1046, 0.15, 0.22, 'triangle'); break;
  }
}

export function setEngine(on, speed, top) {
  if (!engine) return;
  const t = ctx.currentTime;
  const r = Math.min(1, Math.abs(speed) / top);
  const gear = Math.min(4, Math.floor(r * 5));
  const rpm = 0.25 + ((r * 5) % 1) * 0.75 * (gear < 4 ? 1 : 0.2) + gear * 0.05;
  engine.o1.frequency.setTargetAtTime(45 + rpm * 120, t, 0.05);
  engine.o2.frequency.setTargetAtTime(22 + rpm * 60, t, 0.05);
  engine.lp.frequency.setTargetAtTime(400 + rpm * 1400, t, 0.05);
  engine.eg.gain.setTargetAtTime(on ? 0.06 + r * 0.05 : 0, t, 0.1);
}

export function setSiren(vol) {
  if (!siren) return;
  const t = ctx.currentTime;
  siren.sg.gain.setTargetAtTime(vol * 0.05, t, 0.2);
  siren.so.frequency.setTargetAtTime(Math.floor(t * 1.6) % 2 ? 960 : 720, t, 0.05);
}

// ---------- tiny synthwave radio ----------
const SONGS = [
  { name: 'Sunset Drive FM', bpm: 104, root: 45, prog: [0, -4, 3, -2], lead: [12, 15, 19, 22, 19, 15, 12, 10] },
  { name: 'Bayside Beats', bpm: 92, root: 41, prog: [0, 5, 3, -2], lead: [7, 10, 12, 10, 7, 5, 3, 5] },
  { name: 'Neon Highway', bpm: 124, root: 40, prog: [0, 0, -4, -2], lead: [12, 19, 17, 15, 12, 19, 22, 24] },
];
const mtof = (m) => 440 * 2 ** ((m - 69) / 12);
export function radioToggle() {
  if (!ctx) return null;
  if (radio) { radio.station = (radio.station + 1) % (SONGS.length + 1); if (radio.station === SONGS.length) { clearInterval(radio.timer); radio = null; return 'Radio off'; } return SONGS[radio.station].name; }
  radio = { station: 0, step: 0, next: ctx.currentTime + 0.1 };
  radio.timer = setInterval(scheduleRadio, 50);
  return SONGS[0].name;
}
function scheduleRadio() {
  if (!radio) return;
  const s = SONGS[radio.station], st = 60 / s.bpm / 4;
  while (radio.next < ctx.currentTime + 0.2) {
    const k = radio.step, t = radio.next, bar = Math.floor(k / 16) % 4, chord = s.root + s.prog[bar];
    const play = (f, d, v, type, cut) => {
      const o = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = cut;
      o.type = type; o.frequency.value = f;
      g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + d);
      o.connect(lp).connect(g).connect(master); o.start(t); o.stop(t + d + 0.02);
    };
    if (k % 2 === 0) play(mtof(chord - 12 + (k % 4 === 2 ? 12 : 0)), st * 1.8, 0.09, 'sawtooth', 500);
    if (k % 4 === 0) { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.15); g.gain.setValueAtTime(0.35, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.2); o.connect(g).connect(master); o.start(t); o.stop(t + 0.22); }
    if (k % 8 === 4) { const n = ctx.createBufferSource(); n.buffer = noiseBuf; const g = ctx.createGain(), f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 1500; g.gain.setValueAtTime(0.18, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.15); n.connect(f).connect(g).connect(master); n.start(t); n.stop(t + 0.16); }
    if (k % 2 === 1) { const n = ctx.createBufferSource(); n.buffer = noiseBuf; const g = ctx.createGain(), f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 7000; g.gain.setValueAtTime(0.05, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.04); n.connect(f).connect(g).connect(master); n.start(t); n.stop(t + 0.05); }
    if (k % 16 === 0) for (const iv of [0, 3, 7]) play(mtof(chord + 12 + iv), st * 14, 0.025, 'sawtooth', 1200);
    if (k % 2 === 0 && (k >> 1) % 8 !== 7) play(mtof(chord + 12 + s.lead[(k >> 1) % 8]), st * 1.5, 0.035, 'square', 2200);
    radio.next += st; radio.step++;
  }
}
