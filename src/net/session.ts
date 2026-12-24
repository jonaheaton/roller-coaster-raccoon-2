// Online two-player session, host-authoritative.
// The host (who tapped "Play with a friend") runs the real sim and sends snapshots (pack.ts: mostly just what
// changed). Joining: the guest says hello with its version, the host answers with its own and, if they match,
// starts with a whole snapshot. A guest that misses a message asks for a whole one ("resync").
// The guest runs the same sim locally so its own raccoon responds instantly, sends its
// commands to the host, and blends toward the host's snapshots.
import { type StateMsg, createReceiver, createSender, netVersion } from "./pack";
import { connect, newRoomCode, type RelayMessage } from "./client";
import type { Command, GameState, Raccoon } from "../sim/state";
import type { World } from "../sim/world";

export type Role = "solo" | "host" | "guest";
export type NetStatus = "offline" | "connecting" | "unreachable" | "disconnected" | "waiting" | "connected" | "full" | "versions" | "host-left" | "friend-left";

type Msg = StateMsg | { t: "cmd"; cmds: Command[] } | { t: "hello"; v: string } | { t: "assign"; v?: string } | { t: "full"; seat?: number } | { t: "resync" };
const HELLO_WAIT = 5000; // ms: a friend who hasn't said hello by then has a version of the game from before hello

export const DEFAULT_RELAY = (import.meta as { env?: Record<string, string> }).env?.VITE_RELAY_URL || "wss://roller-coaster-raccoon-relay.fly.dev";

export type Session = ReturnType<typeof createSession>;

export function createSession(opts: { relay: string; onStatus: (s: NetStatus) => void }) {
  let role: Role = "solo";
  let room = "";
  let status: NetStatus = "offline";
  let link: ReturnType<typeof connect> | null = null;
  let mySeat = 0, guestSeat = 0, guestReady = false; // ready: said hello, with the same version as ours
  const version = netVersion();
  const sender = createSender(), receiver = createReceiver();
  const remoteCmds: Command[] = [];
  let fresh = false; // a snapshot has arrived since the last reconcile
  let lastSentMove = "", lastMoveSentAt = 0;

  const setStatus = (s: NetStatus) => { status = s; opts.onStatus(s); };
  const onClose = (everOpened: boolean) => {
    if (status === "full" || status === "versions" || role === "solo") return;
    setStatus(everOpened ? "disconnected" : "unreachable");
  };

  function onMessage(m: RelayMessage) {
    if ("type" in m) {
      if (m.type === "welcome") mySeat = m.seat;
      if (m.type === "welcome" && role === "host") setStatus("waiting");
      if (m.type === "welcome" && role === "guest") { setStatus("waiting"); link!.send({ t: "hello", v: version }); }
      if (m.type === "join" && role === "host") {
        if (!guestSeat) {
          guestSeat = m.seat; guestReady = false;
          setTimeout(() => { if (role === "host" && guestSeat === m.seat && !guestReady) setStatus("versions"); }, HELLO_WAIT);
        }
        else link!.send({ t: "full", seat: m.seat }); // the relay tells everyone, so say who it's for
      }
      if (m.type === "leave") {
        if (role === "host" && m.seat === guestSeat) { guestSeat = 0; guestReady = false; if (status !== "versions") setStatus("friend-left"); }
        if (role === "guest" && m.seat === 1) setStatus("host-left");
      }
      return;
    }
    const data = m.data as Msg;
    if (role === "host" && m.from === guestSeat && data.t === "hello") {
      guestReady = data.v === version;
      sender.restart();
      link!.send({ t: "assign", v: version });
      setStatus(guestReady ? "connected" : "versions");
    }
    if (role === "host" && m.from === guestSeat && data.t === "resync") sender.restart();
    if (role === "host" && m.from === guestSeat && guestReady && data.t === "cmd") {
      // The guest only ever controls raccoon 1, whatever it claims.
      for (const c of data.cmds) if (c.type !== "start") remoteCmds.push({ ...c, who: 1 } as Command);
    }
    if (role === "guest" && m.from === 1) {
      if (data.t === "assign") { if (data.v === version) setStatus("connected"); else { setStatus("versions"); link?.close(); } }
      if (data.t === "full" && (data.seat ?? mySeat) === mySeat) { setStatus("full"); link?.close(); }
      if (data.t === "whole" || data.t === "delta") { fresh = true; if (!receiver.take(data)) link?.send({ t: "resync" }); }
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

    /** Host: commands that arrived from the guest since last tick. */
    takeRemote(): Command[] { return remoteCmds.splice(0); },

    /** Host: send the world to the guest (call net_tick_rate times a second). */
    sendSnapshot(s: GameState) {
      if (role !== "host" || !guestReady || !link?.open) return;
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
      snap.r.forEach((hr, i) => {
        const lr = s.raccoons[i];
        const err = Math.hypot(hr.x - lr.x, hr.y - lr.y, hr.z - lr.z);
        if (i === 1) {
          // My own raccoon: trust my prediction unless the host disagrees a lot. What it holds,
          // and whether Officer Barb has it, always come from the host.
          const special = JSON.stringify([hr.ride, hr.sewer && hr.sewer.at, hr.launched]) !== JSON.stringify([lr.ride, lr.sewer && lr.sewer.at, lr.launched]); // riding, underground or flung: the host decides
          if (special || hr.ride || hr.sewer || roleChanged || hr.caught || lr.caught || err > 1.5 || (!!hr.climb !== !!lr.climb && err > 0.6)) Object.assign(lr, hr, countersOf(lr));
          lr.holding = hr.holding; lr.caught = hr.caught; lr.stun = hr.stun;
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
