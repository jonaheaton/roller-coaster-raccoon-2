// The park's day as a puzzle clock: scheduled events (feeding time, the parade, the dunk tank,
// fireworks) open windows at set hours. Everything here is worked out from the sim clock
// (hourOfWorld), so host and guest always agree and nothing extra needs storing: an event is
// "soon" shortly before its start, "on" while it runs, and "off" otherwise. Content checks
// isOn(); the HUD shows nextEvent(); startedNow() fires once, on the tick an event begins.
// Pure and deterministic.
import { LAYOUT } from "./level";
import type { Tunables } from "./tunables";

export type ParkEvent = {
  id: string;
  name: string; // shown to players: "The parade"
  /** Start, in park hours (24 h clock), or the name of a tunable holding it. */
  at: number | keyof Tunables;
  len: number; // game hours it lasts (one game hour = day_length_minutes / 24 real minutes)
  warn?: number; // game hours of "soon" before it starts (default 0.5)
};
export type Phase = "off" | "soon" | "on";

export const EVENTS: ParkEvent[] = [];
export function registerEvent(e: ParkEvent) { EVENTS.push(e); }
for (const e of (LAYOUT as unknown as { schedule?: ParkEvent[] }).schedule ?? []) registerEvent(e);

type Clocked = { tick: number; t: Tunables; w: { clock?: { shift: number } } };

/** Park hours since the round began (start_hour at tick 0, not wrapped: 25 is 1 am the next day). */
export function parkHours(w: { clock?: { shift: number } }, tick: number, t: { ticksPerSecond: number; start_hour: number; day_length_minutes: number }): number {
  return t.start_hour + ((tick + (w.clock?.shift ?? 0)) / t.ticksPerSecond / 60 / t.day_length_minutes) * 24;
}
/** The park clock at a tick, 0 to 24 (the world's clock shift lets tests and debugging skip ahead). */
export function hourAt(s: Clocked, tick: number): number {
  const h = parkHours(s.w, tick, s.t);
  return ((h % 24) + 24) % 24;
}
export const hourOfWorld = (s: Clocked) => hourAt(s, s.tick);

const startOf = (e: ParkEvent, t: Tunables) => (typeof e.at === "number" ? e.at : (t[e.at] as number));
/** Hours from a to b going forward round the clock (0 to 24). */
const ahead = (a: number, b: number) => (((b - a) % 24) + 24) % 24;

export function phaseOf(e: ParkEvent, hour: number, t: Tunables): Phase {
  const at = startOf(e, t), since = ahead(at, hour);
  if (since < e.len) return "on";
  if (ahead(hour, at) <= (e.warn ?? 0.5)) return "soon";
  return "off";
}
export function isOn(s: Clocked, id: string): boolean {
  const e = EVENTS.find((x) => x.id === id);
  return !!e && phaseOf(e, hourOfWorld(s), s.t) === "on";
}
/** Events that began on this very tick. */
export function startedNow(s: Clocked): ParkEvent[] {
  if (s.tick <= 0) return [];
  const h0 = hourAt(s, s.tick - 1), h1 = hourOfWorld(s), step = ahead(h0, h1);
  return EVENTS.filter((e) => { const d = ahead(h0, startOf(e, s.t)); return d > 0 && d <= step; });
}
/** The next event to look forward to (or the one running now), with its start hour. */
export function nextEvent(s: Clocked): { e: ParkEvent; at: number; phase: Phase } | null {
  const h = hourOfWorld(s);
  let best: { e: ParkEvent; at: number; phase: Phase } | null = null, bestD = 1e9;
  for (const e of EVENTS) {
    const phase = phaseOf(e, h, s.t), at = startOf(e, s.t);
    const d = phase === "on" ? -1 : ahead(h, at);
    if (d < bestD) { bestD = d; best = { e, at, phase }; }
  }
  return best;
}
/** Moves the world's clock so that it reads `hour` now (debugging and tests). */
export function skipTo(s: Clocked & { w: { clock?: { shift: number } } }, hour: number) {
  const ticksPerHour = (s.t.day_length_minutes * 60 * s.t.ticksPerSecond) / 24;
  const now = hourOfWorld(s);
  s.w.clock = { shift: (s.w.clock?.shift ?? 0) + Math.round(ahead(now, hour) * ticksPerHour) };
}
