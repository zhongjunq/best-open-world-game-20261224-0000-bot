// WebAudio synth: every sound is generated, no audio files. A gentle
// pentatonic pluck loop plays while exploring; effects are tiny envelopes.
let ctx = null, master = null, musicTimer = 0, noteIdx = 0;

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination);
  } catch { ctx = null; }
}

function tone(freq, dur, type = 'sine', vol = 0.2, slideTo = null, delay = 0) {
  if (!ctx) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator(), g = ctx.createGain();
  osc.type = type; osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(vol, t0 + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g); g.connect(master);
  osc.start(t0); osc.stop(t0 + dur + 0.05);
}

export const sfx = {
  coin()  { tone(1318, 0.12, 'triangle', 0.16); tone(1760, 0.18, 'triangle', 0.14, null, 0.06); },
  shard() { [880, 1174, 1568].forEach((f, i) => tone(f, 0.35, 'sine', 0.16, null, i * 0.09)); },
  swing() { tone(520, 0.14, 'sawtooth', 0.05, 140); },
  hit()   { tone(190, 0.16, 'square', 0.12, 90); },
  hurt()  { tone(320, 0.25, 'square', 0.14, 160); },
  quest() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.4, 'triangle', 0.18, null, i * 0.11)); },
  bell()  { tone(784, 1.4, 'sine', 0.22); tone(1175, 1.1, 'sine', 0.10); tone(1568, 0.8, 'sine', 0.06); },
  cart()  { tone(140, 0.2, 'triangle', 0.12, 110); tone(210, 0.15, 'triangle', 0.08, null, 0.08); },
  talk()  { tone(660 + Math.random() * 220, 0.09, 'sine', 0.07); },
  splash(){ tone(400, 0.2, 'sine', 0.06, 180); },
};

// Slow wandering melody in C major pentatonic; called once per frame.
const SCALE = [261.6, 293.7, 329.6, 392.0, 440.0, 523.3, 587.3, 659.3];
export function updateMusic(dt, playing) {
  if (!ctx || !playing) return;
  musicTimer -= dt;
  if (musicTimer <= 0) {
    musicTimer = 0.9 + Math.random() * 0.9;
    noteIdx = Math.max(0, Math.min(SCALE.length - 1, noteIdx + [-2, -1, 0, 1, 1, 2][Math.floor(Math.random() * 6)]));
    tone(SCALE[noteIdx], 1.1, 'triangle', 0.055);
    if (Math.random() < 0.3) tone(SCALE[noteIdx] / 2, 1.6, 'sine', 0.05);
  }
}
