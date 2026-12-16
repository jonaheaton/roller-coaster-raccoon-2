// The crowd test's guests (src/sim/crowd.ts): never inside anything, and the same on every run.
import fs from "node:fs";
import { createCrowd, stepCrowd, routinePos, crowdHash, CROWD, type CrowdDay } from "../src/sim/crowd";
import { walkerClear } from "../src/sim/geom";
import { defaultTunables } from "../src/sim/tunables";

let failed = 0;
const check = (name: string, ok: boolean, info = "") => { console.log(`${ok ? "PASS" : "FAIL"} ${name}${info ? " " + info : ""}`); if (!ok) failed++; };
const day: CrowdDay = JSON.parse(fs.readFileSync("src/sim/crowd-day.json", "utf8"));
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
if (failed) { console.log(`${failed} FAILED`); process.exit(1); } else console.log("ALL PASSED");
