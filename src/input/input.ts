// Maps touch, mouse and keyboard to sim commands for the raccoon you control,
// and drives the client-side camera. Never touches game state directly.
import type { Command, Who } from "../sim/state";
import { defaultTunables } from "../sim/tunables";
import type { CameraControl } from "../render/camera-control";
import { createTapper } from "./tap";

export type Input = { poll(active: Who): Command[]; onSwap(cb: () => void): void; /** A tap on the park (not a drag): true if there was something there. */ onTap(cb: (x: number, y: number) => boolean): void; /** L: look at what's nearby; I: the card of what you carry or look at; N: scrapbook; Escape: close. */ onLook(cb: (key: "l" | "i" | "n" | "escape") => void): void; frame(dtSec: number): void; pause(on: boolean): void };

const STICK_ZONE = 0.5; // left half of the screen moves; right half turns the camera
const YAW_PER_PX = 0.009, PITCH_PER_PX = 0.006, KEY_YAW_PER_SEC = 2.2, HOLD_MS = defaultTunables.mischief_hold_time * 1000;

export function createInput(target: HTMLElement, cam: CameraControl, holding: () => boolean = () => false, grabLabel: () => string = () => document.getElementById("btn-grab")?.textContent ?? "", mischiefLabel: () => string = () => document.getElementById("btn-chitter")?.textContent ?? ""): Input {
  const keys = new Set<string>();
  const pressed: ("jump" | "chitter" | "mischief" | "grab" | "stack" | "throw")[] = [];
  let paused = false; // while the feedback note is open, typing must not move the raccoon
  let swapCb = () => {}, tapCb: (x: number, y: number) => boolean = () => false, lookCb: (key: "l" | "i" | "n" | "escape") => void = () => {};
  const taps = createTapper();
  // Mischief: a tap does what the button says, as the finger lifts; held down, it's a chitter, whatever it says. When it already says
  // Chitter there's nothing to tell apart, so that goes off at once.
  let holdTimer = 0;
  const mischiefOff = () => { clearTimeout(holdTimer); holdTimer = 0; };
  const mischiefDown = () => {
    mischiefOff(); if (paused) return;
    if (mischiefLabel() === "Chitter") { pressed.push("mischief"); return; }
    holdTimer = window.setTimeout(() => { holdTimer = 0; pressed.push("chitter"); }, HOLD_MS);
  };
  const mischiefUp = () => { if (!holdTimer) return; mischiefOff(); pressed.push("mischief"); };

  window.addEventListener("keydown", (e) => {
    const k = e.key.toLowerCase();
    if (e.repeat || paused || (e.target as HTMLElement)?.closest?.("textarea, input, select")) return;
    keys.add(k);
    if (k === " ") { pressed.push("jump"); e.preventDefault(); }
    if (k === "x") mischiefDown();
    if (k === "z") pressed.push("chitter");
    if (k === "f") pressed.push(grabLabel() === "Throw" ? "throw" : "grab");
    if (k === "g") pressed.push("throw");
    if (k === "r") pressed.push("stack");
    if (k === "tab") { swapCb(); e.preventDefault(); }
    if (k === "c") cam.reset();
    if (k === "l" || k === "i" || k === "n" || k === "escape") lookCb(k);
  });
  window.addEventListener("keyup", (e) => { keys.delete(e.key.toLowerCase()); if (e.key.toLowerCase() === "x") mischiefUp(); });
  window.addEventListener("blur", () => { keys.clear(); mischiefOff(); });

  // ---- Touch: left thumb is a dynamic joystick, right thumb drags the camera ----
  // Sideways: the left half of the screen is the stick. Upright: the lower-left (the left 60% of the
  // bottom 45%), where the thumb rests; a drag anywhere else turns the camera.
  const inStickZone = (x: number, y: number) => {
    const W = window.innerWidth, H = window.innerHeight;
    return H > W ? x < W * 0.6 && y > H * 0.55 : x < W * STICK_ZONE;
  };
  const stick = document.getElementById("stick")!;
  const knob = document.getElementById("knob")!;
  const FULL = 55;
  let touch: { id: number; x0: number; y0: number; x: number; y: number } | null = null;
  const camPointers = new Map<number, { x: number; y: number }>();
  let pinchDist = 0, lastTapAt = -1e9;

  target.addEventListener("pointerdown", (e) => {
    const isMouse = e.pointerType === "mouse";
    taps.down(e.pointerId, e.clientX, e.clientY, e.timeStamp, !isMouse && !touch && inStickZone(e.clientX, e.clientY));
    if (!isMouse && !touch && inStickZone(e.clientX, e.clientY)) {
      touch = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY };
      stick.style.display = "block";
      stick.style.left = `${e.clientX}px`;
      stick.style.top = `${e.clientY}px`;
      knob.style.transform = "translate(-50%, -50%)";
      return;
    }
    camPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (camPointers.size === 2) pinchDist = spread();
  });
  const spread = () => {
    const [a, b] = [...camPointers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  window.addEventListener("pointermove", (e) => {
    taps.move(e.pointerId, e.clientX, e.clientY);
    if (touch && e.pointerId === touch.id) {
      touch.x = e.clientX; touch.y = e.clientY;
      let mx = touch.x - touch.x0, my = touch.y - touch.y0;
      const d = Math.hypot(mx, my);
      if (d > FULL) { mx *= FULL / d; my *= FULL / d; }
      knob.style.transform = `translate(calc(-50% + ${mx}px), calc(-50% + ${my}px))`;
      return;
    }
    const p = camPointers.get(e.pointerId);
    if (!p) return;
    if (camPointers.size >= 2) {
      p.x = e.clientX; p.y = e.clientY;
      const d = spread();
      if (pinchDist > 0) cam.zoom(pinchDist / d);
      pinchDist = d;
      return;
    }
    cam.rotate(-(e.clientX - p.x) * YAW_PER_PX, (e.clientY - p.y) * PITCH_PER_PX);
    p.x = e.clientX; p.y = e.clientY;
  });
  const end = (e: PointerEvent) => {
    if (touch && e.pointerId === touch.id) { touch = null; stick.style.display = "none"; }
    camPointers.delete(e.pointerId);
    pinchDist = 0;
  };
  window.addEventListener("pointerup", (e) => {
    const wasStick = touch?.id === e.pointerId, tap = taps.up(e.pointerId, e.timeStamp);
    end(e);
    if (!tap || paused) return;
    // Something there? Then it's a look. Two taps on nothing in particular, on the camera's side: the camera goes back behind you.
    if (tapCb(tap.x, tap.y)) { lastTapAt = 0; return; }
    if (wasStick || e.pointerType === "mouse") return;
    if (e.timeStamp - lastTapAt < 350) cam.reset();
    lastTapAt = e.timeStamp;
  });
  window.addEventListener("pointercancel", (e) => { taps.cancel(e.pointerId); end(e); });
  target.addEventListener("wheel", (e) => { cam.zoom(e.deltaY > 0 ? 1.08 : 1 / 1.08); e.preventDefault(); }, { passive: false });

  // Action buttons fire on press (not release) so they feel instant.
  const bind = (id: string, fn: () => void) => {
    document.getElementById(id)?.addEventListener("pointerdown", (e) => { e.preventDefault(); e.stopPropagation(); fn(); });
  };
  bind("btn-jump", () => pressed.push("jump"));
  bind("btn-chitter", mischiefDown);
  { const el = document.getElementById("btn-chitter"); el?.addEventListener("pointerup", mischiefUp); el?.addEventListener("pointerleave", mischiefUp); el?.addEventListener("pointercancel", mischiefOff); }
  // Grab: a tap does what the button says. Holding something, a long press throws it instead.
  {
    const el = document.getElementById("btn-grab");
    let downAt = 0, armed = false;
    el?.addEventListener("pointerdown", (e) => {
      e.preventDefault(); e.stopPropagation();
      if (grabLabel() === "Throw") { pressed.push("throw"); return; }
      if (!holding() || grabLabel() !== "Drop") { pressed.push("grab"); return; }
      downAt = performance.now(); armed = true;
    });
    const up = () => { if (!armed) return; armed = false; pressed.push(performance.now() - downAt > 350 ? "throw" : "grab"); };
    el?.addEventListener("pointerup", up); el?.addEventListener("pointercancel", up); el?.addEventListener("pointerleave", up);
  }
  bind("btn-stack", () => pressed.push("stack"));
  bind("btn-swap", () => swapCb());

  return {
    onSwap(cb) { swapCb = cb; },
    onTap(cb) { tapCb = cb; },
    onLook(cb) { lookCb = cb; },
    pause(on) { paused = on; keys.clear(); mischiefOff(); pressed.length = 0; },
    frame(dt) {
      if (keys.has("q")) cam.rotate(KEY_YAW_PER_SEC * dt, 0);
      if (keys.has("e")) cam.rotate(-KEY_YAW_PER_SEC * dt, 0);
    },
    poll(active: Who): Command[] {
      if (paused) return [{ type: "move", who: active, dx: 0, dz: 0 }];
      let sx = 0, sy = 0, sprint = keys.has("shift");
      if (keys.has("arrowleft") || keys.has("a")) sx -= 1;
      if (keys.has("arrowright") || keys.has("d")) sx += 1;
      if (keys.has("arrowup") || keys.has("w")) sy -= 1;
      if (keys.has("arrowdown") || keys.has("s")) sy += 1;
      if (touch) {
        const mx = touch.x - touch.x0, my = touch.y - touch.y0;
        const d = Math.hypot(mx, my);
        if (d > 8) {
          const m = Math.min(1, d / FULL);
          sx = (mx / d) * m;
          sy = (my / d) * m;
          sprint = d > FULL * 0.95; // push to the edge to run
        }
      }
      // The stick is relative to the camera, so "up" always means "away from me".
      const { dx, dz } = cam.toWorld(sx, sy);
      const out: Command[] = [{ type: "move", who: active, dx, dz, sprint }];
      // Grab carries what the button said when it was tapped, so lag can't turn a pick-up into a drop.
      for (const p of pressed.splice(0)) out.push(p === "grab" ? { type: p, who: active, drop: holding() } : { type: p, who: active });
      return out;
    },
  };
}
