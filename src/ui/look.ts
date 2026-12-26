// Everything in the park that can be looked at, and where it is right now. Reads the state, never changes it.
// To make something new tappable: things lying about (w.items) are here already; anything else, addLookables().
import type { GameState, Who } from "../sim/state";
import { BACKLOT, BIN_SPOTS, BUMPER, CONDIMENTS, DROP, DUCKS, FERRIS, GUEST_GATES, JUNCTION, LAYOUT, MOLES, POPCART, RIDE_BOXES, SEESAW, STOCK, STRIKER, TOSS, WIRE_Y } from "../sim/level";
import { BREAKER, BUTTON, CAMERAS, CASH, CRANK, DESK, JACKPOT, JAR, LEVERS, MANHOLES, PURSE, RING_PEG, carPos } from "../sim/attractions";
import { CAROUSEL, FOUNTAIN, OPERATOR, TICKET_WINDOW } from "../sim/world";
import { FEST, PARKED } from "../sim/festival";
import { KNOT, messAmount, messReach, tangled } from "../sim/messes";
import { OWL, TANGLE, owlCar } from "../sim/nightowl";
import { GONE, KINDS, SPOTS, type PropKind } from "../sim/props";
import { ZOO } from "../sim/zoo";

/** y: its middle, metres above the ground there. r: about how big it is (metres from the middle). */
export type Spot = { kind: string; x: number; y: number; z: number; r: number };
type Source = (s: GameState, me: Who) => Spot[];

const at = (kind: string, p: { x: number; z: number } | readonly number[], y: number, r: number): Spot => ("x" in p ? { kind, x: p.x, y, z: p.z, r } : { kind, x: p[0], y, z: p[1], r });
const mid = (a: readonly number[], b: readonly number[]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const C = LAYOUT.climb, OUT = LAYOUT.outside;

/** What never moves. */
export const FIXED: Spot[] = [
  ...OUT.dumpsters.map((p) => at("dumpster", p, 0.7, 1.2)), ...OUT.crates.map(([x, z, h]) => at("crate", [x, z], h / 2, 0.6)), at("crate", SEESAW.crate, 0.6, 0.6),
  ...PARKED.map((p) => at("car", p, 0.7, 1.4)), at("gate", LAYOUT.gate, 1.6, 1.8), ...GUEST_GATES.map((g) => at("gate", g.at, 1.4, 1.2)),
  ...LAYOUT.bushes.map((p) => at("bush", p, 0.5, 0.8)), ...C.trees.map((p) => at("tree", p, 1.8, 1.2)), ...C.poles.map((p) => at("pole", p, 1.2, 0.5)), ...C.poles.map((p) => at("pole", p, 3.4, 0.5)),
  ...C.wires.flatMap(([a, b]) => [0.25, 0.5, 0.75].map((k) => at("wires", [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k], WIRE_Y, 0.8))), at("junction", JUNCTION, JUNCTION.y, 0.5),
  ...C.ivy_walls.map((v) => at("ivy", mid(v.a, v.b), 1.1, 1.4)), ...LAYOUT.lamps.map((p) => at("lamp", p, 1.4, 0.6)), ...LAYOUT.benches.map((p) => at("bench", p, 0.3, 0.8)),
  ...LAYOUT.tunnels.map((t) => at("tunnel", t.pts[1], 1.2, 2)), ...MANHOLES.map((p) => at("manhole", p, 0, 0.6)), at("lake", [-20.5, -1.5], 0, 3), at("lake", [-14.5, -1.5], 0, 2.2),
  at("fountain", FOUNTAIN, 0.9, 2.2), at("snackstand", [LAYOUT.snack.at[0], LAYOUT.snack.counter_z], 1.2, 1.9), at("stock", [STOCK.x - 0.55, STOCK.z], 0.3, 0.6), at("bins", BIN_SPOTS[1], 0.4, 0.8), at("condiments", CONDIMENTS, 0.6, 0.8),
  at("duckpond", DUCKS, 0.5, 1.2), at("tickets", TICKET_WINDOW, 1.2, 1.2),
  at("carousel", CAROUSEL, 1.6, 2.8), at("coaster", LAYOUT.coaster_entrance.station, 1.4, 2.6), at("ferris", FERRIS, FERRIS.hub, 3.4), at("ferris", FERRIS, 0.8, 1.4), at("drop", DROP, 1.4, 1.6), at("drop", DROP, 7, 1.6), at("bumper", BUMPER, 0.5, 2.8),
  ...Object.entries(RIDE_BOXES).map(([k, p]) => at(`box:${k}`, { x: p.x, z: p.z + 0.45 }, 0.6, 0.5)),
  ...OWL.supports.map((p) => at("owlpost", p, 2, 0.6)), at("owlstation", OWL.station, 2, 1.3), ...Array.from({ length: Math.floor(OWL.len / 5) }, (_, k) => at("owl", OWL.along(k * 5), OWL.railY, 0.7)),
  at("toss", TOSS, 0.8, 1.3), at("toss", RING_PEG, 0.8, 0.5), at("striker", STRIKER, 1.2, 1.1), at("moles", MOLES, 0.7, 1.1), at("popcart", POPCART, 0.8, 0.8),
  at("staffdoor", BACKLOT.door, 1.3, 1.0), at("desk", DESK, 0.7, 0.7), ...CAMERAS.map((c) => at("camera", c, c.y, 0.5)), at("brake", LEVERS.brake, 0.9, 0.4), at("jackpot", LEVERS.drop, 0.9, 0.4), at("crank", CRANK, 0.7, 0.5),
  at("button", BUTTON, 0.1, 0.5), at("cage", BACKLOT.office.at, 1.2, 1.3), at("breaker", { x: BREAKER.x + 0.4, z: BREAKER.z }, BREAKER.y, 0.6), at("seesaw", SEESAW.at, 0.3, 1.4),
  at("zoo", ZOO.entrance, 2, 1.6), at("monkeys", { x: ZOO.monkeys.x, z: ZOO.monkeys.frontZ }, 1.5, 2.2), at("poolgate", ZOO.poolGate, 0.6, 0.6), at("beargate", ZOO.bearGate, 0.9, 0.8), at("bearlever", ZOO.lever, 0.8, 0.5), at("yardgate", ZOO.yardGate, 1.3, 0.9), at("pen", ZOO.penCentre, 1, 1.3),
  at("vetcart", { x: ZOO.vetCart.x - 0.2, z: ZOO.vetCart.z }, 0.7, 0.6),
  at("dunktank", FEST.tank, 1, 1.1), at("dunktank", FEST.target, FEST.target.y, 0.5), at("cotton", FEST.cart, 0.8, 0.9), at("fireworks", FEST.rack, 0.7, 0.9), at("balloons", KNOT, 1.4, 1), at("stage", FEST.stage, 0.8, 2), at("pavilion", FEST.table, 0.7, 1.3), at("giftshop", FEST.shop, 1.3, 1.8),
];

const moving: Source = (s, me) => {
  const w = s.w, out: Spot[] = [], a = w.att;
  for (const it of w.items) out.push(at(it.kind, it, it.y + 0.15, 0.35));
  w.guards.forEach((g, i) => out.push(at(i ? "dale" : "barb", g, w.fest.duty === "seated" && i ? FEST.tank.seatY : 0.9, 0.7)));
  out.push(at("pembrook", w.owner, 1, 0.7), at("operator", OPERATOR, 0.9, 0.7));
  w.crew.forEach((c, i) => { out.push(at(["pat", "mo", "gus", "ines"][i] ?? "crew", c, 0.9, 0.7)); if (c.cart) out.push(at(c.soap ? "soap" : "mo", c.cart, 0.7, 0.6)); });
  for (const g of w.guests) out.push(at("guest", g, 0.8, 0.5));
  const p = s.raccoons[me === 0 ? 1 : 0]; if (!p.sewer && !p.caught) out.push(at("partner", p, p.y + 0.35, 0.4));
  const B = w.zoo.bear; out.push(at("bruno", B, 0.8, 1.2));
  for (const q of w.zoo.penguins) out.push(at("penguins", q, 0.4, 0.5));
  if (a.rats.length) out.push(at("rats", a.rats[0], 0.1, 0.6), at("rats", a.rats[a.rats.length - 1], 0.1, 0.6));
  if (w.moods?.brawl) out.push(at("brawl", w.moods.brawl, 0.9, 1.3));
  if (w.fest.pinata >= 0) out.push(at("pinata", FEST.pinata, FEST.pinata.y, 0.6));
  if (!a.purse) out.push(at("purse", PURSE, PURSE.y, 0.8));
  if (a.jackpotBack < 0) out.push(at("moneybag", JACKPOT, JACKPOT.y, 0.7));
  if (!a.cash) out.push(at("cash", CASH, 0.6, 0.4));
  if (!a.jar) out.push(at("jar", JAR, JAR.y + 0.2, 0.4));
  if (!w.zoo.cardTaken) out.push(at("clipboard", ZOO.clipboard, 1.05, 0.35));
  out.push(at("bucket", BACKLOT.bucket, a.bucket + 0.2, 0.6));
  for (let k = 0; k < OWL.cars; k++) { const c = owlCar(w.movers, k); out.push(at("owl", c, OWL.seatY + 0.6, 0.9)); }
  for (let k = 0; k < FERRIS.cars; k++) { const c = carPos(w, k); out.push(at("ferris", c, c.y + 0.4, 0.8)); }
  for (const m of w.messes.list) {
    if (m.kind === "power") continue;
    if (m.kind === "balloons") { if (tangled(w, s.t)) out.push(at("tangle", TANGLE, OWL.railY + 0.6, 1.1)); continue; }
    if (m.kind === "ketchup") { const k = (m.len ?? 3) * messAmount(m, s.t) * 0.5; out.push(at("ketchup", { x: m.x + Math.sin(m.dir ?? 0) * k, z: m.z + Math.cos(m.dir ?? 0) * k }, 0, 0.9)); continue; }
    const r = messReach(m, s.t);
    // (the fountain's flood is all round it: look at the wet ground, not the fountain)
    if (m.kind === "overflow") for (let i = 0; i < 6; i++) out.push(at(m.foam !== undefined ? "foam" : "overflow", { x: m.x + Math.sin(i * 1.05) * (r + 2.4) * 0.5, z: m.z + Math.cos(i * 1.05) * (r + 2.4) * 0.5 }, 0.1, 1.1));
    else out.push(at(m.kind === "popcorn" ? "popcornmess" : "litter", m, 0.05, Math.min(1.4, r)));
  }
  return out;
};

/** Loose things, wherever they've got to, and what's come out of them (sim/props.ts). Trees, benches, water and so on are in FIXED. */
const loose: Source = (s) => {
  const out: Spot[] = [], show = (p: { kind: PropKind; x: number; z: number }) => { const k = KINDS[p.kind]; if (p.kind !== "bench" && (!k.fixed || ["pigeons", "bell", "fart"].includes(p.kind))) out.push(at(p.kind === "crate" ? "bigcrate" : p.kind, p, p.kind === "balloon" || p.kind === "bunch" ? 1.5 : p.kind === "bell" ? 1.2 : k.h * 0.5, Math.max(0.35, k.r))); };
  for (const p of s.w.props) if (p.st !== GONE) show(p);
  for (const q of SPOTS) if (!s.w.props.some((p) => p.id === q.id)) show(q);
  return out;
};
const sources: Source[] = [() => FIXED, moving, loose];
/** More things to look at (another part of the game's props, say). */
export function addLookables(f: Source) { sources.push(f); }
export const lookables = (s: GameState, me: Who): Spot[] => sources.flatMap((f) => f(s, me)).filter((q) => Number.isFinite(q.x + q.y + q.z));

/** Where a spot is on the screen, and how many px a metre is there; null if it's behind you or out of sight. */
export type Project = (x: number, y: number, z: number) => { x: number; y: number; perM: number; dist: number } | null;
const FINGER = 26, FAR = 42; // px: a fingertip; m: further off than this it's lost in the haze

/** The thing under a tap: whatever's middle the tap is closest to, for its size. Of two on top of each other, the smaller and nearer. */
export function pick(spots: Spot[], project: Project, px: number, py: number): Spot | null {
  let best: Spot | null = null, bs = 1;
  for (const q of spots) {
    const p = project(q.x, q.y, q.z); if (!p || p.dist > FAR) continue;
    const size = Math.max(FINGER, q.r * p.perM), d = Math.hypot(p.x - px, p.y - py) / size; if (d >= 1) continue;
    const score = d * 0.75 + Math.min(0.2, size / 600) + p.dist / 400;
    if (score < bs) { bs = score; best = q; }
  }
  return best;
}
/** What's around a raccoon, nearest first, one of each kind (for the keyboard: L goes from one to the next). */
export function around(spots: Spot[], r: { x: number; y: number; z: number }, reach = 7): Spot[] {
  const d = (q: Spot) => Math.hypot(q.x - r.x, q.z - r.z) + Math.abs(q.y - r.y) * 0.5, seen = new Set<string>();
  return spots.filter((q) => d(q) - q.r < reach).sort((a, b) => d(a) - a.r - d(b) + b.r).filter((q) => !seen.has(q.kind) && !!seen.add(q.kind));
}
