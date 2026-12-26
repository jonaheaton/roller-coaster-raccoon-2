// Headless checks for guests, food, the first prank and the two officers. Run: npx tsx tests/world.test.ts
import { createState, step, hashState, type GameState, type Command } from "../src/sim/state";
import { CLASSIC } from "./classic";
import { BEATS, EDGES, RELEASE, VAN_STOPS, WAYPOINTS, guardSees, route } from "../src/sim/world";
import { walkerClear } from "../src/sim/geom";
import { LAYOUT, insidePark, spawns } from "../src/sim/level";

let fails = 0;
const check = (name: string, ok: boolean, info = "") => { console.log(`${ok ? "PASS" : "FAIL"} ${name} ${info}`); if (!ok) fails++; };

function fresh(seed = 1): GameState {
  const s = createState(seed, CLASSIC);
  step(s, [{ type: "start" }]);
  return s;
}
const run = (s: GameState, ticks: number, cmds: (i: number) => Command[] = () => []) => { for (let i = 0; i < ticks; i++) step(s, cmds(i)); };
const park = (s: GameState, who: 0 | 1, x: number, z: number, y = 0) => Object.assign(s.raccoons[who], { x, y, z, vx: 0, vy: 0, vz: 0, climb: null, grounded: true });
// Keep a raccoon out of the way (on the snack stand roof, where nobody looks).
const shelve = (s: GameState, who: 0 | 1) => park(s, who, -10, 12.4, 2.8);
const barbOf = (s: GameState) => s.w.guards[0];
const daleOf = (s: GameState) => s.w.guards[1];
// Put Barb somewhere specific, standing still and looking straight ahead. Dale goes off duty far away.
function barb(s: GameState, x: number, z: number, facing: number) {
  Object.assign(barbOf(s), { x, z, facing, look: 0, mode: "search", timer: 100000, tx: x, tz: z, sus: [0, 0], target: -1 });
  Object.assign(daleOf(s), { x: 30, z: -14, mode: "pause", timer: 1e9, grace: [1e9, 1e9] });
}
// Freeze guests far away so they don't wander into the shot.
const calmGuests = (s: GameState) => s.w.guests.forEach((g) => Object.assign(g, { x: 24, z: 4, wait: 1e6, food: null }));

// ---- the park ----
{
  check("the raccoons start outside the park", spawns.every((p) => !insidePark(p.x, p.z)));
  check("the release spot (dumpster alley) is outside the park", !insidePark(RELEASE.x, RELEASE.z));
  check("the front gate is open", walkerClear(LAYOUT.gate[0], LAYOUT.gate[1], 0.3) && walkerClear(LAYOUT.gate[0], LAYOUT.gate[1] - 1, 0.3) && walkerClear(LAYOUT.gate[0], LAYOUT.gate[1] + 1, 0.3));
}

// ---- walking network ----
{
  const badPts = WAYPOINTS.map((p, i) => (walkerClear(p.x, p.z, 0.35) ? -1 : i)).filter((i) => i >= 0);
  check("waypoints are in the open", badPts.length === 0, `blocked: ${badPts.join(",")}`);
  check("waypoints are all inside the park", WAYPOINTS.every((p) => insidePark(p.x, p.z)));
  const bad: string[] = [];
  for (const [a, b] of EDGES) {
    const A = WAYPOINTS[a], B = WAYPOINTS[b];
    for (let k = 0; k <= 40; k++) {
      const x = A.x + ((B.x - A.x) * k) / 40, z = A.z + ((B.z - A.z) * k) / 40;
      if (!walkerClear(x, z, 0.28)) { bad.push(`${a}-${b}`); break; }
    }
  }
  check("every path is clear of obstacles", bad.length === 0, [...new Set(bad)].join(" "));
  const unreachable = BEATS.flatMap((beat) => beat.map((wp, i) => [wp, beat[(i + 1) % beat.length]]).filter(([a, b]) => a !== b && route(WAYPOINTS[a].x, WAYPOINTS[a].z, WAYPOINTS[b].x, WAYPOINTS[b].z).length === 0));
  check("both officers' beats can be walked", unreachable.length === 0, JSON.stringify(unreachable));
}

// ---- Snag a snack ----
{
  const s = fresh();
  const g0 = s.w.guests[0];
  check("first guest has a corn dog just inside the front gate", g0.food === "corndog" && Math.hypot(g0.x - LAYOUT.first_guest[0], g0.z - LAYOUT.first_guest[1]) < 0.1);
  shelve(s, 1);
  park(s, 0, g0.x, g0.z + 3);
  run(s, 5);
  step(s, [{ type: "chitter", who: 0 }]);
  check("chitter startles the guest and flings the food", s.w.guests[0].food === null && s.w.items.some((it) => it.kind === "corndog") && s.w.ev.flings >= 1);
  s.w.items = s.w.items.filter((it) => it.kind === "corndog"); // follow the corn dog only
  check("the guest points", s.w.guests[0].pointing > 0);
  let caught = false;
  for (let i = 0; i < 120 && !caught; i++) {
    const it = s.w.items[0];
    if (it) { const r = s.raccoons[0]; const dx = it.x - r.x, dz = it.z - r.z, d = Math.hypot(dx, dz); step(s, [{ type: "move", who: 0, dx: d > 0.2 ? dx / d : 0, dz: d > 0.2 ? dz / d : 0 }]); }
    else step(s);
    caught = s.raccoons[0].holding !== null;
    if (!caught && s.w.items[0] && !s.w.items[0].flying) { step(s, [{ type: "grab", who: 0 }]); caught = s.raccoons[0].holding !== null; }
  }
  check("raccoon gets the corn dog", s.raccoons[0].holding === "corndog", `items=${s.w.items.length}`);
  check("Snag a snack done, coins pop", s.w.pranks.snack > 0 && s.w.coins === s.t.snack_coins && s.w.ev.coinPops === 1);
  s.w.items = [];
  for (const g of s.w.guards) g.grace = [1e6, 1e6]; // (nobody eats it)
  park(s, 0, -3, 21);
  step(s, [{ type: "move", who: 0, dx: 0, dz: 0 }, { type: "grab", who: 0 }]);
  run(s, 60);
  const loose = () => s.w.items.filter((it) => !["ball", "drink", "ketchup"].includes(it.kind)); // (the dunk tank's softballs sit in their bucket)
  check("grab drops it", s.raccoons[0].holding === null && loose().length === 1 && !loose()[0].flying);
  step(s, [{ type: "grab", who: 0 }]);
  check("grab picks it back up", s.raccoons[0].holding === "corndog" && loose().length === 0);
  check("coins only once", s.w.coins === s.t.snack_coins);
}

// ---- snatch from a guest's hand ----
{
  const s = fresh();
  shelve(s, 1);
  const gu = s.w.guests.find((g) => g.food && g.id !== 0)!;
  Object.assign(gu, { wait: 600, startled: 0, pointing: 0 });
  park(s, 0, gu.x + 0.6, gu.z);
  step(s, [{ type: "grab", who: 0 }]);
  check("snatch food from a guest", s.raccoons[0].holding !== null && gu.food === null && gu.pointing > 0);
}

// ---- Officer Barb: sees, chases, bags, and the van takes the raccoon away ----
{
  const s = fresh(); calmGuests(s); shelve(s, 1);
  barb(s, 21, 7, Math.PI); // in the carousel gardens, facing -z (north)
  park(s, 0, 21, 4);
  s.raccoons[0].holding = "popcorn";
  check("she sees a raccoon in front of her", guardSees(s.w, barbOf(s), s.raccoons[0], s.t));
  run(s, 30);
  check("suspicion builds", barbOf(s).sus[0] > 0.1, `sus=${barbOf(s).sus[0].toFixed(2)}`);
  for (let i = 0; i < 240 && barbOf(s).mode !== "chase"; i++) step(s);
  check("then she gives chase", barbOf(s).mode === "chase" && barbOf(s).target === 0 && s.w.ev.notices === 1, barbOf(s).mode);
  run(s, 150);
  check("catches a raccoon that stays put: into the sack", s.raccoons[0].caught && barbOf(s).mode === "bag");
  check("dropped its food", s.raccoons[0].holding === null && s.w.items.filter((it) => it.kind !== "coat" && it.kind !== "coin" && it.kind !== "ball" && it.kind !== "drink" && it.kind !== "ketchup").length === 1);
  let held = true, t0 = s.tick;
  for (let i = 0; i < 60 * 30 && s.raccoons[0].caught; i++) { step(s, [{ type: "move", who: 0, dx: 1, dz: 0 }]); if (s.raccoons[0].caught && Math.hypot(s.raccoons[0].x - barbOf(s).x, s.raccoons[0].z - barbOf(s).z) > 0.6) held = false; }
  const secs = (s.tick - t0) / 60;
  check("held in the sack (no escaping)", held);
  const r = s.raccoons[0];
  check("the van takes it to the dumpster alley quickly", !r.caught && Math.hypot(r.x - RELEASE.x, r.z - RELEASE.z) < 0.01 && r.stun > 0 && s.w.ev.released === 1 && secs < 5, `${secs.toFixed(1)} s`);
  check("the van came to the nearest stop", s.w.van.stop >= 0 && VAN_STOPS.every((v) => Math.hypot(v.x - 21, v.z - 4) >= Math.hypot(VAN_STOPS[s.w.van.stop].x - 21, VAN_STOPS[s.w.van.stop].z - 4) - 0.01));
  check("Barb goes back to her beat", barbOf(s).mode === "return" || barbOf(s).mode === "patrol");
}

// ---- your partner can free you from the sack ----
{
  const s = fresh(); calmGuests(s);
  barb(s, 21, 7, Math.PI);
  park(s, 0, 21, 6.4);
  Object.assign(barbOf(s), { mode: "chase", target: 0, sus: [1, 0], lost: 0 });
  for (let i = 0; i < 60 && !s.raccoons[0].caught; i++) step(s);
  park(s, 1, 22.5, 8.5);
  step(s, [{ type: "chitter", who: 1 }]);
  check("partner chitters at the officer: the sack drops", !s.raccoons[0].caught && s.w.ev.released === 1 && Math.hypot(s.raccoons[0].x - 21, s.raccoons[0].z - 7) < 1.5);
}

// ---- they never look up ----
{
  const s = fresh(); calmGuests(s); shelve(s, 1);
  barb(s, -10, 17.5, Math.PI); // facing -z, toward the snack stand
  shelve(s, 0);
  run(s, 240);
  check("raccoon on the stand roof is invisible to her", barbOf(s).sus[0] === 0 && barbOf(s).mode === "search");
}

// ---- walls block the view ----
{
  const s = fresh(); calmGuests(s); shelve(s, 1);
  barb(s, 8, 15.4, 0); // north of the ticket booth, facing +z toward it
  park(s, 0, 8, 22); // behind the booth
  check("the booth hides a raccoon behind it", !guardSees(s.w, barbOf(s), s.raccoons[0], s.t));
  barb(s, 12, 22, -Math.PI / 2); // round the side, looking west
  check("but from round the side she can see it", guardSees(s.w, barbOf(s), s.raccoons[0], s.t));
}

// ---- outside the fence is not their business ----
{
  const s = fresh(); calmGuests(s); shelve(s, 1);
  barb(s, 0, 21.5, 0); // in the gateway, facing out
  park(s, 0, 0, 28); // on the street, in plain view through the open gate
  run(s, 120);
  check("an officer ignores a raccoon outside the park", barbOf(s).sus[0] === 0);
}

// ---- raccoon on the counter: she stares, but doesn't chase what she can't reach ----
{
  const s = fresh(); calmGuests(s); shelve(s, 1);
  barb(s, -10, 17.5, Math.PI);
  park(s, 0, -10, 14, 1.1); // on the snack counter
  run(s, 150);
  check("she spots a raccoon on the counter", barbOf(s).sus[0] > 0.5, barbOf(s).sus[0].toFixed(2));
  run(s, 60 * 15);
  check("but never chases or catches it up there", s.w.ev.notices === 0 && !s.raccoons[0].caught, barbOf(s).mode);
}

// ---- after the van, a grace period ----
{
  const s = fresh(); calmGuests(s); shelve(s, 1);
  barb(s, 2, 15, Math.PI);
  park(s, 0, 2, 13);
  for (let i = 0; i < 60 * 30 && !s.raccoons[0].caught; i++) step(s);
  for (let i = 0; i < 60 * 30 && s.raccoons[0].caught; i++) step(s);
  const n = s.w.ev.notices;
  park(s, 0, 0, 21); // straight back in through the gate
  barb(s, 0, 17, 0); // right there, facing the raccoon
  barbOf(s).mode = "patrol";
  run(s, 60 * (s.t.guard_release_grace - 2));
  check("released raccoon isn't re-noticed straight away", s.w.ev.released === 1 && s.w.ev.notices === n && !s.raccoons[0].caught, `notices ${s.w.ev.notices - n}`);
}

// ---- chitter brings the nearest officer to look ----
{
  const s = fresh(); calmGuests(s); shelve(s, 1);
  barb(s, 0, 13, Math.PI); // facing away (north)
  barbOf(s).mode = "patrol";
  park(s, 0, -4, 18);
  step(s, [{ type: "chitter", who: 0 }]);
  check("she investigates a chitter", barbOf(s).mode === "investigate" && Math.hypot(barbOf(s).tx + 4, barbOf(s).tz - 18) < 0.01);
}

// ---- two officers on two beats ----
{
  const s = fresh(3); calmGuests(s);
  park(s, 0, -37, 13); park(s, 1, -37, 17); // the raccoons stay in the alley
  let barbWest = 0, daleEast = 0, n = 0;
  for (let i = 0; i < 60 * 180; i++) { step(s); if (i % 60 === 0) { n++; if (barbOf(s).x < 8) barbWest++; if (daleOf(s).x > -3) daleEast++; } }
  check("Barb walks the west side, Dale the east", barbWest / n > 0.8 && daleEast / n > 0.8, `${barbWest}/${n} ${daleEast}/${n}`);
}

// ---- determinism with everything going on ----
{
  const script = (i: number): Command[] => [
    { type: "move", who: 0, dx: Math.sin(i / 50), dz: Math.cos(i / 70) },
    { type: "move", who: 1, dx: Math.cos(i / 40), dz: -Math.sin(i / 90) },
    ...(i % 400 === 7 ? [{ type: "chitter", who: 0 } as Command] : []),
    ...(i % 333 === 5 ? [{ type: "grab", who: 1 } as Command] : []),
    ...(i % 97 === 3 ? [{ type: "jump", who: 0 } as Command] : []),
  ];
  const a = fresh(7), b = fresh(7);
  for (const s of [a, b]) { park(s, 0, 0, 13); park(s, 1, 4, 13); }
  run(a, 6000, script); run(b, 6000, script);
  check("deterministic over 100 s of play", hashState(a) === hashState(b) && JSON.stringify(a.w) === JSON.stringify(b.w));
  const moved = a.w.guests.filter((g, i) => Math.hypot(g.x - createState(7, CLASSIC).w.guests[i].x, g.z - createState(7, CLASSIC).w.guests[i].z) > 1).length;
  check("guests wander the park", moved >= 10, `${moved}/15 moved`);
}

// ---- Officer Barb starts well away from the first snack, then comes round on her beat ----
{
  const s = createState(1, CLASSIC); step(s, [{ type: "start" }]);
  const [sx, sz] = LAYOUT.first_guest, barb = s.w.guards[0], away = () => Math.hypot(barb.x - sx, barb.z - sz), tps = s.t.ticksPerSecond;
  for (const r of s.raccoons) Object.assign(r, { x: -37, z: 20 });
  let nearest = away(), near = -1; const start = nearest;
  for (let i = 1; i <= 75 * tps; i++) { step(s, []); if (i <= 30 * tps) nearest = Math.min(nearest, away()); if (near < 0 && away() < s.t.guard_sight_range) near = i / tps; }
  check("Barb starts far from the first snack and isn't in sight of it for the first half minute", start > 25 && nearest > s.t.guard_sight_range + 5, `${start.toFixed(0)} m at the start, nearest ${nearest.toFixed(0)} m`);
  check("...but her beat brings her past it soon after", near > 30 && near < 60, `${near.toFixed(0)} s`);
}

{ // ---- loose change goes in the purse, never in the mouth ----
  const s = createState(3, { crowd_size: 0, guest_count: 0 }); step(s, [{ type: "start" }]); const r = s.raccoons[0], coin = (x: number, y: number, flying: boolean) => s.w.items.push({ id: s.w.nextId++, kind: "coin", x, y, z: 19, vx: 0, vy: 0, vz: 0, flying, age: 0 });
  Object.assign(r, { x: 0, y: 0, z: 19, vx: 0, vz: 0, vy: 0, grounded: true }); s.w.guards.forEach((g, i) => Object.assign(g, { x: 30 + i, z: -20, mode: "pause", timer: 1e6 }));
  coin(0.8, 0, false); step(s); const lying = s.w.coins === 0; step(s, [{ type: "grab", who: 0 }]); check("a coin just out of pocketing range: Grab pockets it", lying && s.w.coins === 1 && r.holding === null && !s.w.items.some((i) => i.kind === "coin") && s.w.payBy === 0);
  coin(0, 1.2, true); for (let i = 0; i < 60; i++) step(s); check("...and one caught in the air goes the same way", s.w.coins === 2 && r.holding === null && !s.w.items.some((i) => i.kind === "coin"));
  r.holding = "corndog"; coin(0.8, 0, false); step(s, [{ type: "grab", who: 0 }]); check("with full paws Grab still puts down what's in them", r.holding === null && s.w.coins === 2);
}

console.log(fails ? `\n${fails} FAILED` : "\nALL PASSED");
if (fails) process.exit(1);
