// Moving platforms (src/sim/movers.ts): riding, stations, blackouts, being knocked flying, and
// determinism. Test-only movers are registered before any world is made.
// Run: npx tsx tests/movers.test.ts
import { registerMover, TRACKS, trackAt } from "../src/sim/movers";
import { createState, step, hashState, type GameState, type Command } from "../src/sim/state";
import { CLASSIC } from "./classic";

// A square loop high above the plaza (nothing else is up there), with a station at the start.
const SKY = registerMover({ id: "test-sky", pts: [[-6, 8, -6], [0, 8, -6], [0, 8, 0], [-6, 8, 0]], closed: true, speed: 2, cars: 2, gap: 2, carR: 0.8, carH: 0.4, powered: true, stops: [{ s: 12, secs: 2 }] });
// A fast shuttle at ground level, back and forth across the open ground south of the ridge.
const LOW = registerMover({ id: "test-low", pts: [[-5, 0.5, -3.4], [5, 0.5, -3.4]], closed: false, speed: 5, cars: 1, gap: 2, carR: 0.7, carH: 0.5 });

let fails = 0;
const check = (name: string, ok: boolean, info = "") => { console.log(`${ok ? "PASS" : "FAIL"} ${name} ${info}`); if (!ok) fails++; };
function fresh(seed = 1): GameState { const s = createState(seed, CLASSIC); step(s, [{ type: "start" }]); return s; }
const run = (s: GameState, ticks: number, cmds: (i: number) => Command[] = () => []) => { for (let i = 0; i < ticks; i++) step(s, cmds(i)); };
const park = (s: GameState, who: 0 | 1, x: number, z: number, y = 0) => Object.assign(s.raccoons[who], { x, y, z, vx: 0, vy: 0, vz: 0, climb: null, grounded: true, ride: null, sewer: null, stun: 0 });
const offDuty = (s: GameState) => s.w.guards.forEach((g, i) => Object.assign(g, { x: -30 + i * 60, z: 20, mode: "pause", timer: 1e9, grace: [1e9, 1e9] }));
const shelve = (s: GameState, who: 0 | 1) => park(s, who, -10, 12.4, 2.8);
const tps = 60;

check("the tracks measure right", Math.abs(TRACKS[SKY].len - 24) < 1e-9 && Math.abs(TRACKS[LOW].len - 10) < 1e-9, `${TRACKS[SKY].len} ${TRACKS[LOW].len}`);
{ const p = trackAt(TRACKS[SKY], 9); check("a point along the track", Math.abs(p.x) < 1e-9 && Math.abs(p.z + 3) < 1e-9 && Math.abs(p.y - 8) < 1e-9, `${p.x} ${p.z}`); }

// ---- riding: stand on a car and it carries you ----
{
  const s = fresh(); offDuty(s); shelve(s, 1);
  s.w.movers[LOW].wait = 1e9; // keep the shuttle parked
  s.w.movers[SKY].s = 2; // front car 2 m along the first side
  run(s, 1);
  const car = TRACKS[SKY].cars[0];
  park(s, 0, car.x, car.z, car.y1);
  run(s, 2 * tps);
  const r = s.raccoons[0];
  check("a raccoon standing on a car rides along with it", r.grounded && Math.abs(r.y - 8) < 0.01 && Math.abs(r.x - car.x) < 0.05 && Math.abs(r.z - car.z) < 0.05, `at ${r.x.toFixed(2)},${r.y.toFixed(2)},${r.z.toFixed(2)} car ${car.x.toFixed(2)},${car.z.toFixed(2)}`);
  check("...and the car has moved on 4 m", Math.abs(s.w.movers[SKY].s - 6) < 0.05, `s=${s.w.movers[SKY].s.toFixed(2)}`);
  run(s, 3 * tps);
  check("round the corner, still aboard", Math.abs(r.y - 8) < 0.01 && Math.hypot(r.x - car.x, r.z - car.z) < 0.1, `s=${s.w.movers[SKY].s.toFixed(2)}`);
  // The station at s = 12: the train waits there 2 s.
  run(s, Math.round(0.5 * tps));
  const at = s.w.movers[SKY].s;
  run(s, tps);
  check("the train waits at its station", Math.abs(at - 12) < 1e-9 && Math.abs(s.w.movers[SKY].s - 12) < 1e-9, `s=${at.toFixed(2)} then ${s.w.movers[SKY].s.toFixed(2)}`);
  run(s, 2 * tps);
  check("...then moves off again", s.w.movers[SKY].s > 12.5, `s=${s.w.movers[SKY].s.toFixed(2)}`);
  // Walk off the side: you fall.
  run(s, tps, () => [{ type: "move", who: 0, dx: 0, dz: 1, sprint: false }]);
  run(s, tps);
  check("stepping off a car means falling", r.y < 1, `y=${r.y.toFixed(2)}`);
}

// ---- a blackout stops a powered ride ----
{
  const s = fresh(); offDuty(s); shelve(s, 1); shelve(s, 0);
  s.w.movers[SKY].s = 1;
  s.w.att.ridePower.owl = false;
  run(s, tps);
  check("a powered ride stands still in a blackout", s.w.movers[SKY].s === 1, `s=${s.w.movers[SKY].s}`);
  s.w.att.ridePower.owl = true;
  run(s, tps);
  check("...and starts again when the power comes back", Math.abs(s.w.movers[SKY].s - 3) < 0.05, `s=${s.w.movers[SKY].s.toFixed(2)}`);
}

// ---- an open track runs to the end and back ----
{
  const s = fresh(); offDuty(s); shelve(s, 1); shelve(s, 0);
  run(s, Math.round(2.5 * tps));
  const st = s.w.movers[LOW];
  check("a shuttle reaches the end and turns back", st.dir === -1 && Math.abs(st.s - 7.5) < 0.1, `s=${st.s.toFixed(2)} dir=${st.dir}`);
}

// ---- standing in a fast car's way ----
{
  const s = fresh(); offDuty(s); shelve(s, 1);
  park(s, 0, 2, -3.4);
  const s0 = s.w.movers[LOW].s, t0 = s.tick;
  let n = 0;
  while (s.w.ev.knocks === 0 && n++ < 2 * tps) run(s, 1);
  run(s, 8);
  const r = s.raccoons[0];
  check("a fast car knocks a raccoon in its way flying", s.w.ev.knocks === 1 && r.y > 0.2 && r.stun > 0, `knocks=${s.w.ev.knocks} y=${r.y.toFixed(2)} stun=${r.stun}`);
  run(s, 20);
  check("...and the car isn't blocked by it", Math.abs(s.w.movers[LOW].s - (s0 + (5 * (s.tick - t0)) / tps)) < 0.01, `s=${s.w.movers[LOW].s.toFixed(2)}`);
}

// ---- determinism ----
{
  const a = fresh(7), b = fresh(7);
  const cmds = (i: number): Command[] => [{ type: "move", who: 0, dx: Math.sin(i / 30), dz: Math.cos(i / 40), sprint: i % 200 < 100 }];
  run(a, 1500, cmds); run(b, 1500, cmds);
  check("deterministic with movers", hashState(a) === hashState(b), `${hashState(a)} ${hashState(b)}`);
}

if (fails) { console.log(`${fails} FAILED`); process.exit(1); }
console.log("ALL PASSED");
