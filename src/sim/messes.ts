// The living park's messes (docs/LIVING-PARK-1.md): something goes wrong, it stays wrong, and somebody has to walk over
// and fix it (crew.ts). Built so far: litter, from tipping the food-court bins; ketchup, from stomping on the condiment
// table; the fountain overflowing, from a duck stuffed in its drain; popcorn, from the cart by the Midway; the balloon cart's balloons, in the Night Owl's rail; and rides whose power has been cut. Everything that isn't about one kind works from that table.
// No random numbers from the world in here: what's scattered where follows from the mess's id, on both phones.
import { type Carrier, type World, FOUNTAIN, alertGuard, anyGuardSees, dist, dropFood, looseInReach, pay, stackRole, standSpot } from "./world";
import { BIN, BINS, BIN_SPOTS, BALLOONS, CONDIMENTS, POPCART, RIDE_BOXES, type RideId, boxes } from "./level";
import { overlapsXZ, clamp, walkerClear } from "./geom";
import { OWL_MOVER, TANGLE, owlCar, owlSnack } from "./nightowl";
import { fcos, fsin, fsqrt } from "./fmath";
import type { Tunables } from "./tunables";

export type MessKind = "litter" | "ketchup" | "overflow" | "balloons" | "popcorn" | "power"; // power: a ride switched off at its box. Not a mess, but a job like one
export type Mess = {
  id: number; kind: MessKind;
  x: number; z: number; // its middle
  age: number; // ticks since it happened
  grew: number; // ticks it has been left to spread
  work: number; // ticks of work done on it
  known: boolean; // a worker has seen it, or somebody has told them
  by: number; // the worker who has taken it on, -1 if nobody
  dir?: number; len?: number; // a lane: which way it runs from where it started (radians, like facing) and how far, m
  box?: RideId; // power: which ride
  rained?: boolean; // balloons: the riders have dropped their snacks
  robbed?: boolean; // somebody has made off with the toolbox during this repair (once is all they get)
  foam?: number; // the overflow, with soap in it: ticks it has been foaming
  dare?: number[]; // ...and how long each raccoon has been hiding in it with an officer close by, ticks
  slipped?: string[]; // who has gone down in it already (slipKey): nobody does twice
};
/** rest: ticks before each kind can happen again. made: how many there have been (their ids). */
export type MessState = { list: Mess[]; rest: Partial<Record<MessKind, number>>; made: number };
export const createMesses = (): MessState => ({ list: [], rest: {}, made: 0 });

type Num = keyof Tunables;
type P = { x: number; z: number };
/** The crew, by their place in CREW (crew.ts). */
export const PAT = 0, MO = 1, GUS = 2, INES = 3;
export type MessSpec = {
  source: P | ((m: Mess) => P); // where it comes from (nobody works on it while this is roped off)
  who: number[]; // whose job it is: the first of these who's free takes it
  radius?: Num; // how far it reaches at its worst (a lane: its length)...
  inner?: Num; // ...starting from this far out
  fix: Num; // seconds of work
  from?: Num; grow?: Num; // starts at this share, and is at its worst after this many seconds (left out: at its worst at once)
  told?: Num; // told about it only after this long, however near they are (left out: seen within crew_notice_radius, told after mess_report_time)
  nearest?: boolean; // anybody's job as much as anybody else's: the nearest of them who's free
  starts?: Num; // nobody can do anything about it until this many seconds in
  quiet?: boolean; // brings no officer
  stays?: boolean; // never clears itself, needs no rest, and brings no officer
  wade?: boolean; // officers can only wade through
  slick?: (m: Mess, x: number, z: number, t: Tunables) => boolean; // is it slippery here? People go down in it, once each
  spot: (m: Mess, t: Tunables) => P; // where a worker stands to work on it just now
  hear?: "crash_hear_radius"; // it starts with a crash that carries: from how far an officer hears it (else guard_hear_radius)
  finish?: P; // ...and for the finishing touches, if it has any
};
const SWEEP: P[] = [{ x: -15.6, z: 14.4 }, { x: -16.7, z: 13.4 }, { x: -14.6, z: 13.5 }, { x: -16.4, z: 12.2 }, { x: -15.2, z: 12.6 }];
export const MESSES: Partial<Record<MessKind, MessSpec>> = {
  litter: {
    source: { x: -15.3, z: 13.2 }, who: [PAT, MO], radius: "litter_radius", fix: "litter_fix_time", from: "litter_start_share", grow: "litter_grow_time", wade: true, hear: "crash_hear_radius",
    spot: (m, t) => SWEEP[Math.floor(m.work / (t.crew_spot_time * t.ticksPerSecond)) % SWEEP.length], finish: { x: -14.95, z: 11.8 },
  },
  ketchup: {
    source: { x: CONDIMENTS.x, z: CONDIMENTS.z }, who: [MO, PAT], radius: "ketchup_length", fix: "ketchup_fix_time",
    slick: (m, x, z, t) => { const p = alongLane(m, x, z); return p.along > 0 && p.along < laneLeft(m, t) && Math.abs(p.side) < t.ketchup_width / 2; },
    // Mopped from the far end back to the table.
    spot: (m, t) => { for (let d = laneLeft(m, t); d > 0; d -= 0.25) for (const side of [0, 0.7, -0.7]) { const p = lanePoint(m, d, side); if (walkerClear(p.x, p.z, 0.3)) return p; } return standSpot(m.x, m.z); },
  },
  overflow: {
    source: () => ({ x: FOUNTAIN.x, z: FOUNTAIN.z }), who: [GUS, INES], radius: "overflow_radius", inner: "overflow_rim", fix: "overflow_fix_time", from: "overflow_start_share", grow: "overflow_spread_time",
    slick: (m, x, z, t) => { const d = dist(x, z, m.x, m.z); return d > t.overflow_rim && d < messReach(m, t); },
    // Round the north-east side of the rim, a few steps at a time.
    spot: (m, t) => { const a = 2.3 - 0.6 * [0, 1, 2, 1][Math.floor(m.work / (2 * t.crew_spot_time * t.ticksPerSecond)) % 4]; return { x: m.x + fsin(a) * (t.overflow_rim + 0.7), z: m.z + fcos(a) * (t.overflow_rim + 0.7) }; },
  },
  popcorn: {
    source: { x: POPCART.x, z: POPCART.z }, who: [MO, PAT], radius: "popcorn_radius", fix: "popcorn_fix_time", from: "popcorn_start_share", grow: "popcorn_spread_time", wade: true, hear: "crash_hear_radius",
    // Round the cart, the far side last.
    spot: (m, t) => { const k = Math.floor(m.work / (t.crew_spot_time * t.ticksPerSecond)), a = 2.6 + k * 0.8; for (const d of [2.6 - 0.12 * k, 1.8, 3]) { const x = m.x + fsin(a) * d, z = m.z + fcos(a) * d; if (walkerClear(x, z, 0.3)) return { x, z }; } return standSpot(m.x, m.z); },
  },
  balloons: {
    source: () => ({ x: TANGLE.x, z: TANGLE.z }), who: [INES, GUS], fix: "balloon_fix_time", starts: "balloon_drift_time", quiet: true,
    // On the ground under the rail, with a long pole: first one side of the tangle, then the other.
    spot: (m, t) => { const k = Math.floor(m.work / (2 * t.crew_spot_time * t.ticksPerSecond)) % 2; for (const d of [1.6, 2, 2.4, 1.2, 2.8]) for (const turn of [0, 0.4, -0.4, 0.8, -0.8]) { const a = 2.7 + k * 0.7 + turn, x = TANGLE.x + fsin(a) * d, z = TANGLE.z + fcos(a) * d; if (walkerClear(x, z, 0.35)) return { x, z }; } return standSpot(TANGLE.x, TANGLE.z); },
  },
  power: {
    source: (m) => RIDE_BOXES[m.box!], who: [GUS, INES], nearest: true, fix: "ride_box_fix_time", told: "ride_box_report_time", stays: true,
    spot: (m) => ({ x: RIDE_BOXES[m.box!].x, z: RIDE_BOXES[m.box!].z - 0.2 }),
  },
};

/** Where a mess comes from. */
export const sourceOf = (m: Mess): P => { const { source } = MESSES[m.kind]!; return typeof source === "function" ? source(m) : source; };
export const messOf = (w: World, kind: MessKind) => w.messes.list.find((m) => m.kind === kind);
/** The share of the work that's done. */
const doneShare = (m: Mess, t: Tunables) => m.work / ((t[MESSES[m.kind]!.fix] as number) * t.ticksPerSecond);
/** Nearly done: time for the finishing touches (for litter: standing the bins back up). */
export const finishing = (m: Mess, t: Tunables) => !!MESSES[m.kind]!.finish && doneShare(m, t) >= t.mess_finish_share;
const CLEAR_SECS = 5; // a mess nobody got to fades away over its last few seconds
/** How bad a mess is right now, 0 to 1: it spreads while it's left alone and shrinks as somebody works on it. */
export function messAmount(m: Mess, t: Tunables): number {
  const sp = MESSES[m.kind]!, tps = t.ticksPerSecond, from = sp.from ? t[sp.from] : 1;
  const grown = sp.grow ? from + (1 - from) * Math.min(1, m.grew / (t[sp.grow] * tps)) : 1;
  return grown * clamp(1 - doneShare(m, t) / (sp.finish ? t.mess_finish_share : 1), 0, 1) * (sp.stays ? 1 : clamp((t.mess_max_time * tps - m.age) / (CLEAR_SECS * tps), 0, 1));
}
/** How far it reaches right now. (Its area goes with its amount.) */
export const messReach = (m: Mess, t: Tunables) => { const { radius, inner } = MESSES[m.kind]!, r0 = inner ? t[inner] : 0; return radius ? r0 + (t[radius] - r0) * fsqrt(messAmount(m, t)) : 0; };

/** What share of its usual speed an officer manages at (x, z). */
export function wadeShare(w: World, x: number, z: number, t: Tunables): number {
  for (const m of w.messes.list) if (MESSES[m.kind]!.wade && dist(x, z, m.x, m.z) < messReach(m, t)) return t.wade_speed_share;
  return 1;
}

/** Start a mess, unless there's one of its kind already or it's too soon after the last. One officer in earshot comes to look, once.
 *  A lane says which way it runs and how far. */
export function startMess(w: World, kind: MessKind, t: Tunables, lane?: { dir: number; len: number }): boolean {
  if (!canStart(w, kind)) return false;
  const m: Mess = { id: ++w.messes.made, kind, x: 0, z: 0, age: 0, grew: 0, work: 0, known: false, by: -1, ...lane };
  Object.assign(m, { x: sourceOf(m).x, z: sourceOf(m).z });
  if (lane) { m.x += (fsin(lane.dir) * lane.len) / 2; m.z += (fcos(lane.dir) * lane.len) / 2; } // (its middle)
  if (MESSES[kind]!.slick) m.slipped = [];
  w.messes.list.push(m);
  const { hear, quiet } = MESSES[kind]!;
  if (!quiet) alertGuard(w, m.x, m.z, t, hear && t[hear]);
  return true;
}
export const canStart = (w: World, kind: MessKind) => !!MESSES[kind] && !messOf(w, kind) && !((w.messes.rest[kind] ?? 0) > 0);

/** Each tick, on the host (or alone): messes spread, get reported, get finished, and clear themselves in the end. */
export function stepMesses(w: World, tick: number, t: Tunables) {
  const tps = t.ticksPerSecond, ms = w.messes, power = w.att.ridePower;
  for (const k of Object.keys(ms.rest) as MessKind[]) if (ms.rest[k]! > 0) ms.rest[k]!--;
  // A ride that's off is a job for a mechanic, until it's on again, whoever does it.
  for (const box of Object.keys(RIDE_BOXES) as RideId[]) if (!power[box] && !ms.list.some((m) => m.box === box)) ms.list.push({ id: ++ms.made, kind: "power", box, x: RIDE_BOXES[box].x, z: RIDE_BOXES[box].z, age: 0, grew: 0, work: 0, known: false, by: -1 });
  for (const m of ms.list) {
    const sp = MESSES[m.kind]!;
    m.age++;
    if (m.work === 0 && sp.grow && m.grew < t[sp.grow] * tps) m.grew++;
    if (m.age >= t[sp.told ?? "mess_report_time"] * tps) m.known = true;
  }
  ms.list = ms.list.filter((m) => {
    const { stays } = MESSES[m.kind]!, done = doneShare(m, t) >= 1;
    if (m.box && power[m.box]) return false; // (a raccoon got there first)
    if (!done && (stays || m.age < t.mess_max_time * tps)) return true;
    if (m.box) { power[m.box] = true; w.ev.repowered++; if (w.note.until <= tick) w.note = { text: `Somebody's switched the ${RIDE_BOXES[m.box].name} back on.`, until: tick + Math.round(2.5 * tps) }; }
    else ms.rest[m.kind] = Math.round(t.mess_rest_time * tps);
    if (m.kind === "balloons" && w.note.until <= tick) w.note = { text: "The last balloon's out of the rail. The Night Owl can run again.", until: tick + Math.round(2.5 * tps) };
    if (m.kind === "overflow") { w.ev.unplugs++; if (w.note.until <= tick) w.note = { text: "POP! Out comes the duck, and the water drains away.", until: tick + Math.round(2.5 * tps) }; }
    return false;
  });
}

// ---------- slipping ----------
/** Who somebody is, for a mess's list of people who have gone down in it. */
export const slipKey = (who: "officer" | "pembrook" | "guest", id = 0) => `${who[0]}${id}`;
/** The slick mess underfoot at (x, z), if any. */
export const slickAt = (w: World, x: number, z: number, t: Tunables) => w.messes.list.find((m) => MESSES[m.kind]!.slick?.(m, x, z, t));
/** Does this one slip here now? They must be in a slick mess they haven't been down in yet. Of the guests only some ever do:
 *  the same ones on every phone, others in the next mess. */
export function slipsIn(w: World, x: number, z: number, key: string, t: Tunables, guest?: number): Mess | undefined {
  const m = slickAt(w, x, z, t);
  if (!m || m.slipped!.includes(key)) return undefined;
  if (guest !== undefined && (Math.imul(guest + m.id * 7919, 2654435761) >>> 0) / 4294967296 >= t.slick_guest_share) return undefined;
  return m;
}
/** Has this officer been down in the mess underfoot already? Then it's tiptoes. */
export const tiptoeing = (w: World, g: { id: number; x: number; z: number }, t: Tunables) => !!slickAt(w, g.x, g.z, t)?.slipped!.includes(slipKey("officer", g.id));
/** What share of their usual speed an officer manages where they are. */
export const paceShare = (w: World, g: { id: number; x: number; z: number }, t: Tunables) => (w.messes.list.length ? Math.min(wadeShare(w, g.x, g.z, t), tiptoeing(w, g, t) ? t.tiptoe_speed_share : 1) : 1);

// ---------- ketchup: the condiment table ----------
const LANE_START = 0.45; // m from the middle of the table to where the lane begins
/** A point d metres along a lane, and that far to its side. */
export const lanePoint = (m: Mess, d: number, side = 0): P => {
  const source = sourceOf(m), s = fsin(m.dir ?? 0), c = fcos(m.dir ?? 0);
  return { x: source.x + s * (LANE_START + d) + c * side, z: source.z + c * (LANE_START + d) - s * side };
};
function alongLane(m: Mess, x: number, z: number) {
  const source = sourceOf(m), dx = x - source.x, dz = z - source.z, s = fsin(m.dir ?? 0), c = fcos(m.dir ?? 0);
  return { along: dx * s + dz * c - LANE_START, side: dx * c - dz * s };
}
/** How much of a lane is left, m. */
export const laneLeft = (m: Mess, t: Tunables) => (m.len ?? 0) * messAmount(m, t);
/** How far ketchup flies from the table that way: over low things (a bench), but not through the snack stand or into the lake. */
export function squirtReach(dir: number, t: Tunables): number {
  const probe = { kind: "ketchup", dir } as Mess;
  for (let d = 0.2; d <= t.ketchup_length; d += 0.2) { const p = lanePoint(probe, d); if (boxes.some((b) => (b.kind === "water" || (b.y1 > 1 && b.y0 < 0.5 && b.w > 1)) && overlapsXZ(p.x, p.z, 0.1, b))) return Math.max(0, d - 0.2); }
  return t.ketchup_length;
}
/** The way the ketchup goes for a raccoon facing `facing`: that way, or if the snack stand's in the way, the nearest way that's open. */
export function squirtWay(facing: number, t: Tunables): { dir: number; len: number } {
  for (let k = 0; k <= 12; k++) for (const sd of k ? [1, -1] : [1]) { const dir = facing + (sd * k * Math.PI) / 12, len = squirtReach(dir, t); if (len >= t.ketchup_length / 2) return { dir, len }; }
  return { dir: facing, len: squirtReach(facing, t) };
}
/** Falling onto the condiment table, and fast enough by the time it lands to squirt it? */
export function stompComing(r: { x: number; y: number; z: number; vy: number }, t: Tunables): boolean {
  const { x, z, w, d, h } = CONDIMENTS;
  return r.y > h && Math.abs(r.x - x) < w / 2 && Math.abs(r.z - z) < d / 2 && r.vy * r.vy + 2 * t.gravity * t.fall_gravity_multiplier * (r.y - h) > t.ketchup_stomp_speed ** 2;
}
/** A raccoon has just come down on the condiment table. Hard enough, and it squirts the way the raccoon is facing. */
export function stompBottles(w: World, r: { facing: number; landV: number }, tick: number, t: Tunables) {
  const note = (text: string, secs: number) => { w.note = { text, until: tick + Math.round(secs * t.ticksPerSecond) }; };
  if (messOf(w, "ketchup")) return;
  if (r.landV > -t.ketchup_stomp_speed) { if (r.landV < -t.ketchup_stomp_speed / 2) note("Squeak. The bottles hold. Come down on them from higher up.", 2.2); return; }
  if (!startMess(w, "ketchup", t, squirtWay(r.facing, t))) { note("Pffft. Empty. Somebody's gone for a refill.", 2.2); return; }
  w.ev.squirts++;
  note("SPLURT! Ketchup, all over the path.", 2.5);
}

// ---------- the fountain: a duck in the drain ----------
const PLAIN = 6; // ducks on the pond, not counting the golden one
/** How many ducks are away from the pond: in a mouth, lying about, or down the fountain's drain. */
const ducksOut = (w: World, raccoons: { holding: unknown }[]) => w.items.filter((i) => i.kind === "duck").length + raccoons.filter((r) => r.holding === "duck").length + (messOf(w, "overflow") ? 1 : 0);
/** Ducks that are no longer anywhere else are back on the pond. (away: which are missing, golden one never.) */
export function stepDucks(w: World, raccoons: { holding: unknown }[]) {
  const { away } = w.att; if (!away.length) return;
  for (let n = away.length - ducksOut(w, raccoons); n > 0; n--) away.shift();
}
/** Take the nearest plain duck. False if they've all gone. */
export function takeDuck(w: World, r: Carrier, i: number): boolean {
  if (i < 1 || i > PLAIN || r.holding || w.att.away.includes(i)) return false;
  w.att.away.push(i); r.holding = "duck"; w.ev.snags++;
  return true;
}
/** Is this raccoon where it could stuff its duck in the fountain's drain, and would it do anything? */
export const canPlug = (w: World, r: Carrier, t: Tunables) => r.holding === "duck" && !r.caught && !r.sewer && !stackRole(w, r.id) && r.y < 1 && dist(r.x, r.z, FOUNTAIN.x, FOUNTAIN.z) < t.overflow_rim + t.duck_reach && canStart(w, "overflow");
export function plugFountain(w: World, r: Carrier, tick: number, t: Tunables): boolean {
  if (!canPlug(w, r, t) || !startMess(w, "overflow", t)) return false;
  r.holding = null; w.ev.plugs++;
  let text = "Squeak… glug. The fountain's filling up, and up, and OVER.";
  // A few of the wishing coins wash out, once a round. (The ones in the top basin stay where they are.)
  if (!w.att.washed) {
    w.att.washed = true; text = "Squeak… glug. The fountain's going over, and coins with it!";
    for (let k = 0; k < t.fountain_wash_coins; k++) {
      const a = 0.5 + (k / t.fountain_wash_coins) * 6.2832; let p = { x: FOUNTAIN.x, z: FOUNTAIN.z };
      for (let turn = 0; turn < 12; turn++) { const d = t.overflow_rim + 1.1 + (k % 2) * 1.1; p = { x: FOUNTAIN.x + fsin(a + turn * 0.12) * d, z: FOUNTAIN.z + fcos(a + turn * 0.12) * d }; if (walkerClear(p.x, p.z, 0.3)) break; }
      dropFood(w, "coin", p.x, 0, p.z, 0, 0, 0, false);
    }
  }
  w.note = { text, until: tick + Math.round(3 * t.ticksPerSecond) };
  return true;
}

// ---------- the balloon cart ----------
/** The knot that holds the whole bunch, over the middle of the balloon cart. */
export const KNOT = { x: BALLOONS.x, y: 2.0, z: BALLOONS.z };
/** Could this raccoon get its paws on the knot from here? The top of a stack can, or one in mid-jump off the cart. */
export const canUntie = (w: World, r: Carrier, t: Tunables) => { const role = stackRole(w, r.id); return role !== "bottom" && !r.caught && !r.sewer && !r.ride && dist(r.x, r.z, KNOT.x, KNOT.z) < t.balloon_reach && r.y + 0.6 + (role === "top" ? t.stack_reach_bonus : 0) >= KNOT.y && r.y < 4 && canStart(w, "balloons"); };
export function untie(w: World, r: Carrier, tick: number, t: Tunables): boolean {
  if (!canUntie(w, r, t) || !startMess(w, "balloons", t)) return false;
  w.ev.balloons++;
  w.note = { text: "Whoops. Up, up and away… straight for the Night Owl's rail.", until: tick + Math.round(3 * t.ticksPerSecond) };
  return true;
}
/** Are there balloons in the Night Owl's rail? Then its train stops there. */
export const tangled = (w: World, t: Tunables) => { const m = messOf(w, "balloons"); return !!m && m.age >= t.balloon_drift_time * t.ticksPerSecond; };
/** ...and has it? */
export const owlStuck = (w: World, t: Tunables) => tangled(w, t) && w.movers[OWL_MOVER].s === TANGLE.snag;
/** Who "threw" what the riders drop: nobody whose job it could count for. */
export const RIDERS = -1;
/** Each tick, on the host: the train stops with a jerk, and the riders' snacks land on the food-court bins. */
export function stepBalloons(w: World, tick: number, t: Tunables) {
  const m = messOf(w, "balloons"); if (!m) return;
  const note = (text: string, secs: number) => { w.note = { text, until: tick + Math.round(secs * t.ticksPerSecond) }; };
  if (m.age === Math.round(t.balloon_drift_time * t.ticksPerSecond)) note("The balloons are all tangled up in the Night Owl's rail!", 2.5);
  if (m.rained || !owlStuck(w, t)) return;
  m.rained = true; let n = 0;
  w.owl.snacks.forEach((has, k) => {
    if (!has) return;
    const c = owlCar(w.movers, k), y = c.y + 0.4, secs = fsqrt((2 * y) / t.item_gravity), to = { x: BINS.x + (k - 1) * 0.6, z: BINS.z + 0.3 * (k % 2) };
    w.owl.snacks[k] = false; n++; dropFood(w, owlSnack(k), c.x, y, c.z, (to.x - c.x) / secs, 0, (to.z - c.z) / secs, true);
    w.items[w.items.length - 1].by = RIDERS;
  });
  w.ev.snagged++;
  note(n ? "The Night Owl stops dead over the food court, and the riders' snacks go flying!" : "The Night Owl stops dead over the food court.", 3);
}

// ---------- everyone's busy ----------
/** Does this one have a job in hand: on the way to it, at it, or after whoever took the toolbox? */
export const isBusy = (c: { job: number }) => c.job >= 0;
/** Each tick, on the host: all of them at once, for the first time. */
export function stepBusy(w: World, tick: number, t: Tunables) {
  if (w.pranks.busy < 0 && w.crew.length > INES && w.crew.every(isBusy)) { pay(w, "busy", tick, t.busy_job_coins, Math.max(0, w.payBy)); w.note = { text: "Pat, Mo, Gus AND Ines, all run off their feet. That's the whole crew.", until: tick + Math.round(3.5 * t.ticksPerSecond) }; }
}

// ---------- the popcorn cart ----------
/** The popcorn cart: which raccoon has its weight on the lid, which has the dial on MAX (-1: nobody), and for how many ticks both. */
export type Popper = { lid: number; heat: number; t: number; pull: number[] }; // pull: for how long each raccoon has been pushing the stick to get away, ticks
export const createPopper = (): Popper => ({ lid: -1, heat: -1, t: 0, pull: [0, 0] });
/** Holding on to the cart? Then the stick doesn't move it until it's been pushed for popcorn_grip_time (a thumb is slow to let go). */
export const clinging = (w: World, id: number) => w.popper.lid === id || w.popper.heat === id;
export const LID = { x: POPCART.x - 0.35, z: POPCART.z }, DIAL = { x: POPCART.x + 0.85, z: POPCART.z };
/** Which end of the cart this raccoon could work from here (or keep working), if either. */
function cartEnd(w: World, r: Carrier, t: Tunables): "lid" | "heat" | null {
  if (r.caught || r.sewer || r.ride || r.stun > 0 || r.y > 1.8 || stackRole(w, r.id)) return null;
  return dist(r.x, r.z, DIAL.x, DIAL.z) < t.popcorn_cart_reach * 0.9 ? "heat" : dist(r.x, r.z, LID.x, LID.z) < t.popcorn_cart_reach ? "lid" : null;
}
/** Still at the end it's working? (All of its reach counts for that, wherever the other end's begins.) */
const holding = (w: World, r: Carrier | undefined, end: "lid" | "heat", t: Tunables) => !!r && !!cartEnd(w, r, t) && (end === "lid" ? dist(r.x, r.z, LID.x, LID.z) < t.popcorn_cart_reach : dist(r.x, r.z, DIAL.x, DIAL.z) < t.popcorn_cart_reach * 0.9);
/** What Grab does at the cart from here. (With popcorn everywhere it's empty, and with free paws anything loose comes first.) */
export function cartLabel(w: World, r: Carrier, t: Tunables): string | null {
  const p = w.popper, mine = r.id >= 0 && clinging(w, r.id), end = mine ? (p.lid === r.id ? "lid" : "heat") : cartEnd(w, r, t); if (!end || !canStart(w, "popcorn")) return null; // (id -1: nobody, asking on the crew's behalf)
  if (mine) return end === "lid" ? "Let go" : "Turn down";
  return p[end] >= 0 || looseInReach(w, r, t) ? null : end === "lid" ? "Hold lid" : "Heat: MAX";
}
export function workCart(w: World, r: Carrier, tick: number, t: Tunables): boolean {
  if (!cartLabel(w, r, t)) return false;
  const p = w.popper, end = p.lid === r.id ? "lid" : p.heat === r.id ? "heat" : cartEnd(w, r, t)!, say = (text: string, secs = 2.6) => { w.note = { text, until: tick + Math.round(secs * t.ticksPerSecond) }; };
  if (p[end] === r.id) { p[end] = -1; say(end === "lid" ? "You let go of the lid. Pfffff. Steam, and that's all." : "Back down to a simmer."); return true; }
  if (end === "heat" && !w.att.lights) { say("The dial's on MAX and nothing's happening. The park lights breaker is off: no lights, no popcorn."); return true; }
  p[end] = r.id; p.pull[r.id] = 0; w.ev.levers++; // (a fresh grip, however long the last one was pulled at)
  if (p.lid >= 0 && p.heat >= 0) say("Lid down, heat on MAX. It's rumbling. Nobody let go…", 3);
  else if (end === "lid") say("Paws on the lid. Now somebody has to turn the heat up, round the other end.", 3);
  else say("Heat on MAX! Pop. Pop pop. The steam's getting out: somebody has to hold that lid down.", 3);
  return true;
}
/** Each tick, on the host: hold on (staying put) long enough, both at once, and it blows. */
export function stepPopper(w: World, raccoons: Carrier[], tick: number, t: Tunables) {
  const p = w.popper; if (p.lid < 0 && p.heat < 0) return;
  raccoons.forEach((r) => { p.pull[r.id] = clinging(w, r.id) && Math.abs(r.dx) + Math.abs(r.dz) > 0.3 ? p.pull[r.id] + 1 : 0; });
  for (const end of ["lid", "heat"] as const) { const r = raccoons[p[end]]; if (p[end] >= 0 && (!holding(w, r, end, t) || p.pull[r.id] > t.popcorn_grip_time * t.ticksPerSecond || (end === "heat" && !w.att.lights))) p[end] = -1; }
  if (p.lid < 0 || p.heat < 0) { p.t = 0; return; }
  if (++p.t < t.popcorn_hold_time * t.ticksPerSecond) return;
  const by = p.lid; w.popper = createPopper();
  if (!startMess(w, "popcorn", t)) return;
  w.ev.avalanches++; pay(w, "popcorn", tick, t.popcorn_job_coins, by);
  w.note = { text: "KA-BOOOM! It's raining popcorn!", until: tick + Math.round(3 * t.ticksPerSecond) };
  // A few bags' worth lands in one piece: popcorn like any other, and the guests come running for it.
  for (let k = 0; k < t.popcorn_portions; k++) {
    const a = 0.6 + (k / t.popcorn_portions) * 6.2832; let q: P = standSpot(POPCART.x, POPCART.z);
    for (let turn = 0; turn < 12; turn++) { const d = 2 + (k % 2) * 1.2, x = POPCART.x + fsin(a + turn * 0.12) * d, z = POPCART.z + fcos(a + turn * 0.12) * d; if (walkerClear(x, z, 0.3)) { q = { x, z }; break; } }
    dropFood(w, "popcorn", q.x, 0, q.z, 0, 0, 0, false);
  }
}

// ---------- soap and foam ----------
/** Whose cart could this raccoon take the soap off from here? Only one that's standing on its own. */
export const soapInReach = (w: World, r: Carrier, t: Tunables) => (r.holding || r.caught || r.sewer || r.y > 1 || stackRole(w, r.id) ? undefined : w.crew.find((c) => c.cart && c.soap && dist(c.cart.x, c.cart.z, r.x, r.z) < t.soap_reach));
export function takeSoap(w: World, r: Carrier, tick: number, t: Tunables): boolean {
  const c = soapInReach(w, r, t); if (!c) return false;
  c.soap = false; r.holding = "soap"; w.ev.soaps++;
  w.note = { text: "Got the soap! Slippery little thing.", until: tick + Math.round(2.5 * t.ticksPerSecond) };
  return true;
}
/** Water to drop soap in at (x, z): the overflow, if it isn't foaming yet. */
const suds = (w: World, x: number, y: number, z: number, t: Tunables) => { const m = messOf(w, "overflow"); return m && m.foam === undefined && y < 1 && dist(x, z, m.x, m.z) < messReach(m, t) ? m : undefined; };
export const canLather = (w: World, r: Carrier, t: Tunables) => r.holding === "soap" && !r.caught && !r.sewer && !stackRole(w, r.id) && !!suds(w, r.x, r.y, r.z, t);
/** Soap has gone in the water at (x, z), if there's water there: foam. */
export function lather(w: World, x: number, y: number, z: number, tick: number, t: Tunables): boolean {
  const m = suds(w, x, y, z, t); if (!m) return false;
  m.foam = 0; m.dare = [0, 0]; w.ev.foams++;
  w.note = { text: "Fssshhh! Foam. Foam EVERYWHERE. You could lose a raccoon in there.", until: tick + Math.round(3 * t.ticksPerSecond) };
  return true;
}
/** How far out the foam reaches: it spreads over the water, and shrinks and goes with it. */
export const foamReach = (m: Mess, t: Tunables) => t.overflow_rim + (m.foam === undefined ? 0 : (messReach(m, t) - t.overflow_rim) * Math.min(1, m.foam / (t.foam_rise_time * t.ticksPerSecond)));
/** Down in the foam? (It hides a raccoon exactly as a bush does: attractions.ts hiddenFrom.) */
export function inFoam(w: World, r: { x: number; y: number; z: number }, t: Tunables): boolean {
  if (r.y >= 0.2) return false;
  const m = messOf(w, "overflow"); if (!m || m.foam === undefined) return false;
  const d = dist(r.x, r.z, m.x, m.z); return d > t.overflow_rim && d < foamReach(m, t);
}
/** Each tick, on the host: the foam spreads, the carts get their soap back, and Foam party is for whoever hides under an officer's nose. */
export function stepFoam(w: World, raccoons: Carrier[], tick: number, t: Tunables) {
  if (w.crew.some((c) => !c.soap && !c.cart) && !raccoons.some((r) => r.holding === "soap") && !w.items.some((i) => i.kind === "soap")) for (const c of w.crew) if (!c.cart) c.soap = true;
  const m = messOf(w, "overflow"); if (!m || m.foam === undefined) return;
  m.foam++;
  if (w.pranks.foam >= 0) return;
  const dare = (m.dare ??= [0, 0]);
  for (const r of raccoons) {
    const near = (d: number) => w.guards.some((g) => g.mode !== "slip" && g.mode !== "dunk" && g.mode !== "gaze" && dist(g.x, g.z, r.x, r.z) <= d);
    const daring = !r.caught && !r.sewer && !r.ride && r.holding !== "coat" && !stackRole(w, r.id) && inFoam(w, r, t) && near(t.foam_dare_range) && !near(t.bush_spot_distance) && !anyGuardSees(w, r, t);
    dare[r.id] = daring ? dare[r.id] + 1 : 0;
    if (dare[r.id] >= t.foam_dare_time * t.ticksPerSecond) { pay(w, "foam", tick, t.foam_job_coins, r.id); return; }
  }
}

// ---------- litter: the food-court bins ----------
/** How many of the three bins are standing (left to right). They come back up one by one as Pat finishes. */
export function binsUp(w: World, t: Tunables): number {
  const m = messOf(w, "litter");
  if (!m) return BIN_SPOTS.length;
  const f = t.mess_finish_share;
  return clamp(Math.floor(((doneShare(m, t) - f) / (1 - f)) * (BIN_SPOTS.length + 0.5)), 0, BIN_SPOTS.length);
}
/** Snacks' worth of food the tipped bins are to the rats. */
export const litterFood = (w: World, t: Tunables) => (binsUp(w, t) < BIN_SPOTS.length ? t.litter_rat_food : 0);
/** Could this raccoon tip the bins from here? (Paws free, on its own, and nothing nearer to hand: a snack on the ground or in a
 *  guest's hand comes first, so building the rats' pile and tidying it away again work as ever.) */
export const canTip = (w: World, r: Carrier, t: Tunables) => !r.holding && !r.caught && !r.sewer && r.y < 1 && !stackRole(w, r.id) && canStart(w, "litter")
  && BIN_SPOTS.some((b) => dist(r.x, r.z, b.x, b.z) < t.bin_tip_reach) && !looseInReach(w, r, t);
export function tipBins(w: World, r: Carrier, tick: number, t: Tunables): boolean {
  if (!canTip(w, r, t) || !startMess(w, "litter", t)) return false;
  w.ev.tips++;
  w.note = { text: "CRASH! Over they go, and there are wrappers everywhere.", until: tick + Math.round(2.5 * t.ticksPerSecond) };
  return true;
}
/** The bins' heights: lower while they're lying down. */
export const binTop = (w: World, i: number, t: Tunables) => (i < binsUp(w, t) ? BIN.h : BIN.fallen);

/** Where the wrappers (or the clumps of popcorn) lie, the first to land in the middle and the last at the rim. Both phones work this out by themselves. */
export const litterSpots = (m: { id: number; x: number; z: number }, t: Tunables) => scatter(m, t.litter_max_pieces, t.litter_radius);
export function scatter(m: { id: number; x: number; z: number }, n: number, radius: number): { x: number; z: number; turn: number }[] {
  const out: { x: number; z: number; turn: number }[] = [];
  let h = (m.id * 2654435761) >>> 0;
  const next = () => { h = (Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0; return h / 4294967296; };
  for (let i = 0, tries = 0; i < n && tries < n * 12; tries++) {
    const d = radius * fsqrt((i + 0.2 + next() * 0.8) / n), a = i * 2.4 + next() * 0.9 + (tries - i) * 1.1, x = m.x + fsin(a) * d, z = m.z + fcos(a) * d;
    if (boxes.some((b) => b.y0 < 0.3 && b.y1 > 0.05 && overlapsXZ(x, z, 0.15, b))) continue; // not inside anything
    out.push({ x, z, turn: next() * 6.283 }); i++;
  }
  return out;
}
export const litterPieces = (m: Mess, t: Tunables, n = t.litter_max_pieces) => Math.ceil(messAmount(m, t) * n - 1e-9);
