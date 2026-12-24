// The robot playtest lab itself: same seed, same round; the speedrunner reaches the ride; the measuring
// catches what it should. Run: npx tsx tests/lab.test.ts
import { playRound, inWorld } from "../lab/round";
import { compare, summarise } from "../lab/report";

let fails = 0;
const check = (name: string, ok: boolean, info = "") => { console.log(`${ok ? "PASS" : "FAIL"} ${name} ${info}`); if (!ok) fails++; };

const a = playRound({ bot: "speedrunner", seed: 7, minutes: 8 }).round;
check("the speedrunner finishes a round", a.finished, `${((a.done.ride ?? 0) / 60).toFixed(0)} s`);
check("...having paid for its ticket", a.coins.spent === 15 && a.coins.earned >= 15, `earned ${a.coins.earned}, spent ${a.coins.spent}`);
check("...with nothing impossible happening", a.anomalies.length === 0, JSON.stringify(a.anomalies));
playRound({ bot: "fuzz", seed: 3, minutes: 0.5 }); // (another game in between must leave no trace)
const b = playRound({ bot: "speedrunner", seed: 7, minutes: 8 }).round;
check("same seed, same round", JSON.stringify(a) === JSON.stringify(b), `${a.hash} ${b.hash}`);
const [c, d] = [0, 1].map(() => playRound({ bot: "chaos", seed: 2, minutes: 3 }).round);
check("same for a longer, messier bot", JSON.stringify(c) === JSON.stringify(d), `${c.hash} ${d.hash}`);
let teleports = 0, alone = true, px = 0, pz = 0;
playRound({ bot: "careful", seed: 1, minutes: 1.2, onTick: (s, cmds) => {
  if (new Set(cmds.filter((q) => q.type === "move" && (q.dx || q.dz)).map((q) => (q as { who: number }).who)).size > 1) alone = false;
  const r = s.raccoons[0]; if (!r.caught && s.tick > 60 && Math.hypot(r.x - px, r.z - pz) > 1.2 && !s.w.stack && s.w.ev.released === 0) teleports++; px = r.x; pz = r.z;
} });
check("a solo bot drives one raccoon at a time, and never teleports", alone && teleports === 0, `${teleports}`);
check("the map check knows inside from out", inWorld(0, 5) && inWorld(-37, 13) && inWorld(0, 46) && !inWorld(-10, -36) && !inWorld(60, 0));
const batch = { rounds: 1, seed: 7, minutes: 8, bots: ["speedrunner"], jobs: [] }, sm = summarise([a], batch);
check("comparing a batch with itself shows no change", compare(sm, sm).includes("no change"));

if (fails) { console.log(`\n${fails} FAILED`); process.exit(1); }
console.log("\nALL PASSED");
