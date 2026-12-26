// How a bot does each prank and side job, step by step, the way the notepad's hints describe it.
// A job here failing means "the bot can't", not "the game is broken".
import type { Who } from "../src/sim/state";
import { BEATS, CAROUSEL, COAT_HOOK, FOUNTAIN, OPERATOR, type PrankId, TICKET_WINDOW, WAYPOINTS, guardSees, isFood, ticketPrice, type Thing } from "../src/sim/world";
import { BINS, BOTTLES, BREAKER, BUTTON, CASH, CRANK, DESK, JACKPOT, JAR, LEVERS, MANHOLES, MOLE_HOLES, PIPES, RIDE_BOXES, RING_PEG, STOCK, TILL, carAngle, duckSpots } from "../src/sim/attractions";
import { BACKLOT, BIN_SPOTS, CONDIMENTS, DUCKS, FERRIS, LAYOUT, MOLES, SEESAW, STRIKER, TOSS } from "../src/sim/level";
import { FEST } from "../src/sim/festival";
import { DIAL, GUS, INES, KNOT, LID, MESSES, MO, PAT, type MessKind, canStart, foamReach, messOf } from "../src/sim/messes";
import { ZOO, inYard } from "../src/sim/zoo";
import { OWL, OWL_MOVER, owlCar } from "../src/sim/nightowl";
import { hourOf } from "../src/sim/state";
import { type P, inBacklot, inOffice } from "./nav";
import { Crew, Fail, type Gen, dist } from "./crew";

export type Job = {
  id: PrankId; duo?: boolean; story?: boolean;
  at: () => P; // where it is (for picking the nearest, and for bots that must find it first)
  ready?: (c: Crew) => boolean; // is now a sensible time (the clock chip and the hints tell the player)
  secs?: number; // give up after this long
  run: (c: Crew, a: Who, b: Who) => Gen;
};
const hour = (c: Crew) => hourOf(c.s);
const between = (h: number, a: number, b: number) => h >= a && h < b;
const angDiff = (a: number, b: number) => { let d = (a - b) % 6.283185307; if (d > Math.PI) d -= 6.283185307; if (d < -Math.PI) d += 6.283185307; return d; };
const need = (ok: unknown, why: string) => { if (!ok) throw new Fail(why); };

// ---------- shared pieces ----------
/** A snack in the paws: this kind if named (from the stock crate, a guest, or the ground). */
export function* getSnack(c: Crew, who: Who, kind?: Thing): Gen {
  const r = c.r(who), good = () => (kind ? r.holding === kind : isFood(r.holding));
  if (good()) return;
  yield* c.drop(who);
  const lying = c.w.items.find((i) => !i.flying && isFood(i.kind) && (!kind || i.kind === kind) && dist(i, r) < 12 && dist(i, STOCK) > 1.9);
  if (lying) { yield* c.pickUp(who, lying.kind); if (good()) return; }
  for (let k = 0; k < 7 && !good(); k++) {
    yield* c.drop(who);
    yield* c.go(who, STOCK, { near: 0.7 });
    if (c.label(who) === "Sold out") throw new Fail("crate sold out");
    need(yield* c.grabLabel(who, "Take snack"), "no snack at the crate");
  }
  need(good(), "couldn't get that snack");
}
/** Get raccoons inside the backlot: with Dale's keys if in hand, else one flies in off the seesaw and holds the staff door. */
export function* intoBacklot(c: Crew, a: Who, b: Who, bothIn: boolean): Gen {
  const door = { x: BACKLOT.door[0], z: BACKLOT.door[1] }, inside = { x: 32.0, z: -3.6 }, outside = { x: 30.9, z: -1.6 }, room = { x: 32.1, z: -7 };
  let A = a, B = b;
  if (!inBacklot(c.r(A)) && inBacklot(c.r(B))) [A, B] = [B, A];
  if (!inBacklot(c.r(A))) {
    const west = { x: SEESAW.at[0] - SEESAW.len / 2 + 0.35, z: SEESAW.at[1] }, east = { x: SEESAW.at[0] + SEESAW.len / 2 - 0.35, z: SEESAW.at[1] }, crate = { x: SEESAW.crate[0], z: SEESAW.crate[1] };
    for (let k = 0; k < 3 && !inBacklot(c.r(A)); k++) {
      const ra = c.r(A);
      yield* c.both(c.go(A, east, { near: 0.3 }), c.climbOnto(B, crate, 1.2));
      if (dist(ra, east) > 0.6) yield* c.go(A, east, { near: 0.3 });
      yield* c.use(B);
      yield* c.jumpTo(B, west);
      for (let i = 0; i < 90 && !(ra.y > 3.4 && ra.grounded); i++) yield* c.tick(B, true);
      if (ra.y < 3.3) continue;
      yield* c.pushTo(A, { x: 31.6, z: -12.2 }, () => inBacklot(ra) && ra.y < 0.5 && ra.grounded, 5, true, true);
    }
    need(inBacklot(c.r(A)), "couldn't get over the wall");
  }
  if (bothIn && !inBacklot(c.r(B))) {
    yield* c.both(c.go(A, inside, { near: 0.4 }), c.go(B, outside, { near: 0.5 }));
    if (dist(c.r(A), door) > 1.5) yield* c.go(A, inside, { near: 0.4 });
    need(yield* c.until(B, () => c.w.att.door > 0, 4), "door never opened");
    yield* c.go(B, room, { near: 0.8, secs: 15 });
  }
}
/** In the coat, stacked, near the ticket booth. */
export function* wearCoat(c: Crew, a: Who, b: Who): Gen {
  if (c.w.stack?.coat) return;
  yield* c.unstack();
  const holder = ([a, b] as Who[]).find((w) => c.r(w).holding === "coat"), H = holder ?? a, O = c.other(H);
  if (holder === undefined) yield* fetchCoat(c, H);
  const at = { x: 10.4, z: 16.6 };
  if (dist(c.r(H), c.r(O)) > 1.2) yield* c.both(c.go(H, at, { near: 0.4 }), c.go(O, at, { near: 1.0 }));
  // Whoever has the hat (or free paws) goes on top.
  yield* c.stackAt(O, c.r(H));
  need(c.w.stack?.coat, "stacked without the coat");
}
function* fetchCoat(c: Crew, who: Who): Gen {
  const it = c.w.items.find((i) => i.kind === "coat"); need(it, "no coat anywhere");
  yield* c.pickUp(who, "coat");
}
export const nearestGuard = (c: Crew, p: P) => c.w.guards.slice().sort((x, y) => dist(x, p) - dist(y, p))[0];

// ---------- story pranks ----------
function* snack(c: Crew, a: Who): Gen {
  for (let k = 0; k < 6 && c.w.pranks.snack < 0; k++) {
    const r = c.r(a);
    const g = c.w.guests.filter((q) => q.food && dist(q, r) < 60).sort((p, q) => dist(p, r) - dist(q, r))[0];
    if (!g) { yield* c.go(a, WAYPOINTS[Math.floor(c.rand(0, WAYPOINTS.length - 0.01))], { near: 2, secs: 20 }); continue; }
    // Half the time the way the notepad says (chitter, then catch it), half straight out of the hand.
    if (c.chance(0.5)) {
      yield* c.go(a, g, { near: 3 });
      yield* c.press(a, "chitter");
      for (let i = 0; i < 50; i++) yield* c.tick(a);
      const it = c.w.items.find((i) => isFood(i.kind) && dist(i, r) < 8);
      if (it) yield* c.pickUp(a, it.kind, 9);
    } else {
      for (let i = 0; i < 8 && dist(r, g) > 1.0; i++) yield* c.go(a, { x: g.x, z: g.z }, { near: 0.9 });
      if (yield* c.until(a, () => !!g.food && dist(r, g) < 1.15, 1)) yield* c.press(a, "grab");
    }
  }
}
function* wish(c: Crew, a: Who, b: Who): Gen {
  yield* c.stackAt(a, { x: FOUNTAIN.x + 1.45, z: FOUNTAIN.z + 0.3 });
  need(yield* c.until(a, () => c.w.stack?.top === a && dist(c.r(a), FOUNTAIN) <= FOUNTAIN.reach, 2), "not under the basin");
  yield* c.press(a, "grab");
  yield* c.unstack(); void b;
}
/** Up on the carousel roof: the lamp post, then jump. */
function* toCarouselRoof(c: Crew, a: Who): Gen {
  const r = c.r(a), lamp = { x: LAYOUT.lamps[0][0], z: LAYOUT.lamps[0][1] };
  for (let k = 0; k < 5 && r.y < 3.1; k++) {
    yield* c.climbOnto(a, lamp, 2.4);
    const p = { x: CAROUSEL.x - 3, z: CAROUSEL.z };
    c.stick(a, 1, 0); yield* c.press(a, "jump");
    yield* c.pushTo(a, p, () => r.y > 3.15 && r.grounded && !r.climb, 1.6, false, true);
  }
  need(r.y > 3.1, "couldn't get on the roof");
}
function* hat(c: Crew, a: Who): Gen {
  const r = c.r(a), o = c.w.owner;
  const got = () => (c.r(a).holding as Thing | null) === "hat";
  if (!got() && !c.w.items.some((i) => i.kind === "hat")) {
    need(o.hat, "nobody has the hat");
    yield* c.drop(a); // (free paws, or the hat only falls on the ground)
    yield* toCarouselRoof(c, a);
    for (let k = 0; k < 4 && !got() && o.hat; k++) {
      need(yield* c.until(a, () => dist(o, r) < 6.8, 70), "Pembrook never came by");
      // The edge nearest him, then make a racket.
      const ang = Math.atan2(o.x - CAROUSEL.x, o.z - CAROUSEL.z), edge = { x: CAROUSEL.x + Math.sin(ang) * 3.5, z: CAROUSEL.z + Math.cos(ang) * 3.5 };
      yield* c.pushTo(a, edge, () => dist(r, edge) < 0.3, 3);
      if (o.mode !== "lured") yield* c.press(a, "chitter");
      if (!(yield* c.until(a, () => o.mode === "lured" && o.arrived, 9))) continue;
      for (let i = 0; i < 90 && !got(); i++) { const d = dist(r, o) || 1; if (i % c.t.aim === 0) c.stick(a, (o.x - r.x) / d, (o.z - r.z) / d, true); yield* c.tick(a, true); }
      for (let i = 0; i < 60 && !(r.grounded && r.y < 0.6); i++) { if (i % c.t.aim === 0) { const d = dist(r, CAROUSEL) || 1; c.stick(a, (r.x - CAROUSEL.x) / d, (r.z - CAROUSEL.z) / d, true); } yield* c.tick(a, true); } // all the way down
      c.stop(a);
      if (!got() && o.hat) yield* toCarouselRoof(c, a);
    }
  }
  if (!got()) yield* c.pickUp(a, "hat");
  { const d = dist(r, CAROUSEL) || 1; if (d > 3) yield* c.go(a, { x: CAROUSEL.x + ((r.x - CAROUSEL.x) / d) * 2.6, z: CAROUSEL.z + ((r.z - CAROUSEL.z) / d) * 2.6 }, { near: 0.7, run: true }); }
  yield* c.pushTo(a, CAROUSEL, () => Math.abs(r.y - CAROUSEL.y) < 0.02 && dist(r, CAROUSEL) < 2.9, 4, true, true);
  if (dist(r, CAROUSEL) > 3) yield* c.go(a, { x: CAROUSEL.x + 2.4, z: CAROUSEL.z }, { near: 0.6, run: true });
  yield* c.face(a, CAROUSEL);
  yield* c.drop(a);
  for (let i = 0; i < 30; i++) yield* c.tick(a, true);
}
/** More coins, any quick way. */
function* earn(c: Crew, a: Who, b: Who): Gen {
  const p = c.w.pranks, quick = (["wish", "snack", "duck", "monkeys", "fireworks", "pinata", "moles", "striker", "rings"] as PrankId[]).filter((id) => p[id] < 0);
  need(quick.length, "no quick coins left");
  yield* JOBS[quick[0]].run(c, a, b);
}
function* ticket(c: Crew, a: Who, b: Who): Gen {
  for (let k = 0; k < 5 && c.w.coins < c.s.t.ticket_price; k++) { yield* c.unstack(); yield* earn(c, a, b); }
  need(c.w.coins >= ticketPrice(c.w, c.s.raccoons, c.s.t), "not enough coins");
  yield* wearCoat(c, a, b);
  const st = c.w.stack!;
  yield* c.go(st.bottom as Who, { x: TICKET_WINDOW.x, z: TICKET_WINDOW.z + 0.45 }, { near: 0.5, climb: false });
  yield* c.use(st.top as Who);
  need(yield* c.until(st.top as Who, () => c.atWindow(st.top as Who) && !!c.w.stack?.coat, 2), "not at the window");
  yield* c.press(st.top as Who, "grab");
}
function* ride(c: Crew, a: Who, b: Who): Gen {
  need(c.w.ticket, "no ticket");
  yield* wearCoat(c, a, b);
  yield* c.go(c.w.stack!.bottom as Who, { x: OPERATOR.x, z: OPERATOR.z + 0.9 }, { near: 0.5, climb: false, secs: 120 });
  yield* c.wait(c.w.stack!.bottom as Who, 2);
}

// ---------- side jobs for one ----------
function* duck(c: Crew, a: Who): Gen {
  yield* c.go(a, { x: DUCKS.x, z: DUCKS.z + 1.68 }, { near: 0.12 });
  const r = c.r(a), gold = () => { const d = duckSpots(c.s.tick, c.s.t).map((q) => dist(q, r)); return d[0] < 0.93 && d[0] === Math.min(...d); };
  need(yield* c.until(a, gold, 14), "no golden duck in reach");
  yield* c.press(a, "grab");
}
function* rings(c: Crew, a: Who): Gen {
  const r = c.r(a), onCounter = c.chance(0.6);
  for (let k = 0; k < 10 && c.w.pranks.rings < 0; k++) {
    if (r.holding !== "ring") { yield* c.drop(a); yield* c.go(a, { x: RING_PEG.x, z: RING_PEG.z - 0.25 }, { near: 0.4 }); need(yield* c.grabLabel(a, "Take ring"), "no ring"); }
    if (onCounter) yield* c.climbOnto(a, { x: TOSS.x, z: TOSS.z }, 1.0, 4);
    yield* c.face(a, BOTTLES.slice().sort((p, q) => dist(p, r) - dist(q, r))[0]);
    yield* c.press(a, "throw");
    for (let i = 0; i < 80; i++) yield* c.tick(a);
  }
}
function* striker(c: Crew, a: Who): Gen {
  const rack = { x: STRIKER.x + 1.35, z: STRIKER.z - 0.2 };
  for (let k = 0; k < 4 && c.w.pranks.striker < 0; k++) { yield* c.climbOnto(a, rack, 2.1); yield* c.jumpTo(a, STRIKER); for (let i = 0; i < 20; i++) yield* c.tick(a); }
}
function* moles(c: Crew, a: Who): Gen {
  const r = c.r(a), m = c.w.att.moles;
  for (let k = 0; k < 4 && c.w.pranks.moles < 0; k++) {
    yield* c.climbOnto(a, MOLES, 0.8);
    for (let i = 0; i < 180 && m.game < 0; i++) yield* c.tick(a);
    let hole = -1, seenAt = 0, react = 15, acting = -1;
    while (m.game >= 0 && c.w.pranks.moles < 0) {
      // Hop all the time, and steer for whichever mole is up (once it's been noticed).
      if (m.hole !== hole) { hole = m.hole; seenAt = c.s.tick; react = c.reaction(); }
      if (hole >= 0 && c.s.tick - seenAt >= react) acting = hole;
      const to = acting >= 0 ? MOLE_HOLES[acting] : MOLES, d = dist(r, to);
      if (c.s.tick % c.t.aim === 0) { if (d < 0.12) c.stop(a); else { const q = Math.min(1, Math.max(0.3, d / 0.5)); c.stick(a, ((to.x - r.x) / d) * q, ((to.z - r.z) / d) * q); } }
      if (r.grounded && c.s.tick % 5 === 0) c.out.push({ type: "jump", who: a });
      yield* c.tick(a);
    }
    c.stop(a);
  }
}
function* stuckTop(c: Crew, a: Who): Gen {
  yield* c.go(a, RIDE_BOXES.ferris, { near: 0.5 });
  need(yield* c.grabLabel(a, "Power off"), "no switch");
  yield* c.wait(a, 1.5, true);
  yield* c.grabLabel(a, "Power on"); // leave it running for the other jobs
}
/** Dale's keyring: an ice cream on his beat, a few seconds ahead of him. */
function* getKeys(c: Crew, a: Who): Gen {
  const r = c.r(a), att = c.w.att;
  for (let k = 0; k < 4 && !att.keysDropped; k++) {
    yield* getSnack(c, a, "icecream");
    const g = c.w.guards[1], beat = BEATS[1], n = beat.length, wp = (i: number) => WAYPOINTS[beat[i % n]];
    // Seconds till he reaches corner k of his beat (paths bend, so a quarter more than a straight walk).
    const eta = (k: number) => { let d = dist(g, wp(g.wp)); for (let i = g.wp; i % n !== k; i++) d += dist(wp(i), wp(i + 1)); return (d * 1.25) / c.s.t.guard_walk_speed; };
    // The first corner we can reach well before he does.
    let i = 0;
    while (i < 8 && eta((g.wp + i) % n) < dist(r, wp(g.wp + i)) / 3 + 8) i++;
    const kk = (g.wp + i) % n, spot = wp(kk);
    yield* c.go(a, { x: spot.x, z: spot.z + 0.45 }, { near: 0.12 });
    // Watch for him coming, and put it down when he's close (it only lies there 45 s, and guests slip on it too).
    if (!(yield* c.until(a, () => eta(kk) < 14, 90))) continue;
    yield* c.face(a, spot);
    const s0 = c.w.ev.slips;
    yield* c.drop(a);
    const hide = LAYOUT.climb.trees.map(([x, z]) => ({ x, z })).sort((p, q) => dist(p, r) - dist(q, r))[0];
    yield* c.go(a, hide, { near: 4 });
    yield* c.until(a, () => c.w.ev.slips > s0 || att.keysDropped, 25);
  }
  need(att.keysDropped, "Dale never slipped");
  for (let i = 0; i < 60; i++) yield* c.tick(a);
  yield* c.pickUp(a, "keys");
}
function* sewer(c: Crew, a: Who): Gen {
  const r = c.r(a);
  yield* getKeys(c, a);
  const m = MANHOLES.filter((_, i) => i !== 0 && i !== 6).sort((p, q) => dist(p, r) - dist(q, r))[0];
  yield* c.go(a, m, { near: 0.5 });
  need(yield* c.until(a, () => c.w.att.sewerOpen, 3), "couldn't unlock"); // (by itself, with the keys in a pocket)
  // Down, along a pipe, and up again.
  if (yield* c.grabLabel(a, "Go down", 3)) {
    const s = r.sewer; if (!s) return;
    const [p, q] = PIPES.find(([x, y]) => x === s.at || y === s.at)!, to = MANHOLES[p === s.at ? q : p], toI = p === s.at ? q : p;
    for (let i = 0; i < 900 && r.sewer && r.sewer.at !== toI; i++) { if (i % 6 === 0) { const d = dist(r, to) || 1; c.stick(a, (to.x - r.x) / d, (to.z - r.z) / d); } yield* c.tick(a); }
    c.stop(a);
    yield* c.grabLabel(a, "Climb out", 4);
  }
}
/** Up a Night Owl support and out along its arm onto the rail. */
function* toRail(c: Crew, a: Who, k: number): Gen {
  const r = c.r(a), sp = OWL.supports[k], l = Math.hypot(sp.x - sp.rx, sp.z - sp.rz), out = { x: sp.x + ((sp.x - sp.rx) / l) * 0.9, z: sp.z + ((sp.z - sp.rz) / l) * 0.9 };
  if (Math.abs(r.y - OWL.railY) < 0.05) return;
  yield* c.go(a, out, { near: 0.45 });
  need(yield* c.pushTo(a, sp, () => r.y > OWL.railY - 0.05 && r.grounded && !r.climb, 6), "couldn't climb the support");
  need(yield* c.pushTo(a, { x: sp.rx, z: sp.rz }, () => Math.hypot(r.x - sp.rx, r.z - sp.rz) < 0.3, 4), "fell off the arm");
}
function* snatch(c: Crew, a: Who): Gen {
  const k = [0, 1, 2, 3, 4, 5].sort((p, q) => dist(OWL.supports[p], c.r(a)) - dist(OWL.supports[q], c.r(a)))[0];
  yield* c.drop(a);
  yield* toRail(c, a, k);
  for (let i = 0; i < 4 && c.w.pranks.snatch < 0; i++) yield* c.grabLabel(a, "Snatch snack", 25);
}
function* skydrop(c: Crew, a: Who): Gen {
  yield* getSnack(c, a);
  yield* toRail(c, a, 4);
  // Along the rail to right over the bins (at the support, the arm would catch the snack).
  let best = OWL.along(0); for (let s = 0; s < OWL.len; s += 0.25) { const p = OWL.along(s); if (dist(p, BINS) < dist(best, BINS)) best = p; }
  const lean = { x: best.x + (BINS.x - best.x) / dist(best, BINS) * 0.3, z: best.z + (BINS.z - best.z) / dist(best, BINS) * 0.3 }; // near the edge: from the middle the snack lands on the rail
  yield* c.pushTo(a, lean, () => dist(c.r(a), lean) < 0.12, 5);
  yield* c.face(a, BINS);
  yield* c.drop(a);
  for (let i = 0; i < 90; i++) yield* c.tick(a);
}
function* joyride(c: Crew, a: Who): Gen {
  const r = c.r(a), st = OWL.station;
  yield* c.climbOnto(a, st, st.y, 8);
  const p = OWL.along(0), edge = { x: st.x + (p.x - st.x) * 0.25, z: st.z + (p.z - st.z) * 0.25 }, mv = () => c.w.movers[OWL_MOVER];
  yield* c.pushTo(a, edge, () => dist(r, edge) < 0.25, 3);
  for (let k = 0; k < 3 && c.w.pranks.joyride < 0; k++) {
    if (r.y < st.y - 0.3) yield* c.climbOnto(a, st, st.y, 8);
    need(yield* c.until(a, () => mv().wait > 90, 40), "no train");
    const car = owlCar(c.w.movers, 0);
    yield* c.pushTo(a, car, () => dist(r, car) < 0.3, 2.5, true);
    for (let i = 0; i < 60 * 24 && c.w.pranks.joyride < 0 && r.y > 4; i++) yield* c.tick(a, true);
  }
}
function* monkeys(c: Crew, a: Who): Gen { yield* c.go(a, { x: ZOO.monkeys.x, z: ZOO.monkeys.frontZ + 2.4 }, { near: 1 }); yield* c.press(a, "chitter"); yield* c.wait(a, 0.5); }
function* penguins(c: Crew, a: Who): Gen {
  const z = c.w.zoo;
  yield* c.drop(a);
  if (!z.gates.poolgate) { yield* c.go(a, { x: ZOO.poolGate.x + 0.75, z: ZOO.poolGate.z }, { near: 0.35 }); need(yield* c.grabLabel(a, "Open gate"), "gate won't open"); }
  need(yield* c.until(a, () => c.w.items.some((i) => i.kind === "fish"), 5), "no bucket out");
  yield* c.pickUp(a, "fish");
  // Dropped the bucket on the way before (caught, say)? They've gone home: start again from the gate.
  if (!(yield* c.until(a, () => z.penguins.some((p) => p.mode === "follow"), 2))) {
    yield* c.go(a, ZOO.poolGateOut, { near: 1.2 });
    need(yield* c.until(a, () => z.penguins.some((p) => p.mode === "follow"), 60), "penguins didn't follow");
  }
  yield* c.go(a, { x: -3.75, z: 8.9 }, { near: 1, climb: false, run: false, secs: 150 });
  yield* c.until(a, () => c.w.pranks.penguins >= 0, 25);
  yield* c.drop(a);
}
function* tagged(c: Crew, a: Who): Gen {
  const r = c.r(a);
  yield* c.drop(a);
  yield* c.go(a, { x: ZOO.vetCart.x - 0.3, z: ZOO.vetCart.z + 0.95 }, { near: 0.35 });
  need(yield* c.grabLabel(a, "Ear tag"), "no tag");
  // Walk up to an officer and let them.
  yield* c.use(a);
  for (let i = 0; i < 100 && !r.caught; i++) {
    const g = nearestGuard(c, r);
    try {
      if (dist(g, r) > 5 || !guardSees(c.w, g, r, c.s.t)) yield* c.go(a, { x: g.x + Math.sin(g.facing) * 2.5, z: g.z + Math.cos(g.facing) * 2.5 }, { near: 1.5, brave: true, secs: 4, run: true });
      else yield* c.wait(a, 0.7, true);
    } catch (e) { if (!(e instanceof Fail)) throw e; if (e.reason !== "too slow" && e.reason !== "caught") throw e; }
  }
  while (r.caught || r.stun > 0) yield* c.idle(a);
}
function* dunk(c: Crew, a: Who): Gen {
  for (let k = 0; k < 8 && c.w.pranks.dunk < 0; k++) {
    if (!c.r(a).holding || c.r(a).holding === "coat") yield* c.pickUp(a, "ball");
    yield* c.go(a, { x: FEST.target.x, z: FEST.target.z + 2.6 }, { near: 0.5 });
    need(yield* c.until(a, () => c.w.fest.duty === "seated", 40), "Dale isn't on the plank");
    yield* c.face(a, FEST.target);
    yield* c.press(a, "throw");
    for (let i = 0; i < 70; i++) yield* c.tick(a);
  }
}
function* cotton(c: Crew, a: Who): Gen {
  const r = c.r(a), cart = FEST.cart;
  yield* c.go(a, { x: FEST.crank.x + 0.2, z: FEST.crank.z + 0.2 }, { near: 0.4 });
  for (let k = 0; k < 4 && c.w.pranks.cotton < 0; k++) {
    // Wait for an officer to come by, crank, and make a noise from the far side of the cloud.
    yield* c.until(a, () => c.w.guards.some((g) => dist(g, cart) < 12 && g.mode !== "dunk"), 80);
    const g = nearestGuard(c, cart);
    if (dist(r, FEST.crank) > 0.85) yield* c.go(a, FEST.crank, { near: 0.5 });
    if (!(yield* c.grabLabel(a, "Crank", 3))) continue;
    const d = dist(g, cart) || 1, far = { x: cart.x - ((g.x - cart.x) / d) * 1.7, z: cart.z - ((g.z - cart.z) / d) * 1.7 };
    try { yield* c.go(a, far, { near: 0.7, secs: 6, brave: true }); } catch (e) { if (!(e instanceof Fail) || e.reason === "caught") throw e; }
    yield* c.press(a, "chitter");
    for (let i = 0; i < 15 * 60 && c.w.pranks.cotton < 0; i++) yield* c.tick(a, true);
  }
}
function* fireworks(c: Crew, a: Who): Gen { yield* c.go(a, FEST.fuse, { near: 0.5 }); need(yield* c.grabLabel(a, "Light fuse"), "no fuse"); }
function* emptyCrate(c: Crew, a: Who): Gen {
  const r = c.r(a);
  yield* c.drop(a);
  for (let k = 0; k < 14 && c.w.att.stock !== 0; k++) {
    yield* c.go(a, { x: STOCK.x + 0.1, z: STOCK.z + 0.1 }, { near: 0.4 });
    if (!r.holding && !(yield* c.grabLabel(a, "Take snack"))) break;
    yield* c.face(a, BINS); // (the bins are right there: the pile grows)
    yield* c.drop(a);
  }
}
function* hangry(c: Crew, a: Who): Gen {
  yield* emptyCrate(c, a);
  need(c.w.att.stock === 0, "crate not empty");
  yield* c.go(a, { x: -16, z: 19 }, { near: 1.2 });
  yield* c.until(a, () => c.w.pranks.hangry >= 0, 75);
}
function* rats(c: Crew, a: Who): Gen {
  const pile = () => c.w.items.filter((i) => isFood(i.kind) && !i.flying && dist(i, BINS) < BINS.r).length;
  need(c.w.att.sewerOpen, "sewer still locked");
  for (let k = 0; k < 8 && pile() < 3 && c.w.att.closed === 0; k++) {
    if (!isFood(c.r(a).holding)) yield* getSnack(c, a);
    yield* c.go(a, { x: BINS.x + 0.2, z: BINS.z - 0.4 }, { near: 0.5 });
    yield* c.drop(a);
  }
  yield* c.until(a, () => c.w.pranks.rats >= 0, 3);
  if (c.w.att.closed > 0 && !c.w.att.till) { yield* c.go(a, { x: TILL.x, z: TILL.z + 0.4 }, { near: 0.7 }); yield* c.grabLabel(a, "Raid till"); }
}

// ---------- mischief that isn't on the notepad ----------
/** Could the food-court bins be tipped now, and are they within this many metres? */
export const binsNearby = (c: Crew, who: Who, within: number) => canStart(c.w, "litter") && c.w.att.closed === 0 && !c.w.stack && dist(c.r(who), BINS) < within;
/** Tip the food-court bins and clear off before the officer gets there. */
export function* tipBins(c: Crew, a: Who): Gen {
  yield* c.drop(a);
  const b = BIN_SPOTS[1], had = c.w.ev.tips;
  for (let k = 0; k < 2 && c.w.ev.tips === had && canStart(c.w, "litter"); k++) { yield* c.go(a, { x: b.x - 0.1, z: b.z + 0.8 }, { near: 0.35, secs: 40 }); yield* c.mischief(a, "Tip bins", 2); }
  yield* c.go(a, { x: -19.6, z: 15.6 }, { near: 0.6, secs: 12 }); // (the bush to the west)
}

/** Could the condiment table be stomped on now, and is it within this many metres? */
export const bottlesNearby = (c: Crew, who: Who, within: number) => canStart(c.w, "ketchup") && c.w.att.closed === 0 && !c.w.stack && dist(c.r(who), CONDIMENTS) < within;
/** Up on the counter, off its end, and down on the pump bottles, facing east or south: both ways run across Barb's beat. */
export function* squirt(c: Crew, a: Who): Gen {
  const r = c.r(a), had = c.w.ev.squirts, aim = c.chance(0.5) ? Math.PI / 2 : c.rand(0, Math.PI / 2);
  for (let k = 0; k < 3 && c.w.ev.squirts === had && canStart(c.w, "ketchup"); k++) {
    yield* c.climbOnto(a, { x: -8.6, z: 14.1 }, 1.1);
    yield* c.pushTo(a, { x: -8.3, z: 14 }, () => Math.abs(r.x + 8.3) < 0.2, 2);
    if (r.y < 1) continue;
    c.stick(a, 1, 0); for (let i = 0; i < 8; i++) yield* c.tick(a);
    yield* c.press(a, "jump");
    for (let i = 0; i < 90 && !r.grounded; i++) { if (i === 26) c.stick(a, Math.sin(aim), Math.cos(aim)); yield* c.tick(a, true); }
    c.stop(a); yield* c.tick(a, true);
  }
  yield* c.go(a, { x: -11, z: 18.5 }, { near: 1, secs: 12 });
}

/** Could a duck be stuffed down the fountain's drain now, with the pond within this many metres? */
export const ducksNearby = (c: Crew, who: Who, within: number) => canStart(c.w, "overflow") && c.w.att.closed === 0 && !c.w.stack && dist(c.r(who), DUCKS) < within;
/** A duck from the pond (whichever swims past), and down the fountain's drain with it. */
export function* plug(c: Crew, a: Who): Gen {
  const r = c.r(a), had = c.w.ev.plugs;
  for (let k = 0; k < 3 && r.holding !== "duck"; k++) { yield* c.drop(a); yield* c.go(a, { x: DUCKS.x, z: DUCKS.z + 1.68 }, { near: 0.12, secs: 40 }); yield* c.until(a, () => c.label(a) === "Pick duck", 3); yield* c.press(a, "grab"); yield* c.until(a, () => r.holding === "duck", 0.5); }
  need(r.holding === "duck", "no duck");
  yield* c.go(a, { x: FOUNTAIN.x + 2.1, z: FOUNTAIN.z + 2.9 }, { near: 0.5, secs: 40 });
  if (c.w.ev.plugs === had) yield* c.grabLabel(a, "Plug drain", 3);
  yield* c.go(a, { x: FOUNTAIN.x + 8, z: FOUNTAIN.z + 6 }, { near: 1.5, secs: 12 });
}
/** The whole thing alone: ketchup to keep Mo busy, the soap off the cart, a duck in the drain, and down in the foam till an officer comes by. */
function* foam(c: Crew, a: Who): Gen {
  const r = c.r(a), w = c.w, water = () => messOf(w, "overflow"), cart = () => w.crew.find((q) => q.cart && q.soap), F = FOUNTAIN, brew = { x: F.x - 1.6, z: F.z + 4.4 };
  const lying = () => w.items.find((i) => i.kind === "soap");
  if (water()?.foam === undefined) {
    if ((r.holding as Thing | null) !== "soap" && !lying()) {
      yield* c.drop(a);
      if (!cart()) { if (canStart(w, "ketchup")) yield* squirt(c, a); need(yield* c.until(a, () => !!cart(), 70), "no cart left standing"); }
      for (let k = 0; k < 3 && (r.holding as Thing | null) !== "soap"; k++) { const q = cart(); need(q, "the cart's gone again"); yield* c.go(a, q!.cart!, { near: 0.75, secs: 25 }); yield* c.grabLabel(a, "Take soap", 1); }
      need((r.holding as Thing | null) === "soap", "couldn't get the soap");
    }
    if ((r.holding as Thing | null) === "soap") { yield* c.go(a, brew, { near: 0.5, secs: 25 }); yield* c.drop(a); } // (in the water if there is any, else ready for when there is)
    if (!water()) { need(canStart(w, "overflow"), "the fountain's only just been fixed"); yield* plug(c, a); }
    if (!(yield* c.until(a, () => water()?.foam !== undefined, 12)) && lying()) { yield* c.pickUp(a, "soap"); yield* c.go(a, { x: F.x + 2.6, z: F.z + 2.6 }, { near: 0.5, secs: 15 }); yield* c.drop(a); }
    need(water()?.foam !== undefined, "no foam");
  }
  while (water()?.foam !== undefined && w.pranks.foam < 0) {
    const g = nearestGuard(c, F), d = Math.max(0.1, dist(g, F)), far = Math.min(4.6, foamReach(water()!, c.s.t) - 0.4), spot = { x: F.x + ((g.x - F.x) / d) * far, z: F.z + ((g.z - F.z) / d) * far }; // (the side they're on)
    if (d > 9 || dist(g, spot) > 3) yield* c.go(a, spot, { near: 0.6, secs: 12, brave: true });
    if (dist(g, r) > 8 && dist(g, r) < 13) { yield* c.press(a, "chitter"); }
    yield* c.until(a, () => w.pranks.foam >= 0 || water()?.foam === undefined, 5, true);
  }
}
/** Is somebody's toolbox standing about within this many metres? */
export const toolsNearby = (c: Crew, who: Who, within: number) => !c.w.stack && c.w.items.some((i) => i.kind === "toolbox" && dist(i, c.r(who)) < within) && c.w.crew.some((q) => q.box >= 0);
/** Off with the toolbox, and round the houses until he's given up or got it back. */
export function* stealTools(c: Crew, a: Who): Gen {
  const r = c.r(a), it = c.w.items.find((i) => i.kind === "toolbox"); need(it, "no toolbox"); if (!it) return;
  yield* c.drop(a); yield* c.go(a, it, { near: 0.5, secs: 25, brave: true }); need(yield* c.grabLabel(a, "Take tools", 1.5, true), "couldn't take it");
  for (let k = 0; k < 4 && (r.holding as Thing | null) === "toolbox"; k++) { const far = WAYPOINTS.filter((p) => !p.staff && dist(p, r) > 10 && dist(p, r) < 30); yield* c.go(a, c.pick(far.length ? far : WAYPOINTS), { near: 2, secs: 12, run: true }); }
  if ((r.holding as Thing | null) === "toolbox") yield* c.drop(a);
}

// ---------- side jobs for two ----------
function* brake(c: Crew, a: Who, b: Who): Gen {
  yield* intoBacklot(c, b, a, false);
  if (inBacklot(c.r(a)) && !inBacklot(c.r(b))) [a, b] = [b, a];
  const lever = { x: LEVERS.brake.x - 0.35, z: LEVERS.brake.z + 0.1 };
  const ra = c.r(a);
  yield* c.go(b, lever, { near: 0.25 });
  if (!ra.ride) { yield* c.go(a, { x: FERRIS.x, z: FERRIS.z + 0.2 }, { near: 0.4 }); need(yield* c.until(a, () => !!ra.ride, 14), "no car came"); }
  for (let k = 0; k < 3 && c.w.pranks.brake < 0; k++) {
    if (!ra.ride) { yield* c.go(a, FERRIS, { near: 0.5 }); yield* c.until(a, () => !!ra.ride, 14); }
    yield* c.use(b);
    if (dist(c.r(b), LEVERS.brake) > 0.55) yield* c.go(b, lever, { near: 0.25 });
    const off = () => (ra.ride ? angDiff(carAngle(c.w, ra.ride.car), Math.PI) : 9);
    if (!(yield* c.until(b, () => off() > -0.36 && off() < -0.08, 55))) continue;
    yield* c.press(b, "grab");
    yield* c.grabLabel(a, "Grab purse", 11);
  }
  if (ra.ride) { yield* c.use(a); yield* c.until(a, () => ra.y < 2.5, 40); yield* c.press(a, "jump"); yield* c.wait(a, 1, true); }
}
function* jackpot(c: Crew, a: Who, b: Who): Gen {
  yield* intoBacklot(c, b, a, false);
  if (inBacklot(c.r(a)) && !inBacklot(c.r(b))) [a, b] = [b, a];
  for (let k = 0; k < 4 && c.w.pranks.jackpot < 0; k++) {
    yield* c.drop(a);
    const spot = { x: JACKPOT.x + 0.1, z: JACKPOT.z - 0.15 };
    yield* c.both(c.go(a, spot, { near: 0.3 }), c.go(b, { x: LEVERS.drop.x - 0.35, z: LEVERS.drop.z }, { near: 0.25 }));
    if (dist(c.r(a), spot) > 0.6) continue;
    need(yield* c.until(b, () => c.w.att.jackpotBack < 0, 35), "bag not back up");
    need(yield* c.grabLabel(b, "Jackpot!"), "no lever");
    for (let i = 0; i < 6 * 60 && c.w.pranks.jackpot < 0; i++) yield* c.tick(b);
  }
}
function* cameras(c: Crew, a: Who, b: Who): Gen {
  if (!inBacklot(c.r(a))) yield* intoBacklot(c, a, b, false);
  const who = inBacklot(c.r(a)) ? a : b;
  yield* c.go(who, { x: DESK.x - 0.6, z: DESK.z + 0.75 }, { near: 0.4 });
  need(yield* c.grabLabel(who, "Cameras off"), "no desk");
  yield* c.go(who, { x: 31.0, z: -14.6 }, { near: 0.6, run: true });
}
function* door(c: Crew, a: Who, b: Who): Gen {
  yield* intoBacklot(c, a, b, true);
  yield* c.go(a, BUTTON, { near: 0.2 });
  yield* c.go(b, { x: 30.7, z: CASH.z }, { near: 0.4 });
  need(yield* c.until(b, () => c.w.att.cage > 0, 3), "cage stayed shut");
  // Straight in through the cage (a 1 m doorway: too tight for the route grid).
  yield* c.pushTo(b, { x: CASH.x - 0.4, z: CASH.z }, () => dist(c.r(b), CASH) < 0.6, 4, false, true);
  need(yield* c.grabLabel(b, "Take cash"), "no cash box");
  yield* c.pushTo(b, { x: 30.6, z: CASH.z }, () => c.r(b).x < 30.8, 4, false, true); // out again, while the button's still held
}
/** Someone's shut in Pembrook's office: they lift the latch and walk out. */
export function* officeRescue(c: Crew): Gen {
  const b = ([0, 1] as Who[]).find((w) => inOffice(c.r(w)) && !c.r(w).caught); if (b === undefined) return;
  yield* c.pushTo(b, { x: CASH.x - 1.4, z: CASH.z }, () => c.r(b).x < CASH.x - 1.0, 3, false, true);
  if (c.w.att.cage === 0) need(yield* c.grabLabel(b, "Lift latch", 3, true), "no latch");
  yield* c.pushTo(b, { x: 30.6, z: CASH.z }, () => !inOffice(c.r(b)), 5, false, true);
}
function* seesaw(c: Crew, a: Who, b: Who): Gen {
  for (const i of [a, b]) if (inBacklot(c.r(i))) yield* c.go(i, { x: 29.8, z: 0.5 }, { near: 1 });
  yield* intoBacklot(c, a, b, false);
}
function* bucket(c: Crew, a: Who, b: Who): Gen {
  yield* intoBacklot(c, a, b, true);
  const ra = c.r(a), bk = { x: BACKLOT.bucket[0], z: BACKLOT.bucket[1] };
  for (let k = 0; k < 3 && !c.w.att.jar; k++) {
    yield* c.go(b, { x: CRANK.x, z: CRANK.z + 0.1 }, { near: 0.4 });
    yield* c.until(a, () => c.w.att.bucket < 0.32, 15);
    yield* c.go(a, bk, { near: 0.7 }); yield* c.pushTo(a, bk, () => dist(ra, bk) < 0.15 && ra.y > 0.25, 3);
    yield* c.use(b);
    need(yield* c.grabLabel(b, "Crank"), "no crank");
    yield* c.use(a);
    if (!(yield* c.until(a, () => ra.y > 3.75, 6))) continue;
    yield* c.pushTo(a, JAR, () => dist(ra, JAR) < 0.35 && ra.y > 3.7, 2.5, true);
    yield* c.grabLabel(a, "Take jar", 2);
  }
}
function* blackout(c: Crew, a: Who, b: Who): Gen {
  yield* intoBacklot(c, a, b, true);
  yield* c.stackAt(a, { x: BREAKER.x - 0.35, z: BREAKER.z });
  need(yield* c.grabLabel(a, "Lights off"), "can't reach the breaker");
  yield* c.wait(a, 1, true);
  yield* c.grabLabel(a, "Lights on", 2, true); // back on, or the cotton-candy machine is dead
  yield* c.unstack();
}
function* bear(c: Crew, a: Who, b: Who): Gen {
  const z = c.w.zoo;
  if (!inYard(c.r(a).x, c.r(a).z)) {
    if (inYard(c.r(b).x, c.r(b).z)) [a, b] = [b, a];
    else if (!z.gates.yardgate) {
      if (!c.r(a).pockets.includes("keycard")) {
        if (!z.cardTaken) { yield* c.drop(a); yield* c.go(a, { x: ZOO.clipboard.x + 0.9, z: ZOO.clipboard.z }, { near: 0.15 }); yield* c.pushTo(a, { x: ZOO.clipboard.x + 0.3, z: ZOO.clipboard.z }, () => c.label(a) === "Keycard", 0.2 + 0.4); need(yield* c.grabLabel(a, "Keycard", 1.5), "couldn't take the keycard"); }
        else yield* c.pickUp(a, "keycard");
      }
      yield* c.go(a, { x: ZOO.yardGate.x, z: ZOO.yardGate.z + 0.75 }, { near: 0.35 });
      need(yield* c.until(a, () => z.gates.yardgate, 3), "card didn't work");
    }
  }
  yield* c.both(c.go(a, ZOO.lever, { near: 0.5 }), c.go(b, ZOO.bearGateOut, { near: 0.6 }));
  if (z.leverBy !== a) need(yield* c.grabLabel(a, "Hold lever"), "no lever");
  yield* c.use(b);
  need(yield* c.grabLabel(b, "Lift latch"), "no latch");
  need(z.gates.beargate, "gate stayed shut");
  // Out of his way, and wait for him to get there.
  yield* c.until(b, () => c.w.pranks.bear >= 0, 100, true);
}
/** Could the popcorn cart blow now, and is it within this many metres? */
export const popcornNearby = (c: Crew, who: Who, within: number) => c.w.pranks.popcorn >= 0 && c.w.att.lights && canStart(c.w, "popcorn") && dist(c.r(who), LID) < within;
export function* popcorn(c: Crew, a: Who, b: Who): Gen {
  const w = c.w, lid = { x: LID.x - 0.25, z: LID.z + 0.9 }, dial = { x: DIAL.x + 0.45, z: DIAL.z }, had = w.ev.avalanches;
  yield* c.both(c.go(a, lid, { near: 0.35 }), c.go(b, dial, { near: 0.35 }));
  for (let k = 0; k < 3 && w.ev.avalanches === had; k++) {
    if (w.popper.lid !== a) { if (dist(c.r(a), LID) > 1) yield* c.go(a, lid, { near: 0.18 }); need(yield* c.grabLabel(a, "Hold lid"), "couldn't hold the lid"); }
    if (w.popper.heat !== b) { if (dist(c.r(b), DIAL) > 0.9) yield* c.go(b, dial, { near: 0.18 }); need(yield* c.grabLabel(b, "Heat: MAX"), "couldn't turn the dial"); }
    yield* c.until(b, () => w.ev.avalanches !== had || w.popper.lid < 0 || w.popper.heat < 0, c.s.t.popcorn_hold_time + 1);
  }
}
/** Two (or one, with swap) at the balloon cart: stack, and the top one undoes the knot. */
export function* release(c: Crew, a: Who): Gen {
  const had = c.w.ev.balloons, at = { x: KNOT.x + 0.95, z: KNOT.z + 0.2 };
  for (let k = 0; k < 3 && c.w.ev.balloons === had && canStart(c.w, "balloons"); k++) { yield* c.stackAt(a, at); yield* c.grabLabel(a, "Untie", 2); yield* c.unstack(); }
}
/** Something for everybody: a duck in the drain for Gus, balloons for Ines, then bins and ketchup, a few steps apart, for Pat and Mo. Whatever's
 *  already going on is left out, and whoever turns idle again gets something else. */
function* busy(c: Crew, a: Who): Gen {
  const w = c.w, on = (k: MessKind) => messOf(w, k), idle = (i: number) => w.crew[i].job < 0, can = (k: MessKind) => canStart(w, k);
  for (let k = 0; k < 8 && w.pranks.busy < 0; k++) {
    if (!on("overflow") && !on("balloons") && !on("litter") && !on("ketchup")) yield* c.until(a, () => can("overflow") && can("balloons") && can("litter") && can("ketchup"), 45);
    if (can("overflow") && idle(GUS)) yield* plug(c, a);
    if (can("balloons") && idle(INES)) yield* release(c, a);
    if (can("litter") && idle(PAT) && w.att.closed === 0) yield* tipBins(c, a);
    if (can("ketchup") && idle(MO) && w.att.closed === 0) yield* squirt(c, a);
    yield* c.until(a, () => w.pranks.busy >= 0 || [PAT, MO, GUS, INES].some((i) => idle(i) && !w.messes.list.some((m) => MESSES[m.kind]!.who.includes(i) && m.by < 0)), 25);
  }
}
function* pinata(c: Crew, a: Who): Gen {
  yield* c.stackAt(a, { x: FEST.pinata.x, z: FEST.pinata.z - 0.4 });
  for (let k = 0; k < 6 && c.w.pranks.pinata < 0; k++) { yield* c.grabLabel(a, "Whack piñata", 2); yield* c.wait(a, 0.3); }
  yield* c.unstack();
}

const J = (id: PrankId, at: () => P, run: Job["run"], o: Partial<Job> = {}): [PrankId, Job] => [id, { id, at, run, ...o }];
const xz = (p: P) => () => ({ x: p.x, z: p.z });
export const JOBS = Object.fromEntries([
  J("snack", () => ({ x: LAYOUT.first_guest[0], z: LAYOUT.first_guest[1] }), snack, { story: true }),
  J("wish", xz(FOUNTAIN), wish, { story: true, duo: true }),
  J("hat", xz(CAROUSEL), hat, { story: true, secs: 200 }),
  J("lost", xz(COAT_HOOK), (c, a) => fetchCoat(c, a), { story: true }),
  J("ticket", xz(TICKET_WINDOW), ticket, { story: true, duo: true, secs: 300 }),
  J("ride", xz(OPERATOR), ride, { story: true, duo: true, secs: 200 }),
  J("duck", xz(DUCKS), duck), J("rings", xz(TOSS), rings), J("striker", xz(STRIKER), striker), J("moles", xz(MOLES), moles),
  J("brake", xz(FERRIS), brake, { duo: true, secs: 260, ready: (c) => c.w.att.ridePower.ferris }),
  J("jackpot", xz({ x: JACKPOT.x, z: JACKPOT.z }), jackpot, { duo: true, secs: 200, ready: (c) => c.w.att.ridePower.drop }),
  J("cameras", xz(DESK), cameras, { duo: true, ready: (c) => c.w.att.lights }),
  J("door", xz(CASH), door, { duo: true, secs: 200 }),
  J("seesaw", () => ({ x: SEESAW.at[0], z: SEESAW.at[1] }), seesaw, { duo: true }),
  J("bucket", () => ({ x: BACKLOT.loft[0], z: BACKLOT.loft[1] }), bucket, { duo: true, secs: 200 }),
  J("blackout", xz(BREAKER), blackout, { duo: true, secs: 200 }),
  J("hangry", xz(STOCK), hangry, { ready: (c) => between(hour(c), 11.2, 13) || between(hour(c), 17.2, 18.6), secs: 200 }),
  J("stuck", xz(RIDE_BOXES.ferris), stuckTop, { ready: (c) => c.w.att.ridePower.ferris }),
  J("sewer", xz({ x: 22, z: 4 }), sewer, { secs: 300, ready: (c) => c.w.att.keysDropped || (c.w.att.stock !== 0 && c.w.fest.duty !== "seated" && c.w.fest.duty !== "walk") }),
  J("snatch", () => OWL.supports[0], snatch), J("skydrop", xz(BINS), skydrop), J("joyride", () => OWL.station, joyride, { secs: 180 }),
  J("monkeys", () => ({ x: ZOO.monkeys.x, z: ZOO.monkeys.frontZ + 2 }), monkeys),
  J("penguins", xz(ZOO.poolGate), penguins, { ready: (c) => between(hour(c), 10.45, 11.5) || between(hour(c), 15.45, 16.5), secs: 220 }),
  J("tagged", xz(ZOO.vetCart), tagged, { secs: 200 }),
  J("bear", xz(ZOO.bearGate), bear, { duo: true, secs: 260, ready: (c) => c.w.zoo.bear.mode === "home" }),
  J("pinata", xz(FEST.pinata), pinata, { duo: true, ready: (c) => c.w.fest.pinata >= 0 }),
  J("dunk", xz(FEST.target), dunk, { ready: (c) => c.w.fest.duty === "seated" || c.w.fest.duty === "wet" || (c.w.fest.duty === "walk") }),
  J("cotton", xz(FEST.cart), cotton, { secs: 260, ready: (c) => c.w.att.lights }),
  J("fireworks", xz(FEST.fuse), fireworks, { ready: (c) => c.w.fest.rockets }),
  J("foam", xz(FOUNTAIN), foam, { secs: 240, ready: (c) => (messOf(c.w, "overflow")?.foam !== undefined || messOf(c.w, "overflow") !== undefined || canStart(c.w, "overflow")) && (canStart(c.w, "ketchup") || c.w.crew.some((q) => q.cart && q.soap)) }),
  J("popcorn", xz(LID), popcorn, { duo: true, secs: 160, ready: (c) => c.w.att.lights && canStart(c.w, "popcorn") }),
  J("busy", xz(FOUNTAIN), busy, { duo: true, secs: 300, ready: (c) => c.w.att.closed === 0 }),
  J("rats", xz(BINS), rats, { ready: (c) => c.w.att.sewerOpen && c.w.att.stock !== 0 }),
]) as Record<PrankId, Job>;
export const STORY: PrankId[] = ["snack", "wish", "hat", "lost", "ticket", "ride"];
export const SIDE_IDS = (Object.keys(JOBS) as PrankId[]).filter((id) => !JOBS[id].story);
