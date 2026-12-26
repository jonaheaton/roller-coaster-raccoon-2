// What this phone's player has discovered: things, people and places looked at, picked up or used, and tricks pulled off
// with the coins they paid. Kept between rounds and visits when the browser lets us; the game works just as well without.
import type { PrankId } from "../sim/world";
import { TRICKS } from "./cards";

const KEY = "rcr-scrapbook";
type Kept = { seen: string[]; tricks: Record<string, number> };
export type Store = { getItem(k: string): string | null; setItem(k: string, v: string): void };

export function createScrapbookStore(storage: () => Store = () => localStorage) {
  const seen = new Set<string>(), tricks = new Map<string, number>();
  try {
    const old = JSON.parse(storage().getItem(KEY) ?? "null") as Partial<Kept> | null;
    if (Array.isArray(old?.seen)) for (const k of old.seen) if (typeof k === "string" && k.length < 40) seen.add(k);
    if (old?.tricks && typeof old.tricks === "object") for (const [k, v] of Object.entries(old.tricks)) if (Object.hasOwn(TRICKS, k) && Number.isFinite(v)) tricks.set(k, v);
  } catch { /* private mode, or something else's idea of a scrapbook: start a new one */ }
  const keep = () => { try { storage().setItem(KEY, JSON.stringify({ seen: [...seen], tricks: Object.fromEntries(tricks) } satisfies Kept)); } catch { /* it lasts till the game is closed, then */ } };
  return {
    /** True if it's new. */
    see(kind: string): boolean { if (seen.has(kind)) return false; seen.add(kind); keep(); return true; },
    pull(id: PrankId, coins: number): boolean { if (tricks.has(id)) return false; tricks.set(id, coins); keep(); return true; },
    seen: () => [...seen], tricks: () => [...tricks] as [PrankId, number][],
    has: (kind: string) => seen.has(kind), pulled: (id: PrankId) => tricks.has(id),
  };
}
export type ScrapbookStore = ReturnType<typeof createScrapbookStore>;
