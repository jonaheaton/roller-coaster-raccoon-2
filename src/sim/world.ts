// The park's people and things: guests, Officer Barb, food that flies, coins and pranks.
// Pure and deterministic like the rest of src/sim: its random numbers come from a seed
// kept inside the world itself, so the host can send the whole world to the guest phone.
import { type MoverState, createMovers } from "./movers";
import { type OwlState, createOwl } from "./nightowl";
import { type ZooState, ZOO, createZoo, inBearPit, inPool, inYard } from "./zoo";
import { tagCatch, tagRelease, zooChitter } from "./zoo-life";
import { type FestState, FEST, createFest, festHit, ballHome } from "./festival";
import { fatan2, fcos, fsin, fsqrt } from "./fmath";
import type { Tunables } from "./tunables";
import { type Crowd, type CrowdDay, createCrowd, routinePos } from "./crowd";
import { type MoodState, createMoods, stepMoods } from "./moods";
import { parkHours } from "./schedule";
import { type MessState, type Popper, createMesses, createPopper, stepPopper, stepBalloons, stepBusy, RIDERS, paceShare, slipKey, slipsIn, lather, stepDucks, stepFoam, stepMesses } from "./messes";
import { type Worker, createCrew, crewHears, slipWorker, stepCrew } from "./crew";
import { type Prop, stepProps } from "./props";
import { stepMischief } from "./mischief";
import WEEK from "./crowd-week.json";
import { blocksWalker, clamp, inPoly, itemReach, lineOfSight, overlapsXZ, standingOn, supportAt, walkerClear, walkerClearExact } from "./geom";
import { type Box, BACKLOT, LAYOUT, boxes, inPlay, insidePark, smoothCurve } from "./level";
import { type Pocketed, fits, isPocketed, stow, unstow } from "./pockets";
import { type Att, type Extra, BINS, attractionGrab, createAtt, dropKeys, hiddenFrom, inFoodCourt, isDark, manholeGrab, ringCatch, stepAttractions } from "./attractions";

/** Where things are in the park for the pranks (from the layout). */
const fountainAt = LAYOUT.buildings.find((b) => b.name === "Fountain")!.at, boothAt = LAYOUT.buildings.find((b) => b.name.startsWith("Tickets"))!.at, carouselAt = LAYOUT.rides.find((r) => r.kind === "carousel")!.at;
const BOOTH = { x: boothAt[0], z: boothAt[1] };
export const FOUNTAIN = { x: fountainAt[0], z: fountainAt[1], reach: 1.9 }; // the top basin hangs over this circle
export const CAROUSEL = { x: carouselAt[0], z: carouselAt[1], platform: 3.5, y: 0.5, ring: 3.95 }; // ring: where a person can walk round it
export const COAT_HOOK = { x: BOOTH.x + 0.8, y: 0.9, z: BOOTH.z - 1.45 }; // on the ticket booth's back door (plaza side)
export const TICKET_WINDOW = { x: BOOTH.x, z: BOOTH.z + 1.6 }; // the booth's front window (south side)
export const OPERATOR = { x: LAYOUT.coaster_entrance.operator[0], z: LAYOUT.coaster_entrance.operator[1] }; // at the coaster entrance

// ---------- the walking network ----------
// Built from the paths in park-layout.json: points about every 4 m along each path, joined in
// order, plus links between paths that pass close to each other with nothing in the way.
// tests/world.test.ts checks every link is clear of obstacles.
type Spot = "food" | "bench" | "queue" | "booth" | "look";
export const WAYPOINTS: { x: number; z: number; spot?: Spot; path: number; staff?: boolean }[] = [];
export const EDGES: [number, number][] = [];
{
  const addEdge = (a: number, b: number) => { if (a !== b && !EDGES.some(([x, y]) => (x === a && y === b) || (x === b && y === a))) EDGES.push([a, b]); };
  const near = (x: number, z: number, r: number) => WAYPOINTS.findIndex((p) => Math.hypot(p.x - x, p.z - z) < r);
  LAYOUT.paths.forEach((pth, pi) => {
    const staff = !!(pth as { staff?: boolean }).staff; // the backlot: officers only
    const pts = smoothCurve(pth.pts, !!pth.closed, 4);
    let prev = -1;
    for (const [x, z] of pts) {
      let k = near(x, z, 1.5);
      if (k < 0) { WAYPOINTS.push({ x, z, path: pi, staff }); k = WAYPOINTS.length - 1; }
      if (prev >= 0) addEdge(prev, k);
      prev = k;
    }
    if (pth.closed) addEdge(prev, near(pts[0][0], pts[0][1], 1.5));
  });
  // Links between nearby points of different paths (crossings and junctions).
  for (let a = 0; a < WAYPOINTS.length; a++) for (let b = a + 1; b < WAYPOINTS.length; b++) {
    const A = WAYPOINTS[a], B = WAYPOINTS[b];
    if (A.path !== B.path && Math.hypot(A.x - B.x, A.z - B.z) < 4.5 && clearWalkExact(A.x, A.z, B.x, B.z)) addEdge(a, b);
  }
  const mark = (x: number, z: number, spot: Spot) => { let best = 0; WAYPOINTS.forEach((p, i) => { if (Math.hypot(p.x - x, p.z - z) < Math.hypot(WAYPOINTS[best].x - x, WAYPOINTS[best].z - z)) best = i; }); WAYPOINTS[best].spot = spot; };
  mark(LAYOUT.snack.at[0] + 1, LAYOUT.snack.counter_z + 2.4, "food");
  mark(BOOTH.x, BOOTH.z - 2.4, "booth");
  mark(LAYOUT.coaster_entrance.queue_spot[0], LAYOUT.coaster_entrance.queue_spot[1], "queue");
  for (const [x, z] of LAYOUT.benches) mark(x, z + 1.2, "bench");
  for (const [x, z] of [[16, 11.5], [-18, 7.5], [-28.5, -2], [24, 4], [0, 18]] as [number, number][]) mark(x, z, "look");
  // At the zoo, guests stop to watch the animals.
  for (const p of [ZOO.poolGateOut, ZOO.bearGateOut, { x: ZOO.monkeys.x, z: ZOO.monkeys.frontZ + 3.5 }]) mark(p.x, p.z, "look");
  // On Festival Green they stop at the stage, the dunk tank and the party.
  for (const p of [{ x: FEST.stage.x + 3, z: FEST.stage.z - 4 }, { x: FEST.tank.x, z: FEST.tank.z + 3.2 }, { x: FEST.pavilion.x - 4, z: FEST.pavilion.z - 3 }]) mark(p.x, p.z, "look");
}
function clearWalkExact(ax: number, az: number, bx: number, bz: number): boolean {
  const d = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(d / 0.2));
  for (let i = 0; i <= n; i++) if (!walkerClear(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n, 0.3)) return false;
  return true;
}
const NEIGHBOURS: number[][] = WAYPOINTS.map((_, i) => EDGES.flatMap(([a, b]) => (a === i ? [b] : b === i ? [a] : [])));
const GUEST_NEIGHBOURS = NEIGHBOURS.map((ns, i) => (WAYPOINTS[i].staff ? ns : ns.filter((n) => !WAYPOINTS[n].staff)));
/** The nearest waypoint to (x, z). */
export function nearestWaypoint(x: number, z: number): number {
  let best = 0;
  WAYPOINTS.forEach((p, i) => { if (Math.hypot(p.x - x, p.z - z) < Math.hypot(WAYPOINTS[best].x - x, WAYPOINTS[best].z - z)) best = i; });
  return best;
}
/** The officers' beats, as waypoint indices in order (each loops). Barb walks the west, Dale the east. */
export const BEATS: number[][] = [LAYOUT.beats.Barb, LAYOUT.beats.Dale].map((pts) => pts.map(([x, z]) => nearestWaypoint(x, z)));
export const GUARD_NAMES = ["Officer Barb", "Officer Dale"];
/** Where a caught raccoon is let out of the animal-control van: the dumpster alley, outside the park. */
export const RELEASE = { x: LAYOUT.outside.release[0], z: LAYOUT.outside.release[1] };
export const VAN_STOPS = LAYOUT.outside.van_stops.map(([x, z]) => ({ x, z }));

// ---------- state ----------

export type Food = "corndog" | "icecream" | "popcorn";
export const FOODS: Food[] = ["corndog", "icecream", "popcorn"];
/** Anything a raccoon can carry: in its mouth, or in a pocket (pockets.ts). */
export type Thing = Food | "hat" | "coat" | "ring" | "coin" | "moneybag" | "keys" | "keycard" | "tag" | "fish" | "peel" | "ball" | "duck" | "toolbox" | "soap" | "drink" | "ketchup" | "cap" | "acorn";
export const isFood = (k: Thing | null): k is Food => k === "corndog" || k === "icecream" || k === "popcorn";

/** Mr. Pembrook's stroll round the carousel gardens (waypoint indices, loops). */
export const OWNER_LOOP = ([[10, 10], [16, 11.5], [22, 10], [24, 4], [22, -2], [16, -4], [9, -2], [5.2, 5.6]] as [number, number][]).map(([x, z]) => nearestWaypoint(x, z));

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
  goT?: number; goX?: number; goZ?: number; goV?: number; // sent somewhere (a smell, a noise): ticks left, where, and how much of a hurry (props.ts)
  laces?: number; // ticks until untied laces trip them up
  bare?: boolean; // somebody's had their hat
  ag?: number; // a crowd guest that woke up near a raccoon: its crowd index (it follows its routine, and goes back to sleep later)
};

export type Item = {
  id: number; kind: Thing;
  x: number; y: number; z: number; vx: number; vy: number; vz: number;
  flying: boolean;
  age: number; // ticks since it was dropped or flung (negative: just thrown, can't be caught yet)
  by?: number; // who threw it
  quiet?: boolean; // thrown by a guest who slipped in a mess: slipping on it brings no officer either
  aimed?: boolean; // thrown at somebody with the Mischief button: it bounces off whoever it hits
  peak?: number; // highest point of its flight (a snack dropped from way up)
};

/** Anyone who finds their way with navTo (Barb and Mr. Pembrook). */
export type Nav = {
  x: number; z: number; facing: number;
  ex: number; ez: number; esc: number;
  path: number[]; goalX: number; goalZ: number; navTick: number; direct: boolean;
  fx?: number; fz?: number; keep?: number;
};

export type OwnerMode = "stroll" | "pause" | "lured" | "shocked" | "follow" | "chasehat" | "sulk";
export type Owner = Nav & {
  mode: OwnerMode; leg: number; timer: number; hat: boolean;
  tx: number; tz: number; arrived: boolean;
  stuck: number; px: number; pz: number;
};

export type Stack = { bottom: number; top: number; coat: boolean; wobble: number; armed: boolean }; // armed: the top's stick has been let go since stacking (wobble counts only after)
export type Line = { text: string; until: number };

export type GuardMode = "patrol" | "pause" | "investigate" | "search" | "chase" | "bag" | "return" | "snack" | "slip" | "gaze" | "dunk" | "brawl"; // brawl: breaking up a fight at the food court (moods.ts); gaze: staring up at fireworks; dunk: on duty at the dunk tank (festival.ts)
export type Guard = {
  id: number; // 0 Officer Barb (west beat), 1 Officer Dale (east beat)
  x: number; z: number; facing: number; look: number; // look: head turn relative to facing (render and vision)
  mode: GuardMode;
  wp: number; // index into her beat (BEATS[id])
  timer: number; // ticks left in pause / search
  tx: number; tz: number; // where she is heading (investigate, return, chase)
  cue?: string; // why she's investigating, for her speech bubble ("bear", "penguins")
  sus: [number, number]; // suspicion of each raccoon, 0..1
  ignore: [number, number]; // ticks she ignores a raccoon she gave up on (while it stays out of reach)
  grace: [number, number];
  stare: number; // ticks spent staring at a raccoon she can't get to
  ex: number; ez: number; esc: number; // a nearby spot to walk to first when she's boxed in (no waypoint in a straight line) // ticks after a raccoon is put out at the gate when she won't notice it again
  target: number; // raccoon being chased or held in the sack, -1 if none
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
  /** The planner's guests (sim/crowd.ts). Rebuilt from the clock on each phone, never sent between phones. */
  crowd?: Crowd; crowdDay?: number; crowdHour?: number;
  dark?: boolean; // night with the park lights off: officers see much less
  props: Prop[]; hush: number; // loose things that aren't as they should be (props.ts); no officer comes to look at another before this tick
  moods?: MoodState; // hungry and angry guests, brawls (moods.ts)
  messes: MessState; popper: Popper; // the popcorn cart
  // litter and the like, until somebody fixes it (messes.ts)
  crew: Worker[]; // the cleanup crew (crew.ts; only the host runs them)
  items: Item[];
  coins: number;
  pranks: Record<PrankId, number>; // tick each prank was done, -1 if not yet
  payBy: number; // which raccoon last earned coins (for the coin burst), -1 if none
  lastPrank: PrankId | ""; // the prank that paid out last (for the toast)
  owner: Owner; // Mr. Pembrook
  guards: Guard[]; // the two officers
  van: { stop: number; tick: number };
  movers: MoverState[]; // rides and vehicles on tracks (see movers.ts)
  clock: { shift: number };
  fest: FestState; // Festival Green: the piñata, the dunk tank, the cotton-candy cloud, the fireworks (festival.ts)
  zoo: ZooState; // Wildside Zoo: gates, the lever, penguins, Bruno the bear (zoo.ts, zoo-life.ts)
  owl: OwlState; // the Night Owl coaster: riders' snacks, each raccoon's distance ridden this trip // ticks added to the park clock (tests and debugging skip ahead; see schedule.ts) // the animal-control van's last run (stop index, tick it pulled up), stop -1 if never
  stack: Stack | null; // the two raccoons stacked up (and wearing the coat?)
  ticket: boolean; // the disguised pair has bought a coaster ticket
  finale: number; // tick the coaster ride began, -1 if not yet
  say: { owner: Line; operator: Line; clerk: Line; staff: Line }; // speech bubbles
  note: Line; // a message for the players (found coins, the monitors, a camera alarm)
  att: Att; // rides, games, the backlot (see attractions.ts)
  // Counters the renderer diffs for sounds and effects.
  ev: {
    startles: number; flings: number; catches: number; snags: number; notices: number; caught: number; released: number; coinPops: number; heard: number;
    stacks: number; unstacks: number; topples: number; blown: number; hats: number; hatBack: number; lured: number; refused: number; buys: number; boards: number;
    slips: number; barbSnacks: number; sales: number;
    change: number; jackpots: number; bells: number; launches: number; doorOpens: number; alarms: number; bumps: number; bonks: number;
    whacks: number; squeaks: number; monitors: number; levers: number; manholes: number; throws: number; ringers: number; splashes: number; bursts: number; coinPicks: number; breakers: number; zaps: number; knocks: number; events: number; snatches: number; skydrops: number; peels: number; herds: number; bearOut: number; bearSnacks: number; unlocks: number; ratPanics: number; ratsMore: number; dunks: number; cotton: number; fireworks: number; tips: number; squirts: number; plugs: number; unplugs: number; repowered: number; toolsTaken: number; toolsBack: number; soaps: number; foams: number; avalanches: number; balloons: number; snagged: number;
    mischiefs: number; trips: number; farts: number; eats: number; sprays: number; hits: number; pinched: number; wets: number; tidied: number; // the Mischief button (mischief.ts, props.ts)
  };
};
export type PrankId = "snack" | "wish" | "hat" | "lost" | "ticket" | "ride"
  | "duck" | "rings" | "striker" | "moles" | "brake" | "jackpot" | "cameras" | "door" | "seesaw" | "bucket" | "blackout" | "stuck" | "hangry" | "sewer" | "rats" | "snatch" | "skydrop" | "joyride" | "monkeys" | "penguins" | "bear" | "tagged" | "pinata" | "dunk" | "cotton" | "fireworks" | "foam" | "popcorn" | "busy";
export const PRANK_IDS: PrankId[] = ["snack", "wish", "hat", "lost", "ticket", "ride", "duck", "rings", "striker", "moles", "brake", "jackpot", "cameras", "door", "seesaw", "bucket", "blackout", "stuck", "hangry", "sewer", "rats", "snatch", "skydrop", "joyride", "monkeys", "penguins", "bear", "tagged", "pinata", "dunk", "cotton", "fireworks", "foam", "popcorn", "busy"];

/** Extra raccoon fields the world uses (declared here, stored on the raccoon). */
export type Carrier = {
  x: number; y: number; z: number; facing: number; vx: number; vy: number; vz: number;
  grounded: boolean; climb: unknown; id: number;
  holding: Thing | null; pockets: Pocketed[]; caught: boolean; stun: number; lastChitterTick: number; chitters: number;
  dx: number; dz: number; airTicks: number;
} & Extra;

// ---------- deterministic random numbers kept in the world ----------

export function rand(w: World): number {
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
    pranks: Object.fromEntries(PRANK_IDS.map((id) => [id, -1])) as Record<PrankId, number>, payBy: -1, lastPrank: "",
    note: { text: "", until: 0 }, att: createAtt(), moods: createMoods(), messes: createMesses(), popper: createPopper(), crew: createCrew(), movers: createMovers(), clock: { shift: 0 }, owl: createOwl(), zoo: createZoo(), fest: createFest(),
    stack: null, ticket: false, finale: -1,
    say: { owner: { text: "", until: 0 }, operator: { text: "", until: 0 }, clerk: { text: "", until: 0 }, staff: { text: "", until: 0 } },
    owner: {
      x: WAYPOINTS[OWNER_LOOP[0]].x, z: WAYPOINTS[OWNER_LOOP[0]].z, facing: 0, mode: "stroll", leg: 1, timer: 0, hat: true,
      tx: 0, tz: 0, arrived: false, stuck: 0, px: 0, pz: 0, ex: 0, ez: 0, esc: 0, path: [], goalX: 0, goalZ: 0, navTick: 0, direct: true,
    },
    ev: {
      startles: 0, flings: 0, catches: 0, snags: 0, notices: 0, caught: 0, released: 0, coinPops: 0, heard: 0,
      stacks: 0, unstacks: 0, topples: 0, blown: 0, hats: 0, hatBack: 0, lured: 0, refused: 0, buys: 0, boards: 0,
      slips: 0, barbSnacks: 0, sales: 0,
      change: 0, jackpots: 0, bells: 0, launches: 0, doorOpens: 0, alarms: 0, bumps: 0, bonks: 0,
      whacks: 0, squeaks: 0, monitors: 0, levers: 0, manholes: 0, throws: 0, ringers: 0, splashes: 0, bursts: 0, coinPicks: 0, breakers: 0, zaps: 0, knocks: 0, events: 0, snatches: 0, skydrops: 0, peels: 0, herds: 0, bearOut: 0, bearSnacks: 0, unlocks: 0, ratPanics: 0, ratsMore: 0, dunks: 0, cotton: 0, fireworks: 0, tips: 0, squirts: 0, plugs: 0, unplugs: 0, repowered: 0, toolsTaken: 0, toolsBack: 0, soaps: 0, foams: 0, avalanches: 0, balloons: 0, snagged: 0,
      mischiefs: 0, trips: 0, farts: 0, eats: 0, sprays: 0, hits: 0, pinched: 0, wets: 0, tidied: 0,
    },
    guards: BEATS.map((beat, id) => ({ beat, id, from: id === 0 ? t.barb_start_stop : 0 })).map(({ beat, id, from }): Guard => ({
      id, x: WAYPOINTS[beat[from]].x, z: WAYPOINTS[beat[from]].z, facing: 0, look: 0, mode: "patrol", wp: (from + 1) % beat.length, timer: 0, tx: 0, tz: 0,
      sus: [0, 0], ignore: [0, 0], grace: [0, 0], stare: 0, ex: 0, ez: 0, esc: 0, target: -1, snackId: -1, lost: 0, stuck: 0, px: 0, pz: 0,
      path: [], goalX: 0, goalZ: 0, navTick: 0, direct: true,
    })),
    props: [], hush: 0,
    van: { stop: -1, tick: -1 },
  };
  // Guest 0 is the first-30-seconds guest: eating a corn dog on the entry plaza, just inside the front gate.
  const first = nearestWaypoint(LAYOUT.first_guest[0], LAYOUT.first_guest[1]);
  const starts = [first, ...Array.from({ length: 14 }, (_, k) => Math.floor(((k + 1) * WAYPOINTS.length) / 15))];
  for (let i = 0; i < t.guest_count; i++) {
    const at = starts[i % starts.length];
    const g: Guest = {
      id: i, x: WAYPOINTS[at].x + (i >= starts.length ? 0.6 : 0), z: WAYPOINTS[at].z, facing: rand(w) * 6.28, look: i % 6,
      from: at, to: at, wait: i === 0 ? Math.round(t.first_guest_wait * t.ticksPerSecond) : Math.round(rand(w) * 3 * t.ticksPerSecond),
      food: i === 0 ? "corndog" : rand(w) < 0.35 ? pick(w, FOODS) : null, bites: 0,
      startled: 0, pointing: 0, pointX: 0, pointZ: 0, calm: 0, lure: -1, lureT: 0, rx: 0, rz: 0, back: false,
    };
    g.bites = g.food ? Math.round(t.food_eat_time * t.ticksPerSecond) : 0;
    if (i === 0) { g.x = LAYOUT.first_guest[0]; g.z = LAYOUT.first_guest[1]; g.facing = Math.PI; } // facing the gate, so the corn dog is in view
    w.guests.push(g);
  }
  // The trench coat hangs on a hook by the ticket booth's back door (Lost property).
  w.items.push({ id: w.nextId++, kind: "coat", x: COAT_HOOK.x, y: COAT_HOOK.y, z: COAT_HOOK.z, vx: 0, vy: 0, vz: 0, flying: false, age: 0 });
  return w;
}

// ---------- helpers ----------

export const dist = (ax: number, az: number, bx: number, bz: number) => fsqrt((ax - bx) * (ax - bx) + (az - bz) * (az - bz));
export const angDiff = (a: number, b: number) => { let d = a - b; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };
export const turnToward = (from: number, to: number, maxStep: number) => from + clamp(angDiff(to, from), -maxStep, maxStep);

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

export function dropFood(w: World, kind: Thing, x: number, y: number, z: number, vx: number, vy: number, vz: number, flying: boolean) {
  w.items.push({ id: w.nextId++, kind, x, y, z, vx, vy, vz, flying, age: 0 });
}

/** A prank is done: note when, pay its coins (if any) and pop them over the raccoon who did it. */
export function pay(w: World, id: PrankId, tick: number, coins: number, by: number) {
  if (w.pranks[id] >= 0) return;
  w.pranks[id] = tick;
  w.lastPrank = id;
  if (coins > 0) { w.coins += coins; w.payBy = by; w.ev.coinPops++; }
}
const awardSnack = (w: World, tick: number, t: Tunables, by: number, kind: Thing) => { if (isFood(kind)) pay(w, "snack", tick, t.snack_coins, by); };

export function say(w: World, who: keyof World["say"], text: string, tick: number, secs: number, t: Tunables) {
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
  if (st.coat) { const { x: cx, z: cz } = itemReach(b.x, b.z, b.x - spot[0] * 0.6, b.z - spot[1] * 0.6, b.y + 0.1, t); dropFood(w, "coat", cx, supportAt(cx, cz, b.y + 0.1, t), cz, 0, 0, 0, false); }
  if (how === "topple") w.ev.topples++; else w.ev.unstacks++;
}

/**
 * The disguise is misbehaving (grabbing, chittering, hopping off). If Barb can see it, the
 * disguise is blown: the stack topples and her "?" jumps up. Returns true if she saw.
 */
export function misbehave(w: World, raccoons: Carrier[], t: Tunables): boolean {
  const st = w.stack;
  if (!st || !st.coat) return false;
  const seers = w.guards.filter((g) => [st.bottom, st.top].some((i) => g.grace[i] === 0 && guardSees(w, g, raccoons[i], t)));
  if (!seers.length) return false;
  for (const g of seers) {
    for (const i of [st.bottom, st.top]) g.sus[i] = Math.max(g.sus[i], t.disguise_blown_suspicion);
    g.ignore = [0, 0]; g.grace = [0, 0];
  }
  unstack(w, raccoons, t, "topple");
  w.ev.blown++;
  return true;
}

/** Tell the officers something happened at (x, z). The nearest free one in earshot goes to look. */
export function alertGuard(w: World, x: number, z: number, t: Tunables, hear = t.guard_hear_radius) {
  let best: Guard | null = null;
  for (const g of w.guards) {
    if (g.mode === "chase" || g.mode === "bag" || g.mode === "slip" || g.mode === "dunk" || g.mode === "brawl" || dist(g.x, g.z, x, z) > hear) continue;
    if (!best || dist(g.x, g.z, x, z) < dist(best.x, best.z, x, z)) best = g;
  }
  if (!best) return;
  if (best.cue === "fart" || best.cue === "hit" || best.cue === "squirt") best.cue = "";
  best.mode = "investigate";
  best.tx = x; best.tz = z;
  w.ev.heard++;
}

/** A camera alarm: the nearest free officer, however far, is radioed to go and look. Returns her name. */
export function alertGuardAnywhere(w: World, x: number, z: number): string {
  let best: Guard | null = null;
  for (const g of w.guards) {
    if (g.mode === "chase" || g.mode === "bag" || g.mode === "slip" || g.mode === "dunk" || g.mode === "brawl") continue;
    if (!best || dist(g.x, g.z, x, z) < dist(best.x, best.z, x, z)) best = g;
  }
  if (!best) return "Nobody";
  best.mode = "investigate"; best.tx = x; best.tz = z; best.path = []; best.navTick = 0;
  w.ev.heard++;
  return GUARD_NAMES[best.id];
}

// ---------- commands ----------

/** A raccoon chittered: startle nearby guests (food goes flying) and let the guard hear it. */
export function chitterAt(w: World, r: Carrier, t: Tunables, tick = 0, all: Carrier[] = []) {
  zooChitter(w, r, tick, t); // the monkeys answer back
  crewHears(w, r.x, r.z, tick, t);
  // Rescue: chitter right at an officer holding your partner in the sack, and she drops it.
  for (const g of w.guards) if (g.mode === "bag" && g.target !== r.id && dist(g.x, g.z, r.x, r.z) <= t.rescue_radius && all.length) freeFromSack(w, g, all, t);
  // Mr. Pembrook marches over to see who's making that racket (the Hat trick's lure).
  const o = w.owner;
  const inYard = !insidePark(r.x, r.z); // he won't go outside his park after a noise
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

export const startleAt = (w: World, gu: Guest, sx: number, sz: number, t: Tunables) => startle(w, gu, sx, sz, t);
/** Startled, but nobody comes to see what the fuss is about. */
export const startleGuest = (w: World, gu: Guest, sx: number, sz: number, t: Tunables) => startle(w, gu, sx, sz, t, true);
/** quiet: nobody comes to see what the fuss is about. */
function startle(w: World, gu: Guest, sx: number, sz: number, t: Tunables, quiet = false) {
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
    if (quiet) w.items[w.items.length - 1].quiet = true;
    gu.food = null;
    w.ev.flings++;
  }
  if (!quiet) alertGuard(w, sx, sz, t);
}

/** Things a round can't do without: in reach, they come before anything fixed that Grab could work (a lever, a gate, the
 *  snack crate), so nothing can swallow them. What's fixed works just as well with your paws full. */
const PRECIOUS = new Set<Thing>(["coat", "hat", "keys", "keycard", "fish"]);
/** What never ends up where nobody can get at it. (The toolbox is no story item: it doesn't come first for Grab.) */
const KEPT = new Set<Thing>([...PRECIOUS, "toolbox"]);
/** The loose thing Grab would pick up from here (index into w.items), or -1. */
function itemInReach(w: World, r: Carrier, t: Tunables, only?: Set<Thing>): number {
  const reachUp = 1.0 + (stackRole(w, r.id) === "top" ? t.stack_reach_bonus : 0);
  let best = -1, bestD = t.grab_reach;
  w.items.forEach((it, i) => {
    if (only && !only.has(it.kind)) return;
    if (isPocketed(it.kind) && !fits(r, it.kind)) return; // (got one already)
    const d = dist(it.x, it.z, r.x, r.z), dy = it.y - (r.y + 0.3);
    if (d <= bestD && dy < reachUp && dy > -1.0) { best = i; bestD = d; }
  });
  return best;
}
const SMALL = new Set<Thing>(["keys", "keycard", "tag"]);
/** Something small in reach that would go in a pocket: full paws are no trouble. */
export const pocketInReach = (w: World, r: Carrier, t: Tunables) => itemInReach(w, r, t, SMALL) >= 0;
/** Free paws, and a mechanic's toolbox is what Grab would pick up. */
export const toolboxInReach = (w: World, r: Carrier, t: Tunables) => !r.holding && w.items[itemInReach(w, r, t)]?.kind === "toolbox";
/** Free paws and a story item in reach: Grab picks that up, whatever else is here. */
export const preciousInReach = (w: World, r: Carrier, t: Tunables) => !r.holding && itemInReach(w, r, t, PRECIOUS) >= 0;
/** A guest whose snack this raccoon could snatch from here. */
const snackHolder = (w: World, r: Carrier, t: Tunables) => (r.y > 1.2 ? undefined : w.guests.find((gu) => gu.food && dist(gu.x, gu.z, r.x, r.z) <= t.grab_reach + 0.3));
/** Free paws and something loose (or a guest's snack) to take here. */
export const looseInReach = (w: World, r: Carrier, t: Tunables) => !r.holding && (itemInReach(w, r, t) >= 0 || !!snackHolder(w, r, t));

/** On the Night Owl's rail, a drop always goes over the side: straight ahead if there's an edge within reach, otherwise off
 *  whichever side is nearest to the way you face (so it can't come to rest on the rail or a support's arm). */
function overRail(r: Carrier, t: Tunables): { x: number; z: number } | null {
  if (standingOn(r.x, r.z, r.y, t)?.kind !== "owlrail") return null;
  for (let k = 0; k <= 12; k++) for (const side of k && k < 12 ? [1, -1] : [1]) { // ahead first, then turning away to both sides
    const a = r.facing + (side * k * Math.PI) / 12, sx = fsin(a), cz = fcos(a);
    for (let reach = 0.65; reach <= t.rail_drop_reach + 1e-9; reach += 0.05) {
      const x = r.x + sx * reach, z = r.z + cz * reach;
      if (r.y - supportAt(x, z, r.y + 0.1, t, true) > 1) return { x, z };
    }
  }
  return null;
}

/** One loose coin, picked up. */
function pocket(w: World, r: Carrier) { w.coins += 1; w.payBy = r.id; w.ev.change++; w.ev.coinPicks++; }

/** Grab: drop what you're holding, or pick up nearby food, or snatch it out of a guest's hand.
 *  The top of a stack reaches higher: the fountain's coins, the ticket window. */
export function grab(w: World, r: Carrier, tick: number, t: Tunables, all: Carrier[] = []) {
  if (r.caught) return;
  if (attractionGrab(w, r, tick, t, all)) return;
  const top = stackRole(w, r.id) === "top";
  // Buying a ticket at the window, in the coat, is the one grab that isn't misbehaving.
  const atWindow = dist(r.x, r.z, TICKET_WINDOW.x, TICKET_WINDOW.z) <= t.window_reach;
  if (atWindow && ((disguised(w, r.id) && top) || (!r.holding && itemInReach(w, r, t) < 0))) {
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
    // A raccoon at the ticket window (with nothing lying there to pick up): the clerk shrieks and Barb hears it.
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
  if (r.holding && pocketInReach(w, r, t)) { pickUp(w, r, itemInReach(w, r, t, SMALL), tick, t); return; } // full paws, but there's room in a pocket
  if (r.holding) {
    if (manholeGrab(w, r, t, tick)) return; // at a manhole: down you go, snack and all
    setDown(w, r, r.holding, t);
    r.holding = null;
    return;
  }
  const best = preciousInReach(w, r, t) ? itemInReach(w, r, t, PRECIOUS) : itemInReach(w, r, t);
  if (best >= 0) { pickUp(w, r, best, tick, t); return; }
  // Snatch from a guest's hand (they'll shriek and point).
  const gu = snackHolder(w, r, t);
  if (gu) {
    r.holding = gu.food;
    gu.food = null;
    w.ev.snags++;
    startle(w, gu, r.x, r.z, t);
    awardSnack(w, tick, t, r.id, r.holding!);
    return;
  }
  manholeGrab(w, r, t, tick); // nothing else to grab here: down the manhole, if there is one
}

/** Take the loose thing at this place in w.items: a coin goes in the purse, small important things in a pocket, the rest in the mouth. */
function pickUp(w: World, r: Carrier, i: number, tick: number, t: Tunables) {
  const kind = w.items[i].kind;
  w.items.splice(i, 1);
  if (kind === "coin") { pocket(w, r); return; } // (loose change goes in the purse, never in the mouth)
  if (isPocketed(kind)) stow(r, kind); else r.holding = kind;
  w.ev.snags++;
  awardSnack(w, tick, t, r.id, kind);
  if (kind === "coat") pay(w, "lost", tick, 0, r.id);
}
/** Put a thing down in front (or over the edge, up high). Whoever calls this takes it out of the mouth or pocket. */
function setDown(w: World, r: Carrier, kind: Thing, t: Tunables) {
  // Set it down in front (on the floor, so it isn't instantly "caught" again).
  const reach = r.y > 1.5 ? 0.65 : 0.45; // up high, hold it out over the edge
  const { x: dx, z: dz } = overRail(r, t) ?? itemReach(r.x, r.z, r.x + fsin(r.facing) * reach, r.z + fcos(r.facing) * reach, r.y + 0.1, t), floor = supportAt(dx, dz, r.y + 0.1, t, true); // (not a ride car: it would drive off and leave the snack hanging in the air)
  if (r.y - floor > 1) { // up high (a rail, a wire, a roof edge): let go and it falls
    dropFood(w, kind, dx, r.y + 0.2, dz, 0, 0, 0, true);
    Object.assign(w.items[w.items.length - 1], { age: -Math.round(0.4 * t.ticksPerSecond), by: r.id, peak: r.y + 0.2 });
  } else dropFood(w, kind, dx, floor, dz, 0, 0, 0, false);
}
/** Take something out of a pocket and put it down (from its card), so a partner can have it. */
export function putDown(w: World, r: Carrier, kind: Pocketed, t: Tunables): boolean {
  if (r.caught || r.sewer || r.ride || !unstow(r, kind)) return false;
  setDown(w, r, kind, t);
  return true;
}

// ---------- per tick ----------

/** remote: the guest phone's in-between steps. People keep moving, but nothing that changes
 *  who holds what (catches, hat snatches, boarding) happens there: that only comes from the host. */
export function stepWorld(w: World, raccoons: Carrier[], tick: number, t: Tunables, remote = false) {
  { const H = parkHours(w, tick, t), h = ((H % 24) + 24) % 24; w.dark = isDark(w, h, t); stepMoods(w, h, tick, t, remote); }
  stepCrowdWorld(w, raccoons, tick, t, remote);
  for (const gu of w.guests) stepGuest(w, gu, t);
  stepAttractions(w, raccoons, tick, t, remote);
  if (!remote) { stepProps(w, raccoons, tick, t); stepMischief(w, raccoons, tick, t); }
  stepItems(w, remote ? [] : raccoons, tick, t);
  stepGuards(w, raccoons, tick, t);
  if (!remote) { stepPopper(w, raccoons, tick, t); stepBalloons(w, tick, t); stepMesses(w, tick, t); stepDucks(w, raccoons); stepSlicks(w, raccoons, tick, t); stepCrew(w, raccoons, tick, t); stepFoam(w, raccoons, tick, t); stepBusy(w, tick, t); }
  if (!remote) { stepOwner(w, raccoons, tick, t); stepOperator(w, raccoons, tick, t); }
}

// ---------- the crowd: every planner guest, asleep on its routine until a raccoon comes near ----------
/** Park hours since the round began, counted from 6 am on day 0 (so 1 am is 25). */
function crowdClock(w: World, tick: number, t: Tunables) {
  const H = parkHours(w, tick, t);
  const day = Math.floor((H - 6) / 24); // the crowd's day turns over at 6 am (opening), not midnight
  return { day, hour: H - day * 24 };
}
const CROWD_ID = 100000; // crowd guests' ids: CROWD_ID + their crowd index
function stepCrowdWorld(w: World, raccoons: Carrier[], tick: number, t: Tunables, remote: boolean) {
  if (t.crowd_size <= 0) return;
  const { day, hour } = crowdClock(w, tick, t);
  if (!w.crowd || w.crowdDay !== day) {
    if (w.crowd) w.guests = w.guests.filter((g) => g.ag === undefined);
    w.crowd = createCrowd((WEEK.days as CrowdDay[])[((day % 7) + 7) % 7], t.crowd_size, 24 / (t.day_length_minutes * 60), t.guest_walk_speed, t.crowd_min_stay); w.crowdDay = day;
  }
  const c = w.crowd; w.crowdHour = hour;
  const awake = new Set<number>(); for (const g of w.guests) if (g.ag !== undefined) awake.add(g.ag);
  const near = (x: number, z: number) => { let d = Infinity; for (const r of raccoons) if (!r.caught) d = Math.min(d, (r.x - x) * (r.x - x) + (r.z - z) * (r.z - z)); return d };
  const wake2 = t.crowd_wake_radius ** 2, sleep2 = (t.crowd_wake_radius + t.crowd_sleep_margin) ** 2;
  let here = 0;
  c.agents.forEach((ag, i) => {
    const p = routinePos(c, ag, hour);
    ag.here = !!p; if (!p) return; here++;
    ag.awake = awake.has(i);
    if (!ag.awake) { const mx = p.x - ag.x, mz = p.z - ag.z; if (mx * mx + mz * mz > 1e-6) ag.facing = fatan2(mx, mz); ag.x = p.x; ag.z = p.z; } // face the way they're walking
    // Waking happens on the host (or alone); the other phone learns about it from the next snapshot.
    if (!remote && !ag.awake && near(p.x, p.z) < wake2) {
      const k = (i * 2654435761) >>> 0, food = k % 100 < t.crowd_food_share * 100 ? FOODS[(k >>> 8) % FOODS.length] : null;
      w.guests.push({ id: CROWD_ID + i, x: p.x, z: p.z, facing: ag.facing, look: ag.look, from: 0, to: 0, wait: 0, food, bites: food ? Math.round(t.food_eat_time * t.ticksPerSecond * (0.3 + (k % 70) / 100)) : 0,
        startled: 0, pointing: 0, pointX: 0, pointZ: 0, calm: 0, lure: -1, lureT: 0, rx: 0, rz: 0, back: false, ag: i });
      ag.awake = true;
    }
  });
  c.hereCount = here;
  if (remote) return;
  // Back to sleep: gone home, or both raccoons far away and nothing going on (once it's back on its route, or after a few tries).
  w.guests = w.guests.filter((g) => {
    if (g.ag === undefined) return true;
    const ag = c.agents[g.ag], p = ag && routinePos(c, ag, hour);
    if (!p) { if (ag) ag.awake = false; return false; }
    const busy = g.startled > 0 || g.pointing > 0 || g.lure !== -1 || g.back || !!g.goT || !!g.laces;
    if (near(g.x, g.z) > sleep2 && !busy) {
      const home = (g.x - p.x) ** 2 + (g.z - p.z) ** 2 < t.crowd_back_on_route ** 2;
      if (home || ++ag.stuck > t.crowd_give_up * t.ticksPerSecond) { ag.awake = false; ag.stuck = 0; ag.facing = g.facing; return false; }
    } else ag.stuck = 0;
    return true;
  });
  c.awakeCount = w.guests.filter((g) => g.ag !== undefined).length;
}

function stepGuest(w: World, gu: Guest, t: Tunables) {
  const tps = t.ticksPerSecond;
  if (gu.calm > 0) gu.calm--;
  if (gu.pointing > 0) gu.pointing--;
  if (gu.food && --gu.bites <= 0) gu.food = null; // finished it
  if (gu.startled > 0) { gu.startled--; return; }
  if (gu.goT) { // sent off somewhere for a bit, then back to the path
    gu.goT--;
    if (walk(gu, gu.goX!, gu.goZ!, t.guest_walk_speed * gu.goV!, tps, true) && gu.wait > 0) gu.wait--;
    if (gu.goT <= 0) { delete gu.goT; delete gu.goX; delete gu.goZ; delete gu.goV; gu.back = true; }
    return;
  }
  // The piñata burst: everyone dives in for the candy (lure -2), then back to the path.
  if (gu.lure === -2) {
    const a = gu.id * 2.4;
    if (walk(gu, FEST.pinata.x + fsin(a) * 1.3, FEST.pinata.z + fcos(a) * 1.3, t.guest_walk_speed * 1.4, tps, false)) gu.facing = turnToward(gu.facing, fatan2(FEST.pinata.x - gu.x, FEST.pinata.z - gu.z), 0.2);
    if (--gu.lureT <= 0) { gu.lure = -1; gu.back = true; }
    return;
  }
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
  // A crowd guest walks its own day (the routine it had while asleep), sliding round anything in the way.
  if (gu.ag !== undefined && w.crowd) {
    const ag = w.crowd.agents[gu.ag], p = ag && routinePos(w.crowd, ag, w.crowdHour ?? t.start_hour);
    if (p && dist(gu.x, gu.z, p.x, p.z) > 0.15) walk(gu, p.x, p.z, t.guest_walk_speed * (dist(gu.x, gu.z, p.x, p.z) > 2 ? 1.3 : 1), tps, true);
    return;
  }
  const to = WAYPOINTS[gu.to];
  if (walk(gu, to.x + (gu.id % 3 - 1) * 0.35, to.z + ((gu.id >> 2) % 3 - 1) * 0.35, t.guest_walk_speed, tps, false)) {
    gu.from = gu.to;
    const spot = WAYPOINTS[gu.to].spot;
    if (spot === "food" && !gu.food && w.att.closed === 0 && rand(w) < 0.7) { gu.food = pick(w, FOODS); gu.bites = Math.round(t.food_eat_time * tps); }
    gu.wait = Math.round((spot ? 2 + rand(w) * 4 : rand(w) * 0.8) * tps);
    let next = GUEST_NEIGHBOURS[gu.to];
    if (w.att.closed > 0) { const open = next.filter((k) => !inFoodCourt(WAYPOINTS[k].x, WAYPOINTS[k].z)); if (open.length) next = open; } // roped off: rats!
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
      if (it.vx !== 0 || it.vz !== 0) { // a tall wall stops it, and it drops at the foot on this side
        const p = itemReach(it.x, it.z, it.x + it.vx / tps, it.z + it.vz / tps, it.y, t);
        it.x = p.x; it.z = p.z; if (p.hit) it.vx = it.vz = 0;
      }
      const ny = it.y + it.vy / tps;
      if (it.kind === "ring" && ringCatch(w, it, tick, t)) continue;
      festHit(w, it, tick, t);
      const floor = supportAt(it.x, it.z, it.y, t, true); // (things fall past ride cars: they'd be left hanging in the air)
      it.peak = Math.max(it.peak ?? it.y, it.y);
      if (ny <= floor) {
        it.y = floor; it.flying = false; it.vx = it.vz = it.vy = 0;
        if (it.kind === "ring") { it.age = 0; continue; }
        // Bombs away: a snack from way up lands on the food-court bins (feeds the rat chain from the sky). Not what the Night Owl's riders drop.
        if (isFood(it.kind) && it.by !== RIDERS && it.peak - floor >= t.skydrop_height && dist(it.x, it.z, BINS.x, BINS.z) < BINS.r) {
          w.ev.skydrops++; pay(w, "skydrop", tick, t.skydrop_coins, it.by ?? w.payBy);
          w.note = { text: "Bombs away! Right on the bins.", until: tick + Math.round(2.5 * tps) };
        }
        if (it.kind === "moneybag") {
          // Nobody caught it: the bag bursts and the coins roll away into the grass. Somebody heard that.
          w.items.splice(i, 1); w.ev.bursts++;
          w.note = { text: "The money bag burst! Coins everywhere, gone into the grass.", until: tick + Math.round(3 * tps) };
          alertGuard(w, it.x, it.z, t);
          continue;
        }
        // Landed inside something (things don't bounce off walls)? Pop it out to the nearest open floor.
        if (boxes.some((bx) => bx.y1 > it.y + 0.05 && bx.y0 < it.y + 0.3 && overlapsXZ(it.x, it.z, 0.1, bx))) { const sp = popOut(it.x, it.z, t); it.x = sp.x; it.z = sp.z; it.y = supportAt(sp.x, sp.z, 0.1, t); }
        if (KEPT.has(it.kind) && !gettable(it, t)) bringItemBack(it);
      } else it.y = ny;
      // Catch it in the air: any raccoon with free paws close enough snaps it up.
      for (const r of raccoons) {
        if (r.caught || r.sewer || it.age < 0 || (isPocketed(it.kind) ? !fits(r, it.kind) : r.holding)) continue; // (a pocket has room even with full paws)
        const dy = it.y - (r.y + 0.35);
        if (dist(it.x, it.z, r.x, r.z) < t.catch_reach && Math.abs(dy) < t.catch_reach) {
          w.items.splice(i, 1);
          if (it.kind === "coin") { pocket(w, r); break; }
          w.ev.catches++;
          if (it.kind === "moneybag") { pay(w, "jackpot", tick, t.jackpot_coins, r.id); if (w.pranks.jackpot !== tick) { w.coins += 3; w.payBy = r.id; w.ev.change++; w.note = { text: "Caught the jackpot again! +3", until: tick + 2 * tps }; } break; }
          if (isPocketed(it.kind)) stow(r, it.kind); else r.holding = it.kind;
          awardSnack(w, tick, t, r.id, it.kind);
          if (it.kind === "coat") pay(w, "lost", tick, 0, r.id);
          break;
        }
      }
      continue;
    }
    if ((it.kind === "icecream" || it.kind === "peel") && slipCheck(w, raccoons, it, tick, t)) { w.items.splice(i, 1); continue; }
    if (it.kind === "ring" && it.age > 2.5 * tps) { w.items.splice(i, 1); continue; } // the attendant takes thrown rings back
    if (it.kind === "ball" && it.age > 4 * tps && !ballHome(it)) { w.items.splice(i, 1); continue; } // ...and the dunk-tank balls
    // Loose change: any raccoon that runs over it pockets it (paws full or not).
    if (it.kind === "coin") {
      const r = raccoons.find((q) => !q.caught && !q.sewer && dist(q.x, q.z, it.x, it.z) < 0.6 && Math.abs(q.y - it.y) < 0.8);
      if (r) { w.items.splice(i, 1); pocket(w, r); continue; }
    }
    if (it.kind === "popcorn" && it.age === 1) lureGuests(w, it, t);
    // Anything lying on the merry-go-round's platform rides round with it.
    if (onCarousel(it)) {
      const a = t.carousel_spin / tps, c = fcos(a), sn = fsin(a), ex = it.x - CAROUSEL.x, ez = it.z - CAROUSEL.z;
      it.x = CAROUSEL.x + ex * c + ez * sn;
      it.z = CAROUSEL.z - ex * sn + ez * c;
      // Hat trick: Mr. Pembrook's hat going round on the carousel.
      if (it.kind === "hat") pay(w, "hat", tick, t.hat_coins, w.payBy >= 0 ? w.payBy : 0);
    }
    if (KEPT.has(it.kind) && it.age % tps === 0 && !gettable(it, t)) bringItemBack(it);
    // A duck goes home to the pond; a toolbox nobody's using any more is tidied away.
    if (it.kind === "duck" && it.age > t.duck_back_time * tps) { w.items.splice(i, 1); continue; }
    if (it.kind === "soap" && (lather(w, it.x, it.y, it.z, tick, t) || it.age > t.soap_time * tps)) { w.items.splice(i, 1); continue; } // (it foams if it's in the water)
    if (it.kind === "toolbox" && it.age > t.toolbox_time * tps && !w.crew.some((c) => c.box === it.id || c.seek > 0)) { w.items.splice(i, 1); continue; }
    if (isFood(it.kind) && it.age > t.ground_food_time * tps) w.items.splice(i, 1);
  }
}

/** The nearest open floor to a thing that landed inside something, on this side of any tall wall. */
function popOut(x: number, z: number, t: Tunables): { x: number; z: number } {
  for (let rad = 0.4; rad <= 6; rad += 0.3) for (let i = 0; i < 16; i++) {
    const a = (i * Math.PI) / 8, cx = x + fsin(a) * rad, cz = z + fcos(a) * rad;
    if (walkerClear(cx, cz, 0.3) && !itemReach(x, z, cx, cz, 0.1, t).hit) return { x: cx, z: cz };
  }
  return standSpot(x, z);
}
/** High places a raccoon gets up to without climbing them from the ground. */
const HIGHWAYS = new Set<Box["kind"]>(["owlrail", "wire", "backwall", "loft", "canopy"]);
/** Is there anywhere a raccoon could stand and pick this up? */
function gettable(it: Item, t: Tunables): boolean {
  if (![it.x, it.y, it.z].every(Number.isFinite)) return false;
  for (const rad of [0, 0.35, 0.6, 0.85]) for (let i = 0; i < (rad ? 12 : 1); i++) {
    const a = (i * Math.PI) / 6, x = it.x + fsin(a) * rad, z = it.z + fcos(a) * rad;
    if (!inPlay(x, z)) continue;
    const from = (y: number) => { const dy = it.y - (y + 0.3); return dy < 1 && dy > -1 && roomFor(x, z, y, t); };
    if (from(0)) return true;
    for (const bx of boxes) if (!bx.noStand && (bx.climbable || HIGHWAYS.has(bx.kind)) && Math.abs(bx.y1 - it.y) < 1.4 && overlapsXZ(x, z, t.raccoon_radius * 0.5, bx) && from(bx.y1)) return true;
  }
  return false;
}
/** Last resort: a coat, hat, key or card that ended up where no raccoon can get to it turns up on the nearest open ground. */
function bringItemBack(it: Item) {
  const p = Number.isFinite(it.x + it.z) ? safeSpot(it.x, it.z) : { x: WAYPOINTS[0].x, z: WAYPOINTS[0].z };
  it.x = p.x; it.z = p.z; it.y = 0; it.vx = it.vy = it.vz = 0; it.flying = false;
}

/** Dropped popcorn: guests nearby (with a clear path to it) wander over and crowd round. */
function lureGuests(w: World, it: Item, t: Tunables) {
  for (const gu of w.guests) {
    if (gu.lure >= 0 || gu.startled > 0 || dist(gu.x, gu.z, it.x, it.z) > t.popcorn_lure_radius || !clearWalk(gu.x, gu.z, it.x, it.z)) continue;
    gu.lure = it.id; gu.lureT = Math.round(t.popcorn_gather_time * t.ticksPerSecond); gu.rx = gu.x; gu.rz = gu.z; gu.back = false; gu.wait = 0;
  }
}

// Going down. An officer lets go of a raccoon in the sack (and Dale of his keys); Mr. Pembrook's hat flies; a guest's snack does.
export function slipGuard(w: World, g: Guard, raccoons: Carrier[], tick: number, t: Tunables) {
  if (g.mode === "bag") freeFromSack(w, g, raccoons, t); // the raccoon tumbles free
  g.mode = "slip"; g.timer = Math.round(t.slip_time * t.ticksPerSecond); g.target = -1; g.sus = [0, 0]; g.path = []; g.navTick = 0; g.cue = "";
  w.ev.slips++;
  dropKeys(w, g, tick, t); // Officer Dale's keyring flies off (the sewer key)
}
export function slipOwner(w: World, tick: number, t: Tunables) {
  const o = w.owner;
  if (o.hat) {
    o.hat = false;
    dropFood(w, "hat", o.x, 2.0, o.z, fsin(o.facing) * 2, 2.5, fcos(o.facing) * 2, true);
    say(w, "owner", "WHOA! My hat!", tick, 2.5, t);
    w.ev.hats++;
  }
  o.mode = "shocked"; o.timer = Math.round(t.slip_time * t.ticksPerSecond); o.path = []; o.navTick = 0;
  w.ev.slips++;
}
export function slipGuest(w: World, gu: Guest, x: number, z: number, t: Tunables, quiet = false) {
  startle(w, gu, x + fsin(gu.facing), z + fcos(gu.facing), t, quiet);
  gu.startled = Math.round(t.slip_time * t.ticksPerSecond);
  if (quiet) gu.pointing = 0; // (it wasn't a raccoon)
  w.ev.slips++;
}

/** Dropped ice cream: whoever steps on it goes down. */
function slipCheck(w: World, raccoons: Carrier[], it: Item, tick: number, t: Tunables): boolean {
  if (it.age < 20 || it.y > 0.05) return false; // not the moment it's dropped, and only on the ground
  const near = (p: { x: number; z: number }) => dist(p.x, p.z, it.x, it.z) < 0.4;
  for (const g of w.guards) {
    if (!near(g) || g.mode === "slip" || g.mode === "snack" || g.mode === "dunk") continue;
    slipGuard(w, g, raccoons, tick, t);
    return true;
  }
  if (near(w.owner) && w.owner.mode !== "shocked") { slipOwner(w, tick, t); return true; }
  for (const c of w.crew) {
    if (!near(c) || c.mode === "slip") continue;
    slipWorker(w, c, tick, t);
    w.ev.slips++;
    return true;
  }
  for (const gu of w.guests) {
    if (!near(gu) || gu.startled > 0) continue;
    slipGuest(w, gu, it.x, it.z, t, it.quiet);
    return true;
  }
  return false;
}

/** Slick messes (ketchup): everybody goes down in one at most once. The crew wear boots, and raccoons are light on their feet.
 *  Nobody comes running for a slip: the mess itself brought an officer when it happened. */
function stepSlicks(w: World, raccoons: Carrier[], tick: number, t: Tunables) {
  if (!w.messes.list.some((m) => m.slipped)) return;
  for (const g of w.guards) {
    if (g.mode === "slip" || g.mode === "dunk" || (g.mode === "snack" && g.timer > 0)) continue;
    const key = slipKey("officer", g.id), m = slipsIn(w, g.x, g.z, key, t);
    if (!m) continue;
    m.slipped!.push(key); g.snackId = -1;
    slipGuard(w, g, raccoons, tick, t);
  }
  const o = w.owner, mo = o.mode !== "shocked" ? slipsIn(w, o.x, o.z, slipKey("pembrook"), t) : undefined;
  if (mo) { mo.slipped!.push(slipKey("pembrook")); slipOwner(w, tick, t); }
  for (const gu of w.guests) {
    if (gu.startled > 0) continue;
    const key = slipKey("guest", gu.id), m = slipsIn(w, gu.x, gu.z, key, t, gu.id);
    if (m) { m.slipped!.push(key); slipGuest(w, gu, gu.x, gu.z, t, true); }
  }
}

// ---------- the officers ----------

/** Can this officer see this raccoon right now? They never look up, walls block their view, and a
 *  raccoon outside the park fence is not their business. */
export function guardSees(w: World, g: Guard, r: Carrier, t: Tunables): boolean {
  if (r.caught || r.y > t.guard_look_up_height || g.mode === "slip" || g.mode === "bag" || g.mode === "gaze" || g.mode === "dunk" || (g.mode === "snack" && g.timer > 0)) return false;
  if (g.mode === "brawl") return false; // busy with a fight: hurrying there or breaking it up
  if (!insidePark(r.x, r.z) || r.ride || hiddenFrom(w, r, g.x, g.z, t)) return false;
  const d = dist(g.x, g.z, r.x, r.z);
  if (d > (w.dark ? t.guard_dark_sight_range : t.guard_sight_range) || d < 0.05) return d < 0.05; // on a dark night they see much less
  const dir = fatan2(r.x - g.x, r.z - g.z);
  if (Math.abs(angDiff(dir, g.facing + g.look)) > (t.guard_sight_angle * Math.PI) / 360) return false;
  return lineOfSight(g.x, g.z, r.x, r.z, r.y + 0.35, 1.6, standingOn(r.x, r.z, r.y, t));
}
/** Does any officer see this raccoon? */
export const anyGuardSees = (w: World, r: Carrier, t: Tunables) => w.guards.some((g) => guardSees(w, g, r, t));

// ---------- route finding ----------

/** Can a person walk straight from a to b without bumping into anything? */
export function clearWalk(ax: number, az: number, bx: number, bz: number): boolean {
  const d = dist(ax, az, bx, bz), n = Math.max(1, Math.ceil(d / 0.2));
  for (let i = 1; i <= n; i++) if (!walkerClear(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n, 0.3)) return false;
  return true;
}

/** Shortest way over the path network from a to b, as waypoint indices (Dijkstra; 19 nodes). */
export function route(ax: number, az: number, bx: number, bz: number): number[] {
  const n = WAYPOINTS.length;
  const enter = WAYPOINTS.map((p) => dist(ax, az, p.x, p.z) < 25 && clearWalk(ax, az, p.x, p.z));
  const leave = WAYPOINTS.map((p) => dist(bx, bz, p.x, p.z) < 25 && clearWalk(p.x, p.z, bx, bz));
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

/** steady (the crew): having set off straight for it, carry on, sliding round whatever they brush against. Otherwise somebody at a
 *  corner can go back and forth for ever between a line that's just clear and one that just isn't. (Set g.direct to false to look again.) */
export function navTo(g: Nav, tx: number, tz: number, speed: number, tps: number, steady = false): boolean {
  if (g.esc > 0) { // getting out of a tight spot first
    g.esc--;
    if (walk(g, g.ex, g.ez, speed, tps)) { g.esc = 0; g.navTick = 0; g.path = []; }
    return false;
  }
  if (dist(g.goalX, g.goalZ, tx, tz) > 2.5) { g.navTick = 0; g.path = []; if (steady) g.direct = false; }
  if (--g.navTick <= 0) {
    g.navTick = 20;
    g.goalX = tx; g.goalZ = tz;
    // Straight there, or round by the paths? Where the straight line only just grazes a wall, the answer flips as they
    // walk, and they'd shuffle on the spot for good. So the second time the straight way closes on the same goal
    // (fx, fz), they go straight on anyway for a few seconds, sliding past the corner.
    const sameGoal = g.fx !== undefined && dist(g.fx, g.fz!, tx, tz) < 0.5, was = g.direct;
    if (!sameGoal) g.keep = 0;
    g.direct = (steady && g.direct) || clearWalk(g.x, g.z, tx, tz);
    if (was && !g.direct && !g.keep) { if (sameGoal) g.keep = 9; else { g.fx = tx; g.fz = tz; } } // (9 looks: 3 s)
    if (g.keep && --g.keep > 0) g.direct = true;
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
  if (r.y > t.guard_reach_height || r.climb || r.sewer || r.ride) return false;
  const k = t.catch_distance - 0.2;
  if (walkerClear(r.x, r.z, 0.3)) return true;
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    if (walkerClear(r.x + fsin(a) * k, r.z + fcos(a) * k, 0.3)) return true;
  }
  return false;
}

export function nearestBeat(g: Guard): number {
  const beat = BEATS[g.id];
  let best = 0, bestD = 1e9;
  beat.forEach((wp, i) => {
    const d = dist(g.x, g.z, WAYPOINTS[wp].x, WAYPOINTS[wp].z);
    if (d < bestD) { bestD = d; best = i; }
  });
  return best;
}

/** Let a raccoon out of an officer's sack right where she stands (a partner's rescue, or a slip). */
function freeFromSack(w: World, g: Guard, raccoons: Carrier[], t: Tunables) {
  const r = raccoons[g.target];
  if (!r) return;
  const tps = t.ticksPerSecond;
  r.caught = false; r.y = 0; r.grounded = true; r.vx = r.vy = r.vz = 0; r.stun = Math.round(0.4 * tps);
  // In front of her if there's room there, else the nearest way round that has some (never inside or behind a wall).
  r.x = g.x; r.z = g.z;
  for (const turn of [0, 1, -1, 2, -2, 3, -3, 4]) {
    const a = g.facing + (turn * Math.PI) / 4, x = g.x + fsin(a) * 0.7, z = g.z + fcos(a) * 0.7;
    if (roomFor(x, z, 0, t) && !itemReach(g.x, g.z, x, z, 0.1, t).hit) { r.x = x; r.z = z; break; }
  }
  g.grace[r.id] = Math.round(3 * tps);
  g.target = -1; g.mode = "search"; g.timer = Math.round(t.guard_search_time * tps); g.sus = [0, 0]; g.path = []; g.navTick = 0;
  w.ev.released++;
}

/** The animal-control van has pulled up: the raccoon in the sack goes in, and comes out dazed in the dumpster alley. */
function vanAway(w: World, g: Guard, r: Carrier, tick: number, t: Tunables) {
  let stop = 0;
  VAN_STOPS.forEach((v, i) => { if (dist(g.x, g.z, v.x, v.z) < dist(g.x, g.z, VAN_STOPS[stop].x, VAN_STOPS[stop].z)) stop = i; });
  r.x = RELEASE.x; r.z = RELEASE.z; r.y = 0; r.caught = false; r.grounded = true; r.vx = r.vy = r.vz = 0;
  const zooStop = tagRelease(w, r, tick, t); // a tagged raccoon goes back to the zoo instead
  if (zooStop >= 0) stop = zooStop;
  w.van = { stop, tick };
  r.stun = Math.round(t.release_stun_time * t.ticksPerSecond);
  g.target = -1; g.sus = [0, 0]; g.path = []; g.navTick = 0; g.stuck = 0;
  for (const o of w.guards) o.grace[r.id] = Math.round(t.guard_release_grace * t.ticksPerSecond);
  g.mode = "return"; g.wp = nearestBeat(g);
  w.ev.released++;
}

function stepGuards(w: World, raccoons: Carrier[], tick: number, t: Tunables) {
  for (const g of w.guards) stepGuard(w, g, raccoons, tick, t);
}

function stepGuard(w: World, g: Guard, raccoons: Carrier[], tick: number, t: Tunables) {
  const tps = t.ticksPerSecond, beat = BEATS[g.id], wade = paceShare(w, g, t); // (slower through litter, and on tiptoe)
  const go = (x: number, z: number, speed: number) => navTo(g, x, z, speed * wade, tps);
  // The finale: everyone stops and stares at the coaster, baffled.
  if (w.finale >= 0) {
    if (g.mode === "bag") freeFromSack(w, g, raccoons, t);
    g.mode = "pause"; g.timer = 1e6; g.target = -1; g.sus = [0, 0];
    g.facing = turnToward(g.facing, fatan2(OPERATOR.x - g.x, OPERATOR.z - 8 - g.z), 0.05); g.look *= 0.9;
    return;
  }
  // On duty at the dunk tank (festival.ts moves him).
  if (g.mode === "dunk") return;
  // Breaking up a brawl at the food court: hurry over, then stay in the thick of it until it's over (moods.ts ends it).
  if (g.mode === "brawl") {
    const b = w.moods?.brawl;
    if (!b) { g.mode = "return"; g.wp = nearestBeat(g); g.path = []; g.navTick = 0; return; }
    const sx = b.x + (g.id ? 0.9 : -0.9), sz = b.z + 0.4;
    if (dist(g.x, g.z, sx, sz) > 0.4) go(sx, sz, t.guard_walk_speed * t.brawl_rush);
    else { g.facing = turnToward(g.facing, fatan2(b.x - g.x, b.z - g.z), 0.2); g.look = fsin(tick / 9 + g.id) * 0.5; }
    return;
  }
  // Staring up at the fireworks.
  if (g.mode === "gaze") {
    g.look *= 0.9;
    if (--g.timer <= 0) { g.mode = "return"; g.wp = nearestBeat(g); g.path = []; g.navTick = 0; }
    return;
  }
  // Down on the ground after stepping in ice cream.
  if (g.mode === "slip") {
    g.look = 0;
    if (--g.timer <= 0) {
      if (w.moods?.brawl) g.mode = "brawl"; // (there's still a fight to get to: late, but there)
      else { g.mode = "search"; g.timer = Math.round(t.guard_search_time * tps); }
    }
    return;
  }
  // A raccoon in the sack: she radios for the animal-control van, which takes it away shortly.
  if (g.mode === "bag") {
    const r = raccoons[g.target];
    r.x = g.x + fsin(g.facing) * 0.35; r.z = g.z + fcos(g.facing) * 0.35; r.y = 0.7; r.facing = g.facing; r.vx = r.vy = r.vz = 0;
    g.look = fsin(g.timer / 15) * 0.3;
    if (--g.timer <= 0) vanAway(w, g, r, tick, t);
    return;
  }
  // A corn dog on the ground: she can't resist. Off she goes to eat it, seeing nothing else.
  if (g.mode === "snack") {
    const dog = w.items.find((it) => it.id === g.snackId);
    if (g.timer > 0) { // eating
      g.look = fsin(g.timer / 9) * 0.15;
      if (--g.timer <= 0) { g.mode = "return"; g.wp = nearestBeat(g); g.path = []; g.navTick = 0; g.snackId = -1; }
      return;
    }
    if (!dog || dog.flying) { g.mode = "return"; g.wp = nearestBeat(g); g.path = []; g.navTick = 0; g.snackId = -1; return; }
    if (go(dog.x, dog.z, t.guard_walk_speed * 1.3) || dist(g.x, g.z, dog.x, dog.z) < 0.6 || (stuckCheck(g, tps, wade) && g.stuck > 2 * tps)) {
      w.items.splice(w.items.indexOf(dog), 1);
      g.timer = Math.round(t.barb_snack_time * tps); g.stuck = 0;
      g.facing = fatan2(dog.x - g.x, dog.z - g.z);
      w.ev.barbSnacks++;
    }
    return;
  }
  if (g.mode !== "chase") {
    const dog = w.items.find((it) => it.kind === "corndog" && !it.flying && it.y < 0.05 && !w.guards.some((o) => o.snackId === it.id) && dist(it.x, it.z, g.x, g.z) <= t.corndog_lure_range && lineOfSight(g.x, g.z, it.x, it.z, 0.1, 1.6));
    if (dog) { g.mode = "snack"; g.snackId = dog.id; g.timer = 0; g.path = []; g.navTick = 0; g.stuck = 0; g.sus = [0, 0]; return; }
  }

  // Watch both raccoons. Suspicion fills while she can see one, faster up close.
  let watching = -1, mostSus = 0;
  raccoons.forEach((r, i) => {
    // She stops ignoring a raccoon she gave up on once it's somewhere she can actually walk up to.
    if (g.ignore[i] > 0) { if (reachable(r, t) && clearWalk(g.x, g.z, r.x, r.z)) g.ignore[i] = 0; else g.ignore[i]--; }
    if (g.grace[i] > 0) g.grace[i]--;
    if (g.ignore[i] === 0 && g.grace[i] === 0 && !disguised(w, i) && guardSees(w, g, r, t)) {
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
      const p = WAYPOINTS[beat[g.wp]];
      const there = go(p.x, p.z, t.guard_walk_speed);
      if (there || (stuckCheck(g, tps, wade) && g.stuck > 3 * tps)) {
        g.wp = (g.wp + 1) % beat.length; g.stuck = 0; g.path = []; g.navTick = 0;
        if (there && (p.spot || rand(w) < 0.3)) { g.mode = "pause"; g.timer = Math.round(t.guard_pause_time * tps); }
      }
      break;
    }
    case "pause":
      g.look = fsin(g.timer / 25) * 0.9; // looks left and right
      if (--g.timer <= 0) { g.mode = "patrol"; g.look = 0; }
      break;
    case "investigate":
      if (go(g.tx, g.tz, t.guard_walk_speed * 1.4) || (stuckCheck(g, tps, wade) && g.stuck > 2 * tps)) { g.mode = "search"; g.timer = Math.round(t.guard_search_time * tps); g.stuck = 0; }
      break;
    case "search":
      g.look = fsin(g.timer / 18) * 1.1;
      if (--g.timer <= 0) { g.mode = "return"; g.look = 0; g.wp = nearestBeat(g); g.path = []; g.navTick = 0; }
      break;
    case "return": {
      const p = WAYPOINTS[beat[g.wp]];
      if (go(p.x, p.z, t.guard_walk_speed) || (stuckCheck(g, tps, wade) && g.stuck > 3 * tps)) { g.mode = "patrol"; g.stuck = 0; g.wp = (g.wp + 1) % beat.length; }
      break;
    }
    case "chase": {
      const r = raccoons[g.target];
      if (r.caught || disguised(w, g.target)) { // the other officer got it, or "Sorry, sir. Did you see a raccoon?"
        g.mode = "search"; g.timer = Math.round(t.guard_search_time * tps); g.sus[g.target] = 0; g.target = -1; g.stuck = 0; g.path = []; break;
      }
      const seen = guardSees(w, g, r, t);
      if (seen) { g.tx = r.x; g.tz = r.z; }
      g.look = 0;
      const canReach = reachable(r, t) && insidePark(r.x, r.z);
      if (seen && canReach) g.lost = 0; else g.lost++;
      const d = dist(g.x, g.z, r.x, r.z);
      if (canReach && d <= t.catch_distance) {
        // Caught! Whatever it was holding falls on the ground, and into the sack it goes.
        if (stackRole(w, g.target)) unstack(w, raccoons, t, "caught");
        tagCatch(w, r); // an ear tag stays clipped on
        if (r.holding) { dropFood(w, r.holding, r.x, r.y + 0.3, r.z, 0, 1.5, 0, true); r.holding = null; }
        for (const k of r.pockets.splice(0)) dropFood(w, k, r.x, r.y + 0.3, r.z, 0, 1.5, 0, true); // (and so does what was in its pockets)
        r.caught = true; r.climb = null;
        g.mode = "bag"; g.timer = Math.round(t.caught_bag_time * tps); g.sus = [0, 0]; g.path = []; g.navTick = 0; g.stuck = 0;
        w.ev.caught++;
        return;
      }
      if (d > 0.6) { go(g.tx, g.tz, t.guard_chase_speed); stuckCheck(g, tps, wade); }
      else { g.facing = turnToward(g.facing, fatan2(r.x - g.x, r.z - g.z), 0.2); g.stuck = 0; } // waits below a raccoon she can't reach
      // Blocked (say, by the carousel)? Re-plan the route, and it counts as losing the raccoon.
      if (g.stuck > tps / 2) { g.lost++; g.direct = false; g.navTick = 0; }
      if (g.lost > t.chase_give_up_time * tps) {
        g.mode = "search"; g.timer = Math.round(t.guard_search_time * tps);
        g.sus[g.target] = 0.4;
        if (!canReach) { g.sus[g.target] = 0; g.ignore[g.target] = Math.round(t.guard_ignore_time * tps); }
        g.target = -1; g.stuck = 0; g.path = [];
      }
      break;
    }
  }
}

/** Counts ticks without progress; returns true once she's been stuck for a second. share: of her usual speed (wading isn't being stuck). */
function stuckCheck(g: Guard, tps: number, share = 1): boolean {
  if (dist(g.x, g.z, g.px, g.pz) < 0.02 * share) g.stuck++; else g.stuck = 0;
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

/** The nearest open ground inside the park to (x, z), wherever that is: not in the backlot, the keepers' yard, the bear pit or the pool. */
export function safeSpot(x: number, z: number): { x: number; z: number } {
  let best = { x: WAYPOINTS[0].x, z: WAYPOINTS[0].z }, bd = Infinity;
  const ok = (px: number, pz: number) => insidePark(px, pz) && walkerClearExact(px, pz, 0.4) && !inPoly(px, pz, BACKLOT.poly) && !inYard(px, pz) && !inBearPit(px, pz) && !inPool(px, pz);
  for (const p of WAYPOINTS) { const d = dist(x, z, p.x, p.z); if (d < bd && ok(p.x, p.z)) { bd = d; best = { x: p.x, z: p.z }; } }
  for (let rad = 0.5; rad < bd; rad += 0.5) for (let i = 0; i < 32; i++) {
    const a = (i * Math.PI) / 16, px = x + fsin(a) * rad, pz = z + fcos(a) * rad;
    if (ok(px, pz)) return { x: px, z: pz };
  }
  return best;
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
