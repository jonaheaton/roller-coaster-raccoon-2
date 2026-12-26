// The living park, step 1: tipping the food-court bins, litter, and Pat the janitor (sim/messes.ts, sim/crew.ts).
// Run: npx tsx tests/messes.test.ts
import { type Command, type GameState, createState, hashState, step } from "../src/sim/state";
import { BINS, BUSHES, FOOD_COURT, STOCK, grabLabel, inFoodCourt } from "../src/sim/attractions";
import { BIN, BIN_SPOTS, boxes } from "../src/sim/level";
import { overlapsXZ, walkerClear } from "../src/sim/geom";
import { WAYPOINTS, clearWalk, dropFood } from "../src/sim/world";
import { type Mess, MESSES, binsUp, canTip, litterPieces, litterSpots, messAmount, messOf, messReach, startMess, wadeShare } from "../src/sim/messes";
import { defaultTunables } from "../src/sim/tunables";
import { mischiefLabel } from "../src/sim/mischief";
import { CREW } from "../src/sim/crew";
import { FEST } from "../src/sim/festival";
import { createReceiver, createSender } from "../src/net/pack";
import { playRound } from "../lab/round";

let failed = 0;
const check = (name: string, ok: boolean, info: unknown = "") => { console.log(`${ok ? "PASS" : "FAIL"} ${name} ${info}`); if (!ok) failed++; };
const tps = 60, LIT = MESSES.litter!, PILE_FRONT = { x: -15, z: 11.7 }, SPOTS = [0, 1, 2, 3, 4].map((k) => LIT.spot({ work: k * 361 } as Mess, defaultTunables));
const fresh = (o: Parameters<typeof createState>[1] = {}, seed = 1) => { const s = createState(seed, { crowd_size: 0, ...o }); step(s, [{ type: "start" }]); park(s, 0, -37, 20); park(s, 1, -36, 20); return s; };
const park = (s: GameState, who: 0 | 1, x: number, z: number, y = 0) => Object.assign(s.raccoons[who], { x, z, y, vx: 0, vz: 0, vy: 0, dx: 0, dz: 0, grounded: true, climb: null, ride: null, sewer: null, stun: 0, caught: false });
const run = (s: GameState, secs: number, each?: () => void) => { for (let i = 0; i < secs * tps; i++) { step(s); each?.(); } };
const until = (s: GameState, ok: () => boolean, secs: number) => { for (let i = 0; i < secs * tps; i++) { if (ok()) return true; step(s); } return ok(); };
const away = (s: GameState) => s.w.guards.forEach((g, i) => Object.assign(g, { x: 30 + i, z: 20, mode: "pause", timer: 1e6 })); // officers out of it
const tip = (s: GameState, who: 0 | 1 = 0) => { park(s, who, PILE_FRONT.x, PILE_FRONT.z); step(s, [{ type: "mischief", who }]); park(s, who, -37, 20); return messOf(s.w, "litter"); };
const pat = (s: GameState) => s.w.crew[0];
const put = (s: GameState, x: number, z: number) => Object.assign(pat(s), { x, z, path: [], navTick: 0, esc: 0 });

{ // ---- the corner itself ----
  const bins = boxes.filter((b) => b.kind === "bin");
  const hits = bins.flatMap((b) => boxes.filter((o) => o.kind !== "bin" && o.y0 < 1 && o.y1 > 0 && overlapsXZ(b.x, b.z, b.w / 2, o)).map((o) => o.id));
  check("three solid bins, inside nothing else", bins.length === 3 && hits.length === 0, hits);
  check("nobody can walk through them", bins.every((b) => !walkerClear(b.x, b.z, 0.3)));
  const from = WAYPOINTS.filter((p) => !p.staff && Math.hypot(p.x - BINS.x, p.z - BINS.z) < 25 && clearWalk(p.x, p.z, BINS.x, BINS.z));
  check("people can walk to the pile straight from the paths", from.length > 0 && walkerClear(BINS.x, BINS.z, 0.3), from.length);
  check("the pile and the bins are in the part that gets roped off", inFoodCourt(BINS.x, BINS.z) && BIN_SPOTS.every((b) => inFoodCourt(b.x, b.z)));
  const s = fresh(); park(s, 0, -14.95, 12); // pushing north into the bins
  for (let i = 0; i < 8; i++) step(s, [{ type: "move", who: 0, dx: 0, dz: -1 }]);
  check("a raccoon bumps into them", s.raccoons[0].z > 10.9 + BIN.w / 2 && s.raccoons[0].y === 0, s.raccoons[0].z.toFixed(2));
  for (let i = 0; i < 90; i++) step(s, [{ type: "move", who: 0, dx: 0, dz: s.raccoons[0].y > 0.7 ? 0 : -1 }]);
  check("...and can climb onto one", Math.abs(s.raccoons[0].y - BIN.h) < 0.01, s.raccoons[0].y);
  step(s, [{ type: "mischief", who: 0 }]); run(s, 0.5);
  check("tipping them from on top takes it down with them", !!messOf(s.w, "litter") && Math.abs(s.raccoons[0].y - BIN.fallen) < 0.01, s.raccoons[0].y);
  const s2 = fresh(); park(s2, 0, STOCK.x, STOCK.z);
  check("the stock crate still offers its snacks", grabLabel(s2.w, s2.raccoons[0], s2.t) === "Take snack");
}
{ // ---- tipping ----
  const s = fresh(), r = s.raccoons[0]; away(s);
  Object.assign(s.w.guards[0], { x: BINS.x - 8, z: BINS.z, mode: "patrol", timer: 0 });
  park(s, 0, PILE_FRONT.x, PILE_FRONT.z);
  check("beside the bins, Mischief says Tip bins", mischiefLabel(s.w, r, s.t) === "Tip bins" && grabLabel(s.w, r, s.t) === null, mischiefLabel(s.w, r, s.t));
  const twin = fresh(); away(twin); Object.assign(twin.w.guards[0], { x: BINS.x - 8, z: BINS.z, mode: "patrol", timer: 0 }); park(twin, 0, PILE_FRONT.x, PILE_FRONT.z); step(twin);
  step(s, [{ type: "mischief", who: 0 }]);
  const m = messOf(s.w, "litter")!;
  check("CRASH: all three go over and there's litter", !!m && binsUp(s.w, s.t) === 0 && s.w.ev.tips === 1 && litterPieces(m, s.t) > 5 && litterPieces(m, s.t) < s.t.litter_max_pieces, m && litterPieces(m, s.t));
  check("...with no coins and no random numbers", s.w.coins === 0 && s.w.rng === twin.w.rng);
  check("an officer in earshot comes to look", s.w.guards[0].mode === "investigate" && s.w.guards[1].mode === "pause");
  check("no second tug while they're down", mischiefLabel(s.w, r, s.t) !== "Tip bins" && !canTip(s.w, r, s.t));
  park(s, 0, -37, 20); s.w.crew.length = 0; // nobody to clean it up
  const heard = s.w.ev.heard; let max = 0, last = 0, shrank = false;
  run(s, s.t.litter_grow_time + 5, () => { const n = litterPieces(m, s.t); if (n < last) shrank = true; last = n; max = Math.max(max, n); });
  check("left alone it spreads, up to a limit", !shrank && max === s.t.litter_max_pieces && Math.abs(messReach(m, s.t) - s.t.litter_radius) < 0.01, max);
  run(s, 60); check("...and no more officers are called", s.w.ev.heard === heard);
}
{ // the crash carries further than a chitter
  const comes = (d: number) => { const s = fresh(), g = s.w.guards[0]; away(s); g.x = BINS.x + d; g.z = BINS.z; s.w.guards[1].x = BINS.x + 60; startMess(s.w, "litter", s.t); return g.mode === "investigate"; };
  const t = fresh().t;
  check("an officer too far off for a chitter hears the crash", t.crash_hear_radius > t.guard_hear_radius && comes(t.guard_hear_radius + 5) && comes(t.crash_hear_radius - 3));
  check("...but not from the other side of the park", !comes(t.crash_hear_radius + 5));
}
{ // ---- what comes first ----
  const s = fresh(), r = s.raccoons[0]; away(s);
  park(s, 0, PILE_FRONT.x, PILE_FRONT.z); r.holding = "corndog"; r.facing = 0;
  check("with a snack in its mouth it can't tip them", mischiefLabel(s.w, r, s.t) !== "Tip bins");
  step(s, [{ type: "grab", who: 0 }]);
  check("...and the snack goes on the pile", !r.holding && !messOf(s.w, "litter") && s.w.items.some((i) => i.kind === "corndog" && Math.hypot(i.x - BINS.x, i.z - BINS.z) < BINS.r));
  step(s, [{ type: "grab", who: 0 }]);
  check("a snack at your feet is picked up first", r.holding === "corndog" && !messOf(s.w, "litter"));
  r.holding = null;
  park(s, 1, PILE_FRONT.x + 0.3, PILE_FRONT.z + 0.1); step(s, [{ type: "stack", who: 1 }]);
  check("two in a stack can't", !!s.w.stack && ([0, 1] as const).every((i) => mischiefLabel(s.w, s.raccoons[i], s.t) !== "Tip bins"));
}
{ // ---- wading ----
  const s = fresh(); away(s); s.w.crew.length = 0; startMess(s.w, "litter", s.t); run(s, s.t.litter_grow_time);
  const speedOf = (x: number, z: number) => { const g = s.w.guards[0]; Object.assign(g, { x, z, mode: "investigate", tx: x, tz: z - 4, path: [], navTick: 0, esc: 0, sus: [0, 0] }); const z0 = g.z; run(s, 0.5); return (z0 - g.z) / 0.5; };
  const inIt = speedOf(-16.6, 14.2), out = speedOf(-20, 14.2);
  check("officers wade through litter at wade_speed_share", Math.abs(inIt / out - s.t.wade_speed_share) < 0.02, `${inIt.toFixed(2)} and ${out.toFixed(2)} m/s`);
  check("...slower than a raccoon walks, even in a chase", s.t.guard_chase_speed * s.t.wade_speed_share < s.t.raccoon_walk_speed);
  const rs = (x: number) => { park(s, 0, x, 15.5); for (let i = 0; i < 40; i++) step(s, [{ type: "move", who: 0, dx: 0, dz: -1 }]); const d = 15.5 - s.raccoons[0].z; park(s, 0, -37, 20); return d; };
  away(s); const a = rs(-16.4), b = rs(-20); check("raccoons aren't slowed", Math.abs(a - b) < 1e-9, `${a.toFixed(3)} ${b.toFixed(3)}`);
  // Walking a beat through it isn't taken for being stuck.
  const g = s.w.guards[0]; Object.assign(g, { x: -15, z: 15.6, mode: "return", wp: 2, stuck: 0, path: [], navTick: 0, timer: 0 }); let most = 0;
  run(s, 5, () => { if (wadeShare(s.w, g.x, g.z, s.t) < 1) most = Math.max(most, g.stuck); });
  check("...and an officer wading isn't taken for a stuck one", most < 5 && g.mode === "return", `${most} ${g.mode} ${g.x.toFixed(1)},${g.z.toFixed(1)}`);
}
{ // ---- rats ----
  const go = (open: boolean, snacks: number, tipped: boolean) => { const s = fresh(); away(s); s.w.att.sewerOpen = open; if (tipped) startMess(s.w, "litter", s.t); for (let k = 0; k < snacks; k++) dropFood(s.w, "corndog", BINS.x + k * 0.3, 0, BINS.z, 0, 0, 0, false); run(s, 1); return s.w.ev.ratPanics; };
  check("tipped bins and one snack bring the rats up (sewer open)", go(true, 1, true) === 1);
  check("...but not the bins alone, nor one or two snacks alone, nor with the sewer locked", go(true, 0, true) === 0 && go(true, 1, false) === 0 && go(true, 2, false) === 0 && go(false, 1, true) === 0);
  check("three snacks still do it by themselves", go(true, 3, false) === 1);
}
{ // ---- Pat cleans up ----
  const s = fresh(); away(s); const c = pat(s);
  check("Pat starts on the route, by the food court", CREW[c.id].name === "Pat" && CREW[0].route.every((p) => walkerClear(p.x, p.z, 0.3)));
  const legs = new Set<number>(); run(s, 75, () => legs.add(c.leg));
  check("...and potters round all of it", legs.size === CREW[0].route.length, [...legs]);
  put(s, -9, 16.4); const m = tip(s)!; run(s, 0.1);
  check("within crew_notice_radius Pat sees it, and stares for a moment", c.job === m.id && c.mode === "look" && m.by === 0 && c.say.text === CREW[0].lines.spot, `${c.mode} ${c.say.text}`);
  check("...walks over and gets to work", until(s, () => c.mode === "work", 25), `${(m.age / tps).toFixed(1)} s after the crash`);
  let up = 0, back = 0, shrinks = 0, last = messAmount(m, s.t), lastUp = 0; const ups: number[] = [], t0 = s.tick, spots = new Set<string>();
  while (messOf(s.w, "litter") && s.tick - t0 < 200 * tps) { step(s); const a = messAmount(m, s.t); if (a > last + 1e-9) up++; if (a < last) shrinks++; last = a; const n = binsUp(s.w, s.t); if (n < lastUp) back++; if (n > lastUp) ups.push(n); lastUp = n; spots.add(`${Math.round(c.x)},${Math.round(c.z)}`); }
  check("it shrinks the whole time Pat works, for litter_fix_time", up <= 1 && shrinks > 4000 && Math.abs((s.tick - t0) / tps - s.t.litter_fix_time) < 1, `${((s.tick - t0) / tps).toFixed(0)} s`);
  check("...sweeping here and there, then standing the bins up one by one", spots.size >= 5 && back === 0 && ups.join() === "1,2,3", `${spots.size} places, ${ups}`);
  check("...then back to the route", c.job === -1 && c.say.text === CREW[0].lines.done && until(s, () => c.mode === "route", 5));
  park(s, 0, PILE_FRONT.x, PILE_FRONT.z);
  check("the bins can't go straight over again...", !canTip(s.w, s.raccoons[0], s.t));
  park(s, 0, -37, 20); run(s, s.t.mess_rest_time); park(s, 0, PILE_FRONT.x, PILE_FRONT.z);
  check("...but they can after mess_rest_time", canTip(s.w, s.raccoons[0], s.t) && s.w.coins === 0);
}
{ // ---- being told ----
  const s = fresh({ crew_walk_speed: 0.0001 }); away(s); put(s, 0, 18); const m = tip(s)!, c = pat(s);
  run(s, s.t.mess_report_time - 1); const early = c.job; run(s, 1.5);
  check("out of sight, Pat hears about it after mess_report_time", early === -1 && c.job === m.id && Math.hypot(0 + 15.3, 18 - 13.2) > s.t.crew_notice_radius);
}
{ // ---- getting there ----
  let n = 0, worst = 0; const bad: string[] = [], R = CREW[0].route, starts: { x: number; z: number }[] = [];
  R.forEach((p, i) => { const q = R[(i + 1) % R.length], d = Math.hypot(q.x - p.x, q.z - p.z); for (let k = 0; k < d; k++) starts.push({ x: p.x + ((q.x - p.x) * k) / d, z: p.z + ((q.z - p.z) * k) / d }); });
  const far = WAYPOINTS.filter((p, i) => !p.staff && i % 6 === 0);
  for (const p of [...starts, ...far]) {
    const s = fresh(); away(s); put(s, p.x, p.z); tip(s); messOf(s.w, "litter")!.known = true; n++;
    if (!until(s, () => pat(s).mode === "work", 100)) bad.push(`${p.x.toFixed(1)},${p.z.toFixed(1)}`); else if (starts.includes(p)) worst = Math.max(worst, messOf(s.w, "litter")!.age / tps);
  }
  check("Pat gets to the bins from every metre of the route, and from all over the park", bad.length === 0, bad.length ? bad.join(" ") : `${n} starts; at most ${worst.toFixed(0)} s from the route`);
}
{ // ---- Pat and raccoons ----
  const s = fresh(), c = pat(s), r = s.raccoons[0]; away(s); put(s, -9, 16.4); tip(s); until(s, () => c.mode === "work", 25);
  const ev = { ...s.w.ev }; c.hush = 0; const lines = new Set<string>();
  for (let i = 0; i < 40 * tps; i++) { park(s, 0, c.x + 0.6, c.z); step(s); lines.add(c.say.text); }
  check("Pat grumbles at a raccoon underfoot, and that's all", lines.size >= 2 && [...lines].some((l) => CREW[0].lines.busy.includes(l)) && !r.caught && s.w.ev.heard === ev.heard && s.w.ev.notices === ev.notices && s.w.guards.every((g) => g.mode === "pause"), [...lines].join(" / "));
  const s2 = fresh(), c2 = pat(s2); away(s2); put(s2, -9, 16.4); c2.hush = 0; c2.timer = 600;
  s2.raccoons[0].holding = "coat"; park(s2, 0, -9, 18); park(s2, 1, -9.3, 18.2); step(s2, [{ type: "stack", who: 1 }]); run(s2, 0.2);
  check("...but the man in the coat is a customer", c2.say.text === CREW[0].lines.coat, c2.say.text);
  const s3 = fresh(), b = BUSHES[2]; away(s3); put(s3, b.x + 3, b.z); pat(s3).hush = 0; pat(s3).timer = 600; park(s3, 0, b.x, b.z); run(s3, 0.5);
  check("...and doesn't see one hiding in a bush", pat(s3).say.text === "");
}
for (const kind of ["icecream", "peel"] as const) { // ---- slipping ----
  const s = fresh(), c = pat(s); away(s); put(s, -9, 16.4); const m = tip(s)!; until(s, () => c.mode === "work", 25); run(s, 2);
  dropFood(s.w, kind, c.x, 0, c.z, 0, 0, 0, false); until(s, () => c.mode === "slip", 1); const w0 = m.work; run(s, 1);
  check(`Pat slips on ${kind === "peel" ? "a banana peel" : "ice cream"} (the work waits), then carries on`, c.mode === "slip" && m.work === w0 && !s.w.items.some((i) => i.kind === kind) && until(s, () => c.mode === "work", 6));
}
{ // ---- fireworks and chitters ----
  const s = fresh(), c = pat(s); away(s); put(s, -9, 16.4); const m = tip(s)!; until(s, () => c.mode === "work", 25);
  park(s, 0, c.x + 4, c.z + 2); step(s, [{ type: "chitter", who: 0 }]); park(s, 0, -37, 20); const w0 = m.work; run(s, 1);
  const want = Math.atan2(4, 2), off = Math.abs(((c.facing - want + 9.42478) % 6.28319) - 3.14159);
  check("a chitter makes Pat look round for it", c.mode === "look" && m.work === w0 && off < 0.4, off.toFixed(2));
  check("...for crew_look_time", until(s, () => c.mode === "work", s.t.crew_look_time + 0.5));
  park(s, 0, FEST.fuse.x, FEST.fuse.z); step(s, [{ type: "grab", who: 0 }]); park(s, 0, -37, 20); const w1 = m.work; run(s, 5);
  check("fireworks: Pat stops and stares up", c.mode === "gaze" && m.work === w1);
  check("...and gets back to it after", until(s, () => c.mode === "work", s.t.fireworks_time));
}
{ // ---- the food court roped off in the middle of the job ----
  const s = fresh(), c = pat(s); away(s); put(s, -9, 16.4); const m = tip(s)!; until(s, () => c.mode === "work", 25); run(s, 10);
  s.w.att.closed = 40 * tps; run(s, 12); const w0 = m.work;
  check("roped off mid-job: Pat comes out and waits at the edge", c.mode === "wait" && !inFoodCourt(c.x, c.z) && Math.hypot(c.x - FOOD_COURT.x, c.z - FOOD_COURT.z) < FOOD_COURT.r + 2 && m.by === 0, `${c.x.toFixed(1)},${c.z.toFixed(1)} "${c.say.text}"`);
  let inside = 0; run(s, 25, () => { if (inFoodCourt(c.x, c.z)) inside++; });
  check("...without setting foot inside, or getting any work done", inside === 0 && m.work === w0);
  check("open again: back in, and finishes", until(s, () => c.mode === "work", 20) && until(s, () => !messOf(s.w, "litter"), 100) && m.age < s.t.mess_max_time * tps, `${(m.age / tps).toFixed(0)} s in all`);
  // Off duty while it's shut, too.
  const s2 = fresh(), c2 = pat(s2); away(s2); put(s2, -9, 16.4); s2.w.att.closed = 60 * tps; run(s2, 10); inside = 0; run(s2, 45, () => { if (inFoodCourt(c2.x, c2.z)) inside++; });
  check("with nothing to do Pat keeps out of there as well", inside === 0); s2.w.att.closed = 1; run(s2, 30); check("...and takes up the route again after", c2.mode === "route" || c2.mode === "pause");
}
{ // ---- no soft lock ----
  const s = fresh(), c = pat(s); away(s); const m = tip(s)!; s.w.att.closed = 1e9; run(s, s.t.mess_max_time - 1); const there = !!messOf(s.w, "litter"), thin = messAmount(m, s.t);
  run(s, 1.2);
  check("a mess nobody can get to clears itself at mess_max_time", there && thin < 0.3 && !messOf(s.w, "litter") && binsUp(s.w, s.t) === 3 && c.job === -1, thin.toFixed(2));
  const s2 = fresh(); away(s2); s2.w.crew.length = 0; tip(s2); run(s2, 60); s2.w.finale = s2.tick; run(s2, 3); check("the finale carries on with litter about", s2.phase === "playing" && s2.w.finale > 0);
}
{ // ---- hands off ----
  const s = fresh({ ground_food_time: 1e6 }), c = pat(s); away(s); put(s, -9, 16.4); tip(s);
  const lay = ["hat", "keys", "keycard", "tag", "corndog", "popcorn"] as const; lay.forEach((k, i) => dropFood(s.w, k, SPOTS[i % 5].x, 0, SPOTS[i % 5].z + (i > 4 ? 0.3 : 0), 0, 0, 0, false));
  s.w.owner.mode = "sulk"; s.w.owner.hat = false;
  const mine = () => s.w.items.filter((i) => (lay as readonly string[]).includes(i.kind)).map((i) => `${i.id}${i.kind}${i.x.toFixed(2)}`).join(), ids = mine(); until(s, () => c.mode === "work", 25); until(s, () => !messOf(s.w, "litter"), 100);
  check("Pat sweeps round your things and never touches them", !messOf(s.w, "litter") && mine() === ids && ids.split(",").length === lay.length);
}
{ // ---- the rest of the round doesn't notice Pat ----
  const play = (crew: boolean) => { const s = createState(4); if (!crew) s.w.crew.length = 0; step(s, [{ type: "start" }]); park(s, 0, -9, 18.5); for (let i = 0; i < 180 * tps; i++) step(s, i % 400 === 200 ? [{ type: "chitter", who: 0 }] : []); return s; };
  const a = play(true), b = play(false); b.w.crew = a.w.crew;
  check("three busy minutes go exactly the same with and without the crew", hashState(a) === hashState(b));
}
{ // ---- two runs, one result ----
  const script = (s: GameState) => { const log: string[] = []; for (let i = 0; i < 200 * tps; i++) { const c: Command[] = []; if (i === 300) park(s, 0, PILE_FRONT.x, PILE_FRONT.z); if (i === 301) c.push({ type: "mischief", who: 0 }); if (i > 340 && i < 420) c.push({ type: "move", who: 0, dx: -1, dz: 0.5 }); if (i % 700 === 0) c.push({ type: "chitter", who: 0 }); if (i === 2400) dropFood(s.w, "icecream", -15.6, 0, 14.4, 0, 0, 0, false); step(s, c); if (i % 60 === 0) log.push(hashState(s)); } return log.join(); };
  const go = () => { const s = createState(9); step(s, [{ type: "start" }]); return script(s); };
  check("two runs with litter and Pat are identical", go() === go());
  const s = fresh(), h = hashState(s); pat(s).x += 0.5; const h2 = hashState(s); pat(s).x -= 0.5; startMess(s.w, "litter", s.t);
  check("the state hash covers the crew and the messes", h !== h2 && h !== hashState(s));
}
{ // ---- the other phone ----
  const s = fresh(), c = pat(s), guest = createState(2, { crowd_size: 0 }); guest.remoteWorld = true; away(s); put(s, -9, 16.4); tip(s);
  const sender = createSender(), receiver = createReceiver(); let bad = 0, moved = 0, n = 0, bytes = 0, worked = 0;
  const near = (a: number, b: number) => Math.abs(a - b) < 0.0011;
  until(s, () => c.mode === "work", 25); until(s, () => messAmount(messOf(s.w, "litter")!, s.t) < 0.4, 60);
  for (let k = 0; k < 600; k++) {
    for (let i = 0; i < 3; i++) step(s);
    const msg = JSON.stringify(sender.next(s)); if (k) bytes += msg.length; receiver.take(JSON.parse(msg));
    const st = receiver.state(guest.w)!; guest.phase = st.phase; guest.tick = s.tick; guest.raccoons = st.r as GameState["raccoons"]; guest.w = st.w; n++;
    const hm = messOf(s.w, "litter")!, gm = messOf(guest.w, "litter"), gc = pat(guest);
    if (!gm || JSON.stringify(gm) !== JSON.stringify(hm) || !near(gc.x, c.x) || !near(gc.z, c.z) || gc.mode !== c.mode || gc.say.text !== c.say.text) { bad++; continue; }
    if (JSON.stringify(litterSpots(gm, guest.t)) !== JSON.stringify(litterSpots(hm, s.t)) || litterPieces(gm, guest.t) !== litterPieces(hm, s.t) || binsUp(guest.w, guest.t) !== binsUp(s.w, s.t)) bad++;
    const before = [gc.x, gc.z, gc.timer, gm.work, gm.age].join(), tips = guest.w.ev.tips; step(guest); step(guest);
    if ([pat(guest).x, pat(guest).z, pat(guest).timer, messOf(guest.w, "litter")!.work, messOf(guest.w, "litter")!.age].join() !== before || guest.w.ev.tips !== tips) moved++;
    worked = gm.work;
  }
  check("half-way through the job, the other phone has the same Pat, litter and bins in every message", bad === 0 && worked > 0, `(${n} messages)`);
  check("...and leaves them to the host in between", moved === 0);
  check("...where a wading officer is slowed too", Math.abs(wadeShare(guest.w, LIT.source.x, LIT.source.z, guest.t) - guest.t.wade_speed_share) < 1e-9);
}
{ // ---- the whole story, with litter about from start to finish ----
  for (const bot of ["speedrunner", "careful"]) {
    let messy = 0, n = 0; const { round } = playRound({ bot, seed: 7, minutes: 12, onTick: (s) => { startMess(s.w, "litter", s.t); n++; if (messOf(s.w, "litter")) messy++; } });
    check(`${bot}: the story finishes with litter active`, round.finished && round.anomalies.length === 0 && messy / n > 0.6, `ride at ${((round.done.ride ?? 0) / 60).toFixed(0)} s, litter about ${Math.round((messy / n) * 100)}% of the time ${JSON.stringify(round.anomalies)}`);
  }
}

if (failed) { console.log(`${failed} FAILED`); process.exit(1); }
console.log("ALL PASSED");
