// Shared geometry for the sim: collision against the park's boxes and line-of-sight.
// Pure: no DOM, no randomness.
import type { Tunables } from "./tunables";
import { type Box, boxes } from "./level";

export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

/** Does a circle at (x, z) of radius rad overlap the box's footprint? Round boxes are cylinders. */
export function overlapsXZ(x: number, z: number, rad: number, bx: Box): boolean {
  if (bx.round) { const ex = x - bx.x, ez = z - bx.z, R = bx.w / 2 + rad; return ex * ex + ez * ez < R * R; }
  const cx = clamp(x, bx.x - bx.w / 2, bx.x + bx.w / 2);
  const cz = clamp(z, bx.z - bx.d / 2, bx.z + bx.d / 2);
  const ex = x - cx, ez = z - cz;
  return ex * ex + ez * ez < rad * rad;
}

/** Highest surface under a point that something at height y could be standing on. */
export function supportAt(x: number, z: number, y: number, t: Tunables): number {
  let support = 0;
  const footR = t.raccoon_radius * 0.5;
  for (const bx of boxes) {
    if (bx.y1 <= y + t.step_height + 1e-9 && overlapsXZ(x, z, footR, bx)) support = Math.max(support, bx.y1);
  }
  return support;
}

/** Boxes a person on the ground bumps into (anything taller than a kerb, starting below the waist). */
export const blocksWalker = (bx: Box) => bx.y1 > 0.3 && bx.y0 < 1.2;

/** Is the circle (x, z, rad) clear of every box that blocks walkers? */
export function walkerClear(x: number, z: number, rad: number): boolean {
  for (const bx of boxes) if (blocksWalker(bx) && overlapsXZ(x, z, rad, bx)) return false;
  return true;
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
    if (box === ignore || box.y1 < hideY || box.y0 > eyeY) continue;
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
