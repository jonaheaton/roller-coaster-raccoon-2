// The cleanup crew (docs/LIVING-PARK-1.md): people who walk to the messes (messes.ts) and fix them. The
// janitors are Pat (food court) and Mo (the rest of the park), the mechanics Gus and Ines.
// They aren't guards: they grumble at raccoons and never catch or report one. They never touch the raccoons' things.
// Runs on the host only, and never uses the world's random numbers, so the rest of the round plays out the same.
import { type Carrier, type Line, type Nav, type World, OPERATOR, clearWalk, disguised, dist, dropFood, navTo, turnToward } from "./world";
import { FOOD_COURT, grabLabel, hiddenFrom, inFoodCourt } from "./attractions";
import { insidePark } from "./level";
import { standUp, untidy } from "./props";
import { type Mess, MESSES, finishing, slickAt, sourceOf } from "./messes";
import { walkerClear } from "./geom";
import { fatan2, fcos, fsin } from "./fmath";
import type { Tunables } from "./tunables";

export type WorkerMode = "route" | "pause" | "go" | "work" | "wait" | "look" | "slip" | "gaze" | "fetch" | "after"; // fetch: going back for the cart or the toolbox; after: chasing whoever took the toolbox; wait: at the edge of the roped-off food court; gaze: fireworks
export type Worker = Nav & {
  id: number; // index into CREW
  mode: WorkerMode;
  leg: number; // which stop of the route they're heading for (or at)
  timer: number; // ticks left in pause, look, slip
  job: number; // the mess they've taken on (its id), -1 if none
  tx: number; tz: number; // look: at what; wait: where
  stuck: number; px: number; pz: number;
  cart: { x: number; z: number; facing: number } | null; // where they've left their cart (null: pushing it, or they haven't got one)
  box: number; // a mechanic's toolbox: the item it is while it's on the ground, else -1 (in hand, or hasn't got one) or GONE
  soap: boolean; // there's soap on their cart (or there would be, if they had one)
  seek: number; // ticks left of looking for a stolen toolbox
  say: Line; hush: number; // what they're saying; ticks before they grumble at a raccoon again
};
type P = { x: number; z: number };
type Lines = { spot: string; done: string; waiting: string; slip: string; gaze: string; look: string; grumble: string[]; busy: string[]; coat: string; call: string; robbed?: string; back?: string; spare?: string; soap?: string };
export type WorkerSpec = {
  name: string;
  route: P[]; // with nothing to do they potter from one to the next, and round again
  cart?: boolean; // pushes a cart, and leaves it a few steps off while working
  tools?: boolean; // puts a toolbox down to work, and can't work once it's gone
  lines: Lines; // call: seeing a mess that's a colleague's job, and the colleague's free
};
/** In this order (messes.ts says whose job each mess is: PAT, MO, GUS, INES). */
export const CREW: WorkerSpec[] = [
  { name: "Pat",
    // The entry plaza, the food court's tables, round the west side of the snack stand, the path by the lake, and back.
    route: [{ x: 0, z: 18 }, { x: -9, z: 16.4 }, { x: -15, z: 15.8 }, { x: -18, z: 7.5 }, { x: -15, z: 15.8 }, { x: -9, z: 16.4 }],
    lines: {
      spot: "Oh, for crying out loud.", done: "There. Spotless.", waiting: "I'm not going in THERE.", slip: "WHOA!", gaze: "Who sweeps THAT up?", look: "What now?",
      grumble: ["I've got my eye on you.", "Shoo! I just did this bit."], busy: ["Not on my clean floor!", "Was this YOU?", "Paws OFF."], coat: "Mind the mess, sir.", call: "MO! One for you!",
    } },
  { name: "Mo", cart: true,
    // North-west of the fountain (where the closet will be), then the lakeside path down to the plaza and back.
    route: [{ x: -6, z: -6 }, { x: -2, z: 0.1 }, { x: -4.9, z: 3 }, { x: -7.7, z: 6.3 }, { x: -4.9, z: 3 }, { x: -2, z: 0.1 }],
    lines: {
      spot: "Aw, man. Again?", done: "Good as new. Ish.", waiting: "Nope. I'll wait.", slip: "Not agaaain!", gaze: "Whoa. Sparkly.", look: "Hm? Who's there?",
      grumble: ["Hey, little fella. No.", "Easy on the paintwork."], busy: ["Dude. I'm mopping.", "Go play somewhere dry.", "You did this, huh."], coat: "Mind the wet, sir.", call: "Paaat! Bins!", soap: "Hey! My soap!",
    } },
  { name: "Gus", tools: true,
    // Up and down by the bumper cars (the workshop isn't built).
    route: [{ x: 16.5, z: -11.6 }, { x: 20, z: -12 }, { x: 16.5, z: -11.6 }, { x: 9.6, z: -11.9 }],
    lines: {
      spot: "Well, there's yer problem.", done: "Purrs like a kitten.", waiting: "Not my department.", slip: "Me back!", gaze: "Seen better wiring.", look: "Who's rattlin'?",
      grumble: ["Don't touch nothin'.", "I know what you're thinkin'."], busy: ["Hands off me spanners!", "Who does this?!", "Don't. Even. Look at it."], coat: "Stand clear, guv.", call: "One for you!",
      robbed: "OI! ME TOOLBOX!", back: "Gimme that!", spare: "Hmph. Good job I've a spare.",
    } },
  { name: "Ines", tools: true,
    // Round the south side of the carousel.
    route: [{ x: 12.9, z: 11.1 }, { x: 16, z: 11.5 }, { x: 22, z: 10 }, { x: 16, z: 11.5 }],
    lines: {
      spot: "Ha! Leave it to me.", done: "Ta-daaa!", waiting: "Rats? Nope. Nope nope nope.", slip: "Whoopsie!", gaze: "Ooh, magnesium!", look: "Hello?",
      grumble: ["I can see your tail.", "Cute. Still no."], busy: ["Careful, I've got a pole!", "Not helping!", "Go chew something else."], coat: "Lovely hat, sir!", call: "GUS! Water!",
      robbed: "Hey! My spanners!", back: "Yoink!", spare: "Always pack two.",
    } },
];

export const createCrew = (): Worker[] => CREW.map(({ route: [p] }, id) => ({
  id, x: p.x, z: p.z, facing: 0, mode: "pause", leg: 0, timer: 60, job: -1, tx: 0, tz: 0, stuck: 0, px: 0, pz: 0, cart: null, box: -1, soap: true, seek: 0, say: { text: "", until: 0 }, hush: 0,
  ex: 0, ez: 0, esc: 0, path: [], goalX: 0, goalZ: 0, navTick: 0, direct: false,
}));

const speak = (c: Worker, text: string, tick: number, t: Tunables, secs = 2.2) => { c.say = { text, until: tick + Math.round(secs * t.ticksPerSecond) }; };
function setMode(c: Worker, mode: WorkerMode, timer = 0) { c.mode = mode; c.timer = timer; c.stuck = 0; c.path = []; c.navTick = 0; c.esc = 0; c.direct = false; }
/** Back to whatever they were doing. */
const resume = (c: Worker) => setMode(c, c.job < 0 ? "route" : c.seek > 0 ? "after" : "go");
/** box: somebody has it. */
export const GONE = -2;
/** Put the toolbox down within a step or two, where a raccoon can get at it and Grab there would mean the toolbox and nothing else. */
function putDownTools(w: World, c: Worker, t: Tunables) {
  let at = { x: c.x, z: c.z };
  search: for (const d of [1.3, 1.7, 2.1, 0.9]) for (let k = 0; k < 12; k++) {
    const a = c.facing + 2.2 + (k * Math.PI) / 6, x = c.x + fsin(a) * d, z = c.z + fcos(a) * d;
    if (!walkerClear(x, z, 0.35) || !clearWalk(c.x, c.z, x, z)) continue;
    if (pawsFree(w, x, z, t)) { at = { x, z }; break search; }
  }
  dropFood(w, "toolbox", at.x, 0, at.z, 0, 0, 0, false);
  c.box = w.items[w.items.length - 1].id;
}
/** A raccoon that isn't there, to ask what Grab would do at a spot. */
const nobody = (x: number, z: number) => ({ id: -1, x, y: 0, z, facing: 0, vx: 0, vy: 0, vz: 0, grounded: true, climb: null, holding: null, pockets: [], caught: false, stun: 0, lastChitterTick: 0, chitters: 0, dx: 0, dz: 0, airTicks: 0, ride: null, sewer: null, landV: 0, landTick: -1, launched: false, gas: false, wear: false, left: 0, misT: 0, misK: "" });
/** Would Grab do nothing else at this spot or right around it? */
const pawsFree = (w: World, x: number, z: number, t: Tunables) => [0, 1, 2, 3, 4].every((q) => grabLabel(w, nobody(x + (q ? fsin(q * 1.57) * 0.6 : 0), z + (q ? fcos(q * 1.57) * 0.6 : 0)), t) === null);
/** How far in front of them a janitor's cart rolls. */
export const CART_AHEAD = 0.85;
/** Let go of the cart: behind them, on open dry ground a few steps off, or else right where it is. */
function parkCart(w: World, c: Worker, t: Tunables, here = false) {
  if (!CREW[c.id].cart || c.cart) return;
  let at = { x: c.x + fsin(c.facing) * CART_AHEAD, z: c.z + fcos(c.facing) * CART_AHEAD };
  if (!here) search: for (const d of [2, 2.6, 1.5]) for (const turn of [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8]) {
    const a = c.facing + Math.PI + turn, x = c.x + fsin(a) * d, z = c.z + fcos(a) * d;
    if (walkerClear(x, z, 0.3) && clearWalk(c.x, c.z, x, z) && !slickAt(w, x, z, t) && pawsFree(w, x, z, t)) { at = { x, z }; break search; }
  }
  c.cart = { ...at, facing: c.facing };
}

/** Down they go: something slippery underfoot (world.ts slipCheck). */
/** Somebody's had the soap off their cart: a word about it, if they're near enough to see. */
export function soapGone(c: Worker, r: P, tick: number, t: Tunables) {
  const { soap } = CREW[c.id].lines;
  if (soap && c.mode !== "slip" && dist(c.x, c.z, r.x, r.z) < t.crew_notice_radius) { speak(c, soap, tick, t); c.hush = Math.round(4 * t.ticksPerSecond); }
}
export function slipWorker(w: World, c: Worker, tick: number, t: Tunables) {
  parkCart(w, c, t, true); // (it rolls on without them)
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

/** Something for this worker to do: the nearest mess they know of that's theirs. Each kind has somebody whose job it is first
 *  (Pat the bins, Mo the ketchup, Ines the balloons; a ride's power box is for whichever mechanic is nearer); the other takes it only if that one's busy, and otherwise gives them a shout. */
function pickJob(w: World, c: Worker, tick: number, t: Tunables): Mess | undefined {
  const near = (m: Mess) => dist(c.x, c.z, m.x, m.z);
  return w.messes.list.filter((m) => {
    const { who, told, nearest, starts } = MESSES[m.kind]!, me = who.indexOf(c.id);
    if (starts && m.age < t[starts] * t.ticksPerSecond) return false;
    if (m.by >= 0 || me < 0 || !(m.known || (!told && near(m) <= t.crew_notice_radius))) return false;
    const idle = (k: number) => w.crew[k] && w.crew[k].job < 0 && w.crew[k].box < 0 && w.crew[k].mode !== "slip";
    if (nearest) return !who.some((k) => k !== c.id && idle(k) && dist(w.crew[k].x, w.crew[k].z, m.x, m.z) < near(m) - (k < c.id ? 0 : 1e-9));
    const free = who.slice(0, me).some(idle);
    if (free && !m.known) { m.known = true; speak(c, CREW[c.id].lines.call, tick, t); }
    return !free;
  }).sort((a, b) => near(a) - near(b) || a.id - b.id)[0];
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
    const there = navTo(c, x, z, speed, tps, true);
    if (dist(c.x, c.z, c.px, c.pz) < (speed / tps) * 0.6) c.stuck++; else c.stuck = 0;
    c.px = c.x; c.pz = c.z;
    if (c.stuck > 0 && c.stuck % tps === 0) { c.path = []; c.navTick = 0; c.direct = false; } // look for another way
    return there;
  };
  if (w.finale >= 0) { face(OPERATOR.x, OPERATOR.z - 8, 0.05); setMode(c, "pause", tps); return; } // everyone stares at the coaster
  if (c.hush > 0) c.hush--;
  if (c.seek > 0) c.seek--;

  if (c.mode === "slip") { if (--c.timer <= 0) resume(c); return; }
  // Fireworks: up goes the chin, and the broom stops.
  if (w.fest.fireworks > 0) { if (c.mode !== "gaze") { setMode(c, "gaze"); speak(c, lines.gaze, tick, t, 3); } return; }
  if (c.mode === "gaze") resume(c);

  // The job's gone: finished, or it cleared by itself.
  let m = c.job >= 0 ? w.messes.list.find((q) => q.id === c.job) : undefined;
  if (c.job >= 0 && !m) { if (c.mode === "work") speak(c, lines.done, tick, t); c.job = -1; if (c.mode !== "look") setMode(c, "pause", 2 * tps); }

  // The toolbox. Taken while they work: after it, for a while. (Out of hand after the job's done, or a second time: they get out a spare.)
  if (c.box >= 0 && !w.items.some((i) => i.id === c.box)) {
    w.ev.toolsTaken++;
    if (m) { m.robbed = true; c.box = GONE; c.seek = Math.round(t.toolbox_chase_time * tps); setMode(c, "after"); speak(c, lines.robbed!, tick, t); c.hush = Math.round(4 * tps); }
    else { c.box = -1; speak(c, lines.spare!, tick, t); }
  }
  if (c.box === GONE) {
    const got = (line: string) => { c.box = -1; c.seek = 0; c.hush = Math.round(4 * tps); speak(c, line, tick, t); resume(c); };
    if (!m) { c.box = -1; c.seek = 0; } // (nothing left to mend: never mind it)
    else if (c.seek <= 0) got(lines.spare!);
    else if (c.mode === "after") {
      const near = (p: P) => dist(p.x, p.z, c.x, c.z), thief = raccoons.filter((q) => q.holding === "toolbox" && !q.sewer).sort((a, b) => near(a) - near(b))[0];
      const box = thief ? undefined : w.items.filter((i) => i.kind === "toolbox" && !i.flying && !w.crew.some((q) => q.box === i.id)).sort((a, b) => near(a) - near(b))[0], to = thief ?? box;
      if (to && near(to) <= t.toolbox_reach && to.y <= t.guard_reach_height && !thief?.climb && !thief?.caught) {
        if (thief) thief.holding = null; else w.items.splice(w.items.indexOf(box!), 1);
        w.ev.toolsBack++; got(lines.back!);
      } else if (to && insidePark(to.x, to.z) && near(to) > 0.6) go(to.x, to.z, t.toolbox_chase_speed);
      else if (to) face(to.x, to.z); else c.facing += 0.03; // (looking about for it)
      return;
    }
  }

  // Raccoons get a piece of their mind, and that's all they get.
  if (c.hush === 0) {
    const r = raccoons.find((q) => !q.caught && q.y < 1.6 && dist(q.x, q.z, c.x, c.z) < t.crew_grumble_radius && !hiddenFrom(w, q, c.x, c.z, t));
    if (r) { const list = c.job >= 0 ? lines.busy : lines.grumble; speak(c, disguised(w, r.id) ? lines.coat : list[Math.floor(tick / tps / t.crew_grumble_gap) % list.length], tick, t); c.hush = Math.round(t.crew_grumble_gap * tps); }
  }

  if (c.mode === "look") { face(c.tx, c.tz, 0.15); if (--c.timer <= 0) resume(c); return; }

  // Something to do?
  if (c.job < 0 && c.box < 0 && (m = pickJob(w, c, tick, t))) { // (tools first)
    c.job = m.id; m.by = c.id; m.known = true;
    setMode(c, "look", Math.round(t.crew_look_time * tps)); c.tx = m.x; c.tz = m.z; speak(c, lines.spot, tick, t);
    return;
  }

  // The food court is roped off: nobody goes in, and whoever's in there comes out.
  const left = c.cart ?? w.items.find((i) => i.id === c.box); // what they've left lying about
  const goal = m ? sourceOf(m) : left ?? route[c.leg];
  if (w.att.closed > 0 && (inFoodCourt(goal.x, goal.z) || inFoodCourt(c.x, c.z)) && dist(c.x, c.z, FOOD_COURT.x, FOOD_COURT.z) < FOOD_COURT.r + 3) {
    if (c.mode !== "wait") { setMode(c, "wait"); const e = edgeSpot(c); c.tx = e.x; c.tz = e.z; }
    if (go(c.tx, c.tz)) { face(FOOD_COURT.x, FOOD_COURT.z); c.stuck = 0; if (++c.timer % (8 * tps) === 1) speak(c, lines.waiting, tick, t, 3); }
    return;
  }
  if (c.mode === "wait") resume(c);

  if (m) {
    const { spot, finish } = MESSES[m.kind]!, p = finish && finishing(m, t) ? finish : spot(m, t);
    if (c.mode !== "work") {
      if (go(p.x, p.z) || dist(c.x, c.z, p.x, p.z) < 1) { parkCart(w, c, t); if (CREW[c.id].tools && c.box === -1 && !m.robbed) putDownTools(w, c, t); setMode(c, "work"); }
      return;
    }
    // Working their way round it (or along it).
    m.work++;
    if (dist(c.x, c.z, p.x, p.z) > 0.15) go(p.x, p.z, t.crew_walk_speed * 0.5); else { c.stuck = 0; if (p === finish) face(p.x, p.z - 1); }
    return;
  }

  // Nothing (more) to do here: back for the cart, or the toolbox.
  if (left && c.mode !== "pause") {
    if (c.mode !== "fetch") setMode(c, "fetch");
    if (go(left.x, left.z) || dist(c.x, c.z, left.x, left.z) < 0.6 || c.stuck > 3 * tps) {
      if (c.cart) { c.facing = c.cart.facing; c.cart = null; } else { w.items.splice(w.items.findIndex((i) => i.id === c.box), 1); c.box = -1; }
      setMode(c, "route");
    }
    return;
  }
  // Something's been knocked over: on its feet again (whatever's near; a real mess comes first).
  if (c.box < 0 && !c.cart) {
    const p = untidy(w, c.x, c.z, t);
    if (p && c.stuck <= 3 * tps && clearWalk(c.x, c.z, p.x + (c.x < p.x ? -0.7 : 0.7), p.z)) {
      if (c.mode !== "route") setMode(c, "route");
      if (go(p.x + (c.x < p.x ? -0.7 : 0.7), p.z)) { c.stuck = 0; face(p.x, p.z, 0.2); if (++c.timer > t.crew_tidy_time * tps) { c.timer = 0; standUp(w, p); } } else c.timer = 0;
      return;
    }
  }
  if (c.mode === "pause") { if (--c.timer <= 0) { c.leg = (c.leg + 1) % route.length; setMode(c, "route"); } return; }
  c.mode = "route";
  if (go(goal.x, goal.z) || c.stuck > 3 * tps) setMode(c, "pause", Math.round(t.crew_pause_time * tps));
}
