// Animation-style samples: the same little scene played in each style.
// samples.html?style=current|toy|pixar|stopmo|ghibli|flat|sketch   (&t=3.2 freezes time for screenshots)
import { createStage } from "./stage";
import type { SampleStyle } from "./types";
import { pixar } from "./pixar";
import { stopmo } from "./stopmo";
import { ghibli } from "./ghibli";
import { flatStyle } from "./flat";
import { sketch } from "./sketch";
import { current } from "./current";
import { toy } from "./toy";
import { cel } from "./cel";
import { twos } from "./twos";
import { paper } from "./paper";
import { squishy } from "./squishy";
import { hose } from "./hose";
import { thick } from "./thick";
import { lowres } from "./lowres";
import { voxel } from "./voxel";
import { cinematic } from "./cinematic";
import { cctv } from "./cctv";
import { miniature } from "./miniature";

const styles: SampleStyle[] = [current, toy, pixar, stopmo, ghibli, flatStyle, sketch, cel, twos, paper, squishy, hose, thick, lowres, voxel, cinematic, cctv, miniature];
const params = new URLSearchParams(location.search);
const style = styles.find((s) => s.id === params.get("style")) ?? styles[0];
document.getElementById("name")!.textContent = style.name;
document.getElementById("bar")!.innerHTML = styles.map((s) =>
  `<a href="?style=${s.id}" class="${s === style ? "on" : ""}">${s.name}</a>`).join("");

const stage = createStage(document.getElementById("stage")!, style);
let frozen: number | null = params.has("t") ? Number(params.get("t")) : null;
const t0 = performance.now();
function loop() {
  stage.render(frozen ?? (performance.now() - t0) / 1000);
  requestAnimationFrame(loop);
}
// Hook for recording clips frame by frame.
(window as unknown as { __sample: unknown }).__sample = {
  ready: true,
  render: (t: number) => { frozen = t; stage.render(t); },
};
requestAnimationFrame(loop);
