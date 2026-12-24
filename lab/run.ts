// The robot playtest lab: npm run lab -- --help
import { fork } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { PrankId } from "../src/sim/world";
import { type Tunables, defaultTunables } from "../src/sim/tunables";
import { BOTS, PERSONALITIES } from "./bots";
import { JOBS } from "./jobs";
import { type Perf, type Round, playRound } from "./round";
import { type Crash, type Summary, baselineProblem, compare, report, summarise, toText } from "./report";

type Task = { i: number; bot: string; seed: number; minutes: number; job?: PrankId; tunables?: Partial<Record<keyof Tunables, number>> };
type Result = { i: number; round?: Round; perf?: Perf; crash?: Crash };
type Kept = { round: Round; perf: Perf; crash?: undefined } | { crash: Crash; round?: undefined }; // what rounds.json holds
const crashOf = (t: Task, error: string): Crash => ({ bot: t.bot, job: t.job, seed: t.seed, minutes: t.minutes, error });
const play = (t: Task): Result => { try { const { round, perf } = playRound(t); return { i: t.i, round, perf }; } catch (e) { return { i: t.i, crash: crashOf(t, String((e as Error)?.stack ?? e)) }; } };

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
  --set NAME=N[,...]  play with changed tunables (src/sim/tunables.ts), to see what a number does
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
  const tunables: Task["tunables"] = {};
  for (const q of opt("set", "").split(",").filter(Boolean)) {
    const [k, v] = q.split("="); if (!(k in defaultTunables) || !v || !Number.isFinite(+v)) { console.error(`--set wants NAME=NUMBER with a name from src/sim/tunables.ts, not "${q}"`); process.exit(1); }
    tunables[k as keyof Tunables] = +v;
  }
  // (read the baseline first: better to hear that it's no good now than after the batch)
  const cf = opt("compare", ""); let old: Summary | undefined;
  if (cf) { let why = ""; try { old = JSON.parse(readFileSync(cf, "utf8")) as Summary; why = baselineProblem(old); } catch (e) { why = (e as Error).message; } if (why) { console.error(`Can't compare with ${cf}: ${why}`); process.exit(1); } }
  const tasks: Task[] = [];
  for (let k = 0; k < rounds; k++) for (const bot of names) for (const job of bot.startsWith("probe") ? jobs : [undefined]) tasks.push({ i: tasks.length, bot, seed: seed + k, minutes, job, tunables });
  const results: Result[] = []; let next = 0, live = 0; const t0 = performance.now();
  let saved = performance.now();
  const finish = (last = true) => {
    let kept: Kept[] = results.slice().sort((a, b) => a.i - b.i).map((r) => (r.crash ? { crash: r.crash } : { round: r.round!, perf: r.perf! }));
    mkdirSync(out, { recursive: true });
    if (args.includes("--merge") && existsSync(`${out}/rounds.json`)) {
      const before = JSON.parse(readFileSync(`${out}/rounds.json`, "utf8")) as Kept[], key = (q: Kept) => { const r = q.round ?? q.crash!; return `${r.bot}/${r.job ?? ""}/${r.seed}/${r.minutes}`; }, fresh = new Set(kept.map(key));
      kept = [...before.filter((q) => !fresh.has(key(q))), ...kept];
    }
    writeFileSync(`${out}/rounds.json`, JSON.stringify(kept));
    if (!last) return;
    const ok = kept.flatMap((q) => (q.round ? [q] : [])), crashes = kept.flatMap((q) => (q.crash ? [q.crash] : [])), all = ok.map((r) => r.round), played = [...all, ...crashes];
    const sm = summarise(all, { rounds: new Set(played.map((r) => r.seed)).size, seed: Math.min(...played.map((r) => r.seed)), minutes, bots: [...new Set(played.map((r) => r.bot))], jobs: [...new Set(played.map((r) => r.job).filter(Boolean))] as string[], ...(Object.keys(tunables).length ? { tunables } : {}) }, crashes);
    const cmp = old ? compare(sm, old) : undefined;
    writeFileSync(`${out}/summary.json`, toText(sm));
    writeFileSync(`${out}/report.md`, report(all, sm, ok.map((r) => ({ bot: r.round.bot, seed: r.round.seed, perf: r.perf })), cmp));
    const save = opt("save", ""); if (save && !crashes.length) writeFileSync(save, toText(sm)); else if (save) console.error(`Not saving ${save}: ${crashes.length} rounds crashed`);
    if (cmp) console.log(cmp);
    console.log(`\n${all.length} rounds in the report, ${crashes.length} crashed, ${((performance.now() - t0) / 1000).toFixed(0)} s. Read ${out}/report.md`);
    if (crashes.length) process.exitCode = 1;
  };
  const startWorker = () => {
    const p = fork(fileURLToPath(import.meta.url), ["--worker"], { execArgv: process.execArgv.length ? process.execArgv : undefined });
    live++; let busy: Task | null = null;
    const feed = () => { busy = next < tasks.length ? tasks[next++] : null; p.send(busy); };
    p.on("message", ((r: Result) => {
      busy = null; results.push(r);
      if (r.crash) console.error(`CRASH ${r.crash.bot} ${r.crash.job ?? ""} seed ${r.crash.seed}: ${r.crash.error}`);
      else console.log(`[${results.length}/${tasks.length}] ${r.round!.bot}${r.round!.job ? `/${r.round!.job}` : ""} seed ${r.round!.seed}: ${r.round!.finished ? `rode at ${((r.round!.done.ride as number) / 60).toFixed(0)} s` : "not finished"}, ${Object.keys(r.round!.done).length} jobs, ${r.round!.catches.length} caught${r.round!.anomalies.length ? `, ${r.round!.anomalies.length} ANOMALIES` : ""}`);
      if (args.includes("--merge") && performance.now() - saved > 60000) { saved = performance.now(); finish(false); } // (so a stopped batch keeps what it had)
      feed();
    }) as never);
    p.on("exit", (() => { if (busy) { console.error(`CRASH worker died on ${JSON.stringify(busy)}`); results.push({ i: busy.i, crash: crashOf(busy, "the process playing it died") }); if (next < tasks.length) startWorker(); } if (--live === 0) finish(); }) as never);
    feed();
  };
  for (let w = 0; w < Math.min(workers, tasks.length); w++) startWorker();
}
