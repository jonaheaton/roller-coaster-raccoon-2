#!/usr/bin/env python3
"""Stateless WebSocket room relay for browser games.

Clients connect to ws(s)://host/ROOMCODE. Every text message from one client is
forwarded to all other clients in the same room, wrapped as
{"from": seat, "data": <original JSON>}. On join, the server sends
{"type": "welcome", "seat": n, "peers": [...]}, and tells others
{"type": "join"|"leave", "seat": n}. Nothing is stored.

Usage: python3 relay.py [--port 8787]
Requires: pip install websockets
"""
import asyncio
import json
import re
import sys
import time

import websockets

MAX_PER_ROOM = 8
MAX_MSG = 64 * 1024
ROOM_TTL = 2 * 60 * 60
ROOM_RE = re.compile(r"^/([A-Za-z0-9_-]{1,32})$")

rooms: dict[str, dict] = {}  # code -> {"seats": {seat: ws}, "created": t}


async def handler(ws):
    path = ws.request.path if hasattr(ws, "request") else ws.path
    m = ROOM_RE.match(path.split("?")[0])
    if not m:
        await ws.close(code=4000, reason="bad room")
        return
    code = m.group(1).upper()
    room = rooms.setdefault(code, {"seats": {}, "created": time.time()})
    if time.time() - room["created"] > ROOM_TTL or len(room["seats"]) >= MAX_PER_ROOM:
        await ws.close(code=4001, reason="room full or expired")
        return
    seat = next(i for i in range(1, MAX_PER_ROOM + 1) if i not in room["seats"])
    room["seats"][seat] = ws
    try:
        await ws.send(json.dumps({"type": "welcome", "seat": seat, "peers": sorted(s for s in room["seats"] if s != seat)}))
        await broadcast(room, seat, json.dumps({"type": "join", "seat": seat}))
        async for msg in ws:
            if isinstance(msg, bytes) or len(msg) > MAX_MSG:
                continue
            try:
                data = json.loads(msg)
            except ValueError:
                continue
            await broadcast(room, seat, json.dumps({"from": seat, "data": data}))
    finally:
        room["seats"].pop(seat, None)
        if room["seats"]:
            await broadcast(room, seat, json.dumps({"type": "leave", "seat": seat}))
        else:
            rooms.pop(code, None)


async def broadcast(room, sender, text):
    others = [w for s, w in room["seats"].items() if s != sender]
    await asyncio.gather(*(safe_send(w, text) for w in others))


async def safe_send(ws, text):
    try:
        await ws.send(text)
    except websockets.ConnectionClosed:
        pass


async def main():
    port = int(sys.argv[sys.argv.index("--port") + 1]) if "--port" in sys.argv else 8787
    async with websockets.serve(handler, "0.0.0.0", port, max_size=MAX_MSG):
        print(f"relay listening on :{port}")
        await asyncio.Future()


if __name__ == "__main__":
    asyncio.run(main())
