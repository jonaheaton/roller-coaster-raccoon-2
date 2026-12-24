// The game as the host sends it to the other phone, kept small:
// - only what changed since the last message goes out (delta.ts), with the whole thing now and then;
// - numbers are rounded: the world to the millimetre, the raccoons to a thousandth of that (their speeds are
//   in metres per tick, and collision compares heights closely);
// - the crowd is never sent: both phones work out every sleeping guest from its routine and the shared clock.
// Everything else in the world is sent, whatever it is: a new field in World needs nothing here.
import { type GameState, type Raccoon, createState } from "../sim/state";
import type { World } from "../sim/world";
import WEEK from "../sim/crowd-week.json";
import LAYOUT from "../sim/park-layout.json";
import { type Json, type Patch, clean, copy, diff, guess, patch } from "./delta";

const FULL_EVERY = 100; // messages between whole snapshots (5 s at 20 a second): a safety net, recovery doesn't wait for it
const ASK_EVERY = 10; // after a gap, ask again every this many unusable messages (half a second)

/** n counts the host's messages; k is the game tick. */
export type FullMsg = { t: "whole"; n: number; k: number; s: Json };
export type DeltaMsg = { t: "delta"; n: number; k: number; p?: Patch };
export type StateMsg = FullMsg | DeltaMsg;
export type Shared = { phase: GameState["phase"]; r: Raccoon[]; w: World };

export function packState(s: Pick<GameState, "phase" | "raccoons" | "w">): Json {
  // The only fields left out. (Each phone builds these from the clock; see stepCrowdWorld in sim/world.ts.)
  const { crowd: _c, crowdDay: _d, crowdHour: _h, ...w } = s.w;
  return { phase: s.phase, r: clean(s.raccoons, 1e6), w: clean(w, 1e3) };
}

/** The last two trees both phones have, and the next one as both would guess it. */
type Known = { tree: Json; k: number; before?: Json; k0: number };
const expected = (a: Known, k: number) => guess(a.before, a.tree, a.k - a.k0, k - a.k);

/** Host: turns the state into the next message. */
export function createSender() {
  let known: Known | null = null, n = 0;
  return {
    /** Make the next message a whole snapshot (someone joined, or missed one). */
    restart() { known = null; },
    next(s: GameState): StateMsg {
      const tree = packState(s), k = s.tick;
      n++;
      if (!known || n % FULL_EVERY === 0) { known = { tree, k, k0: k }; return { t: "whole", n, k, s: tree }; }
      const p = diff(expected(known, k), tree);
      known = { tree, k, before: known.tree, k0: known.k };
      return { t: "delta", n, k, p };
    },
  };
}

/** Guest: rebuilds the host's state from the messages. It keeps the host's values apart from the world it plays
 *  in, so whatever its own sim does to that world between snapshots is put right by the next one. */
export function createReceiver() {
  let known: Known | null = null, n = 0, unusable = 0;
  return {
    /** False when a message was missed and a whole snapshot has to be asked for. */
    take(m: StateMsg): boolean {
      if (m.t === "whole") { known = { tree: m.s, k: m.k, k0: m.k }; n = m.n; unusable = 0; return true; }
      if (known && m.n === n + 1) {
        try { known = { tree: patch(expected(known, m.k), m.p), k: m.k, before: known.tree, k0: known.k }; n = m.n; return true; } catch { /* doesn't fit: ask for a whole one */ }
      }
      known = null;
      return unusable++ % ASK_EVERY !== 0;
    },
    get tick() { return known?.k ?? -1; },
    /** The host's state as of the last message, as fresh objects, keeping this phone's own crowd. */
    state(mine: World): Shared | null {
      if (!known) return null;
      const s = copy(known.tree) as unknown as Shared;
      s.w.crowd = mine.crowd; s.w.crowdDay = mine.crowdDay; s.w.crowdHour = mine.crowdHour;
      return s;
    },
  };
}

/** Phones can only play together if they speak the same format, their worlds have the same fields, and they have the
 *  same tunables, map and planner guests (each phone works out the sleeping crowd by itself). All of that is worked
 *  out here, so changing it changes the version by itself, and a change to the docs or the look doesn't. A change to
 *  the sim's code alone doesn't either: raise FORMAT if older phones would really go wrong with it. */
const FORMAT = 2;
const DATA = [WEEK, LAYOUT];
const hashed = (h: number, text: string) => { for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193); return h; };
export function netVersion(s: GameState = createState(1), data: unknown[] = DATA): string {
  const paths = new Set<string>();
  const walk = (v: Json, at: string) => { paths.add(at); if (typeof v === "object" && v) for (const [k, x] of Object.entries(v)) walk(x, `${at}.${Array.isArray(v) ? "*" : k}`); };
  walk(packState(s), "");
  const h = hashed(hashed(0x811c9dc5, [...paths].sort().join()), JSON.stringify([s.t, ...data]));
  return `${FORMAT}.${(h >>> 0).toString(16)}`;
}
