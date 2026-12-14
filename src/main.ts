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
import { CAROUSEL, COAT_HOOK, FOUNTAIN, OPERATOR, TICKET_WINDOW, type PrankId, disguised } from "./sim/world";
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
/** In solo play a stack is driven as one: the stick moves the bottom raccoon, the buttons act for the top one. */
const soloStack = () => (state.w.stack && !session.friendHere ? state.w.stack : null);
const hands = (): Who => (soloStack()?.top as Who | undefined) ?? active;
const input = createInput(container, cam, () => !!state.raccoons[hands()].holding);
function remap(cmds: Command[]): Command[] {
  const st = soloStack();
  if (!st) return cmds;
  const out: Command[] = [];
  for (const c of cmds) {
    if (c.type === "move") out.push({ ...c, who: st.bottom as Who }, { type: "move", who: st.top as Who, dx: 0, dz: 0 });
    else if (c.type === "grab" || c.type === "chitter" || c.type === "jump") out.push({ ...c, who: st.top as Who });
    else out.push(c);
  }
  return out;
}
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

// The notepad: the round's pranks, in order. The first one not done yet is bold.
const PRANKS: { id: PrankId; label: string }[] = [
  { id: "snack", label: "Snag a snack" },
  { id: "wish", label: "Make a wish" },
  { id: "hat", label: "Hat trick" },
  { id: "lost", label: "Lost property" },
  { id: "ticket", label: "A ticket, please" },
  { id: "ride", label: "Ride in the front row" },
];
const prankDone = (id: PrankId) => state.w.pranks[id] >= 0;
let noteHtml = "", clockShown = "", coinsShown = -1, grabShown = "", stackShown = "";
const timeIcon: Record<TimeName, string> = { night: "🌙", morning: "🌅", day: "☀️", afternoon: "🌤️", evening: "🌇" };
// One-time nudges when you first get near each prank's locked thing (client only).
const HINTS: { id: PrankId; near: () => { x: number; z: number }; r: number; text: () => string }[] = [
  { id: "wish", near: () => FOUNTAIN, r: 5, text: () => "Coins in the top basin! Too high for one raccoon. Climb in together and Stack." },
  { id: "hat", near: () => state.w.owner, r: 5, text: () => "Mr. Pembrook's top hat… if only something dropped on him from above." },
  { id: "lost", near: () => COAT_HOOK, r: 4, text: () => "Grab the trench coat off the Lost & Found hook. Two stacked raccoons could fill it." },
  { id: "ticket", near: () => TICKET_WINDOW, r: 4, text: () => `Coaster tickets: ${state.t.ticket_price} coins. Humans only.` },
  { id: "ride", near: () => OPERATOR, r: 5, text: () => "The ride operator only lets humans on. With a ticket." },
];
const hinted = new Set<string>();
/** The next thing to try for a prank, from what's happening right now (shown under it on the notepad). */
function nextStep(id: PrankId): string {
  const w = state.w, rs = state.raccoons, o = w.owner, st = w.stack;
  const holding = (k: string) => rs.some((r) => r.holding === k);
  const price = st?.coat && rs[st.top].holding === "hat" ? state.t.ticket_price_gentleman : state.t.ticket_price;
  switch (id) {
    case "snack": return "Chitter near a guest with food. It flies: catch it, or grab it off the ground.";
    case "wish": return st ? "Under the top basin? The top raccoon grabs the coins." : "Climb into the fountain together, then Stack. The top one can reach the top basin.";
    case "hat":
      if (holding("hat")) return "Got it! Drop the hat on the merry-go-round's spinning platform.";
      if (w.items.some((it) => it.kind === "hat")) return "His hat's loose! Grab it before he does.";
      if (o.mode === "lured") return "He's glaring at the spot. Get above him (lamp post, then jump to the carousel roof) and walk off the edge onto him!";
      return "Chitter near Mr. Pembrook and he marches over to the noise. Tip: chitter from up on the carousel roof (climb the lamp post, then jump).";
    case "lost": return "The trench coat hangs on the ticket booth's back door, on Barb's beat. Barb can't resist a corn dog: drop one where she'll see it.";
    case "ticket":
      if (!st?.coat) return holding("coat") ? "Stack with your partner while holding the coat to wear it." : "Get the coat back on: grab it, then Stack.";
      if (w.coins < price) return `Tickets cost ${price} coins (you have ${w.coins}). In the coat, sell snacks to guests with empty hands.` + (holding("hat") ? "" : " Wearing Pembrook's hat gets a gentleman's discount.");
      return `Walk the coat to the TICKETS window (front of the booth) and Buy: ${price} coins.`;
    case "ride": return "Walk the coat to the ride operator at the coaster entrance. Don't misbehave where Barb can see!";
  }
  return "";
}
function hud() {
  const hr = frozenHour ?? hourOf(state);
  const c = `${timeIcon[timeNameOf(hr)]} ${clockText(hr)}`;
  if (c !== clockShown) { $("clock").textContent = c; clockShown = c; }
  const next = PRANKS.find((p) => !prankDone(p.id))?.id;
  const step = next ? nextStep(next) : "";
  const html = PRANKS.map((p) => (prankDone(p.id) ? `<div><s>${p.label}</s></div>` : p.id === next ? `<div class="next">${p.label}</div><div class="step">${step}</div>` : `<div>${p.label}</div>`)).join("");
  if (html !== noteHtml) { $("note-text").innerHTML = html; noteHtml = html; }
  if (state.w.coins !== coinsShown) {
    $("coins").textContent = `🪙 ${state.w.coins}` + (state.w.ticket ? " 🎟️" : "");
    if (coinsShown >= 0) { $("coins").classList.add("pop"); setTimeout(() => $("coins").classList.remove("pop"), 180); }
    coinsShown = state.w.coins;
  }
  // The Grab button says what it will do (for the top raccoon when you drive a stack).
  const me = state.raccoons[hands()];
  const st = state.w.stack;
  const atWindow = Math.hypot(me.x - TICKET_WINDOW.x, me.z - TICKET_WINDOW.z) <= state.t.window_reach;
  const inCoatTop = disguised(state.w, me.id) && st?.top === me.id;
  const buyer = inCoatTop && me.holding && me.holding !== "hat" && me.holding !== "coat" && state.w.guests.some((gu) => !gu.food && Math.hypot(gu.x - me.x, gu.z - me.z) <= 1.4);
  const g = atWindow && inCoatTop && !state.w.ticket ? "Buy" : buyer ? "Sell" : me.holding ? "Drop" : "Grab";
  if (g !== grabShown) { $("btn-grab").textContent = g; grabShown = g; }
  // Dim Grab when there is nothing within reach to grab.
  const top = st?.top === me.id;
  const canGrab = !!me.holding || atWindow || (top && Math.hypot(me.x - FOUNTAIN.x, me.z - FOUNTAIN.z) <= FOUNTAIN.reach && !prankDone("wish"))
    || state.w.items.some((it) => Math.hypot(it.x - me.x, it.z - me.z) < state.t.grab_reach + 0.3 && it.y - me.y < (top ? 2.2 : 1.2) && it.y - me.y > -1)
    || state.w.guests.some((gu) => gu.food && Math.hypot(gu.x - me.x, gu.z - me.z) < state.t.grab_reach + 0.4);
  $("btn-grab").classList.toggle("dim", !canGrab || st?.bottom === active && !!session.friendHere);
  // The Stack button shows when your partner is close enough to climb on, or to hop off.
  const mine = state.raccoons[active], other = state.raccoons[active === 0 ? 1 : 0];
  const ready = (q: typeof mine) => !q.caught && q.stun <= 0 && !q.climb && q.grounded; // same test as the sim's tryStack
  const canStack = !st && ready(mine) && ready(other) && Math.hypot(mine.x - other.x, mine.z - other.z) <= state.t.stack_range && Math.abs(mine.y - other.y) <= 0.35;
  const label = st ? (session.friendHere && st.bottom === active ? "Unstack" : "Hop off") : canStack ? "Stack" : "";
  if (label !== stackShown) { $("btn-stack").textContent = label; $("btn-stack").classList.toggle("hidden", !label); stackShown = label; }
  // Nudges.
  for (const h of HINTS) {
    if (hinted.has(h.id) || prankDone(h.id)) continue;
    const p = h.near();
    if (Math.hypot(mine.x - p.x, mine.z - p.z) < h.r) { hinted.add(h.id); toast(h.text(), 4200); break; }
  }
  document.body.classList.toggle("riding", state.w.finale >= 0);
  if (state.phase === "done") showResults();
}

let resultsShown = false, debugUsed = false; // shortcut runs (tests, completeGoal) don't set a best time
function showResults() {
  if (resultsShown) return;
  resultsShown = true;
  const secs = Math.round(state.w.finale / state.t.ticksPerSecond);
  const fmt = (n: number) => `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}`;
  let best = Number(localStorage.getItem("rcr-best") ?? 0);
  const record = !debugUsed && !testMode && (!best || secs < best);
  if (record) { best = secs; try { localStorage.setItem("rcr-best", String(secs)); } catch { /* private mode */ } }
  const done = PRANKS.filter((p) => prankDone(p.id)).length;
  $("res-text").innerHTML = `Two raccoons in a trench coat rode The Raccoonator, and Officer Barb is still scratching her head.<br>`
    + `Time: <b>${fmt(secs)}</b>${record ? " (best yet!)" : ` · Best: ${fmt(best)}`}<br>Pranks: ${done} of ${PRANKS.length} · Coins left: ${state.w.coins}`;
  $("results").classList.remove("hidden");
  coinsSound();
}
$("res-again").addEventListener("click", () => {
  const u = new URL(location.href);
  for (const k of ["seed", "room", "autostart"]) u.searchParams.delete(k);
  location.href = u.toString();
});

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
    if (r.caught && !p.caught) toast(i === active || !session.friendHere ? "Bagged! The animal-control van is coming. (Partner: chitter at the officer to free you!)" : "Your partner's been bagged! Chitter at the officer to free them!", 3200);
    Object.assign(p, { jumps: r.jumps, climbs: r.climbs, chitters: r.chitters, caught: r.caught });
  });
  const ev = state.w.ev; // read fresh: on the guest phone the whole world is replaced by snapshots
  if (ev.startles > seenEv.startles) yelp();
  if (ev.flings > seenEv.flings) whoosh();
  if (ev.catches > seenEv.catches || ev.snags > seenEv.snags) gulp();
  const label = (id: string) => PRANKS.find((p) => p.id === id)?.label ?? id;
  const paid: Record<string, number> = { snack: state.t.snack_coins, wish: state.t.wish_coins, hat: state.t.hat_coins };
  if (ev.coinPops > seenEv.coinPops) { coinsSound(); toast(`${label(state.w.lastPrank)} ✓  +${paid[state.w.lastPrank] ?? 0} coins`); }
  if (ev.stacks > seenEv.stacks) { scrabble(); if (state.w.stack?.coat) toast("Two raccoons in a trench coat. Totally a human.", 2600); }
  if (ev.unstacks > seenEv.unstacks) blip(330, 80);
  if (ev.topples > seenEv.topples) { bump(); if (ev.blown === seenEv.blown) toast(state.w.items.some((it) => it.kind === "coat" && it.flying) ? "The stack toppled! The coat fell off." : "The stack toppled!", 2200); }
  if (ev.blown > seenEv.blown) { whistle(); toast("Disguise blown! Barb saw that.", 2400); }
  if (ev.hats > seenEv.hats) { yelp(); if (state.raccoons.some((r) => r.holding === "hat")) toast("Got the hat! Now drop it on the merry-go-round.", 3200); }
  if (ev.hatBack > seenEv.hatBack) { hmm(); toast("Mr. Pembrook got his hat back.", 2200); }
  if (ev.lured > seenEv.lured) hmm();
  if (ev.refused > seenEv.refused) yelp();
  if (ev.slips > seenEv.slips) { bump(); yelp(); toast(state.w.guards.some((g) => g.mode === "slip") ? "An officer slipped on the ice cream!" : "Splat! Someone slipped on the ice cream.", 2200); }
  if (ev.barbSnacks > seenEv.barbSnacks) { gulp(); toast("Officer Barb can't resist a corn dog. She's busy for a bit!", 3000); }
  if (ev.sales > seenEv.sales) { coinsSound(); toast(`Sold! +${state.t.sell_coins} coins`, 1800); }
  if (ev.buys > seenEv.buys) { coinsSound(); toast("A ticket, please ✓  Now to the coaster!", 3000); }
  if (ev.boards > seenEv.boards) { whistle(); toast("All aboard! Front row. 🎢", 3000); }
  if (ev.snags > seenEv.snags && state.w.pranks.lost >= 0 && state.raccoons.some((r) => r.holding === "coat") && !hinted.has("coat-held")) {
    hinted.add("coat-held"); toast("Lost property ✓  Stack up while holding the coat to wear it.", 3600);
  }
  if (ev.notices > seenEv.notices) { whistle(); toast(`${state.w.guards.find((g) => g.mode === "chase")?.id === 1 ? "Officer Dale" : "Officer Barb"} spotted you. Run!`, 2000); }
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
    list: () => PRANKS.map((p) => ({ id: p.id, label: p.label, done: prankDone(p.id) })),
    complete(id: string): boolean {
      // Each prank played through the real sim rules (teleports only to skip the walking).
      const t = state.t, A = active, B: Who = active === 0 ? 1 : 0;
      const put = (who: Who, x: number, z: number, y = 0) => Object.assign(state.raccoons[who], { x, y, z, vx: 0, vy: 0, vz: 0, climb: null, grounded: true, caught: false, stun: 0 });
      const go = (cmds: Command[], n = 1) => { step(state, cmds); for (let i = 1; i < n; i++) step(state); };
      const unstackFirst = () => { if (state.w.stack) go([{ type: "stack", who: state.w.stack.top as Who }], 40); };
      debugUsed = true;
      const grace0 = state.w.guards.map((g) => [...g.grace] as [number, number]);
      for (const g of state.w.guards) g.grace = [600, 600]; // keep the officers from interrupting the shortcut
      try { return run(); } finally { state.w.guards.forEach((g, i) => { g.grace = grace0[i]; }); }
      function run(this: void): boolean {
      if (id === "snack") {
        const gu = state.w.guests.find((g) => g.food);
        if (!gu) return false;
        unstackFirst();
        state.raccoons[A].holding = null;
        put(A, gu.x - Math.sin(gu.facing) * 0.6, gu.z - Math.cos(gu.facing) * 0.6);
        go([{ type: "grab", who: A }]);
      } else if (id === "wish") {
        unstackFirst();
        put(A, FOUNTAIN.x + 1.3, FOUNTAIN.z + 0.4, 0.6); put(B, FOUNTAIN.x + 1.4, FOUNTAIN.z - 0.3, 0.6);
        go([{ type: "stack", who: A }]); go([{ type: "grab", who: A }]);
        go([{ type: "stack", who: A }], 40);
      } else if (id === "hat") {
        unstackFirst();
        const o = state.w.owner;
        state.raccoons[A].holding = null;
        put(A, o.x, o.z, 2.4); Object.assign(state.raccoons[A], { grounded: false, vy: -1 });
        go([], 2);
        if (state.raccoons[A].holding !== "hat") return false;
        put(A, CAROUSEL.x + 2, CAROUSEL.z, CAROUSEL.y);
        go([{ type: "grab", who: A, drop: true }], 5);
      } else if (id === "lost") {
        unstackFirst();
        state.raccoons[A].holding = null;
        put(A, COAT_HOOK.x, COAT_HOOK.z - 0.45);
        go([{ type: "grab", who: A }]);
      } else if (id === "ticket" || id === "ride") {
        if (!prankDone("lost")) (window.__game.completeGoal as (g: string) => boolean)("lost");
        if (state.w.coins < t.ticket_price && !state.w.ticket) { if (!prankDone("snack")) (window.__game.completeGoal as (g: string) => boolean)("snack"); if (!prankDone("wish")) (window.__game.completeGoal as (g: string) => boolean)("wish"); }
        if (!state.w.stack?.coat) {
          unstackFirst();
          const coat = state.w.items.find((it) => it.kind === "coat");
          if (coat && state.raccoons[A].holding !== "coat") { state.raccoons[A].holding = null; put(A, coat.x, coat.z, coat.y > 0.5 ? 0 : coat.y); go([{ type: "grab", who: A }]); }
          put(B, state.raccoons[A].x + 0.5, state.raccoons[A].z, state.raccoons[A].y);
          go([{ type: "stack", who: B }]);
        }
        const st = state.w.stack;
        if (!st?.coat) return false;
        if (id === "ticket") { put(st.bottom as Who, TICKET_WINDOW.x, TICKET_WINDOW.z + 0.4); go([], 1); go([{ type: "grab", who: st.top as Who }]); }
        else {
          if (!state.w.ticket) { (window.__game.completeGoal as (g: string) => boolean)("ticket"); }
          const s2 = state.w.stack!;
          put(s2.bottom as Who, OPERATOR.x, OPERATOR.z + 1.4); go([], 3);
        }
      } else return false;
      return prankDone(id as PrankId);
      }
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
let quality = Number(params.get("quality") ?? 0), slowFor = 0, hostSteps = 0;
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
    const mine = remap(input.poll(active));
    if (session.role === "guest") session.sendCommands(mine, now);
    step(state, [...queue.splice(0), ...mine, ...(session.role === "host" ? session.takeRemote() : [])]);
    if (session.role === "host" && ++hostSteps % snapEvery === 0) session.sendSnapshot(state); // counted in steps, so the "done" phase (tick frozen) still goes out
    acc -= TICK_MS;
  }
  sounds();
  renderer.render(state, active);
  if (state.phase !== "title") hud();
  window.__game.ready = true;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

document.addEventListener("visibilitychange", () => { last = performance.now(); acc = 0; });
if ("serviceWorker" in navigator && !testMode && location.hostname !== "localhost") {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}
