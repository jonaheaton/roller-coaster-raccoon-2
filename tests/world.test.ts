// Headless checks for guests, food, the first prank and Officer Barb. Run: npx tsx tests/world.test.ts
import { createState, step, hashState, type GameState, type Command } from "../src/sim/state";
import { EDGES, GATE, GUARD_ONLY, PATROL, WAYPOINTS, guardSees } from "../src/sim/world";
import { walkerClear } from "../src/sim/geom";

let fails = 0;
const check = (name: string, ok: boolean, info = "") => { console.log(`${ok ? "PASS" : "FAIL"} ${name} ${info}`); if (!ok) fails++; };

function fresh(seed = 1): GameState {
  const s = createState(seed);
  step(s, [{ type: "start" }]);
  return s;
}
const run = (s: GameState, ticks: number, cmds: (i: number) => Command[] = () => []) => { for (let i = 0; i < ticks; i++) step(s, cmds(i)); };
const park = (s: GameState, who: 0 | 1, x: number, z: number, y = 0) => Object.assign(s.raccoons[who], { x, y, z, vx: 0, vy: 0, vz: 0, climb: null, grounded: true });
// Keep a raccoon out of the way (on the snack stand roof, where Barb never looks).
const shelve = (s: GameState, who: 0 | 1) => park(s, who, -12, 1.5, 2.8);

// ---- walking network ----
{
  const badPts = WAYPOINTS.map((p, i) => (walkerClear(p.x, p.z, 0.35) ? -1 : i)).filter((i) => i >= 0);
  check("waypoints are in the open", badPts.length === 0, `blocked: ${badPts.join(",")}`);
  const bad: string[] = [];
  for (const [a, b] of EDGES) {
    const A = WAYPOINTS[a], B = WAYPOINTS[b];
    // Guests aim up to 0.35 m off each waypoint; check the worst-case offset lines too.
    // Barb-only paths (inside the dumpster yard) are walked exactly on the line.
    const offs = GUARD_ONLY.has(a) || GUARD_ONLY.has(b) ? [0] : [-0.35, 0, 0.35];
    for (const ox of offs) for (const oz of offs) {
      for (let k = 0; k <= 40; k++) {
        const x = A.x + ox + ((B.x - A.x) * k) / 40, z = A.z + oz + ((B.z - A.z) * k) / 40;
        if (!walkerClear(x, z, 0.28)) { bad.push(`${a}-${b}`); k = 99; ox; }
      }
    }
  }
  check("every path is clear of obstacles", bad.length === 0, [...new Set(bad)].join(" "));
  const isEdge = (a: number, b: number) => EDGES.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
  const gaps = PATROL.map((wp, i) => [wp, PATROL[(i + 1) % PATROL.length]]).filter(([a, b]) => a !== b && !isEdge(a, b));
  check("patrol follows the paths", gaps.length === 0, JSON.stringify(gaps));
}

// ---- Snag a snack ----
{
  const s = fresh();
  const g0 = s.w.guests[0];
  check("first guest has a corn dog outside the yard", g0.food === "corndog" && Math.hypot(g0.x + 7, g0.z - 9.6) < 0.1);
  shelve(s, 1);
  park(s, 0, -9.5, 10.5); // just inside the yard opening
  run(s, 5);
  step(s, [{ type: "chitter", who: 0 }]);
  check("chitter startles the guest and flings the food", s.w.guests[0].food === null && s.w.items.some((it) => it.kind === "corndog") && s.w.ev.flings >= 1);
  s.w.items = s.w.items.filter((it) => it.kind === "corndog"); // follow the corn dog only
  check("the guest points", s.w.guests[0].pointing > 0);
  // The corn dog flies toward the raccoon; stand under it and it's caught, or grab it where it lands.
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
  park(s, 0, -7.5, 11);
  step(s, [{ type: "move", who: 0, dx: 0, dz: 0 }, { type: "grab", who: 0 }]);
  run(s, 60);
  check("grab drops it", s.raccoons[0].holding === null && s.w.items.length === 1 && !s.w.items[0].flying);
  step(s, [{ type: "grab", who: 0 }]);
  check("grab picks it back up", s.raccoons[0].holding === "corndog" && s.w.items.length === 0, `holding=${s.raccoons[0].holding} items=${JSON.stringify(s.w.items.map((i) => [i.kind, +i.x.toFixed(2), +i.y.toFixed(2), +i.z.toFixed(2)]))} r=${[s.raccoons[0].x, s.raccoons[0].y, s.raccoons[0].z].map((v) => v.toFixed(2))}`);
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

// Put Barb somewhere specific, standing still and looking straight ahead.
function barb(s: GameState, x: number, z: number, facing: number) {
  Object.assign(s.w.guard, { x, z, facing, look: 0, mode: "search", timer: 100000, tx: x, tz: z, sus: [0, 0], target: -1 });
}
// Freeze guests far away so they don't wander into the shot.
const calmGuests = (s: GameState) => s.w.guests.forEach((g) => Object.assign(g, { x: 16.4, z: 2, wait: 1e6, food: null }));

// ---- Officer Barb: sees, chases, catches, carries to the gate ----
{
  const s = fresh(); calmGuests(s); shelve(s, 1);
  barb(s, 16.4, 4, Math.PI); // on the east path, facing -z (north)
  park(s, 0, 16.4, 1);
  s.raccoons[0].holding = "popcorn";
  check("she sees a raccoon in front of her", guardSees(s.w, s.raccoons[0], s.t));
  run(s, 30);
  check("suspicion builds", s.w.guard.sus[0] > 0.1, `sus=${s.w.guard.sus[0].toFixed(2)}`);
  for (let i = 0; i < 240 && s.w.guard.mode !== "chase"; i++) step(s);
  check("then she gives chase", s.w.guard.mode === "chase" && s.w.guard.target === 0 && s.w.ev.notices === 1, s.w.guard.mode);
  run(s, 150);
  check("catches a raccoon that stays put", s.raccoons[0].caught && s.w.guard.mode === "carry");
  check("dropped its food", s.raccoons[0].holding === null && s.w.items.filter((it) => it.kind !== "coat").length === 1);
  let held = true;
  for (let i = 0; i < 60 * 30 && s.raccoons[0].caught; i++) { step(s, [{ type: "move", who: 0, dx: 1, dz: 0 }]); if (s.raccoons[0].caught && Math.hypot(s.raccoons[0].x - s.w.guard.x, s.raccoons[0].z - s.w.guard.z) > 0.6) held = false; }
  check("carried (no escaping)", held);
  const r = s.raccoons[0];
  check("put out at the front gate", !r.caught && Math.hypot(r.x - GATE.x, r.z - GATE.z + 0.6) < 0.01 && r.stun > 0 && s.w.ev.released === 1);
  check("Barb goes back to her beat", s.w.guard.mode === "return" || s.w.guard.mode === "patrol");
}

// ---- she never looks up ----
{
  const s = fresh(); calmGuests(s); shelve(s, 1);
  barb(s, -12, 6.5, Math.PI); // facing -z, toward the snack stand
  shelve(s, 0);
  run(s, 240);
  check("raccoon on the stand roof is invisible to her", s.w.guard.sus[0] === 0 && s.w.guard.mode === "search");
}

// ---- walls block her view ----
{
  const s = fresh(); calmGuests(s); shelve(s, 1);
  barb(s, -13, 5.2, 0); // just south of the yard wall... facing +z toward the yard
  park(s, 0, -13, 9.5); // behind the 1.8 m yard wall
  check("the yard wall hides a raccoon behind it", !guardSees(s.w, s.raccoons[0], s.t));
  park(s, 0, -13, 9.5, 0);
  barb(s, -6.5, 9.5, -Math.PI / 2); // in the yard opening, looking west into the yard
  check("but from the opening she can see in", guardSees(s.w, s.raccoons[0], s.t));
}

// ---- raccoon on a dumpster: she stares, but doesn't chase what she can't reach ----
{
  const s = fresh(); calmGuests(s); shelve(s, 1);
  barb(s, -12.4, 8.8, 0); // facing the dumpster from the yard side
  park(s, 0, -12.4, 10.5, 1.3); // on top of dumpster 2
  run(s, 150);
  check("she spots a raccoon on a dumpster", s.w.guard.sus[0] > 0.5, s.w.guard.sus[0].toFixed(2));
  run(s, 60 * 15);
  check("but never chases or catches it up there", s.w.ev.notices === 0 && !s.raccoons[0].caught, s.w.guard.mode);
}
// ---- after being put out at the gate, a grace period ----
{
  const s = fresh(); calmGuests(s); shelve(s, 1);
  barb(s, 2, 9, Math.PI);
  park(s, 0, 2, 7);
  for (let i = 0; i < 60 * 30 && !s.raccoons[0].caught; i++) step(s);
  for (let i = 0; i < 60 * 30 && s.raccoons[0].caught; i++) step(s);
  const n = s.w.ev.notices;
  barb(s, GATE.x, GATE.z - 3, 0); // stood right by the gate, facing the released raccoon
  s.w.guard.mode = "patrol";
  run(s, 60 * (s.t.guard_release_grace - 1.5));
  check("released raccoon isn't re-noticed straight away", s.w.ev.released === 1 && s.w.ev.notices === n && !s.raccoons[0].caught, `notices ${s.w.ev.notices - n}`);
}

// ---- chitter near Barb makes her come and look ----
{
  const s = fresh(); calmGuests(s); shelve(s, 1);
  barb(s, 0, 8.6, Math.PI); // facing away (north)
  s.w.guard.mode = "patrol";
  park(s, 0, -4, 12);
  step(s, [{ type: "chitter", who: 0 }]);
  check("she investigates a chitter", s.w.guard.mode === "investigate" && Math.hypot(s.w.guard.tx + 4, s.w.guard.tz - 12) < 0.01);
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
  run(a, 6000, script); run(b, 6000, script);
  check("deterministic over 100 s of play", hashState(a) === hashState(b) && JSON.stringify(a.w) === JSON.stringify(b.w));
  const moved = a.w.guests.filter((g, i) => Math.hypot(g.x - createState(7).w.guests[i].x, g.z - createState(7).w.guests[i].z) > 1).length;
  check("guests wander the park", moved >= 10, `${moved}/15 moved`);
}

console.log(fails ? `\n${fails} FAILED` : "\nALL PASSED");
if (fails) process.exit(1);
