// Regression tests for the bugs the robot playtest lab found (2026-12-24). Run: npx tsx tests/fixes.test.ts
import { createState, step, type Command, type GameState } from "../src/sim/state";
import { CLASSIC } from "./classic";
import { FLOOR, roomAt } from "./floor";
import { TICKET_WINDOW, grab, type Thing } from "../src/sim/world";
import { BREAKER, BUTTON, CASH, CRANK, DESK, JUNCTION, LEVERS, MANHOLES, RIDE_BOXES, RING_PEG, STOCK, TILL, grabLabel } from "../src/sim/attractions";
import { DUCKS, boxes, inPlay, insidePark } from "../src/sim/level";
import { ZOO, inYard } from "../src/sim/zoo";
import { FEST } from "../src/sim/festival";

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
    if (!f && (Math.round(p.x * 20) + Math.round(p.z * 20)) % 5) continue; // everywhere near something fixed, and a fifth of the rest
    for (let a = 0; a < 4; a++) {
      put(s, 0, p.x, p.z, { sewer: null, ride: null, holding: null, facing: (a * Math.PI) / 2 + 0.3 });
      const fx = p.x + Math.sin(r.facing) * 0.45, fz = p.z + Math.cos(r.facing) * 0.45;
      w.items = [{ id: 900, kind, x: fx, y: 0, z: fz, vx: 0, vy: 0, vz: 0, flying: false, age: 0 }];
      n++; if (f) close++;
      const label = grabLabel(w, r, s.t);
      grab(w, r, s.tick, s.t, s.raccoons);
      if (r.holding !== kind || label !== null) lost.push(`${kind} at ${fx.toFixed(1)},${fz.toFixed(1)} (${label})`);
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
  for (const live of [true, false]) for (const p of tops) for (let a = 0; a < 12; a++) for (const how of ["run", "jump"]) {
    if ((!live && !/wire|pole/.test(p.id)) || inPlay(p.x + Math.sin((a * Math.PI) / 6) * 9, p.z + Math.cos((a * Math.PI) / 6) * 9)) continue; // (only the leaps toward the empty side)
    const s = fresh(); s.w.att.wiresLive = live; s.w.items = []; put(s, 1, 0, 9);
    put(s, 0, p.x, p.z, { y: p.y });
    const r = s.raccoons[0], dx = Math.sin((a * Math.PI) / 6), dz = Math.cos((a * Math.PI) / 6);
    n++;
    for (let i = 0, px = r.x, pz = r.z; i < 90; i++, px = r.x, pz = r.z) {
      step(s, [{ type: "move", who: 0, dx, dz, sprint: true }, ...(how === "jump" && i % 40 === 5 ? [{ type: "jump", who: 0 } as Command] : [])]);
      if (!inPlay(r.x, r.z) || (s.w.ev.splashes === 0 && Math.hypot(r.x - px, r.z - pz) > 1)) { out.add(p.id); break; }
    }
  }
  check("jumping off anything high near the empty side never leaves the park and its streets", out.size === 0 && n > 500, `${n} leaps from ${tops.length} spots; out from ${[...out].slice(0, 8).join(", ") || "none"}`);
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
void CLASSIC;

if (fails) { console.log(`\n${fails} FAILED`); process.exit(1); }
console.log("\nALL PASSED");
