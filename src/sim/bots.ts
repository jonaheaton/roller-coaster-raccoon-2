// Automated players for simulations and tests. Each bot maps state -> commands for one raccoon.
// (These two are the small built-in ones for the balancing script. The full playtest bots live in lab/: npm run lab.)
import type { Command, GameState, Who } from "./state";

export type Bot = (s: GameState, who: Who) => Command[];

// Visits a fixed tour of landmarks, jumping when it stops making progress.
const tour = [
  { x: -15.5, z: 9.2 }, { x: -12, z: 4.5 }, { x: 0, z: 4 }, { x: 6.6, z: 3 }, { x: 12, z: 11 }, { x: 0, z: -8 }, { x: -15, z: 12 },
];

export const bots: Record<string, Bot> = {
  tourist: (s, who) => {
    const r = s.raccoons[who];
    const i = Math.floor(s.tick / 600) % tour.length;
    const goal = tour[(i + who) % tour.length];
    const dx = goal.x - r.x, dz = goal.z - r.z;
    const d = Math.sqrt(dx * dx + dz * dz) || 1;
    const cmds: Command[] = [{ type: "move", who, dx: dx / d, dz: dz / d, sprint: d > 6 }];
    if (s.tick % 45 === 0) cmds.push({ type: "jump", who });
    if (s.tick % 400 === 7) cmds.push({ type: "chitter", who });
    return cmds;
  },
  idle: () => [],
};
