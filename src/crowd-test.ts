// ?crowd — the crowd test panel. The crowd itself is now part of the game (sim/world.ts stepCrowdWorld): this
// panel shows what it costs on this phone. URL options: ?crowd&size=2&mode=separate
//   size: crowd_size (0.5, 1, 2, 3); mode: batched (the game's way) | separate (one full model each, for comparison)
import { crowdHash } from "./sim/crowd";
import { createSender } from "./net/pack";
import type { Renderer } from "./render/three-renderer";
import type { GameState } from "./sim/state";

export function startCrowdTest(renderer: Renderer, params: URLSearchParams) {
  const size = Number(params.get("size") ?? 1);
  let mode: "batched" | "separate" = params.get("mode") === "separate" ? "separate" : "batched";
  renderer.setCrowdMode(mode);
  let frames: number[] = [], shownAt = 0, check = "", sendKBs = 0, sentTick = 0, sent = 0;
  const sender = createSender();
  let last: GameState | null = null;
  const CHECK_TICK = 1200; // a fixed game tick (20 s in): both phones fingerprint the crowd at the same moment
  const panel = document.body.appendChild(document.createElement("div"));
  panel.id = "crowd-panel";
  panel.style.cssText = "position:fixed;left:max(8px,env(safe-area-inset-left));top:max(8px,env(safe-area-inset-top));z-index:50;background:#000b;color:#fff;font:12px/1.35 system-ui,sans-serif;padding:8px 10px;border-radius:10px;max-width:250px;pointer-events:auto";
  const btn = (label: string, on: boolean, act: string) => `<button data-c="${act}" style="font:inherit;margin:2px 3px 0 0;padding:5px 8px;border-radius:7px;border:0;background:${on ? "#ffc531" : "#ffffff33"};color:${on ? "#000" : "#fff"}">${label}</button>`;
  let collapsed = false;
  function draw() {
    const c = last?.w.crowd;
    const sorted = [...frames].sort((a, b) => a - b), n = sorted.length;
    const avg = n ? sorted.reduce((s, x) => s + x, 0) / n : 0, p95 = n ? sorted[Math.floor(n * 0.95)] : 0;
    panel.innerHTML = collapsed ? btn("Crowd test ▸", false, "open") : `<b>Crowd test</b> ${btn("hide", false, "close")}<br>
      ${c ? `${c.hereCount} guests in · ${c.awakeCount} awake (full guests)` : "starting…"}<br>
      <b>${avg ? (1000 / avg).toFixed(0) : "–"} fps</b> (frame ${avg.toFixed(1)} ms, slowest 5% ${p95.toFixed(1)} ms)<br>
      ${renderer.info().calls} draws · two-player send ${sendKBs.toFixed(0)} KB/s<br>
      agree-check: <code>${check || `(at tick ${CHECK_TICK})`}</code><br>
      Size ${[0.5, 1, 2, 3].map((k) => btn("×" + k, size === k, "size:" + k)).join("")}<br>
      Draw ${btn("batched", mode === "batched", "mode:batched")}${btn("separate", mode === "separate", "mode:separate")}`;
  }
  panel.addEventListener("pointerdown", (e) => e.stopPropagation());
  panel.addEventListener("click", (e) => {
    const a = (e.target as HTMLElement).closest("[data-c]")?.getAttribute("data-c"); if (!a) return;
    const [k, v] = a.split(":");
    if (k === "size") { const u = new URL(location.href); u.searchParams.set("size", v); u.searchParams.set("autostart", "1"); location.href = u.toString(); return; }
    if (k === "mode") { mode = v as typeof mode; renderer.setCrowdMode(mode); }
    else if (k === "close") collapsed = true; else if (k === "open") collapsed = false;
    frames = []; draw();
  });
  draw();
  return {
    update(s: GameState, dtMs: number) {
      last = s;
      if (s.phase !== "playing") return;
      // Several ticks can pass in one frame (and the other phone's tick jumps with each snapshot), so take the
      // fingerprint at the first frame at or after the fixed tick, and show which tick it was.
      if (!check && s.w.crowd && s.tick >= CHECK_TICK) check = `${crowdHash(s.w.crowd)} @${s.tick}`;
      frames.push(dtMs); if (frames.length > 180) frames.shift();
      if (s.tick - sentTick >= s.t.ticksPerSecond / s.t.net_tick_rate) { sent += JSON.stringify(sender.next(s)).length; sentTick = s.tick; } // what the host would send
      const now = performance.now();
      if (now - shownAt > 1000) { sendKBs = sent / 1.024 / (now - shownAt); sent = 0; draw(); shownAt = now; }
    },
  };
}
