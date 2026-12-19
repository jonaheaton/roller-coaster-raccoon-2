// The crowd: a whole day of the planner's guests (planning/people.mjs, exported per day to crowd-week.json).
// Each guest is "asleep" on its routine unless a raccoon is near: where it is follows from its group's day and
// the clock (routinePos), which costs almost nothing and is the same on both phones, so it is never sent.
// world.ts (stepCrowdWorld) wakes guests near a raccoon into full Guests and puts them back to sleep later.
// Pure and deterministic: only + - * /, sqrt and fmath, no Math.random, no Date.
import { fsin, fcos } from "./fmath";
import { WAYPOINTS, EDGES } from "./world";
import { walkerClear } from "./geom";

export type CrowdDay = { day: string; gate: number[]; gates?: number[][]; groups: { m: number[]; a: number; l: number; s: number[][]; g?: number[] }[] };
export type Agent = {
  g: number; // group index (into the day, after copies)
  look: number; ox: number; oz: number; // outfit, and where in the group it stands
  here: boolean; awake: boolean;
  x: number; z: number; facing: number;
  stuck: number; // crowd steps spent awake, far from both raccoons, but not back on its route
};
// A group's day as it actually plays out: walks along the park's paths at walking pace, and stays at stops.
// Each leg: from t0 to t1 (park hours); pts is a polyline (walking) or a single point (staying).
type Leg = { t0: number; t1: number; pts: number[][]; len: number[] };
type Group = { a: number; end: number; legs: Leg[]; dx: number; dz: number; stopsPlanned: number; stopsMade: number };
export type Crowd = { groups: Group[]; agents: Agent[]; gate: number[]; awakeCount: number; hereCount: number; steps: number; hoursPerSec: number };

const DEFAULT_SPEED = 1.4, DEFAULT_MIN_STAY = 4; // (the game passes guest_walk_speed and crowd_min_stay)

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
function layDay(g: { a: number; l: number; s: number[][] }, gateIn: number[], gateOut: number[], hoursPerSec: number, shift: number, speed: number, minStaySecs: number): Omit<Group, "dx" | "dz"> {
  const speedH = speed / hoursPerSec; // metres per park hour
  const legs: Leg[] = [];
  const gateWp = nearestGuestWp(gateIn[0], gateIn[1]), exitWp = nearestGuestWp(gateOut[0], gateOut[1]);
  let t = g.a + shift, w = gateWp, made = 0;
  const leave = g.l + shift;
  const walkH = (a: number, b: number) => { const r = route(a, b); let d = 0; for (let i = 1; i < r.length; i++) { const p = WAYPOINTS[r[i - 1]], q = WAYPOINTS[r[i]]; d += Math.sqrt((p.x - q.x) ** 2 + (p.z - q.z) ** 2) } return d / speedH };
  const walkTo = (to: number, tail?: number[]) => { const pts = route(w, to).map((i) => [WAYPOINTS[i].x, WAYPOINTS[i].z]); if (tail) pts.push(tail); if (pts.length === 1) pts.push(pts[0]); const len = polyLen(pts); const t1 = t + len[len.length - 1] / speedH; legs.push({ t0: t, t1, pts, len }); t = t1; w = to };
  legs.push({ t0: t, t1: t, pts: [[gateIn[0], gateIn[1]]], len: [0] });
  for (const st of g.s) {
    const s1 = st[3] + shift;
    if (t >= s1 - 0.02 || t >= leave) continue; // too late for this one
    const to = nearestGuestWp(st[0], st[1]), minStay = minStaySecs * hoursPerSec;
    if (t + walkH(w, to) + minStay + walkH(to, exitWp) > leave) continue; // no time left for it and the walk out
    walkTo(to);
    const t1 = Math.min(Math.max(t + minStay, s1), leave - walkH(to, exitWp));
    legs.push({ t0: t, t1, pts: [[WAYPOINTS[to].x, WAYPOINTS[to].z]], len: [0] }); t = t1; made++;
  }
  const out = leave - walkH(w, exitWp); // set off for the gate in time to be out by the leaving time
  if (t < out) { legs.push({ t0: t, t1: out, pts: [[WAYPOINTS[w].x, WAYPOINTS[w].z]], len: [0] }); t = out }
  walkTo(exitWp, [gateOut[0], gateOut[1]]);
  return { a: g.a + shift, end: t, legs, stopsPlanned: g.s.length, stopsMade: made };
}

/** Build the crowd. copies > 1 adds more groups (time-shifted, nudged sideways) to test bigger days. */
export function createCrowd(day: CrowdDay, copies = 1, hoursPerSec = 1 / 45, speed = DEFAULT_SPEED, minStaySecs = DEFAULT_MIN_STAY): Crowd {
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
      groups.push({ ...layDay(g, gates[gi1] ?? gates[0], gates[gi2o] ?? gates[0], hoursPerSec, shift, speed, minStaySecs), dx, dz });
      const n = g.m.length;
      g.m.forEach((look, i) => {
        const a = (i / n) * 6.283 + gi * 0.7, r = n > 6 ? 0.6 + (i % 5) * 0.4 : 0.55;
        agents.push({ g: gi2, look, ox: fcos(a) * r, oz: fsin(a) * r, here: false, awake: false, x: 0, z: 0, facing: 0, stuck: 0 });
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

/** A fingerprint of every guest's position: equal on two machines means they agree exactly. */
export function crowdHash(c: Crowd): string {
  let h = 2166136261;
  // (awake guests are left out: in the game they're full guests, sent by the host, not worked out on each phone)
  for (const ag of c.agents) { if (!ag.here || ag.awake) continue; for (const v of [Math.round(ag.x * 1000), Math.round(ag.z * 1000)]) { h ^= v & 0xffff; h = Math.imul(h, 16777619); h ^= v >>> 16; h = Math.imul(h, 16777619) } }
  return (h >>> 0).toString(16).padStart(8, "0");
}
