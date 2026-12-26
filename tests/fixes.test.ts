// Regression tests for the bugs the robot playtest lab found (2026-12-24). Run: npx tsx tests/fixes.test.ts
// FULL=1 tries every spot (a few minutes); without it, a fifth of them.
import { createState, step, type Command, type GameState } from "../src/sim/state";
import { CLASSIC } from "./classic";
import { FLOOR, floorNear, roomAt } from "./floor";
import { overlapsXZ } from "../src/sim/geom";
import { TICKET_WINDOW, chitterAt, grab, type Thing } from "../src/sim/world";
import { BINS, BREAKER, BUTTON, CASH, CRANK, DESK, JUNCTION, LEVERS, MANHOLES, RIDE_BOXES, RING_PEG, STOCK, TILL, grabLabel } from "../src/sim/attractions";
import { BACKLOT, DUCKS, FENCE_PTS, boxes, inPlay, insidePark } from "../src/sim/level";
import { ZOO, inYard } from "../src/sim/zoo";
import { OWL } from "../src/sim/nightowl";
import { FEST } from "../src/sim/festival";

const THIN = process.env.FULL ? 1 : 5;
let fails = 0;
const check = (name: string, ok: boolean, info = "") => { console.log(`${ok ? "PASS" : "FAIL"} ${name} ${info}`); if (!ok) fails++; };
const NOBODY = { guest_count: 0, crowd_size: 0 };
/** A round with nobody about and the officers looking the other way. */
function fresh(over: Record<string, number> = NOBODY): GameState {
  const s = createState(1, over);
  step(s, [{ type: "start" }]);
  for (const g of s.w.guards) Object.assign(g, { x: 25, z: -30, mode: "pause", timer: 1e9, grace: [1e9, 1e9] });
  return s;
}
const run = (s: GameState, n: number, cmds: Command[] = []) => { for (let i = 0; i < n; i++) step(s, i ? [] : cmds); };
const put = (s: GameState, who: 0 | 1, x: number, z: number, o: object = {}) => Object.assign(s.raccoons[who], { x, z, y: 0, vx: 0, vy: 0, vz: 0, grounded: true, climb: null, launched: false, stun: 0, ...o });
/** One quiet round used over and over (making a new one for each of thousands of tries is slow). */
const lent = fresh();
function again(): GameState { lent.w.items = []; for (const k in lent.w.ev) (lent.w.ev as Record<string, number>)[k] = 0; lent.w.att.wiresLive = true; for (const r of lent.raccoons) Object.assign(r, { holding: null, sewer: null, ride: null, caught: false, stun: 0, climbs: 0, pushTicks: 0, edgeTicks: 0, jumpBuffer: 0, dx: 0, dz: 0, maxY: 0 }); lent.w.stack = null; return lent; }
const near = (p: { x: number; z: number }, q: { x: number; z: number }) => Math.hypot(p.x - q.x, p.z - q.z);

// ---- 1. A coat dropped by the ticket window can be picked up again ----
{
  let n = 0, got = 0, label = 0;
  for (const [bx, bz] of [[8, 20.95], [8, 21.4], [7.4, 21], [8.6, 21], [7, 21.2]]) for (let a = 0; a < 8; a++) {
    const s = fresh(); s.w.items = [];
    put(s, 0, bx, bz, { holding: "coat" }); put(s, 1, bx + 0.5, bz + 0.4); s.w.coins = 15;
    run(s, 1, [{ type: "stack", who: 1 }]);
    s.raccoons[0].facing = (a * Math.PI) / 4;
    run(s, 2, [{ type: "grab", who: 1 }]);
    if (!s.w.ticket) continue;
    run(s, 60, [{ type: "stack", who: 1 }]); // hop off: the coat falls in a heap
    const coat = s.w.items.find((i) => i.kind === "coat");
    if (s.w.stack || !coat) continue;
    n++;
    // Step up to it, on whichever side there's room.
    const at = Array.from({ length: 64 }, (_, k) => ({ x: coat.x + Math.sin(k * 2.4) * (0.1 + (k % 8) * 0.1), z: coat.z + Math.cos(k * 2.4) * (0.1 + (k % 8) * 0.1) })).find((p) => roomAt(p.x, p.z));
    if (!at) continue;
    put(s, 1, at.x, at.z);
    if (grabLabel(s.w, s.raccoons[1], s.t) === null) label++;
    run(s, 1, [{ type: "grab", who: 1 }]);
    if (s.raccoons[1].holding === "coat") got++;
  }
  check("hop off at the ticket window after buying: the coat can be picked up again", n >= 30 && got === n, `${got} of ${n}`);
  check("...and nothing else claims the Grab button there", label === n, `${label} of ${n}`);

  const s = fresh(); s.w.items = [{ id: 900, kind: "hat", x: TICKET_WINDOW.x, y: 0, z: TICKET_WINDOW.z + 0.5, vx: 0, vy: 0, vz: 0, flying: false, age: 0 }];
  put(s, 0, TICKET_WINDOW.x, TICKET_WINDOW.z + 0.5, { holding: "coat" }); put(s, 1, TICKET_WINDOW.x + 0.5, TICKET_WINDOW.z + 0.6); s.w.coins = 15;
  run(s, 1, [{ type: "stack", who: 1 }]); run(s, 1, [{ type: "grab", who: 1 }]);
  check("in the coat, buying the ticket still comes before something on the ground", s.w.ticket && s.raccoons[1].holding === null && s.w.coins === 0);
  const e = fresh(); e.w.items = [];
  put(e, 0, TICKET_WINDOW.x, TICKET_WINDOW.z + 0.5); run(e, 1, [{ type: "grab", who: 0 }]);
  check("with nothing there, the clerk still shrieks at a raccoon", e.w.ev.refused === 1);
}

// ---- 1b. The same everywhere: whatever is dropped on ground a raccoon can get to can be picked up from the same spot ----
{
  const s = fresh(), r = s.raccoons[0], w = s.w;
  const fixed = [BREAKER, BUTTON, CASH, CRANK, DESK, DUCKS, JUNCTION, LEVERS.brake, LEVERS.drop, RING_PEG, STOCK, TILL, TICKET_WINDOW, ...MANHOLES, ...Object.values(RIDE_BOXES),
    ZOO.lever, ZOO.bearGate, ZOO.yardGate, ZOO.penDoor, ZOO.poolGate, ZOO.clipboard, ZOO.vetCart, FEST.crank, FEST.fuse];
  let n = 0, close = 0; const lost: string[] = [];
  w.att.stock = 6; w.att.closed = 1e9; w.att.till = true; w.att.sewerOpen = true;
  for (const kind of ["coat", "hat", "keys", "keycard"] as Thing[]) for (const p of FLOOR) {
    const f = fixed.some((q) => near(p, q) < 2.6);
    if (!f && (Math.round(p.x * 20) + Math.round(p.z * 20)) % (5 * THIN)) continue; // everywhere near something fixed, and some of the rest
    for (let a = 0; a < 4; a++) {
      put(s, 0, p.x, p.z, { sewer: null, ride: null, holding: null, pockets: [], facing: (a * Math.PI) / 2 + 0.3 });
      const fx = p.x + Math.sin(r.facing) * 0.45, fz = p.z + Math.cos(r.facing) * 0.45;
      w.items = [{ id: 900, kind, x: fx, y: 0, z: fz, vx: 0, vy: 0, vz: 0, flying: false, age: 0 }];
      n++; if (f) close++;
      const label = grabLabel(w, r, s.t);
      grab(w, r, s.tick, s.t, s.raccoons);
      if ((r.holding !== kind && !(r.pockets as Thing[]).includes(kind)) || label !== null) lost.push(`${kind} at ${fx.toFixed(1)},${fz.toFixed(1)} (${label})`);
    }
  }
  check("coat, hat, keys and keycard can be picked up wherever they're dropped", lost.length === 0, `${n} spots (${close} near something fixed), ${lost.length} lost ${lost.filter((_, i) => i % Math.ceil(lost.length / 6) === 0).join("; ")}`);
}

// ---- 2. Nobody gets out of the world, whatever they jump off ----
{
  // Everything high enough to matter that stands within 9 m of the empty side: poles, wires, trees, roofs, walls.
  const tops: { x: number; z: number; y: number; id: string }[] = [];
  for (const b of boxes) {
    if (b.noStand || b.dyn || b.y1 < 1.8 || b.kind === "bound" || b.kind === "turnstile") continue;
    const pts = b.seg ? [0.1, 0.9].map((k) => ({ x: b.seg![0] + (b.seg![2] - b.seg![0]) * k, z: b.seg![1] + (b.seg![3] - b.seg![1]) * k })) : [{ x: b.x, z: b.z }];
    for (const p of pts) if (inPlay(p.x, p.z) && Array.from({ length: 16 }, (_, i) => i).some((i) => !inPlay(p.x + Math.sin((i * Math.PI) / 8) * 9, p.z + Math.cos((i * Math.PI) / 8) * 9))) tops.push({ ...p, y: b.y1, id: b.id });
  }
  let n = 0; const out = new Set<string>();
  for (const live of [true, false]) for (const [ti, p] of tops.entries()) for (let a = 0; a < 12; a++) for (const how of ["run", "jump"]) {
    if ((!live && !/wire|pole/.test(p.id)) || inPlay(p.x + Math.sin((a * Math.PI) / 6) * 9, p.z + Math.cos((a * Math.PI) / 6) * 9)) continue; // (only the leaps toward the empty side)
    if ((ti + a) % THIN && !/pole|ivy/.test(p.id)) continue;
    const s = again(); s.w.att.wiresLive = live; put(s, 1, 0, 9);
    put(s, 0, p.x, p.z, { y: p.y });
    const r = s.raccoons[0], dx = Math.sin((a * Math.PI) / 6), dz = Math.cos((a * Math.PI) / 6);
    n++;
    for (let i = 0, px = r.x, pz = r.z; i < 90; i++, px = r.x, pz = r.z) {
      step(s, [{ type: "move", who: 0, dx, dz, sprint: true }, ...(how === "jump" && i % 40 === 5 ? [{ type: "jump", who: 0 } as Command] : [])]);
      if (!inPlay(r.x, r.z) || (s.w.ev.splashes === 0 && Math.hypot(r.x - px, r.z - pz) > 1)) { out.add(p.id); break; }
    }
  }
  check("jumping off anything high near the empty side never leaves the park and its streets", out.size === 0 && n > 300, `${n} leaps from ${tops.length} spots; out from ${[...out].slice(0, 8).join(", ") || "none"}`);
  // The last resort, for anything that still gets out.
  let back = 0; const far = [[0, -36], [48, -27], [-20, -27], [-62, -20], [60, 70], [-27.2, -21.5], [36.2, -17]];
  for (const [x, z] of far) {
    const s = fresh(); put(s, 0, x, z); step(s);
    const r = s.raccoons[0];
    if (insidePark(r.x, r.z) && roomAt(r.x, r.z) && r.stun > 0 && !inYard(r.x, r.z)) back++;
  }
  check("a raccoon that got out anyway is put back in the park, dazed", back === far.length, `${back} of ${far.length}`);
  // Out on purpose is fine: the alley, the street and the houses.
  const s = fresh(); put(s, 0, 0, 41.5); run(s, 1);
  for (let i = 0; i < 300; i++) step(s, [{ type: "move", who: 0, dx: 0, dz: 1, sprint: true }]);
  check("...but the front gate still lets you out into the street", !insidePark(s.raccoons[0].x, s.raccoons[0].z) && s.raccoons[0].z > 45, `z ${s.raccoons[0].z.toFixed(1)}`);
}

// ---- 3. Thrown and dropped things stop at tall walls ----
{
  const s = fresh(), r = s.raccoons[0], w = s.w;
  /** Throw (or set down) the hat from here; where do they end up? */
  const toss = (x: number, z: number, facing: number, y = 0, type: "throw" | "grab" = "throw") => {
    w.items = []; s.raccoons[1].holding = "fish"; put(s, 1, 0, 9); put(s, 0, x, z, { y, facing, holding: "hat", sewer: null });
    step(s, [{ type, who: 0 }]);
    for (let i = 0; i < 150 && (w.items[0]?.flying ?? false); i++) { put(s, 0, 0, 12, { holding: "fish" }); step(s); }
    return w.items.find((i) => i.kind === "hat");
  };
  let n = 0, over = 0;
  FENCE_PTS.forEach((p, i) => {
    const q = FENCE_PTS[(i + 1) % FENCE_PTS.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]), mx = (p[0] + q[0]) / 2, mz = (p[1] + q[1]) / 2;
    let nx = -(q[1] - p[1]) / l, nz = (q[0] - p[0]) / l; if (insidePark(mx + nx, mz + nz)) { nx = -nx; nz = -nz; }
    const x = mx - nx * 1.2, z = mz - nz * 1.2;
    if (!insidePark(x, z) || !roomAt(x, z) || Math.hypot(mx, mz - 42.8) < 3) return; // (not through the open front gate)
    n++; const it = toss(x, z, Math.atan2(nx, nz));
    if (!it || (it.x - x) * nx + (it.z - z) * nz > 1.4) over++;
  });
  check("keys thrown at the fence stay inside", n > 100 && over === 0, `${over} of ${n} went through`);
  const o = BACKLOT.office, out = toss(o.at[0], o.at[1], 0)!;
  check("keys thrown at the office wall stay in the office", Math.abs(out.x - o.at[0]) < o.w / 2 && Math.abs(out.z - o.at[1]) < o.d / 2, `${out.x.toFixed(1)},${out.z.toFixed(1)}`);
  // From all over the ground: whatever's thrown or set down can be got at again.
  const bad: string[] = []; let k = 0, m = 0;
  for (const p of FLOOR) for (const type of ["throw", "grab"] as const) {
    if (k++ % (9 * THIN)) continue;
    const it = toss(p.x, p.z, k * 2.4, 0, type);
    if (!it) continue;
    m++; if (it.y < 0.3 && !floorNear(it.x, it.z, 0.9)) bad.push(`${type} from ${p.x.toFixed(1)},${p.z.toFixed(1)} to ${it.x.toFixed(1)},${it.y.toFixed(1)},${it.z.toFixed(1)}`);
  }
  check("wherever keys are thrown or set down, a raccoon can get to them", bad.length === 0 && m > 300, `${m} tosses, ${bad.length} lost ${bad.slice(0, 12).join("; ")}`);
  // Off the poles and roofs by the empty side.
  let lost = 0, h = 0;
  for (const b of boxes) if ((b.kind === "utility" || b.kind === "house" || b.kind === "tree") && inPlay(b.x, b.z)) for (let a = 0; a < 8; a++) {
    const it = toss(b.x, b.z, (a * Math.PI) / 4, b.y1); if (!it) continue;
    h++; if (!inPlay(it.x, it.z) || (it.y < 0.3 && !floorNear(it.x, it.z, 0.9)) || (it.y > 3.9 && it.y < 4.1 && !boxes.some((q) => (q.kind === "wire" || q.kind === "utility") && overlapsXZ(it.x, it.z, 1.05, q)))) { // (on top of the fence, with no wire to reach it from)
      lost++; if (process.env.V) console.log(b.id, a, it); }
  }
  check("...nor from up a pole, a tree or a roof", lost === 0 && h > 200, `${lost} of ${h}`);
  // The last resort.
  w.items = [["coat", 0, 0, -36], ["hat", 55, 0, 0], ["keys", -28, 4, -20], ["keycard", 20, 15, -3]].map(([kind, x, y, z], i) => ({ id: 800 + i, kind, x, y, z, vx: 0, vy: 0, vz: 0, flying: false, age: 0 })) as typeof w.items;
  put(s, 0, 0, 9); run(s, 70);
  const back = w.items.filter((i) => ["coat", "hat", "keys", "keycard"].includes(i.kind) && i.y === 0 && floorNear(i.x, i.z, 0.6));
  check("story items out of anyone's reach turn up on the nearest open ground", back.length === 4, w.items.map((i) => `${i.kind} ${i.x.toFixed(0)},${i.z.toFixed(0)}`).join("; "));
}

// ---- 4. A drop from the Night Owl's rail falls, whichever way you face ----
{
  let n = 0, up = 0, bins = 0, hit = 0;
  for (let k = 0; k < OWL.len; k += 0.75 * THIN) for (let a = 0; a < 16; a++) for (const off of [-0.4, 0, 0.4]) {
    const p = OWL.along(k), s = again(), x = p.x + p.nx * off, z = p.z + p.nz * off;
    put(s, 1, -37, 20); put(s, 0, x, z, { y: OWL.railY, holding: "corndog", facing: (a * Math.PI) / 8 });
    step(s, [{ type: "grab", who: 0, drop: true }]);
    n++; const it = s.w.items.find((i) => i.kind === "corndog")!;
    for (let i = 0; i < 40 && it.flying; i++) step(s);
    if (!it.flying && it.y > OWL.railY - 1) up++;
  }
  check("a snack dropped anywhere on the Night Owl's rail, facing any way, never stays up there", up === 0 && n > 500, `${up} of ${n} stayed`);
  for (let k = 0; k < OWL.len; k += 0.25) {
    const p = OWL.along(k); if (Math.hypot(p.x - BINS.x, p.z - BINS.z) > 2.8) continue;
    const s = fresh(); put(s, 1, -37, 20); put(s, 0, p.x, p.z, { y: OWL.railY, holding: "corndog", facing: Math.atan2(BINS.x - p.x, BINS.z - p.z) });
    step(s, [{ type: "grab", who: 0, drop: true }]); run(s, 90);
    bins++; if (s.w.pranks.skydrop >= 0) hit++;
  }
  check("bombs away works from all of the rail over the bins", hit === bins && bins > 8, `${hit} of ${bins}`);
}

// ---- 5. The keycard has its fair share of the space round the vet cart ----
{
  const s = fresh(), r = s.raccoons[0]; const n: Record<string, number> = {}; let wrong = 0;
  for (let x = ZOO.vetCart.x - 2.5; x < ZOO.vetCart.x + 2.5; x += 0.05) for (let z = ZOO.vetCart.z - 2; z < ZOO.vetCart.z + 2; z += 0.05) {
    if (!roomAt(x, z)) continue;
    put(s, 0, x, z, { holding: null, pockets: [] }); s.w.zoo.cardTaken = false; s.w.items = [];
    const l = grabLabel(s.w, r, s.t); if (!l) continue;
    n[l] = (n[l] ?? 0) + 1;
    grab(s.w, r, s.tick, s.t, s.raccoons);
    if (r.pockets[0] !== (l === "Keycard" ? "keycard" : "tag")) wrong++;
  }
  const share = n.Keycard / (n.Keycard + n["Ear tag"]);
  check("the keycard gets a fair share of the vet cart, the ear tags the rest", share > 0.35 && share < 0.6, `${(share * 100).toFixed(0)}%`);
  check("...and Grab does what the button says there", wrong === 0, `${wrong}`);
}

// ---- 6. Sliding along slanted and round walls ----
{
  /** Hold the stick this way from here; the position every tick. */
  const push = (x: number, z: number, dx: number, dz: number, n: number, sprint = false) => {
    const s = again(), r = s.raccoons[0]; put(s, 1, 0, 9); put(s, 0, x, z);
    const at: [number, number][] = [];
    for (let i = 0; i < n; i++) { step(s, [{ type: "move", who: 0, dx, dz, sprint }]); at.push([r.x, r.z]); }
    return { s, r, at };
  };
  for (const off of [30, 45, 60]) {
    const kept: number[] = [];
    for (const b of boxes.filter((q) => (q.kind === "fence" || q.kind === "backwall") && q.w > 2).filter((_, i) => i % THIN === 0)) for (const inward of [1, -1]) {
      const [ax, az, ex, ez] = b.seg!, nx = (-(ez - az) / b.w) * inward, nz = ((ex - ax) / b.w) * inward, x = b.x - nx * 0.7, z = b.z - nz * 0.7;
      if (!inPlay(x, z) || !roomAt(x, z)) continue;
      for (const sg of [1, -1]) {
        const tx = -nz * sg, tz = nx * sg, a = (off * Math.PI) / 180, { at } = push(x, z, nx * Math.cos(a) + tx * Math.sin(a), nz * Math.cos(a) + tz * Math.sin(a), 40);
        kept.push(((at[39][0] - at[19][0]) * tx + (at[39][1] - at[19][1]) * tz) / Math.sin(a)); // of the 1 m that stick would walk in these 20 ticks
      }
    }
    kept.sort((a, b) => a - b);
    const stops = kept.filter((k) => k < 0.05).length;
    check(`pushing at a slanted wall ${off} degrees off square slides along it`, kept.length > 30 && kept[kept.length >> 1] > 0.85 && stops / kept.length < 0.08, `median ${(kept[kept.length >> 1] * 100).toFixed(0)}% of the sideways speed, ${stops} of ${kept.length} stop dead`);
  }
  // Round things too: the bottom of the drop tower, a guest gate's turnstile and the lake shore are walls like any other.
  // Everywhere near a wall that isn't climbable, in any direction: no speeding up, no jitter, never into or through a wall.
  const walls = boxes.filter((b) => !b.climbable && !b.dyn && b.y1 > 0.3 && b.y0 < 0.6);
  let n = 0, fast = 0, shake = 0, inside = 0, crossed = 0; const ex: string[] = [];
  const inAt = (x: number, z: number, rad: number) => walls.some((b) => overlapsXZ(x, z, rad, b));
  FLOOR.forEach((p, i) => {
    if (i % (41 * THIN) || !inAt(p.x, p.z, 1.1) || Math.hypot(p.x - 15, p.z - 4) < 5) return; // (the merry-go-round carries you round)
    for (let a = 0; a < 8; a++) {
      const ang = (a * Math.PI) / 4 + i * 0.37, sprint = a % 2 === 0, { r, s, at } = push(p.x, p.z, Math.sin(ang), Math.cos(ang), 75, sprint);
      if (r.climbs || s.w.ev.splashes || s.w.ev.bonks || r.ride || r.maxY > 0.35) continue;
      n++;
      const most = (sprint ? s.t.raccoon_sprint_speed : s.t.raccoon_walk_speed) / 60 + 1e-4;
      let turns = 0;
      at.forEach(([x, z], k) => {
        if (!k) return;
        const vx = x - at[k - 1][0], vz = z - at[k - 1][1];
        if (Math.hypot(vx, vz) > most) fast++;
        if (inAt(x, z, 0.34)) inside++;
        if (inAt(at[k - 1][0] + vx / 2, at[k - 1][1] + vz / 2, 0.3)) crossed++;
        if (k > 40 /* settled */) { const ux = at[k - 1][0] - at[k - 2][0], uz = at[k - 1][1] - at[k - 2][1]; if (ux * vx + uz * vz < -1e-7) turns++; }
      });
      if (turns > 2) { shake++; ex.push(`${p.x.toFixed(1)},${p.z.toFixed(1)} toward ${((ang * 180) / Math.PI % 360).toFixed(0)}: ${turns}`); }
    }
  });
  check("...never faster than walking or running", n > 150 && fast === 0, `${n} pushes`);
  check("...never into a wall or through it", inside === 0 && crossed === 0, `${inside} ${crossed}`);
  check("...without shaking", shake === 0, `${shake} ${ex.slice(0, 5).join("; ")}`);
  // Climbing is as it was: square on or at an angle, pushing at something climbable climbs it, without drifting along it first.
  let climbed = 0, m = 0, drift = 0;
  for (const b of boxes.filter((q) => q.kind === "ivy" || q.kind === "bearrail" || q.kind === "poolwall")) for (const inward of [1, -1]) for (const off of [0]) {
    const [ax, az, ex2, ez] = b.seg!, nx = (-(ez - az) / b.w) * inward, nz = ((ex2 - ax) / b.w) * inward, gap = b.th! / 2 + 0.36, x = b.x - nx * gap, z = b.z - nz * gap;
    if (b.w < 1.2 || !inPlay(x, z) || !roomAt(x, z)) continue;
    const a = (off * Math.PI) / 180, dx = nx * Math.cos(a) - nz * Math.sin(a), dz = nz * Math.cos(a) + nx * Math.sin(a), s = again(), r = s.raccoons[0];
    put(s, 0, x, z); m++;
    let hold = 0; while (hold < 60 && !r.climbs) { step(s, [{ type: "move", who: 0, dx, dz }]); hold++; }
    if (r.climbs && hold <= Math.ceil(s.t.climb_hold_time * 60) + 3) climbed++;
    drift = Math.max(drift, Math.hypot(r.x - x, r.z - z));
  }
  check("pushing at something climbable climbs it after climb_hold_time", climbed === m && m > 40, `${climbed} of ${m}; moved at most ${drift.toFixed(2)} m along it first`);
}

// ---- 7. Small things ----
{
  // A snack beside the sold-out crate can be picked up.
  const s = fresh(); s.w.att.stock = 0; s.w.att.restock = 5000;
  put(s, 0, STOCK.x + 0.2, STOCK.z - 0.8);
  check("the empty crate says it's sold out", grabLabel(s.w, s.raccoons[0], s.t) === "Sold out");
  s.w.items = [{ id: 900, kind: "corndog", x: STOCK.x + 0.3, y: 0, z: STOCK.z - 0.9, vx: 0, vy: 0, vz: 0, flying: false, age: 0 }];
  check("...unless there's a snack lying beside it", grabLabel(s.w, s.raccoons[0], s.t) === null);
  run(s, 1, [{ type: "grab", who: 0 }]);
  check("...which Grab picks up", s.raccoons[0].holding === "corndog");

  // Rescued from the sack: on open ground on the officer's side of any wall, wherever she stands.
  let n = 0, stuck = 0, through = 0; const u = again(), r = u.raccoons[0];
  const spots = [...FLOOR.filter((p) => insidePark(p.x, p.z) && !roomAt(p.x, p.z, 1.1))].filter((_, i) => i % (7 * THIN) === 0);
  for (const p of spots) for (let a = 0; a < 4; a++) {
    again(); put(u, 0, p.x, p.z, { caught: true }); put(u, 1, p.x, p.z + 1.2, { lastChitterTick: -1e9 });
    const g = u.w.guards[0]; Object.assign(g, { x: p.x, z: p.z, facing: (a * Math.PI) / 2 + 0.4, mode: "bag", target: 0, timer: 100 });
    chitterAt(u.w, u.raccoons[1], u.t, u.tick, u.raccoons);
    if (r.caught) continue;
    n++; if (!roomAt(r.x, r.z, 0.33) && Math.hypot(r.x - p.x, r.z - p.z) > 0.01) stuck++;
    if (boxes.some((b) => !b.dyn && b.y1 > 1.5 && b.y0 < 0.6 && overlapsXZ((r.x + p.x) / 2, (r.z + p.z) / 2, 0.05, b))) through++;
  }
  check("a raccoon freed from the sack never lands inside or behind something", n > 1000 && stuck === 0 && through === 0, `${n} rescues, ${stuck} inside something, ${through} through a wall`);

  // Climb everything there is: you never end up inside a wall. (The easternmost house used to put you in the boundary.)
  let m = 0; const bad = new Set<string>();
  for (const b of boxes) {
    if (!b.climbable || b.dyn || b.seg || b.y0 > 0.6 || b.y1 > 4.7 || !inPlay(b.x, b.z)) continue;
    for (let a = 0; a < 16; a++) {
      const y = b.y1 > u.t.climb_reach ? b.y1 - 1.5 : 0;
      const dx = Math.sin((a * Math.PI) / 8), dz = Math.cos((a * Math.PI) / 8); let d = 0;
      while (d < 8 && overlapsXZ(b.x - dx * d, b.z - dz * d, 0.36, b)) d += 0.05;
      if (!inPlay(b.x - dx * d, b.z - dz * d) || boxes.some((q) => !q.dyn && q.y1 > y + 0.3 && q.y0 < y + 0.6 && overlapsXZ(b.x - dx * d, b.z - dz * d, 0.35, q))) continue;
      again(); u.w.att.wiresLive = false; put(u, 1, 0, 9); put(u, 0, b.x - dx * d, b.z - dz * d, { y, climb: null });
      for (let i = 0; i < 110 && !(r.climbs && !r.climb); i++) step(u, [{ type: "move", who: 0, dx, dz }, ...(i % 30 === 3 || y ? [{ type: "jump", who: 0 } as Command] : [])]);
      if (!r.climbs || r.climb) continue;
      m++;
      const w = boxes.find((q) => !q.climbable && !q.dyn && q.y1 > r.y + 0.3 && q.y0 < r.y + 0.6 && overlapsXZ(r.x, r.z, 0.3, q));
      if (w) bad.add(`${b.id} in ${w.id}`);
    }
  }
  // The houses too, up the front and the back by each end, pushing outward.
  for (const b of boxes.filter((q) => q.kind === "house")) for (const e of [-1, 1]) for (const f of [-1, 1]) {
    again(); put(u, 1, 0, 9); put(u, 0, b.x + e * (b.w / 2 - 0.7), b.z - f * (b.d / 2 + 0.36), { y: b.y1 - 1.5 });
    for (let i = 0; i < 90 && !(r.climbs && !r.climb); i++) step(u, [{ type: "move", who: 0, dx: e * 0.7, dz: f * 0.7 }, ...(i === 1 ? [{ type: "jump", who: 0 } as Command] : [])]);
    if (!r.climbs || r.climb) continue;
    m++; const w = boxes.find((q) => q.kind === "bound" && overlapsXZ(r.x, r.z, 0.3, q)); if (w) bad.add(`${b.id} in ${w.id}`);
  }
  check("climbing something never leaves you inside a wall", m > 500 && bad.size === 0, `${m} climbs ${[...bad].join(", ")}`);
}
{ // Mr. Pembrook, lured to a noise past the carousel: the straight way grazes it, and he shuffled on the spot for good
  const s = createState(1); step(s, [{ type: "start" }]); const o = s.w.owner; let k = 0;
  Object.assign(o, { x: 5.225, z: 1.579, mode: "lured", tx: 11.17, tz: 3.66, arrived: false, timer: 360, path: [], navTick: 0, stuck: 0 });
  while (!o.arrived && k < 3600) { step(s); k++; }
  check("somebody whose straight way just grazes a wall still gets there", o.arrived && k < 900, `(${(k / 60).toFixed(1)} s)`);
}
void CLASSIC;

if (fails) { console.log(`\n${fails} FAILED`); process.exit(1); }
console.log("\nALL PASSED");
