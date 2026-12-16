// Headless checks for stacking, the trench coat and pranks 2 to 6. Run: npx tsx tests/pranks.test.ts
import { createState, step, hashState, type GameState, type Command } from "../src/sim/state";
import { CLASSIC } from "./classic";
import { CAROUSEL, COAT_HOOK, OPERATOR, TICKET_WINDOW, disguised, guardSees } from "../src/sim/world";
import { supportAt } from "../src/sim/geom";

let fails = 0;
const check = (name: string, ok: boolean, info = "") => { console.log(`${ok ? "PASS" : "FAIL"} ${name} ${info}`); if (!ok) fails++; };

function fresh(seed = 1): GameState {
  const s = createState(seed, CLASSIC);
  step(s, [{ type: "start" }]);
  return s;
}
const run = (s: GameState, ticks: number, cmds: (i: number) => Command[] = () => []) => { for (let i = 0; i < ticks; i++) step(s, cmds(i)); };
const park = (s: GameState, who: 0 | 1, x: number, z: number, y?: number) =>
  Object.assign(s.raccoons[who], { x, y: y ?? supportAt(x, z, 6.5, s.t), z, vx: 0, vy: 0, vz: 0, climb: null, grounded: true }); // (6.5: below the Night Owl's rail)
/** Officer Barb looks the other way for a while (she's still there, just not noticing). */
const blindBarb = (s: GameState) => { for (const g of s.w.guards) { g.grace = [1e6, 1e6]; g.x = -28.5; g.z = -2; } };
/** Walk through a list of points in turn. */
const walkPath = (s: GameState, who: 0 | 1, pts: [number, number][]) => pts.every(([x, z]) => walkTo(s, who, x, z, 1500));
/** Walk raccoon `who` toward (x, z) for up to n ticks; returns true on arrival. */
function walkTo(s: GameState, who: 0 | 1, x: number, z: number, n = 900): boolean {
  for (let i = 0; i < n; i++) {
    const r = s.raccoons[who], dx = x - r.x, dz = z - r.z, d = Math.hypot(dx, dz);
    if (d < 0.25) { step(s, [{ type: "move", who, dx: 0, dz: 0 }]); return true; }
    step(s, [{ type: "move", who, dx: dx / d, dz: dz / d }]);
  }
  return false;
}
/** Barb far off in the north-west corner and not noticing anyone. */
const shelveFar = (s: GameState) => { Object.assign(s.w.guards[1], { x: 30, z: -14, mode: "pause", timer: 1e9, grace: [1e9, 1e9] }); };
const stackUp = (s: GameState, top: 0 | 1) => step(s, [{ type: "stack", who: top }]);

// ---- stacking ----
{
  const s = fresh(); blindBarb(s);
  park(s, 0, 4, 8); park(s, 1, 6, 8);
  stackUp(s, 0);
  check("no stack when the partner is too far", s.w.stack === null);
  park(s, 0, 5, 8);
  stackUp(s, 0);
  check("stack: the one who pressed climbs on top", s.w.stack?.top === 0 && s.w.stack?.bottom === 1);
  check("top sits on the bottom's shoulders", Math.abs(s.raccoons[0].y - (s.raccoons[1].y + s.t.stack_height)) < 1e-9 && s.raccoons[0].x === s.raccoons[1].x);
  const x0 = s.raccoons[1].x;
  run(s, 60, () => [{ type: "move", who: 1, dx: 1, dz: 0, sprint: true }]);
  const moved = s.raccoons[1].x - x0;
  step(s, [{ type: "move", who: 1, dx: 0, dz: 0 }]);
  check("the stack walks at stacked_walk_speed (no sprint)", Math.abs(moved - s.t.stacked_walk_speed) < 0.25, `moved ${moved.toFixed(2)} m in 1 s`);
  check("the top rides along", Math.abs(s.raccoons[0].x - s.raccoons[1].x) < 1e-9);
  const jumpsBefore = s.raccoons[1].jumps;
  run(s, 30, (i) => (i === 0 ? [{ type: "jump", who: 1 }] : []));
  check("the bottom can't jump", s.raccoons[1].jumps === jumpsBefore && s.w.stack !== null);
  step(s, [{ type: "jump", who: 0 }]);
  run(s, 60);
  check("top's Jump hops it off", s.w.stack === null && s.raccoons[0].grounded && Math.hypot(s.raccoons[0].x - s.raccoons[1].x, s.raccoons[0].z - s.raccoons[1].z) > 0.5);
  // Opposite sticks topple it.
  park(s, 0, s.raccoons[1].x + 0.6, s.raccoons[1].z);
  stackUp(s, 1);
  check("stack again", s.w.stack !== null, JSON.stringify(s.raccoons.map((r) => [r.x, r.y, r.z, r.grounded, r.stun])));
  const pre = s.w.ev.topples;
  run(s, Math.round(s.t.stack_wobble_time * 60) + 10, () => [{ type: "move", who: 0, dx: 1, dz: 0 }, { type: "move", who: 1, dx: -1, dz: 0 }]);
  check("opposite sticks topple the stack", s.w.stack === null && s.w.ev.topples === pre + 1);
}

// ---- Make a wish ----
{
  const s = fresh(); blindBarb(s);
  park(s, 0, 1.3, 5.4, 0.6); park(s, 1, 1.4, 4.7, 0.6);
  check("raccoons can stand in the fountain", Math.abs(s.raccoons[0].y - 0.6) < 1e-9);
  step(s, [{ type: "grab", who: 0 }]);
  check("one raccoon alone can't reach the top basin", s.w.pranks.wish < 0 && s.w.coins === 0);
  stackUp(s, 0);
  step(s, [{ type: "grab", who: 1 }]);
  check("the bottom of a stack can't grab", s.w.pranks.wish < 0);
  step(s, [{ type: "grab", who: 0 }]);
  check("Make a wish: the top of a stack grabs the coins", s.w.pranks.wish >= 0 && s.w.coins === s.t.wish_coins);
  step(s, [{ type: "grab", who: 0 }]);
  check("the wish pays once", s.w.coins === s.t.wish_coins);
}
// The real way in: two raccoons walk to the fountain, climb in and stack.
{
  const s = fresh(); blindBarb(s);
  park(s, 0, 4.5, 6); park(s, 1, 4.5, 4);
  const a = walkTo(s, 0, 1.4, 5.5), b = walkTo(s, 1, 1.5, 4.6);
  check("both raccoons climb into the fountain", a && b && s.raccoons[0].y > 0.5 && s.raccoons[1].y > 0.5);
  stackUp(s, 0);
  step(s, [{ type: "grab", who: 0 }]);
  check("...and stacked there, make a wish", s.w.pranks.wish >= 0);
}

// ---- Hat trick ----
{
  const s = fresh(); blindBarb(s);
  const o = s.w.owner;
  run(s, 60);
  check("Mr. Pembrook strolls with his hat on", o.hat && o.mode !== "lured");
  // Lure him: chitter from the carousel roof. He walks to the spot below.
  park(s, 1, -37, 13);
  park(s, 0, CAROUSEL.x - 3.6, CAROUSEL.z, 3.2);
  const ox = o.x, oz = o.z;
  for (let i = 0; i < 4000 && Math.hypot(o.x - s.raccoons[0].x, o.z - s.raccoons[0].z) > s.t.chitter_radius; i++) step(s);
  step(s, [{ type: "chitter", who: 0 }]);
  check("chitter lures him", o.mode === "lured", `from (${ox.toFixed(1)},${oz.toFixed(1)}) mode ${o.mode}`);
  run(s, 60 * 5, () => []);
  check("he stands below the noise", Math.hypot(o.x - s.raccoons[0].x, o.z - s.raccoons[0].z) < 1.2, `owner (${o.x.toFixed(2)},${o.z.toFixed(2)})`);
  // Now walk off the roof edge right above him.
  o.timer = 600;
  const r = s.raccoons[0];
  const dx = o.x - r.x, dz = o.z - r.z, d = Math.hypot(dx, dz) || 1;
  let snatched = false;
  for (let i = 0; i < 120 && !snatched; i++) { step(s, [{ type: "move", who: 0, dx: dx / d, dz: dz / d, sprint: true }]); snatched = r.holding === "hat"; }
  check("dropping onto him from the roof snatches the hat", snatched && !o.hat, `holding ${r.holding} y ${r.y.toFixed(2)}`);
  run(s, 30);
  check("he gasps and calls Barb", s.w.say.owner.text.includes("HAT") && s.w.ev.hats === 1);
  // Onto the turning platform, and drop it there.
  park(s, 0, CAROUSEL.x + 2, CAROUSEL.z, CAROUSEL.y);
  check("the carousel platform is standable", Math.abs(s.raccoons[0].y - CAROUSEL.y) < 1e-9);
  step(s, [{ type: "grab", who: 0, drop: true }]);
  run(s, 10);
  check("Hat trick: the hat rides the carousel", s.w.pranks.hat >= 0 && s.w.coins === s.t.hat_coins);
  const hat = s.w.items.find((it) => it.kind === "hat")!;
  const a0 = Math.atan2(hat.x - CAROUSEL.x, hat.z - CAROUSEL.z);
  park(s, 0, -37, 13);
  run(s, 300);
  const a1 = Math.atan2(hat.x - CAROUSEL.x, hat.z - CAROUSEL.z);
  check("the hat goes round", Math.abs(a1 - a0) > 0.5, `${a0.toFixed(2)} → ${a1.toFixed(2)}`);
  check("Pembrook chases his hat round the carousel", o.mode === "chasehat" && Math.abs(Math.hypot(o.x - CAROUSEL.x, o.z - CAROUSEL.z) - CAROUSEL.ring) < 0.5, `mode ${o.mode}`);
  run(s, 60 * (s.t.owner_hat_chase_time + 2));
  check("...then gives up, bareheaded", o.mode === "sulk" && !o.hat);
}
// He takes it back if he catches up, or picks it up off the ground.
{
  const s = fresh(); blindBarb(s);
  const o = s.w.owner;
  o.hat = false; o.mode = "follow"; o.timer = 1500;
  park(s, 0, o.x + 0.4, o.z); s.raccoons[0].holding = "hat";
  run(s, 30);
  check("he snatches his hat back from a raccoon he reaches", o.hat && s.raccoons[0].holding === null);
  o.hat = false; o.mode = "follow"; o.timer = 1500;
  park(s, 0, o.x + 3, o.z); s.raccoons[0].holding = "hat";
  step(s, [{ type: "grab", who: 0, drop: true }]);
  park(s, 0, -37, 13);
  run(s, 60 * 10);
  check("...or picks it up off the ground", o.hat && !s.w.items.some((it) => it.kind === "hat"));
}

// ---- Lost property, the disguise, A ticket please, and the finale ----
{
  const s = fresh(); blindBarb(s);
  check("the coat hangs by the booth's back door", s.w.items.some((it) => it.kind === "coat"));
  park(s, 0, COAT_HOOK.x, COAT_HOOK.z - 0.45);
  step(s, [{ type: "grab", who: 0 }]);
  check("Lost property: grab the coat", s.raccoons[0].holding === "coat" && s.w.pranks.lost >= 0);
  park(s, 1, COAT_HOOK.x - 1, COAT_HOOK.z - 0.6);
  stackUp(s, 1);
  check("stacking with the coat puts it on", s.w.stack?.coat === true && s.raccoons[0].holding === null && disguised(s.w, 0) && disguised(s.w, 1));
  // Barb stares right at the coat: no suspicion.
  const g = s.w.guards[0];
  g.grace = [0, 0];
  const b = s.raccoons[s.w.stack!.bottom];
  Object.assign(g, { x: b.x - 3, z: b.z, facing: Math.PI / 2, look: 0, mode: "pause", timer: 600 });
  run(s, 120);
  check("Barb ignores the man in the coat", guardSees(s.w, g, b, s.t) && g.sus[0] === 0 && g.sus[1] === 0 && g.mode !== "chase");
  // No money yet: walk to the window, try to buy.
  const toWindow = () => walkPath(s, s.w.stack!.bottom as 0 | 1, [[10.6, 16.8], [10.6, 21.4], [TICKET_WINDOW.x, TICKET_WINDOW.z + 0.4]]);
  g.grace = [1e6, 1e6];
  check("the disguised stack walks round to the ticket window", toWindow());
  step(s, [{ type: "grab", who: s.w.stack!.top as 0 | 1 }]);
  check("no ticket without enough coins", !s.w.ticket && s.w.say.clerk.text.includes("coins"));
  s.w.coins = s.t.ticket_price + 2;
  step(s, [{ type: "grab", who: s.w.stack!.top as 0 | 1 }]);
  check("A ticket, please: the coat buys a ticket", s.w.ticket && s.w.coins === 2 && s.w.pranks.ticket >= 0 && s.w.stack?.coat === true);
  // Off to the coaster.
  const ok = walkPath(s, s.w.stack!.bottom as 0 | 1, [[10.6, 21.4], [10.6, 16.8], [5.5, 13], [3.75, 10.3], [5.8, 5], [3.75, 1.25], [1, -5], [4, -10], [7, -13], [3.5, -15.5], [OPERATOR.x, OPERATOR.z + 1.6]]) || s.w.finale >= 0; // boarding freezes the stack where it stands
  run(s, 2);
  check("the operator lets the man with a ticket on: the ride begins", ok && s.w.finale >= 0 && s.w.pranks.ride >= 0, JSON.stringify([ok, s.w.stack, s.raccoons.map((r) => [r.x.toFixed(1), r.z.toFixed(1)])]));
  run(s, Math.round(s.t.finale_ride_time * 60) + 5);
  check("after the ride the round is done", s.phase === "done");
}
// Misbehaving in the coat.
{
  const s = fresh();
  park(s, 0, 5, 8); park(s, 1, 5.5, 8);
  s.raccoons[0].holding = "coat";
  stackUp(s, 0);
  const g = s.w.guards[0];
  Object.assign(g, { x: 1.5, z: 8, facing: Math.PI / 2, look: 0, mode: "pause", timer: 600, grace: [0, 0] });
  step(s, [{ type: "chitter", who: 0 }]);
  check("chittering where Barb can see blows the disguise", s.w.stack === null && s.w.ev.blown === 1 && Math.max(...g.sus) >= s.t.disguise_blown_suspicion);
  run(s, 60);
  check("...and the coat falls on the ground (nobody catches it)", s.w.items.some((it) => it.kind === "coat" && !it.flying) && s.raccoons.every((r) => r.holding !== "coat"));
  // Out of her sight, hopping off just drops the coat.
  const s2 = fresh(); blindBarb(s2);
  park(s2, 0, 5, 8); park(s2, 1, 5.5, 8);
  s2.raccoons[1].holding = "coat";
  stackUp(s2, 0);
  step(s2, [{ type: "stack", who: 1 }]);
  run(s2, 60);
  check("unstacking out of sight drops the coat, no alarm", s2.w.stack === null && s2.w.ev.blown === 0 && s2.w.items.some((it) => it.kind === "coat" && !it.flying) && s2.raccoons.every((r) => r.holding !== "coat"));
  // Undisguised at the window, and at the operator.
  const s3 = fresh(); blindBarb(s3);
  park(s3, 0, TICKET_WINDOW.x, TICKET_WINDOW.z + 0.4);
  step(s3, [{ type: "grab", who: 0 }]);
  check("a raccoon at the ticket window makes the clerk shriek", s3.w.say.clerk.text === "RACCOON!" && !s3.w.ticket);
  park(s3, 0, OPERATOR.x, OPERATOR.z + 1);
  run(s3, 2);
  check("the operator won't let a raccoon on", s3.w.finale < 0 && s3.w.say.operator.text.includes("RACCOON"));
  park(s3, 1, OPERATOR.x + 0.6, OPERATOR.z + 1);
  stackUp(s3, 1);
  s3.w.stack!.coat = true;
  run(s3, 60 * 3);
  check("...nor a disguised one without a ticket", s3.w.finale < 0 && s3.w.say.operator.text.includes("Ticket"));
}
// Caught while stacked: the stack falls apart.
{
  const s = fresh();
  park(s, 0, 5, 8); park(s, 1, 5.5, 8);
  s.raccoons[1].holding = "coat";
  stackUp(s, 0);
  s.w.stack!.coat = false; // plain stack, no coat
  s.w.items = s.w.items.filter((it) => it.kind !== "coat");
  const g = s.w.guards[0];
  Object.assign(g, { x: 5, z: 7.2, tx: 5.5, tz: 8, mode: "chase", target: 1, lost: 0, sus: [1, 1], grace: [0, 0] });
  run(s, 30);
  check("an officer catching the bottom raccoon topples the stack", s.w.stack === null && s.raccoons[1].caught);
}
// Determinism with stacking and Pembrook about.
{
  const a = fresh(7), b = fresh(7);
  const script = (i: number): Command[] => {
    const out: Command[] = [{ type: "move", who: 0, dx: Math.sin(i / 50), dz: Math.cos(i / 70) }, { type: "move", who: 1, dx: Math.cos(i / 60), dz: Math.sin(i / 40) }];
    if (i % 300 === 0) out.push({ type: "stack", who: (i / 300) % 2 ? 1 : 0 });
    if (i % 170 === 0) out.push({ type: "chitter", who: 0 });
    if (i % 230 === 0) out.push({ type: "grab", who: 1 });
    return out;
  };
  run(a, 60 * 120, script); run(b, 60 * 120, script);
  check("deterministic over 2 minutes with stacking", hashState(a) === hashState(b));
}

// Fixes from the gameplay review.
{
  const s = fresh(); blindBarb(s);
  const o = s.w.owner; o.mode = "pause"; o.timer = 1e6; o.x = 7.1; o.z = 11.6;
  park(s, 0, 7.4, 10.4, 0.5); // on bench 2, next to him
  for (let i = 0; i < 90; i++) step(s, [i === 0 ? { type: "jump", who: 0 } : { type: "move", who: 0, dx: -0.2, dz: 0.9 }]);
  check("a jump off a bench can't take the hat", o.hat && s.raccoons[0].holding !== "hat");
}
{
  const s = fresh();
  park(s, 0, 5, 8); park(s, 1, 5.5, 8);
  s.raccoons[1].holding = "coat";
  const g = s.w.guards[0];
  Object.assign(g, { x: 5, z: 6.6, tx: 5, tz: 8, mode: "chase", target: 0, lost: 0, sus: [1, 1], grace: [0, 0], facing: 0 });
  stackUp(s, 0);
  run(s, 120);
  check("Barb doesn't grab a man in a coat, even mid-chase", !s.raccoons[0].caught && !s.raccoons[1].caught && s.w.stack?.coat === true && g.mode !== "carry");
}
{
  const s = fresh(); blindBarb(s);
  s.w.items.push({ id: 999, kind: "hat", x: -9.8, y: 1.5, z: 12.6, vx: 0, vy: 0, vz: 0, flying: true, age: 0 });
  run(s, 60);
  const it = s.w.items.find((i) => i.id === 999)!;
  check("something falling into the snack stand pops out to open floor", !it.flying && it.y < 0.1 && Math.hypot(it.x + 9.8, it.z - 12.6) > 0.5, `${it.x.toFixed(2)},${it.z.toFixed(2)}`);
}
{
  const s = fresh(); blindBarb(s);
  park(s, 0, 5, 8); park(s, 1, 5.6, 8);
  step(s, [{ type: "move", who: 0, dx: 1, dz: 0 }]); // walking up to the partner, stick still held
  stackUp(s, 0);
  run(s, 120, () => [{ type: "move", who: 0, dx: 1, dz: 0 }, { type: "move", who: 1, dx: -1, dz: 0 }]);
  check("a stick still held from walking up doesn't topple the stack", s.w.stack !== null);
}

// ---- What stolen things are for ----
{
  const s = fresh();
  const g = s.w.guards[0];
  Object.assign(g, { x: 2, z: 14, mode: "patrol", wp: 0 });
  park(s, 0, 4.5, 14); s.raccoons[0].holding = "corndog"; s.raccoons[0].facing = Math.PI / 2;
  shelveFar(s);
  step(s, [{ type: "grab", who: 0, drop: true }]);
  park(s, 0, -16, 12.5);
  run(s, 30);
  check("Barb spots a dropped corn dog and goes for it", g.mode === "snack", g.mode);
  run(s, 60 * 3);
  check("...and eats it (sees nothing else meanwhile)", g.mode === "snack" && g.timer > 0 && !s.w.items.some((it) => it.kind === "corndog"));
  park(s, 1, g.x + Math.sin(g.facing) * 2, g.z + Math.cos(g.facing) * 2);
  run(s, 60 * 2);
  check("a raccoon right in front of her while she eats: no suspicion", g.sus[1] === 0 && g.mode === "snack");
  run(s, 60 * (s.t.barb_snack_time + 1));
  check("then she goes back to her beat", g.mode !== "snack");
}
{
  const s = fresh(); shelveFar(s);
  const g = s.w.guards[0];
  Object.assign(g, { x: -3, z: 14, mode: "bag", timer: 600, target: 0, path: [], navTick: 0 });
  s.raccoons[0].caught = true;
  s.w.items.push({ id: 900, kind: "icecream", x: -2.8, y: 0, z: 14.1, vx: 0, vy: 0, vz: 0, flying: false, age: 100 });
  run(s, 60);
  check("Barb slips on ice cream and drops the raccoon she's carrying", s.w.ev.slips === 1 && !s.raccoons[0].caught && (g.mode === "slip" || g.mode === "search"));
  const o = s.w.owner;
  s.w.items.push({ id: 901, kind: "icecream", x: o.x, y: 0, z: o.z, vx: 0, vy: 0, vz: 0, flying: false, age: 100 });
  run(s, 2);
  check("Pembrook slips and his hat flies off", !o.hat && s.w.items.some((it) => it.kind === "hat"));
}
{
  const s = fresh(); blindBarb(s);
  const gu = s.w.guests[1];
  Object.assign(gu, { wait: 600, x: 20, z: 8 });
  s.w.items.push({ id: 902, kind: "popcorn", x: gu.x + 3, y: 0, z: gu.z, vx: 0, vy: 0, vz: 0, flying: false, age: 0 });
  const lured = (() => { for (let i = 0; i < 300; i++) { step(s); if (Math.hypot(gu.x - gu.rx, gu.z - gu.rz) > 1.5 && gu.lure === 902) return true; } return false; })();
  check("popcorn draws guests over", lured);
  run(s, 60 * (s.t.popcorn_gather_time + 6));
  check("...they eat it and go back", !s.w.items.some((it) => it.id === 902) && gu.lure === -1);
}
{
  const s = fresh(); blindBarb(s);
  park(s, 0, 5, 8); park(s, 1, 5.5, 8);
  s.raccoons[1].holding = "coat"; s.raccoons[0].holding = "popcorn";
  stackUp(s, 0);
  const gu = s.w.guests[2];
  Object.assign(gu, { x: 5.8, z: 9, food: null, wait: 600, startled: 0, pointing: 0 });
  const coins = s.w.coins;
  s.w.guards[0].grace = [0, 0]; Object.assign(s.w.guards[0], { x: 3, z: 8, facing: Math.PI / 2, look: 0, mode: "pause", timer: 600 });
  step(s, [{ type: "grab", who: 0 }]);
  check("the man in the coat sells a snack, even with Barb watching", s.w.coins === coins + s.t.sell_coins && gu.food === "popcorn" && s.w.stack?.coat === true && s.w.ev.blown === 0);
  // The gentleman's discount.
  s.raccoons[0].holding = "hat"; s.w.coins = s.t.ticket_price_gentleman;
  Object.assign(s.raccoons[1], { x: TICKET_WINDOW.x, z: TICKET_WINDOW.z + 0.4 }); step(s);
  step(s, [{ type: "grab", who: 0 }]);
  check("coat + Pembrook's hat = a gentleman's discount", s.w.ticket && s.w.coins === 0);
}

if (fails) { console.log(`\n${fails} FAILED`); process.exit(1); }
console.log("\nALL PASSED");
