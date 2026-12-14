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
import { blip, bump, caughtSound, chitterSound, coinsSound, gulp, hmm, isMuted, scrabble, toggleMute, unlockAudio, whistle, whoosh, yelp } from "./assets/audio";
import { setupFeedback } from "./feedback";

declare const __BUILD__: string;

const params = new URLSearchParams(location.search);
const seed = Number(params.get("seed") ?? Math.floor(Math.random() * 1e9)); // randomness outside sim is fine
const testMode = params.has("test");

const state = createState(seed);
let active: Who = 0;
const container = document.getElementById("game")!;
const cam = createCameraControl();
// Looks: cel shading is the game's look. Other looks stay reachable for comparison by URL only:
// ?style=greybox (the original)|toon|diorama|paper|poster|clay|comic. ?style=night is the
// old Night Carnival mock-up, now just the toon look at night.
// Time of day: ?time=night|morning|day|afternoon|evening or an hour freezes the clock;
// otherwise it follows the park clock and cycles through the day as the round goes on.
const styleParam = params.get("style");
const styleId: StyleId = styleParam === "night" ? "toon" : styleParam && (STYLE_IDS as string[]).includes(styleParam) ? styleParam as StyleId : "cel"; // cel shading is the default look (Jonah, 2026-12-14)
let frozenHour: number | null = parseTime(params.get("time") ?? (styleParam === "night" ? "night" : null));
const renderer = createRenderer(container, cam, createStyle(styleId), () => frozenHour, { cast: params.has("cast") });
const timeSelect = document.getElementById("time-select") as HTMLSelectElement;
timeSelect.value = params.get("time") && params.get("time")! in TIME_HOURS ? params.get("time")! : "cycle";
timeSelect.addEventListener("change", () => {
  const u = new URL(location.href);
  if (timeSelect.value === "cycle") u.searchParams.delete("time"); else u.searchParams.set("time", timeSelect.value);
  history.replaceState(null, "", u.toString());
  frozenHour = timeSelect.value === "cycle" ? null : TIME_HOURS[timeSelect.value as TimeName];
});
const input = createInput(container, cam, () => !!state.raccoons[active].holding);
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
if (params.get("autostart") && !session.online) start(); // used by tests and direct links
window.addEventListener("keydown", (e) => {
  const tag = (e.target as HTMLElement | null)?.tagName;
  if (tag === "TEXTAREA" || tag === "INPUT" || tag === "SELECT") return; // typing a note, not starting
  if (e.key === "Enter" && state.phase !== "playing" && !session.online) start();
});

// The notepad: the round's pranks. Only the first is in the park so far; the rest are listed
// so playtesters can see where the round is heading.
const PRANKS: { id: string; label: string; live: boolean }[] = [
  { id: "snack", label: "Snag a snack", live: true },
  { id: "wish", label: "Make a wish", live: false },
  { id: "hat", label: "Hat trick", live: false },
  { id: "lost", label: "Lost property", live: false },
  { id: "ticket", label: "A ticket, please", live: false },
];
const prankDone = (id: string) => id === "snack" && state.w.pranks.snack >= 0;
let noteHtml = "", clockShown = "", coinsShown = -1, grabShown = "";
const timeIcon: Record<TimeName, string> = { night: "🌙", morning: "🌅", day: "☀️", afternoon: "🌤️", evening: "🌇" };
function hud() {
  const hr = frozenHour ?? hourOf(state);
  const c = `${timeIcon[timeNameOf(hr)]} ${clockText(hr)}`;
  if (c !== clockShown) { $("clock").textContent = c; clockShown = c; }
  const html = PRANKS.map((p) => (prankDone(p.id) ? `<div><s>${p.label}</s></div>` : p.live ? `<div>${p.label}</div>` : `<div class="later">${p.label} (coming soon)</div>`)).join("");
  if (html !== noteHtml) { $("note-text").innerHTML = html; noteHtml = html; }
  if (state.w.coins !== coinsShown) {
    $("coins").textContent = `🪙 ${state.w.coins}`;
    if (coinsShown >= 0) { $("coins").classList.add("pop"); setTimeout(() => $("coins").classList.remove("pop"), 180); }
    coinsShown = state.w.coins;
  }
  // The Grab button says what it will do.
  const me = state.raccoons[active];
  const g = me.holding ? "Drop" : "Grab";
  if (g !== grabShown) { $("btn-grab").textContent = g; grabShown = g; }
  // Dim Grab when there is nothing within reach to grab.
  const canGrab = !!me.holding || state.w.items.some((it) => Math.hypot(it.x - me.x, it.z - me.z) < state.t.grab_reach + 0.3 && Math.abs(it.y - me.y) < 1.2)
    || state.w.guests.some((gu) => gu.food && Math.hypot(gu.x - me.x, gu.z - me.z) < state.t.grab_reach + 0.4);
  $("btn-grab").classList.toggle("dim", !canGrab);
}

let toastTimer = 0;
function toast(text: string, ms = 2600) {
  const el = $("toast");
  el.textContent = text;
  el.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el.classList.add("hidden"), ms);
}

// Sounds and messages come from diffing counters in state, never from the sim itself.
const seen = state.raccoons.map((r) => ({ jumps: r.jumps, climbs: r.climbs, chitters: r.chitters, caught: r.caught }));
const seenEv = { ...state.w.ev };
function sounds() {
  state.raccoons.forEach((r, i) => {
    const p = seen[i];
    if (r.jumps > p.jumps) blip(520, 70);
    if (r.climbs > p.climbs) scrabble();
    if (r.chitters > p.chitters) chitterSound(i === 0 ? 1 : 0.85);
    if (r.caught && !p.caught) toast(i === active || !session.friendHere ? "Officer Barb is carrying you to the front gate!" : "Officer Barb caught your partner!", 3200);
    Object.assign(p, { jumps: r.jumps, climbs: r.climbs, chitters: r.chitters, caught: r.caught });
  });
  const ev = state.w.ev; // read fresh: on the guest phone the whole world is replaced by snapshots
  if (ev.startles > seenEv.startles) yelp();
  if (ev.flings > seenEv.flings) whoosh();
  if (ev.catches > seenEv.catches || ev.snags > seenEv.snags) gulp();
  if (ev.coinPops > seenEv.coinPops) { coinsSound(); toast("Snag a snack ✓  +" + state.t.snack_coins + " coins"); }
  if (ev.notices > seenEv.notices) { whistle(); toast("Officer Barb spotted you. Run!", 2000); }
  if (ev.heard > seenEv.heard) hmm();
  if (ev.caught > seenEv.caught) caughtSound();
  if (ev.released > seenEv.released) bump();
  Object.assign(seenEv, ev);
}

const uprightPhone = matchMedia("(orientation: portrait) and (pointer: coarse)");
let noteOpen = false; // solo play pauses while a playtest note is being written
const feedback = setupFeedback({
  state: () => state, active: () => active, role: () => session.role, room: () => session.room, build: __BUILD__,
  style: styleId, hour: () => frozenHour ?? hourOf(state), fps: () => fpsAvg, drawCalls: () => renderer.info().calls, quality: () => quality,
  onOpen: () => { input.pause(true); noteOpen = true; }, onClose: () => { input.pause(false); noteOpen = false; },
});
void feedback;

installDebug(() => state, {
  start, queue: (c) => queue.push(c), redraw: () => { renderer.render(state, active); hud(); },
  getActive: () => active, swap, cam,
  net: () => ({ role: session.role, room: session.room, status: session.status }),
  setHour: (h: number | null) => { frozenHour = h; },
  goals: {
    list: () => PRANKS.filter((p) => p.live).map((p) => ({ id: p.id, label: p.label, done: prankDone(p.id) })),
    complete(id) {
      if (id !== "snack") return false;
      // Walk up behind a guest with food and snatch it (grab), using the real sim rules.
      const gu = state.w.guests.find((g) => g.food);
      if (!gu) return false;
      Object.assign(state.raccoons[active], { x: gu.x - Math.sin(gu.facing) * 0.6, y: 0, z: gu.z - Math.cos(gu.facing) * 0.6, vx: 0, vy: 0, vz: 0, climb: null, grounded: true });
      step(state, [{ type: "grab", who: active }]);
      return prankDone("snack");
    },
  },
});

const TICK_MS = 1000 / state.t.ticksPerSecond;
let acc = 0, last = performance.now();
// Frames per second, averaged over about two seconds (for feedback notes and ?fps).
let fpsAvg = 60, fpsShownAt = 0;
const fpsEl = params.has("fps") ? document.body.appendChild(Object.assign(document.createElement("div"), { id: "fps" })) : null;
// Adaptive quality: if the frame rate stays under 27 (iPhones in Low Power Mode cap at 30) for a few seconds of play, step down
// (lower resolution, then fewer outlines, then no shadows). ?quality=N forces a level.
let quality = Number(params.get("quality") ?? 0), slowFor = 0;
if (quality) renderer.setQuality(quality);
function frame(now: number) {
  const dt = Math.min(250, now - last);
  if (dt > 0) fpsAvg += (1000 / dt - fpsAvg) * 0.03;
  if (state.phase === "playing" && !testMode && !params.has("quality") && quality < 3 && !document.hidden) {
    slowFor = fpsAvg < 27 ? slowFor + dt : 0;
    if (slowFor > 4000) { quality++; renderer.setQuality(quality); slowFor = 0; fpsAvg = 50; }
  }
  if (fpsEl && now - fpsShownAt > 500) { fpsEl.textContent = `${fpsAvg.toFixed(0)} fps · ${renderer.info().calls} draws`; fpsShownAt = now; }
  acc += dt;
  last = now;
  input.frame(dt / 1000);
  if (session.role === "guest") {
    const wasPlaying = state.phase === "playing";
    session.reconcile(state);
    if (!wasPlaying && state.phase === "playing") showPlaying();
  }
  const snapEvery = Math.round(state.t.ticksPerSecond / state.t.net_tick_rate);
  if ((noteOpen || uprightPhone.matches) && !session.online) acc = 0; // the world waits while you write, or while the phone is upright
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
