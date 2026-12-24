// The robot playtest lab: npm run lab -- --help
import { fork } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { PrankId } from "../src/sim/world";
import { BOTS, PERSONALITIES } from "./bots";
import { JOBS } from "./jobs";
import { type Perf, type Round, playRound } from "./round";
import { type Summary, compare, report, summarise } from "./report";

type Task = { i: number; bot: string; seed: number; minutes: number; job?: PrankId };
type Result = { i: number; round?: Round; perf?: Perf; error?: string };
const play = (t: Task): Result => { try { const { round, perf } = playRound(t); return { i: t.i, round, perf }; } catch (e) { return { i: t.i, error: `${t.bot} ${t.job ?? ""} seed ${t.seed}: ${(e as Error).stack}` }; } };

const args = process.argv.slice(2);
const opt = (k: string, d: string) => { const i = args.indexOf(`--${k}`); return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : d; };
if (args.includes("--worker")) {
  // One game at a time per process: some of the sim's collision boxes are shared between games.
  process.on("message", ((t: Task | null) => { if (t) process.send!(play(t)); else process.exit(0); }) as never);
} else if (args.includes("--help")) {
  console.log(`npm run lab -- [options]
  --bot NAME[,NAME]   ${Object.keys(BOTS).join(", ")}, or all (the five personalities, and fuzz). Default all
  --rounds N          rounds per bot (seeds go up by one). Default 4
  --seed N            first seed. Default 1
  --minutes N         longest a round may last, in game time. Default 20
  --job ID[,ID]|all   with --bot probe or probeteam: play only these jobs
  --workers N         1 or 2 processes. Default 2
  --out DIR           where the raw results and report.md go. Default lab/out
  --compare FILE      show what changed since a saved summary (lab/baseline.json)
  --save FILE         save this batch's summary (to make a new baseline)
  --merge             add these results to the ones already in --out (and save as it goes)`);
} else main();

function main() {
  const names = opt("bot", "all") === "all" ? [...PERSONALITIES, "fuzz"] : opt("bot", "").split(","), rounds = +opt("rounds", "4"), seed = +opt("seed", "1"), minutes = +opt("minutes", "20");
  const jobs = opt("job", "all") === "all" ? (Object.keys(JOBS) as PrankId[]) : (opt("job", "").split(",") as PrankId[]), out = opt("out", "lab/out"), workers = Math.max(1, Math.min(2, +opt("workers", "2")));
  for (const b of names) if (!BOTS[b]) { console.error(`No bot called ${b}. There are: ${Object.keys(BOTS).join(", ")}`); process.exit(1); }
  for (const j of jobs) if (!JOBS[j]) { console.error(`No job called ${j}. There are: ${Object.keys(JOBS).join(", ")}`); process.exit(1); }
  if (!(rounds > 0 && minutes > 0 && Number.isFinite(seed))) { console.error("--rounds, --minutes and --seed must be numbers"); process.exit(1); }
  const tasks: Task[] = [];
  for (let k = 0; k < rounds; k++) for (const bot of names) for (const job of bot.startsWith("probe") ? jobs : [undefined]) tasks.push({ i: tasks.length, bot, seed: seed + k, minutes, job });
  const results: Result[] = []; let next = 0, live = 0, failed = 0; const t0 = performance.now();
  let saved = performance.now();
  const finish = (last = true) => {
    let ok = results.filter((r) => r.round).sort((a, b) => a.i - b.i).map((r) => ({ round: r.round!, perf: r.perf! }));
    mkdirSync(out, { recursive: true });
    if (args.includes("--merge") && existsSync(`${out}/rounds.json`)) {
      const before = JSON.parse(readFileSync(`${out}/rounds.json`, "utf8")) as typeof ok, key = (r: Round) => `${r.bot}/${r.job ?? ""}/${r.seed}/${r.minutes}`, fresh = new Set(ok.map((r) => key(r.round)));
      ok = [...before.filter((r) => !fresh.has(key(r.round))), ...ok];
    }
    const all = ok.map((r) => r.round), bots = [...new Set(all.map((r) => r.bot))], first = Math.min(...all.map((r) => r.seed));
    const sm = summarise(all, { rounds: new Set(all.map((r) => r.seed)).size, seed: first, minutes, bots, jobs: [...new Set(all.map((r) => r.job).filter(Boolean))] as string[] });
    if (!last) { writeFileSync(`${out}/rounds.json`, JSON.stringify(ok)); return; }
    const cf = opt("compare", ""), cmp = cf ? compare(sm, JSON.parse(readFileSync(cf, "utf8")) as Summary) : undefined;
    writeFileSync(`${out}/rounds.json`, JSON.stringify(ok));
    writeFileSync(`${out}/summary.json`, JSON.stringify(sm, null, 1));
    writeFileSync(`${out}/report.md`, report(all, sm, ok.map((r) => ({ bot: r.round.bot, seed: r.round.seed, perf: r.perf })), cmp));
    const save = opt("save", ""); if (save) writeFileSync(save, JSON.stringify(sm, null, 1) + "\n");
    if (cmp) console.log(cmp);
    console.log(`\n${all.length} rounds in the report, ${failed} crashed, ${((performance.now() - t0) / 1000).toFixed(0)} s. Read ${out}/report.md`);
    if (failed) process.exitCode = 1;
  };
  for (let w = 0; w < Math.min(workers, tasks.length); w++) {
    const p = fork(fileURLToPath(import.meta.url), ["--worker"], { execArgv: process.execArgv.length ? process.execArgv : undefined });
    live++; let busy: Task | null = null;
    const feed = () => { busy = next < tasks.length ? tasks[next++] : null; p.send(busy); };
    p.on("message", ((r: Result) => {
      busy = null; results.push(r);
      if (r.error) { failed++; console.error(`CRASH ${r.error}`); }
      else console.log(`[${results.length}/${tasks.length}] ${r.round!.bot}${r.round!.job ? `/${r.round!.job}` : ""} seed ${r.round!.seed}: ${r.round!.finished ? `rode at ${((r.round!.done.ride as number) / 60).toFixed(0)} s` : "not finished"}, ${Object.keys(r.round!.done).length} jobs, ${r.round!.catches.length} caught${r.round!.anomalies.length ? `, ${r.round!.anomalies.length} ANOMALIES` : ""}`);
      if (args.includes("--merge") && performance.now() - saved > 60000) { saved = performance.now(); finish(false); } // (so a stopped batch keeps what it had)
      feed();
    }) as never);
    p.on("exit", (() => { if (busy) { failed++; console.error(`CRASH worker died on ${JSON.stringify(busy)}`); } if (--live === 0) finish(); }) as never);
    feed();
  }
}
