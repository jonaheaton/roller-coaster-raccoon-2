// Online two-player session, host-authoritative.
// The host (who tapped "Play with a friend") runs the real sim and sends snapshots.
// The guest runs the same sim locally so its own raccoon responds instantly, sends its
// commands to the host, and blends toward the host's snapshots.
import { connect, newRoomCode, type RelayMessage } from "./client";
import type { Command, GameState, Raccoon } from "../sim/state";
import type { World } from "../sim/world";

export type Role = "solo" | "host" | "guest";
export type NetStatus = "offline" | "connecting" | "unreachable" | "disconnected" | "waiting" | "connected" | "full" | "host-left" | "friend-left";

type Snap = { t: "snap"; tick: number; phase: GameState["phase"]; r: Raccoon[]; w: World };
type Msg = Snap | { t: "cmd"; cmds: Command[] } | { t: "assign" } | { t: "full" };

export const DEFAULT_RELAY = (import.meta as { env?: Record<string, string> }).env?.VITE_RELAY_URL || "wss://roller-coaster-raccoon-relay.fly.dev";

export type Session = ReturnType<typeof createSession>;

export function createSession(opts: { relay: string; onStatus: (s: NetStatus) => void }) {
  let role: Role = "solo";
  let room = "";
  let status: NetStatus = "offline";
  let link: ReturnType<typeof connect> | null = null;
  let guestSeat = 0;
  const remoteCmds: Command[] = [];
  let latestSnap: Snap | null = null;
  let lastSentMove = "", lastMoveSentAt = 0;

  const setStatus = (s: NetStatus) => { status = s; opts.onStatus(s); };
  const onClose = (everOpened: boolean) => {
    if (status === "full" || role === "solo") return;
    setStatus(everOpened ? "disconnected" : "unreachable");
  };

  function onMessage(m: RelayMessage) {
    if ("type" in m) {
      if (m.type === "welcome" && role === "host") setStatus("waiting");
      if (m.type === "welcome" && role === "guest") setStatus("waiting");
      if (m.type === "join" && role === "host") {
        if (!guestSeat) { guestSeat = m.seat; link!.send({ t: "assign" }); setStatus("connected"); }
        else link!.send({ t: "full" });
      }
      if (m.type === "leave") {
        if (role === "host" && m.seat === guestSeat) { guestSeat = 0; setStatus("friend-left"); }
        if (role === "guest" && m.seat === 1) setStatus("host-left");
      }
      return;
    }
    const data = m.data as Msg;
    if (role === "host" && m.from === guestSeat && data.t === "cmd") {
      // The guest only ever controls raccoon 1, whatever it claims.
      for (const c of data.cmds) if (c.type !== "start") remoteCmds.push({ ...c, who: 1 } as Command);
    }
    if (role === "guest" && m.from === 1) {
      if (data.t === "assign") setStatus("connected");
      if (data.t === "full") { setStatus("full"); link?.close(); }
      if (data.t === "snap") latestSnap = data;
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
      if (role !== "host" || !guestSeat) return;
      // The world (guests, guard, food) rides along, rounded to keep the message small.
      link?.send({ t: "snap", tick: s.tick, phase: s.phase, r: s.raccoons, w: rounded(s.w) } satisfies Snap);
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
      const snap = latestSnap;
      latestSnap = null;
      if (!snap) return null;
      s.phase = snap.phase;
      s.tick = snap.tick;
      // Climbing on, hopping off or toppling moves my raccoon on the host: take the host's position then.
      const roleOf = (st: World["stack"] | undefined) => (!st ? "" : st.top === 1 ? "top" : st.bottom === 1 ? "bottom" : "");
      const roleChanged = roleOf(snap.w?.stack) !== roleOf(s.w.stack);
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
      if (snap.w) s.w = snap.w;
      s.remoteWorld = true;
      return snap.phase;
    },

    leave() { role = "solo"; link?.close(); link = null; setStatus("offline"); },
  };
}

/** A copy of the world with numbers rounded to millimetres (about half the bytes). */
const rounded = (w: World): World => JSON.parse(JSON.stringify(w, (_k, v) => (typeof v === "number" && !Number.isInteger(v) ? Math.round(v * 1000) / 1000 : v)));

// Keep my own sound counters so a correction doesn't replay my jumps and chitters.
const countersOf = (r: Raccoon) => ({ jumps: r.jumps, climbs: r.climbs, chitters: r.chitters, lands: r.lands, lastChitterTick: r.lastChitterTick });
