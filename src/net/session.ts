// Online two-player session, host-authoritative.
// The host (who tapped "Play with a friend") runs the real sim and sends snapshots (pack.ts: mostly just what
// changed). Joining: the guest says hello with its version and its tab's id, the host answers with its own version
// and, if they match, starts with a whole snapshot. The seat goes to whoever says hello properly first; after that
// only the same tab can take it over (a reload: the relay can hold a dropped connection's seat for a minute), or
// another tab in the same browser once the first has gone quiet (tapping the link again opens a new tab).
// The relay passes every message to the whole room, so answers to one phone name its seat.
// A guest that misses a message asks for a whole one ("resync").
// The guest runs the same sim locally so its own raccoon responds instantly, sends its
// commands to the host, and blends toward the host's snapshots.
import { type StateMsg, createReceiver, createSender, netVersion } from "./pack";
import { connect, newRoomCode, type RelayMessage } from "./client";
import { isPocketed } from "../sim/pockets";
import type { Command, GameState, Raccoon } from "../sim/state";
import type { World } from "../sim/world";

export type Role = "solo" | "host" | "guest";
export type NetStatus = "offline" | "connecting" | "unreachable" | "disconnected" | "waiting" | "connected" | "full" | "versions" | "host-left" | "friend-left";

type Msg = StateMsg | { t: "cmd"; cmds: Command[] } | { t: "hello"; v: string; id?: string; device?: string } | { t: "assign"; v?: string; seat?: number } | { t: "full"; seat?: number } | { t: "resync" };
const HELLO_WAIT = 5000; // ms: a friend who hasn't said hello by then has a version of the game from before hello
const MOVE_WAIT = 30; // host ticks (half a second) without a move before the friend's raccoon stops: a guest repeats its moves about every 0.1 s, still ones too

export const DEFAULT_RELAY = (import.meta as { env?: Record<string, string> }).env?.VITE_RELAY_URL || "wss://roller-coaster-raccoon-relay.fly.dev";

const QUIET = 60; // host ticks (a second) without a word before another tab on the friend's own phone may take over

/** A random id kept in a storage: per tab (the same after a reload) or per browser (shared by all its tabs). */
function idIn(storage: () => Storage, KEY: string): string {
  try { const old = storage().getItem(KEY); if (old) return old; } catch { /* storage is off: then a reload is a stranger */ }
  const id = [...crypto.getRandomValues(new Uint32Array(4))].map((v) => v.toString(36)).join("");
  try { storage().setItem(KEY, id); } catch { /* as above */ }
  return id;
}
const tabId = () => idIn(() => sessionStorage, "rcr-tab"), deviceId = () => idIn(() => localStorage, "rcr-device");

/** A command from the other phone, checked field by field and made to be raccoon 1's; null if it's no good.
 *  (The guest only ever controls raccoon 1, whatever it claims.) */
function remoteCommand(c: unknown): Command | null {
  if (typeof c !== "object" || !c) return null;
  const { type, dx, dz, sprint, drop, kind } = c as Record<string, unknown>, flag = (v: unknown): v is boolean | undefined => v === undefined || typeof v === "boolean";
  if (type === "move") return Number.isFinite(dx) && Number.isFinite(dz) && flag(sprint) ? { type, who: 1, dx: dx as number, dz: dz as number, sprint: !!sprint } : null;
  if (type === "grab") return flag(drop) ? { type, who: 1, drop } : null;
  if (type === "putdown") return isPocketed(kind) ? { type, who: 1, kind } : null;
  return type === "jump" || type === "chitter" || type === "mischief" || type === "stack" || type === "throw" ? { type, who: 1 } : null;
}

export type Session = ReturnType<typeof createSession>;

export function createSession(opts: { relay: string; onStatus: (s: NetStatus) => void }) {
  let role: Role = "solo";
  let room = "";
  let status: NetStatus = "offline";
  let link: ReturnType<typeof connect> | null = null;
  let mySeat = 0, assigned = false; // guest: my seat at the relay, and whether the host has said yes
  let friend: { seat: number; id?: string; device?: string } | null = null; // host: the phone playing raccoon 1 (it said hello, with our version)
  const silent = new Map<number, ReturnType<typeof setTimeout>>(); // host: seats that haven't said hello yet
  const version = netVersion();
  const sender = createSender(), receiver = createReceiver();
  const remoteCmds: Command[] = [];
  let walking = false, sinceMove = 0, sinceWord = 0; // host: is the friend's stick pushed, and ticks since its last move and last message
  let fresh = false; // a snapshot has arrived since the last reconcile
  let lastSentMove = "", lastMoveSentAt = 0;

  const setStatus = (s: NetStatus) => { status = s; opts.onStatus(s); };
  const onClose = (everOpened: boolean) => {
    if (role === "solo" || (role === "guest" && (status === "full" || status === "versions"))) return; // (those close it themselves)
    for (const t of silent.values()) clearTimeout(t);
    silent.clear(); friend = null; assigned = false; letGo();
    setStatus(everOpened ? "disconnected" : "unreachable");
  };

  /** Host: the friend is gone or quiet. Whatever it still had queued is off, and its raccoon stops. */
  function letGo() { remoteCmds.length = 0; if (walking) remoteCmds.push({ type: "move", who: 1, dx: 0, dz: 0 }); walking = false; }
  const heard = (seat: number) => { clearTimeout(silent.get(seat)); silent.delete(seat); };
  const refuse = (seat: number) => link!.send({ t: "full", seat });

  /** Host: a phone in the room said hello. */
  function onHello(seat: number, v: unknown, id: unknown, device: unknown) {
    heard(seat);
    if (v !== version) { link!.send({ t: "assign", v: version, seat }); if (!friend) setStatus("versions"); return; }
    if (friend && friend.seat !== seat) {
      const same = (a: unknown, b?: string) => typeof a === "string" && a !== "" && a === b;
      if (!same(id, friend.id) && !(same(device, friend.device) && sinceWord > QUIET)) return refuse(seat);
      refuse(friend.seat); // the same tab again: its old connection is dead (or it's a copy of the tab, and the newest plays)
      letGo();
    }
    friend = { seat, id: typeof id === "string" ? id : undefined, device: typeof device === "string" ? device : undefined };
    sinceWord = 0;
    sender.restart();
    link!.send({ t: "assign", v: version, seat });
    setStatus("connected");
  }

  function onMessage(m: RelayMessage) {
    if ("type" in m) {
      if (m.type === "welcome") mySeat = m.seat;
      if (m.type === "welcome" && role === "host") setStatus("waiting");
      if (m.type === "welcome" && role === "guest") { setStatus("waiting"); link!.send({ t: "hello", v: version, id: tabId(), device: deviceId() }); }
      if (m.type === "join" && role === "host") {
        const { seat } = m;
        heard(seat);
        silent.set(seat, setTimeout(() => { silent.delete(seat); if (friend) refuse(seat); else setStatus("versions"); }, HELLO_WAIT));
      }
      if (m.type === "leave") {
        if (role === "host") { heard(m.seat); if (m.seat === friend?.seat) { friend = null; letGo(); setStatus("friend-left"); } }
        if (role === "guest" && m.seat === 1) setStatus("host-left");
      }
      return;
    }
    const data = m.data as Msg;
    if (typeof data !== "object" || !data) return;
    if (role === "host") {
      if (data.t === "hello") onHello(m.from, data.v, data.id, data.device);
      if (m.from !== friend?.seat) return;
      sinceWord = 0;
      if (data.t === "resync") sender.restart();
      if (data.t === "cmd" && Array.isArray(data.cmds)) for (const raw of data.cmds) {
        const c = remoteCommand(raw); if (!c) continue;
        if (c.type === "move") { walking = c.dx !== 0 || c.dz !== 0; sinceMove = 0; }
        remoteCmds.push(c);
      }
    }
    if (role === "guest" && m.from === 1) {
      if (data.t === "assign" && (data.seat ?? mySeat) === mySeat) { if (data.v === version) { assigned = true; setStatus("connected"); } else { setStatus("versions"); link?.close(); } }
      if (data.t === "full" && (data.seat ?? mySeat) === mySeat) { setStatus("full"); link?.close(); }
      if (assigned && (data.t === "whole" || data.t === "delta")) { fresh = true; if (!receiver.take(data)) link?.send({ t: "resync" }); }
    }
  }

  return {
    get role() { return role; },
    get room() { return room; },
    get status() { return status; },
    get online() { return role !== "solo"; },
    get friendHere() { return role === "guest" ? status === "connected" : status === "connected"; },

    host() {
      role = "host";
      room = newRoomCode();
      setStatus("connecting");
      link = connect(opts.relay, room, onMessage, onClose);
      return room;
    },
    join(code: string) {
      role = "guest";
      room = code.toUpperCase();
      setStatus("connecting");
      link = connect(opts.relay, room, onMessage, onClose);
    },

    /** Host: commands that arrived from the guest since last tick (call once a tick). */
    takeRemote(): Command[] {
      sinceWord++;
      if (walking && ++sinceMove > MOVE_WAIT) letGo();
      return remoteCmds.splice(0);
    },

    /** Host: send the world to the guest (call net_tick_rate times a second). */
    sendSnapshot(s: GameState) {
      if (role !== "host" || !friend || !link?.open) return;
      link.send(sender.next(s));
    },

    /** Guest: forward this tick's commands. Moves are sent when they change, or 10 times a second. */
    sendCommands(cmds: Command[], nowMs: number) {
      if (role !== "guest" || status !== "connected") return;
      const out: Command[] = [];
      for (const c of cmds) {
        if (c.type === "move") {
          const key = `${c.dx.toFixed(2)},${c.dz.toFixed(2)},${c.sprint ? 1 : 0}`;
          if (key !== lastSentMove || nowMs - lastMoveSentAt > 100) { out.push(c); lastSentMove = key; lastMoveSentAt = nowMs; }
        } else out.push(c);
      }
      if (out.length) link?.send({ t: "cmd", cmds: out });
    },

    /** Guest: fold the newest host snapshot into the local predicted state. Returns the host's phase. */
    reconcile(s: GameState): GameState["phase"] | null {
      const snap = fresh ? receiver.state(s.w) : null;
      fresh = false;
      if (!snap) return null;
      s.phase = snap.phase;
      s.tick = receiver.tick;
      // Climbing on, hopping off or toppling moves my raccoon on the host: take the host's position then.
      const roleOf = (st: World["stack"] | undefined) => (!st ? "" : st.top === 1 ? "top" : st.bottom === 1 ? "bottom" : "");
      const roleChanged = roleOf(snap.w.stack) !== roleOf(s.w.stack);
      // So does holding on to the popcorn cart: the host stops my raccoon the moment Grab arrives, a few steps back from here.
      const holding = snap.w.popper.lid === 1 || snap.w.popper.heat === 1;
      snap.r.forEach((hr, i) => {
        const lr = s.raccoons[i];
        const err = Math.hypot(hr.x - lr.x, hr.y - lr.y, hr.z - lr.z);
        if (i === 1) {
          // My own raccoon: trust my prediction unless the host disagrees a lot. What it holds,
          // and whether Officer Barb has it, always come from the host.
          const special = JSON.stringify([hr.ride, hr.sewer && hr.sewer.at, hr.launched]) !== JSON.stringify([lr.ride, lr.sewer && lr.sewer.at, lr.launched]); // riding, underground or flung: the host decides
          if (special || holding || hr.ride || hr.sewer || roleChanged || hr.caught || lr.caught || err > 1.5 || (!!hr.climb !== !!lr.climb && err > 0.6)) Object.assign(lr, hr, countersOf(lr));
          lr.holding = hr.holding; lr.pockets = hr.pockets; lr.caught = hr.caught; lr.stun = hr.stun;
          return;
        }
        // The host's raccoon: take its inputs and state, ease position to hide the 20 Hz steps.
        if (err > 1.5 || !!hr.climb !== !!lr.climb || hr.ride || hr.sewer) { Object.assign(lr, hr); return; }
        const { x, y, z } = lr;
        Object.assign(lr, hr);
        lr.x = x + (hr.x - x) * 0.35;
        lr.y = y + (hr.y - y) * 0.35;
        lr.z = z + (hr.z - z) * 0.35;
      });
      // The world is the host's: take it whole. The guest keeps stepping it between snapshots,
      // so people keep walking smoothly, and the renderer eases out the small corrections.
      s.w = snap.w;
      s.remoteWorld = true;
      return snap.phase;
    },

    leave() { role = "solo"; link?.close(); link = null; setStatus("offline"); },
  };
}


// Keep my own sound counters so a correction doesn't replay my jumps and chitters.
const countersOf = (r: Raccoon) => ({ jumps: r.jumps, climbs: r.climbs, chitters: r.chitters, lands: r.lands, lastChitterTick: r.lastChitterTick });
