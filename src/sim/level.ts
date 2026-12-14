// The park as collision shapes, built from the layout in park-layout.json. Pure data, shared by sim and render.
// x runs west to east, z from the back of the park (negative, the coaster) toward the front gate
// (positive). y is up, measured from the ground under each thing: the hills are drawn by the
// renderer and don't change the rules. Units are metres.
import layout from "./park-layout.json";

export type Kind =
  | "fence" | "dumpster" | "crate" | "stand" | "counter" | "awning" | "fountain"
  | "basin" | "carousel" | "pole" | "roof" | "booth" | "bench" | "lamp" | "queue" | "station" | "wall"
  | "ivy" | "gatepost" | "water" | "bound";

export type Box = {
  id: string;
  kind: Kind;
  x: number; z: number; // centre
  w: number; d: number; // size along x and z (a segment: its length; a polygon: its bounding box)
  y0: number; y1: number; // bottom and top
  climbable: boolean;
  jumpOnly?: boolean; // climbable only by jumping at it, not by walking into it
  round?: boolean; // a cylinder of diameter w (w = d), not a box
  seg?: [number, number, number, number]; // a wall from (ax, az) to (bx, bz)...
  th?: number; // ...this thick
  poly?: [number, number][]; // an area with this outline (the lake)
  noSight?: boolean; // doesn't block anyone's view (water)
};

export type Pt = [number, number];
export const LAYOUT = layout as unknown as {
  fence: Pt[]; gate: Pt; lake: Pt[];
  paths: { name: string; pts: Pt[]; closed?: boolean; stage?: number }[];
  outside: { dumpsters: Pt[]; crates: [number, number, number][]; spawns: Pt[]; release: Pt; van_stops: Pt[] };
  climb: { ivy_walls: { a: Pt; b: Pt }[]; trees: Pt[]; poles: Pt[]; wires: [Pt, Pt][] };
  bushes: Pt[]; benches: Pt[]; lamps: Pt[];
  buildings: { name: string; at: Pt; w?: number; d?: number; r?: number }[];
  rides: { name: string; at: Pt; kind: string; r?: number; w?: number; d?: number }[];
  coaster_entrance: { station: Pt; queue1: Pt; queue2: Pt; operator: Pt; queue_spot: Pt };
  snack: { at: Pt; counter_z: number; awning_z: number };
  first_guest: Pt;
  beats: Record<string, Pt[]>;
  terrain: { ridge: { at: Pt; sx: number; sz: number; h: number }; slope: { per_m_x: number; per_m_north: number }; ripple: number; creek: Pt[]; lake_low: Pt };
};
const L = LAYOUT;

const b = (id: string, kind: Kind, x: number, z: number, w: number, d: number, y1: number, climbable = true, y0 = 0): Box =>
  ({ id, kind, x, z, w, d, y0, y1, climbable });
const seg = (id: string, kind: Kind, ax: number, az: number, bx: number, bz: number, th: number, y1: number, climbable: boolean): Box => ({
  id, kind, x: (ax + bx) / 2, z: (az + bz) / 2, w: Math.hypot(bx - ax, bz - az), d: Math.hypot(bx - ax, bz - az),
  y0: 0, y1, climbable, seg: [ax, az, bx, bz], th,
});

/** A smooth closed (or open) Catmull-Rom curve through pts, sampled about every `step` metres. */
export function smoothCurve(pts: Pt[], closed: boolean, step: number): Pt[] {
  const n = pts.length, out: Pt[] = [];
  const spans = closed ? n : n - 1;
  for (let i = 0; i < spans; i++) {
    const p0 = pts[closed ? (i - 1 + n) % n : Math.max(0, i - 1)], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[closed ? (i + 2) % n : Math.min(n - 1, i + 2)];
    const k = Math.max(1, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
    for (let j = 0; j < k; j++) {
      const t = j / k, t2 = t * t, t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  if (!closed) out.push(pts[n - 1]);
  return out;
}

// ---------- the fence: a smooth curve of wall segments, with the front-gate gap and ivy patches ----------
export const FENCE_PTS = smoothCurve(L.fence, true, 2.5);
const GATE_HALF = 2.2;
const ivy = L.climb.ivy_walls;
const fenceBoxes: Box[] = [];
FENCE_PTS.forEach((p, i) => {
  const q = FENCE_PTS[(i + 1) % FENCE_PTS.length], mx = (p[0] + q[0]) / 2, mz = (p[1] + q[1]) / 2;
  if (Math.hypot(mx - L.gate[0], mz - L.gate[1]) < GATE_HALF + 0.6) return; // the front gate
  if (ivy.some((v) => Math.hypot(mx - (v.a[0] + v.b[0]) / 2, mz - (v.a[1] + v.b[1]) / 2) < Math.hypot(v.b[0] - v.a[0], v.b[1] - v.a[1]) / 2)) return; // ivy patch
  fenceBoxes.push(seg(`fence-${i}`, "fence", p[0], p[1], q[0], q[1], 0.5, 4, false));
});
// Ivy patches: lower, climbable bits of wall, a little longer than the gap they fill.
const ivyBoxes = ivy.map((v, i) => {
  const dx = v.b[0] - v.a[0], dz = v.b[1] - v.a[1], len = Math.hypot(dx, dz), ux = dx / len, uz = dz / len;
  return seg(`ivy-${i}`, "ivy", v.a[0] - ux * 1.5, v.a[1] - uz * 1.5, v.b[0] + ux * 1.5, v.b[1] + uz * 1.5, 0.8, 2.2, true);
});
const [gx, gz] = L.gate;
const gate = [b("gatepost-w", "gatepost", gx - GATE_HALF - 0.3, gz, 0.6, 0.6, 3, false), b("gatepost-e", "gatepost", gx + GATE_HALF + 0.3, gz, 0.6, 0.6, 3, false)];

// ---------- outside: the dumpster alley and the street, closed off by tall walls ----------
const bounds: Box[] = [
  seg("bound-w", "bound", -41.5, 6, -41.5, 32, 1, 6, false),
  seg("bound-alley-n", "bound", -41.5, 7.6, -33.4, 7.6, 1, 6, false),
  seg("bound-s", "bound", -41.5, 32, 44, 32, 1, 6, false),
  seg("bound-e", "bound", 44, 32, 44, -15, 1, 6, false),
  seg("bound-road-n", "bound", 36.4, -15, 44, -15, 1, 6, false),
];
const alley: Box[] = [
  ...L.outside.dumpsters.map(([x, z], i) => b(`dumpster-${i + 1}`, "dumpster", x, z, 1.5, 2.6, 1.3)),
  ...L.outside.crates.map(([x, z, h], i) => b(`crate-${i + 1}`, "crate", x, z, 1, 1, h)),
];

// ---------- inside the park ----------
const sn = L.snack.at;
const ce = L.coaster_entrance;
const fountain = L.buildings.find((x) => x.name === "Fountain")!.at;
const booth = L.buildings.find((x) => x.name.startsWith("Tickets"))!.at;
const carousel = L.rides.find((x) => x.kind === "carousel")!.at;
const inside: Box[] = [
  // Snack stand: building behind, counter in front (facing the entry plaza), awning over the counter.
  b("stand", "stand", sn[0], sn[1], 5, 2, 2.8),
  b("counter", "counter", sn[0], L.snack.counter_z, 5, 1.1, 1.1),
  b("awning", "awning", sn[0], L.snack.awning_z, 5.6, 2.2, 3.15, true, 2.95),
  // Fountain plaza: low basin, pillar, high top basin (coins need a stack). All round.
  { ...b("fountain", "fountain", fountain[0], fountain[1], 6, 6, 0.6), round: true },
  { ...b("pillar", "pole", fountain[0], fountain[1], 0.9, 0.9, 1.9, false), round: true }, // wet and slippery
  { ...b("basin", "basin", fountain[0], fountain[1], 2.6, 2.6, 2.2, true, 1.9), round: true },
  // Carousel: round platform, centre pole, roof (from the lamp post you have to jump for it).
  { ...b("carousel", "carousel", carousel[0], carousel[1], 7, 7, 0.5), round: true },
  { ...b("carousel-pole", "pole", carousel[0], carousel[1], 1.2, 1.2, 2.8, false), round: true },
  { ...b("carousel-roof", "roof", carousel[0], carousel[1], 8, 8, 3.2, true, 2.8), jumpOnly: true, round: true },
  // Ticket booth: window on the south side, Lost & Found door on the north (plaza) side.
  b("booth", "booth", booth[0], booth[1], 3, 2.5, 2.4),
  // Coaster entrance: the station high on Raccoon Ridge, and the queue rails in front of it.
  b("queue-1", "queue", ce.queue1[0], ce.queue1[1], 8, 0.25, 1.0),
  b("queue-2", "queue", ce.queue2[0], ce.queue2[1], 8, 0.25, 1.0),
  b("station", "station", ce.station[0], ce.station[1], 10, 3, 1.4),
  // Lamp posts (the first is the way up to the carousel roof) and benches.
  ...L.lamps.map(([x, z], i) => b(`lamp-${i + 1}`, "lamp", x, z, 0.4, 0.4, 2.4)),
  ...L.benches.map(([x, z], i) => b(`bench-${i + 1}`, "bench", x, z, 2, 0.7, 0.5)),
  // The lake: water nobody walks into (and too high to land on), but you can see across it.
  { id: "lake", kind: "water", x: 0, z: 0, w: 0, d: 0, y0: 0, y1: 1.6, climbable: false, poly: smoothCurve(L.lake, true, 1.5), noSight: true },
];
const lakeBox = inside[inside.length - 1];
{ const xs = lakeBox.poly!.map((p) => p[0]), zs = lakeBox.poly!.map((p) => p[1]); lakeBox.x = (Math.min(...xs) + Math.max(...xs)) / 2; lakeBox.z = (Math.min(...zs) + Math.max(...zs)) / 2; lakeBox.w = Math.max(...xs) - Math.min(...xs); lakeBox.d = Math.max(...zs) - Math.min(...zs); }

export const boxes: Box[] = [...fenceBoxes, ...ivyBoxes, ...gate, ...bounds, ...alley, ...inside];

/** Where the two raccoons start: popping out of the dumpsters in the alley outside the park. */
export const spawns = L.outside.spawns.map(([x, z]) => ({ x, z }));

/** Is (x, z) inside the park fence? */
export function insidePark(x: number, z: number): boolean {
  let inside = false;
  for (let i = 0, j = FENCE_PTS.length - 1; i < FENCE_PTS.length; j = i++) {
    const [xi, zi] = FENCE_PTS[i], [xj, zj] = FENCE_PTS[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}
