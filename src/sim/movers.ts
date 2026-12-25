// Moving platforms: anything that runs along a fixed track and can carry a raccoon. Coaster
// trains, the parade float, log-flume boats, the animal-control van: each is a MoverDef (a
// path and some cars), its place along the path lives in the world (w.movers), and each car is
// a round collision box that moves every tick. A raccoon standing on a car moves with it; one
// in a car's way gets shoved aside, and knocked flying if the car is fast.
// Pure and deterministic: no Math.random, no Date; trig through fmath.
import { type Box, LAYOUT, boxes } from "./level";
import { overlapsXZ } from "./geom";
import { fatan2 } from "./fmath";
import type { Tunables } from "./tunables";

export type MoverDef = {
  id: string;
  /** Track points [x, y, z]: y is the height of the car's deck (where a rider's feet are). */
  pts: [number, number, number][];
  /** Closed loop, or an open track that the train runs to the end of and back. */
  closed: boolean;
  /** Metres per second, or the name of a tunable holding it. */
  speed: number | keyof Tunables;
  cars: number;
  gap: number; // metres between car centres along the track
  carR: number; // car radius (cars collide as cylinders, so they can turn freely)
  carH: number; // car thickness below the deck
  powered?: boolean; // stops in a blackout
  /** Stations: the train waits this many seconds when its front car reaches s (metres along). */
  stops?: { s: number; secs: number | keyof Tunables }[];
  /** Only ever shoves people aside, never knocks them flying (a slow or swinging ride). */
  gentle?: boolean;
  /** Render hints (the sim ignores them). */
  look?: { color?: number; track?: boolean; model?: string };
};

export type MoverState = { s: number; dir: 1 | -1; wait: number; v: number };

type Track = { def: MoverDef; cum: number[]; len: number; cars: Box[] };
export const TRACKS: Track[] = [];

/** Adds a mover to the park (at load time, before any world is made). Returns its index. */
export function registerMover(def: MoverDef): number {
  const cum = [0];
  const n = def.pts.length, segs = def.closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const a = def.pts[i], b = def.pts[(i + 1) % n];
    cum.push(cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]));
  }
  const cars: Box[] = [];
  for (let k = 0; k < def.cars; k++) {
    const p = def.pts[0];
    const bx: Box = { id: `${def.id}-car${k}`, kind: "car", x: p[0], z: p[2], w: def.carR * 2, d: def.carR * 2, y0: p[1] - def.carH, y1: p[1], climbable: true, round: true, dyn: "mover" };
    boxes.push(bx);
    cars.push(bx);
  }
  TRACKS.push({ def, cum, len: cum[cum.length - 1], cars });
  return TRACKS.length - 1;
}

// The park's own movers, from the layout file.
for (const def of (LAYOUT as unknown as { movers?: MoverDef[] }).movers ?? []) registerMover(def);

export function createMovers(): MoverState[] {
  return TRACKS.map(() => ({ s: 0, dir: 1, wait: 0, v: 0 }));
}

/** Where along the track a point s (metres) is: position and heading (0 = facing +z). */
export function trackAt(tr: Track, s: number): { x: number; y: number; z: number; heading: number } {
  const { def, cum, len } = tr;
  if (def.closed) { s %= len; if (s < 0) s += len; } else s = Math.max(0, Math.min(len, s));
  let i = 0;
  while (i < cum.length - 2 && cum[i + 1] < s) i++;
  const n = def.pts.length, a = def.pts[i], b = def.pts[(i + 1) % n];
  const seg = cum[i + 1] - cum[i], k = seg > 0 ? (s - cum[i]) / seg : 0;
  return { x: a[0] + (b[0] - a[0]) * k, y: a[1] + (b[1] - a[1]) * k, z: a[2] + (b[2] - a[2]) * k, heading: fatan2(b[0] - a[0], b[2] - a[2]) };
}

/** s of car k when the front car is at s0 (cars trail behind the front). */
function carS(tr: Track, st: MoverState, k: number): number {
  const s = st.s - st.dir * k * tr.def.gap;
  return tr.def.closed ? s : Math.max(0, Math.min(tr.len, s));
}

export function carPlace(i: number, st: MoverState, k: number) { const tr = TRACKS[i]; return trackAt(tr, carS(tr, st, k)); }

type Rider = { x: number; y: number; z: number; vx: number; vy: number; vz: number; facing: number; grounded: boolean; stun: number; launched?: boolean; airTicks?: number; sewer?: unknown; ride?: unknown; climb?: unknown; caught?: boolean };

/** Advances every mover one tick, carrying riders and shoving anyone in the way. snag: something's caught in this one's track at s, and
 *  that's as far as its front car gets. */
export function stepMovers(movers: MoverState[], raccoons: Rider[], t: Tunables, power: boolean, snag: { mover: number; s: number } | null = null): { knocks: number; rides: { mover: number; who: number; d: number }[] } {
  const tps = t.ticksPerSecond;
  let knocks = 0;
  const rides: { mover: number; who: number; d: number }[] = [];
  TRACKS.forEach((tr, i) => {
    const st = movers[i];
    if (!st) return;
    const def = tr.def;
    const speed = typeof def.speed === "number" ? def.speed : (t[def.speed] as number);
    const before = tr.cars.map((c) => ({ x: c.x, z: c.z, y: c.y1, h: 0 }));
    tr.cars.forEach((c, k) => { before[k].h = trackAt(tr, carS(tr, st, k)).heading; });
    // Move the train.
    const prevS = st.s;
    if (st.wait > 0) { st.wait--; st.v = 0; }
    else if (def.powered && !power) st.v = 0;
    else if (snag?.mover === i && st.s === snag.s) st.v = 0;
    else {
      st.v = speed;
      st.s += (st.dir * speed) / tps;
      if (def.closed) { if (st.s >= tr.len) st.s -= tr.len; if (st.s < 0) st.s += tr.len; }
      else if (st.s >= tr.len || st.s <= 0) { st.s = Math.max(0, Math.min(tr.len, st.s)); st.dir = st.dir === 1 ? -1 : 1; }
      for (const stop of snag?.mover === i ? [...(def.stops ?? []), { s: snag.s, secs: 0 }] : def.stops ?? []) {
        const wrapped = def.closed && st.s < prevS; // went past the end of the loop this tick
        const crossed = wrapped ? prevS < stop.s || st.s >= stop.s : st.dir === 1 ? prevS < stop.s && st.s >= stop.s : prevS > stop.s && st.s <= stop.s;
        if (crossed) { st.s = stop.s; st.wait = Math.round((typeof stop.secs === "number" ? stop.secs : (t[stop.secs] as number)) * tps); break; }
      }
    }
    // Place the cars, carrying riders and shoving whoever is in the way.
    tr.cars.forEach((c, k) => {
      const p = trackAt(tr, carS(tr, st, k)), b = before[k];
      const dx = p.x - b.x, dz = p.z - b.z;
      let dh = p.heading - b.h; if (dh > Math.PI) dh -= 2 * Math.PI; if (dh < -Math.PI) dh += 2 * Math.PI;
      raccoons.forEach((r, who) => {
        if (r.sewer || r.ride || r.climb || r.caught) return;
        if (r.grounded && Math.abs(r.y - b.y) < 0.06 && overlapsXZ(r.x, r.z, 0.17, c)) {
          // Riding: move with the car, and turn with it.
          r.x += dx; r.z += dz; r.y = p.y; r.vy = 0; r.facing += dh;
          rides.push({ mover: i, who, d: Math.hypot(dx, dz) });
        } else if (st.v > 0 && r.y < p.y + 0.4 && r.y + t.raccoon_height > p.y - def.carH && Math.hypot(r.x - p.x, r.z - p.z) < def.carR + t.raccoon_radius) {
          // In the way: pushed clear, and flung if the car is going fast.
          const ox = r.x - p.x, oz = r.z - p.z, d = Math.hypot(ox, oz) || 1, need = def.carR + t.raccoon_radius + 0.02;
          const nx = d > 1e-6 ? ox / d : Math.sin(p.heading), nz = d > 1e-6 ? oz / d : Math.cos(p.heading);
          r.x = p.x + nx * need; r.z = p.z + nz * need;
          if (!def.gentle && st.v >= t.mover_knock_speed && r.stun <= 0) {
            r.vx = (nx * st.v * 0.6) / tps; r.vz = (nz * st.v * 0.6) / tps; r.vy = t.mover_knock_up; r.grounded = false; r.launched = true; r.airTicks = 1e6;
            r.stun = Math.round(t.mover_knock_stun * tps);
            knocks++;
          }
        }
      });
      c.x = p.x; c.z = p.z; c.y1 = p.y; c.y0 = p.y - def.carH;
    });
  });
  return { knocks, rides };
}

/** Puts the car boxes where the world says (after loading a snapshot, or a new world). */
export function placeMovers(movers: MoverState[]) {
  TRACKS.forEach((tr, i) => {
    const st = movers[i];
    if (!st) return;
    tr.cars.forEach((c, k) => { const p = trackAt(tr, carS(tr, st, k)); c.x = p.x; c.z = p.z; c.y1 = p.y; c.y0 = p.y - tr.def.carH; });
  });
}
