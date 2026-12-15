// Park 2.0 stages 2-4: climbing poles, wires and trees, bushes, the sewer, the lake bridge, the tunnel,
// the rides and the backlot door and cameras. Run: npx tsx tests/park2.test.ts
import { createState, step, hashState, type GameState, type Command } from "../src/sim/state";
import { guardSees } from "../src/sim/world";
import { BACKLOT, DROP, FERRIS, LAYOUT, WIRE_Y, BUMPER } from "../src/sim/level";
import { BUSHES, CAMERAS, DESK, MANHOLES, PIPES } from "../src/sim/attractions";

let fails = 0;
const check = (name: string, ok: boolean, info = "") => { console.log(`${ok ? "PASS" : "FAIL"} ${name} ${info}`); if (!ok) fails++; };
function fresh(seed = 1): GameState { const s = createState(seed); step(s, [{ type: "start" }]); return s; }
const run = (s: GameState, ticks: number, cmds: (i: number) => Command[] = () => []) => { for (let i = 0; i < ticks; i++) step(s, cmds(i)); };
const park = (s: GameState, who: 0 | 1, x: number, z: number, y = 0) => Object.assign(s.raccoons[who], { x, y, z, vx: 0, vy: 0, vz: 0, climb: null, grounded: true, ride: null, sewer: null });
const shelve = (s: GameState, who: 0 | 1) => park(s, who, -10, 12.4, 2.8);
const offDuty = (s: GameState) => s.w.guards.forEach((g, i) => Object.assign(g, { x: -30 + i * 60, z: 20, mode: "pause", timer: 1e9, grace: [1e9, 1e9] }));
const move = (who: 0 | 1, dx: number, dz: number, sprint = false): Command => ({ type: "move", who, dx, dz, sprint });
const guard = (s: GameState, x: number, z: number, facing: number) => { Object.assign(s.w.guards[0], { x, z, facing, look: 0, mode: "search", timer: 1e6, sus: [0, 0], target: -1 }); Object.assign(s.w.guards[1], { x: 30, z: 20, mode: "pause", timer: 1e9 }); };
const calm = (s: GameState) => s.w.guests.forEach((g) => Object.assign(g, { x: 24, z: 4, wait: 1e6, food: null }));

// ---- telephone poles and wires ----
{
  const s = fresh(); offDuty(s); calm(s); shelve(s, 1);
  const [px, pz] = LAYOUT.climb.poles.find(([x]) => x === -24)!; // street pole, wire east to (-10, 30)
  park(s, 0, px - 0.8, pz);
  run(s, 200, () => [move(0, 1, 0)]);
  const r = s.raccoons[0];
  check("pushing into a telephone pole climbs all the way up", Math.abs(r.y - WIRE_Y) < 0.01, `y=${r.y.toFixed(2)}`);
  run(s, 20, () => [move(0, 0, 0)]);
  const x0 = r.x;
  run(s, 180, (i) => [move(0, 1, i % 40 < 20 ? 0.25 : -0.25)]); // a wobbly stick: the wire keeps you on
  check("walking along the wire with a wobbly stick stays on it", Math.abs(r.y - WIRE_Y) < 0.01 && r.x > x0 + 4, `x ${x0.toFixed(1)} -> ${r.x.toFixed(1)} y=${r.y.toFixed(2)}`);
  run(s, 100, () => [move(0, 0, 1)]);
  check("stepping off sideways means falling", r.y < 1, `y=${r.y.toFixed(2)}`);
}

// ---- Jonah's bug #1: stuck on top of an ivy patch where it meets the fence ----
{
  const s = fresh(); offDuty(s); calm(s); shelve(s, 1);
  park(s, 0, -20.9, 24.2, 2.2);
  run(s, 60, () => [move(0, -1, 0)]);
  check("a raccoon wedged against the fence on an ivy wall can walk away", s.raccoons[0].x < -22, `x=${s.raccoons[0].x.toFixed(2)}`);
  park(s, 0, -21.6, 25.6); // outside, by the ivy's east end
  run(s, 150, () => [move(0, 0, -1)]);
  check("climbing the ivy near its end lands clear of the fence", s.raccoons[0].y > 2 && s.raccoons[0].x < -22.3, `x=${s.raccoons[0].x.toFixed(2)} y=${s.raccoons[0].y.toFixed(2)}`);
}

// ---- trees and bushes ----
{
  const s = fresh(); calm(s); shelve(s, 1);
  const [tx, tz] = LAYOUT.climb.trees[0];
  park(s, 0, tx + 1, tz);
  run(s, 120, () => [move(0, -1, 0)]);
  check("climbing a tree puts you in its crown", s.raccoons[0].y > 2.2, `y=${s.raccoons[0].y.toFixed(2)}`);
  guard(s, tx, tz + 4, Math.PI);
  check("an officer right below can't see a raccoon up a tree", !guardSees(s.w, s.w.guards[0], s.raccoons[0], s.t));
  const b = BUSHES[0];
  park(s, 0, b.x, b.z);
  guard(s, b.x, b.z + 5, Math.PI);
  check("an officer 5 m away can't see a raccoon in a bush", !guardSees(s.w, s.w.guards[0], s.raccoons[0], s.t));
  guard(s, b.x, b.z + 2, Math.PI);
  check("…but one 2 m away can", guardSees(s.w, s.w.guards[0], s.raccoons[0], s.t));
  park(s, 0, b.x + 1.6, b.z);
  guard(s, b.x + 1.6, b.z + 5, Math.PI);
  check("a raccoon just outside the bush is seen", guardSees(s.w, s.w.guards[0], s.raccoons[0], s.t));
}

// ---- the sewer ----
{
  const s = fresh(); offDuty(s); calm(s); shelve(s, 1);
  const [a, b] = PIPES[0], A = MANHOLES[a], B = MANHOLES[b];
  park(s, 0, A.x + 0.3, A.z);
  step(s, [{ type: "grab", who: 0 }]);
  check("Grab at a manhole goes down the sewer", !!s.raccoons[0].sewer && s.raccoons[0].sewer.at === a);
  guard(s, A.x, A.z + 3, Math.PI);
  check("nobody can see a raccoon in the sewer", !guardSees(s.w, s.w.guards[0], s.raccoons[0], s.t));
  const len = Math.hypot(B.x - A.x, B.z - A.z), dx = (B.x - A.x) / len, dz = (B.z - A.z) / len;
  for (let i = 0; i < Math.ceil((len / s.t.sewer_speed) * 60) + 20 && s.raccoons[0].sewer?.at !== b; i++) step(s, [move(0, dx, dz)]);
  run(s, 30, () => [move(0, 0, 0)]);
  check("pushing toward the next manhole scurries there", s.raccoons[0].sewer?.at === b && Math.hypot(s.raccoons[0].x - B.x, s.raccoons[0].z - B.z) < 0.01);
  step(s, [move(0, 0, 0), { type: "grab", who: 0 }]);
  run(s, 30);
  check("Grab climbs out at that manhole", !s.raccoons[0].sewer && Math.hypot(s.raccoons[0].x - B.x, s.raccoons[0].z - B.z) < 0.6 && s.raccoons[0].grounded);
  const s2 = fresh(); offDuty(s2); calm(s2); shelve(s2, 1);
  park(s2, 0, A.x, A.z); s2.raccoons[0].holding = "coat";
  step(s2, [{ type: "grab", who: 0 }]);
  check("the coat won't fit down a manhole", !s2.raccoons[0].sewer);
}

// ---- the lake and its bridge ----
{
  const s = fresh(); offDuty(s); calm(s); shelve(s, 1);
  const lb = LAYOUT.lake_bridge, len = Math.hypot(lb.b[0] - lb.a[0], lb.b[1] - lb.a[1]), ux = (lb.b[0] - lb.a[0]) / len, uz = (lb.b[1] - lb.a[1]) / len;
  park(s, 0, lb.a[0] - ux * 2, lb.a[1] - uz * 2);
  run(s, Math.ceil(((len + 4) / s.t.raccoon_walk_speed) * 60), () => [move(0, ux, uz)]);
  const r = s.raccoons[0];
  check("the bridge crosses the lake", Math.hypot(r.x - (lb.b[0] + ux * 2), r.z - (lb.b[1] + uz * 2)) < 1.2, `at ${r.x.toFixed(1)},${r.z.toFixed(1)}`);
  park(s, 0, -22, 6);
  run(s, 120, () => [move(0, 0, -1)]);
  check("you can't walk into the lake", s.raccoons[0].z > 3, `z=${s.raccoons[0].z.toFixed(2)}`);
  park(s, 0, -21, 0, 2);
  Object.assign(r, { grounded: false });
  run(s, 60);
  check("falling into the lake: back on the shore, soaked", s.w.ev.splashes === 1 && r.stun >= 0 && Math.hypot(r.x + 21, r.z) > 2);
}

// ---- the old tunnel ----
{
  const s = fresh(); calm(s); shelve(s, 1);
  const tn = LAYOUT.tunnels[0], [mx, mz] = tn.pts[1];
  park(s, 0, mx, mz);
  guard(s, mx, mz + 5, Math.PI);
  check("an officer outside can't see into the tunnel", !guardSees(s.w, s.w.guards[0], s.raccoons[0], s.t));
}

// ---- rides ----
{
  const s = fresh(); offDuty(s); calm(s); shelve(s, 1);
  park(s, 0, FERRIS.x, FERRIS.z, 0.3);
  let boarded = -1;
  for (let i = 0; i < 60 * 10 && boarded < 0; i++) { step(s); if (s.raccoons[0].ride) boarded = i; }
  check("standing on the Ferris wheel deck, a car scoops you up", boarded >= 0, `${(boarded / 60).toFixed(1)} s`);
  let top = 0;
  run(s, 60 * 26, () => { top = Math.max(top, s.raccoons[0].y); return []; });
  check("…and carries you up high", top > 12, `top=${top.toFixed(1)}`);
  check("riding over the top found pocket change", s.w.coins === s.t.ride_change_coins, `coins=${s.w.coins}`);
  step(s, [{ type: "jump", who: 0 }]);
  run(s, 200);
  check("jumping out drops you to the ground", !s.raccoons[0].ride && s.raccoons[0].y < 0.5 && s.raccoons[0].grounded);

  const s2 = fresh(); offDuty(s2); calm(s2); shelve(s2, 1);
  park(s2, 0, DROP.x + 1.3, DROP.z, 0.3);
  let hi = 0;
  run(s2, 60 * 20, () => { hi = Math.max(hi, s2.raccoons[0].y); return []; });
  check("the drop tower carries you to the top and back", hi > DROP.top - 0.1 && s2.raccoons[0].y < 0.5, `top=${hi.toFixed(1)} now=${s2.raccoons[0].y.toFixed(2)}`);
  check("…with change raining out of pockets", s2.w.coins === s2.t.ride_change_coins);

  const s3 = fresh(); offDuty(s3); calm(s3); shelve(s3, 1);
  const c = s3.w.att.bumper[0];
  park(s3, 0, BUMPER.x, BUMPER.z);
  for (let i = 0; i < 60 * 20 && s3.w.ev.bonks === 0; i++) { Object.assign(s3.raccoons[0], { x: c.x + c.vx * 0.9, z: c.z + c.vz * 0.9 }); step(s3); }
  check("a bumper car knocks a raccoon off its feet", s3.w.ev.bonks > 0 && s3.raccoons[0].stun > 0);
}

// ---- the backlot ----
{
  const s = fresh(); offDuty(s); calm(s);
  const [dx, dz] = BACKLOT.door, on = Math.hypot(3.5, 2.5), ox = -3.5 / on, oz = 2.5 / on; // outward from the door
  park(s, 0, dx + ox * 1.5, dz + oz * 1.5); shelve(s, 1);
  run(s, 90, () => [move(0, -ox, -oz)]);
  check("the staff door stays shut for a raccoon", (s.raccoons[0].x - dx) * ox + (s.raccoons[0].z - dz) * oz > 0.4);
  // The gentleman: coat and Pembrook's hat.
  park(s, 0, dx + ox * 2.2, dz + oz * 2.2); park(s, 1, dx + ox * 2.2 + 0.3, dz + oz * 2.2);
  s.raccoons[1].holding = "coat"; s.raccoons[0].holding = "hat";
  step(s, [{ type: "stack", who: 0 }]);
  run(s, 200, () => [move(1, -ox, -oz), move(0, 0, 0)]);
  check("…but opens for Mr. Pembrook (coat + hat)", s.w.ev.doorOpens === 1 && s.w.say.staff.text.includes("Pembrook"));
  check("…and the gentleman walks into the backlot", s.raccoons[1].x > dx + 0.3 && s.raccoons[1].z < dz - 0.3, `${s.raccoons[1].x.toFixed(1)},${s.raccoons[1].z.toFixed(1)}`);
  // Cameras: a raccoon in view brings an officer; switched off, nobody comes.
  const s2 = fresh(); calm(s2); shelve(s2, 1);
  const cam = CAMERAS[0];
  park(s2, 0, cam.x + Math.sin(cam.facing) * 2.5, cam.z + Math.cos(cam.facing) * 2.5);
  run(s2, 2);
  check("a camera that sees a raccoon radios an officer", s2.w.ev.alarms === 1 && s2.w.guards.some((g) => g.mode === "investigate"));
  const s3 = fresh(); calm(s3);
  park(s3, 1, DESK.x, DESK.z + 0.6); step(s3, [{ type: "grab", who: 1 }]);
  park(s3, 0, cam.x + Math.sin(cam.facing) * 2.5, cam.z + Math.cos(cam.facing) * 2.5);
  run(s3, 60);
  check("switched off at the security desk, the cameras see nothing", s3.w.ev.alarms === 0 && s3.w.pranks.cameras >= 0);
}

// ---- determinism with everything moving ----
{
  const runOnce = () => {
    const s = createState(5); step(s, [{ type: "start" }]);
    park(s, 0, FERRIS.x, FERRIS.z, 0.3); park(s, 1, DROP.x + 1.3, DROP.z, 0.3);
    run(s, 60 * 40, (i) => (i % 300 === 299 ? [{ type: "jump", who: 0 }] : []));
    return hashState(s);
  };
  const a = runOnce(), b = runOnce();
  check("deterministic with rides, bumper cars and moles", a === b, `${a} ${b}`);
}

console.log(fails ? `\n${fails} FAILED` : "\nALL PASSED");
if (fails) process.exit(1);
