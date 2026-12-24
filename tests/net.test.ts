// Two-player messages (src/net/): the guest ends up with exactly what the host has, for every field, through a
// long varied game; it recovers from missed messages and late joins; events never play twice; and phones with
// different versions say so instead of half working. The session tests run the real session code over a make-believe relay.
import assert from "node:assert";
import { type Json, clean, diff, guess, patch } from "../src/net/delta";
import { createReceiver, createSender, netVersion } from "../src/net/pack";
import { type NetStatus, createSession } from "../src/net/session";
import { type GameState, createState, step } from "../src/sim/state";
import { skipTo } from "../src/sim/schedule";
import { SITUATIONS, play } from "../scripts/net-situations";

let failed = 0;
const check = (name: string, ok: boolean, info = "") => { console.log(`${ok ? "PASS" : "FAIL"} ${name}${info ? " " + info : ""}`); if (!ok) failed++; };
const same = (a: unknown, b: unknown) => { try { assert.deepStrictEqual(a, b); return ""; } catch (e) { return String((e as Error).message).slice(0, 600) || "different"; } };
const wire = <T>(m: T): T => JSON.parse(JSON.stringify(m));
let seed = 7; const rnd = () => (seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff;

/** What the guest should have, worked out without the packer: everything but the crowd, rounded. */
const CROWD = ["crowd", "crowdDay", "crowdHour"];
const rounded = (v: unknown, scale: number) => JSON.parse(JSON.stringify(v, (_k, x) => (typeof x === "number" && !Number.isInteger(x) ? Math.round(x * scale) / scale : x)));
const world = (w: object) => rounded(Object.fromEntries(Object.entries(w).filter(([k]) => !CROWD.includes(k))), 1e3);
const want = (s: GameState) => ({ phase: s.phase, r: rounded(s.raccoons, 1e6), w: world(s.w) });
const got = (st: { phase: string; r: unknown; w: object }) => wire({ phase: st.phase, r: st.r, w: Object.fromEntries(Object.entries(st.w).filter(([k]) => !CROWD.includes(k))) });

{ // the differ itself, on random trees that grow, shrink, change type and count up and down
  const leaf = (): Json => [Math.floor(rnd() * 50), rnd() * 9 - 4, "s" + Math.floor(rnd() * 5), true, null, "", 0][Math.floor(rnd() * 7)];
  const tree = (d: number): Json => (d === 0 || rnd() < 0.3 ? leaf() : rnd() < 0.5 ? Array.from({ length: Math.floor(rnd() * 5) }, (_, i) => (rnd() < 0.5 ? { id: Math.floor(rnd() * 9), v: tree(d - 1), n: i } : tree(d - 1))) : Object.fromEntries(["a", "b", "0", "-", "constructor"].filter(() => rnd() < 0.7).map((k) => [k, tree(d - 1)])));
  const change = (v: Json): Json => {
    if (rnd() < 0.08) return tree(2);
    if (typeof v === "number" && rnd() < 0.7) return v + 3;
    if (Array.isArray(v)) { const out = v.filter(() => rnd() > 0.15).map(change); if (rnd() < 0.3) out.splice(Math.floor(rnd() * 3), 0, tree(2)); return out; }
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).filter(() => rnd() > 0.05).map(([k, x]) => [k, change(x)]));
    return v;
  };
  let bad = "", before: Json | undefined, now = clean(tree(4), 1e3);
  for (let i = 0; i < 20000 && !bad; i++) {
    const next = clean(i % 50 ? change(now) : tree(4), 1e3), base = guess(before, now, 3, 3), kept = JSON.stringify(base), p = diff(base, next);
    bad = same(patch(base, p === undefined ? undefined : wire(p)), next) || (JSON.stringify(base) === kept ? "" : "patch changed its input"); before = now; now = next;
  }
  check("20,000 random changes arrive exactly", !bad, bad);
}

{ // every field, in every message, over four busy places; while the guest's own sim and worse meddle with its copy
  let n = 0, bad = "", bytes = 0; const moved = new Set<string>();
  for (const sit of SITUATIONS) {
    const sender = createSender(), receiver = createReceiver(), guest = createState(1); guest.remoteWorld = true;
    let last: Record<string, unknown> = {};
    play(sit, 60, (s) => {
      if (bad) return;
      const text = JSON.stringify(sender.next(s)); bytes += text.length;
      if (!receiver.take(JSON.parse(text))) bad = "asked for a whole snapshot";
      const st = receiver.state(guest.w)!; n++;
      bad ||= same(got(st), want(s)) && `${sit.name}, message ${n}: ${same(got(st), want(s))}`;
      for (const [k, v] of Object.entries(world(s.w))) { const t = JSON.stringify(v); if (last[k] !== undefined && last[k] !== t) moved.add(k); last[k] = t; }
      guest.phase = st.phase; guest.tick = s.tick; guest.raccoons = st.r as GameState["raccoons"]; guest.w = st.w;
      step(guest, []); step(guest, []);
      // Drift the guest must not keep: things the host isn't changing right now.
      guest.w.coins += 7; guest.w.pranks.snack = 5; guest.w.items.length = 0; guest.w.zoo.gates.yardgate = true; guest.w.guards[0].sus[1] = 9;
    });
  }
  check("every field matches the host's in every message, whatever the guest did to its copy", !bad && n === 4 * 1200, bad || `(${n} messages, ${(bytes / n).toFixed(0)} bytes on average; ${moved.size} world fields changed along the way)`);
  check("...and the game was a varied one", moved.size >= 15, [...moved].join(" "));
}

{ // fields nobody told the packer about
  const s = createState(3); step(s, [{ type: "start" }]);
  const sender = createSender(), receiver = createReceiver(), w = s.w as unknown as Record<string, unknown>;
  const go = () => { step(s, []); receiver.take(wire(sender.next(s))); return same(got(receiver.state(s.w)!), want(s)); };
  go();
  w.janitors = [{ id: 1, x: 1.23456, mop: { wet: true } }, { id: 2, x: 5, mop: null }]; (s.w.guests[0] as unknown as Record<string, unknown>).mood = "queasy"; (s.raccoons[0] as unknown as Record<string, unknown>).smell = 3;
  let bad = go();
  check("new world, guest and raccoon fields go across by themselves", !bad && JSON.stringify(receiver.state(s.w)).includes('"mood":"queasy"') && JSON.stringify(receiver.state(s.w)).includes('"smell":3'), bad);
  (w.janitors as unknown[]).shift(); bad = go(); w.janitors = "gone home"; bad ||= go(); delete w.janitors; bad ||= go();
  check("...and change, shrink, change type and go away", !bad && !("janitors" in receiver.state(s.w)!.w), bad);
}

// ---------- whole sessions over a make-believe relay (relay/relay.py's rules) ----------
type Sock = { readyState: number; onopen?: () => void; onclose?: () => void; onmessage?: (e: { data: string }) => void; send(t: string): void; close(): void };
const rooms = new Map<string, Map<number, Sock>>();
let lose: (m: { from: number; data: { t: string } }) => boolean = () => false;
const queue: (() => void)[] = [], timers: (() => void)[] = [];
const settle = () => { while (queue.length) queue.shift()!(); };
class FakeSocket implements Sock {
  static OPEN = 1; readyState = 0; seat = 0; room: Map<number, Sock>;
  onopen?: () => void; onclose?: () => void; onmessage?: (e: { data: string }) => void;
  constructor(url: string) {
    const code = url.split("/").pop()!; this.room = rooms.get(code) ?? new Map(); rooms.set(code, this.room);
    queue.push(() => {
      this.seat = 1; while (this.room.has(this.seat)) this.seat++;
      const others = [...this.room.keys()]; this.room.set(this.seat, this); this.readyState = 1; this.onopen?.();
      this.tell({ type: "welcome", seat: this.seat, peers: others }); this.others({ type: "join", seat: this.seat });
    });
  }
  tell(m: unknown) { this.onmessage?.({ data: JSON.stringify(m) }); }
  others(m: unknown) { for (const [n, o] of this.room) if (n !== this.seat) (o as FakeSocket).tell(m); }
  send(text: string) { const m = { from: this.seat, data: JSON.parse(text) }; queue.push(() => { if (!lose(m)) this.others(m); }); }
  close() { if (this.readyState === 3) return; this.readyState = 3; this.room.delete(this.seat); this.others({ type: "leave", seat: this.seat }); this.onclose?.(); }
}
Object.assign(globalThis, { WebSocket: FakeSocket });
const realTimeout = globalThis.setTimeout;
globalThis.setTimeout = ((f: () => void) => { timers.push(f); return 0; }) as unknown as typeof setTimeout;

const phone = () => { const log: NetStatus[] = []; const session = createSession({ relay: "ws://x", onStatus: (st) => log.push(st) }); return { session, log, s: createState(5) }; };
function pair() { const host = phone(); const code = host.session.host(); settle(); return { host, code }; }
function joinAs(code: string) { const g = phone(); g.session.join(code); settle(); return g; }
type Phone = ReturnType<typeof phone>;
/** Three ticks on both phones and one message, as main.ts does it. Returns "" if the guest then has the host's world. */
function beat(host: Phone, guest: Phone | null, cmds: Parameters<typeof step>[1] = []) {
  for (let i = 0; i < 3; i++) step(host.s, [...(i ? [] : cmds!), ...host.session.takeRemote()]);
  host.session.sendSnapshot(host.s); settle();
  if (!guest) return "";
  const phase = guest.session.reconcile(guest.s);
  const bad = phase === null ? "nothing new" : same(world(guest.s.w), world(host.s.w)) || (guest.s.tick === host.s.tick ? "" : "tick");
  for (let i = 0; i < 3; i++) step(guest.s, []);
  return bad;
}
const chit = (k: number) => (k % 70 === 0 ? [{ type: "chitter" as const, who: 0 as const }] : []);

{ // a late join, then lost messages, then leaving and coming back
  const { host, code } = pair();
  step(host.s, [{ type: "start" }]); skipTo(host.s, 14);
  const stay = () => { Object.assign(host.s.raccoons[0], { x: 0, z: 9 }); }; // chittering in the busy plaza
  for (let k = 0; k < 400; k++) { stay(); beat(host, null, chit(k)); } // a round well under way
  let guest = joinAs(code);
  check("both phones say connected", host.session.status === "connected" && guest.session.status === "connected", `${host.session.status} / ${guest.session.status}`);
  let bad = beat(host, guest);
  check("a friend who joins mid-round has the whole world from the first message", !bad && guest.s.w.ev.startles > 0, bad);

  // Lose one message in ten, in both directions (the guest's calls for help get lost too).
  let lost = 0, stale = 0, longest = 0, run = 0, wrong = "", back = 0; const total = { ...host.s.w.ev }, heard = { ...guest.s.w.ev };
  lose = (m) => (m.data.t === "whole" || m.data.t === "delta" || m.data.t === "resync") && rnd() < 0.1 && !!++lost;
  for (let k = 0; k < 1500; k++) {
    stay(); const r = beat(host, guest, chit(k));
    if (r === "nothing new") { stale++; longest = Math.max(longest, ++run); } else { run = 0; if (r) wrong ||= r; }
    for (const id of Object.keys(heard) as (keyof typeof heard)[]) { if (guest.s.w.ev[id] < heard[id]) back++; heard[id] = guest.s.w.ev[id]; }
  }
  lose = () => false;
  check("with 1 message in 10 lost, the guest is never wrong, only briefly behind", !wrong && lost > 100 && longest <= 40, wrong || `(${lost} lost; ${stale} of 1500 beats without news, at most ${longest} in a row)`);
  let n = 0; while (beat(host, guest) && n < 20) n++;
  check("...and catches up", n <= 10, `(${n} messages later)`);
  for (const id of Object.keys(heard) as (keyof typeof heard)[]) if (guest.s.w.ev[id] < heard[id]) back++;
  check("events never play twice: the guest's counters only go up, and end where the host's are", back === 0 && !same(guest.s.w.ev, host.s.w.ev) && host.s.w.ev.startles > total.startles, `(${host.s.w.ev.startles - total.startles} startles heard once each)`);

  // One lost message: a whole one comes right after the guest asks.
  let drop = true; lose = (m) => m.data.t === "delta" && drop && !(drop = false);
  const r1 = beat(host, guest), r2 = beat(host, guest), r3 = beat(host, guest); lose = () => false;
  check("after a single lost message the guest is right again two messages later", r1 === "nothing new" && !r3, `${r1} | ${r2.slice(0, 20)} | ${r3 || "right"}`);

  guest.session.leave(); settle();
  check("the host is told when the friend leaves", host.session.status === "friend-left");
  for (let k = 0; k < 50; k++) beat(host, null);
  guest = joinAs(code); bad = beat(host, guest);
  check("a friend who comes back has the whole world again", !bad && host.session.status === "connected", bad);
}
{ // the relay passes every message to the whole room, so "full" has to reach only the third phone
  const { host, code } = pair(), guest = joinAs(code), third = phone();
  third.session.join(code); settle();
  check("a third phone is told the room is full", third.session.status === "full", third.session.status);
  const bad = beat(host, guest);
  check("...and the two already playing carry on", !bad && host.session.status === "connected" && guest.session.status === "connected", `${host.session.status} / ${guest.session.status} ${bad}`);
}
{ // the end of the round freezes the clock; news still gets through
  const { host, code } = pair(), guest = joinAs(code);
  check("before the start the guest waits at the title", !beat(host, guest) && guest.s.phase === "title");
  beat(host, guest, [{ type: "start" }]); for (let k = 0; k < 5; k++) beat(host, guest);
  host.s.phase = "done"; host.s.w.coins = 42; const bad = beat(host, guest);
  check("a finished round reaches the guest though the clock has stopped", !bad && guest.s.phase === "done" && guest.s.w.coins === 42, bad);
}
{ // phones with different versions of the game
  const next = createState(1); (next.w as unknown as Record<string, unknown>).janitors = [];
  check("the version changes by itself when the world gets a new field", netVersion() === netVersion(createState(9)) && netVersion(next) !== netVersion(), `${netVersion()} -> ${netVersion(next)}`);
  { // a guest from before hello: it never says hello
    const { host, code } = pair(), old = new FakeSocket(`ws://x/${code}`); const seen: string[] = [];
    old.onmessage = (e) => { const m = JSON.parse(e.data); if (m.data) seen.push(m.data.t); }; settle();
    beat(host, null); for (const f of timers.splice(0)) f();
    check("an older guest phone: the host says so and sends it nothing it can't read", host.session.status === "versions" && seen.length === 0, `${host.session.status} ${seen}`);
  }
  { // a host from before hello: says "assign" without a version
    const old = new FakeSocket("ws://x/OLDH"); settle(); const guest = phone(); guest.session.join("OLDH"); settle(); old.send(JSON.stringify({ t: "assign" })); settle();
    check("an older host phone: the guest says so", guest.session.status === "versions", guest.session.status);
  }
  { // both new, different worlds
    const { host, code } = pair(), other = new FakeSocket(`ws://x/${code}`); let reply = "";
    other.onmessage = (e) => { const m = JSON.parse(e.data); if (m.data?.t === "assign") reply = m.data.v; }; settle(); other.send(JSON.stringify({ t: "hello", v: "2.other" })); settle();
    check("two different new versions: both sides can tell", host.session.status === "versions" && reply === netVersion());
    other.close(); settle(); const guest = joinAs(code);
    check("...and once the friend has updated, joining works", host.session.status === "connected" && guest.session.status === "connected");
  }
}
globalThis.setTimeout = realTimeout;
if (failed) { console.log(`${failed} FAILED`); process.exit(1); } else console.log("ALL PASSED");
