// The robot playtest lab itself: same seed, same round; the speedrunner reaches the ride; the measuring
// catches what it should. Run: npx tsx tests/lab.test.ts
import { playRound, inWorld } from "../lab/round";
import { type Summary, baselineProblem, compare, compareRows, luck, report, summarise, toText } from "../lab/report";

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
check("comparing a batch with itself shows no change", compare(sm, sm).includes("No change"));

{ // pushing at a fence until the clock runs out
  const r = playRound({ bot: "fuzz", seed: 1, minutes: 20 / 60, onTick: (s, cmds) => {
    cmds.length = 0; if (s.tick < 2) { Object.assign(s.raccoons[0], { x: -37.5, z: 5 }); Object.assign(s.raccoons[1], { x: -37.5, z: 3 }); }
    for (const who of [0, 1] as const) cmds.push({ type: "move", who, dx: -1, dz: 1 });
  } }).round;
  check("being stuck when the round ends counts", r.stuck.some((q) => q.who === 0 && q.secs > 10) && r.stuck.some((q) => q.who === 1 && q.secs > 10), JSON.stringify(r.stuck));
}
{ // crashed rounds are in the summary and the report, and in the comparison
  const crash = { bot: "chaos", seed: 9, minutes: 8, error: "Error: it broke\n    at somewhere" }, s2 = summarise([a], { ...batch, bots: ["speedrunner", "chaos"] }, [crash]);
  check("a crashed round is in the summary and the report", s2.crashes.length === 1 && /Crashed rounds \(1\)[^]*chaos seed 9: `Error: it broke/.test(report([a], s2, [])) && compare(s2, sm).includes("1 rounds crashed"));
  check("a batch where everything crashed still makes a report", report([], summarise([], { ...batch, bots: ["chaos"] }, [crash]), []).includes("chaos seed 9"));
}
{ // telling a change from luck, on made-up rounds
  let k = 1; const rnd = () => (k = (k * 48271) % 2147483647) / 2147483647;
  const fake = (n: number, o: { secs: number; done: number; caught: number }) => summarise(Array.from({ length: n }, (_, i) => {
    const done = Object.fromEntries(Array.from({ length: 20 }, (_, j) => [`job${j}`, 1000]).filter(() => rnd() < o.done)), secs = o.secs * (0.6 + 0.8 * rnd());
    return { ...a, bot: "chaos", seed: i, attempts: [], done: { ...done, ride: secs * 60 }, catches: a.catches.concat(Array.from({ length: Math.floor(o.caught * (0.4 + 1.2 * rnd())) }, () => ({ tick: 1, who: 0, officer: "Barb", x: 0, z: 0 }))), stuck: [{ who: 0, tick: 1, secs: 6 * rnd(), x: 0, y: 0, z: 0 }], gap: { secs: 40 + 60 * rnd(), from: 0 }, coins: { ...a.coins, earned: Math.round(100 * rnd()) } } as typeof a;
  }), { ...batch, rounds: n, bots: ["chaos"] });
  const usual = { secs: 300, done: 0.6, caught: 4 }; let flags = 0, rows = 0;
  for (let i = 0; i < 30; i++) { const q = compareRows(fake(8, usual), fake(8, usual)); flags += q.filter((r) => r.flag).length; rows += q.length; }
  check("30 comparisons where only the seeds differ: hardly any flags", flags <= 15 && rows > 400, `(${flags} flags in ${rows} differing rows)`);
  const real = compareRows(fake(8, { ...usual, secs: 700, caught: 14 }), fake(8, usual)).filter((r) => r.flag).map((r) => r.name);
  check("a real change is flagged", real.includes("time to the ride, s") && real.includes("caught / round"), real.join(", "));
  check("luck: nothing to choose between equal sets, very unlikely between separate ones", luck([1, 1, 1], [1, 1, 1]) === 1 && luck([1, 2, 3, 4, 5, 6, 7, 8], [11, 12, 13, 14, 15, 16, 17, 18]) < 0.001);
}
{ // a baseline without each round's values is refused in plain words
  const old = { batch, bots: { speedrunner: { rounds: 1, finishRate: 1 } } } as unknown as Summary; let said = "";
  try { compare(sm, old); } catch (e) { said = (e as Error).message; }
  check("an old-format baseline is refused, not misread", said.includes("old format") && baselineProblem(sm) === "", said);
  check("the saved text reads back as the same summary", JSON.stringify(JSON.parse(toText(sm))) === JSON.stringify(sm));
}

{ // the living park's numbers, and a baseline from before it
  const r = playRound({ bot: "chaos", seed: 3, minutes: 6 }).round, s = summarise([r], { ...batch, bots: ["chaos"] });
  check("chaos tips the bins, and the lab times the mess", r.messes.length > 0 && r.messes.some((m) => m.end === "fixed" && m.secs > 60 && m.secs < 240) && r.crewIdle > 0 && r.crewIdle < 1, JSON.stringify([r.messes, r.crewIdle, r.wadeSecs]));
  const q = playRound({ bot: "careful", seed: 3, minutes: 6 }).round; check("careful never does", q.messes.length === 0 && q.crewIdle === 1);
  check("...and the report shows it", /## The living park[^]*\| chaos \| /.test(report([r], s, [])));
  const { round: k } = playRound({ bot: "chaos", seed: 5, minutes: 10 }), kr = report([k], summarise([k], { ...batch, bots: ["chaos"] }), []); check("chaos squirts ketchup too, and slips are counted by mess", k.messes.some((m) => m.kind === "ketchup") && /\| chaos \| ketchup \| /.test(kr), JSON.stringify(k.messes));
  const { round: g } = playRound({ bot: "chaos", seed: 5, minutes: 10, onTick: (q) => { if (q.tick === 60) q.w.att.ridePower.bumper = false; } }), gr = report([g], summarise([g], { ...batch, bots: ["chaos"] }), []);
  check("chaos floods the fountain and takes the toolbox; a cut ride is timed, and isn't a mess", g.messes.some((m) => m.kind === "overflow") && !g.messes.some((m) => m.kind === "power") && g.toolsTaken > 0 && g.power.some((p) => p.box === "bumper" && p.by === "mechanic" && p.secs > 45 && p.secs < 240) && /bumper: off 1, by the mechanic 1/.test(gr), JSON.stringify([g.messes, g.toolsTaken, g.power]));
  const old = JSON.parse(JSON.stringify(s)) as Summary; delete old.bots.chaos.park; for (const k of ["messes", "messSecs", "crewIdle", "wadeSecs", "officerSlips"]) delete old.bots.chaos.perRound[k]; old.bots.chaos.perRound.caught = [99];
  const rows = compareRows(s, old); check("a baseline from before the living park still compares, row for row", baselineProblem(old) === "" && rows.length === 1 && rows[0].name === "caught / round", rows.map((x) => x.name).join());
}

if (fails) { console.log(`\n${fails} FAILED`); process.exit(1); }
console.log("\nALL PASSED");
