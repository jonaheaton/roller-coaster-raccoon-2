// Crowd benchmark (no phone needed): the real game with Saturday's crowd at 2 pm, two raccoons running laps
// through the busy middle for 60 s. Reports the time per game step, how many guests are in and awake, what
// two-player would send (the busiest second), and whether two runs agree. Run: npm run crowd:bench
import { createState, step, hashState } from "../src/sim/state";
import { skipTo } from "../src/sim/schedule";
import { createSender } from "../src/net/pack";

const loop = [[0, 22], [0, 9], [-12, 12], [-8, 2], [10, 0], [20, 4], [12, 16], [0, 22]];
function racAt(t: number, off: number) { let d = ((t + off) * 3.2) % 140; for (let i = 0; i < loop.length - 1; i++) { const a = loop[i], b = loop[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (d <= l) return { x: a[0] + (b[0] - a[0]) * d / l, z: a[1] + (b[1] - a[1]) * d / l }; d -= l; } return { x: 0, z: 22 }; }

function run(size: number, seconds: number) {
  const s = createState(1, { crowd_size: size }); step(s, [{ type: "start" }]);
  skipTo(s, 14); // Saturday's crowd is the busiest; a round starts on Sunday, so jump to the 6th day
  s.w.clock.shift += 6 * s.t.day_length_minutes * 60 * s.t.ticksPerSecond;
  const tps = s.t.ticksPerSecond, steps = seconds * tps;
  let total = 0, worst = 0, awake = 0, here = 0, bytes = 0, second = 0;
  const sender = createSender();
  for (let k = 0; k < steps; k++) {
    const t = k / tps;
    Object.assign(s.raccoons[0], racAt(t, 0)); Object.assign(s.raccoons[1], racAt(t, 9));
    const t0 = performance.now(); step(s, []); const ms = performance.now() - t0;
    total += ms; if (k > tps) worst = Math.max(worst, ms);
    awake += s.w.crowd?.awakeCount ?? 0; here = Math.max(here, s.w.crowd?.hereCount ?? 0);
    if (k % tps === 0) { bytes = Math.max(bytes, second); second = 0; }
    if (k % (tps / s.t.net_tick_rate) === 0) second += JSON.stringify(sender.next(s)).length;
  }
  return { day: s.w.crowdDay, here, awake: Math.round(awake / steps), msMean: total / steps, msWorst: worst, kbs: bytes / 1024, hash: hashState(s) };
}

console.log("Saturday 2 pm, two raccoons running laps through the busy middle, 60 s of play (the whole game step)\n");
console.log("crowd   in park  awake   game step ms (mean, worst)   two-player send (worst)   two runs agree");
for (const size of [0.5, 1, 2, 3]) {
  const a = run(size, 60), b = run(size, 60);
  console.log(`x${String(size).padEnd(5)} ${String(a.here).padStart(6)} ${String(a.awake).padStart(6)}   ${a.msMean.toFixed(3).padStart(7)}, ${a.msWorst.toFixed(2).padStart(6)}               ${a.kbs.toFixed(0).padStart(5)} KB/s               ${a.hash === b.hash ? "yes" : "NO"} (day ${a.day})`);
}
console.log("\nA phone frame at 60 fps is 16.7 ms and the game steps 60 times a second. Phones are roughly 3-6x slower than this machine.");
