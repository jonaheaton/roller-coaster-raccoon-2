// The park's hills, for looks only (Jonah: "for character, not gameplay"). The sim's rules are
// measured from the ground under each thing; the renderer lifts everything by groundAt(x, z).
// The ground is flattened under every building and ride (and the plazas), so anything standing
// on one is lifted by the same amount as the thing itself.
import { BACKLOT, BUMPER, DROP, DUCKS, FERRIS, LAYOUT, MOLES, SEESAW, STRIKER, TOSS, boxes, type Box } from "../sim/level";
import { inPoly, segDist as segDist1 } from "../sim/geom";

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

// Paths stay level where they cross the creek (a footbridge is drawn there).
const PATHS = LAYOUT.paths.filter((p) => p.name !== "Lake bridge").map((p) => (p.closed ? [...p.pts, p.pts[0]] : p.pts) as [number, number][]);
function nearPath(x: number, z: number): number {
  let d = 9;
  for (const p of PATHS) d = Math.min(d, segDist(x, z, p));
  return d < 1.5 ? 1 : d > 3 ? 0 : 1 - (d - 1.5) / 1.5;
}

/** The natural lie of the land: a gentle rise from the front gate toward Raccoon Ridge, with ripples, a creek bed and the lake hollow. */
function natural(x: number, z: number): number {
  const r = T.ridge;
  let h = r.h * Math.exp(-(((x - r.at[0]) / r.sx) ** 2 + ((z - r.at[1]) / r.sz) ** 2) / 2);
  h += T.slope.per_m_x * (x + 34) + T.slope.per_m_north * (25 - z) * (z > 25 ? 0.35 : 1); // flatter down to the festival green and the street
  h += T.ripple * Math.sin(0.33 * x + 1) * Math.cos(0.27 * z) + 0.25 * Math.sin(0.15 * x - 0.21 * z);
  h -= 1.0 * Math.exp(-(segDist(x, z, T.creek) ** 2) / 2) * (1 - nearPath(x, z)); // the creek runs under the footbridges
  const [lx, lz] = T.lake_low;
  h -= 1.5 * Math.exp(-((x - lx) ** 2 + (z - lz) ** 2) / 72);
  return h - 0.6; // the front gate sits near 0
}

// Flat pads: every building and ride, the plazas, and the street outside.
type Pad = { x: number; z: number; hw: number; hd: number; round: boolean; h: number };
const pads: Pad[] = [];
const padFor = (bx: Box) => { if (!bx.seg && !bx.poly) pads.push({ x: bx.x, z: bx.z, hw: bx.w / 2, hd: bx.d / 2, round: !!bx.round, h: natural(bx.x, bx.z) }); };
// Parts of a bigger structure (a ride, a game, the backlot) share one pad, added below; trees and poles just stand on the slope.
const OWN_PAD = new Set(["prop", "fence", "turnstile", "bound", "ivy", "water", "wire", "utility", "tree", "canopy", "rail", "tunnel", "tunnelroof", "ferrisleg", "ferrisdeck", "droppillar", "dropring",
  "bumperrail", "duckpond", "tosscounter", "tosstable", "strikerpad", "strikerpole", "strikerrack", "moletable", "backwall", "staffdoor", "desk", "panel", "office", "cage", "loft", "bucket", "seesaw"]);
for (const bx of boxes) if (!OWN_PAD.has(bx.kind) && !bx.id.startsWith("crate-seesaw")) padFor(bx);
const rect = (x: number, z: number, hw: number, hd: number) => pads.push({ x, z, hw, hd, round: false, h: natural(x, z) });
const disc = (x: number, z: number, r: number) => pads.push({ x, z, hw: r, hd: r, round: true, h: natural(x, z) });
rect(FERRIS.x, FERRIS.z, 4.3, 2.6); disc(DROP.x, DROP.z, 2.6); rect(BUMPER.x, BUMPER.z, BUMPER.w / 2 + 0.5, BUMPER.d / 2 + 0.5);
disc(DUCKS.x, DUCKS.z, DUCKS.r + 0.6); rect(TOSS.x, TOSS.z + 1.5, 1.9, 2.4); rect(STRIKER.x + 0.6, STRIKER.z - 0.4, 1.6, 1.2); rect(MOLES.x, MOLES.z, 1.5, 1.0);
{ const xs = BACKLOT.poly.map((p) => p[0]), zs = BACKLOT.poly.map((p) => p[1]); rect((Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...zs) + Math.max(...zs)) / 2, (Math.max(...xs) - Math.min(...xs)) / 2, (Math.max(...zs) - Math.min(...zs)) / 2); }
rect((SEESAW.at[0] + SEESAW.crate[0]) / 2 - 0.3, SEESAW.at[1], 3.4, 0.8);
// The old tunnel: one level floor all the way through.
for (const tn of LAYOUT.tunnels) {
  const mid = tn.pts[Math.floor(tn.pts.length / 2)], h = natural(mid[0], mid[1]);
  for (let k = 0; k + 1 < tn.pts.length; k++) { const [ax, az] = tn.pts[k], [bx, bz] = tn.pts[k + 1], n = Math.ceil(Math.hypot(bx - ax, bz - az)); for (let i = 0; i <= n; i++) pads.push({ x: ax + ((bx - ax) * i) / n, z: az + ((bz - az) * i) / n, hw: tn.half + 0.6, hd: tn.half + 0.6, round: true, h }); }
}
for (const [x, z, r] of [[0, 5, 7.5], [0, 17, 6]] as [number, number, number][]) pads.push({ x, z, hw: r, hd: r, round: true, h: natural(x, z) });
// The street and the far sidewalk: one level strip.
pads.push({ x: 1, z: LAYOUT.outside.street_south.z + 1, hw: 46, hd: 4.2, round: false, h: natural(0, LAYOUT.outside.street_south.z) });
const MARGIN = 2.5;

const G = { x0: -62, z0: -42, step: 0.5, nx: 0, nz: 0, h: null as Float32Array | null };
G.nx = Math.ceil((48 - G.x0) / G.step) + 1; G.nz = Math.ceil((62 - G.z0) / G.step) + 1;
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

/** Height of the ground at (x, z), in metres (render only). On the lake bridge, the bridge deck. */
export function groundAt(x: number, z: number): number {
  const lb = LAYOUT.lake_bridge;
  if (segDist1(x, z, lb.a[0], lb.a[1], lb.b[0], lb.b[1]) < lb.half + 0.5) {
    const ha = terrainAt(lb.a[0], lb.a[1]), hb = terrainAt(lb.b[0], lb.b[1]), dx = lb.b[0] - lb.a[0], dz = lb.b[1] - lb.a[1];
    const k = Math.max(0, Math.min(1, ((x - lb.a[0]) * dx + (z - lb.a[1]) * dz) / (dx * dx + dz * dz)));
    return Math.max(terrainAt(x, z), ha + (hb - ha) * k + 0.12 + 0.25 * Math.sin(Math.PI * k));
  }
  return terrainAt(x, z);
}
/** Height of the land itself (the ground mesh), without the bridge. */
export function terrainAt(x: number, z: number): number {
  if (!G.h) build();
  const fx = Math.max(0, Math.min(G.nx - 1.001, (x - G.x0) / G.step)), fz = Math.max(0, Math.min(G.nz - 1.001, (z - G.z0) / G.step));
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, H = G.h!;
  const a = H[j * G.nx + i], b = H[j * G.nx + i + 1], c = H[(j + 1) * G.nx + i], d = H[(j + 1) * G.nx + i + 1];
  return a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v;
}

/** Ground under a box (its pad), for placing buildings and rides. */
export const groundUnder = (bx: Box) => groundAt(bx.x, bx.z);
