// Crowd test, part 2 (in a browser): the real park with the crowd test on, both drawing modes, at each size.
// Software rendering here (no GPU), so the fps numbers only compare modes; draws and CPU time are real.
// (CASES='[["batched",0]]' measures the park with no crowd: the panel then has no crowd numbers.)
// Run: npm run crowd:perf   (screenshots in playtest/out/crowd-*.png)
import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";
const base = process.env.GAME_URL;
mkdirSync("playtest/out", { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const rows = [], errs = [];
for (const [mode, size] of (process.env.CASES ? JSON.parse(process.env.CASES) : [["batched", 1], ["batched", 2], ["separate", 1], ["separate", 2]])) {
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 })).newPage();
  page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(base + `?seed=7&quality=0&autostart=1&crowd&size=${size}&mode=${mode}`);
  await page.waitForFunction(() => window.__game?.ready && document.querySelector("#crowd-panel"), null, { timeout: 60000 });
  await page.evaluate(() => { window.__game.skipTo(14); window.__game.teleport(0, 18, 0); window.__game.camera(0.6, 0.75, 22) });
  await page.waitForTimeout(6000);
  const txt = await page.locator("#crowd-panel").innerText();
  const num = (re) => Number((txt.match(re) ?? [])[1]);
  const r = { mode, size, fps: num(/(\d+) fps/), frameMs: num(/frame ([\d.]+) ms/), sendKBs: num(/send (\d+) KB/), draws: num(/(\d+) draws/), here: num(/(\d+) guests in/), awake: num(/(\d+) awake/) };
  rows.push(r); console.log(JSON.stringify(r));
  await page.screenshot({ path: `playtest/out/crowd-${mode}-x${size}.png` });
  await page.close();
}
await browser.close();
writeFileSync("playtest/out/crowd-perf.json", JSON.stringify(rows, null, 1));
console.log(errs.length ? errs : "no errors");
