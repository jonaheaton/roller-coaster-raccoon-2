// The cleanup crew (docs/LIVING-PARK-1.md): people who walk to the messes (messes.ts) and fix them. Built so far: Pat, the
// food court's janitor. The others (Mo, Gus, Ines) are a line each in CREW when their messes are built.
// They aren't guards: they grumble at raccoons and never catch or report one. They never touch the raccoons' things.
// Runs on the host only, and never uses the world's random numbers, so the rest of the round plays out the same.
import { type Carrier, type Line, type Nav, type World, OPERATOR, clearWalk, disguised, dist, navTo, turnToward } from "./world";
import { FOOD_COURT, hiddenFrom, inFoodCourt } from "./attractions";
import { insidePark } from "./level";
import { type Mess, type MessKind, MESSES, finishing } from "./messes";
import { walkerClear } from "./geom";
import { fatan2, fcos, fsin } from "./fmath";
import type { Tunables } from "./tunables";

export type WorkerMode = "route" | "pause" | "go" | "work" | "wait" | "look" | "slip" | "gaze"; // wait: at the edge of the roped-off food court; gaze: fireworks
export type Worker = Nav & {
  id: number; // index into CREW
  mode: WorkerMode;
  leg: number; // which stop of the route they're heading for (or at)
  timer: number; // ticks left in pause, look, slip
  job: number; // the mess they've taken on (its id), -1 if none
  tx: number; tz: number; // look: at what; wait: where
  stuck: number; px: number; pz: number;
  say: Line; hush: number; // what they're saying; ticks before they grumble at a raccoon again
};
type P = { x: number; z: number };
type Lines = { spot: string; done: string; waiting: string; slip: string; gaze: string; look: string; grumble: string[]; busy: string[]; coat: string };
export type WorkerSpec = {
  name: string;
  fixes: MessKind[]; first?: MessKind; // the messes they can fix, and one they always do first
  route: P[]; // with nothing to do they potter from one to the next, and round again
  lines: Lines;
};
export const CREW: WorkerSpec[] = [
  { name: "Pat", fixes: ["litter", "ketchup", "popcorn"], first: "litter",
    // The entry plaza, the food court's tables, round the west side of the snack stand, the path by the lake, and back.
    route: [{ x: 0, z: 18 }, { x: -9, z: 16.4 }, { x: -15, z: 15.8 }, { x: -18, z: 7.5 }, { x: -15, z: 15.8 }, { x: -9, z: 16.4 }],
    lines: {
      spot: "Oh, for crying out loud.", done: "There. Spotless.", waiting: "I'm not going in THERE.", slip: "WHOA!", gaze: "Who sweeps THAT up?", look: "What now?",
      grumble: ["I've got my eye on you.", "Shoo! I just did this bit."], busy: ["Not on my clean floor!", "Was this YOU?", "Paws OFF."], coat: "Mind the wrappers, sir.",
    } },
];

export const createCrew = (): Worker[] => CREW.map(({ route: [p] }, id) => ({
  id, x: p.x, z: p.z, facing: 0, mode: "pause", leg: 0, timer: 60, job: -1, tx: 0, tz: 0, stuck: 0, px: 0, pz: 0, say: { text: "", until: 0 }, hush: 0,
  ex: 0, ez: 0, esc: 0, path: [], goalX: 0, goalZ: 0, navTick: 0, direct: true,
}));

const speak = (c: Worker, text: string, tick: number, t: Tunables, secs = 2.2) => { c.say = { text, until: tick + Math.round(secs * t.ticksPerSecond) }; };
function setMode(c: Worker, mode: WorkerMode, timer = 0) { c.mode = mode; c.timer = timer; c.stuck = 0; c.path = []; c.navTick = 0; c.esc = 0; }
/** Back to whatever they were doing. */
const resume = (c: Worker) => setMode(c, c.job >= 0 ? "go" : "route");

/** Down they go: something slippery underfoot (world.ts slipCheck). */
export function slipWorker(c: Worker, tick: number, t: Tunables) {
  setMode(c, "slip", Math.round(t.slip_time * t.ticksPerSecond));
  speak(c, CREW[c.id].lines.slip, tick, t, 1.6);
}
/** A chitter: anyone in earshot stops and looks round for it. */
export function crewHears(w: World, x: number, z: number, tick: number, t: Tunables) {
  for (const c of w.crew) {
    if (c.mode === "slip" || c.mode === "gaze" || dist(c.x, c.z, x, z) > t.chitter_radius) continue;
    setMode(c, "look", Math.round(t.crew_look_time * t.ticksPerSecond)); c.tx = x; c.tz = z;
    speak(c, CREW[c.id].lines.look, tick, t, t.crew_look_time);
  }
}

export function stepCrew(w: World, raccoons: Carrier[], tick: number, t: Tunables) {
  for (const c of w.crew) stepWorker(w, c, raccoons, tick, t);
}

/** Something for this worker to do: their first choice if it's there, otherwise the nearest. */
function pickJob(w: World, c: Worker, t: Tunables): Mess | undefined {
  const { fixes, first } = CREW[c.id], near = (m: Mess) => dist(c.x, c.z, m.x, m.z);
  return w.messes.list.filter((m) => m.by < 0 && fixes.includes(m.kind) && (m.known || near(m) <= t.crew_notice_radius))
    .sort((a, b) => +(b.kind === first) - +(a.kind === first) || near(a) - near(b) || a.id - b.id)[0];
}

/** Somewhere to stand just outside the roped-off food court: the nearest spot they can walk straight to, if there is one. */
function edgeSpot(c: Worker): P {
  let best = { x: c.x, z: c.z }, bd = Infinity;
  for (let i = 0; i < 24; i++) {
    const a = (i * Math.PI) / 12, x = FOOD_COURT.x + fsin(a) * (FOOD_COURT.r + 0.8), z = FOOD_COURT.z + fcos(a) * (FOOD_COURT.r + 0.8);
    if (!walkerClear(x, z, 0.3) || !insidePark(x, z)) continue;
    const d = dist(c.x, c.z, x, z) + (clearWalk(c.x, c.z, x, z) ? 0 : 20);
    if (d < bd) { bd = d; best = { x, z }; }
  }
  return best;
}

function stepWorker(w: World, c: Worker, raccoons: Carrier[], tick: number, t: Tunables) {
  const tps = t.ticksPerSecond, { route, lines } = CREW[c.id], face = (x: number, z: number, k = 0.1) => { c.facing = turnToward(c.facing, fatan2(x - c.x, z - c.z), k); };
  const go = (x: number, z: number, speed = t.crew_walk_speed) => {
    const there = navTo(c, x, z, speed, tps);
    if (dist(c.x, c.z, c.px, c.pz) < (speed / tps) * 0.6) c.stuck++; else c.stuck = 0;
    c.px = c.x; c.pz = c.z;
    if (c.stuck > 0 && c.stuck % tps === 0) { c.path = []; c.navTick = 0; } // look for another way
    return there;
  };
  if (w.finale >= 0) { face(OPERATOR.x, OPERATOR.z - 8, 0.05); setMode(c, "pause", tps); return; } // everyone stares at the coaster
  if (c.hush > 0) c.hush--;

  if (c.mode === "slip") { if (--c.timer <= 0) resume(c); return; }
  // Fireworks: up goes the chin, and the broom stops.
  if (w.fest.fireworks > 0) { if (c.mode !== "gaze") { setMode(c, "gaze"); speak(c, lines.gaze, tick, t, 3); } return; }
  if (c.mode === "gaze") resume(c);

  // The job's gone: finished, or it cleared by itself.
  let m = c.job >= 0 ? w.messes.list.find((q) => q.id === c.job) : undefined;
  if (c.job >= 0 && !m) { if (c.mode === "work") speak(c, lines.done, tick, t); c.job = -1; if (c.mode !== "look") setMode(c, "pause", 2 * tps); }

  // Raccoons get a piece of their mind, and that's all they get.
  if (c.hush === 0) {
    const r = raccoons.find((q) => !q.caught && q.y < 1.6 && dist(q.x, q.z, c.x, c.z) < t.crew_grumble_radius && !hiddenFrom(q, c.x, c.z, t));
    if (r) { const list = c.job >= 0 ? lines.busy : lines.grumble; speak(c, disguised(w, r.id) ? lines.coat : list[Math.floor(tick / tps / t.crew_grumble_gap) % list.length], tick, t); c.hush = Math.round(t.crew_grumble_gap * tps); }
  }

  if (c.mode === "look") { face(c.tx, c.tz, 0.15); if (--c.timer <= 0) resume(c); return; }

  // Something to do?
  if (c.job < 0 && (m = pickJob(w, c, t))) {
    c.job = m.id; m.by = c.id; m.known = true;
    setMode(c, "look", Math.round(t.crew_look_time * tps)); c.tx = m.x; c.tz = m.z; speak(c, lines.spot, tick, t);
    return;
  }

  // The food court is roped off: nobody goes in, and whoever's in there comes out.
  const goal = m ?? route[c.leg];
  if (w.att.closed > 0 && (inFoodCourt(goal.x, goal.z) || inFoodCourt(c.x, c.z)) && dist(c.x, c.z, FOOD_COURT.x, FOOD_COURT.z) < FOOD_COURT.r + 3) {
    if (c.mode !== "wait") { setMode(c, "wait"); const e = edgeSpot(c); c.tx = e.x; c.tz = e.z; }
    if (go(c.tx, c.tz)) { face(FOOD_COURT.x, FOOD_COURT.z); c.stuck = 0; if (++c.timer % (8 * tps) === 1) speak(c, lines.waiting, tick, t, 3); }
    return;
  }
  if (c.mode === "wait") resume(c);

  if (m) {
    const { spots, finish } = MESSES[m.kind]!;
    if (c.mode !== "work") {
      if (go(spots[0].x, spots[0].z) || dist(c.x, c.z, m.x, m.z) < 1) setMode(c, "work");
      return;
    }
    // Working their way round it, a few seconds in each spot.
    m.work++;
    const p = finish && finishing(m, t) ? finish : spots[Math.floor(m.work / (t.crew_spot_time * tps)) % spots.length];
    if (dist(c.x, c.z, p.x, p.z) > 0.15) go(p.x, p.z, t.crew_walk_speed * 0.5); else { c.stuck = 0; if (finish && p === finish) face(p.x, p.z - 1); }
    return;
  }

  if (c.mode === "pause") { if (--c.timer <= 0) { c.leg = (c.leg + 1) % route.length; setMode(c, "route"); } return; }
  c.mode = "route";
  if (go(goal.x, goal.z) || c.stuck > 3 * tps) setMode(c, "pause", Math.round(t.crew_pause_time * tps));
}
