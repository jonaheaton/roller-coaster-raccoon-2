// Crowd test (prototype, not yet part of the game): a whole day of planner guests in the park.
// Far from both raccoons a guest "sleeps": its position is worked out from its routine and the clock,
// which costs almost nothing and needs no syncing (both phones can compute it). Near a raccoon it
// "wakes": it walks for itself, keeps its distance from others, and scatters from a raccoon that gets
// too close. Pure and deterministic: only + - * /, sqrt and fmath, no Math.random, no Date.
import { fsin, fcos } from "./fmath";

export type CrowdDay = { day: string; gate: number[]; groups: { m: number[]; a: number; l: number; s: number[][] }[] };
export type Agent = {
  g: number; // group index (into the day, after copies)
  look: number; ox: number; oz: number; // outfit, and where in the group it stands
  here: boolean; awake: boolean;
  x: number; z: number; facing: number;
  flee: number; // crowd steps left running from a raccoon
};
type Group = { a: number; l: number; s: number[][]; dx: number; dz: number };
export type Crowd = { groups: Group[]; agents: Agent[]; gate: number[]; awakeCount: number; hereCount: number; steps: number };

export const CROWD = {
  wake_radius: 12, // a guest this close to either raccoon wakes up and acts for itself
  sleep_margin: 4, // and goes back to sleep this much further away (so it doesn't flicker)
  walk_speed: 1.1, // m/s, matches guest_walk_speed
  personal_space: 0.7, // awake guests keep this far apart
  scare_radius: 2.6, // a raccoon this close makes an awake guest run
  flee_steps: 30, // how long it runs (crowd steps)
  hz: 30, // crowd steps per second (every other game tick)
};

/** Build the crowd. copies > 1 adds more groups (time-shifted, nudged sideways) to test bigger days. */
export function createCrowd(day: CrowdDay, copies = 1): Crowd {
  const groups: Group[] = [], agents: Agent[] = [];
  const whole = Math.floor(copies), part = copies - whole;
  for (let c = 0; c < Math.ceil(copies); c++) {
    day.groups.forEach((g, gi) => {
      if (c === whole && ((gi * 37) % 100) / 100 >= part) return; // a fraction of a copy: keep that share of groups
      const shift = c === 0 ? 0 : ((gi * 13 + c * 7) % 23) / 10 - 1.1; // up to an hour either way
      const ang = (gi * 2.399 + c * 1.7) % 6.283;
      const dx = c === 0 ? 0 : fcos(ang) * 1.8, dz = c === 0 ? 0 : fsin(ang) * 1.8;
      const gi2 = groups.length;
      groups.push({ a: g.a + shift, l: g.l + shift, s: g.s.map((st) => [st[0], st[1], st[2] + shift, st[3] + shift]), dx, dz });
      const n = g.m.length;
      g.m.forEach((look, i) => {
        const a = (i / n) * 6.283 + gi * 0.7, r = n > 6 ? 0.6 + (i % 5) * 0.4 : 0.55;
        agents.push({ g: gi2, look, ox: fcos(a) * r, oz: fsin(a) * r, here: false, awake: false, x: 0, z: 0, facing: 0, flee: 0 });
      });
    });
  }
  return { groups, agents, gate: day.gate, awakeCount: 0, hereCount: 0, steps: 0 };
}

/** Where a guest's routine puts it at this hour (or null: not in the park). */
export function routinePos(c: Crowd, ag: Agent, hour: number): { x: number; z: number } | null {
  const g = c.groups[ag.g];
  if (hour < g.a || hour >= g.l) return null;
  let px = c.gate[0], pz = c.gate[1] - 1, pt = g.a;
  for (const st of g.s) {
    const sx = st[0] + g.dx + ag.ox * 2.2, sz = st[1] + g.dz + ag.oz * 2.2;
    if (hour < st[2]) { const f = (hour - pt) / Math.max(0.01, st[2] - pt); return { x: px + (sx - px) * f, z: pz + (sz - pz) * f } }
    if (hour < st[3]) return { x: sx, z: sz };
    px = sx; pz = sz; pt = st[3];
  }
  const gx = c.gate[0] + ag.ox, gz = c.gate[1] - 1, f = (hour - pt) / Math.max(0.01, g.l - pt);
  return { x: px + (gx - px) * f, z: pz + (gz - pz) * f };
}

/** One crowd step (1/hz of a second). raccoons: where the players are. */
export function stepCrowd(c: Crowd, hour: number, raccoons: { x: number; z: number }[]) {
  const T = CROWD, dt = 1 / T.hz, wake2 = T.wake_radius * T.wake_radius, sleep2 = (T.wake_radius + T.sleep_margin) ** 2;
  // Grid of awake guests, for keeping personal space (cell = 2 m).
  const grid = new Map<number, number[]>();
  const key = (x: number, z: number) => (Math.floor(x / 2) + 500) * 1000 + (Math.floor(z / 2) + 500);
  let awake = 0, here = 0;
  c.agents.forEach((ag, i) => {
    const tgt = routinePos(c, ag, hour);
    if (!tgt) { ag.here = false; ag.awake = false; return }
    here++;
    if (!ag.here) { ag.here = true; ag.x = tgt.x; ag.z = tgt.z }
    let near = Infinity, rx = 0, rz = 0;
    for (const r of raccoons) { const d = (r.x - tgt.x) ** 2 + (r.z - tgt.z) ** 2; if (d < near) { near = d; rx = r.x; rz = r.z } }
    if (!ag.awake && near < wake2) ag.awake = true;
    else if (ag.awake && near > sleep2 && (ag.x - tgt.x) ** 2 + (ag.z - tgt.z) ** 2 < 1) ag.awake = false;
    if (!ag.awake) { const mx = tgt.x - ag.x, mz = tgt.z - ag.z; if (mx * mx + mz * mz > 1e-6) ag.facing = facingOf(mx, mz); ag.x = tgt.x; ag.z = tgt.z; return }
    awake++;
    const k = key(ag.x, ag.z); let cell = grid.get(k); if (!cell) grid.set(k, (cell = [])); cell.push(i);
  });
  // Awake guests act for themselves.
  for (const cell of grid.values()) for (const i of cell) {
    const ag = c.agents[i], tgt = routinePos(c, ag, hour)!;
    let vx = tgt.x - ag.x, vz = tgt.z - ag.z;
    // a raccoon right there: run (for a moment), away from it
    for (const r of raccoons) { const ddx = ag.x - r.x, ddz = ag.z - r.z, d2 = ddx * ddx + ddz * ddz; if (d2 < T.scare_radius * T.scare_radius && ag.flee <= 0) ag.flee = T.flee_steps; if (ag.flee > 0 && d2 < 64) { const d = Math.sqrt(d2) || 1; vx = (ddx / d) * 3; vz = (ddz / d) * 3 } }
    if (ag.flee > 0) ag.flee--;
    // personal space: nudge away from awake guests in this cell and the eight around it
    const cx = Math.floor(ag.x / 2), cz = Math.floor(ag.z / 2);
    for (let ix = -1; ix <= 1; ix++) for (let iz = -1; iz <= 1; iz++) {
      const other = grid.get((cx + ix + 500) * 1000 + (cz + iz + 500)); if (!other) continue;
      for (const j of other) { if (j === i) continue; const o = c.agents[j], ddx = ag.x - o.x, ddz = ag.z - o.z, d2 = ddx * ddx + ddz * ddz; if (d2 < T.personal_space * T.personal_space && d2 > 1e-9) { const d = Math.sqrt(d2), push = (T.personal_space - d) / d * 4; vx += ddx * push; vz += ddz * push } }
    }
    const sp = Math.sqrt(vx * vx + vz * vz), max = ag.flee > 0 ? T.walk_speed * 2.4 : T.walk_speed * 1.6;
    if (sp > max) { vx = (vx / sp) * max; vz = (vz / sp) * max }
    if (sp > 0.05) ag.facing = facingOf(vx, vz);
    ag.x += vx * dt; ag.z += vz * dt;
  }
  c.awakeCount = awake; c.hereCount = here; c.steps++;
}

// Facing angle without Math.atan2 (which can differ between browsers): a cheap octant approximation is plenty for a heading.
function facingOf(x: number, z: number): number {
  const ax = Math.abs(x), az = Math.abs(z), a = ax > az ? az / ax : ax / Math.max(az, 1e-9);
  let t = a * (0.7853981633974483 + 0.273 * (1 - a)); // atan on [0,1]
  if (az > ax) t = 1.5707963267948966 - t;
  if (x < 0) t = 3.141592653589793 - t;
  if (z < 0) t = -t;
  return t;
}

/** A fingerprint of every guest's position: equal on two machines means they agree exactly. */
export function crowdHash(c: Crowd): string {
  let h = 2166136261;
  for (const ag of c.agents) { if (!ag.here) continue; for (const v of [Math.round(ag.x * 1000), Math.round(ag.z * 1000), ag.awake ? 1 : 0]) { h ^= v & 0xffff; h = Math.imul(h, 16777619); h ^= v >>> 16; h = Math.imul(h, 16777619) } }
  return (h >>> 0).toString(16).padStart(8, "0");
}

/** Bytes per second a host would send the other phone: today's way (every guest, every field, 20 times a second)
 *  vs sleep/wake (only awake guests; sleeping ones are worked out on both phones from the routine). */
export function netCost(c: Crowd, rate = 20) {
  const r2 = (v: number) => Math.round(v * 100) / 100;
  const full = c.agents.filter((a) => a.here).map((a, i) => ({ id: i, x: r2(a.x), z: r2(a.z), facing: r2(a.facing), look: a.look, from: 0, to: 0, wait: 0, food: null, bites: 0, startled: a.flee, pointing: 0, pointX: 0, pointZ: 0, calm: 0, lure: -1, lureT: 0, rx: 0, rz: 0 }));
  const lean = c.agents.map((a, i) => (a.awake ? [i, r2(a.x), r2(a.z), r2(a.facing), a.flee] : null)).filter(Boolean);
  return { today: JSON.stringify(full).length * rate, sleepWake: JSON.stringify(lean).length * rate };
}
