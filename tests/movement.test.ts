// Headless checks that the park's climb routes work. Run: npx tsx tests/movement.test.ts
import { createState, step, hourOf, type GameState, type Command } from "../src/sim/state";
import { CLASSIC } from "./classic";

let fails = 0;
const check = (name: string, ok: boolean, info = "") => { console.log(`${ok ? "PASS" : "FAIL"} ${name} ${info}`); if (!ok) fails++; };

function fresh(x: number, z: number, y = 0): GameState {
  const s = createState(1, CLASSIC);
  step(s, [{ type: "start" }]);
  Object.assign(s.raccoons[0], { x, y, z, vx: 0, vy: 0, vz: 0 });
  Object.assign(s.raccoons[1], { x: 20, z: 16, y: 0 });
  for (let i = 0; i < 30; i++) step(s); // settle
  return s;
}
// Push in a direction until the raccoon finishes a climb (or time runs out), then let it settle.
function hold(s: GameState, dx: number, dz: number, secs: number, extra: (t: number) => Command[] = () => [], untilClimb = true) {
  const c0 = s.raccoons[0].climbs;
  for (let i = 0; i < secs * 60; i++) {
    step(s, [{ type: "move", who: 0, dx, dz }, ...extra(i)]);
    if (untilClimb && s.raccoons[0].climbs > c0 && !s.raccoons[0].climb) break;
  }
  for (let i = 0; i < 20; i++) step(s, [{ type: "move", who: 0, dx: 0, dz: 0 }]);
}
const r = (s: GameState) => s.raccoons[0];

// Settles on the ground.
let s = fresh(2, 13);
check("stands on ground", r(s).y === 0 && r(s).grounded);

// Walk into a dumpster and auto-climb it.
s = fresh(-37.9, 13);
hold(s, -1, 0, 2);
check("auto-climbs dumpster", Math.abs(r(s).y - 1.3) < 1e-6, `y=${r(s).y.toFixed(2)}`);

// Jump-climb is instant-ish: jumping at the dumpster climbs it.
s = fresh(-38.1, 13);
hold(s, -1, 0, 0.6, (i) => (i === 2 ? [{ type: "jump", who: 0 }] : []));
check("jump at dumpster climbs", r(s).y > 1.2, `y=${r(s).y.toFixed(2)}`);

// The snack stand building (2.8) is too tall from the ground, so the raccoon stays down...
s = fresh(-10, 10.6);
hold(s, 0, 1, 2);
check("stand too tall from ground", r(s).y < 0.01, `y=${r(s).y.toFixed(2)}`);
// ...but counter (1.1) -> stand (2.8) -> awning (3.15) works.
s = fresh(-10, 15.6);
hold(s, 0, -1, 1.5);
check("climb counter", Math.abs(r(s).y - 1.1) < 1e-6, `y=${r(s).y.toFixed(2)}`);
hold(s, 0, -1, 2);
check("then the stand roof", r(s).y >= 2.79, `y=${r(s).y.toFixed(2)}`);
hold(s, 0, 1, 2);
check("then onto the awning", r(s).y >= 3.14, `y=${r(s).y.toFixed(2)} z=${r(s).z.toFixed(2)}`);

// Lamp post -> carousel roof.
s = fresh(9.3, 4);
hold(s, 1, 0, 1.5);
check("climb lamp", r(s).y >= 2.39, `y=${r(s).y.toFixed(2)}`);
// The carousel roof is jump-only: walking into it from the lamp must not climb it...
hold(s, 1, 0, 1.5);
check("lamp to roof needs a jump", r(s).y < 2.41, `y=${r(s).y.toFixed(2)} x=${r(s).x.toFixed(2)}`);
// ...but jumping at it does.
hold(s, 1, 0, 1.5, (i) => (i === 2 ? [{ type: "jump", who: 0 }] : []));
check("jump from lamp to carousel roof", r(s).y >= 3.19, `y=${r(s).y.toFixed(2)} x=${r(s).x.toFixed(2)}`);

// The merry-go-round carries a raccoon standing on it round the centre pole.
s = fresh(17.5, 4, 0.5);
{
  const a0 = Math.atan2(r(s).x - 15, r(s).z - 4), rad0 = Math.hypot(r(s).x - 15, r(s).z - 4), f0 = r(s).facing;
  for (let i = 0; i < 120; i++) step(s, [{ type: "move", who: 0, dx: 0, dz: 0 }]);
  const a1 = Math.atan2(r(s).x - 15, r(s).z - 4), rad1 = Math.hypot(r(s).x - 15, r(s).z - 4);
  const turned = ((a1 - a0 + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  check("carousel carries a rider", Math.abs(turned - 0.7) < 0.03 && Math.abs(rad1 - rad0) < 1e-6 && Math.abs(r(s).y - 0.5) < 1e-6, `turned=${turned.toFixed(3)} rad=${rad0.toFixed(2)}->${rad1.toFixed(2)}`);
  check("rider turns with the carousel", Math.abs(r(s).facing - f0 - 0.7) < 0.03, `dfacing=${(r(s).facing - f0).toFixed(3)}`);
}
// Off the platform, nothing moves.
s = fresh(15, 12.5);
{ const x0 = r(s).x, z0 = r(s).z; for (let i = 0; i < 120; i++) step(s); check("ground does not spin", r(s).x === x0 && r(s).z === z0); }

// Fountain top basin is out of reach alone (needs stacking later).
s = fresh(0, 9);
hold(s, 0, -1, 4, (i) => (i % 30 === 0 ? [{ type: "jump", who: 0 }] : []), false);
check("fountain basin unreachable solo", r(s).y < 1.5, `maxY=${r(s).maxY.toFixed(2)}`);

// Fences hold.
s = fresh(-7, 39.5); // (the festival green's south fence, by the street)
hold(s, 0, 1, 3, () => [], false);
check("south fence holds", r(s).z < 42.2, `z=${r(s).z.toFixed(2)}`);

// ---- Jumping ----
// A standing jump goes up about jump_height and comes back down.
s = fresh(2, 13);
let peak = 0;
step(s, [{ type: "jump", who: 0 }]);
for (let i = 0; i < 90; i++) { step(s); peak = Math.max(peak, r(s).y); }
check("jump reaches ~jump_height", peak > 1.0 && peak <= 1.25, `peak=${peak.toFixed(2)}`);
check("jump lands again", r(s).grounded && r(s).y === 0);

// Jumping onto the counter (1.1 high) from beside it lands on top without climbing.
s = fresh(-10, 15.5);
step(s, [{ type: "jump", who: 0 }]);
for (let i = 0; i < 30; i++) step(s, [{ type: "move", who: 0, dx: 0, dz: -1 }]);
for (let i = 0; i < 40; i++) step(s, [{ type: "move", who: 0, dx: 0, dz: 0 }]);
check("jump up onto the counter", Math.abs(r(s).y - 1.1) < 1e-6, `y=${r(s).y.toFixed(2)}`);

// Jump buffering: pressing jump just before landing still jumps.
s = fresh(2, 13);
step(s, [{ type: "jump", who: 0 }]);
let j0 = r(s).jumps, buffered = false;
for (let i = 0; i < 120; i++) {
  const landingSoon = r(s).vy < 0 && r(s).y < 0.25 && !buffered;
  step(s, landingSoon ? [{ type: "jump", who: 0 }] : []);
  if (landingSoon) buffered = true;
}
check("buffered jump fires on landing", r(s).jumps === j0 + 1, `jumps=${r(s).jumps - j0}`);

// Coyote time: jumping a few ticks after running off a ledge still works.
s = fresh(-39.2, 13, 1.3); // on top of a dumpster
let off = -1;
for (let i = 0; i < 120 && off < 0; i++) {
  step(s, [{ type: "move", who: 0, dx: 1, dz: 0, sprint: true }]);
  if (!r(s).grounded) off = i;
}
for (let i = 0; i < 3; i++) step(s, [{ type: "move", who: 0, dx: 1, dz: 0, sprint: true }]);
j0 = r(s).jumps;
step(s, [{ type: "jump", who: 0 }]);
check("coyote jump after leaving ledge", r(s).jumps === j0 + 1);

// Ledge pause: walking (not running) stops briefly at a drop, then goes over.
s = fresh(-39.2, 13, 1.3);
let edgeStop = 0, fell = false;
for (let i = 0; i < 180 && !fell; i++) {
  const x0 = r(s).x;
  step(s, [{ type: "move", who: 0, dx: 1, dz: 0 }]);
  if (r(s).grounded && r(s).y > 1 && r(s).x === x0) edgeStop++;
  if (r(s).y < 1) fell = true;
}
check("walking pauses at ledge then drops", edgeStop >= 5 && fell, `paused ${edgeStop} ticks, fell=${fell}`);

// Climb ends on top, smoothly (no single-tick jump of more than climb_over_distance).
s = fresh(-37.7, 13);
let maxJumpXZ = 0, prev = { x: r(s).x, z: r(s).z };
for (let i = 0; i < 90; i++) {
  step(s, [{ type: "move", who: 0, dx: -1, dz: 0 }]);
  maxJumpXZ = Math.max(maxJumpXZ, Math.hypot(r(s).x - prev.x, r(s).z - prev.z));
  prev = { x: r(s).x, z: r(s).z };
  if (r(s).climbs > 0 && !r(s).climb) break;
}
check("climb-over is smooth", maxJumpXZ < 0.12, `max step=${maxJumpXZ.toFixed(3)}m`);

// ---- Day cycle ----
s = createState(1, CLASSIC);
step(s, [{ type: "start" }]);
check("round starts at start_hour", Math.abs(hourOf(s) - s.t.start_hour) < 0.01, `h=${hourOf(s).toFixed(2)}`);
for (let i = 0; i < s.t.day_length_minutes * 60 * 60 / 4; i++) step(s);
check("a quarter cycle is 6 hours later", Math.abs(hourOf(s) - (s.t.start_hour + 6)) < 0.05, `h=${hourOf(s).toFixed(2)}`);
for (let i = 0; i < s.t.day_length_minutes * 60 * 60 * 0.75; i++) step(s);
check("a full cycle wraps back", Math.abs(hourOf(s) - s.t.start_hour) < 0.05, `h=${hourOf(s).toFixed(2)}`);

// Determinism: same seed and inputs give the same hash.
const run = () => { const a = fresh(-3, 6); hold(a, 0.7, -0.4, 5, (i) => (i % 50 === 0 ? [{ type: "jump", who: 0 }] : [])); return a; };
check("deterministic", JSON.stringify(run().raccoons) === JSON.stringify(run().raccoons));

console.log(fails ? `\n${fails} FAILED` : "\nALL PASSED");
process.exit(fails ? 1 : 0);
