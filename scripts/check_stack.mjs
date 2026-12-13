#!/usr/bin/env node
// Audit a game repo against the vibe-gamedev conventions. Run from the repo root.
// Prints PASS/WARN/FAIL lines; exits 1 if any FAIL.
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const results = [];
const add = (level, msg) => results.push([level, msg]);
const read = (p) => (existsSync(p) ? readFileSync(p, "utf8") : "");

function walk(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|js|mjs|tsx)$/.test(f)) out.push(p);
  }
  return out;
}

const html = read("index.html");
html ? add("PASS", "index.html exists") : add("FAIL", "index.html missing at repo root");
/name="viewport"/.test(html) ? add("PASS", "viewport meta tag") : add("FAIL", "viewport meta tag missing");
/manifest/.test(html) ? add("PASS", "PWA manifest linked") : add("WARN", "no PWA manifest link (offline play)");

existsSync("SPEC.md") ? add("PASS", "SPEC.md exists") : add("WARN", "SPEC.md missing (run designing-game-concepts)");
existsSync("notes.md") ? add("PASS", "notes.md exists") : add("WARN", "notes.md missing");
existsSync("AGENTS.md") ? add("PASS", "AGENTS.md exists") : add("WARN", "AGENTS.md missing (copy templates/AGENTS.md)");

const simFiles = walk("src/sim");
if (!simFiles.length) add("FAIL", "src/sim/ missing or empty (sim/render split)");
for (const f of simFiles) {
  const src = read(f);
  if (/Math\.random\s*\(/.test(src)) add("FAIL", `${f}: Math.random in sim (use rng.ts)`);
  if (/\b(Date\.now|performance\.now)\s*\(/.test(src)) add("FAIL", `${f}: real time in sim (use tick counter)`);
  if (/\b(document|window)\./.test(src) && !/headless/.test(f)) add("FAIL", `${f}: DOM access in sim`);
  if (/from\s+["'](three|phaser)["']/.test(src)) add("FAIL", `${f}: renderer import in sim`);
  if (/Math\.(sin|cos|tan|atan2|exp|log|pow)\s*\(/.test(src) && !/fmath/.test(f))
    add("WARN", `${f}: Math trig/exp in sim (use fmath.ts if replays or lockstep multiplayer)`);
}
existsSync("src/sim/headless.ts") || existsSync("src/sim/headless.js")
  ? add("PASS", "headless sim entry exists")
  : add("WARN", "src/sim/headless.ts missing (needed for balancing-with-simulations)");

const debugSrc = read("src/debug.ts") + read("src/debug.js");
debugSrc.includes("__game") ? add("PASS", "window.__game debug hook") : add("FAIL", "window.__game debug hook missing (src/debug.ts)");
for (const m of ["ready", "start", "step", "getState", "setState", "command"])
  if (debugSrc && !new RegExp(`\\b${m}\\b`).test(debugSrc)) add("WARN", `debug hook lacks ${m}`);

const all = walk("src").map(read).join("\n") + html;
if (/sk-[A-Za-z0-9_-]{20,}|OPENAI_API_KEY\s*=\s*["']/.test(all)) add("FAIL", "possible API key in client code");
if (/api\.openai\.com|generativelanguage\.googleapis/.test(all)) add("FAIL", "client code calls a paid AI API");

const pkg = read("package.json");
if (pkg && !/"(three|phaser)"/.test(pkg)) add("WARN", "neither three nor phaser in package.json");

for (const [lvl, msg] of results) console.log(`${lvl.padEnd(4)} ${msg}`);
const fails = results.filter(([l]) => l === "FAIL").length;
console.log(`\n${fails ? "FAIL" : "PASS"}: ${fails} failure(s), ${results.filter(([l]) => l === "WARN").length} warning(s)`);
process.exit(fails ? 1 : 0);
