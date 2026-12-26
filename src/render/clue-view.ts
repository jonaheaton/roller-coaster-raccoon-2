// Draws the clues of ui/clues.ts: a glint or a puff of steam now and then on the few things nearest your raccoon that are
// worth a closer look (all of it one draw call), and what somebody nearby says in passing (one more, while they say it).
import * as THREE from "three";
import type { GameState, Who } from "../sim/state";
import { type Saying, SAYINGS, glints } from "../ui/clues";
import { sayTex, sprite } from "./people-view";
import { groundAt } from "./terrain";

const N = 24, NEAR = 13, SHOWN = 3, PERIOD = 2.6; // points; m; how many things take turns; seconds each
const SAY_FOR = 3.4, SAY_GAP = 11, HEAR = 11; // seconds; seconds between two remarks; m
export const calmMotion = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

export function createClueView(scene: THREE.Scene) {
  const pos = new Float32Array(N * 3), look = new Float32Array(N * 3); // look: size (px at 10 m), alpha, 0 star or 1 puff
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3)); geo.setAttribute("look", new THREE.BufferAttribute(look, 3));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { px: { value: 1 } },
    vertexShader: "attribute vec3 look; varying vec2 v; uniform float px; void main() { v = look.yz; vec4 p = modelViewMatrix * vec4(position, 1.0); p.z += 0.5; gl_Position = projectionMatrix * p; gl_PointSize = look.x * px * 10.0 / max(1.0, -p.z); }",
    // (a four-pointed star with an ink rim, or a soft puff)
    fragmentShader: "varying vec2 v; void main() { vec2 q = abs(gl_PointCoord * 2.0 - 1.0); if (v.y > 0.5) { float d = length(q); if (d > 1.0) discard; gl_FragColor = vec4(1.0, 1.0, 1.0, v.x * (1.0 - d * d)); return; } float s = sqrt(q.x) + sqrt(q.y); if (s > 1.0) discard; vec3 c = s > 0.86 ? vec3(0.09, 0.08, 0.16) : mix(vec3(1.0), vec3(1.0, 0.82, 0.2), smoothstep(0.35, 0.8, s)); gl_FragColor = vec4(c, v.x); }",
  });
  const points = new THREE.Points(geo, mat);
  points.name = "clues"; points.frustumCulled = false; points.renderOrder = 15; points.userData.noCull = true; scene.add(points);
  const bubble = sprite(sayTex("…", false).tex, 1, 0.3); bubble.visible = false; bubble.name = "remark"; bubble.userData.noCull = true; scene.add(bubble);
  const still = calmMotion();
  let talk: { q: Saying; id: number; until: number } | null = null, next = 5;
  const last = new Map<Saying, number>();

  /** Where the one who's talking stands, or null if they're gone. */
  const speaker = (s: GameState, who: Saying["who"], id: number): { x: number; z: number; h: number } | null => {
    if (who === "guest") { const g = s.w.guests.find((q) => q.id === id); return g && g.startled === 0 ? { x: g.x, z: g.z, h: 1.75 } : null; }
    if (who === "barb" || who === "dale") { const g = s.w.guards[who === "dale" ? 1 : 0]; return g && ["patrol", "pause", "return"].includes(g.mode) && Math.max(...g.sus) < 0.05 ? { x: g.x, z: g.z, h: 2 } : null; }
    const c = s.w.crew[["pat", "mo", "gus", "ines"].indexOf(who)]; return c && c.say.until <= s.tick && c.mode !== "slip" ? { x: c.x, z: c.z, h: 2 } : null;
  };
  const view = new THREE.Vector3();
  /** Well inside the picture, so that what they say isn't cut off at the edge. */
  const inView = (p: { x: number; z: number }, cam: THREE.Camera) => { view.set(p.x, groundAt(p.x, p.z) + 2, p.z).project(cam); return view.z < 1 && Math.abs(view.x) < 0.42 && Math.abs(view.y) < 0.6; };
  function remark(s: GameState, me: Who, t: number, eye: THREE.Camera) {
    const cam = eye.position;
    const r = s.raccoons[me], d = (p: { x: number; z: number }) => Math.hypot(p.x - r.x, p.z - r.z);
    if (talk && (t > talk.until || !speaker(s, talk.q.who, talk.id))) talk = null;
    if (!talk && t > next && s.phase === "playing" && s.w.finale < 0 && !r.caught) {
      next = t + 1; // (look again in a second if there's nothing to say)
      const could = SAYINGS.flatMap((q) => {
        if ((q.job && s.w.pranks[q.job] >= 0) || (q.when && !q.when(s)) || t - (last.get(q) ?? -1e9) < 75) return [];
        if (!q.at) { const p = speaker(s, q.who, -1); return p && d(p) < HEAR && inView(p, eye) ? [{ q, id: -1 }] : []; }
        const g = s.w.guests.filter((o) => o.startled === 0 && o.pointing === 0 && Math.hypot(o.x - q.at!.x, o.z - q.at!.z) < (q.r ?? 7) && d(o) < HEAR && inView(o, eye)).sort((a, b) => d(a) - d(b))[0];
        return g ? [{ q, id: g.id }] : [];
      }).sort((a, b) => (last.get(a.q) ?? -1e9) - (last.get(b.q) ?? -1e9))[0];
      if (could) { talk = { ...could, until: t + SAY_FOR }; last.set(could.q, t); next = t + SAY_FOR + SAY_GAP; }
    }
    const p = talk && speaker(s, talk.q.who, talk.id);
    bubble.visible = !!p;
    if (!p || !talk) return;
    const c = sayTex(talk.q.text, false), y = groundAt(p.x, p.z) + p.h + 0.7, h = Math.max(0.5, Math.hypot(p.x - cam.x, y - cam.y, p.z - cam.z) * 0.052) * c.tall;
    if (bubble.material.map !== c.tex) { bubble.material.map = c.tex; bubble.material.needsUpdate = true; }
    bubble.position.set(p.x, y, p.z); bubble.scale.set(h * c.aspect, h, 1);
  }

  return {
    update(s: GameState, me: Who, t: number, cam: THREE.Camera, height: number) {
      const r = s.raccoons[me]; let n = 0;
      mat.uniforms.px.value = height / 800;
      const put = (x: number, y: number, z: number, size: number, alpha: number, puff: number) => { if (n >= N || alpha <= 0.01) return; pos.set([x, y, z], n * 3); look.set([size, alpha, puff], n * 3); n++; };
      if (s.phase === "playing" && s.w.finale < 0 && !r.sewer) {
        const d = (q: { x: number; y: number; z: number }) => Math.hypot(q.x - r.x, (q.y - r.y) * 0.4, q.z - r.z);
        glints(s).filter((q) => d(q) < NEAR).sort((a, b) => d(a) - d(b)).slice(0, 7).forEach((q, i, all) => {
          // They take turns: SHOWN of them twinkle in each period, then the next ones.
          const slot = Math.floor(t / PERIOD), turns = Math.max(1, Math.ceil(all.length / SHOWN)), k = (t / PERIOD) % 1, y = groundAt(q.x, q.z) + q.y;
          if (i % turns !== slot % turns) return;
          if (q.steam) { for (let j = 0; j < 3; j++) { const u = still ? 0.2 + j * 0.25 : (k + j / 3) % 1; put(q.x + Math.sin(j * 2 + (still ? 0 : t)) * 0.08, y + u * 0.9, q.z, 26 + u * 26, 0.6 * (1 - u) * Math.min(1, u * 6), 1); } return; }
          const u = Math.sin(Math.min(1, k * 1.6) * Math.PI); put(q.x, y, q.z, still ? 26 : 34 * u, still ? 0.8 * u : Math.min(1, u * 2), 0);
        });
      }
      geo.setDrawRange(0, n); points.visible = n > 0;
      geo.attributes.position.needsUpdate = true; geo.attributes.look.needsUpdate = true;
      remark(s, me, t, cam);
    },
    /** What's being said just now (tests). */
    saying: () => (talk ? talk.q.text : ""),
  };
}
