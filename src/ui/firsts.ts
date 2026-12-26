// The controls, shown once each and learnt by doing: a ghost of the stick until you've walked, then a glow on Jump, and on
// Grab and the button beside it the first time there's something to use them on. No words but the buttons' own.
import type { GameState, Who } from "../sim/state";

const KEY = "rcr-controls";
export function createFirsts() {
  let known: string[] = []; try { known = JSON.parse(localStorage.getItem(KEY) ?? "[]"); if (!Array.isArray(known)) known = []; } catch { /* shown again next time */ }
  const learnt = (k: string) => { if (known.includes(k)) return; known.push(k); try { localStorage.setItem(KEY, JSON.stringify(known)); } catch { /* as above */ } };
  const ghost = document.getElementById("stick-ghost")!, btn = { jump: document.getElementById("btn-jump")!, grab: document.getElementById("btn-grab")!, chitter: document.getElementById("btn-chitter")! };
  let start: { x: number; z: number; jumps: number; chitters: number; t: number } | null = null, grabs = 0;
  return {
    grabbed() { grabs++; },
    update(s: GameState, me: Who) {
      if (known.length >= 4 && ghost.classList.contains("hidden") && !document.querySelector(".btn.first")) return;
      const r = s.raccoons[me]; start ??= { x: r.x, z: r.z, jumps: s.raccoons[0].jumps + s.raccoons[1].jumps, chitters: s.raccoons[0].chitters + s.raccoons[1].chitters, t: s.tick };
      if (Math.hypot(r.vx, r.vz) > 0.01 && Math.hypot(r.x - start.x, r.z - start.z) > 1.2) learnt("move");
      if (s.raccoons[0].jumps + s.raccoons[1].jumps > start.jumps) learnt("jump"); if (grabs) learnt("grab"); if (s.raccoons[0].chitters + s.raccoons[1].chitters > start.chitters || s.raccoons.some((q) => q.misT > start!.t)) learnt("chitter");
      const has = (k: string) => known.includes(k), moved = has("move");
      ghost.classList.toggle("hidden", moved || s.phase !== "playing");
      const guest = btn.chitter.classList.contains("on") || s.w.guests.some((g) => Math.hypot(g.x - r.x, g.z - r.z) < s.t.chitter_radius); // (it says something, or there's somebody to startle)
      const next = !moved ? "" : !has("jump") ? "jump" : !has("grab") && !btn.grab.classList.contains("dim") ? "grab" : !has("chitter") && guest ? "chitter" : "";
      for (const k of ["jump", "grab", "chitter"] as const) btn[k].classList.toggle("first", next === k);
    },
  };
}
