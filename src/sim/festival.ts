// Festival Green (Park 3.0, slice 3): the new land inside the front gate, which moved south.
//   Piñata party: the top of a stack can reach the piñata hanging in the party pavilion. Whack it
//     a few times and it bursts: candy and coins everywhere, and every guest nearby dives for it.
//   Dunk Dale: at noon Officer Dale does the charity dunk tank. While he sits on the plank he sees
//     nothing (he's waving at the crowd). Throw anything at the target and SPLASH: his keyring
//     flies out of his pocket (another way to get the keys), and he's out of action until he dries.
//   Cotton-candy cloud: crank the cotton-candy machine (only with the power on) and a sticky pink
//     cloud billows out. An officer who walks into it is stuck fast for a while.
//   Fireworks: the fireworks rack goes off at 9 pm and every officer stops to look up. Or light the
//     fuse yourself whenever you like… but there's only one show's worth of rockets.
// Pure and deterministic.
import { type Pt, LAYOUT, b, boxes } from "./level";
import { registerEvent, isOn } from "./schedule";
import type { Tunables } from "./tunables";
import type { World, Carrier, Guard, Item } from "./world";
import { dist, dropFood, navTo, pay, rand, startleAt, nearestBeat } from "./world";
import { dropKeys } from "./attractions";
import { stackRole } from "./world";

type FestLayout = {
  stage: { at: Pt; w: number; d: number; h: number };
  pavilion: { at: Pt; w: number; d: number; roof: number; pinata_y: number; table: Pt };
  dunk: { tank: Pt; r: number; h: number; seat_y: number; target: Pt; target_y: number };
  cotton: { cart: Pt; crank: Pt };
  balloons: Pt;
  gift_shop: { at: Pt; w: number; d: number; h: number };
  fireworks: { rack: Pt; fuse: Pt };
  flowers: [number, number, number][];
  bunting: [Pt, Pt][];
};
const F = (LAYOUT as unknown as { festival: FestLayout }).festival;
const P = (p: Pt) => ({ x: p[0], z: p[1] });

export const FEST = {
  stage: { ...P(F.stage.at), w: F.stage.w, d: F.stage.d, h: F.stage.h },
  pavilion: { ...P(F.pavilion.at), w: F.pavilion.w, d: F.pavilion.d, roof: F.pavilion.roof },
  pinata: { ...P(F.pavilion.at), y: F.pavilion.pinata_y },
  table: P(F.pavilion.table),
  tank: { ...P(F.dunk.tank), r: F.dunk.r, h: F.dunk.h, seatY: F.dunk.seat_y },
  seat: { x: F.dunk.tank[0], z: F.dunk.tank[1] + 0.25 }, // where Dale sits (on the plank over the water)
  stand: { x: F.dunk.tank[0], z: F.dunk.tank[1] + F.dunk.r + 0.9 }, // where he walks up to before climbing on
  target: { ...P(F.dunk.target), y: F.dunk.target_y },
  cart: P(F.cotton.cart), crank: P(F.cotton.crank),
  balloons: P(F.balloons),
  shop: { ...P(F.gift_shop.at), w: F.gift_shop.w, d: F.gift_shop.d, h: F.gift_shop.h },
  rack: P(F.fireworks.rack), fuse: P(F.fireworks.fuse),
  balls: { x: F.dunk.target[0] + 1.5, z: F.dunk.target[1] + 1.1 }, // a bucket of softballs by the target
  flowers: F.flowers, bunting: F.bunting,
};

// ---------- across the street: houses and parked cars (scenery you can bump into and climb) ----------
const SZ = LAYOUT.outside.street_south.z;
export const HOUSES: { x: number; z: number; w: number; d: number; h: number; i: number }[] = [];
for (let x = -36, i = 0; x <= 40; x += 9.5, i++) { if (Math.abs(x) < 3) continue; HOUSES.push({ x, z: SZ + 6.2 + 2.5, w: 6 + (i % 3) * 0.8, d: 5, h: 3 + (i % 2) * 1.6, i }); }
export const PARKED = [-30, -21.5, -12, 9, 17.5, 29].map((x) => ({ x, z: SZ + 3.1 }));
for (const h of HOUSES) boxes.push(b(`house-${h.i}`, "house", h.x, h.z, h.w, h.d, h.h));
PARKED.forEach((c, k) => boxes.push(b(`parked-car-${k}`, "parkedcar", c.x, c.z, 3.6, 1.7, 1.3)));

// ---------- collision ----------
boxes.push(b("fest-stage", "stage", FEST.stage.x, FEST.stage.z, FEST.stage.w, FEST.stage.d, FEST.stage.h));
{
  const { x, z, w, d } = FEST.pavilion;
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) boxes.push({ ...b(`pav-post-${sx}${sz}`, "pavpost", x + (sx * w) / 2, z + (sz * d) / 2, 0.24, 0.24, FEST.pavilion.roof), round: true, noSight: true });
  boxes.push(b("party-table", "partytable", FEST.table.x, FEST.table.z, 2.2, 0.9, 0.78));
}
boxes.push({ ...b("dunk-tank", "dunktank", FEST.tank.x, FEST.tank.z, FEST.tank.r * 2, FEST.tank.r * 2, FEST.tank.h), round: true });
boxes.push(b("dunk-target", "dunktarget", FEST.target.x, FEST.target.z, 0.25, 0.25, FEST.target.y - 0.4));
boxes.push(b("cotton-cart", "cottoncart", FEST.cart.x, FEST.cart.z, 1.6, 0.9, 1.1));
boxes.push(b("balloon-cart", "ballooncart", FEST.balloons.x, FEST.balloons.z, 1.1, 0.8, 1.0));
boxes.push(b("gift-shop", "giftshop", FEST.shop.x, FEST.shop.z, FEST.shop.w, FEST.shop.d, FEST.shop.h));
boxes.push(b("fireworks-rack", "fwrack", FEST.rack.x, FEST.rack.z, 0.9, 2.0, 1.2));

// ---------- the schedule ----------
registerEvent({ id: "dunk", name: "Dunk Dale!", at: "dunk_hour", len: 2.5 }); // (a game hour is only 30 s)
registerEvent({ id: "fireworks", name: "Fireworks", at: "fireworks_hour", len: 0.5 });
type Clock = { tick: number; t: Tunables; w: { clock?: { shift: number } } };

// ---------- state ----------
export type FestState = {
  pinata: number; // whacks so far (it bursts at pinata_whacks); -1 once burst
  swing: number; // ticks of piñata swing left (render)
  duty: "none" | "walk" | "seated" | "wet" | "away" | "done"; // Dale at the dunk tank (away: called off to a brawl, back when it's over)
  dunkTimer: number; // ticks: dripping on the ladder after a dunk
  dunks: number; // splashes this round
  cloud: number; // ticks of cotton-candy cloud left
  stuck: number[]; // ticks each officer is stuck in the cloud (render)
  fireworks: number; // ticks of fireworks show left
  rockets: boolean; // the rack is still loaded
  noteCool: number;
  day: number; // the day Dale last did (or started) dunk-tank duty
};
export function createFest(): FestState {
  return { pinata: 0, swing: 0, duty: "none", dunkTimer: 0, dunks: 0, cloud: 0, stuck: [0, 0], fireworks: 0, rockets: true, noteCool: 0, day: 0 };
}

const note = (w: World, text: string, tick: number, secs: number, t: Tunables) => { w.note = { text, until: tick + Math.round(secs * t.ticksPerSecond) }; };
const free = (g: Guard) => g.mode === "patrol" || g.mode === "return" || g.mode === "pause" || g.mode === "search";
/** Inside the cotton-candy cloud? */
export const inCloud = (w: World, x: number, z: number, t: Tunables) => !!w.fest && w.fest.cloud > 0 && dist(x, z, FEST.cart.x, FEST.cart.z) < t.cotton_radius;

export function stepFest(w: World, raccoons: Carrier[], clock: Clock, remote: boolean) {
  const f = w.fest, t = clock.t, tick = clock.tick, tps = t.ticksPerSecond;
  if (!f) return;
  if (f.swing > 0) f.swing--;
  if (f.noteCool > 0) f.noteCool--;
  if (f.cloud > 0) f.cloud--;
  if (f.fireworks > 0) f.fireworks--;
  for (let i = 0; i < f.stuck.length; i++) if (f.stuck[i] > 0) f.stuck[i]--;
  if (remote) return;
  // A new day (skipping the clock ahead counts too): a new piñata, the rack reloaded, Dale's duty again at noon.
  const day = Math.floor((t.start_hour + ((tick + (clock.w.clock?.shift ?? 0)) / tps / 60 / t.day_length_minutes) * 24) / 24);
  if (f.day !== day) {
    if (f.day > 0 || day > 0) { if (f.duty === "done" || f.duty === "away") f.duty = "none"; if (f.fireworks === 0) f.rockets = true; if (f.pinata < 0) f.pinata = 0; }
    f.day = day;
  }
  stepDunk(w, clock);
  refillBalls(w, raccoons, tick, t);
  // The cotton-candy cloud: officers who blunder in are stuck fast.
  if (f.cloud > 0) for (const g of w.guards) {
    if (g.mode === "slip" || g.mode === "bag" || g.mode === "dunk" || f.stuck[g.id] > 0) continue;
    if (!inCloud(w, g.x, g.z, t)) continue;
    g.mode = "slip"; g.timer = Math.round(t.cotton_stick_time * tps); g.target = -1; g.sus = [0, 0]; g.path = []; g.navTick = 0; g.cue = "cotton";
    f.stuck[g.id] = g.timer;
    pay(w, "cotton", tick, t.cotton_coins, w.payBy >= 0 ? w.payBy : 0);
    note(w, `${g.id ? "Officer Dale" : "Officer Barb"} walked into the cotton-candy cloud… and is stuck fast!`, tick, 3.5, t);
  }
  // The fireworks show: at 9 pm (if the rockets are still there), or whenever someone lights the fuse.
  if (isOn(clock, "fireworks") && f.rockets && f.fireworks === 0) launch(w, tick, t, -1);
  if (f.fireworks > 0 && tick % Math.round(0.5 * tps) === 0) {
    for (const g of w.guards) if (free(g) || g.mode === "investigate") { g.mode = "gaze"; g.timer = Math.max(g.timer, f.fireworks); g.target = -1; g.sus = [0, 0]; }
    for (const gu of w.guests) if (gu.wait < f.fireworks) gu.wait = f.fireworks; // everyone stops to watch
  }
  void raccoons;
}

function launch(w: World, tick: number, t: Tunables, by: number) {
  const f = w.fest;
  f.rockets = false; f.fireworks = Math.round(t.fireworks_time * t.ticksPerSecond);
  for (const g of w.guards) if (free(g) || g.mode === "investigate" || g.mode === "chase") {
    if (g.mode === "chase") continue; // (a chase is a chase)
    g.mode = "gaze"; g.timer = f.fireworks; g.target = -1; g.sus = [0, 0];
  }
  w.ev.fireworks++;
  if (by >= 0) { pay(w, "fireworks", tick, t.fireworks_coins, by); note(w, "WHOOSH… BANG! Fireworks in broad daylight. Everyone in the park stops and stares up.", tick, 4, t); }
  else note(w, "The 9 o'clock fireworks! Everyone stops and stares up at the sky.", tick, 3.5, t);
}

// ---------- the dunk tank ----------
function stepDunk(w: World, clock: Clock) {
  const f = w.fest, t = clock.t, tick = clock.tick, tps = t.ticksPerSecond, g = w.guards[1];
  if (!g) return;
  const on = isOn(clock, "dunk");
  if (f.duty === "away" && !on) f.duty = "done"; // his slot ran out while he was busy
  if ((f.duty === "none" || f.duty === "away") && on && free(g)) {
    const back = f.duty === "away";
    f.duty = "walk"; g.mode = "dunk"; g.target = -1; g.sus = [0, 0]; g.path = []; g.navTick = 0;
    note(w, back ? "Fight's over: Officer Dale trudges back to the dunk tank. A deal's a deal." : "Noon: Officer Dale heads off to the charity dunk tank. Three throws for a dollar!", tick, 3.5, t);
  }
  if (f.duty === "none" || f.duty === "away" || f.duty === "done") return;
  // Something more urgent came up: off the plank. After a brawl he comes back; a bear or the lights going out ends his shift.
  if (g.mode !== "dunk") { if (f.duty !== "walk") { g.x = FEST.stand.x; g.z = FEST.stand.z; } f.duty = g.mode === "brawl" ? "away" : "done"; return; }
  if (!on && f.duty !== "wet") { f.duty = "done"; g.mode = "return"; g.wp = nearestBeat(g); g.path = []; g.navTick = 0; return; }
  if (f.duty === "walk") {
    if (navTo(g, FEST.stand.x, FEST.stand.z, t.guard_walk_speed * 1.6, tps) || dist(g.x, g.z, FEST.stand.x, FEST.stand.z) < 0.5) { f.duty = "seated"; g.x = FEST.seat.x; g.z = FEST.seat.z; g.facing = 0; }
    return;
  }
  if (f.duty === "seated") { g.x = FEST.seat.x; g.z = FEST.seat.z; g.facing = 0; g.look = Math.sin(tick / 40) * 0.6; return; }
  if (f.duty === "wet") {
    g.x = FEST.seat.x; g.z = FEST.seat.z;
    if (--f.dunkTimer <= 0) {
      if (on) { f.duty = "seated"; note(w, "Dale climbs back on the plank, dripping. \"Is that all you've got?\"", tick, 2.5, t); }
      else { f.duty = "done"; g.x = FEST.stand.x; g.z = FEST.stand.z; g.mode = "return"; g.wp = nearestBeat(g); g.path = []; g.navTick = 0; }
    }
  }
}

/** A softball sitting in (or by) the bucket at the dunk tank. */
export const ballHome = (it: { x: number; z: number }) => Math.hypot(it.x - FEST.balls.x, it.z - FEST.balls.z) < 0.6;
/** The bucket keeps three softballs: the attendant brings thrown ones back. */
function refillBalls(w: World, raccoons: Carrier[], tick: number, t: Tunables) {
  if (tick % Math.round(1.5 * t.ticksPerSecond)) return;
  const n = w.items.filter((it) => it.kind === "ball").length + raccoons.filter((r) => r.holding === "ball").length;
  if (n >= 3) return;
  const k = w.items.filter((it) => it.kind === "ball" && ballHome(it)).length;
  dropFood(w, "ball", FEST.balls.x + (k - 1) * 0.18, 0.35, FEST.balls.z + (k % 2) * 0.1, 0, 0, 0, false);
}

/** Dale sitting on the plank (or dripping in the tank): the renderer puts him there. */
export const daleAtTank = (w: World) => !!w.fest && (w.fest.duty === "seated" || w.fest.duty === "wet");

/** A thrown thing in flight: did it hit the dunk target? (Called every tick for flying items.) */
export function festHit(w: World, it: Item, tick: number, t: Tunables): boolean {
  const f = w.fest;
  if (!f || it.age < -10 || it.vy > 4) return false;
  const T = FEST.target;
  if (Math.hypot(it.x - T.x, it.z - T.z) > t.dunk_target_r || Math.abs(it.y - T.y) > t.dunk_target_r) return false;
  // Bullseye: it bounces off the target.
  it.vx *= -0.3; it.vz *= -0.3; it.vy = Math.min(it.vy, 0);
  if (f.duty !== "seated") { f.swing = Math.max(f.swing, 10); return true; }
  f.duty = "wet"; f.dunkTimer = Math.round(t.dunk_wet_time * t.ticksPerSecond); f.dunks++;
  w.ev.dunks++;
  const g = w.guards[1];
  const first = !w.att.keysDropped;
  dropKeys(w, { id: 1, x: FEST.seat.x, z: FEST.seat.z + 0.6, facing: Math.PI }, tick, t);
  if (first) { const k = w.items[w.items.length - 1]; k.y = FEST.tank.seatY; k.vz = 2.4; k.vy = 4; k.vx = (rand(w) - 0.5) * 1.5; }
  pay(w, "dunk", tick, t.dunk_coins, it.by ?? w.payBy);
  note(w, first ? "SPLASH! Dale goes in the tank… and his keyring flies out of his pocket!" : "SPLASH! Dale goes in again. The crowd loves it.", tick, 3.5, t);
  for (const gu of w.guests) if (dist(gu.x, gu.z, FEST.tank.x, FEST.tank.z) < 9) gu.wait = Math.max(gu.wait, Math.round(2 * t.ticksPerSecond));
  void g;
  return true;
}

/** Throwing near the dunk tank: aim for the target (like the ring toss aims for a bottle). */
export function festAim(r: Carrier, facing: number, t: Tunables): { x: number; y: number; z: number } | null {
  const T = FEST.target, d = dist(r.x, r.z, T.x, T.z);
  if (d < 1.2 || d > t.dunk_aim_range) return null;
  let a = Math.atan2(T.x - r.x, T.z - r.z) - facing;
  while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI;
  return Math.abs(a) < 0.6 ? T : null;
}

// ---------- Grab ----------
type R = Carrier;
const pinataReach = (w: World, r: R, t: Tunables) => dist(r.x, r.z, FEST.pinata.x, FEST.pinata.z) < 1.1 && r.y + 0.6 + (stackRole(w, r.id) === "top" ? t.stack_reach_bonus : 0) >= FEST.pinata.y - 0.35;

export function festLabel(w: World, r: R, t: Tunables): string | null {
  const f = w.fest;
  if (!f || r.caught || r.sewer) return null;
  if (f.pinata >= 0 && pinataReach(w, r, t)) return "Whack piñata";
  if (dist(r.x, r.z, FEST.crank.x, FEST.crank.z) < 0.9 && r.y < 0.8) return f.cloud > 0 ? null : "Crank";
  if (dist(r.x, r.z, FEST.fuse.x, FEST.fuse.z) < 0.9 && r.y < 0.8 && f.rockets) return "Light fuse";
  return null;
}

export function festGrab(w: World, r: R, tick: number, t: Tunables): boolean {
  const f = w.fest, tps = t.ticksPerSecond;
  if (!f || r.caught || r.sewer) return false;
  if (f.pinata >= 0 && pinataReach(w, r, t)) {
    f.pinata++; f.swing = Math.round(1.2 * tps); w.ev.whacks++;
    if (f.pinata < t.pinata_whacks) { note(w, f.pinata === 1 ? "THWACK! The piñata swings wildly." : "THWACK! It's cracking…", tick, 1.6, t); return true; }
    // It bursts: candy and coins rain down, and every guest nearby dives in.
    f.pinata = -1;
    for (let k = 0; k < t.pinata_coins_scattered; k++) {
      const a = rand(w) * 2 * Math.PI, sp = 1.5 + rand(w) * 2.5;
      dropFood(w, "coin", FEST.pinata.x, FEST.pinata.y - 0.3, FEST.pinata.z, Math.cos(a) * sp, 2 + rand(w) * 2, Math.sin(a) * sp, true);
      w.items[w.items.length - 1].age = -Math.round(0.5 * tps);
    }
    for (const gu of w.guests) if (dist(gu.x, gu.z, FEST.pinata.x, FEST.pinata.z) < t.pinata_crowd_radius) {
      startleAt(w, gu, gu.x + (gu.x - FEST.pinata.x), gu.z + (gu.z - FEST.pinata.z), t); // spin round toward it
      gu.lure = -2; gu.lureT = Math.round(t.pinata_crowd_time * tps); gu.rx = gu.x; gu.rz = gu.z; gu.back = false; gu.wait = 0; // crowding in (lure -2: the piñata)
    }
    pay(w, "pinata", tick, t.pinata_coins, r.id);
    note(w, "The piñata BURSTS! Candy and coins everywhere, and the whole party dives in.", tick, 3.5, t);
    return true;
  }
  if (dist(r.x, r.z, FEST.crank.x, FEST.crank.z) < 0.9 && r.y < 0.8 && f.cloud === 0) {
    if (!w.att.lights) { if (f.noteCool <= 0) { note(w, "The crank turns but nothing happens: the machine's dead: the park lights breaker is off.", tick, 2.5, t); f.noteCool = Math.round(3 * tps); } return true; }
    f.cloud = Math.round(t.cotton_time * tps); w.ev.cotton++; w.payBy = r.id;
    note(w, "Whirr-whirr-WHUMPF! A huge pink cloud of cotton candy billows out of the machine. It's VERY sticky.", tick, 3.5, t);
    return true;
  }
  if (dist(r.x, r.z, FEST.fuse.x, FEST.fuse.z) < 0.9 && r.y < 0.8 && f.rockets) { launch(w, tick, t, r.id); return true; }
  return false;
}
