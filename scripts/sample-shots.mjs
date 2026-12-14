// Stills (and optionally frame sequences for clips) of the animation-style samples.
// Usage: node scripts/with_server.mjs --serve dist -- node scripts/sample-shots.mjs
//   STYLES=pixar,stopmo  TIMES=1.2,3.3,4.25,5.6   FRAMES=1 (also dump 12 fps frames for a clip)
import { chromium } from "playwright";
import fs from "node:fs";
const base = process.env.GAME_URL || "http://127.0.0.1:4173/";
const out = "playtest/out/samples";
fs.mkdirSync(out, { recursive: true });
const styles = (process.env.STYLES || "pixar").split(",");
const times = (process.env.TIMES || "1.2,3.3,4.25,5.6").split(",").map(Number);
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const errors = [];
for (const st of styles) {
  const ctx = await browser.newContext({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 2 });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push(`${st}: ${e.message}`));
  p.on("console", (m) => { if (m.type() === "error") errors.push(`${st}: ${m.text()}`); });
  await p.goto(`${base}samples.html?style=${st}&t=0`);
  await p.waitForFunction(() => window.__sample?.ready, null, { timeout: 60000 });
  await p.addStyleTag({ content: "#bar{display:none!important}" });
  for (const t of times) {
    // Warm springs: render the run-up at 30 fps so follow-through settles naturally.
    for (let k = Math.max(0, t - 0.5); k < t; k += 1 / 30) await p.evaluate((x) => window.__sample.render(x), k);
    await p.evaluate((x) => window.__sample.render(x), t);
    await p.screenshot({ path: `${out}/${st}-${t}.png` });
    console.log(`shot ${st} t=${t}`);
  }
  if (process.env.FRAMES) {
    fs.mkdirSync(`${out}/${st}-frames`, { recursive: true });
    const fps = 15, total = 7 * fps;
    for (let i = 0; i < total; i++) {
      await p.evaluate((x) => window.__sample.render(x), i / fps);
      await p.screenshot({ path: `${out}/${st}-frames/${String(i).padStart(4, "0")}.jpg`, type: "jpeg", quality: 85 });
    }
    console.log(`frames ${st} done`);
  }
  await ctx.close();
}
await browser.close();
console.log(errors.length ? "ERRORS:\n" + errors.join("\n") : "no errors");
