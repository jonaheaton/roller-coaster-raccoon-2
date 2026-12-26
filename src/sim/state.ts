// Pure game state and rules. No DOM, no three.js, no Math.random, no real time.
// Milestone 1 (greybox): two raccoons that walk, sprint, jump, auto-climb and chitter
// around the park block. Guards, guests and pranks come next.
import { createRng, type Rng } from "./rng";
import { fatan2, fcos, fsin, fsqrt } from "./fmath";
import { type Tunables, withOverrides } from "./tunables";
import { type Box, WIRE_Y, boxes, inPlay, spawns } from "./level";
import { awayFrom, clamp, overlapsXZ, segDist, standingOn, supportAt } from "./geom";
import { honestDeal, type Thing, type World, angDiff, chitterAt, createWorld, grab, misbehave, pay, putDown, safeSpot, stackRole, stepWorld, unstack } from "./world";
import { type Pocketed } from "./pockets";
import { type Extra, carAngle, carPos, setDynamic, splashOut, stepSewer, throwThing } from "./attractions";
import { createMovers, stepMovers } from "./movers";
import { OWL, OWL_MOVER, TANGLE, createOwl } from "./nightowl";
import { mischief, mischiefLabel } from "./mischief";
import { bumpProps } from "./props";
import { clinging, tangled, stompComing } from "./messes";
import { hourOfWorld, startedNow } from "./schedule";
export { supportAt };

export type Who = 0 | 1;

export type Command =
  | { type: "start" }
  | { type: "move"; who: Who; dx: number; dz: number; sprint?: boolean } // dx, dz in -1..1, screen-relative
  | { type: "jump"; who: Who }
  | { type: "chitter"; who: Who }
  | { type: "mischief"; who: Who } // whatever the Mischief button says (mischief.ts), or a chitter if it says nothing else
  | { type: "grab"; who: Who; drop?: boolean } // drop: what the player meant (so lag can't turn a pick-up into a drop)
  | { type: "stack"; who: Who } // climb onto your partner, or hop off
  | { type: "putdown"; who: Who; kind: Pocketed } // take this out of a pocket and put it down (from its card)
  | { type: "throw"; who: Who }; // throw what you're holding (rings at the ring toss aim for a bottle)

export type Climb = {
  top: number; boxId: string; dirX: number; dirZ: number;
  phase: "up" | "over"; // rising up the face, then scooting onto the top
  tx: number; tz: number; overTicks: number;
};

export type Raccoon = {
  id: Who;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  facing: number; // radians, 0 = facing +z (toward the camera)
  grounded: boolean;
  climb: Climb | null;
  pushTicks: number;
  airTicks: number; // ticks since last on the ground (for coyote time)
  jumpBuffer: number; // ticks a pressed jump stays waiting
  edgeTicks: number; // ticks spent paused at a ledge
  dx: number; dz: number; sprint: boolean;
  lastChitterTick: number;
  // Counters the renderer diffs to play sounds and effects.
  jumps: number; climbs: number; chitters: number; lands: number;
  maxY: number;
  holding: Thing | null; // food, the hat or the coat, in its mouth
  pockets: Pocketed[]; // keys, keycard, ear tag (pockets.ts)
  caught: boolean; // being carried to the gate by Officer Barb
  stun: number; // ticks dazed after being put out at the gate
} & Extra;

export type GameState = {
  seed: number;
  tick: number;
  phase: "title" | "playing" | "done"; // done: the coaster ride is over and the results card is up
  raccoons: [Raccoon, Raccoon];
  w: World; // guests, the guard, food, coins and pranks
  t: Tunables;
  /** On the guest phone the world belongs to the host: people keep walking locally, but no grabs, chitters or events. */
  remoteWorld?: boolean;
};

const rngs = new WeakMap<GameState, Rng>();
export const rngOf = (s: GameState) => rngs.get(s)!;

function makeRaccoon(id: Who): Raccoon {
  const sp = spawns[id];
  return {
    id, x: sp.x, y: 1.3, z: sp.z, vx: 0, vy: 0, vz: 0, facing: 0, grounded: false, climb: null, pushTicks: 0,
    airTicks: 0, jumpBuffer: 0, edgeTicks: 0,
    dx: 0, dz: 0, sprint: false, lastChitterTick: -1e9,
    jumps: 0, climbs: 0, chitters: 0, lands: 0, maxY: 0,
    holding: null, pockets: [], caught: false, stun: 0,
    ride: null, sewer: null, landV: 0, landTick: -1, launched: false, gas: false, wear: false, left: 0, misT: -1e9, misK: "",
  };
}

export function createState(seed: number, overrides: Partial<Record<keyof Tunables, number>> = {}): GameState {
  const t = withOverrides(overrides);
  const s: GameState = { seed, tick: 0, phase: "title", raccoons: [makeRaccoon(0), makeRaccoon(1)], w: createWorld(seed, t), t };
  rngs.set(s, createRng(seed));
  return s;
}

export function step(s: GameState, commands: Command[] = []): void {
  const w = s.w, host = s.phase === "playing" && !s.remoteWorld && w.finale < 0;
  for (const c of commands) {
    if (c.type === "start") { if (s.phase === "title") s.phase = "playing"; continue; }
    const r = s.raccoons[c.who];
    if (!r || ((r.caught || r.stun > 0) && c.type !== "move")) continue; // carried or dazed: no actions
    const role = stackRole(w, r.id);
    if (c.type === "move") { r.dx = clamp(c.dx, -1, 1); r.dz = clamp(c.dz, -1, 1); r.sprint = !!c.sprint; continue; }
    if (c.type === "stack") {
      if (!host || r.sewer || r.ride) continue;
      if (role) { const blown = misbehave(w, s.raccoons, s.t); if (!blown) unstack(w, s.raccoons, s.t, "hop"); }
      else tryStack(s, r);
      continue;
    }
    if (c.type === "putdown") { if (host && !misbehave(w, s.raccoons, s.t)) putDown(w, r, c.kind, s.t); continue; } // (either half of a stack)
    // In a stack the bottom raccoon is the legs: it can't grab, jump or chitter (its paws are full).
    if (role === "bottom") continue;
    if (c.type === "grab") {
      if (host && (c.drop === undefined || c.drop === !!r.holding || r.sewer || r.ride)) {
        // In the coat, grabbing where Barb can see blows the disguise (buying a ticket is fine).
        if (!honestDeal(w, r, s.t) && misbehave(w, s.raccoons, s.t)) continue; // buying a ticket or selling a snack in the coat is fine
        grab(w, r, s.tick, s.t, s.raccoons);
      }
      continue;
    }
    if (c.type === "throw") {
      if (host && !r.sewer && !(role === "top" && misbehave(w, s.raccoons, s.t))) throwThing(w, r, s.tick, s.t);
      continue;
    }
    if (c.type === "jump") {
      if (role === "top") { if (host && !misbehave(w, s.raccoons, s.t)) unstack(w, s.raccoons, s.t, "hop"); continue; } // jumping off the top
      r.jumpBuffer = Math.round(s.t.jump_buffer_time * s.t.ticksPerSecond);
    } else if (c.type === "chitter" || c.type === "mischief") {
      if (c.type === "mischief" && (host ? !mischief(w, r, s.tick, s.t) : mischiefLabel(w, r, s.t) !== null)) continue;
      if (s.tick - r.lastChitterTick >= s.t.chitter_cooldown * s.t.ticksPerSecond) {
        r.lastChitterTick = s.tick;
        r.chitters++;
        if (host) { misbehave(w, s.raccoons, s.t); chitterAt(w, r, s.t, s.tick, s.raccoons); }
      }
    }
  }
  if (s.phase !== "playing") return;
  s.tick++;
  // The coaster ride: both raccoons are on the train; the round ends when it pulls back in.
  if (w.finale >= 0) {
    for (const r of s.raccoons) { r.dx = r.dz = 0; r.vx = r.vy = r.vz = 0; }
    if (!s.remoteWorld) stepWorld(w, s.raccoons, s.tick, s.t);
    if (s.tick - w.finale >= s.t.finale_ride_time * s.t.ticksPerSecond && !s.remoteWorld) s.phase = "done";
    return;
  }
  setDynamic(w, s.raccoons, s.t); // the drop tower's ring, the bucket and the doors, with anyone standing on them
  { // ride cars and vehicles, with their riders
    const mv = stepMovers(w.movers ??= createMovers(), s.raccoons, s.t, w.att.ridePower.owl, tangled(w, s.t) ? { mover: OWL_MOVER, s: TANGLE.snag } : null);
    if (!s.remoteWorld) {
      w.ev.knocks += mv.knocks;
      // A whole lap of the Night Owl without getting off: a joyride.
      w.owl ??= createOwl();
      s.raccoons.forEach((r, who) => {
        const d = mv.rides.find((m) => m.mover === OWL_MOVER && m.who === who)?.d;
        w.owl.ride[who] = d === undefined ? 0 : w.owl.ride[who] + d;
        // (most of a lap counts: hopping on a moment late and off at the station is still a joyride)
        if (w.owl.ride[who] >= OWL.len * s.t.joyride_share && w.pranks.joyride < 0) { pay(w, "joyride", s.tick, s.t.joyride_coins, r.id); w.note = { text: "A whole lap of the Night Owl. Wheee!", until: s.tick + Math.round(2.5 * s.t.ticksPerSecond) }; }
      });
    }
  }
  const st = w.stack;
  for (const r of s.raccoons) {
    if (r.caught) continue; // Officer Barb is carrying it (the world moves it)
    if (r.sewer) { if (r.stun > 0) r.stun--; stepSewer(r, s.t); continue; } // underground
    if (st && st.top === r.id) continue; // riding on its partner's shoulders (placed below)
    // Dazed after being put out at the gate: no control for a moment. Holding on at the popcorn cart: it takes a proper push to let go.
    const dx = r.dx, dz = r.dz, dazed = r.stun > 0, stunned = dazed || clinging(w, r.id);
    if (dazed) r.stun--; if (stunned) r.dx = r.dz = 0;
    stepRaccoon(s, r, !!st && st.bottom === r.id);
    if (!r.climb && !r.ride && !r.sewer) bumpProps(w, r, r.sprint && !(st && st.bottom === r.id), s.t);
    if (stunned) { r.dx = dx; r.dz = dz; } // keep the stick input for when the daze ends
    if (!s.remoteWorld && !r.climb && !r.ride && !inPlay(r.x, r.z)) bringBack(s, r);
    if (!s.remoteWorld && splashOut(r, s.t)) { w.ev.splashes++; if (st && (st.bottom === r.id || st.top === r.id)) unstack(w, s.raccoons, s.t, "topple"); }
  }
  if (st) stepStack(s, st);
  if (!s.remoteWorld) {
    stepWorld(w, s.raccoons, s.tick, s.t);
    // The park's schedule: count each event as it begins (the clock on the screen says what's on; content reacts through isOn()).
    w.ev.events += startedNow(s).length;
  } else {
    // Guest phone: keep people walking between snapshots, but events (sounds, toasts, coins),
    // the stack, the ticket and the ride only ever come from the host, so nothing plays twice.
    const keep = JSON.stringify({ ev: w.ev, coins: w.coins, pranks: w.pranks, stack: w.stack, ticket: w.ticket, finale: w.finale, payBy: w.payBy, say: w.say, lastPrank: w.lastPrank });
    const caught = s.raccoons.map((r) => [r.caught, r.holding, r.stun, r.launched, r.pockets.slice()] as const);
    stepWorld(w, s.raccoons, s.tick, s.t, true);
    Object.assign(w, JSON.parse(keep));
    s.raccoons.forEach((r, i) => { [r.caught, r.holding, r.stun, r.launched, r.pockets] = caught[i]; });
  }
}

/** Last resort: a raccoon that got out of the park and its streets somehow is put back at the nearest safe spot in the park, dazed. */
function bringBack(s: GameState, r: Raccoon) {
  if (stackRole(s.w, r.id)) unstack(s.w, s.raccoons, s.t, "topple");
  const p = safeSpot(r.x, r.z);
  r.x = p.x; r.z = p.z; r.y = 0; r.vx = r.vy = r.vz = 0; r.grounded = true; r.climb = null; r.launched = false;
  r.stun = Math.round(s.t.release_stun_time * s.t.ticksPerSecond);
}

/** Climb onto your partner's shoulders, if it's right there on the same level. A held coat goes on. */
function tryStack(s: GameState, r: Raccoon) {
  const p = s.raccoons[r.id === 0 ? 1 : 0], t = s.t;
  const ok = (q: Raccoon) => !q.caught && q.stun <= 0 && !q.climb && q.grounded && !q.ride && !q.sewer;
  if (!ok(r) || !ok(p) || Math.hypot(r.x - p.x, r.z - p.z) > t.stack_range || Math.abs(r.y - p.y) > 0.35) return;
  const coat = r.holding === "coat" || p.holding === "coat";
  if (r.holding === "coat") r.holding = null;
  if (p.holding === "coat") p.holding = null;
  s.w.stack = { bottom: p.id, top: r.id, coat, wobble: 0, armed: false };
  r.climbs++; // the scrabble sound
  s.w.ev.stacks++;
  stepStack(s, s.w.stack);
}

/** Keep the top raccoon on its partner's shoulders. Opposite sticks for a while topple it. */
function stepStack(s: GameState, st: NonNullable<World["stack"]>) {
  const b = s.raccoons[st.bottom], top = s.raccoons[st.top], t = s.t;
  top.x = b.x; top.z = b.z; top.y = b.y + t.stack_height;
  top.vx = b.vx; top.vz = b.vz; top.vy = 0; top.grounded = true; top.airTicks = 0; top.climb = null; top.jumpBuffer = 0;
  const mt = Math.hypot(top.dx, top.dz), mb = Math.hypot(b.dx, b.dz);
  top.facing = mt > 0.3 ? fatan2(top.dx, top.dz) : b.facing; // the top looks where its stick points
  if (s.remoteWorld) return;
  if (mt < 0.3) st.armed = true; // a stick still held from walking up to the partner doesn't count
  const opposed = st.armed && mt > 0.5 && mb > 0.5 && (top.dx * b.dx + top.dz * b.dz) / (mt * mb) < -0.3;
  st.wobble = opposed ? st.wobble + 1 : Math.max(0, st.wobble - 2);
  if (st.wobble > t.stack_wobble_time * t.ticksPerSecond) { if (!misbehave(s.w, s.raccoons, t)) unstack(s.w, s.raccoons, t, "topple"); }
}

// ---------- movement and collision ----------

/** A box that blocks sideways movement for a raccoon whose feet are at y. */
function isWall(bx: Box, y: number, t: Tunables): boolean {
  return bx.y1 > y + t.step_height && bx.y0 < y + t.raccoon_height;
}

/** The part of a step (vx, vz) from (x, z) that gets past the walls in its way, or null if there's no sliding here (something
 *  climbable). Only ever takes speed away. */
function slideAlong(x: number, z: number, vx: number, vz: number, y: number, t: Tunables): { x: number; z: number } | null {
  const len = fsqrt(vx * vx + vz * vz), ahead = Math.max(len, 0.05), still = 0.0225 * ahead * ahead;
  if (len === 0) return null;
  vx *= ahead / len; vz *= ahead / len; // (look a full step ahead even from a standstill, so both sides of a corner count)
  const wx = vx, wz = vz;
  const near = boxes.filter((bx) => isWall(bx, y, t) && overlapsXZ(x, z, t.raccoon_radius + ahead + 1e-3, bx));
  for (let k = 0; k < 4; k++) {
    let worst = -1e-9, n: { x: number; z: number } | null = null, hit = false;
    for (const bx of near) {
      if (!overlapsXZ(x + vx, z + vz, t.raccoon_radius, bx)) continue;
      if (bx.climbable) return null;
      hit = true;
      const o = awayFrom(x, z, bx), into = o ? vx * o.x + vz * o.z : 0;
      if (o && into < worst) { worst = into; n = o; }
    }
    // (Pushing within 8 degrees or so of straight at it, or into a corner that would turn you back: stand still.)
    if (!hit) return vx * vx + vz * vz < still || vx * wx + vz * wz <= 0 ? { x: 0, z: 0 } : { x: (vx * len) / ahead, z: (vz * len) / ahead };
    if (!n) return null;
    vx -= (worst - 1e-6) * n.x; vz -= (worst - 1e-6) * n.z; // (a hair off the wall, so rounding can't catch on it)
  }
  return { x: 0, z: 0 }; // wedged into a corner
}

function stepRaccoon(s: GameState, r: Raccoon, carrying = false) {
  const t = s.t, tps = t.ticksPerSecond;
  if (carrying) { r.jumpBuffer = 0; r.sprint = false; } // a raccoon with a partner on its shoulders can't jump or run
  const wantsJump = r.jumpBuffer > 0;
  if (r.jumpBuffer > 0) r.jumpBuffer--;

  // In a Ferris wheel car: carried round until you jump out.
  if (r.ride) {
    if (wantsJump) {
      r.ride = null; r.jumpBuffer = 0;
      r.vy = fsqrt(2 * t.gravity * t.jump_height); r.grounded = false; r.airTicks = 1e6; r.jumps++;
      r.vx = r.vz = 0; r.z += 0.6; // out of the car's side, clear of the wheel
    } else {
      const c = carPos(s.w, r.ride.car);
      r.x = c.x; r.y = c.y; r.z = c.z; r.vx = r.vy = r.vz = 0; r.grounded = true; r.airTicks = 0;
      if (Math.hypot(r.dx, r.dz) > 0.3) r.facing = fatan2(r.dx, r.dz);
      r.maxY = Math.max(r.maxY, r.y);
      return;
    }
  }

  // Mid-climb: rise up the face, then scoot smoothly onto the top.
  if (r.climb) {
    const c = r.climb;
    if (c.phase === "up") {
      r.y += t.climb_speed / tps;
      if (r.y >= c.top) {
        r.y = c.top;
        c.phase = "over";
        c.overTicks = Math.max(1, Math.round(t.climb_over_time * tps));
      }
    } else {
      r.x += (c.tx - r.x) / c.overTicks;
      r.z += (c.tz - r.z) / c.overTicks;
      if (--c.overTicks <= 0) {
        r.x = c.tx; r.z = c.tz;
        r.climb = null;
        r.vx = r.vz = r.vy = 0;
        r.grounded = true;
        r.airTicks = 0;
      }
    }
    r.maxY = Math.max(r.maxY, r.y);
    return;
  }

  // Horizontal velocity eases toward the stick direction (quick, but not instant).
  const mag = fsqrt(r.dx * r.dx + r.dz * r.dz);
  const norm = mag > 1 ? 1 / mag : 1;
  const speed = (carrying ? t.stacked_walk_speed : r.sprint ? t.raccoon_sprint_speed : t.raccoon_walk_speed) / tps;
  const a = Math.min(1, 1 / Math.max(1, t.move_accel_time * tps));
  if (!(r.launched && !r.grounded)) { // flung by a seesaw or a bumper car: no steering in the air
    r.vx += (r.dx * norm * speed - r.vx) * a;
    r.vz += (r.dz * norm * speed - r.vz) * a;
    if (mag > 0.05) r.facing = fatan2(r.dx, r.dz);
  }
  wireAssist(r, mag);
  // Coming down on the condiment table hard enough to squirt it: drop onto it, even with the stick still pushed (a thumb can't let
  // go in time). You go on facing where the stick points, so the squirt can still be aimed.
  if (!r.grounded && r.vy < 0 && stompComing(r, t)) { r.vx *= t.stomp_drift; r.vz *= t.stomp_drift; }

  let climbTarget: Box | null = null;
  let slant = false, canClimb = false; // what was in the way: a slanted wall; something climbable
  let atEdge = false;
  const edgePauseTicks = t.edge_pause_time * tps;
  // Already overlapping a wall (landed on the end of an ivy patch beside the fence, say)? Moving away from it is always allowed.
  const embedded = boxes.filter((bx) => isWall(bx, r.y, t) && overlapsXZ(r.x, r.z, t.raccoon_radius, bx));
  const kept = inPlay(r.x, r.z); // nobody leaves the park and its streets, however high they jump
  const tryMove = (nx: number, nz: number): boolean => {
    if (kept && !inPlay(nx, nz)) return false;
    for (const bx of boxes) {
      if (!isWall(bx, r.y, t) || !overlapsXZ(nx, nz, t.raccoon_radius, bx)) continue;
      if (embedded.includes(bx) && clearance(nx, nz, bx) > clearance(r.x, r.z, bx) + 1e-6) continue;
      if (bx.climbable && (bx.tall || bx.y1 - r.y <= t.climb_reach + 1e-9)) climbTarget = bx;
      if (bx.climbable) canClimb = true; else if (bx.seg || bx.round || bx.poly) slant = true;
      return false;
    }
    // Ledge hesitation: walking off something tall pauses briefly first. Running goes straight over.
    if (r.grounded && !r.sprint && r.y > t.step_height && supportAt(nx, nz, r.y, t) < r.y - t.step_height) {
      atEdge = true;
      if (r.edgeTicks < edgePauseTicks) return false;
    }
    return true;
  };
  const x0 = r.x, z0 = r.z, vx0 = r.vx, vz0 = r.vz;
  if (r.vx !== 0 && tryMove(r.x + r.vx, r.z)) r.x += r.vx; else if (r.vx !== 0 && !atEdge) r.vx = 0;
  if (r.vz !== 0 && tryMove(r.x, r.z + r.vz)) r.z += r.vz; else if (r.vz !== 0 && !atEdge) r.vz = 0;
  // Trying x and z one at a time slides along walls that run straight up or across, but sticks on slanted and round ones:
  // there, keep the part of the step that runs along the wall. Never on something climbable: pushing at that means climb it.
  if (slant && !canClimb && !atEdge && !embedded.length && !r.launched) {
    const v = slideAlong(x0, z0, vx0, vz0, r.y, t);
    if (v) {
      r.x = x0; r.z = z0; r.vx = v.x; r.vz = v.z;
      if (tryMove(x0 + v.x, z0 + v.z)) { r.x += v.x; r.z += v.z; }
    }
  }
  r.edgeTicks = atEdge && mag > 0.3 ? r.edgeTicks + 1 : 0;

  // Auto-climb: jump at a climbable edge, or keep pushing into it briefly.
  // Jump-only ledges (the carousel roof) can't be walked up: you must jump at them.
  if (climbTarget && mag > 0.3 && !carrying) {
    r.pushTicks++;
    // Rising from a jump counts; stepping or falling off something does not.
    const pushOk = !(climbTarget as Box).jumpOnly || (!r.grounded && r.vy > 0);
    if (wantsJump || (pushOk && r.pushTicks >= t.climb_hold_time * tps)) {
      const bx = climbTarget as Box;
      const dirX = r.dx * norm, dirZ = r.dz * norm;
      const ix = Math.min(t.raccoon_radius, bx.w / 2), iz = Math.min(t.raccoon_radius, bx.d / 2);
      let tx = clamp(r.x + dirX * t.climb_over_distance, bx.x - bx.w / 2 + ix, bx.x + bx.w / 2 - ix);
      let tz = clamp(r.z + dirZ * t.climb_over_distance, bx.z - bx.d / 2 + iz, bx.z + bx.d / 2 - iz);
      if (bx.seg) { // a wall (the ivy patches): land on top of it, right where you climbed
        const [ax, az, ex2, ez2] = bx.seg, dx = ex2 - ax, dz = ez2 - az, l2 = dx * dx + dz * dz;
        const end = Math.min(0.45, (1.5 + t.raccoon_radius + 0.3) / Math.sqrt(l2)); // the ends of an ivy patch tuck under the fence
        const k = clamp(((r.x - ax) * dx + (r.z - az) * dz) / l2, end, 1 - end);
        tx = ax + dx * k; tz = az + dz * k;
      } else if (bx.round) { // pull the landing spot inside the circle
        const ex = tx - bx.x, ez = tz - bx.z, d = fsqrt(ex * ex + ez * ez), lim = bx.w / 2 - ix;
        if (d > lim) { tx = bx.x + (ex / d) * lim; tz = bx.z + (ez / d) * lim; }
      }
      r.climb = { top: bx.y1, boxId: bx.id, dirX, dirZ, phase: "up", overTicks: 0, tx, tz };
      r.facing = fatan2(dirX, dirZ);
      r.pushTicks = 0;
      r.jumpBuffer = 0;
      r.vx = r.vz = r.vy = 0;
      r.grounded = false;
      r.climbs++;
      return;
    }
  } else r.pushTicks = 0;

  // Jump, with coyote time (just walked off a ledge) and buffering (pressed just before landing).
  if (wantsJump && (r.grounded || r.airTicks <= t.coyote_time * tps) && r.vy <= 0) {
    r.vy = fsqrt(2 * t.gravity * t.jump_height);
    r.grounded = false;
    r.airTicks = 1e6; // no second coyote jump
    r.jumpBuffer = 0;
    r.jumps++;
  }

  // Gravity (heavier on the way down), ceilings and landing.
  r.vy -= (t.gravity * (r.vy < 0 ? t.fall_gravity_multiplier : 1)) / tps;
  let ny = r.y + r.vy / tps;
  const footR = t.raccoon_radius * 0.5;
  for (const bx of boxes) {
    if (r.vy > 0 && bx.y0 >= r.y + t.raccoon_height - 1e-9 && ny + t.raccoon_height > bx.y0 && overlapsXZ(r.x, r.z, footR, bx)) {
      ny = bx.y0 - t.raccoon_height; // bonk
      r.vy = 0;
    }
  }
  const support = supportAt(r.x, r.z, r.y, t);
  if (ny <= support) {
    if (!r.grounded) { r.landV = r.vy; r.landTick = s.tick; }
    if (!r.grounded && r.vy < -3) r.lands++;
    ny = support;
    r.vy = 0;
    r.grounded = true;
    r.airTicks = 0;
  } else {
    r.grounded = false;
    r.airTicks++;
  }
  r.y = ny;
  r.maxY = Math.max(r.maxY, r.y);
  zapCheck(s, r);
  rideCarousel(s, r);
  boardFerris(s, r, carrying);
}

/** With the wires' zapper armed (junction box on the alley pole), a raccoon on a wire (not a pole top) gets a jolt and is thrown off. */
const poles = boxes.filter((b) => b.kind === "utility");
function zapCheck(s: GameState, r: Raccoon) {
  if (!s.w.att.wiresLive || !r.grounded || Math.abs(r.y - WIRE_Y) > 0.05) return;
  if (poles.some((p) => overlapsXZ(r.x, r.z, s.t.raccoon_radius * 0.5, p))) return; // the pole's cap is safe to stand on
  const w = wires.find((q) => overlapsXZ(r.x, r.z, s.t.raccoon_radius * 0.5, q));
  if (!w) return;
  // Thrown off sideways (across the wire), so you fall clear of it.
  const [ax, az, bx, bz] = w.seg!, nx = -(bz - az) / w.w, nz = (bx - ax) / w.w, side = (r.x - ax) * nx + (r.z - az) * nz >= 0 ? 1 : -1;
  const tps = s.t.ticksPerSecond;
  r.vx = (nx * side * 2.6) / tps; r.vz = (nz * side * 2.6) / tps; r.vy = 3; r.grounded = false; r.launched = true; r.airTicks = 1e6;
  r.stun = Math.round(s.t.zap_stun * tps);
  if (!s.remoteWorld) s.w.ev.zaps++;
}

/** Standing on the Ferris wheel's boarding deck when a car comes round the bottom: you're in. */
function boardFerris(s: GameState, r: Raccoon, carrying: boolean) {
  if (!r.grounded || carrying || stackRole(s.w, r.id) || standingOn(r.x, r.z, r.y, s.t)?.kind !== "ferrisdeck") return;
  for (let k = 0; k < 8; k++) {
    if (Math.abs(angDiff(carAngle(s.w, k), 0)) > 0.09) continue;
    const c = carPos(s.w, k);
    if (Math.hypot(c.x - r.x, c.z - r.z) < 1.0) { r.ride = { car: k }; r.climbs++; return; }
  }
}

/** How far a point is from a wall's solid core (bigger: farther out). */
function clearance(x: number, z: number, bx: Box): number {
  if (bx.seg) return segDist(x, z, bx.seg[0], bx.seg[1], bx.seg[2], bx.seg[3]);
  if (bx.round) return Math.hypot(x - bx.x, z - bx.z);
  return Math.hypot(Math.max(0, Math.abs(x - bx.x) - bx.w / 2), Math.max(0, Math.abs(z - bx.z) - bx.d / 2)) + 1e-3 * Math.hypot(x - bx.x, z - bx.z);
}

/** On a telephone wire: walk along it like a tightrope (the stick picks the wire; you stay on it). */
const wires = boxes.filter((b) => b.kind === "wire");
function wireAssist(r: Raccoon, mag: number) {
  if (!r.grounded || Math.abs(r.y - WIRE_Y) > 0.05 || mag < 0.2) return;
  let best: Box | null = null, bc = 0.35;
  for (const w of wires) {
    const [ax, az, bx, bz] = w.seg!;
    if (segDist(r.x, r.z, ax, az, bx, bz) > 0.4) continue;
    const ux = (bx - ax) / w.w, uz = (bz - az) / w.w, c = Math.abs(ux * r.dx + uz * r.dz) / mag;
    if (c > bc) { bc = c; best = w; }
  }
  if (!best) return;
  const [ax, az, bx, bz] = best.seg!, ux = (bx - ax) / best.w, uz = (bz - az) / best.w;
  const along = r.vx * ux + r.vz * uz;
  r.vx = ux * along; r.vz = uz * along;
  // Ease back onto the middle of the wire.
  const off = (r.x - ax) * -uz + (r.z - az) * ux;
  r.x += uz * off * 0.25; r.z -= ux * off * 0.25;
}

const carousel = boxes.find((bx) => bx.kind === "carousel")!;
void clamp;
/** Angle of the merry-go-round, derived from the tick so the render and every player agree. */
export function carouselAngle(s: GameState): number {
  return (s.tick / s.t.ticksPerSecond) * s.t.carousel_spin;
}
/** A raccoon standing on the turning platform is carried round with it, and turns with it. */
function rideCarousel(s: GameState, r: Raccoon): void {
  if (!r.grounded || r.climb || Math.abs(r.y - carousel.y1) > 1e-6) return;
  const ex = r.x - carousel.x, ez = r.z - carousel.z;
  if (ex * ex + ez * ez > (carousel.w / 2) * (carousel.w / 2)) return;
  const a = s.t.carousel_spin / s.t.ticksPerSecond, c = fcos(a), sn = fsin(a);
  // Same sense as three.js rotation.y: x' = x cos a + z sin a, z' = -x sin a + z cos a.
  r.x = carousel.x + ex * c + ez * sn;
  r.z = carousel.z - ex * sn + ez * c;
  r.facing += a;
}

/** The park clock, 0 to 24, derived from the tick so every player sees the same time. */
export function hourOf(s: GameState): number {
  return hourOfWorld(s);
}

export function hashState(s: GameState): string {
  const q = (v: number) => Math.round(v * 1000);
  const str = JSON.stringify({ tick: s.tick, r: s.raccoons.map((r) => [q(r.x), q(r.y), q(r.z), q(r.vy), r.climbs, r.chitters, r.holding, r.pockets, r.caught, r.ride, r.sewer]),
    a: [q(s.w.att.ferris), s.w.att.drop, (s.w.movers ?? []).map((m) => [q(m.s), m.wait]), s.w.clock?.shift ?? 0, s.w.att.bumper.map((c) => [q(c.x), q(c.z)]), s.w.att.moles, s.w.coins],
    w: [s.w.rng, s.w.coins, s.w.guests.map((g) => [q(g.x), q(g.z), g.food]), s.w.guards.map((g) => [q(g.x), q(g.z), g.mode]), s.w.items.map((it) => [it.kind, q(it.x), q(it.z)]),
      q(s.w.owner.x), q(s.w.owner.z), s.w.owner.mode, s.w.owner.hat, s.w.stack, s.w.ticket, s.w.finale, s.w.pranks, s.w.att.away, s.w.att.washed, s.w.att.ridePower],
    l: [s.w.props, s.w.hush, s.raccoons.map((r) => [r.gas, r.wear, r.left])],
    m: [s.w.messes, s.w.popper, s.w.crew.map((c) => [q(c.x), q(c.z), c.mode, c.leg, c.timer, c.job, c.cart, c.box, c.seek, c.soap])] });
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16);
}

