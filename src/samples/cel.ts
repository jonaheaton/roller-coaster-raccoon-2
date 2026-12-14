// CLASSIC CEL SHADING (Wind Waker / Jet Set Radio spirit): hard-edged three-band toon
// shading with nearest-filtered gradients, bright flat saturated colours, dark ink
// outlines from an inverted-hull shell, hard toon shadows, and a painted sky of
// stepped bands and curly stylised clouds over a little island in a cartoon sea.
// Faces act through big drawn eyes and mouths: canvas decals swapped per expression.
// Motion is its own pose code: smooth full frame rate with strong anticipation,
// squash and stretch, delayed follow-through (tail and hat), and a big take.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Pose, SampleStyle, StandRig } from "./types";
import { mk, pivot, canvasTex } from "./kit";
import { guardPose, raccoonPose, LOOP } from "./stage";

// ---------- shared helpers (also used by thick.ts) ----------

/** Outline geometry: positions only, welded, so normals are smooth and the shell never cracks at hard edges. */
const hullCache = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
export function hullGeo(g: THREE.BufferGeometry) {
  let h = hullCache.get(g);
  if (!h) {
    const c = new THREE.BufferGeometry();
    c.setAttribute("position", g.attributes.position.clone());
    if (g.index) c.setIndex(g.index.clone());
    h = mergeVertices(c, 1e-3);
    h.computeVertexNormals();
    hullCache.set(g, h);
  }
  return h;
}

/** Add an inverted-hull shell to every mesh under root (skips meshes marked noLine). */
export function outline(root: THREE.Object3D, mat: THREE.Material) {
  const list: THREE.Mesh[] = [];
  root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && !m.userData.noLine) list.push(m); });
  for (const m of list) {
    const s = new THREE.Mesh(hullGeo(m.geometry), mat);
    s.userData.noLine = true;
    s.castShadow = false;
    s.receiveShadow = false;
    m.add(s);
  }
}

/** Smooth keyframes: [[time, value], ...] with smoothstep between, held at both ends. */
export function keys(t: number, k: [number, number][]) {
  if (t <= k[0][0]) return k[0][1];
  for (let i = 1; i < k.length; i++) {
    if (t <= k[i][0]) {
      const u = (t - k[i - 1][0]) / (k[i][0] - k[i - 1][0]);
      return k[i - 1][1] + (k[i][1] - k[i - 1][1]) * u * u * (3 - 2 * u);
    }
  }
  return k[k.length - 1][1];
}

const seg = (t: number, a: number, b: number) => Math.min(1, Math.max(0, (t - a) / (b - a)));
const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
const wrap = (t: number) => ((t % LOOP) + LOOP) % LOOP;

// ---------- materials ----------

let grad: THREE.DataTexture | null = null;
const toonCache = new Map<number, THREE.Material>();
/** Three hard bands: shadow, mid, lit. */
const toon = (c: number) => {
  grad ??= (() => {
    const t = new THREE.DataTexture(new Uint8Array([90, 175, 255]), 3, 1, THREE.RedFormat);
    t.minFilter = t.magFilter = THREE.NearestFilter;
    t.needsUpdate = true;
    return t;
  })();
  if (!toonCache.has(c)) toonCache.set(c, new THREE.MeshToonMaterial({ color: c, gradientMap: grad }));
  return toonCache.get(c)!;
};
const flat = (c: number) => new THREE.MeshBasicMaterial({ color: c });

/** Ink shell: constant thickness in view space. */
const inkMat = (w: number) => new THREE.ShaderMaterial({
  side: THREE.BackSide,
  uniforms: { w: { value: w } },
  vertexShader: `uniform float w;
    void main(){
      vec3 n = normalize(normalMatrix * normal);
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      mv.xyz += n * w;
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: "void main(){ gl_FragColor = vec4(0.09, 0.08, 0.16, 1.0); }",
});
const INK = inkMat(0.024);
const INK_BIG = inkMat(0.05);

const S = (r: number, w = 28, h = 20) => new THREE.SphereGeometry(r, w, h);
const box = (w: number, h: number, d: number, r = 0.06) => new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001));
const cap = (r: number, l: number) => new THREE.CapsuleGeometry(r, l, 6, 14);

const C = {
  fur: 0x9aa6bd, furDark: 0x4b5168, cream: 0xfff2d8, mask: 0x2a2c3e, nose: 0x1d1d2b,
  navy: 0x2448b0, navyDark: 0x1a2f78, skin: 0xffc392, gold: 0xffcc22, hair: 0x7a3d1c, shoe: 0x22222e,
  grass: 0x58d040, grass2: 0x3fae3a, sand: 0xffe08a, sea: 0x1f8ce8, wood: 0xd68a3c, woodDark: 0xa45f28,
  red: 0xf23d3d, white: 0xfffaf0, mustard: 0xf0a020,
};

// ---------- face decals ----------

/** A patch of sphere facing +z, used as a decal surface. UVs span the patch. */
function decalGeo(r: number, phiW: number, th0: number, th1: number) {
  return new THREE.SphereGeometry(r, 32, 20, Math.PI / 2 - phiW / 2, phiW, th0, th1 - th0);
}
function decalMat(tex: THREE.Texture) {
  return new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
}
function faceSet<K extends string>(w: number, h: number, draws: Record<K, (g: CanvasRenderingContext2D) => void>) {
  const out = {} as Record<K, THREE.Texture>;
  for (const k of Object.keys(draws) as K[]) out[k] = canvasTex(w, h, draws[k]);
  return out;
}
const ell = (g: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, fill: string, rot = 0) => {
  g.fillStyle = fill; g.beginPath(); g.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2); g.fill();
};
const line = (g: CanvasRenderingContext2D, w: number, col: string, pts: number[], curve = false) => {
  g.strokeStyle = col; g.lineWidth = w; g.lineCap = "round"; g.lineJoin = "round"; g.beginPath();
  g.moveTo(pts[0], pts[1]);
  if (curve) g.quadraticCurveTo(pts[2], pts[3], pts[4], pts[5]);
  else for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
  g.stroke();
};

// Raccoon face: 512x256 canvas over the front of the head. Bandit mask + big eyes.
type RFace = "normal" | "sneakL" | "sneakR" | "set" | "happy" | "shock";
function raccoonFaces() {
  const mask = (g: CanvasRenderingContext2D) => {
    // white brows above the mask
    ell(g, 256 - 70, 66, 34, 15, "#fff6e6", -0.2); ell(g, 256 + 70, 66, 34, 15, "#fff6e6", 0.2);
    // bandit mask: two wide lobes and a bridge
    ell(g, 256 - 96, 132, 92, 62, "#2a2c3e", 0.12); ell(g, 256 + 96, 132, 92, 62, "#2a2c3e", -0.12);
    g.fillStyle = "#2a2c3e"; g.fillRect(200, 100, 112, 52);
  };
  const eyes = (g: CanvasRenderingContext2D, rx: number, ry: number, pr: number, px: number, py: number, lid = 0, lidTilt = 0) => {
    for (const s of [-1, 1]) {
      const x = 256 + s * 92, y = 126;
      g.save();
      g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.clip();
      ell(g, x, y, rx, ry, "#ffffff");
      ell(g, x + px, y + py, pr * 0.8, pr, "#15152a");
      ell(g, x + px - pr * 0.3, y + py - pr * 0.4, pr * 0.3, pr * 0.3, "#ffffff");
      if (lid > 0) { // upper lid in mask colour, optionally tilted (angry / sly)
        g.translate(x, y); g.rotate(s * lidTilt);
        g.fillStyle = "#2a2c3e"; g.fillRect(-rx - 10, -ry - 10, rx * 2 + 20, ry * 2 * lid + 10);
      }
      g.restore();
      g.strokeStyle = "#0e0e1c"; g.lineWidth = 6; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.stroke();
    }
  };
  return faceSet<RFace>(512, 256, {
    normal: (g) => { mask(g); eyes(g, 40, 48, 22, 4, 4); },
    sneakL: (g) => { mask(g); eyes(g, 42, 48, 24, -16, 8, 0.32, -0.2); },
    sneakR: (g) => { mask(g); eyes(g, 42, 48, 24, 16, 8, 0.32, -0.2); },
    set: (g) => { mask(g); eyes(g, 42, 48, 25, 4, 10, 0.26, 0.4); },
    shock: (g) => { mask(g); eyes(g, 56, 66, 10, 0, 0); },
    happy: (g) => {
      mask(g);
      for (const s of [-1, 1]) line(g, 14, "#fff6e6", [256 + s * 92 - 34, 140, 256 + s * 92, 92, 256 + s * 92 + 34, 140], true);
    },
  });
}
// Raccoon mouth: 256x128 canvas over the lower front of the muzzle.
type RMouth = "smirk" | "w" | "grin" | "o";
function raccoonMouths() {
  return faceSet<RMouth>(256, 128, {
    smirk: (g) => line(g, 12, "#15152a", [70, 40, 140, 70, 200, 28], true),
    w: (g) => { line(g, 11, "#15152a", [80, 40, 104, 70, 128, 44], true); line(g, 11, "#15152a", [128, 44, 152, 70, 176, 40], true); },
    grin: (g) => {
      g.fillStyle = "#3a0f1a"; g.beginPath(); g.moveTo(30, 22); g.quadraticCurveTo(128, 150, 226, 22); g.closePath(); g.fill();
      g.fillStyle = "#ffffff"; g.fillRect(40, 22, 176, 20);
      g.strokeStyle = "#15152a"; g.lineWidth = 8; g.beginPath(); g.moveTo(30, 22); g.quadraticCurveTo(128, 150, 226, 22); g.closePath(); g.stroke();
    },
    o: (g) => { ell(g, 128, 60, 40, 48, "#3a0f1a"); ell(g, 128, 86, 26, 16, "#ff6f8a"); g.strokeStyle = "#15152a"; g.lineWidth = 8; g.beginPath(); g.ellipse(128, 60, 40, 48, 0, 0, Math.PI * 2); g.stroke(); },
  });
}

// Guard face: 384x288 canvas over the front of the head (nose is a separate ball).
type GFace = "normal" | "squint" | "shock" | "yell" | "blink";
function guardFaces() {
  const E = (g: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, pr: number, px = 0, py = 0) => {
    ell(g, x, y, rx, ry, "#ffffff");
    g.save(); g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.clip();
    ell(g, x + px, y + py, pr * 0.85, pr, "#15152a"); ell(g, x + px - pr * 0.3, y + py - pr * 0.35, pr * 0.3, pr * 0.3, "#fff");
    g.restore();
    g.strokeStyle = "#15152a"; g.lineWidth = 5; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.stroke();
  };
  const brow = (g: CanvasRenderingContext2D, x: number, y: number, rot: number, w = 60) => {
    g.save(); g.translate(x, y); g.rotate(rot); g.fillStyle = "#5a2a10"; g.beginPath(); g.roundRect(-w / 2, -9, w, 18, 9); g.fill(); g.restore();
  };
  const L = 192 - 64, R = 192 + 64, Y = 116;
  return faceSet<GFace>(384, 288, {
    normal: (g) => { E(g, L, Y, 26, 34, 15, 2, 4); E(g, R, Y, 26, 34, 15, 2, 4); brow(g, L, 64, 0.1); brow(g, R, 64, -0.1); line(g, 9, "#6a2a1a", [150, 222, 192, 240, 234, 222], true); },
    blink: (g) => { line(g, 9, "#15152a", [L - 26, Y + 4, L, Y + 14, L + 26, Y + 4], true); line(g, 9, "#15152a", [R - 26, Y + 4, R, Y + 14, R + 26, Y + 4], true); brow(g, L, 70, 0.1); brow(g, R, 70, -0.1); line(g, 9, "#6a2a1a", [150, 222, 192, 240, 234, 222], true); },
    squint: (g) => {
      // left eye a suspicious slit, right eye open under a cocked brow; mouth pushed sideways
      ell(g, L, Y + 6, 28, 9, "#ffffff"); ell(g, L + 8, Y + 6, 8, 8, "#15152a");
      g.strokeStyle = "#15152a"; g.lineWidth = 6; g.beginPath(); g.ellipse(L, Y + 6, 28, 9, 0, 0, Math.PI * 2); g.stroke();
      E(g, R, Y - 4, 28, 38, 13, 8, 2);
      brow(g, L, 86, 0.28, 66); brow(g, R, 44, -0.35, 62);
      line(g, 9, "#6a2a1a", [150, 236, 200, 232, 250, 214]);
    },
    shock: (g) => {
      E(g, L - 6, Y - 8, 46, 60, 9); E(g, R + 6, Y - 8, 46, 60, 9);
      brow(g, L - 6, 22, 0.25, 58); brow(g, R + 6, 22, -0.25, 58);
      ell(g, 192, 238, 34, 42, "#3a0f1a"); ell(g, 192, 262, 22, 12, "#ff6f8a");
      g.strokeStyle = "#15152a"; g.lineWidth = 6; g.beginPath(); g.ellipse(192, 238, 34, 42, 0, 0, Math.PI * 2); g.stroke();
    },
    yell: (g) => {
      E(g, L, Y + 2, 28, 30, 13, 8, 2); E(g, R, Y + 2, 28, 30, 13, 8, 2);
      brow(g, L + 4, 78, 0.5, 70); brow(g, R - 4, 78, -0.5, 70);
      g.fillStyle = "#3a0f1a"; g.beginPath(); g.roundRect(132, 200, 120, 66, 26); g.fill();
      g.fillStyle = "#ffffff"; g.fillRect(146, 200, 92, 14);
      g.strokeStyle = "#15152a"; g.lineWidth = 6; g.beginPath(); g.roundRect(132, 200, 120, 66, 26); g.stroke();
    },
  });
}

// ---------- raccoon ----------

const TOP = 1.08; // counter top

type RS = { y: number; sy: number; sxz: number; sz: number; rx: number; hx: number; hz: number; hy: number; legs: number[]; ear: number; swish: number; face: RFace; mouth: RMouth };

/** Raccoon body state at loop time lt; pure, so the tail can sample it in the past. */
function racState(lt: number): RS {
  const p = raccoonPose(wrap(lt), TOP);
  const s: RS = { y: 0, sy: 1, sxz: 1, sz: 1, rx: 0, hx: 0, hz: 0, hy: p.look, legs: [0, 0, 0, 0], ear: 0, swish: Math.sin(lt * 2) * 0.2, face: "normal", mouth: "w" };
  const c = p.cycle * Math.PI * 2;
  const land = (t0: number) => { // damped wobble after a landing
    const d = lt - t0;
    if (d < 0 || d > 0.6) return 0;
    return -0.36 * Math.exp(-d * 8) * Math.cos(d * 24);
  };
  if (p.gait === "sneak") { // exaggerated tiptoe, shifty eyes
    s.y = -0.07 + Math.abs(Math.sin(c)) * 0.06;
    s.sy = 0.9; s.sxz = 1.06; s.rx = 0.16;
    s.hx = -0.15 + Math.sin(c * 2 - 0.6) * 0.07;
    s.legs = [Math.sin(c) * 0.8, Math.sin(c + Math.PI) * 0.8, Math.sin(c + Math.PI) * 0.8, Math.sin(c) * 0.8];
    s.swish = Math.sin(c - 0.8) * 0.6;
    s.face = Math.floor(lt / 0.55) % 2 ? "sneakR" : "sneakL";
    s.mouth = "smirk";
  } else if (p.gait === "hop") {
    const h = p.hop;
    if (h < 0.15) { const k = 1 - (1 - h / 0.15) ** 2; s.sy = lerp(0.64, 1.4, k); s.sxz = lerp(1.2, 0.8, k); }
    else if (h < 0.55) { const k = (h - 0.15) / 0.4; s.sy = lerp(1.4, 1.0, k); s.sxz = lerp(0.8, 1, k); }
    else if (h < 0.86) { const k = (h - 0.55) / 0.31; s.sy = lerp(1, 1.12, k); s.sxz = lerp(1, 0.92, k); }
    else { const k = ((h - 0.86) / 0.14) ** 2; s.sy = lerp(1.12, 0.62, k); s.sxz = lerp(0.92, 1.25, k); }
    s.rx = lerp(-0.55, 0.45, h);
    s.legs = h < 0.5 ? [0.9, 0.9, 1.1, 1.1] : [-1.0, -1.0, 0.4, 0.4];
    s.ear = h < 0.5 ? 0.7 : -0.3;
    s.swish = 0;
    const second = lt > 4;
    s.face = second ? "shock" : "set";
    s.mouth = second ? "grin" : "smirk";
    s.hy = 0;
  } else if (p.gait === "run") {
    s.y = Math.abs(Math.sin(c)) * 0.14;
    s.sy = 1 + Math.sin(c * 2) * 0.1 + land(5.0); s.sxz = 1 - Math.sin(c * 2) * 0.05; s.sz = 1.15;
    s.rx = 0.24 + Math.sin(c) * 0.12;
    s.legs = [Math.sin(c) * 1.15, Math.sin(c + 0.4) * 1.15, Math.sin(c + 2.4) * 1.15, Math.sin(c + 2.8) * 1.15];
    s.ear = 0.9; s.swish = Math.sin(c) * 0.4;
    s.hx = -0.15;
    s.face = "set"; s.mouth = "grin";
  } else if (p.y > 0.5) { // on the counter: land, wind up, snatch, gloat, then the take
    const l = land(3.6);
    s.sy = 1 + l; s.sxz = 1 - l * 0.5;
    s.hz = keys(lt, [[3.66, 0], [3.74, -0.08], [3.8, 0.18], [3.9, -0.05], [4.0, 0]]);
    s.hx = keys(lt, [[3.66, 0], [3.74, -0.35], [3.8, 0.6], [3.9, -0.25], [4.02, -0.05]]);
    s.rx = keys(lt, [[3.66, 0], [3.74, -0.12], [3.8, 0.25], [3.92, 0]]);
    s.face = lt < 3.82 ? "normal" : "happy";
    s.mouth = lt < 3.82 ? "o" : "grin";
    if (lt > 4.1) { // sees the guard: jump in the skin, then crouch to leap away
      s.sy = keys(lt, [[4.1, 1], [4.14, 0.8], [4.19, 1.32], [4.24, 0.95], [4.3, 0.64]]);
      s.sxz = 2 - s.sy * 0.95 - 0.05;
      s.y = keys(lt, [[4.13, 0], [4.19, 0.14], [4.25, 0]]);
      s.hy = keys(lt, [[4.1, 0], [4.15, -1.0], [4.3, -0.7]]);
      s.ear = 0.8; s.face = "shock";
    }
    s.swish = Math.sin(lt * 5) * 0.4;
  } else { // crouched by the stand, then a big anticipation before the hop
    s.y = -0.07; s.sy = 0.88; s.sxz = 1.06; s.rx = 0.08;
    s.face = Math.abs(p.look) > 0.15 ? (p.look > 0 ? "sneakR" : "sneakL") : "normal";
    s.mouth = "smirk";
    const u = seg(lt, 2.7, 3.0), e = u * u;
    if (u > 0) {
      s.sy = 0.88 - 0.24 * e; s.sxz = 1.06 + 0.14 * e; s.rx = 0.08 - 0.5 * e; s.y -= 0.04 * e;
      s.legs = [-0.5 * e, -0.5 * e, 0.5 * e, 0.5 * e]; s.hy *= 1 - e;
      s.face = "set";
      s.ear = -0.4 * e;
    }
  }
  return s;
}

function raccoon() {
  const root = new THREE.Group();
  const body = pivot(root);
  const torso = mk(body, S(0.3), toon(C.fur), 0, 0.4, -0.04);
  torso.scale.set(1, 0.88, 1.22);
  mk(body, S(0.2), toon(C.cream), 0, 0.34, 0.16).scale.set(1.05, 1, 0.75);
  const head = pivot(body, 0, 0.74, 0.3);
  const hm = mk(head, S(0.34), toon(C.fur), 0, 0, 0);
  hm.scale.set(1.12, 0.95, 0.95);
  const faces = raccoonFaces(), mouths = raccoonMouths();
  const faceMat = decalMat(faces.normal);
  const face = mk(hm, decalGeo(0.345, 2.3, 0.72, 1.95), faceMat, 0, 0, 0, false);
  face.userData.noLine = true;
  const muzzle = mk(head, S(0.15), toon(C.cream), 0, -0.1, 0.27);
  muzzle.scale.set(1.15, 0.85, 1);
  const mouthMat = decalMat(mouths.w);
  mk(muzzle, decalGeo(0.153, 2.0, 1.45, 2.55), mouthMat, 0, 0, 0, false).userData.noLine = true;
  mk(head, S(0.06), toon(C.nose), 0, -0.03, 0.42).scale.set(1.3, 0.9, 1);
  const ears: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const e = pivot(head, s * 0.24, 0.22, -0.04);
    e.rotation.z = -s * 0.3;
    mk(e, new THREE.ConeGeometry(0.13, 0.22, 16), toon(C.fur), 0, 0.08, 0);
    mk(e, new THREE.ConeGeometry(0.075, 0.13, 12), toon(C.mask), 0, 0.06, 0.05).userData.noLine = true;
    ears.push(e);
  }
  const mouth = pivot(head, 0, -0.17, 0.4);
  const legs: THREE.Object3D[] = [];
  for (const [x, z] of [[-0.15, 0.22], [0.15, 0.22], [-0.16, -0.24], [0.16, -0.24]]) {
    const l = pivot(body, x, 0.24, z);
    mk(l, cap(0.07, 0.11), toon(C.furDark), 0, -0.13, 0);
    mk(l, S(0.08), toon(C.mask), 0, -0.22, 0.03).scale.set(1, 0.7, 1.2);
    legs.push(l);
  }
  // Big bushy tail: fat ringed bulbs on a chain of pivots.
  const tail: THREE.Object3D[] = [];
  let parent: THREE.Object3D = pivot(body, 0, 0.48, -0.4);
  const radii = [0.12, 0.16, 0.17, 0.15, 0.11];
  for (let i = 0; i < 5; i++) {
    const sg = pivot(parent, 0, 0, i === 0 ? 0 : -0.17);
    sg.userData.restX = i === 0 ? 0.8 : -0.16;
    mk(sg, S(radii[i], 20, 14), toon(i % 2 ? C.mask : C.fur), 0, 0, -0.09).scale.set(1, 1, 1.25);
    tail.push(sg);
    parent = sg;
  }
  outline(root, INK);
  return {
    group: root, mouth,
    pose(p: Pose, t: number) {
      const lt = wrap(t);
      root.position.set(p.x, p.y, p.z);
      root.rotation.y = p.facing;
      const s = racState(lt);
      body.position.y = s.y;
      body.scale.set(s.sxz, s.sy, s.sxz * s.sz);
      body.rotation.x = s.rx;
      head.rotation.set(s.hx, s.hy, 0);
      head.position.z = 0.3 + s.hz;
      legs.forEach((l, i) => (l.rotation.x = s.legs[i]));
      ears.forEach((e) => (e.rotation.x = s.ear));
      faceMat.map = faces[s.face];
      mouthMat.map = mouths[s.mouth];
      // Follow-through: each tail bulb copies the body a little later.
      tail.forEach((sg, i) => {
        const past = racState(lt - 0.05 * (i + 1));
        sg.rotation.x = sg.userData.restX + (past.sy - 1) * 0.9 - past.rx * 0.4;
        sg.rotation.y = past.swish * 0.55;
      });
    },
  };
}

// ---------- guard ----------

type GS = { y: number; sy: number; sxz: number; rx: number; rz: number; hx: number; hy: number; hz: number; legs: number[]; arms: [number, number, number][]; hatY: number; hatR: number; face: GFace; facing: number | null };

function guardState(lt: number): GS {
  const p = guardPose(wrap(lt));
  const c = p.cycle * Math.PI * 2;
  const s: GS = { y: 0, sy: 1, sxz: 1, rx: 0, rz: 0, hx: 0, hy: p.look, hz: 0, legs: [0, 0], arms: [[0, 0, 0.12], [0, 0, -0.12]], hatY: 0, hatR: 0, face: "normal", facing: null };
  if (p.gait === "walk") { // a bouncy, cocky stroll
    s.y = Math.abs(Math.cos(c * 2)) * 0.07;
    s.sy = 1 - Math.max(0, Math.sin(c * 2 * 1 + Math.PI / 2)) * 0.05;
    s.legs = [Math.sin(c * 2) * 0.55, -Math.sin(c * 2) * 0.55];
    s.arms = [[-Math.sin(c * 2) * 0.7, 0, 0.15], [Math.sin(c * 2) * 0.7, 0, -0.15]];
    s.rz = Math.sin(c * 2) * 0.05;
    s.hx = Math.sin(c * 4 - 0.7) * 0.05;
    s.hatY = Math.max(0, Math.sin(c * 4 - 1.2)) * 0.03;
    s.face = lt % 2.3 < 0.1 ? "blink" : "normal";
  } else if (p.alert === 1) { // stop, settle, then lean in suspiciously, hand on chin
    const d = lt - 2.6;
    const settle = d < 0.5 ? -0.12 * Math.exp(-d * 9) * Math.cos(d * 22) : 0;
    s.sy = 1 + settle; s.sxz = 1 - settle * 0.5;
    const u = seg(lt, 2.7, 3.0), e = u * u * (3 - 2 * u);
    s.rx = 0.18 * e; s.rz = 0.1 * e * Math.sign(p.look || 1);
    s.hz = 0.06 * e; s.hx = 0.08 * e;
    s.arms = [[lerp(0, 0.3, e), 0, lerp(0.12, 0.9, e)], [lerp(0, -2.3, e), 0, lerp(-0.12, -0.75, e)]];
    s.face = d < 0.12 ? "normal" : "squint";
  } else if (p.alert === 2 && p.gait === "look") { // THE TAKE
    const a = p.alertAge;
    s.sy = keys(a, [[0, 1], [0.07, 0.72], [0.16, 1.4], [0.3, 1.15], [0.38, 0.7], [0.5, 1.05], [0.62, 0.86], [0.9, 0.84]]);
    s.sxz = 1 / Math.sqrt(s.sy);
    s.y = keys(a, [[0.07, 0], [0.2, 0.5], [0.36, 0]]);
    s.legs = a < 0.36 ? [0.5, -0.5].map((v) => v * seg(a, 0.07, 0.15)) : [0, 0];
    const up = seg(a, 0.07, 0.14) * (1 - seg(a, 0.36, 0.5));
    const back = seg(a, 0.5, 0.7);
    s.arms = [[lerp(lerp(0, -0.4, up), 0.9, back), 0, lerp(0.12, 2.4, up)], [lerp(lerp(0, -0.4, up), 0.9, back), 0, lerp(-0.12, -2.4, up)]];
    s.rx = keys(a, [[0.07, 0.1], [0.18, -0.15], [0.4, 0.05], [0.7, -0.3], [0.9, -0.32]]);
    s.hx = keys(a, [[0.07, 0.2], [0.18, -0.3], [0.4, 0]]);
    // The cap flies off and lands back on, late (follow-through).
    s.hatY = keys(a, [[0.12, 0], [0.34, 0.65], [0.52, 0.02], [0.58, 0.1], [0.64, 0]]);
    s.hatR = keys(a, [[0.12, 0], [0.34, 0.5], [0.52, -0.1], [0.64, 0]]);
    s.face = a < 0.03 ? "squint" : a < 0.55 ? "shock" : "yell";
    s.hy = 0;
    s.facing = lerp(-Math.PI / 2 + 0.5, -2.4, keys(a, [[0.04, 0], [0.14, 1]]));
  } else if (p.gait === "lunge") { // diving, arms out, yelling
    s.y = Math.abs(Math.sin(c * 2)) * 0.08;
    s.rx = 0.5; s.sy = 1.08; s.sxz = 0.95;
    s.legs = [Math.sin(c * 2) * 1.0, -Math.sin(c * 2) * 1.0];
    s.arms = [[-1.6 + Math.sin(c * 2) * 0.3, 0, 0.25], [-1.6 - Math.sin(c * 2) * 0.3, 0, -0.25]];
    s.hx = -0.45;
    s.hatY = Math.max(0, Math.sin(c * 4)) * 0.05; s.hatR = -0.25;
    s.face = "yell";
    const d = lt - 5.0; // a quick launch stretch out of the wind-up
    if (d < 0.25) { s.sy *= keys(d, [[0, 0.86], [0.08, 1.15], [0.25, 1]]); s.rx = keys(d, [[0, -0.3], [0.1, 0.6], [0.25, 0.5]]); }
  } else { // empty-handed: deflated
    s.sy = 0.94; s.rx = 0.25; s.hx = 0.3; s.arms = [[0, 0, 0.05], [0, 0, -0.05]];
    s.face = "blink";
  }
  return s;
}

function guard() {
  const root = new THREE.Group();
  const body = pivot(root);
  const legs: THREE.Object3D[] = [];
  for (const sd of [-1, 1]) {
    const l = pivot(body, sd * 0.14, 0.42, 0);
    mk(l, cap(0.1, 0.22), toon(C.navyDark), 0, -0.18, 0);
    mk(l, box(0.2, 0.12, 0.3, 0.05), toon(C.shoe), 0, -0.38, 0.05);
    legs.push(l);
  }
  const torso = mk(body, S(0.33), toon(C.navy), 0, 0.76, 0);
  torso.scale.set(1, 1.12, 0.85);
  mk(body, cap(0.05, 0.6), toon(C.shoe), 0, 0.5, 0).rotation.z = Math.PI / 2; // belt
  const badge = mk(body, new THREE.CylinderGeometry(0.06, 0.06, 0.03, 6), toon(C.gold), -0.13, 0.86, 0.27);
  badge.rotation.x = Math.PI / 2 - 0.3;
  mk(body, box(0.1, 0.2, 0.04, 0.02), toon(C.red), 0, 0.85, 0.29).rotation.x = -0.25; // tie
  const arms: THREE.Object3D[] = [];
  for (const sd of [-1, 1]) {
    const a = pivot(body, sd * 0.33, 0.98, 0);
    mk(a, cap(0.075, 0.26), toon(C.navy), 0, -0.18, 0);
    mk(a, S(0.09), toon(C.white), 0, -0.4, 0); // white glove
    arms.push(a);
  }
  const head = pivot(body, 0, 1.33, 0);
  const hm = mk(head, S(0.36), toon(C.skin), 0, 0, 0);
  hm.scale.set(1, 1.04, 0.96);
  const faces = guardFaces();
  const faceMat = decalMat(faces.normal);
  mk(hm, decalGeo(0.365, 2.1, 0.8, 2.4), faceMat, 0, 0, 0, false).userData.noLine = true;
  mk(head, S(0.1), toon(0xffa774), 0, -0.04, 0.36).scale.set(1, 0.85, 1); // big nose
  for (const sd of [-1, 1]) {
    mk(head, S(0.07), toon(C.skin), sd * 0.36, -0.02, 0); // ears
  }
  mk(head, S(0.35), toon(C.hair), 0, 0.02, -0.07).scale.set(0.98, 1.0, 0.95); // hair at the back
  const hat = pivot(head, 0, 0.26, 0);
  hat.userData.restY = 0.26;
  mk(hat, new THREE.CylinderGeometry(0.3, 0.34, 0.2, 24), toon(C.navyDark), 0, 0.06, -0.02);
  mk(hat, new THREE.CylinderGeometry(0.3, 0.3, 0.035, 24, 1, false, -Math.PI / 2, Math.PI), toon(C.shoe), 0, -0.03, 0.12);
  mk(hat, new THREE.CylinderGeometry(0.06, 0.06, 0.03, 6), toon(C.gold), 0, 0.08, 0.3).rotation.x = Math.PI / 2 - 0.15;
  outline(root, INK);
  return {
    group: root,
    pose(p: Pose, t: number) {
      const lt = wrap(t);
      const s = guardState(lt);
      root.position.set(p.x, 0, p.z);
      root.rotation.y = s.facing ?? p.facing;
      body.position.y = s.y;
      body.scale.set(s.sxz, s.sy, s.sxz);
      body.rotation.set(s.rx, 0, s.rz);
      head.rotation.set(s.hx, s.hy, 0);
      head.position.z = s.hz;
      legs.forEach((l, i) => (l.rotation.x = s.legs[i]));
      arms.forEach((a, i) => a.rotation.set(s.arms[i][0], s.arms[i][1], s.arms[i][2]));
      // the hat lags the head a beat (follow-through)
      const past = guardState(lt - 0.06);
      hat.position.y = 0.26 + s.hatY + Math.max(0, (1 - past.sy)) * -0.05 + Math.max(0, s.sy - past.sy) * 0.4;
      hat.rotation.z = s.hatR;
      faceMat.map = faces[s.face];
    },
  };
}

// ---------- snack stand ----------

function stand(): StandRig {
  const g = new THREE.Group();
  mk(g, box(3.0, 2.2, 1.2, 0.08), toon(C.wood), 0, 1.1, -0.3);
  // dark window opening
  mk(g, box(2.4, 1.0, 0.1, 0.04), toon(0x5a2f1a), 0, 1.55, 0.31).userData.noLine = true;
  mk(g, box(3.1, 1.0, 0.85, 0.08), toon(C.red), 0, 0.5, 0.65); // counter
  for (let i = 0; i < 5; i++) mk(g, box(0.08, 0.8, 0.04, 0.02), toon(0xc42a2a), -1.2 + i * 0.6, 0.5, 1.08).userData.noLine = true;
  mk(g, box(3.3, 0.12, 1.0, 0.05), toon(C.cream), 0, 1.02, 0.65);
  // Awning: chunky alternating slats on a tilt.
  for (let i = 0; i < 6; i++) {
    const slat = mk(g, box(0.56, 0.1, 1.3, 0.04), toon(i % 2 ? C.white : C.red), -1.4 + i * 0.56, 2.15, 0.7);
    slat.rotation.x = 0.4;
  }
  for (const sd of [-1, 1]) mk(g, cap(0.05, 1.0), toon(C.woodDark), sd * 1.5, 1.6, 1.25);
  const board = mk(g, box(2.2, 0.62, 0.1, 0.05), toon(C.mustard), 0, 2.72, 0.3);
  const sign = mk(board, new THREE.PlaneGeometry(2.0, 0.5), new THREE.MeshBasicMaterial({ transparent: true, map: canvasTex(512, 128, (c) => {
    c.font = "900 92px 'Arial Black', Impact, system-ui, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
    c.lineJoin = "round"; c.lineWidth = 16; c.strokeStyle = "#1a1530"; c.strokeText("SNACKS", 256, 68);
    c.fillStyle = "#ffffff"; c.fillText("SNACKS", 256, 68);
  }) }), 0, 0, 0.06, false);
  sign.userData.noLine = true;
  // Corn dog with a mustard zigzag.
  const dog = new THREE.Group();
  mk(dog, cap(0.07, 0.2), toon(0xe08a2a), 0, 0, 0).rotation.z = Math.PI / 2;
  mk(dog, new THREE.CylinderGeometry(0.016, 0.016, 0.22, 6), toon(0xf6e2b0), 0.22, 0, 0).rotation.z = Math.PI / 2;
  mk(dog, box(0.24, 0.02, 0.03, 0.01), flat(0xffe12a), 0, 0.07, 0, false).userData.noLine = true;
  dog.position.set(-0.6, 1.16, 0.7);
  dog.userData.home = dog.position.clone();
  g.add(dog);
  // a couple of props on the counter
  mk(g, cap(0.08, 0.12), toon(0xff5a8a), 0.8, 1.21, 0.75);
  mk(g, cap(0.08, 0.12), toon(0x42c6ff), 1.05, 1.21, 0.62);
  outline(g, INK);
  return { group: g, cornDog: dog, counterTop: TOP, pose: () => {} };
}

// ---------- set ----------

function skyTexture() {
  return canvasTex(1024, 512, (g) => {
    const bands = ["#2a6fe0", "#3d86ec", "#55a0f4", "#79bcf8", "#a8d8fb", "#d4effd"];
    bands.forEach((col, i) => { g.fillStyle = col; g.fillRect(0, (i * 512) / bands.length - 1, 1024, 512 / bands.length + 2); });
    // Stylised clouds: flat white lumps, a hard lavender underside, and a curl.
    const cloud = (x: number, y: number, s: number) => {
      const lobes = [[-1.2, 0.2, 0.55], [-0.5, -0.25, 0.75], [0.3, -0.35, 0.85], [1.1, 0.05, 0.6], [0.2, 0.25, 0.7], [-0.6, 0.3, 0.6]];
      g.fillStyle = "#c9cdf4";
      for (const [lx, ly, r] of lobes) { g.beginPath(); g.arc(x + lx * s, y + ly * s + s * 0.12, r * s, 0, Math.PI * 2); g.fill(); }
      g.fillStyle = "#ffffff";
      for (const [lx, ly, r] of lobes) { g.beginPath(); g.arc(x + lx * s, y + ly * s, r * s, 0, Math.PI * 2); g.fill(); }
      g.save(); g.beginPath(); g.rect(x - 3 * s, y + 0.55 * s, 6 * s, 2 * s); g.clip();
      g.fillStyle = "#c9cdf4"; for (const [lx, ly, r] of lobes) { g.beginPath(); g.arc(x + lx * s, y + ly * s + s * 0.12, r * s, 0, Math.PI * 2); g.fill(); }
      g.restore();
      g.strokeStyle = "#b5bcf0"; g.lineWidth = s * 0.1; g.lineCap = "round";
      g.beginPath(); // spiral curl
      for (let a = 0; a < Math.PI * 3.2; a += 0.2) { const rr = s * 0.07 * a; const px = x + 0.2 * s + Math.cos(a) * rr * 0.7, py = y - 0.1 * s + Math.sin(a) * rr * 0.5; if (a === 0) g.moveTo(px, py); else g.lineTo(px, py); }
      g.stroke();
    };
    for (const [x, y, s] of [[120, 420, 42], [380, 390, 55], [640, 430, 38], [860, 380, 50], [240, 300, 34], [740, 290, 40], [520, 250, 30]]) cloud(x, y, s);
  });
}

function seaTexture() {
  const t = canvasTex(256, 256, (g) => {
    g.fillStyle = "#1f8ce8"; g.fillRect(0, 0, 256, 256);
    g.strokeStyle = "#e8f6ff"; g.lineWidth = 5; g.lineCap = "round";
    for (let i = 0; i < 14; i++) {
      const x = (i * 97) % 256, y = (i * 53) % 256;
      g.beginPath(); g.arc(x, y, 12, Math.PI * 1.1, Math.PI * 1.9); g.arc(x + 22, y, 12, Math.PI * 1.1, Math.PI * 1.9); g.stroke();
    }
  }, true);
  t.repeat.set(8, 8);
  return t;
}

let sea: THREE.Texture | null = null;

function tree(scene: THREE.Object3D, x: number, z: number, s: number) {
  const t = pivot(scene, x, 0, z);
  t.scale.setScalar(s);
  mk(t, new THREE.CylinderGeometry(0.14, 0.22, 1.3, 10), toon(C.woodDark), 0, 0.65, 0);
  mk(t, S(0.85), toon(C.grass2), 0, 1.7, 0).scale.set(1.1, 0.85, 1.1);
  mk(t, S(0.55), toon(0x6ee052), 0.35, 2.15, 0.2).scale.set(1.1, 0.85, 1.1);
  mk(t, S(0.5), toon(C.grass2), -0.5, 2.05, -0.1).scale.set(1.1, 0.85, 1.1);
  outline(t, INK_BIG);
}

export const cel: SampleStyle = {
  id: "cel", name: "Classic cel shading", fov: 32,
  setup(scene, renderer) {
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.shadowMap.type = THREE.BasicShadowMap; // hard-edged toon shadows
    scene.background = new THREE.Color(0x2a6fe0);
    scene.add(new THREE.AmbientLight(0xdfe8ff, 1.1));
    const sun = new THREE.DirectionalLight(0xfff6e0, 2.0);
    sun.position.set(-4, 10, 6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0008;
    Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9 });
    scene.add(sun);
    // Painted sky as a backdrop wrapped behind the island.
    const sky = new THREE.Mesh(new THREE.CylinderGeometry(17, 17, 9, 48, 1, true, Math.PI / 2, Math.PI), new THREE.MeshBasicMaterial({ map: skyTexture(), side: THREE.BackSide }));
    sky.position.y = 3.6;
    scene.add(sky);
    sea = seaTexture();
    const water = new THREE.Mesh(new THREE.CircleGeometry(17.5, 64), new THREE.MeshBasicMaterial({ map: sea }));
    water.rotation.x = -Math.PI / 2; water.position.y = -0.15;
    scene.add(water);
    // Island: sand rim, grass top (both toon so they take hard shadows).
    const sand = mk(scene, new THREE.CylinderGeometry(10.5, 11, 0.3, 64), toon(C.sand), 0, -0.15, 0);
    sand.castShadow = false;
    const grass = mk(scene, new THREE.CircleGeometry(9.4, 64), toon(C.grass), 0, 0.005, 0);
    grass.rotation.x = -Math.PI / 2; grass.castShadow = false;
    const path = mk(scene, new THREE.CircleGeometry(5.2, 48), toon(0xf7d37a), 0, 0.01, 0.6);
    path.rotation.x = -Math.PI / 2; path.castShadow = false;
    // A far island with a peak on the horizon.
    const far = pivot(scene, -8, -0.2, -14.5);
    mk(far, new THREE.ConeGeometry(2.6, 2.8, 20), toon(0x3fae3a), 0, 1.3, 0, false);
    mk(far, new THREE.CylinderGeometry(3.2, 3.4, 0.4, 20), toon(C.sand), 0, 0.05, 0, false);
    outline(far, INK_BIG);
    tree(scene, -5.6, -3.4, 1.05);
    tree(scene, 5.2, -3.8, 1.2);
    tree(scene, 6.5, 1.4, 0.8);
    tree(scene, -7, 0.6, 0.9);
    // bushes and flowers
    const deco = pivot(scene);
    for (const [x, z, r] of [[-3.4, 2.4, 0.42], [4.3, -1.3, 0.38], [-4.6, -1.5, 0.45], [3.8, 3.2, 0.32]]) mk(deco, S(r, 18, 12), toon(C.grass2), x, r * 0.6, z).scale.set(1.3, 0.85, 1.1);
    for (const [x, z, col] of [[-2.8, 3.1, 0xff5a8a], [2.9, 3.4, 0xffe12a], [-5, 2, 0xffffff], [4.8, 0.8, 0xff5a8a]]) {
      mk(deco, S(0.1, 10, 8), toon(col), x, 0.12, z);
    }
    outline(deco, INK);
  },
  raccoon, guard, stand,
  frame(t) { if (sea) sea.offset.set(t * 0.02, t * 0.012); },
  mark(g, ch) {
    g.clearRect(0, 0, 128, 128);
    g.save(); g.translate(64, 64);
    if (ch === "!") { // spiky burst behind a red bang
      g.fillStyle = "#ffe12a"; g.strokeStyle = "#16142a"; g.lineWidth = 6; g.lineJoin = "round";
      g.beginPath();
      for (let i = 0; i < 20; i++) { const a = (i / 20) * Math.PI * 2, r = i % 2 ? 40 : 60; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
      g.closePath(); g.fill(); g.stroke();
    }
    g.font = "900 92px 'Arial Black', Impact, system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
    g.lineJoin = "round"; g.lineWidth = 14; g.strokeStyle = "#16142a"; g.strokeText(ch, 0, 6);
    g.fillStyle = ch === "!" ? "#f23d3d" : "#ffffff"; g.fillText(ch, 0, 6);
    g.restore();
  },
};
