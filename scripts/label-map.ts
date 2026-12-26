// How often do the two buttons offer something? (docs/MESSING-ABOUT.md, section 6.) Tries every half metre you can walk to in the
// first area and asks what Grab and Mischief would say there, with empty paws. Plain "Grab" and "Chitter" don't count.
// "Nobody about" leaves the people out; "with people" adds the planner's guests where they are at that hour.
// Also: the longest walk along any path there without a new word coming up on either button. Run: npx tsx scripts/label-map.ts [--map]
import { createState, step, type Raccoon } from "../src/sim/state";
import { LAYOUT, insidePark } from "../src/sim/level";
import { walkerClear } from "../src/sim/geom";
import { grabLabel } from "../src/sim/attractions";
import { routinePos } from "../src/sim/crowd";
import type { Guest } from "../src/sim/world";

/** The first area: gate, entry plaza, snack stand, fountain and Midway. */
export const inFirstArea = (x: number, z: number) => (Math.abs(x) <= 15 && z >= 8 && z <= 42) || Math.hypot(x, z - 5) <= 10.5 || (x >= 2 && x <= 24 && z >= -15 && z <= -6);
const mod = await import("../src/sim/mischief").catch(() => null) as { mischiefLabel(w: unknown, r: unknown, t: unknown): string | null } | null;

const s = createState(1); step(s, [{ type: "start" }]); for (let i = 0; i < 60; i++) step(s);
const w = s.w, t = s.t, base = s.raccoons[0];
const at = (x: number, z: number): Raccoon => ({ ...base, x, z, y: 0, vx: 0, vz: 0, grounded: true, climb: null, holding: null, caught: false, stun: 0, sewer: null, ride: null });
const words = (x: number, z: number) => { const r = at(x, z); return { g: grabLabel(w, r, t), m: mod?.mischiefLabel(w, r, t) ?? null }; };

const spots: [number, number][] = [];
for (let x = -16; x <= 25; x += 0.5) for (let z = -16; z <= 43; z += 0.5) if (inFirstArea(x, z) && insidePark(x, z) && walkerClear(x, z, 0.3)) spots.push([x, z]);
function measure(name: string, map = false) {
  let g = 0, m = 0, any = 0; const count: Record<string, number> = {}, hit = new Set<string>();
  for (const [x, z] of spots) {
    const q = words(x, z); if (q.g) g++; if (q.m) m++;
    if (q.g || q.m) { any++; hit.add(`${x},${z}`); }
    for (const k of [q.g && `Grab: ${q.g}`, q.m && `Mischief: ${q.m}`]) if (k) count[k] = (count[k] ?? 0) + 1;
  }
  const pc = (n: number) => `${((100 * n) / spots.length).toFixed(1)}%`;
  // Every path (closed ones all the way round), the bits inside the area.
  let worst = { d: 0, x: 0, z: 0, path: "" };
  for (const p of LAYOUT.paths) {
    const pts = (p.closed ? [...p.pts, p.pts[0]] : p.pts) as [number, number][]; let since = 0, last = "";
    for (let i = 0; i + 1 < pts.length; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1], n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 0.25)), len = Math.hypot(bx - ax, bz - az) / n;
      for (let k = 0; k < n; k++) {
        const x = ax + ((bx - ax) * k) / n, z = az + ((bz - az) * k) / n;
        if (!inFirstArea(x, z) || !insidePark(x, z)) { since = 0; last = ""; continue; }
        const q = words(x, z), now = `${q.g ?? ""}|${q.m ?? ""}`;
        since = now !== last ? 0 : since + len; last = now;
        if (since > worst.d) worst = { d: since, x, z, path: p.name };
      }
    }
  }
  console.log(`${name}: ${spots.length} spots. Grab ${pc(g)}, Mischief ${pc(m)}, either ${pc(any)}. ${Object.keys(count).length} different words. Longest walk without a new word: ${worst.d.toFixed(1)} m (${worst.path}, ending ${worst.x.toFixed(1)},${worst.z.toFixed(1)})`);
  console.log("  " + Object.entries(count).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(", "));
  if (map) for (let z = -16; z <= 43; z += 1) { let l = ""; for (let x = -16; x <= 25; x += 0.5) l += hit.has(`${x},${z}`) ? "#" : spots.some(([a, b]) => a === x && b === z) ? "." : " "; console.log(l); }
}
w.guests = []; w.items = []; w.guards.forEach((q) => { q.x = -50; q.z = 50; }); w.owner.x = -50; w.owner.z = 50; w.crew.forEach((q) => { q.x = -50; q.z = 50; });
measure("Nobody about", process.argv.includes("--map"));
for (const hour of [11, 15, 20]) {
  w.guests = (w.crowd?.agents ?? []).flatMap((ag, i): Guest[] => { const p = routinePos(w.crowd!, ag, hour); return p ? [{ id: 100000 + i, x: p.x, z: p.z, facing: 0, look: ag.look, from: 0, to: 0, wait: 0, food: null, bites: 0, startled: 0, pointing: 0, pointX: 0, pointZ: 0, calm: 0, lure: -1, lureT: 0, rx: 0, rz: 0, back: false, ag: i }] : []; });
  measure(`With people, ${hour}:00 (${w.guests.length} in the park)`);
}
