// Plays one round headless and measures it. The measuring reads state only and knows nothing about
// what the bot meant to do, so a bot's own bugs show up here as well as the game's.
import { type Command, type GameState, createState, hashState, step } from "../src/sim/state";
import { type PrankId, PRANK_IDS } from "../src/sim/world";
import { boxes, insidePark } from "../src/sim/level";
import { mischiefLabel } from "../src/sim/mischief";
import { KINDS } from "../src/sim/props";
import { overlapsXZ, walkerClearExact } from "../src/sim/geom";
import { nearPlace } from "../src/sim/attractions";
import type { Tunables } from "../src/sim/tunables";
import { placeMovers } from "../src/sim/movers";
import { inFoam, owlStuck, messOf, wadeShare } from "../src/sim/messes";
import { Over, dist } from "./crew";
import { type Attempt, makeBot } from "./bots";

export type Anomaly = { kind: string; tick: number; who: number; x: number; y: number; z: number; info: string };
export type Round = {
  bot: string; seed: number; minutes: number; job?: string;
  finished: boolean; ticks: number; hash: string;
  done: Partial<Record<PrankId, number>>; // tick each job was done
  attempts: Attempt[];
  catches: { tick: number; who: number; officer: string; x: number; z: number }[];
  rescues: number; notices: number;
  stuck: { who: number; tick: number; secs: number; x: number; y: number; z: number }[];
  gap: { secs: number; from: number }; // longest stretch with nothing happening
  coins: { end: number; earned: number; spent: number; curve: number[]; bySource: Record<string, number> };
  anomalies: Anomaly[]; swaps: number;
  messes: { kind: string; secs: number; end: "fixed" | "limit" | "round over"; slips: Slips }[]; // how long each mess lasted, and what ended it
  power: { box: string; secs: number; by: "mechanic" | "raccoon" | "round over" }[]; toolsTaken: number; toolsBack: number; foamSecs: number; soaps: number; foamChases: number; foamSaved: number; // rides switched off, and who switched them on; the mechanic's toolbox
  crewIdle: number; // share of the time a worker had nothing to do
  mischief: { presses: number; words: Record<string, number>; reactions: number; insideSecs: number; tidied: number; props: number }; // the Mischief button: goes at it, on what, startles + trips + bonks, seconds in the park, things stood up again, most things out of place at once
  wadeSecs: number; popWadeSecs: number; owlStuckSecs: number; // officer-seconds spent wading through litter
};
export type Perf = { mean: number; p99: number; max: number; slow: { tick: number; ms: number }[] };

/** Who went down in a mess. */
export type Slips = { officers: number; guests: number; pembrook: number };
const slipsOf = (list: string[] = []): Slips => ({ officers: list.filter((k) => k[0] === "o").length, guests: list.filter((k) => k[0] === "g").length, pembrook: list.filter((k) => k[0] === "p").length });
const QUIET = new Set(["bumps", "knocks", "events", "heard", "herds", "repowered", "unplugs", "toolsBack", "snagged"]); // counters that tick over by themselves
const f1 = (v: number) => +v.toFixed(1);
/** Where a raccoon may be: in the park, or the alley and streets outside its front and east sides. */
export function inWorld(x: number, z: number) {
  if (x < -59 || x > 44.5 || z < -39 || z > 60) return false;
  return insidePark(x, z) || (x > -41.6 && z > 7) || (x > 30 && z > -15.6);
}

export function playRound(o: { bot: string; seed: number; minutes: number; job?: PrankId; tunables?: Partial<Record<keyof Tunables, number>>; onTick?: (s: GameState, cmds: Command[]) => void }): { round: Round; perf: Perf; s: GameState } {
  const s = createState(o.seed, o.tunables);
  placeMovers(s.w.movers); // (car boxes are shared by every game in a process: put them back at the start)
  const { c, attempts, gen } = makeBot(s, o.bot, o.seed, o.minutes, o.job);
  step(s, [{ type: "start" }]);
  const round: Round = {
    bot: o.bot, seed: o.seed, minutes: o.minutes, job: o.job, finished: false, ticks: 0, hash: "", done: {}, attempts,
    catches: [], rescues: 0, notices: 0, stuck: [], gap: { secs: 0, from: 0 },
    coins: { end: 0, earned: 0, spent: 0, curve: [], bySource: {} }, anomalies: [], swaps: 0, messes: [], power: [], toolsTaken: 0, toolsBack: 0, foamSecs: 0, soaps: 0, foamChases: 0, foamSaved: 0, crewIdle: 0, mischief: { presses: 0, words: {}, reactions: 0, insideSecs: 0, tidied: 0, props: 0 }, wadeSecs: 0, popWadeSecs: 0, owlStuckSecs: 0,
  };
  const bad = (kind: string, who: number, info = "") => {
    if (round.anomalies.filter((a) => a.kind === kind).length >= 5) return;
    const r = s.raccoons[Math.max(0, who)]; round.anomalies.push({ kind, tick: s.tick, who, x: f1(r.x), y: f1(r.y), z: f1(r.z), info });
  };
  const ms: number[] = [];
  const box = [0, 1].map(() => ({ inside: 0, out: 0, x: 0, z: 0, since: 0, moving: 0, cx: 0, cz: 0, cSince: 0 }));
  let foaming = 0; const inSuds = [-1e9, -1e9]; // when each raccoon was last down in the foam
  const flagged = new Set<number>(), off: Record<string, number> = {};
  const live = new Map<number, { kind: string; age: number; slips: Slips }>(); let idle = 0, shifts = 0, wading = 0, popWading = 0, stuckOwl = 0;
  let coins = 0, caught = [false, false], lastEvent = 0, over = false, pops = 0;
  let ev = { ...s.w.ev } as Record<string, number>;
  const donePrev: Record<string, number> = { ...s.w.pranks };
  const end = Math.round(o.minutes * 3600);
  while (s.tick < end && s.phase === "playing") {
    c.observe();
    if (!over) { try { if (gen.next().done) break; } catch (e) { if (e instanceof Over) over = true; else throw e; } }
    const cmds = c.out.splice(0);
    o.onTick?.(s, cmds);
    const chases = s.w.guards.map((g) => (g.mode === "chase" ? g.target : -1));
    const holding = s.raccoons.map((r) => r.holding), ticketBefore = s.w.ticket;
    const words = cmds.filter((q) => q.type === "mischief").map((q) => mischiefLabel(s.w, s.raccoons[(q as { who: 0 | 1 }).who], s.t));
    const t0 = performance.now(); step(s, cmds); ms.push(performance.now() - t0);
    const w = s.w, tick = s.tick; void holding;
    // ---- the living park ----
    const now = new Set(w.messes.list.map((m) => m.id)), limit = s.t.mess_max_time * 60;
    for (const [id, m] of live) if (!now.has(id)) { round.messes.push({ kind: m.kind, secs: f1((m.age + 1) / 60), end: m.age + 1 >= limit ? "limit" : "fixed", slips: m.slips }); live.delete(id); }
    for (const m of w.messes.list) if (m.kind !== "power") { if (m.age > limit) bad("a mess outlived its limit", -1, m.kind); live.set(m.id, { kind: m.kind, age: m.age, slips: slipsOf(m.slipped) }); }
    if (messOf(w, "overflow")?.foam !== undefined) foaming++;
    if (owlStuck(w, s.t)) stuckOwl++;
    s.raccoons.forEach((r, i) => { if (inFoam(w, r, s.t)) inSuds[i] = tick; });
    // A chase that got into the foam: did it end with the raccoon shaken off, or in the sack?
    w.guards.forEach((g, i) => { const q = chases[i]; if (q < 0 || g.mode === "slip" || (g.mode === "chase" && g.target === q) || tick - inSuds[q] > (s.t.chase_give_up_time + 1) * 60) return; round.foamChases++; if (!s.raccoons[q].caught && g.mode === "search") round.foamSaved++; });
    for (const [k, on] of Object.entries(w.att.ridePower)) if (!on) off[k] ??= tick; else if (k in off) { round.power.push({ box: k, secs: f1((tick - off[k]) / 60), by: w.ev.repowered > ev.repowered ? "mechanic" : "raccoon" }); delete off[k]; }
    if (w.finale < 0) { for (const q of w.crew) { shifts++; if (q.job < 0) idle++; } if (messOf(w, "litter") || messOf(w, "popcorn")) for (const g of w.guards) if (wadeShare(w, g.x, g.z, s.t) < 1) { if (g.x < 0) wading++; else popWading++; } }
    for (const q of w.crew) if (![q.x, q.z, q.facing].every(Number.isFinite) || !insidePark(q.x, q.z)) bad("crew lost", -1, `${q.x},${q.z}`);
    // ---- messing about ----
    { const M = round.mischief; for (const q of words) if (q) M.words[q] = (M.words[q] ?? 0) + 1; M.props = Math.max(M.props, w.props.length); if (s.raccoons.some((q) => !q.caught && insidePark(q.x, q.z))) M.insideSecs += 1 / 60;
      for (const p of w.props) { if (![p.x, p.z].every(Number.isFinite) || (!KINDS[p.kind].fixed && !insidePark(p.x, p.z))) bad("prop outside the park", p.by, `${p.kind} ${f1(p.x)},${f1(p.z)}`); if (p.st === 0 && p.t > 20 * 60) bad("prop never stops", p.by, p.kind); if (p.st === 0 && !walkerClearExact(p.x, p.z, 0.15)) bad("prop inside a wall", p.by, `${p.kind} ${f1(p.x)},${f1(p.z)}`); } }
    // ---- what happened ----
    const evNow = w.ev as Record<string, number>; let news = false;
    for (const k in evNow) if (evNow[k] !== ev[k] && !QUIET.has(k)) news = true;
    if (w.ev.notices > ev.notices) round.notices += w.ev.notices - ev.notices;
    const fresh: string[] = [];
    for (const id of PRANK_IDS) {
      if (donePrev[id] < 0 && w.pranks[id] >= 0) { round.done[id] = w.pranks[id]; donePrev[id] = w.pranks[id]; fresh.push(id); news = true; }
      else if (donePrev[id] !== w.pranks[id]) bad("prank time changed", -1, id);
    }
    const dc = w.coins - coins;
    if (dc) {
      news = true;
      const src = fresh.length ? fresh.join("+") : dc < 0 ? "ticket" : w.ev.sales > ev.sales ? "sale" : w.ev.coinPicks > ev.coinPicks ? "loose change" : (w.note.text.replace(/ ?\+\d+.*$/, "").slice(0, 40) || "?");
      if (dc > 0) round.coins.earned += dc; else round.coins.spent -= dc;
      round.coins.bySource[src] = (round.coins.bySource[src] ?? 0) + dc;
      if (dc < 0 && ticketBefore) bad("paid twice for the ticket", -1);
      coins = w.coins;
    }
    pops += w.ev.coinPops - ev.coinPops;
    if (w.coins < 0 || !Number.isInteger(w.coins)) bad("bad coin count", -1, String(w.coins));
    if (pops > Object.values(w.pranks).filter((v) => v >= 0).length) bad("one-time payout repeated", w.payBy, w.lastPrank);
    s.raccoons.forEach((r, i) => {
      if (r.caught && !caught[i]) {
        const g = w.guards.find((q) => q.mode === "bag" && q.target === i);
        round.catches.push({ tick, who: i, officer: g ? (g.id ? "Dale" : "Barb") : "?", x: f1(r.x), z: f1(r.z) }); news = true;
      }
      if (!r.caught && caught[i] && !w.guards.some((g) => g.grace[i] >= Math.round(s.t.guard_release_grace * 60) - 1)) round.rescues++;
      caught[i] = r.caught;
      // ---- things that must never happen ----
      // (a body may overhang a wall by a few cm after dropping off its edge; 0.14 m is well inside)
      const m = box[i];
      if (![r.x, r.y, r.z, r.vx, r.vy, r.vz, r.facing].every(Number.isFinite)) bad("not a number", i);
      if (r.y < -0.01 || r.y > 16) bad("bad height", i, r.y.toFixed(2));
      if (!r.sewer && !r.caught && !inWorld(r.x, r.z)) { if (++m.out === 30) bad("outside the world", i); } else m.out = 0;
      const free = !r.sewer && !r.caught && !r.ride && !r.climb;
      const solid = free ? boxes.find((b) => b.kind !== "car" && b.y1 > r.y + s.t.step_height && b.y0 < r.y + s.t.raccoon_height && overlapsXZ(r.x, r.z, 0.14, b)) : undefined;
      if (solid) { if (++m.inside === 30) bad("inside a solid box", i, solid.id); } else m.inside = 0;
      // Pushing the stick and going nowhere (2 s in the same half metre).
      const pushing = Math.hypot(r.dx, r.dz) > 0.3 && free && r.stun <= 0 && !(w.stack && w.stack.top === i) && w.finale < 0;
      if (!pushing || Math.hypot(r.x - m.x, r.z - m.z) > 0.5 || (r.y > 0.5 && !r.grounded)) {
        const n = (tick - m.since) / 60; if (m.moving && n > 2) round.stuck.push({ who: i, tick: m.since, secs: f1(n), x: f1(m.x), y: f1(r.y), z: f1(m.z) });
        m.x = r.x; m.z = r.z; m.since = tick; m.moving = pushing ? 1 : 0;
      } else m.moving = 1;
      // Trying to move for a long time without leaving a small area.
      if (Math.hypot(r.x - m.cx, r.z - m.cz) > 4 || r.caught || r.sewer || r.ride || !pushing && Math.hypot(r.dx, r.dz) < 0.05) { m.cx = r.x; m.cz = r.z; m.cSince = tick; }
      else if (tick - m.cSince === 60 * 60) bad("may be trapped", i, "a minute of moving inside 4 m");
    });
    for (const g of w.guards) if (![g.x, g.z, g.facing].every(Number.isFinite)) bad("officer not a number", -1);
    for (const it of w.items) if (![it.x, it.y, it.z].every(Number.isFinite)) bad("item not a number", -1, it.kind); 
    for (const k of ["coat", "keys", "hat", "keycard"] as const) {
      const it = w.items.find((q) => q.kind === k && !q.flying);
      if (it && !inWorld(it.x, it.z) && !flagged.has(it.id)) { flagged.add(it.id); bad("item outside the world", -1, `${k} at ${f1(it.x)},${f1(it.z)}`); }
    }
    const coats = w.items.filter((q) => q.kind === "coat").length + s.raccoons.filter((r) => r.holding === "coat").length + (w.stack?.coat ? 1 : 0);
    if (coats !== 1) bad("coat count", -1, String(coats));
    if (news) { const n = (tick - lastEvent) / 60; if (n > round.gap.secs) round.gap = { secs: f1(n), from: lastEvent }; lastEvent = tick; }
    if (tick % 3600 === 0) round.coins.curve.push(w.coins);
    ev = { ...evNow };
  }
  { const n = (s.tick - lastEvent) / 60; if (n > round.gap.secs && s.phase !== "done") round.gap = { secs: f1(n), from: lastEvent }; }
  // A stuck spell still going when the round ends counts too.
  box.forEach((m, i) => { const n = (s.tick - m.since) / 60; if (m.moving && n > 2) round.stuck.push({ who: i, tick: m.since, secs: f1(n), x: f1(m.x), y: f1(s.raccoons[i].y), z: f1(m.z) }); });
  for (const m of live.values()) round.messes.push({ kind: m.kind, secs: f1(m.age / 60), end: "round over", slips: m.slips });
  for (const k in off) round.power.push({ box: k, secs: f1((s.tick - off[k]) / 60), by: "round over" });
  round.toolsTaken = s.w.ev.toolsTaken; round.toolsBack = s.w.ev.toolsBack; round.foamSecs = f1(foaming / 60); round.soaps = s.w.ev.soaps;
  round.crewIdle = shifts ? +(idle / shifts).toFixed(3) : 0; round.wadeSecs = f1(wading / 60); round.popWadeSecs = f1(popWading / 60); round.owlStuckSecs = f1(stuckOwl / 60);
  Object.assign(round.mischief, { presses: s.w.ev.mischiefs, reactions: s.w.ev.startles + s.w.ev.trips + s.w.ev.hits, insideSecs: Math.round(round.mischief.insideSecs), tidied: s.w.ev.tidied });
  round.finished = s.w.pranks.ride >= 0; round.ticks = s.tick; round.hash = hashState(s);
  round.coins.end = s.w.coins; round.swaps = c.swaps;
  const sorted = ms.slice().sort((a, b) => a - b);
  const perf: Perf = { mean: +(ms.reduce((a, b) => a + b, 0) / ms.length).toFixed(4), p99: +(sorted[Math.floor(sorted.length * 0.99)] ?? 0).toFixed(3), max: +(sorted[sorted.length - 1] ?? 0).toFixed(2), slow: ms.map((v, i) => ({ tick: i, ms: f1(v) })).filter((v) => v.ms > 8).slice(0, 20) };
  return { round, perf, s };
}
export const placeName = (x: number, z: number) => (insidePark(x, z) ? nearPlace(x, z) : "outside the park");
