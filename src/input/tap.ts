// Tap or drag? A tap is one finger down and up again quickly, almost without moving. Everything else is the stick, the
// camera or a pinch. In the stick's corner it has to be quicker and stiller, so that a thumb going to walk isn't a tap.
// Pure (times and places are passed in), so tests can check it.
export const TAP = { time: 280, move: 10, stickTime: 220, stickMove: 7 }; // ms and px. (The stick itself starts at 8 px, so a tap never walks.)

export function createTapper() {
  const live = new Map<number, { x: number; y: number; t: number; stick: boolean; ok: boolean }>();
  return {
    down(id: number, x: number, y: number, t: number, stick: boolean) {
      // Two fingers on the camera side are a pinch, and neither of them is a tap. (A thumb on the stick is no trouble.)
      if (!stick) for (const p of live.values()) if (!p.stick) { p.ok = false; live.set(id, { x, y, t, stick, ok: false }); return; }
      live.set(id, { x, y, t, stick, ok: true });
    },
    move(id: number, x: number, y: number) {
      const p = live.get(id);
      if (p && Math.hypot(x - p.x, y - p.y) > (p.stick ? TAP.stickMove : TAP.move)) p.ok = false; // (for good: out and back again isn't a tap either)
    },
    /** The finger's up: where it tapped, or null if that wasn't a tap. */
    up(id: number, t: number): { x: number; y: number } | null {
      const p = live.get(id); live.delete(id);
      return p && p.ok && t - p.t <= (p.stick ? TAP.stickTime : TAP.time) ? { x: p.x, y: p.y } : null;
    },
    cancel(id: number) { live.delete(id); },
  };
}
