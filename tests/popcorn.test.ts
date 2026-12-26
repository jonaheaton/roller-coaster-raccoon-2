// The living park, step 5: the popcorn cart, Popcorn avalanche, and officers wading through what comes out of it
// (sim/messes.ts, sim/state.ts). Run: npx tsx tests/popcorn.test.ts
import { type Command, type GameState, createState, hashState, step } from "../src/sim/state";
import { BREAKER, grabLabel } from "../src/sim/attractions";
import { CONDIMENTS, POPCART as C, boxes, insidePark } from "../src/sim/level";
import { overlapsXZ, walkerClear } from "../src/sim/geom";
import { BEATS, EDGES, FOUNTAIN, PRANK_IDS, WAYPOINTS, clearWalk, dropFood } from "../src/sim/world";
import { DIAL, LID, MESSES, MO, PAT, messAmount, messOf, messReach, scatter, sourceOf, startMess, wadeShare } from "../src/sim/messes";
import { CREW } from "../src/sim/crew";
import { createReceiver, createSender } from "../src/net/pack";
import { playRound } from "../lab/round";
import { skipTo } from "../src/sim/schedule";

let failed = 0;
const check = (name: string, ok: boolean, info: unknown = "") => { console.log(`${ok ? "PASS" : "FAIL"} ${name} ${info}`); if (!ok) failed++; };
const tps = 60;
const park = (s: GameState, who: 0 | 1, x: number, z: number, y = 0) => Object.assign(s.raccoons[who], { x, z, y, vx: 0, vz: 0, vy: 0, dx: 0, dz: 0, grounded: true, climb: null, ride: null, sewer: null, stun: 0, caught: false });
const away = (s: GameState) => s.w.guards.forEach((g, i) => Object.assign(g, { x: -20 + i, z: 20, mode: "pause", timer: 1e6, sus: [0, 0] }));
const fresh = (o: Parameters<typeof createState>[1] = {}, seed = 1) => { const s = createState(seed, { crowd_size: 0, guest_count: 0, ...o }); step(s, [{ type: "start" }]); park(s, 0, -37, 20); park(s, 1, -36, 20); away(s); return s; };
const grab = (s: GameState, who: 0 | 1 = 0) => step(s, [{ type: "grab", who }]);
const run = (s: GameState, secs: number, cmds: Command[] = []) => { for (let i = 0; i < secs * tps; i++) step(s, cmds); };
const until = (s: GameState, ok: () => boolean, secs: number) => { for (let i = 0; i < secs * tps; i++) { if (ok()) return true; step(s); } return ok(); };
const corn = (s: GameState) => messOf(s.w, "popcorn");
const atLid = (s: GameState, who: 0 | 1) => park(s, who, LID.x - 0.2, LID.z + 0.95), atDial = (s: GameState, who: 0 | 1) => park(s, who, DIAL.x + 0.4, DIAL.z);
const both = (s: GameState, a: 0 | 1 = 0) => { const b = (1 - a) as 0 | 1; atLid(s, a); grab(s, a); atDial(s, b); grab(s, b); };
const T = createState(1).t;

{ // ---- the cart ----
  const me = boxes.find((b) => b.kind === "popcart")!, hit = boxes.filter((b) => b !== me && b.y0 < 2.5 && b.y1 > 0 && !b.poly && overlapsXZ(b.x, b.z, 1.2, { ...me, round: undefined }));
  check("it stands clear, with room to walk all round it", hit.length === 0 && Array.from({ length: 24 }, (_, i) => walkerClear(C.x + Math.sin(i * 0.262) * 1.6, C.z + Math.cos(i * 0.262) * 1.6, 0.3)).every(Boolean), hit.map((b) => b.id));
  const gap = (x: number, z: number, a: { x: number; z: number }, b: { x: number; z: number }) => { const l = (b.x - a.x) ** 2 + (b.z - a.z) ** 2 || 1, k = Math.max(0, Math.min(1, ((x - a.x) * (b.x - a.x) + (z - a.z) * (b.z - a.z)) / l)); return Math.hypot(a.x + (b.x - a.x) * k - x, a.z + (b.z - a.z) * k - z); };
  const path = Math.min(...EDGES.map(([a, b]) => gap(C.x, C.z, WAYPOINTS[a], WAYPOINTS[b]))), beat = Math.min(...BEATS.flatMap((q) => q.map((n, i) => gap(C.x, C.z, WAYPOINTS[n], WAYPOINTS[q[(i + 1) % q.length]])))); check("off every path and both beats", path > 2 && beat > 2, `${path.toFixed(1)} m, ${beat.toFixed(1)} m`);
  const s = fresh(), r = s.raccoons[0]; park(s, 0, C.x, C.z + 0.9); for (let i = 0; i < 90; i++) step(s, [{ type: "move", who: 0, dx: 0, dz: -1 }]); check("solid; pushing against it doesn't climb it", r.y === 0 && r.z > C.z + 0.8); step(s, [{ type: "jump", who: 0 }]); for (let i = 0; i < 60; i++) step(s, [{ type: "move", who: 0, dx: 0, dz: r.y > 1 ? 0 : -1 }]); check("a jump at it does", Math.abs(r.y - C.h) < 0.01, r.y);
  let bad = 0; const n = { lid: 0, heat: 0 }; for (let i = 0; i < 72; i++) { const a = i * 0.0873, ex = C.w / 2 + 0.42, ez = C.d / 2 + 0.42, k = 1 / Math.max(Math.abs(Math.sin(a)) / ex, Math.abs(Math.cos(a)) / ez); park(s, 0, C.x + Math.sin(a) * k, C.z + Math.cos(a) * k); const l = grabLabel(s.w, r, s.t); if (l === "Hold lid") n.lid++; else if (l === "Heat: MAX") n.heat++; else bad++; } check("right up against it, Grab is one end or the other nearly everywhere", bad < 8 && n.lid > 25 && n.heat > 20, JSON.stringify([n, bad]));
}
{ // ---- (nobody's id is -1, and so is "nobody holding on": the crew ask what Grab would do where nobody stands) ----
  const s = fresh(), ghost = { ...s.raccoons[0], id: -1 } as unknown as Parameters<typeof grabLabel>[1]; Object.assign(ghost, { x: 5, z: 14, holding: null }); check("with nobody at the cart, Grab does nothing special elsewhere", grabLabel(s.w, ghost, s.t) === null);
}
{ // ---- the avalanche ----
  const s = fresh(), p = () => s.w.popper; atLid(s, 0); check("Hold lid", grabLabel(s.w, s.raccoons[0], s.t) === "Hold lid"); grab(s); check("...held; and Let go", p().lid === 0 && grabLabel(s.w, s.raccoons[0], s.t) === "Let go"); run(s, 8); check("one raccoon alone, nothing", !corn(s) && p().t === 0);
  atDial(s, 1); check("Heat: MAX", grabLabel(s.w, s.raccoons[1], s.t) === "Heat: MAX"); grab(s, 1); run(s, s.t.popcorn_hold_time - 0.2); check("both, but not long enough yet", !corn(s) && p().t > 200); const heard = s.w.ev.heard; run(s, 0.4);
  check("popcorn_hold_time, and it blows", !!corn(s) && s.w.ev.avalanches === 1 && p().lid < 0 && p().heat < 0); check("Popcorn avalanche pays", s.w.pranks.popcorn >= 0 && s.w.coins === s.t.popcorn_job_coins); check("popcorn_portions bags' worth to pick up", s.w.items.filter((i) => i.kind === "popcorn").length === s.t.popcorn_portions);
  void heard; park(s, 0, s.w.items[0].x, s.w.items[0].z); s.raccoons[0].holding = null; const it = s.w.items.find((i) => i.kind === "popcorn")!; park(s, 0, it.x, it.z); grab(s); check("...as normal popcorn", s.raccoons[0].holding === "popcorn"); s.raccoons[0].holding = null;
  atLid(s, 0); s.w.items = s.w.items.filter((i) => i.kind !== "popcorn"); check("no more from an empty cart", grabLabel(s.w, s.raccoons[0], s.t) === null); s.w.messes.list = []; s.w.messes.rest.popcorn = 60; check("...till mess_rest_time is up", grabLabel(s.w, s.raccoons[0], s.t) === null); s.w.messes.rest.popcorn = 0; const coins = s.w.coins; both(s, 1); run(s, s.t.popcorn_hold_time + 0.1); check("a second one works, the other way round, for no coins", s.w.ev.avalanches === 2 && s.w.coins === coins);
  const s2 = fresh(); atDial(s2, 0); grab(s2); check("heat first is fine too", s2.w.popper.heat === 0); atLid(s2, 1); grab(s2, 1); run(s2, s2.t.popcorn_hold_time + 0.1); check("...boom", !!corn(s2));
}
{ // ---- holding on, and letting go ----
  const held = (f: (s: GameState) => void, secs = 0.2) => { const s = fresh(); both(s); run(s, 2); f(s); run(s, secs); return s; };
  const s = held((q) => { step(q, [{ type: "move", who: 0, dx: -1, dz: 0 }]); }, 0.4); const x = s.raccoons[0].x; check("a brush of the stick doesn't shake it off", s.w.popper.lid === 0 && Math.abs(x - (LID.x - 0.2)) < 0.02); run(s, 0.5); check("a proper push does", s.w.popper.lid < 0 && s.raccoons[0].x < x - 0.1); run(s, 6); check("...and the count starts again", !corn(s) && s.w.popper.t === 0);
  check("Grab lets go at once", held((q) => grab(q)).w.popper.lid < 0); check("...of the dial too", held((q) => grab(q, 1)).w.popper.heat < 0);
  const cases: [string, (q: GameState) => void][] = [["caught", (q) => { q.raccoons[0].caught = true; }], ["dazed", (q) => { q.raccoons[0].stun = 60; }], ["carried off", (q) => park(q, 0, 0, 18)]]; check("caught, dazed or carried off: let go", cases.every(([, f]) => held(f, 0.1).w.popper.lid < 0));
  const d = held((q) => { q.w.att.lights = false; }, 0.1); check("the park lights go out: the heat dies", d.w.popper.heat < 0 && !corn(d)); atDial(d, 1); grab(d, 1); check("...and won't come on, and says why", d.w.popper.heat < 0 && /breaker/.test(d.w.note.text)); d.w.att.lights = true; grab(d, 1); check("...till they're back", d.w.popper.heat === 1); void BREAKER;
  const st = fresh(); atLid(st, 0); atLid(st, 1); step(st, [{ type: "stack", who: 1 }]); check("not from a stack", !!st.w.stack && grabLabel(st.w, st.raccoons[1], st.t) !== "Hold lid");
  const k = fresh(); atLid(k, 0); k.w.items.push({ id: 900, kind: "keys", x: k.raccoons[0].x, y: 0, z: k.raccoons[0].z, vx: 0, vy: 0, vz: 0, flying: false, age: 30 }); grab(k); check("something loose to pick up comes first", k.raccoons[0].pockets.join() === "keys" && k.w.popper.lid < 0); k.raccoons[0].holding = "corndog"; grab(k); check("with full paws the lid still works", k.w.popper.lid === 0);
}
{ // ---- the bang ----
  const s = fresh(), [barb, dale] = s.w.guards; both(s); Object.assign(barb, { x: C.x - 18, z: C.z + 12, mode: "patrol" }); Object.assign(dale, { x: C.x + 3, z: C.z + 24, mode: "patrol" }); s.w.popper.t = 238; const h = s.w.ev.heard; run(s, 0.1); check("it brings one officer in earshot", !!corn(s) && [barb, dale].filter((g) => g.mode === "investigate").length === 1, `${s.w.ev.heard - h}`); park(s, 0, -37, 20); park(s, 1, -36, 20); const m0 = s.w.guards.map((g) => g.mode).join(); void m0; run(s, 1); check("...and only the once", [barb, dale].filter((g) => g.mode === "investigate").length <= 1);
}
{ // ---- wading ----
  const s = fresh(); s.w.crew.length = 0; startMess(s.w, "popcorn", s.t); const m = corn(s)!; check("half of it lands at once, the rest within popcorn_spread_time", Math.abs(messAmount(m, s.t) - 0.5) < 0.01); away(s); run(s, s.t.popcorn_spread_time + 0.1); check("...out to popcorn_radius", Math.abs(messReach(m, s.t) - 5) < 0.01);
  const walk = (z: number) => { const g = s.w.guards[1]; Object.assign(g, { x: C.x - 3, z, mode: "investigate", tx: C.x + 3, tz: z, path: [], navTick: 0, timer: 0, stuck: 0 }); const x = g.x; run(s, 1); const d = g.x - x; away(s); return d; }; const slow = walk(C.z + 2.5), m2 = s.w.messes.list; s.w.messes.list = []; const quick = walk(C.z + 2.5); s.w.messes.list = m2; check("officers wade at wade_speed_share", Math.abs(slow / quick - s.t.wade_speed_share) < 0.06, (slow / quick).toFixed(2));
  const dash = (clear: boolean) => { if (clear) s.w.messes.list = []; park(s, 0, C.x - 3, C.z + 2.5); run(s, 1, [{ type: "move", who: 0, dx: 1, dz: 0 }]); return s.raccoons[0].x; }; const a = dash(false), b = dash(true); check("raccoons don't", Math.abs(a - b) < 1e-9); check("nobody slips in it", !MESSES.popcorn!.slick);
}
{ // ---- cleaning it up ----
  const s = fresh(); startMess(s.w, "popcorn", s.t); until(s, () => corn(s)!.by >= 0, 60); check("Mo's job first", corn(s)!.by === MO); const parked = until(s, () => !!s.w.crew[MO].cart, 60); check("...cart parked, soap and all", parked && s.w.crew[MO].soap); const m = corn(s)!; run(s, 25); const mid = messAmount(m, s.t); check("it shrinks as Mo works", mid < 0.75, mid.toFixed(2)); check("done, and Mo's off with the cart", until(s, () => !corn(s) && !s.w.crew[MO].cart, 90), `${(m.age / tps).toFixed(0)} s`);
  const s2 = fresh(); s2.w.crew[MO].job = 999; startMess(s2.w, "ketchup", s2.t, { dir: Math.PI / 2, len: 6 }); messOf(s2.w, "ketchup")!.by = MO; s2.w.crew[MO].job = messOf(s2.w, "ketchup")!.id; startMess(s2.w, "popcorn", s2.t); corn(s2)!.known = true; until(s2, () => corn(s2)!.by >= 0, 30); check("Mo busy: Pat's", corn(s2)!.by === PAT);
  const s3 = fresh(); s3.w.crew.length = 0; startMess(s3.w, "popcorn", s3.t); const o = corn(s3)!; check("nobody to do it: gone by mess_max_time", until(s3, () => !corn(s3), s3.t.mess_max_time + 1) && o.age <= s3.t.mess_max_time * tps && (s3.w.messes.rest.popcorn ?? 0) > 0);
  let reach = 0, tried = 0; for (const k of [MO, PAT]) for (const from of CREW[k].route) { const q = fresh(); q.w.crew.forEach((c, i) => { if (i !== k) c.job = 999; }); Object.assign(q.w.crew[k], { x: from.x, z: from.z }); startMess(q.w, "popcorn", q.t); corn(q)!.known = true; q.w.crew.forEach((c, i) => { if (i !== k) Object.assign(c, { mode: "slip", timer: 1e6, job: -1 }); }); tried++; if (until(q, () => q.w.crew[k].mode === "work", 60)) { let ok = true; for (let i = 0; i < 55 * tps && corn(q); i++) { step(q); if (q.w.crew[k].stuck > 3 * tps) ok = false; } if (ok && !corn(q)) reach++; } } check("Mo and Pat get there from every stop, and all round it", reach === tried, `${reach} of ${tried}`);
}
{ // ---- next to the other messes ----
  const s = fresh(), D = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z), F = FOUNTAIN, L = sourceOf({ kind: "litter" } as never); const gaps = [D(C, F) - T.popcorn_radius - T.overflow_radius, D(C, CONDIMENTS) - T.popcorn_radius - T.ketchup_length - 1, D(C, L) - T.popcorn_radius - T.litter_radius]; check("it never touches the water, the ketchup or the litter", gaps.every((g) => g > 1), gaps.map((g) => g.toFixed(0) + " m").join());
  startMess(s.w, "popcorn", s.t); check("twice at once can't be", !startMess(s.w, "popcorn", s.t)); let bad = 0; for (let x = -20; x < 25; x += 0.5) for (let z = -14; z < 20; z += 0.5) if (wadeShare(s.w, x, z, s.t) < 0.59) bad++; check("wading never adds up", bad === 0);
  for (const seed of [3, 4]) { const q = createState(seed, { crowd_size: 0 }); step(q, [{ type: "start" }]); park(q, 0, -37, 20); park(q, 1, -36, 20); q.w.crew.length = 0; const seen = [new Set<number>(), new Set<number>()]; let still = 0; const last = q.w.guards.map((g) => ({ x: g.x, z: g.z, t: 0 })); for (let i = 0; i < 420 * tps; i++) { for (const k of ["litter", "popcorn", "overflow"] as const) startMess(q.w, k, q.t); startMess(q.w, "ketchup", q.t, { dir: Math.PI / 2, len: 6 }); const m = messOf(q.w, "overflow"); if (m) m.foam ??= 0; step(q); q.w.guards.forEach((g, j) => { seen[j].add(g.wp); const l = last[j]; if (D(g, l) > 1 || g.mode === "dunk") Object.assign(l, { x: g.x, z: g.z, t: i }); else still = Math.max(still, i - l.t); }); } check(`officers get round their beats with all four and the foam out (seed ${seed})`, q.w.guards.every((g, j) => seen[j].size >= BEATS[j].length - 1) && still < 25 * tps, `${seen.map((x) => x.size)} stops of ${BEATS.map((g) => g.length)}, longest in one place ${(still / tps).toFixed(0)} s`); }
}
{ // ---- guests ----
  const s = createState(1, { crowd_size: 0, guest_count: 1 }); step(s, [{ type: "start" }]); away(s); const g = s.w.guests[0]; Object.assign(g, { x: C.x - 1, z: C.z + 4, food: null, startled: 0, wait: 1e6 }); both(s); s.w.popper.t = 238; run(s, 0.2); park(s, 0, -37, 20); park(s, 1, -36, 20); check("guests come for the good bits, like any dropped popcorn", until(s, () => g.lure >= 0, 3)); check("...and leave it to the janitors when it's gone", until(s, () => g.lure < 0 && !g.back, 60)); void dropFood;
}
{ // ---- by hand, alone and with two; the count ----
  for (const bot of ["probe", "probeteam"]) { let n = 0; const secs: number[] = [], odd: string[] = []; for (const seed of [1, 2, 6]) { const { round: q } = playRound({ bot, seed, minutes: 8, job: "popcorn" }); if (q.done.popcorn !== undefined) { n++; secs.push(Math.round(q.done.popcorn / 60)); } odd.push(...q.anomalies.map((a) => a.kind)); } check(`${bot === "probe" ? "alone, swapping" : "two players"}`, n === 3 && !odd.length, `${secs.join(", ")} s ${odd}`); }
  check("a side job like the others", PRANK_IDS.length >= 34 && PRANK_IDS.includes("popcorn"));
}
{ // ---- the same every time; in the hash; on the other phone ----
  const go = () => { const s = createState(9); step(s, [{ type: "start" }]); const log: string[] = []; for (let i = 0; i < 90 * tps; i++) { if (i === 60) both(s); step(s, i % 500 === 400 ? [{ type: "chitter", who: 0 }] : []); if (i % 60 === 0) log.push(hashState(s)); } return [log.join(), s.w.ev.avalanches] as const; }; const a = go(), b = go(); check("two runs with an avalanche are identical", a[0] === b[0] && a[1] === 1);
  const s = fresh(), h = [hashState(s)]; for (const f of [() => { s.w.popper.lid = 0; }, () => { s.w.popper.heat = 1; }, () => { s.w.popper.t = 9; }, () => { s.w.popper.pull = [3, 0]; }]) { f(); h.push(hashState(s)); } check("the state hash covers the cart", new Set(h).size === h.length);
  const m = { id: 7, x: C.x, z: C.z }, p = scatter(m, T.popcorn_max_pieces, T.popcorn_radius); check("both phones scatter it the same, clear of everything and inside the park", JSON.stringify(p) === JSON.stringify(scatter({ ...m }, T.popcorn_max_pieces, T.popcorn_radius)) && p.length === T.popcorn_max_pieces && p.every((q) => insidePark(q.x, q.z) && Math.hypot(q.x - C.x, q.z - C.z) <= T.popcorn_radius + 0.01));
  const host = fresh(), guest = createState(2, { crowd_size: 0 }); guest.remoteWorld = true; const sender = createSender(), receiver = createReceiver(); let bad = 0, moved = 0, kept = 0; atLid(host, 0); atDial(host, 1);
  for (let k = 0; k < 300; k++) { if (k === 10) grab(host); if (k === 20) grab(host, 1); for (let i = 0; i < 3; i++) step(host, k > 24 && k < 32 ? [{ type: "move", who: 1, dx: 1, dz: 0 }] : [{ type: "move", who: 1, dx: 0, dz: 0 }]); receiver.take(JSON.parse(JSON.stringify(sender.next(host)))); const st = receiver.state(guest.w)!; guest.phase = st.phase; guest.tick = host.tick; guest.raccoons = st.r as GameState["raccoons"]; guest.w = st.w;
    if (JSON.stringify(host.w.popper) !== JSON.stringify(guest.w.popper) || JSON.stringify(corn(host)) !== JSON.stringify(corn(guest)) || host.w.pranks.popcorn !== guest.w.pranks.popcorn) bad++; const x = guest.raccoons[1].x, before = JSON.stringify([guest.w.popper, guest.w.messes]); step(guest, [{ type: "move", who: 1, dx: k > 24 && k < 32 ? 1 : 0, dz: 0 }]); step(guest); if (JSON.stringify([guest.w.popper, guest.w.messes]) !== before) moved++; if (k > 26 && k < 31 && Math.abs(guest.raccoons[1].x - x) < 0.01) kept++; }
  check("the other phone has the same cart and popcorn in every message", bad === 0 && !!corn(host), bad); check("...leaves them to the host in between", moved === 0, moved); check("...and its own raccoon holds on there too, thumb or no thumb", kept === 4, kept);
}
for (const bot of ["speedrunner", "careful"]) { const { round } = playRound({ bot, seed: 7, minutes: 12, onTick: (s) => { for (const k of ["litter", "popcorn", "overflow"] as const) startMess(s.w, k, s.t); } }); check(`${bot}: the story finishes with popcorn, litter and a flood all the while`, round.finished && round.anomalies.length === 0, `ride at ${((round.done.ride ?? 0) / 60).toFixed(0)} s ${JSON.stringify(round.anomalies)}`); }
{ // ---- found by the review of the whole slice ----
  const s = fresh(), towards = { type: "move", who: 0, dx: 0, dz: -1 } as Command;
  atLid(s, 0); grab(s); run(s, 1, [{ type: "move", who: 0, dx: 0, dz: 1 }]); check("walked off the lid", s.w.popper.lid === -1);
  atLid(s, 0); step(s, [towards, { type: "grab", who: 0 }]); run(s, 0.2, [towards]); step(s, [{ type: "move", who: 0, dx: 0, dz: 0 }]); run(s, 1); check("a second grip holds as well as the first, thumb late off the stick", s.w.popper.lid === 0, s.w.popper.lid);
  // A guest who slips in the wet throws an ice cream; the next one slips on that. Still only the one officer.
  let most = 0, floods = 0; for (const h of [10, 13, 14.5, 16]) { const q = createState(3); step(q, [{ type: "start" }]); skipTo(q, h); park(q, 0, -37, 20); park(q, 1, 4, 10); run(q, 1); let calls = 0, last = q.w.ev.heard; if (!startMess(q.w, "overflow", q.t)) continue; floods++; calls += q.w.ev.heard - last; last = q.w.ev.heard; for (let i = 0; i < 100 * tps && messOf(q.w, "overflow"); i++) { step(q); calls += q.w.ev.heard - last; last = q.w.ev.heard; } most = Math.max(most, calls); }
  check("a flood brings one officer at most, ice creams and all", floods === 4 && most === 1, most);
  // Food by locked manholes: said once for each pile, and never over something else.
  const n = fresh(); startMess(n.w, "litter", n.t); n.w.crew.length = 0; for (let k = 0; k < 3; k++) dropFood(n.w, "corndog", -14.9 + k * 0.3, 0, 12.3, 0, 0, 0, false); park(n, 1, -21, 12); let said = 0, until0 = 0; for (let i = 0; i < 60 * tps; i++) { step(n); if (n.w.note.until !== until0) { until0 = n.w.note.until; if (/under the drains/.test(n.w.note.text)) said++; } }
  check("the locked manholes are mentioned once", said === 1, said);
}
void clearWalk;
if (failed) { console.log(`${failed} FAILED`); process.exit(1); }
console.log("ALL PASSED");
