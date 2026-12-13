// Screenshot every art style from the same three views at phone-landscape size.
// Usage: node scripts/with_server.mjs --serve dist -- node scripts/style-shots.mjs
import { chromium } from "playwright";
import fs from "node:fs";
const base = process.env.GAME_URL || "http://127.0.0.1:4173/";
const out = "playtest/out/styles";
fs.mkdirSync(out, { recursive: true });
const styles = (process.env.STYLES || "greybox,toon,diorama,night,paper,retro").split(",");
const views = [
  { name: "yard", setup: (g) => { g.teleport(-13.5, 12.6, 0, 0); g.teleport(-12.2, 12.9, 0, 1); g.camera(0.35, 0.62, 8.5); } },
  { name: "plaza", setup: (g) => { g.teleport(-2.5, 5.2, 0, 0); g.teleport(-1.2, 5.6, 0, 1); g.camera(-0.25, 0.5, 13); } },
  { name: "carousel", setup: (g) => { g.teleport(9.2, 3.6, 0, 0); g.teleport(-11.5, 4.3, 1.1, 1); g.camera(-0.55, 0.42, 10); } },
];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const errors = [];
for (const st of styles) {
  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2 });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push(`${st}: ${e.message}`));
  p.on("console", (m) => { if (m.type() === "error") errors.push(`${st}: ${m.text()}`); });
  await p.goto(`${base}?test&seed=11&style=${st}`);
  await p.waitForFunction(() => window.__game?.ready, null, { timeout: 60000 });
  await p.evaluate(() => window.__game.start());
  for (const v of views) {
    await p.evaluate(`(${v.setup.toString()})(window.__game)`);
    await p.evaluate(() => window.__game.step(45));
    await p.addStyleTag({ content: "#hud,#controls,#btn-swap,#build,#mute,#net{display:none!important}" });
    await p.waitForTimeout(1500);
    await p.screenshot({ path: `${out}/${st}-${v.name}.png` });
    console.log(`shot ${st}-${v.name}`);
  }
  await ctx.close();
}
await browser.close();
console.log(errors.length ? "ERRORS:\n" + errors.join("\n") : "no errors");
