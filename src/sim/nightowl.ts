// The Night Owl: a suspended coaster looping over the plaza (Park 3.0, slice 1). Its cars hang
// under a box-beam rail whose top is a walkway: climb a support (or the station tower) and the
// whole loop is a path in the sky, out of the officers' sight. From the rail you can snatch a
// rider's snack as a car swings by underneath, and drop it onto the food-court bins below.
// The train is a mover (movers.ts); riding a car for a whole lap is a joyride.
// Pure and deterministic.
import { BINS, type Box, type Pt, LAYOUT, boxes, smoothCurve } from "./level";
import { registerMover, carPlace } from "./movers";

type OwlLayout = { pts: Pt[]; rail_y: number; seat_y: number; station: { s: number; side: number; off: number; len: number; depth: number }; supports: [number, number][] };
const L = (LAYOUT as unknown as { night_owl: OwlLayout }).night_owl;

/** The smoothed loop, with distances along it. */
const curve = smoothCurve(L.pts, true, 1.5);
const cum: number[] = [0];
for (let i = 0; i < curve.length; i++) { const a = curve[i], b = curve[(i + 1) % curve.length]; cum.push(cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
const LEN = cum[cum.length - 1];
/** A point s metres along the loop, and the unit normal to its right. */
function along(s: number) {
  s = ((s % LEN) + LEN) % LEN;
  let i = 0; while (i < curve.length - 1 && cum[i + 1] < s) i++;
  const a = curve[i], b = curve[(i + 1) % curve.length], seg = cum[i + 1] - cum[i], k = (s - cum[i]) / seg;
  const tx = (b[0] - a[0]) / seg, tz = (b[1] - a[1]) / seg;
  return { x: a[0] + (b[0] - a[0]) * k, z: a[1] + (b[1] - a[1]) * k, nx: tz, nz: -tx, tx, tz };
}

export const OWL = {
  curve, len: LEN, railY: L.rail_y, seatY: L.seat_y, cars: 3,
  station: (() => { const p = along(L.station.s), o = L.station.off * L.station.side; return { x: p.x + p.nx * o, z: p.z + p.nz * o, w: L.station.len, d: L.station.depth, yaw: Math.atan2(p.tx, p.tz), y: L.seat_y }; })(),
  supports: L.supports.map(([s, side]) => { const p = along(s); return { x: p.x + p.nx * 1.4 * side, z: p.z + p.nz * 1.4 * side, rx: p.x, rz: p.z }; }),
  along,
};

// ---------- collision: the rail walkway, the supports and their arms, the station tower ----------
const mkSeg = (id: string, ax: number, az: number, bx: number, bz: number, th: number, y0: number, y1: number): Box =>
  ({ id, kind: "owlrail", x: (ax + bx) / 2, z: (az + bz) / 2, w: Math.hypot(bx - ax, bz - az), d: Math.hypot(bx - ax, bz - az), y0, y1, climbable: false, seg: [ax, az, bx, bz], th, noSight: true });
curve.forEach((a, i) => { const b = curve[(i + 1) % curve.length]; boxes.push(mkSeg(`owl-rail-${i}`, a[0], a[1], b[0], b[1], 0.9, OWL.railY - 0.3, OWL.railY)); });
OWL.supports.forEach((sp, i) => {
  boxes.push({ id: `owl-support-${i}`, kind: "owlsupport", x: sp.x, z: sp.z, w: 0.56, d: 0.56, y0: 0, y1: OWL.railY, climbable: true, tall: true, round: true });
  boxes.push(mkSeg(`owl-arm-${i}`, sp.x, sp.z, sp.rx, sp.rz, 0.6, OWL.railY - 0.3, OWL.railY));
});
{ // The station tower: a rotated block (a thick wall segment along the track) you can climb all the way up.
  const st = OWL.station, ux = Math.sin(st.yaw) * st.w / 2, uz = Math.cos(st.yaw) * st.w / 2;
  boxes.push({ ...mkSeg("owl-station", st.x - ux, st.z - uz, st.x + ux, st.z + uz, st.d, 0, OWL.seatY), kind: "owlstation", climbable: true, tall: true, noSight: false });
}

/** Where loose balloons get caught: on the rail, right by the food-court bins. (snag: where the front car stops for them, so that the
 *  middle one hangs just there.) */
const GAP = 2.3;
export const TANGLE = (() => { let s = 0, d = Infinity; for (let q = 0; q < LEN; q += 0.1) { const p = along(q), e = Math.hypot(p.x - BINS.x, p.z - BINS.z); if (e < d) { d = e; s = q; } } const p = along(s), mm = (v: number) => Math.round(v * 1000) / 1000; return { x: mm(p.x), z: mm(p.z), tx: p.tx, tz: p.tz, s, snag: mm(s + GAP) }; })(); // (to the millimetre, as it's sent to the other phone: both must agree that the train is exactly there)

// ---------- the train ----------
export const OWL_MOVER = registerMover({
  id: "nightowl", pts: curve.map(([x, z]) => [x, OWL.seatY, z] as [number, number, number]), closed: true,
  speed: "owl_speed", cars: OWL.cars, gap: GAP, carR: 0.75, carH: 0.5, powered: true, gentle: true,
  stops: [{ s: 0, secs: "owl_station_time" }], look: { model: "owl" },
});

export type OwlState = { snacks: boolean[]; ride: number[] };
export const createOwl = (): OwlState => ({ snacks: [true, true, true], ride: [0, 0] });
/** The snack a car's rider is holding (if they still have it). */
export const owlSnack = (k: number) => (k % 2 ? "corndog" : "popcorn") as "corndog" | "popcorn";

/** Where car k hangs right now. */
export function owlCar(movers: { s: number; dir: 1 | -1; wait: number; v: number }[], k: number) { return carPlace(OWL_MOVER, movers[OWL_MOVER], k); }
