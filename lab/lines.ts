// How much text the game puts across the screen in the first five minutes of a round, and how much of it nobody asked for.
//   npx tsx lab/lines.ts [seeds] [bot,bot]
// Unasked: anything that isn't about what a raccoon has just done (announcements, place hints). The rest are reactions.
import type { GameState } from "../src/sim/state";
import { playRound } from "./round";

const UNASKED = /is starting!|feeding time!|^Noon: |Fight's over|9 o'clock fireworks|delivery's here|open again|switched the .* back on|last balloon|Out comes the duck|ambles home|climbs back on the plank|nothing to eat anywhere|turned to HANGRY|under the drains/;
type Hints = (s: GameState, who: number, say: (text: string) => void) => void;
export function countLines(hints?: Hints) {
  const seeds = Number(process.argv[2] ?? 8), bots = (process.argv[3] ?? "beginner,chaos").split(",");
  for (const bot of bots) {
    const un: number[] = [], re: number[] = [], texts = new Map<string, number>();
    for (let seed = 1; seed <= seeds; seed++) {
      let until = 0, a = 0, b = 0; const stop = new Error("enough");
      const line = (text: string, unasked: boolean) => { if (unasked) { a++; texts.set(text, (texts.get(text) ?? 0) + 1); } else b++; };
      try { playRound({ bot, seed, minutes: 20, onTick: (s) => {
        if (s.tick > 5 * 3600) throw stop;
        if (s.w.note.until !== until) { until = s.w.note.until; line(s.w.note.text, UNASKED.test(s.w.note.text)); }
        hints?.(s, 0, (t) => line(t, true));
      } }); } catch (e) { if (e !== stop) throw e; }
      un.push(a); re.push(b);
    }
    const mean = (v: number[]) => (v.reduce((p, q) => p + q, 0) / v.length).toFixed(1);
    console.log(`${bot}: unasked ${mean(un)} a round (${Math.min(...un)} to ${Math.max(...un)}); reactions ${mean(re)} (${Math.min(...re)} to ${Math.max(...re)})`);
    console.log([...texts].sort((p, q) => q[1] - p[1]).slice(0, 8).map(([t, n]) => `   ${n}x ${t.slice(0, 90)}`).join("\n"));
  }
}
if (process.argv[1]?.endsWith("lines.ts")) countLines();
