// The hands on the controller. A Crew plays both raccoons through Commands only, with a person's
// limits: it reacts late, re-aims a few times a second, wobbles, fumbles, and (solo) holds one
// raccoon at a time and has to swap. Everything a bot does is a generator: one `yield` = one tick.
import { isPocketed } from "../src/sim/pockets";
import type { Command, GameState, Who } from "../src/sim/state";
import { createRng, type Rng } from "../src/sim/rng";
import { mischiefLabel } from "../src/sim/mischief";
import { type Guard, type Thing, stackRole, disguised, TICKET_WINDOW, WAYPOINTS } from "../src/sim/world";
import { grabLabel, BUSHES } from "../src/sim/attractions";
import { foamReach } from "../src/sim/messes";
import { LAYOUT, insidePark } from "../src/sim/level";
import { ZOO, inPen, inYard } from "../src/sim/zoo";
import { type P, plan } from "./nav";

export type Gen<T = void> = Generator<void, T, void>;
export type Traits = {
  react: number; // ticks from seeing something to pressing a button (mean; varies 0.8x to 1.5x)
  aim: number; // ticks between corrections of the stick
  wobble: number; // radians of random error on the stick
  care: number; // how much a route bends round officers (0: not at all)
  run: boolean; // runs everywhere, or only when chased
  fumble: number; // chance of pressing the wrong button first
  solo: boolean; // one raccoon at a time, with swap
  sight: number; // m: how far off it notices officers (roughly what the camera shows)
};
/** An attempt went wrong: caught, chased off, stuck, no route, timed out. */
export class Fail extends Error { constructor(public reason: string) { super(reason); } }
/** The round is over (the ride began, or it's finished). */
export class Over extends Error {}
export const dist = (a: P, b: P) => Math.hypot(a.x - b.x, a.z - b.z);

export class Crew {
  out: Command[] = [];
  active: Who = 0;
  rng: Rng;
  swaps = 0;
  /** Where the bot itself gave up making progress (the harness measures being stuck separately). */
  stuckLog: { tick: number; who: Who; x: number; y: number; z: number; tx: number; tz: number }[] = [];
  seen = new Set<string>();
  private chasedFor: [number, number] = [0, 0];
  constructor(public s: GameState, public t: Traits, seed: number) { this.rng = createRng((seed * 7919 + 13) >>> 0); }
  get w() { return this.s.w; }
  r(who: Who) { return this.s.raccoons[who]; }
  other(who: Who): Who { return who === 0 ? 1 : 0; }
  rand(a = 0, b = 1) { return a + (b - a) * this.rng.next(); }
  chance(p: number) { return this.rng.next() < p; }
  pick<T>(a: readonly T[]): T { return a[Math.floor(this.rng.next() * a.length) % a.length]; }
  private cmd(c: Command) {
    if (this.t.solo && "who" in c && c.who !== this.active) throw new Error(`lab bug: solo bot moved raccoon ${c.who} while holding ${this.active}`);
    this.out.push(c);
  }
  reaction() { return Math.max(15, Math.round(this.t.react * this.rand(0.8, 1.5))); }

  /** Called once per tick by the round, before the bot thinks. */
  observe() { for (const i of [0, 1] as Who[]) this.chasedFor[i] = this.hunter(i) ? this.chasedFor[i] + 1 : 0; }
  // ---------- one tick ----------
  /** Let a tick pass. brave: don't break off when an officer gives chase. */
  *tick(who: Who, brave = false): Gen {
    yield;
    const s = this.s, r = this.r(who);
    if (s.phase !== "playing" || s.w.finale >= 0) throw new Over();
    if (r.caught) throw new Fail("caught");
    if (!brave && this.hunted(who)) throw new Fail("chased");
  }
  /** The officer chasing this raccoon, if any (the "!" over their head). */
  hunter(who: Who): Guard | undefined { return this.w.guards.find((g) => g.mode === "chase" && g.target === who); }
  /** ...and the player has had time to notice. */
  hunted(who: Who) { return this.chasedFor[who] > this.t.react; }
  *wait(who: Who, secs: number, brave = false): Gen { yield* this.use(who); this.cmd({ type: "move", who, dx: 0, dz: 0 }); for (let i = 0; i < secs * 60; i++) yield* this.tick(who, brave); }
  /** Wait until something is so, then react to it. False if it never happened (or was gone again by then). */
  *until(who: Who, ok: () => boolean, secs: number, brave = false): Gen<boolean> {
    for (let i = 0; i < secs * 60; i++) {
      if (ok()) { const n = this.reaction(); for (let k = 0; k < n; k++) yield* this.tick(who, brave); if (ok()) return true; }
      yield* this.tick(who, brave);
    }
    return false;
  }
  /** Solo: put this raccoon in hand (the other one stops where it is). */
  *use(who: Who): Gen {
    if (!this.t.solo || this.active === who) return;
    this.cmd({ type: "move", who: this.active, dx: 0, dz: 0 });
    this.active = who; this.swaps++;
    const n = this.reaction(); for (let i = 0; i < n; i++) yield* this.tick(who, true);
  }
  /** Two things at once with two players; one after the other alone. */
  *both(a: Gen<unknown>, b: Gen<unknown>): Gen {
    if (this.t.solo) { yield* a as Gen; yield* b as Gen; return; }
    let da = false, db = false;
    while (!da || !db) {
      // (each generator yields once a tick; step both, then let the tick pass)
      if (!da) da = !!a.next().done;
      if (!db) db = !!b.next().done;
      if (!da || !db) yield;
    }
  }

  // ---------- buttons ----------
  *press(who: Who, b: "jump" | "chitter" | "mischief" | "grab" | "stack" | "throw"): Gen {
    yield* this.use(who);
    if (this.chance(this.t.fumble)) { this.button(who, this.pick(["jump", "mischief", "grab"] as const)); const n = this.reaction(); for (let i = 0; i < n; i++) yield* this.tick(who, true); }
    this.button(who, b);
    yield* this.tick(who, true);
  }
  private button(who: Who, b: "jump" | "chitter" | "mischief" | "grab" | "stack" | "throw") { this.cmd(b === "grab" ? { type: "grab", who, drop: !!this.r(who).holding } : { type: b, who }); }
  label(who: Who) { return grabLabel(this.w, this.r(who), this.s.t); }
  /** What the Mischief button says ("" for Chitter). */
  mess(who: Who) { return mischiefLabel(this.w, this.r(who), this.s.t) ?? ""; }
  /** Press Mischief once it reads as wanted. */
  *mischief(who: Who, want: string, secs = 3, brave = false): Gen<boolean> {
    yield* this.use(who);
    if (!(yield* this.until(who, () => this.mess(who) === want, secs, brave))) return false;
    yield* this.press(who, "mischief");
    return true;
  }
  /** Press Grab once the button reads as wanted. */
  *grabLabel(who: Who, want: string, secs = 3, brave = false): Gen<boolean> {
    yield* this.use(who);
    if (!(yield* this.until(who, () => this.label(who) === want, secs, brave))) return false;
    yield* this.press(who, "grab");
    return true;
  }
  /** Put down what's in its mouth. (By a manhole or a machine, Grab does something else: step away and try again.) */
  *drop(who: Who): Gen {
    const r = this.r(who);
    for (let k = 0; k < 4 && r.holding; k++) {
      yield* this.use(who);
      this.cmd({ type: "grab", who, drop: true });
      for (let i = 0; i < 13; i++) yield* this.tick(who, true);
      if (!r.holding) return;
      if (r.sewer) { this.cmd({ type: "grab", who, drop: true }); for (let i = 0; i < 40; i++) yield* this.tick(who, true); }
      const a = this.rand(0, 6.283); yield* this.pushTo(who, { x: r.x + Math.sin(a) * 3, z: r.z + Math.cos(a) * 3 }, () => false, 0.8, false, true);
    }
  }

  // ---------- the stick ----------
  stick(who: Who, dx: number, dz: number, sprint = false) {
    const a = (this.rng.next() - 0.5) * 2 * this.t.wobble, c = Math.cos(a), s = Math.sin(a);
    this.cmd({ type: "move", who, dx: dx * c - dz * s, dz: dx * s + dz * c, sprint });
  }
  stop(who: Who) { this.cmd({ type: "move", who, dx: 0, dz: 0 }); }
  /** Turn to face a point (a nudge of the stick). */
  *face(who: Who, p: P): Gen {
    yield* this.use(who);
    const r = this.r(who), d = dist(r, p) || 1;
    this.cmd({ type: "move", who, dx: ((p.x - r.x) / d) * 0.12, dz: ((p.z - r.z) / d) * 0.12 });
    for (let i = 0; i < 5; i++) yield* this.tick(who, true);
    this.stop(who); yield* this.tick(who, true);
  }
  /** Push straight at a point for a while, until something is so. */
  *pushTo(who: Who, p: P, done: () => boolean, secs: number, sprint = false, brave = false): Gen<boolean> {
    yield* this.use(who);
    for (let i = 0; i < secs * 60; i++) {
      if (done()) { this.stop(who); return true; }
      if (i % this.t.aim === 0) { const r = this.r(who), d = dist(r, p) || 1, k = Math.min(1, Math.max(0.35, d / 0.5)); this.stick(who, ((p.x - r.x) / d) * k, ((p.z - r.z) / d) * k, sprint && d > 0.8); }
      yield* this.tick(who, brave);
    }
    this.stop(who);
    return done();
  }
  /** Walk up to something and climb it. */
  *climbOnto(who: Who, p: P, top: number, secs = 6): Gen {
    if (Math.abs(this.r(who).y - top) < 0.06 && dist(this.r(who), p) < 1.5) return;
    yield* this.go(who, p, { near: 1.0 });
    const r = this.r(who);
    const ok = yield* this.pushTo(who, p, () => r.y > top - 0.06 && r.grounded && !r.climb, secs);
    if (!ok) throw new Fail("couldn't climb");
  }
  /** Jump, steering for a point; done when it lands. */
  *jumpTo(who: Who, p: P, sprint = false): Gen {
    yield* this.use(who);
    const r = this.r(who), dd = dist(r, p) || 1;
    this.stick(who, (p.x - r.x) / dd, (p.z - r.z) / dd, sprint);
    this.cmd({ type: "jump", who });
    yield* this.tick(who, true); yield* this.tick(who, true); yield* this.tick(who, true);
    for (let i = 0; i < 180 && !(r.grounded && !r.climb); i++) {
      if (i % 6 === 0) { const d = dist(r, p); if (d < 0.18) this.stop(who); else this.stick(who, (p.x - r.x) / d, (p.z - r.z) / d, sprint && d > 0.8); }
      yield* this.tick(who, true);
    }
    this.stop(who);
  }

  // ---------- getting about ----------
  /** How much a route should avoid this spot: near an officer, worse in front of one. */
  danger(who: Who): ((x: number, z: number) => number) | undefined {
    const me = this.r(who), care = this.t.care;
    if (!care || disguised(this.w, who)) return undefined;
    const gs = this.w.guards.filter((g) => dist(g, me) < this.t.sight && !["snack", "slip", "gaze", "dunk", "brawl", "bag"].includes(g.mode));
    if (!gs.length) return undefined;
    const near = gs.map((g) => ({ x: g.x, z: g.z, fx: Math.sin(g.facing), fz: Math.cos(g.facing) }));
    return (x, z) => {
      if (!insidePark(x, z)) return 0;
      let c = 0;
      for (const g of near) { const dx = x - g.x, dz = z - g.z, d = Math.sqrt(dx * dx + dz * dz); if (d < 2.5) c += 8 * care; else if (d < 9 && dx * g.fx + dz * g.fz > 0.6 * d) c += 4 * care; else if (d < 4) c += 2 * care; }
      return c;
    };
  }
  /** Walk to a point by the routes a raccoon can use. In a stack, this moves the bottom one. */
  *go(who: Who, to: P, o: { near?: number; climb?: boolean; run?: boolean; secs?: number; brave?: boolean } = {}): Gen {
    yield* this.use(who);
    yield* this.getOut(who, to);
    const near = o.near ?? 0.35, end = this.s.tick + (o.secs ?? 90) * 60, canClimb = o.climb ?? !stackRole(this.w, who);
    const r = this.r(who);
    let path: P[] | null = null, planned = 0, lastX = r.x, lastZ = r.z, lastT = this.s.tick, stucks = 0;
    while (dist(r, to) > near) {
      if (this.s.tick > end) throw new Fail("too slow");
      const hot = !!this.hunter(who);
      if (!path || !path.length || (this.t.care > 0 && this.s.tick - planned > 100 && this.danger(who))) {
        path = plan(this.s, r, to, { climb: canClimb, keys: r.pockets.includes("keys"), danger: this.danger(who) }); planned = this.s.tick;
        if (!path) throw new Fail("no route");
      }
      const last = path.length === 1, p = path[0], d = dist(r, p);
      if (d < (last ? Math.min(near, 0.35) : 0.45)) { path.shift(); if (last) { if (dist(r, to) > near && dist(p, to) > 0.05) { this.stop(who); return; } } continue; }
      const k = last ? Math.min(1, Math.max(0.35, d / 0.6)) : 1, sprint = canClimb && (hot || (o.run ?? this.t.run)) && (!last || d > 1.5);
      this.stick(who, ((p.x - r.x) / d) * k, ((p.z - r.z) / d) * k, sprint);
      for (let i = 0; i < this.t.aim; i++) yield* this.tick(who, true);
      // Not getting anywhere? Jump, try another way, plan again.
      if (this.s.tick - lastT >= 75) {
        if (Math.hypot(r.x - lastX, r.z - lastZ) < 0.35 && !r.climb && r.stun <= 0) {
          this.stuckLog.push({ tick: this.s.tick, who, x: r.x, y: r.y, z: r.z, tx: to.x, tz: to.z });
          if (++stucks > 8) throw new Fail("stuck");
          const a = this.rand(0, 6.283); this.stick(who, Math.sin(a), Math.cos(a)); if (canClimb) this.cmd({ type: "jump", who });
          for (let i = 0; i < 40; i++) yield* this.tick(who, true);
          path = null;
        }
        lastX = r.x; lastZ = r.z; lastT = this.s.tick;
      }
      if (hot && !o.brave && this.hunted(who) && dist(this.hunter(who) ?? r, r) < 3 && !canClimb) throw new Fail("chased");
    }
    this.stop(who); yield* this.tick(who, true);
  }
  /** Out of a ride car, the sewer, the quarantine pen or the keepers' yard before setting off. */
  *getOut(who: Who, to: P): Gen {
    const r = this.r(who), z = this.w.zoo;
    if (r.ride) { yield* this.press(who, "jump"); for (let i = 0; i < 90; i++) yield* this.tick(who, true); }
    if (r.sewer) { for (let i = 0; i < 600 && r.sewer; i++) { if (this.label(who) === "Climb out") yield* this.press(who, "grab"); yield* this.tick(who, true); } }
    if (inPen(r.x, r.z) && !inPen(to.x, to.z) && !z.gates.pendoor) {
      yield* this.pushTo(who, { x: ZOO.penDoor.x + 0.55, z: ZOO.penDoor.z }, () => this.label(who) === "Lift latch" && r.x < ZOO.penDoor.x + 0.8, 6, false, true);
      yield* this.grabLabel(who, "Lift latch", 2, true);
    }
    if (inYard(r.x, r.z) && !inYard(to.x, to.z) && !z.gates.yardgate) {
      yield* this.go(who, { x: ZOO.yardGate.x, z: ZOO.yardGate.z - 0.7 }, { near: 0.4, secs: 20, brave: true });
      yield* this.grabLabel(who, "Open gate", 3, true);
    }
  }

  // ---------- together ----------
  /** Both at one spot, then `top` climbs on. False if it didn't work. */
  *stackAt(top: Who, p: P): Gen {
    const st = this.w.stack, bottom = this.other(top);
    if (st) { if (st.top === top) { yield* this.go(st.bottom as Who, p, { near: 0.3 }); return; } yield* this.unstack(); }
    yield* this.both(this.go(bottom, p, { near: 0.3 }), this.go(top, p, { near: 0.9 }));
    for (let k = 0; k < 4 && !this.w.stack; k++) {
      const a = this.r(top), b = this.r(bottom);
      if (dist(a, b) > 1.1) yield* this.go(top, b, { near: 0.8 });
      yield* this.until(top, () => a.grounded && b.grounded && a.stun <= 0 && b.stun <= 0 && Math.abs(a.y - b.y) <= 0.35, 2);
      yield* this.press(top, "stack");
    }
    if (!this.w.stack) throw new Fail("couldn't stack");
  }
  *unstack(): Gen { const st = this.w.stack; if (!st) return; const who = (this.t.solo ? this.active : st.top) as Who; yield* this.press(who, "stack"); for (let i = 0; i < 40; i++) yield* this.tick(who, true); }

  /** Pick up a loose thing of this kind (nearest). */
  *pickUp(who: Who, kind: Thing, within = 200): Gen {
    const got = () => this.r(who).holding === kind || (this.r(who).pockets as Thing[]).includes(kind);
    if (got()) return;
    if (!isPocketed(kind)) yield* this.drop(who); // (full paws are no trouble for a pocket)
    for (let k = 0; k < 4; k++) {
      const r = this.r(who), it = this.w.items.filter((i) => i.kind === kind && !i.flying && dist(i, r) < within).sort((a, b) => dist(a, r) - dist(b, r))[0];
      if (!it) throw new Fail(`no ${kind} to pick up`);
      yield* this.go(who, it, { near: 0.6 });
      yield* this.until(who, () => dist(it, r) < 0.85 && it.y - r.y < 1.2, 1);
      if (this.w.items.includes(it)) yield* this.press(who, "grab");
      if (got()) return;
      yield* this.drop(who);
    }
    throw new Fail(`couldn't pick up ${kind}`);
  }

  // ---------- trouble ----------
  /** Get away: up a tree (they never look up), into a bush, or just run. */
  *evade(who: Who): Gen {
    yield* this.use(who);
    if (this.w.stack && this.t.solo && !disguised(this.w, who)) yield* this.unstack();
    for (let k = 0; k < 6; k++) {
      const g = this.hunter(who), r = this.r(who); if (!g) break;
      const away = (p: P) => dist(p, g) - 0.4 * dist(p, r) + this.rand(0, 3);
      const trees = LAYOUT.climb.trees.map(([x, z]) => ({ x, z })).filter((p) => dist(p, r) < 14 && dist(p, r) < dist(p, g));
      if (this.t.care >= 0.5 && trees.length && this.chance(0.6)) {
        yield* this.go(who, trees.sort((a, b) => dist(a, r) - dist(b, r))[0], { near: 1.0, run: true, brave: true, secs: 12 });
        const t0 = trees[0];
        yield* this.pushTo(who, t0, () => r.y > 2.2, 3, true, true);
        for (let i = 0; i < 14 * 60 && this.w.guards.some((q) => dist(q, r) < 7 && q.mode !== "patrol"); i++) yield* this.tick(who, true);
        continue;
      }
      // Into the fountain's foam, on the far side from the officer, and keep still till they've given up.
      const suds = this.w.messes.list.find((m) => m.foam !== undefined), reach = suds ? foamReach(suds, this.s.t) : 0;
      if (suds && reach > 4.5 && dist(suds, r) < 16 && this.chance(0.8)) {
        const spots = Array.from({ length: 12 }, (_, i) => ({ x: suds.x + Math.sin(i * 0.5236) * (reach - 0.7), z: suds.z + Math.cos(i * 0.5236) * (reach - 0.7) })), to = spots.sort((a, b) => dist(a, r) - 0.8 * dist(a, g) - (dist(b, r) - 0.8 * dist(b, g)))[0];
        yield* this.go(who, to, { near: 0.5, run: true, brave: true, secs: 9 }); this.stop(who);
        for (let i = 0; i < 9 * 60 && this.hunter(who) && dist(g, r) > 2.3; i++) yield* this.tick(who, true);
        if (!this.hunter(who)) break;
        continue;
      }
      const spots = [...BUSHES, ...WAYPOINTS.filter((p) => !p.staff)].filter((p) => dist(p, r) > 6 && dist(p, r) < 26 && insidePark(p.x, p.z));
      const to = spots.map((p) => ({ p, v: away(p) })).sort((a, b) => b.v - a.v)[0]?.p; if (!to) break;
      yield* this.go(who, to, { near: 0.8, run: true, brave: true, secs: 14 });
    }
  }
  /** After a failed attempt: free or fetch whoever got bagged, shake off a chase. */
  *recover(who: Who): Gen {
    const r = this.r(who), pal = this.other(who);
    if (r.caught) {
      const g = this.w.guards.find((q) => q.mode === "bag" && q.target === who);
      if (this.t.solo && g && !this.r(pal).caught && dist(this.r(pal), g) < 12 && this.chance(0.7)) {
        try { yield* this.go(pal, g, { near: 2.1, run: true, brave: true, secs: 4 }); yield* this.press(pal, "chitter"); } catch (e) { if (!(e instanceof Fail)) throw e; }
      }
      while (r.caught || r.stun > 0) yield* this.idle(who);
    }
    for (const i of this.t.solo ? [who, pal] : [who]) if (this.hunter(i)) { try { yield* this.evade(i); } catch (e) { if (!(e instanceof Fail)) throw e; } }
    while (r.caught || r.stun > 0) yield* this.idle(who);
  }
  /** A tick that can't fail (while in the sack, say). */
  *idle(_who: Who): Gen { yield; if (this.s.phase !== "playing" || this.w.finale >= 0) throw new Over(); }
  atWindow(who: Who) { return dist(this.r(who), TICKET_WINDOW) <= this.s.t.window_reach; }
}
