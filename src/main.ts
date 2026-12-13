// Wires sim, render, input and debug together and runs a fixed-timestep loop.
import { type Command, createState, step, type Who } from "./sim/state";
import { createRenderer } from "./render/three-renderer";
import { createInput } from "./input/input";
import { createCameraControl } from "./render/camera-control";
import { installDebug } from "./debug";
import { blip, chitterSound, isMuted, scrabble, toggleMute, unlockAudio } from "./assets/audio";

declare const __BUILD__: string;

const params = new URLSearchParams(location.search);
const seed = Number(params.get("seed") ?? Math.floor(Math.random() * 1e9)); // randomness outside sim is fine
const testMode = params.has("test");

const state = createState(seed);
let active: Who = 0;
const container = document.getElementById("game")!;
const cam = createCameraControl();
const renderer = createRenderer(container, cam);
const input = createInput(container, cam);
const queue: Command[] = [];

const $ = (id: string) => document.getElementById(id)!;
$("build").textContent = `build ${__BUILD__}`;
const muteBtn = $("mute");
muteBtn.textContent = isMuted() ? "🔇" : "🔊";
muteBtn.onclick = () => { muteBtn.textContent = toggleMute() ? "🔇" : "🔊"; };

function swap() {
  if (state.phase !== "playing") return;
  queue.push({ type: "move", who: active, dx: 0, dz: 0 }); // the one you leave behind stops
  active = active === 0 ? 1 : 0;
  goals.swapped = true;
  blip(440, 60);
}
input.onSwap(swap);

function start() {
  if (!testMode) unlockAudio();
  queue.push({ type: "start" });
  $("title").classList.add("hidden");
  for (const id of ["hud", "controls", "btn-swap"]) $(id).classList.remove("hidden");
  document.body.classList.add("playing");
}
$("start").addEventListener("click", start);
window.addEventListener("keydown", (e) => { if (e.key === "Enter" && state.phase !== "playing") start(); });

// Greybox checklist: things to try so the movement test covers everything.
const goals = { dumpster: false, awning: false, carousel: false, chitter: false, swapped: false, camera: false };
const labels: Record<keyof typeof goals, string> = {
  dumpster: "Hop onto a dumpster",
  awning: "Get on top of the snack stand awning",
  carousel: "Reach the carousel roof (try the lamp post)",
  chitter: "Chitter",
  swapped: "Swap to the other raccoon",
  camera: "Turn the camera (drag the right side)",
};
let noteHtml = "";
function hud() {
  for (const r of state.raccoons) {
    if (r.y >= 1.29 && r.x < -10 && r.z > 9) goals.dumpster = true;
    if (r.y >= 3.1 && r.x < -9 && r.z > 2) goals.awning = true;
    if (r.y >= 3.15 && r.x > 6) goals.carousel = true;
    if (r.chitters > 0) goals.chitter = true;
  }
  if (Math.abs(cam.yaw) > 0.5) goals.camera = true;
  const html = (Object.keys(goals) as (keyof typeof goals)[])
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
});

const TICK_MS = 1000 / state.t.ticksPerSecond;
let acc = 0, last = performance.now();
function frame(now: number) {
  const dt = Math.min(250, now - last);
  acc += dt;
  last = now;
  input.frame(dt / 1000);
  while (acc >= TICK_MS) {
    step(state, [...queue.splice(0), ...input.poll(active)]);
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
