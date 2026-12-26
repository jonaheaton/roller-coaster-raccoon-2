// What happens in Wildside Zoo each tick, and what Grab and Chitter do there (see zoo.ts for the
// layout and the state). Pure and deterministic: randomness comes from the world's RNG.
import type { World, Carrier } from "./world";
import { dist, dropFood, isFood, navTo, pay, rand, stackRole, startleAt, VAN_STOPS } from "./world";
import { ZOO, feedingNow, inPen, inYard } from "./zoo";
import { FOOD_COURT } from "./attractions";
import { has, stow, unstow } from "./pockets";
import { fatan2, fcos, fsin } from "./fmath";
import type { Tunables } from "./tunables";

type Clock = { tick: number; t: Tunables; w: { clock?: { shift: number } } };
const FOUNTAIN = { x: 0, z: 5 };
const note = (w: World, text: string, tick: number, secs: number, t: Tunables) => { w.note = { text, until: tick + Math.round(secs * t.ticksPerSecond) }; };
const toward = (o: { x: number; z: number }, tx: number, tz: number, step: number) => {
  const d = dist(o.x, o.z, tx, tz);
  if (d <= step) { o.x = tx; o.z = tz; return true; }
  o.x += ((tx - o.x) / d) * step; o.z += ((tz - o.z) / d) * step; return false;
};

export function stepZoo(w: World, raccoons: Carrier[], clock: Clock, remote: boolean) {
  const z = w.zoo, t = clock.t, tick = clock.tick, tps = t.ticksPerSecond;
  if (!z) return;
  if (z.monkeyCool > 0) z.monkeyCool--;
  if (z.monkeyShriek > 0) z.monkeyShriek--;
  if (z.noteCool > 0) z.noteCool--;
  // Holding the bolt lever means staying at it.
  if (z.leverBy >= 0) { const r = raccoons[z.leverBy]; if (!r || r.caught || r.sewer || dist(r.x, r.z, ZOO.lever.x, ZOO.lever.z) > 0.9 || r.y > 0.6) z.leverBy = -1; }
  stepPenguins(w, raccoons, clock, remote);
  if (!remote && z.bear.mode === "home" && z.penguins.every((p) => p.mode === "home")) for (const g of w.guards) g.cue = "";
  stepBear(w, raccoons, tick, t, remote);
  if (remote) return;
  // The keeper's keycard in a pocket: walk up to the yard gate and it opens (once each time you come up to it, so it can be shut again).
  raccoons.forEach((r, i) => {
    if (!has(r, "keycard") || r.caught || r.sewer || stackRole(w, r.id) || !near(r, ZOO.yardGate)) { z.cardAt[i] = 0; return; }
    if (z.cardAt[i] > 0) { if (z.cardAt[i] > 1) z.cardAt[i]--; return; }
    z.cardAt[i] = Math.round(t.gate_unlock_pause * tps);
    if (!z.gates.yardgate && !inYard(r.x, r.z)) unlockYard(w, tick, t); else z.cardAt[i] = 1;
  });
  // Feeding time: the keeper leaves a bucket of fish by the pool gate (and takes it away again after).
  const feeding = feedingNow(clock);
  if (feeding && !z.feeding) {
    z.feeding = true;
    if (!w.items.some((it) => it.kind === "fish") && !raccoons.some((r) => r.holding === "fish") && z.penguins.every((p) => p.mode === "home")) {
      dropFood(w, "fish", ZOO.bucketSpot.x, 0, ZOO.bucketSpot.z, 0, 0, 0, false);
      note(w, "Penguin feeding time! A keeper left a bucket of fish by the penguin pool…", tick, 3.5, t);
    }
  } else if (!feeding && z.feeding) {
    z.feeding = false;
    const i = w.items.findIndex((it) => it.kind === "fish" && dist(it.x, it.z, ZOO.bucketSpot.x, ZOO.bucketSpot.z) < 0.5);
    if (i >= 0) w.items.splice(i, 1); // nobody took it: the keeper fetches it back
  }
  void tps;
}

// ---------- penguins ----------
function stepPenguins(w: World, raccoons: Carrier[], clock: Clock, remote: boolean) {
  const z = w.zoo, t = clock.t, tick = clock.tick, tps = t.ticksPerSecond;
  const holder = raccoons.findIndex((r) => r.holding === "fish" && !r.caught && !r.sewer);
  const fishItem = w.items.find((it) => it.kind === "fish" && !it.flying);
  const P = z.penguins, home = P.every((p) => p.mode === "home");
  // Lay the trail: the penguins walk exactly where the carrier walked.
  if (holder >= 0) {
    const r = raccoons[holder], last = z.trail[z.trail.length - 1];
    if (r.y < 0.4 && r.grounded && (!last || dist(last[0], last[1], r.x, r.z) > 0.6) && z.trail.length < 900) z.trail.push([r.x, r.z]);
  }
  // Out they come: the pool gate is open and someone with the fish bucket is nearby.
  if (!remote && home && holder >= 0 && z.gates.poolgate && dist(raccoons[holder].x, raccoons[holder].z, ZOO.poolGate.x, ZOO.poolGate.z) < t.penguin_follow_range) {
    const r = raccoons[holder];
    z.trail = [[ZOO.poolGateIn.x, ZOO.poolGateIn.z], [ZOO.poolGateOut.x, ZOO.poolGateOut.z], [r.x, r.z]];
    P.forEach((p) => { p.mode = "follow"; p.i = 0; });
    note(w, "The penguins smell the fish. Here they come, in a line!", tick, 3, t);
  }
  const step = t.penguin_speed / tps;
  const end = z.trail.length - 1;
  P.forEach((p, k) => {
    if (p.mode === "home") {
      // Pottering about the pool.
      if (toward(p, p.tx, p.tz, (0.7 / tps)) && !remote && rand(w) < 0.02) { p.tx = ZOO.pool.x + (rand(w) - 0.5) * ZOO.pool.rx * 1.3; p.tz = ZOO.pool.z + (rand(w) - 0.5) * ZOO.pool.rz * 1.2; }
      p.f = fatan2(p.tx - p.x, p.tz - p.z);
      return;
    }
    if (!remote && (p.mode === "follow" || p.mode === "eat")) {
      if (holder < 0) p.mode = fishItem ? "eat" : "back";
      else if (p.mode === "eat") p.mode = "follow";
    }
    if (p.mode === "follow" || p.mode === "eat") {
      // Along the trail, keeping a penguin's length behind the one in front.
      const want = Math.max(0, end - (p.mode === "eat" ? k : (k + 1) * 2));
      const behind = want - p.i;
      if (p.i < want) {
        const q = z.trail[p.i + 1];
        if (toward(p, q[0], q[1], behind > 6 ? step * 1.7 : step)) p.i++;
        p.f = fatan2(q[0] - p.x, q[1] - p.z);
      } else if (p.mode === "eat" && fishItem) {
        const tx = fishItem.x + fsin(k * 1.6) * 0.45, tz = fishItem.z + fcos(k * 1.6) * 0.45;
        toward(p, tx, tz, step); p.f = fatan2(fishItem.x - p.x, fishItem.z - p.z);
      }
      return;
    }
    if (p.mode === "back" || p.mode === "wait") {
      // Home the way they came; they wait outside if the pool gate has been shut.
      if (p.i <= 1 && !z.gates.poolgate) { p.mode = "wait"; return; }
      p.mode = "back";
      if (p.i <= 0) { if (toward(p, ZOO.pool.x + (k - 1.5) * 0.9, ZOO.pool.z, step)) { p.mode = "home"; p.tx = p.x; p.tz = p.z; } return; }
      const q = z.trail[p.i - 1];
      if (toward(p, q[0], q[1], step)) p.i--;
      p.f = fatan2(q[0] - p.x, q[1] - p.z);
    }
  });
  if (remote) return;
  // Eating: once they're all round the bucket, the fish are gone in a few seconds.
  if (fishItem && holder < 0 && P.every((p) => p.mode === "eat" && dist(p.x, p.z, fishItem.x, fishItem.z) < 1.2)) {
    fishItem.age = Math.max(fishItem.age, 0);
    z.eat = (z.eat ?? 0) + 1;
    if (z.eat > t.penguin_eat_time * tps) { w.items.splice(w.items.indexOf(fishItem), 1); z.eat = 0; P.forEach((p) => (p.mode = "back")); }
  } else z.eat = 0;
  if (P.every((p) => p.mode === "home")) z.trail = [];
  // The parade reaches the fountain.
  const out = P.filter((p) => p.mode !== "home");
  if (out.length && out.some((p) => (p.mode === "follow" || p.mode === "eat") && dist(p.x, p.z, FOUNTAIN.x, FOUNTAIN.z) < 7)) {
    if (w.pranks.penguins < 0) { pay(w, "penguins", tick, t.penguin_coins, holder >= 0 ? holder : w.payBy); note(w, "A penguin parade round the fountain! Guests stop and stare.", tick, 3, t); }
  }
  // Officers who see penguins loose go to shoo them (a moving distraction). Guests stop to look.
  if (out.length && tick % Math.round(1.5 * tps) === 0) {
    const lead = out[0];
    for (const g of w.guards) {
      if (g.mode !== "patrol" && g.mode !== "return" && g.mode !== "pause" && g.mode !== "search") continue;
      if (dist(g.x, g.z, lead.x, lead.z) > t.penguin_notice_radius) continue;
      g.mode = "investigate"; g.tx = lead.x; g.tz = lead.z; g.path = []; g.navTick = 0; g.cue = "penguins"; w.ev.herds++;
    }
  }
}

// ---------- the bear ----------
function stepBear(w: World, raccoons: Carrier[], tick: number, t: Tunables, remote: boolean) {
  const z = w.zoo, B = z.bear, tps = t.ticksPerSecond, sp = t.bear_speed / tps;
  if (remote) return; // the host moves him (the guest sees him in the snapshots)
  switch (B.mode) {
    case "home": {
      if (z.gates.beargate) { B.mode = "exit"; B.timer = 0; note(w, "The bolt's up and the gate swings open… Bruno the bear ambles out, nose twitching.", tick, 4, t); w.ev.bearOut++; break; }
      // Ambling round his pit.
      if (toward(B, B.tx, B.tz, 0.5 / tps) && rand(w) < 0.01) { const a = rand(w) * 2 * Math.PI, r = rand(w) * (ZOO.bear.r - 2); B.tx = ZOO.bear.x + Math.cos(a) * r; B.tz = ZOO.bear.z + Math.sin(a) * r; }
      B.facing = fatan2(B.tx - B.x, B.tz - B.z);
      break;
    }
    case "exit": {
      const g = B.timer === 0 ? ZOO.bearGateIn : ZOO.bearGateOut;
      B.facing = fatan2(g.x - B.x, g.z - B.z);
      if (toward(B, g.x, g.z, sp)) { if (B.timer === 0) B.timer = 1; else { B.mode = "out"; B.out = Math.round(t.bear_free_time * tps); B.path = []; B.navTick = 0; } }
      break;
    }
    case "out": case "raid": {
      if (--B.out <= 0) { B.mode = "back"; B.path = []; B.navTick = 0; break; }
      // Food on the ground nearby? Straight for it. Otherwise his nose leads to the food court.
      let food = null as null | { x: number; z: number; id: number };
      for (const it of w.items) if (isFood(it.kind) && !it.flying && dist(it.x, it.z, B.x, B.z) < t.bear_smell && (!food || dist(it.x, it.z, B.x, B.z) < dist(food.x, food.z, B.x, B.z))) food = it;
      const tx = food ? food.x : FOOD_COURT.x, tz = food ? food.z : FOOD_COURT.z;
      if (food && dist(food.x, food.z, B.x, B.z) < 1.0) { w.items.splice(w.items.findIndex((it) => it.id === food!.id), 1); B.timer = Math.round(t.bear_eat_time * tps); B.mode = B.mode === "raid" ? "raid" : "eat"; w.ev.bearSnacks++; break; }
      if (B.timer > 0) { B.timer--; break; } // still munching
      if (dist(B.x, B.z, tx, tz) > (food ? 0.6 : 1.2)) navTo(B, tx, tz, t.bear_speed, tps);
      if (B.mode === "out" && dist(B.x, B.z, FOOD_COURT.x, FOOD_COURT.z) < 4) {
        B.mode = "raid";
        w.att.closed = Math.max(w.att.closed, Math.round((t.bear_raid_time + 8) * tps)); w.att.till = false;
        pay(w, "bear", tick, t.bear_coins, w.payBy >= 0 ? w.payBy : 0);
        note(w, "THE BEAR IS IN THE FOOD COURT! Everyone runs; the snack stand is left unattended…", tick, 4.5, t);
        B.out = Math.min(B.out, Math.round(t.bear_raid_time * tps));
      }
      // Guests flee; the officers chase him round the park.
      if (tick % 10 === 0) for (const gu of w.guests) if (dist(gu.x, gu.z, B.x, B.z) < t.bear_panic_radius) startleAt(w, gu, B.x, B.z, t);
      if (tick % Math.round(2 * tps) === 0) for (const g of w.guards) {
        if (g.mode === "chase" || g.mode === "bag" || g.mode === "slip") continue;
        g.mode = "investigate"; g.tx = B.x; g.tz = B.z; g.path = []; g.navTick = 0; g.cue = "bear";
      }
      break;
    }
    case "eat": { if (--B.timer <= 0) B.mode = "out"; if (--B.out <= 0) B.mode = "back"; break; }
    case "back": {
      if (navTo(B, ZOO.bearGateOut.x, ZOO.bearGateOut.z, t.bear_speed, tps) || dist(B.x, B.z, ZOO.bearGateOut.x, ZOO.bearGateOut.z) < 0.6) { B.mode = "enter"; B.timer = 0; }
      break;
    }
    case "enter": {
      const g = B.timer === 0 ? ZOO.bearGateIn : { x: ZOO.bear.x, z: ZOO.bear.z };
      B.facing = fatan2(g.x - B.x, g.z - B.z);
      if (toward(B, g.x, g.z, sp)) {
        if (B.timer === 0) { B.timer = 1; z.gates.beargate = false; note(w, "Bruno ambles home, full. A keeper bolts the gate behind him.", tick, 3, t); }
        else { B.mode = "home"; B.tx = B.x; B.tz = B.z; }
      }
      break;
    }
  }
  void raccoons;
}

function unlockYard(w: World, tick: number, t: Tunables) {
  w.zoo.gates.yardgate = true; w.ev.unlocks++;
  note(w, "Beep. The keeper's keycard: the keepers' yard is open.", tick, 3, t);
}

// ---------- Grab and Chitter ----------
type R = Carrier;
const near = (r: R, p: { x: number; z: number }, d = 1.0) => dist(r.x, r.z, p.x, p.z) <= d && r.y < 0.8;

/** What Grab would do here, for the button label (null: nothing zoo-ish). */
export function zooLabel(w: World, r: R, t: Tunables): string | null {
  const z = w.zoo;
  if (!z || r.caught || r.sewer) return null;
  if (near(r, ZOO.lever, 0.9)) return z.leverBy === r.id ? "Let go" : "Hold lever";
  if (near(r, ZOO.bearGate, 1.6) && !z.gates.beargate && z.bear.mode === "home") return "Lift latch";
  if (near(r, ZOO.yardGate) && z.cardAt[r.id] > 1) return "Unlock"; // (it just has)
  if (near(r, ZOO.yardGate)) return inYard(r.x, r.z) ? (z.gates.yardgate ? "Shut gate" : "Open gate") : z.gates.yardgate ? "Shut gate" : has(r, "keycard") ? "Unlock" : "Locked";
  if (near(r, ZOO.penDoor)) return z.gates.pendoor ? "Shut door" : "Lift latch";
  if (near(r, ZOO.poolGate)) return z.gates.poolgate ? "Shut gate" : "Open gate";
  if (!z.cardTaken && near(r, ZOO.clipboard, t.clipboard_reach) && !has(r, "keycard")) return "Keycard";
  if (near(r, ZOO.vetCart, 1.2) && !has(r, "tag")) return "Ear tag";
  return null;
}

/** Grab at the zoo's levers, gates and the vet cart. True if it did something. */
export function zooGrab(w: World, r: R, tick: number, t: Tunables): boolean {
  const z = w.zoo;
  if (!z || r.caught || r.sewer) return false;
  if (near(r, ZOO.lever, 0.9)) {
    z.leverBy = z.leverBy === r.id ? -1 : r.id;
    if (z.leverBy === r.id) note(w, "Holding the bolt lever up. The bear gate is unbolted… while you hold on.", tick, 3, t);
    return true;
  }
  if (near(r, ZOO.bearGate, 1.6) && !z.gates.beargate && z.bear.mode === "home") {
    if (z.leverBy >= 0 && z.leverBy !== r.id) { z.gates.beargate = true; w.payBy = r.id; return true; }
    if (z.noteCool <= 0) { note(w, "Bolted shut. The bolt is worked from inside the keepers' yard (a lever someone has to hold up).", tick, 3.5, t); z.noteCool = Math.round(3 * t.ticksPerSecond); }
    return true;
  }
  if (near(r, ZOO.yardGate) && z.cardAt[r.id] > 1) return true; // (the card has just opened it: a tap meant for that doesn't shut it)
  if (near(r, ZOO.yardGate)) {
    if (inYard(r.x, r.z) || z.gates.yardgate) { z.gates.yardgate = !z.gates.yardgate; return true; }
    if (has(r, "keycard")) { unlockYard(w, tick, t); return true; }
    if (has(r, "keys")) { if (z.noteCool <= 0) { note(w, "None of Dale's keys fit: the keepers use a keycard.", tick, 3, t); z.noteCool = Math.round(3 * t.ticksPerSecond); } return true; }
    if (z.noteCool <= 0) { note(w, "KEEPERS ONLY. Locked from outside; there's a latch on the inside.", tick, 3, t); z.noteCool = Math.round(3 * t.ticksPerSecond); }
    return true;
  }
  if (near(r, ZOO.penDoor)) {
    const wasShut = !z.gates.pendoor;
    z.gates.pendoor = !z.gates.pendoor;
    if (wasShut && inPen(r.x, r.z)) note(w, "Raccoon paws fit through the bars: the pen latch lifts from inside.", tick, 3, t);
    return true;
  }
  if (near(r, ZOO.poolGate)) { z.gates.poolgate = !z.gates.poolgate; return true; }
  if (!z.cardTaken && near(r, ZOO.clipboard, t.clipboard_reach) && !has(r, "keycard")) {
    stow(r, "keycard"); z.cardTaken = true;
    note(w, "The keeper's keycard, clipped to the vet's clipboard. It opens the keepers' yard.", tick, 3.5, t);
    return true;
  }
  if (near(r, ZOO.vetCart, 1.2) && !has(r, "tag")) {
    stow(r, "tag");
    note(w, "A zoo ear tag. Animal control brings tagged animals back to the zoo, not the alley…", tick, 3.5, t);
    return true;
  }
  return false;
}

/** Chitter at the monkey house: the monkeys go bananas and pelt the path with peels. */
export function zooChitter(w: World, r: R, tick: number, t: Tunables) {
  const z = w.zoo, M = ZOO.monkeys, tps = t.ticksPerSecond;
  if (!z || r.y > 1.5 || Math.abs(r.x - M.x) > M.w / 2 + 2 || r.z < M.frontZ || r.z > M.frontZ + 4.5) return;
  if (z.monkeyCool > 0) return;
  z.monkeyCool = Math.round(t.monkey_cooldown * tps); z.monkeyShriek = Math.round(2.5 * tps);
  const T = 0.75; // seconds in the air
  for (let k = 0; k < t.monkey_peels; k++) {
    const x0 = M.x + (k - (t.monkey_peels - 1) / 2) * 1.5, y0 = 2.4, z0 = M.frontZ + 0.2;
    const tx = r.x + (rand(w) - 0.5) * 3, tz = r.z + 0.5 + rand(w) * 1.5;
    dropFood(w, "peel", x0, y0, z0, (tx - x0) / T, (t.item_gravity * T * T / 2 - y0) / T, (tz - z0) / T, true);
    w.items[w.items.length - 1].age = -Math.round(0.8 * tps); // nobody catches these
  }
  w.ev.peels += t.monkey_peels;
  pay(w, "monkeys", tick, t.monkey_coins, r.id);
  note(w, "OOK OOK EEEK! The monkeys go bananas and pelt the path with peels.", tick, 3, t);
}

/** Caught wearing an ear tag: the van takes you to the zoo's quarantine pen, not the alley. */
export function tagCatch(w: World, r: R) { if (w.zoo && unstow(r, "tag")) w.zoo.tagged[r.id] = true; }
export function tagRelease(w: World, r: R, tick: number, t: Tunables): number {
  const z = w.zoo;
  if (!z || !z.tagged[r.id]) return -1;
  z.tagged[r.id] = false;
  r.x = ZOO.penCentre.x; r.z = ZOO.penCentre.z;
  pay(w, "tagged", tick, t.tagged_coins, r.id);
  note(w, "Tagged animal returned to the zoo! The van drops you in the quarantine pen… inside the keepers' yard.", tick, 4, t);
  return VAN_STOPS.length - 1; // the zoo's service gate
}
