// The living park's messes (docs/LIVING-PARK-1.md): something goes wrong, it stays wrong, and somebody has to walk over
// and fix it (crew.ts). Built so far: litter, from tipping the food-court bins. The other kinds get an entry in MESSES
// when they're built; everything that isn't about one kind works from that table.
// No random numbers from the world in here: what's scattered where follows from the mess's id, on both phones.
import { type Carrier, type World, alertGuard, dist, looseInReach, stackRole } from "./world";
import { BIN, BIN_SPOTS, boxes } from "./level";
import { overlapsXZ, clamp } from "./geom";
import { fcos, fsin, fsqrt } from "./fmath";
import type { Tunables } from "./tunables";

export type MessKind = "litter" | "ketchup" | "overflow" | "balloons" | "popcorn";
export type Mess = {
  id: number; kind: MessKind;
  x: number; z: number; // its middle
  age: number; // ticks since it happened
  grew: number; // ticks it has been left to spread
  work: number; // ticks of work done on it
  known: boolean; // a worker has seen it, or somebody has told them
  by: number; // the worker who has taken it on, -1 if nobody
};
/** rest: ticks before each kind can happen again. made: how many there have been (their ids). */
export type MessState = { list: Mess[]; rest: Partial<Record<MessKind, number>>; made: number };
export const createMesses = (): MessState => ({ list: [], rest: {}, made: 0 });

type Num = keyof Tunables;
type P = { x: number; z: number };
export type MessSpec = {
  at: P; // where it happens
  radius: Num; // how far it reaches at its worst
  fix: Num; // seconds of work
  from?: Num; grow?: Num; // starts at this share, and is at its worst after this many seconds (left out: at its worst at once)
  wade?: boolean; // officers can only wade through
  spots: P[]; // where a worker stands to work on it, one after another
  finish?: P; // ...and for the last bit
};
export const MESSES: Partial<Record<MessKind, MessSpec>> = {
  litter: {
    at: { x: -15.3, z: 13.2 }, radius: "litter_radius", fix: "litter_fix_time", from: "litter_start_share", grow: "litter_grow_time", wade: true,
    spots: [{ x: -15.6, z: 14.4 }, { x: -16.7, z: 13.4 }, { x: -14.6, z: 13.5 }, { x: -16.4, z: 12.2 }, { x: -15.2, z: 12.6 }], finish: { x: -14.95, z: 11.8 },
  },
};

export const messOf = (w: World, kind: MessKind) => w.messes.list.find((m) => m.kind === kind);
/** The share of the work that's done. */
const doneShare = (m: Mess, t: Tunables) => m.work / ((t[MESSES[m.kind]!.fix] as number) * t.ticksPerSecond);
/** Nearly done: time for the finishing touches (for litter: standing the bins back up). */
export const finishing = (m: Mess, t: Tunables) => doneShare(m, t) >= t.mess_finish_share;
const CLEAR_SECS = 5; // a mess nobody got to fades away over its last few seconds
/** How bad a mess is right now, 0 to 1: it spreads while it's left alone and shrinks as somebody works on it. */
export function messAmount(m: Mess, t: Tunables): number {
  const sp = MESSES[m.kind]!, tps = t.ticksPerSecond, from = sp.from ? t[sp.from] : 1;
  const grown = sp.grow ? from + (1 - from) * Math.min(1, m.grew / (t[sp.grow] * tps)) : 1;
  return grown * clamp(1 - doneShare(m, t) / t.mess_finish_share, 0, 1) * clamp((t.mess_max_time * tps - m.age) / (CLEAR_SECS * tps), 0, 1);
}
/** How far it reaches right now. (Its area goes with its amount.) */
export const messReach = (m: Mess, t: Tunables) => t[MESSES[m.kind]!.radius] * fsqrt(messAmount(m, t));

/** What share of its usual speed an officer manages at (x, z). */
export function wadeShare(w: World, x: number, z: number, t: Tunables): number {
  for (const m of w.messes.list) if (MESSES[m.kind]!.wade && dist(x, z, m.x, m.z) < messReach(m, t)) return t.wade_speed_share;
  return 1;
}

/** Start a mess, unless there's one of its kind already or it's too soon after the last. One officer in earshot comes to look, once. */
export function startMess(w: World, kind: MessKind, t: Tunables): boolean {
  if (!canStart(w, kind)) return false;
  const { x, z } = MESSES[kind]!.at;
  w.messes.list.push({ id: ++w.messes.made, kind, x, z, age: 0, grew: 0, work: 0, known: false, by: -1 });
  alertGuard(w, x, z, t);
  return true;
}
export const canStart = (w: World, kind: MessKind) => !!MESSES[kind] && !messOf(w, kind) && !((w.messes.rest[kind] ?? 0) > 0);

/** Each tick, on the host (or alone): messes spread, get reported, get finished, and clear themselves in the end. */
export function stepMesses(w: World, t: Tunables) {
  const tps = t.ticksPerSecond, ms = w.messes;
  for (const k of Object.keys(ms.rest) as MessKind[]) if (ms.rest[k]! > 0) ms.rest[k]!--;
  for (const m of ms.list) {
    const sp = MESSES[m.kind]!;
    m.age++;
    if (m.work === 0 && sp.grow && m.grew < t[sp.grow] * tps) m.grew++;
    if (m.age >= t.mess_report_time * tps) m.known = true;
  }
  for (const m of ms.list) if (doneShare(m, t) >= 1 || m.age >= t.mess_max_time * tps) ms.rest[m.kind] = Math.round(t.mess_rest_time * tps);
  ms.list = ms.list.filter((m) => doneShare(m, t) < 1 && m.age < t.mess_max_time * tps);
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

/** Where the wrappers lie, the first to land in the middle and the last at the rim. Both phones work this out by themselves. */
export function litterSpots(m: { id: number; x: number; z: number }, t: Tunables): { x: number; z: number; turn: number }[] {
  const out: { x: number; z: number; turn: number }[] = [], n = t.litter_max_pieces;
  let h = (m.id * 2654435761) >>> 0;
  const next = () => { h = (Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0; return h / 4294967296; };
  for (let i = 0, tries = 0; i < n && tries < n * 12; tries++) {
    const d = t.litter_radius * fsqrt((i + 0.2 + next() * 0.8) / n), a = i * 2.4 + next() * 0.9 + (tries - i) * 1.1, x = m.x + fsin(a) * d, z = m.z + fcos(a) * d;
    if (boxes.some((b) => b.y0 < 0.3 && b.y1 > 0.05 && overlapsXZ(x, z, 0.15, b))) continue; // not inside anything
    out.push({ x, z, turn: next() * 6.283 }); i++;
  }
  return out;
}
export const litterPieces = (m: Mess, t: Tunables) => Math.ceil(messAmount(m, t) * t.litter_max_pieces - 1e-9);
