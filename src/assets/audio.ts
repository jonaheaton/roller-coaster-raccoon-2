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
export function sweep(from: number, to: number, ms: number, type: OscillatorType = "triangle", vol = 0.12, delay = 0) {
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

/** A burst of hiss through a filter: bristles, clatter, rustling. */
export function hiss(freq: number, ms: number, vol: number, delay = 0, q = 0.8) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay / 1000, n = Math.ceil((ctx.sampleRate * ms) / 1000), buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  src.buffer = buf; f.type = "bandpass"; f.frequency.value = freq; f.Q.value = q;
  g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + Math.min(0.03, ms / 4000)); g.gain.exponentialRampToValueAtTime(0.0001, t0 + ms / 1000);
  src.connect(f).connect(g).connect(ctx.destination); src.start(t0);
}
/** The food-court bins going over: three clangs, a rolling rattle and a shower of wrappers. */
export function binCrash() {
  [0, 110, 230].forEach((d, i) => { sweep(340 - i * 50, 95, 260, "square", 0.08, d); sweep(1250 + i * 190, 760, 160, "triangle", 0.06, d); hiss(1800, 140, 0.25, d); });
  for (let i = 0; i < 5; i++) sweep(420 - i * 30, 260, 60, "square", 0.03, 420 + i * 85);
  hiss(5200, 700, 0.07, 260);
}
/** One stroke of Pat's broom. near: 0 (far off) to 1 (right here). */
export function broomSound(near = 1) { hiss(2600, 260, 0.11 * near, 0, 0.6); }
/** Three pump bottles under a falling raccoon: a fat splurt and a spatter. */
export function splurt() { sweep(520, 70, 340, "sawtooth", 0.08); sweep(300, 900, 90, "square", 0.04); hiss(900, 420, 0.22, 20, 1.4); for (let i = 0; i < 5; i++) hiss(2400 - i * 250, 70, 0.08, 330 + i * 70, 2); }
/** One wet stroke of Mo's mop. */
export function mopSound(near = 1) { hiss(850, 330, 0.12 * near, 0, 1.1); sweep(240, 170, 160, "sine", 0.03 * near, 120); }
/** A duck going down a drain, and the water coming over. */
export function glug() { sweep(900, 1500, 90, "square", 0.05); [0, 150, 280, 390, 480].forEach((d, i) => sweep(300 - i * 25, 120, 110, "sine", 0.12, 160 + d)); hiss(1300, 1100, 0.09, 420, 0.5); }
/** ...and out it comes again. */
export function popOutSound() { sweep(180, 1100, 90, "sine", 0.16); sweep(1200, 1600, 120, "square", 0.04, 130); hiss(700, 700, 0.07, 120, 0.7); }
/** Soap squeaking out from under somebody's nose. */
export function soapSqueak() { sweep(700, 1700, 120, "sine", 0.08); sweep(1500, 900, 90, "sine", 0.06, 130); }
/** Foam going up. */
export function fizz() { hiss(4200, 1800, 0.07, 0, 0.6); hiss(2200, 1400, 0.05, 250, 0.7); [0, 260, 470, 800, 1100].forEach((d, i) => sweep(500 + i * 130, 900 + i * 130, 60, "sine", 0.05, d)); }
/** The popcorn cart going up: a bang, and then a hundred little ones. */
export function kaboom() { hiss(300, 700, 0.2, 0, 0.5); sweep(160, 40, 600, "sawtooth", 0.14); for (let i = 0; i < 26; i++) popOne(120 + i * i * 2.6); }
/** One kernel. */
export function popOne(delay = 0) { sweep(420 + Math.random() * 500, 900 + Math.random() * 500, 35, "square", 0.04, delay); }
/** A boot in popcorn. */
export function crunch(near = 1) { hiss(2400, 70, 0.07 * near, 0, 1.2); hiss(1700, 60, 0.06 * near, 60, 1.4); }
/** A whole bunch of balloons getting away. */
export function balloonsAway() { for (let i = 0; i < 6; i++) sweep(300 + i * 90, 620 + i * 110, 260, "sine", 0.05, i * 90); hiss(1800, 900, 0.04, 80, 0.4); }
/** The Night Owl stopping dead. */
export function screech() { sweep(2300, 900, 700, "sawtooth", 0.05); sweep(1500, 500, 800, "square", 0.03, 60); sweep(120, 60, 250, "sine", 0.18, 700); }
/** A balloon, popped. */
export function popBalloon(near = 1) { hiss(1500, 60, 0.16 * near, 0, 0.6); sweep(500, 120, 70, "square", 0.05 * near); }
/** One heave on Gus's spanner. */
export function clank(near = 1) { sweep(1500, 1100, 90, "triangle", 0.07 * near); sweep(620, 560, 160, "square", 0.025 * near); }
/** A ride coming back to life. */
export function powerUp() { sweep(90, 420, 700, "sawtooth", 0.05); sweep(700, 700, 90, "square", 0.04, 620); }
/** A bin set back on its feet. */
export function binUp() { sweep(180, 120, 110, "square", 0.07); hiss(1500, 90, 0.1); }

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
/** A rubber duck, squeezed and let go. */
export function squeak() { sweep(900, 1700, 90, "square", 0.05); sweep(1600, 1000, 120, "square", 0.04, 130); }
