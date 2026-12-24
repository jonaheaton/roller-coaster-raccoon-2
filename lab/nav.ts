// Route finding for the lab's bots: a raccoon's-eye grid of the park, built from the same collision
// boxes the game uses. (The game's own route() is for people: they can't hop an ivy wall or a rail.)
// Reads boxes only; never changes the game.
import { boxes, type Box, BACKLOT } from "../src/sim/level";
import { inPoly, overlapsXZ } from "../src/sim/geom";
import { ZOO, inYard } from "../src/sim/zoo";
import type { GameState } from "../src/sim/state";

export type P = { x: number; z: number };
const C = 0.35, X0 = -60, Z0 = -40, NX = Math.ceil((46 - X0) / C), NZ = Math.ceil((61 - Z0) / C), RAD = 0.42;
const WALL = 255;
/** 0: clear floor. 1..254: can be climbed over (the number is the extra cost). 255: a wall. */
let flat: Uint8Array | null = null, climb: Uint8Array | null = null;
const dynCells: { bx: Box; cells: number[] }[] = [];

function cellsOf(bx: Box): number[] {
  const r = (bx.seg ? bx.w / 2 + (bx.th ?? 0) : Math.hypot(bx.w, bx.d) / 2) + RAD + C, out: number[] = [];
  const i0 = Math.max(0, Math.floor((bx.x - r - X0) / C)), i1 = Math.min(NX - 1, Math.ceil((bx.x + r - X0) / C));
  const j0 = Math.max(0, Math.floor((bx.z - r - Z0) / C)), j1 = Math.min(NZ - 1, Math.ceil((bx.z + r - Z0) / C));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (overlapsXZ(cx(i), cz(j), RAD, bx)) out.push(j * NX + i);
  return out;
}
const cx = (i: number) => X0 + (i + 0.5) * C, cz = (j: number) => Z0 + (j + 0.5) * C;
const HOP: Record<string, number> = { ivy: 5, bumperrail: 5, bearrail: 5, poolwall: 5, fountain: 3, carousel: 2 }; // things worth climbing over on the way somewhere

function build() {
  flat = new Uint8Array(NX * NZ); climb = new Uint8Array(NX * NZ);
  for (const bx of boxes) {
    if (bx.dyn === "mover" || bx.y0 >= 0.6) continue;
    if (bx.dyn && bx.kind !== "dropring" && bx.kind !== "bucket") { dynCells.push({ bx, cells: cellsOf(bx) }); continue; }
    if (!bx.dyn && bx.y1 <= 0.3) continue;
    const hop = HOP[bx.kind];
    for (const c of cellsOf(bx)) { flat[c] = WALL; climb[c] = Math.max(climb[c], hop ?? WALL); }
  }
}

const idx = (x: number, z: number) => {
  const i = Math.floor((x - X0) / C), j = Math.floor((z - Z0) / C);
  return i < 0 || j < 0 || i >= NX || j >= NZ ? -1 : j * NX + i;
};
export const inBacklot = (p: P) => inPoly(p.x, p.z, BACKLOT.poly);

/** In Mr. Pembrook's office, behind the cage (it only opens while someone stands on the button). */
export const inOffice = (p: P) => { const o = BACKLOT.office; return Math.abs(p.x - o.at[0]) < o.w / 2 && Math.abs(p.z - o.at[1]) < o.d / 2; };
export type NavOpts = { climb: boolean; from?: P; holding?: string | null; danger?: (x: number, z: number) => number };
/** Cells shut right now by doors and gates. Doors that open by themselves for this raccoon don't count. */
function shut(s: GameState, o: NavOpts): Set<number> {
  const out = new Set<number>();
  for (const { bx, cells } of dynCells) {
    if (bx.y1 <= 0.3) continue; // open
    if (bx.dyn === "door" && ((o.from && inBacklot(o.from)) || o.holding === "keys")) continue;
    if (bx.dyn === "poolgate" && o.climb) continue;
    for (const c of cells) out.add(c);
  }
  void s;
  return out;
}

// A* scratch space, reused.
const G = new Float32Array(NX * NZ), PREV = new Int32Array(NX * NZ), SEEN = new Uint32Array(NX * NZ); let mark = 0;
const heapK: number[] = [], heapF: number[] = [];
function push(k: number, f: number) { let i = heapK.length; heapK.push(k); heapF.push(f); while (i > 0) { const p = (i - 1) >> 1; if (heapF[p] <= heapF[i]) break; swap(i, p); i = p; } }
function swap(a: number, b: number) { const k = heapK[a], f = heapF[a]; heapK[a] = heapK[b]; heapF[a] = heapF[b]; heapK[b] = k; heapF[b] = f; }
function pop(): number {
  const top = heapK[0], k = heapK.pop()!, f = heapF.pop()!;
  if (heapK.length) { heapK[0] = k; heapF[0] = f; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heapK.length && heapF[l] < heapF[m]) m = l; if (r < heapK.length && heapF[r] < heapF[m]) m = r; if (m === i) break; swap(i, m); i = m; } }
  return top;
}
function nearestFree(k: number, cost: (c: number) => number): number {
  if (k >= 0 && cost(k) < WALL) return k;
  const i = k % NX, j = Math.floor(k / NX);
  for (let r = 1; r < 14; r++) {
    let best = -1, bd = 1e9;
    for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) {
      if (Math.max(Math.abs(a), Math.abs(b)) !== r) continue;
      const ii = i + a, jj = j + b; if (ii < 0 || jj < 0 || ii >= NX || jj >= NZ) continue;
      const c = jj * NX + ii, d = a * a + b * b; if (cost(c) < WALL && d < bd) { bd = d; best = c; }
    }
    if (best >= 0) return best;
  }
  return -1;
}

/** A route from a to b as points to walk through, or null if there's no way. */
export function plan(s: GameState, a: P, b: P, o: NavOpts): P[] | null {
  if (!flat) build();
  const grid = o.climb ? climb! : flat!, closed = shut(s, { ...o, from: a });
  const cost = (c: number) => (closed.has(c) ? WALL : grid[c]);
  const start = nearestFree(idx(a.x, a.z), cost), goal = nearestFree(idx(b.x, b.z), cost);
  if (start < 0 || goal < 0) return null;
  mark++; heapK.length = heapF.length = 0;
  const gi = goal % NX, gj = Math.floor(goal / NX);
  const h = (k: number) => { const dx = Math.abs((k % NX) - gi), dz = Math.abs(Math.floor(k / NX) - gj); return (dx + dz - 0.586 * Math.min(dx, dz)); };
  G[start] = 0; PREV[start] = -1; SEEN[start] = mark; push(start, h(start));
  let found = false;
  while (heapK.length) {
    const k = pop();
    if (k === goal) { found = true; break; }
    const g0 = G[k], i = k % NX, j = Math.floor(k / NX);
    for (let d = 0; d < 8; d++) {
      const a2 = DX[d], b2 = DZ[d], ii = i + a2, jj = j + b2;
      if (ii < 0 || jj < 0 || ii >= NX || jj >= NZ) continue;
      const c = jj * NX + ii, co = cost(c); if (co === WALL) continue;
      if (a2 && b2 && (cost(j * NX + ii) === WALL || cost(jj * NX + i) === WALL)) continue; // no cutting corners
      const g = g0 + (a2 && b2 ? 1.414 : 1) + co + (o.danger ? o.danger(cx(ii), cz(jj)) : 0);
      if (SEEN[c] === mark && g >= G[c] - 1e-4) continue;
      SEEN[c] = mark; G[c] = g; PREV[c] = k; push(c, g + h(c));
    }
  }
  if (!found) return null;
  const cells: number[] = []; for (let k = goal; k >= 0; k = PREV[k]) cells.push(k); cells.reverse();
  // Pull the string tight: skip points that can be walked to in a straight, flat line.
  const pts = cells.map((k) => ({ x: cx(k % NX), z: cz(Math.floor(k / NX)) })), out: P[] = [];
  const clear = (p: P, q: P) => {
    const n = Math.ceil(Math.hypot(q.x - p.x, q.z - p.z) / 0.15);
    for (let i = 0; i <= n; i++) { const c = idx(p.x + ((q.x - p.x) * i) / n, p.z + ((q.z - p.z) * i) / n); if (c < 0 || cost(c) !== 0 || (o.danger && o.danger(p.x + ((q.x - p.x) * i) / n, p.z + ((q.z - p.z) * i) / n) > 0)) return false; }
    return true;
  };
  let at = 0;
  while (at < pts.length - 1) { let j = Math.min(pts.length - 1, at + 60); while (j > at + 1 && !clear(pts[at], pts[j])) j--; out.push(pts[j]); at = j; }
  const goalFree = cost(idx(b.x, b.z)) < WALL;
  if (goalFree) out.push({ x: b.x, z: b.z });
  return out.length ? out : [{ x: b.x, z: b.z }];
}
const DX = [1, -1, 0, 0, 1, 1, -1, -1], DZ = [0, 0, 1, -1, 1, -1, 1, -1];
export { ZOO, inYard };
