// The Mischief button (docs/MESSING-ABOUT.md, section 1). It always does something, and says what in a word or two. In order:
//   1. Chitter, where only a chitter will do: a partner in an officer's sack, Mr. Pembrook and his hat, the zoo's monkeys, any stack
//   2. a snack goes to work: the fart
//   3. what you're holding, if there's somebody right in front to do it to
//   4. the nearest thing to mess with (props.ts), and the food-court bins (messes.ts)
//   5. what you're holding, whatever's about
//   6. a guest: their laces, or their hat if you can reach it
//   7. Chitter
// One raccoon can do every one of them alone. Holding the button down is Chitter anywhere (input/input.ts). Host only, except the label.
import { type Carrier, type Guest, type Thing, type World, angDiff, dist, dropFood, isFood, rand, slipGuest, stackRole, standSpot, startleGuest } from "./world";
import { type Prop, type Spot, KINDS, edgeDist, jiggle, propInReach, racket, sendGuest, shove, spill, wordFor } from "./props";
import { canTip, tipBins } from "./messes";

import { ZOO } from "./zoo";
import { fatan2, fcos, fsin, fsqrt } from "./fmath";
import { itemReach, supportAt } from "./geom";
import type { Tunables } from "./tunables";

/** Which guests wear a hat worth pinching (by look), and which of those are small enough to reach from the ground. */
const HATS = new Set([0, 3, 4, 5]), SMALL = new Set([3]);
/** Things that lie about in the first area to be picked up and used; there's a new one a while after the last has gone. */
export const STUFF: { kind: Thing; x: number; z: number }[] = [
  { kind: "drink", x: 3.9, z: 39.9 }, { kind: "drink", x: -5.4, z: 22 }, { kind: "drink", x: 5.6, z: 8 }, { kind: "drink", x: 13, z: -9.4 },
  { kind: "ketchup", x: 8.7, z: 35.6 }, { kind: "ketchup", x: -4.9, z: 14.6 }, { kind: "ketchup", x: 5.3, z: -10 },
];

type Act =
  | { do: "chitter" } | { do: "fart" } | { do: "bins" } | { do: "prop"; p: Prop | Spot }
  | { do: "laces" | "hat"; gu: Guest } | { do: "use"; use: Use; at?: { x: number; z: number } };
type Use = "eat" | "throw" | "squirt" | "wear" | "frisbee" | "boo" | "squeak" | "jingle" | "flash" | "slap" | "clatter" | "bubbles";
const THROWN = new Set<Thing>(["corndog", "icecream", "popcorn", "ball", "acorn", "ring", "peel"]);
/** What each thing does with nobody in particular in front of you. */
const USES: Partial<Record<Thing, [Use, string]>> = {
  corndog: ["eat", "Eat"], icecream: ["eat", "Eat"], popcorn: ["eat", "Eat"], drink: ["squirt", "Squirt"], ketchup: ["squirt", "Squirt"], hat: ["frisbee", "Frisbee"], cap: ["wear", "Wear"],
  coat: ["boo", "Boo!"], ball: ["throw", "Throw"], acorn: ["throw", "Throw"], ring: ["throw", "Throw"], peel: ["throw", "Throw"], duck: ["squeak", "Squeak"], keys: ["jingle", "Jingle"],
  keycard: ["flash", "Flash it"], tag: ["jingle", "Jangle"], fish: ["slap", "Slap"], toolbox: ["clatter", "Clatter"], soap: ["bubbles", "Bubbles"],
};
type P = { x: number; z: number };

/** Somebody right in front, within d. */
function ahead(w: World, r: Carrier, d: number, spread: number): P | null {
  let best: P | null = null, bd = d;
  const look = (q: P) => { const k = dist(q.x, q.z, r.x, r.z); if (k < bd && k > 0.2 && Math.abs(angDiff(fatan2(q.x - r.x, q.z - r.z), r.facing)) < spread) { bd = k; best = q; } };
  for (const gu of w.guests) if (gu.startled === 0) look(gu);
  for (const g of w.guards) if (g.mode !== "slip" && g.mode !== "dunk") look(g);
  look(w.owner); w.crew.forEach(look);
  return best;
}
/** Where nothing but a chitter will do. */
export function mustChitter(w: World, r: Carrier, t: Tunables): boolean {
  if (stackRole(w, r.id) || r.sewer || r.ride) return true;
  if (w.guards.some((g) => g.mode === "bag" && g.target !== r.id && dist(g.x, g.z, r.x, r.z) <= t.rescue_radius)) return true;
  const o = w.owner; if (w.pranks.hat < 0 && o.hat && !r.holding && (o.mode === "stroll" || o.mode === "pause") && dist(o.x, o.z, r.x, r.z) <= t.mischief_pembrook_range) return true;
  const M = ZOO.monkeys; return w.pranks.monkeys < 0 && Math.abs(r.x - M.x) <= M.w / 2 + 2 && r.z >= M.frontZ && r.z <= M.frontZ + 4.5;
}
function choose(w: World, r: Carrier, t: Tunables): [Act, string] {
  if (mustChitter(w, r, t)) return [{ do: "chitter" }, ""];
  if (r.gas) return [{ do: "fart" }, "Fart"];
  const h = r.holding, use = h ? USES[h] : undefined;
  if (h) {
    const far = THROWN.has(h) || (h === "cap" && r.wear) || h === "hat", at = far ? ahead(w, r, t.mischief_aim_range, 0.45) : use?.[0] === "squirt" ? ahead(w, r, t.squirt_range, 0.6) : h === "fish" || h === "coat" ? ahead(w, r, 1.7, 1) : null;
    if (at) return far ? [{ do: "use", use: h === "hat" || h === "cap" ? "frisbee" : "throw", at }, h === "hat" || h === "cap" ? "Frisbee" : "Throw"] : [{ do: "use", use: use![0], at }, use![1]];
  }
  if (canTip(w, r, t)) return [{ do: "bins" }, "Tip bins"];
  const p = propInReach(w, r, t); if (p) return [{ do: "prop", p }, wordFor(p)];
  if (use) return h === "cap" && r.wear ? [{ do: "use", use: "frisbee" }, "Frisbee"] : [{ do: "use", use: use[0] }, use[1]];
  let best: Guest | null = null, bd = t.mischief_guest_reach, hat = false;
  for (const gu of w.guests) {
    const d = dist(gu.x, gu.z, r.x, r.z); if (d >= bd || gu.startled > 0 || r.y > 2) continue;
    const pinch = !h && !gu.bare && HATS.has(gu.look % 6) && (SMALL.has(gu.look % 6) || r.y > 0.4);
    if (!pinch && (gu.laces || r.y > 0.6)) continue;
    best = gu; bd = d; hat = pinch;
  }
  if (best) return hat ? [{ do: "hat", gu: best }, "Pinch hat"] : [{ do: "laces", gu: best }, "Untie laces"];
  return [{ do: "chitter" }, ""];
}
/** What the Mischief button would do from here, in a word or two; null when it's a plain Chitter. */
export const mischiefLabel = (w: World, r: Carrier, t: Tunables): string | null => choose(w, r, t)[1] || null;

const secs = (n: number, t: Tunables) => Math.round(n * t.ticksPerSecond);
/** Everyone within d turns to look (nobody drops anything, and nobody calls an officer). */
function lookHere(w: World, x: number, z: number, d: number, t: Tunables, long = 1.2) { for (const gu of w.guests) if (gu.startled === 0 && gu.pointing === 0 && dist(gu.x, gu.z, x, z) < d) { gu.wait = Math.max(gu.wait, secs(long, t)); gu.facing = fatan2(x - gu.x, z - gu.z); } }

/** Press Mischief. Returns true if there's nothing for it but to chitter. */
export function mischief(w: World, r: Carrier, tick: number, t: Tunables): boolean {
  const [act] = choose(w, r, t);
  if (act.do === "chitter") return true;
  if (tick - r.misT < secs(t.mischief_gap, t)) return false;
  r.misT = tick; r.misK = act.do === "use" ? act.use : act.do; w.ev.mischiefs++;
  const fx = fsin(r.facing), fz = fcos(r.facing);
  switch (act.do) {
    case "fart": fart(w, r, tick, t); break;
    case "bins": tipBins(w, r, tick, t); break;
    case "prop": mess(w, r, act.p, tick, t); break;
    case "laces": act.gu.laces = secs(1 + rand(w) * 1.5, t); break;
    case "hat": act.gu.bare = true; r.holding = "cap"; startleGuest(w, act.gu, r.x, r.z, t); w.ev.pinched++; break;
    case "use": {
      const h = r.holding!, at = act.at, tx = at ? at.x - r.x : fx, tz = at ? at.z - r.z : fz, d = fsqrt(tx * tx + tz * tz) || 1, ux = tx / d, uz = tz / d;
      switch (act.use) {
        case "eat": r.holding = null; r.gas = true; w.ev.eats++; break;
        case "wear": r.holding = null; r.wear = true; break;
        case "throw": case "frisbee": {
          const flat = act.use === "frisbee", v = flat ? t.frisbee_speed : t.throw_speed, up = flat ? 2 : at ? Math.max(1, (t.item_gravity * d) / v / 2 + 0.6) : t.throw_up;
          dropFood(w, h, r.x + ux * 0.3, r.y + 0.6, r.z + uz * 0.3, ux * v, up, uz * v, true);
          Object.assign(w.items[w.items.length - 1], { age: -12, by: r.id, aimed: true }); r.holding = null; w.ev.throws++; break;
        }
        case "squirt": squirt(w, r, h, ux, uz, tick, t); break;
        case "slap": case "boo": for (const gu of w.guests) if (gu.startled === 0 && dist(gu.x, gu.z, r.x, r.z) < (act.use === "boo" ? 3 : 1.7) && (act.use === "boo" || Math.abs(angDiff(fatan2(gu.x - r.x, gu.z - r.z), r.facing)) < 1.2)) { startleGuest(w, gu, r.x, r.z, t); if (act.use === "boo") sendGuest(gu, gu.x * 2 - r.x, gu.z * 2 - r.z, 1.5, 2, t); } break;
        case "squeak": case "flash": lookHere(w, r.x, r.z, 6, t); break;
        case "jingle": lookHere(w, r.x, r.z, 6, t); break;
        case "clatter": lookHere(w, r.x, r.z, 7, t); racket(w, r.x, r.z, 9, tick, t); break;
        case "bubbles": lookHere(w, r.x, r.z, 7, t, 2.5); break;
      }
    }
  }

  return false;
}

/** Squirt what's in the bottle: whoever's in front gets it, an officer stops to wipe their face, and ketchup leaves a slippery splat. */
function squirt(w: World, r: Carrier, kind: Thing, ux: number, uz: number, tick: number, t: Tunables) {
  const a = fatan2(ux, uz), hit = (q: P) => dist(q.x, q.z, r.x, r.z) < t.squirt_range && Math.abs(angDiff(fatan2(q.x - r.x, q.z - r.z), a)) < 0.6;
  for (const gu of w.guests) if (gu.startled === 0 && hit(gu)) startleGuest(w, gu, r.x, r.z, t);
  for (const g of w.guards) if (hit(g) && !["slip", "dunk", "brawl", "bag"].includes(g.mode)) { g.mode = "slip"; g.timer = secs(t.squirt_wipe_time, t); g.target = -1; g.cue = "squirt"; g.path = []; g.navTick = 0; }
  if (kind === "ketchup") { const p = itemReach(r.x, r.z, r.x + ux * 1.7, r.z + uz * 1.7, r.y + 0.1, t); if (supportAt(p.x, p.z, 0.3, t) < 0.05 && w.props.filter((q) => q.kind === "splat").length < 5) spill(w, "splat", p.x, p.z, 1, r.id, 0, 0, a); }
  r.left = r.left > 0 ? r.left - 1 : t.squirts - 1; if (r.left <= 0) { r.left = 0; r.holding = null; } // (empty)
  w.ev.sprays++; void tick;
}

/** Everyone close by clears off, holding their nose. Officers too, chase or no chase. */
function fart(w: World, r: Carrier, tick: number, t: Tunables) {
  r.gas = false; w.ev.farts++;
  spill(w, "fart", r.x, r.z, 3, r.id);
  const away = (q: P, far: number) => { const d = dist(q.x, q.z, r.x, r.z), a = d > 0.05 ? fatan2(q.x - r.x, q.z - r.z) : r.facing; return standSpot(q.x + fsin(a) * far, q.z + fcos(a) * far); };
  for (const gu of w.guests) if (gu.startled === 0 && dist(gu.x, gu.z, r.x, r.z) < t.fart_radius) { const p = away(gu, 4.5); sendGuest(gu, p.x, p.z, t.fart_time, 1.9, t); gu.pointing = 0; }
  for (const g of w.guards) {
    if (["slip", "dunk", "brawl", "bag"].includes(g.mode) || dist(g.x, g.z, r.x, r.z) > t.fart_radius) continue;
    const p = away(g, 6); g.mode = "investigate"; g.tx = p.x; g.tz = p.z; g.path = []; g.navTick = 0; g.target = -1; g.stuck = 0; g.sus = [0, 0]; g.cue = "fart"; g.grace[r.id] = Math.max(g.grace[r.id], secs(t.fart_time, t));
  }
  void tick;
}

/** The thing beside you gets it. */
function mess(w: World, r: Carrier, p: Prop | Spot, tick: number, t: Tunables) {
  const d = dist(p.x, p.z, r.x, r.z), to = d > 0.05 ? fatan2(p.x - r.x, p.z - r.z) : r.facing, spec = KINDS[p.kind];
  if (!spec.fixed) { // off it goes: the way you're facing, if you're facing it at all
    const a = Math.abs(angDiff(to, r.facing)) < 1.2 ? r.facing : to; r.facing = a;
    shove(w, p, fsin(a), fcos(a), 1, r.id, tick, t, secs(t.prop_wind_time, t)); return;
  }
  r.facing = to; racket(w, r.x, r.z, spec.noise ?? 0, tick, t);
  // (water, walls: it happens where you are)
  const wide = p.kind === "water" || p.kind === "wall", off = edgeDist(p, r.x, r.z) + 0.4, fx = jiggle(w, p, r.id, wide ? r.x + fsin(to) * off : p.x, wide ? r.z + fcos(to) * off : p.z); if (!fx) return;
  if (p.kind === "tree") {
    if (w.items.filter((i) => i.kind === "acorn" && dist(i.x, i.z, p.x, p.z) < 3).length < 3) { const a = rand(w) * 6.28; dropFood(w, rand(w) < t.tree_hat_share ? "cap" : "acorn", p.x + fsin(a) * 0.9, 2.2, p.z + fcos(a) * 0.9, fsin(a), 0.5, fcos(a), true); Object.assign(w.items[w.items.length - 1], { age: -40, by: r.id, aimed: true }); }
  } else if (p.kind === "bush") { // what's in there? They come over for a look
    for (const gu of w.guests) if (gu.startled === 0 && dist(gu.x, gu.z, p.x, p.z) < t.rustle_range) { const g = fatan2(gu.x - p.x, gu.z - p.z), s = standSpot(p.x + fsin(g) * 1.7, p.z + fcos(g) * 1.7); sendGuest(gu, s.x, s.z, 4, 1.1, t); }
  } else if (p.kind === "water") { for (const gu of w.guests) if (gu.startled === 0 && dist(gu.x, gu.z, r.x, r.z) < t.splash_range) startleGuest(w, gu, r.x, r.z, t); w.ev.wets++; }
  else if (p.kind === "bell") { lookHere(w, p.x, p.z, 6, t); w.say.clerk = { text: p.x > 0 ? "Next, please! …Hello?" : "", until: tick + secs(2.2, t) }; }
  else if (p.kind === "wall") lookHere(w, r.x, r.z, 5, t);
  else if (p.kind === "lamp" || p.kind === "pigeons") lookHere(w, p.x, p.z, 5, t);
}

/** Each tick, on the host: laces come undone, thrown things land on people, and the bits and bobs come back. */
export function stepMischief(w: World, raccoons: Carrier[], tick: number, t: Tunables) {
  for (const gu of w.guests) if (gu.laces) { if (gu.startled > 0) continue; if (--gu.laces <= 0) { delete gu.laces; slipGuest(w, gu, gu.x, gu.z, t, true); w.ev.trips++; } }
  for (const it of w.items) {
    if (!it.aimed) continue; if (!it.flying) { delete it.aimed; continue; }
    if (it.y > 2) continue;
    const hit = (q: P) => dist(q.x, q.z, it.x, it.z) < 0.5, bonk = () => { it.vx *= -0.25; it.vz *= -0.25; it.vy = 1.5; delete it.aimed; w.ev.hits++; };
    const gu = w.guests.find((q) => q.startled === 0 && hit(q)); if (gu) { startleGuest(w, gu, it.x - it.vx, it.z - it.vz, t); bonk(); continue; }
    const g = w.guards.find((q) => q.mode !== "slip" && q.mode !== "dunk" && q.mode !== "bag" && hit(q)); if (g) { if (g.mode !== "chase" && !isFood(it.kind)) { g.mode = "investigate"; g.tx = it.x - it.vx * 0.4; g.tz = it.z - it.vz * 0.4; g.path = []; g.navTick = 0; g.cue = "hit"; } bonk(); continue; }
    if (hit(w.owner) || w.crew.some(hit)) bonk();
  }
  for (const r of raccoons) if (r.caught && r.wear) { r.wear = false; dropFood(w, "cap", r.x, r.y + 0.6, r.z, 0, 2, 0, true); }
  if (tick % 60) return;
  const every = Math.round(t.stuff_back_time), k = (tick / 60) % every;
  STUFF.forEach((s, i) => {
    if (tick > 60 && k !== (i * 5) % every) return;
    if (w.items.filter((q) => q.kind === s.kind).length >= STUFF.filter((q) => q.kind === s.kind).length || w.items.some((q) => dist(q.x, q.z, s.x, s.z) < 1)) return;
    if (tick > 60 && raccoons.some((r) => dist(r.x, r.z, s.x, s.z) < t.prop_back_range)) return;
    dropFood(w, s.kind, s.x, supportAt(s.x, s.z, 0.2, t), s.z, 0, 0, 0, false);
  });
  w.items = w.items.filter((q) => !(((q.kind === "cap" || q.kind === "acorn") && !q.flying && q.age > t.stuff_lie_time * t.ticksPerSecond) || ((q.kind === "drink" || q.kind === "ketchup") && !q.flying && q.age > t.stuff_lie_time * t.ticksPerSecond && !STUFF.some((s) => dist(q.x, q.z, s.x, s.z) < 0.3))));
}
