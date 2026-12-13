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
