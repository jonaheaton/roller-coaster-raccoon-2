// How much two-player sends (no phone needed). Plays each situation for 60 s, makes a message 20 times a second as
// the host does, and counts bytes: in all and by world field, for the old format (the whole world every time) and
// for what the game sends now. "Squeezed" is after WebSocket compression with the settings the relay's library uses
// by default (deflate, 4 KB window); an estimate. Run: npm run net:bench
import zlib from "node:zlib";
import { createSender } from "../src/net/pack";
import type { GameState } from "../src/sim/state";
import { FOODS } from "../src/sim/world";
import { SITUATIONS, play } from "./net-situations";

/** The format before 2026-12-23, kept here to compare against: everything, every time. */
function oldFormat(s: GameState) {
  const r3 = (v: number) => Math.round(v * 1000) / 1000, r2 = (v: number) => Math.round(v * 100) / 100;
  const { guests, crowd: _c, crowdDay: _d, crowdHour: _h, ...rest } = s.w;
  const w = JSON.parse(JSON.stringify(rest, (_k, v) => (typeof v === "number" ? r3(v) : v)));
  w.gp = guests.map((g) => [g.id, r2(g.x), r2(g.z), r2(g.facing), g.look, g.from, g.to, g.wait, g.food ? FOODS.indexOf(g.food) : -1, g.bites, g.startled, g.pointing, r2(g.pointX), r2(g.pointZ), g.calm, g.lure, g.lureT, r2(g.rx), r2(g.rz), g.back ? 1 : 0, g.ag ?? -1]);
  return { t: "snap", tick: s.tick, phase: s.phase, r: s.raccoons, w };
}

async function squeezed(msgs: string[]) {
  const d = zlib.createDeflateRaw({ windowBits: 12, memLevel: 5 });
  let n = 0;
  d.on("data", (b: Buffer) => { n += b.length; });
  for (const m of msgs) { d.write(m); await new Promise<void>((ok) => d.flush(zlib.constants.Z_SYNC_FLUSH, ok)); }
  return n - 4 * msgs.length; // (each message leaves off its last 4 bytes)
}
type Fields = Record<string, number>;
const count = (f: Fields, m: { r?: unknown; w?: Record<string, unknown> }) => {
  if (m.r) f.raccoons = (f.raccoons ?? 0) + JSON.stringify(m.r).length + 5;
  for (const [k, v] of Object.entries(m.w ?? {})) f[k] = (f[k] ?? 0) + JSON.stringify(v).length + k.length + 4;
};

for (const sit of SITUATIONS) {
  const sender = createSender(), old: string[] = [], now: string[] = [], oldF: Fields = {}, nowF: Fields = {};
  let ms = 0, awake = 0, whole = 0;
  play(sit, 60, (s) => {
    const o = oldFormat(s); old.push(JSON.stringify(o)); count(oldF, o);
    const t0 = performance.now(), m = sender.next(s), text = JSON.stringify(m); ms += performance.now() - t0;
    now.push(text); awake += s.w.guests.length;
    if (m.t === "whole") whole = Math.max(whole, text.length);
    count(nowF, (m.t === "whole" ? m.s : m.p ?? {}) as Parameters<typeof count>[1]);
  });
  const n = old.length, kb = (b: number) => ((b / n) * 20) / 1024, sum = (a: string[]) => a.reduce((t, m) => t + m.length, 0);
  const worst = (a: string[]) => { let w = 0; for (let i = 0; i + 20 <= n; i += 20) w = Math.max(w, sum(a.slice(i, i + 20)) / 1024); return w; }; // the busiest second
  const top = (f: Fields) => Object.entries(f).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => `${k} ${kb(v).toFixed(1)}`).join(", ");
  console.log(`\n${sit.name} (${(awake / n).toFixed(0)} guests awake)`);
  console.log(`  old: ${kb(sum(old)).toFixed(1)} KB/s mean, ${worst(old).toFixed(1)} busiest second, ${kb(await squeezed(old)).toFixed(1)} squeezed`);
  console.log(`  now: ${kb(sum(now)).toFixed(1)} KB/s mean, ${worst(now).toFixed(1)} busiest second, ${kb(await squeezed(now)).toFixed(1)} squeezed; whole snapshot up to ${(whole / 1024).toFixed(1)} KB (the relay's limit is 64); ${(ms / n).toFixed(2)} ms to make a message`);
  console.log(`  old by field: ${top(oldF)}\n  now by field: ${top(nowF)}`);
}
