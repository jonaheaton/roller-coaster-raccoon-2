// Wildside Zoo (Park 3.0, slice 2): the new land northwest of the lake.
//   Monkey business: chitter at the monkey house and the monkeys shriek and pelt the path with
//     banana peels (slip traps that last; you can carry them, too).
//   Penguin parade: at feeding time the keeper leaves a fish bucket by the penguin pool. Open the
//     pool gate and carry the bucket: the penguins waddle after you in a line, wherever you lead.
//     Put it down and they eat, then waddle home the way they came. Officers stop to herd them.
//   Caught on purpose: wear a zoo ear tag (from the vet cart) and get caught. Animal control
//     brings tagged animals back to the zoo's quarantine pen, inside the keepers' yard.
//   Bear necessities: in the keepers' yard, one raccoon holds the bolt lever while the other lifts
//     the bear-gate latch. Bruno follows his nose: any food on the ground, then the food court.
//     Guests flee, both officers chase him, the food court shuts; then he wanders home.
// Pure and deterministic.
import { type Box, type Pt, LAYOUT, b, boxes, seg } from "./level";
import { overlapsXZ } from "./geom";
import { registerEvent, isOn } from "./schedule";
import type { Tunables } from "./tunables";

const Z = LAYOUT.zoo;
const deg = Math.PI / 180;
const ringPts = (cx: number, cz: number, rx: number, rz: number, n: number, gapAt?: number, gap = 0): Pt[][] => {
  // Segments round an ellipse, leaving out an arc `gap` radians wide centred on angle gapAt.
  const out: Pt[][] = [];
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * 2 * Math.PI, a1 = ((i + 1) / n) * 2 * Math.PI;
    const mid = (a0 + a1) / 2;
    if (gapAt !== undefined) { let d = Math.abs(mid - gapAt) % (2 * Math.PI); if (d > Math.PI) d = 2 * Math.PI - d; if (d < gap / 2) continue; }
    out.push([[cx + Math.cos(a0) * rx, cz + Math.sin(a0) * rz], [cx + Math.cos(a1) * rx, cz + Math.sin(a1) * rz]]);
  }
  return out;
};

const BEAR_R = Z.bear.r, RAIL_R = BEAR_R + 0.6, GA = Z.bear.gate_deg * deg;
const GATE_HALF = 0.95;
const polar = (c: Pt, r: number, a: number) => ({ x: c[0] + Math.cos(a) * r, z: c[1] + Math.sin(a) * r });
const PG = Z.penguins, POOL_RX = PG.rx + 0.4, POOL_RZ = PG.rz + 0.4;
const Y = Z.yard, P = Z.pen;

export const ZOO = {
  entrance: { x: Z.entrance[0], z: Z.entrance[1] },
  bear: { x: Z.bear.at[0], z: Z.bear.at[1], r: BEAR_R, railR: RAIL_R, gateAngle: GA },
  bearGate: polar(Z.bear.at, RAIL_R, GA), bearGateIn: polar(Z.bear.at, BEAR_R - 1.2, GA), bearGateOut: polar(Z.bear.at, RAIL_R + 1.4, GA),
  lever: { x: Z.bear.lever[0], z: Z.bear.lever[1] },
  monkeys: { x: Z.monkeys.at[0], z: Z.monkeys.at[1], w: Z.monkeys.w, d: Z.monkeys.d, h: Z.monkeys.h, frontZ: Z.monkeys.at[1] + Z.monkeys.d / 2 },
  pool: { x: PG.at[0], z: PG.at[1], rx: PG.rx, rz: PG.rz, wallRx: POOL_RX, wallRz: POOL_RZ },
  poolGate: { x: PG.gate[0], z: PG.gate[1] }, poolGateIn: { x: PG.gate[0] - 1.3, z: PG.gate[1] }, poolGateOut: { x: PG.gate[0] + 1.3, z: PG.gate[1] },
  bucketSpot: { x: PG.bucket[0], z: PG.bucket[1] },
  yard: Y, yardGate: { x: Y.gate_x, z: Y.z1 },
  pen: P, penDoor: { x: P.x0, z: P.door_z }, penCentre: { x: (P.x0 + P.x1) / 2, z: (P.z0 + P.z1) / 2 },
  shed: { x: Z.shed.at[0], z: Z.shed.at[1], w: Z.shed.w, d: Z.shed.d, h: Z.shed.h },
  vetCart: { x: Z.vet_cart[0], z: Z.vet_cart[1] },
  clipboard: { x: Z.vet_cart[0] + 0.55, z: Z.vet_cart[1] }, // the keeper's keycard is clipped to it (the zoo yard's own key)
  serviceGate: { x: Z.service_gate[0], z: Z.service_gate[1] },
};

// ---------- collision ----------
// The bear pit's railing (raccoons can hop it; people can't), with a gate.
ringPts(Z.bear.at[0], Z.bear.at[1], RAIL_R, RAIL_R, 22, GA, (2 * GATE_HALF) / RAIL_R).forEach(([a, c], i) => boxes.push(seg(`bear-rail-${i}`, "bearrail", a[0], a[1], c[0], c[1], 0.25, 1.1, true)));
{
  const t = { x: -Math.sin(GA), z: Math.cos(GA) }, g = ZOO.bearGate;
  boxes.push({ ...seg("bear-gate", "zoogate", g.x - t.x * GATE_HALF, g.z - t.z * GATE_HALF, g.x + t.x * GATE_HALF, g.z + t.z * GATE_HALF, 0.2, 1.8, false), dyn: "beargate" });
}
// The penguin pool's low glass wall, with a gate on the path side.
ringPts(PG.at[0], PG.at[1], POOL_RX, POOL_RZ, 20, 0, 1.5 / POOL_RX).forEach(([a, c], i) => boxes.push({ ...seg(`pool-wall-${i}`, "poolwall", a[0], a[1], c[0], c[1], 0.2, 0.9, true) }));
boxes.push({ ...seg("pool-gate", "zoogate", PG.gate[0], PG.gate[1] - 0.75, PG.gate[0], PG.gate[1] + 0.75, 0.15, 0.9, true), dyn: "poolgate" });
// The keepers' yard: tall fence, a gate on the path side; the quarantine pen in its south-east corner.
{
  const h = Y.h, wall = (id: string, ax: number, az: number, bx: number, bz: number) => boxes.push(seg(id, "zoofence", ax, az, bx, bz, 0.2, h, false));
  wall("yard-n", Y.x0, Y.z0, Y.x1, Y.z0); wall("yard-w", Y.x0, Y.z0, Y.x0, Y.z1); wall("yard-e", Y.x1, Y.z0, Y.x1, Y.z1);
  wall("yard-s1", Y.x0, Y.z1, Y.gate_x - 0.9, Y.z1); wall("yard-s2", Y.gate_x + 0.9, Y.z1, Y.x1, Y.z1);
  boxes.push({ ...seg("yard-gate", "zoogate", Y.gate_x - 0.9, Y.z1, Y.gate_x + 0.9, Y.z1, 0.15, h, false), dyn: "yardgate" });
  wall("pen-n", P.x0, P.z0, P.x1, P.z0);
  wall("pen-w1", P.x0, P.z0, P.x0, P.door_z - 0.7); wall("pen-w2", P.x0, P.door_z + 0.7, P.x0, P.z1);
  boxes.push({ ...seg("pen-door", "zoogate", P.x0, P.door_z - 0.7, P.x0, P.door_z + 0.7, 0.15, h, false), dyn: "pendoor" });
}
boxes.push(b("zoo-shed", "shed", ZOO.shed.x, ZOO.shed.z, ZOO.shed.w, ZOO.shed.d, ZOO.shed.h));
boxes.push(b("monkey-house", "monkeyhouse", ZOO.monkeys.x, ZOO.monkeys.z, ZOO.monkeys.w, ZOO.monkeys.d, ZOO.monkeys.h));
boxes.push(b("vet-cart", "vetcart", ZOO.vetCart.x, ZOO.vetCart.z, 1.4, 0.8, 1.0));
export const ZOO_DYN = Object.fromEntries(["beargate", "poolgate", "yardgate", "pendoor"].map((k) => [k, boxes.find((x) => x.dyn === k)!])) as Record<"beargate" | "poolgate" | "yardgate" | "pendoor", Box>;
const GATE_H = { beargate: 1.8, poolgate: 0.9, yardgate: Y.h, pendoor: Y.h };

// ---------- the schedule: penguin feeding, twice a day ----------
registerEvent({ id: "feeding1", name: "Penguin feeding", at: "feeding_hour_1", len: 1.5 });
registerEvent({ id: "feeding2", name: "Penguin feeding", at: "feeding_hour_2", len: 1.5 });
export const feedingNow = (s: { tick: number; t: Tunables; w: { clock?: { shift: number } } }) => isOn(s, "feeding1") || isOn(s, "feeding2");

// ---------- state ----------
export type Penguin = { x: number; z: number; f: number; mode: "home" | "follow" | "eat" | "back" | "wait"; i: number; tx: number; tz: number };
export type Bear = {
  x: number; z: number; facing: number; mode: "home" | "exit" | "out" | "eat" | "raid" | "back" | "enter"; timer: number; out: number; tx: number; tz: number;
  ex: number; ez: number; esc: number; path: number[]; goalX: number; goalZ: number; navTick: number; direct: boolean;
};
export type ZooState = {
  gates: { beargate: boolean; poolgate: boolean; yardgate: boolean; pendoor: boolean };
  leverBy: number; // the raccoon holding the bolt lever, or -1
  tagged: boolean[]; // wearing an ear tag when caught: the van brings you to the quarantine pen
  trail: Pt[]; // where the fish carrier has walked (the penguins follow it, and walk it back home)
  penguins: Penguin[];
  bear: Bear;
  monkeyCool: number; monkeyShriek: number; // ticks
  feeding: boolean; // a feeding is on and the bucket has been put out for it
  noteCool: number;
  cardTaken: boolean; // the keeper's keycard is off the vet cart's clipboard
  cardAt: number[]; // each raccoon with the keycard at the yard gate: 0 away, else ticks (down to 1) since the card worked it
  eat: number; // ticks the penguins have been eating
};
export function createZoo(): ZooState {
  const P0 = ZOO.pool;
  return {
    gates: { beargate: false, poolgate: false, yardgate: false, pendoor: false },
    leverBy: -1, tagged: [false, false], trail: [],
    penguins: [0, 1, 2, 3].map((k) => ({ x: P0.x - 1.5 + k, z: P0.z + (k % 2 ? 0.8 : -0.8), f: 0, mode: "home", i: 0, tx: P0.x, tz: P0.z })),
    bear: { x: ZOO.bear.x, z: ZOO.bear.z, facing: 0, mode: "home", timer: 0, out: 0, tx: ZOO.bear.x, tz: ZOO.bear.z, ex: 0, ez: 0, esc: 0, path: [], goalX: 0, goalZ: 0, navTick: 0, direct: false },
    monkeyCool: 0, monkeyShriek: 0, feeding: false, noteCool: 0, cardTaken: false, cardAt: [0, 0], eat: 0,
  };
}

/** The gates' collision follows the world (called with the other moving boxes, every tick). */
export function setZooDynamic(z: ZooState | undefined) {
  if (!z) return;
  for (const k of Object.keys(ZOO_DYN) as (keyof typeof ZOO_DYN)[]) { ZOO_DYN[k].y1 = z.gates[k] ? 0 : GATE_H[k]; }
}

export const inYard = (x: number, z: number) => x > Y.x0 && x < Y.x1 && z > Y.z0 && z < Y.z1;
export const inPen = (x: number, z: number) => x > P.x0 && x < P.x1 && z > P.z0 && z < P.z1;
export const inBearPit = (x: number, z: number) => Math.hypot(x - ZOO.bear.x, z - ZOO.bear.z) < RAIL_R;
export const inPool = (x: number, z: number) => ((x - ZOO.pool.x) / POOL_RX) ** 2 + ((z - ZOO.pool.z) / POOL_RZ) ** 2 < 1;
/** Clear of the zoo's own walls (penguins and the bear use it to keep out of fences). */
export const zooClear = (x: number, z: number, r: number) => !boxes.some((bx) => (bx.kind === "zoofence" || bx.kind === "zoogate" && bx.y1 > 0) && overlapsXZ(x, z, r, bx));
