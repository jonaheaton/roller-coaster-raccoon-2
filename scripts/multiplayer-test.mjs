// Two-context online test: a local relay, a host page and a guest page.
// Usage: node scripts/with_server.mjs --serve dist -- node scripts/multiplayer-test.mjs
// Starts relay/relay.py on port 8787 itself, unless one is already running. (Needs: pip install websockets)
import { chromium } from "playwright";
import fs from "node:fs";
import net from "node:net";
import { spawn } from "node:child_process";

const base = process.env.GAME_URL || "http://127.0.0.1:4173/";
const relay = "ws://127.0.0.1:8787";
const out = "playtest/out";
fs.mkdirSync(out, { recursive: true });
const relayUp = () => new Promise((ok) => { const c = net.connect(8787, "127.0.0.1", () => { c.end(); ok(true); }); c.on("error", () => ok(false)); });
if (!(await relayUp())) {
  const child = spawn("python3", ["relay/relay.py", "--port", "8787"], { stdio: "inherit" });
  process.on("exit", () => child.kill());
  for (let i = 0; i < 50 && !(await relayUp()); i++) await new Promise((ok) => setTimeout(ok, 100));
  if (!(await relayUp())) { console.log("FAIL the relay didn't start (pip install websockets?)"); process.exit(1); }
}
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
const phone = { viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const errors = [];
const mk = async (name) => {
  const ctx = await browser.newContext(phone);
  const p = await ctx.newPage();
  p.on("console", (m) => { if (m.type() === "error") errors.push(`${name}: ${m.text()}`); });
  p.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
  return p;
};
let fails = 0;
const check = (n, ok, info = "") => { console.log(`${ok ? "PASS" : "FAIL"} ${n} ${info}`); if (!ok) fails++; };

const host = await mk("host");
await host.goto(`${base}?test&seed=5&relay=${encodeURIComponent(relay)}`);
await host.waitForFunction(() => window.__game?.ready);
await host.click("#host");
await host.waitForFunction(() => window.__game.net().status === "waiting", null, { timeout: 8000 });
const link = await host.inputValue("#room-link");
const room = (await host.evaluate(() => window.__game.net())).room;
check("host made a room", /^[A-Z]{4}$/.test(room), room);
check("join link carries room", link.includes(`room=${room}`), link);
await host.screenshot({ path: `${out}/mp-host-lobby.png` });

const guest = await mk("guest");
await guest.goto(link.replace(/^https?:\/\/[^/]+\//, base) + "&test");
await guest.waitForFunction(() => window.__game?.ready);
await guest.screenshot({ path: `${out}/mp-guest-invite.png` });
await guest.click("#join");
await guest.waitForFunction(() => window.__game.net().status === "connected", null, { timeout: 8000 });
await host.waitForFunction(() => window.__game.net().status === "connected", null, { timeout: 8000 });
check("guest joined in one tap", true);

await host.click("#host-start");
await guest.waitForFunction(() => window.__game.getState().phase === "playing", null, { timeout: 8000 });
check("guest starts when host starts", true);
check("guest controls raccoon 2", (await guest.evaluate(() => window.__game.active)) === 1);

// Guest walks right (toward +x) for ~1.5 s by holding D.
const g0 = await host.evaluate(() => window.__game.getState().raccoons[1].x);
await guest.keyboard.down("d");
await guest.waitForTimeout(1500);
await guest.keyboard.up("d");
// (at 2 frames a second the last of the walk can take a couple of seconds to arrive: wait until both phones stand still)
const still = async (pg, who) => { let a = null; for (let i = 0; i < 10; i++) { const r = await pg.evaluate((w) => { const q = window.__game.getState().raccoons[w]; return [q.x, q.z]; }, who); if (a && Math.hypot(r[0] - a[0], r[1] - a[1]) < 0.01) return; a = r; await pg.waitForTimeout(1200); } };
await host.waitForTimeout(600); await still(guest, 1); await still(host, 1);
const gHost = await host.evaluate(() => window.__game.getState().raccoons[1]);
const gLocal = await guest.evaluate(() => window.__game.getState().raccoons[1]);
check("host sees guest's raccoon move", gHost.x - g0 > 1, /* (slow frames shorten the walk: 0.75 m a frame at 2 a second) */ `moved ${(gHost.x - g0).toFixed(2)} m on host`);
check("guest and host agree on guest raccoon", Math.abs(gHost.x - gLocal.x) < 0.6, `host ${gHost.x.toFixed(2)} vs guest ${gLocal.x.toFixed(2)}`);

// Host walks up (-z) and the guest sees it.
const h0 = await guest.evaluate(() => window.__game.getState().raccoons[0].z);
await host.keyboard.down("w");
await host.waitForTimeout(1200);
await host.keyboard.up("w");
await guest.waitForTimeout(600); await still(host, 0); await still(guest, 0);
const hG = await guest.evaluate(() => window.__game.getState().raccoons[0]);
const hH = await host.evaluate(() => window.__game.getState().raccoons[0]);
check("guest sees host's raccoon move", h0 - hG.z > 1, `moved ${(h0 - hG.z).toFixed(2)} m on guest`);
check("positions agree on host raccoon", Math.abs(hG.z - hH.z) < 0.6, `guest ${hG.z.toFixed(2)} vs host ${hH.z.toFixed(2)}`);

// Chitter from the guest reaches the host.
const c0 = await host.evaluate(() => window.__game.getState().raccoons[1].chitters);
await guest.keyboard.press("x");
// (software graphics can run at 2 frames a second here, so it takes up to about 2 s to arrive; then wait to see it arrives only once)
await host.waitForFunction((c) => window.__game.getState().raccoons[1].chitters > c, c0, { timeout: 8000 }).catch(() => {});
await host.waitForTimeout(1000);
check("guest chitter reaches host, once", (await host.evaluate(() => window.__game.getState().raccoons[1].chitters)) === c0 + 1);
check("swap hidden while a friend is here", await host.isHidden("#btn-swap"));

// The park's people and pranks are the host's, and the guest sees the same world.
await guest.waitForTimeout(400);
const worldOf = (pg) => pg.evaluate(() => { const w = window.__game.getState().w; const sleep = (w.crowd?.agents ?? []).filter((a) => a.here && !a.awake); return { guard: [w.guards[0].x, w.guards[0].z], g3: [w.guests[0].x, w.guests[0].z], n: w.guests.length, ids: w.guests.map((g) => g.id).sort().join(), here: w.crowd?.hereCount ?? 0, sleepSum: sleep.reduce((s, a) => s + a.x + a.z, 0), coins: w.coins }; });
let hw = await worldOf(host), gw = await worldOf(guest);
check("guest sees the same guests", gw.n === hw.n && Math.hypot(hw.g3[0] - gw.g3[0], hw.g3[1] - gw.g3[1]) < 1.0, `host ${hw.g3.map((v) => v.toFixed(1))} guest ${gw.g3.map((v) => v.toFixed(1))}`);
check("guest sees the same crowd (awake and on their routines)", hw.here > 0 && Math.abs(hw.here - gw.here) <= 2 && Math.abs(hw.sleepSum - gw.sleepSum) / Math.max(1, hw.here) < 0.5, `host ${hw.here} in, guest ${gw.here}; awake ${hw.n} / ${gw.n}`);
check("guest sees Officer Barb where the host has her", Math.hypot(hw.guard[0] - gw.guard[0], hw.guard[1] - gw.guard[1]) < 1.0, `host ${hw.guard.map((v) => v.toFixed(1))} guest ${gw.guard.map((v) => v.toFixed(1))}`);
// The host completes Snag a snack: the guest's notepad and coins follow.
await host.evaluate(() => window.__game.completeGoal("snack"));
await guest.waitForFunction(() => window.__game.getState().w.coins > 0, null, { timeout: 5000 }).catch(() => {});
gw = await worldOf(guest);
check("coins and pranks reach the guest", gw.coins === 5, `guest coins ${gw.coins}`);
{ const note = await guest.innerHTML("#note-text"); check("guest's notepad moves on from the prank done", note.includes("📋") && !note.includes("Snag a snack"), note.slice(0, 60)); } // the folded pill shows the next goal

// The guest kicks a cone over with the Mischief button: the word's on their button, and both phones see it go.
await host.evaluate(() => { const g = window.__game; const w = g.getState().w; w.guests = []; g.setState({ w }); g.teleport(6.6, 9.6, 0, 1); });
await guest.waitForFunction(() => document.getElementById("btn-chitter").textContent === "Kick", null, { timeout: 8000 }).catch(() => {});
check("the guest's Mischief button says what's beside them", (await guest.textContent("#btn-chitter")) === "Kick", await guest.textContent("#btn-chitter"));
await guest.keyboard.press("x");
const kicked = (pg) => pg.waitForFunction(() => window.__game.getState().w.props.some((q) => q.kind === "cone"), null, { timeout: 8000 }).then(() => true, () => false);
check("...and the cone goes, on both phones", (await kicked(host)) && (await kicked(guest)));

// Stacking across two phones: the guest climbs onto the host's raccoon.
await host.evaluate(() => { const g = window.__game; const w = g.getState().w; for (const gd of w.guards) Object.assign(gd, { x: -28.5, z: -2, mode: "patrol", target: -1, grace: [1e6, 1e6], sus: [0, 0] }); g.setState({ w, raccoons: g.getState().raccoons.map((r) => ({ ...r, caught: false, stun: 0 })) }); g.teleport(5, 8, 0, 0); g.teleport(5.6, 8, 0, 1); }); // Barb elsewhere
await guest.waitForTimeout(700);
await guest.keyboard.press("r");
await host.waitForFunction(() => window.__game.getState().w.stack !== null, null, { timeout: 4000 }).catch(() => {});
const hs = await host.evaluate(() => window.__game.getState().w.stack);
check("guest's Stack reaches the host (guest on top)", hs?.top === 1 && hs?.bottom === 0, JSON.stringify(hs));
await guest.waitForFunction(() => window.__game.getState().w.stack !== null, null, { timeout: 4000 }).catch(() => {});
check("guest sees the stack", (await guest.evaluate(() => window.__game.getState().w.stack?.top)) === 1);
// The host's raccoon carries the guest's around.
await host.keyboard.down("d"); await host.waitForTimeout(1000); await host.keyboard.up("d");
await guest.waitForTimeout(700);
const pair = await guest.evaluate(() => window.__game.getState().raccoons.map((r) => [r.x, r.y]));
check("on the guest phone, its raccoon rides on the host's", Math.abs(pair[0][0] - pair[1][0]) < 0.3 && pair[1][1] - pair[0][1] > 0.4, JSON.stringify(pair));
// The whole round to the coaster ride, then the results card on both phones.
await host.evaluate(() => window.__game.completeGoal("ride"));
await host.evaluate(() => window.__game.step(15 * 60));
await guest.waitForFunction(() => window.__game.getState().phase === "done", null, { timeout: 8000 }).catch(() => {});
check("the ride ends the round on both phones", (await guest.evaluate(() => window.__game.getState().phase)) === "done" && (await host.evaluate(() => window.__game.getState().phase)) === "done");
await guest.waitForTimeout(300);
check("guest sees the results card", await guest.isVisible("#results"));

await host.screenshot({ path: `${out}/mp-host-playing.png` });
await guest.screenshot({ path: `${out}/mp-guest-playing.png` });

// Other phones in the room, played by bare connections (a third game would make everything crawl here).
const bare = (hello) => new Promise((ok) => { // joins, says hello, and gives back the host's answer
  const ws = new WebSocket(`${relay}/${room}`); let seat = 0; setTimeout(() => ok({ ws, answer: null }), 15000);
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.type === "welcome") { seat = m.seat; ws.send(JSON.stringify({ t: "hello", ...hello })); } else if (m.from === 1 && m.data.seat === seat) ok({ ws, answer: m.data }); };
});
const asker = await bare({ v: "?", id: "stranger" }), v = asker.answer?.v; asker.ws.close();
const stranger = await bare({ v, id: "stranger" }); stranger.ws.close();
check("a stranger opening the link is told the room is full", !!v && stranger.answer?.t === "full" && (await host.evaluate(() => window.__game.net().status)) === "connected", JSON.stringify(stranger.answer));
// The friend's connection hangs (a bare one with the same tab id, which the relay keeps) and they reload the page: back in at once.
const id = await guest.evaluate(() => sessionStorage.getItem("rcr-tab"));
const hung = await bare({ v, id });
check("...but the friend's own tab may take over", !!id && hung.answer?.t === "assign");
await guest.reload(); await guest.waitForFunction(() => window.__game?.ready); await guest.click("#join");
await guest.waitForFunction(() => window.__game.net().status === "connected" && window.__game.getState().phase === "done", null, { timeout: 15000 }).catch(() => {});
check("a friend who reloads gets their seat back, with the host's world", (await guest.evaluate(() => [window.__game.net().status, window.__game.getState().phase].join())) === "connected,done", await guest.evaluate(() => window.__game.net().status));
hung.ws.close(); await host.waitForTimeout(1500);
check("...and the old connection's goodbye changes nothing", (await host.evaluate(() => window.__game.net().status)) === "connected");

// Guest leaves; host is told and gets Swap back.
await guest.close();
await host.waitForFunction(() => window.__game.net().status === "friend-left", null, { timeout: 8000 });
check("host told when friend leaves", true);
check("swap back after friend leaves", await host.evaluate(() => !document.getElementById("btn-swap").classList.contains("hidden"))); // (the round is over here, so the whole control set is hidden)

check("no console errors", errors.length === 0, errors.join(" | "));
await browser.close();
console.log(fails ? `\n${fails} FAILED` : "\nMULTIPLAYER PASSED");
process.exit(fails ? 1 : 0);
