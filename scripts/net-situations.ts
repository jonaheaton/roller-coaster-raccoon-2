// Busy situations for measuring and testing two-player messages (net-bench.ts, tests/net.test.ts): two raccoons
// walking about under the real rules, chittering, jumping and grabbing.
import { type Command, type GameState, createState, step } from "../src/sim/state";
import { skipTo } from "../src/sim/schedule";
import { dropFood } from "../src/sim/world";
import { FEST } from "../src/sim/festival";
import { ZOO } from "../src/sim/zoo";
import { FOOD_COURT } from "../src/sim/attractions";

type Pt = [number, number];
export type Situation = { name: string; hour: number; loop: Pt[]; setup?: (s: GameState) => void; mess?: boolean }; // mess: both press Mischief once a second
const around = (x: number, z: number, r = 5): Pt[] => [[x - r, z], [x, z + r], [x + r, z], [x, z - r]];
export const SITUATIONS: Situation[] = [
  { name: "Plaza, 2 pm", hour: 14, loop: [[0, 22], [0, 9], [-12, 12], [-8, 2], [10, 0], [20, 4], [12, 16]] },
  { name: "Messing about, 2 pm", hour: 14, loop: [[1, 34], [-1, 21], [4, 10], [-7, 6], [3, -6], [12, -11], [3, 2], [-6, 16]], mess: true },
  { name: "Festival, noon", hour: 12, loop: around(FEST.pavilion.x, FEST.pavilion.z), setup: (s) => { s.w.fest.cloud = 1200; s.w.fest.pinata = -1; for (let i = 0; i < 6; i++) dropFood(s.w, "coin", FEST.pavilion.x + i, 0, FEST.pavilion.z + 9, 0, 0, 0, false); } },
  { name: "Zoo, animals out", hour: 15.6, loop: [[ZOO.poolGateOut.x, ZOO.poolGateOut.z], [ZOO.bearGateOut.x, ZOO.bearGateOut.z]], setup: (s) => { Object.assign(s.w.zoo.gates, { beargate: true, poolgate: true }); s.raccoons[0].holding = "fish"; } },
  { name: "Backlot, lunch shut", hour: 12, loop: [[34, -20], [40, -26], [34, -30], [28, -24]], setup: (s) => { s.w.att.closed = 3600; s.w.att.sewerOpen = true; for (let i = 0; i < 4; i++) dropFood(s.w, "popcorn", FOOD_COURT.x + i * 0.4, 0, FOOD_COURT.z, 0, 0, 0, false); } },
];

/** Plays a situation, calling `each` 20 times a second. */
export function play(sit: Situation, seconds: number, each: (s: GameState) => void) {
  const s = createState(1); step(s, [{ type: "start" }]);
  skipTo(s, sit.hour);
  s.w.clock.shift += 6 * s.t.day_length_minutes * 60 * s.t.ticksPerSecond; // Saturday, the busiest day
  const leg = [0, Math.floor(sit.loop.length / 2)];
  const home = (i: number) => { const [x, z] = sit.loop[leg[i] % sit.loop.length]; Object.assign(s.raccoons[i], { x: x + i, z, y: 0.5, vx: 0, vz: 0, vy: 0, climb: null, ride: null, sewer: null }); };
  home(0); home(1); step(s); sit.setup?.(s);
  const since = [0, 0];
  for (let k = 0; k < seconds * s.t.ticksPerSecond; k++) {
    const cmds: Command[] = [];
    for (const who of [0, 1] as const) {
      const r = s.raccoons[who], [gx, gz] = sit.loop[leg[who] % sit.loop.length], dx = gx - r.x, dz = gz - r.z, d = Math.hypot(dx, dz) || 1;
      if (d > 45 && !r.caught) home(who); // let out of the van far away: back to the busy spot
      if (d < 1.5 || ++since[who] > 600) { leg[who]++; since[who] = 0; }
      cmds.push({ type: "move", who, dx: dx / d, dz: dz / d, sprint: k % 900 < 300 });
      if (sit.mess && k % 60 === 30 * who) cmds.push({ type: "mischief", who });
      if (k % 90 === 30 * who) cmds.push({ type: "jump", who });
      if (k % 400 === 200 * who) cmds.push({ type: "chitter", who });
      if (k % 150 === 75 * who) cmds.push({ type: "grab", who });
    }
    step(s, cmds);
    if (k % 3 === 0) each(s);
  }
  return s;
}
