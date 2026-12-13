// Entry point for balancing-with-simulations/scripts/run_sims.mjs.
// Must not import DOM, three.js or Phaser.
import { createState, step } from "./state";
import { bots as botTable } from "./bots";

export const bots = Object.keys(botTable);

export function runGame({ seed, tunables = {}, bot = "tourist", seconds = 60 }: { seed: number; tunables?: Record<string, number>; bot?: string; seconds?: number }) {
  const s = createState(seed, tunables);
  const play = botTable[bot] ?? botTable.tourist;
  step(s, [{ type: "start" }]);
  const end = seconds * s.t.ticksPerSecond;
  while (s.tick < end) step(s, [...play(s, 0), ...play(s, 1)]);
  const r = s.raccoons;
  return {
    outcome: Math.max(r[0].maxY, r[1].maxY) >= 2 ? "climbed" : "stayed low",
    metrics: { climbs: r[0].climbs + r[1].climbs, jumps: r[0].jumps + r[1].jumps, maxHeight: Math.max(r[0].maxY, r[1].maxY) },
  };
}
