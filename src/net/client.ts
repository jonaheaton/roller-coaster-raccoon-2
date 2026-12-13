// Browser side of the relay protocol. Copy to src/net/client.ts.
export type RelayMessage =
  | { type: "welcome"; seat: number; peers: number[] }
  | { type: "join" | "leave"; seat: number }
  | { from: number; data: unknown };

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ"; // no I or O

export function newRoomCode(rand: () => number = Math.random): string {
  let s = "";
  for (let i = 0; i < 4; i++) s += ALPHABET[Math.floor(rand() * ALPHABET.length)];
  return s;
}

export function joinUrl(room: string): string {
  const u = new URL(location.href);
  u.search = "";
  u.searchParams.set("room", room);
  return u.toString();
}

export function connect(relayBase: string, room: string, onMessage: (m: RelayMessage) => void, onClose: (everOpened: boolean) => void = () => {}) {
  const ws = new WebSocket(`${relayBase.replace(/\/$/, "")}/${encodeURIComponent(room)}`);
  const outbox: string[] = [];
  let opened = false;
  ws.onopen = () => { opened = true; for (const m of outbox.splice(0)) ws.send(m); };
  ws.onclose = () => onClose(opened);
  ws.onmessage = (e) => { try { onMessage(JSON.parse(e.data)); } catch { /* ignore malformed */ } };
  return {
    send(data: unknown) {
      const text = JSON.stringify(data);
      if (ws.readyState === WebSocket.OPEN) ws.send(text); else outbox.push(text);
    },
    close: () => ws.close(),
    get open() { return ws.readyState === WebSocket.OPEN; },
  };
}
