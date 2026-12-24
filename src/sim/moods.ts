// Guest moods (from the planner, first slice): hungry and angry.
// At mealtimes guests want food. With no food to be had (the snack stand sold out, or the food court roped
// off for rats), the park goes hungry; hungry for long enough turns angry ("hangry"), and angry guests brawl
// at the food court. Officers rush over to break it up: busy, they see nothing, and their beats are empty.
// A guest's mood isn't stored: it follows from the park's state and the guest's id, so both phones agree.
import { type Guest, type World, pay, startleAt } from "./world";
import { FOOD_COURT, foodShut } from "./attractions";
import { fcos, fsin } from "./fmath";
import type { Tunables } from "./tunables";

const note = (w: World, text: string, tick: number, secs: number, t: Tunables) => { w.note = { text, until: tick + Math.round(secs * t.ticksPerSecond) }; };

export type Mood = "hungry" | "angry";
export type MoodState = {
  hungerT: number; // ticks the park has gone without food at mealtime (falls back faster once there's food)
  brawl: { x: number; z: number; until: number } | null; // a brawl at the food court
  brawlNext: number; // earliest tick for the next brawl
  by: number; // the raccoon who shut the food (for the coins)
};
export const createMoods = (): MoodState => ({ hungerT: 0, brawl: null, brawlNext: 0, by: -1 });

const isMealtime = (hour: number, t: Tunables) => (hour >= t.lunch_from && hour < t.lunch_until) || (hour >= t.dinner_from && hour < t.dinner_until);
export const parkHungry = (w: World) => (w.moods?.hungerT ?? 0) > 0;
export const parkAngry = (w: World, t: Tunables) => (w.moods?.hungerT ?? 0) >= t.hangry_time * t.ticksPerSecond;

/** This guest's mood right now (or null): everyone without a snack is hungry; a share of them (the same ones
 *  every time) turn angry. */
export function moodOf(w: World, g: Guest, t: Tunables): Mood | null {
  if (!parkHungry(w)) return null;
  if (parkAngry(w, t) && ((g.id * 2654435761) >>> 0) % 100 < t.angry_share * 100) return "angry";
  return g.food ? null : "hungry";
}

/** remote: the other phone (the host decides when brawls start and end). */
export function stepMoods(w: World, hour: number, tick: number, t: Tunables, remote: boolean) {
  const m = (w.moods ??= createMoods()), tps = t.ticksPerSecond;
  const hungryNow = isMealtime(hour, t) && foodShut(w);
  if (!foodShut(w)) m.by = -1; // credit goes to whoever shuts the food next time
  m.hungerT = hungryNow ? m.hungerT + 1 : Math.max(0, m.hungerT - t.hunger_recover);
  if (hungryNow && m.hungerT === 1) note(w, `${hour < 16 ? "Lunchtime" : "Dinnertime"}, and there's nothing to eat anywhere! The guests are getting hungry…`, tick, 3.5, t);
  if (hungryNow && m.hungerT === Math.round(t.hangry_time * tps)) note(w, "Hungry has turned to HANGRY. Tempers are fraying at the food court…", tick, 3.5, t);
  if (remote) return;
  // A brawl breaks out (one at a time, with a breather in between) while the park is angry.
  if (m.brawl && tick >= m.brawl.until) {
    m.brawl = null; m.brawlNext = tick + Math.round(t.brawl_gap * tps);
    for (const g of w.guards) if (g.mode === "brawl") { g.mode = "return"; g.path = []; g.navTick = 0; }
  }
  // (only while it's still a mealtime with no food, and a couple of seconds after the HANGRY note so it can be read)
  if (!m.brawl && hungryNow && m.hungerT >= (t.hangry_time + 2.5) * tps && tick >= m.brawlNext && w.finale < 0) {
    const a = (((tick * 7919) % 360) / 360) * 6.283185307179586; // somewhere around the tables
    m.brawl = { x: FOOD_COURT.x + 1 + fcos(a) * 2.5, z: FOOD_COURT.z + 2.5 + fsin(a) * 1.5, until: tick + Math.round(t.brawl_time * tps) };
    // (urgent: it calls Dale off the dunk tank; he goes back when it's over, if his slot isn't: festival.ts)
    let coming = 0;
    for (const g of w.guards) if (g.mode !== "chase" && g.mode !== "bag" && g.mode !== "slip") { g.mode = "brawl"; g.target = -1; g.sus = [0, 0]; g.path = []; g.navTick = 0; g.snackId = -1; g.timer = 0; coming++; }
    // Snacks go flying around the fight.
    for (const g of w.guests) if ((g.x - m.brawl.x) ** 2 + (g.z - m.brawl.z) ** 2 < t.brawl_scatter ** 2 && g.startled === 0) startleAt(w, g, m.brawl.x, m.brawl.z, t);
    pay(w, "hangry", tick, t.hangry_coins, m.by >= 0 ? m.by : w.payBy);
    note(w, `A BRAWL at the food court! ${coming === 2 ? "Both officers rush" : coming === 1 ? "An officer rushes" : "Nobody's free to"} over to break it up.`, tick, 3.5, t);
  }
}
