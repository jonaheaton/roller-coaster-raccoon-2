// Festival Green (Park 3.0 slice 3): the moved front gate, the piñata, Dunk Dale, the cotton-candy
// cloud and the fireworks. Run: npx tsx tests/festival.test.ts
import { createState, step, type GameState, type Command } from "../src/sim/state";
import { CLASSIC } from "./classic";
import { route, guardSees } from "../src/sim/world";
import { insidePark, LAYOUT } from "../src/sim/level";
import { walkerClear } from "../src/sim/geom";
import { skipTo } from "../src/sim/schedule";
import { FEST } from "../src/sim/festival";
import { grabLabel } from "../src/sim/attractions";

let fails = 0;
const check = (name: string, ok: boolean, info = "") => { console.log(`${ok ? "PASS" : "FAIL"} ${name} ${info}`); if (!ok) fails++; };
function fresh(seed = 1): GameState { const s = createState(seed, CLASSIC); step(s, [{ type: "start" }]); return s; }
const run = (s: GameState, ticks: number, cmds: (i: number) => Command[] = () => []) => { for (let i = 0; i < ticks; i++) step(s, cmds(i)); };
const park = (s: GameState, who: 0 | 1, x: number, z: number, y = 0) => Object.assign(s.raccoons[who], { x, y, z, vx: 0, vy: 0, vz: 0, climb: null, grounded: true, ride: null, sewer: null, stun: 0, holding: null });
const offDuty = (s: GameState) => s.w.guards.forEach((g, i) => Object.assign(g, { x: 20 + i * 5, z: 20, mode: "pause", timer: 1e9, grace: [1e9, 1e9] }));
const shelve = (s: GameState, who: 0 | 1) => park(s, who, 30, 20);
const grab = (who: 0 | 1): Command => ({ type: "grab", who });
const tps = 60;

// ---- the land ----
{
  const [gx, gz] = LAYOUT.gate;
  check("the front gate moved south to the street", gz > 40 && insidePark(gx, gz - 1.5) && !insidePark(gx, gz + 2));
  check("Festival Green is inside the fence", [FEST.stage, FEST.pavilion, FEST.tank, FEST.cart, FEST.rack, FEST.shop].every((p) => insidePark(p.x, p.z)));
  check("the festival's spots are walkable", [FEST.crank, FEST.fuse, FEST.stand, { x: FEST.target.x, z: FEST.target.z + 2.5 }].every((p) => walkerClear(p.x, p.z, 0.3)));
  const r = route(0, gz - 1, 0, 5);
  check("guests can walk from the gate to the fountain", r.length > 2, `${r.length} waypoints`);
}

// ---- the piñata: the top of a stack whacks it till it bursts ----
{
  const s = fresh(); offDuty(s);
  park(s, 0, FEST.pinata.x + 0.4, FEST.pinata.z); park(s, 1, FEST.pinata.x + 0.4, FEST.pinata.z);
  check("one raccoon can't reach the piñata", grabLabel(s.w, s.raccoons[0], s.t) !== "Whack piñata");
  step(s, [{ type: "stack", who: 0 }]);
  check("the top of a stack can", grabLabel(s.w, s.raccoons[0], s.t) === "Whack piñata", `label=${grabLabel(s.w, s.raccoons[0], s.t)}`);
  const coins = s.w.coins;
  for (let k = 0; k < s.t.pinata_whacks; k++) { step(s, [grab(0)]); run(s, 10); }
  check("it bursts after pinata_whacks whacks", s.w.fest.pinata === -1 && s.w.pranks.pinata >= 0, `coins ${coins} -> ${s.w.coins}`);
  check("coins rain down", s.w.items.filter((it) => it.kind === "coin").length >= s.t.pinata_coins_scattered - 1);
  check("nearby guests dive in", s.w.guests.some((g) => g.lure === -2) || s.w.guests.every((g) => Math.hypot(g.x - FEST.pinata.x, g.z - FEST.pinata.z) > s.t.pinata_crowd_radius));
}

// ---- Dunk Dale ----
{
  const s = fresh(); shelve(s, 1);
  s.w.guards.forEach((g) => Object.assign(g, { mode: "patrol" }));
  skipTo(s, s.t.dunk_hour + 0.01);
  run(s, 2);
  const dale = s.w.guards[1];
  check("at noon Dale goes on dunk-tank duty", s.w.fest.duty === "walk" && dale.mode === "dunk", `duty=${s.w.fest.duty} mode=${dale.mode}`);
  for (let i = 0; i < 120 * tps && s.w.fest.duty === "walk"; i++) step(s, []);
  check("he gets to the tank and sits on the plank", s.w.fest.duty === "seated", `duty=${s.w.fest.duty} at ${dale.x.toFixed(1)},${dale.z.toFixed(1)}`);
  park(s, 0, FEST.target.x, FEST.target.z + 3);
  check("sitting on the plank he sees nothing", !guardSees(s.w, dale, s.raccoons[0], s.t));
  s.raccoons[0].holding = "popcorn"; s.raccoons[0].facing = Math.PI; // facing north, at the target
  step(s, [{ type: "throw", who: 0 }]);
  run(s, 90);
  check("a throw at the target dunks him", s.w.fest.dunks === 1 && s.w.pranks.dunk >= 0, `duty=${s.w.fest.duty}`);
  check("his keyring flies out", s.w.att.keysDropped && s.w.items.some((it) => it.kind === "keys"));
  run(s, (s.t.dunk_wet_time + 1) * tps);
  check("he climbs back on, dripping", s.w.fest.duty === "seated");
  skipTo(s, s.t.dunk_hour + 2.55);
  run(s, 5);
  check("after the hour he goes back on patrol", s.w.fest.duty === "done" && dale.mode !== "dunk", `mode=${dale.mode}`);
}

// ---- a brawl calls Dale off the tank, and he goes back when it's over ----
{
  const s = fresh(); shelve(s, 1); shelve(s, 0);
  s.w.guards.forEach((g) => Object.assign(g, { mode: "patrol" }));
  const f = s.w.fest, dale = s.w.guards[1], until = (ok: () => boolean, secs: number) => { for (let i = 0; i < secs * tps && !ok(); i++) step(s, []); return ok(); };
  skipTo(s, s.t.dunk_hour + 0.01); until(() => f.duty === "seated", 60);
  // The stand is sold out at lunch: brawls, one after another.
  s.w.att.stock = 0; s.w.att.restock = 1e9;
  check("a brawl calls him off the plank", until(() => f.duty === "away" && dale.mode === "brawl", 60), `duty=${f.duty}`);
  check("...he goes back to the tank when it's over", until(() => f.duty === "seated", s.t.brawl_time + 25), `duty=${f.duty} mode=${dale.mode}`);
  check("...a second brawl calls him off again", until(() => f.duty === "away", 60), `duty=${f.duty}`);
  s.w.att.stock = 6; s.w.att.restock = 0;
  check("...and he goes back again", until(() => f.duty === "seated", s.t.brawl_time + 25), `duty=${f.duty}`);
  s.raccoons[0].holding = null; const n = f.dunks;
  park(s, 0, FEST.target.x, FEST.target.z + 3); s.raccoons[0].holding = "ball"; s.raccoons[0].facing = Math.PI;
  step(s, [{ type: "throw", who: 0 }]); run(s, 90);
  check("...where he can be dunked", f.dunks === n + 1);
}
{ // A brawl on when his slot ends: straight back to his beat, not the tank.
  const s = fresh(); shelve(s, 1); shelve(s, 0);
  s.w.guards.forEach((g) => Object.assign(g, { mode: "patrol" }));
  const f = s.w.fest, dale = s.w.guards[1];
  skipTo(s, s.t.dunk_hour + 0.01); for (let i = 0; i < 60 * tps && f.duty !== "seated"; i++) step(s, []);
  s.w.att.stock = 0; s.w.att.restock = 1e9; s.w.moods!.hungerT = 1e4; run(s, 2);
  check("a brawl near the end of his slot", f.duty === "away", `duty=${f.duty}`);
  s.w.att.stock = 6; skipTo(s, s.t.dunk_hour + 2.55); run(s, 2);
  const left = f.duty; run(s, (s.t.brawl_time + 2) * tps);
  check("...and when the slot is over he's off duty, back on his beat", left === "done" && f.duty === "done" && dale.mode !== "dunk" && dale.mode !== "brawl", `duty=${f.duty} mode=${dale.mode}`);
  const at = { x: dale.x, z: dale.z }; run(s, 5 * tps);
  check("...and really walking it", Math.hypot(dale.x - at.x, dale.z - at.z) > 1);
}

// ---- the softball bucket ----
{
  const s = fresh(); offDuty(s); shelve(s, 1);
  run(s, 6 * tps);
  const balls = () => s.w.items.filter((it) => it.kind === "ball");
  check("the bucket fills with three softballs", balls().length === 3, `${balls().length}`);
  const b0 = balls()[0];
  park(s, 0, b0.x, b0.z + 0.3); step(s, [grab(0)]);
  check("you can take one", s.raccoons[0].holding === "ball");
  s.raccoons[0].facing = 0; step(s, [{ type: "throw", who: 0 }]); run(s, 8 * tps);
  check("a thrown one comes back to the bucket", balls().length === 3 && balls().every((b) => Math.hypot(b.x - FEST.balls.x, b.z - FEST.balls.z) < 0.6) && s.raccoons[0].holding === null, `${balls().length}`);
}

// ---- the cotton-candy cloud ----
{
  const s = fresh(); offDuty(s); shelve(s, 1);
  park(s, 0, FEST.crank.x, FEST.crank.z);
  check("the crank is there", grabLabel(s.w, s.raccoons[0], s.t) === "Crank");
  s.w.att.lights = false;
  step(s, [grab(0)]);
  check("no power, no cloud", s.w.fest.cloud === 0);
  s.w.att.lights = true;
  step(s, [grab(0)]);
  check("cranking makes a cloud", s.w.fest.cloud > 0);
  park(s, 0, 30, 25);
  const barb = s.w.guards[0];
  Object.assign(barb, { x: FEST.cart.x - 4, z: FEST.cart.z, mode: "investigate", tx: FEST.cart.x, tz: FEST.cart.z, path: [], navTick: 0, timer: 0 });
  run(s, 5 * tps);
  check("an officer who walks in is stuck fast", barb.mode === "slip" && s.w.pranks.cotton >= 0, `mode=${barb.mode} at ${barb.x.toFixed(1)},${barb.z.toFixed(1)}`);
  check("and can't see a thing", !guardSees(s.w, barb, { ...s.raccoons[0], x: barb.x + 1, z: barb.z, y: 0 } as never, s.t));
}

// ---- fireworks ----
{
  const s = fresh(); shelve(s, 1);
  s.w.guards.forEach((g) => Object.assign(g, { mode: "patrol" }));
  park(s, 0, FEST.fuse.x, FEST.fuse.z);
  check("light the fuse", grabLabel(s.w, s.raccoons[0], s.t) === "Light fuse");
  step(s, [grab(0)]);
  check("everyone stares up at the show", s.w.guards.every((g) => g.mode === "gaze") && s.w.pranks.fireworks >= 0, s.w.guards.map((g) => g.mode).join());
  check("the rack is spent", !s.w.fest.rockets && grabLabel(s.w, s.raccoons[0], s.t) !== "Light fuse");
  run(s, (s.t.fireworks_time + 1) * tps);
  check("then back to work", s.w.guards.every((g) => g.mode !== "gaze"));
  skipTo(s, 6); run(s, 2); // (tomorrow morning)
  check("a new day: the rack is reloaded (and there's a new piñata)", s.w.fest.rockets && s.w.fest.pinata === 0);
  const s2 = fresh(); s2.w.guards.forEach((g) => Object.assign(g, { mode: "patrol" }));
  skipTo(s2, s2.t.fireworks_hour + 0.01); run(s2, 2);
  check("the 9 pm show stops the officers too (no coins for that one)", s2.w.guards.every((g) => g.mode === "gaze") && s2.w.pranks.fireworks < 0);
}

console.log(fails ? `${fails} FAILED` : "ALL PASSED");
process.exit(fails ? 1 : 0);
