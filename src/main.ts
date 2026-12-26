// Wires sim, render, input and debug together and runs a fixed-timestep loop.
import { type Command, createState, step, type Who } from "./sim/state";
import { createRenderer } from "./render/three-renderer";
import { createInput } from "./input/input";
import { createCameraControl } from "./render/camera-control";
import { createStyle, STYLE_IDS, type StyleId } from "./render/styles";
import { clockText, parseTime, TIME_HOURS, timeNameOf, type TimeName } from "./render/timeofday";
import { hourOf } from "./sim/state";
import { EVENTS, nextEvent } from "./sim/schedule";
import { installDebug } from "./debug";
import { createSession, DEFAULT_RELAY, type NetStatus } from "./net/session";
import { joinUrl } from "./net/client";
import qrcode from "qrcode-generator";
import { binCrash, binUp, broomSound, balloonsAway, clank, crunch, fizz, popBalloon, screech, kaboom, popOne, glug, soapSqueak, popOutSound, powerUp, mopSound, splurt, blip, bump, caughtSound, chitterSound, coinsSound, fanfare, growl, gulp, hmm, honk, shriek, splash, fireworksSound, thwack, isMuted, scrabble, toggleMute, unlockAudio, whistle, whoosh, yelp } from "./assets/audio";
import { CAROUSEL, COAT_HOOK, FOUNTAIN, OPERATOR, PRANK_IDS, TICKET_WINDOW, type PrankId, type Thing, WAYPOINTS, disguised, isFood, route } from "./sim/world";
import { setupFeedback } from "./feedback";
import { PIC_OF, STORY, STORY_LINE, TRICKS, cardOf, nextGoal } from "./ui/cards";
import { FIXED, type Spot, around, lookables, pick } from "./ui/look";
import { createSlot } from "./ui/slot";
import { createScrapbook } from "./ui/scrapbook";
import { createScrapbookStore } from "./ui/scrapbook-store";
import { createFirsts } from "./ui/firsts";
import { BACKLOT, BIN_SPOTS, CONDIMENTS, DUCKS, FERRIS, MOLES, POPCART, SEESAW, STRIKER, TOSS } from "./sim/level";
import { OWL, OWL_MOVER, owlCar } from "./sim/nightowl";
import { ZOO } from "./sim/zoo";
import { FEST, festAim } from "./sim/festival";
import { mischiefLabel } from "./sim/mischief";
import { watchProps } from "./render/props-view";
import { PROP_SOUNDS, bonkSound, fartSound, knockSound, squirtSound, tumble, useSound } from "./assets/mischief-audio";
import { skipTo } from "./sim/schedule";
import { GUS, MO, binsUp, DIAL, INES, KNOT, LID, messAmount, tangled, messOf, messReach } from "./sim/messes";
import { BINS, BREAKER, RIDE_BOXES, STOCK, BUTTON, CAMERAS, CASH, CRANK, DESK, JACKPOT, LEVERS, MANHOLES, MOLE_HOLES, RING_PEG, TILL, carAngle, duckSpots, grabLabel } from "./sim/attractions";

declare const __BUILD__: string;

const params = new URLSearchParams(location.search);
const seed = Number(params.get("seed") ?? Math.floor(Math.random() * 1e9)); // randomness outside sim is fine
const testMode = params.has("test");

const state = createState(seed, params.has("size") ? { crowd_size: Number(params.get("size")) } : {}); // ?size: crowd test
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
/** Stacked, each raccoon has one job (Jonah: the two-raccoon teamwork is the heart of it): the bottom one is the legs
 *  (it moves the stack), the top one is the hands and mouth (grab, throw, chitter, hop off). Solo, you swap between them. */
const hands = (): Who => active;
const input = createInput(container, cam, () => !!state.raccoons[hands()].holding);
function remap(cmds: Command[]): Command[] { return cmds; } // (solo used to drive both halves of a stack at once)
const queue: Command[] = []; // from the tests, and Start
const mineNext: Command[] = []; // from the cards: sent like anything else this raccoon does
const queueMine = (c: Command) => mineNext.push(c);
let autopilot: ((s: typeof state) => Command[]) | null = null; // tests and recorded walkthroughs drive the raccoon through window.__game.drive

const $ = (id: string) => document.getElementById(id)!;
$("build").textContent = `build ${__BUILD__}`;
const muteBtn = $("mute");
muteBtn.textContent = isMuted() ? "🔇" : "🔊";
muteBtn.onclick = () => { muteBtn.textContent = toggleMute() ? "🔇" : "🔊"; };
$("zoom").addEventListener("pointerdown", (e) => { e.stopPropagation(); e.preventDefault(); const n = cam.cycleZoom(); toast(`Zoom: ${n}`, 1200); });

// ---- Online play ----
const netLabel: Record<NetStatus, string> = {
  offline: "", connecting: "Connecting…", unreachable: "Couldn't reach the game server. Try again in a minute.",
  disconnected: "Lost the connection", waiting: "Waiting for your friend…", connected: "🦝🦝 Friend connected",
  full: "That room already has two raccoons", versions: "Your phones have different versions of the game. Close it and open it again on both.",
  "host-left": "Your friend's game closed", "friend-left": "Your friend left",
};
const session = createSession({
  relay: params.get("relay") ?? DEFAULT_RELAY,
  onStatus(st) {
    $("net").textContent = netLabel[st];
    $("net").classList.toggle("hidden", !netLabel[st] || state.phase !== "playing");
    if (session.role === "host") $("host-status").textContent = st === "connected" ? "Your friend is here! Tap Start." : netLabel[st];
    if (session.role === "guest") $("guest-status").textContent = st === "connected" ? "Joined! Waiting for your friend to start…" : netLabel[st];
    if ((st === "friend-left" || st === "disconnected") && session.role === "host") $("btn-swap").classList.remove("hidden");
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

const prankDone = (id: PrankId) => state.w.pranks[id] >= 0;
// ---- Looking: what you carry, cards, labels, the scrapbook (src/ui/) ----
const SIDE = PRANK_IDS.filter((id) => !STORY.includes(id));
const book = createScrapbookStore();
/** The picture for a card: things and people from their models, places photographed where they stand (the first of them). */
const picture = (kind: string, got: (url: string) => void) => {
  const q = lookables(state, active).find((s) => s.kind === kind) ?? FIXED.find((s) => s.kind === (PIC_OF[kind] ?? kind)), how = cardOf(kind).pic;
  renderer.picture(kind, q ? { x: q.x, z: q.z, y: how?.y ?? q.y, r: how?.r ?? Math.max(1.6, q.r * 2.4), yaw: how?.yaw, pitch: how?.pitch } : null, got);
};
const scrapbook = createScrapbook({ picture, book, state: () => state });
const discovered = (kind: string) => { if (book.see(kind)) scrapbook.added(); };
const slot = createSlot({ picture, project: renderer.project, book, seen: discovered, putDown: (kind) => queueMine({ type: "putdown", who: hands(), kind }) });
$("notepad").addEventListener("pointerdown", (e) => { e.stopPropagation(); e.preventDefault(); const g = nextGoal(state); if (!g) return; if (slot.open === `story:${g}`) slot.closeCard(); else { scrapbook.toggle(false); slot.openCard(`story:${g}`); } });
$("btn-book").addEventListener("pointerdown", () => slot.closeCard());
const worldTap = (x: number, y: number) => { const q = state.phase === "playing" && state.w.finale < 0 ? pick(lookables(state, active), renderer.project, x, y) : null; slot.look(q); return !!q; };
input.onTap(worldTap);
input.onLook((k) => {
  if (state.phase !== "playing") return;
  if (k === "escape") { if (scrapbook.open) scrapbook.toggle(false); else if (slot.open) slot.closeCard(); else slot.look(null); return; }
  if (k === "n") { slot.closeCard(); scrapbook.toggle(); return; }
  if (k === "i") { const me = state.raccoons[active], what = slot.labelled || me.holding || me.pockets[0] || ""; if (slot.open) slot.closeCard(); else if (what) slot.openCard(what); return; }
  const near = around(lookables(state, active).filter((q) => renderer.project(q.x, q.y, q.z)), state.raccoons[active]), i = near.findIndex((q) => q.kind === slot.labelled); // L: the nearest thing, then the next
  slot.look(near.length ? near[(i + 1) % near.length] : null);
});
/** Where a labelled thing is now: the nearest of its kind to where it was. */
const follow = (q: Spot): Spot => { let best = q, bd = 1.5; for (const p of lookables(state, active)) if (p.kind === q.kind) { const d = Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z); if (d < bd) { bd = d; best = p; } } return best; };
/** Working something with Grab counts as discovering it: what the button offers to do, and the nearest fixed thing it could mean. */
function used(label: string) {
  if (["Grab", "Drop", "Throw", "Sell", "Buy", "Pocket it"].includes(label)) return;
  const me = state.raccoons[active], d = (q: Spot) => Math.hypot(q.x - me.x, q.z - me.z) + Math.abs(q.y - me.y - 0.6) * 0.3 - q.r, q = lookables(state, active).filter((s) => cardOf(s.kind).grab && !["guest", "bush"].includes(s.kind) && !isFood(s.kind as Thing) && d(s) < 1.6).sort((a, b) => d(a) - d(b))[0];
  if (q) discovered(q.kind);
}
/** So does messing with it: the nearest thing here that Mischief does something to. */
function messedWith() {
  const me = state.raccoons[active], d = (q: Spot) => Math.hypot(q.x - me.x, q.z - me.z) - q.r, q = lookables(state, active).filter((s) => cardOf(s.kind).mischief && Math.abs(s.y - me.y) < 2.6 && d(s) < 1.6).sort((a, b) => d(a) - d(b))[0];
  if (q) discovered(q.kind);
}
const firsts = createFirsts();
let goalShown = "", clockShown = "", coinsShown = -1, grabShown = "", stackShown = "";
const timeIcon: Record<TimeName, string> = { night: "🌙", morning: "🌅", day: "☀️", afternoon: "🌤️", evening: "🌇" };
function hud() {
  const hr = frozenHour ?? hourOf(state);
  // The next scheduled event rides along in the clock chip (once the park has any).
  const ne = EVENTS.length && state.phase === "playing" ? nextEvent(state) : null;
  const c = `${timeIcon[timeNameOf(hr)]} ${clockText(hr)}` + (ne ? (ne.phase === "on" ? ` · ${ne.e.name} now!` : ` · ${ne.e.name} ${clockText(ne.at)}`) : "");
  if (c !== clockShown) { $("clock").textContent = c; clockShown = c; }
  // The story, in one line. Tapping it says more.
  const next = nextGoal(state), goal = `📋 ${next ? STORY_LINE[next] : "All done!"}`;
  if (goal !== goalShown) { if (goalShown) { $("notepad").classList.remove("pop"); void $("notepad").offsetWidth; $("notepad").classList.add("pop"); } $("note-text").textContent = goal; goalShown = goal; }
  if (state.w.coins !== coinsShown) {
    $("coins").textContent = `🪙 ${state.w.coins}`;
    if (coinsShown >= 0) { $("coins").classList.add("pop"); setTimeout(() => $("coins").classList.remove("pop"), 180); }
    coinsShown = state.w.coins;
  }
  // The Grab button says what it will do (for the top raccoon when you drive a stack).
  const me = state.raccoons[hands()];
  const st = state.w.stack;
  const atWindow = Math.hypot(me.x - TICKET_WINDOW.x, me.z - TICKET_WINDOW.z) <= state.t.window_reach;
  const inCoatTop = disguised(state.w, me.id) && st?.top === me.id;
  const buyer = inCoatTop && me.holding && me.holding !== "hat" && me.holding !== "coat" && state.w.guests.some((gu) => !gu.food && Math.hypot(gu.x - me.x, gu.z - me.z) <= 1.4);
  const extra = grabLabel(state.w, me, state.t);
  const g = atWindow && inCoatTop && !state.w.ticket ? "Buy" : buyer ? "Sell" : extra ?? (me.holding === "ring" || (me.holding && me.holding !== "coat" && festAim(me, me.facing, state.t)) ? "Throw" : me.holding ? "Drop" : "Grab");
  if (g !== grabShown) { $("btn-grab").textContent = g; grabShown = g; }
  // So does the Mischief button, with a little hop whenever it changes.
  const mw = mischiefLabel(state.w, me, state.t) ?? "Chitter";
  if (mw !== mischiefShown) { const el = $("btn-chitter"); el.textContent = mw; el.classList.toggle("on", mw !== "Chitter"); if (mischiefShown) { el.classList.remove("hop"); void el.offsetWidth; el.classList.add("hop"); } mischiefShown = mw; }
  // Dim Grab when there is nothing within reach to grab.
  const top = st?.top === me.id;
  const canGrab = !!me.holding || !!extra || atWindow || (top && Math.hypot(me.x - FOUNTAIN.x, me.z - FOUNTAIN.z) <= FOUNTAIN.reach && !prankDone("wish"))
    || state.w.items.some((it) => Math.hypot(it.x - me.x, it.z - me.z) < state.t.grab_reach + 0.3 && it.y - me.y < (top ? 2.2 : 1.2) && it.y - me.y > -1)
    || state.w.guests.some((gu) => gu.food && Math.hypot(gu.x - me.x, gu.z - me.z) < state.t.grab_reach + 0.4);
  const legs = st?.bottom === active; // the bottom of a stack only walks
  $("btn-grab").classList.toggle("dim", !canGrab || legs);
  $("btn-chitter").classList.toggle("dim", legs);
  $("btn-jump").classList.toggle("dim", legs);
  // The Stack button shows when your partner is close enough to climb on, or to hop off.
  const mine = state.raccoons[active], other = state.raccoons[active === 0 ? 1 : 0];
  const ready = (q: typeof mine) => !q.caught && q.stun <= 0 && !q.climb && q.grounded; // same test as the sim's tryStack
  const canStack = !st && ready(mine) && ready(other) && Math.hypot(mine.x - other.x, mine.z - other.z) <= state.t.stack_range && Math.abs(mine.y - other.y) <= 0.35;
  const label = st ? (st.bottom === active ? "Unstack" : "Hop off") : canStack ? "Stack" : "";
  if (label !== stackShown) { $("btn-stack").textContent = label; $("btn-stack").classList.toggle("hidden", !label); stackShown = label; }
  slot.update(state, active, follow);
  document.body.classList.toggle("reading", !!slot.open || scrapbook.open);
  firsts.update(state, active);
  document.body.classList.toggle("riding", state.w.finale >= 0);
  if (state.phase === "done") showResults();
}

let mischiefShown = "";
let resultsShown = false, debugUsed = false; // shortcut runs (tests, completeGoal) don't set a best time
function showResults() {
  if (resultsShown) return;
  resultsShown = true;
  const secs = Math.round(state.w.finale / state.t.ticksPerSecond);
  const fmt = (n: number) => `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}`;
  let best = Number(localStorage.getItem("rcr-best") ?? 0);
  const record = !debugUsed && !testMode && (!best || secs < best);
  if (record) { best = secs; try { localStorage.setItem("rcr-best", String(secs)); } catch { /* private mode */ } }
  const done = STORY.filter(prankDone).length;
  const ev = state.w.ev, sideDone = SIDE.filter(prankDone).length;
  // Awards: the funniest things that happened this round (up to three).
  const awards: [boolean, string][] = [
    [ev.caught === 0, "👻 <b>Ghost</b>: never bagged once"],
    [ev.ratPanics > 0, "🐀 <b>Pied Piper</b>: closed the food court with rats"],
    [(ev.bearOut ?? 0) > 0, "🐻 <b>Bear necessities</b>: let Bruno loose in the park"],
    [(ev.herds ?? 0) > 0, "🐧 <b>Pied Penguin</b>: led a penguin parade"],
    [(ev.dunks ?? 0) > 1, "💦 <b>Splash zone</b>: dunked Dale more than once"],
    [state.w.pranks.fireworks >= 0, "🎆 <b>Early show</b>: set the fireworks off yourself"],
    [ev.snatches >= 2, `🦉 <b>Night Owl</b>: snatched ${ev.snatches} snacks from riders`],
    [ev.breakers > 0, "⚡ <b>Lights Out</b>: blacked out the whole park"],
    [ev.slips >= 3, `🍦 <b>Slippery Customers</b>: ${ev.slips} people slipped and fell`],
    [ev.zaps >= 3, `🔌 <b>Live Wire</b>: zapped ${ev.zaps} times`],
    [ev.doorOpens > 0, "🎩 <b>The Gentleman</b>: waved through the staff door as Mr. Pembrook"],
    [ev.sales >= 2, `🌭 <b>Businessman</b>: sold ${ev.sales} stolen snacks`],
    [ev.caught >= 5, `🚐 <b>Frequent Flyer</b>: rode the animal-control van ${ev.caught} times`],
    [sideDone >= 8, `🏆 <b>Overachiever</b>: ${sideDone} tricks off the story`],
  ];
  const won = awards.filter(([ok]) => ok).slice(0, 3).map(([, t]) => t);
  $("res-text").innerHTML = `Two raccoons in a trench coat rode The Raccoonator, and Officer Barb is still scratching her head.<br>`
    + `Time: <b>${fmt(secs)}</b>${record ? " (best yet!)" : ` · Best: ${fmt(best)}`}<br>Tricks pulled off: ${done + sideDone} · Coins left: ${state.w.coins}<br>`
    + `Bagged: ${ev.caught} · Officers tripped: ${state.w.guards.length ? ev.slips : 0} · Guests startled: ${ev.startles}`
    + (won.length ? `<br><br>${won.join("<br>")}` : "");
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
let binsSeen = 3, nextStroke = 0, nextPop = 0, nextCrunch = 0, bunchSeen = -1;
let noteSeen = 0;
const celebrated = new Set<string>(Object.entries(state.w.pranks).filter(([, v]) => v >= 0).map(([k]) => k));
let celTimer = 0;
const propNews = watchProps(), misSeen = [-1e9, -1e9];
/** Each kind of thing has a sound of its own, quieter from further off. */
function mischiefSounds() {
  const me = state.raccoons[active], near = (p: { x: number; z: number }) => Math.max(0, 1 - Math.hypot(p.x - me.x, p.z - me.z) / 22);
  let n = 0;
  for (const { p, what } of propNews(state)) { const k = near(p); if (k <= 0 || ++n > 5) continue; if (p.kind === "fart") fartSound(k); else if (what === "start") PROP_SOUNDS[p.kind]?.(k); else if (what === "knock") knockSound(k); else tumble(p.kind, k); }
  state.raccoons.forEach((r, i) => { if (r.misT > misSeen[i] && state.tick - r.misT < 30) { if (r.misK === "squirt") squirtSound(near(r)); else useSound(r.misK, near(r)); } misSeen[i] = r.misT; });
  if (state.w.ev.hits > seenEv.hits) bonkSound(1);
}
function sounds() {
  mischiefSounds();
  state.raccoons.forEach((r, i) => {
    const p = seen[i];
    if (r.jumps > p.jumps) blip(520, 70);
    if (r.climbs > p.climbs) scrabble();
    if (r.chitters > p.chitters) chitterSound(i === 0 ? 1 : 0.85);
    if (r.caught && !p.caught) toast(i === active || !session.friendHere ? "Bagged! Here comes the animal-control van." : "Your partner's been bagged!", 3200);
    Object.assign(p, { jumps: r.jumps, climbs: r.climbs, chitters: r.chitters, caught: r.caught });
  });
  const ev = state.w.ev; // read fresh: on the guest phone the whole world is replaced by snapshots
  if (ev.startles > seenEv.startles) yelp();
  if (ev.flings > seenEv.flings) whoosh();
  if (ev.catches > seenEv.catches || ev.snags > seenEv.snags) gulp();
  const T = state.t;
  const paid: Record<string, number> = { snack: T.snack_coins, wish: T.wish_coins, hat: T.hat_coins, duck: T.duck_coins, rings: T.rings_coins, striker: T.striker_coins, moles: T.moles_coins,
    brake: T.brake_coins, jackpot: T.jackpot_coins, cameras: T.cameras_coins, door: T.cash_coins, seesaw: T.seesaw_coins, bucket: T.jar_coins, blackout: T.blackout_coins, stuck: T.stuck_coins, hangry: T.hangry_coins, sewer: T.sewer_coins, snatch: T.snatch_coins, skydrop: T.skydrop_coins, joyride: T.joyride_coins, monkeys: T.monkey_coins, penguins: T.penguin_coins, bear: T.bear_coins, tagged: T.tagged_coins, pinata: T.pinata_coins, dunk: T.dunk_coins, cotton: T.cotton_coins, fireworks: T.fireworks_coins, foam: T.foam_job_coins, popcorn: T.popcorn_job_coins, busy: T.busy_job_coins };
  // A finished prank or side job: a stamp across the screen, a fanfare (and confetti from the renderer).
  const fresh = (Object.keys(state.w.pranks) as PrankId[]).filter((id) => state.w.pranks[id] >= 0 && !celebrated.has(id));
  if (fresh.length) {
    for (const id of fresh) { celebrated.add(id); if (state.phase === "playing" && book.pull(id, paid[id] ?? 0)) scrapbook.added(); }
    if (state.phase === "playing" && state.w.finale < 0) {
      const id = fresh[fresh.length - 1], c = paid[id] ?? 0;
      $("cel-title").textContent = `${TRICKS[id].toUpperCase()}!`;
      $("cel-sub").textContent = c ? `+${c} coins` : "One for the scrapbook";
      $("celebrate").classList.add("show"); clearTimeout(celTimer); celTimer = window.setTimeout(() => $("celebrate").classList.remove("show"), 2100);
      fanfare();
    }
  }
  if (ev.coinPops > seenEv.coinPops && !fresh.length) coinsSound();
  else if (state.w.note.until > state.tick && state.w.note.until !== noteSeen) toast(state.w.note.text, 3000);
  noteSeen = state.w.note.until;
  if (ev.change > seenEv.change) coinsSound();
  if (ev.bells > seenEv.bells) { blip(1320, 120); blip(1760, 200); }
  if (ev.launches > seenEv.launches || ev.throws > seenEv.throws || ev.jackpots > seenEv.jackpots) whoosh();
  if (ev.bonks > seenEv.bonks) { bump(); yelp(); }
  if (ev.whacks > seenEv.whacks || ev.squeaks > seenEv.squeaks) blip(880, 60);
  if (ev.levers > seenEv.levers || ev.monitors > seenEv.monitors) bump();
  if (ev.manholes > seenEv.manholes) blip(220, 120);
  if (ev.alarms > seenEv.alarms) whistle();
  if (ev.doorOpens > seenEv.doorOpens) { hmm(); toast("\"Evening, Mr. Pembrook! Go right in.\"", 2600); }
  if ((ev.tips ?? 0) > (seenEv.tips ?? 0)) binCrash();
  if ((ev.squirts ?? 0) > (seenEv.squirts ?? 0)) splurt();
  if ((ev.plugs ?? 0) > (seenEv.plugs ?? 0)) glug();
  if ((ev.soaps ?? 0) > (seenEv.soaps ?? 0)) soapSqueak();
  if ((ev.foams ?? 0) > (seenEv.foams ?? 0)) fizz();
  if ((ev.unplugs ?? 0) > (seenEv.unplugs ?? 0)) popOutSound();
  if ((ev.repowered ?? 0) > (seenEv.repowered ?? 0)) powerUp();
  if ((ev.toolsTaken ?? 0) > (seenEv.toolsTaken ?? 0)) { yelp(); if (state.raccoons.some((r) => r.holding === "toolbox")) toast("Got the mechanic's toolbox!", 2800); }
  if ((ev.balloons ?? 0) > (seenEv.balloons ?? 0)) balloonsAway();
  if ((ev.snagged ?? 0) > (seenEv.snagged ?? 0)) screech();
  { // balloons popping under the pole
    const b = messOf(state.w, "balloons"), n = b && tangled(state.w, state.t) ? Math.ceil(messAmount(b, state.t) * state.t.balloon_count - 1e-9) : -1, me = state.raccoons[active];
    if (n >= 0 && n < bunchSeen) popBalloon(Math.max(0.1, 1 - Math.hypot(me.x - OWL.along(60).x, me.z - OWL.along(60).z) / 25)); bunchSeen = n;
  }
  if ((ev.avalanches ?? 0) > (seenEv.avalanches ?? 0)) kaboom();
  { // The popcorn cart rumbling away, and boots crunching through what comes out of it.
    const me = state.raccoons[active], now = performance.now(), P = state.w.popper, m = messOf(state.w, "popcorn"), d = (p: { x: number; z: number }) => Math.hypot(p.x - me.x, p.z - me.z);
    if (P.heat >= 0 && d(POPCART) < 14 && now > nextPop && state.phase === "playing") { popOne(); nextPop = now + (P.lid >= 0 ? 260 - Math.min(190, P.t) : 420); }
    const g = m && state.w.guards.find((q) => ["patrol", "investigate", "chase", "return"].includes(q.mode) && Math.hypot(q.x - m.x, q.z - m.z) < messReach(m, state.t) && d(q) < 12);
    if (g && now > nextCrunch && state.phase === "playing") { crunch(1 - d(g) / 13); nextCrunch = now + 330; }
  }
  { // Whichever janitor is working nearest, if you're close enough to hear them, and each bin being stood back up.
    const up = binsUp(state.w, state.t), me = state.raccoons[active], now = performance.now(), d = (c: { x: number; z: number }) => Math.hypot(c.x - me.x, c.z - me.z);
    if (up > binsSeen) binUp();
    binsSeen = up;
    const c = state.w.crew.filter((q) => q.mode === "work").sort((a, b) => d(a) - d(b))[0];
    if (c && d(c) < 14 && now > nextStroke && state.phase === "playing") { (c.id === MO ? mopSound : c.id === GUS || c.id === INES ? clank : broomSound)(1 - d(c) / 15); nextStroke = now + 600; } // (as fast as the strokes in people-view)
  }
  if (ev.splashes > seenEv.splashes) { yelp(); toast("Splash! Raccoons don't swim in this park.", 2200); }
  if (ev.bursts > seenEv.bursts) bump();
  if (ev.breakers > seenEv.breakers) { bump(); whoosh(); }
  if (ev.zaps > seenEv.zaps) { yelp(); bump(); }
  if ((ev.snatches ?? 0) > (seenEv.snatches ?? 0)) { gulp(); yelp(); }
  if ((ev.skydrops ?? 0) > (seenEv.skydrops ?? 0)) whoosh();
  if ((ev.peels ?? 0) > (seenEv.peels ?? 0)) { shriek(); whoosh(); }
  if ((ev.bearOut ?? 0) > (seenEv.bearOut ?? 0)) growl();
  if ((ev.dunks ?? 0) > (seenEv.dunks ?? 0)) splash();
  if ((ev.fireworks ?? 0) > (seenEv.fireworks ?? 0)) fireworksSound();
  if ((ev.cotton ?? 0) > (seenEv.cotton ?? 0)) { thwack(2.5); thwack(3); }
  if ((ev.whacks ?? 0) > (seenEv.whacks ?? 0)) thwack(state.w.fest?.pinata === -1 ? 0.7 : 1);
  if ((ev.bearSnacks ?? 0) > (seenEv.bearSnacks ?? 0)) { gulp(); growl(); }
  { // Penguins honk now and then while they're out and about.
    const out = state.w.zoo?.penguins.filter((p) => p.mode !== "home").length ?? 0;
    if (out && state.tick % 47 === 0) honk(0.9 + (state.tick % 3) * 0.1);
  }
  if (ev.unlocks > seenEv.unlocks) { blip(660, 80); blip(990, 140); }
  if (ev.ratPanics > seenEv.ratPanics) { yelp(); whistle(); }
  if (ev.stacks > seenEv.stacks) {
    scrabble();
    toast(state.w.stack?.coat ? "Two raccoons in a trench coat. Totally a human." : "Stacked!", 2400);
  }
  if (ev.unstacks > seenEv.unstacks) blip(330, 80);
  if (ev.topples > seenEv.topples) { bump(); if (ev.blown === seenEv.blown) toast(state.w.items.some((it) => it.kind === "coat" && it.flying) ? "The stack toppled! The coat fell off." : "The stack toppled!", 2200); }
  if (ev.blown > seenEv.blown) { whistle(); toast("Disguise blown! Barb saw that.", 2400); }
  if (ev.hats > seenEv.hats) { yelp(); if (state.raccoons.some((r) => r.holding === "hat")) toast("Got the hat!", 3200); }
  if (ev.hatBack > seenEv.hatBack) { hmm(); toast("Mr. Pembrook got his hat back.", 2200); }
  if (ev.lured > seenEv.lured) hmm();
  if (ev.refused > seenEv.refused) yelp();
  if (ev.slips > seenEv.slips) { // (only worth a word if it's near, and nothing else is being said)
    const me = state.raccoons[active], near = (p: { x: number; z: number }) => Math.hypot(p.x - me.x, p.z - me.z) < 18, quiet = $("toast").classList.contains("hidden") && state.w.note.until <= state.tick;
    const officer = state.w.guards.some((g) => g.mode === "slip" && near(g)), someone = officer || state.w.guests.some((g) => g.startled > 0 && near(g)) || state.w.crew.some((c) => c.mode === "slip" && near(c)) || (state.w.owner.mode === "shocked" && near(state.w.owner));
    if (someone) { bump(); yelp(); if (quiet) toast(officer ? "Splat! An officer goes down." : "Splat! Someone slipped.", 2200); }
  }
  if (ev.barbSnacks > seenEv.barbSnacks) { gulp(); toast("Officer Barb can't resist a corn dog. She's busy for a bit!", 3000); }
  if (ev.sales > seenEv.sales) { coinsSound(); toast(`Sold! +${state.t.sell_coins} coins`, 1800); }
  if (ev.buys > seenEv.buys) { coinsSound(); toast("One coaster ticket ✓", 3000); }
  if (ev.boards > seenEv.boards) { whistle(); toast("All aboard! Front row. 🎢", 3000); }
  if (ev.notices > seenEv.notices) { whistle(); toast(`${state.w.guards.find((g) => g.mode === "chase")?.id === 1 ? "Officer Dale" : "Officer Barb"} spotted you. Run!`, 2000); }
  if (ev.heard > seenEv.heard) hmm();
  if (ev.caught > seenEv.caught) caughtSound();
  if (ev.released > seenEv.released) bump();
  Object.assign(seenEv, ev);
}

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
  drive: (fn: ((s: typeof state) => Command[]) | null) => { autopilot = fn; },
  renderInfo: () => ({ ...renderer.info(), top: renderer.breakdown() }),
  where: (kind) => { const me = state.raccoons[active], d = (q: Spot) => Math.hypot(q.x - me.x, q.z - me.z); for (const q of lookables(state, active).filter((s) => s.kind === kind).sort((a, b) => d(a) - d(b))) { const p = renderer.project(q.x, q.y, q.z); if (p) return { x: p.x, y: p.y }; } return null; },
  saying: renderer.saying,
  net: () => ({ role: session.role, room: session.room, status: session.status }),
  setHour: (h: number | null) => { frozenHour = h; },
  goals: {
    list: () => [...SIDE, ...STORY].map((id) => ({ id, label: TRICKS[id], done: prankDone(id) })),
    complete(id: string): boolean {
      // Each prank played through the real sim rules (teleports only to skip the walking).
      const t = state.t, A = active, B: Who = active === 0 ? 1 : 0;
      const put = (who: Who, x: number, z: number, y = 0) => Object.assign(state.raccoons[who], { x, y, z, vx: 0, vy: 0, vz: 0, climb: null, grounded: true, caught: false, stun: 0, ride: null, sewer: null, launched: false });
      // (keep the officers from interrupting the shortcut, all the way through; getting caught is the point of "tagged")
      const calm = () => { if (id !== "tagged") for (const g of state.w.guards) g.grace = [600, 600]; };
      const go = (cmds: Command[], n = 1) => { for (let i = 0; i < n; i++) { calm(); step(state, i ? [] : cmds); } };
      const unstackFirst = () => { if (state.w.stack) go([{ type: "stack", who: state.w.stack.top as Who }], 40); };
      debugUsed = true;
      const grace0 = state.w.guards.map((g) => [...g.grace] as [number, number]);
      for (const g of state.w.guards) g.grace = [600, 600];
      try { return run(); } finally { state.w.guards.forEach((g, i) => { g.grace = grace0[i]; }); }
      function run(this: void): boolean {
      if (id === "snack") {
        const calm = (g: (typeof state.w.guests)[number]) => g.startled === 0 && Math.hypot(g.x - TILL.x, g.z - TILL.z) > 3 && !MANHOLES.some((m) => Math.hypot(g.x - m.x, g.z - m.z) < 2) && !state.w.items.some((it) => Math.hypot(g.x - it.x, g.z - it.z) < 2);
        unstackFirst();
        // (After a rat panic, or with the crowd somewhere else, there may be nobody about just now: wait on the entry plaza for somebody.)
        for (let k = 0; k < 40 && !prankDone("snack"); k++) {
          const gu = state.w.guests.find((g) => g.food && calm(g)) ?? state.w.guests.find(calm) ?? state.w.guests.find((g) => g.startled === 0);
          state.raccoons[A].holding = null;
          if (!gu) { put(A, 0, 20); go([], t.ticksPerSecond); continue; }
          if (!gu.food) { gu.food = "corndog"; gu.bites = 1e4; } // (nobody's eating: someone buys a corn dog)
          put(A, gu.x - Math.sin(gu.facing) * 0.6, gu.z - Math.cos(gu.facing) * 0.6);
          go([{ type: "grab", who: A }]); if (!prankDone("snack")) go([], 30);
        }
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
      } else if ((SIDE as string[]).includes(id)) {
        unstackFirst();
        for (const r of state.raccoons) { r.holding = null; r.ride = null; r.sewer = null; }
        const tps = t.ticksPerSecond, a = state.w.att;
        const fallOnto = (who: Who, x: number, z: number, y: number) => { put(who, x, z, y); Object.assign(state.raccoons[who], { grounded: false, vy: -1 }); for (let i = 0; i < 90 && !state.raccoons[who].grounded; i++) go([]); };
        if (id === "blackout") {
          put(A, BREAKER.x + BREAKER.nx * 0.5, BREAKER.z + BREAKER.nz * 0.5); put(B, BREAKER.x + BREAKER.nx * 0.9, BREAKER.z + BREAKER.nz * 0.9);
          go([{ type: "stack", who: A }]); go([{ type: "grab", who: A }]); go([{ type: "stack", who: A }], 40);
          if (!state.w.att.lights) { put(A, BREAKER.x + BREAKER.nx * 0.5, BREAKER.z + BREAKER.nz * 0.5); put(B, BREAKER.x + BREAKER.nx * 0.9, BREAKER.z + BREAKER.nz * 0.9); go([{ type: "stack", who: A }]); go([{ type: "grab", who: A }]); go([{ type: "stack", who: A }], 40); } // power back on afterwards
        } else if (id === "hangry") {
          skipTo(state, 12);
          for (let i = 0; i < 40 && state.w.att.stock !== 0; i++) { put(A, STOCK.x, STOCK.z); state.raccoons[A].holding = null; go([{ type: "grab", who: A }]); }
          state.raccoons[A].holding = null; put(A, 30, 25);
          for (let i = 0; i < (t.hangry_time + 5) * tps && state.w.pranks.hangry < 0; i++) go([]);
        } else if (id === "stuck") {
          if (state.w.att.ridePower.ferris) { put(A, RIDE_BOXES.ferris.x, RIDE_BOXES.ferris.z); go([{ type: "grab", who: A }]); }
          put(A, RIDE_BOXES.ferris.x, RIDE_BOXES.ferris.z); go([{ type: "grab", who: A }]); put(A, 30, 25); // power back on afterwards
        } else if (id === "sewer") {
          const dale = state.w.guards[1];
          if (!state.w.att.keysDropped) { state.w.items.push({ id: state.w.nextId++, kind: "icecream", x: dale.x, y: 0, z: dale.z, vx: 0, vy: 0, vz: 0, flying: false, age: 30 }); go([], 100); }
          const keys = state.w.items.find((it) => it.kind === "keys");
          if (keys) { put(A, keys.x, keys.z, keys.y); go([{ type: "grab", who: A }]); }
          if (!state.raccoons[A].pockets.includes("keys")) return false;
          const mh = MANHOLES[2]; put(A, mh.x, mh.z + 0.3); go([{ type: "grab", who: A }]);
        } else if (id === "rats") {
          if (!state.w.att.sewerOpen) (window.__game.completeGoal as (g: string) => boolean)("sewer");
          for (let k = 0; k < 3; k++) state.w.items.push({ id: state.w.nextId++, kind: "corndog", x: BINS.x + (k - 1) * 0.4, y: 0, z: BINS.z, vx: 0, vy: 0, vz: 0, flying: false, age: 30 });
          go([], 3);
          put(A, TILL.x, TILL.z + 0.3); go([{ type: "grab", who: A }]);
          for (const r of state.raccoons) r.holding = null;
        } else if (id === "snatch" || id === "skydrop") {
          const railNear = (x: number, z: number) => { let best = OWL.along(0), bd = 1e9; for (let k = 0; k < OWL.len; k += 0.25) { const p = OWL.along(k); const d = Math.hypot(p.x - x, p.z - z); if (d < bd) { bd = d; best = p; } } return best; };
          const p = railNear(BINS.x, BINS.z);
          put(A, p.x, p.z, OWL.railY);
          if (id === "snatch") for (let i = 0; i < 40 * tps && !prankDone("snatch"); i++) go(grabLabel(state.w, state.raccoons[A], t) === "Snatch snack" ? [{ type: "grab", who: A }] : []);
          else {
            state.raccoons[A].holding = "corndog"; state.raccoons[A].facing = Math.atan2(BINS.x - p.x, BINS.z - p.z);
            go([{ type: "grab", who: A }], Math.round(2 * tps));
          }
        } else if (id === "joyride") {
          for (let i = 0; i < 40 * tps && state.w.movers[OWL_MOVER].wait <= 0; i++) go([]);
          const c = owlCar(state.w.movers, 0);
          put(A, c.x, c.z, c.y);
          for (let i = 0; i < 40 * tps && !prankDone("joyride"); i++) go([]);
          go([{ type: "jump", who: A }], Math.round(3 * tps));
        } else if (id === "monkeys") {
          put(A, ZOO.monkeys.x, ZOO.monkeys.frontZ + 2.5);
          go([{ type: "chitter", who: A }], Math.round(2 * tps));
        } else if (id === "tagged") {
          put(A, ZOO.vetCart.x, ZOO.vetCart.z + 0.9); go([{ type: "grab", who: A }]);
          const g = state.w.guards[0], r = state.raccoons[A];
          Object.assign(g, { x: r.x + 0.5, z: r.z, mode: "chase", target: A, timer: 0, grace: [0, 0], lost: 0, path: [], navTick: 0 });
          for (let i = 0; i < 30 * tps && !prankDone("tagged"); i++) go([]);
          go([], Math.round(2 * tps));
        } else if (id === "penguins") {
          skipTo(state, t.feeding_hour_1 - 0.02); go([], Math.round(2 * tps));
          put(A, ZOO.poolGate.x + 0.7, ZOO.poolGate.z); go([{ type: "grab", who: A }]);
          const fish = state.w.items.find((it) => it.kind === "fish");
          if (fish) { put(A, fish.x, fish.z + 0.3); go([{ type: "grab", who: A }]); }
          const r = state.raccoons[A];
          for (const p of [...route(r.x, r.z, 2, 9.5).map((i) => WAYPOINTS[i]), { x: 2, z: 9.5 }])
            for (let i = 0; i < 40 * tps && Math.hypot(r.x - p.x, r.z - p.z) > 0.35 && !prankDone("penguins"); i++) { const d = Math.hypot(p.x - r.x, p.z - r.z); go([{ type: "move", who: A, dx: (p.x - r.x) / d, dz: (p.z - r.z) / d, sprint: false }]); }
          go([{ type: "grab", who: A, drop: true } as Command], 30);
        } else if (id === "pinata") {
          put(A, FEST.pinata.x + 0.4, FEST.pinata.z); put(B, FEST.pinata.x + 0.4, FEST.pinata.z);
          go([{ type: "stack", who: A }]);
          for (let k = 0; k < t.pinata_whacks + 1 && !prankDone("pinata"); k++) go([{ type: "grab", who: A }], 10);
          unstackFirst();
        } else if (id === "dunk") {
          // (Dale may be off breaking up a brawl over an empty snack stand: restock it, and call the fight off.)
          if (state.w.moods?.hungerT) { a.stock = -1; a.restock = 0; state.w.moods.hungerT = 0; if (state.w.moods.brawl) state.w.moods.brawl.until = state.tick; go([], 2); }
          // (Something may call him off or trip him up on the way: then there's always the next day.)
          for (let day = 0; day < 4 && !(state.w.fest.duty === "seated" || state.w.fest.duty === "wet"); day++) {
            skipTo(state, t.dunk_hour + 0.01);
            for (let i = 0; i < 10 && state.w.fest.duty !== "walk"; i++) { Object.assign(state.w.guards[1], { mode: "patrol", target: -1, timer: 0 }); if (state.w.zoo) state.w.zoo.bear.out = Math.min(state.w.zoo.bear.out, 1); go([], 2); }
            for (let i = 0; i < 120 * tps && state.w.fest.duty === "walk"; i++) go([]);
          }
          put(A, FEST.target.x, FEST.target.z + 3); state.raccoons[A].holding = "popcorn"; state.raccoons[A].facing = Math.PI;
          go([{ type: "throw", who: A }], 90);
        } else if (id === "cotton") {
          a.lights = true;
          put(A, FEST.crank.x, FEST.crank.z); go([{ type: "grab", who: A }]);
          put(A, 30, 25);
          const g = state.w.guards[0];
          Object.assign(g, { x: FEST.cart.x - 4, z: FEST.cart.z, mode: "investigate", tx: FEST.cart.x, tz: FEST.cart.z, path: [], navTick: 0, timer: 0 });
          for (let i = 0; i < 8 * tps && !prankDone("cotton"); i++) go([]);
        } else if (id === "fireworks") {
          put(A, FEST.fuse.x, FEST.fuse.z); go([{ type: "grab", who: A }], 30);
        } else if (id === "bear") {
          put(A, ZOO.lever.x, ZOO.lever.z); put(B, ZOO.bearGateOut.x, ZOO.bearGateOut.z);
          go([{ type: "grab", who: A }]); go([{ type: "grab", who: B }]);
          for (let i = 0; i < 120 * tps && !prankDone("bear"); i++) go([]);
        } else if (id === "foam") {
          const at = (secs: number, ok: () => boolean) => { for (let i = 0; i < secs * tps && !ok(); i++) go([]); return ok(); }, mo = state.w.crew[MO], kind = (k: string) => state.w.messes.list.find((m) => m.kind === k);
          for (const g of state.w.guards) Object.assign(g, { x: 30 + g.id, z: 20, mode: "pause", timer: 60 * tps });
          put(B, -37, 20); put(A, -8.3, 14, 1.35); at(40, () => !(state.w.messes.rest.ketchup! > 0) && !(state.w.messes.rest.overflow! > 0));
          if (!mo.cart) { fallOnto(A, CONDIMENTS.x, CONDIMENTS.z, 3); put(A, -37, 21); at(60, () => !!mo.cart); }
          if (!mo.cart) return false;
          put(A, mo.cart.x, mo.cart.z); go([{ type: "grab", who: A }]); if (state.raccoons[A].holding !== "soap") return false;
          put(A, FOUNTAIN.x + 5, FOUNTAIN.z); go([{ type: "grab", who: A, drop: true } as Command], 30);
          if (!kind("overflow")) { state.w.att.away.push(3); state.raccoons[A].holding = "duck"; put(A, FOUNTAIN.x, FOUNTAIN.z + 3.6); go([{ type: "grab", who: A }]); }
          if (!at(15, () => (kind("overflow")?.foam ?? 0) > 5 * tps)) return false;
          put(A, FOUNTAIN.x + 5, FOUNTAIN.z); Object.assign(state.w.guards[0], { x: FOUNTAIN.x + 10, z: FOUNTAIN.z, mode: "pause", timer: 5 * tps, path: [] }); go([], 5 * tps);
        } else if (id === "busy") {
          const w = state.w, idle = () => w.crew.every((c) => c.job < 0 && c.mode !== "slip"), ks = ["litter", "ketchup", "overflow", "balloons"] as const;
          a.closed = Math.min(a.closed, 1); for (let i = 0; i < 400 * tps && !(idle() && ks.every((k) => !messOf(state.w, k) && !(state.w.messes.rest[k]! > 0)) && a.closed === 0); i++) go([]);
          a.away.push(3); state.raccoons[A].holding = "duck"; put(A, FOUNTAIN.x, FOUNTAIN.z + 3.6); go([{ type: "grab", who: A }]);
          put(A, KNOT.x + 0.9, KNOT.z); put(B, KNOT.x + 1, KNOT.z); go([{ type: "stack", who: A }]); go([{ type: "grab", who: A }]); unstackFirst();
          go([], 14 * tps); state.w.items = state.w.items.filter((it) => Math.hypot(it.x - BINS.x, it.z - BINS.z) > 4 || !["corndog", "icecream", "popcorn"].includes(it.kind));
          put(A, BIN_SPOTS[1].x, BIN_SPOTS[1].z + 0.8); go([{ type: "mischief", who: A }]); fallOnto(A, CONDIMENTS.x, CONDIMENTS.z, 3);
          put(A, 30, 25); put(B, 31, 25); for (let i = 0; i < 60 * tps && !prankDone("busy"); i++) go([]);
        } else if (id === "popcorn") {
          a.lights = true; for (let i = 0; i < 300 * tps && (messOf(state.w, "popcorn") || state.w.messes.rest.popcorn! > 0); i++) go([]);
          state.w.items = state.w.items.filter((it) => Math.hypot(it.x - POPCART.x, it.z - POPCART.z) > 3 || !["corndog", "icecream", "popcorn", "coin"].includes(it.kind));
          put(A, LID.x - 0.3, LID.z + 0.95); put(B, DIAL.x + 0.4, DIAL.z); go([{ type: "grab", who: A }]); go([{ type: "grab", who: B }], (t.popcorn_hold_time + 0.5) * tps);
        } else if (id === "duck") {
          const d = duckSpots(state.tick + 1, t)[0], ang = Math.atan2(d.x - DUCKS.x, d.z - DUCKS.z);
          put(A, DUCKS.x + Math.sin(ang) * 1.72, DUCKS.z + Math.cos(ang) * 1.72); go([{ type: "grab", who: A }]);
        } else if (id === "rings") {
          for (let k = 0; k < 8 && !prankDone("rings"); k++) {
            put(A, RING_PEG.x, RING_PEG.z - 0.3); go([{ type: "grab", who: A }]);
            put(A, TOSS.x, TOSS.z, 1.0); state.raccoons[A].facing = 0; go([{ type: "throw", who: A }], 90);
          }
        } else if (id === "striker") fallOnto(A, STRIKER.x, STRIKER.z, 3.0);
        else if (id === "moles") {
          put(A, MOLES.x, MOLES.z, 0.8); go([], 2);
          for (let k = 0; k < 40 && !prankDone("moles"); k++) {
            for (let i = 0; i < 120 && a.moles.hole < 0; i++) go([]);
            const h = MOLE_HOLES[a.moles.hole];
            if (h) fallOnto(A, h.x, h.z, 1.5);
          }
        } else if (id === "seesaw") {
          put(B, SEESAW.at[0] + SEESAW.len / 2 - 0.35, SEESAW.at[1], 0.3);
          fallOnto(A, SEESAW.at[0] - SEESAW.len / 2 + 0.35, SEESAW.at[1], 2.8);
          go([], 90);
        } else if (id === "bucket") {
          put(A, BACKLOT.bucket[0], BACKLOT.bucket[1], 0.3); put(B, CRANK.x, CRANK.z);
          go([{ type: "grab", who: B }], Math.round(3.3 * tps));
          go([{ type: "move", who: A, dx: 1, dz: 0 }], 30); go([{ type: "move", who: A, dx: 0, dz: 0 }], 5);
          go([{ type: "grab", who: A }]);
        } else if (id === "brake") {
          put(A, FERRIS.x, FERRIS.z, 0.3);
          for (let i = 0; i < 60 * tps && !state.raccoons[A].ride; i++) go([]);
          const ride = state.raccoons[A].ride;
          if (!ride) return false;
          for (let i = 0; i < 60 * tps && Math.abs(((carAngle(state.w, ride.car) - Math.PI + 9 * Math.PI) % (2 * Math.PI)) - Math.PI) > 0.25; i++) go([]);
          put(B, LEVERS.brake.x, LEVERS.brake.z); go([{ type: "grab", who: B }]);
          for (let i = 0; i < 20 * tps && !(a.ferrisStop >= 0 && Math.abs(a.ferris - a.ferrisStop) < 0.01); i++) go([]);
          go([{ type: "grab", who: A }]);
          go([{ type: "jump", who: A }], 2);
        } else if (id === "jackpot") {
          put(B, LEVERS.drop.x, LEVERS.drop.z); go([{ type: "grab", who: B }]);
          put(A, JACKPOT.x, JACKPOT.z); go([], Math.round((t.jackpot_delay + 2) * tps));
        } else if (id === "cameras") {
          put(B, DESK.x, DESK.z + 0.6); go([{ type: "grab", who: B }]);
          const c = CAMERAS[0]; put(A, c.x + Math.sin(c.facing) * 2.5, c.z + Math.cos(c.facing) * 2.5); go([], 3);
        } else if (id === "door") {
          const o = BACKLOT.office;
          put(B, BUTTON.x, BUTTON.z); put(A, o.at[0] - o.w / 2 - 0.7, o.at[1]); go([], 3);
          go([{ type: "move", who: A, dx: 1, dz: 0 }], 40); go([{ type: "move", who: A, dx: 0, dz: 0 }], 3);
          go([{ type: "grab", who: A }]);
        }
        void CASH;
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
// Phones with sharp screens start one step down (1.5x resolution: hard to tell apart at phone size, and
// about a third fewer pixels to draw than 2x) and step up to full sharpness once, if they keep a smooth
// 55+ fps for a while.
const phoneStart = !params.has("quality") && !testMode && matchMedia("(pointer: coarse)").matches && window.devicePixelRatio > 1.5;
let quality = params.has("quality") ? Number(params.get("quality")) : phoneStart ? 1 : 0, slowFor = 0, fastFor = 0, promoted = false, hostSteps = 0;
if (quality) renderer.setQuality(quality);
function frame(now: number) {
  const dt = Math.min(250, now - last);
  if (dt > 0) fpsAvg += (1000 / dt - fpsAvg) * 0.03;
  if (state.phase === "playing" && !testMode && !params.has("quality") && quality < 3 && !document.hidden) {
    slowFor = fpsAvg < 27 ? slowFor + dt : 0;
    if (slowFor > 4000) { quality++; renderer.setQuality(quality); slowFor = 0; fastFor = 0; fpsAvg = 50; promoted = true; }
    fastFor = phoneStart && !promoted && quality === 1 && fpsAvg > 55 ? fastFor + dt : 0;
    if (fastFor > 8000) { quality = 0; renderer.setQuality(0); promoted = true; fastFor = 0; }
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
  if (noteOpen && !session.online) acc = 0; // the world waits while you write
  while (acc >= TICK_MS) {
    const mine = remap(autopilot ? autopilot(state) : input.poll(active));
    mine.push(...mineNext.splice(0));
    if (mine.some((c) => c.type === "grab" || c.type === "throw")) { used(grabShown); firsts.grabbed(); }
    if (mine.some((c) => c.type === "mischief") && mischiefShown !== "Chitter") messedWith();
    if (session.role === "guest") session.sendCommands(mine, now);
    step(state, [...queue.splice(0), ...mine, ...(session.role === "host" ? session.takeRemote() : [])]);
    if (session.role === "host" && ++hostSteps % snapEvery === 0) session.sendSnapshot(state); // counted in steps, so the "done" phase (tick frozen) still goes out
    acc -= TICK_MS;
  }
  sounds();
  crowdTest?.update(state, dt);
  renderer.render(state, active);
  if (state.phase !== "title") hud();
  window.__game.ready = true;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
// ?crowd: the crowd test (a whole Saturday of planner guests, sleep/wake). Loaded only when asked for.
let crowdTest: { update(s: typeof state, dtMs: number): void } | null = null;
if (params.has("crowd")) import("./crowd-test").then((m) => { crowdTest = m.startCrowdTest(renderer, params) });

document.addEventListener("visibilitychange", () => { last = performance.now(); acc = 0; });
if ("serviceWorker" in navigator && !testMode && location.hostname !== "localhost") {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}
