// Guest moods (sim/moods.ts): the snack stand's stock, hungry and angry guests, brawls at the food court.
import { createState, step, type GameState } from "../src/sim/state";
import { CLASSIC } from "./classic";
import { skipTo } from "../src/sim/schedule";
import { STOCK, grabLabel } from "../src/sim/attractions";
import { guardSees } from "../src/sim/world";
import { moodOf, parkAngry, parkHungry } from "../src/sim/moods";

let failed = 0;
const check = (name: string, ok: boolean, info = "") => { console.log(`${ok ? "PASS" : "FAIL"} ${name}${info ? " " + info : ""}`); if (!ok) failed++; };
const tps = 60;
const fresh = (): GameState => { const s = createState(5, { ...CLASSIC, barb_start_stop: 0 }); // (Barb by the food court, so she gets to the brawl in the 12 s these tests give her)
  step(s, [{ type: "start" }]); return s; };
const park = (s: GameState, who: 0 | 1, x: number, z: number) => Object.assign(s.raccoons[who], { x, y: 0, z, vx: 0, vy: 0, vz: 0, climb: null, grounded: true, ride: null, sewer: null, stun: 0, holding: null });
const run = (s: GameState, n: number) => { for (let i = 0; i < n; i++) step(s, []); };
const emptyStock = (s: GameState) => { for (let i = 0; i < 20 && s.w.att.stock !== 0; i++) { park(s, 0, STOCK.x, STOCK.z); step(s, [{ type: "grab", who: 0 }]); } park(s, 0, 30, 25); };

{ // the stock crate
  const s = fresh(); park(s, 1, 30, 20);
  park(s, 0, STOCK.x, STOCK.z);
  check("the stock crate offers a snack", grabLabel(s.w, s.raccoons[0], s.t) === "Take snack");
  step(s, [{ type: "grab", who: 0 }]);
  check("...take one", !!s.raccoons[0].holding && s.w.att.stock === s.t.snack_stock - 1);
  emptyStock(s);
  check(`all ${s.t.snack_stock} and the stand is SOLD OUT`, s.w.att.stock === 0 && s.w.att.restock > 0);
  park(s, 0, STOCK.x, STOCK.z);
  check("...the crate says so", grabLabel(s.w, s.raccoons[0], s.t) === "Sold out");
  run(s, s.t.snack_restock_time * tps + 2);
  check("...until the delivery restocks it", s.w.att.stock === s.t.snack_stock);
}
{ // out of mealtime, nobody minds
  const s = fresh(); skipTo(s, 9.5); emptyStock(s); run(s, 5 * tps);
  check("sold out at 9:30 am: nobody's hungry yet", !parkHungry(s.w));
}
{ // lunchtime with nothing to eat
  const s = fresh(); skipTo(s, 12); emptyStock(s); run(s, 2);
  check("lunchtime and sold out: the park is hungry", parkHungry(s.w) && !parkAngry(s.w, s.t));
  const hungry = s.w.guests.filter((g) => moodOf(s.w, g, s.t) === "hungry").length;
  check("...guests without a snack are hungry", hungry > 0 && s.w.guests.filter((g) => !g.food).every((g) => moodOf(s.w, g, s.t) !== null), `(${hungry})`);
  run(s, s.t.hangry_time * tps);
  const angry = s.w.guests.filter((g) => moodOf(s.w, g, s.t) === "angry").length;
  check("...hungry long enough turns angry (about half of them)", parkAngry(s.w, s.t) && angry > 2 && angry < s.w.guests.length, `(${angry} of ${s.w.guests.length})`);
  run(s, 2.6 * tps); // (the first brawl waits a moment after the HANGRY note)
  const b = s.w.moods!.brawl;
  check("...a brawl breaks out at the food court", !!b && s.w.pranks.hangry >= 0);
  check("...both officers rush to break it up", s.w.guards.every((g) => g.mode === "brawl"));
  run(s, 12 * tps);
  const g0 = s.w.guards[0];
  check("...and get there", s.w.guards.every((g) => Math.hypot(g.x - b!.x, g.z - b!.z) < 2.5), s.w.guards.map((g) => `${g.x.toFixed(1)},${g.z.toFixed(1)}`).join(" "));
  park(s, 0, g0.x + Math.sin(g0.facing) * 2, g0.z + Math.cos(g0.facing) * 2);
  check("...where they're too busy to notice a raccoon right in front of them", !guardSees(s.w, g0, s.raccoons[0], s.t));
  park(s, 0, 30, 25);
  run(s, s.t.brawl_time * tps);
  check("when it's over, they go back to their beats", !s.w.moods!.brawl && s.w.guards.every((g) => g.mode !== "brawl"));
  run(s, s.t.snack_restock_time * tps);
  run(s, 30 * tps);
  check("restocked: the hunger passes", s.w.att.stock === s.t.snack_stock && !parkHungry(s.w));
}
{ // with the real crowd (not the 15 test guests): angry crowd guests near you, a brawl, officers blind on the way
  const s = createState(5); step(s, [{ type: "start" }]); skipTo(s, 12); emptyStock(s);
  park(s, 0, -9, 18); park(s, 1, -6, 18); // by the food court
  for (const g of s.w.guards) g.grace = [1e6, 1e6]; // (so they don't simply catch the two raccoons standing there)
  run(s, (s.t.hangry_time + 2.6) * tps);
  const crowdGuests = s.w.guests.filter((g) => g.ag !== undefined);
  check("crowd guests near you are angry too", crowdGuests.some((g) => moodOf(s.w, g, s.t) === "angry"), `(${crowdGuests.length} awake)`);
  const b = s.w.moods!.brawl, g0 = s.w.guards[0];
  check("a brawl starts with the crowd in the park", !!b && g0.mode === "brawl");
  park(s, 1, g0.x + Math.sin(g0.facing) * 2, g0.z + Math.cos(g0.facing) * 2);
  check("officers on their way to a brawl don't stop for raccoons either", !guardSees(s.w, g0, s.raccoons[1], s.t));
}
{ // no brawls after the meal is over, even if the stand is still sold out
  const s = fresh(); skipTo(s, 14.05); emptyStock(s);
  s.w.moods!.hungerT = (s.t.hangry_time + 5) * tps; // still angry from lunch, just after it ended
  run(s, 3 * tps);
  check("brawls only start at mealtimes (angry at 2:05 pm, no brawl)", !s.w.moods!.brawl && s.w.pranks.hangry < 0);
}
{ // determinism with moods
  const play = () => { const s = fresh(); skipTo(s, 12); emptyStock(s); run(s, 40 * tps); return JSON.stringify([s.w.moods, s.w.guards.map((g) => [Math.round(g.x * 100), Math.round(g.z * 100), g.mode])]); };
  check("two runs agree", play() === play());
}
if (failed) { console.log(`${failed} FAILED`); process.exit(1); } else console.log("ALL PASSED");
