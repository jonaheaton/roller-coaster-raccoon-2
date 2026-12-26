// Wildside Zoo (Park 3.0 slice 2): the land, monkey business, the penguin parade, caught on
// purpose, and Bruno the bear. Run: npx tsx tests/zoo.test.ts
import { createState, step, hashState, type GameState, type Command } from "../src/sim/state";
import { CLASSIC } from "./classic";
import { WAYPOINTS, route } from "../src/sim/world";
import { insidePark } from "../src/sim/level";
import { walkerClear } from "../src/sim/geom";
import { skipTo } from "../src/sim/schedule";
import { ZOO, inPen, inYard } from "../src/sim/zoo";
import { FOOD_COURT, grabLabel } from "../src/sim/attractions";

let fails = 0;
const check = (name: string, ok: boolean, info = "") => { console.log(`${ok ? "PASS" : "FAIL"} ${name} ${info}`); if (!ok) fails++; };
function fresh(seed = 1): GameState { const s = createState(seed, CLASSIC); step(s, [{ type: "start" }]); return s; }
const run = (s: GameState, ticks: number, cmds: (i: number) => Command[] = () => []) => { for (let i = 0; i < ticks; i++) step(s, cmds(i)); };
const park = (s: GameState, who: 0 | 1, x: number, z: number, y = 0) => Object.assign(s.raccoons[who], { x, y, z, vx: 0, vy: 0, vz: 0, climb: null, grounded: true, ride: null, sewer: null, stun: 0, holding: null, pockets: [] });
const offDuty = (s: GameState) => s.w.guards.forEach((g, i) => Object.assign(g, { x: 20 + i * 5, z: 20, mode: "pause", timer: 1e9, grace: [1e9, 1e9] }));
const shelve = (s: GameState, who: 0 | 1) => park(s, who, 30, 20);
const tps = 60;
/** Walk raccoon `who` along the path network to (x, z), a step at a time. */
function walkTo(s: GameState, who: 0 | 1, x: number, z: number, maxSecs = 60, sprint = false) {
  const r = s.raccoons[who];
  const pts = route(r.x, r.z, x, z).map((i) => WAYPOINTS[i]).concat([{ x, z } as never]);
  for (const p of pts) for (let i = 0; i < maxSecs * tps && Math.hypot(r.x - p.x, r.z - p.z) > 0.35; i++) {
    const d = Math.hypot(p.x - r.x, p.z - r.z);
    step(s, [{ type: "move", who, dx: (p.x - r.x) / d, dz: (p.z - r.z) / d, sprint }]);
  }
}

// ---- the land ----
{
  check("the zoo is inside the park fence", [ZOO.bear, ZOO.pool, ZOO.monkeys, ZOO.vetCart, ZOO.penCentre].every((p) => insidePark(p.x, p.z)));
  check("the zoo's paths are walkable", [ZOO.entrance, ZOO.poolGateOut, ZOO.bearGateOut].every((p) => walkerClear(p.x, p.z, 0.3)));
  const r = route(0, 18, ZOO.poolGateOut.x, ZOO.poolGateOut.z);
  check("guests can walk from the gate to the zoo", r.length > 3, `${r.length} waypoints`);
}

// ---- monkey business ----
{
  const s = fresh(); offDuty(s); shelve(s, 1);
  park(s, 0, ZOO.monkeys.x, ZOO.monkeys.frontZ + 2.5);
  step(s, [{ type: "chitter", who: 0 }]);
  run(s, 2 * tps);
  const peels = s.w.items.filter((it) => it.kind === "peel");
  check("chittering at the monkeys gets the path pelted with peels", peels.length === s.t.monkey_peels && peels.every((p) => !p.flying && p.y < 0.1) && s.w.pranks.monkeys >= 0, `${peels.length} peels`);
  step(s, [{ type: "chitter", who: 0 }]); run(s, tps);
  check("...and then the monkeys need a rest", s.w.items.filter((it) => it.kind === "peel").length === s.t.monkey_peels);
  // An officer walking over a peel goes flying.
  const p = peels[0], g = s.w.guards[0];
  Object.assign(g, { x: p.x - 2, z: p.z, mode: "investigate", tx: p.x + 2, tz: p.z, timer: 0, path: [], navTick: 0 });
  for (let i = 0; i < 5 * tps && g.mode !== "slip"; i++) step(s);
  check("an officer slips on a banana peel", g.mode === "slip" || s.w.ev.slips > 0, `mode ${g.mode}`);
}

// ---- penguin parade ----
{
  const s = fresh(); offDuty(s); shelve(s, 1);
  skipTo(s, s.t.feeding_hour_1 - 0.05);
  run(s, 3 * tps);
  const bucket = s.w.items.find((it) => it.kind === "fish");
  check("at feeding time a keeper leaves a fish bucket by the pool", !!bucket && Math.hypot(bucket.x - ZOO.bucketSpot.x, bucket.z - ZOO.bucketSpot.z) < 0.1, s.w.note.text);
  park(s, 0, ZOO.poolGate.x + 0.7, ZOO.poolGate.z);
  check("the pool gate offers to open", grabLabel(s.w, s.raccoons[0], s.t) === "Open gate");
  step(s, [{ type: "grab", who: 0 }]);
  park(s, 0, bucket!.x, bucket!.z + 0.3);
  step(s, [{ type: "grab", who: 0 }]);
  check("picking up the bucket", s.raccoons[0].holding === "fish");
  run(s, 30);
  check("the penguins follow the fish", s.w.zoo.penguins.every((p) => p.mode === "follow"));
  walkTo(s, 0, 2, 9.5, 90);
  run(s, 3 * tps);
  const P = s.w.zoo.penguins, lead = P[0];
  check("...all the way to the fountain, in a line", s.w.pranks.penguins >= 0 && Math.hypot(lead.x - 0, lead.z - 5) < 9, `lead at ${lead.x.toFixed(1)},${lead.z.toFixed(1)}`);
  check("...one behind the other", P.every((p, k) => k === 0 || Math.hypot(p.x - P[k - 1].x, p.z - P[k - 1].z) < 2.5));
  // Put the bucket down: they eat, then waddle home the way they came.
  step(s, [{ type: "grab", who: 0, drop: true } as Command]);
  for (let i = 0; i < 20 * tps && s.w.items.some((it) => it.kind === "fish"); i++) step(s);
  check("they finish the fish", !s.w.items.some((it) => it.kind === "fish") && P.every((p) => p.mode === "back"));
  for (let i = 0; i < 120 * tps && !P.every((p) => p.mode === "home"); i++) step(s);
  check("...and waddle home to their pool", P.every((p) => p.mode === "home" && Math.hypot(p.x - ZOO.pool.x, p.z - ZOO.pool.z) < ZOO.pool.rx + 0.5), P.map((p) => p.mode).join(","));
}

// ---- the keepers' yard, caught on purpose ----
{
  const s = fresh(); offDuty(s); shelve(s, 1);
  park(s, 0, ZOO.yardGate.x, ZOO.yardGate.z + 0.8);
  check("the keepers' yard is locked from outside", grabLabel(s.w, s.raccoons[0], s.t) === "Locked");
  s.raccoons[0].pockets = ["keys"];
  check("...Dale's keys don't fit it any more", grabLabel(s.w, s.raccoons[0], s.t) === "Locked");
  step(s, [{ type: "grab", who: 0 }]);
  check("...(and it stays shut)", !s.w.zoo.gates.yardgate);
  s.raccoons[0].pockets = [];
  park(s, 0, ZOO.clipboard.x, ZOO.clipboard.z - 0.4);
  check("the vet cart's clipboard has the keeper's keycard", grabLabel(s.w, s.raccoons[0], s.t) === "Keycard");
  step(s, [{ type: "grab", who: 0 }]);
  check("...take it", s.raccoons[0].holding === null && s.raccoons[0].pockets.join() === "keycard" && s.w.zoo.cardTaken);
  park(s, 0, ZOO.yardGate.x, ZOO.yardGate.z + 0.8); s.raccoons[0].pockets = ["keycard"]; // (carried over)
  check("...and it opens the keepers' yard", grabLabel(s.w, s.raccoons[0], s.t) === "Unlock");
  step(s, [{ type: "grab", who: 0 }]);
  check("...open", s.w.zoo.gates.yardgate);
  s.w.zoo.gates.yardgate = false; s.raccoons[0].pockets = [];
  park(s, 0, ZOO.vetCart.x, ZOO.vetCart.z + 0.9);
  check("the vet cart has ear tags", grabLabel(s.w, s.raccoons[0], s.t) === "Ear tag");
  step(s, [{ type: "grab", who: 0 }]);
  check("taking an ear tag", s.raccoons[0].pockets.join() === "tag");
  // Barb catches the tagged raccoon.
  const g = s.w.guards[0];
  Object.assign(g, { x: s.raccoons[0].x + 0.5, z: s.raccoons[0].z, mode: "chase", target: 0, timer: 0, grace: [0, 0], lost: 0, path: [], navTick: 0 });
  for (let i = 0; i < 30 * tps && !inPen(s.raccoons[0].x, s.raccoons[0].z); i++) step(s);
  const r = s.raccoons[0];
  check("caught with a tag: the van drops you in the zoo's quarantine pen", inPen(r.x, r.z) && s.w.pranks.tagged >= 0 && s.w.van.stop === 3, `at ${r.x.toFixed(1)},${r.z.toFixed(1)} stop ${s.w.van.stop}`);
  run(s, 2 * tps);
  park(s, 0, ZOO.penDoor.x + 0.6, ZOO.penDoor.z);
  check("the pen latch lifts from inside", grabLabel(s.w, r, s.t) === "Lift latch");
  step(s, [{ type: "grab", who: 0 }]);
  walkTo(s, 0, ZOO.penDoor.x - 1.2, ZOO.penDoor.z, 5);
  check("out of the pen, into the keepers' yard", inYard(r.x, r.z) && !inPen(r.x, r.z), `at ${r.x.toFixed(1)},${r.z.toFixed(1)}`);
  park(s, 0, ZOO.yardGate.x, ZOO.yardGate.z - 0.7);
  check("the yard gate opens from inside", grabLabel(s.w, r, s.t) === "Open gate");
  step(s, [{ type: "grab", who: 0 }]);
  check("...letting your partner in", s.w.zoo.gates.yardgate);
}

// ---- Bruno the bear ----
{
  const s = fresh(); shelve(s, 1); offDuty(s);
  park(s, 1, ZOO.bearGateOut.x, ZOO.bearGateOut.z);
  check("the bear gate is bolted", grabLabel(s.w, s.raccoons[1], s.t) === "Lift latch");
  step(s, [{ type: "grab", who: 1 }]);
  check("...it won't open without the lever held", !s.w.zoo.gates.beargate);
  park(s, 0, ZOO.lever.x, ZOO.lever.z);
  check("the bolt lever", grabLabel(s.w, s.raccoons[0], s.t) === "Hold lever");
  step(s, [{ type: "grab", who: 0 }]);
  step(s, [{ type: "grab", who: 1 }]);
  check("one holds the lever, the other lifts the latch: the gate opens", s.w.zoo.gates.beargate);
  s.w.guards.forEach((g) => Object.assign(g, { mode: "patrol", timer: 0 }));
  for (const g of s.w.guests) g.food = null; // (a guest on the zoo-gate path can drop a snack by the pit, and Bruno stops to eat it)
  run(s, 6 * tps);
  const B = s.w.zoo.bear;
  check("Bruno comes out", B.mode === "out" && Math.hypot(B.x - ZOO.bear.x, B.z - ZOO.bear.z) > ZOO.bear.railR, `${B.mode} at ${B.x.toFixed(1)},${B.z.toFixed(1)}`);
  for (let i = 0; i < 70 * tps && s.w.pranks.bear < 0; i++) step(s);
  check("he follows his nose to the food court", s.w.pranks.bear >= 0 && B.mode === "raid" && s.w.att.closed > 0, `${B.mode} at ${B.x.toFixed(1)},${B.z.toFixed(1)}`);
  for (let i = 0; i < 2 * tps && !s.w.guards.every((g) => g.mode === "investigate" || g.mode === "search"); i++) step(s); // (they're told where he is every 2 s)
  check("...and the officers are after him", s.w.guards.every((g) => g.mode === "investigate" || g.mode === "search"));
  check("...near the food court", Math.hypot(B.x - FOOD_COURT.x, B.z - FOOD_COURT.z) < 6);
  for (let i = 0; i < 150 * tps && B.mode !== "home"; i++) step(s);
  check("then he wanders home and the gate is bolted", B.mode === "home" && !s.w.zoo.gates.beargate, B.mode);
}

// ---- determinism ----
{
  const a = fresh(4), b = fresh(4);
  for (const s of [a, b]) { park(s, 0, ZOO.lever.x, ZOO.lever.z); park(s, 1, ZOO.bearGateOut.x, ZOO.bearGateOut.z); step(s, [{ type: "grab", who: 0 }]); step(s, [{ type: "grab", who: 1 }]); skipTo(s, 10.4); }
  run(a, 3000); run(b, 3000);
  check("deterministic with the zoo", hashState(a) === hashState(b), `${hashState(a)} ${hashState(b)}`);
}

if (fails) { console.log(`${fails} FAILED`); process.exit(1); }
console.log("ALL PASSED");
