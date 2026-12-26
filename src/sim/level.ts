// The park as collision shapes, built from the layout in park-layout.json. Pure data, shared by sim and render.
// x runs west to east, z from the back of the park (negative, the coaster) toward the front gate
// (positive). y is up, measured from the ground under each thing: the hills are drawn by the
// renderer and don't change the rules. Units are metres.
import layout from "./park-layout.json";

export type Kind =
  | "fence" | "dumpster" | "crate" | "stand" | "counter" | "awning" | "fountain"
  | "basin" | "carousel" | "pole" | "roof" | "booth" | "bench" | "lamp" | "queue" | "station" | "wall"
  | "ivy" | "gatepost" | "water" | "bound"
  | "tree" | "canopy" | "utility" | "wire" | "rail" | "tunnel" | "tunnelroof"
  | "powerbox" | "turnstile" | "ferrisleg" | "ferrisdeck" | "droppillar" | "dropring" | "bumperrail" | "duckpond" | "tosscounter" | "tosstable"
  | "bin" | "condiments" | "popcart" | "strikerpad" | "strikerpole" | "strikerrack" | "moletable"
  | "backwall" | "staffdoor" | "desk" | "panel" | "office" | "cage" | "loft" | "bucket" | "seesaw" | "button" | "car" | "owlrail" | "owlsupport" | "owlstation"
  | "zoofence" | "bearrail" | "poolwall" | "monkeyhouse" | "shed" | "vetcart" | "zoogate"
  | "stage" | "pavpost" | "partytable" | "dunktank" | "dunktarget" | "cottoncart" | "ballooncart" | "giftshop" | "fwrack" | "house" | "parkedcar" | "prop"; // prop: something loose you can climb on (props.ts)

export type ZooLayout = {
  entrance: Pt; bear: { at: Pt; r: number; gate_deg: number; lever: Pt };
  monkeys: { at: Pt; w: number; d: number; h: number };
  penguins: { at: Pt; rx: number; rz: number; gate: Pt; bucket: Pt };
  yard: { x0: number; x1: number; z0: number; z1: number; h: number; gate_x: number };
  pen: { x0: number; x1: number; z0: number; z1: number; door_z: number };
  shed: { at: Pt; w: number; d: number; h: number }; vet_cart: Pt; van_stop: Pt; service_gate: Pt;
};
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
  tall?: boolean; // climbable all the way up, however tall (telephone poles)
  noStand?: boolean; // nobody can stand on its top (water)
  gaps?: [number, number, number, number, number][]; // corridors (ax, az, bx, bz, half width) cut through it (a bridge over the lake)
  dyn?: string; // moves or opens: its y0/y1 are set each tick from the world (see setDynamic)
};

export type Pt = [number, number];
export const LAYOUT = layout as unknown as {
  fence: Pt[]; gate: Pt; lake: Pt[];
  zoo: ZooLayout;
  paths: { name: string; pts: Pt[]; closed?: boolean; stage?: number }[];
  outside: { dumpsters: Pt[]; crates: [number, number, number][]; spawns: Pt[]; release: Pt; van_stops: Pt[]; street_south: { z: number } };
  climb: { ivy_walls: { a: Pt; b: Pt }[]; trees: Pt[]; poles: Pt[]; wires: [Pt, Pt][] };
  bushes: Pt[]; benches: Pt[]; lamps: Pt[];
  buildings: { name: string; at: Pt; w?: number; d?: number; r?: number }[];
  rides: { name: string; at: Pt; kind: string; r?: number; w?: number; d?: number }[];
  coaster_entrance: { station: Pt; queue1: Pt; queue2: Pt; operator: Pt; queue_spot: Pt };
  snack: { at: Pt; counter_z: number; awning_z: number };
  first_guest: Pt;
  beats: Record<string, Pt[]>;
  tunnels: { name: string; pts: Pt[]; half: number; h: number }[];
  lake_bridge: { a: Pt; b: Pt; half: number };
  sewer: { manholes: Pt[]; pipes: [number, number][] };
  games: { name: string; at: Pt }[];
  restricted: {
    poly: Pt[]; door: Pt; door_half: number; wall_h: number; security_desk: Pt; ride_panel: Pt; lever_brake: Pt; lever_drop: Pt;
    office: { at: Pt; w: number; d: number; cash: Pt }; button: Pt; bucket: Pt; loft: Pt; crank: Pt; jar: Pt;
    cameras: { at: Pt; look: Pt; h: number }[];
  };
  seesaw: { at: Pt; len: number; crate: Pt };
  terrain: { ridge: { at: Pt; sx: number; sz: number; h: number }; slope: { per_m_x: number; per_m_north: number }; ripple: number; creek: Pt[]; lake_low: Pt };
};
const L = LAYOUT;
/** Height of the tops of the telephone poles and the wires strung between them. */
export const WIRE_Y = 4.6;

export const b = (id: string, kind: Kind, x: number, z: number, w: number, d: number, y1: number, climbable = true, y0 = 0): Box =>
  ({ id, kind, x, z, w, d, y0, y1, climbable });
export const seg = (id: string, kind: Kind, ax: number, az: number, bx: number, bz: number, th: number, y1: number, climbable: boolean): Box => ({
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
/** The guest gates (zoo, east): where they sit in the fence, and half the width of the opening. */
export const GUEST_GATES = (L as unknown as { guest_gates?: { name: string; at: Pt; inside: Pt }[] }).guest_gates ?? [];
const GUEST_GATE_HALF = 1.4;
/** Cut the guest gates' openings out of a fence piece. */
function clipGates(parts: [Pt, Pt][]): [Pt, Pt][] {
  for (const g of GUEST_GATES) {
    const dx = g.inside[0] - g.at[0], dz = g.inside[1] - g.at[1], d = Math.hypot(dx, dz), nx = dx / d, nz = dz / d, ux = -nz, uz = nx;
    const next: [Pt, Pt][] = [];
    for (const [a, c] of parts) {
      const ta = (a[0] - g.at[0]) * ux + (a[1] - g.at[1]) * uz, tc = (c[0] - g.at[0]) * ux + (c[1] - g.at[1]) * uz;
      const na = Math.abs((a[0] - g.at[0]) * nx + (a[1] - g.at[1]) * nz), nc = Math.abs((c[0] - g.at[0]) * nx + (c[1] - g.at[1]) * nz);
      const h = GUEST_GATE_HALF;
      if (na > 1.5 || nc > 1.5 || Math.max(ta, tc) <= -h || Math.min(ta, tc) >= h) { next.push([a, c]); continue; }
      const at = (t: number): Pt => { const f = (t - ta) / (tc - ta); return [a[0] + (c[0] - a[0]) * f, a[1] + (c[1] - a[1]) * f]; };
      if (ta < -h) next.push([a, at(-h)]); else if (ta > h) next.push([a, at(h)]);
      if (tc < -h) next.push([at(-h), c]); else if (tc > h) next.push([at(h), c]);
    }
    parts = next;
  }
  return parts.filter(([a, c]) => Math.hypot(c[0] - a[0], c[1] - a[1]) > 0.05);
}
const fenceBoxes: Box[] = [];
// A fence piece that runs along an ivy patch is clipped where the (lower, climbable) ivy wall takes over,
// so a raccoon standing on the ivy is never inside a tall fence segment (Jonah's bug #1 again, when an
// ivy patch sits right on the fence line). The cut leaves 0.2 m of overlap at each end so nothing leaks.
const IVY_EXT = 1.5;
function clipToIvy(p: Pt, q: Pt): [Pt, Pt][] {
  let parts: [Pt, Pt][] = [[p, q]];
  for (const v of ivy) {
    const dx = v.b[0] - v.a[0], dz = v.b[1] - v.a[1], len = Math.hypot(dx, dz), ux = dx / len, uz = dz / len;
    const cx = (v.a[0] + v.b[0]) / 2, cz = (v.a[1] + v.b[1]) / 2, half = len / 2 + IVY_EXT - 0.2;
    const next: [Pt, Pt][] = [];
    for (const [a, c] of parts) {
      const ta = (a[0] - cx) * ux + (a[1] - cz) * uz, tc = (c[0] - cx) * ux + (c[1] - cz) * uz;
      const na = Math.abs((a[0] - cx) * uz - (a[1] - cz) * ux), nc = Math.abs((c[0] - cx) * uz - (c[1] - cz) * ux);
      if (na > 1 || nc > 1 || Math.max(ta, tc) <= -half || Math.min(ta, tc) >= half) { next.push([a, c]); continue; }
      const at = (t: number): Pt => { const f = (t - ta) / (tc - ta); return [a[0] + (c[0] - a[0]) * f, a[1] + (c[1] - a[1]) * f]; };
      if (ta < -half) next.push([a, at(-half)]); else if (ta > half) next.push([a, at(half)]);
      if (tc < -half) next.push([at(-half), c]); else if (tc > half) next.push([at(half), c]);
    }
    parts = next;
  }
  return parts.filter(([a, c]) => Math.hypot(c[0] - a[0], c[1] - a[1]) > 0.05);
}
FENCE_PTS.forEach((p, i) => {
  const q = FENCE_PTS[(i + 1) % FENCE_PTS.length], mx = (p[0] + q[0]) / 2, mz = (p[1] + q[1]) / 2;
  if (Math.hypot(mx - L.gate[0], mz - L.gate[1]) < GATE_HALF + 0.6) return; // the front gate
  clipGates(clipToIvy(p, q)).forEach(([a, c], k) => fenceBoxes.push(seg(k ? `fence-${i}-${k}` : `fence-${i}`, "fence", a[0], a[1], c[0], c[1], 0.5, 4, false)));
});
// Ivy patches: lower, climbable bits of wall, a little longer than the gap they fill.
const ivyBoxes = ivy.map((v, i) => {
  const dx = v.b[0] - v.a[0], dz = v.b[1] - v.a[1], len = Math.hypot(dx, dz), ux = dx / len, uz = dz / len;
  return seg(`ivy-${i}`, "ivy", v.a[0] - ux * 1.5, v.a[1] - uz * 1.5, v.b[0] + ux * 1.5, v.b[1] + uz * 1.5, 0.8, 2.2, true);
});
const [gx, gz] = L.gate;
const gate = [b("gatepost-w", "gatepost", gx - GATE_HALF - 0.3, gz, 0.6, 0.6, 3, false), b("gatepost-e", "gatepost", gx + GATE_HALF + 0.3, gz, 0.6, 0.6, 3, false)];
// Guest gates (zoo, east): an opening in the hedge filled by an iron turnstile gate. Guests come and go there
// (they appear and leave at the inside point); raccoons can't get through: the gate is as tall as the fence.
for (const [i, g] of GUEST_GATES.entries()) {
  const dx = g.inside[0] - g.at[0], dz = g.inside[1] - g.at[1], d = Math.hypot(dx, dz), tx = -dz / d, tz = dx / d; // along the fence
  gate.push(b(`guestgate-${i}-a`, "gatepost", g.at[0] + tx * (GUEST_GATE_HALF + 0.25), g.at[1] + tz * (GUEST_GATE_HALF + 0.25), 0.5, 0.5, 3, false), b(`guestgate-${i}-b`, "gatepost", g.at[0] - tx * (GUEST_GATE_HALF + 0.25), g.at[1] - tz * (GUEST_GATE_HALF + 0.25), 0.5, 0.5, 3, false));
  gate.push(seg(`turnstile-${i}`, "turnstile", g.at[0] - tx * (GUEST_GATE_HALF + 0.1), g.at[1] - tz * (GUEST_GATE_HALF + 0.1), g.at[0] + tx * (GUEST_GATE_HALF + 0.1), g.at[1] + tz * (GUEST_GATE_HALF + 0.1), 0.5, 4, false));
}

// ---------- outside: the dumpster alley and the street, closed off by tall walls ----------
// (60 m high: nobody gets over them, whatever they jump off.)
const EAST = 44.7; // (clear of the easternmost house, so climbing it can't leave you inside the wall)
const bounds: Box[] = [
  seg("bound-w", "bound", -41.5, 6, -41.5, 59.5, 1, 60, false),
  seg("bound-alley-n", "bound", -41.5, 7.6, -33.4, 7.6, 1, 60, false),
  seg("bound-s", "bound", -41.5, 59.5, EAST, 59.5, 1, 60, false), // behind the houses across the street (Park 3.0: the front moved south)
  seg("bound-e", "bound", EAST, 59.5, EAST, -15, 1, 60, false),
  seg("bound-road-n", "bound", 36.4, -15, EAST, -15, 1, 60, false),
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
  { id: "lake", kind: "water", x: 0, z: 0, w: 0, d: 0, y0: 0, y1: 1.6, climbable: false, poly: smoothCurve(L.lake, true, 1.5), noSight: true, noStand: true,
    gaps: [[L.lake_bridge.a[0], L.lake_bridge.a[1], L.lake_bridge.b[0], L.lake_bridge.b[1], L.lake_bridge.half]] },
];
const lakeBox = inside[inside.length - 1];
{ const xs = lakeBox.poly!.map((p) => p[0]), zs = lakeBox.poly!.map((p) => p[1]); lakeBox.x = (Math.min(...xs) + Math.max(...xs)) / 2; lakeBox.z = (Math.min(...zs) + Math.max(...zs)) / 2; lakeBox.w = Math.max(...xs) - Math.min(...xs); lakeBox.d = Math.max(...zs) - Math.min(...zs); }

// ---------- Park 2.0 stage 2: climbing, the lake bridge, the old tunnel ----------
const rnd = (bx: Box): Box => ({ ...bx, round: true });
const climbing: Box[] = [
  // Trees: climb the trunk, sit in the leafy crown (officers never look up).
  ...L.climb.trees.flatMap(([x, z], i) => [rnd(b(`tree-${i + 1}`, "tree", x, z, 0.6, 0.6, 2.3)), rnd(b(`canopy-${i + 1}`, "canopy", x, z, 2.2, 2.2, 2.3, false, 2.05))]),
  // Telephone poles: climb all the way up, then walk the wires between them.
  ...L.climb.poles.map(([x, z], i) => ({ ...rnd(b(`pole-${i + 1}`, "utility", x, z, 0.36, 0.36, WIRE_Y)), tall: true })),
  ...L.climb.wires.map(([[ax, az], [bx2, bz]], i) => ({ ...seg(`wire-${i + 1}`, "wire", ax, az, bx2, bz, 0.34, WIRE_Y, false), y0: WIRE_Y - 0.12, noSight: true })),
];
// The bridge over the lake: railings either side of the gap cut through the water.
const lb = L.lake_bridge, lbx = lb.b[0] - lb.a[0], lbz = lb.b[1] - lb.a[1], lbl = Math.hypot(lbx, lbz), nx = -lbz / lbl, nz = lbx / lbl;
const bridge: Box[] = [-1, 1].map((sd) => seg(`rail-${sd}`, "rail", lb.a[0] + nx * sd * (lb.half + 0.12), lb.a[1] + nz * sd * (lb.half + 0.12), lb.b[0] + nx * sd * (lb.half + 0.12), lb.b[1] + nz * sd * (lb.half + 0.12), 0.16, 1.0, false));
// The old tunnel: walls either side (climbable) and a roof on top, so nobody outside can see in.
const tunnel: Box[] = L.tunnels.flatMap((tn, ti) => tn.pts.slice(1).flatMap((q, k) => {
  const p = tn.pts[k], dx = q[0] - p[0], dz = q[1] - p[1], l = Math.hypot(dx, dz), ux = -dz / l, uz = dx / l, h = tn.h, o = tn.half + 0.2;
  return [
    seg(`tunnel-${ti}-${k}-a`, "tunnel", p[0] + ux * o, p[1] + uz * o, q[0] + ux * o, q[1] + uz * o, 0.4, h, true),
    seg(`tunnel-${ti}-${k}-b`, "tunnel", p[0] - ux * o, p[1] - uz * o, q[0] - ux * o, q[1] - uz * o, 0.4, h, true),
    { ...seg(`tunnelroof-${ti}-${k}`, "tunnelroof", p[0], p[1], q[0], q[1], 2 * o + 0.4, h, true), y0: h - 0.25 },
  ];
}));

// ---------- Park 2.0 stages 3 and 4: rides, games and the backlot ----------
/** The snack stand's stock crate, round the side of the stand: take every snack and it's SOLD OUT. (You stand at x, z; the crate is just west.) */
export const STOCK = { x: -13.1, z: 11.6 };
/** The three food-court bins, in a row beside the stock crate, facing south. Grab tips them; food piled on the ground in front of
 *  them (BINS) draws the rats once the sewer is open. The Night Owl's rail passes just east of the pile. */
export const BIN_SPOTS = [-15.5, -14.95, -14.4].map((x) => ({ x, z: 10.9 }));
export const BIN = { w: 0.54, h: 0.76, fallen: 0.5 }; // width; height standing; height lying on its side
export const BINS = { x: -14.9, z: 12.3, r: 2.0 };
/** The condiment table, off the east end of the snack stand's counter: jump off the counter onto its pump bottles and ketchup goes
 *  everywhere (messes.ts). Lower than the counter, so that jump lands hard enough and a hop on the table itself doesn't. */
export const CONDIMENTS = { x: -6.45, z: 14, w: 1.6, d: 1.1, h: 0.75 };
/** The balloon cart on Festival Green. */
export const BALLOONS = (() => { const [x, z] = (L as unknown as { festival: { balloons: Pt } }).festival.balloons; return { x, z }; })();
/** The popcorn cart, on the open ground between the Midway lane and Dale's beat: a kettle with a lid at its west end, the heat dial at
 *  the east end (messes.ts). Climbed by jumping only, so that pushing up against it doesn't take you off your spot. */
export const POPCART = (() => { const c = L.buildings.find((x) => x.name === "Popcorn cart")!; return { x: c.at[0], z: c.at[1], w: c.w!, d: c.d!, h: 1.1 }; })();
/** The telephone wires' anti-raccoon zapper: a junction box high on the alley pole (the top of a stack reaches it). */
export const JUNCTION = { x: -36.6, y: 2.0, z: 10, nx: 1, nz: 0 };
/** Each ride's own power: a switch box beside it (one raccoon can flip it). */
export type RideId = "ferris" | "drop" | "bumper" | "owl";
export const RIDE_BOXES: Record<RideId, { x: number; z: number; name: string }> = {
  ferris: { x: -20, z: -20.5, name: "Ferris wheel" }, drop: { x: 22.5, z: -5, name: "drop tower" },
  bumper: { x: 18.9, z: -14.9, name: "bumper cars" }, owl: { x: -3.3, z: -8.9, name: "Night Owl" },
};
export const FERRIS = (() => { const r = L.rides.find((x) => x.kind === "ferris")!; return { x: r.at[0], z: r.at[1], hub: 6.9, radius: 6.3, cars: 8 }; })();
export const DROP = (() => { const r = L.rides.find((x) => x.kind === "drop")!; return { x: r.at[0], z: r.at[1], top: 13, ringR: 1.6 }; })();
export const BUMPER = (() => { const r = L.rides.find((x) => x.kind === "bumper")!; return { x: r.at[0], z: r.at[1], w: r.w!, d: r.d!, gateX: r.at[0] - 2.2, gateHalf: 0.9 }; })();
const game = (name: string) => L.games.find((g) => g.name === name)!.at;
export const DUCKS = { x: game("Duck pond")[0], z: game("Duck pond")[1], r: 1.3 };
export const TOSS = { x: game("Ring toss")[0], z: game("Ring toss")[1] }; // counter; bottles 3 m south of it
export const STRIKER = { x: game("High striker")[0], z: game("High striker")[1] }; // the pad
export const MOLES = { x: game("Whack-a-mole")[0], z: game("Whack-a-mole")[1] };
export const BACKLOT = L.restricted;
export const SEESAW = L.seesaw;

/** The walls of a rectangle as segments, with an opening of width `gap` in the middle of one side. */
function rectWalls(id: string, kind: Kind, cx: number, cz: number, w: number, d: number, h: number, th: number, gapSide: "w" | "s" | "", gap: number): Box[] {
  const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2, out: Box[] = [];
  out.push(seg(`${id}-n`, kind, x0, z0, x1, z0, th, h, false), seg(`${id}-e`, kind, x1, z0, x1, z1, th, h, false));
  if (gapSide === "s") { out.push(seg(`${id}-s1`, kind, x0, z1, cx - gap / 2, z1, th, h, false), seg(`${id}-s2`, kind, cx + gap / 2, z1, x1, z1, th, h, false)); }
  else out.push(seg(`${id}-s`, kind, x0, z1, x1, z1, th, h, false));
  if (gapSide === "w") { out.push(seg(`${id}-w1`, kind, x0, z0, x0, cz - gap / 2, th, h, false), seg(`${id}-w2`, kind, x0, cz + gap / 2, x0, z1, th, h, false)); }
  else out.push(seg(`${id}-w`, kind, x0, z0, x0, z1, th, h, false));
  return out;
}

function attractionBoxes(): Box[] {
  const out: Box[] = [];
  // Ferris wheel: the A-frame's four feet, and the boarding deck under the bottom car.
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) out.push(b(`ferrisleg-${sx}${sz}`, "ferrisleg", FERRIS.x + sx * 3.4, FERRIS.z + sz * 1.6, 0.5, 0.5, 2.2, false));
  out.push(b("ferrisdeck", "ferrisdeck", FERRIS.x, FERRIS.z, 2.4, 2.2, 0.3));
  out.push(b("stock-crate", "crate", STOCK.x - 0.35 - 0.2, STOCK.z, 0.8, 0.6, 0.55));
  out.push(b("condiments", "condiments", CONDIMENTS.x, CONDIMENTS.z, CONDIMENTS.w, CONDIMENTS.d, CONDIMENTS.h));
  out.push({ ...b("popcart", "popcart", POPCART.x, POPCART.z, POPCART.w, POPCART.d, POPCART.h), jumpOnly: true });
  BIN_SPOTS.forEach((p, i) => out.push(rnd(b(`bin-${i + 1}`, "bin", p.x, p.z, BIN.w, BIN.w, BIN.h))));
  for (const [k, p] of Object.entries(RIDE_BOXES)) out.push(b(`powerbox-${k}`, "powerbox", p.x, p.z + 0.45, 0.6, 0.35, 1.0)); // each ride's power box (stand in front of it to flip it)
  // Drop tower: the tall pillar, and the seat ring that rides up it (moves: see the world).
  out.push({ ...b("droppillar", "droppillar", DROP.x, DROP.z, 1.2, 1.2, DROP.top + 2, false), round: true });
  out.push({ ...b("dropring", "dropring", DROP.x, DROP.z, DROP.ringR * 2, DROP.ringR * 2, 0.3), round: true, dyn: "drop" });
  // Bumper cars: a low rail round the floor (hop over it), with a gap on the south side.
  { const { x, z, w, d } = BUMPER, x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2, gx = BUMPER.gateX, gh = BUMPER.gateHalf;
    out.push(seg("bumper-n", "bumperrail", x0, z0, x1, z0, 0.2, 0.6, true), seg("bumper-e", "bumperrail", x1, z0, x1, z1, 0.2, 0.6, true), seg("bumper-w", "bumperrail", x0, z0, x0, z1, 0.2, 0.6, true),
      seg("bumper-s1", "bumperrail", x0, z1, gx - gh, z1, 0.2, 0.6, true), seg("bumper-s2", "bumperrail", gx + gh, z1, x1, z1, 0.2, 0.6, true)); }
  // Carnival games.
  out.push({ ...b("duckpond", "duckpond", DUCKS.x, DUCKS.z, DUCKS.r * 2, DUCKS.r * 2, 0.7), round: true });
  out.push(b("tosscounter", "tosscounter", TOSS.x, TOSS.z, 3, 0.6, 1.0), b("tosstable", "tosstable", TOSS.x, TOSS.z + 3, 2.6, 0.8, 0.9, false));
  out.push(b("strikerpad", "strikerpad", STRIKER.x, STRIKER.z, 0.9, 0.9, 0.15), { ...b("strikerpole", "strikerpole", STRIKER.x, STRIKER.z - 0.85, 0.3, 0.3, 4.5, false), round: true },
    b("strikerrack", "strikerrack", STRIKER.x + 1.35, STRIKER.z - 0.2, 0.9, 0.9, 2.1));
  out.push(b("moletable", "moletable", MOLES.x, MOLES.z, 2.4, 1.4, 0.8));
  // The backlot: tall walls (no climbing in) with the staff door, and its rooms.
  const P = BACKLOT.poly, [dx0, dz0] = BACKLOT.door, h = BACKLOT.wall_h;
  P.forEach((p, i) => {
    const q = P[(i + 1) % P.length], ex = q[0] - p[0], ez = q[1] - p[1], len = Math.hypot(ex, ez);
    const t = ((dx0 - p[0]) * ex + (dz0 - p[1]) * ez) / (len * len), off = Math.hypot(p[0] + ex * t - dx0, p[1] + ez * t - dz0);
    if (off < 0.3 && t > 0 && t < 1) { // this side has the door: two walls and the door between them
      const ux = ex / len, uz = ez / len, g = BACKLOT.door_half;
      out.push(seg(`backwall-${i}a`, "backwall", p[0], p[1], dx0 - ux * g, dz0 - uz * g, 0.5, h, false), seg(`backwall-${i}b`, "backwall", dx0 + ux * g, dz0 + uz * g, q[0], q[1], 0.5, h, false));
      out.push({ ...seg("staffdoor", "staffdoor", dx0 - ux * g, dz0 - uz * g, dx0 + ux * g, dz0 + uz * g, 0.3, 3.0, false), dyn: "door" });
    } else out.push(seg(`backwall-${i}`, "backwall", p[0], p[1], q[0], q[1], 0.5, h, false));
  });
  out.push(b("desk", "desk", BACKLOT.security_desk[0], BACKLOT.security_desk[1], 1.4, 0.7, 0.8));
  out.push(b("panel", "panel", BACKLOT.ride_panel[0], BACKLOT.ride_panel[1], 0.5, 1.6, 1.1, false));
  { const o = BACKLOT.office, [ox, oz] = o.at;
    out.push(...rectWalls("office", "office", ox, oz, o.w, o.d, 2.4, 0.2, "w", 1.0));
    out.push({ ...b("office-roof", "office", ox, oz, o.w + 0.2, o.d + 0.2, 2.6, false, 2.4) });
    out.push({ ...seg("cage", "cage", ox - o.w / 2, oz - 0.5, ox - o.w / 2, oz + 0.5, 0.15, 2.4, false), dyn: "cage" }); }
  out.push(b("loft", "loft", BACKLOT.loft[0], BACKLOT.loft[1], 1.3, 1.3, 3.8, false));
  out.push({ ...b("bucket", "bucket", BACKLOT.bucket[0], BACKLOT.bucket[1], 1.1, 1.1, 0.3), round: true, dyn: "bucket" });
  // Seesaw just outside the backlot's west wall, and a crate to jump off.
  out.push(b("seesaw", "seesaw", SEESAW.at[0], SEESAW.at[1], SEESAW.len, 0.6, 0.3), b("crate-seesaw", "crate", SEESAW.crate[0], SEESAW.crate[1], 1, 1, 1.2));
  return out;
}

export const boxes: Box[] = [...fenceBoxes, ...ivyBoxes, ...gate, ...bounds, ...alley, ...inside, ...climbing, ...bridge, ...tunnel, ...attractionBoxes()];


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

/** Is (x, z) somewhere the game goes on: the park, or the alley and the streets round its front and east side? Everywhere
 *  else is empty grass nobody can come back from. The fence keeps raccoons in on the ground; this line, straight up from
 *  it, does it for one leaping off a telephone pole (state.ts) and for anything thrown (world.ts). */
export function inPlay(x: number, z: number): boolean {
  return (x > -41.5 && x < EAST && z > 7.6 && z < 59.5) || (x > 30 && x < EAST && z > -15 && z < 59.5) || insidePark(x, z);
}

// ---------- moving and opening things ----------
/** The boxes that move or open. The world sets their heights each tick (setDynamic). */
export const DYN = {
  drop: boxes.find((x) => x.dyn === "drop")!, door: boxes.find((x) => x.dyn === "door")!,
  bins: boxes.filter((x) => x.kind === "bin"), // (lower when they're lying down; in the way of people either way, so not in their moving parts)
  cage: boxes.find((x) => x.dyn === "cage")!, bucket: boxes.find((x) => x.dyn === "bucket")!,
};
