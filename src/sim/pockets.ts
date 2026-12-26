// Pockets: small important things (Dale's keys, the keeper's keycard, an ear tag) go in a pocket when a raccoon picks them
// up, so its paws stay free. They work by themselves at the right door. Getting caught empties the pockets on the spot,
// just as it always emptied the mouth; they can be put down again from their card on the screen (the "putdown" command).
// (The coaster ticket is bought by the pair and belongs to both: world.ts `ticket`. It never could be dropped or lost.)
import type { Thing } from "./world";

export const POCKETED = ["keys", "keycard", "tag"] as const satisfies readonly Thing[];
export type Pocketed = (typeof POCKETED)[number];
type Pockets = { pockets: Pocketed[] };

export const isPocketed = (k: unknown): k is Pocketed => (POCKETED as readonly unknown[]).includes(k);
export const has = (r: Pockets, k: Pocketed) => r.pockets.includes(k);
/** Would this go in a pocket of theirs? (One of each: a second ear tag stays where it is.) */
export const fits = (r: Pockets, k: unknown): k is Pocketed => isPocketed(k) && !has(r, k);
export function stow(r: Pockets, k: Pocketed) { if (!has(r, k)) r.pockets.push(k); }
/** Out of the pocket (whoever calls this decides where it goes). False if it wasn't there. */
export function unstow(r: Pockets, k: Pocketed): boolean { const i = r.pockets.indexOf(k); if (i >= 0) r.pockets.splice(i, 1); return i >= 0; }
