// Procedural sound effects with WebAudio. No audio files.
let ctx: AudioContext | null = null;
let muted = (() => { try { return localStorage.getItem("muted") === "1"; } catch { return false; } })();

export function unlockAudio() {
  if (!ctx) ctx = new AudioContext();
  if (ctx.state === "suspended") void ctx.resume();
}

export function isMuted() { return muted; }
export function toggleMute() {
  muted = !muted;
  try { localStorage.setItem("muted", muted ? "1" : "0"); } catch { /* storage unavailable */ }
  return muted;
}

export function blip(freq = 660, ms = 90) {
  if (!ctx || muted) return;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = "triangle";
  o.frequency.setValueAtTime(freq, ctx.currentTime);
  o.frequency.exponentialRampToValueAtTime(freq * 1.5, ctx.currentTime + ms / 1000);
  g.gain.setValueAtTime(0.15, ctx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + ms / 1000);
  o.connect(g).connect(ctx.destination);
  o.start();
  o.stop(ctx.currentTime + ms / 1000);
}

/** The raccoon's chitter: a fast warbling trill. */
export function chitterSound(pitch = 1) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime, dur = 0.45;
  const o = ctx.createOscillator(), g = ctx.createGain(), lfo = ctx.createOscillator(), lfoGain = ctx.createGain();
  o.type = "square";
  o.frequency.setValueAtTime(1100 * pitch, t0);
  o.frequency.linearRampToValueAtTime(1500 * pitch, t0 + dur);
  lfo.frequency.value = 28;
  lfoGain.gain.value = 260 * pitch;
  lfo.connect(lfoGain).connect(o.frequency);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(0.07, t0 + 0.03);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t0); lfo.start(t0);
  o.stop(t0 + dur); lfo.stop(t0 + dur);
}

/** Little claws scrabbling up something. */
export function scrabble() {
  if (!ctx || muted) return;
  for (let i = 0; i < 4; i++) setTimeout(() => blip(300 + i * 60, 40), i * 70);
}

/** A sweep from one pitch to another; the building block for the effects below. */
function sweep(from: number, to: number, ms: number, type: OscillatorType = "triangle", vol = 0.12, delay = 0) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay / 1000, t1 = t0 + ms / 1000;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(from, t0);
  o.frequency.exponentialRampToValueAtTime(to, t1);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t1);
  o.connect(g).connect(ctx.destination);
  o.start(t0); o.stop(t1 + 0.02);
}
/** A guest's startled yelp. */
export function yelp() { sweep(500, 1300, 160, "sawtooth", 0.06); sweep(1300, 900, 120, "sawtooth", 0.05, 150); }
/** Food flying through the air. */
export function whoosh() { sweep(300, 900, 260, "sine", 0.08); }
/** Snapping up food. */
export function gulp() { sweep(700, 260, 110, "square", 0.07); sweep(500, 900, 90, "triangle", 0.08, 110); }
/** Coins! */
export function coinsSound() { [988, 1319, 1568, 1976].forEach((f, i) => sweep(f, f * 1.01, 140, "square", 0.05, i * 70)); }
/** Officer Barb spots you: two sharp whistle blasts. */
export function whistle() { sweep(2400, 2600, 160, "sine", 0.1); sweep(2400, 2700, 260, "sine", 0.1, 230); }
/** Caught: a sad slide down. */
export function caughtSound() { sweep(700, 180, 700, "sawtooth", 0.06); }
/** Put out at the gate: a soft bump. */
export function bump() { sweep(220, 90, 180, "sine", 0.15); }
/** Barb hears something and comes to look. */
export function hmm() { sweep(330, 300, 200, "triangle", 0.07); sweep(300, 380, 220, "triangle", 0.07, 220); }

/** A short, bright fanfare for a finished prank. */
export function fanfare() { [523, 659, 784, 1047].forEach((f, i) => sweep(f, f, 120, "square", 0.045, i * 90)); [523, 659, 784].forEach((f) => sweep(f * 2, f * 2, 420, "triangle", 0.04, 380)); }

/** Bruno: a low, rumbling growl. */
export function growl() { sweep(110, 70, 700, "sawtooth", 0.1); sweep(90, 60, 500, "square", 0.05, 250); }
/** A penguin honk (they honk as they waddle after the fish). */
export function honk(pitch = 1) { sweep(520 * pitch, 380 * pitch, 140, "square", 0.04); }
/** Monkeys going bananas. */
export function shriek() { [0, 1, 2].forEach((i) => { sweep(900 + i * 120, 1700 + i * 100, 120, "sawtooth", 0.035, i * 140); }); }
/** A big splash (the dunk tank). */
export function splash() { sweep(1400, 200, 320, "sawtooth", 0.05); sweep(600, 120, 500, "triangle", 0.08, 60); sweep(2200, 900, 260, "square", 0.02, 120); }
/** Fireworks: a whistle up, then a bang, a few times. */
export function fireworksSound() { [0, 520, 1150, 1500].forEach((d, i) => { sweep(600 + i * 90, 1900, 380, "sine", 0.03, d); sweep(160, 40, 420, "sawtooth", 0.09, d + 400); }); }
/** The piñata's thwack (and the cotton-candy machine's whirr, pitched up). */
export function thwack(pitch = 1) { sweep(240 * pitch, 110 * pitch, 120, "square", 0.09); }
