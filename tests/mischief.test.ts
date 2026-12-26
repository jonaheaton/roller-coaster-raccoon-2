// Messing about: the loose things (sim/props.ts) and the Mischief button (sim/mischief.ts). Run: npx tsx tests/mischief.test.ts
import { type Command, type GameState, createState, hashState, step } from "../src/sim/state";
import { AWAY, DOWN, GONE, KINDS, MOVING, PROP_KINDS, SPOTS, type PropKind, bowl, downhill, leapClear, shove, spill, standUp, weightAt } from "../src/sim/props";
import { STUFF, mischiefLabel } from "../src/sim/mischief";
import { grabLabel } from "../src/sim/attractions";
import { BEATS, EDGES, FOUNTAIN, OPERATOR, WAYPOINTS, type Guest, type Thing, dropFood } from "../src/sim/world";
import { boxes, insidePark } from "../src/sim/level";
import { segDist, supportAt, walkerClearExact } from "../src/sim/geom";
import { groundAt } from "../src/render/terrain";
import { createReceiver, createSender } from "../src/net/pack";

let failed = 0;
const check = (name: string, ok: boolean, info: unknown = "") => { console.log(`${ok ? "PASS" : "FAIL"} ${name} ${info}`); if (!ok) failed++; };
const tps = 60;
const park = (s: GameState, who: 0 | 1, x: number, z: number, facing = 0, y = 0) => Object.assign(s.raccoons[who], { x, z, y, facing, vx: 0, vz: 0, vy: 0, dx: 0, dz: 0, grounded: true, climb: null, ride: null, sewer: null, stun: 0, caught: false });
const fresh = (seed = 1) => {
  const s = createState(seed, { crowd_size: 0, guest_count: 0 }); step(s, [{ type: "start" }]); park(s, 0, -37, 20); park(s, 1, -36, 20);
  s.w.guests = []; s.w.guards.forEach((g, i) => Object.assign(g, { x: 30 + i, z: 20, mode: "pause", timer: 1e6 })); s.w.crew.length = 0;
  Object.assign(s.w.owner, { x: 25, z: 12, mode: "shocked", timer: 1e6 }); return s;
};
const guest = (s: GameState, x: number, z: number, o: Partial<Guest> = {}) => { const g: Guest = { id: 500 + s.w.guests.length, x, z, facing: 0, look: 1, from: 0, to: 0, wait: 1e6, food: null, bites: 1e6, startled: 0, pointing: 0, pointX: 0, pointZ: 0, calm: 0, lure: -1, lureT: 0, rx: x, rz: z, back: false, ...o }; s.w.guests.push(g); return g; };
const run = (s: GameState, secs: number, each?: () => void, cmds: Command[] = []) => { for (let i = 0; i < secs * tps; i++) { step(s, cmds); each?.(); } };
const spot = (kind: PropKind, n = 0) => SPOTS.filter((q) => q.kind === kind)[n];
const now = (s: GameState, id: number) => s.w.props.find((p) => p.id === id);
const press = (s: GameState, who: 0 | 1 = 0) => step(s, [{ type: "mischief", who }]);
const label = (s: GameState, who: 0 | 1 = 0) => mischiefLabel(s.w, s.raccoons[who], s.t);
/** Stand beside a thing, south of it, facing it. */
const beside = (s: GameState, q: { kind: PropKind; x: number; z: number }, who: 0 | 1 = 0) => park(s, who, q.x, q.z + KINDS[q.kind].r + 0.5, Math.PI);
const walls = (x: number, z: number, r: number) => boxes.filter((b) => b.kind !== "prop" && b.y1 > 0.3 && b.y0 < 1.2).some((b) => !walkerClearExact(x, z, r) && !!b);

{ // ---- where things stand ----
  const loose = SPOTS.filter((q) => !KINDS[q.kind].fixed), edge = (q: { x: number; z: number }) => Math.min(...EDGES.map(([a, b]) => segDist(q.x, q.z, WAYPOINTS[a].x, WAYPOINTS[a].z, WAYPOINTS[b].x, WAYPOINTS[b].z)));
  check("every spot's id is its place in the list", SPOTS.every((q, i) => q.id === i));
  check("nothing loose stands in a wall", loose.filter((q) => q.kind !== "bench" && walls(q.x, q.z, KINDS[q.kind].r)).length === 0, loose.filter((q) => q.kind !== "bench" && walls(q.x, q.z, KINDS[q.kind].r)).map((q) => `${q.kind} ${q.x},${q.z}`));
  const inWay = loose.filter((q) => q.kind !== "bunch" && q.kind !== "trashcan" && edge(q) < 0.7 + Math.min(0.4, KINDS[q.kind].r) - 0.06);
  check("...or in the middle of a walk", inWay.length === 0, inWay.map((q) => `${q.kind} ${q.x},${q.z}`));
  const snag = loose.filter((q) => q.kind !== "trashcan" && (KINDS[q.kind].solid || KINDS[q.kind].climb) && !walkerClearExact(q.x, q.z, KINDS[q.kind].r + 0.62) && walkerClearExact(q.x, q.z, KINDS[q.kind].r + 0.1)); check("...or leaves a gap too narrow to walk through", snag.length === 0, snag.map((q) => `${q.kind} ${q.x},${q.z}`));
  const rim = loose.filter((q) => (KINDS[q.kind].solid || KINDS[q.kind].climb) && Math.hypot(q.x - FOUNTAIN.x, q.z - FOUNTAIN.z) < 3 + KINDS[q.kind].r + 0.7);
  check("...or against the fountain, where a raccoon climbs out", rim.length === 0, rim.map((q) => `${q.kind} ${q.x},${q.z}`));
  const s = fresh(); s.w.items = []; const base = s.raccoons[0], blocked = [...loose, ...STUFF].filter((q) => grabLabel(s.w, { ...base, x: q.x, z: q.z, y: 0 }, s.t) !== null);
  check("...or where Grab has a job to do", blocked.length === 0, blocked.map((q) => `${q.kind} ${q.x},${q.z}`));
  check("at least fifteen kinds of loose thing", new Set(loose.map((q) => q.kind)).size >= 15, new Set(loose.map((q) => q.kind)).size);
  check("every kind says one or two short words", PROP_KINDS.every((k) => KINDS[k].word.length <= 11 && KINDS[k].word.split(" ").length <= 3));
}
{ // ---- each kind does something, and gets put back ----
  for (const kind of [...new Set(SPOTS.map((q) => q.kind))]) {
    const s = fresh(), r = s.raccoons[0], q = SPOTS.filter((p) => p.kind === kind).find((p) => { beside(s, p); if (kind === "water") park(s, 0, p.x + 3.4, p.z + 0.6, -Math.PI / 2); if (kind === "wall") return false; return label(s) === KINDS[kind].word; });
    if (kind === "wall") continue;
    if (!q) { check(`${kind}: the button says ${KINDS[kind].word}`, false, label(s)); continue; }
    press(s); const p = now(s, q.id); run(s, 0.4);
    const n = s.w.ev.mischiefs; run(s, 8); void r;
    const world = s.w.props.every((o) => insidePark(o.x, o.z) && !walls(o.x, o.z, Math.min(0.28, KINDS[o.kind].r)) || o.kind === "bench" || KINDS[o.kind].fixed || o.st === GONE);
    park(s, 0, -37, 20); run(s, s.t.prop_back_time + 2);
    check(`${kind}: "${KINDS[kind].word}" does something, stays in the park, and it's put back`, !!p && n === 1 && world && !now(s, q.id), `${!!p} ${n} ${world} ${now(s, q.id)?.st}`);
  }
  const s = fresh(); const stand = boxes.find((b) => b.kind === "booth")!; park(s, 0, stand.x + stand.w / 2 + 0.3, stand.z - 0.3, -Math.PI / 2); check("a wall: Knock", label(s) === "Knock", label(s)); press(s); check("...and it's a knock, not a chitter", s.w.ev.mischiefs === 1 && s.raccoons[0].chitters === 0);
}
{ // ---- rolling, knocking, tripping ----
  const s = fresh(), q = spot("stroller", 3); beside(s, q); const gu = guest(s, q.x, q.z - 2.5, { food: "icecream" });
  press(s); check("it teeters before it goes", now(s, q.id)!.x === q.x && now(s, q.id)!.z === q.z && now(s, q.id)!.st === MOVING);
  run(s, 1.5); check("a shoved stroller goes the way you push it, and trips whoever's in the way", s.w.ev.trips === 1 && gu.food === null && s.w.ev.flings === 1, s.w.ev.trips);
  check("...and nobody calls an officer", s.w.ev.heard === 0);
  const s2 = fresh(), a = spot("cone", 0), before = s2.w.props.length; bowl(s2.w, a.x - 0.3, a.z, 4, 0, 0.5, -1, s2.tick, s2.t);
  check("anything big ploughing through knocks things flying (no raccoon needed)", before === 0 && now(s2, a.id)?.st === MOVING && now(s2, a.id)!.vx > 0);
  const g2 = guest(s2, 0, 25); leapClear(s2.w, 0, 27, 0, -4, 0.8, s2.t); run(s2, 0.6); check("...and people leap clear, unhurt", Math.abs(g2.x) > 0.8 && g2.startled === 0, g2.x.toFixed(2));
  const s3 = fresh(), g = s3.w.guards[0], c = spot("trashcan", 9); Object.assign(g, { x: c.x, z: c.z - 1.6, mode: "patrol", timer: 0 }); beside(s3, c); s3.raccoons[0].holding = "toolbox"; s3.w.props = []; shove(s3.w, c, 0, -1, 1, 0, s3.tick, s3.t);
  let down = false; run(s3, 1.5, () => { down ||= g.mode === "slip"; }); check("a rolling trash can takes an officer's feet from under them", down);
  const s4 = fresh(), p1 = spot("hotdogcart", 1); shove(s4.w, p1, 1, 0, 1.4, 0, s4.tick, s4.t); let moving = 0, others = 0; run(s4, 6, () => { moving = Math.max(moving, s4.w.props.filter((p) => p.st === MOVING).length); others = Math.max(others, s4.w.props.length); });
  check("the snack-stand cart keeps out of walls", !walls(now(s4, p1.id)!.x, now(s4, p1.id)!.z, 0.45), `${others} things touched`);
  const s5 = fresh(); for (const q5 of SPOTS) if (KINDS[q5.kind].speed > 0 && q5.kind !== "balloon") shove(s5.w, q5, 1, 0.3, 1, 0, s5.tick, s5.t);
  check("only so many things move at once", s5.w.props.filter((p) => p.st === MOVING).length <= s5.t.props_moving_max + 4 && s5.w.props.some((p) => p.st === DOWN), s5.w.props.filter((p) => p.st === MOVING).length);
  const rest = (() => { let t = 0; run(s5, 20, () => { if (s5.w.props.some((p) => p.st === MOVING)) t = s5.tick; }); return t / tps; })(); check("...and everything comes to rest", rest < 15 && s5.w.props.every((p) => p.st !== MOVING), rest.toFixed(1));
}
{ // ---- downhill ----
  let same = 0, all = 0;
  for (let x = -12; x <= 24; x += 3) for (let z = -14; z <= 38; z += 3) { const d = downhill(x, z), v = Math.hypot(d.x, d.z); if (v < 0.04 || !walkerClearExact(x, z, 3)) continue; const e = 0.8, gx = groundAt(x - e, z) - groundAt(x + e, z), gz = groundAt(x, z - e) - groundAt(x, z + e); if (Math.hypot(gx, gz) < 0.04) continue; all++; if (gx * d.x + gz * d.z > 0) same++; }
  check("things roll down the hills you can see", all > 15 && same / all > 0.9, `${same} of ${all}`);
  const far = (z: number) => { const s = fresh(), b = spot("barrel", 3); shove(s.w, b, 0, z, 1, 0, s.tick, s.t); let m = 0; run(s, 8, () => { const p = now(s, b.id); if (p) m = Math.max(m, Math.abs(p.z - b.z)); }); return m; };
  check("a barrel on the Midway goes further down than up", far(1) > far(-1) + 0.5, `${far(1).toFixed(1)} m down, ${far(-1).toFixed(1)} m up`);
}
{ // ---- weights and climbing ----
  const s = fresh(), c = spot("crate", 4); check("a crate is heavy enough to hold something down", weightAt(s.w, c.x, c.z, 0.5) === KINDS.crate.mass && weightAt(s.w, c.x + 3, c.z + 1.4, 0.5) === 0);
  beside(s, c); press(s); run(s, 0.2); check("...but not while it's sliding", weightAt(s.w, c.x, c.z, 0.5) === 0); run(s, 2);
  const p = now(s, c.id)!, went = Math.hypot(p.x - c.x, p.z - c.z); check("one push slides it about a metre", went > 0.6 && went < 1.6 && p.st === AWAY, went.toFixed(2)); check("the weight went with it", weightAt(s.w, p.x, p.z, 0.4) === 3);
  park(s, 1, p.x + 0.2, p.z, 0, KINDS.crate.h); check("...and a raccoon standing on it counts too", weightAt(s.w, p.x, p.z, 0.6, s.raccoons) === 4); run(s, 0.3); check("you can stand on it where it is now", Math.abs(s.raccoons[1].y - KINDS.crate.h) < 0.01);
  const rx = s.raccoons[1].x - p.x, rz = s.raccoons[1].z - p.z; beside(s, p); press(s); run(s, 1.5); const q = now(s, c.id)!; check("shoved with somebody on it, they ride along", Math.abs(s.raccoons[1].x - q.x - rx) < 0.02 && Math.abs(s.raccoons[1].z - q.z - rz) < 0.02 && Math.abs(q.z - p.z) < 1e-9 && s.raccoons[1].y > 0.8);
  const s2 = fresh(); beside(s2, c); for (let i = 0; i < 60; i++) step(s2, [{ type: "move", who: 0, dx: 0, dz: -1 }]); check("push the stick at a crate and you climb it", Math.abs(s2.raccoons[0].y - KINDS.crate.h) < 0.01, s2.raccoons[0].y.toFixed(2));
  dropFood(s2.w, "corndog", c.x, 1.5, c.z, 0, 0, 0, true); run(s2, 1); check("a snack dropped on it falls past it (it might move)", s2.w.items.find((i) => i.kind === "corndog")?.y === 0 || s2.raccoons[0].holding === "corndog");
}
{ // ---- walking into things ----
  const s = fresh(), c = spot("sign", 2), r = s.raccoons[0]; park(s, 0, c.x, c.z + 2, Math.PI); let close = 9, z = 0; for (let i = 0; i < 100; i++) { step(s, [{ type: "move", who: 0, dx: 0, dz: -1 }]); close = Math.min(close, Math.hypot(r.x - c.x, r.z - c.z)); z = r.z; }
  check("walking, you go round a sign", close > 0.4 && z < c.z - 0.5 && !now(s, c.id), `${close.toFixed(2)} ${z.toFixed(1)}`);
  park(s, 0, c.x, c.z + 2.5, Math.PI); for (let i = 0; i < 50; i++) step(s, [{ type: "move", who: 0, dx: 0, dz: -1, sprint: true }]); check("running, you go through it", !!now(s, c.id));
}
{ // ---- what you're holding ----
  const uses: [Thing, string][] = [["corndog", "Eat"], ["icecream", "Eat"], ["popcorn", "Eat"], ["drink", "Squirt"], ["ketchup", "Squirt"], ["hat", "Frisbee"], ["cap", "Wear"], ["coat", "Boo!"], ["ring", "Throw"], ["ball", "Throw"], ["acorn", "Throw"], ["peel", "Throw"], ["duck", "Squeak"], ["fish", "Slap"], ["toolbox", "Clatter"], ["soap", "Bubbles"]];
  const open = { x: -4.2, z: 27.5 }, wrong: string[] = [];
  for (const [kind, word] of uses) { const s = fresh(); park(s, 0, open.x, open.z); s.raccoons[0].holding = kind; if (label(s) !== word) wrong.push(`${kind}: ${label(s)}`); press(s); if (s.w.ev.mischiefs !== 1 || s.raccoons[0].chitters) wrong.push(`${kind} did nothing`); }
  check("everything you can carry has a use", wrong.length === 0, wrong);
  const s = fresh(), r = s.raccoons[0]; park(s, 0, open.x, open.z); r.holding = "corndog"; const gu = guest(s, open.x, open.z + 3); check("somebody in front: Throw", label(s) === "Throw"); press(s); run(s, 1.5); check("...and it hits them", s.w.ev.hits === 1 && s.w.ev.startles === 1 && !r.holding && s.w.ev.heard === 0, `${s.w.ev.hits}`); void gu;
  const s2 = fresh(), r2 = s2.raccoons[0]; park(s2, 0, open.x, open.z); r2.holding = "cap"; press(s2); check("a hat goes on, and leaves your paws free", r2.wear && !r2.holding); r2.holding = "cap"; check("...and a second one's a frisbee", label(s2) === "Frisbee"); r2.caught = true; step(s2); check("the sack knocks it off", !r2.wear && s2.w.items.some((i) => i.kind === "cap"));
  const s3 = fresh(), r3 = s3.raccoons[0], g = s3.w.guards[0]; park(s3, 0, open.x, open.z); r3.holding = "ketchup"; Object.assign(g, { x: open.x, z: open.z + 2, mode: "chase", target: 0 }); let n = 0; for (let i = 0; i < 3; i++) { if (label(s3) === "Squirt") n++; press(s3); if (!i) check("an officer squirted stops to wipe their face", g.mode === "slip" && g.target === -1); g.x = 30; run(s3, 0.5); }
  check("three squirts to a bottle", n === 3 && !r3.holding && s3.w.ev.sprays === 3); check("ketchup leaves a slippery splat", s3.w.props.some((p) => p.kind === "splat"));
  const sp = s3.w.props.find((p) => p.kind === "splat")!, g4 = guest(s3, sp.x + 0.2, sp.z); run(s3, 0.2); check("...that people go down in", g4.startled > 0 && s3.w.ev.trips >= 1);
  const s5 = fresh(), pr = spot("sign", 2); beside(s5, pr); s5.raccoons[0].holding = "corndog"; check("a thing beside you comes before eating your snack", label(s5) === "Knock over", label(s5));
}
{ // ---- the fart ----
  const s = fresh(), r = s.raccoons[0], g = s.w.guards[0], at = { x: -4.2, z: 27.5 }; park(s, 0, at.x, at.z); r.holding = "corndog"; press(s); check("eaten, and there will be consequences", r.gas && !r.holding && label(s) === "Fart"); run(s, 0.4);
  const gs = [guest(s, at.x + 1, at.z + 1), guest(s, at.x - 1.5, at.z)], d0 = gs.map((q) => Math.hypot(q.x - at.x, q.z - at.z)); Object.assign(g, { x: at.x, z: at.z + 2.5, mode: "chase", target: 0, sus: [1, 0] }); press(s);
  check("a chase is over", g.mode === "investigate" && g.target === -1 && !r.gas); run(s, 3); check("everybody clears off", gs.every((q, i) => Math.hypot(q.x - at.x, q.z - at.z) > d0[i] + 2) && Math.hypot(g.x - at.x, g.z - at.z) > 4 && !r.caught, Math.hypot(g.x - at.x, g.z - at.z).toFixed(1));
  run(s, 14); check("...and the guests go back to what they were doing", gs.every((q, i) => Math.abs(Math.hypot(q.x - at.x, q.z - at.z) - d0[i]) < 0.3)); check("only once per snack", label(s) !== "Fart" && s.w.ev.farts === 1);
}
{ // ---- guests ----
  const s = fresh(), at = { x: -4.2, z: 27.5 }, g = guest(s, at.x, at.z - 0.8, { food: "popcorn" }); park(s, 0, at.x, at.z, Math.PI); check("a guest: Untie laces", label(s) === "Untie laces"); press(s); check("nothing happens at once", !!g.laces && g.startled === 0); check("...and there's no untying them twice", label(s) !== "Untie laces"); run(s, 3); check("a moment later, down they go", s.w.ev.trips === 1 && !g.food && !g.laces);
  const s2 = fresh(), kid = guest(s2, at.x, at.z - 0.8, { look: 3 }); park(s2, 0, at.x, at.z, Math.PI); check("a small one: Pinch hat", label(s2) === "Pinch hat"); press(s2); check("got it", s2.raccoons[0].holding === "cap" && !!kid.bare);
  const s3 = fresh(); guest(s3, at.x, at.z - 0.8, { look: 0 }); park(s3, 0, at.x, at.z, Math.PI); check("a grown-up's is out of reach", label(s3) === "Untie laces"); s3.raccoons[0].y = 0.8; check("...unless you jump, or stand on something", label(s3) === "Pinch hat");
}
{ // ---- where it stays Chitter ----
  const s = fresh(), c = spot("sign", 2), o = s.w.owner; beside(s, c); check("beside a sign: Knock over", label(s) === "Knock over"); Object.assign(o, { x: c.x + 2, z: c.z + 2, mode: "stroll" }); check("...but Chitter with Mr. Pembrook and his hat right there", label(s) === null); press(s); check("...and it lures him", s.w.ev.lured === 1 && !s.w.props.length && s.raccoons[0].chitters === 1);
  s.w.pranks.hat = 1; o.mode = "stroll"; check("not once the hat trick's done", label(s) === "Knock over");
  const s2 = fresh(), g = s2.w.guards[0]; beside(s2, c); park(s2, 1, c.x + 1, c.z + 1); s2.raccoons[1].caught = true; Object.assign(g, { x: c.x + 1, z: c.z + 1, mode: "bag", target: 1, timer: 200 }); check("a partner in the sack: Chitter", label(s2) === null); press(s2); check("...and out they come", !s2.raccoons[1].caught);
  const s3 = fresh(); beside(s3, c); step(s3, [{ type: "chitter", who: 0 }]); check("the chitter command (holding the button) is a chitter anywhere", s3.raccoons[0].chitters === 1 && !s3.w.props.length);
  const s4 = fresh(); beside(s4, c); park(s4, 1, c.x + 0.6, c.z + 0.9); step(s4, [{ type: "stack", who: 1 }]); check("a stack: Chitter, as ever", !!s4.w.stack && label(s4, 0) === null && label(s4, 1) === null);
}
{ // ---- tidying up ----
  const s = createState(1, { crowd_size: 0, guest_count: 0 }); step(s, [{ type: "start" }]); park(s, 0, -37, 20); park(s, 1, -36, 20); const c = spot("trashcan", 9), pat = s.w.crew[0]; Object.assign(pat, { x: c.x - 3, z: c.z - 0.6, mode: "route", leg: 1 }); shove(s.w, c, 0, -1, 0.4, 0, s.tick, s.t); run(s, 22); check("somebody on the crew stands it up again", s.w.ev.tidied >= 1 && !s.w.props.some((p) => p.id === c.id && p.st === DOWN), s.w.ev.tidied);
  const s2 = fresh(), k = spot("crate", 4); shove(s2.w, k, 0, 1, 1, 0, s2.tick, s2.t); run(s2, 3); park(s2, 0, k.x + 3, k.z); run(s2, s2.t.prop_back_max + 5); check("a crate stays put while there's a raccoon about", !!now(s2, k.id)); const f = spot("sign", 2); shove(s2.w, f, 0, 1, 1, 0, s2.tick, s2.t); run(s2, 1); standUp(s2.w, now(s2, f.id)!); check("standing it up where it belongs puts it back", !now(s2, f.id));
}
{ // ---- the racket ----
  const s = fresh(), g = s.w.guards[0], c = spot("trashcan", 9), d = spot("sign", 2); Object.assign(g, { x: c.x + 6, z: c.z, mode: "pause" }); shove(s.w, c, 0, -1, 1, 0, s.tick, s.t); check("a trash can going over brings an officer in earshot", g.mode === "investigate" && s.w.ev.heard === 1); Object.assign(g, { mode: "pause", timer: 1e6 }); shove(s.w, spot("boxes", 0), 0, -1, 1, 0, s.tick, s.t); check("...but not one after another", s.w.ev.heard === 1);
  const s2 = fresh(), g2 = s2.w.guards[0]; Object.assign(g2, { x: d.x + 3, z: d.z, mode: "pause" }); shove(s2.w, d, 0, -1, 1, 0, s2.tick, s2.t); check("a sign is quiet", s2.w.ev.heard === 0);
}
{ // ---- two phones ----
  const s = fresh(), send = createSender(), rec = createReceiver(); rec.take(send.next(s)); const m0 = send.next(s), quiet = JSON.stringify(m0).length; rec.take(m0); beside(s, spot("barrel", 1)); beside(s, spot("cone", 5), 1); step(s, [{ type: "mischief", who: 0 }, { type: "mischief", who: 1 }]);
  let same = true; for (let i = 0; i < 300; i++) { step(s); if (i % 3 === 0) { rec.take(JSON.parse(JSON.stringify(send.next(s)))); const o = rec.state(s.w)!; same &&= JSON.stringify(o.w.props) === JSON.stringify(s.w.props); if (mischiefLabel(o.w, o.r[0], s.t) !== label(s)) same = false; } }
  check("both phones have everything where it is, and the same word on the button", same && s.w.props.length >= 2, s.w.props.length); run(s, 5); for (let i = 0; i < 3; i++) { step(s); step(s); step(s); rec.take(send.next(s)); } const still = JSON.stringify(send.next(s)).length;
  check("things at rest cost next to nothing to send", still < quiet + 60, `${quiet} then ${still} bytes`);
  const g = createState(1, { crowd_size: 0, guest_count: 0 }); step(g, [{ type: "start" }]); g.remoteWorld = true; beside(g, spot("sign", 2)); step(g, [{ type: "mischief", who: 0 }]); check("the guest's phone leaves it to the host", g.w.props.length === 0 && g.raccoons[0].chitters === 0);
  const play = () => { const q = createState(5); step(q, [{ type: "start" }]); for (let i = 0; i < 3000; i++) { const c: Command[] = [0, 1].map((w) => ({ type: "move", who: w as 0 | 1, dx: Math.sin(i / 90 + w), dz: Math.cos(i / 70), sprint: i % 200 < 80 })); if (i === 5) { park(q, 0, 0, 24); park(q, 1, 3, 9); } if (i % 25 === 0) c.push({ type: "mischief", who: 0 }, { type: "mischief", who: 1 }); if (i % 40 === 0) c.push({ type: "grab", who: 0 }); step(q, c); } return [hashState(q), q.w.ev.mischiefs] as const; };
  const [a, b] = [play(), play()]; check("the same presses give the same park", a[0] === b[0] && a[1] > 20, a[1]);
}
void [WAYPOINTS, BEATS, OPERATOR, supportAt, spill];
console.log(failed ? `${failed} FAILED` : "all passed"); process.exit(failed ? 1 : 0);
