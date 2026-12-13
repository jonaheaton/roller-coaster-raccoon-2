// Headless checks that the park's climb routes work. Run: npx tsx tests/movement.test.ts
import { createState, step, type GameState, type Command } from "../src/sim/state";

let fails = 0;
const check = (name: string, ok: boolean, info = "") => { console.log(`${ok ? "PASS" : "FAIL"} ${name} ${info}`); if (!ok) fails++; };

function fresh(x: number, z: number, y = 0): GameState {
  const s = createState(1);
  step(s, [{ type: "start" }]);
  Object.assign(s.raccoons[0], { x, y, z, vy: 0 });
  Object.assign(s.raccoons[1], { x: 18, z: 12, y: 0 });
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
let s = fresh(-5, 8);
check("stands on ground", r(s).y === 0 && r(s).grounded);

// Walk into a dumpster and auto-climb it.
s = fresh(-15.5, 13);
hold(s, 0, -1, 2);
check("auto-climbs dumpster", Math.abs(r(s).y - 1.3) < 1e-6, `y=${r(s).y.toFixed(2)}`);

// Jump-climb is instant-ish: jumping at the dumpster climbs it.
s = fresh(-15.5, 11.6);
hold(s, 0, -1, 0.6, (i) => (i === 2 ? [{ type: "jump", who: 0 }] : []));
check("jump at dumpster climbs", r(s).y > 1.2, `y=${r(s).y.toFixed(2)}`);

// The snack stand building (2.8) is too tall from the ground, so the raccoon stays down...
s = fresh(-12, -0.5);
hold(s, 0, 1, 2);
check("stand too tall from ground", r(s).y < 0.01, `y=${r(s).y.toFixed(2)}`);
// ...but counter (1.1) -> stand (2.8) -> awning (3.15) works.
s = fresh(-12, 5);
hold(s, 0, -1, 1.5);
check("climb counter", Math.abs(r(s).y - 1.1) < 1e-6, `y=${r(s).y.toFixed(2)}`);
hold(s, 0, -1, 2);
check("then the stand roof", r(s).y >= 2.79, `y=${r(s).y.toFixed(2)}`);
hold(s, 0, 1, 2);
check("then onto the awning", r(s).y >= 3.14, `y=${r(s).y.toFixed(2)} z=${r(s).z.toFixed(2)}`);

// Lamp post -> carousel roof.
s = fresh(5.6, 1.6);
hold(s, 1, 0, 1.5);
check("climb lamp", r(s).y >= 2.39, `y=${r(s).y.toFixed(2)}`);
hold(s, 1, 0, 1.5);
check("lamp to carousel roof", r(s).y >= 3.19, `y=${r(s).y.toFixed(2)} x=${r(s).x.toFixed(2)}`);

// Fountain top basin is out of reach alone (needs stacking later).
s = fresh(0, 4);
hold(s, 0, -1, 4, (i) => (i % 30 === 0 ? [{ type: "jump", who: 0 }] : []), false);
check("fountain basin unreachable solo", r(s).y < 1.5, `maxY=${r(s).maxY.toFixed(2)}`);

// Fences hold.
s = fresh(0, 12);
hold(s, 0, 1, 3, () => [], false);
check("south fence holds", r(s).z < 14, `z=${r(s).z.toFixed(2)}`);

// Determinism: same seed and inputs give the same hash.
const run = () => { const a = fresh(-3, 6); hold(a, 0.7, -0.4, 5, (i) => (i % 50 === 0 ? [{ type: "jump", who: 0 }] : [])); return a; };
check("deterministic", JSON.stringify(run().raccoons) === JSON.stringify(run().raccoons));

console.log(fails ? `\n${fails} FAILED` : "\nALL PASSED");
process.exit(fails ? 1 : 0);
