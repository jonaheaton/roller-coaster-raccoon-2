#!/usr/bin/env node
// Automated browser playtest for games that expose window.__game (see debug-api.md).
//
// Usage (normally via with_server.mjs, which sets GAME_URL):
//   node playtest.mjs --scenario smoke|full|progression|multiplayer|<name> [--out playtest/] [--seed 42] [--url URL]
// Writes: <out>/report.json, <out>/*.png, <out>/contact-sheet.html
// Custom scenarios: playtest/scenarios/<name>.mjs exporting `default async ({ page, game, shot, log }) => {}`
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const argv = process.argv.slice(2);
const get = (n, d) => (argv.indexOf(n) >= 0 ? argv[argv.indexOf(n) + 1] : d);
if (argv.includes("--help")) {
  console.log("node playtest.mjs --scenario smoke|full|progression|multiplayer|<name> [--out playtest/] [--seed 42] [--url URL]");
  process.exit(0);
}

let chromium;
try {
  // Resolve Playwright from the game repo (cwd), since this script lives in the skill folder.
  const { createRequire } = await import("node:module");
  const req = createRequire(join(process.cwd(), "package.json"));
  let path;
  try { path = req.resolve("playwright"); } catch { path = "playwright"; }
  const mod = await import(path.startsWith("/") ? pathToFileURL(path).href : path);
  chromium = mod.chromium ?? mod.default?.chromium;
  if (!chromium) throw new Error("playwright has no chromium export");
} catch {
  console.error("Playwright is not installed. Run: npm i -D playwright && npx playwright install chromium");
  process.exit(2);
}

const scenario = get("--scenario", "smoke");
const out = resolve(get("--out", "playtest"));
const seed = get("--seed", "42");
const base = get("--url", process.env.GAME_URL || "http://127.0.0.1:4173/");
mkdirSync(out, { recursive: true });

const VIEWPORTS = [
  { name: "desktop", width: 1280, height: 800, deviceScaleFactor: 1, isMobile: false, hasTouch: false },
  { name: "phone-portrait", width: 390, height: 844, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
  { name: "phone-landscape", width: 844, height: 390, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
];

async function launch() {
  // Try Playwright's Chromium, then the system Chrome (or CHROME_PATH), with and without GPU flags.
  const gpu = ["--enable-webgl", "--ignore-gpu-blocklist"];
  const soft = ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"];
  const attempts = [
    { args: gpu }, { args: soft },
    ...(process.env.CHROME_PATH ? [{ executablePath: process.env.CHROME_PATH, args: soft }] : []),
    { channel: "chrome", args: soft },
  ];
  let lastErr;
  for (const opts of attempts) {
    try { return await chromium.launch(opts); } catch (e) { lastErr = e; }
  }
  console.error("Could not start a browser. Run `npx playwright install chromium`, or set CHROME_PATH.");
  throw lastErr;
}

const browser = await launch();
const results = [];
const shots = [];

async function openGame(vp, extraQuery = "") {
  const ctx = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    deviceScaleFactor: vp.deviceScaleFactor,
    isMobile: vp.isMobile,
    hasTouch: vp.hasTouch,
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error") errors.push(`console: ${m.text()}`); });
  const url = `${base}${base.includes("?") ? "&" : "?"}seed=${seed}&test=1${extraQuery}`;
  await page.goto(url);
  await page.waitForFunction(() => window.__game && window.__game.ready === true, null, { timeout: 20000 })
    .catch(() => errors.push("timeout: window.__game.ready never became true"));
  const shot = async (label) => {
    const file = `${scenario}-${vp.name}-${label}.png`.replace(/[^\w.-]/g, "_");
    await page.screenshot({ path: join(out, file) });
    shots.push({ file, viewport: vp.name, label });
    return file;
  };
  return { ctx, page, errors, shot };
}

async function fps(page) {
  return page.evaluate(() => new Promise((res) => {
    let n = 0; const t0 = performance.now();
    const tick = () => { n++; if (performance.now() - t0 < 2000) requestAnimationFrame(tick); else res(Math.round(n / 2)); };
    requestAnimationFrame(tick);
  }));
}

async function smoke(vp) {
  const { ctx, page, errors, shot } = await openGame(vp);
  await shot("title");
  await page.evaluate(() => window.__game.start?.());
  await page.waitForTimeout(500);
  // Basic input: tap the center (touch) or press keys (desktop).
  if (vp.hasTouch) await page.touchscreen.tap(vp.width / 2, vp.height / 2);
  else { await page.mouse.click(vp.width / 2, vp.height / 2); await page.keyboard.press("ArrowRight"); }
  await page.evaluate(() => window.__game.step?.(600)); // ~10 s at 60 ticks/s
  await page.waitForTimeout(300);
  await shot("after-10s");
  const state = await page.evaluate(() => window.__game.getState?.() ?? null);
  const measuredFps = await fps(page);
  await ctx.close();
  return { viewport: vp.name, pass: errors.length === 0 && state !== null, errors, fps: measuredFps, stateSample: state && JSON.stringify(state).slice(0, 400) };
}

async function progression(vp) {
  const { ctx, page, errors, shot } = await openGame(vp);
  await page.evaluate(() => window.__game.start?.());
  // (the round begins on the next frame, which can take a while on a busy machine; goals tried before that do nothing)
  await page.waitForFunction(() => (window.__game.getState?.().phase ?? "playing") === "playing", null, { timeout: 60000 });
  const goals = await page.evaluate(() => window.__game.listGoals?.() ?? []);
  const goalResults = [];
  for (const g of goals) {
    const id = typeof g === "string" ? g : g.id;
    const ok = await page.evaluate(async (gid) => {
      try { return !!(await window.__game.completeGoal(gid)); } catch (e) { return `error: ${e.message}`; }
    }, id);
    goalResults.push({ goal: id, reachable: ok === true, detail: ok === true ? undefined : ok });
  }
  await shot("end");
  await ctx.close();
  const pass = errors.length === 0 && goals.length > 0 && goalResults.every((g) => g.reachable);
  for (const g of goalResults) if (!g.reachable) errors.push(`goal ${g.goal} can't be completed${g.detail ? ` (${g.detail})` : ""}`);
  if (!goals.length) errors.push("listGoals() returned nothing; add goals to window.__game for this check");
  return { viewport: vp.name, pass, errors, goals: goalResults };
}

async function multiplayer() {
  const vp = VIEWPORTS[1];
  const room = `TEST${seed}`;
  const a = await openGame(vp, `&room=${room}&player=1`);
  const b = await openGame(vp, `&room=${room}&player=2`);
  await Promise.all([a.page.evaluate(() => window.__game.start?.()), b.page.evaluate(() => window.__game.start?.())]);
  await a.page.waitForTimeout(5000);
  const [ha, hb] = await Promise.all([
    a.page.evaluate(() => window.__game.stateHash?.() ?? null),
    b.page.evaluate(() => window.__game.stateHash?.() ?? null),
  ]);
  await a.shot("p1"); await b.shot("p2");
  await a.ctx.close(); await b.ctx.close();
  const errors = [...a.errors, ...b.errors];
  if (ha === null) errors.push("stateHash() not implemented");
  return { viewport: vp.name, pass: errors.length === 0 && ha === hb, errors, hashes: [ha, hb] };
}

async function custom(name, vp) {
  const file = resolve("playtest/scenarios", `${name}.mjs`);
  const fn = (await import(pathToFileURL(file).href)).default;
  const { ctx, page, errors, shot } = await openGame(vp);
  const notes = [];
  try {
    await fn({ page, game: (fnOrExpr, arg) => page.evaluate(fnOrExpr, arg), shot, log: (m) => notes.push(m), viewport: vp });
  } catch (e) { errors.push(`scenario threw: ${e.message}`); }
  await ctx.close();
  return { scenario: name, viewport: vp.name, pass: errors.length === 0, errors, notes };
}

const customNames = existsSync("playtest/scenarios")
  ? readdirSync("playtest/scenarios").filter((f) => f.endsWith(".mjs")).map((f) => f.replace(/\.mjs$/, ""))
  : [];

if (scenario === "smoke") for (const vp of VIEWPORTS) results.push(await smoke(vp));
else if (scenario === "progression") results.push(await progression(VIEWPORTS[0]));
else if (scenario === "multiplayer") results.push(await multiplayer());
else if (scenario === "full") {
  for (const vp of VIEWPORTS) results.push(await smoke(vp));
  results.push({ scenario: "progression", ...(await progression(VIEWPORTS[0])) });
  for (const n of customNames) for (const vp of VIEWPORTS) results.push(await custom(n, vp));
} else for (const vp of VIEWPORTS) results.push(await custom(scenario, vp));

await browser.close();

const pass = results.every((r) => r.pass);
writeFileSync(join(out, "report.json"), JSON.stringify({ scenario, seed, url: base, pass, results, shots }, null, 2));
const cards = shots.map((s) => `<figure><img src="${s.file}" loading="lazy"><figcaption>${s.viewport} · ${s.label}</figcaption></figure>`).join("\n");
writeFileSync(join(out, "contact-sheet.html"),
  `<!doctype html><meta charset="utf-8"><title>Playtest ${scenario}</title>
<style>body{font:14px system-ui;margin:16px;background:#111;color:#eee}main{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:12px}
img{width:100%;border:1px solid #444;background:#000}figure{margin:0}</style>
<h1>${scenario}: ${pass ? "PASS" : "FAIL"}</h1><main>${cards}</main>`);
console.log(`${pass ? "PASS" : "FAIL"} ${scenario}. Report: ${join(out, "report.json")}  Contact sheet: ${join(out, "contact-sheet.html")}`);
for (const r of results) if (!r.pass) console.log(` - ${r.scenario ?? scenario} ${r.viewport}: ${r.errors.join("; ")}`);
process.exit(pass ? 0 : 1);
