// Two-player messages (src/net/): the guest ends up with exactly what the host has, for every field, through a
// long varied game; it recovers from missed messages and late joins; events never play twice; and phones with
// different versions say so instead of half working. The session tests run the real session code over a make-believe relay.
import { LID } from "../src/sim/messes";
import assert from "node:assert";
import fs from "node:fs";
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

{ // every field, in every message, over all the busy places; while the guest's own sim and worse meddle with its copy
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
  check("every field matches the host's in every message, whatever the guest did to its copy", !bad && n === SITUATIONS.length * 1200, bad || `(${n} messages, ${(bytes / n).toFixed(0)} bytes on average; ${moved.size} world fields changed along the way)`);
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
const queue: (() => void)[] = []; let timers: { f: () => void; at: number }[] = [], clock = 0;
const later = (ms: number) => { clock += ms; const due = timers.filter((t) => t.at <= clock); timers = timers.filter((t) => t.at > clock); for (const t of due) t.f(); settle(); };
/** Deliver everything on its way (or only the next n). */
const settle = (n = 1e9) => { while (queue.length && n-- > 0) queue.shift()!(); };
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
  /** The connection dies without a goodbye: the relay goes on holding the seat until it notices (gone()). */
  drop() { this.readyState = 3; this.onmessage = undefined; this.onclose?.(); }
  gone() { this.room.delete(this.seat); this.others({ type: "leave", seat: this.seat }); }
  close() { if (this.readyState === 3) return; this.readyState = 3; this.room.delete(this.seat); this.others({ type: "leave", seat: this.seat }); this.onclose?.(); }
}
Object.assign(globalThis, { WebSocket: FakeSocket });
const real = { setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout };
globalThis.setTimeout = ((f: () => void, ms: number) => { const t = { f, at: clock + ms }; timers.push(t); return t; }) as unknown as typeof setTimeout;
globalThis.clearTimeout = ((t: unknown) => { timers = timers.filter((q) => q !== t); }) as typeof clearTimeout;
// Every tab has its own sessionStorage; a reload keeps it.
let tab = new Map<string, string>();
Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: { getItem: (k: string) => tab.get(k) ?? null, setItem: (k: string, v: string) => { tab.set(k, v); } } });

const phone = () => { const log: NetStatus[] = []; const session = createSession({ relay: "ws://x", onStatus: (st) => log.push(st) }); return { session, log, s: createState(5) }; };
function pair() { const host = phone(); const code = host.session.host(); settle(); return { host, code }; }
function joinAs(code: string, its = new Map<string, string>()) { tab = its; const g = phone(); g.session.join(code); settle(); return g; }
const sock = (code: string, seat: number) => rooms.get(code)!.get(seat) as FakeSocket;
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
  const { host, code } = pair(), guest = joinAs(code), third = phone(); tab = new Map();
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
{ // the friend's connection dies without a goodbye and they reload, while the relay still holds the old seat
  const { host, code } = pair(), its = new Map<string, string>(), first = joinAs(code, its), old = sock(code, 2);
  old.drop();
  const stranger = joinAs(code);
  check("a stranger can't have a friend's seat, even when the friend has gone quiet", stranger.session.status === "full" && host.session.status === "connected", stranger.session.status);
  const back = joinAs(code, its), bad = beat(host, back);
  check("the friend's reloaded tab gets its seat back at once, with the whole world", back.session.status === "connected" && !bad, `${back.session.status} ${bad}`);
  old.gone(); settle(); const bad2 = beat(host, back);
  check("...and the old connection's late goodbye changes nothing", host.session.status === "connected" && !bad2, `${host.session.status} ${bad2}`);
  void first;
  const copy = joinAs(code, new Map(its));
  check("a copy of a live tab takes over and the first one is told", copy.session.status === "connected" && back.session.status === "full" && !beat(host, copy), `${copy.session.status} / ${back.session.status}`);
  const anon = new FakeSocket(`ws://x/${code}`); settle(); anon.send(JSON.stringify({ t: "hello", v: netVersion() })); settle();
  check("a phone without an id can't take it either", host.session.status === "connected" && !beat(host, copy) && copy.session.status === "connected");
  { // with storage switched off
    const p = pair(), keep = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage")!; Object.defineProperty(globalThis, "sessionStorage", { configurable: true, get() { throw new Error("denied"); } });
    const g = joinAs(p.code); Object.defineProperty(globalThis, "sessionStorage", keep);
    check("joining works with storage switched off", g.session.status === "connected", g.session.status);
  }
}
{ // holding on to the popcorn cart: the host stops the friend's raccoon as Grab arrives, a few steps short of where their own phone has it
  const { host, code } = pair(), guest = joinAs(code); beat(host, guest);
  const at = { x: LID.x - 0.4, y: 0, z: LID.z + 0.95 }; Object.assign(host.s.raccoons[1], at, { vx: 0, vz: 0, dx: 0, dz: 0, grounded: true }); Object.assign(guest.s.raccoons[1], at, { x: at.x + 0.6 }); host.s.w.popper.lid = 1;
  const off = () => { const a = host.s.raccoons[1], b = guest.s.raccoons[1]; return Math.hypot(a.x - b.x, a.z - b.z); }, before = off(); beat(host, guest);
  check("a friend holding the popcorn cart's lid stands where the host has them", before > 0.5 && host.s.w.popper.lid === 1 && off() < 0.01, `${before.toFixed(2)} to ${off().toFixed(2)} m`);
}
{ // tapping the link again opens a new tab: a new tab id, but the same browser
  let browser = new Map<string, string>(); const had = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: (k: string) => browser.get(k) ?? null, setItem: (k: string, v: string) => { browser.set(k, v); } } });
  const { host, code } = pair(), theirs = new Map<string, string>(); browser = theirs; const first = joinAs(code);
  const wait = (n: number) => { for (let k = 0; k < n; k++) host.session.takeRemote(); };
  first.session.sendCommands([{ type: "move", who: 1, dx: 0, dz: 0 }], 1e6); settle(); wait(6);
  check("a second tab can't push out a friend who is still playing", joinAs(code).session.status === "full" && first.session.status === "connected");
  sock(code, 2).drop(); wait(90);
  browser = new Map(); check("a stranger's phone still can't have a quiet friend's seat", joinAs(code).session.status === "full");
  browser = theirs; const again = joinAs(code), bad = beat(host, again);
  check("a friend who drops and taps the link again gets straight back in", again.session.status === "connected" && host.session.status === "connected" && !bad, `${again.session.status} ${bad}`);
  if (had) Object.defineProperty(globalThis, "localStorage", had); else delete (globalThis as { localStorage?: unknown }).localStorage;
}
{ // the friend's raccoon stops when nobody is steering it
  const far = (g: Phone["s"], x: number, z: number) => Math.hypot(g.raccoons[1].x - x, g.raccoons[1].z - z);
  for (const [how, end] of [["leaves", (g: Phone, _c: string) => g.session.leave()], ["goes silent", () => {}], ["is cut off with the host", (_g: Phone, c: string) => sock(c, 1).drop()]] as [string, (g: Phone, c: string) => void][]) {
    const { host, code } = pair(), guest = joinAs(code), r = host.s.raccoons[1]; beat(host, guest, [{ type: "start" }]); for (let k = 0; k < 20; k++) beat(host, guest);
    const x0 = r.x, z0 = r.z;
    for (let k = 0; k < 20; k++) { guest.session.sendCommands([{ type: "move", who: 1, dx: 0, dz: -1 }], 1e6 + k * 50); settle(); beat(host, guest); }
    const walked = far(host.s, x0, z0); guest.session.sendCommands([{ type: "move", who: 1, dx: 0, dz: -0.9 }, { type: "jump", who: 1 }], 2e6); settle();
    end(guest, code); settle(); const x1 = r.x, z1 = r.z, jumps = r.jumps; for (let k = 0; k < 60; k++) beat(host, null);
    check(`a friend who ${how} mid-walk: their raccoon stops`, walked > 1 && r.dz === 0 && far(host.s, x1, z1) < 2, `(${far(host.s, x1, z1).toFixed(2)} m more in 3 s${how === "goes silent" ? "" : `, ${r.jumps - jumps} jumps`})`);
    if (how !== "goes silent") check("...and what they had still queued is off", r.jumps === jumps);
  }
  // How often a guest really speaks: 60 frames a second, stick still, then held.
  const { code } = pair(), guest = joinAs(code), at: number[] = []; let now = 0;
  lose = (m) => { if (m.data.t === "cmd") at.push(now); return false; };
  for (let k = 0; k < 600; k++) { now = k * (1000 / 60); guest.session.sendCommands([{ type: "move", who: 1, dx: 0, dz: k < 300 ? 0 : 1, sprint: false }], now); settle(); }
  lose = () => false; const gap = Math.max(...at.slice(1).map((t, i) => t - at[i]));
  check("a guest repeats its move all the time, still or not, well within the half second", gap < 250 && at.length > 70, `(longest pause ${gap.toFixed(0)} ms)`);
}
{ // only sound commands get through
  const { host, code } = pair(); joinAs(code); const w = sock(code, 2), take = (cmds: unknown) => { w.send(JSON.stringify({ t: "cmd", cmds })); settle(); return host.session.takeRemote(); };
  const bad = [null, 5, "x", {}, { type: "zzz" }, { type: "start" }, { type: "move" }, { type: "move", dx: "a", dz: 0 }, { type: "move", dx: 1, dz: null }, { type: "move", dx: 0, dz: 1, sprint: "yes" }, { type: "grab", drop: 3 }];
  check("broken commands are dropped", bad.every((c) => take([c]).length === 0) && take([...bad, { type: "jump" }]).length === 1 && take(5).length === 0 && take(null).length === 0);
  for (const d of [null, 5, "x", [], {}]) { w.send(JSON.stringify(d)); settle(); }
  check("good ones arrive, always for raccoon 1, with nothing extra", !same(take([{ type: "move", who: 0, dx: 0.5, dz: -1, sprint: true, tick: 9 }, { type: "grab", who: 0, drop: false }, { type: "jump" }]), [{ type: "move", who: 1, dx: 0.5, dz: -1, sprint: true }, { type: "grab", who: 1, drop: false }, { type: "jump", who: 1 }]));
}
{ // phones with different versions of the game
  const next = createState(1); (next.w as unknown as Record<string, unknown>).janitors = [];
  check("the version changes by itself when the world gets a new field", netVersion() === netVersion(createState(9)) && netVersion(next) !== netVersion(), `${netVersion()} -> ${netVersion(next)}`);
  const week = JSON.parse(fs.readFileSync("src/sim/crowd-week.json", "utf8")), map = JSON.parse(fs.readFileSync("src/sim/park-layout.json", "utf8")), base = netVersion(createState(1), [week, map]);
  const otherWeek = structuredClone(week); otherWeek.days[2].extra = 1; const otherMap = structuredClone(map); otherMap.first_guest[0] += 0.5;
  check("...or a tunable, the planner's guests or the map change", base === netVersion() && new Set([base, netVersion(createState(1, { guest_walk_speed: 2 })), netVersion(createState(1), [otherWeek, map]), netVersion(createState(1), [week, otherMap])]).size === 4);
  { const t0 = performance.now(); netVersion(); check("working it out is quick", performance.now() - t0 < 100, `(${(performance.now() - t0).toFixed(1)} ms)`); }
  { // a guest from before hello: it never says hello
    const { host, code } = pair(), old = new FakeSocket(`ws://x/${code}`); const seen: string[] = [];
    old.onmessage = (e) => { const m = JSON.parse(e.data); if (m.data) seen.push(m.data.t); }; settle();
    beat(host, null); later(5001);
    check("an older guest phone: the host says so and sends it nothing it can't read", host.session.status === "versions" && seen.length === 0, `${host.session.status} ${seen}`);
  }
  { // an old phone that stays in the room, and a friend with the right version
    const { host, code } = pair(); new FakeSocket(`ws://x/${code}`); settle(); later(5001); const guest = joinAs(code);
    check("a phone that never said hello doesn't hold the seat against one that does", guest.session.status === "connected" && host.session.status === "connected" && !beat(host, guest), `${host.session.status} / ${guest.session.status}`);
    const late = new FakeSocket(`ws://x/${code}`); const seen: unknown[] = []; late.onmessage = (e) => seen.push(JSON.parse(e.data).data); settle(); later(5001);
    check("...and an old phone that comes later is told the room is full, without disturbing anyone", same(seen, [undefined, { t: "full", seat: 4 }]) === "" && host.session.status === "connected" && guest.session.status === "connected", JSON.stringify(seen));
  }
  { // an old phone tries and leaves; another phone gets the same seat a moment before the first one's five seconds are up
    const { host, code } = pair(), a = new FakeSocket(`ws://x/${code}`); settle(); later(1000); a.close(); settle(); later(3900);
    tab = new Map(); const g = phone(); g.session.join(code); settle(1); clock += 200; const due = timers.filter((t) => t.at <= clock); for (const t of due) t.f(); // (joined; its hello is still on the way)
    check("an earlier visitor's timer doesn't accuse the next one", !host.log.includes("versions"), host.log.join(" ")); settle();
    check("...who then connects", host.session.status === "connected");
  }
  { // the host's own connection dies after a version mix-up
    const { host, code } = pair(); new FakeSocket(`ws://x/${code}`); settle(); later(5001); const was = host.session.status; sock(code, 1).drop();
    check("after a version mix-up the host still hears that its own connection died", was === "versions" && host.session.status === "disconnected", `${was}, ${host.session.status}`);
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
Object.assign(globalThis, real);
{ // pockets: the friend puts something down from its card; the host does it and both phones show the same
  const { host, code } = pair(), guest = joinAs(code); step(host.s, [{ type: "start" }]); beat(host, guest);
  Object.assign(host.s.raccoons[1], { x: 0, z: 20, y: 0 }); host.s.raccoons[1].pockets = ["keys", "tag"]; beat(host, guest);
  const both = guest.s.raccoons[1].pockets.join() === "keys,tag";
  guest.session.sendCommands([{ type: "putdown", who: 1, kind: "keys" }, { type: "putdown", who: 1, kind: "coat" } as never], 0); settle(); beat(host, guest); beat(host, guest);
  check("a friend's pockets show on their phone, and Put down reaches the host", both && host.s.raccoons[1].pockets.join() === "tag" && guest.s.raccoons[1].pockets.join() === "tag" && guest.s.w.items.some((i) => i.kind === "keys"), `${host.s.raccoons[1].pockets} ${guest.s.raccoons[1].pockets}`);
}
if (failed) { console.log(`${failed} FAILED`); process.exit(1); } else console.log("ALL PASSED");
