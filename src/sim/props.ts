// Loose things to mess with (docs/MESSING-ABOUT.md): one set of rules for everything that can be shoved, tipped, rolled, popped or
// shaken. A thing that's been shoved slides or rolls (downhill if it's round), knocks into other things, trips whoever's in the way,
// spills what's in it, and is stood up again by the crew or put back after a while. Nothing here cares who did the shoving.
// Every thing has a fixed spot (SPOTS). The world only holds the ones that aren't as they should be (w.props), so a tidy park costs
// nothing to send. Runs on the host; both phones draw what's in w.props.
import { type Carrier, type Guest, type World, angDiff, dist, dropFood, slipGuard, slipGuest, slipOwner, startleGuest, alertGuard } from "./world";
import { type Box, DUCKS, LAYOUT, b, boxes, insidePark } from "./level";
import { overlapsXZ, segDist, walkerClear, walkerClearExact } from "./geom";
import { fatan2, fcos, fsin, fsqrt } from "./fmath";
import { slipWorker } from "./crew";
import type { Tunables } from "./tunables";

export type PropKind =
  | "trashcan" | "sign" | "pot" | "stroller" | "hotdogcart" | "balloon" | "bunch" | "cone" | "barrel" | "ballbin" | "beachball" | "gumball" | "gumballs"
  | "cards" | "suitcase" | "boxes" | "crate" | "bench" | "splat" // loose things
  | "tree" | "lamp" | "bush" | "water" | "bell" | "wall" | "pigeons" // the park itself
  | "fart"; // (a smell)
/** MOVING: sliding, rolling or toppling. DOWN: lying where it fell. AWAY: standing, but not where it belongs. FX: shaking, ringing and
 *  so on, over in a moment. WHIZZ: a balloon letting its air out. GONE: used up until it's put back. */
export const MOVING = 0, DOWN = 1, AWAY = 2, FX = 3, WHIZZ = 4, GONE = 5;
export type Prop = {
  id: number; // its place in SPOTS; from LOOSE up: something that fell out of another one
  kind: PropKind;
  x: number; z: number; a: number; // where it is, and the way it went (or points)
  vx: number; vz: number; // m/s
  st: number;
  t: number; // ticks since it was last messed with (negative: about to go)
  by: number; // who did it (-1: nobody in particular)
  n: number; // how many are left (a bunch of balloons), or times spilled
  hit?: string[]; // spills: who has slipped in it
};
export type Spec = {
  word: string; // what the Mischief button says beside it
  r: number; h: number; // m: how wide (radius) and tall
  mass: number; // a raccoon is 1: decides who knocks whom, and what holds a lever down (weightAt)
  speed: number; drag: number; // m/s when shoved, and m/s it loses each second
  rolls?: boolean; // goes downhill
  falls?: boolean; // ends up on its side (else it stays standing)
  solid?: boolean; // raccoons bump into it (all standing things but these are walked through by people)
  climb?: boolean; // a real box: stand on it, jump off it, ride it
  light?: boolean; // a running raccoon bowls it over
  trips?: boolean; // whoever it runs into goes down (else they just jump)
  noise?: number; // m: an officer this close comes to look (0: nobody does)
  fixed?: boolean; // part of the park: shakes, and that's all
};
const S = (word: string, r: number, h: number, mass: number, speed: number, drag: number, more: Partial<Spec> = {}): Spec => ({ word, r, h, mass, speed, drag, ...more });
export const KINDS: Record<PropKind, Spec> = {
  trashcan: S("Push over", 0.32, 0.8, 1.5, 2.6, 1.6, { solid: true, falls: true, rolls: true, trips: true, noise: 9 }),
  sign: S("Knock over", 0.32, 0.9, 0.6, 1.6, 3.5, { solid: true, falls: true, light: true }),
  pot: S("Tip over", 0.3, 0.6, 1, 1.3, 2.6, { solid: true, falls: true, trips: true, noise: 4 }),
  stroller: S("Shove", 0.36, 0.95, 0.8, 4.6, 0.6, { solid: true, rolls: true, trips: true }),
  hotdogcart: S("Shove", 0.5, 1.0, 4, 3, 1.1, { rolls: true, trips: true, climb: true, noise: 10 }),
  balloon: S("Let air out", 0.2, 1.7, 0.1, 6, 0),
  bunch: S("Pop", 0.35, 2.2, 0.1, 0, 0, { noise: 8 }),
  cone: S("Kick", 0.2, 0.5, 0.3, 6.5, 4.5, { solid: true, light: true, falls: true }),
  barrel: S("Roll", 0.36, 0.85, 2.5, 3.4, 0.45, { solid: true, rolls: true, falls: true, trips: true, noise: 5 }),
  ballbin: S("Tip out", 0.42, 0.9, 1, 1.1, 3, { solid: true, falls: true }),
  beachball: S("Kick", 0.3, 0.55, 0.15, 6.5, 1.5, { rolls: true, light: true }),
  gumball: S("Shake out", 0.3, 1.2, 3, 0, 0, { solid: true, noise: 4 }),
  gumballs: S("", 1.1, 0.1, 0, 0, 0),
  cards: S("Spin", 0.32, 1.5, 1, 0, 0, { solid: true }),
  suitcase: S("Slide", 0.3, 0.65, 0.8, 5, 2.4, { solid: true, trips: true }),
  boxes: S("Topple", 0.42, 1.35, 1, 1.4, 3, { solid: true, falls: true, trips: true, noise: 5 }),
  crate: S("Push", 0.45, 0.85, 3, 2.8, 3.4, { climb: true }),
  bench: S("Tip up", 0.85, 0.5, 5, 0, 0, { noise: 5 }),
  splat: S("", 0.6, 0.1, 0, 0, 0),
  tree: S("Shake", 0.3, 2.3, 50, 0, 0, { fixed: true }),
  lamp: S("Rattle", 0.2, 2.4, 50, 0, 0, { fixed: true }),
  bush: S("Rustle", 0.8, 0.8, 50, 0, 0, { fixed: true, noise: 6 }),
  water: S("Splash", 0, 0.6, 50, 0, 0, { fixed: true }),
  bell: S("Ring bell", 0.1, 1.2, 50, 0, 0, { fixed: true }),
  wall: S("Knock", 0, 2, 50, 0, 0, { fixed: true }),
  pigeons: S("Scatter", 0.7, 0.4, 50, 0, 0, { fixed: true }),
  fart: S("Fart", 0, 0, 0, 0, 0, { fixed: true }),
};
/** Every kind, for whoever needs one card (or picture) for each. */
export const PROP_KINDS = Object.keys(KINDS) as PropKind[];

export type Spot = { id: number; kind: PropKind; x: number; z: number; a: number };
export const SPOTS: Spot[] = [];
const put = (kind: PropKind, list: [number, number][]) => { for (const [x, z] of list) SPOTS.push({ id: SPOTS.length, kind, x, z, a: +(((SPOTS.length * 2.4) % 6.28) - 3.14).toFixed(2) }); };
// Beside the walks, never on them (tests/props.test.ts checks them all): the front gate, the avenue, the fountain, the snack stand and the Midway.
// (a can at the end of every bench; the first one's at the other end, clear of a tree)
put("trashcan", [...LAYOUT.benches.map(([x, z], i): [number, number] => (i ? [+(x + 1.6).toFixed(2), z] : [-8.4, 10.3])), [-6.9, 17.7], [6.6, -1.5], [23.1, -9.6]]);
put("sign", [[-1.2, 40.8], [-13.2, 34.8], [1.5, 25.5], [-9.6, 17.4], [-3.1, 7.58], [13.5, 9], [2.4, -4.5], [21.3, -12.9]]);
put("pot", [[-7.05, 39.75], [-13.2, 37.2], [10.8, 34.8], [-5.1, 32.4], [-1.2, 26.7], [1.5, 15], [10.5, 9], [0, 9.02], [-1.82, 2.23], [3, -10.5]]);
put("stroller", [[6, 40.5], [-5.1, 36.6], [1.2, 28.8], [1.2, 17.7], [-10.5, 9], [7.5, 6]]);
put("hotdogcart", [[7.2, 34.8], [-3.9, 15.9], [6.9, -10.8]]);
put("balloon", [[-10.2, 34.8], [4.2, 34.8], [-1.8, 20.4], [12, 12], [-7.5, 7.5], [-1.5, -3], [17.7, -10.5]]);
put("bunch", [[5.2, 22.6]]);
put("cone", [[1.2, 40.8], [-8.1, 36.9], [-7.2, 34.8], [1.2, 20.4], [6.6, 9], [2.4, 1.5], [3.6, -13.2]]);
put("barrel", [[13.5, 38.1], [-9.9, 6], [3.9, -7.2], [13.5, -12.9]]);
put("ballbin", [[13.5, 36], [11.7, -10.2]]);
put("gumball", [[-2.7, 23.7], [4.2, 10.5], [13.3, -10]]);
put("cards", [[-1.2, 30.6], [4.2, 18.3], [-7.5, 4.2], [9, -13.5]]);
put("suitcase", [[13.5, 40.8], [-3, 39], [3.3, 20.4], [3.1, 7.58]]);
put("boxes", [[9.9, 41.1], [18.3, -12.9], [10.5, -15]]);
put("crate", [[-13.8, 39.9], [-2.4, 32.7], [4.2, 16.2], [-13.2, 9.3], [4.5, 0], [21, -10.5]]);
put("bench", LAYOUT.benches as [number, number][]);
export const BENCH = { w: 2, d: 0.7 };
put("tree", LAYOUT.climb.trees as [number, number][]);
put("lamp", LAYOUT.lamps as [number, number][]);
put("bush", LAYOUT.bushes as [number, number][]);
const fountainAt = LAYOUT.buildings.find((q) => q.name === "Fountain")!.at;
put("water", [[fountainAt[0], fountainAt[1]], [DUCKS.x, DUCKS.z], LAYOUT.terrain.lake_low as [number, number]]);
put("bell", [[-8.2, 14.4], [8, 20.3]]); // the snack stand's counter and the ticket window
const WALLS = boxes.filter((q) => ["stand", "booth", "giftshop", "shed", "monkeyhouse", "house"].includes(q.kind));
put("wall", WALLS.map((q): [number, number] => [q.x, q.z]));
// Where the walks cross and nothing can stand: people stroll through them, and they come back.
put("pigeons", [[0.2, 35.4], [-0.4, 22], [0.3, 13], [5.2, 3.2], [-4.9, 12.7], [9.6, 38.7], [19.2, -11.6], [1.5, 38.6]]);
export const LOOSE = 1000; // ids of what fell out of other things
const LAKE = boxes.find((q) => q.kind === "water")!, FOUNTAIN_BOX = boxes.find((q) => q.kind === "fountain")!, WALL0 = SPOTS.findIndex((q) => q.kind === "wall");

/** Crates and carts are boxes like the rest of the park, so they can be climbed and stood on; they're kept where the world says. */
const climbs = SPOTS.filter((q) => KINDS[q.kind].climb).map((q) => { const k = KINDS[q.kind], bx: Box = { ...b(`prop-${q.id}`, "prop", q.x, q.z, k.r * 2, k.r * 2, k.h), dyn: "prop" }; boxes.push(bx); return { q, bx }; });
export function placeProps(w: World) {
  for (const { q, bx } of climbs) { const p = w.props.length ? w.props.find((o) => o.id === q.id) : undefined; bx.x = p?.x ?? q.x; bx.z = p?.z ?? q.z; }
}

// ---------- asking about them ----------
/** The thing at this spot as it is now: its entry in w.props, or its spot if nothing's happened to it. */
export const propNow = (w: World, q: Spot): Prop | Spot => w.props.find((p) => p.id === q.id) ?? q;
const stateOf = (p: Prop | Spot) => ("st" in p ? p.st : AWAY); // (at home is standing)
/** Everything loose, wherever it is now. */
function* all(w: World): Generator<Prop | Spot> {
  const out = new Set<number>(); for (const p of w.props) { out.add(p.id); if (!KINDS[p.kind].fixed) yield p; }
  for (const q of SPOTS) if (!out.has(q.id) && !KINDS[q.kind].fixed) yield q;
}
/** How much is resting within r of (x, z): loose things that aren't moving, and any raccoons given (1 each, on the ground there or on top
 *  of something). For buttons, levers and lids that something heavy can hold down: a crate is 3, a hot-dog cart 4, a barrel 2.5. */
export function weightAt(w: World, x: number, z: number, r: number, raccoons: readonly Carrier[] = []): number {
  let sum = 0;
  for (const p of all(w)) if ((stateOf(p) === AWAY || stateOf(p) === DOWN) && dist(p.x, p.z, x, z) <= r + KINDS[p.kind].r * 0.5) sum += KINDS[p.kind].mass;
  for (const q of raccoons) if (!q.caught && !q.sewer && !q.ride && q.y < 1.2 && dist(q.x, q.z, x, z) <= r) sum += 1;
  return sum;
}
/** How far (x, z) is from the edge of a thing. */
export function edgeDist(p: Prop | Spot, x: number, z: number): number {
  if (p.kind === "bench") return Math.hypot(Math.max(0, Math.abs(x - p.x) - BENCH.w / 2), Math.max(0, Math.abs(z - p.z) - BENCH.d / 2));
  if (p.kind === "wall") { const q = WALLS[p.id - WALL0]; return Math.hypot(Math.max(0, Math.abs(x - q.x) - q.w / 2), Math.max(0, Math.abs(z - q.z) - q.d / 2)); }
  if (p.kind === "water") {
    if (p.x === FOUNTAIN_BOX.x && p.z === FOUNTAIN_BOX.z) return Math.max(0, dist(x, z, p.x, p.z) - FOUNTAIN_BOX.w / 2);
    if (p.x === DUCKS.x && p.z === DUCKS.z) return Math.max(0, dist(x, z, p.x, p.z) - DUCKS.r);
    if (Math.abs(x - LAKE.x) > LAKE.w / 2 + 2 || Math.abs(z - LAKE.z) > LAKE.d / 2 + 2) return 99;
    let d = 99; const P = LAKE.poly!; for (let i = 0, j = P.length - 1; i < P.length; j = i++) d = Math.min(d, segDist(x, z, P[j][0], P[j][1], P[i][0], P[i][1]));
    return d;
  }
  return Math.max(0, dist(x, z, p.x, p.z) - KINDS[p.kind].r);
}
/** Can it be messed with just now? */
export function ready(p: Prop | Spot): boolean {
  if (!KINDS[p.kind].word || p.kind === "fart") return false;
  const st = stateOf(p); if (!("st" in p) || st === AWAY) return !("n" in p) || p.kind !== "bunch" || p.n > 0;
  return st === DOWN && !!KINDS[p.kind].rolls; // (what's on its side but round can be sent rolling again)
}
/** What the button says beside it. */
export const wordFor = (p: Prop | Spot) => (stateOf(p) === DOWN ? "Roll" : KINDS[p.kind].word);
/** The nearest thing to mess with from here: what you're facing counts as a little nearer. */
export function propInReach(w: World, r: { x: number; y: number; z: number; facing: number }, t: Tunables): Prop | Spot | null {
  let best: Prop | Spot | null = null, bd = Infinity;
  const look = (p: Prop | Spot, fixed: boolean) => {
    if (r.y > KINDS[p.kind].h + 0.1 || !ready(p)) return; // (up on top of it, or past its top)
    if (Math.abs(p.x - r.x) > 12 && p.kind !== "water") return;
    const d = edgeDist(p, r.x, r.z); if (d > (p.kind === "wall" ? 0.6 : p.kind === "bush" ? 0.5 : t.mischief_reach)) return;
    const turn = Math.abs(angDiff(fatan2(p.x - r.x, p.z - r.z), r.facing)), k = d + turn * 0.18 + (fixed ? 0.35 : 0) + (p.kind === "wall" ? 0.6 : 0);
    if (k < bd) { bd = k; best = p; }
  };
  const out = new Set<number>(); for (const p of w.props) { out.add(p.id); look(p, !!KINDS[p.kind].fixed); }
  for (const q of SPOTS) if (!out.has(q.id)) look(q, !!KINDS[q.kind].fixed);
  return best;
}

// ---------- the lie of the land ----------
/** e to the minus x, near enough, with nothing but arithmetic (the same on every phone). */
const fall = (x: number) => { let v = 1 + x / 64; for (let i = 0; i < 6; i++) v *= v; return 1 / v; };
const T0 = LAYOUT.terrain;
function height(x: number, z: number) {
  const r = T0.ridge, ex = (x - r.at[0]) / r.sx, ez = (z - r.at[1]) / r.sz;
  return r.h * fall((ex * ex + ez * ez) / 2) + T0.slope.per_m_x * x + T0.slope.per_m_north * (25 - z) * (z > 25 ? 0.35 : 1) + T0.ripple * fsin(0.33 * x + 1) * fcos(0.27 * z) + 0.25 * fsin(0.15 * x - 0.21 * z);
}
/** Which way is down, and how steeply (rise over run). The plazas are level. The hills as drawn: render/terrain.ts. */
export function downhill(x: number, z: number): { x: number; z: number } {
  if (dist(x, z, 0, 5) < 8.5 || dist(x, z, 0, 17) < 7) return { x: 0, z: 0 };
  const e = 0.5; return { x: height(x - e, z) - height(x + e, z), z: height(x, z - e) - height(x, z + e) };
}

// ---------- making things happen ----------
const mm = (v: number) => Math.round(v * 1000) / 1000;
/** An officer in earshot comes to look, if it was loud; but not at every single thing: one errand at a time. */
export function racket(w: World, x: number, z: number, radius: number, tick: number, t: Tunables) {
  if (!radius || tick < w.hush) return;
  const before = w.ev.heard; alertGuard(w, x, z, t, radius);
  if (w.ev.heard > before) w.hush = tick + Math.round(t.mischief_hush_time * t.ticksPerSecond);
}
const count = (w: World) => w.props.reduce((n, p) => n + (p.st === MOVING || p.st === WHIZZ ? 1 : 0), 0);
function entry(w: World, q: Prop | Spot, by: number): Prop {
  if ("st" in q) return q;
  const p: Prop = { id: q.id, kind: q.kind, x: q.x, z: q.z, a: q.a, vx: 0, vz: 0, st: AWAY, t: 0, by, n: q.kind === "bunch" ? BUNCH : 0 };
  w.props.push(p); return p;
}
export const BUNCH = 6; // balloons on the seller's stand
/** Something new on the ground. */
export function spill(w: World, kind: PropKind, x: number, z: number, st: number, by: number, vx = 0, vz = 0, a = 0): Prop | null {
  if (w.props.length >= 60) return null;
  let id = LOOSE; while (w.props.some((p) => p.id === id)) id++;
  const p: Prop = { id, kind, x: mm(x), z: mm(z), a: mm(a), vx: mm(vx), vz: mm(vz), st, t: 0, by, n: 0 };
  w.props.push(p); return p;
}
/** Shove a thing along (dx, dz), k times as hard as usual. Anything may call this: a raccoon, another thing, a runaway cart. wind: ticks
 *  of teetering before it goes. */
export function shove(w: World, q: Prop | Spot, dx: number, dz: number, k: number, by: number, tick: number, t: Tunables, wind = 0): void {
  const spec = KINDS[q.kind], d = fsqrt(dx * dx + dz * dz) || 1, ux = dx / d, uz = dz / d;
  if (spec.fixed || !spec.word) return;
  const p = entry(w, q, by), was = p.st;
  p.by = by; p.t = -wind; p.a = mm(fatan2(ux, uz));
  if (p.kind === "balloon") { p.st = WHIZZ; p.vx = mm(ux * spec.speed); p.vz = mm(uz * spec.speed); return; }
  if (p.kind === "bunch") { if (p.n > 0) p.n--; p.st = p.n ? AWAY : GONE; racket(w, p.x, p.z, spec.noise!, tick, t); for (const gu of near(w, p.x, p.z, 4)) startleGuest(w, gu, p.x, p.z, t); return; }
  if (p.kind === "cards") { p.st = AWAY; p.n++; return; }
  if (p.kind === "gumball") { p.st = AWAY; racket(w, p.x, p.z, spec.noise!, tick, t); if (!w.props.some((o) => o.kind === "gumballs" && dist(o.x, o.z, p.x, p.z) < 2.5)) spill(w, "gumballs", p.x + ux * 1.3, p.z + uz * 1.3, DOWN, by); return; }
  if (p.kind === "bench") {
    p.st = DOWN; racket(w, p.x, p.z, spec.noise!, tick, t);
    for (const gu of w.guests) if (edgeDist(p, gu.x, gu.z) < 0.9 && gu.startled === 0) { slipGuest(w, gu, p.x, p.z, t, true); w.ev.trips++; }
    return;
  }
  if (count(w) > t.props_moving_max) { p.st = spec.falls ? DOWN : AWAY; return; } // (enough rolling about already: it just falls over)
  const v = Math.min(t.prop_speed_max, spec.speed * k);
  p.st = MOVING; p.vx = mm(ux * v); p.vz = mm(uz * v);
  if (spec.falls && was !== DOWN) racket(w, p.x, p.z, spec.noise ?? 0, tick, t);
  if (p.kind === "ballbin" && was !== DOWN) for (let i = 0; i < 3; i++) { const a = fatan2(ux, uz) + (i - 1) * 0.55; spill(w, "beachball", p.x + fsin(a) * 0.8, p.z + fcos(a) * 0.8, MOVING, by, fsin(a) * (3 + i * 0.6), fcos(a) * (3 + i * 0.6), a); }
}
/** Shake, ring, splash: nothing moves for good. Returns false while it's still going from last time. */
export function jiggle(w: World, q: Prop | Spot, by: number, x = q.x, z = q.z): Prop | null {
  if ("st" in q) return null;
  const p = entry(w, q, by); p.st = FX; p.x = mm(x); p.z = mm(z); return p;
}
const near = (w: World, x: number, z: number, r: number) => w.guests.filter((g) => dist(g.x, g.z, x, z) < r);
/** Send a guest somewhere for a bit (away from a smell, over to a noise). They go back to what they were doing after. */
export function sendGuest(gu: Guest, x: number, z: number, secs: number, hurry: number, t: Tunables) {
  if (gu.lure === -2) return; // (diving for candy)
  if (gu.goT === undefined && !gu.back && gu.lure < 0) { gu.rx = gu.x; gu.rz = gu.z; }
  gu.lure = -1; gu.goT = Math.round(secs * t.ticksPerSecond); gu.goX = mm(x); gu.goZ = mm(z); gu.goV = hurry;
}
/** Something big is coming through at (x, z) going (vx, vz): anyone in the way leaps aside, unhurt. */
export function leapClear(w: World, x: number, z: number, vx: number, vz: number, r: number, t: Tunables) {
  const v = fsqrt(vx * vx + vz * vz) || 1, ux = vx / v, uz = vz / v;
  for (const gu of w.guests) {
    const ex = gu.x - x, ez = gu.z - z, ahead = ex * ux + ez * uz, side = ex * uz - ez * ux;
    if (ahead < -0.3 || ahead > r + 1.5 || Math.abs(side) > r + 0.3 || gu.startled > 0 || (gu.goT ?? 0) > 0) continue;
    const s = side >= 0 ? 1 : -1; sendGuest(gu, gu.x + uz * s * 1.8, gu.z - ux * s * 1.8, 0.7, 3.4, t); w.ev.startles++;
  }
}
/** Anything heavy ploughing through: knocks every loose thing within r of (x, z) the way it's going. Returns how many. */
export function bowl(w: World, x: number, z: number, vx: number, vz: number, r: number, by: number, tick: number, t: Tunables, skip = -1): number {
  const v = fsqrt(vx * vx + vz * vz); if (v < 0.5) return 0;
  let n = 0;
  for (const p of [...all(w)]) {
    if (p.id === skip || stateOf(p) !== AWAY || KINDS[p.kind].speed === 0 || (p.kind === "beachball" && v < 1)) continue;
    const ex = p.x - x, ez = p.z - z, d = fsqrt(ex * ex + ez * ez); if (d > r + KINDS[p.kind].r) continue;
    // Off to the side it's hit: between the way the big thing's going and the way out.
    const ox = d > 0.01 ? ex / d : vx / v, oz = d > 0.01 ? ez / d : vz / v;
    shove(w, p, vx / v + ox * 0.6, vz / v + oz * 0.6, Math.min(1.4, v / Math.max(1, KINDS[p.kind].speed)), by, tick, t); n++;
  }
  return n;
}

/** Whoever this moving thing has run into goes down (or jumps, if it's only a cone). Returns how many. */
function runInto(w: World, p: Prop, v: number, raccoons: Carrier[], tick: number, t: Tunables): number {
  const spec = KINDS[p.kind], at = (q: { x: number; z: number }, m = 0.25) => dist(q.x, q.z, p.x, p.z) < spec.r + m; let n = 0;
  for (const gu of w.guests) if (gu.startled === 0 && at(gu)) { if (spec.trips && v > t.prop_trip_speed) { slipGuest(w, gu, p.x, p.z, t, true); w.ev.trips++; } else if (gu.calm === 0) startleGuest(w, gu, p.x, p.z, t); else continue; n++; }
  if (!spec.trips || v <= t.prop_trip_speed) return n;
  for (const g of w.guards) if (at(g) && !["slip", "dunk", "brawl", "bag"].includes(g.mode) && !(g.mode === "snack" && g.timer > 0)) { slipGuard(w, g, raccoons, tick, t); w.ev.trips++; n++; }
  if (at(w.owner) && w.owner.mode !== "shocked") { slipOwner(w, tick, t); w.ev.trips++; n++; }
  for (const c of w.crew) if (at(c) && c.mode !== "slip") { slipWorker(w, c, tick, t); w.ev.slips++; w.ev.trips++; n++; }
  return n;
}

/** Slippery spills: everyone goes down in one at most once, and it's trodden away after a few. */
function slippery(w: World, p: Prop, raccoons: Carrier[], tick: number, t: Tunables): boolean {
  const r = KINDS[p.kind].r, hit = (p.hit ??= []), at = (q: { x: number; z: number }, key: string) => dist(q.x, q.z, p.x, p.z) < r && !hit.includes(key) && !!hit.push(key);
  for (const g of w.guards) if (!["slip", "dunk", "brawl"].includes(g.mode) && !(g.mode === "snack" && g.timer > 0) && at(g, `o${g.id}`)) { slipGuard(w, g, raccoons, tick, t); w.ev.trips++; }
  if (w.owner.mode !== "shocked" && at(w.owner, "p")) { slipOwner(w, tick, t); w.ev.trips++; }
  for (const gu of w.guests) if (gu.startled === 0 && at(gu, `g${gu.id}`)) { slipGuest(w, gu, p.x, p.z, t, true); w.ev.trips++; }
  return hit.length >= t.spill_slips || p.t > t.spill_time * t.ticksPerSecond;
}

/** Each tick, on the host. */
export function stepProps(w: World, raccoons: Carrier[], tick: number, t: Tunables) {
  const tps = t.ticksPerSecond;
  // A running raccoon bowls over what's light; a beach ball goes whenever it's walked into.
  for (const r of raccoons) {
    if (r.caught || r.sewer || r.ride || r.climb || r.y > 0.5) continue;
    const v = fsqrt(r.vx * r.vx + r.vz * r.vz) * tps; if (v < 1.5) continue;
    if (v > t.prop_bowl_speed) for (const q of SPOTS) if (q.kind === "pigeons" && dist(q.x, q.z, r.x, r.z) < 1) jiggle(w, propNow(w, q), r.id);
    for (const p of [...all(w)]) if (KINDS[p.kind].light && stateOf(p) === AWAY && (p.kind === "beachball" || v > t.prop_bowl_speed) && dist(p.x, p.z, r.x, r.z) < KINDS[p.kind].r + t.raccoon_radius) shove(w, p, r.vx + (p.x - r.x) * 0.05, r.vz + (p.z - r.z) * 0.05, Math.min(1, v / 5), r.id, tick, t);
  }
  if (!w.props.length) return;
  const gone: Prop[] = [];
  for (const p of [...w.props]) {
    const spec = KINDS[p.kind]; p.t++;
    if (p.st === FX) { if (p.t > (p.kind === "pigeons" ? t.pigeon_time : t.prop_shake_time) * tps) gone.push(p); continue; }
    if (p.kind === "gumballs" || p.kind === "splat") { if (slippery(w, p, raccoons, tick, t)) gone.push(p); continue; }
    if (p.t <= 0) continue; // teetering
    if (p.st === WHIZZ) { // round and round the plaza, making a rude noise
      const a = fatan2(p.vx, p.vz) + (0.05 + 0.13 * fsin(p.t * 0.11 + p.id)), v = spec.speed * (1.15 - 0.4 * (p.t / (t.balloon_whizz_time * tps)));
      p.vx = mm(fsin(a) * v); p.vz = mm(fcos(a) * v); p.a = mm(a);
      const x = p.x + p.vx / tps, z = p.z + p.vz / tps; if (insidePark(x, z)) { p.x = mm(x); p.z = mm(z); } else { p.vx = -p.vx; p.vz = -p.vz; }
      for (const gu of w.guests) if (gu.calm === 0 && gu.startled === 0 && dist(gu.x, gu.z, p.x, p.z) < 0.9) startleGuest(w, gu, p.x, p.z, t);
      if (p.t > t.balloon_whizz_time * tps) { p.st = GONE; p.vx = p.vz = 0; }
      continue;
    }
    if (p.st === MOVING) { roll(w, p, raccoons, tick, t); continue; }
    // At rest: put back once nobody's by to see it, or after a good while whatever.
    if (p.t % 30 !== 0) continue;
    const q = SPOTS[p.id] as Spot | undefined, clear = raccoons.every((r) => r.caught || (dist(r.x, r.z, p.x, p.z) > t.prop_back_range && (!q || dist(r.x, r.z, q.x, q.z) > t.prop_back_range)));
    const on = spec.climb && raccoons.some((r) => (r.y > 0.3 && dist(r.x, r.z, p.x, p.z) < 1.5) || (q && dist(r.x, r.z, q.x, q.z) < 1.2)); // (somebody's on it, or where it goes)
    if ((p.t > t.prop_back_time * tps && clear) || (p.t > t.prop_back_max * tps && !on && !spec.climb)) gone.push(p);
  }
  if (gone.length) w.props = w.props.filter((p) => !gone.includes(p));
}

function roll(w: World, p: Prop, raccoons: Carrier[], tick: number, t: Tunables) {
  const tps = t.ticksPerSecond, spec = KINDS[p.kind]; let v = fsqrt(p.vx * p.vx + p.vz * p.vz);
  if (spec.rolls) { // downhill it picks up speed; a gentle slope won't start it, only keep it going
    const g = downhill(p.x, p.z); p.vx += (g.x * t.prop_slope_pull) / tps; p.vz += (g.z * t.prop_slope_pull) / tps;
    v = fsqrt(p.vx * p.vx + p.vz * p.vz);
  }
  const slow = Math.max(0, v - (spec.drag * (p.t > t.prop_roll_time * tps ? 6 : 1)) / tps), k = v > 0 ? Math.min(slow, t.prop_speed_max) / v : 0; p.vx *= k; p.vz *= k; v = Math.min(slow, t.prop_speed_max);
  if (v < 0.12) return rest(w, p);
  // One axis at a time, bouncing off whatever's in the way.
  const free = (x: number, z: number) => insidePark(x, z) && (walkerClear(x, z, 0.3) || spec.r < 0.3) && walkerClearExact(x, z, spec.r) && !climbs.some(({ q, bx }) => q.id !== p.id && overlapsXZ(x, z, spec.r, bx)) && !(spec.climb && raccoons.some((r) => !r.sewer && r.y < 0.3 && overlapsXZ(r.x, r.z, t.raccoon_radius, { ...climbs[0].bx, x, z, w: spec.r * 2, d: spec.r * 2 })));
  const x0 = p.x, z0 = p.z; let bumped = false;
  if (free(p.x + p.vx / tps, p.z)) p.x += p.vx / tps; else { p.vx *= -t.prop_bounce; bumped = true; }
  if (free(p.x, p.z + p.vz / tps)) p.z += p.vz / tps; else { p.vz *= -t.prop_bounce; bumped = true; }
  p.x = mm(p.x); p.z = mm(p.z); p.vx = mm(p.vx); p.vz = mm(p.vz);
  if (spec.climb) for (const r of raccoons) if (r.grounded && Math.abs(r.y - spec.h) < 0.06 && overlapsXZ(r.x, r.z, 0.17, { ...climbs[0].bx, x: x0, z: z0, w: spec.r * 2, d: spec.r * 2 })) { r.x += p.x - x0; r.z += p.z - z0; } // all aboard
  if (bumped && v > 1.2) { racket(w, p.x, p.z, spec.noise ?? 0, tick, t); crash(w, p, v); }
  // Other things, and people.
  const hits = bowl(w, p.x, p.z, p.vx * shareTo(p), p.vz * shareTo(p), spec.r, p.by, tick, t, p.id) + runInto(w, p, v, raccoons, tick, t);
  if (hits) { p.vx = mm(p.vx * t.prop_hit_keep); p.vz = mm(p.vz * t.prop_hit_keep); if (v > 1.2) crash(w, p, v); }
}
/** How much of its speed something light can pass on. */
const shareTo = (p: Prop) => Math.min(1, 0.35 + KINDS[p.kind].mass * 0.35);
/** What a good hard knock shakes out of it, once. */
function crash(w: World, p: Prop, v: number) {
  if (p.kind === "hotdogcart" && p.n < 1) { p.n = 1; for (const s of [-1, 1]) dropFood(w, "corndog", p.x, 1.1, p.z, s * 1.6 + p.vx * 0.3, 3.2, -s * 1.2 + p.vz * 0.3, true); for (const it of w.items.slice(-2)) it.quiet = true; }
  if (p.kind === "suitcase") p.n = 1; // (it bursts open)
  if (p.kind === "stroller" && v > 2) p.n = 1;
}
function rest(w: World, p: Prop) {
  p.vx = p.vz = 0; const spec = KINDS[p.kind], q = SPOTS[p.id];
  p.st = spec.falls || ((p.kind === "stroller" || p.kind === "suitcase") && p.n) ? DOWN : AWAY; p.t = 0;
  if (p.st === AWAY && !p.n && q && dist(p.x, p.z, q.x, q.z) < 0.05) w.props = w.props.filter((o) => o !== p);
}

/** Somebody tidying up: stood on its feet again, where it lies. */
export function standUp(w: World, p: Prop) {
  const q = SPOTS[p.id];
  if (!q || dist(p.x, p.z, q.x, q.z) < 1.2) { w.props = w.props.filter((o) => o !== p); w.ev.tidied++; return; }
  p.st = AWAY; p.t = 0; p.n = 0; w.ev.tidied++;
}
/** The nearest thing lying about that a worker at (x, z) would bother with. */
export function untidy(w: World, x: number, z: number, t: Tunables): Prop | null {
  let best: Prop | null = null, bd = t.crew_tidy_range;
  for (const p of w.props) if (p.st === DOWN && p.t > t.prop_lie_time * t.ticksPerSecond && !KINDS[p.kind].fixed) { const d = dist(x, z, p.x, p.z); if (d < bd) { bd = d; best = p; } }
  return best;
}

/** Raccoons don't walk through standing things (boxes, crates and carts, look after themselves). Slides them round the outside,
 *  but never into a wall: with no room to go round, they squeeze past. */
export function bumpProps(w: World, r: Carrier, sprint: boolean, t: Tunables) {
  if (r.y > 1.4) return;
  for (const p of all(w)) {
    const spec = KINDS[p.kind]; if (!spec.solid || stateOf(p) !== AWAY || r.y > spec.h - 0.1 || (sprint && spec.light)) continue;
    const ex = r.x - p.x, ez = r.z - p.z, need = spec.r + t.raccoon_radius * 0.8; if (Math.abs(ex) >= need || Math.abs(ez) >= need) continue;
    const d = fsqrt(ex * ex + ez * ez); if (d >= need) continue;
    // Straight at it: a little to one side, so you go round rather than stop dead.
    const a = (d > 0.001 ? fatan2(ex, ez) : r.facing) + (sprint || r.vx || r.vz ? 0.08 : 0), x = p.x + fsin(a) * need, z = p.z + fcos(a) * need;
    if (walkerClearExact(x, z, t.raccoon_radius * 0.92)) { r.x = x; r.z = z; }
  }
}
