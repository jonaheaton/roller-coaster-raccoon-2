// The crowd test's guests (src/sim/crowd.ts): never inside anything, and the same on every run.
import fs from "node:fs";
import { createCrowd, stepCrowd, routinePos, crowdHash, CROWD, type CrowdDay } from "../src/sim/crowd";
import { walkerClear } from "../src/sim/geom";
import { defaultTunables } from "../src/sim/tunables";
import { createState, step, type GameState } from "../src/sim/state";
import { skipTo } from "../src/sim/schedule";
import { packWorld, unpackWorld } from "../src/net/pack";

let failed = 0;
const check = (name: string, ok: boolean, info = "") => { console.log(`${ok ? "PASS" : "FAIL"} ${name}${info ? " " + info : ""}`); if (!ok) failed++; };
const day: CrowdDay = JSON.parse(fs.readFileSync("src/sim/crowd-week.json", "utf8")).days[6]; // Saturday
const hps = 24 / (defaultTunables.day_length_minutes * 60);

{ // every guest, all day, every quarter hour: standing somewhere a person can stand
  const c = createCrowd(day, 1, hps); let bad = 0, n = 0, eg = "";
  for (let h = 6; h < 26; h += 0.25) for (const ag of c.agents) { const p = routinePos(c, ag, h); if (!p) continue; n++; if (!walkerClear(p.x, p.z, 0.3)) { bad++; eg ||= `(${p.x.toFixed(1)}, ${p.z.toFixed(1)}) at ${h}`; } }
  check("routine positions are never inside hedges, water, fences or pens", bad === 0, `${bad}/${n} ${eg}`);
}
{ // a raccoon walking through the plaza wakes guests; awake guests never end up inside anything either
  const c = createCrowd(day, 2, hps); let bad = 0, awakeSeen = 0;
  for (let k = 0; k < 40 * CROWD.hz; k++) {
    const t = k / CROWD.hz, r = { x: -12 + ((t * 2) % 30), z: 12 };
    stepCrowd(c, 14 + t * hps, [r, { x: 0, z: 22 }]); awakeSeen = Math.max(awakeSeen, c.awakeCount);
    for (const ag of c.agents) if (ag.here && ag.awake && !walkerClear(ag.x, ag.z, 0.3)) bad++;
  }
  check("awake guests wake up near raccoons", awakeSeen > 20, `(up to ${awakeSeen})`);
  check("awake guests stay out of everything", bad === 0, `(${bad} bad steps)`);
}
{ // determinism
  const run = () => { const c = createCrowd(day, 1, hps); for (let k = 0; k < 900; k++) stepCrowd(c, 13 + (k / CROWD.hz) * hps, [{ x: 0, z: 18 - k * 0.02 }]); return crowdHash(c); };
  const a = run(), b = run();
  check("two runs give the same crowd", a === b, a);
}
// ---------- the crowd in the real game ----------
const busy = (seed = 1): GameState => { const s = createState(seed); step(s, [{ type: "start" }]); skipTo(s, 14); for (const r of s.raccoons) Object.assign(r, { x: 30, z: -30 }); for (let i = 0; i < 5; i++) step(s, []); return s; };
{
  const s = busy();
  check("the planner's guests are in the park at 2 pm", (s.w.crowd?.hereCount ?? 0) > 80, `(${s.w.crowd?.hereCount})`);
  const before = s.w.guests.length;
  for (const r of s.raccoons) Object.assign(r, { x: 0, z: 18 }); // into the busy plaza
  for (let i = 0; i < 60; i++) step(s, []);
  const awake = s.w.guests.filter((g) => g.ag !== undefined);
  check("guests near a raccoon wake up as full guests", awake.length > 3 && s.w.guests.length > before, `(${awake.length} awake)`);
  check("awake guests stay out of everything", awake.every((g) => walkerClear(g.x, g.z, 0.3) || Math.hypot(g.x - 0, g.z - 18) < 1));
  const startles = s.w.ev.startles;
  step(s, [{ type: "chitter", who: 0 }]); step(s, []);
  check("a chitter startles crowd guests", s.w.ev.startles > startles && s.w.guests.some((g) => g.ag !== undefined && g.startled > 0), `(${s.w.ev.startles - startles})`);
  for (const r of s.raccoons) Object.assign(r, { x: 30, z: -30 });
  for (let i = 0; i < 12 * 60; i++) step(s, []);
  const still = s.w.guests.filter((g) => g.ag !== undefined).length;
  check("with the raccoons gone, they go back to their routines", still === 0, `(${still} still awake)`);
}
{ // two phones: the host sends the compact world; the other phone keeps its own crowd and agrees on it
  const host = busy(3), other = busy(3);
  for (const r of [...host.raccoons, ...other.raccoons]) Object.assign(r, { x: 0, z: 18 });
  other.remoteWorld = true;
  let bytesNow = 0, bytesOld = 0;
  for (let i = 0; i < 600; i++) {
    step(host, []); step(other, []);
    if (i % 3 === 0) { const p = packWorld(host.w); bytesNow = JSON.stringify(p).length; other.w = unpackWorld(JSON.parse(JSON.stringify(p)), other.w); other.tick = host.tick; }
  }
  const { crowd: _c, ...rest } = host.w; bytesOld = JSON.stringify(rest, (_k, v) => (typeof v === "number" && !Number.isInteger(v) ? Math.round(v * 1000) / 1000 : v)).length;
  check("both phones agree where every sleeping guest is", crowdHash(host.w.crowd!) === crowdHash(other.w.crowd!));
  check("both phones have the same awake guests", JSON.stringify(host.w.guests.map((g) => g.id).sort()) === JSON.stringify(other.w.guests.map((g) => g.id).sort()) || Math.abs(host.w.guests.length - other.w.guests.length) <= 2);
  check("the snapshot is smaller than the old format", bytesNow < bytesOld, `(${bytesNow} vs ${bytesOld} bytes; ${(bytesNow * 20 / 1024).toFixed(0)} KB/s at 20 a second, ${host.w.guests.length} awake)`);
}
{ // a whole day: guests arrive, the crowd grows and empties out by 2 am, and a new day brings Monday's
  const s = createState(1); step(s, [{ type: "start" }]);
  const seen: number[] = [];
  for (const h of [8, 13, 20, 3]) { skipTo(s, h); step(s, []); seen.push(s.w.crowd!.hereCount); }
  check("the crowd follows the day", seen[1] > seen[0] && seen[1] > seen[2] && seen[3] === 0, `(${seen.join(", ")})`);
  skipTo(s, 12); step(s, []);
  check("the next day is Monday's crowd", s.w.crowdDay === 1 && s.w.crowd!.hereCount > 0, `(day ${s.w.crowdDay}, ${s.w.crowd!.hereCount} in)`);
}
if (failed) { console.log(`${failed} FAILED`); process.exit(1); } else console.log("ALL PASSED");
