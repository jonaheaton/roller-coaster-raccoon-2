// The living park, step 2: the condiment table, ketchup lanes, slipping once, and Mo the janitor (sim/messes.ts, sim/crew.ts).
// Run: npx tsx tests/ketchup.test.ts
import { type Command, type GameState, createState, hashState, step } from "../src/sim/state";
import { FOOD_COURT, inFoodCourt, grabLabel, TILL } from "../src/sim/attractions";
import { CONDIMENTS as T, boxes } from "../src/sim/level";
import { overlapsXZ, walkerClear } from "../src/sim/geom";
import { type Guest, EDGES, WAYPOINTS, clearWalk, dropFood, gentleman } from "../src/sim/world";
import { MESSES, MO, PAT, laneLeft, lanePoint, messAmount, messOf, paceShare, slickAt, squirtReach, startMess, tiptoeing, type Mess } from "../src/sim/messes";
import { CREW } from "../src/sim/crew";
import { createReceiver, createSender } from "../src/net/pack";
import { playRound } from "../lab/round";

let failed = 0;
const check = (name: string, ok: boolean, info: unknown = "") => { console.log(`${ok ? "PASS" : "FAIL"} ${name} ${info}`); if (!ok) failed++; };
const tps = 60, EAST = Math.PI / 2;
const park = (s: GameState, who: 0 | 1, x: number, z: number, y = 0) => Object.assign(s.raccoons[who], { x, z, y, vx: 0, vz: 0, vy: 0, dx: 0, dz: 0, grounded: true, climb: null, ride: null, sewer: null, stun: 0, caught: false });
const fresh = (o: Parameters<typeof createState>[1] = {}, seed = 1) => { const s = createState(seed, { crowd_size: 0, ...o }); step(s, [{ type: "start" }]); park(s, 0, -37, 20); park(s, 1, -36, 20); away(s); return s; };
const away = (s: GameState) => s.w.guards.forEach((g, i) => Object.assign(g, { x: 30 + i, z: 20, mode: "pause", timer: 1e6 }));
const run = (s: GameState, secs: number, each?: () => void) => { for (let i = 0; i < secs * tps; i++) { step(s); each?.(); } };
const until = (s: GameState, ok: () => boolean, secs: number) => { for (let i = 0; i < secs * tps; i++) { if (ok()) return true; step(s); } return ok(); };
const lane = (s: GameState, dir = EAST) => { startMess(s.w, "ketchup", s.t, { dir, len: squirtReach(dir, s.t) }); return messOf(s.w, "ketchup")!; };
const noCrew = (s: GameState) => { s.w.crew.length = 0; return s; };
const put = (s: GameState, k: number, x: number, z: number) => Object.assign(s.w.crew[k], { x, z, path: [], navTick: 0, esc: 0 });
const visitor = (id: number, x: number, z: number, o: Partial<Guest> = {}): Guest => ({ id, x, z, facing: 0, look: 0, from: 0, to: 0, wait: 1e6, food: null, bites: 0, startled: 0, pointing: 0, pointX: 0, pointZ: 0, calm: 0, lure: -1, lureT: 0, rx: 0, rz: 0, back: false, ...o });

{ // ---- the table ----
  const hits = boxes.filter((b) => b.kind !== "condiments" && b.y0 < 1 && b.y1 > 0 && !b.poly && overlapsXZ(b.x, b.z, 0, { ...b, x: T.x, z: T.z, w: T.w, d: T.d, seg: undefined, round: undefined, poly: undefined }));
  check("the condiment table stands clear, off the end of the counter", hits.length === 0 && T.x - T.w / 2 > -7.5, hits.map((b) => b.id));
  check("no path runs through it", EDGES.every(([a, b]) => { const A = WAYPOINTS[a], B = WAYPOINTS[b]; return Math.hypot(A.x - T.x, A.z - T.z) > 8 || clearWalk(A.x, A.z, B.x, B.z); }));
  const s = fresh(); s.w.att.closed = 600; park(s, 0, TILL.x, TILL.z + 0.4); check("the till is still in reach", grabLabel(s.w, s.raccoons[0], s.t) === "Raid till");
}
/** Up onto the counter from the ground and off its end, with the stick held all the way, as a thumb would. */
const jumpIt = (s: GameState, o: { sprint?: boolean; from?: number; aim?: number } = {}) => {
  const r = s.raccoons[0]; park(s, 0, -9.5, 15.3); const go = (dx: number, dz: number, jump = false) => step(s, [{ type: "move", who: 0, dx, dz, sprint: !!o.sprint }, ...(jump ? [{ type: "jump", who: 0 } as Command] : [])]);
  for (let i = 0; i < 120 && !(r.grounded && r.y > 1); i++) go(0, -1);
  if (r.y < 1) return "no climb"; for (let i = 0; i < 200 && r.x < (o.from ?? -8.2); i++) go(1, 0);
  go(1, 0, true); let i = 1; do { if (o.aim !== undefined && i > 24) go(Math.sin(o.aim), Math.cos(o.aim)); else go(1, 0); } while (!r.grounded && ++i < 120);
  go(0, 0); return r.landV.toFixed(1);
};
{ // ---- squirting it ----
  const s = fresh(), v = jumpIt(s), m = messOf(s.w, "ketchup");
  check("solo: climb the counter, jump off the end, stick held: SPLURT", !!m && s.w.ev.squirts === 1, `landed at ${v} m/s`);
  check("...the way you're facing, ketchup_length long", !!m && Math.abs(m.dir! - EAST) < 0.01 && m.len === s.t.ketchup_length);
  check("...for no coins", s.w.coins === 0);
  const s2 = fresh(); jumpIt(s2, { sprint: true, from: -9 }); check("...running works too", !!messOf(s2.w, "ketchup"));
  const s3 = fresh(); jumpIt(s3, { aim: Math.PI * 0.8 }); check("...and turning the stick in the air aims it", Math.abs((messOf(s3.w, "ketchup")?.dir ?? 9) - Math.PI * 0.8) < 0.01);
  const s4 = fresh(); park(s4, 0, T.x, T.z, T.h); step(s4, [{ type: "jump", who: 0 }]); run(s4, 1.2);
  check("a hop on the table itself isn't enough", !messOf(s4.w, "ketchup") && s4.raccoons[0].y === T.h && s4.raccoons[0].landV > -s4.t.ketchup_stomp_speed && /harder bump/.test(s4.w.note.text), s4.raccoons[0].landV.toFixed(1));
  const s5 = fresh(); park(s5, 0, -7.9, 14, 1.1); for (let i = 0; i < 60; i++) step(s5, [{ type: "move", who: 0, dx: s5.raccoons[0].y > 0.9 ? 0.6 : 0, dz: 0 }]);
  check("...nor is walking off the counter onto it", !messOf(s5.w, "ketchup") && s5.raccoons[0].y === T.h);
  let least = 9; const into: number[] = []; for (let d = 0; d < 24; d++) { const q = fresh(); park(q, 0, T.x, T.z, 2.6); Object.assign(q.raccoons[0], { facing: (d * Math.PI) / 12, grounded: false }); until(q, () => !!messOf(q.w, "ketchup"), 2); const k = messOf(q.w, "ketchup"); least = Math.min(least, k?.len ?? 0); if (k && boxes.some((b) => b.kind === "stand" && overlapsXZ(lanePoint(k, k.len! / 2).x, lanePoint(k, k.len! / 2).z, 0, b))) into.push(d); }
  check("whichever way you face, it finds open ground", least >= s.t.ketchup_length / 2 && !into.length, least);
}
{ // ---- officers ----
  const s = noCrew(fresh()); s.w.att.keysDropped = false; const m = lane(s), at = lanePoint(m, 3), [barb, dale] = s.w.guards;
  const heard = s.w.ev.heard; Object.assign(barb, { x: at.x, z: at.z - 2, mode: "investigate", tx: at.x, tz: at.z + 3, path: [], navTick: 0, timer: 0 });
  check("an officer who steps in goes down", until(s, () => barb.mode === "slip", 4) && m.slipped!.join() === "o0" && s.w.ev.slips === 1);
  run(s, s.t.slip_time + 0.1); check("...gets up again...", barb.mode === "search" && !!slickAt(s.w, barb.x, barb.z, s.t));
  Object.assign(barb, { x: at.x, z: at.z, mode: "investigate", tx: at.x - 2.2, tz: at.z, path: [], navTick: 0 }); const x0 = barb.x; let tip = 0, n = 0; run(s, 1, () => { n++; if (tiptoeing(s.w, barb, s.t)) tip++; });
  check("...and tiptoes through the rest, never slipping twice", s.w.ev.slips === 1 && tip === n && Math.abs((x0 - barb.x) / (s.t.guard_walk_speed * 1.4) - s.t.tiptoe_speed_share) < 0.05, ((x0 - barb.x) / (s.t.guard_walk_speed * 1.4)).toFixed(2));
  Object.assign(dale, { x: at.x, z: at.z, mode: "patrol", timer: 0 }); step(s);
  check("Dale goes down too, and his keys fly", dale.mode === "slip" && s.w.att.keysDropped && s.w.items.some((i) => i.kind === "keys"));
  check("no slip calls another officer", s.w.ev.heard === heard);
  const s2 = noCrew(fresh()), g = s2.w.guards[0], r = s2.raccoons[0]; const m2 = lane(s2), p = lanePoint(m2, 2); Object.assign(g, { x: p.x, z: p.z + 1.4, mode: "chase", target: 0, sus: [1, 0], timer: 0, facing: Math.PI }); park(s2, 0, p.x, p.z - 1.8);
  check("chasing a raccoon across it: down before the catch", until(s2, () => g.mode === "slip", 3) && !r.caught && s2.w.ev.caught === 0 && g.target === -1);
  const s3 = noCrew(fresh()), g3 = s3.w.guards[0]; park(s3, 0, 5, 19); Object.assign(g3, { x: 4.6, z: 19, mode: "bag", target: 0, timer: 170 }); s3.raccoons[0].caught = true; const m3 = lane(s3), q = lanePoint(m3, 3); Object.assign(g3, { x: q.x, z: q.z }); step(s3);
  check("a bagged raccoon is dropped", g3.mode === "slip" && !s3.raccoons[0].caught);
  const s4 = noCrew(fresh()), d4 = s4.w.guards[1], m4 = lane(s4), b4 = lanePoint(m4, 3); s4.w.moods!.brawl = { x: b4.x, z: b4.z + 4, until: s4.tick + 30 * tps }; Object.assign(d4, { x: b4.x, z: b4.z - 1.5, mode: "brawl", timer: 0 });
  check("on the way to a brawl: down, then on to the fight, late", until(s4, () => d4.mode === "slip", 3) && until(s4, () => d4.mode === "brawl", 3));
}
{ // ---- Mr. Pembrook, guests, raccoons ----
  const s = noCrew(fresh()), o = s.w.owner, m = lane(s), p = lanePoint(m, 3); Object.assign(o, { x: p.x, z: p.z }); step(s);
  check("Mr. Pembrook, lured into it, loses his hat", !o.hat && o.mode === "shocked" && s.w.items.some((i) => i.kind === "hat") && m.slipped!.join() === "p0");
  const slips = s.w.ev.slips; o.mode = "stroll"; Object.assign(o, { x: p.x, z: p.z }); step(s); check("...once", s.w.ev.slips === slips);
  const s2 = noCrew(fresh()), m2 = lane(s2), heard = s2.w.ev.heard; Object.assign(s2.w.guards[0], { x: 2, z: 19 });
  s2.w.guests = Array.from({ length: 500 }, (_, i) => { const q = lanePoint(m2, 0.3 + (i % 50) * 0.1); return visitor(100000 + i, q.x, q.z, { food: "corndog", bites: 1e6 }); });
  step(s2); const down = s2.w.guests.filter((g) => g.startled > 0).length; run(s2, 8);
  check("about slick_guest_share of the guests slip, once each, and drop their snacks", Math.abs(down / 500 - s2.t.slick_guest_share) < 0.06 && m2.slipped!.length === down && s2.w.ev.slips === down && s2.w.ev.flings === down, `${down} of 500`);
  check("...and none of it brings another officer, or a shout of RACCOON", s2.w.ev.heard === heard && s2.w.guests.every((g) => g.pointing === 0));
  const walk = (messy: boolean, coat: boolean) => { const q = noCrew(fresh({ guest_count: 0 })); if (messy) lane(q); const a = q.raccoons[0]; park(q, 0, -5.5, 14); if (coat) { a.holding = "coat"; park(q, 1, -5.6, 14.4); step(q, [{ type: "stack", who: 1 }]); } for (let i = 0; i < 90; i++) step(q, [{ type: "move", who: 0, dx: 1, dz: 0 }]); return [a.x, a.z, a.stun, !!q.w.stack, coat && gentleman(q.w, q.raccoons)].join(); };
  check("raccoons and the coat walk through it as if it weren't there", walk(true, false) === walk(false, false) && walk(true, true) === walk(false, true), walk(true, true));
}
{ // ---- one officer comes to look ----
  const s = noCrew(fresh()); Object.assign(s.w.guards[0], { x: 2, z: 17, mode: "patrol", timer: 0 }); Object.assign(s.w.guards[1], { x: 4, z: 17, mode: "patrol", timer: 0 }); lane(s);
  check("one officer in earshot comes to look, once", s.w.ev.heard === 1 && s.w.guards.filter((g) => g.mode === "investigate").length === 1);
}
{ // ---- whose job is it ----
  const s = fresh(), [pat, mo] = s.w.crew; put(s, PAT, -4, 17.5); pat.timer = 1e6; const m = lane(s); step(s);
  check("Pat sees it first, but ketchup is Mo's: a shout, and Mo's on the way", pat.job === -1 && pat.say.text === CREW[PAT].lines.call && mo.job === m.id && m.by === MO, `${pat.say.text} / ${mo.say.text}`);
  const s2 = fresh(), [pat2, mo2] = s2.w.crew; startMess(s2.w, "litter", s2.t); messOf(s2.w, "litter")!.known = true; const k = lane(s2); k.known = true; step(s2); step(s2);
  check("both at once: Pat does the bins and Mo the ketchup", messOf(s2.w, "litter")!.by === PAT && k.by === MO && pat2.job !== mo2.job);
  const s3 = fresh(), [pat3, mo3] = s3.w.crew; mo3.job = 999; s3.w.messes.list.push({ id: 999, kind: "ketchup", x: 0, z: 0, age: 0, grew: 0, work: 0, known: true, by: MO, dir: 0, len: 1, slipped: [] }); startMess(s3.w, "litter", s3.t); put(s3, PAT, 0, 18); pat3.mode = "slip"; pat3.timer = 600; const l3 = messOf(s3.w, "litter")!; l3.known = true; run(s3, 0.5);
  check("with Mo busy and Pat flat out, the bins wait", l3.by === -1); pat3.timer = 1; run(s3, 0.2); check("...for Pat", l3.by === PAT);
  const s4 = fresh(), [pat4, mo4] = s4.w.crew; startMess(s4.w, "litter", s4.t); const l4 = messOf(s4.w, "litter")!; l4.known = true; pat4.mode = "slip"; pat4.timer = 600; run(s4, 0.3);
  check("Pat out of action: Mo takes the bins", l4.by === MO && mo4.job === l4.id); const k4 = lane(s4); k4.known = true; pat4.timer = 1; run(s4, 0.3); check("...and Pat then takes the ketchup", k4.by === PAT);
}
{ // ---- Mo's round ----
  const s = fresh(), mo = s.w.crew[MO], legs = new Set<number>(), R = CREW[MO].route;
  check("Mo's stops are open ground, north-west of the fountain", R.every((p) => walkerClear(p.x, p.z, 0.3) && p.x < 0 && Math.hypot(p.x, p.z - 5) < 14));
  run(s, 80, () => legs.add(mo.leg)); check("...and Mo potters round all of them, with the cart", legs.size === R.length && mo.cart === null, [...legs]);
  const bad: string[] = []; let n = 0, worst = 0;
  for (const dir of [EAST, 0, Math.PI, 2.4]) for (const p of [...R, ...R.map((a, i) => ({ x: (a.x + R[(i + 1) % R.length].x) / 2, z: (a.z + R[(i + 1) % R.length].z) / 2 })), ...WAYPOINTS.filter((q, i) => !q.staff && i % 12 === 0)]) {
    const q = fresh(); put(q, MO, p.x, p.z); const m = lane(q, dir); m.known = true; n++;
    if (!until(q, () => q.w.crew[MO].mode === "work", 100) || !until(q, () => !messOf(q.w, "ketchup"), 60)) bad.push(`${p.x.toFixed(1)},${p.z.toFixed(1)}>${dir.toFixed(1)}`); else if (R.includes(p)) worst = Math.max(worst, m.age / tps);
  }
  check("Mo gets there from all over and mops it up, whichever way it runs", bad.length === 0, bad.join(" ") || `${n} starts; at most ${worst.toFixed(0)} s from crash to clean, from the route`);
}
{ // ---- the job ----
  const s = fresh(), mo = s.w.crew[MO], m = lane(s); m.known = true; until(s, () => mo.mode === "work", 40); const cart = { ...mo.cart! };
  check("the cart is left a few steps away, on dry ground", !!mo.cart && Math.hypot(cart.x - mo.x, cart.z - mo.z) > 1.2 && Math.hypot(cart.x - mo.x, cart.z - mo.z) < 3.2 && !slickAt(s.w, cart.x, cart.z, s.t) && walkerClear(cart.x, cart.z, 0.3), `${cart.x.toFixed(1)},${cart.z.toFixed(1)}`);
  const t0 = s.tick; let last = laneLeft(m, s.t), grew = 0, far = 0; const tip0 = lanePoint(m, last);
  while (messOf(s.w, "ketchup") && s.tick - t0 < 60 * tps) { step(s); const l = laneLeft(m, s.t); if (l > last) grew++; last = l; if (l > 0.5) { const p = lanePoint(m, l); far = Math.max(far, Math.hypot(p.x - mo.x, p.z - mo.z)); } }
  check("it's mopped from the far end back to the table, for ketchup_fix_time", grew === 0 && far < 1.3 && Math.abs((s.tick - t0) / tps - s.t.ketchup_fix_time) < 1, `${((s.tick - t0) / tps).toFixed(0)} s, Mo at most ${far.toFixed(1)} m from the end`);
  check("...and what's been mopped isn't slippery", !MESSES.ketchup!.slick!({ ...m, work: m.work / 2 } as Mess, tip0.x, tip0.z, s.t));
  check("then back for the cart, and off", until(s, () => mo.mode === "fetch", 5) && until(s, () => mo.cart === null, 10) && until(s, () => mo.mode === "route", 1));
  // (a fresh one straight away is refused, and the bottles say so)
  park(s, 0, T.x, T.z, 2.6); s.raccoons[0].grounded = false; const early = startMess(s.w, "ketchup", s.t); run(s, 0.8); check("the bottles need mess_rest_time to be filled again", !early && !messOf(s.w, "ketchup") && /Empty/.test(s.w.note.text)); park(s, 0, -37, 20);
  run(s, s.t.mess_rest_time); check("...then they're ready", !!lane(s) && s.w.coins === 0);
}
{ // ---- slipping, roped off, never finished ----
  const s = fresh(), mo = s.w.crew[MO], m = lane(s); m.known = true; until(s, () => mo.mode === "work", 40); run(s, 3); check("Mo's boots don't slip in it", mo.mode === "work" && s.w.ev.slips === 0);
  dropFood(s.w, "icecream", mo.x, 0, mo.z, 0, 0, 0, false); until(s, () => mo.mode === "slip", 1); check("...but ice cream gets Mo like anyone", mo.mode === "slip" && until(s, () => mo.mode === "work", 6));
  s.w.att.closed = 30 * tps; run(s, 12); const w0 = m.work; let inside = 0; run(s, 16, () => { if (inFoodCourt(mo.x, mo.z)) inside++; });
  check("roped off mid-job: Mo waits at the edge", mo.mode === "wait" && inside === 0 && m.work === w0 && Math.hypot(mo.x - FOOD_COURT.x, mo.z - FOOD_COURT.z) < FOOD_COURT.r + 2);
  check("...and finishes once it's open", until(s, () => !messOf(s.w, "ketchup"), 90) && until(s, () => mo.cart === null, 20));
  const s1 = fresh(), mo1 = s1.w.crew[MO], m1 = lane(s1); m1.known = true; until(s1, () => mo1.mode === "work", 40); run(s1, 46); s1.w.att.closed = 25 * tps; run(s1, 10); inside = 0; run(s1, 14, () => { if (inFoodCourt(mo1.x, mo1.z)) inside++; });
  check("roped off with the cart still inside: Mo goes back for it later", inside === 0 && until(s1, () => mo1.cart === null && mo1.mode === "route", 30));
  const s2 = fresh(), m2 = lane(s2); s2.w.att.closed = 1e9; run(s2, s2.t.mess_max_time - 1); const there = !!messOf(s2.w, "ketchup"), left = messAmount(m2, s2.t); run(s2, 1.2);
  check("a lane nobody can get to dries up by itself at mess_max_time", there && left < 0.3 && !messOf(s2.w, "ketchup") && s2.w.crew.every((c) => c.job === -1));
}
{ // ---- the same every time; and Mo costs the rest of the round nothing ----
  const go = () => { const s = createState(9); step(s, [{ type: "start" }]); const log: string[] = []; park(s, 0, -4, 17); for (let i = 0; i < 120 * tps; i++) { if (i === 200) lane(s); if (i === 900) startMess(s.w, "litter", s.t); step(s, i % 500 === 0 ? [{ type: "chitter", who: 0 }] : []); if (i % 60 === 0) log.push(hashState(s)); } return log.join(); };
  check("two runs with ketchup, litter, Pat and Mo are identical", go() === go());
  const s = fresh(), h = [hashState(s)]; s.w.crew[MO].cart = { x: 1, z: 1, facing: 0 }; h.push(hashState(s)); s.w.crew[MO].cart = null; const m = lane(s); h.push(hashState(s)); m.dir! += 0.1; h.push(hashState(s)); m.slipped!.push("o1"); h.push(hashState(s));
  check("the state hash covers the cart, the lane's direction and who has slipped", new Set(h).size === h.length);
}
{ // ---- the other phone ----
  const s = fresh(), guest = createState(2, { crowd_size: 0 }); guest.remoteWorld = true; const m = lane(s, 2.0), mo = s.w.crew[MO]; m.known = true; until(s, () => mo.mode === "work", 40);
  const p = lanePoint(m, 1.5); Object.assign(s.w.guards[0], { x: p.x, z: p.z - 1.2, mode: "investigate", tx: p.x, tz: p.z + 2, path: [], navTick: 0, timer: 0 });
  const sender = createSender(), receiver = createReceiver(); let bad = 0, moved = 0, slipped = 0;
  for (let k = 0; k < 500; k++) {
    for (let i = 0; i < 3; i++) step(s); receiver.take(JSON.parse(JSON.stringify(sender.next(s))));
    const st = receiver.state(guest.w)!; guest.phase = st.phase; guest.tick = s.tick; guest.raccoons = st.r as GameState["raccoons"]; guest.w = st.w;
    const a = messOf(s.w, "ketchup")!, b = messOf(guest.w, "ketchup")!, c = guest.w.crew[MO];
    if (Math.abs(a.dir! - b.dir!) > 0.0011 || Math.abs(laneLeft(a, s.t) - laneLeft(b, guest.t)) > 0.002 || a.slipped!.join() !== b.slipped!.join() || c.mode !== mo.mode || Math.abs((c.cart?.x ?? 0) - (mo.cart?.x ?? 0)) > 0.0011 || (paceShare(s.w, s.w.guards[0], s.t) !== paceShare(guest.w, guest.w.guards[0], guest.t))) bad++;
    const before = JSON.stringify([c.x, c.z, c.cart, b.work, b.slipped]); step(guest); step(guest); if (JSON.stringify([guest.w.crew[MO].x, guest.w.crew[MO].z, guest.w.crew[MO].cart, messOf(guest.w, "ketchup")!.work, messOf(guest.w, "ketchup")!.slipped]) !== before) moved++;
    slipped = b.slipped!.length;
  }
  check("the other phone has the same lane, direction, slips, Mo and cart in every message", bad === 0 && slipped === 1, `(500 messages, ${bad} wrong)`); check("...and leaves them to the host in between", moved === 0);
}
for (const bot of ["speedrunner", "careful"]) { // ---- the whole story with both messes going ----
  let both = 0, n = 0; const { round } = playRound({ bot, seed: 7, minutes: 12, onTick: (s) => { startMess(s.w, "litter", s.t); startMess(s.w, "ketchup", s.t, { dir: EAST, len: 6 }); n++; if (messOf(s.w, "ketchup") && messOf(s.w, "litter")) both++; } });
  check(`${bot}: the story finishes with litter and ketchup about`, round.finished && round.anomalies.length === 0 && both / n > 0.4, `ride at ${((round.done.ride ?? 0) / 60).toFixed(0)} s, both about ${Math.round((both / n) * 100)}% of the time ${JSON.stringify(round.anomalies)}`);
}

if (failed) { console.log(`${failed} FAILED`); process.exit(1); }
console.log("ALL PASSED");
