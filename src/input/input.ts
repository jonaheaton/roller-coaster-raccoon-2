// Maps touch, mouse and keyboard to sim commands for the raccoon you control.
// Never touches game state directly.
import type { Command, Who } from "../sim/state";

export type Input = { poll(active: Who): Command[]; onSwap(cb: () => void): void };

export function createInput(target: HTMLElement): Input {
  const keys = new Set<string>();
  const pressed: ("jump" | "chitter")[] = [];
  let swapCb = () => {};

  window.addEventListener("keydown", (e) => {
    const k = e.key.toLowerCase();
    if (e.repeat) return;
    keys.add(k);
    if (k === " ") { pressed.push("jump"); e.preventDefault(); }
    if (k === "x") pressed.push("chitter");
    if (k === "tab") { swapCb(); e.preventDefault(); }
  });
  window.addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));
  window.addEventListener("blur", () => keys.clear());

  // Dynamic joystick: wherever the left thumb lands becomes the centre.
  const stick = document.getElementById("stick")!;
  const knob = document.getElementById("knob")!;
  const FULL = 55;
  let touch: { id: number; x0: number; y0: number; x: number; y: number } | null = null;
  target.addEventListener("pointerdown", (e) => {
    if (touch || e.clientX > window.innerWidth * 0.6) return;
    touch = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY };
    stick.style.display = "block";
    stick.style.left = `${e.clientX}px`;
    stick.style.top = `${e.clientY}px`;
    knob.style.transform = "translate(-50%, -50%)";
  });
  window.addEventListener("pointermove", (e) => {
    if (!touch || e.pointerId !== touch.id) return;
    touch.x = e.clientX; touch.y = e.clientY;
    let mx = touch.x - touch.x0, my = touch.y - touch.y0;
    const d = Math.hypot(mx, my);
    if (d > FULL) { mx *= FULL / d; my *= FULL / d; }
    knob.style.transform = `translate(calc(-50% + ${mx}px), calc(-50% + ${my}px))`;
  });
  const end = (e: PointerEvent) => {
    if (touch && e.pointerId === touch.id) { touch = null; stick.style.display = "none"; }
  };
  window.addEventListener("pointerup", end);
  window.addEventListener("pointercancel", end);

  // Action buttons fire on press (not release) so they feel instant.
  const bind = (id: string, fn: () => void) => {
    const el = document.getElementById(id);
    el?.addEventListener("pointerdown", (e) => { e.preventDefault(); e.stopPropagation(); fn(); });
  };
  bind("btn-jump", () => pressed.push("jump"));
  bind("btn-chitter", () => pressed.push("chitter"));
  bind("btn-swap", () => swapCb());

  return {
    onSwap(cb) { swapCb = cb; },
    poll(active: Who): Command[] {
      let dx = 0, dz = 0, sprint = keys.has("shift");
      if (keys.has("arrowleft") || keys.has("a")) dx -= 1;
      if (keys.has("arrowright") || keys.has("d")) dx += 1;
      if (keys.has("arrowup") || keys.has("w")) dz -= 1;
      if (keys.has("arrowdown") || keys.has("s")) dz += 1;
      if (touch) {
        const mx = touch.x - touch.x0, my = touch.y - touch.y0;
        const d = Math.hypot(mx, my);
        if (d > 8) {
          const m = Math.min(1, d / FULL);
          dx = (mx / d) * m;
          dz = (my / d) * m;
          sprint = d > FULL * 0.95; // push to the edge to run
        }
      }
      const out: Command[] = [{ type: "move", who: active, dx, dz, sprint }];
      for (const p of pressed.splice(0)) out.push({ type: p, who: active });
      return out;
    },
  };
}
