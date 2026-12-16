// Crowd test, part 1 (no phone needed): how much the sleep/wake crowd costs to simulate, how much a
// two-player game would have to send, and whether two runs agree exactly. Run: npm run crowd:bench
import fs from "node:fs";
import { defaultTunables } from "../src/sim/tunables";
import { createCrowd, stepCrowd, crowdHash, netCost, CROWD, type CrowdDay } from "../src/sim/crowd";

const day: CrowdDay = JSON.parse(fs.readFileSync("src/sim/crowd-week.json", "utf8")).days[6]; // Saturday
// Two raccoons on a loop through the busiest part of the park (plaza, fountain, food court, midway).
const loop = [[0, 22], [0, 9], [-12, 12], [-8, 2], [10, 0], [20, 4], [12, 16], [0, 22]];
function racAt(t: number, off: number) { const speed = 3.2; let d = ((t + off) * speed) % 140; for (let i = 0; i < loop.length - 1; i++) { const a = loop[i], b = loop[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (d <= l) return { x: a[0] + (b[0] - a[0]) * d / l, z: a[1] + (b[1] - a[1]) * d / l }; d -= l } return { x: 0, z: 22 } }

function run(copies: number, startHour: number, seconds: number) {
  const hourPerSec = 24 / (defaultTunables.day_length_minutes * 60);
  const t0c = performance.now(); const c = createCrowd(day, copies, hourPerSec); const buildMs = performance.now() - t0c;
  let worst = 0, total = 0, awakeSum = 0, hereMax = 0, today = 0, lean = 0;
  const steps = seconds * CROWD.hz;
  for (let k = 0; k < steps; k++) {
    const t = k / CROWD.hz, h = startHour + t * hourPerSec;
    const t0 = performance.now();
    stepCrowd(c, h, [racAt(t, 0), racAt(t, 9)]);
    const ms = performance.now() - t0; total += ms; if (k > 30) worst = Math.max(worst, ms);
    awakeSum += c.awakeCount; hereMax = Math.max(hereMax, c.hereCount);
    if (k % 60 === 0) { const n = netCost(c); today = Math.max(today, n.today); lean = Math.max(lean, n.sleepWake) }
  }
  const made = c.groups.reduce((s, g) => s + g.stopsMade, 0), planned = c.groups.reduce((s, g) => s + g.stopsPlanned, 0);
  return { buildMs, stops: `${made}/${planned}`, here: hereMax, awake: Math.round(awakeSum / steps), msMean: total / steps, msWorst: worst, todayKBs: today / 1024, leanKBs: lean / 1024, hash: crowdHash(c) };
}

console.log("Saturday 2 pm, two raccoons running laps through the busy middle, 60 s of play\n");
console.log("crowd   in park  awake   sim ms/step (mean, worst)   send/s today's way   send/s sleep-wake   agree?");
for (const copies of [0.5, 1, 2, 3]) {
  const a = run(copies, 14, 60), b = run(copies, 14, 60);
  console.log(`x${String(copies).padEnd(5)} ${String(a.here).padStart(6)} ${String(a.awake).padStart(6)}   ${a.msMean.toFixed(3).padStart(7)}, ${a.msWorst.toFixed(2).padStart(6)}           ${a.todayKBs.toFixed(0).padStart(6)} KB/s          ${a.leanKBs.toFixed(1).padStart(6)} KB/s     ${a.hash === b.hash ? "yes" : "NO"} (${a.hash})   set-up ${a.buildMs.toFixed(0)} ms, stops reached ${a.stops}`);
}
console.log(`\nA phone frame at 60 fps is 16.7 ms; the sim runs ${CROWD.hz} crowd steps a second. Phones are roughly 3-6x slower than this machine.`);
