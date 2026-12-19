// Builds the puzzle planner page: planning/plan.json (places, week, states, puzzles) joined with the
// real park geometry and positions from the game's own code, inlined into planning/page.html.
// Writes planning/out/index.html (published as the planner artifact) and planning/out/data.json.
// Run: npx tsx scripts/build-planner.ts   (also checks the plan: unknown places, states and items)
import fs from "node:fs";
import { GUEST_GATES, LAYOUT, FENCE_PTS, FERRIS, DROP, BUMPER, DUCKS, TOSS, STRIKER, MOLES, BACKLOT, SEESAW } from "../src/sim/level";
import { FOUNTAIN, COAT_HOOK, TICKET_WINDOW, OPERATOR } from "../src/sim/world";
import { BINS, BREAKER, DESK, CASH } from "../src/sim/attractions";
import { OWL } from "../src/sim/nightowl";
import { ZOO } from "../src/sim/zoo";
import { FEST, HOUSES, PARKED } from "../src/sim/festival";
import { defaultTunables as TUNABLES } from "../src/sim/tunables";
// @ts-ignore plain JS shared with the page
import { makePeople, ACTS, GATES } from "../planning/people.mjs";

const plan = JSON.parse(fs.readFileSync("planning/plan.json", "utf8"));
const P = (x: number, z: number) => [Math.round(x * 10) / 10, Math.round(z * 10) / 10];
const pt = (p: { x: number; z: number }) => P(p.x, p.z);
const L = LAYOUT as unknown as Record<string, any>;
const R = BACKLOT as unknown as Record<string, any>;
const man = L.sewer.manholes as [number, number][];

// Places from the game (names as a player would say them).
const game: Record<string, { name: string; at: number[] }> = {
  gate: { name: "Front gate", at: L.gate }, alley: { name: "The alley (den)", at: [-36, 17] }, entry_plaza: { name: "Entry plaza", at: [0, 17] },
  fountain: { name: "Fountain", at: pt(FOUNTAIN) }, snack_stand: { name: "Snack stand", at: L.snack.at }, bins: { name: "Food-court bins", at: pt(BINS) },
  coat_hook: { name: "Lost & Found hook", at: pt(COAT_HOOK) }, ticket_window: { name: "Ticket window", at: pt(TICKET_WINDOW) },
  pembrook: { name: "Mr. Pembrook's spot", at: [19, 8] }, operator: { name: "Coaster operator", at: pt(OPERATOR) }, coaster: { name: "The Raccoonator", at: [-3, -23.5] },
  duck_pond: { name: "Duck pond", at: pt(DUCKS) }, ring_toss: { name: "Ring toss", at: pt(TOSS) }, striker: { name: "High striker", at: pt(STRIKER) }, moles: { name: "Whack-a-mole", at: pt(MOLES) },
  ferris: { name: "Ferris wheel", at: pt(FERRIS) }, drop_tower: { name: "Drop tower", at: pt(DROP) }, bumper: { name: "Bumper cars", at: pt(BUMPER) }, carousel: { name: "Carousel", at: [15, 4] },
  backlot_door: { name: "Backlot door", at: R.door }, security_desk: { name: "Security desk", at: pt(DESK) }, ride_panel: { name: "Ride control levers", at: R.ride_panel },
  button: { name: "Yellow button", at: R.button }, office_cash: { name: "Office cash", at: pt(CASH) }, crank: { name: "Bucket crank", at: R.crank }, breaker: { name: "Main breaker", at: P(BREAKER.x, BREAKER.z) },
  seesaw: { name: "Seesaw", at: (SEESAW as any).at }, manhole_plaza: { name: "Plaza manhole", at: man[1] }, dale_beat: { name: "Dale's beat (east)", at: [22, 10] },
  owl_station: { name: "Night Owl station", at: pt(OWL.station) }, owl_support: { name: "Night Owl support", at: pt(OWL.supports[0]) },
  zoo: { name: "Zoo entrance", at: pt(ZOO.entrance) }, bear_pit: { name: "Bear pit", at: pt(ZOO.bear) }, bear_gate: { name: "Bear gate", at: pt(ZOO.bearGate) }, bear_lever: { name: "Bolt lever", at: pt(ZOO.lever) },
  yard_gate: { name: "Keepers' yard gate", at: pt(ZOO.yardGate) }, monkey_house: { name: "Monkey house", at: pt(ZOO.monkeys) }, penguin_pool: { name: "Penguin pool", at: pt(ZOO.pool) },
  pool_gate: { name: "Pool gate", at: pt(ZOO.poolGate) }, vet_cart: { name: "Vet cart", at: pt(ZOO.vetCart) }, pen: { name: "Quarantine pen", at: pt(ZOO.penCentre) },
  stage: { name: "Stage", at: pt(FEST.stage) }, pinata: { name: "Piñata", at: pt(FEST.pinata) }, dunk_tank: { name: "Dunk tank", at: pt(FEST.tank) }, dunk_target: { name: "Dunk target", at: pt(FEST.target) },
  ball_bucket: { name: "Softball bucket", at: pt(FEST.balls) }, cotton_cart: { name: "Cotton-candy cart", at: pt(FEST.cart) }, cotton_crank: { name: "Cotton-candy crank", at: pt(FEST.crank) },
  gate_zoo: { name: "Zoo gate (guests only)", at: GUEST_GATES[0].inside }, gate_east: { name: "East gate (guests only)", at: GUEST_GATES[1].inside },
  fireworks_rack: { name: "Fireworks rack", at: pt(FEST.rack) }, fireworks_fuse: { name: "Fireworks fuse", at: pt(FEST.fuse) }, gift_shop: { name: "Gift shop", at: pt(FEST.shop) },
};
const places = { ...game, ...plan.places };

// Times like "$dunk_hour" come from the game's tunables, so the planner keeps up with the game.
const T = TUNABLES as unknown as Record<string, number>;
const hour = (v: number | string) => (typeof v === "string" && v.startsWith("$") ? T[v.slice(1)] : Number(v));
const events = plan.events.map((e: any) => ({ ...e, at: hour(e.at), from: typeof e.at === "string" ? e.at.slice(1) : null }));

// The park's shapes, for drawing.
const geo = {
  fence: FENCE_PTS.map(([x, z]) => P(x, z)), gate: L.gate, lake: L.lake, paths: L.paths.map((p: any) => p.pts), street: L.outside.street_south.z,
  alley: L.outside.alley, backlot: R.poly, creek: L.terrain.creek ?? [], ridge: L.terrain.ridge,
  rides: L.rides.map((r: any) => ({ name: r.name.replace(/ \(.*\)/, ""), at: r.at, r: r.r ?? (r.w ? Math.max(r.w, r.d) / 2 : 2.5) })),
  buildings: L.buildings.map((b: any) => ({ name: b.name, at: b.at, w: b.w ?? (b.r ?? 1) * 2, d: b.d ?? (b.r ?? 1) * 2, round: !!b.r })),
  owl: OWL.curve.map(([x, z]) => P(x, z)), manholes: man, pipes: L.sewer.pipes, trees: L.climb.trees, bushes: L.bushes, poles: L.climb.poles, wires: L.climb.wires,
  zoo: { bear: { at: pt(ZOO.bear), r: ZOO.bear.railR }, pool: { at: pt(ZOO.pool), rx: ZOO.pool.wallRx, rz: ZOO.pool.wallRz }, monkeys: { at: pt(ZOO.monkeys), w: ZOO.monkeys.w, d: ZOO.monkeys.d },
    yard: [ZOO.yard.x0, ZOO.yard.z0, ZOO.yard.x1, ZOO.yard.z1] },
  fest: { stage: { at: pt(FEST.stage), w: FEST.stage.w, d: FEST.stage.d }, pav: { at: pt(FEST.pavilion), w: FEST.pavilion.w, d: FEST.pavilion.d }, shop: { at: pt(FEST.shop), w: FEST.shop.w, d: FEST.shop.d } },
  houses: HOUSES.map((h) => ({ at: [h.x, h.z], w: h.w, d: h.d })), cars: PARKED.map((c) => [c.x, c.z]),
  beats: L.beats,
};

// Check the plan: every place, state and item a puzzle mentions must exist (or be made earlier).
const stateIds = new Set(plan.states.map((s: any) => s.id));
const problems: string[] = [];
for (const s of plan.states) for (const n of [...(s.needs ?? []), ...(s.conflicts ?? [])]) if (!stateIds.has(n.replace("!", ""))) problems.push(`state ${s.id}: unknown state ${n}`);
for (const e of events) { if (!places[e.place]) problems.push(`event ${e.id}: unknown place ${e.place}`); for (const s of e.sets ?? []) if (!stateIds.has(s)) problems.push(`event ${e.id}: unknown state ${s}`); if (!Number.isFinite(e.at)) problems.push(`event ${e.id}: no time`); }
for (const p of plan.puzzles) for (const st of p.steps) {
  if (!places[st.at]) problems.push(`puzzle ${p.id}: unknown place ${st.at}`);
  for (const n of [...(st.needs?.states ?? []), ...(st.makes?.states ?? [])]) if (!stateIds.has(n.replace("!", ""))) problems.push(`puzzle ${p.id}: unknown state ${n}`);
}
const itemIds = new Set(plan.items.map((i: any) => i.id));
for (const it of plan.items) { for (const f of it.found) if (!places[f]) problems.push(`item ${it.id}: unknown place ${f}`); for (const n of [...(it.when ?? []), ...(it.gives ? [it.gives] : [])]) if (!stateIds.has(n)) problems.push(`item ${it.id}: unknown state ${n}`); }
for (const p of plan.puzzles) for (const st of p.steps) for (const i of [...(st.needs?.items ?? []), ...(st.makes?.items ?? [])]) if (i !== "anything" && !itemIds.has(i)) problems.push(`puzzle ${p.id}: unknown item ${i}`);
for (const s of plan.states) for (const m of s.map ?? []) for (const k of ["at", "to", "from", "away"]) if (typeof m[k] === "string" && !places[m[k]]) problems.push(`state ${s.id}: map effect names unknown place ${m[k]}`);
const areaIds = new Set((plan.areas ?? []).map((a: any) => a.id));
const chk = (where: string, n: any) => { for (const x of [...(n?.states ?? []), ...(n?.anyStates ?? [])]) if (!stateIds.has(x.replace("!", ""))) problems.push(`${where}: unknown state ${x}`); for (const i of n?.items ?? []) if (i !== "anything" && !itemIds.has(i)) problems.push(`${where}: unknown item ${i}`); if (n?.area && !areaIds.has(n.area)) problems.push(`${where}: unknown area ${n.area}`); };
for (const ar of plan.areas ?? []) { ar.access.forEach((w: any, i: number) => chk(`area ${ar.id} way ${i}`, w.needs)); for (const c of ar.controls) for (const m of c.makes ?? []) if (!stateIds.has(m)) problems.push(`area ${ar.id}: unknown state ${m}`); }
for (const p of plan.puzzles) for (const st of p.steps) chk(`puzzle ${p.id}`, st.needs);
for (const st of plan.states) if (st.recipe) chk(`mess ${st.id}`, st.recipe);
for (const g of plan.guests ?? []) { if (!places[g.spot]) problems.push(`guest ${g.id}: unknown place ${g.spot}`); for (const t of g.traits) if (!plan.guest_traits[t]) problems.push(`guest ${g.id}: unknown trait ${t}`); }
for (const sf of plan.staff ?? []) if (!places[sf.home]) problems.push(`staff ${sf.id}: unknown place ${sf.home}`);
for (const it of plan.items) for (const m of it.makes ? [it.makes] : []) if (!stateIds.has(m)) problems.push(`item ${it.id}: unknown state ${m}`);
for (const a of Object.values(ACTS) as any[]) for (const at of a.at) if (!places[at]) problems.push(`guest activities: unknown place ${at}`);
if (problems.length) { console.error(problems.join("\n")); process.exit(1); }
const POP = makePeople({ ...plan, places, guestSpeed: TUNABLES.guest_walk_speed, clock: { dayMinutes: TUNABLES.day_length_minutes } });
const popStats = plan.week.map((d: string, i: number) => { const pl = POP.plansFor(i); const peak = Math.max(...Array.from({ length: 40 }, (_, k) => POP.crowdAt(i, 6 + k / 2))); const tpk = Math.max(...Array.from({ length: 40 }, (_, k) => POP.target(i, 6 + k / 2))); return `${d} ${pl.reduce((s: number, x: any) => s + x.party.members.length, 0)} visit (peak ${peak}, aim ~${Math.round(tpk)})` });

const data = { ...plan, places, events, geo, popScale: POP.scale, guestSpeed: TUNABLES.guest_walk_speed, clock: { start: T.start_hour, dayMinutes: T.day_length_minutes }, built: new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC" };
fs.mkdirSync("planning/out", { recursive: true });
fs.writeFileSync("planning/out/data.json", JSON.stringify(data, null, 1));
// The game's crowd: every planner guest, day by day (index 0 = Sunday, the day a round starts).
{
  const look = (p: any) => (p.group === "kid" ? 3 : p.group === "senior" ? 4 : p.group === "teen" ? 2 : [0, 1, 5][Number(p.id.slice(1)) % 3]);
  const r3 = (v: number) => Math.round(v * 1000) / 1000;
  const gates: string[] = GATES; // same order as the planner's groups use
  const days = plan.week.map((_: string, d: number) => ({ day: plan.week[d], gate: places.gate.at, gates: gates.map((g) => (g === "gate" ? [places.gate.at[0], places.gate.at[1] - 1] : places[g].at)), groups: POP.plansFor(d).map((x: any) => ({ m: x.party.members.map((id: string) => look(POP.byId[id])), a: r3(x.arrive), l: r3(x.leave), g: [gates.indexOf(x.inGate), gates.indexOf(x.outGate)], s: x.stops.map((st: any) => [places[st[0]].at[0], places[st[0]].at[1], r3(st[1]), r3(st[2])]) })) }));
  fs.writeFileSync("src/sim/crowd-week.json", JSON.stringify({ days }));
  if (fs.existsSync("src/sim/crowd-day.json")) fs.unlinkSync("src/sim/crowd-day.json");
}
const peopleJs = fs.readFileSync("planning/people.mjs", "utf8").replace(/^export /gm, "");
const page = fs.readFileSync("planning/page.html", "utf8").replace("/*__PLAN_DATA__*/null", JSON.stringify(data).replace(/</g, "\\u003c")).replace("/*__PEOPLE__*/", () => peopleJs);
fs.writeFileSync("planning/out/index.html", page);
console.log(`planner: ${Object.keys(places).length} places, ${events.length} events, ${plan.states.length} states, ${plan.puzzles.length} puzzles, ${plan.items.length} items, ${(plan.areas ?? []).length} areas, ${(plan.staff ?? []).length} staff, ${plan.states.filter((x: any) => x.mess).length} messes, ${POP.people.length} guests in ${POP.parties.length} groups -> planning/out/index.html`);
console.log("  " + popStats.join("; "));
