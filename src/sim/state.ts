// Pure game state and rules. No DOM, no three.js, no Math.random, no real time.
// Milestone 1 (greybox): two raccoons that walk, sprint, jump, auto-climb and chitter
// around the park block. Guards, guests and pranks come next.
import { createRng, type Rng } from "./rng";
import { fatan2, fsqrt } from "./fmath";
import { type Tunables, withOverrides } from "./tunables";
import { type Box, boxes, spawns } from "./level";

export type Who = 0 | 1;

export type Command =
  | { type: "start" }
  | { type: "move"; who: Who; dx: number; dz: number; sprint?: boolean } // dx, dz in -1..1, screen-relative
  | { type: "jump"; who: Who }
  | { type: "chitter"; who: Who };

export type Climb = { top: number; boxId: string; dirX: number; dirZ: number };

export type Raccoon = {
  id: Who;
  x: number; y: number; z: number;
  vy: number;
  facing: number; // radians, 0 = facing +z (toward the camera)
  grounded: boolean;
  climb: Climb | null;
  pushTicks: number;
  dx: number; dz: number; sprint: boolean;
  jumpQueued: boolean;
  lastChitterTick: number;
  // Counters the renderer diffs to play sounds and effects.
  jumps: number; climbs: number; chitters: number; lands: number;
  maxY: number;
};

export type GameState = {
  seed: number;
  tick: number;
  phase: "title" | "playing";
  raccoons: [Raccoon, Raccoon];
  t: Tunables;
};

const rngs = new WeakMap<GameState, Rng>();
export const rngOf = (s: GameState) => rngs.get(s)!;

function makeRaccoon(id: Who): Raccoon {
  const sp = spawns[id];
  return {
    id, x: sp.x, y: 1.3, z: sp.z, vy: 0, facing: 0, grounded: false, climb: null, pushTicks: 0,
    dx: 0, dz: 0, sprint: false, jumpQueued: false, lastChitterTick: -1e9,
    jumps: 0, climbs: 0, chitters: 0, lands: 0, maxY: 0,
  };
}

export function createState(seed: number, overrides: Partial<Record<keyof Tunables, number>> = {}): GameState {
  const t = withOverrides(overrides);
  const s: GameState = { seed, tick: 0, phase: "title", raccoons: [makeRaccoon(0), makeRaccoon(1)], t };
  rngs.set(s, createRng(seed));
  return s;
}

export function step(s: GameState, commands: Command[] = []): void {
  for (const c of commands) {
    if (c.type === "start") { if (s.phase !== "playing") s.phase = "playing"; continue; }
    const r = s.raccoons[c.who];
    if (!r) continue;
    if (c.type === "move") { r.dx = clamp(c.dx, -1, 1); r.dz = clamp(c.dz, -1, 1); r.sprint = !!c.sprint; }
    else if (c.type === "jump") r.jumpQueued = true;
    else if (c.type === "chitter") {
      if (s.tick - r.lastChitterTick >= s.t.chitter_cooldown * s.t.ticksPerSecond) {
        r.lastChitterTick = s.tick;
        r.chitters++;
      }
    }
  }
  if (s.phase !== "playing") return;
  s.tick++;
  for (const r of s.raccoons) stepRaccoon(s, r);
}

// ---------- movement and collision ----------

function overlapsXZ(x: number, z: number, rad: number, bx: Box): boolean {
  const cx = clamp(x, bx.x - bx.w / 2, bx.x + bx.w / 2);
  const cz = clamp(z, bx.z - bx.d / 2, bx.z + bx.d / 2);
  const ex = x - cx, ez = z - cz;
  return ex * ex + ez * ez < rad * rad;
}

/** A box that blocks sideways movement for a raccoon whose feet are at y. */
function isWall(bx: Box, y: number, t: Tunables): boolean {
  return bx.y1 > y + t.step_height && bx.y0 < y + t.raccoon_height;
}

function stepRaccoon(s: GameState, r: Raccoon) {
  const t = s.t, tps = t.ticksPerSecond;
  const jump = r.jumpQueued;
  r.jumpQueued = false;

  // Mid-climb: rise until level with the top, then hop onto it.
  if (r.climb) {
    r.y += t.climb_speed / tps;
    if (r.y >= r.climb.top) {
      const bx = boxes.find((b) => b.id === r.climb!.boxId)!;
      r.y = r.climb.top;
      const ix = Math.min(t.raccoon_radius, bx.w / 2), iz = Math.min(t.raccoon_radius, bx.d / 2);
      r.x = clamp(r.x + r.climb.dirX * 0.5, bx.x - bx.w / 2 + ix, bx.x + bx.w / 2 - ix);
      r.z = clamp(r.z + r.climb.dirZ * 0.5, bx.z - bx.d / 2 + iz, bx.z + bx.d / 2 - iz);
      r.climb = null;
      r.vy = 0;
      r.grounded = true;
    }
    r.maxY = Math.max(r.maxY, r.y);
    return;
  }

  // Horizontal movement, one axis at a time so the raccoon slides along walls.
  const mag = fsqrt(r.dx * r.dx + r.dz * r.dz);
  const norm = mag > 1 ? 1 / mag : 1;
  const speed = (r.sprint ? t.raccoon_sprint_speed : t.raccoon_walk_speed) / tps;
  const mx = r.dx * norm * speed, mz = r.dz * norm * speed;
  if (mag > 0.05) r.facing = fatan2(r.dx, r.dz);

  let climbTarget: Box | null = null;
  const tryMove = (nx: number, nz: number): boolean => {
    for (const bx of boxes) {
      if (!isWall(bx, r.y, t) || !overlapsXZ(nx, nz, t.raccoon_radius, bx)) continue;
      if (bx.climbable && bx.y1 - r.y <= t.climb_reach + 1e-9) climbTarget = bx;
      return false;
    }
    return true;
  };
  if (mx !== 0 && tryMove(r.x + mx, r.z)) r.x += mx;
  if (mz !== 0 && tryMove(r.x, r.z + mz)) r.z += mz;

  // Auto-climb: jump at a climbable edge, or keep pushing into it briefly.
  if (climbTarget && mag > 0.3) {
    r.pushTicks++;
    if (jump || r.pushTicks >= t.climb_hold_time * tps) {
      const bx = climbTarget as Box;
      r.climb = { top: bx.y1, boxId: bx.id, dirX: (r.dx * norm) || 0, dirZ: (r.dz * norm) || 0 };
      r.pushTicks = 0;
      r.vy = 0;
      r.grounded = false;
      r.climbs++;
      return;
    }
  } else r.pushTicks = 0;

  // Jump.
  if (jump && r.grounded) {
    r.vy = fsqrt(2 * t.gravity * t.jump_height);
    r.grounded = false;
    r.jumps++;
  }

  // Gravity, ceilings and landing.
  r.vy -= t.gravity / tps;
  let ny = r.y + r.vy / tps;
  let support = 0;
  const footR = t.raccoon_radius * 0.5;
  for (const bx of boxes) {
    if (!overlapsXZ(r.x, r.z, footR, bx)) continue;
    if (bx.y1 <= r.y + t.step_height + 1e-9) support = Math.max(support, bx.y1);
    else if (r.vy > 0 && bx.y0 >= r.y + t.raccoon_height - 1e-9 && ny + t.raccoon_height > bx.y0) {
      ny = bx.y0 - t.raccoon_height; // bonk
      r.vy = 0;
    }
  }
  if (ny <= support) {
    if (!r.grounded && r.vy < -3) r.lands++;
    ny = support;
    r.vy = 0;
    r.grounded = true;
  } else r.grounded = false;
  r.y = ny;
  r.maxY = Math.max(r.maxY, r.y);
}

export function hashState(s: GameState): string {
  const q = (v: number) => Math.round(v * 1000);
  const str = JSON.stringify({ tick: s.tick, r: s.raccoons.map((r) => [q(r.x), q(r.y), q(r.z), q(r.vy), r.climbs, r.chitters]) });
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16);
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
