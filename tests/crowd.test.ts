// The crowd (src/sim/crowd.ts + world.ts stepCrowdWorld): guests on their routines never stand inside anything,
// wake near raccoons, go back to sleep, agree across two phones, follow the day, and are the same on every run.
import fs from "node:fs";
import { createCrowd, routinePos, crowdHash, type CrowdDay } from "../src/sim/crowd";
import { walkerClear } from "../src/sim/geom";
import { defaultTunables } from "../src/sim/tunables";
import { createState, step, hashState, type GameState } from "../src/sim/state";
import { skipTo } from "../src/sim/schedule";
import { createReceiver, createSender } from "../src/net/pack";
import type { Guest } from "../src/sim/world";

let failed = 0;
const check = (name: string, ok: boolean, info = "") => { console.log(`${ok ? "PASS" : "FAIL"} ${name}${info ? " " + info : ""}`); if (!ok) failed++; };
const day: CrowdDay = JSON.parse(fs.readFileSync("src/sim/crowd-week.json", "utf8")).days.find((d: CrowdDay) => d.day === "Sat");
const hps = 24 / (defaultTunables.day_length_minutes * 60);

{ // every guest, all day, every quarter hour: standing somewhere a person can stand
  const c = createCrowd(day, 1, hps); let bad = 0, n = 0, eg = "";
  for (let h = 6; h < 26; h += 0.25) for (const ag of c.agents) { const p = routinePos(c, ag, h); if (!p) continue; n++; if (!walkerClear(p.x, p.z, 0.3)) { bad++; eg ||= `(${p.x.toFixed(1)}, ${p.z.toFixed(1)}) at ${h}`; } }
  check("routine positions are never inside hedges, water, fences or pens", n > 1000 && bad === 0, `${bad}/${n} ${eg}`);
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
  check("awake guests stay out of everything", awake.every((g) => walkerClear(g.x, g.z, 0.3)));
  check("sleeping guests face the way they're walking (not all the same way)", new Set(s.w.crowd!.agents.filter((a) => a.here && !a.awake).map((a) => Math.round(a.facing * 10))).size > 10);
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
  let bytesNow = 0, bytesOld = 0, sends = 0;
  const sender = createSender(), receiver = createReceiver();
  const send = () => { const text = JSON.stringify(sender.next(host)); bytesNow += text.length; sends++; receiver.take(JSON.parse(text)); other.w = receiver.state(other.w)!.w; other.tick = host.tick; };
  for (let i = 0; i < 600; i++) {
    step(host, []); step(other, []);
    if (i % 3 === 0) send();
  }
  send(); step(host, []); step(other, []); // a last snapshot, then one step each
  const { crowd: _c, ...rest } = host.w; bytesOld = JSON.stringify(rest, (_k, v) => (typeof v === "number" && !Number.isInteger(v) ? Math.round(v * 1000) / 1000 : v)).length;
  check("both phones agree where every sleeping guest is", crowdHash(host.w.crowd!) === crowdHash(other.w.crowd!));
  check("both phones have the same awake guests", JSON.stringify(host.w.guests.map((g) => g.id).sort()) === JSON.stringify(other.w.guests.map((g) => g.id).sort()), `(${host.w.guests.length} / ${other.w.guests.length})`);
  bytesNow /= sends;
  check("a message is much smaller than the whole world", bytesNow < bytesOld / 4, `(${bytesNow.toFixed(0)} vs ${bytesOld} bytes; ${(bytesNow * 20 / 1024).toFixed(0)} KB/s at 20 a second, ${host.w.guests.length} awake)`);
}
{ // a whole day: guests arrive, the crowd grows and empties out by 2 am, and a new day brings Monday's
  const s = createState(1); step(s, [{ type: "start" }]);
  const seen: number[] = [];
  for (const h of [8, 13, 20, 3]) { skipTo(s, h); step(s, []); seen.push(s.w.crowd!.hereCount); }
  check("the crowd follows the day", seen[1] > seen[0] && seen[1] > seen[2] && seen[3] === 0, `(${seen.join(", ")})`);
  skipTo(s, 12); step(s, []);
  check("the next day is Monday's crowd", s.w.crowdDay === 1 && s.w.crowd!.hereCount > 0, `(day ${s.w.crowdDay}, ${s.w.crowd!.hereCount} in)`);
}
{ // the compact snapshot keeps every guest field, and the moods
  const s = busy(4); for (const r of s.raccoons) Object.assign(r, { x: 0, z: 18 }); for (let i = 0; i < 30; i++) step(s, []);
  const g: Guest = { ...s.w.guests[s.w.guests.length - 1], food: "popcorn", bites: 7, startled: 3, pointing: 2, pointX: 1.25, pointZ: -2.5, calm: 4, lure: 9, lureT: 5, rx: 0.5, rz: 0.75, back: true, wait: 11, from: 3, to: 4 };
  for (const k of ["x", "z", "facing"] as const) g[k] = Math.round(g[k] * 100) / 100; // (positions are sent to the millimetre)
  s.w.guests.push(g); s.w.moods!.hungerT = 123;
  const receiver = createReceiver(); receiver.take(JSON.parse(JSON.stringify(createSender().next(s)))); const back = receiver.state(s.w)!.w;
  check("a guest survives the compact snapshot field for field", JSON.stringify(back.guests[back.guests.length - 1]) === JSON.stringify(g));
  check("...and so do the moods", back.moods?.hungerT === 123);
}
{ // determinism of the whole game with the crowd
  const play = () => { const s = busy(2); for (let k = 0; k < 600; k++) { Object.assign(s.raccoons[0], { x: -12 + (k % 300) * 0.08, z: 14 }); step(s, k % 90 === 0 ? [{ type: "chitter", who: 0 }] : []); } return hashState(s) + ":" + crowdHash(s.w.crowd!); };
  const a = play(), b = play();
  check("two runs of the game with the crowd agree", a === b, a);
}
if (failed) { console.log(`${failed} FAILED`); process.exit(1); } else console.log("ALL PASSED");
