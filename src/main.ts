// Wires sim, render, input and debug together and runs a fixed-timestep loop.
import { type Command, createState, step, type Who } from "./sim/state";
import { createRenderer } from "./render/three-renderer";
import { createInput } from "./input/input";
import { createCameraControl } from "./render/camera-control";
import { createStyle, STYLE_IDS, type StyleId } from "./render/styles";
import { clockText, parseTime, TIME_HOURS, timeNameOf, type TimeName } from "./render/timeofday";
import { hourOf } from "./sim/state";
import { installDebug } from "./debug";
import { createSession, DEFAULT_RELAY, type NetStatus } from "./net/session";
import { joinUrl } from "./net/client";
import qrcode from "qrcode-generator";
import { blip, chitterSound, isMuted, scrabble, toggleMute, unlockAudio } from "./assets/audio";

declare const __BUILD__: string;

const params = new URLSearchParams(location.search);
const seed = Number(params.get("seed") ?? Math.floor(Math.random() * 1e9)); // randomness outside sim is fine
const testMode = params.has("test");

const state = createState(seed);
let active: Who = 0;
const container = document.getElementById("game")!;
const cam = createCameraControl();
// Looks: ?style=cel (default)|greybox (the original)|toon|diorama|paper|poster|clay|comic. ?style=night is the
// old Night Carnival mock-up, now just the toon look at night.
// Time of day: ?time=night|morning|day|afternoon|evening or an hour freezes the clock;
// otherwise it follows the park clock and cycles through the day as the round goes on.
const styleParam = params.get("style");
const styleId: StyleId = styleParam === "night" ? "toon" : styleParam && (STYLE_IDS as string[]).includes(styleParam) ? styleParam as StyleId : "cel"; // cel shading is the default look (Jonah, 2026-12-14)
let frozenHour: number | null = parseTime(params.get("time") ?? (styleParam === "night" ? "night" : null));
const renderer = createRenderer(container, cam, createStyle(styleId), () => frozenHour, { cast: params.has("cast") });
const styleSelect = document.getElementById("style-select") as HTMLSelectElement;
styleSelect.value = styleId;
const timeSelect = document.getElementById("time-select") as HTMLSelectElement;
timeSelect.value = params.get("time") && params.get("time")! in TIME_HOURS ? params.get("time")! : "cycle";
timeSelect.addEventListener("change", () => {
  const u = new URL(location.href);
  if (timeSelect.value === "cycle") u.searchParams.delete("time"); else u.searchParams.set("time", timeSelect.value);
  history.replaceState(null, "", u.toString());
  frozenHour = timeSelect.value === "cycle" ? null : TIME_HOURS[timeSelect.value as TimeName];
});
styleSelect.addEventListener("change", () => {
  const u = new URL(location.href);
  u.searchParams.set("style", styleSelect.value);
  location.href = u.toString();
});
const input = createInput(container, cam);
const queue: Command[] = [];

const $ = (id: string) => document.getElementById(id)!;
$("build").textContent = `build ${__BUILD__}`;
const muteBtn = $("mute");
muteBtn.textContent = isMuted() ? "🔇" : "🔊";
muteBtn.onclick = () => { muteBtn.textContent = toggleMute() ? "🔇" : "🔊"; };

// ---- Online play ----
const netLabel: Record<NetStatus, string> = {
  offline: "", connecting: "Connecting…", unreachable: "Couldn't reach the game server. Try again in a minute.",
  disconnected: "Lost the connection", waiting: "Waiting for your friend…", connected: "🦝🦝 Friend connected",
  full: "That room already has two raccoons", "host-left": "Your friend's game closed", "friend-left": "Your friend left",
};
const session = createSession({
  relay: params.get("relay") ?? DEFAULT_RELAY,
  onStatus(st) {
    $("net").textContent = netLabel[st];
    $("look-toggle").classList.toggle("hidden", st !== "offline"); // switching looks reloads the page, which would end a room
    $("net").classList.toggle("hidden", !netLabel[st] || state.phase !== "playing");
    if (session.role === "host") $("host-status").textContent = st === "connected" ? "Your friend is here! Tap Start." : netLabel[st];
    if (session.role === "guest") $("guest-status").textContent = st === "connected" ? "Joined! Waiting for your friend to start…" : netLabel[st];
    if (st === "friend-left" && session.role === "host") $("btn-swap").classList.remove("hidden");
    if (st === "connected" && session.role === "host") { active = 0; $("btn-swap").classList.add("hidden"); }
  },
});
if (session.role === "solo" && params.get("room")) {
  const code = params.get("room")!.toUpperCase();
  $("menu-solo").classList.add("hidden");
  $("menu-guest").classList.remove("hidden");
  $("title").classList.add("in-lobby");
  $("guest-code").textContent = code;
  $("join").addEventListener("click", () => {
    if (!testMode) unlockAudio();
    $("join").classList.add("hidden");
    active = 1;
    session.join(code);
  });
}
$("host").addEventListener("click", () => {
  const code = session.host();
  // The link carries the host's look (and frozen time, if any) so the friend sees the same park.
  const url = joinUrl(code) + `&style=${styleId}` + (params.get("time") ? `&time=${encodeURIComponent(params.get("time")!)}` : "")
    + (params.get("relay") ? `&relay=${encodeURIComponent(params.get("relay")!)}` : "");
  $("menu-solo").classList.add("hidden");
  $("menu-host").classList.remove("hidden");
  $("title").classList.add("in-lobby");
  $("room-code").textContent = code;
  ($("room-link") as HTMLInputElement).value = url;
  const qr = qrcode(0, "M");
  qr.addData(url);
  qr.make();
  $("qr").innerHTML = qr.createImgTag(5, 0);
  $("share").addEventListener("click", async () => {
    try { if (navigator.share) await navigator.share({ title: "Roller Coaster Raccoon", text: "Be my raccoon partner!", url }); else throw 0; }
    catch { await navigator.clipboard?.writeText(url).catch(() => {}); $("share").textContent = "Copied"; }
  });
});
$("host-start").addEventListener("click", () => start());

function swap() {
  if (state.phase !== "playing" || session.friendHere) return;
  queue.push({ type: "move", who: active, dx: 0, dz: 0 }); // the one you leave behind stops
  active = active === 0 ? 1 : 0;
  goals.swapped = true;
  blip(440, 60);
}
input.onSwap(swap);

function showPlaying() {
  $("title").classList.add("hidden");
  for (const id of ["hud", "controls"]) $(id).classList.remove("hidden");
  if (!session.online || (session.role === "host" && !session.friendHere)) $("btn-swap").classList.remove("hidden");
  $("net").classList.toggle("hidden", !session.online);
  document.body.classList.add("playing");
}
function start() {
  if (session.role === "guest") return; // the host starts the game
  if (!testMode) unlockAudio();
  queue.push({ type: "start" });
  showPlaying();
}
$("start").addEventListener("click", start);
// Quick compare: one tap swaps between the original look and cel shading and drops you
// straight back into play (solo only, since reloading would end an online session).
const lookBtn = $("look-toggle");
const otherLook: StyleId = styleId === "cel" ? "greybox" : "cel";
lookBtn.textContent = otherLook === "cel" ? "🎨 Try cel" : "🎨 Original";
if (session.online) lookBtn.classList.add("hidden");
lookBtn.addEventListener("click", () => {
  const u = new URL(location.href);
  u.searchParams.set("style", otherLook);
  if (state.phase === "playing") u.searchParams.set("autostart", "1"); else u.searchParams.delete("autostart");
  location.href = u.toString();
});
if (params.get("autostart") && !session.online) start();
window.addEventListener("keydown", (e) => { if (e.key === "Enter" && state.phase !== "playing" && !session.online) start(); });

// Greybox checklist: things to try so the movement test covers everything.
const goals = { dumpster: false, awning: false, carousel: false, chitter: false, swapped: false, camera: false };
const labels: Record<keyof typeof goals, string> = {
  dumpster: "Hop onto a dumpster",
  awning: "Get on top of the snack stand awning",
  carousel: "Reach the carousel roof (jump from the lamp post)",
  chitter: "Chitter",
  swapped: "Swap to the other raccoon",
  camera: "Turn the camera (drag the right side)",
};
let noteHtml = "", clockShown = "";
const timeIcon: Record<TimeName, string> = { night: "🌙", morning: "🌅", day: "☀️", afternoon: "🌤️", evening: "🌇" };
function hud() {
  const hr = frozenHour ?? hourOf(state);
  const c = `${timeIcon[timeNameOf(hr)]} ${clockText(hr)}`;
  if (c !== clockShown) { $("clock").textContent = c; clockShown = c; }
  for (const r of state.raccoons) {
    if (r.y >= 1.29 && r.x < -10 && r.z > 9) goals.dumpster = true;
    if (r.y >= 3.1 && r.x < -9 && r.z > 2) goals.awning = true;
    if (r.y >= 3.15 && r.x > 6) goals.carousel = true;
    if (r.chitters > 0) goals.chitter = true;
  }
  if (Math.abs(cam.yaw) > 0.5) goals.camera = true;
  const html = (Object.keys(goals) as (keyof typeof goals)[]).filter((k) => !(k === "swapped" && session.friendHere))
    .map((k) => (goals[k] ? `<s>${labels[k]}</s>` : labels[k])).join("<br>");
  if (html !== noteHtml) { $("note-text").innerHTML = html; noteHtml = html; }
}

// Sounds come from diffing counters in state, never from the sim itself.
const seen = state.raccoons.map((r) => ({ jumps: r.jumps, climbs: r.climbs, chitters: r.chitters }));
function sounds() {
  state.raccoons.forEach((r, i) => {
    const p = seen[i];
    if (r.jumps > p.jumps) blip(520, 70);
    if (r.climbs > p.climbs) scrabble();
    if (r.chitters > p.chitters) chitterSound(i === 0 ? 1 : 0.85);
    Object.assign(p, { jumps: r.jumps, climbs: r.climbs, chitters: r.chitters });
  });
}

installDebug(() => state, {
  start, queue: (c) => queue.push(c), redraw: () => { renderer.render(state, active); hud(); },
  getActive: () => active, swap, cam,
  net: () => ({ role: session.role, room: session.room, status: session.status }),
  setHour: (h: number | null) => { frozenHour = h; },
});

const TICK_MS = 1000 / state.t.ticksPerSecond;
let acc = 0, last = performance.now();
function frame(now: number) {
  const dt = Math.min(250, now - last);
  acc += dt;
  last = now;
  input.frame(dt / 1000);
  if (session.role === "guest") {
    const wasPlaying = state.phase === "playing";
    session.reconcile(state);
    if (!wasPlaying && state.phase === "playing") showPlaying();
  }
  const snapEvery = Math.round(state.t.ticksPerSecond / state.t.net_tick_rate);
  while (acc >= TICK_MS) {
    const mine = input.poll(active);
    if (session.role === "guest") session.sendCommands(mine, now);
    step(state, [...queue.splice(0), ...mine, ...(session.role === "host" ? session.takeRemote() : [])]);
    if (session.role === "host" && state.tick % snapEvery === 0) session.sendSnapshot(state);
    acc -= TICK_MS;
  }
  sounds();
  renderer.render(state, active);
  if (state.phase === "playing") hud();
  window.__game.ready = true;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

document.addEventListener("visibilitychange", () => { last = performance.now(); acc = 0; });
if ("serviceWorker" in navigator && !testMode && location.hostname !== "localhost") {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}
