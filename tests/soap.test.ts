// The living park, step 4: the soap on Mo's cart, foam in the fountain's overflow, and Foam party
// (sim/messes.ts, sim/crew.ts, attractions.ts hiddenFrom). Run: npx tsx tests/soap.test.ts
import { type Command, type GameState, createState, hashState, step } from "../src/sim/state";
import { BUSHES, CAMERAS, grabLabel, hiddenFrom, inBush } from "../src/sim/attractions";
import { insidePark } from "../src/sim/level";
import { FOUNTAIN, PRANK_IDS, clearWalk, guardSees } from "../src/sim/world";
import { MO, PAT, foamReach, inFoam, messOf, messReach, slickAt, startMess } from "../src/sim/messes";
import { CREW } from "../src/sim/crew";
import { createReceiver, createSender } from "../src/net/pack";
import { playRound } from "../lab/round";

let failed = 0;
const check = (name: string, ok: boolean, info: unknown = "") => { console.log(`${ok ? "PASS" : "FAIL"} ${name} ${info}`); if (!ok) failed++; };
const tps = 60, F = FOUNTAIN;
const park = (s: GameState, who: 0 | 1, x: number, z: number, y = 0) => Object.assign(s.raccoons[who], { x, z, y, vx: 0, vz: 0, vy: 0, dx: 0, dz: 0, grounded: true, climb: null, ride: null, sewer: null, stun: 0, caught: false });
const away = (s: GameState) => s.w.guards.forEach((g, i) => Object.assign(g, { x: 30 + i, z: 20, mode: "pause", timer: 1e6, sus: [0, 0] }));
const fresh = (o: Parameters<typeof createState>[1] = {}, seed = 1) => { const s = createState(seed, { crowd_size: 0, guest_count: 0, ...o }); step(s, [{ type: "start" }]); park(s, 0, -37, 20); park(s, 1, -36, 20); away(s); return s; };
const grab = (s: GameState, who: 0 | 1 = 0) => step(s, [{ type: "grab", who }]);
const drop = (s: GameState, who: 0 | 1 = 0) => step(s, [{ type: "grab", who, drop: true } as Command]);
const run = (s: GameState, secs: number, each?: () => void) => { for (let i = 0; i < secs * tps; i++) { step(s); each?.(); } };
const until = (s: GameState, ok: () => boolean, secs: number) => { for (let i = 0; i < secs * tps; i++) { if (ok()) return true; step(s); } return ok(); };
const mo = (s: GameState) => s.w.crew[MO];
const water = (s: GameState) => messOf(s.w, "overflow");
const mopping = (s: GameState) => { startMess(s.w, "ketchup", s.t, { dir: Math.PI / 2, len: 6 }); messOf(s.w, "ketchup")!.known = true; return until(s, () => !!mo(s).cart, 60); };
/** An overflow at its widest, with soap in it, and foam all over it (nobody comes to fix it). */
const suds = (s: GameState) => { startMess(s.w, "overflow", s.t); const m = water(s)!; s.w.crew.length = 0; m.grew = 600; s.raccoons[0].holding = "soap"; park(s, 0, F.x + 4, F.z); grab(s); park(s, 0, -37, 20); away(s); run(s, s.t.foam_rise_time + 0.1); return m; };
const officer = (s: GameState, k: number, x: number, z: number, at = { x: F.x, z: F.z }) => Object.assign(s.w.guards[k], { x, z, facing: Math.atan2(at.x - x, at.z - z), look: 0, mode: "pause", timer: 1e6, sus: [0, 0], grace: [0, 0], ignore: [0, 0], path: [] });

{ // ---- the soap on the cart ----
  const s = fresh(), r = s.raccoons[0]; check("every cart there is carries soap", s.w.crew.every((c) => c.soap) && CREW.filter((c) => c.cart).map((c) => c.name).join() === "Mo");
  park(s, 0, mo(s).x + 0.85, mo(s).z); check("no taking it while Mo has the cart", grabLabel(s.w, r, s.t) !== "Take soap"); park(s, 0, -37, 20);
  check("Mo leaves the cart to mop", mopping(s)); const c = mo(s).cart!;
  const all = [0, 1, 2, 3, 4].every((k) => { park(s, 0, c.x + (k ? Math.sin(k * 1.57) * 0.6 : 0), c.z + (k ? Math.cos(k * 1.57) * 0.6 : 0)); return grabLabel(s.w, r, s.t) === "Take soap"; }); check("the button says so, all round the cart", all);
  r.holding = "corndog"; check("...with free paws only", grabLabel(s.w, r, s.t) !== "Take soap"); r.holding = null;
  grab(s); check("Grab takes it", r.holding === "soap" && !mo(s).soap && s.w.ev.soaps === 1); check("...and Mo has something to say, and that's all", mo(s).say.text === CREW[MO].lines.soap && s.w.guards.every((g) => g.mode === "pause"));
  park(s, 1, c.x, c.z); check("one bar a cart: none for the other raccoon", grabLabel(s.w, s.raccoons[1], s.t) !== "Take soap"); park(s, 1, -36, 20);
  park(s, 0, -37, 20); check("Mo mops on, and fetches the cart", until(s, () => !messOf(s.w, "ketchup") && !mo(s).cart, 90)); run(s, 1); check("no second bar while the first is about", !mo(s).soap);
  drop(s); run(s, 0.5); check("put down, it lies there", s.w.items.some((i) => i.kind === "soap") && !mo(s).soap); run(s, s.t.soap_time + 1); check("...for soap_time, and then the cart has a new one", !s.w.items.some((i) => i.kind === "soap") && mo(s).soap);
}
{ // ---- it can't be lost for good ----
  const lose: [string, (s: GameState) => void][] = [["dropped in the alley", (s) => { park(s, 0, -37, 21); drop(s); }], ["dropped off a roof", (s) => { park(s, 0, -9, 13, 3); drop(s); }], ["thrown at a wall", (s) => { park(s, 0, 28, -3); s.raccoons[0].facing = Math.PI / 2; step(s, [{ type: "throw", who: 0 }]); }], ["in the sack with its raccoon", (s) => { park(s, 0, 0, 18); officer(s, 0, 0.5, 18); Object.assign(s.w.guards[0], { mode: "chase", target: 0 }); run(s, 1); }]];
  for (const [how, f] of lose) { const s = fresh(); mo(s).soap = false; s.raccoons[0].holding = "soap"; f(s); run(s, 1); const gone = s.raccoons[0].holding !== "soap"; away(s); check(`${how}: back on the cart in time`, gone && until(s, () => mo(s).soap, s.t.soap_time + 20)); }
  const s = fresh(); mopping(s); const c = mo(s).cart!; park(s, 0, c.x, c.z); s.w.items.push({ id: 9000, kind: "keys", x: c.x, y: 0, z: c.z, vx: 0, vy: 0, vz: 0, flying: false, age: 30 }); grab(s); check("a story item by the cart comes first", s.raccoons[0].pockets.join() === "keys");
}
{ // ---- soap in the water ----
  const s = fresh(), r = s.raccoons[0]; r.holding = "soap"; park(s, 0, F.x + 4, F.z); check("no overflow, no foam", grabLabel(s.w, r, s.t) !== "Drop soap"); grab(s); run(s, 0.3); check("...it's just dropped", s.w.items.some((i) => i.kind === "soap") && !water(s));
  startMess(s.w, "overflow", s.t); check("soap waiting by the fountain foams when the water gets to it", until(s, () => water(s)?.foam !== undefined, 12) && !s.w.items.some((i) => i.kind === "soap") && s.w.ev.foams === 1);
  const s2 = fresh(), r2 = s2.raccoons[0]; startMess(s2.w, "overflow", s2.t); water(s2)!.grew = 600; r2.holding = "soap"; park(s2, 0, F.x, F.z + 8.5); check("standing on dry ground it isn't in the water", grabLabel(s2.w, r2, s2.t) !== "Drop soap"); park(s2, 0, F.x, F.z + 5); check("in the water the button says Drop soap", grabLabel(s2.w, r2, s2.t) === "Drop soap");
  const heard = s2.w.ev.heard; drop(s2); check("...and it foams, bringing no second officer", water(s2)!.foam !== undefined && r2.holding === null && s2.w.ev.heard === heard); check("for no coins", s2.w.coins === 0);
  r2.holding = "soap"; check("foam doesn't foam twice", grabLabel(s2.w, r2, s2.t) !== "Drop soap");
  const s3 = fresh(), r3 = s3.raccoons[0]; startMess(s3.w, "overflow", s3.t); water(s3)!.grew = 600; r3.holding = "soap"; park(s3, 0, F.x + 9, F.z); r3.facing = -Math.PI / 2; step(s3, [{ type: "throw", who: 0 }]); check("thrown in works too", until(s3, () => water(s3)!.foam !== undefined, 4));
}
{ // ---- hiding ----
  const s = fresh(), m = suds(s), r = s.raccoons[0], b = BUSHES[0]; check("the foam reaches as far as the water", Math.abs(foamReach(m, s.t) - messReach(m, s.t)) < 1e-9 && foamReach(m, s.t) > 6.9, foamReach(m, s.t).toFixed(1));
  const same = (d: number, y: number, holding: GameState["raccoons"][0]["holding"]) => { r.holding = holding; const at = (x: number, z: number, foam: boolean) => { park(s, 0, x, z, y); return [foam ? inFoam(s.w, r, s.t) : inBush(r), hiddenFrom(s.w, r, x + d, z, s.t)].join(); }; return at(F.x, F.z + 5, true) === at(b.x, b.z, false); };
  let off = 0; for (const d of [0.5, 2.4, 2.6, 6, 12]) for (const y of [0, 0.1, 0.3, 1.2]) for (const h of [null, "corndog", "coat", "soap"] as const) if (!same(d, y, h)) off++; check("it hides a raccoon exactly when a bush would: distance, height, coat", off === 0, off); r.holding = null;
  park(s, 0, F.x, F.z + 5); officer(s, 0, F.x, F.z + 9); check("an officer 4 m off sees nothing", !guardSees(s.w, s.w.guards[0], r, s.t)); officer(s, 0, F.x, F.z + 7.2); check("...at 2.2 m, a raccoon", guardSees(s.w, s.w.guards[0], r, s.t));
  officer(s, 0, F.x, F.z + 9); m.foam = undefined; check("(without the foam, in plain sight)", guardSees(s.w, s.w.guards[0], r, s.t)); m.foam = 600;
  const cam = CAMERAS[0]; check("cameras too", hiddenFrom(s.w, r, cam.x, cam.z, s.t)); park(s, 0, F.x, F.z + 7.5); check("outside it, nothing's hidden", !hiddenFrom(s.w, r, cam.x, cam.z, s.t));
  park(s, 0, F.x + 5, F.z); park(s, 1, F.x + 5.3, F.z); step(s, [{ type: "stack", who: 1 }]); officer(s, 0, F.x + 9, F.z); check("a stack sticks out of it, as out of a bush", !!s.w.stack && guardSees(s.w, s.w.guards[0], s.raccoons[s.w.stack!.top], s.t));
}
{ // ---- shaking off a chase ----
  const s = fresh(); suds(s); const g = s.w.guards[0]; park(s, 0, F.x - 5, F.z); officer(s, 0, F.x - 9.5, F.z); Object.assign(g, { mode: "chase", target: 0, tx: F.x - 9.4, tz: F.z, lost: 0 }); check("lost in the foam, the chase is given up", until(s, () => g.mode === "search", 12) && !s.raccoons[0].caught);
}
{ // ---- slipping goes on as before ----
  const s = fresh(), m = suds(s), g = s.w.guards[0]; officer(s, 0, F.x, F.z + 9); Object.assign(g, { mode: "investigate", tx: F.x, tz: F.z + 4, timer: 0 }); check("officers still slip in it, once", until(s, () => g.mode === "slip", 6) && m.slipped!.join() === "o0");
  park(s, 0, F.x, F.z + 5); step(s, [{ type: "move", who: 0, dx: 1, dz: 0 }]); let v = 0; for (let i = 0; i < 40; i++) { step(s, [{ type: "move", who: 0, dx: 1, dz: 0 }]); v = Math.max(v, Math.hypot(s.raccoons[0].vx, s.raccoons[0].vz)); } const dry = fresh(); park(dry, 0, -37, 24); let u = 0; for (let i = 0; i < 41; i++) { step(dry, [{ type: "move", who: 0, dx: 1, dz: 0 }]); u = Math.max(u, Math.hypot(dry.raccoons[0].vx, dry.raccoons[0].vz)); } check("raccoons neither slip nor slow", Math.abs(u - v) < 1e-6 && s.raccoons[0].stun === 0);
}
{ // ---- it goes with the water ----
  const s = fresh(); startMess(s.w, "overflow", s.t); const m = water(s)!; m.grew = 600; m.known = true; s.raccoons[0].holding = "soap"; park(s, 0, F.x + 4, F.z); grab(s); until(s, () => m.work > 0, 90); const widest = foamReach(m, s.t); until(s, () => m.work > 60 * tps, 90); check("it shrinks as Gus works", foamReach(m, s.t) < widest - 1);
  park(s, 0, F.x + 3.6, F.z); until(s, () => !water(s), 90); const r = s.raccoons[0]; officer(s, 0, F.x + 7.5, F.z); check("and it's gone with the last of the water: nobody left hidden", !water(s) && !inFoam(s.w, r, s.t) && guardSees(s.w, s.w.guards[0], r, s.t));
  const s2 = fresh(), m2 = suds(s2); check("left alone it ends when the overflow does", until(s2, () => !water(s2), s2.t.mess_max_time) && m2.age <= s2.t.mess_max_time * tps);
  run(s2, s2.t.mess_rest_time + 0.1); startMess(s2.w, "overflow", s2.t); check("the next overflow starts without any", water(s2)!.foam === undefined);
}
{ // ---- Foam party ----
  const s = fresh(), m = suds(s), r = s.raccoons[0]; park(s, 0, F.x, F.z + 5); run(s, 3); check("hiding with nobody about isn't it", s.w.pranks.foam < 0);
  officer(s, 0, F.x, F.z + 12); run(s, 2); check("...nor with an officer 7 m off", s.w.pranks.foam < 0); officer(s, 0, F.x, F.z + 9.5, { x: F.x, z: F.z + 20 }); run(s, s.t.foam_dare_time - 0.2); check("...nor for less than a second", s.w.pranks.foam < 0);
  run(s, 0.4); check("a second under an officer's nose is", s.w.pranks.foam >= 0 && s.w.coins === s.t.foam_job_coins && s.w.payBy === 0); m.dare = [0, 0]; run(s, 5); check("...and pays once", s.w.coins === s.t.foam_job_coins);
  const s2 = fresh(); suds(s2); park(s2, 1, F.x, F.z + 5); water(s2)!.slipped!.push("o1"); officer(s2, 0, F.x, F.z + 9.5, { x: F.x, z: F.z + 20 }); officer(s2, 1, F.x + 2, F.z + 5, { x: F.x + 20, z: F.z }); run(s2, 3); check("not with another officer right on top of you", s2.w.pranks.foam < 0); officer(s2, 1, 30, 20); run(s2, 1.2); check("the second raccoon can do it", s2.w.pranks.foam >= 0 && s2.w.payBy === 1);
  const s3 = fresh(); suds(s3); park(s3, 0, F.x, F.z + 5); officer(s3, 0, F.x, F.z + 9); s3.w.guards[0].mode = "slip"; s3.w.guards[0].timer = 1e6; run(s3, 3); check("an officer flat on their back doesn't count", s3.w.pranks.foam < 0); r.holding = null;
  check("a side job like the others", PRANK_IDS.length >= 33 && PRANK_IDS.includes("foam"));
}
{ // ---- by hand, alone, from the start; and with two ----
  for (const bot of ["probe", "probeteam"]) { let n = 0; const secs: number[] = [], odd: string[] = []; for (const seed of [2, 3, 4]) { const { round: q } = playRound({ bot, seed, minutes: 10, job: "foam" }); if (q.done.foam !== undefined) { n++; secs.push(Math.round(q.done.foam / 60)); } odd.push(...q.anomalies.map((a) => a.kind)); } check(`${bot === "probe" ? "alone" : "two players"}: ketchup, soap, duck, foam, officer`, n === 3 && !odd.length, `${secs.join(", ")} s ${odd}`); }
}
{ // ---- where Mo leaves the cart ----
  let n = 0, bad = 0; for (let k = 0; k < 8; k++) for (const from of CREW[MO].route) { const s = fresh(); Object.assign(mo(s), { x: from.x, z: from.z }); startMess(s.w, "ketchup", s.t, { dir: (k * Math.PI) / 8 + 0.1, len: 6 }); messOf(s.w, "ketchup")!.known = true; if (!until(s, () => !!mo(s).cart, 60)) { bad++; continue; } const c = mo(s).cart!; park(s, 0, c.x, c.z); n++; if (grabLabel(s.w, s.raccoons[0], s.t) !== "Take soap" || !insidePark(c.x, c.z) || slickAt(s.w, c.x, c.z, s.t)) bad++; } check("wherever that is, Grab there means the soap", bad === 0, `${n} times, ${bad} bad`);
  const s = fresh(); s.w.crew[MO].job = 999; startMess(s.w, "litter", s.t); check("(Pat sweeps with a broom: no cart to look for)", !CREW[PAT].cart);
}
{ // ---- the same every time; in the hash; on the other phone ----
  const go = () => { const s = createState(9); step(s, [{ type: "start" }]); const log: string[] = []; for (let i = 0; i < 100 * tps; i++) { if (i === 60) { startMess(s.w, "overflow", s.t); s.raccoons[0].holding = "soap"; } if (i === 400) { park(s, 0, F.x + 5, F.z); grab(s); } step(s, i % 500 === 0 ? [{ type: "chitter", who: 0 }] : []); if (i % 60 === 0) log.push(hashState(s)); } return [log.join(), s.w.ev.foams] as const; };
  const a = go(), b = go(); check("two runs with foam are identical", a[0] === b[0] && a[1] === 1);
  const s = fresh(), h = [hashState(s)]; startMess(s.w, "overflow", s.t); h.push(hashState(s)); water(s)!.foam = 0; h.push(hashState(s)); water(s)!.dare = [3, 0]; h.push(hashState(s)); mo(s).soap = false; h.push(hashState(s)); check("the state hash covers foam, daring and soap", new Set(h).size === h.length);
  const host = fresh(), guest = createState(2, { crowd_size: 0 }); guest.remoteWorld = true; mopping(host); const sender = createSender(), receiver = createReceiver(); let bad = 0, moved = 0, hid = 0;
  for (let k = 0; k < 500; k++) {
    if (k === 20) { const c = mo(host).cart!; park(host, 1, c.x, c.z); grab(host, 1); } if (k === 40) { startMess(host.w, "overflow", host.t); park(host, 1, F.x + 5, F.z); } if (k === 260) grab(host, 1);
    for (let i = 0; i < 3; i++) step(host); receiver.take(JSON.parse(JSON.stringify(sender.next(host)))); const st = receiver.state(guest.w)!; guest.phase = st.phase; guest.tick = host.tick; guest.raccoons = st.r as GameState["raccoons"]; guest.w = st.w;
    const p = water(host), q = water(guest), r = host.raccoons[1], r2 = guest.raccoons[1]; if (inFoam(host.w, r, host.t)) hid++;
    if (JSON.stringify(p) !== JSON.stringify(q) || mo(host).soap !== mo(guest).soap || r.holding !== r2.holding || inFoam(host.w, r, host.t) !== inFoam(guest.w, r2, guest.t) || host.w.pranks.foam !== guest.w.pranks.foam) bad++;
    const before = JSON.stringify([guest.w.messes, mo(guest).soap, guest.w.pranks]); step(guest); step(guest); if (JSON.stringify([guest.w.messes, mo(guest).soap, guest.w.pranks]) !== before) moved++;
  }
  check("the other phone has the same soap, foam and hiding in every message", bad === 0 && hid > 100, `${bad} wrong, hidden in ${hid}`); check("...and leaves them to the host in between", moved === 0, moved);
}
for (const bot of ["speedrunner", "careful"]) { // ---- the whole story round a fountain full of foam ----
  const { round } = playRound({ bot, seed: 7, minutes: 12, onTick: (s) => { startMess(s.w, "overflow", s.t); const m = messOf(s.w, "overflow"); if (m) m.foam ??= 0; if (m && !m.dare) m.dare = [0, 0]; } });
  check(`${bot}: the story finishes with the fountain foaming all the while`, round.finished && round.anomalies.length === 0, `ride at ${((round.done.ride ?? 0) / 60).toFixed(0)} s ${JSON.stringify(round.anomalies)}`);
}
void clearWalk;
if (failed) { console.log(`${failed} FAILED`); process.exit(1); }
console.log("ALL PASSED");
