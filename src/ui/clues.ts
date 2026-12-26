// Clues in the world, so that every trick can be stumbled on without reading anything: things worth a closer look glint
// or steam now and then when you're near, and people say something useful in passing. Render only: reads the state.
import { type GameState, hourOf } from "../sim/state";
import type { PrankId } from "../sim/world";
import { BACKLOT, BIN_SPOTS, BINS, CONDIMENTS, DROP, DUCKS, FERRIS, JUNCTION, MOLES, POPCART, RIDE_BOXES, SEESAW, STOCK, STRIKER, TOSS } from "../sim/level";
import { BREAKER, BUTTON, CASH, CRANK, DESK, JACKPOT, JAR, LEVERS, MANHOLES, PURSE, RING_PEG, TILL, duckSpots } from "../sim/attractions";
import { CAROUSEL, COAT_HOOK, FOUNTAIN } from "../sim/world";
import { FEST } from "../sim/festival";
import { KNOT, messOf } from "../sim/messes";
import { OWL, owlCar } from "../sim/nightowl";
import { ZOO } from "../sim/zoo";
import { isMealtime } from "../sim/moods";

export type Glint = { x: number; y: number; z: number; steam?: boolean };
type P = { x: number; z: number };
const undone = (s: GameState, id: PrankId) => s.w.pranks[id] < 0;
const g = (p: P, y: number, steam = false): Glint => ({ x: p.x, y, z: p.z, steam });

/** What's worth a second look right now (the view only draws the few near your raccoon, one after another). A trick you've
 *  pulled off stops glinting. */
export function glints(s: GameState): Glint[] {
  const w = s.w, a = w.att, out: Glint[] = [], on = (id: PrankId, ...q: Glint[]) => { if (undone(s, id)) out.push(...q); };
  for (const it of w.items) if (["keys", "keycard", "hat", "coat", "tag", "fish", "soap", "ball"].includes(it.kind) && !it.flying) out.push(g(it, it.y + 0.3));
  on("wish", g(FOUNTAIN, 2.35)); if (w.pranks.lost < 0) out.push(g(COAT_HOOK, 1.1)); on("hat", g(CAROUSEL, 3.3));
  on("duck", g(duckSpots(s.tick, s.t)[0], 0.95)); on("rings", g(RING_PEG, 1.1)); on("striker", g(STRIKER, 0.3), g({ x: STRIKER.x + 1.35, z: STRIKER.z - 0.2 }, 2.2)); on("moles", g(MOLES, 0.95));
  if (!a.purse) on("brake", g(PURSE, PURSE.y)); if (a.jackpotBack < 0) on("jackpot", g(JACKPOT, JACKPOT.y));
  on("brake", g(LEVERS.brake, 1.1)); on("jackpot", g(LEVERS.drop, 1.1)); on("cameras", g(DESK, 1.1)); on("door", g(BUTTON, 0.2), g(CASH, 0.9)); on("seesaw", g({ x: SEESAW.at[0] + SEESAW.len / 2 - 0.35, z: SEESAW.at[1] }, 0.45)); on("bucket", g(CRANK, 0.9), g(JAR, JAR.y + 0.4));
  on("blackout", g(BREAKER, BREAKER.y + 0.2)); on("stuck", g({ x: RIDE_BOXES.ferris.x, z: RIDE_BOXES.ferris.z + 0.4 }, 1.1)); if (a.stock !== 0) on("hangry", g({ x: STOCK.x - 0.55, z: STOCK.z }, 0.7));
  if (!a.keysDropped && w.guards[1]) { const d = w.guards[1]; on("sewer", g({ x: d.x + Math.sin(d.facing + 1.4) * 0.25, z: d.z + Math.cos(d.facing + 1.4) * 0.25 }, 0.75)); } // the keyring on his belt
  if (!a.sewerOpen) on("sewer", ...MANHOLES.map((m) => g(m, 0.1))); else on("rats", ...MANHOLES.slice(1, 2).map((m) => g(m, 0.2, true)));
  if (a.closed > 0 && !a.till) out.push(g(TILL, 1.3)); on("rats", g(BINS, 0.3, true)); on("skydrop", g(BIN_SPOTS[1], 0.9));
  if (undone(s, "snatch")) w.owl.snacks.forEach((has, k) => { if (has) { const c = owlCar(w.movers, k); out.push(g(c, OWL.seatY + 1)); } }); on("joyride", g(OWL.station, OWL.seatY + 0.5));
  on("monkeys", g({ x: ZOO.monkeys.x, z: ZOO.monkeys.frontZ + 0.2 }, 1.6)); on("penguins", g(ZOO.poolGate, 0.9)); on("tagged", g(ZOO.vetCart, 1.15)); if (!w.zoo.cardTaken) out.push(g(ZOO.clipboard, 1.2));
  on("bear", g(ZOO.bearGate, 1.2), g(ZOO.lever, 1.1)); if (w.fest.pinata >= 0) on("pinata", g(FEST.pinata, FEST.pinata.y + 0.3)); on("dunk", g(FEST.target, FEST.target.y)); on("cotton", g(FEST.crank, 0.9)); if (w.fest.rockets) on("fireworks", g(FEST.fuse, 0.7));
  if (!messOf(w, "overflow")) on("foam", g({ x: FOUNTAIN.x + 1.2, z: FOUNTAIN.z + 1.6 }, 0.75)); // the drain
  for (const c of w.crew) { if (c.cart && c.soap) on("foam", g(c.cart, 1.1)); }
  for (const it of w.items) if (it.kind === "toolbox" && !it.flying) on("busy", g(it, it.y + 0.4)); on("busy", g(KNOT, KNOT.y), g(CONDIMENTS, 0.95));
  if (a.lights) on("popcorn", g(POPCART, 1.35, true)); if (a.wiresLive) out.push(g({ x: JUNCTION.x + 0.2, z: JUNCTION.z }, JUNCTION.y));
  return out;
}

export type Who = "guest" | "barb" | "dale" | "pat" | "mo" | "gus" | "ines";
/** Something said in passing: by whom, near where (guests) or wherever they are (everybody else), and when it makes sense. */
export type Saying = { who: Who; at?: P; r?: number; text: string; job?: PrankId; when?: (s: GameState) => boolean };
export const SAYINGS: Saying[] = [
  { who: "guest", at: DUCKS, text: "I nearly had the one with the crown!", job: "duck" },
  { who: "guest", at: TOSS, r: 7, text: "It's easier if you lean over the counter.", job: "rings" },
  { who: "guest", at: STRIKER, r: 7, text: "You'd have to fall on it from up there!", job: "striker" },
  { who: "guest", at: MOLES, r: 7, text: "Imagine jumping on them. Boing!", job: "moles" },
  { who: "guest", at: FERRIS, r: 9, text: "Somebody's purse is stuck up at the top!", job: "brake", when: (s) => !s.w.att.purse },
  { who: "guest", at: FERRIS, r: 9, text: "What if somebody switched it off? Ha ha.", job: "stuck", when: (s) => s.w.att.ridePower.ferris },
  { who: "guest", at: DROP, r: 8, text: "That money bag never, ever falls down.", job: "jackpot" },
  { who: "dale", text: "All quiet on the cameras.", job: "cameras" },
  { who: "dale", text: "Nobody touch the big breaker out back.", job: "blackout" },
  { who: "dale", text: "The cash box? Behind the cage. Yellow button.", job: "door" },
  { who: "guest", at: { x: SEESAW.at[0], z: SEESAW.at[1] }, r: 9, text: "Last time I got bounced right over that wall!", job: "seesaw" },
  { who: "dale", text: "Who left a coin jar on the top shelf?", job: "bucket" },
  { who: "guest", at: { x: -10, z: 15 }, r: 8, text: "If they run out of corn dogs, I'll SCREAM.", job: "hangry", when: (s) => isMealtime(hourOf(s), s.t) && s.w.att.stock !== 0 },
  { who: "dale", text: "Keys... keys... on my belt. Phew.", job: "sewer", when: (s) => !s.w.att.keysDropped },
  { who: "barb", text: "Dale, mind that ice cream. You'll drop your keys.", job: "sewer", when: (s) => !s.w.att.keysDropped },
  { who: "guest", at: BINS, r: 8, text: "I heard squeaking under the drains. By the bins.", job: "rats" },
  { who: "guest", at: BINS, r: 8, text: "A corn dog fell out of the sky, right on the bins!", job: "skydrop" },
  { who: "guest", at: { x: -3, z: 6 }, r: 9, text: "Hold on to your popcorn up there!", job: "snatch" },
  { who: "guest", at: OWL.station, r: 9, text: "I'm going round again! And again!", job: "joyride" },
  { who: "guest", at: { x: ZOO.monkeys.x, z: ZOO.monkeys.frontZ + 3 }, r: 8, text: "Make a noise at them. Go on. They hate it.", job: "monkeys" },
  { who: "guest", at: ZOO.poolGate, r: 9, text: "They'd follow that fish bucket anywhere!", job: "penguins" },
  { who: "guest", at: ZOO.vetCart, r: 9, text: "Tagged ones go straight back to the zoo.", job: "tagged" },
  { who: "guest", at: ZOO.vetCart, r: 9, text: "Has anybody seen the keeper's keycard?", job: "bear", when: (s) => !s.w.zoo.cardTaken },
  { who: "guest", at: ZOO.bearGate, r: 9, text: "It takes two keepers to let Bruno out.", job: "bear" },
  { who: "guest", at: FEST.pavilion, r: 8, text: "I can't REACH it! Lift me up!", job: "pinata" },
  { who: "guest", at: FEST.tank, r: 8, text: "Hit the red thing and in he goes!", job: "dunk" },
  { who: "guest", at: FEST.cart, r: 8, text: "I walked into the cotton candy once. Two hours.", job: "cotton" },
  { who: "guest", at: FEST.rack, r: 9, text: "Why's the fuse just hanging there?", job: "fireworks", when: (s) => s.w.fest.rockets },
  { who: "guest", at: FOUNTAIN, r: 9, text: "A duck went down that drain once. What a flood!", job: "foam", when: (s) => !messOf(s.w, "overflow") },
  { who: "guest", at: FOUNTAIN, r: 11, text: "Just add soap! Ha!", job: "foam", when: (s) => !!messOf(s.w, "overflow") && messOf(s.w, "overflow")!.foam === undefined },
  { who: "mo", text: "Now where did I park my soap?", job: "foam" },
  { who: "guest", at: POPCART, r: 9, text: "That lid's all that's holding it down.", job: "popcorn", when: (s) => s.w.att.lights },
  { who: "pat", text: "If one more thing breaks, that's all four of us.", job: "busy" },
  { who: "gus", text: "One job at a time, that's me.", job: "busy" },
  { who: "ines", text: "Who ties a hundred balloons with ONE knot?", job: "busy" },
  { who: "guest", at: CONDIMENTS, r: 7, text: "Mind those ketchup pumps. They squirt.", job: "busy" },
  { who: "guest", at: { x: BACKLOT.door[0], z: BACKLOT.door[1] }, r: 9, text: "Only the boss gets in there. Him and his hat.", job: "cameras" },
  { who: "barb", text: "Mmm. Do I smell corn dogs?" },
];
