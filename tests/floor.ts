// Test helper: every spot of open ground a raccoon can get to on foot from the start, climbing over whatever can be
// climbed and through every door and gate (they all open one way or another).
import { boxes, spawns } from "../src/sim/level";
import { overlapsXZ } from "../src/sim/geom";
import "../src/sim/state"; // (the zoo, the festival and the rides add their boxes)

const solid = boxes.filter((b) => !b.dyn && b.y1 > 0.3 && b.y0 < 0.6);
export const roomAt = (x: number, z: number, r = 0.35) => !solid.some((b) => overlapsXZ(x, z, r, b));
export const FLOOR_STEP = 0.35;
const X0 = -62, Z0 = -42, NX = 310, NZ = 300;
const cell = (x: number, z: number) => Math.round((z - Z0) / FLOOR_STEP) * NX + Math.round((x - X0) / FLOOR_STEP);
const seen = new Uint8Array(NX * NZ);
export const FLOOR: { x: number; z: number }[] = [];
{
  const walls = solid.filter((b) => !b.climbable), q = [cell(spawns[0].x, spawns[0].z)];
  seen[q[0]] = 1;
  while (q.length) {
    const k = q.pop()!, i = k % NX, j = Math.floor(k / NX), x = X0 + i * FLOOR_STEP, z = Z0 + j * FLOOR_STEP;
    if (roomAt(x, z)) FLOOR.push({ x, z });
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const n = (j + b) * NX + i + a;
      if (i + a < 0 || j + b < 0 || i + a >= NX || j + b >= NZ || seen[n]) continue;
      if (walls.some((w) => overlapsXZ(X0 + (i + a) * FLOOR_STEP, Z0 + (j + b) * FLOOR_STEP, 0.3, w))) continue;
      seen[n] = 1; q.push(n);
    }
  }
}
/** Is there a spot a raccoon can get to within d metres of (x, z)? */
export const floorNear = (x: number, z: number, d: number) => FLOOR.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 <= d * d);
