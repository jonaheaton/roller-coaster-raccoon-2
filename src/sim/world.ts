// The park's people and things: guests, Officer Barb, food that flies, coins and pranks.
// Pure and deterministic like the rest of src/sim: its random numbers come from a seed
// kept inside the world itself, so the host can send the whole world to the guest phone.
import { fatan2, fcos, fsin, fsqrt } from "./fmath";
import type { Tunables } from "./tunables";
import { blocksWalker, clamp, lineOfSight, overlapsXZ, standingOn, supportAt, walkerClear } from "./geom";
import { boxes } from "./level";

// ---------- the walking network ----------
// Points in the open park, and which pairs a person can walk between in a straight line.
// tests/world.test.ts checks every edge is clear of obstacles.
export const WAYPOINTS: { x: number; z: number; spot?: "food" | "bench" | "queue" | "booth" | "look" }[] = [
  { x: -7, z: 9.6, spot: "look" }, // 0 just outside the dumpster yard
  { x: -12, z: 5.3, spot: "food" }, // 1 in front of the snack stand
  { x: -6, z: 2 }, // 2 plaza west
  { x: -7, z: 6.4, spot: "bench" }, // 3 by bench 1
  { x: 0, z: 6.2 }, // 4 plaza south
  { x: 8.2, z: 6.5, spot: "bench" }, // 5 by bench 2
  { x: 5.4, z: 2 }, // 6 plaza east
  { x: 10.5, z: 3.6, spot: "look" }, // 7 watching the carousel
  { x: 12, z: 6.6, spot: "booth" }, // 8 ticket booth
  { x: 0, z: -6 }, // 9 plaza north
  { x: 3, z: -7.6, spot: "queue" }, // 10 coaster queue
  { x: -6.4, z: -1.8 }, // 11 plaza north-west
  { x: 5.4, z: -6.2 }, // 12 north-east path
  { x: 11, z: -7.6, spot: "look" }, // 13 behind the carousel
  { x: 16.4, z: 2 }, // 14 far east
  { x: -8, z: 6.2 }, // 15 corner by the yard wall
  { x: 16.4, z: -7 }, // 16 far north-east
  { x: -8, z: -6 }, // 17 north-west, round the back of bench 3
  { x: 2, z: 10.6 }, // 18 the path to the front gate
  // Inside the dumpster yard: only Officer Barb uses these (guests stay out of the raccoons' yard).
  { x: -11.8, z: 13.6 }, // 19 yard, south of dumpster 2
  { x: -8.3, z: 13.4 }, // 20 yard, by the crates
  { x: -16, z: 13.4 }, // 21 yard, south-west corner
  { x: -14, z: 8.7 }, // 22 yard, behind the dumpsters
];
/** Waypoints guests never walk to. */
export const GUARD_ONLY = new Set([19, 20, 21, 22]);
export const EDGES: [number, number][] = [
  [0, 15], [15, 1], [15, 2], [15, 3], [2, 3], [2, 11], [3, 4], [4, 5], [5, 6], [6, 7], [7, 8], [5, 8],
  [6, 12], [12, 13], [13, 16], [16, 14], [14, 7], [14, 8], [12, 10], [10, 9], [9, 17], [17, 11], [9, 12], [4, 18], [0, 18], [19, 20], [20, 0], [21, 19], [22, 0],
];
const NEIGHBOURS: number[][] = WAYPOINTS.map((_, i) => EDGES.flatMap(([a, b]) => (a === i ? [b] : b === i ? [a] : [])));
const GUEST_NEIGHBOURS: number[][] = NEIGHBOURS.map((ns) => ns.filter((n) => !GUARD_ONLY.has(n)));

/** Officer Barb's beat, as waypoint indices in order (it loops). */
export const PATROL = [15, 1, 15, 3, 4, 5, 8, 7, 6, 12, 9, 17, 11, 2]; // 8: she pauses by the booth, right by the Lost & Found hook
/** Where a caught raccoon is put out: just inside the front gate on the south fence. */
export const GATE = { x: 2, z: 12.6 };

// ---------- state ----------

export type Food = "corndog" | "icecream" | "popcorn";
export const FOODS: Food[] = ["corndog", "icecream", "popcorn"];
/** Anything a raccoon can carry: food, Mr. Pembrook's hat, or the trench coat. */
export type Thing = Food | "hat" | "coat";
export const isFood = (k: Thing | null): k is Food => k === "corndog" || k === "icecream" || k === "popcorn";

/** Where things are in the park for pranks 2 to 6. */
export const FOUNTAIN = { x: 0, z: 0, reach: 1.9 }; // the top basin hangs over this circle
export const CAROUSEL = { x: 11, z: -2, platform: 3.5, y: 0.5, ring: 3.95 }; // ring: where a person can walk round it
export const COAT_HOOK = { x: 12.8, y: 0.9, z: 7.55 }; // on the ticket booth's back door (plaza side)
export const TICKET_WINDOW = { x: 12, z: 10.6 }; // the booth's front window (south side)
export const OPERATOR = { x: 5.9, z: -11.2 }; // at the coaster entrance
/** Mr. Pembrook's stroll round the plaza's east side and the carousel (waypoint indices, loops). */
export const OWNER_LOOP = [6, 7, 14, 16, 13, 12];

export type Guest = {
  id: number;
  x: number; z: number; facing: number;
  look: number; // which outfit and build (render only)
  from: number; to: number; // walking from waypoint to waypoint
  wait: number; // ticks left standing at a waypoint
  food: Food | null; bites: number; // food in hand, and ticks left before it's eaten
  startled: number; // ticks of the startle reaction left
  pointing: number; pointX: number; pointZ: number; // ticks left pointing, and at what
  calm: number; // ticks before this guest can be startled again
  lure: number; // id of the popcorn it's wandering over to, -1 if none
  lureT: number; // ticks left crowding round it
  rx: number; rz: number; // where it left its path, to go back to
  back: boolean; // walking back to its path
};

export type Item = {
  id: number; kind: Thing;
  x: number; y: number; z: number; vx: number; vy: number; vz: number;
  flying: boolean;
  age: number; // ticks since it was dropped or flung
};

/** Anyone who finds their way with navTo (Barb and Mr. Pembrook). */
export type Nav = {
  x: number; z: number; facing: number;
  ex: number; ez: number; esc: number;
  path: number[]; goalX: number; goalZ: number; navTick: number; direct: boolean;
};

export type OwnerMode = "stroll" | "pause" | "lured" | "shocked" | "follow" | "chasehat" | "sulk";
export type Owner = Nav & {
  mode: OwnerMode; leg: number; timer: number; hat: boolean;
  tx: number; tz: number; arrived: boolean;
  stuck: number; px: number; pz: number;
};

export type Stack = { bottom: number; top: number; coat: boolean; wobble: number; armed: boolean }; // armed: the top's stick has been let go since stacking (wobble counts only after)
export type Line = { text: string; until: number };

export type GuardMode = "patrol" | "pause" | "investigate" | "search" | "chase" | "carry" | "return" | "snack" | "slip";
export type Guard = {
  x: number; z: number; facing: number; look: number; // look: head turn relative to facing (render and vision)
  mode: GuardMode;
  wp: number; // index into PATROL
  timer: number; // ticks left in pause / search
  tx: number; tz: number; // where she is heading (investigate, return, chase)
  sus: [number, number]; // suspicion of each raccoon, 0..1
  ignore: [number, number]; // ticks she ignores a raccoon she gave up on (while it stays out of reach)
  grace: [number, number];
  stare: number; // ticks spent staring at a raccoon she can't get to
  ex: number; ez: number; esc: number; // a nearby spot to walk to first when she's boxed in (no waypoint in a straight line) // ticks after a raccoon is put out at the gate when she won't notice it again
  target: number; // raccoon being chased or carried, -1 if none
  snackId: number; // the corn dog she's going for (snack mode), -1 if none
  lost: number; // ticks the chase target has been out of sight or out of reach
  stuck: number; px: number; pz: number; // stuck detection
  path: number[]; // waypoints still to walk through to reach where she's going
  goalX: number; goalZ: number; // where the current path leads
  navTick: number; // ticks until she next re-checks her route
  direct: boolean; // can she walk straight to where she's going?
};

export type World = {
  rng: number; // seed state for this world's random numbers
  nextId: number;
  guests: Guest[];
  items: Item[];
  guard: Guard;
  coins: number;
  pranks: Record<PrankId, number>; // tick each prank was done, -1 if not yet
  payBy: number; // which raccoon last earned coins (for the coin burst), -1 if none
  lastPrank: PrankId | ""; // the prank that paid out last (for the toast)
  owner: Owner; // Mr. Pembrook
  stack: Stack | null; // the two raccoons stacked up (and wearing the coat?)
  ticket: boolean; // the disguised pair has bought a coaster ticket
  finale: number; // tick the coaster ride began, -1 if not yet
  say: { owner: Line; operator: Line; clerk: Line }; // speech bubbles
  // Counters the renderer diffs for sounds and effects.
  ev: {
    startles: number; flings: number; catches: number; snags: number; notices: number; caught: number; released: number; coinPops: number; heard: number;
    stacks: number; unstacks: number; topples: number; blown: number; hats: number; hatBack: number; lured: number; refused: number; buys: number; boards: number;
    slips: number; barbSnacks: number; sales: number;
  };
};
export type PrankId = "snack" | "wish" | "hat" | "lost" | "ticket" | "ride";
export const PRANK_IDS: PrankId[] = ["snack", "wish", "hat", "lost", "ticket", "ride"];

/** Extra raccoon fields the world uses (declared here, stored on the raccoon). */
export type Carrier = {
  x: number; y: number; z: number; facing: number; vx: number; vy: number; vz: number;
  grounded: boolean; climb: unknown; id: number;
  holding: Thing | null; caught: boolean; stun: number; lastChitterTick: number; chitters: number;
};

// ---------- deterministic random numbers kept in the world ----------

function rand(w: World): number {
  w.rng = (w.rng + 0x6d2b79f5) >>> 0;
  let t = w.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const pick = <T>(w: World, a: readonly T[]): T => a[Math.floor(rand(w) * a.length)];

// ---------- creation ----------

export function createWorld(seed: number, t: Tunables): World {
  const w: World = {
    rng: (seed * 2654435761) >>> 0, nextId: 1, guests: [], items: [], coins: 0,
    pranks: { snack: -1, wish: -1, hat: -1, lost: -1, ticket: -1, ride: -1 }, payBy: -1, lastPrank: "",
    stack: null, ticket: false, finale: -1,
    say: { owner: { text: "", until: 0 }, operator: { text: "", until: 0 }, clerk: { text: "", until: 0 } },
    owner: {
      x: WAYPOINTS[OWNER_LOOP[0]].x, z: WAYPOINTS[OWNER_LOOP[0]].z, facing: 0, mode: "stroll", leg: 1, timer: 0, hat: true,
      tx: 0, tz: 0, arrived: false, stuck: 0, px: 0, pz: 0, ex: 0, ez: 0, esc: 0, path: [], goalX: 0, goalZ: 0, navTick: 0, direct: true,
    },
    ev: {
      startles: 0, flings: 0, catches: 0, snags: 0, notices: 0, caught: 0, released: 0, coinPops: 0, heard: 0,
      stacks: 0, unstacks: 0, topples: 0, blown: 0, hats: 0, hatBack: 0, lured: 0, refused: 0, buys: 0, boards: 0,
      slips: 0, barbSnacks: 0, sales: 0,
    },
    guard: {
      // She starts across the plaza: near enough to hear your first chitter, far enough for a head start.
      x: WAYPOINTS[PATROL[4]].x, z: WAYPOINTS[PATROL[4]].z, facing: Math.PI / 2, look: 0, mode: "patrol", wp: 5, timer: 0, tx: 0, tz: 0,
      sus: [0, 0], ignore: [0, 0], grace: [0, 0], stare: 0, ex: 0, ez: 0, esc: 0, target: -1, snackId: -1, lost: 0, stuck: 0, px: 0, pz: 0,
      path: [], goalX: 0, goalZ: 0, navTick: 0, direct: true,
    },
  };
  // Guest 0 is the first-30-seconds guest: eating a corn dog right outside the dumpster yard.
  const starts = [0, 4, 9, 5, 7, 11, 13, 10, 3, 8, 12, 14, 2, 6, 1];
  for (let i = 0; i < t.guest_count; i++) {
    const at = starts[i % starts.length];
    const g: Guest = {
      id: i, x: WAYPOINTS[at].x + (i >= starts.length ? 0.6 : 0), z: WAYPOINTS[at].z, facing: rand(w) * 6.28, look: i % 6,
      from: at, to: at, wait: i === 0 ? Math.round(t.first_guest_wait * t.ticksPerSecond) : Math.round(rand(w) * 3 * t.ticksPerSecond),
      food: i === 0 ? "corndog" : rand(w) < 0.35 ? pick(w, FOODS) : null, bites: 0,
      startled: 0, pointing: 0, pointX: 0, pointZ: 0, calm: 0, lure: -1, lureT: 0, rx: 0, rz: 0, back: false,
    };
    g.bites = g.food ? Math.round(t.food_eat_time * t.ticksPerSecond) : 0;
    if (i === 0) g.facing = Math.PI * 0.75; // facing the yard, so the corn dog is in view
    w.guests.push(g);
  }
  // The trench coat hangs on a hook by the ticket booth's back door (Lost property).
  w.items.push({ id: w.nextId++, kind: "coat", x: COAT_HOOK.x, y: COAT_HOOK.y, z: COAT_HOOK.z, vx: 0, vy: 0, vz: 0, flying: false, age: 0 });
  return w;
}

// ---------- helpers ----------

const dist = (ax: number, az: number, bx: number, bz: number) => fsqrt((ax - bx) * (ax - bx) + (az - bz) * (az - bz));
const angDiff = (a: number, b: number) => { let d = a - b; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };
const turnToward = (from: number, to: number, maxStep: number) => from + clamp(angDiff(to, from), -maxStep, maxStep);

/** Walk a person toward (tx, tz), sliding along walls. Returns true on arrival. */
function walk(p: { x: number; z: number; facing: number }, tx: number, tz: number, speed: number, tps: number, slide = true): boolean {
  const d = dist(p.x, p.z, tx, tz);
  const stepLen = speed / tps;
  // Already overlapping something (squeezed in a corner)? Walk free rather than stay pinned.
  const free = !slide || !walkerClear(p.x, p.z, 0.3);
  if (d <= stepLen) {
    if (free || walkerClear(tx, tz, 0.3)) { p.x = tx; p.z = tz; }
    return true;
  }
  const ux = (tx - p.x) / d, uz = (tz - p.z) / d;
  p.facing = turnToward(p.facing, fatan2(ux, uz), 0.2);
  const nx = p.x + ux * stepLen, nz = p.z + uz * stepLen;
  if (free || walkerClear(nx, nz, 0.3)) { p.x = nx; p.z = nz; return false; }
  if (walkerClear(nx, p.z, 0.3)) p.x = nx; else if (walkerClear(p.x, nz, 0.3)) p.z = nz;
  return false;
}

function dropFood(w: World, kind: Thing, x: number, y: number, z: number, vx: number, vy: number, vz: number, flying: boolean) {
  w.items.push({ id: w.nextId++, kind, x, y, z, vx, vy, vz, flying, age: 0 });
}

/** A prank is done: note when, pay its coins (if any) and pop them over the raccoon who did it. */
function pay(w: World, id: PrankId, tick: number, coins: number, by: number) {
  if (w.pranks[id] >= 0) return;
  w.pranks[id] = tick;
  w.lastPrank = id;
  if (coins > 0) { w.coins += coins; w.payBy = by; w.ev.coinPops++; }
}
const awardSnack = (w: World, tick: number, t: Tunables, by: number, kind: Thing) => { if (isFood(kind)) pay(w, "snack", tick, t.snack_coins, by); };

function say(w: World, who: keyof World["say"], text: string, tick: number, secs: number, t: Tunables) {
  w.say[who] = { text, until: tick + Math.round(secs * t.ticksPerSecond) };
}
const saying = (w: World, who: keyof World["say"], tick: number) => w.say[who].until > tick;

// ---------- stacking and the coat ----------

/** Is this raccoon half of a stack wearing the trench coat? */
export const disguised = (w: World, id: number) => !!w.stack && w.stack.coat && (w.stack.bottom === id || w.stack.top === id);
/** In the coat with Mr. Pembrook's hat on top: a gentleman. */
export const gentleman = (w: World, raccoons: Carrier[]) => !!w.stack?.coat && raccoons[w.stack.top].holding === "hat";
export const ticketPrice = (w: World, raccoons: Carrier[], t: Tunables) => (gentleman(w, raccoons) ? t.ticket_price_gentleman : t.ticket_price);
/** A guest the man in the coat could sell this snack to (no food of their own, close by). */
function buyerFor(w: World, r: Carrier, t: Tunables): Guest | undefined {
  if (!isFood(r.holding) || !disguised(w, r.id) || stackRole(w, r.id) !== "top") return undefined;
  return w.guests.find((gu) => !gu.food && gu.startled === 0 && dist(gu.x, gu.z, r.x, r.z) <= 1.4);
}
/** Grabbing that isn't misbehaving, even in plain view: buying a ticket or selling a snack in the coat. */
export function honestDeal(w: World, r: Carrier, t: Tunables): boolean {
  if (!disguised(w, r.id) || stackRole(w, r.id) !== "top") return false;
  return dist(r.x, r.z, TICKET_WINDOW.x, TICKET_WINDOW.z) <= t.window_reach || !!buyerFor(w, r, t);
}

export const stackRole = (w: World, id: number): "top" | "bottom" | null => (!w.stack ? null : w.stack.top === id ? "top" : w.stack.bottom === id ? "bottom" : null);

/** Is there room for a raccoon here (no wall at its height)? */
function roomFor(x: number, z: number, y: number, t: Tunables) {
  for (const bx of boxes) if (bx.y1 > y + t.step_height && bx.y0 < y + t.raccoon_height && overlapsXZ(x, z, t.raccoon_radius, bx)) return false;
  return true;
}

/**
 * Take the stack apart: the top raccoon hops down beside the bottom one, and a worn coat
 * falls in a heap. how: "hop" (on purpose), "topple" (wobbled over or blown), "caught".
 */
export function unstack(w: World, raccoons: Carrier[], t: Tunables, how: "hop" | "topple" | "caught") {
  const st = w.stack;
  if (!st) return;
  const b = raccoons[st.bottom], top = raccoons[st.top];
  w.stack = null;
  const side = fcos(b.facing), fwd = fsin(b.facing); // the bottom raccoon's right, in x and z
  const tries: [number, number][] = [[side * 0.75, -fwd * 0.75], [-side * 0.75, fwd * 0.75], [-fsin(b.facing) * 0.75, -fcos(b.facing) * 0.75], [fsin(b.facing) * 0.75, fcos(b.facing) * 0.75]];
  const spot = tries.find(([dx, dz]) => roomFor(b.x + dx, b.z + dz, b.y, t)) ?? [0, 0];
  top.x = b.x + spot[0]; top.z = b.z + spot[1]; top.y = b.y + t.stack_height;
  top.vx = top.vz = 0; top.vy = how === "topple" ? 1 : 2.5; top.grounded = false;
  // The coat falls in a heap on the floor (not flying, so neither raccoon can catch it on the way down).
  if (st.coat) { const cx = b.x - spot[0] * 0.6, cz = b.z - spot[1] * 0.6; dropFood(w, "coat", cx, supportAt(cx, cz, b.y + 0.1, t), cz, 0, 0, 0, false); }
  if (how === "topple") w.ev.topples++; else w.ev.unstacks++;
}

/**
 * The disguise is misbehaving (grabbing, chittering, hopping off). If Barb can see it, the
 * disguise is blown: the stack topples and her "?" jumps up. Returns true if she saw.
 */
export function misbehave(w: World, raccoons: Carrier[], t: Tunables): boolean {
  const st = w.stack;
  if (!st || !st.coat) return false;
  const g0 = w.guard;
  const seen = [st.bottom, st.top].some((i) => g0.grace[i] === 0 && guardSees(w, raccoons[i], t));
  if (!seen) return false;
  const g = w.guard;
  for (const i of [st.bottom, st.top]) g.sus[i] = Math.max(g.sus[i], t.disguise_blown_suspicion);
  g.ignore = [0, 0]; g.grace = [0, 0];
  unstack(w, raccoons, t, "topple");
  w.ev.blown++;
  return true;
}

/** Tell the guard something happened at (x, z). She goes to look unless she's busy. */
function alertGuard(w: World, x: number, z: number, t: Tunables) {
  const g = w.guard;
  if (g.mode === "chase" || g.mode === "carry") return;
  if (dist(g.x, g.z, x, z) > t.guard_hear_radius) return;
  g.mode = "investigate";
  g.tx = x; g.tz = z;
  w.ev.heard++;
}

// ---------- commands ----------

/** A raccoon chittered: startle nearby guests (food goes flying) and let the guard hear it. */
export function chitterAt(w: World, r: Carrier, t: Tunables, tick = 0) {
  // Mr. Pembrook marches over to see who's making that racket (the Hat trick's lure).
  const o = w.owner;
  const inYard = r.x < -9 && r.z > 7.6; // he won't set foot in the dumpster yard
  if (o.hat && !inYard && (o.mode === "stroll" || o.mode === "pause" || o.mode === "lured") && dist(o.x, o.z, r.x, r.z) <= t.chitter_radius) {
    const sp = standSpot(r.x, r.z);
    o.mode = "lured"; o.tx = sp.x; o.tz = sp.z; o.arrived = false; o.timer = Math.round(t.owner_lure_time * t.ticksPerSecond);
    o.path = []; o.navTick = 0; o.stuck = 0;
    say(w, "owner", "Who's making that racket?", tick, 2.5, t);
    w.ev.lured++;
  }
  for (const gu of w.guests) {
    if (gu.calm > 0 || dist(gu.x, gu.z, r.x, r.z) > t.chitter_radius) continue;
    startle(w, gu, r.x, r.z, t);
  }
  alertGuard(w, r.x, r.z, t); // she hears a chitter within guard_hear_radius
}

function startle(w: World, gu: Guest, sx: number, sz: number, t: Tunables) {
  const tps = t.ticksPerSecond;
  gu.startled = Math.round(t.startle_time * tps);
  gu.calm = Math.round(t.startle_cooldown * tps);
  gu.facing = fatan2(sx - gu.x, sz - gu.z);
  gu.pointing = Math.round(t.point_time * tps);
  gu.pointX = sx; gu.pointZ = sz;
  w.ev.startles++;
  if (gu.food) {
    // The food flies up and toward the noise, so a quick raccoon can catch it.
    const d = Math.max(0.5, dist(gu.x, gu.z, sx, sz));
    const toward = Math.min(t.fling_speed, d * 1.1);
    const spread = (rand(w) - 0.5) * 0.8;
    const ux = (sx - gu.x) / d, uz = (sz - gu.z) / d;
    dropFood(w, gu.food, gu.x + ux * 0.3, 1.2, gu.z + uz * 0.3, (ux - uz * spread) * toward, t.fling_up, (uz + ux * spread) * toward, true);
    gu.food = null;
    w.ev.flings++;
  }
  alertGuard(w, sx, sz, t);
}

/** Grab: drop what you're holding, or pick up nearby food, or snatch it out of a guest's hand.
 *  The top of a stack reaches higher: the fountain's coins, the ticket window. */
export function grab(w: World, r: Carrier, tick: number, t: Tunables) {
  if (r.caught) return;
  const top = stackRole(w, r.id) === "top";
  // Buying a ticket at the window, in the coat, is the one grab that isn't misbehaving.
  const atWindow = dist(r.x, r.z, TICKET_WINDOW.x, TICKET_WINDOW.z) <= t.window_reach;
  if (atWindow && (!r.holding || (disguised(w, r.id) && top))) {
    if (disguised(w, r.id) && top) {
      const gent = w.stack?.coat && r.holding === "hat", price = gent ? t.ticket_price_gentleman : t.ticket_price;
      if (w.ticket) say(w, "clerk", "You've got your ticket, sir.", tick, 2, t);
      else if (w.coins < price) say(w, "clerk", gent ? `For a gentleman, just ${price} coins.` : `That's ${price} coins, sir.`, tick, 2.5, t);
      else {
        w.coins -= price; w.ticket = true; w.ev.buys++;
        say(w, "clerk", gent ? "For a gentleman such as yourself, a discount!" : "One adult for the coaster. Enjoy, sir!", tick, 3, t);
        pay(w, "ticket", tick, 0, r.id);
      }
      return;
    }
    // A raccoon at the ticket window: the clerk shrieks and Barb hears it.
    say(w, "clerk", "RACCOON!", tick, 2, t);
    w.ev.refused++;
    alertGuard(w, r.x, r.z, t);
    return;
  }
  // Make a wish: the top of a stack, under the fountain's top basin, can reach the coins (coins go in the purse, so full paws are fine).
  if (top && w.pranks.wish < 0 && dist(r.x, r.z, FOUNTAIN.x, FOUNTAIN.z) <= FOUNTAIN.reach && r.y + 0.6 + t.stack_reach_bonus >= 1.9) {
    pay(w, "wish", tick, t.wish_coins, r.id);
    return;
  }
  // The man in the coat sells a snack to a guest with empty hands.
  const buyer = buyerFor(w, r, t);
  if (buyer) {
    buyer.food = r.holding as Food; buyer.bites = Math.round(t.food_eat_time * t.ticksPerSecond); buyer.facing = fatan2(r.x - buyer.x, r.z - buyer.z);
    r.holding = null;
    w.coins += t.sell_coins; w.payBy = r.id; w.ev.sales++;
    return;
  }
  if (r.holding) {
    // Set it down in front (on the floor, so it isn't instantly "caught" again).
    const dx = r.x + fsin(r.facing) * 0.45, dz = r.z + fcos(r.facing) * 0.45;
    dropFood(w, r.holding, dx, supportAt(dx, dz, r.y + 0.1, t), dz, 0, 0, 0, false);
    r.holding = null;
    return;
  }
  const reachUp = 1.0 + (top ? t.stack_reach_bonus : 0);
  let best = -1, bestD = t.grab_reach;
  w.items.forEach((it, i) => {
    const d = dist(it.x, it.z, r.x, r.z);
    const dy = it.y - (r.y + 0.3);
    if (d <= bestD && dy < reachUp && dy > -1.0) { best = i; bestD = d; }
  });
  if (best >= 0) {
    const kind = w.items[best].kind;
    r.holding = kind;
    w.items.splice(best, 1);
    w.ev.snags++;
    awardSnack(w, tick, t, r.id, kind);
    if (kind === "coat") pay(w, "lost", tick, 0, r.id);
    return;
  }
  // Snatch from a guest's hand (they'll shriek and point).
  for (const gu of w.guests) {
    if (!gu.food || r.y > 1.2 || dist(gu.x, gu.z, r.x, r.z) > t.grab_reach + 0.3) continue;
    r.holding = gu.food;
    gu.food = null;
    w.ev.snags++;
    startle(w, gu, r.x, r.z, t);
    awardSnack(w, tick, t, r.id, r.holding);
    return;
  }
}

// ---------- per tick ----------

/** remote: the guest phone's in-between steps. People keep moving, but nothing that changes
 *  who holds what (catches, hat snatches, boarding) happens there: that only comes from the host. */
export function stepWorld(w: World, raccoons: Carrier[], tick: number, t: Tunables, remote = false) {
  for (const gu of w.guests) stepGuest(w, gu, t);
  stepItems(w, remote ? [] : raccoons, tick, t);
  stepGuard(w, raccoons, t);
  if (!remote) { stepOwner(w, raccoons, tick, t); stepOperator(w, raccoons, tick, t); }
}

function stepGuest(w: World, gu: Guest, t: Tunables) {
  const tps = t.ticksPerSecond;
  if (gu.calm > 0) gu.calm--;
  if (gu.pointing > 0) gu.pointing--;
  if (gu.food && --gu.bites <= 0) gu.food = null; // finished it
  if (gu.startled > 0) { gu.startled--; return; }
  // Wandering over to some dropped popcorn, crowding round it, then back to the path.
  if (gu.lure >= 0 || gu.back) {
    const pop = w.items.find((it) => it.id === gu.lure);
    if (gu.lure >= 0 && pop) {
      const a = gu.id * 2.4;
      if (walk(gu, pop.x + fsin(a) * 0.7, pop.z + fcos(a) * 0.7, t.guest_walk_speed, t.ticksPerSecond, false)) {
        gu.facing = turnToward(gu.facing, fatan2(pop.x - gu.x, pop.z - gu.z), 0.2);
        if (--gu.lureT <= 0) { w.items.splice(w.items.indexOf(pop), 1); }
      }
      return;
    }
    gu.lure = -1; gu.back = true;
    if (walk(gu, gu.rx, gu.rz, t.guest_walk_speed, t.ticksPerSecond, false)) gu.back = false;
    return;
  }
  if (gu.pointing > 0) { gu.facing = turnToward(gu.facing, fatan2(gu.pointX - gu.x, gu.pointZ - gu.z), 0.2); return; }
  if (gu.wait > 0) {
    gu.wait--;
    if (gu.wait % 90 === 45) gu.facing += (rand(w) - 0.5) * 1.6; // glance around
    return;
  }
  const to = WAYPOINTS[gu.to];
  if (walk(gu, to.x + (gu.id % 3 - 1) * 0.35, to.z + ((gu.id >> 2) % 3 - 1) * 0.35, t.guest_walk_speed, tps, false)) {
    gu.from = gu.to;
    const spot = WAYPOINTS[gu.to].spot;
    if (spot === "food" && !gu.food && rand(w) < 0.7) { gu.food = pick(w, FOODS); gu.bites = Math.round(t.food_eat_time * tps); }
    gu.wait = Math.round((spot ? 2 + rand(w) * 4 : rand(w) * 0.8) * tps);
    const next = GUEST_NEIGHBOURS[gu.to];
    let n = pick(w, next);
    if (n === gu.from && next.length > 1) n = pick(w, next); // prefer not to turn straight back
    gu.to = n;
  }
}

function stepItems(w: World, raccoons: Carrier[], tick: number, t: Tunables) {
  const tps = t.ticksPerSecond;
  for (let i = w.items.length - 1; i >= 0; i--) {
    const it = w.items[i];
    it.age++;
    if (it.flying) {
      it.vy -= t.item_gravity / tps;
      it.x += it.vx / tps; it.z += it.vz / tps;
      const ny = it.y + it.vy / tps;
      const floor = supportAt(it.x, it.z, it.y, t);
      if (ny <= floor) {
        it.y = floor; it.flying = false; it.vx = it.vz = it.vy = 0;
        // Landed inside something (things don't bounce off walls)? Pop it out to the nearest open floor.
        if (boxes.some((bx) => bx.y1 > it.y + 0.05 && bx.y0 < it.y + 0.3 && overlapsXZ(it.x, it.z, 0.1, bx))) { const sp = standSpot(it.x, it.z); it.x = sp.x; it.z = sp.z; it.y = supportAt(sp.x, sp.z, 0.1, t); }
      } else it.y = ny;
      // Catch it in the air: any raccoon with free paws close enough snaps it up.
      for (const r of raccoons) {
        if (r.holding || r.caught) continue;
        const dy = it.y - (r.y + 0.35);
        if (dist(it.x, it.z, r.x, r.z) < t.catch_reach && Math.abs(dy) < t.catch_reach) {
          r.holding = it.kind;
          w.items.splice(i, 1);
          w.ev.catches++;
          awardSnack(w, tick, t, r.id, it.kind);
          if (it.kind === "coat") pay(w, "lost", tick, 0, r.id);
          break;
        }
      }
      continue;
    }
    if (it.kind === "icecream" && slipCheck(w, raccoons, it, tick, t)) { w.items.splice(i, 1); continue; }
    if (it.kind === "popcorn" && it.age === 1) lureGuests(w, it, t);
    // Anything lying on the merry-go-round's platform rides round with it.
    if (onCarousel(it)) {
      const a = t.carousel_spin / tps, c = fcos(a), sn = fsin(a), ex = it.x - CAROUSEL.x, ez = it.z - CAROUSEL.z;
      it.x = CAROUSEL.x + ex * c + ez * sn;
      it.z = CAROUSEL.z - ex * sn + ez * c;
      // Hat trick: Mr. Pembrook's hat going round on the carousel.
      if (it.kind === "hat") pay(w, "hat", tick, t.hat_coins, w.payBy >= 0 ? w.payBy : 0);
    }
    if (isFood(it.kind) && it.age > t.ground_food_time * tps) w.items.splice(i, 1);
  }
}

/** Dropped popcorn: guests nearby (with a clear path to it) wander over and crowd round. */
function lureGuests(w: World, it: Item, t: Tunables) {
  for (const gu of w.guests) {
    if (gu.lure >= 0 || gu.startled > 0 || dist(gu.x, gu.z, it.x, it.z) > t.popcorn_lure_radius || !clearWalk(gu.x, gu.z, it.x, it.z)) continue;
    gu.lure = it.id; gu.lureT = Math.round(t.popcorn_gather_time * t.ticksPerSecond); gu.rx = gu.x; gu.rz = gu.z; gu.back = false; gu.wait = 0;
  }
}

/** Dropped ice cream: whoever steps on it goes down. Barb lets go of a raccoon she's carrying; Pembrook loses his hat. */
function slipCheck(w: World, raccoons: Carrier[], it: Item, tick: number, t: Tunables): boolean {
  if (it.age < 20 || it.y > 0.05) return false; // not the moment it's dropped, and only on the ground
  const tps = t.ticksPerSecond, near = (p: { x: number; z: number }) => dist(p.x, p.z, it.x, it.z) < 0.4;
  const g = w.guard;
  if (near(g) && g.mode !== "slip" && g.mode !== "snack") {
    if (g.mode === "carry") { // the raccoon tumbles free
      const r = raccoons[g.target];
      r.caught = false; r.y = 0; r.grounded = true; r.stun = Math.round(0.5 * tps); r.x = g.x + fsin(g.facing) * 0.6; r.z = g.z + fcos(g.facing) * 0.6;
      g.grace[r.id] = Math.round(3 * tps);
    }
    g.mode = "slip"; g.timer = Math.round(t.slip_time * tps); g.target = -1; g.sus = [0, 0]; g.path = []; g.navTick = 0;
    w.ev.slips++;
    return true;
  }
  const o = w.owner;
  if (near(o) && o.mode !== "shocked") {
    if (o.hat) {
      o.hat = false;
      dropFood(w, "hat", o.x, 2.0, o.z, fsin(o.facing) * 2, 2.5, fcos(o.facing) * 2, true);
      say(w, "owner", "WHOA! My hat!", tick, 2.5, t);
      w.ev.hats++;
    }
    o.mode = "shocked"; o.timer = Math.round(t.slip_time * tps); o.path = []; o.navTick = 0;
    w.ev.slips++;
    return true;
  }
  for (const gu of w.guests) {
    if (!near(gu) || gu.startled > 0) continue;
    startle(w, gu, it.x + fsin(gu.facing), it.z + fcos(gu.facing), t);
    gu.startled = Math.round(t.slip_time * tps);
    w.ev.slips++;
    return true;
  }
  return false;
}

// ---------- Officer Barb ----------

/** Can the guard see this raccoon right now? She never looks up, and walls block her view. */
export function guardSees(w: World, r: Carrier, t: Tunables): boolean {
  const g = w.guard;
  if (r.caught || r.y > t.guard_look_up_height) return false;
  const d = dist(g.x, g.z, r.x, r.z);
  if (d > t.guard_sight_range || d < 0.05) return d < 0.05;
  const dir = fatan2(r.x - g.x, r.z - g.z);
  if (Math.abs(angDiff(dir, g.facing + g.look)) > (t.guard_sight_angle * Math.PI) / 360) return false;
  return lineOfSight(g.x, g.z, r.x, r.z, r.y + 0.35, 1.6, standingOn(r.x, r.z, r.y, t));
}

// ---------- Barb's route finding ----------

/** Can a person walk straight from a to b without bumping into anything? */
export function clearWalk(ax: number, az: number, bx: number, bz: number): boolean {
  const d = dist(ax, az, bx, bz), n = Math.max(1, Math.ceil(d / 0.2));
  for (let i = 1; i <= n; i++) if (!walkerClear(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n, 0.3)) return false;
  return true;
}

/** Shortest way over the path network from a to b, as waypoint indices (Dijkstra; 19 nodes). */
export function route(ax: number, az: number, bx: number, bz: number): number[] {
  const n = WAYPOINTS.length;
  const enter = WAYPOINTS.map((p) => clearWalk(ax, az, p.x, p.z));
  const leave = WAYPOINTS.map((p) => clearWalk(p.x, p.z, bx, bz));
  // If nothing is in a clear line (squeezed into a corner), fall back to the nearest waypoint.
  const nearest = (x: number, z: number) => WAYPOINTS.reduce((best, p, i) => (dist(x, z, p.x, p.z) < dist(x, z, WAYPOINTS[best].x, WAYPOINTS[best].z) ? i : best), 0);
  if (!enter.some(Boolean)) enter[nearest(ax, az)] = true;
  if (!leave.some(Boolean)) leave[nearest(bx, bz)] = true;
  const cost = new Array<number>(n).fill(Infinity), prev = new Array<number>(n).fill(-1), done = new Array<boolean>(n).fill(false);
  WAYPOINTS.forEach((p, i) => { if (enter[i]) cost[i] = dist(ax, az, p.x, p.z); });
  for (let k = 0; k < n; k++) {
    let u = -1;
    for (let i = 0; i < n; i++) if (!done[i] && cost[i] < Infinity && (u < 0 || cost[i] < cost[u])) u = i;
    if (u < 0) break;
    done[u] = true;
    for (const v of NEIGHBOURS[u]) {
      const c = cost[u] + dist(WAYPOINTS[u].x, WAYPOINTS[u].z, WAYPOINTS[v].x, WAYPOINTS[v].z);
      if (c < cost[v]) { cost[v] = c; prev[v] = u; }
    }
  }
  let end = -1;
  for (let i = 0; i < n; i++) if (leave[i] && cost[i] < Infinity && (end < 0 || cost[i] + dist(WAYPOINTS[i].x, WAYPOINTS[i].z, bx, bz) < cost[end] + dist(WAYPOINTS[end].x, WAYPOINTS[end].z, bx, bz))) end = i;
  const path: number[] = [];
  for (let v = end; v >= 0; v = prev[v]) path.unshift(v);
  return path;
}

/**
 * Walk Barb toward (tx, tz): straight there if the way is clear, otherwise along the path
 * network. Re-plans now and then (and when the goal moves far). Returns true on arrival.
 */
/** Boxed in (say, chased a raccoon behind the coaster queue rail)? Find a nearby spot she can walk to
 *  in a straight line that has a straight line to some waypoint. Nearest rings first. */
function escapeSpot(x: number, z: number): { x: number; z: number } | null {
  for (const rad of [1, 2, 3, 4.5, 6, 8]) {
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8, cx = x + fsin(a) * rad, cz = z + fcos(a) * rad;
      if (!walkerClear(cx, cz, 0.3) || !clearWalk(x, z, cx, cz)) continue;
      if (WAYPOINTS.some((w) => clearWalk(cx, cz, w.x, w.z))) return { x: cx, z: cz };
    }
  }
  return null;
}

function navTo(g: Nav, tx: number, tz: number, speed: number, tps: number): boolean {
  if (g.esc > 0) { // getting out of a tight spot first
    g.esc--;
    if (walk(g, g.ex, g.ez, speed, tps)) { g.esc = 0; g.navTick = 0; g.path = []; }
    return false;
  }
  if (dist(g.goalX, g.goalZ, tx, tz) > 2.5) { g.navTick = 0; g.path = []; }
  if (--g.navTick <= 0) {
    g.navTick = 20;
    g.goalX = tx; g.goalZ = tz;
    g.direct = clearWalk(g.x, g.z, tx, tz);
    if (g.direct) g.path = [];
    else if (!g.path.length) {
      g.path = route(g.x, g.z, tx, tz);
      // Skip waypoints behind her: start from the last one on the path she can already walk to.
      while (g.path.length > 1 && clearWalk(g.x, g.z, WAYPOINTS[g.path[1]].x, WAYPOINTS[g.path[1]].z)) g.path.shift();
      const first = g.path.length ? WAYPOINTS[g.path[0]] : null;
      if (first && !clearWalk(g.x, g.z, first.x, first.z)) {
        const e = escapeSpot(g.x, g.z);
        if (e) { g.ex = e.x; g.ez = e.z; g.esc = 4 * tps; g.path = []; return false; }
      }
    }
  }
  if (!g.direct && g.path.length) {
    const p = WAYPOINTS[g.path[0]];
    if (walk(g, p.x, p.z, speed, tps)) { g.path.shift(); g.navTick = 0; }
    return false;
  }
  return walk(g, tx, tz, speed, tps);
}

/** Barb can grab a raccoon only if it's low enough and there is floor right next to it for her to stand on. */
function reachable(r: Carrier, t: Tunables): boolean {
  if (r.y > t.guard_reach_height || r.climb) return false;
  const k = t.catch_distance - 0.2;
  if (walkerClear(r.x, r.z, 0.3)) return true;
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    if (walkerClear(r.x + fsin(a) * k, r.z + fcos(a) * k, 0.3)) return true;
  }
  return false;
}

function nearestPatrol(w: World): number {
  const g = w.guard;
  let best = 0, bestD = 1e9;
  PATROL.forEach((wp, i) => {
    const p = WAYPOINTS[wp];
    const d = dist(g.x, g.z, p.x, p.z);
    if (d < bestD) { bestD = d; best = i; }
  });
  return best;
}

/** Put a carried raccoon down at the front gate, dazed, and send Barb back to her beat. */
function release(w: World, g: Guard, r: Carrier, t: Tunables) {
  r.x = GATE.x; r.z = GATE.z - 0.6; r.y = 0; r.caught = false; r.grounded = true; r.vx = r.vy = r.vz = 0;
  r.stun = Math.round(t.release_stun_time * t.ticksPerSecond);
  g.target = -1; g.sus = [0, 0]; g.path = []; g.navTick = 0; g.stuck = 0;
  g.grace[r.id] = Math.round(t.guard_release_grace * t.ticksPerSecond);
  // Back to her beat by its far end, so she isn't walking into the park right behind the raccoon.
  let far = 0;
  PATROL.forEach((p, k) => { if (dist(WAYPOINTS[p].x, WAYPOINTS[p].z, GATE.x, GATE.z) > dist(WAYPOINTS[PATROL[far]].x, WAYPOINTS[PATROL[far]].z, GATE.x, GATE.z)) far = k; });
  g.mode = "return"; g.wp = far;
  w.ev.released++;
}

function stepGuard(w: World, raccoons: Carrier[], t: Tunables) {
  const g = w.guard, tps = t.ticksPerSecond;
  // The finale: she stops and stares at the coaster, baffled.
  if (w.finale >= 0) {
    if (g.mode === "carry") { release(w, g, raccoons[g.target], t); }
    g.mode = "pause"; g.timer = 1e6; g.target = -1; g.sus = [0, 0];
    g.facing = turnToward(g.facing, fatan2(0 - g.x, -18 - g.z), 0.05); g.look *= 0.9;
    return;
  }

  // Down on the ground after stepping in ice cream.
  if (g.mode === "slip") {
    g.look = 0;
    if (--g.timer <= 0) { g.mode = "search"; g.timer = Math.round(t.guard_search_time * tps); }
    return;
  }
  // A corn dog on the ground: she can't resist. Off she goes to eat it, seeing nothing else.
  if (g.mode === "snack") {
    const dog = w.items.find((it) => it.id === g.snackId);
    if (g.timer > 0) { // eating
      g.look = fsin(g.timer / 9) * 0.15;
      if (--g.timer <= 0) { g.mode = "return"; g.wp = nearestPatrol(w); g.path = []; g.navTick = 0; g.snackId = -1; }
      return;
    }
    if (!dog || dog.flying) { g.mode = "return"; g.wp = nearestPatrol(w); g.path = []; g.navTick = 0; g.snackId = -1; return; }
    if (navTo(g, dog.x, dog.z, t.guard_walk_speed * 1.3, tps) || dist(g.x, g.z, dog.x, dog.z) < 0.6 || (stuckCheck(g, tps) && g.stuck > 2 * tps)) {
      w.items.splice(w.items.indexOf(dog), 1);
      g.timer = Math.round(t.barb_snack_time * tps); g.stuck = 0;
      g.facing = fatan2(dog.x - g.x, dog.z - g.z);
      w.ev.barbSnacks++;
    }
    return;
  }
  if (g.mode !== "chase" && g.mode !== "carry" && w.finale < 0) {
    const dog = w.items.find((it) => it.kind === "corndog" && !it.flying && it.y < 0.05 && dist(it.x, it.z, g.x, g.z) <= t.corndog_lure_range && lineOfSight(g.x, g.z, it.x, it.z, 0.1, 1.6));
    if (dog) { g.mode = "snack"; g.snackId = dog.id; g.timer = 0; g.path = []; g.navTick = 0; g.stuck = 0; g.sus = [0, 0]; return; }
  }

  if (g.mode === "carry") {
    const r = raccoons[g.target];
    const there = navTo(g, GATE.x, GATE.z, t.guard_walk_speed * 1.15, tps);
    r.x = g.x + fsin(g.facing) * 0.35; r.z = g.z + fcos(g.facing) * 0.35; r.y = 0.9; r.facing = g.facing;
    r.vx = r.vy = r.vz = 0;
    // Safety net: if something ever blocks her for 3 s, the raccoon is put out at the gate anyway.
    if (there || (stuckCheck(g, tps) && g.stuck > 3 * tps)) release(w, g, r, t);
    return;
  }

  // Watch both raccoons. Suspicion fills while she can see one, faster up close.
  let watching = -1, mostSus = 0;
  raccoons.forEach((r, i) => {
    // She stops ignoring a raccoon she gave up on once it's somewhere she can actually walk up to.
    if (g.ignore[i] > 0) { if (reachable(r, t) && clearWalk(g.x, g.z, r.x, r.z)) g.ignore[i] = 0; else g.ignore[i]--; }
    if (g.grace[i] > 0) g.grace[i]--;
    if (g.ignore[i] === 0 && g.grace[i] === 0 && !disguised(w, i) && guardSees(w, r, t)) {
      const d = dist(g.x, g.z, r.x, r.z);
      const near = 1.3 - (0.8 * d) / t.guard_sight_range;
      // A raccoon she can't get to (on a counter, a dumpster) gets a hard stare, but no chase.
      const cap = g.mode === "chase" || reachable(r, t) ? 1 : 0.8;
      g.sus[i] = Math.min(Math.max(cap, g.sus[i] - 1 / (t.suspicion_fade_time * tps)), g.sus[i] + near / (t.notice_fill_time * tps));
      if (g.sus[i] > mostSus) { mostSus = g.sus[i]; watching = i; }
    } else if (g.mode !== "chase" || g.target !== i) g.sus[i] = Math.max(0, g.sus[i] - 1 / (t.suspicion_fade_time * tps));
  });

  if (g.mode !== "chase" && watching >= 0 && g.sus[watching] >= 1) {
    g.mode = "chase"; g.target = watching; g.lost = 0; g.stuck = 0; g.path = []; g.navTick = 0;
    w.ev.notices++;
  }

  // While a raccoon has her half-suspicious, she stops and stares (the "?" fills up).
  const r0 = watching >= 0 ? raccoons[watching] : null;
  if (g.mode !== "chase" && r0 && mostSus > 0.25) {
    // Staring up at a raccoon she can't reach: after a few seconds, "fine, stay there" and back to work.
    if (!reachable(r0, t)) {
      if (++g.stare > t.guard_stare_time * tps) { g.ignore[watching] = Math.round(t.guard_ignore_time * tps); g.sus[watching] = 0; g.stare = 0; }
    } else g.stare = 0;
    g.facing = turnToward(g.facing, fatan2(r0.x - g.x, r0.z - g.z), 0.12);
    g.look *= 0.8;
    g.stuck = 0;
    return;
  }

  switch (g.mode) {
    case "patrol": {
      g.look *= 0.9; // eyes front while walking
      const p = WAYPOINTS[PATROL[g.wp]];
      const there = navTo(g, p.x, p.z, t.guard_walk_speed, tps);
      if (there || (stuckCheck(g, tps) && g.stuck > 3 * tps)) {
        g.wp = (g.wp + 1) % PATROL.length; g.stuck = 0; g.path = []; g.navTick = 0;
        if (there && (WAYPOINTS[PATROL[g.wp]].spot || rand(w) < 0.3)) { g.mode = "pause"; g.timer = Math.round(t.guard_pause_time * tps); }
      }
      break;
    }
    case "pause":
      g.look = fsin(g.timer / 25) * 0.9; // looks left and right
      if (--g.timer <= 0) { g.mode = "patrol"; g.look = 0; }
      break;
    case "investigate":
      if (navTo(g, g.tx, g.tz, t.guard_walk_speed * 1.4, tps) || (stuckCheck(g, tps) && g.stuck > 2 * tps)) { g.mode = "search"; g.timer = Math.round(t.guard_search_time * tps); g.stuck = 0; }
      break;
    case "search":
      g.look = fsin(g.timer / 18) * 1.1;
      if (--g.timer <= 0) { g.mode = "return"; g.look = 0; g.wp = nearestPatrol(w); g.path = []; g.navTick = 0; }
      break;
    case "return": {
      const p = WAYPOINTS[PATROL[g.wp]];
      if (navTo(g, p.x, p.z, t.guard_walk_speed, tps) || (stuckCheck(g, tps) && g.stuck > 3 * tps)) { g.mode = "patrol"; g.stuck = 0; g.wp = (g.wp + 1) % PATROL.length; }
      break;
    }
    case "chase": {
      const r = raccoons[g.target];
      const seen = !disguised(w, g.target) && guardSees(w, r, t); // the coat goes on out of sight: "where did it go?"
      if (seen) { g.tx = r.x; g.tz = r.z; }
      g.look = 0;
      const canReach = reachable(r, t);
      if (seen && canReach) g.lost = 0; else g.lost++;
      const d = dist(g.x, g.z, r.x, r.z);
      if (disguised(w, g.target)) { g.mode = "search"; g.timer = Math.round(t.guard_search_time * tps); g.sus[g.target] = 0; g.target = -1; g.stuck = 0; g.path = []; break; } // "Sorry, sir. Did you see a raccoon?"
      if (canReach && d <= t.catch_distance) {
        // Caught! Whatever it was holding falls on the ground, and off to the gate it goes.
        if (stackRole(w, g.target)) unstack(w, raccoons, t, "caught");
        if (r.holding) { dropFood(w, r.holding, r.x, r.y + 0.3, r.z, 0, 1.5, 0, true); r.holding = null; }
        r.caught = true; r.climb = null;
        g.mode = "carry"; g.sus = [0, 0]; g.path = []; g.navTick = 0; g.stuck = 0;
        w.ev.caught++;
        return;
      }
      if (d > 0.6) { navTo(g, g.tx, g.tz, t.guard_chase_speed, tps); stuckCheck(g, tps); }
      else { g.facing = turnToward(g.facing, fatan2(r.x - g.x, r.z - g.z), 0.2); g.stuck = 0; } // waits below a raccoon she can't reach
      // Blocked (say, by the carousel)? Re-plan the route, and it counts as losing the raccoon:
      // ducking behind something buys time, but not an instant escape.
      if (g.stuck > tps / 2) { g.lost++; g.direct = false; g.navTick = 0; }
      if (g.lost > t.chase_give_up_time * tps) {
        g.mode = "search"; g.timer = Math.round(t.guard_search_time * tps);
        g.sus[g.target] = 0.4;
        // Can't get to it (too high, or nowhere to stand)? "Fine, stay there": she leaves it alone for a while.
        if (!canReach) { g.sus[g.target] = 0; g.ignore[g.target] = Math.round(t.guard_ignore_time * tps); }
        g.target = -1; g.stuck = 0; g.path = [];
      }
      break;
    }
  }
}

/** Counts ticks without progress; returns true once she's been stuck for a second. */
function stuckCheck(g: Guard, tps: number): boolean {
  if (dist(g.x, g.z, g.px, g.pz) < 0.02) g.stuck++; else g.stuck = 0;
  g.px = g.x; g.pz = g.z;
  return g.stuck > tps;
}

// ---------- Mr. Pembrook ----------

const onCarousel = (p: { x: number; y: number; z: number }) =>
  Math.abs(p.y - CAROUSEL.y) < 0.02 && dist(p.x, p.z, CAROUSEL.x, CAROUSEL.z) <= CAROUSEL.platform;

/** The nearest spot to (x, z) a person can stand on (for walking to a noise up on something). */
export function standSpot(x: number, z: number): { x: number; z: number } {
  if (walkerClear(x, z, 0.3)) return { x, z };
  for (let rad = 0.4; rad <= 6; rad += 0.3) {
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8, cx = x + fsin(a) * rad, cz = z + fcos(a) * rad;
      if (walkerClear(cx, cz, 0.3)) return { x: cx, z: cz };
    }
  }
  return { x, z };
}

function ownerStuck(o: Owner, tps: number) {
  if (dist(o.x, o.z, o.px, o.pz) < 0.01) o.stuck++; else o.stuck = 0;
  o.px = o.x; o.pz = o.z;
  return o.stuck > 3 * tps;
}

function nearestLoopLeg(o: Owner) {
  let best = 0;
  OWNER_LOOP.forEach((wp, i) => { if (dist(o.x, o.z, WAYPOINTS[wp].x, WAYPOINTS[wp].z) < dist(o.x, o.z, WAYPOINTS[OWNER_LOOP[best]].x, WAYPOINTS[OWNER_LOOP[best]].z)) best = i; });
  return best;
}

function stepOwner(w: World, raccoons: Carrier[], tick: number, t: Tunables) {
  const o = w.owner, tps = t.ticksPerSecond, speed = t.owner_walk_speed;
  if (w.finale >= 0) { o.facing = turnToward(o.facing, fatan2(0 - o.x, -18 - o.z), 0.05); return; }

  // Hat trick: a raccoon dropping past his head takes the hat.
  if (o.hat) {
    for (const r of raccoons) {
      if (r.caught || r.grounded || r.climb || r.vy >= 0 || r.y < 1.85 || r.y > 3.15) continue; // falling past his head (a jump from a bench doesn't get this high)
      if (dist(r.x, r.z, o.x, o.z) > t.hat_snatch_reach) continue;
      o.hat = false;
      if (!r.holding) { r.holding = "hat"; w.payBy = r.id; }
      else dropFood(w, "hat", o.x, 2.1, o.z, fsin(o.facing) * 1.5, 2, fcos(o.facing) * 1.5, true);
      o.mode = "shocked"; o.timer = Math.round(t.owner_shock_time * tps); o.path = []; o.navTick = 0;
      say(w, "owner", "MY HAT! Officer!", tick, 2.5, t);
      alertGuard(w, o.x, o.z, t);
      w.ev.hats++;
      break;
    }
  }

  const loopTo = () => {
    const p = WAYPOINTS[OWNER_LOOP[o.leg]];
    if (navTo(o, p.x, p.z, speed, tps) || ownerStuck(o, tps)) {
      o.leg = (o.leg + 1) % OWNER_LOOP.length; o.stuck = 0; o.path = []; o.navTick = 0;
      if (WAYPOINTS[OWNER_LOOP[o.leg === 0 ? OWNER_LOOP.length - 1 : o.leg - 1]].spot) { o.mode = o.hat ? "pause" : o.mode; o.timer = Math.round(2.5 * tps); }
    }
  };

  // A gentleman wearing his hat: he does a double-take.
  if (!o.hat && (o.mode === "sulk" || o.mode === "follow") && gentleman(w, raccoons) && dist(o.x, o.z, raccoons[w.stack!.top].x, raccoons[w.stack!.top].z) < 4 && !saying(w, "owner", tick)) {
    say(w, "owner", "Is that... MY hat?", tick, 2.5, t);
  }
  switch (o.mode) {
    case "stroll": loopTo(); break;
    case "sulk": loopTo(); break; // bareheaded and grumpy, the hat still going round
    case "pause":
      o.facing += fsin(o.timer / 30) * 0.01;
      if (--o.timer <= 0) o.mode = "stroll";
      break;
    case "lured":
      if (!o.arrived) { if (navTo(o, o.tx, o.tz, speed * 1.3, tps) || ownerStuck(o, tps)) { o.arrived = true; o.stuck = 0; } }
      else {
        o.facing += fsin(o.timer / 20) * 0.03; // glaring around, and up
        if (--o.timer <= 0) { o.mode = "stroll"; o.leg = nearestLoopLeg(o); o.path = []; o.navTick = 0; }
      }
      break;
    case "shocked":
      if (--o.timer <= 0) { o.mode = "follow"; o.timer = Math.round(t.owner_follow_time * tps); }
      break;
    case "follow": {
      // After his hat: in a raccoon's mouth, on the ground, or riding the carousel.
      const holder = raccoons.find((r) => r.holding === "hat" && !r.caught);
      const item = w.items.find((it) => it.kind === "hat");
      if (holder) {
        navTo(o, holder.x, holder.z, speed * 1.4, tps);
        if (dist(o.x, o.z, holder.x, holder.z) <= t.owner_reach && holder.y <= t.guard_reach_height && !holder.climb) {
          holder.holding = null; o.hat = true; o.mode = "stroll"; o.leg = nearestLoopLeg(o);
          say(w, "owner", "Hmph! Mine, thank you.", tick, 2.5, t);
          w.ev.hatBack++;
        }
      } else if (item && !item.flying && onCarousel(item)) {
        o.mode = "chasehat"; o.timer = Math.round(t.owner_hat_chase_time * tps);
        say(w, "owner", "Come back here, you!", tick, 2.5, t);
      } else if (item && !item.flying) {
        if (navTo(o, item.x, item.z, speed * 1.4, tps) || dist(o.x, o.z, item.x, item.z) < 0.7) {
          if (dist(o.x, o.z, item.x, item.z) < 0.9) {
            w.items.splice(w.items.indexOf(item), 1); o.hat = true; o.mode = "stroll"; o.leg = nearestLoopLeg(o);
            say(w, "owner", "Hmph!", tick, 2, t);
            w.ev.hatBack++;
          }
        }
      } else if (!item && !holder) { o.mode = "sulk"; } // gone (shouldn't happen)
      // Can't get to it (up on a roof, behind something)? He gives up and sulks.
      if (o.mode === "follow" && --o.timer <= 0) { o.mode = "sulk"; o.leg = nearestLoopLeg(o); o.path = []; o.navTick = 0; say(w, "owner", "Hmph. Keep it, then.", tick, 2.5, t); }
      break;
    }
    case "chasehat": {
      // Round and round the carousel after his hat.
      const item = w.items.find((it) => it.kind === "hat");
      if (!item || !onCarousel(item)) { o.mode = "follow"; o.timer = Math.round(t.owner_follow_time * tps); break; }
      const a = fatan2(item.x - CAROUSEL.x, item.z - CAROUSEL.z) + 0.25; // aim a little ahead of it
      walk(o, CAROUSEL.x + fsin(a) * CAROUSEL.ring, CAROUSEL.z + fcos(a) * CAROUSEL.ring, speed * 1.8, tps);
      if (o.timer % (4 * tps) === 0 && o.timer < Math.round(t.owner_hat_chase_time * tps) - tps) say(w, "owner", ["Come back here!", "My hat!", "Stop this ride!"][(o.timer / (4 * tps)) % 3], tick, 2, t);
      if (--o.timer <= 0) { o.mode = "sulk"; o.leg = nearestLoopLeg(o); o.path = []; o.navTick = 0; say(w, "owner", "Hmph. Fine.", tick, 2.5, t); }
      break;
    }
  }
}

// ---------- the ride operator ----------

function stepOperator(w: World, raccoons: Carrier[], tick: number, t: Tunables) {
  if (w.finale >= 0) return;
  for (const r of raccoons) {
    if (r.caught || dist(r.x, r.z, OPERATOR.x, OPERATOR.z) > t.operator_reach || r.y > 1.2 || !lineOfSight(r.x, r.z, OPERATOR.x, OPERATOR.z, 0.5, 1.6)) continue;
    if (disguised(w, r.id)) {
      if (w.ticket) {
        // All aboard: front row.
        w.finale = tick;
        pay(w, "ride", tick, 0, r.id);
        say(w, "operator", "Front row, sir. Enjoy the ride!", tick, 3, t);
        w.ev.boards++;
        return;
      }
      if (!saying(w, "operator", tick)) say(w, "operator", "Ticket, please, sir.", tick, 2.5, t);
    } else if (!saying(w, "operator", tick)) {
      say(w, "operator", "Humans only! RACCOON!", tick, 2.5, t);
      w.ev.refused++;
      alertGuard(w, r.x, r.z, t);
    }
  }
}

export { blocksWalker, overlapsXZ, boxes };
