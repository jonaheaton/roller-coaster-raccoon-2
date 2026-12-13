#!/usr/bin/env node
// Serve a static folder, run a command against it, then stop the server.
//
// Usage:
//   node with_server.mjs --serve dist [--port 4173] -- node playtest.mjs --scenario smoke
// The command receives GAME_URL in its environment (e.g. http://127.0.0.1:4173/).
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, resolve } from "node:path";

const argv = process.argv.slice(2);
if (argv.includes("--help") || !argv.includes("--")) {
  console.log("Usage: node with_server.mjs --serve <dir> [--port 4173] -- <command...>\n" +
              "Serves <dir> over HTTP, sets GAME_URL, runs the command, then exits with its status.");
  process.exit(argv.includes("--help") ? 0 : 2);
}
const sep = argv.indexOf("--");
const own = argv.slice(0, sep);
const cmd = argv.slice(sep + 1);
const get = (n, d) => (own.indexOf(n) >= 0 ? own[own.indexOf(n) + 1] : d);
const root = resolve(get("--serve", "dist"));
const port = Number(get("--port", "4173"));

const types = {
  ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css",
  ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".webp": "image/webp", ".svg": "image/svg+xml", ".wasm": "application/wasm",
  ".webmanifest": "application/manifest+json", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg",
};

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://x");
    let p = normalize(join(root, decodeURIComponent(url.pathname)));
    if (!p.startsWith(root)) { res.writeHead(403).end(); return; }
    if ((await stat(p).catch(() => null))?.isDirectory()) p = join(p, "index.html");
    const body = await readFile(p);
    res.writeHead(200, { "content-type": types[extname(p)] || "application/octet-stream" }).end(body);
  } catch {
    res.writeHead(404).end("not found");
  }
});

server.listen(port, "127.0.0.1", () => {
  const GAME_URL = `http://127.0.0.1:${port}/`;
  console.log(`Serving ${root} at ${GAME_URL}`);
  const child = spawn(cmd[0], cmd.slice(1), { stdio: "inherit", env: { ...process.env, GAME_URL } });
  child.on("exit", (code) => { server.close(); process.exit(code ?? 1); });
});
