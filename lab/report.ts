// Turns a batch of rounds into a summary (numbers to compare later) and a readable report.
import type { Perf, Round } from "./round";
import { placeName } from "./round";
import { BOTS } from "./bots";
import { createRng } from "../src/sim/rng";

export type Batch = { rounds: number; seed: number; minutes: number; bots: string[]; jobs: string[]; tunables?: Record<string, number> };
export type Crash = { bot: string; job?: string; seed: number; minutes: number; error: string };
/** One value per round (null: it never happened), so a later batch can be compared with the spread between rounds. */
export type Values = Record<string, (number | null)[]>;
type JobSum = { rounds: number; doneRate: number; medianSecs: number | null; attempts: number; okRate: number; whyNot: Record<string, number> };
export type BotSum = {
  rounds: number; finishRate: number; finishSecs: { median: number; min: number; max: number } | null;
  catchesPerRound: number; byOfficer: Record<string, number>; noticesPerRound: number; stuckSecsPerRound: number; longestGapMedian: number; longestGapMax: number;
  /** The living park (not in baselines made before it). Lifetimes leave out messes still there when the round ended. */
  park?: { messesPerRound: number; lifeMedian: number | null; lifeMax: number | null; hitLimit: number | null; crewIdle: number; wadeSecsPerRound: number; popWadeSecsPerRound?: number; owlStuckSecsPerRound?: number; byKind?: Record<string, { perRound: number; lifeMedian: number | null; officers: number; guests: number; pembrook: number }>; tools?: { taken: number; back: number }; foam?: { soaps: number; secsPerRound: number; chases: number; saved: number }; power?: Record<string, { cuts: number; byMechanic: number; median: number | null; max: number | null }> };
  coinsEarnedMedian: number; coinsEndMedian: number; coinCurve: number[]; coinSources: Record<string, number>; anomalies: Record<string, number>; jobs: Record<string, JobSum>; perRound: Values;
};
export const FORMAT = 2; // of summary.json and the baseline. 2: has every round's values
export type Summary = { format: number; batch: Batch; crashes: Crash[]; bots: Record<string, BotSum>; probes?: Record<string, JobSum & { perRound: Values }> };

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
export function summarise(all: Round[], batch: Batch, crashes: Crash[] = []): Summary {
  const bots: Record<string, BotSum> = {}, probes: Summary["probes"] & object = {};
  for (const bot of [...new Set(all.map((r) => r.bot))].filter((b) => !b.startsWith("probe"))) {
    const rs = all.filter((r) => r.bot === bot), fin = rs.filter((r) => r.finished).map((r) => (r.done.ride as number) / 60), src: Record<string, number> = {};
    for (const r of rs) for (const [k, v] of Object.entries(r.coins.bySource)) src[k] = (src[k] ?? 0) + v;
    const over = rs.flatMap((r) => r.messes.filter((m) => m.end !== "round over")), life = over.map((m) => m.secs);
    const len = Math.max(0, ...rs.map((r) => r.coins.curve.length));
    bots[bot] = {
      rounds: rs.length, finishRate: +(fin.length / rs.length).toFixed(3), finishSecs: fin.length ? { median: f1(median(fin)), min: f1(Math.min(...fin)), max: f1(Math.max(...fin)) } : null,
      catchesPerRound: +mean(rs.map((r) => r.catches.length)).toFixed(2), byOfficer: count(rs.flatMap((r) => r.catches.map((c) => c.officer))), noticesPerRound: +mean(rs.map((r) => r.notices)).toFixed(2),
      stuckSecsPerRound: +mean(rs.map((r) => sum(r.stuck.map((q) => q.secs)))).toFixed(2), longestGapMedian: f1(median(rs.map((r) => r.gap.secs))), longestGapMax: f1(Math.max(...rs.map((r) => r.gap.secs))),
      park: { messesPerRound: +mean(rs.map((r) => r.messes.length)).toFixed(2), lifeMedian: life.length ? f1(median(life)) : null, lifeMax: life.length ? Math.max(...life) : null, hitLimit: over.length ? +(over.filter((m) => m.end === "limit").length / over.length).toFixed(3) : null,
        crewIdle: +mean(rs.map((r) => r.crewIdle)).toFixed(3), wadeSecsPerRound: +mean(rs.map((r) => r.wadeSecs)).toFixed(2), popWadeSecsPerRound: +mean(rs.map((r) => r.popWadeSecs)).toFixed(2), owlStuckSecsPerRound: +mean(rs.map((r) => r.owlStuckSecs)).toFixed(1),
        byKind: Object.fromEntries([...new Set(rs.flatMap((r) => r.messes.map((m) => m.kind)))].sort().map((kind) => { const q = rs.flatMap((r) => r.messes.filter((m) => m.kind === kind)), l = q.filter((m) => m.end !== "round over").map((m) => m.secs), per = (f: (m: (typeof q)[number]) => number) => +(sum(q.map(f)) / q.length).toFixed(2);
          return [kind, { perRound: +(q.length / rs.length).toFixed(2), lifeMedian: l.length ? f1(median(l)) : null, officers: per((m) => m.slips.officers), guests: per((m) => m.slips.guests), pembrook: per((m) => m.slips.pembrook) }]; })),
        tools: { taken: sum(rs.map((r) => r.toolsTaken)), back: sum(rs.map((r) => r.toolsBack)) },
        foam: { soaps: sum(rs.map((r) => r.soaps)), secsPerRound: f1(mean(rs.map((r) => r.foamSecs))), chases: sum(rs.map((r) => r.foamChases)), saved: sum(rs.map((r) => r.foamSaved)) },
        power: Object.fromEntries([...new Set(rs.flatMap((r) => r.power.map((q) => q.box)))].sort().map((box) => { const q = rs.flatMap((r) => r.power.filter((p) => p.box === box)), m = q.filter((p) => p.by === "mechanic").map((p) => p.secs); return [box, { cuts: q.length, byMechanic: m.length, median: m.length ? f1(median(m)) : null, max: m.length ? Math.max(...m) : null }]; })) },
      coinsEarnedMedian: median(rs.map((r) => r.coins.earned)), coinsEndMedian: median(rs.map((r) => r.coins.end)),
      coinCurve: Array.from({ length: len }, (_, i) => median(rs.filter((r) => r.coins.curve.length > i).map((r) => r.coins.curve[i]))),
      coinSources: Object.fromEntries(Object.entries(src).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, +(v / rs.length).toFixed(2)])),
      anomalies: count(rs.flatMap((r) => r.anomalies.map((a) => a.kind))), jobs: bot === "fuzz" ? {} : jobSums(rs),
      perRound: {
        finished: rs.map((r) => (r.finished ? 1 : 0)), rideSecs: rs.map((r) => (r.finished ? f1((r.done.ride as number) / 60) : null)), caught: rs.map((r) => r.catches.length),
        stuckSecs: rs.map((r) => f1(sum(r.stuck.map((q) => q.secs)))), quietSecs: rs.map((r) => r.gap.secs), coinsEarned: rs.map((r) => r.coins.earned),
        messes: rs.map((r) => r.messes.length), messSecs: rs.map((r) => { const q = r.messes.filter((m) => m.end !== "round over").map((m) => m.secs); return q.length ? f1(median(q)) : null; }), crewIdle: rs.map((r) => r.crewIdle), officerSlips: rs.map((r) => sum(r.messes.map((m) => m.slips.officers))), wadeSecs: rs.map((r) => r.wadeSecs),
        ...Object.fromEntries((bot === "fuzz" ? [] : [...new Set(rs.flatMap((r) => Object.keys(r.done)))].sort()).map((id) => [`done ${id}`, rs.map((r) => (id in r.done ? 1 : 0))])),
        ...Object.fromEntries([...new Set(rs.flatMap((r) => r.anomalies.map((a) => a.kind)))].sort().map((k) => [`anomaly ${k}`, rs.map((r) => r.anomalies.filter((a) => a.kind === k).length)])),
      },
    };
  }
  for (const bot of ["probe", "probeteam"]) for (const job of [...new Set(all.filter((r) => r.bot === bot).map((r) => r.job!))].sort()) {
    const rs = all.filter((r) => r.bot === bot && r.job === job), at = rs.map((r) => (r.done as Record<string, number>)[job]);
    probes[bot === "probe" ? job : `${job} (two players)`] = { ...jobSums(rs, job)[job], perRound: { done: at.map((v) => (v === undefined ? 0 : 1)), secs: at.map((v) => (v === undefined ? null : f1(v / 60))) } };
  }
  return { format: FORMAT, batch, crashes, bots, ...(Object.keys(probes).length ? { probes } : {}) };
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
  if (batch.tunables) L.push(`Played with changed tunables: ${Object.entries(batch.tunables).map(([k, v]) => `${k} ${v}`).join(", ")}.`, "");
  if (sm.crashes.length) {
    L.push(`## Crashed rounds (${sm.crashes.length})`, "", "These rounds stopped with an error and are in none of the numbers below.", "");
    for (const c of sm.crashes) L.push(`- ${c.bot}${c.job ? `/${c.job}` : ""} seed ${c.seed}: \`${c.error.split("\n").slice(0, 2).map((q) => q.trim()).join(" ")}\``);
    L.push("");
  }
  if (cmp) L.push(cmp, "");
  const bots = Object.entries(sm.bots);
  if (bots.length) {
    L.push("## Rounds", "", "| bot | what it does | rounds | finished | time to the ride, median (range) | caught / round | officers | noticed / round | stuck s / round | longest quiet spell, median (max) | coins earned, median |", "|---|---|---|---|---|---|---|---|---|---|---|");
    for (const [k, b] of bots) L.push(`| ${k} | ${BOTS[k]?.about ?? ""} | ${b.rounds} | ${pct(b.finishRate)} | ${b.finishSecs ? `${b.finishSecs.median} s (${b.finishSecs.min} to ${b.finishSecs.max})` : "-"} | ${b.catchesPerRound} | ${list(b.byOfficer)} | ${b.noticesPerRound} | ${b.stuckSecsPerRound} | ${b.longestGapMedian} s (${b.longestGapMax} s) | ${b.coinsEarnedMedian} |`);
    L.push("", "Chaos and team save the finale for the last quarter of the round, so their time to the ride mostly shows that rule, not how long the game takes.");
    if (bots.some(([, b]) => b.park)) {
      L.push("", "## The living park", "", "| bot | messes / round | how long they lasted, median (longest) | hit the time limit | the crew had nothing to do | officers wading in litter, s / round | ...in popcorn | the Night Owl stopped by balloons, s / round |", "|---|---|---|---|---|---|---|---|");
      for (const [k, { park: q }] of bots) if (q) L.push(`| ${k} | ${q.messesPerRound} | ${q.lifeMedian === null ? "-" : `${q.lifeMedian} s (${q.lifeMax} s)`} | ${q.hitLimit === null ? "-" : pct(q.hitLimit)} | ${pct(q.crewIdle)} | ${q.wadeSecsPerRound} | ${q.popWadeSecsPerRound ?? "-"} | ${q.owlStuckSecsPerRound ?? "-"} |`);
      L.push("", "| bot | mess | a round | lasted, median | officers down in each | guests | Mr. Pembrook |", "|---|---|---|---|---|---|---|");
      for (const [k, { park: q }] of bots) for (const [kind, m] of Object.entries(q?.byKind ?? {})) L.push(`| ${k} | ${kind} | ${m.perRound} | ${m.lifeMedian ?? "-"} s | ${m.officers} | ${m.guests} | ${m.pembrook} |`);
    }
    if (bots.some(([, b]) => b.park?.tools)) {
      L.push("", "| bot | repairs stopped by taking the toolbox | toolbox back in the mechanic's hands | rides switched off, and the mechanic's time to put each back on: median (longest) |", "|---|---|---|---|");
      for (const [k, { park: q }] of bots) if (q?.tools) L.push(`| ${k} | ${q.tools.taken} | ${q.tools.back} | ${Object.entries(q.power ?? {}).map(([box, p]) => `${box}: off ${p.cuts}, by the mechanic ${p.byMechanic}${p.median === null ? "" : `, ${p.median} s (${p.max} s)`}`).join("; ") || "-"} |`);
    }
    if (bots.some(([, b]) => b.park?.foam)) {
      L.push("", "| bot | soap taken | foam, s / round | chases that went into the foam | of those, shaken off |", "|---|---|---|---|---|");
      for (const [k, { park: q }] of bots) if (q?.foam) L.push(`| ${k} | ${q.foam.soaps} | ${q.foam.secsPerRound} | ${q.foam.chases} | ${q.foam.saved} |`);
    }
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

/** JSON to keep in git: indented, but a list of numbers on one line. */
export const toText = (sm: Summary) => JSON.stringify(sm, null, 1).replace(/\[[\s\d.,eE+-]*(?:null[\s\d.,eE+-]*)*\]/g, (q) => q.replace(/\s+/g, "").replace(/,/g, ", ")) + "\n";

/** Why this file can't be compared with, or "". */
export function baselineProblem(old: Summary): string {
  if (old?.format === FORMAT) return "";
  return `it's in ${old?.format === undefined ? "the old format, without each round's values" : `format ${old.format}`}, and this lab needs format ${FORMAT}. Make a new one (lab/README.md, "Comparing").`;
}

/** How likely two sets of rounds are to differ this much by luck: shuffle the rounds between them many times and
 *  count how often the ranks come out at least as lopsided. (Ranks, so that one wild round can't decide it.) */
export function luck(a: number[], b: number[], shuffles = 20000): number {
  const all = [...a, ...b], order = all.map((_, i) => i).sort((i, j) => all[i] - all[j]), rank = new Array<number>(all.length);
  for (let i = 0; i < order.length;) { let j = i; while (j < order.length && all[order[j]] === all[order[i]]) j++; for (let k = i; k < j; k++) rank[order[k]] = (i + j - 1) / 2; i = j; }
  const mid = (a.length * (all.length - 1)) / 2, off = (r: number[]) => { let t = 0; for (let i = 0; i < a.length; i++) t += r[i]; return Math.abs(t - mid); };
  const seen = off(rank), rng = createRng(1); let hits = 0;
  for (let n = 0; n < shuffles; n++) {
    for (let i = 0; i < a.length; i++) { const j = i + Math.floor(rng.next() * (all.length - i)), t = rank[i]; rank[i] = rank[j]; rank[j] = t; }
    if (off(rank) >= seen - 1e-9) hits++;
  }
  return (hits + 1) / (shuffles + 1);
}

export const LUCK = 0.01; // flag a row only if luck alone would do it less often than this
export type Row = { bot: string; name: string; before: string; now: string; flag: boolean; p: number | null };
/** Every number that differs from the baseline. Flagged: the difference is big enough to care about, and bigger
 *  than rounds with different seeds differ among themselves. */
export function compareRows(now: Summary, old: Summary): Row[] {
  const why = baselineProblem(old); if (why) throw new Error(`Can't compare: ${why}`);
  const rows: Row[] = [], nums = (v: (number | null)[] = []) => v.filter((x): x is number => x !== null);
  /** big: the smallest difference worth a look, given the old value */
  const row = (bot: string, name: string, A: (number | null)[], B: (number | null)[], mid: (v: number[]) => number, big: (a: number) => number, show: (v: number) => string) => {
    const a = nums(A), b = nums(B); if (!a.length && !b.length) return;
    const x = a.length ? mid(a) : null, y = b.length ? mid(b) : null; if (x === y) return;
    const p = x !== null && y !== null && Math.abs(y - x) >= big(x) - 1e-9 ? luck(a, b) : null;
    rows.push({ bot, name, before: x === null ? "-" : show(x), now: y === null ? "-" : show(y), flag: p !== null && p < LUCK, p });
  };
  const zeros = (n: number) => new Array<number>(n).fill(0), num = (v: number) => String(+v.toFixed(2));
  for (const [k, a] of Object.entries(old.bots)) {
    const b = now.bots[k]; if (!b) continue;
    const A = a.perRound, B = b.perRound;
    row(k, "finished", A.finished, B.finished, mean, () => 0.15, pct);
    row(k, "time to the ride, s", A.rideSecs, B.rideSecs, median, (v) => 0.15 * v, num);
    row(k, "caught / round", A.caught, B.caught, mean, (v) => Math.max(0.5, v * 0.3), num);
    row(k, "stuck s / round", A.stuckSecs, B.stuckSecs, mean, (v) => Math.max(2, v * 0.5), num);
    row(k, "longest quiet spell, s", A.quietSecs, B.quietSecs, median, (v) => Math.max(10, v * 0.25), num);
    row(k, "coins earned", A.coinsEarned, B.coinsEarned, median, (v) => Math.max(5, v * 0.2), num);
    if (A.messes && B.messes) { // (a baseline from before the living park doesn't have these)
      row(k, "messes / round", A.messes, B.messes, mean, (v) => Math.max(1, v * 0.3), num);
      row(k, "a mess lasts, s", A.messSecs, B.messSecs, median, (v) => 0.15 * v, num);
      row(k, "crew idle", A.crewIdle, B.crewIdle, mean, () => 0.1, pct);
      if (A.officerSlips && B.officerSlips) row(k, "officers slipping in messes / round", A.officerSlips, B.officerSlips, mean, (v) => Math.max(1, v * 0.4), num);
      row(k, "officers wading, s / round", A.wadeSecs, B.wadeSecs, mean, (v) => Math.max(5, v * 0.5), num);
    }
    // (a job or anomaly that isn't listed never happened in that batch)
    for (const id of [...new Set([...Object.keys(A), ...Object.keys(B)])].sort()) {
      if (id.startsWith("done ")) row(k, `${id.slice(5)} done`, A[id] ?? zeros(a.rounds), B[id] ?? zeros(b.rounds), mean, () => 0.3, pct);
      if (id.startsWith("anomaly ")) row(k, `anomaly: ${id.slice(8)}, a round`, A[id] ?? zeros(a.rounds), B[id] ?? zeros(b.rounds), mean, () => 0, num);
    }
  }
  for (const [id, a] of Object.entries(old.probes ?? {})) { const b = now.probes?.[id]; if (!b) continue; row("one job", `${id} done`, a.perRound.done, b.perRound.done, mean, () => 0.2, pct); row("one job", `${id} time, s`, a.perRound.secs, b.perRound.secs, median, (v) => 0.25 * v, num); }
  return rows;
}
/** What changed since a saved summary. */
export function compare(now: Summary, old: Summary): string {
  const rows = compareRows(now, old), L = ["## Compared with the saved baseline", ""], set = (b: Batch) => JSON.stringify([b.seed, b.minutes, b.rounds]);
  if (set(now.batch) !== set(old.batch)) L.push(`The settings differ (baseline: ${old.batch.rounds} rounds from seed ${old.batch.seed}, ${old.batch.minutes} min; now: ${now.batch.rounds} from seed ${now.batch.seed}, ${now.batch.minutes} min).${now.batch.minutes !== old.batch.minutes ? " **Rounds of different length can't be compared fairly.**" : ""}`, "");
  if (now.crashes.length) L.push(`**look**: ${now.crashes.length} rounds crashed (the baseline had ${old.crashes.length}).`, "");
  const lone = [...Object.keys(now.bots).filter((k) => !old.bots[k]).map((k) => `${k} (not in the baseline)`), ...now.batch.bots.filter((k) => old.bots[k] && !now.bots[k]).map((k) => `${k} (every round crashed)`)];
  if (lone.length) L.push(`Not compared: ${lone.join(", ")}.`, "");
  const few = Math.min(...Object.keys(now.bots).filter((k) => old.bots[k]).flatMap((k) => [now.bots[k].rounds, old.bots[k].rounds]));
  if (few < 8) L.push(`**Too few rounds** (${few} for some bot): below 8 a side hardly any real change can be told from luck.`, "");
  else if (few < 24) L.push(`With ${few} rounds a side only large changes get flagged: no flag doesn't mean no change (lab/README.md, "Comparing").`, "");
  if (!rows.length) return [...L, "No change."].join("\n");
  L.push(`${rows.filter((r) => r.flag).length} of ${rows.length} differences are flagged. **look** means big enough to care about and unlikely to be luck: shuffling the rounds between the two batches gives a gap like it less than ${LUCK * 100}% of the time.`, "", "| bot | number | before | now | luck | |", "|---|---|---|---|---|---|");
  for (const r of rows.sort((a, b) => +b.flag - +a.flag)) L.push(`| ${r.bot} | ${r.name} | ${r.before} | ${r.now} | ${r.p === null ? "small" : r.p < 0.001 ? "<0.1%" : `${(r.p * 100).toFixed(1)}%`} | ${r.flag ? "**look**" : ""} |`);
  return L.join("\n");
}
