// Crowd test (prototype, not yet part of the game): a whole day of planner guests in the park.
// Far from both raccoons a guest "sleeps": its position is worked out from its routine and the clock,
// which costs almost nothing and needs no syncing (both phones can compute it). Near a raccoon it
// "wakes": it walks for itself, keeps its distance from others, and scatters from a raccoon that gets
// too close. Pure and deterministic: only + - * /, sqrt and fmath, no Math.random, no Date.
import { fsin, fcos, fatan2 } from "./fmath";
import { WAYPOINTS, EDGES } from "./world";
import { walkerClear } from "./geom";

export type CrowdDay = { day: string; gate: number[]; gates?: number[][]; groups: { m: number[]; a: number; l: number; s: number[][]; g?: number[] }[] };
export type Agent = {
  g: number; // group index (into the day, after copies)
  look: number; ox: number; oz: number; // outfit, and where in the group it stands
  here: boolean; awake: boolean;
  x: number; z: number; facing: number;
  flee: number; // crowd steps left running from a raccoon
  stuck: number; // crowd steps spent awake, far from both raccoons, but not back on its route
};
// A group's day as it actually plays out: walks along the park's paths at walking pace, and stays at stops.
// Each leg: from t0 to t1 (park hours); pts is a polyline (walking) or a single point (staying).
type Leg = { t0: number; t1: number; pts: number[][]; len: number[] };
type Group = { a: number; end: number; legs: Leg[]; dx: number; dz: number; stopsPlanned: number; stopsMade: number };
export type Crowd = { groups: Group[]; agents: Agent[]; gate: number[]; awakeCount: number; hereCount: number; steps: number; hoursPerSec: number };

export const CROWD = {
  wake_radius: 12, // a guest this close to either raccoon wakes up and acts for itself
  sleep_margin: 4, // and goes back to sleep this much further away (so it doesn't flicker)
  walk_speed: 1.4, // m/s (the game passes its guest_walk_speed)
  personal_space: 0.7, // awake guests keep this far apart
  scare_radius: 2.6, // a raccoon this close makes an awake guest run
  flee_steps: 30, // how long it runs (crowd steps)
  hz: 30, // crowd steps per second (every other game tick)
  min_stay: 4, // real seconds a guest stays at a stop at least (when the day runs ahead of them)
  give_up: 3, // seconds an awake guest that can't get back to its route keeps trying before it goes back to sleep
};

// ---------- the guests' path network (the game's own waypoints, without the staff-only backlot) ----------
let NB: [number, number][][] = [];
function graph() {
  if (NB.length) return; NB = WAYPOINTS.map(() => []);
  for (const [a, b] of EDGES) { if (WAYPOINTS[a].staff || WAYPOINTS[b].staff) continue; const dx = WAYPOINTS[a].x - WAYPOINTS[b].x, dz = WAYPOINTS[a].z - WAYPOINTS[b].z, d = Math.sqrt(dx * dx + dz * dz); NB[a].push([b, d]); NB[b].push([a, d]) }
}
function nearestGuestWp(x: number, z: number): number {
  graph();
  let best = -1, bd = Infinity;
  WAYPOINTS.forEach((p, i) => { if (p.staff || !NB[i].length) return; const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < bd) { bd = d; best = i } });
  return best;
}
const routeCache = new Map<number, number[]>();
/** Shortest walk between two waypoints (Dijkstra; ties broken by index so it is the same everywhere). */
function route(a: number, b: number): number[] {
  graph();
  const key = a * 1000 + b; const hit = routeCache.get(key); if (hit) return hit;
  const dist = WAYPOINTS.map(() => Infinity), prev = WAYPOINTS.map(() => -1), done = WAYPOINTS.map(() => false);
  dist[a] = 0;
  for (;;) {
    let u = -1; for (let i = 0; i < dist.length; i++) if (!done[i] && dist[i] < Infinity && (u < 0 || dist[i] < dist[u])) u = i;
    if (u < 0 || u === b) break; done[u] = true;
    for (const [v, w] of NB[u]) if (dist[u] + w < dist[v]) { dist[v] = dist[u] + w; prev[v] = u }
  }
  const out: number[] = []; if (dist[b] === Infinity) { out.push(a, b) } else { for (let u = b; u >= 0; u = prev[u]) out.unshift(u) }
  routeCache.set(key, out); return out;
}
const polyLen = (pts: number[][]) => { const len = [0]; for (let i = 1; i < pts.length; i++) { const dx = pts[i][0] - pts[i - 1][0], dz = pts[i][1] - pts[i - 1][1]; len.push(len[i - 1] + Math.sqrt(dx * dx + dz * dz)) } return len };

/** Lay out a group's day: walk to each stop along the paths at walking pace, stay until the stop's planned end
 *  (or a few seconds, if they got there late), skip stops they're too late for, and walk out at the end. */
function layDay(g: { a: number; l: number; s: number[][] }, gateIn: number[], gateOut: number[], hoursPerSec: number, shift: number, speed: number): Omit<Group, "dx" | "dz"> {
  const speedH = speed / hoursPerSec; // metres per park hour
  const legs: Leg[] = [];
  const gateWp = nearestGuestWp(gateIn[0], gateIn[1]), exitWp = nearestGuestWp(gateOut[0], gateOut[1]);
  let t = g.a + shift, w = gateWp, made = 0;
  const leave = g.l + shift;
  const walkH = (a: number, b: number) => { const r = route(a, b); let d = 0; for (let i = 1; i < r.length; i++) { const p = WAYPOINTS[r[i - 1]], q = WAYPOINTS[r[i]]; d += Math.sqrt((p.x - q.x) ** 2 + (p.z - q.z) ** 2) } return d / speedH };
  const walkTo = (to: number, tail?: number[]) => { const pts = route(w, to).map((i) => [WAYPOINTS[i].x, WAYPOINTS[i].z]); if (tail) pts.push(tail); if (pts.length === 1) pts.push(pts[0]); const len = polyLen(pts); const t1 = t + len[len.length - 1] / speedH; legs.push({ t0: t, t1, pts, len }); t = t1; w = to };
  legs.push({ t0: t, t1: t, pts: [[gateIn[0], gateIn[1]]], len: [0] });
  for (const st of g.s) {
    const s0 = st[2] + shift, s1 = st[3] + shift;
    if (t >= s1 - 0.02 || t >= leave) continue; // too late for this one
    const to = nearestGuestWp(st[0], st[1]), minStay = CROWD.min_stay * hoursPerSec;
    if (t + walkH(w, to) + minStay + walkH(to, exitWp) > leave) continue; // no time left for it and the walk out
    walkTo(to);
    const t1 = Math.min(Math.max(t + minStay, s1), leave - walkH(to, exitWp));
    legs.push({ t0: t, t1, pts: [[WAYPOINTS[to].x, WAYPOINTS[to].z]], len: [0] }); t = t1; made++;
    void s0;
  }
  const out = leave - walkH(w, exitWp); // set off for the gate in time to be out by the leaving time
  if (t < out) { legs.push({ t0: t, t1: out, pts: [[WAYPOINTS[w].x, WAYPOINTS[w].z]], len: [0] }); t = out }
  walkTo(exitWp, [gateOut[0], gateOut[1]]);
  return { a: g.a + shift, end: t, legs, stopsPlanned: g.s.length, stopsMade: made };
}

/** Build the crowd. copies > 1 adds more groups (time-shifted, nudged sideways) to test bigger days. */
export function createCrowd(day: CrowdDay, copies = 1, hoursPerSec = 1 / 45, speed = CROWD.walk_speed): Crowd {
  const groups: Group[] = [], agents: Agent[] = [];
  const whole = Math.floor(copies), part = copies - whole;
  for (let c = 0; c < Math.ceil(copies); c++) {
    day.groups.forEach((g, gi) => {
      if (c === whole && ((gi * 37) % 100) / 100 >= part) return; // a fraction of a copy: keep that share of groups
      const shift = c === 0 ? 0 : ((gi * 13 + c * 7) % 23) / 10 - 1.1; // up to an hour either way
      const ang = (gi * 2.399 + c * 1.7) % 6.283;
      const dx = c === 0 ? 0 : fcos(ang) * 1.8, dz = c === 0 ? 0 : fsin(ang) * 1.8;
      const gi2 = groups.length;
      const gates = day.gates ?? [[day.gate[0], day.gate[1] - 1]], gi1 = g.g?.[0] ?? 0, gi2o = g.g?.[1] ?? gi1;
      groups.push({ ...layDay(g, gates[gi1] ?? gates[0], gates[gi2o] ?? gates[0], hoursPerSec, shift, speed), dx, dz });
      const n = g.m.length;
      g.m.forEach((look, i) => {
        const a = (i / n) * 6.283 + gi * 0.7, r = n > 6 ? 0.6 + (i % 5) * 0.4 : 0.55;
        agents.push({ g: gi2, look, ox: fcos(a) * r, oz: fsin(a) * r, here: false, awake: false, x: 0, z: 0, facing: 0, flee: 0, stuck: 0 });
      });
    });
  }
  return { groups, agents, gate: day.gate, awakeCount: 0, hereCount: 0, steps: 0, hoursPerSec };
}

/** Where a guest's routine puts it at this hour (or null: not in the park). */
export function routinePos(c: Crowd, ag: Agent, hour: number): { x: number; z: number } | null {
  const g = c.groups[ag.g];
  if (hour < g.a || hour >= g.end) return null;
  let lo = 0, hi = g.legs.length - 1; // the leg we're in (legs are in time order)
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (g.legs[m].t0 <= hour) lo = m; else hi = m - 1 }
  const L = g.legs[lo];
  let x: number, z: number, spread: number;
  if (L.pts.length === 1 || L.t1 <= L.t0) { const p = L.pts[L.pts.length - 1]; x = p[0]; z = p[1]; spread = 1.5 }
  else {
    const total = L.len[L.len.length - 1], d = total * Math.min(1, (hour - L.t0) / (L.t1 - L.t0));
    let k = 1; while (k < L.len.length - 1 && L.len[k] < d) k++;
    const seg = L.len[k] - L.len[k - 1], f = seg > 0 ? (d - L.len[k - 1]) / seg : 1;
    x = L.pts[k - 1][0] + (L.pts[k][0] - L.pts[k - 1][0]) * f; z = L.pts[k - 1][1] + (L.pts[k][1] - L.pts[k - 1][1]) * f; spread = 0.8;
  }
  // stand a little apart from the rest of the group, but never inside anything
  const px = x + g.dx * 0.4 + ag.ox * spread, pz = z + g.dz * 0.4 + ag.oz * spread;
  if (walkerClear(px, pz, 0.3)) return { x: px, z: pz };
  const qx = x + ag.ox * 0.4, qz = z + ag.oz * 0.4;
  return walkerClear(qx, qz, 0.3) ? { x: qx, z: qz } : { x, z };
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
    else if (ag.awake && near > sleep2) {
      if ((ag.x - tgt.x) ** 2 + (ag.z - tgt.z) ** 2 < 1 || ++ag.stuck > CROWD.give_up * CROWD.hz) { ag.awake = false; ag.stuck = 0 }
    } else ag.stuck = 0;
    if (!ag.awake) { const mx = tgt.x - ag.x, mz = tgt.z - ag.z; if (mx * mx + mz * mz > 1e-6) ag.facing = fatan2(mx, mz); ag.x = tgt.x; ag.z = tgt.z; return }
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
    if (sp > 0.05) ag.facing = fatan2(vx, vz);
    // move, sliding along anything in the way (hedges, fences, water, pens)
    const nx = ag.x + vx * dt, nz = ag.z + vz * dt;
    if (walkerClear(nx, nz, 0.3)) { ag.x = nx; ag.z = nz }
    else if (walkerClear(nx, ag.z, 0.3)) ag.x = nx;
    else if (walkerClear(ag.x, nz, 0.3)) ag.z = nz;
  }
  c.awakeCount = awake; c.hereCount = here; c.steps++;
}

/** A fingerprint of every guest's position: equal on two machines means they agree exactly. */
export function crowdHash(c: Crowd): string {
  let h = 2166136261;
  // (awake guests are left out: in the game they're full guests, sent by the host, not worked out on each phone)
  for (const ag of c.agents) { if (!ag.here || ag.awake) continue; for (const v of [Math.round(ag.x * 1000), Math.round(ag.z * 1000)]) { h ^= v & 0xffff; h = Math.imul(h, 16777619); h ^= v >>> 16; h = Math.imul(h, 16777619) } }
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
