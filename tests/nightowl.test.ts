// The Night Owl (Park 3.0 slice 1): climbing up to the rail, walking it unseen, snatching a rider's
// snack, bombs away onto the bins, a joyride, the station and a blackout. Run: npx tsx tests/nightowl.test.ts
import { createState, step, hashState, type GameState, type Command } from "../src/sim/state";
import { CLASSIC } from "./classic";
import { guardSees } from "../src/sim/world";
import { BINS, grabLabel } from "../src/sim/attractions";
import { OWL, OWL_MOVER, owlCar } from "../src/sim/nightowl";

let fails = 0;
const check = (name: string, ok: boolean, info = "") => { console.log(`${ok ? "PASS" : "FAIL"} ${name} ${info}`); if (!ok) fails++; };
function fresh(seed = 1): GameState { const s = createState(seed, CLASSIC); step(s, [{ type: "start" }]); return s; }
const run = (s: GameState, ticks: number, cmds: (i: number) => Command[] = () => []) => { for (let i = 0; i < ticks; i++) step(s, cmds(i)); };
const park = (s: GameState, who: 0 | 1, x: number, z: number, y = 0) => Object.assign(s.raccoons[who], { x, y, z, vx: 0, vy: 0, vz: 0, climb: null, grounded: true, ride: null, sewer: null, stun: 0, holding: null });
const offDuty = (s: GameState) => s.w.guards.forEach((g, i) => Object.assign(g, { x: -30 + i * 60, z: 20, mode: "pause", timer: 1e9, grace: [1e9, 1e9] }));
const shelve = (s: GameState, who: 0 | 1) => park(s, who, -30, 20);
const move = (who: 0 | 1, dx: number, dz: number): Command => ({ type: "move", who, dx, dz, sprint: false });
const tps = 60;
/** The point of the rail nearest (x, z). */
const railNear = (x: number, z: number) => { let best = OWL.along(0), bd = 1e9; for (let s = 0; s < OWL.len; s += 0.25) { const p = OWL.along(s); const d = Math.hypot(p.x - x, p.z - z); if (d < bd) { bd = d; best = p; } } return best; };

check("the loop is a sensible length", OWL.len > 70 && OWL.len < 95, `${OWL.len.toFixed(1)} m`);

// ---- up a support and onto the rail ----
{
  const s = fresh(); offDuty(s); shelve(s, 1);
  const sp = OWL.supports[0];
  const ox = sp.x - sp.rx, oz = sp.z - sp.rz, ol = Math.hypot(ox, oz);
  park(s, 0, sp.x + (ox / ol) * 0.75, sp.z + (oz / ol) * 0.75); // on the far side from the track
  const r = s.raccoons[0];
  for (let i = 0; i < 5 * tps && r.y < OWL.railY - 0.01; i++) step(s, [move(0, -ox / ol, -oz / ol)]); // push into it: up it goes
  run(s, 36, () => [move(0, -ox / ol, -oz / ol)]); // then walk out along the arm
  check("climbing a support reaches the rail", Math.abs(r.y - OWL.railY) < 0.01, `y=${r.y.toFixed(2)}`);
  check("...and the arm leads out over the track", Math.hypot(r.x - sp.rx, r.z - sp.rz) < 1.2, `${Math.hypot(r.x - sp.rx, r.z - sp.rz).toFixed(2)} m from the rail line`);
  // Walk along the rail: a path in the sky.
  const p0 = railNear(r.x, r.z);
  park(s, 0, p0.x, p0.z, OWL.railY);
  run(s, 2 * tps, () => { const p = railNear(r.x, r.z); return [move(0, p.tx, p.tz)]; });
  check("walking along the rail stays up there", Math.abs(r.y - OWL.railY) < 0.01 && Math.hypot(r.x - p0.x, r.z - p0.z) > 4, `moved ${Math.hypot(r.x - p0.x, r.z - p0.z).toFixed(1)} m, y=${r.y.toFixed(2)}`);
  const g = s.w.guards[0];
  Object.assign(g, { x: r.x + 3, z: r.z, facing: -Math.PI / 2, look: 0, mode: "patrol" });
  check("officers never look up at a raccoon on the rail", !guardSees(s.w, g, r, s.t));
}

// ---- the station tower and a joyride ----
{
  const s = fresh(); offDuty(s); shelve(s, 1);
  const st = OWL.station;
  park(s, 0, st.x, st.z, OWL.seatY);
  run(s, 10);
  check("the station platform is at seat height", Math.abs(s.raccoons[0].y - OWL.seatY) < 0.01 && s.raccoons[0].grounded, `y=${s.raccoons[0].y.toFixed(2)}`);
  // Wait for the train, then step from the platform into the front car.
  for (let i = 0; i < 40 * tps && s.w.movers[OWL_MOVER].wait <= 0; i++) step(s);
  check("the train stops at the station", s.w.movers[OWL_MOVER].wait > 0);
  check("riders have their snacks again at the station", s.w.owl.snacks.every(Boolean));
  const car = owlCar(s.w.movers, 0);
  park(s, 0, car.x, car.z, car.y);
  for (let i = 0; i < 30 * tps && s.w.pranks.joyride < 0; i++) step(s);
  check("a whole lap in a car is a joyride", s.w.pranks.joyride >= 0, `ridden ${s.w.owl.ride[0].toFixed(1)} of ${OWL.len.toFixed(1)}`);
  const r = s.raccoons[0], c = owlCar(s.w.movers, 0);
  check("...and the raccoon is still in its car", Math.hypot(r.x - c.x, r.z - c.z) < 0.3 && Math.abs(r.y - c.y) < 0.01);
  // Its power box off strands the train (and its riders) where it is.
  for (let i = 0; i < 5 * tps && s.w.movers[OWL_MOVER].wait > 0; i++) step(s);
  run(s, tps);
  s.w.att.ridePower.owl = false;
  const at = s.w.movers[OWL_MOVER].s;
  run(s, 2 * tps);
  check("switching off its power box stops the Night Owl", s.w.movers[OWL_MOVER].s === at && Math.abs(r.y - OWL.seatY) < 0.01);
}

// ---- Jonah's playtest (GitHub #4): boarding a moment late still counts; a snack dropped in a car falls to the ground ----
{
  const s = fresh(); offDuty(s); shelve(s, 1);
  for (let i = 0; i < 40 * tps && s.w.movers[OWL_MOVER].wait <= 0; i++) step(s);
  for (let i = 0; i < 40 * tps && s.w.movers[OWL_MOVER].wait > 0; i++) step(s); // it leaves without us...
  run(s, Math.round(1.5 * tps)); // ...and we hop on a moment later
  const c = owlCar(s.w.movers, 0); park(s, 0, c.x, c.z, c.y);
  for (let i = 0; i < 60 * tps && s.w.movers[OWL_MOVER].wait <= 0; i++) step(s); // ride it round to the station
  check("hopping on a moment late and off at the station is a joyride", s.w.pranks.joyride >= 0, `ridden ${s.w.owl.ride[0].toFixed(1)} of ${OWL.len.toFixed(1)}`);
  s.raccoons[0].holding = "corndog";
  step(s, [{ type: "grab", who: 0, drop: true }]);
  run(s, 3 * tps);
  const dog = s.w.items.find((it) => it.kind === "corndog");
  check("a snack dropped from a car falls to the ground (not left hanging when the car moves on)", !!dog && dog.y < 1 && !dog.flying, dog ? `y=${dog.y.toFixed(2)}` : "none");
}

// ---- snatch a snack from a passing car, then bombs away onto the bins ----
{
  const s = fresh(); offDuty(s); shelve(s, 1);
  const p = railNear(BINS.x, BINS.z); // the rail passes right over the food-court bins
  park(s, 0, p.x, p.z, OWL.railY);
  let label = "", k = -1;
  for (let i = 0; i < 40 * tps && s.w.pranks.snatch < 0; i++) {
    const l = grabLabel(s.w, s.raccoons[0], s.t);
    if (l === "Snatch snack") { label = l; k = 0; step(s, [{ type: "grab", who: 0 }]); } else step(s);
  }
  const r = s.raccoons[0];
  check("a car passing under the rail offers a snatch", label === "Snatch snack" && k === 0);
  check("snatching takes the rider's snack", s.w.pranks.snatch >= 0 && (r.holding === "popcorn" || r.holding === "corndog") && s.w.owl.snacks.filter((x) => !x).length === 1, `holding ${r.holding}`);
  // Face the bins and let go.
  park(s, 0, p.x, p.z, OWL.railY); r.holding = "corndog";
  r.facing = Math.atan2(BINS.x - p.x, BINS.z - p.z);
  step(s, [{ type: "grab", who: 0 }]);
  run(s, 2 * tps);
  const it = s.w.items.find((x) => x.kind === "corndog");
  check("a snack dropped from the rail falls", !!it && !it.flying && it.y < 0.5, it ? `at ${it.x.toFixed(1)},${it.y.toFixed(1)},${it.z.toFixed(1)}` : "none");
  check("...onto the bins: bombs away", s.w.pranks.skydrop >= 0);
  check("...and it lies in the rats' pile", !!it && Math.hypot(it.x - BINS.x, it.z - BINS.z) < BINS.r);
}

// ---- a short drop doesn't count ----
{
  const s = fresh(); offDuty(s); shelve(s, 1);
  park(s, 0, BINS.x + 0.6, BINS.z); s.raccoons[0].holding = "popcorn"; s.raccoons[0].facing = -Math.PI / 2;
  step(s, [{ type: "grab", who: 0 }]); run(s, 30);
  check("setting a snack down by the bins isn't bombs away", s.w.pranks.skydrop < 0 && s.w.items.some((x) => x.kind === "popcorn"));
}

// ---- determinism ----
{
  const a = fresh(5), b = fresh(5);
  const cmds = (i: number): Command[] => [move(0, Math.sin(i / 50), Math.cos(i / 70))];
  run(a, 2400, cmds); run(b, 2400, cmds);
  check("deterministic with the Night Owl", hashState(a) === hashState(b), `${hashState(a)} ${hashState(b)}`);
}

if (fails) { console.log(`${fails} FAILED`); process.exit(1); }
console.log("ALL PASSED");
