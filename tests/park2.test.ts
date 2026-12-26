// Park 2.0 stages 2-4: climbing poles, wires and trees, bushes, the sewer, the lake bridge, the tunnel,
// the rides and the backlot door and cameras. Run: npx tsx tests/park2.test.ts
import { createState, step, hashState, type GameState, type Command } from "../src/sim/state";
import { CLASSIC } from "./classic";
import { overlapsXZ } from "../src/sim/geom";
import { skipTo } from "../src/sim/schedule";
import { guardSees } from "../src/sim/world";
import { BACKLOT, boxes, DROP, FERRIS, LAYOUT, WIRE_Y, BUMPER } from "../src/sim/level";
import { BINS, BREAKER, BUTTON, CASH, grabLabel, JUNCTION, RIDE_BOXES, BUSHES, CAMERAS, DESK, MANHOLES, PIPES, TILL } from "../src/sim/attractions";

let fails = 0;
const check = (name: string, ok: boolean, info = "") => { console.log(`${ok ? "PASS" : "FAIL"} ${name} ${info}`); if (!ok) fails++; };
function fresh(seed = 1): GameState { const s = createState(seed, CLASSIC); step(s, [{ type: "start" }]); return s; }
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
  s.w.att.wiresLive = false; // the zapper is off: the wires are safe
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
// (The patch he hit was on the old south fence; the same ends exist on the ivy by the alley, which
// runs north-south at x = -30 since the front of the park moved south.)
{
  const s = fresh(); offDuty(s); calm(s); shelve(s, 1);
  const ivyX = (_z: number) => -29.76;
  park(s, 0, ivyX(31.3), 31.3, 2.2); // on the ivy's top, by its end where the fence takes over
  run(s, 60, () => [move(0, 0, -1)]);
  check("a raccoon wedged against the fence on an ivy wall can walk away", s.raccoons[0].z < 30.5, `z=${s.raccoons[0].z.toFixed(2)}`);
  park(s, 0, ivyX(31) - 1.3, 31); // outside in the alley, by the ivy's end
  run(s, 95, () => [move(0, 1, 0)]); // (long enough to be up and over the top, not to walk off it)
  check("climbing the ivy near its end lands clear of the fence", s.raccoons[0].y > 2 && s.raccoons[0].z < 30.2, `z=${s.raccoons[0].z.toFixed(2)} y=${s.raccoons[0].y.toFixed(2)}`);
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
  const b = BUSHES[1];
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
  s.w.att.sewerOpen = true;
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
  const s2 = fresh(); offDuty(s2); calm(s2); shelve(s2, 1); s2.w.att.sewerOpen = true;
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

// ---- power: the wires' zapper, the park lights breaker, each ride's own power ----
{
  const s = fresh(); offDuty(s); calm(s);
  park(s, 0, -23, 12.5, WIRE_Y); shelve(s, 1); // mid-wire, zapper armed
  run(s, 3);
  check("with the zapper armed, a wire throws you off", s.w.ev.zaps === 1 && s.raccoons[0].stun > 0);
  run(s, 120);
  check("…and you land on the ground", s.raccoons[0].y < 0.5 && s.raccoons[0].grounded);
  // the junction box on the alley pole: too high for one raccoon
  const j = fresh(); calm(j);
  park(j, 0, JUNCTION.x + JUNCTION.nx * 0.5, JUNCTION.z + JUNCTION.nz * 0.5); park(j, 1, JUNCTION.x + JUNCTION.nx * 0.9, JUNCTION.z + JUNCTION.nz * 0.9);
  step(j, [{ type: "grab", who: 0 }]);
  check("one raccoon can't reach the junction box", j.w.att.wiresLive);
  step(j, [{ type: "stack", who: 0 }]); step(j, [{ type: "grab", who: 0 }]);
  const f1 = j.w.att.ferris;
  check("the top of a stack switches the zapper off", !j.w.att.wiresLive);
  run(j, 60);
  check("…and nothing else turns off (lights, rides)", j.w.att.lights && j.w.att.ferris !== f1 && Object.values(j.w.att.ridePower).every(Boolean));
  // the park lights breaker (backlot)
  const s2 = fresh(); calm(s2);
  park(s2, 0, BREAKER.x + BREAKER.nx * 0.5, BREAKER.z + BREAKER.nz * 0.5); park(s2, 1, BREAKER.x + BREAKER.nx * 0.9, BREAKER.z + BREAKER.nz * 0.9);
  step(s2, [{ type: "grab", who: 0 }]);
  check("one raccoon can't reach the breaker", s2.w.att.lights);
  step(s2, [{ type: "stack", who: 0 }]); step(s2, [{ type: "grab", who: 0 }]);
  check("the top of a stack pulls it: lights out", !s2.w.att.lights && s2.w.pranks.blackout >= 0);
  check("…and the officers go to check the breaker", s2.w.guards.every((g) => g.mode === "investigate" && Math.hypot(g.tx - BREAKER.x, g.tz - BREAKER.z) < 5));
  const f0 = s2.w.att.ferris; run(s2, 60);
  check("…the rides keep running, and the wires stay armed", s2.w.att.ferris !== f0 && s2.w.att.wiresLive);
  check("…in daylight it isn't dark", !s2.w.dark);
  skipTo(s2, 22); step(s2, []);
  check("at night with the lights off it's dark: officers see much less", !!s2.w.dark && s2.t.guard_dark_sight_range < s2.t.guard_sight_range);
  step(s2, [{ type: "grab", who: 0 }]); step(s2, []);
  check("flip it again: lights on, not dark", s2.w.att.lights && !s2.w.dark);
  // the Ferris wheel's own power box: one raccoon is enough
  const s3 = fresh(); calm(s3); shelve(s3, 1);
  park(s3, 0, RIDE_BOXES.ferris.x, RIDE_BOXES.ferris.z);
  step(s3, [{ type: "grab", who: 0 }]);
  check("the Ferris wheel's power box: it stops, riders stuck", !s3.w.att.ridePower.ferris && s3.w.pranks.stuck >= 0);
  check("…and both officers run to the stuck Ferris wheel", s3.w.guards.every((g) => g.mode === "investigate" && Math.hypot(g.tx - FERRIS.x, g.tz - FERRIS.z) < 5));
  const g0 = s3.w.att.ferris, d0 = s3.w.att.drop; run(s3, 120);
  check("…only the Ferris wheel stops (the drop tower runs, the lights stay on)", s3.w.att.ferris === g0 && s3.w.att.drop !== d0 && s3.w.att.lights);
  step(s3, [{ type: "grab", who: 0 }]);
  check("flip it again: it runs", s3.w.att.ridePower.ferris);
}

// ---- keys: the locked sewer and Dale's keyring ----
{
  const s = fresh(); offDuty(s); calm(s); shelve(s, 1);
  const M = MANHOLES[2];
  park(s, 0, M.x, M.z + 0.3);
  step(s, [{ type: "grab", who: 0 }]);
  check("the manholes start out locked", !s.raccoons[0].sewer && s.w.note.text.includes("Locked"));
  const dale = s.w.guards[1];
  Object.assign(dale, { x: 20, z: 10, mode: "patrol", timer: 0 });
  s.w.items.push({ id: 999, kind: "icecream", x: 20, y: 0, z: 10, vx: 0, vy: 0, vz: 0, flying: false, age: 30 });
  run(s, 2);
  check("Officer Dale slips on ice cream and his keyring flies off", dale.mode === "slip" && s.w.items.some((it) => it.kind === "keys"));
  run(s, 90);
  const keys = s.w.items.find((it) => it.kind === "keys")!;
  park(s, 0, keys.x, keys.z); step(s, [{ type: "grab", who: 0 }]);
  check("grab the keyring", s.raccoons[0].pockets.join() === "keys");
  park(s, 0, M.x, M.z + 0.3); step(s, [{ type: "grab", who: 0 }]);
  check("use it on a manhole: the whole sewer opens", s.w.att.sewerOpen && s.w.pranks.sewer >= 0);
  const [dx, dz] = BACKLOT.door, on = Math.hypot(3.5, 2.5);
  park(s, 0, dx - (3.5 / on) * 1.2, dz + (2.5 / on) * 1.2); run(s, 2);
  check("the keyring opens the staff door too", s.w.att.door > 0);
}

// ---- the rat chain ----
{
  const s = fresh(); offDuty(s); shelve(s, 1); park(s, 0, -20, 20);
  const drop = (k: number) => s.w.items.push({ id: 900 + k, kind: "corndog", x: BINS.x + (k - 1) * 0.4, y: 0, z: BINS.z, vx: 0, vy: 0, vz: 0, flying: false, age: 30 });
  [0, 1, 2].forEach(drop);
  run(s, 2);
  check("food piled by the bins, sewer locked: no rats", s.w.att.rats.length === 0 && s.w.att.closed === 0);
  s.w.att.sewerOpen = true;
  const g = s.w.guests[3]; Object.assign(g, { x: BINS.x + 3, z: BINS.z + 1, food: "popcorn", calm: 0, startled: 0, wait: 1e5 });
  run(s, 2);
  check("with the sewer open, rats come for it and the food court closes", s.w.att.rats.length >= 6 && s.w.att.closed > 0 && s.w.pranks.rats >= 0);
  check("…guests nearby panic and drop their food", g.startled > 0 && g.food === null);
  run(s, 60 * 6);
  check("the rats reach the pile and start eating", s.w.att.rats.some((rt) => Math.hypot(rt.x - BINS.x, rt.z - BINS.z) < 2) && s.w.items.filter((it) => it.kind === "corndog").length < 3);
  park(s, 0, TILL.x, TILL.z + 0.3); const c0 = s.w.coins;
  step(s, [{ type: "grab", who: 0 }]);
  check("the unattended snack stand: raid the till", s.w.coins === c0 + s.t.till_coins);
  step(s, [{ type: "grab", who: 0 }]);
  check("…and help yourself to a snack", ["corndog", "icecream", "popcorn"].includes(s.raccoons[0].holding as string));
  run(s, 60 * (s.t.closed_time + 20));
  check("the food court reopens and the rats go home", s.w.att.closed === 0 && s.w.att.rats.length === 0, `closed=${s.w.att.closed} rats=${s.w.att.rats.length}`);
}

// ---- determinism with everything moving ----
{
  const runOnce = () => {
    const s = createState(5, CLASSIC); step(s, [{ type: "start" }]);
    park(s, 0, FERRIS.x, FERRIS.z, 0.3); park(s, 1, DROP.x + 1.3, DROP.z, 0.3);
    run(s, 60 * 40, (i) => (i % 300 === 299 ? [{ type: "jump", who: 0 }] : []));
    return hashState(s);
  };
  const a = runOnce(), b = runOnce();
  check("deterministic with rides, bumper cars and moles", a === b, `${a} ${b}`);
}

// ---- Mr. Pembrook's office: in with a partner on the button, out by the latch on the inside ----
{
  const o = BACKLOT.office, wx = o.at[0] - o.w / 2, wz = o.at[1], inside = (r: { x: number; z: number }) => Math.abs(r.x - o.at[0]) < o.w / 2 && Math.abs(r.z - o.at[1]) < o.d / 2;
  const s = fresh(); offDuty(s); calm(s); const a = s.raccoons[0], tps = s.t.ticksPerSecond;
  s.w.att.cams = 1e9;
  park(s, 1, BUTTON.x, BUTTON.z); park(s, 0, wx - 0.8, wz); run(s, 3);
  run(s, 60, () => [move(0, 1, 0)]); run(s, 5, () => [move(0, 0, 0)]);
  check("a partner on the button lets you into the office", inside(a), `x=${a.x.toFixed(1)}`);
  a.x = CASH.x - 0.3; a.z = CASH.z; step(s, [{ type: "grab", who: 0 }]);
  check("...the cash box is there", s.w.att.cash && s.w.pranks.door >= 0);
  // The partner wanders off: shut in.
  park(s, 1, 30.5, -8); run(s, 3 * tps);
  run(s, 60, () => [move(0, -1, 0)]); run(s, 5, () => [move(0, 0, 0)]);
  check("...and shuts behind you once they step off it", s.w.att.cage === 0 && inside(a));
  check("by the cage, Grab offers the latch", grabLabel(s.w, a, s.t) === "Lift latch", `${grabLabel(s.w, a, s.t)}`);
  a.holding = "corndog";
  check("...with full paws too", grabLabel(s.w, a, s.t) === "Lift latch");
  step(s, [{ type: "grab", who: 0 }]);
  check("...it opens", s.w.att.cage > 0 && a.holding === "corndog"); a.holding = null;
  run(s, 60, () => [move(0, -1, 0)]);
  check("...and out you walk, all by yourself", !inside(a) && a.x < wx - 0.3, `x=${a.x.toFixed(1)}`);
  run(s, 4 * tps, () => [move(0, 0, 0)]);
  // From outside there's still no way in: not by hand from anywhere, nor by throwing something in.
  const before = s.w.att.cage; let tries = 0, opened = 0, offered = 0, thrownIn = 0;
  for (let x = wx - 1.8; x < wx + o.w + 1.8; x += 0.15) for (let z = wz - o.d / 2 - 1.5; z < wz + o.d / 2 + 1.5; z += 0.15) {
    if (inside({ x, z }) || boxes.some((b) => b.y1 > 0.3 && b.y0 < 0.6 && overlapsXZ(x, z, 0.3, b))) continue;
    for (const holding of [null, "hat", "corndog"] as const) {
      park(s, 0, x, z); a.holding = holding; a.stun = 0; s.w.items = []; tries++;
      if (grabLabel(s.w, a, s.t) === "Lift latch") offered++;
      a.facing = Math.atan2(o.at[0] - x, o.at[1] - z);
      step(s, [{ type: holding === "hat" ? "throw" : "grab", who: 0 }]);
      if (holding === "hat") { park(s, 0, 30.5, -8); for (let i = 0; i < 60; i++) step(s, []); if (s.w.items.some((it) => inside(it))) thrownIn++; }
      if (s.w.att.cage > 0) opened++;
    }
  }
  check("from outside the latch can't be reached, nor worked by throwing something at the cage", before === 0 && tries > 300 && opened === 0 && offered === 0 && thrownIn === 0, `${tries} tries: ${offered} offered, ${opened} opened, ${thrownIn} thrown in`);
}

console.log(fails ? `\n${fails} FAILED` : "\nALL PASSED");
if (fails) process.exit(1);
