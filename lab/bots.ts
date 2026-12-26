// The personalities. Each is a generator that plays a whole round through a Crew.
import type { GameState, Who } from "../src/sim/state";
import { WAYPOINTS, type PrankId } from "../src/sim/world";
import { Crew, Fail, type Gen, type Traits, dist } from "./crew";
import { JOBS, SIDE_IDS, STORY, binsNearby, bottlesNearby, ducksNearby, officeRescue, plug, popcorn, popcornNearby, release, squirt, stealTools, tipBins, toolsNearby } from "./jobs";
import { KNOT, canStart } from "../src/sim/messes";
import { MANHOLES } from "../src/sim/attractions";
import { LAYOUT } from "../src/sim/level";
import { type P, inOffice } from "./nav";

export type Attempt = { id: PrankId; who: Who; start: number; end: number; ok: boolean; reason: string; x: number; z: number };
export type Ctx = { c: Crew; minutes: number; attempts: Attempt[]; job?: PrankId };
const secs = (n: number) => n * 60;

/** One go at a job. Logs it, recovers from whatever went wrong, and says whether it's done now. */
function* attempt(x: Ctx, id: PrankId, a: Who): Gen<boolean> {
  const { c } = x, job = JOBS[id], b = c.other(a), start = c.s.tick, end = start + secs(job.secs ?? 150);
  let reason = "";
  const g = job.run(c, a, b);
  try {
    if (c.w.stack && id !== "ticket" && id !== "ride") yield* c.unstack();
    if (inOffice(c.r(0)) || inOffice(c.r(1))) yield* officeRescue(c);
    for (;;) { if (g.next().done) break; if (c.s.tick > end) throw new Fail("timeout"); yield; }
    // (coins and catches land a moment after the button)
    for (let i = 0; i < 6 && c.w.pranks[id] < 0; i++) yield* c.idle(a);
    if (c.w.pranks[id] < 0) reason = "did the steps, nothing happened";
  } catch (e) {
    if (c.w.pranks[id] >= start && !(e instanceof Fail)) { x.attempts.push({ id, who: a, start, end: c.s.tick, ok: true, reason: "", x: c.r(a).x, z: c.r(a).z }); throw e; }
    if (!(e instanceof Fail)) throw e;
    reason = e.reason;
  }
  const ok = c.w.pranks[id] >= 0;
  x.attempts.push({ id, who: a, start, end: c.s.tick, ok, reason: ok ? "" : reason, x: +c.r(a).x.toFixed(1), z: +c.r(a).z.toFixed(1) });
  if (reason) { yield* safely(c, c.recover(a)); const again = x.attempts.slice(-12).filter((q) => q.id === id && !q.ok && q.reason === reason).length; if (c.s.tick - start < 90 || again > 2) yield* safely(c, c.wait(a, 2 * again)); } // (think again before trying the same thing)
  return ok;
}
function* safely(c: Crew, g: Gen): Gen { try { yield* g; } catch (e) { if (!(e instanceof Fail)) throw e; } void c; }
const todo = (c: Crew, ids: PrankId[]) => ids.filter((id) => c.w.pranks[id] < 0);
const ready = (c: Crew, id: PrankId) => JOBS[id].ready?.(c) ?? true;
function* loiter(c: Crew, who: Who, s: number): Gen { yield* safely(c, c.wait(who, s)); if (c.r(who).caught || c.hunter(who)) yield* safely(c, c.recover(who)); }
function* wander(c: Crew, who: Who): Gen {
  who = (c.w.stack?.bottom ?? who) as Who; // (in a stack only the bottom one walks)
  const w = WAYPOINTS.filter((p) => !p.staff && dist(p, c.r(who)) < 28);
  yield* safely(c, c.go(who, c.pick(w.length ? w : WAYPOINTS), { near: 1.5, secs: 25 }));
  if (c.r(who).caught || c.hunter(who)) yield* safely(c, c.recover(who));
}
/** The ending: whatever it takes to get the ticket and ride, until the round's time runs out. */
function* finale(x: Ctx, ids: PrankId[]): Gen {
  const { c } = x;
  for (;;) { const id = todo(c, ids)[0]; if (!id) { yield* wander(c, c.active); continue; } yield* attempt(x, id, c.t.solo ? c.active : 0); yield* c.idle(0); }
}

/** In passing: tip the food-court bins if they're not far off. */
function* maybeTip(c: Crew, who: Who, within: number, p: number): Gen {
  if (c.r(who).caught || !binsNearby(c, who, within) || !c.chance(p)) return;
  yield* safely(c, tipBins(c, who));
  if (c.r(who).caught || c.hunter(who)) yield* safely(c, c.recover(who));
}

/** In passing: jump on the condiment table. */
function* maybeSquirt(c: Crew, who: Who, within: number, p: number): Gen {
  if (c.r(who).caught || !bottlesNearby(c, who, within) || !c.chance(p)) return;
  yield* safely(c, squirt(c, who));
  if (c.r(who).caught || c.hunter(who)) yield* safely(c, c.recover(who));
}

/** In passing: a duck for the fountain's drain, or the mechanic's toolbox if it's standing there. */
function* maybeGus(c: Crew, who: Who, within: number, p: number): Gen {
  const tools = !c.r(who).caught && toolsNearby(c, who, within) && c.chance(p);
  if (!tools && (c.r(who).caught || !ducksNearby(c, who, within) || !c.chance(p))) return;
  yield* safely(c, tools ? stealTools(c, who) : plug(c, who));
  if (c.r(who).caught || c.hunter(who)) yield* safely(c, c.recover(who));
}

/** In passing: another round of popcorn, with a partner. */
function* maybePop(c: Crew, a: Who, p: number): Gen {
  const b = c.other(a); if (c.r(a).caught || c.r(b).caught || c.w.stack || !popcornNearby(c, a, 25) || !c.chance(p)) return;
  yield* safely(c, popcorn(c, a, b)); for (const i of [a, b]) if (c.r(i).caught || c.hunter(i)) yield* safely(c, c.recover(i));
}

/** In passing: the balloon cart's knot. */
function* maybeRelease(c: Crew, a: Who, within: number, p: number): Gen {
  const b = c.other(a); if (c.r(a).caught || c.r(b).caught || c.w.stack || !canStart(c.w, "balloons") || Math.hypot(c.r(a).x - KNOT.x, c.r(a).z - KNOT.z) > within || !c.chance(p)) return;
  yield* safely(c, release(c, a)); for (const i of [a, b]) if (c.r(i).caught || c.hunter(i)) yield* safely(c, c.recover(i));
}

/** Notepad order, avoiding officers. */
function* careful(x: Ctx): Gen {
  for (const id of STORY.slice(0, 4)) for (let k = 0; k < 5 && x.c.w.pranks[id] < 0; k++) yield* attempt(x, id, x.c.active);
  yield* finale(x, ["lost", "ticket", "ride"]);
}
/** The shortest line to the finale the rules allow: 15 coins, the coat, the window, the ride. */
function* speedrunner(x: Ctx): Gen { yield* finale(x, ["snack", "wish", "lost", "ticket", "ride"]); }
/** Every bit of mischief in a random order; heads for the finale with a quarter of the round left. */
function* chaos(x: Ctx): Gen {
  const { c } = x, tries: Partial<Record<PrankId, number>> = {}, all = [...SIDE_IDS, "snack", "wish", "hat"] as PrankId[];
  const order = all.map((id) => ({ id, k: c.rand() })).sort((p, q) => p.k - q.k).map((o) => o.id);
  while (c.s.tick < secs(60) * x.minutes * 0.75) {
    const id = todo(c, order).filter((i) => (tries[i] ?? 0) < 3 && ready(c, i)).sort((p, q) => (tries[p] ?? 0) - (tries[q] ?? 0))[0];
    if (!id && !todo(c, order).some((i) => (tries[i] ?? 0) < 3 && i !== "rats")) break; // nothing left worth waiting for
    if (!id) { yield* wander(c, c.active); yield* c.idle(0); continue; }
    tries[id] = (tries[id] ?? 0) + 1;
    yield* attempt(x, id, c.active);
    yield* maybeTip(c, c.active, 25, 0.5);
    yield* maybeSquirt(c, c.active, 25, 0.5);
    yield* maybeGus(c, c.active, 30, 0.5);
    yield* maybePop(c, c.active, 0.3);
    yield* maybeRelease(c, c.active, 20, 0.4);
    yield* c.idle(0);
  }
  yield* finale(x, ["lost", "ticket", "ride"]);
}
/** Two players on two phones: single jobs at the same time, two-raccoon jobs together. */
function* team(x: Ctx): Gen {
  const { c } = x, tries: Partial<Record<PrankId, number>> = {}, taken = new Set<PrankId>(), all = [...SIDE_IDS, "snack", "hat", "wish"] as PrankId[];
  const next = (duo: boolean, who: Who) => todo(c, all)
    .filter((i) => !!JOBS[i].duo === duo && (tries[i] ?? 0) < 4 && ready(c, i) && !taken.has(i))
    .sort((p, q) => cost(p, who) - cost(q, who))[0];
  // Nearest first; a job whose time window is open now (the clock chip says so) jumps the queue.
  const cost = (i: PrankId, who: Who) => (tries[i] ?? 0) * 40 + dist(JOBS[i].at(), c.r(who)) - (["penguins", "hangry", "dunk"].includes(i) ? 60 : 0);
  const budget = secs(60) * x.minutes * 0.75;
  function* solo(who: Who, until: number): Gen {
    while (c.s.tick < until) {
      const id = next(false, who); if (!id) return;
      taken.add(id); tries[id] = (tries[id] ?? 0) + 1;
      try { yield* attempt(x, id, who); } finally { taken.delete(id); }
      yield* maybeTip(c, who, 22, 0.4);
      yield* maybeSquirt(c, who, 22, 0.4);
      yield* maybeGus(c, who, 28, 0.4);
      yield* c.idle(who);
    }
  }
  while (c.s.tick < budget && todo(c, all).some((i) => (tries[i] ?? 0) < 4 && i !== "rats")) {
    const t0 = c.s.tick;
    yield* c.both(solo(0, c.s.tick + secs(90)), solo(1, c.s.tick + secs(90)));
    for (let k = 0; k < 2 && c.s.tick < budget; k++) { const d = next(true, 0); if (d) { tries[d] = (tries[d] ?? 0) + 1; yield* attempt(x, d, k ? 1 : 0); for (const w of [0, 1] as Who[]) yield* safely(c, c.recover(w)); } }
    if (c.s.tick - t0 < 60) yield* c.both(wander(c, 0), wander(c, 1));
    yield* c.idle(0);
  }
  yield* finale(x, ["lost", "ticket", "ride"]);
}
/** Only does what the notepad's bold line says, and only once it has come across the place by wandering.
 *  Tries the side job it's nearest to now and then. Slow, wobbly, fumbles. */
function* beginner(x: Ctx): Gen {
  const { c } = x, seen = new Set<string>(), tries: Partial<Record<PrankId, number>> = {};
  const look = () => { for (const id of [...STORY, ...SIDE_IDS]) if (dist(JOBS[id].at(), c.r(c.active)) < 13) seen.add(id); };
  seen.add("snack"); // (the first guest stands in view of the gate)
  for (;;) {
    look();
    yield* loiter(c, c.active, c.rand(0.5, 3)); // reading, looking about
    yield* maybeTip(c, c.active, 5, 0.3); // (by accident: right beside them, wondering what Grab does)
    const id = todo(c, STORY)[0];
    if (!id) { yield* wander(c, c.active); continue; }
    const near = todo(c, SIDE_IDS).filter((i) => (tries[i] ?? 0) < 2 && dist(JOBS[i].at(), c.r(c.active)) < 16).sort((p, q) => dist(JOBS[p].at(), c.r(c.active)) - dist(JOBS[q].at(), c.r(c.active)))[0];
    if (near && c.chance(0.35)) { tries[near] = (tries[near] ?? 0) + 1; yield* attempt(x, near, c.active); continue; }
    if (!seen.has(id)) { yield* wander(c, c.active); continue; }
    if (c.chance(0.1)) yield* c.use(c.other(c.active)); // swaps by accident
    yield* attempt(x, id, c.active);
  }
}
/** One job, again and again until it's done: for measuring what the bots can do. */
function* probe(x: Ctx): Gen {
  const { c } = x, id = x.job!;
  const before: Partial<Record<PrankId, PrankId[]>> = { rats: ["sewer"], ride: ["snack", "wish", "lost", "ticket"], ticket: ["snack", "wish", "lost"] };
  for (const p of before[id] ?? []) for (let k = 0; k < 6 && c.w.pranks[p] < 0; k++) { while (!ready(c, p)) yield* loiter(c, c.active, 1); yield* attempt(x, p, c.active); }
  for (let k = 0; k < 6 && c.w.pranks[id] < 0; k++) { while (!ready(c, id)) yield* loiter(c, c.active, 1); yield* attempt(x, id, c.active); yield* c.idle(0); }
}
/** Mashes buttons in interesting places. Not a player: no human limits, both raccoons at once. */
function* fuzz(x: Ctx): Gen {
  const { c } = x, spots: P[] = [...Object.values(JOBS).map((j) => j.at()), ...MANHOLES, ...LAYOUT.climb.poles.map(([a, b]) => ({ x: a, z: b })), ...LAYOUT.climb.ivy_walls.flatMap((v) => [v.a, v.b]).map(([a, b]) => ({ x: a, z: b }))];
  function* one(who: Who): Gen {
    for (;;) {
      if (c.chance(0.5)) { try { yield* c.go(who, c.pick(spots), { near: 1.2, secs: 25, brave: true, run: c.chance(0.6) }); } catch (e) { if (!(e instanceof Fail)) throw e; while (c.r(who).caught) yield* c.idle(who); } }
      const end = c.s.tick + secs(c.rand(4, 25));
      while (c.s.tick < end) {
        const a = c.rand(0, 6.283), m = c.chance(0.15) ? 0 : c.rand(0.2, 1); c.out.push({ type: "move", who, dx: Math.sin(a) * m, dz: Math.cos(a) * m, sprint: c.chance(0.5) });
        const n = Math.round(c.rand(3, 90));
        for (let i = 0; i < n; i++) { if (c.chance(0.05)) c.out.push({ type: c.pick(["jump", "jump", "grab", "grab", "chitter", "mischief", "mischief", "mischief", "stack", "throw"] as const), who }); yield* c.idle(who); }
      }
    }
  }
  yield* c.both(one(0), one(1));
}

/** Follows no list: potters about the first area pressing Mischief whenever it says something it hasn't just done, picks up what's lying
 *  about and uses it, and legs it when chased. For how lively a minute of messing about is, and whether it's safe to. */
function* messer(x: Ctx): Gen {
  const { c } = x, inArea = (p: P) => (Math.abs(p.x) <= 15 && p.z >= 8 && p.z <= 41) || Math.hypot(p.x, p.z - 5) <= 10.5 || (p.x >= 2 && p.x <= 24 && p.z >= -15 && p.z <= -6);
  function* one(who: Who): Gen {
    const spots = WAYPOINTS.filter((p) => !p.staff && inArea(p)); let last = "", goal: P = c.pick(spots), t0 = -1e9;
    for (;;) {
      const r = c.r(who);
      if (r.caught || c.hunter(who)) { yield* safely(c, c.recover(who)); goal = c.pick(spots); continue; }
      if (!inArea(r)) { yield* safely(c, c.go(who, c.pick(spots), { near: 1.5, secs: 60 })); yield* c.idle(who); continue; }
      if (dist(goal, r) < 1.5 || c.s.tick - t0 > secs(9)) { const near = spots.filter((p) => dist(p, r) < 14 && dist(p, r) > 3); goal = c.pick(near.length ? near : spots); t0 = c.s.tick; }
      // Along the walks, wandering off them a bit, and pressing what comes up.
      const word = c.mess(who);
      if (word && word !== last && !c.chance(0.25)) { last = word; yield* safely(c, c.wait(who, c.reaction() / 60)); yield* safely(c, c.press(who, "mischief")); yield* safely(c, c.wait(who, c.rand(0.3, 1.1))); continue; }
      if (!word && !r.holding && c.w.items.some((i) => !i.flying && ["drink", "ketchup", "cap", "acorn", "corndog", "icecream", "popcorn"].includes(i.kind) && dist(i, r) < 0.8)) { yield* safely(c, c.press(who, "grab")); yield* safely(c, c.wait(who, 0.4)); last = ""; continue; }
      const a = Math.atan2(goal.x - r.x, goal.z - r.z) + Math.sin(c.s.tick / 47 + who * 2) * 0.9; c.out.push({ type: "move", who, dx: Math.sin(a), dz: Math.cos(a) }); yield* c.idle(who);
    }
  }
  if (c.t.solo) yield* one(0); else yield* c.both(one(0), one(1));
}

const T = (o: Partial<Traits>): Traits => ({ react: 17, aim: 7, wobble: 0.06, care: 0, run: true, fumble: 0.02, solo: true, sight: 16, ...o });
export const BOTS: Record<string, { traits: Traits; play: (x: Ctx) => Gen; about: string }> = {
  careful: { traits: T({ react: 20, aim: 8, care: 1, run: false }), play: careful, about: "notepad order, steers round officers" },
  chaos: { traits: T({ react: 17, care: 0.2, fumble: 0.04 }), play: chaos, about: "side jobs in a random order, then the finale" },
  speedrunner: { traits: T({ react: 15, aim: 6, wobble: 0.03, care: 0.3, fumble: 0.01 }), play: speedrunner, about: "15 coins, coat, ticket, ride" },
  beginner: { traits: T({ react: 40, aim: 14, wobble: 0.3, fumble: 0.15, run: false, sight: 0 }), play: beginner, about: "must find each place first; slow and clumsy" },
  team: { traits: T({ solo: false, care: 0.6 }), play: team, about: "both raccoons at once, like two phones" },
  probe: { traits: T({ care: 0.5 }), play: probe, about: "one job only (--job)" },
  probeteam: { traits: T({ solo: false, care: 0.5 }), play: probe, about: "one job only (--job), two players" },
  messer: { traits: T({ react: 22, care: 0 }), play: messer, about: "no list: wanders the first area pressing whatever Mischief says" },
  messers: { traits: T({ solo: false, react: 22, care: 0 }), play: messer, about: "the same, two players" },
  fuzz: { traits: T({ solo: false, react: 15, wobble: 0 }), play: fuzz, about: "random input, for the invariants" },
};
export const PERSONALITIES = ["careful", "chaos", "speedrunner", "beginner", "team"];
export function makeBot(s: GameState, name: string, seed: number, minutes: number, job?: PrankId) {
  const b = BOTS[name]; if (!b) throw new Error(`no bot called ${name}`);
  const c = new Crew(s, { ...b.traits }, seed), attempts: Attempt[] = [];
  return { c, attempts, gen: b.play({ c, minutes, attempts, job }) };
}
