// The park's hills, for looks only (Jonah: "for character, not gameplay"). The sim's rules are
// measured from the ground under each thing; the renderer lifts everything by groundAt(x, z).
// The ground is flattened under every building and ride (and the plazas), so anything standing
// on one is lifted by the same amount as the thing itself.
import { LAYOUT, boxes, type Box } from "../sim/level";
import { inPoly } from "../sim/geom";

const T = LAYOUT.terrain;

function segDist(x: number, z: number, pts: [number, number][]) {
  let best = 1e9;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1], dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    best = Math.min(best, Math.hypot(x - (ax + t * dx), z - (az + t * dz)));
  }
  return best;
}

/** The natural lie of the land: a gentle rise from the front gate toward Raccoon Ridge, with ripples, a creek bed and the lake hollow. */
function natural(x: number, z: number): number {
  const r = T.ridge;
  let h = r.h * Math.exp(-(((x - r.at[0]) / r.sx) ** 2 + ((z - r.at[1]) / r.sz) ** 2) / 2);
  h += T.slope.per_m_x * (x + 34) + T.slope.per_m_north * (25 - z);
  h += T.ripple * Math.sin(0.33 * x + 1) * Math.cos(0.27 * z) + 0.25 * Math.sin(0.15 * x - 0.21 * z);
  h -= 1.0 * Math.exp(-(segDist(x, z, T.creek) ** 2) / 2);
  const [lx, lz] = T.lake_low;
  h -= 1.5 * Math.exp(-((x - lx) ** 2 + (z - lz) ** 2) / 72);
  return h - 0.6; // the front gate sits near 0
}

// Flat pads: every building and ride, the plazas, and the street outside.
type Pad = { x: number; z: number; hw: number; hd: number; round: boolean; h: number };
const pads: Pad[] = [];
const padFor = (bx: Box) => { if (!bx.seg && !bx.poly) pads.push({ x: bx.x, z: bx.z, hw: bx.w / 2, hd: bx.d / 2, round: !!bx.round, h: natural(bx.x, bx.z) }); };
for (const bx of boxes) if (bx.kind !== "fence" && bx.kind !== "bound" && bx.kind !== "ivy" && bx.kind !== "water") padFor(bx);
for (const [x, z, r] of [[0, 5, 7.5], [0, 17, 6]] as [number, number, number][]) pads.push({ x, z, hw: r, hd: r, round: true, h: natural(x, z) });
const MARGIN = 2.5;

const G = { x0: -46, z0: -40, step: 0.5, nx: 0, nz: 0, h: null as Float32Array | null };
G.nx = Math.ceil((48 - G.x0) / G.step) + 1; G.nz = Math.ceil((36 - G.z0) / G.step) + 1;
const lakePoly = boxes.find((b) => b.kind === "water")!.poly!;

function build() {
  const h = new Float32Array(G.nx * G.nz);
  for (let j = 0; j < G.nz; j++) for (let i = 0; i < G.nx; i++) {
    const x = G.x0 + i * G.step, z = G.z0 + j * G.step;
    let v = natural(x, z);
    // Pads, larger ones last so the plazas win.
    for (const p of pads) {
      const d = p.round ? Math.hypot(x - p.x, z - p.z) - p.hw : Math.max(Math.abs(x - p.x) - p.hw, Math.abs(z - p.z) - p.hd);
      if (d >= MARGIN) continue;
      const k = d <= 0 ? 1 : 1 - d / MARGIN, s = k * k * (3 - 2 * k);
      v = v * (1 - s) + p.h * s;
    }
    if (inPoly(x, z, lakePoly)) v = Math.min(v, WATER_Y - 0.6);
    h[j * G.nx + i] = v;
  }
  G.h = h;
}

/** The lake's water level. */
export const WATER_Y = Math.min(...lakePoly.map(([x, z]) => natural(x, z))) - 0.1;

/** Height of the ground at (x, z), in metres (render only). */
export function groundAt(x: number, z: number): number {
  if (!G.h) build();
  const fx = Math.max(0, Math.min(G.nx - 1.001, (x - G.x0) / G.step)), fz = Math.max(0, Math.min(G.nz - 1.001, (z - G.z0) / G.step));
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, H = G.h!;
  const a = H[j * G.nx + i], b = H[j * G.nx + i + 1], c = H[(j + 1) * G.nx + i], d = H[(j + 1) * G.nx + i + 1];
  return a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v;
}

/** Ground under a box (its pad), for placing buildings and rides. */
export const groundUnder = (bx: Box) => groundAt(bx.x, bx.z);
