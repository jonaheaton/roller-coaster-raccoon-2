// Park 2.0 stages 2-4: hiding in bushes, the sewer, the new rides, the carnival games and the
// backlot puzzles. Pure and deterministic like the rest of src/sim (random numbers from the world).
import { setZooDynamic } from "./zoo";
import { stepZoo, zooGrab, zooLabel } from "./zoo-life";
import { festAim, festGrab, festLabel, stepFest } from "./festival";
import { binTop, canUntie, untie, cartLabel, workCart, canLather, canPlug, canTip, inFoam, lather, litterFood, plugFountain, soapInReach, stompBottles, takeDuck, takeSoap, tipBins } from "./messes";
import { soapGone } from "./crew";
import { has } from "./pockets";
import { OWL, OWL_MOVER, owlCar, owlSnack } from "./nightowl";
import { fatan2, fcos, fsin, fsqrt } from "./fmath";
import { type Tunables, defaultTunables } from "./tunables";
import { clamp, inPoly, lineOfSight, overlapsXZ, segDist } from "./geom";
import { BACKLOT, BINS, BUMPER, CONDIMENTS, DROP, DUCKS, DYN, FERRIS, JUNCTION, LAYOUT, MOLES, RIDE_BOXES, SEESAW, STOCK, STRIKER, TOSS, boxes, insidePark, type RideId } from "./level";
export { BINS, JUNCTION, RIDE_BOXES, STOCK, type RideId } from "./level";
import { type Carrier, type PrankId, type World, alertGuardAnywhere, angDiff, disguised, dist, dropFood, gentleman, looseInReach, pay, pocketInReach, preciousInReach, rand, say, stackRole, startleAt, toolboxInReach } from "./world";

// ---------- places ----------
export const MANHOLES = LAYOUT.sewer.manholes.map(([x, z]) => ({ x, z }));
export const PIPES = LAYOUT.sewer.pipes;
export const BUSHES = LAYOUT.bushes.map(([x, z]) => ({ x, z }));
const BUSH_R = 1.0;
export const BOTTLES = [-0.8, 0, 0.8].map((dx) => ({ x: TOSS.x + dx, y: 1.25, z: TOSS.z + 3 }));
export const RING_PEG = { x: TOSS.x - 1.2, z: TOSS.z - 0.55 }; // where you take a ring (north side of the counter)
export const MOLE_HOLES = [-0.75, 0, 0.75].flatMap((dx) => [-0.35, 0.35].map((dz) => ({ x: MOLES.x + dx, z: MOLES.z + dz })));
export const BUTTON = { x: 34.8, z: -7.8 }; // in the backlot: holds the office cage open (far from the cage on purpose)
export const CRANK = { x: BACKLOT.crank[0], z: BACKLOT.crank[1] };
export const LEVERS = { brake: { x: BACKLOT.lever_brake[0], z: BACKLOT.lever_brake[1] }, drop: { x: BACKLOT.lever_drop[0], z: BACKLOT.lever_drop[1] } };
export const DESK = { x: BACKLOT.security_desk[0], z: BACKLOT.security_desk[1] };
export const CASH = { x: BACKLOT.office.cash[0], z: BACKLOT.office.cash[1] };
/** The latch on the inside of the office cage: anyone shut in can let themselves out. */
export const OFFICE_LATCH = { x: BACKLOT.office.at[0] - BACKLOT.office.w / 2, z: BACKLOT.office.at[1] };
/** Inside Mr. Pembrook's office (between its walls, so the latch can't be worked through the bars from outside). */
export const inOffice = (r: { x: number; z: number; y: number }) => r.y < 1 && r.x > OFFICE_LATCH.x + 0.1 && r.x < OFFICE_LATCH.x + BACKLOT.office.w && Math.abs(r.z - OFFICE_LATCH.z) < BACKLOT.office.d / 2;
const atLatch = (w: World, r: { x: number; z: number; y: number }, t: Tunables) => w.att.cage === 0 && inOffice(r) && dist(r.x, r.z, OFFICE_LATCH.x, OFFICE_LATCH.z) < t.office_latch_reach;
export const JAR = { x: BACKLOT.jar[0], y: 3.8, z: BACKLOT.jar[1] };
export const CAMERAS = BACKLOT.cameras.map((c) => ({ x: c.at[0], z: c.at[1], y: c.h, facing: fatan2(c.look[0] - c.at[0], c.look[1] - c.at[1]) }));
export const JACKPOT = { x: DROP.x + 2.3, y: DROP.top + 1.2, z: DROP.z }; // the money bag hangs off the tower's top arm
export const PURSE = { x: FERRIS.x, y: FERRIS.hub + FERRIS.radius + 0.6, z: FERRIS.z - 0.9 }; // a purse on lost balloons, tangled on the wheel's mast
const SEE = { ax: SEESAW.at[0] - SEESAW.len / 2 + 0.35, bx: SEESAW.at[0] + SEESAW.len / 2 - 0.35, z: SEESAW.at[1] }; // stomp end (west), launch end (east, by the wall)
const backlotWall = boxes.filter((b) => b.kind === "backwall");
/** The park lights breaker, on the inside of the backlot's east wall (Jonah: it belongs in the staff area). (x, z) is where you reach it; (nx, nz) points out from the wall into the room. */
export const BREAKER = { x: 34.6, y: 2.0, z: -11, nx: -1, nz: 0 }; // the park lights breaker (backlot)
/** The food court that gets roped off when the rats come: around the snack stand. */
export const FOOD_COURT = { x: -10.6, z: 14.6, r: 6.5 };
/** The snack stand's till, at its counter. */
export const TILL = { x: -10, z: 15.2 };

/** Places named on the security monitors. */
const LANDMARKS: [string, number, number][] = [["the front gate", 0, 22], ["the fountain", 0, 5], ["the snack stand", -10, 14], ["the lake", -19, -1], ["the Ferris wheel", -20, -14],
  ["the coaster", -2, -19], ["the carousel", 15, 4], ["the drop tower", 20, -3], ["the bumper cars", 17, -15], ["the ring toss", 24, 11], ["the staff door", 31, 0], ["the backlot", 32, -10]];
export const nearPlace = (x: number, z: number) => LANDMARKS.reduce((a, b) => (Math.hypot(b[1] - x, b[2] - z) < Math.hypot(a[1] - x, a[2] - z) ? b : a))[0];

// ---------- state ----------
export type Att = {
  ferris: number; // the Ferris wheel's angle (radians; car k sits at ferris + k * 2pi / cars, 0 = bottom)
  ferrisStop: number; // angle the brake is stopping it at (-1: not braking)
  brake: number; // ticks the brake lever stays pulled
  drop: number; // ticks into the drop tower's cycle
  dropY: number; // the seat ring's height
  dropLever: number; // ticks until the jackpot lever lets the bag go (0: not pulled)
  jackpotBack: number; // tick the next money bag is hung up (-1: one is hanging now)
  bumper: { x: number; z: number; vx: number; vz: number }[];
  bumperCoin: number; // ticks until more change turns up on the bumper-car floor
  moles: { hole: number; until: number; game: number; hits: number }; // game: tick it started (-1: none)
  bell: number; // tick the high striker's bell last rang
  door: number; cage: number; // ticks the staff door / office cage stay open
  cams: number; // ticks the cameras stay switched off
  camCool: number[]; // per camera: ticks before it can raise the alarm again
  bucket: number; crank: number; // bucket height; ticks the crank stays wound
  seesaw: number; // tick of the last launch
  change: [number, number]; // tick each raccoon last found pocket change on a ride
  away: number[]; // ducks missing from the pond (never 0, the golden one)
  washed: boolean; // the fountain has washed its coins out already this round
  duckWin: number; // tick of the last golden-duck prize
  cash: boolean; jar: boolean; purse: boolean;
  stock: number; restock: number; // snacks left in the stand's crate; ticks until a sold-out stand is restocked
  lights: boolean; // the park lights circuit (the backlot breaker): lamps, cameras, the cotton-candy machine, the popcorn cart; off at night, it's dark
  ridePower: Record<RideId, boolean>; // each ride's own power box
  wiresLive: boolean; // the telephone wires' zapper (the junction box on the alley pole)
  sewerOpen: boolean; // the manholes are locked until someone uses Officer Dale's keyring on one
  keysDropped: boolean; // Dale has lost his keyring (it only flies off him once)
  rats: { x: number; z: number; tx: number; tz: number }[]; // rats out of the sewer, heading for food
  ratFrom: number; // the manhole they came out of
  sniffed?: boolean; // told them about this pile and the locked manholes already
  closed: number; // ticks the food court stays roped off
  till: boolean; // the till has been raided during this closure
};

export function createAtt(): Att {
  return {
    ferris: 0, ferrisStop: -1, brake: 0, drop: 0, dropY: 0.3, dropLever: 0, jackpotBack: -1,
    bumper: [[-2.5, -1.4, 1, 0.4], [2.5, 1.2, -0.7, 0.8], [0.5, -1.6, 0.6, -0.9], [-2, 1.5, -0.8, -0.5]].map(([x, z, vx, vz]) => ({ x: BUMPER.x + x, z: BUMPER.z + z, vx, vz })),
    bumperCoin: 120, moles: { hole: -1, until: 0, game: -1, hits: 0 }, bell: -999,
    door: 0, cage: 0, cams: 0, camCool: CAMERAS.map(() => 0), bucket: 0.3, crank: 0, seesaw: -999, change: [-1e6, -1e6], duckWin: -1e6, away: [], washed: false,
    cash: false, jar: false, purse: false,
    stock: -1, restock: 0, lights: true, ridePower: { ferris: true, drop: true, bumper: true, owl: true }, wiresLive: true, sewerOpen: false, keysDropped: false, rats: [], ratFrom: -1, closed: 0, till: false,
  };
}

/** Raccoon state added in Park 2.0 (stored on the raccoon itself). */
export type Extra = {
  ride: { car: number } | null; // in a Ferris wheel car
  sewer: { at: number; to: number; k: number } | null; // underground: at a manhole, or on the way to another (k 0..1)
  landV: number; landTick: number; // how hard it last landed (m/s, negative) and when
  launched: boolean; // flying from a seesaw or a bumper-car knock: no steering until it lands
};
type R = Carrier & Extra;

// ---------- small helpers ----------
const TAU = Math.PI * 2;
export const carAngle = (w: World, k: number) => w.att.ferris + (k * TAU) / FERRIS.cars;
export function carPos(w: World, k: number) {
  const a = carAngle(w, k);
  return { x: FERRIS.x + FERRIS.radius * fsin(a), y: FERRIS.hub - FERRIS.radius * fcos(a), z: FERRIS.z };
}
/** Which car is nearest the top of the wheel. */
const topCar = (w: World) => { let best = 0, bd = 9; for (let k = 0; k < FERRIS.cars; k++) { const d = Math.abs(angDiff(carAngle(w, k), Math.PI)); if (d < bd) { bd = d; best = k; } } return { car: best, off: bd }; };
export const inBush = (r: { x: number; z: number; y: number }) => r.y < 0.2 && BUSHES.some((b) => dist(b.x, b.z, r.x, r.z) < BUSH_R);
/** Is this raccoon hidden from an officer or camera at (x, z)? (In a bush, or down in the fountain's foam, unless they're right next to it; underground.) */
export function hiddenFrom(w: World, r: R, x: number, z: number, t: Tunables): boolean {
  if (r.sewer) return true;
  return (inBush(r) || inFoam(w, r, t)) && r.holding !== "coat" && dist(x, z, r.x, r.z) > t.bush_spot_distance;
}
const onTop = (r: R, y: number) => Math.abs(r.y - y) < 0.05;
const near = (r: R, p: { x: number; z: number }, d: number) => dist(r.x, r.z, p.x, p.z) <= d;
function coinsFound(w: World, r: R, n: number, text: string, tick: number, t: Tunables) {
  w.coins += n; w.payBy = r.id; w.ev.change++;
  w.note = { text: `${text} +${n}`, until: tick + Math.round(2.5 * t.ticksPerSecond) };
}
function noteSay(w: World, text: string, tick: number, t: Tunables, secs = 3) { w.note = { text, until: tick + Math.round(secs * t.ticksPerSecond) }; }
const goal = (w: World, id: PrankId, tick: number, coins: number, by: number) => pay(w, id, tick, coins, by);

// ---------- the dynamic boxes ----------
/** Set the heights of everything that moves or opens from the world, and carry anyone standing on them. */
export function setDynamic(w: World, raccoons: R[] = [], t: Tunables = defaultTunables) {
  setZooDynamic(w.zoo); // the zoo's gates
  const a = w.att, set = (bx: typeof DYN.drop, y0: number, y1: number) => {
    const old = bx.y1;
    bx.y0 = y0; bx.y1 = y1;
    for (const r of raccoons) {
      if (r.sewer || r.ride || r.climb) continue;
      const footOn = overlapsXZ(r.x, r.z, 0.17, bx);
      if (!footOn) continue;
      if ((r.grounded && Math.abs(r.y - old) < 0.06) || (r.y < y1 && r.y > y0 - 0.5 && y1 - y0 < 1)) { r.y = y1; r.vy = 0; r.grounded = true; }
    }
  };
  set(DYN.drop, a.dropY - 0.3, a.dropY);
  set(DYN.bucket, a.bucket - 0.3, a.bucket);
  set(DYN.door, a.door > 0 ? -5 : 0, a.door > 0 ? -5 : 3);
  DYN.bins.forEach((bx, i) => set(bx, 0, binTop(w, i, t)));
  set(DYN.cage, a.cage > 0 ? -5 : 0, a.cage > 0 ? -5 : 2.4);
}

/** The drop tower's seat-ring height at a moment of its cycle (seconds). */
export function dropHeight(sec: number): number {
  const lo = 0.3, hi = DROP.top;
  if (sec < 6) return lo;
  if (sec < 14) { const k = (sec - 6) / 8; return lo + (hi - lo) * (k * k * (3 - 2 * k)); }
  if (sec < 17) return hi;
  if (sec < 17.9) { const k = (sec - 17) / 0.9; return hi - (hi - lo - 0.6) * k * k; } // the drop
  if (sec < 19) { const k = (sec - 17.9) / 1.1; return lo + 0.6 * (1 - k) * (1 - k); } // brakes
  return lo;
}
export const DROP_CYCLE = 20;

// ---------- per tick ----------
export function stepAttractions(w: World, raccoons: R[], tick: number, t: Tunables, remote: boolean) {
  const a = w.att, tps = t.ticksPerSecond;
  if (!remote && a.restock > 0 && --a.restock === 0) { a.stock = t.snack_stock; w.note = { text: "The delivery's here: the snack stand is open again.", until: tick + Math.round(3 * tps) }; }
  if (!remote) stepOwl(w);
  stepZoo(w, raccoons, { tick, t, w }, remote);
  stepFest(w, raccoons, { tick, t, w }, remote);
  // Ferris wheel: turns slowly; the brake stops it with the next car exactly at the top.
  const spin = (TAU / t.ferris_turn_time) / tps;
  if (a.brake > 0) {
    if (a.ferrisStop < 0) { const tc = topCar(w); let stop = w.att.ferris + angDiff(Math.PI, carAngle(w, tc.car)); if (stop < a.ferris) stop += TAU / FERRIS.cars; a.ferrisStop = stop; }
    a.ferris = Math.min(a.ferrisStop, a.ferris + Math.max(spin * 0.08, Math.min(spin, (a.ferrisStop - a.ferris) * 0.04)));
    a.brake--;
  } else { a.ferrisStop = -1; if (a.ridePower.ferris) a.ferris += spin; } // with its power cut it stops where it is
  if (a.ferris > TAU * 64) { a.ferris -= TAU * 64; if (a.ferrisStop >= 0) a.ferrisStop -= TAU * 64; }
  // Drop tower.
  if (a.ridePower.drop) a.drop = (a.drop + 1) % (DROP_CYCLE * tps);
  const prevY = a.dropY;
  a.dropY = dropHeight(a.drop / tps);
  // Doors and timers.
  if (a.door > 0) a.door--;
  if (a.cage > 0) a.cage--;
  if (a.cams > 0) a.cams--;
  a.camCool = a.camCool.map((c) => Math.max(0, c - 1));
  if (a.crank > 0) a.crank--;
  const bucketTop = 3.8, bucketStep = (bucketTop - 0.3) / (3 * tps);
  a.bucket = a.crank > 0 ? Math.min(bucketTop, a.bucket + bucketStep) : Math.max(0.3, a.bucket - bucketStep);
  if (a.ridePower.bumper) stepBumpers(w, raccoons, tick, t, remote);
  stepMoles(w, raccoons, tick, t);
  stepRats(w, raccoons, tick, t, remote);
  if (remote) return;
  // The jackpot lever: a few clunks, then the money bag drops off the tower's top arm.
  if (a.dropLever > 0 && --a.dropLever === 0) {
    if (a.jackpotBack < 0) {
      dropFood(w, "moneybag", JACKPOT.x, JACKPOT.y, JACKPOT.z, 0, 0, 0, true);
      a.jackpotBack = tick + Math.round(30 * tps);
      w.ev.jackpots++;
    }
  }
  if (a.jackpotBack >= 0 && tick >= a.jackpotBack && !w.items.some((it) => it.kind === "moneybag")) a.jackpotBack = -1;

  for (const r of raccoons) {
    if (r.caught) continue;
    // Pocket change: riding the Ferris wheel over the top, or the drop tower all the way down.
    const fresh = tick - a.change[r.id] > t.ride_change_cooldown * tps;
    if (r.ride && fresh && Math.abs(angDiff(carAngle(w, r.ride.car), Math.PI)) < 0.03) { a.change[r.id] = tick; coinsFound(w, r, t.ride_change_coins, "Pocket change down the seat!", tick, t); }
    if (fresh && prevY > a.dropY + 0.2 && a.dropY < 1 && onTop(r, prevY) && overlapsXZ(r.x, r.z, 0.17, DYN.drop)) { a.change[r.id] = tick; coinsFound(w, r, t.ride_change_coins, "WHEEE! Coins rained out of someone's pockets!", tick, t); }
    // High striker: land hard enough on the pad and the puck rings the bell.
    if (r.landTick === tick && near(r, STRIKER, 0.6) && r.landV < -t.striker_speed) {
      a.bell = tick; w.ev.bells++;
      if (w.pranks.striker < 0) goal(w, "striker", tick, t.striker_coins, r.id);
      else if (fresh) { a.change[r.id] = tick; coinsFound(w, r, 1, "DING!", tick, t); }
    }
    // The condiment table: a hard landing on the pump bottles squirts ketchup.
    if (r.landTick === tick && onTop(r, CONDIMENTS.h) && Math.abs(r.x - CONDIMENTS.x) < CONDIMENTS.w / 2 + 0.18 && Math.abs(r.z - CONDIMENTS.z) < CONDIMENTS.d / 2 + 0.18) stompBottles(w, r, tick, t);
    // Seesaw: a hard landing on the west end flings whoever sits on the east end up onto the backlot wall.
    if (r.landTick === tick && r.landV < -t.seesaw_stomp_speed && Math.abs(r.z - SEE.z) < 0.5 && Math.abs(r.x - SEE.ax) < 0.7 && onTop(r, 0.3)) {
      for (const p of raccoons) {
        if (p === r || p.caught || !p.grounded || !onTop(p, 0.3) || Math.abs(p.z - SEE.z) > 0.5 || Math.abs(p.x - SEE.bx) > 0.7) continue;
        launchOntoWall(p, t);
        a.seesaw = tick; w.ev.launches++;
      }
    }
    if (r.launched && r.grounded && r.y > 3.4 && backlotWall.some((bx) => overlapsXZ(r.x, r.z, 0.17, bx))) goal(w, "seesaw", tick, t.seesaw_coins, r.id);
    if (r.grounded) r.launched = false;
    // The office cage stays open while someone stands on the button (and a moment after).
    if (r.grounded && r.y < 0.15 && near(r, BUTTON, 0.45)) a.cage = Math.round(t.cage_hold_time * tps);
    // Staff door: waved through as Mr. Pembrook (the gentleman disguise); from inside, a push bar.
    const [dx, dz] = BACKLOT.door;
    if (near(r, { x: dx, z: dz }, 1.6) && inPoly(r.x, r.z, BACKLOT.poly)) a.door = Math.round(1.5 * tps);
    // Eyes on the cameras: sneak past a camera that's been switched off.
    if (a.cams > 0 && w.pranks.cameras < 0 && CAMERAS.some((c) => inCone(c, r, t))) goal(w, "cameras", tick, t.cameras_coins, r.id);
  }
  // The gentleman at the staff door.
  const st = w.stack;
  if (st?.coat && gentleman(w, raccoons)) {
    const b = raccoons[st.bottom];
    if (dist(b.x, b.z, BACKLOT.door[0], BACKLOT.door[1]) < 2.4) {
      if (a.door === 0) { say(w, "staff", "Evening, Mr. Pembrook! Go right in.", tick, 2.5, t); w.ev.doorOpens++; }
      a.door = Math.round(2 * tps);
    }
  }
  for (const g of w.guards) if (dist(g.x, g.z, BACKLOT.door[0], BACKLOT.door[1]) < 1.9) a.door = Math.max(a.door, Math.round(1.5 * tps));
  // Officer Dale's keyring in a pocket: the staff door opens, and the manholes unlock (all of them, the first time).
  for (const r of raccoons) if (has(r, "keys") && !r.caught && !stackRole(w, r.id) && dist(r.x, r.z, BACKLOT.door[0], BACKLOT.door[1]) < 1.8) { if (a.door === 0) noteSay(w, "Dale's key fits the staff door.", tick, t, 2); a.door = Math.round(2 * tps); }
  if (!a.sewerOpen) for (const r of raccoons) if (has(r, "keys") && !r.caught && !r.sewer) manholeUnlock(w, r, t, tick);
  // Cameras: anyone they see who isn't a "person" brings the nearest officer running.
  if (a.cams === 0 && a.lights) CAMERAS.forEach((c, i) => {
    if (a.camCool[i] > 0) return;
    const r = raccoons.find((q) => !q.caught && !disguised(w, q.id) && inCone(c, q, t) && !hiddenFrom(w, q, c.x, c.z, t));
    if (!r) return;
    a.camCool[i] = Math.round(8 * tps);
    w.ev.alarms++;
    const who = alertGuardAnywhere(w, r.x, r.z);
    noteSay(w, `📹 A camera saw you! ${who} is on the way.`, tick, t);
  });
}

/** Seen by a security camera (range, angle and walls). */
function inCone(c: (typeof CAMERAS)[number], r: R, t: Tunables): boolean {
  if (r.sewer || r.ride || r.y > 2.5) return false;
  const d = dist(c.x, c.z, r.x, r.z);
  if (d > t.camera_range || d < 0.3) return false;
  if (Math.abs(angDiff(fatan2(r.x - c.x, r.z - c.z), c.facing)) > (t.camera_angle * Math.PI) / 360) return false;
  return lineOfSight(c.x, c.z, r.x, r.z, r.y + 0.35, c.y);
}

/** Fling a raccoon off the seesaw so it comes down on top of the backlot's west wall. */
function launchOntoWall(p: R, t: Tunables) {
  const tps = t.ticksPerSecond;
  // The nearest point on the wall, and the flight time to come back down to its top.
  let best = { x: p.x + 1.5, z: p.z, d: 9 };
  for (const bx of backlotWall) {
    const [ax, az, ex, ez] = bx.seg!, vx = ex - ax, vz = ez - az, k = clamp(((p.x - ax) * vx + (p.z - az) * vz) / (vx * vx + vz * vz), 0, 1);
    const qx = ax + vx * k, qz = az + vz * k, d = dist(p.x, p.z, qx, qz);
    if (d < best.d) best = { x: qx, z: qz, d };
  }
  const vy = t.seesaw_launch_speed, rise = vy / t.gravity, apex = (vy * vy) / (2 * t.gravity), drop = Math.max(0.05, p.y + apex - (BACKLOT.wall_h + 0.02));
  const T = rise + fsqrt((2 * drop) / (t.gravity * t.fall_gravity_multiplier)) + 1 / tps;
  p.vx = (best.x - p.x) / T / tps; p.vz = (best.z - p.z) / T / tps; p.vy = vy;
  p.grounded = false; p.launched = true; p.airTicks = 1e6;
}

function stepBumpers(w: World, raccoons: R[], tick: number, t: Tunables, remote: boolean) {
  const a = w.att, tps = t.ticksPerSecond, sp = t.bumper_speed / tps, rad = 0.65;
  const x0 = BUMPER.x - BUMPER.w / 2 + rad + 0.15, x1 = BUMPER.x + BUMPER.w / 2 - rad - 0.15, z0 = BUMPER.z - BUMPER.d / 2 + rad + 0.15, z1 = BUMPER.z + BUMPER.d / 2 - rad - 0.15;
  a.bumper.forEach((c, i) => {
    if (!remote && (tick + i * 37) % Math.round(1.7 * tps) === 0) { const ang = fatan2(c.vx, c.vz) + (rand(w) - 0.5) * 2.2; c.vx = fsin(ang); c.vz = fcos(ang); }
    c.x += c.vx * sp; c.z += c.vz * sp;
    if (c.x < x0 || c.x > x1) { c.vx = -c.vx; c.x = clamp(c.x, x0, x1); }
    if (c.z < z0 || c.z > z1) { c.vz = -c.vz; c.z = clamp(c.z, z0, z1); }
    for (let j = i + 1; j < a.bumper.length; j++) {
      const o = a.bumper[j], dx = o.x - c.x, dz = o.z - c.z, d = fsqrt(dx * dx + dz * dz);
      if (d < rad * 2 && d > 1e-6) { const nx = dx / d, nz = dz / d, push = (rad * 2 - d) / 2; c.x -= nx * push; c.z -= nz * push; o.x += nx * push; o.z += nz * push; const t1 = c.vx; c.vx = o.vx; o.vx = t1; const t2 = c.vz; c.vz = o.vz; o.vz = t2; if (!remote) w.ev.bumps++; }
    }
    if (remote) return;
    // A raccoon on the floor gets bumped clean off its feet.
    for (const r of raccoons) {
      if (r.caught || r.sewer || r.ride || r.y > 0.4 || r.stun > 0) continue;
      const dx = r.x - c.x, dz = r.z - c.z, d = fsqrt(dx * dx + dz * dz);
      if (d > rad + t.raccoon_radius) continue;
      const nx = d > 1e-6 ? dx / d : c.vx, nz = d > 1e-6 ? dz / d : c.vz;
      r.vx = (nx * 3.5) / tps; r.vz = (nz * 3.5) / tps; r.vy = 4.5; r.grounded = false; r.launched = true; r.airTicks = 1e6;
      r.stun = Math.round(0.6 * tps);
      w.ev.bonks++;
    }
  });
  if (remote) return;
  // Change on the floor: dropped by riders, picked up by brave raccoons.
  if (--a.bumperCoin <= 0) {
    a.bumperCoin = Math.round(t.bumper_coin_time * tps);
    if (w.items.filter((it) => it.kind === "coin" && Math.abs(it.x - BUMPER.x) < BUMPER.w / 2 + 1 && Math.abs(it.z - BUMPER.z) < BUMPER.d / 2 + 1).length < 3) // (on this floor: not the fountain's or the piñata's)
      dropFood(w, "coin", BUMPER.x + (rand(w) - 0.5) * (BUMPER.w - 2), 0, BUMPER.z + (rand(w) - 0.5) * (BUMPER.d - 1.6), 0, 0, 0, false);
  }
}

function stepMoles(w: World, raccoons: R[], tick: number, t: Tunables) {
  const m = w.att.moles, tps = t.ticksPerSecond;
  const onTable = raccoons.find((r) => !r.caught && onTop(r, 0.8) && Math.abs(r.x - MOLES.x) < 1.2 && Math.abs(r.z - MOLES.z) < 0.7);
  if (m.game < 0) { if (onTable) { m.game = tick; m.hits = 0; m.hole = -1; m.until = tick + tps; } return; }
  if (tick - m.game > t.mole_game_time * tps) {
    if (m.hits < t.mole_hits) noteSay(w, `Whack-a-mole: ${m.hits} of ${t.mole_hits}. Hop on the table to try again.`, tick, t);
    m.game = -1; m.hole = -1;
    return;
  }
  if (tick >= m.until) {
    if (m.hole >= 0) { m.hole = -1; m.until = tick + Math.round(0.35 * tps); }
    else { let h = Math.floor(rand(w) * 6); if (h === m.hole) h = (h + 1) % 6; m.hole = h; m.until = tick + Math.round(t.mole_up_time * tps); }
  }
  for (const r of raccoons) {
    if (m.hole < 0 || r.landTick !== tick || r.landV > -2.5) continue;
    if (dist(r.x, r.z, MOLE_HOLES[m.hole].x, MOLE_HOLES[m.hole].z) > 0.45) continue;
    m.hits++; m.hole = -1; m.until = tick + Math.round(0.4 * tps); w.ev.whacks++;
    if (m.hits >= t.mole_hits) {
      m.game = -1;
      if (w.pranks.moles < 0) goal(w, "moles", tick, t.moles_coins, r.id); else coinsFound(w, r, 1, "Whacked them all again!", tick, t);
    }
  }
}

/** Grab, for everything new: manholes, rides, games and the backlot. Returns true if it did something. */
export function attractionGrab(w: World, r: R, tick: number, t: Tunables, raccoons: R[]): boolean {
  const a = w.att, tps = t.ticksPerSecond, role = stackRole(w, r.id);
  // Climb out of the sewer at the manhole you're under.
  if (r.sewer) {
    if (r.sewer.to >= 0) return true; // still on the way
    const m = MANHOLES[r.sewer.at];
    r.sewer = null; r.x = m.x; r.z = m.z; r.y = 0; r.vx = r.vz = 0; r.vy = 3; r.grounded = false; w.ev.manholes++;
    return true;
  }
  // The balloon purse, from a car stopped at the top of the Ferris wheel.
  if (r.ride) {
    const c = carPos(w, r.ride.car);
    if (!a.purse && a.ferrisStop >= 0 && Math.abs(a.ferris - a.ferrisStop) < 0.01 && dist(c.x, c.z, PURSE.x, PURSE.z) < 1.4 && Math.abs(c.y - PURSE.y) < 1.4) {
      a.purse = true; goal(w, "brake", tick, t.brake_coins, r.id); return true;
    }
    noteSay(w, "Nothing to grab from here.", tick, t, 1.5);
    return true;
  }
  if (preciousInReach(w, r, t) || pocketInReach(w, r, t)) return false; // the coat (hat, keys...) lying here comes first
  // The breaker: too high for one raccoon; the top of a stack (or anyone up high enough) reaches the handle.
  if (dist(r.x, r.z, BREAKER.x, BREAKER.z) < 0.95 && r.y + 0.6 + (role === "top" ? t.stack_reach_bonus : 0) >= BREAKER.y) { flipLights(w, tick, t, r.id); return true; }
  // The wires' junction box on the alley pole: same reach as the breaker.
  if (dist(r.x, r.z, JUNCTION.x, JUNCTION.z) < 0.95 && r.y + 0.6 + (role === "top" ? t.stack_reach_bonus : 0) >= JUNCTION.y) { flipWires(w, tick, t); return true; }
  // The balloon cart's knot: the top of a stack again, or a jump off the cart.
  if (untie(w, r, tick, t)) return true;
  // A ride's power box.
  if (!role && r.y < 1.2) { const k = rideBoxAt(r.x, r.z); if (k) { flipRide(w, k, tick, t, r.id); return true; } }
  if (festGrab(w, r, tick, t)) return true; // (the piñata wants the top of a stack)
  if (role) return false;
  if (zooGrab(w, r, tick, t)) return true;
  if (owlSnatch(w, r, tick, t)) return true;
  if (tillGrab(w, r, tick, t)) return true;
  // Duck pond: pick the golden duck as it floats by.
  if (dist(r.x, r.z, DUCKS.x, DUCKS.z) < DUCKS.r + 0.8 && r.y < 1) {
    const ducks = duckSpots(tick, t);
    let best = -1, bd = 1.0;
    ducks.forEach((d, i) => { const dd = dist(d.x, d.z, r.x, r.z); if (dd < bd) { bd = dd; best = i; } });
    if (best !== 0 && r.holding === "duck") { r.holding = null; w.ev.squeaks++; return true; } // back in the water with it
    if (best < 0 || a.away.includes(best)) { // (nothing there, or only the gap where one was)
      noteSay(w, "Wait for a duck to float by, then grab it.", tick, t, 2); return true; }
    w.ev.squeaks++;
    if (best !== 0) { noteSay(w, takeDuck(w, r, best) ? "Squeak! Not the golden one. It'd fit nicely down a drain, though…" : "Squeak! Not the golden one.", tick, t, 2.4); return true; }
    if (w.pranks.duck < 0) goal(w, "duck", tick, t.duck_coins, r.id);
    else if (tick - a.duckWin > 20 * tps) coinsFound(w, r, 1, "The golden duck again!", tick, t);
    a.duckWin = tick;
    return true;
  }
  // The fountain's drain: just the size of a duck.
  if (plugFountain(w, r, tick, t)) return true;
  // Soap: off a janitor's cart, and into the fountain's overflow.
  { const c = soapInReach(w, r, t); if (c && takeSoap(w, r, tick, t)) { soapGone(c, r, tick, t); return true; } }
  if (canLather(w, r, t) && lather(w, r.x, r.y, r.z, tick, t)) { r.holding = null; return true; }
  // The snack stand's stock crate: one snack per grab; the last one and it's SOLD OUT.
  if (!r.holding && r.y < 1.2 && dist(r.x, r.z, STOCK.x, STOCK.z) < 1.0 && !(a.stock === 0 && looseInReach(w, r, t))) { // (sold out: something else to take here comes first)
    if (a.stock < 0) a.stock = t.snack_stock;
    if (a.stock === 0) { noteSay(w, "Empty. The snack stand is SOLD OUT until the delivery comes.", tick, t, 2.5); return true; }
    a.stock--; r.holding = (["corndog", "icecream", "popcorn"] as const)[a.stock % 3]; w.ev.snags++;
    if (a.stock === 0) { a.restock = Math.round(t.snack_restock_time * tps); if (w.moods) w.moods.by = r.id; w.note = { text: "That was the last one: the snack stand is SOLD OUT!", until: tick + Math.round(3 * tps) }; }
    return true;
  }
  // The popcorn cart: weight on the lid at one end, the dial at the other.
  if (workCart(w, r, tick, t)) return true;
  // The food-court bins: one tug and the lot goes over.
  if (tipBins(w, r, tick, t)) return true;
  // Ring toss: take a ring from the peg (paws must be free).
  if (!r.holding && dist(r.x, r.z, RING_PEG.x, RING_PEG.z) < 1.0 && r.y < 1.2) { r.holding = "ring"; w.ev.snags++; return true; }
  // The backlot: monitors, levers, the crank, the cash box and the coin jar.
  if (!a.lights && r.y < 1 && dist(r.x, r.z, DESK.x, DESK.z) < 1.3) { noteSay(w, "The monitors are dead: the park lights breaker is off.", tick, t, 2.5); return true; }
  if (r.y < 1 && ((!a.ridePower.ferris && dist(r.x, r.z, LEVERS.brake.x, LEVERS.brake.z) < 0.6) || (!a.ridePower.drop && dist(r.x, r.z, LEVERS.drop.x, LEVERS.drop.z) < 0.6))) { noteSay(w, "Nothing happens: that ride's power is off.", tick, t, 2.5); return true; }
  if (dist(r.x, r.z, DESK.x, DESK.z) < 1.3 && r.y < 1) {
    a.cams = Math.round(t.camera_off_time * tps); w.ev.monitors++;
    const where = w.guards.map((g, i) => `${i ? "Dale" : "Barb"}: ${nearPlace(g.x, g.z)}`).join(" · ");
    noteSay(w, `📺 Cameras off for ${t.camera_off_time} s. ${where}`, tick, t, 4);
    return true;
  }
  if (dist(r.x, r.z, LEVERS.brake.x, LEVERS.brake.z) < 0.6 && r.y < 1) { a.brake = Math.round(t.lever_hold_time * tps); w.ev.levers++; noteSay(w, "CLUNK. The Ferris wheel is braking: the next car up stops at the top.", tick, t); return true; }
  if (dist(r.x, r.z, LEVERS.drop.x, LEVERS.drop.z) < 0.6 && r.y < 1) {
    w.ev.levers++;
    if (a.jackpotBack >= 0) noteSay(w, "The jackpot bag isn't back up yet.", tick, t, 2);
    else if (a.dropLever === 0) { a.dropLever = Math.round(t.jackpot_delay * tps); noteSay(w, `Clunk… clunk… the jackpot drops in ${t.jackpot_delay} seconds!`, tick, t); }
    return true;
  }
  if (dist(r.x, r.z, CRANK.x, CRANK.z) < 0.8 && r.y < 1) { a.crank = Math.round(t.lever_hold_time * tps); w.ev.levers++; noteSay(w, "Cranking! The bucket goes up.", tick, t, 2); return true; }
  if (!a.cash && dist(r.x, r.z, CASH.x, CASH.z) < 0.9 && r.y < 1) { a.cash = true; goal(w, "door", tick, t.cash_coins, r.id); return true; }
  if (atLatch(w, r, t)) { a.cage = Math.round(t.office_latch_time * tps); w.ev.levers++; noteSay(w, "Click. The cage only locks people OUT. Off you go!", tick, t, 2.5); return true; }
  if (!a.jar && dist(r.x, r.z, JAR.x, JAR.z) < 0.9 && Math.abs(r.y - JAR.y) < 0.3) { a.jar = true; goal(w, "bucket", tick, t.jar_coins, r.id); return true; }
  void raccoons;
  return false;
}

/** Dale's keys at any manhole: that's all of them open. */
function manholeUnlock(w: World, r: R, t: Tunables, tick: number) {
  if (r.grounded && r.y <= 0.15 && !stackRole(w, r.id) && MANHOLES.some((m) => dist(m.x, m.z, r.x, r.z) < t.manhole_reach)) unlockSewer(w, r, t, tick);
}
function unlockSewer(w: World, r: R, t: Tunables, tick: number) {
  w.att.sewerOpen = true; w.ev.unlocks++; pay(w, "sewer", tick, t.sewer_coins, r.id);
  if (w.pranks.sewer !== tick) w.note = { text: "Dale's key fits! Every manhole in the park opens now.", until: tick + Math.round(3 * t.ticksPerSecond) };
}
/** Down a manhole (not with the coat: it won't fit). Tried last, so food and guests nearby come first. */
export function manholeGrab(w: World, r: R, t: Tunables, tick = 0): boolean {
  if (r.holding === "coat" || !r.grounded || r.y > 0.15 || stackRole(w, r.id)) return false;
  const k = MANHOLES.findIndex((m) => dist(m.x, m.z, r.x, r.z) < t.manhole_reach);
  if (k < 0) return false;
  if (!w.att.sewerOpen) {
    if (has(r, "keys")) { unlockSewer(w, r, t, tick); return true; }
    if (r.holding) return false; // (so Grab still drops what you hold)
    w.note = { text: "Locked tight. One of the officers must have a key…", until: tick + Math.round(2.5 * t.ticksPerSecond) };
    return true;
  }
  r.sewer = { at: k, to: -1, k: 0 }; r.x = MANHOLES[k].x; r.z = MANHOLES[k].z; r.vx = r.vz = r.vy = 0; w.ev.manholes++;
  return true;
}

const rideBoxAt = (x: number, z: number): RideId | null => { for (const k of Object.keys(RIDE_BOXES) as RideId[]) if (dist(x, z, RIDE_BOXES[k].x, RIDE_BOXES[k].z) < 0.9) return k; return null; };
/** No food to be had: the snack stand is sold out, or the food court is roped off (rats). */
export const foodShut = (w: World) => w.att.stock === 0 || w.att.closed > 0;
/** True when it's dark: night, and the park lights are off. */
export function isDark(w: World, hour: number, t: Tunables) { return !w.att.lights && (hour >= t.dark_from || hour < t.dark_until); }

/** The park lights breaker (backlot). Off: lamps, cameras, the cotton-candy machine and the popcorn cart go dead, and at night the park is
 *  dark (officers can't see far). Every officer not busy goes to check the breaker. */
export function flipLights(w: World, tick: number, t: Tunables, by: number) {
  const a = w.att;
  a.lights = !a.lights; w.ev.breakers++;
  if (a.lights) { w.note = { text: "The park lights are back on (and the cameras).", until: tick + Math.round(3 * t.ticksPerSecond) }; return; }
  for (const g of w.guards) if (g.mode !== "chase" && g.mode !== "bag" && g.mode !== "slip") { g.snackId = -1; g.timer = 0; g.mode = "investigate"; g.tx = BREAKER.x + BREAKER.nx * (2 + g.id); g.tz = BREAKER.z + 1.2 * (g.id ? 1 : -1); g.path = []; g.navTick = 0; }
  pay(w, "blackout", tick, t.blackout_coins, by);
  w.note = { text: "LIGHTS OUT! The lamps and cameras die, and the officers go to check the breaker. After dark, they won't see far.", until: tick + Math.round(4 * t.ticksPerSecond) };
}

/** A ride's own power box. The Ferris wheel strands its riders: both officers run to help. */
export function flipRide(w: World, k: RideId, tick: number, t: Tunables, by: number) {
  const a = w.att;
  a.ridePower[k] = !a.ridePower[k]; w.ev.breakers++;
  const name = RIDE_BOXES[k].name;
  if (a.ridePower[k]) { w.note = { text: `The ${name} ${k === "bumper" ? "are" : "is"} running again.`, until: tick + Math.round(2.5 * t.ticksPerSecond) }; return; }
  if (k === "ferris") { a.brake = 0; for (const g of w.guards) if (g.mode !== "chase" && g.mode !== "bag" && g.mode !== "slip") { g.snackId = -1; g.timer = 0; g.mode = "investigate"; g.tx = FERRIS.x + (g.id ? 2 : -2); g.tz = FERRIS.z + 3.5; g.path = []; g.navTick = 0; } pay(w, "stuck", tick, t.stuck_coins, by); }
  if (k === "drop") a.dropLever = 0;
  w.note = { text: k === "ferris" ? "The Ferris wheel grinds to a stop, riders stuck up top! Both officers run over." : `The ${name} ${k === "bumper" ? "stop" : "stops"} dead.`, until: tick + Math.round(3.5 * t.ticksPerSecond) };
}

/** The wires' zapper (junction box on the alley pole): disarmed, the wires are a highway in the sky. Nothing else turns off. */
export function flipWires(w: World, tick: number, t: Tunables) {
  w.att.wiresLive = !w.att.wiresLive; w.ev.breakers++;
  w.note = { text: w.att.wiresLive ? "The wires hum again: they'll zap anyone walking them." : "Click. The anti-raccoon zapper is off: the wires are safe to walk.", until: tick + Math.round(3 * t.ticksPerSecond) };
}

/** Officer Dale slipped: his keyring flies off (once). */
export function dropKeys(w: World, g: { id: number; x: number; z: number; facing: number }, tick: number, t: Tunables) {
  if (g.id !== 1 || w.att.keysDropped) return;
  w.att.keysDropped = true;
  dropFood(w, "keys", g.x, 1.0, g.z, -fsin(g.facing) * 2, 3, -fcos(g.facing) * 2, true);
  w.note = { text: "Officer Dale's keyring went flying!", until: tick + Math.round(3 * t.ticksPerSecond) };
}

/** Food lying by the bins. */
const pileOf = (w: World) => w.items.filter((it) => !it.flying && (it.kind === "corndog" || it.kind === "icecream" || it.kind === "popcorn") && dist(it.x, it.z, BINS.x, BINS.z) < BINS.r);
export const inFoodCourt = (x: number, z: number) => dist(x, z, FOOD_COURT.x, FOOD_COURT.z) < FOOD_COURT.r;

/** The rat chain: food piled by the bins draws rats up out of an open sewer; they panic the guests (who drop more food: more
 *  rats), the officers rope off the food court and the snack stand is left unattended. */
function stepRats(w: World, raccoons: R[], tick: number, t: Tunables, remote: boolean) {
  const a = w.att, tps = t.ticksPerSecond, pile = pileOf(w), sp = t.rat_speed / tps;
  // Rats scurry: to the food, or home to their manhole once the food court reopens.
  a.rats.forEach((rt, i) => {
    const jx = fsin(tick * 0.31 + i * 1.7) * 0.5, jz = fcos(tick * 0.27 + i * 2.3) * 0.5; // never quite still
    const tx = rt.tx + jx, tz = rt.tz + jz, d = dist(rt.x, rt.z, tx, tz);
    if (d > sp) { rt.x += ((tx - rt.x) / d) * sp; rt.z += ((tz - rt.z) / d) * sp; }
  });
  if (remote) return;
  if (a.closed > 0) {
    a.closed--;
    // They eat a snack from the pile every few seconds; each one keeps the food court shut a little longer.
    if (pile.length && tick % Math.round(3 * tps) === 0 && a.rats.length) { w.items.splice(w.items.indexOf(pile[0]), 1); a.closed = Math.max(a.closed, Math.round(t.closed_time * 0.5 * tps)); }
    // New food reaching the pile: more rats come up.
    if (pile.length > a.rats.length / 2 && a.rats.length < 14 && a.ratFrom >= 0) { const m = MANHOLES[a.ratFrom]; for (let k = 0; k < 2; k++) a.rats.push({ x: m.x, z: m.z, tx: BINS.x + (rand(w) - 0.5) * 2, tz: BINS.z + (rand(w) - 0.5) * 2 }); w.ev.ratsMore++; }
    if (a.closed === 0) {
      // Reopened: the rats go home (if it was rats: a bear closes it too).
      if (a.ratFrom >= 0) { const m = MANHOLES[a.ratFrom]; for (const rt of a.rats) { rt.tx = m.x; rt.tz = m.z; } }
      w.note = { text: "The food court is open again.", until: tick + Math.round(2.5 * tps) };
    }
    return;
  }
  if (a.rats.length && a.ratFrom >= 0) { // on their way home
    const m = MANHOLES[a.ratFrom];
    a.rats = a.rats.filter((rt) => dist(rt.x, rt.z, m.x, m.z) > 0.4);
    if (!a.rats.length) a.ratFrom = -1;
    return;
  }
  if (pile.length + litterFood(w, t) < t.rat_food_count) { a.sniffed = false; return; } // (tipped bins count as a couple of snacks, but not as the whole pile)
  if (!a.sewerOpen) { if (!a.sniffed && w.note.until <= tick && (a.sniffed = true)) w.note = { text: "Something under the drains is sniffing at that food… but the manholes are locked.", until: tick + Math.round(3 * tps) }; return; }
  // Here they come: out of the nearest manhole, straight for the food. Guests nearby panic.
  let k = 0; MANHOLES.forEach((m, i) => { if (dist(m.x, m.z, BINS.x, BINS.z) < dist(MANHOLES[k].x, MANHOLES[k].z, BINS.x, BINS.z)) k = i; });
  a.ratFrom = k;
  const n = 4 + pile.length * 2;
  for (let i = 0; i < n; i++) a.rats.push({ x: MANHOLES[k].x + (rand(w) - 0.5), z: MANHOLES[k].z + (rand(w) - 0.5), tx: BINS.x + (rand(w) - 0.5) * 2.4, tz: BINS.z + (rand(w) - 0.5) * 2.4 });
  a.closed = Math.round(t.closed_time * tps); a.till = false;
  if (w.moods) w.moods.by = w.payBy; // (rats in the food court shut the food too: credit for any brawl)
  ratPanic(w, tick, t);
  pay(w, "rats", tick, 0, w.payBy >= 0 ? w.payBy : 0);
  w.ev.ratPanics++;
  w.note = { text: "RATS! Guests flee screaming and the officers rope off the food court. The snack stand is unattended…", until: tick + Math.round(4.5 * tps) };
  void raccoons;
}

/** Everyone near the food court screams and runs (their food flies: more for the rats). An officer comes to rope it off. */
function ratPanic(w: World, tick: number, t: Tunables) {
  for (const gu of w.guests) if (dist(gu.x, gu.z, BINS.x, BINS.z) < t.rat_panic_radius) startleAt(w, gu, BINS.x, BINS.z, t);
  alertGuardAnywhere(w, FOOD_COURT.x, FOOD_COURT.z + FOOD_COURT.r + 1);
  void tick;
}

/** Raid the till (once a closure), or help yourself to a snack, while the snack stand is abandoned. */
function tillGrab(w: World, r: R, tick: number, t: Tunables): boolean {
  const a = w.att;
  if (a.closed === 0 || dist(r.x, r.z, TILL.x, TILL.z) > 1.3 || r.y > 1.3) return false;
  if (!a.till) { a.till = true; pay(w, "rats", tick, 0, r.id); coinsFound(w, r, t.till_coins, "The till! Nobody's minding the snack stand.", tick, t); return true; }
  if (r.holding) return false;
  r.holding = (["corndog", "icecream", "popcorn"] as const)[Math.floor(rand(w) * 3)]; w.ev.snags++;
  return true;
}

/** A thrown ring dropping past a bottle neck rings it: it settles there. */
export function ringCatch(w: World, it: { x: number; y: number; z: number; vx: number; vy: number; vz: number; flying: boolean; age: number; by?: number }, tick: number, t: Tunables): boolean {
  if (it.vy > 0 || it.y > 1.45 || it.y < 0.95) return false;
  const b = BOTTLES.find((q) => dist(q.x, q.z, it.x, it.z) < 0.24);
  if (!b) return false;
  it.x = b.x; it.z = b.z; it.y = 1.0; it.vx = it.vy = it.vz = 0; it.flying = false; it.age = 0;
  w.ev.ringers++;
  if (w.pranks.rings < 0) goal(w, "rings", tick, t.rings_coins, it.by ?? 0); else coinsFound(w, { id: it.by ?? 0 } as R, 1, "Ringer!", tick, t);
  return true;
}

/** Where the rubber ducks are (render and the grab). Duck 0 is the golden one. */
export function duckSpots(tick: number, t: Tunables) {
  const base = (tick / t.ticksPerSecond) * 0.55;
  return Array.from({ length: 7 }, (_, i) => { const a = base + (i * TAU) / 7; return { x: DUCKS.x + fsin(a) * 0.95, z: DUCKS.z + fcos(a) * 0.95 }; });
}

/** Throw what you're holding: rings aim for the nearest bottle in front; anything else flies in an arc. */
export function throwThing(w: World, r: R, tick: number, t: Tunables) {
  if (!r.holding || r.holding === "coat") return;
  const fx = fsin(r.facing), fz = fcos(r.facing), y0 = r.y + 0.5;
  let vx = fx * t.throw_speed, vz = fz * t.throw_speed, vy = t.throw_up;
  const dunkAim = r.holding !== "ring" ? festAim(r, r.facing, t) : null;
  if (dunkAim) {
    // Aim assist at the dunk tank's target: a lobbed throw that comes down on it (a little wobble).
    const d = dist(r.x, r.z, dunkAim.x, dunkAim.z), err = (rand(w) - 0.5) * 2 * t.dunk_wobble * d;
    const tx = dunkAim.x + err * fcos(r.facing), tz = dunkAim.z - err * fsin(r.facing), T = 0.35 + d * 0.08, g = t.item_gravity;
    vx = (tx - r.x) / T; vz = (tz - r.z) / T; vy = (dunkAim.y - y0 + 0.5 * g * T * T) / T;
  } else if (r.holding === "ring") {
    // Aim assist: the nearest bottle within the cone in front; the farther it is, the shakier the throw.
    let best: (typeof BOTTLES)[number] | null = null, bd = 7.5;
    for (const b of BOTTLES) { const d = dist(r.x, r.z, b.x, b.z); if (d < bd && d > 1 && Math.abs(angDiff(fatan2(b.x - r.x, b.z - r.z), r.facing)) < 0.7) { bd = d; best = b; } }
    if (best) {
      const err = (rand(w) - 0.5) * 2 * t.toss_wobble * bd, ea = rand(w) * TAU;
      const tx = best.x + fcos(ea) * err, tz = best.z + fsin(ea) * err;
      const T = 0.35 + bd * 0.09, g = t.item_gravity;
      vx = (tx - r.x) / T; vz = (tz - r.z) / T; vy = (best.y - y0 + 0.5 * g * T * T) / T;
    }
  }
  dropFood(w, r.holding, r.x + fx * 0.3, y0, r.z + fz * 0.3, vx, vy, vz, true);
  const it = w.items[w.items.length - 1];
  it.age = -12; it.by = r.id; // can't be caught by the thrower straight away
  r.holding = null;
  w.ev.throws++;
  void tick;
}

/** A thrown ring came down: on a bottle neck, it's a win. */


// ---------- the sewer ----------
/** Move a raccoon that's underground: push toward a pipe to scurry along it to the next manhole. */
export function stepSewer(r: R, t: Tunables) {
  const s = r.sewer!, tps = t.ticksPerSecond;
  if (s.to < 0) {
    if (s.k < 0) { s.k++; return; } // a moment under each manhole, so you can stop there
    const mag = fsqrt(r.dx * r.dx + r.dz * r.dz);
    if (mag < 0.4) return;
    let best = -1, bd = 0.55;
    for (const [p, q] of PIPES) {
      const o = p === s.at ? q : q === s.at ? p : -1;
      if (o < 0) continue;
      const vx = MANHOLES[o].x - MANHOLES[s.at].x, vz = MANHOLES[o].z - MANHOLES[s.at].z, l = fsqrt(vx * vx + vz * vz);
      const c = (vx * r.dx + vz * r.dz) / (l * mag);
      if (c > bd) { bd = c; best = o; }
    }
    if (best >= 0) { s.to = best; s.k = 0; }
    return;
  }
  const A = MANHOLES[s.at], B = MANHOLES[s.to], len = dist(A.x, A.z, B.x, B.z);
  s.k = Math.min(1, s.k + t.sewer_speed / tps / len);
  r.x = A.x + (B.x - A.x) * s.k; r.z = A.z + (B.z - A.z) * s.k; r.y = 0;
  r.facing = fatan2(B.x - A.x, B.z - A.z);
  if (s.k >= 1) { s.at = s.to; s.to = -1; s.k = -Math.round(0.35 * tps); }
}

/** The pipes that leave the manhole a raccoon is under (for the HUD arrows). */
export const pipesFrom = (at: number) => PIPES.flatMap(([p, q]) => (p === at ? [q] : q === at ? [p] : []));

// ---------- the lake ----------
const lake = boxes.find((b) => b.kind === "water")!;
/** Fell in the lake? Back to the nearest dry ground, soaked. */
export function splashOut(r: R, t: Tunables): boolean {
  if (r.y > 0.4 || !inPoly(r.x, r.z, lake.poly!) || lake.gaps!.some((g) => segDist(r.x, r.z, g[0], g[1], g[2], g[3]) < g[4])) return false;
  for (let rad = 0.5; rad < 12; rad += 0.5) for (let i = 0; i < 16; i++) {
    const ang = (i / 16) * TAU, x = r.x + fsin(ang) * rad, z = r.z + fcos(ang) * rad;
    if (!overlapsXZ(x, z, t.raccoon_radius + 0.05, lake) && insidePark(x, z) && !boxes.some((b) => b.y1 > 0.3 && b.y0 < 0.6 && overlapsXZ(x, z, t.raccoon_radius, b))) {
      r.x = x; r.z = z; r.y = 0; r.vx = r.vz = r.vy = 0; r.stun = Math.round(1 * t.ticksPerSecond);
      return true;
    }
  }
  return false;
}

/** What Grab would do here for this raccoon, if it's one of the new things (for the button's label). */
export function grabLabel(w: World, r: R, t: Tunables): string | null {
  const a = w.att;
  if (r.sewer) return r.sewer.to < 0 ? "Climb out" : null;
  if (r.ride) return !a.purse && a.ferrisStop >= 0 && Math.abs(a.ferris - a.ferrisStop) < 0.01 ? "Grab purse" : null;
  if (r.holding && pocketInReach(w, r, t)) return "Pocket it";
  if (preciousInReach(w, r, t) || pocketInReach(w, r, t)) return null; // (plain "Grab": it picks that up)
  if (dist(r.x, r.z, BREAKER.x, BREAKER.z) < 0.95 && r.y + 0.6 + (stackRole(w, r.id) === "top" ? t.stack_reach_bonus : 0) >= BREAKER.y) return a.lights ? "Lights off" : "Lights on";
  if (dist(r.x, r.z, JUNCTION.x, JUNCTION.z) < 0.95 && r.y + 0.6 + (stackRole(w, r.id) === "top" ? t.stack_reach_bonus : 0) >= JUNCTION.y) return a.wiresLive ? "Wires off" : "Wires on";
  if (canUntie(w, r, t)) return "Untie";
  if (!stackRole(w, r.id) && r.y < 1.2) { const k = rideBoxAt(r.x, r.z); if (k) return a.ridePower[k] ? "Power off" : "Power on"; }
  { const fl = festLabel(w, r, t); if (fl) return fl; }
  if (stackRole(w, r.id)) return null;
  { const zl = zooLabel(w, r, t); if (zl) return zl; }
  if (snatchable(w, r, t) >= 0) return "Snatch snack";
  if (a.closed > 0 && dist(r.x, r.z, TILL.x, TILL.z) < 1.3 && r.y < 1.3 && (!a.till || !r.holding)) return a.till ? "Free snack" : "Raid till";
  if (dist(r.x, r.z, DUCKS.x, DUCKS.z) < DUCKS.r + 0.8 && r.y < 1) return r.holding === "duck" ? "Put back" : "Pick duck";
  if (canPlug(w, r, t)) return "Plug drain";
  if (soapInReach(w, r, t)) return "Take soap";
  if (canLather(w, r, t)) return "Drop soap";
  if (toolboxInReach(w, r, t)) return "Take tools";
  if (!r.holding && r.y < 1.2 && dist(r.x, r.z, STOCK.x, STOCK.z) < 1.0 && !(a.stock === 0 && looseInReach(w, r, t))) return a.stock === 0 ? "Sold out" : "Take snack";
  { const pl = cartLabel(w, r, t); if (pl) return pl; }
  if (canTip(w, r, t)) return "Tip bins";
  if (r.holding !== "coat" && r.grounded && r.y < 0.15 && MANHOLES.some((m) => dist(m.x, m.z, r.x, r.z) < t.manhole_reach)) return !a.sewerOpen ? (has(r, "keys") ? "Unlock" : r.holding ? null : "Locked") : "Go down";
  if (!r.holding && dist(r.x, r.z, RING_PEG.x, RING_PEG.z) < 1.0 && r.y < 1.2) return "Take ring";
  if (r.y >= 1) return !a.jar && dist(r.x, r.z, JAR.x, JAR.z) < 0.9 && Math.abs(r.y - JAR.y) < 0.3 ? "Take jar" : null;
  if (dist(r.x, r.z, DESK.x, DESK.z) < 1.3) return "Cameras off";
  if (dist(r.x, r.z, LEVERS.brake.x, LEVERS.brake.z) < 0.6) return "Brake wheel";
  if (dist(r.x, r.z, LEVERS.drop.x, LEVERS.drop.z) < 0.6) return "Jackpot!";
  if (dist(r.x, r.z, CRANK.x, CRANK.z) < 0.8) return "Crank";
  if (!a.cash && dist(r.x, r.z, CASH.x, CASH.z) < 0.9) return "Take cash";
  if (atLatch(w, r, t)) return "Lift latch";
  return null;
}

// ---------- the Night Owl ----------
/** The car whose rider's snack is in reach (k), or -1. */
export function snatchable(w: World, r: R, t: Tunables): number {
  if (r.holding || r.sewer || r.ride || r.caught || !w.owl || !w.movers) return -1;
  for (let k = 0; k < OWL.cars; k++) {
    if (!w.owl.snacks[k]) continue;
    const c = owlCar(w.movers, k);
    if (dist(r.x, r.z, c.x, c.z) <= t.owl_snatch_reach && Math.abs(r.y - c.y) <= 2.2) return k;
  }
  return -1;
}
/** Grab the snack out of a passing rider's hand. */
function owlSnatch(w: World, r: R, tick: number, t: Tunables): boolean {
  const k = snatchable(w, r, t);
  if (k < 0) return false;
  r.holding = owlSnack(k); w.owl.snacks[k] = false; w.ev.snatches++;
  goal(w, "snatch", tick, t.snatch_coins, r.id);
  if (w.pranks.snatch !== tick) noteSay(w, `Snatched a ${r.holding === "corndog" ? "corn dog" : "bag of popcorn"} from a Night Owl rider!`, tick, t, 2);
  return true;
}
/** Each tick: riders buy new snacks while the train waits at the station. */
export function stepOwl(w: World) {
  if (w.movers?.[OWL_MOVER]?.wait > 0) w.owl.snacks = w.owl.snacks.map(() => true);
}
