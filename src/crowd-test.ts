// ?crowd — the crowd test. Puts a whole Saturday of planner guests into the park (on top of the game's
// own few), simulates them sleep/wake, and shows what it costs on this phone. Not part of the game yet.
// URL options: ?crowd&size=1&mode=batched&hour=14   (size: 0.5, 1, 2, 3; mode: batched | separate)
import day from "./sim/crowd-day.json";
import { createCrowd, stepCrowd, crowdHash, netCost, CROWD, type CrowdDay } from "./sim/crowd";
import { createCrowdView } from "./render/crowd-view";
import type { Renderer } from "./render/three-renderer";
import type { GameState } from "./sim/state";
import { defaultTunables } from "./sim/tunables";

const hourPerMs = 24 / (defaultTunables.day_length_minutes * 60 * 1000); // park hours per real millisecond, as in the game
const make = (size: number) => createCrowd(day as CrowdDay, size, hourPerMs * 1000);

export function startCrowdTest(renderer: Renderer, params: URLSearchParams) {
  let size = Number(params.get("size") ?? 1), hour = Number(params.get("hour") ?? 14);
  let crowd = make(size);
  const view = createCrowdView(renderer.scene, renderer.style, renderer.outline, Math.ceil((day as CrowdDay).groups.reduce((s, g) => s + g.m.length, 0) * 3.2));
  view.setMode(params.get("mode") === "separate" ? "separate" : "batched");
  let check300 = "(after 10 s)", acc = 0, t = 0, simMs = 0, frames: number[] = [], shownAt = 0, net = { today: 0, sleepWake: 0 };
  
  const panel = document.body.appendChild(document.createElement("div"));
  panel.id = "crowd-panel";
  panel.style.cssText = "position:fixed;left:max(8px,env(safe-area-inset-left));top:max(8px,env(safe-area-inset-top));z-index:50;background:#000b;color:#fff;font:12px/1.35 system-ui,sans-serif;padding:8px 10px;border-radius:10px;max-width:250px;pointer-events:auto";
  const btn = (label: string, on: boolean, act: string) => `<button data-c="${act}" style="font:inherit;margin:2px 3px 0 0;padding:5px 8px;border-radius:7px;border:0;background:${on ? "#ffc531" : "#ffffff33"};color:${on ? "#000" : "#fff"}">${label}</button>`;
  let collapsed = false;
  function draw() {
    const sorted = [...frames].sort((a, b) => a - b), n = sorted.length;
    const avg = n ? sorted.reduce((s, x) => s + x, 0) / n : 0, p95 = n ? sorted[Math.floor(n * 0.95)] : 0;
    const info = renderer.info();
    panel.innerHTML = collapsed ? btn("Crowd test ▸", false, "open") : `<b>Crowd test</b> ${btn("hide", false, "close")}<br>
      ${crowd.hereCount} guests in · ${crowd.awakeCount} awake · ${fmtH(hour)}<br>
      <b>${avg ? (1000 / avg).toFixed(0) : "–"} fps</b> (frame ${avg.toFixed(1)} ms, slowest 5% ${p95.toFixed(1)} ms)<br>
      crowd CPU ${simMs.toFixed(2)} ms/frame · ${info.calls} draws<br>
      two-player send: ${(net.today / 1024).toFixed(0)} KB/s today's way, ${(net.sleepWake / 1024).toFixed(1)} KB/s sleep/wake<br>
      agree-check: <code>${check300}</code><br>
      Size ${[0.5, 1, 2, 3].map((k) => btn("×" + k, size === k, "size:" + k)).join("")}<br>
      Draw ${btn("batched", view.mode === "batched", "mode:batched")}${btn("separate", view.mode === "separate", "mode:separate")}<br>
      Time ${[[10, "10am"], [14, "2pm"], [21, "9pm"]].map(([h, l]) => btn(String(l), Math.floor(hour) === h, "hour:" + h)).join("")}`;
  }
  panel.addEventListener("pointerdown", (e) => e.stopPropagation());
  panel.addEventListener("click", (e) => {
    const a = (e.target as HTMLElement).closest("[data-c]")?.getAttribute("data-c"); if (!a) return;
    const [k, v] = a.split(":");
    if (k === "size") { size = Number(v); crowd = make(size); check300 = "(after 10 s)" }
    else if (k === "mode") view.setMode(v as "batched" | "separate");
    else if (k === "hour") { hour = Number(v); crowd = make(size); check300 = "(after 10 s)" }
    else if (k === "close") collapsed = true; else if (k === "open") collapsed = false;
    frames = []; draw();
  });
  draw();
  return {
    update(s: GameState, dtMs: number) {
      if (s.phase !== "playing") return;
      t += dtMs / 1000;
      acc += dtMs;
      const t0 = performance.now();
      while (acc >= 1000 / CROWD.hz) { hour += (1000 / CROWD.hz) * hourPerMs; stepCrowd(crowd, hour, s.raccoons.map((r) => ({ x: r.x, z: r.z }))); acc -= 1000 / CROWD.hz; if (crowd.steps === 300) check300 = crowdHash(crowd) }
      view.update(crowd, t);
      const ms = performance.now() - t0;
      simMs += (ms - simMs) * 0.05;
      frames.push(dtMs); if (frames.length > 180) frames.shift();
      const now = performance.now();
      if (now - shownAt > 1000) { net = netCost(crowd); draw(); shownAt = now }
    },
  };
}
const fmtH = (h: number) => { const H = Math.floor(h) % 24, M = Math.floor((h % 1) * 60); return `${(H % 12) || 12}:${String(M).padStart(2, "0")} ${H < 12 ? "am" : "pm"}` };
