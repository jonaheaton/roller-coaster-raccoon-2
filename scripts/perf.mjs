// Draw-call and triangle audit at fixed camera spots (run: npm run perf).
// Prints one line per spot plus the worst case, and writes playtest/out/perf.json.
import { chromium } from "playwright";
import { writeFileSync, mkdirSync } from "node:fs";
const base = process.env.GAME_URL;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const page = await (await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 1 })).newPage();
const q = process.env.QUALITY ?? "0";
await page.goto(base + `?seed=7&quality=${q}&test`);
await page.waitForFunction(() => window.__game?.ready, null, { timeout: 60000 });
await page.evaluate(() => window.__game.start());
const spots = { gate: [0, 40], festival: [0, 34], plaza: [0, 22], fountain: [0, 9], lake: [-18, 8], ferris: [-20, -11], midway: [20, 2], backlot: [31, 0], ridge: [0, -16], alley: [-37, 15], zoo: [-42, -13], bearpit: [-45, -24] };
const views = { near: [0, 0.5, 9], far: [0.8, 0.9, 28] };
const rows = [];
for (const [n, [x, z]] of Object.entries(spots)) for (const [v, [yaw, pitch, dist]] of Object.entries(views)) {
  const r = await page.evaluate(([x, z, yaw, pitch, dist]) => {
    window.__game.teleport(x, z, 0); window.__game.camera(yaw, pitch, dist);
    for (let i = 0; i < 30; i++) window.__game.step(1);
    const a = window.__game.renderInfo(); window.__game.step(1); const b = window.__game.renderInfo();
    return { calls: Math.max(a.calls, b.calls), triangles: Math.max(a.triangles, b.triangles), culled: b.culled, units: b.units };
  }, [x, z, yaw, pitch, dist]);
  rows.push({ spot: n, view: v, ...r });
}
await browser.close();
const worst = rows.reduce((a, b) => (b.calls > a.calls ? b : a));
const mean = Math.round(rows.reduce((s, r) => s + r.calls, 0) / rows.length);
for (const r of rows) console.log(`${r.spot.padEnd(9)} ${r.view.padEnd(5)} ${String(r.calls).padStart(4)} draws ${String(Math.round(r.triangles / 1000)).padStart(4)}k tris  culled ${r.culled}/${r.units}`);
console.log(`quality ${q}: mean ${mean} draws, worst ${worst.calls} (${worst.spot} ${worst.view})`);
mkdirSync("playtest/out", { recursive: true });
writeFileSync("playtest/out/perf.json", JSON.stringify({ mean, worst, rows }, null, 1));
