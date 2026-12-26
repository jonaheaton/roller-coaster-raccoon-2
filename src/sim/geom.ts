// Shared geometry for the sim: collision against the park's boxes and line-of-sight.
// Pure: no DOM, no randomness.
import type { Tunables } from "./tunables";
import { type Box, boxes, inPlay } from "./level";

export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

/** Distance from (x, z) to the segment a-b. */
export function segDist(x: number, z: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
  const t = l2 > 0 ? clamp(((x - ax) * dx + (z - az) * dz) / l2, 0, 1) : 0;
  const ex = x - (ax + dx * t), ez = z - (az + dz * t);
  return Math.sqrt(ex * ex + ez * ez);
}
/** Is (x, z) inside the polygon? */
export function inPoly(x: number, z: number, poly: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/** Does a circle at (x, z) of radius rad overlap the box's footprint? Round boxes are cylinders;
 *  segments are walls of thickness th; polygons are areas. */
export function overlapsXZ(x: number, z: number, rad: number, bx: Box): boolean {
  if (bx.seg) {
    // quick reject on the bounding circle
    const hx = bx.w / 2 + bx.th! / 2 + rad, ex = x - bx.x, ez = z - bx.z;
    if (ex * ex + ez * ez > hx * hx) return false;
    // A flat-ended wall (a rectangle) grown by the circle's radius.
    const [ax, az, ex2, ez2] = bx.seg, dx = ex2 - ax, dz = ez2 - az, len = bx.w;
    const along = ((x - ax) * dx + (z - az) * dz) / len, perp = Math.abs((x - ax) * dz - (z - az) * dx) / len;
    const out = along < 0 ? -along : along > len ? along - len : 0, side = Math.max(0, perp - bx.th! / 2);
    return out * out + side * side < rad * rad || (out === 0 && side === 0);
  }
  if (bx.poly) {
    if (Math.abs(x - bx.x) > bx.w / 2 + rad || Math.abs(z - bx.z) > bx.d / 2 + rad) return false;
    if (bx.gaps) for (const g of bx.gaps) if (segDist(x, z, g[0], g[1], g[2], g[3]) < g[4]) return false; // the bridge
    if (inPoly(x, z, bx.poly)) return true;
    const P = bx.poly;
    for (let i = 0, j = P.length - 1; i < P.length; j = i++) if (segDist(x, z, P[j][0], P[j][1], P[i][0], P[i][1]) < rad) return true;
    return false;
  }
  if (bx.round) { const ex = x - bx.x, ez = z - bx.z, R = bx.w / 2 + rad; return ex * ex + ez * ez < R * R; }
  const cx = clamp(x, bx.x - bx.w / 2, bx.x + bx.w / 2);
  const cz = clamp(z, bx.z - bx.d / 2, bx.z + bx.d / 2);
  const ex = x - cx, ez = z - cz;
  return ex * ex + ez * ez < rad * rad;
}

/** The way straight out from a box at (x, z), as a unit vector; null from inside it. */
export function awayFrom(x: number, z: number, bx: Box): { x: number; z: number } | null {
  let cx: number, cz: number; // the box's nearest point
  if (bx.seg) {
    const [ax, az, ex, ez] = bx.seg, ux = (ex - ax) / bx.w, uz = (ez - az) / bx.w, h = bx.th! / 2;
    const along = clamp((x - ax) * ux + (z - az) * uz, 0, bx.w), side = clamp((z - az) * ux - (x - ax) * uz, -h, h);
    cx = ax + ux * along - uz * side; cz = az + uz * along + ux * side;
  } else if (bx.poly) {
    if (inPoly(x, z, bx.poly)) return null;
    let bd = Infinity; cx = x; cz = z;
    for (let i = 0, P = bx.poly, j = P.length - 1; i < P.length; j = i++) {
      const [ax, az] = P[j], dx = P[i][0] - ax, dz = P[i][1] - az, l2 = dx * dx + dz * dz;
      const k = l2 > 0 ? clamp(((x - ax) * dx + (z - az) * dz) / l2, 0, 1) : 0, px = ax + dx * k, pz = az + dz * k, d = (x - px) * (x - px) + (z - pz) * (z - pz);
      if (d < bd) { bd = d; cx = px; cz = pz; }
    }
  } else if (bx.round) { cx = bx.x; cz = bx.z; }
  else { cx = clamp(x, bx.x - bx.w / 2, bx.x + bx.w / 2); cz = clamp(z, bx.z - bx.d / 2, bx.z + bx.d / 2); }
  const ex = x - cx, ez = z - cz, d = Math.sqrt(ex * ex + ez * ez);
  return d > 1e-9 ? { x: ex / d, z: ez / d } : null;
}

/** Highest surface under a point that something at height y could be standing on. */
export function supportAt(x: number, z: number, y: number, t: Tunables, noCars = false): number {
  let support = 0;
  const footR = t.raccoon_radius * 0.5;
  for (const bx of boxes) {
    if (!bx.noStand && !(noCars && (bx.kind === "car" || bx.kind === "prop")) && bx.y1 <= y + t.step_height + 1e-9 && bx.y1 > support && overlapsXZ(x, z, footR, bx)) support = bx.y1;
  }
  return support;
}

/** Boxes a person on the ground bumps into (anything taller than a kerb, starting below the waist). */
export const blocksWalker = (bx: Box) => bx.y1 > 0.3 && bx.y0 < 1.2;

/** Is the circle (x, z, rad) clear of every box that blocks walkers? Radius 0.3 (people) is looked up
 *  in a grid made once, since people's route finding asks it thousands of times. */
export function walkerClear(x: number, z: number, rad: number): boolean {
  if (rad === 0.3) return walkGrid(x, z);
  return walkerClearExact(x, z, rad);
}
export function walkerClearExact(x: number, z: number, rad: number): boolean {
  for (const bx of boxes) if (blocksWalker(bx) && !bx.dyn && overlapsXZ(x, z, rad, bx)) return false;
  return true;
}
// The grid covers the whole grown park (Park 3.0: the zoo to the west, room east and south).
const G = { x0: -62, z0: -42, cell: 0.2, nx: 0, nz: 0, data: null as Uint8Array | null };
G.nx = Math.ceil((68 - G.x0) / G.cell); G.nz = Math.ceil((46 - G.z0) / G.cell);
function walkGrid(x: number, z: number): boolean {
  if (!G.data) {
    // Start all clear, then mark only the cells round each blocker (much quicker than testing every
    // cell against every box).
    G.data = new Uint8Array(G.nx * G.nz).fill(1);
    for (const bx of boxes) {
      if (!blocksWalker(bx) || bx.dyn) continue; // doors and moving rides aren't part of the route map
      let x0: number, x1: number, z0: number, z1: number;
      if (bx.seg) { const [ax, az, bx2, bz] = bx.seg, h = (bx.th ?? 0) / 2; x0 = Math.min(ax, bx2) - h; x1 = Math.max(ax, bx2) + h; z0 = Math.min(az, bz) - h; z1 = Math.max(az, bz) + h; }
      else if (bx.poly) { x0 = Math.min(...bx.poly.map((p) => p[0])); x1 = Math.max(...bx.poly.map((p) => p[0])); z0 = Math.min(...bx.poly.map((p) => p[1])); z1 = Math.max(...bx.poly.map((p) => p[1])); }
      else { x0 = bx.x - bx.w / 2; x1 = bx.x + bx.w / 2; z0 = bx.z - bx.d / 2; z1 = bx.z + bx.d / 2; }
      const i0 = Math.max(0, Math.floor((x0 - 0.5 - G.x0) / G.cell)), i1 = Math.min(G.nx - 1, Math.ceil((x1 + 0.5 - G.x0) / G.cell));
      const j0 = Math.max(0, Math.floor((z0 - 0.5 - G.z0) / G.cell)), j1 = Math.min(G.nz - 1, Math.ceil((z1 + 0.5 - G.z0) / G.cell));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const k = j * G.nx + i;
        if (G.data[k] && overlapsXZ(G.x0 + (i + 0.5) * G.cell, G.z0 + (j + 0.5) * G.cell, 0.3, bx)) G.data[k] = 0;
      }
    }
  }
  const i = Math.floor((x - G.x0) / G.cell), j = Math.floor((z - G.z0) / G.cell);
  if (i < 0 || j < 0 || i >= G.nx || j >= G.nz) return false;
  return G.data[j * G.nx + i] === 1;
}

/**
 * Line of sight between two points in plan view: blocked by any box tall enough to hide
 * something at height `hideY` and low enough to be in the way of an eye at `eyeY`.
 * Sampled every 0.25 m (cheap and exact enough for a park of boxes). Skips the box the
 * target stands on, so a raccoon on a bench is not hidden by its own bench.
 */
export function lineOfSight(ax: number, az: number, bx: number, bz: number, hideY: number, eyeY: number, ignore?: Box): boolean {
  const dx = bx - ax, dz = bz - az;
  const n = Math.max(1, Math.ceil(Math.sqrt(dx * dx + dz * dz) / 0.25));
  for (const box of boxes) {
    if (box === ignore || box.noSight || box.y1 < hideY || box.y0 > eyeY) continue;
    const R = box.seg ? box.w / 2 + box.th! : Math.hypot(box.w, box.d) / 2 + 0.05;
    if (segDist(box.x, box.z, ax, az, bx, bz) > R) continue; // nowhere near the line
    for (let i = 1; i < n; i++) {
      const x = ax + (dx * i) / n, z = az + (dz * i) / n;
      if (overlapsXZ(x, z, 0.02, box)) return false;
    }
  }
  return true;
}

/** The box whose top a point at height y is standing on (if any). */
export function standingOn(x: number, z: number, y: number, t: Tunables): Box | undefined {
  const footR = t.raccoon_radius * 0.5;
  return boxes.find((bx) => Math.abs(bx.y1 - y) < 1e-6 && overlapsXZ(x, z, footR, bx));
}

// ---------- loose things against tall walls ----------
/** What a dropped or thrown thing can't fly through. Everything else (counters, crates, trees, lamps, ride cars) it passes, as ever. */
const TALL = new Set<Box["kind"]>(["fence", "bound", "gatepost", "turnstile", "ivy", "backwall", "staffdoor", "zoofence", "zoogate", "office", "cage", "booth", "stand", "shed", "monkeyhouse", "giftshop", "house", "owlstation", "tunnel"]);
const ITEM_R = 0.1;
let tall: Box[] | null = null;
/** Would a thing at (x, z), at height y, be inside a tall wall (or over the edge of the world)? */
export function itemBlocked(x: number, z: number, y: number, t: Tunables): boolean {
  if (!inPlay(x, z)) return true;
  for (const bx of (tall ??= boxes.filter((b) => TALL.has(b.kind)))) if (bx.y1 > y + t.step_height && bx.y0 < y + ITEM_R && overlapsXZ(x, z, ITEM_R, bx)) return true;
  return false;
}
/** How far a thing gets from a toward b before a tall wall stops it (all the way, if nothing's there). */
export function itemReach(ax: number, az: number, bx: number, bz: number, y: number, t: Tunables): { x: number; z: number; hit: boolean } {
  const dx = bx - ax, dz = bz - az, n = Math.max(1, Math.ceil(Math.sqrt(dx * dx + dz * dz) / 0.08));
  let x = ax, z = az;
  for (let i = 1; i <= n; i++) {
    const nx = i === n ? bx : ax + (dx * i) / n, nz = i === n ? bz : az + (dz * i) / n;
    if (itemBlocked(nx, nz, y, t)) return { x, z, hit: true };
    x = nx; z = nz;
  }
  return { x, z, hit: false };
}
