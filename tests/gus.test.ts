// The living park, step 3: a duck in the fountain's drain, Gus the mechanic, his toolbox, and rides switched back on
// (sim/messes.ts, sim/crew.ts). Run: npx tsx tests/gus.test.ts
import { type Command, type GameState, createState, hashState, step } from "../src/sim/state";
import { BREAKER, JUNCTION, PURSE, duckSpots, grabLabel, carAngle } from "../src/sim/attractions";
import { BUMPER, DUCKS, FERRIS, RIDE_BOXES, type RideId, insidePark } from "../src/sim/level";
import { walkerClear } from "../src/sim/geom";
import { FOUNTAIN, WAYPOINTS, clearWalk, dropFood } from "../src/sim/world";
import { GUS, canPlug, messAmount, messOf, messReach, slickAt, startMess, tiptoeing, type Mess } from "../src/sim/messes";
import { CREW, GONE } from "../src/sim/crew";
import { FEST } from "../src/sim/festival";
import { createReceiver, createSender } from "../src/net/pack";
import { playRound } from "../lab/round";

let failed = 0;
const check = (name: string, ok: boolean, info: unknown = "") => { console.log(`${ok ? "PASS" : "FAIL"} ${name} ${info}`); if (!ok) failed++; };
const tps = 60, BOXES = Object.keys(RIDE_BOXES) as RideId[];
const park = (s: GameState, who: 0 | 1, x: number, z: number, y = 0) => Object.assign(s.raccoons[who], { x, z, y, vx: 0, vz: 0, vy: 0, dx: 0, dz: 0, grounded: true, climb: null, ride: null, sewer: null, stun: 0, caught: false });
const away = (s: GameState) => s.w.guards.forEach((g, i) => Object.assign(g, { x: 30 + i, z: 20, mode: "pause", timer: 1e6 }));
const fresh = (o: Parameters<typeof createState>[1] = {}, seed = 1) => { const s = createState(seed, { crowd_size: 0, guest_count: 0, ...o }); step(s, [{ type: "start" }]); park(s, 0, -37, 20); park(s, 1, -36, 20); away(s); return s; };
const grab = (s: GameState, who: 0 | 1 = 0) => step(s, [{ type: "grab", who }]);
const run = (s: GameState, secs: number, each?: () => void) => { for (let i = 0; i < secs * tps; i++) { step(s); each?.(); } };
const until = (s: GameState, ok: () => boolean, secs: number) => { for (let i = 0; i < secs * tps; i++) { if (ok()) return true; step(s); } return ok(); };
const gus = (s: GameState) => s.w.crew[GUS];
const put = (s: GameState, x: number, z: number) => Object.assign(gus(s), { x, z, path: [], navTick: 0, esc: 0, direct: false });
/** Wait by the pond until this duck (or any plain one) is the nearest, and Grab. */
const pickDuck = (s: GameState, gold = false, who: 0 | 1 = 0) => { park(s, who, DUCKS.x, DUCKS.z + 1.68); const near = () => { const d = duckSpots(s.tick + 1, s.t).map((q, i) => ({ i, d: Math.hypot(q.x - DUCKS.x, q.z - DUCKS.z - 1.68) })).sort((a, b) => a.d - b.d); return d[0].d < 0.9 && d[1].d - d[0].d > 0.1 && (d[0].i === 0) === gold && !s.w.att.away.includes(d[0].i); }; const ok = until(s, near, 15); grab(s, who); return ok; };
const flood = (s: GameState, who: 0 | 1 = 0) => { s.raccoons[who].holding = "duck"; if (!s.w.att.away.length) s.w.att.away.push(3); park(s, who, 0, 8.6); grab(s, who); park(s, who, who ? -36 : -37, 20); return messOf(s.w, "overflow")!; };
const boxOf = (s: GameState) => s.w.items.find((i) => i.id === gus(s).box)!;
const atWork = (s: GameState) => { const m = flood(s); m.known = true; until(s, () => gus(s).mode === "work", 60); return m; };
const steal = (s: GameState, who: 0 | 1 = 0) => { const b = boxOf(s); park(s, who, b.x, b.z); grab(s, who); };

{ // ---- ducks ----
  const s = fresh(), r = s.raccoons[0], a = s.w.att;
  check("a plain duck can be carried off", pickDuck(s) && r.holding === "duck" && a.away.length === 1 && a.away[0] > 0, a.away);
  check("...and put back", grabLabel(s.w, r, s.t) === "Put back"); grab(s); run(s, 0.1); check("...where it came from", r.holding === null && a.away.length === 0);
  pickDuck(s); check("with a duck in its mouth a raccoon still wins the golden one, once", pickDuck(s, true) && s.w.pranks.duck >= 0 && s.w.coins === s.t.duck_coins && r.holding === "duck");
  park(s, 0, -10, 19); grab(s); s.w.items.filter((i) => i.kind === "coin").length; const lying = s.w.items.some((i) => i.kind === "duck"); run(s, s.t.duck_back_time + 1);
  check("a duck left lying about goes home to the pond", lying && !s.w.items.some((i) => i.kind === "duck") && a.away.length === 0);
  const s2 = fresh(); check("the duck-pond job as ever, empty-pawed", pickDuck(s2, true) && s2.w.pranks.duck >= 0 && s2.raccoons[0].holding === null && s2.w.att.away.length === 0);
  let n = 0; for (let i = 0; i < 12; i++) { s2.raccoons[0].holding = null; if (pickDuck(s2) && s2.raccoons[0].holding === "duck") { n++; park(s2, 0, -10, 19); grab(s2); } s2.w.items.filter((q) => q.kind === "duck").forEach((q) => { q.age = 0; }); }
  check("there are six plain ducks and no more, and never the golden one", n === 6 && !s2.w.att.away.includes(0) && new Set(s2.w.att.away).size === 6, n);
}
{ // ---- plugging the drain ----
  const s = fresh(), r = s.raccoons[0]; Object.assign(s.w.guards[0], { x: 8, z: 12, mode: "patrol", timer: 0 }); pickDuck(s); park(s, 0, 0, 8.6);
  check("at the fountain, a duck in the mouth means Plug drain", grabLabel(s.w, r, s.t) === "Plug drain"); const heard = s.w.ev.heard; grab(s);
  const m = messOf(s.w, "overflow")!;
  check("the water comes over the rim", !!m && r.holding === null && s.w.ev.plugs === 1 && messReach(m, s.t) > s.t.overflow_rim && messReach(m, s.t) < 5);
  check("one officer in earshot is told, once", s.w.ev.heard === heard + 1); s.w.crew.length = 0; park(s, 0, -37, 20); let last = 0, shrank = 0; const t0 = s.tick; let full = 0;
  run(s, 20, () => { const q = messReach(m, s.t); if (q < last - 1e-9) shrank++; last = q; if (!full && q >= s.t.overflow_radius - 0.001) full = (s.tick - t0) / tps; });
  check("...spreading to overflow_radius in overflow_spread_time, and no farther", !shrank && Math.abs(last - s.t.overflow_radius) < 0.001 && Math.abs(full - s.t.overflow_spread_time) < 0.2, `${full.toFixed(1)} s`);
  check("...and nobody else comes", s.w.ev.heard === heard + 1);
  const washed = () => s.w.items.filter((i) => i.kind === "coin" && Math.hypot(i.x - FOUNTAIN.x, i.z - FOUNTAIN.z) < 8), coins = washed(), had = s.w.coins; check("four coins wash out, where a raccoon can get them (the plugger may be standing on one)", coins.length + had === s.t.fountain_wash_coins && coins.every((c) => walkerClear(c.x, c.z, 0.3) && Math.hypot(c.x - FOUNTAIN.x, c.z - FOUNTAIN.z) < s.t.overflow_radius), JSON.stringify([had, coins.map((c) => [c.x.toFixed(1), c.z.toFixed(1), walkerClear(c.x, c.z, 0.3)])]));
  for (const c of coins) { park(s, 0, c.x, c.z); step(s); } check("...a coin each", s.w.coins === s.t.fountain_wash_coins && washed().length === 0);
  away(s); r.holding = "duck"; s.w.att.away.push(5); park(s, 0, 0, 8.6); check("it's plugged already: a second duck is just dropped", !canPlug(s.w, r, s.t) && grabLabel(s.w, r, s.t) === null); r.holding = null;
  m.age = s.t.mess_max_time * tps - 1; park(s, 0, -37, 20); run(s, 1); check("left alone it drains by itself at mess_max_time, and the duck goes home", !messOf(s.w, "overflow") && s.w.att.away.length === 0 && s.w.ev.unplugs === 1);
  r.holding = "duck"; s.w.att.away.push(2); park(s, 0, 0, 8.6); check("...then needs mess_rest_time", !canPlug(s.w, r, s.t)); run(s, s.t.mess_rest_time + 0.1); check("...and can go again", canPlug(s.w, r, s.t)); const c0 = s.w.coins; grab(s); run(s, 2);
  check("...but the coins only wash out once a round", !!messOf(s.w, "overflow") && washed().length === 0 && s.w.coins === c0);
}
{ // ---- the fountain's own prank, and the bumper cars' coins, with water everywhere ----
  const s = fresh(); flood(s); park(s, 0, 0.9, 5.9, 0.6); park(s, 1, 0.9, 6.5, 0.6); run(s, 0.2); step(s, [{ type: "stack", who: 1 }]); run(s, 0.1); const top = s.w.stack?.top; grab(s, 1);
  check("Make a wish still works in the middle of it", top === 1 && s.w.pranks.wish >= 0 && s.w.coins >= s.t.wish_coins);
  const near = (i: { kind: string; x: number; z: number }) => i.kind === "coin" && Math.abs(i.x - BUMPER.x) < BUMPER.w / 2 && Math.abs(i.z - BUMPER.z) < BUMPER.d / 2; run(s, 40);
  check("coins lying by the fountain don't stop the ones on the bumper-car floor", s.w.items.filter(near).length === 3);
}
{ // ---- slipping in it ----
  const s = fresh(); s.w.crew.length = 0; const m = flood(s); run(s, 11); const [barb, dale] = s.w.guards;
  Object.assign(barb, { x: 0, z: 13, mode: "investigate", tx: 0, tz: 9.5, path: [], navTick: 0, timer: 0 }); check("an officer slips, once, then tiptoes", until(s, () => barb.mode === "slip", 5)); run(s, 2.6); Object.assign(barb, { x: 0, z: 10, mode: "investigate", tx: 5, tz: 9, path: [], navTick: 0 }); run(s, 0.5); check("...yes", tiptoeing(s.w, barb, s.t) && s.w.ev.slips === 1);
  Object.assign(dale, { x: 5, z: 5, mode: "patrol", timer: 0 }); step(s); check("Dale's keys fly", dale.mode === "slip" && s.w.att.keysDropped);
  const o = s.w.owner; Object.assign(o, { x: -5, z: 5, mode: "stroll" }); step(s); check("Mr. Pembrook's hat flies", !o.hat && s.w.items.some((i) => i.kind === "hat")); check("each is on the list once", m.slipped!.slice().sort().join() === "o0,o1,p0", m.slipped);
  const walk = (wet: boolean) => { const q = fresh(); q.w.crew.length = 0; if (wet) { flood(q); run(q, 11); } else run(q, 11 + 1 / 60); q.w.items.length = 0; park(q, 0, 5, 14); for (let i = 0; i < 150; i++) step(q, [{ type: "move", who: 0, dx: 0, dz: -1, sprint: true }]); return [q.raccoons[0].x, q.raccoons[0].z, q.raccoons[0].stun].join(); };
  check("raccoons run through it as if it were dry", walk(true) === walk(false), walk(true)); check("the basin itself isn't slippery (nobody's in there)", !slickAt(s.w, 0, 6, s.t));
}
{ // ---- Gus ----
  const s = fresh(), c = gus(s), R = CREW[GUS].route, legs = new Set<number>(); check("Gus's stops are open ground near the bumper cars", R.every((p) => walkerClear(p.x, p.z, 0.3) && Math.hypot(p.x - BUMPER.x, p.z - BUMPER.z) < 11), R.map((p) => Math.hypot(p.x - BUMPER.x, p.z - BUMPER.z).toFixed(1))); run(s, 60, () => legs.add(c.leg)); check("...and he goes round them, toolbox in hand", legs.size === R.length && c.box === -1);
  const m = flood(s); run(s, s.t.mess_report_time - 1); const early = c.job; run(s, 2); check("he's told about the fountain after mess_report_time; it's nobody else's job", early === -1 && c.job === m.id && m.by === GUS && s.w.crew[0].job === -1 && s.w.crew[1].job === -1);
  check("...walks there", until(s, () => c.mode === "work", 40)); const b = boxOf(s); check("...and puts the toolbox down a step or two away", b?.kind === "toolbox" && Math.hypot(b.x - c.x, b.z - c.z) < 2.3 && walkerClear(b.x, b.z, 0.3), `${b.x.toFixed(1)},${b.z.toFixed(1)}`);
  const t0 = s.tick; let last = messReach(m, s.t), grew = 0, far = 0; while (messOf(s.w, "overflow") && s.tick - t0 < 120 * tps) { step(s); const q = messReach(m, s.t); if (q > last + 1e-9) grew++; last = q; far = Math.max(far, Math.hypot(c.x - FOUNTAIN.x, c.z - FOUNTAIN.z)); }
  check("the water goes down the whole time he works, for overflow_fix_time", grew === 0 && Math.abs((s.tick - t0) / tps - s.t.overflow_fix_time) < 1 && far < 5 && last < 3.4, `${((s.tick - t0) / tps).toFixed(0)} s`);
  check("the duck pops out and goes home", s.w.ev.unplugs === 1 && s.w.att.away.length === 0); check("he picks up his toolbox and goes", until(s, () => c.box === -1 && !s.w.items.some((i) => i.kind === "toolbox"), 12) && until(s, () => c.mode === "route", 2)); check("nobody got paid", s.w.coins === 0);
  const bad: string[] = []; let n = 0; for (const p of [...R, ...WAYPOINTS.filter((q, i) => !q.staff && i % 9 === 0)]) for (const job of ["overflow", ...BOXES]) { const q = fresh(); q.w.crew.length = GUS + 1; put(q, p.x, p.z); if (job === "overflow") flood(q).known = true; else { q.w.att.ridePower[job as RideId] = false; step(q); q.w.messes.list[0].known = true; } n++; if (!until(q, () => gus(q).mode === "work", 100)) bad.push(`${p.x.toFixed(0)},${p.z.toFixed(0)}>${job}`); }
  check("he gets to the fountain and every power box from all over the park", bad.length === 0, bad.join(" ") || `${n} walks`);
}
{ // ---- the toolbox ----
  const s = fresh(), m = atWork(s), c = gus(s), r = s.raccoons[0], b = boxOf(s); run(s, 5); park(s, 0, b.x, b.z); check("beside it, Grab says Take tools", grabLabel(s.w, r, s.t) === "Take tools"); const w0 = m.work; grab(s); step(s);
  check("take it and the repair stops: he's after you", r.holding === "toolbox" && c.mode === "after" && c.box === GONE && c.say.text === CREW[GUS].lines.robbed && s.w.ev.toolsTaken === 1);
  Object.assign(r, { x: c.x + 5, z: c.z + 1 }); const d0 = Math.hypot(r.x - c.x, r.z - c.z); run(s, 1); check("...at toolbox_chase_speed", Math.abs(d0 - Math.hypot(r.x - c.x, r.z - c.z) - s.t.toolbox_chase_speed) < 0.15); check("...which is slower than a raccoon walks", s.t.toolbox_chase_speed < s.t.raccoon_walk_speed);
  park(s, 0, -37, 20); run(s, s.t.toolbox_chase_time - 2.5); const still = m.work === w0 + 0 || m.work - w0 <= 1; run(s, 2); check("no luck in toolbox_chase_time: out comes a spare, and back he goes", still && c.box === -1 && c.say.text === CREW[GUS].lines.spare && c.mode === "go", c.say.text);
  check("once a repair: this time it stays in his hand", until(s, () => c.mode === "work", 30) && c.box === -1 && m.robbed === true && !s.w.items.some((i) => i.kind === "toolbox")); check("...and he finishes", until(s, () => !messOf(s.w, "overflow"), 100) && m.age < s.t.mess_max_time * tps, `${(m.age / tps).toFixed(0)} s in all`);
  park(s, 0, -10, 19); grab(s); check("the stolen one can be put down", s.w.items.some((i) => i.kind === "toolbox")); run(s, s.t.toolbox_time + 1); check("...and is tidied away in the end", !s.w.items.some((i) => i.kind === "toolbox"));
  const f2 = (run(s, s.t.mess_rest_time), flood(s)); f2.known = true; until(s, () => c.mode === "work", 60); check("next repair, it's fair game again", c.box >= 0);
}
{ // ---- getting it back ----
  const s = fresh(), m = atWork(s), c = gus(s), r = s.raccoons[0]; steal(s); run(s, 4); check("caught up with a raccoon standing about, he takes it back and nothing worse", r.holding === null && !r.caught && c.mode !== "after" && s.w.ev.toolsBack === 1 && c.say.text === CREW[GUS].lines.back); until(s, () => c.mode === "work", 10); check("...and carries on", c.mode === "work" && c.box === -1 && m.robbed === true);
  const s2 = fresh(), c2 = (atWork(s2), gus(s2)); steal(s2); park(s2, 0, 6, 12); grab(s2); park(s2, 0, -37, 20); check("dropped: he picks it up", until(s2, () => s2.w.ev.toolsBack === 1, 12) && !s2.w.items.some((i) => i.kind === "toolbox") && c2.box === -1);
  const s3 = fresh(); atWork(s3); steal(s3); s3.raccoons[0].sewer = { at: 2, to: -1, k: 0 }; check("down the sewer with it: he gives up in time", until(s3, () => gus(s3).box === -1, s3.t.toolbox_chase_time + 1));
  const s4 = fresh(); atWork(s4); steal(s4); park(s4, 0, -37, 20); let out = 0; run(s4, 19, () => { if (!insidePark(gus(s4).x, gus(s4).z)) out++; }); check("out in the alley with it: he doesn't leave the park", out === 0);
  const s5 = fresh(); atWork(s5); steal(s5); s5.raccoons[0].holding = null; s5.w.items = s5.w.items.filter((i) => i.kind !== "toolbox"); dropFood(s5.w, "toolbox", 0, 0, -36, 0, 0, 0, false); run(s5, 1.1); const b5 = s5.w.items.find((i) => i.kind === "toolbox")!; check("dropped where nobody can go, it turns up on open ground", insidePark(b5.x, b5.z) && walkerClear(b5.x, b5.z, 0.3), `${b5.x.toFixed(0)},${b5.z.toFixed(0)}`);
  const s6 = fresh(); atWork(s6); const b6 = boxOf(s6); dropFood(s6.w, "keys", b6.x + 0.5, 0, b6.z, 0, 0, 0, false); park(s6, 0, b6.x, b6.z); grab(s6); check("it's no story item: Dale's keys beside it come first", s6.raccoons[0].pockets.join() === "keys");
  const s7 = fresh(), m7 = atWork(s7); steal(s7); step(s7); m7.age = s7.t.mess_max_time * tps - 5; run(s7, 1); check("the water clears while he's after you: he lets it go", !messOf(s7.w, "overflow") && gus(s7).job === -1 && gus(s7).box === -1 && gus(s7).seek === 0);
  // Stolen while he's distracted.
  const s8 = fresh(); atWork(s8); const c8 = gus(s8); park(s8, 1, c8.x + 3, c8.z); step(s8, [{ type: "chitter", who: 1 }]); steal(s8); park(s8, 1, -36, 20); park(s8, 0, -37, 20); run(s8, 1); check("a chitter from your partner, and it's gone behind his back", c8.box === GONE && c8.seek > 0 && until(s8, () => c8.box === -1, 21));
  const s9 = fresh(), m9 = atWork(s9), c9 = gus(s9); steal(s9); park(s9, 0, -37, 20); step(s9, [{ type: "chitter", who: 0 }]); dropFood(s9.w, "icecream", c9.x, 0, c9.z, 0, 0, 0, false); run(s9, 23); check("slipping in the middle of the chase doesn't leave him stuck", c9.box === -1 && until(s9, () => c9.mode === "work", 30) && m9.robbed === true);
}
{ // ---- power boxes ----
  const s = fresh(), c = gus(s), a = s.w.att; park(s, 0, RIDE_BOXES.drop.x, RIDE_BOXES.drop.z); grab(s); const t0 = s.tick; park(s, 0, -37, 20); const m = () => s.w.messes.list.find((q) => q.box === "drop");
  put(s, RIDE_BOXES.drop.x, RIDE_BOXES.drop.z + 3); c.timer = 1e6; c.mode = "pause"; run(s, s.t.ride_box_report_time - 1); check("a ride's off: nobody minds for ride_box_report_time, however near he is", !a.ridePower.drop && m()?.known === false && c.job === -1);
  check("...then Gus goes and switches it back on", until(s, () => a.ridePower.drop, 60) && !m() && s.w.ev.repowered === 1, `${((s.tick - t0) / tps).toFixed(0)} s after it was cut`);
  check("...and the ride runs", (() => { const d = a.drop; run(s, 0.5); return a.drop !== d; })()); check("he took his toolbox with him", until(s, () => c.box === -1 && c.mode === "route", 15));
  const coins = s.w.coins, heard = s.w.ev.heard; grab(s); park(s, 0, RIDE_BOXES.drop.x, RIDE_BOXES.drop.z); grab(s); check("cut it again as often as you like: no coins, no officers", !a.ridePower.drop && s.w.coins === coins && s.w.ev.heard === heard);
  run(s, 50); check("(he's on his way)", c.job === m()?.id); grab(s); step(s); check("switch it on yourself and he turns round", a.ridePower.drop && !m() && c.job === -1);
  const s2 = fresh(), a2 = s2.w.att; for (const k of BOXES) a2.ridePower[k] = false; a2.lights = false; a2.wiresLive = false; step(s2); check("four rides off are four jobs", s2.w.messes.list.filter((q) => q.kind === "power").length === 4 && new Set(s2.w.messes.list.map((q) => q.id)).size === 4); check("...done one after another, however long they wait", until(s2, () => BOXES.every((k) => a2.ridePower[k]), 400), `${(s2.tick / tps).toFixed(0)} s`);
  check("the park lights and the wire zapper stay off", !a2.lights && !a2.wiresLive && s2.w.messes.list.length === 0 && Math.hypot(BREAKER.x - JUNCTION.x, 0) > 0);
  const s3 = fresh(), c3 = gus(s3); s3.w.att.ridePower.ferris = false; step(s3); s3.w.messes.list[0].known = true; until(s3, () => c3.mode === "work", 90); const b = boxOf(s3); check("at a box, Take tools and Power don't get in each other's way", [0, 1, 2, 3, 4].every((k) => { park(s3, 0, b.x + (k ? Math.sin(k * 1.57) * 0.5 : 0), b.z + (k ? Math.cos(k * 1.57) * 0.5 : 0)); return grabLabel(s3.w, s3.raccoons[0], s3.t) === "Take tools"; }), `${Math.hypot(b.x - RIDE_BOXES.ferris.x, b.z - RIDE_BOXES.ferris.z).toFixed(1)} m from the box`);
  steal(s3); park(s3, 0, -10, 19); run(s3, 5); check("the toolbox gone, the ride stays off meanwhile", !s3.w.att.ridePower.ferris && c3.seek > 0); check("...but not for good", until(s3, () => s3.w.att.ridePower.ferris, 90));
  const s4 = fresh(); s4.w.att.ridePower.owl = false; s4.w.crew.length = 0; run(s4, 300); check("with nobody to do it, a ride just stays off (you can always flip it)", !s4.w.att.ridePower.owl && s4.w.messes.list.length === 1);
  const s5 = fresh(); const f = flood(s5); f.known = true; s5.w.att.ridePower.drop = false; run(s5, 1); s5.w.messes.list.forEach((q) => { q.known = true; q.by = -1; }); gus(s5).job = -1; gus(s5).mode = "route"; put(s5, 20, -8); run(s5, 0.1); check("two jobs: the nearest first", s5.w.messes.list.find((q) => q.by === GUS)?.box === "drop");
}
{ // ---- a brake job and the stuck riders, with Gus about ----
  const s = fresh(), a = s.w.att; park(s, 0, RIDE_BOXES.ferris.x, RIDE_BOXES.ferris.z); grab(s); check("Stuck at the top still counts the moment the power goes, and both officers run", s.w.pranks.stuck >= 0 && s.w.guards.every((g) => g.mode === "investigate")); park(s, 0, -37, 20);
  check("...the wheel turns again by itself later", until(s, () => a.ridePower.ferris, 130), `${(s.tick / tps).toFixed(0)} s`); const a0 = a.ferris; run(s, 1); check("...and can be braked with a car at the top, for the purse", a.ferris !== a0 && (() => { a.brake = 1e6; run(s, 20); return [...Array(8).keys()].some((k) => Math.abs(Math.cos(carAngle(s.w, k)) + 1) < 0.001) && PURSE.y > FERRIS.hub; })());
}
{ // ---- stopping, waiting, the finale ----
  const s = fresh(), m = atWork(s), c = gus(s); dropFood(s.w, "peel", c.x, 0, c.z, 0, 0, 0, false); until(s, () => c.mode === "slip", 1); const w0 = m.work; run(s, 1); check("Gus slips on a peel (not on the water), and gets up", c.mode === "slip" && m.work === w0 && c.box >= 0 && until(s, () => c.mode === "work", 6));
  park(s, 0, FEST.fuse.x, FEST.fuse.z); grab(s); run(s, 1); check("fireworks: he looks up", c.mode === "gaze" && until(s, () => c.mode === "work", 20)); s.w.att.closed = 20 * tps; run(s, 2); check("the food court being roped off is nothing to him", c.mode === "work");
  s.w.finale = s.tick; run(s, 3); check("the finale carries on", s.w.finale > 0 && s.phase === "playing");
}
{ // ---- the same every time; in the hash; and the rest of the round the same without him ----
  const go = () => { const s = createState(9); step(s, [{ type: "start" }]); const log: string[] = []; park(s, 0, -4, 17); for (let i = 0; i < 150 * tps; i++) { if (i === 100) flood(s); if (i === 300) s.w.att.ridePower.owl = false; if (i === 60 * 60) { const b = boxOf(s); if (b) { park(s, 0, b.x, b.z); grab(s); } } const c: Command[] = i % 500 === 0 ? [{ type: "chitter", who: 0 }] : []; step(s, c); if (i % 60 === 0) log.push(hashState(s)); } return [log.join(), s.w.ev.toolsTaken] as const; };
  const a = go(), b = go(); check("two runs with a flood, a cut ride and a stolen toolbox are identical", a[0] === b[0] && a[1] === 1, `taken ${a[1]}`);
  const s = fresh(), h = [hashState(s)]; s.w.att.away.push(2); h.push(hashState(s)); s.w.att.washed = true; h.push(hashState(s)); gus(s).box = 5; h.push(hashState(s)); gus(s).seek = 9; h.push(hashState(s)); s.w.att.ridePower.owl = false; h.push(hashState(s)); check("the state hash covers ducks, washed coins, the toolbox and the rides' power", new Set(h).size === h.length);
  const play = (crew: boolean) => { const q = createState(4); if (!crew) q.w.crew.length = 0; step(q, [{ type: "start" }]); park(q, 0, 13, -9); for (let i = 0; i < 120 * tps; i++) step(q, i % 400 === 200 ? [{ type: "chitter", who: 0 }] : []); return q; }; const p = play(true), q = play(false); q.w.crew = p.w.crew; check("two minutes at the midway go exactly the same without the crew", hashState(p) === hashState(q));
}
{ // ---- the other phone ----
  const s = fresh(), guest = createState(2, { crowd_size: 0 }); guest.remoteWorld = true; s.w.att.ridePower.owl = false; atWork(s); const c = gus(s), sender = createSender(), receiver = createReceiver(); let bad = 0, moved = 0; const modes = new Set<string>();
  for (let k = 0; k < 700; k++) {
    if (k === 100) steal(s); if (k === 101) park(s, 0, 14, 12); for (let i = 0; i < 3; i++) step(s); receiver.take(JSON.parse(JSON.stringify(sender.next(s))));
    const st = receiver.state(guest.w)!; guest.phase = st.phase; guest.tick = s.tick; guest.raccoons = st.r as GameState["raccoons"]; guest.w = st.w; const g = gus(guest), a = messOf(s.w, "overflow"), b = messOf(guest.w, "overflow"); modes.add(g.mode);
    if (g.mode !== c.mode || g.box !== c.box || g.seek !== c.seek || JSON.stringify(a) !== JSON.stringify(b) || (a && messReach(a, s.t) !== messReach(b!, guest.t)) || guest.w.att.away.join() !== s.w.att.away.join() || JSON.stringify(guest.w.att.ridePower) !== JSON.stringify(s.w.att.ridePower) || guest.raccoons[0].holding !== s.raccoons[0].holding) bad++;
    const before = JSON.stringify([g.x, g.z, g.seek, g.box, guest.w.messes, guest.w.att.away, guest.w.att.ridePower]); step(guest); step(guest); const g2 = gus(guest); if (JSON.stringify([g2.x, g2.z, g2.seek, g2.box, guest.w.messes, guest.w.att.away, guest.w.att.ridePower]) !== before) moved++;
  }
  check("the other phone has the same water, Gus, toolbox, ducks and power in every message", bad === 0 && modes.has("after") && modes.has("work"), `${bad} wrong; ${[...modes]}`); check("...and leaves them to the host in between", moved === 0, moved);
}
for (const bot of ["speedrunner", "careful"]) { // ---- the whole story with everything going at once ----
  let all = 0, n = 0; const { round } = playRound({ bot, seed: 7, minutes: 12, onTick: (s) => { startMess(s.w, "litter", s.t); startMess(s.w, "ketchup", s.t, { dir: Math.PI / 2, len: 6 }); startMess(s.w, "overflow", s.t); if (s.tick % 3600 === 0) for (const k of BOXES) s.w.att.ridePower[k] = false; n++; if (s.w.messes.list.length >= 3) all++; } });
  check(`${bot}: the story finishes with three messes and every ride cut`, round.finished && round.anomalies.length === 0 && all / n > 0.3, `ride at ${((round.done.ride ?? 0) / 60).toFixed(0)} s, three or more jobs open ${Math.round((all / n) * 100)}% of the time ${JSON.stringify(round.anomalies)}`);
}
void messAmount; void clearWalk; void ({} as Mess);

if (failed) { console.log(`${failed} FAILED`); process.exit(1); }
console.log("ALL PASSED");
