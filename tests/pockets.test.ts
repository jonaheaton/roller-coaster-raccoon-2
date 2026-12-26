// Pockets: keys, keycard and ear tag leave the paws free, work by themselves, are lost when caught and never for good.
import { type Command, type GameState, createState, hashState, step } from "../src/sim/state";
import { type Thing, dropFood } from "../src/sim/world";
import { POCKETED, type Pocketed } from "../src/sim/pockets";
import { MANHOLES, grabLabel } from "../src/sim/attractions";
import { ZOO, inPen } from "../src/sim/zoo";
import { BACKLOT, insidePark } from "../src/sim/level";
import { OWL } from "../src/sim/nightowl";
import { createReceiver, createSender } from "../src/net/pack";
import { createSession } from "../src/net/session";
import { CLASSIC } from "./classic";

let fails = 0;
const check = (n: string, ok: boolean, info: unknown = "") => { console.log(`${ok ? "PASS" : "FAIL"} ${n} ${info === "" ? "" : JSON.stringify(info)}`); if (!ok) fails++; };
const fresh = () => { const s = createState(3, { ...CLASSIC, guest_count: 0 }); step(s, [{ type: "start" }]); for (const g of s.w.guards) Object.assign(g, { x: 30 + g.id, z: 20, mode: "pause", timer: 1e6, grace: [1e6, 1e6] }); park(s, 1, -37, 20); return s; };
const park = (s: GameState, who: 0 | 1, x: number, z: number, y = 0) => Object.assign(s.raccoons[who], { x, y, z, vx: 0, vy: 0, vz: 0, dx: 0, dz: 0, climb: null, grounded: true, ride: null, sewer: null, stun: 0, launched: false });
const run = (s: GameState, n: number, c: Command[] = []) => { for (let i = 0; i < n; i++) step(s, i ? [] : c); };
const lay = (s: GameState, k: Thing, x: number, z: number) => dropFood(s.w, k, x, 0, z, 0, 0, 0, false);
const lying = (s: GameState, k: Thing) => s.w.items.filter((i) => i.kind === k).length;

for (const kind of POCKETED) {
  const s = fresh(), r = s.raccoons[0]; park(s, 0, 0, 20); lay(s, kind, 0.3, 20);
  run(s, 1, [{ type: "grab", who: 0 }]);
  check(`${kind}: Grab puts it in a pocket and the paws stay free`, r.pockets.join() === kind && r.holding === null && !lying(s, kind));
  r.holding = "corndog"; r.pockets = []; lay(s, kind, 0.3, 20);
  check("...with full paws too, and the button says so", grabLabel(s.w, r, s.t) === "Pocket it");
  run(s, 1, [{ type: "grab", who: 0, drop: true }]);
  check("...keeping hold of the snack", r.holding === "corndog" && r.pockets.join() === kind);
  lay(s, kind, 0.3, 20); check("a second one isn't offered", grabLabel(s.w, r, s.t) !== "Pocket it"); r.holding = null; run(s, 1, [{ type: "grab", who: 0 }]); check("...nor taken", lying(s, kind) === 1 && r.pockets.length === 1); s.w.items = s.w.items.filter((i) => i.kind !== kind);
  r.holding = "corndog"; run(s, 1, [{ type: "putdown", who: 0, kind }]);
  check("put down from its card: on the ground in front, the mouth untouched", r.pockets.length === 0 && r.holding === "corndog" && lying(s, kind) === 1);
  run(s, 30); check("...and it doesn't jump back into the pocket", r.pockets.length === 0);
  park(s, 1, 0, 20.4); run(s, 1, [{ type: "grab", who: 1 }]); check("...so the partner can take it", s.raccoons[1].pockets.join() === kind);
  run(s, 1, [{ type: "putdown", who: 0, kind }]); check("nothing there to put down: nothing happens", lying(s, kind) === 0);
}
{ // ---- caught ----
  const s = fresh(), r = s.raccoons[0]; park(s, 0, 0, 20); r.pockets = ["keys", "keycard"]; r.holding = "corndog";
  Object.assign(s.w.guards[0], { x: 0.5, z: 20, mode: "chase", target: 0, timer: 0, grace: [0, 0], lost: 0, path: [], navTick: 0 });
  run(s, 5); check("caught: everything falls on the spot, pockets too", r.caught && r.holding === null && r.pockets.length === 0 && lying(s, "keys") === 1 && lying(s, "keycard") === 1);
  run(s, 1, [{ type: "putdown", who: 0, kind: "keys" }]); check("...and there's no putting down from the sack", lying(s, "keys") === 1);
  run(s, 90); check("...where a raccoon can get at it", s.w.items.filter((i) => i.kind === "keys" || i.kind === "keycard").every((i) => Math.hypot(i.x, i.z - 20) < 2 && i.y < 0.1));
  const q = fresh(), a = q.raccoons[0]; park(q, 0, 0, 20); a.pockets = ["tag", "keys"];
  Object.assign(q.w.guards[0], { x: 0.5, z: 20, mode: "chase", target: 0, timer: 0, grace: [0, 0], lost: 0, path: [], navTick: 0 });
  run(q, 5); check("the ear tag stays on the ear, the keys don't", lying(q, "tag") === 0 && lying(q, "keys") === 1 && q.w.zoo.tagged[0]);
  for (let i = 0; i < 1800 && a.caught; i++) step(q); check("...and it's the zoo's pen", inPen(a.x, a.z) && q.w.pranks.tagged >= 0);
}
{ // ---- they work by themselves ----
  const s = fresh(), r = s.raccoons[0]; r.holding = "coat"; park(s, 0, MANHOLES[2].x + 0.3, MANHOLES[2].z); run(s, 3); check("no keys: the manhole stays locked", !s.w.att.sewerOpen);
  r.pockets = ["keycard"]; run(s, 3); check("...the zoo's keycard is no use there", !s.w.att.sewerOpen); r.pockets = ["keys"]; r.y = 3; r.grounded = false; step(s); check("...not while jumping over it", !s.w.att.sewerOpen);
  park(s, 0, MANHOLES[2].x + 0.3, MANHOLES[2].z); run(s, 2); check("Dale's keys in a pocket: it unlocks as you step on it, whatever's in the mouth", s.w.att.sewerOpen && s.w.pranks.sewer >= 0 && r.pockets.join() === "keys" && !r.sewer);
  const c0 = s.w.coins; run(s, 60); check("...once", s.w.coins === c0);
  const [dx, dz] = BACKLOT.door, on = Math.hypot(3.5, 2.5); park(s, 0, dx - (3.5 / on) * 1.2, dz + (2.5 / on) * 1.2); run(s, 2); check("the staff door opens for them", s.w.att.door > 0);

  const z = fresh(), a = z.raccoons[0], G = ZOO.yardGate, gate = () => z.w.zoo.gates.yardgate; a.pockets = ["keys"]; park(z, 0, G.x, G.z + 0.8); run(z, 3); check("Dale's keys don't open the keepers' yard", !gate());
  a.pockets = ["keycard"]; run(z, 2); check("the keycard does, by itself", gate());
  check("...and a tap meant for that doesn't shut it", grabLabel(z.w, a, z.t) === "Unlock"); run(z, 1, [{ type: "grab", who: 0 }]); check("...it stays open", gate());
  run(z, 60); check("then Grab can shut it", grabLabel(z.w, a, z.t) === "Shut gate"); run(z, 1, [{ type: "grab", who: 0 }]); run(z, 60); check("...and it stays shut while you stand there", !gate() && grabLabel(z.w, a, z.t) === "Unlock");
  run(z, 1, [{ type: "grab", who: 0 }]); check("...till you ask", gate()); z.w.zoo.gates.yardgate = false; park(z, 0, G.x, G.z + 4); run(z, 2); park(z, 0, G.x, G.z + 0.8); run(z, 2); check("...or come back", gate());
}
{ // ---- never lost for good ----
  const s = fresh(), r = s.raccoons[0]; let bad = 0, n = 0;
  const spots: [number, number, number][] = [[OWL.supports[0].x, OWL.supports[0].z, OWL.railY], [-19, -1, 0], [ZOO.bear.x + 6, ZOO.bear.z, 0], [-3, -23.5, 1.4], [15, 4, 3.2], [0, 41, 0], [-36.6, 10, 4.6]];
  for (const kind of ["keys", "keycard"] as Pocketed[]) for (const [x, z, y] of spots) for (let k = 0; k < 8; k++) {
    s.w.items = []; r.pockets = [kind]; r.holding = null; park(s, 0, x, z, y); r.facing = (k * Math.PI) / 4; step(s, [{ type: "putdown", who: 0, kind }]); park(s, 0, -37, 18); run(s, 200); n++;
    const it = s.w.items.find((i) => i.kind === kind); if (!it || (!insidePark(it.x, it.z) && it.x > -30 && it.z < 43)) { bad++; continue; }
    // (picked up again from somewhere beside it?)
    let got = false; for (let a = 0; a < 12 && !got; a++) for (const up of [0, it.y]) { if (got) break; const q = it.x + Math.sin(a) * 0.5, w = it.z + Math.cos(a) * 0.5; park(s, 0, q, w, up); step(s, [{ type: "grab", who: 0 }]); got = (r.pockets as string[]).includes(kind); }
    if (!got) bad++;
  }
  check("put down anywhere, they can be picked up again", bad === 0, `${bad} of ${n}`);
}
{ // ---- two phones, replays ----
  const s = fresh(); s.raccoons[1].pockets = ["keys"]; const h = hashState(s); s.raccoons[1].pockets = []; check("pockets are in the hash", hashState(s) !== h);
  const tx = createSender(), rx = createReceiver(); let off = 0;
  for (let i = 0; i < 90; i++) { if (i === 10) s.raccoons[0].pockets = ["keycard"]; if (i === 30) s.raccoons[1].pockets = ["keys", "tag"]; if (i === 60) s.raccoons[1].pockets = ["tag"]; step(s); rx.take(tx.next(s)); const g = rx.state(s.w)!; if (JSON.stringify(g.r.map((r) => r.pockets)) !== JSON.stringify(s.raccoons.map((r) => r.pockets))) off++; }
  check("both phones have the same things in the same pockets", off === 0, off); void createSession;
  const g = fresh(); g.remoteWorld = true; g.raccoons[1].pockets = ["keys"]; park(g, 1, MANHOLES[2].x, MANHOLES[2].z); run(g, 5, [{ type: "putdown", who: 1, kind: "keys" }]); check("the guest phone waits for the host: nothing is put down or unlocked there by itself", g.raccoons[1].pockets.join() === "keys" && !g.w.att.sewerOpen);
}
console.log(fails ? `\n${fails} FAILED` : "\nALL PASSED");
if (fails) process.exit(1);
