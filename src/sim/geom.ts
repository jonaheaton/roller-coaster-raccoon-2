// Shared geometry for the sim: collision against the park's boxes and line-of-sight.
// Pure: no DOM, no randomness.
import type { Tunables } from "./tunables";
import { type Box, boxes } from "./level";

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

/** Highest surface under a point that something at height y could be standing on. */
export function supportAt(x: number, z: number, y: number, t: Tunables, noCars = false): number {
  let support = 0;
  const footR = t.raccoon_radius * 0.5;
  for (const bx of boxes) {
    if (!bx.noStand && !(noCars && bx.kind === "car") && bx.y1 <= y + t.step_height + 1e-9 && bx.y1 > support && overlapsXZ(x, z, footR, bx)) support = bx.y1;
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
const G = { x0: -43, z0: -34, cell: 0.2, nx: 0, nz: 0, data: null as Uint8Array | null };
G.nx = Math.ceil((45 - G.x0) / G.cell); G.nz = Math.ceil((34 - G.z0) / G.cell);
function walkGrid(x: number, z: number): boolean {
  if (!G.data) {
    G.data = new Uint8Array(G.nx * G.nz);
    const blockers = boxes.filter((bx) => blocksWalker(bx) && !bx.dyn); // doors and moving rides aren't part of the route map
    for (let j = 0; j < G.nz; j++) for (let i = 0; i < G.nx; i++) {
      const cx = G.x0 + (i + 0.5) * G.cell, cz = G.z0 + (j + 0.5) * G.cell;
      let ok = 1;
      for (const bx of blockers) if (overlapsXZ(cx, cz, 0.3, bx)) { ok = 0; break; }
      G.data[j * G.nx + i] = ok;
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
