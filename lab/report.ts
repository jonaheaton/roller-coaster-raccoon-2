// Turns a batch of rounds into a summary (numbers to compare later) and a readable report.
import type { Perf, Round } from "./round";
import { placeName } from "./round";
import { BOTS } from "./bots";

export type Batch = { rounds: number; seed: number; minutes: number; bots: string[]; jobs: string[] };
type JobSum = { rounds: number; doneRate: number; medianSecs: number | null; attempts: number; okRate: number; whyNot: Record<string, number> };
export type BotSum = {
  rounds: number; finishRate: number; finishSecs: { median: number; min: number; max: number } | null;
  catchesPerRound: number; byOfficer: Record<string, number>; noticesPerRound: number; stuckSecsPerRound: number; longestGapMedian: number; longestGapMax: number;
  coinsEarnedMedian: number; coinsEndMedian: number; coinCurve: number[]; coinSources: Record<string, number>; anomalies: Record<string, number>; jobs: Record<string, JobSum>;
};
export type Summary = { batch: Batch; bots: Record<string, BotSum>; probes?: Record<string, JobSum> };

const f1 = (v: number) => +v.toFixed(1), pct = (v: number) => `${Math.round(v * 100)}%`;
export const median = (a: number[]) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0), mean = (a: number[]) => (a.length ? sum(a) / a.length : 0);
const count = (a: string[]) => { const o: Record<string, number> = {}; for (const k of a.sort()) o[k] = (o[k] ?? 0) + 1; return o; };

function jobSums(rs: Round[], only?: string): Record<string, JobSum> {
  const ids = new Set<string>(only ? [only] : []); if (!only) for (const r of rs) { for (const id in r.done) ids.add(id); for (const a of r.attempts) ids.add(a.id); }
  return Object.fromEntries([...ids].sort().map((id) => {
    const done = rs.map((r) => (r.done as Record<string, number>)[id]).filter((v) => v !== undefined), at = rs.flatMap((r) => r.attempts.filter((a) => a.id === id));
    return [id, { rounds: rs.length, doneRate: +(done.length / rs.length).toFixed(3), medianSecs: done.length ? f1(median(done) / 60) : null, attempts: at.length, okRate: at.length ? +(at.filter((a) => a.ok).length / at.length).toFixed(3) : 0, whyNot: count(at.filter((a) => !a.ok).map((a) => a.reason)) }];
  }));
}
export function summarise(all: Round[], batch: Batch): Summary {
  const bots: Record<string, BotSum> = {}, probes: Record<string, JobSum> = {};
  for (const bot of [...new Set(all.map((r) => r.bot))].filter((b) => !b.startsWith("probe"))) {
    const rs = all.filter((r) => r.bot === bot), fin = rs.filter((r) => r.finished).map((r) => (r.done.ride as number) / 60), src: Record<string, number> = {};
    for (const r of rs) for (const [k, v] of Object.entries(r.coins.bySource)) src[k] = (src[k] ?? 0) + v;
    const len = Math.max(0, ...rs.map((r) => r.coins.curve.length));
    bots[bot] = {
      rounds: rs.length, finishRate: +(fin.length / rs.length).toFixed(3), finishSecs: fin.length ? { median: f1(median(fin)), min: f1(Math.min(...fin)), max: f1(Math.max(...fin)) } : null,
      catchesPerRound: +mean(rs.map((r) => r.catches.length)).toFixed(2), byOfficer: count(rs.flatMap((r) => r.catches.map((c) => c.officer))), noticesPerRound: +mean(rs.map((r) => r.notices)).toFixed(2),
      stuckSecsPerRound: +mean(rs.map((r) => sum(r.stuck.map((q) => q.secs)))).toFixed(2), longestGapMedian: f1(median(rs.map((r) => r.gap.secs))), longestGapMax: f1(Math.max(...rs.map((r) => r.gap.secs))),
      coinsEarnedMedian: median(rs.map((r) => r.coins.earned)), coinsEndMedian: median(rs.map((r) => r.coins.end)),
      coinCurve: Array.from({ length: len }, (_, i) => median(rs.filter((r) => r.coins.curve.length > i).map((r) => r.coins.curve[i]))),
      coinSources: Object.fromEntries(Object.entries(src).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, +(v / rs.length).toFixed(2)])),
      anomalies: count(rs.flatMap((r) => r.anomalies.map((a) => a.kind))), jobs: bot === "fuzz" ? {} : jobSums(rs),
    };
  }
  for (const bot of ["probe", "probeteam"]) for (const job of [...new Set(all.filter((r) => r.bot === bot).map((r) => r.job!))].sort()) probes[bot === "probe" ? job : `${job} (two players)`] = jobSums(all.filter((r) => r.bot === bot && r.job === job), job)[job];
  return { batch, bots, ...(Object.keys(probes).length ? { probes } : {}) };
}

/** Group points into 4 m squares, busiest first. */
function hotspots(pts: { x: number; z: number; n: number; tag: string }[], top = 12) {
  const cells = new Map<string, { x: number; z: number; w: number; n: number; tags: string[] }>();
  for (const p of pts) { const k = `${Math.round(p.x / 4)},${Math.round(p.z / 4)}`, c = cells.get(k) ?? { x: 0, z: 0, w: 0, n: 0, tags: [] }; c.x += p.x; c.z += p.z; c.w += 1; c.n += p.n; c.tags.push(p.tag); cells.set(k, c); }
  return [...cells.values()].map((c) => ({ x: f1(c.x / c.w), z: f1(c.z / c.w), n: f1(c.n), tags: count(c.tags) })).sort((a, b) => b.n - a.n).slice(0, top);
}
const list = (o: Record<string, number>, top = 6) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, top).map(([k, v]) => `${k} ${v}`).join(", ") || "-";

export function report(all: Round[], sm: Summary, perf: { bot: string; seed: number; perf: Perf }[], cmp?: string): string {
  const L: string[] = [], { batch } = sm;
  L.push("# Robot playtest report", "", `${all.length} rounds: bots ${batch.bots.join(", ")}; ${batch.rounds} seed(s) each from ${batch.seed}; up to ${batch.minutes} minutes of play a round.`,
    "", "These are robots. The numbers show what can be done, what goes wrong and how long things take for these scripts. They say nothing about whether the game is fun, and a job a bot fails is a bot that can't, until somebody checks the game.", "");
  if (cmp) L.push(cmp, "");
  const bots = Object.entries(sm.bots);
  if (bots.length) {
    L.push("## Rounds", "", "| bot | what it does | rounds | finished | time to the ride, median (range) | caught / round | officers | noticed / round | stuck s / round | longest quiet spell, median (max) | coins earned, median |", "|---|---|---|---|---|---|---|---|---|---|---|");
    for (const [k, b] of bots) L.push(`| ${k} | ${BOTS[k]?.about ?? ""} | ${b.rounds} | ${pct(b.finishRate)} | ${b.finishSecs ? `${b.finishSecs.median} s (${b.finishSecs.min} to ${b.finishSecs.max})` : "-"} | ${b.catchesPerRound} | ${list(b.byOfficer)} | ${b.noticesPerRound} | ${b.stuckSecsPerRound} | ${b.longestGapMedian} s (${b.longestGapMax} s) | ${b.coinsEarnedMedian} |`);
    L.push("", "Chaos and team save the finale for the last quarter of the round, so their time to the ride mostly shows that rule, not how long the game takes.");
    const players = bots.filter(([k]) => k !== "fuzz"), ids = [...new Set(players.flatMap(([, b]) => Object.keys(b.jobs)))].sort();
    L.push("", "## Jobs: share of rounds done (attempts, share that worked, median time done)", "", `| job | ${players.map(([k]) => k).join(" | ")} |`, `|---|${players.map(() => "---").join("|")}|`);
    for (const id of ids) L.push(`| ${id} | ${players.map(([, b]) => { const j = b.jobs[id]; return j ? `${pct(j.doneRate)} (${j.attempts}, ${pct(j.okRate)}${j.medianSecs !== null ? `, ${j.medianSecs} s` : ""})` : "-"; }).join(" | ")} |`);
    L.push("", "A job can be done without an attempt at it (the seesaw on the way into the backlot, a snack caught in passing).", "", "### Why attempts failed", "");
    for (const id of ids) { const why: Record<string, number> = {}; for (const [, b] of players) for (const [k, v] of Object.entries(b.jobs[id]?.whyNot ?? {})) why[k] = (why[k] ?? 0) + v; if (Object.keys(why).length) L.push(`- ${id}: ${list(why)}`); }
    L.push("", "## Coins", "");
    for (const [k, b] of players) L.push(`- ${k}: median purse at each minute ${b.coinCurve.join(" ")}. Per round: ${list(b.coinSources, 12)}.`);
  }
  if (sm.probes) {
    L.push("", "## One job at a time", "", "| job | rounds | done | median time | attempts | worked | why not |", "|---|---|---|---|---|---|---|");
    for (const [id, j] of Object.entries(sm.probes)) L.push(`| ${id} | ${j.rounds} | ${pct(j.doneRate)} | ${j.medianSecs ?? "-"} s | ${j.attempts} | ${pct(j.okRate)} | ${list(j.whyNot)} |`);
  }
  const spot = (title: string, pts: Parameters<typeof hotspots>[0], unit: string) => { const h = hotspots(pts); if (h.length) { L.push("", `### ${title}`, "", `| x, z | near | ${unit} | who |`, "|---|---|---|---|"); for (const c of h) L.push(`| ${c.x}, ${c.z} | ${placeName(c.x, c.z)} | ${c.n} | ${list(c.tags, 5)} |`); } };
  const people = all.filter((r) => r.bot !== "fuzz");
  L.push("", "## Hotspots (map coordinates, 4 m squares)");
  spot("Caught", people.flatMap((r) => r.catches.map((c) => ({ x: c.x, z: c.z, n: 1, tag: `${c.officer}/${r.bot}` }))), "times");
  spot("Stuck (pushing the stick, going nowhere for 2 s or more)", people.flatMap((r) => r.stuck.map((q) => ({ x: q.x, z: q.z, n: q.secs, tag: r.bot }))), "seconds");
  spot("Stuck, random input", all.filter((r) => r.bot === "fuzz").flatMap((r) => r.stuck.map((q) => ({ x: q.x, z: q.z, n: q.secs, tag: r.bot }))), "seconds");
  spot("Attempts that failed", people.flatMap((r) => r.attempts.filter((a) => !a.ok).map((a) => ({ x: a.x, z: a.z, n: 1, tag: a.id }))), "times");
  const an = all.flatMap((r) => r.anomalies.map((a) => ({ r, a })));
  L.push("", `## Things that should never happen (${an.length})`, "");
  for (const { r, a } of an.slice(0, 80)) L.push(`- ${a.kind}: ${r.bot}${r.job ? `/${r.job}` : ""} seed ${r.seed} tick ${a.tick} raccoon ${a.who} at (${a.x}, ${a.y}, ${a.z}) ${a.info}`);
  if (!an.length) L.push("None seen.");
  const ms = perf.map((p) => p.perf);
  L.push("", "## Speed of the sim (depends on the machine, so not compared)", "", `Mean step ${mean(ms.map((p) => p.mean)).toFixed(3)} ms; 99th percentile (median round) ${median(ms.map((p) => p.p99)).toFixed(2)} ms; slowest ${Math.max(0, ...ms.map((p) => p.max)).toFixed(1)} ms; steps over 8 ms (at most 20 counted a round): ${sum(ms.map((p) => p.slow.length))}.`);
  return L.join("\n") + "\n";
}

/** What changed since a saved summary. */
export function compare(now: Summary, old: Summary): string {
  const L = ["## Compared with the saved baseline", ""], same = JSON.stringify([now.batch.seed, now.batch.minutes, now.batch.rounds]) === JSON.stringify([old.batch.seed, old.batch.minutes, old.batch.rounds]);
  if (!same) L.push(`Careful: different settings (baseline: ${old.batch.rounds} rounds from seed ${old.batch.seed}, ${old.batch.minutes} min), so some change is just that.`, "");
  L.push("| bot | number | before | now | |", "|---|---|---|---|---|");
  let n = 0;
  const row = (bot: string, name: string, a: number | null | undefined, b: number | null | undefined, big: number, show = (v: number) => String(v)) => {
    if (a === b || (a ?? null) === (b ?? null)) return; n++;
    const d = (b ?? 0) - (a ?? 0); L.push(`| ${bot} | ${name} | ${a == null ? "-" : show(a)} | ${b == null ? "-" : show(b)} | ${a == null || b == null || Math.abs(d) >= big ? "**look**" : ""} |`);
  };
  for (const [k, b] of Object.entries(now.bots)) {
    const a = old.bots[k]; if (!a) { L.push(`| ${k} | not in the baseline | | | |`); continue; }
    row(k, "finished", a.finishRate, b.finishRate, 0.15, pct); row(k, "median time to the ride", a.finishSecs?.median, b.finishSecs?.median, 0.15 * (a.finishSecs?.median ?? 1));
    row(k, "caught / round", a.catchesPerRound, b.catchesPerRound, Math.max(0.5, a.catchesPerRound * 0.3)); row(k, "stuck s / round", a.stuckSecsPerRound, b.stuckSecsPerRound, Math.max(2, a.stuckSecsPerRound * 0.5));
    row(k, "longest quiet spell", a.longestGapMedian, b.longestGapMedian, Math.max(10, a.longestGapMedian * 0.25)); row(k, "coins earned", a.coinsEarnedMedian, b.coinsEarnedMedian, Math.max(5, a.coinsEarnedMedian * 0.2));
    for (const id of new Set([...Object.keys(a.jobs), ...Object.keys(b.jobs)])) row(k, `${id} done`, a.jobs[id]?.doneRate ?? 0, b.jobs[id]?.doneRate ?? 0, 0.3, pct);
    for (const id of new Set([...Object.keys(a.anomalies), ...Object.keys(b.anomalies)])) row(k, `anomaly: ${id}`, a.anomalies[id] ?? 0, b.anomalies[id] ?? 0, 1);
  }
  for (const id of Object.keys(now.probes ?? {})) if (old.probes?.[id]) { row("one job", `${id} done`, old.probes[id].doneRate, now.probes![id].doneRate, 0.2, pct); row("one job", `${id} median time`, old.probes[id].medianSecs, now.probes![id].medianSecs, 0.25 * (old.probes[id].medianSecs ?? 1)); }
  if (!n) L.push("| all | no change | | | |");
  return L.join("\n");
}
