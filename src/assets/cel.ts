// CLASSIC CEL SHADING for the game (the look Jonah picked from the samples page).
// Ported from src/samples/cel.ts: a round-headed raccoon whose face is a drawn decal
// swapped per expression, ink outlines of constant width, and a painted sky of stepped
// bands with curly clouds. Unlike the sample, the sky follows the game's time of day,
// and the raccoon's acting is driven by the sim state (render only, never mutates it).
import * as THREE from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Style } from "../render/styles";
import type { Light } from "../render/timeofday";
import { mergeStatic } from "../render/merge";

// ---------- ink outlines ----------

const hullCache = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
/** Positions only, welded, so normals are smooth and the shell never cracks at hard edges. */
function hullGeo(g: THREE.BufferGeometry) {
  let h = hullCache.get(g);
  if (!h) {
    const c = new THREE.BufferGeometry();
    c.setAttribute("position", g.attributes.position.clone());
    if (g.attributes.skinIndex) for (const k of ["skinIndex", "skinWeight"]) c.setAttribute(k, g.attributes[k].clone()); // (a fused figure: parts of different nodes stay apart)
    if (g.index) c.setIndex(g.index.clone());
    h = mergeVertices(c, 1e-3);
    h.computeVertexNormals();
    hullCache.set(g, h);
  }
  return h;
}

const inkCache = new Map<string, THREE.ShaderMaterial>();
/** Ink shell pushed out in view space, so the line is the same weight near and far. */
function inkMat(color: number, w: number) {
  const key = `${color}|${w}`;
  let m = inkCache.get(key);
  if (!m) {
    m = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: { w: { value: w }, color: { value: new THREE.Color(color) } },
      vertexShader: `uniform float w;
        #include <skinning_pars_vertex>
        void main(){
          vec3 objectNormal = normal, transformed = position;
          #include <skinbase_vertex>
          #include <skinnormal_vertex>
          #include <skinning_vertex>
          vec3 n = normalize(normalMatrix * objectNormal);
          vec4 mv = modelViewMatrix * vec4(transformed, 1.0);
          mv.xyz += n * w * clamp(-mv.z / 8.0, 1.0, 3.0);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: "uniform vec3 color; void main(){ gl_FragColor = vec4(color, 1.0); }",
    });
    inkCache.set(key, m);
  }
  return m;
}

/** Cel ink outlines for every mesh under root. Marks shells as outlines so occlusion fading can hide them. */
export function inkOutlines(root: THREE.Object3D, color: number, width = 0.022) {
  const list: THREE.Mesh[] = [];
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && !m.userData.noOutline && !m.userData.outline && !(m.material as THREE.Material).transparent) list.push(m);
  });
  const mat = inkMat(color, width);
  for (const m of list) {
    const fused = m as THREE.SkinnedMesh, s: THREE.Mesh = fused.isSkinnedMesh ? new THREE.SkinnedMesh(hullGeo(m.userData.inkGeo as THREE.BufferGeometry), mat) : new THREE.Mesh(hullGeo(m.geometry), mat);
    if (fused.isSkinnedMesh) { const sk = s as THREE.SkinnedMesh; sk.boundingSphere = fused.boundingSphere!.clone(); sk.bind(fused.skeleton, fused.bindMatrix); }
    s.userData.noOutline = true;
    s.userData.outline = true;
    s.castShadow = false;
    s.receiveShadow = false;
    s.raycast = () => {}; // never block the occlusion ray or the camera
    m.add(s);
  }
}

// ---------- canvas helpers ----------

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const ell = (g: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, fill: string, rot = 0) => {
  g.fillStyle = fill; g.beginPath(); g.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2); g.fill();
};
const curve = (g: CanvasRenderingContext2D, w: number, col: string, p: number[]) => {
  g.strokeStyle = col; g.lineWidth = w; g.lineCap = "round"; g.beginPath();
  g.moveTo(p[0], p[1]); g.quadraticCurveTo(p[2], p[3], p[4], p[5]); g.stroke();
};

// ---------- raccoon faces ----------

export type CelFace = "normal" | "blink" | "lookL" | "lookR" | "set" | "happy" | "shock";
export type CelMouth = "smirk" | "w" | "grin" | "o";

let faceTex: Record<CelFace, THREE.Texture> | null = null;
let mouthTex: Record<CelMouth, THREE.Texture> | null = null;

function raccoonFaces(): Record<CelFace, THREE.Texture> {
  const mask = (g: CanvasRenderingContext2D) => {
    ell(g, 256 - 70, 66, 34, 15, "#fff6e6", -0.2); ell(g, 256 + 70, 66, 34, 15, "#fff6e6", 0.2);
    ell(g, 256 - 96, 132, 92, 62, "#2a2c3e", 0.12); ell(g, 256 + 96, 132, 92, 62, "#2a2c3e", -0.12);
    g.fillStyle = "#2a2c3e"; g.fillRect(200, 100, 112, 52);
  };
  const eyes = (g: CanvasRenderingContext2D, rx: number, ry: number, pr: number, px: number, py: number, lid = 0, tilt = 0) => {
    for (const s of [-1, 1]) {
      const x = 256 + s * 92, y = 126;
      g.save();
      g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.clip();
      ell(g, x, y, rx, ry, "#ffffff");
      ell(g, x + px, y + py, pr * 0.8, pr, "#15152a");
      ell(g, x + px - pr * 0.3, y + py - pr * 0.4, pr * 0.3, pr * 0.3, "#ffffff");
      if (lid > 0) { g.translate(x, y); g.rotate(s * tilt); g.fillStyle = "#2a2c3e"; g.fillRect(-rx - 10, -ry - 10, rx * 2 + 20, ry * 2 * lid + 10); }
      g.restore();
      g.strokeStyle = "#0e0e1c"; g.lineWidth = 6; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.stroke();
    }
  };
  const draws: Record<CelFace, (g: CanvasRenderingContext2D) => void> = {
    normal: (g) => { mask(g); eyes(g, 40, 48, 22, 4, 4); },
    blink: (g) => { mask(g); for (const s of [-1, 1]) curve(g, 12, "#fff6e6", [256 + s * 92 - 34, 128, 256 + s * 92, 146, 256 + s * 92 + 34, 128]); },
    lookL: (g) => { mask(g); eyes(g, 42, 48, 24, -16, 8, 0.32, -0.2); },
    lookR: (g) => { mask(g); eyes(g, 42, 48, 24, 16, 8, 0.32, -0.2); },
    set: (g) => { mask(g); eyes(g, 42, 48, 25, 4, 10, 0.26, 0.4); },
    shock: (g) => { mask(g); eyes(g, 56, 66, 10, 0, 0); },
    happy: (g) => { mask(g); for (const s of [-1, 1]) curve(g, 14, "#fff6e6", [256 + s * 92 - 34, 140, 256 + s * 92, 92, 256 + s * 92 + 34, 140]); },
  };
  const out = {} as Record<CelFace, THREE.Texture>;
  for (const k of Object.keys(draws) as CelFace[]) out[k] = canvasTex(512, 256, draws[k]);
  return out;
}

function raccoonMouths(): Record<CelMouth, THREE.Texture> {
  const draws: Record<CelMouth, (g: CanvasRenderingContext2D) => void> = {
    smirk: (g) => curve(g, 12, "#15152a", [70, 40, 140, 70, 200, 28]),
    w: (g) => { curve(g, 11, "#15152a", [80, 40, 104, 70, 128, 44]); curve(g, 11, "#15152a", [128, 44, 152, 70, 176, 40]); },
    grin: (g) => {
      g.fillStyle = "#3a0f1a"; g.beginPath(); g.moveTo(30, 22); g.quadraticCurveTo(128, 150, 226, 22); g.closePath(); g.fill();
      g.fillStyle = "#ffffff"; g.fillRect(40, 22, 176, 20);
      g.strokeStyle = "#15152a"; g.lineWidth = 8; g.beginPath(); g.moveTo(30, 22); g.quadraticCurveTo(128, 150, 226, 22); g.closePath(); g.stroke();
    },
    o: (g) => { ell(g, 128, 60, 40, 48, "#3a0f1a"); ell(g, 128, 86, 26, 16, "#ff6f8a"); g.strokeStyle = "#15152a"; g.lineWidth = 8; g.beginPath(); g.ellipse(128, 60, 40, 48, 0, 0, Math.PI * 2); g.stroke(); },
  };
  const out = {} as Record<CelMouth, THREE.Texture>;
  for (const k of Object.keys(draws) as CelMouth[]) out[k] = canvasTex(256, 128, draws[k]);
  return out;
}

// A patch of sphere facing +z, used as a decal surface.
const decalGeo = (r: number, phiW: number, th0: number, th1: number) => new THREE.SphereGeometry(r, 32, 20, Math.PI / 2 - phiW / 2, phiW, th0, th1 - th0);
const decalMat = (tex: THREE.Texture) => new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });

// ---------- raccoon ----------

/** What the renderer knows about one raccoon this frame (all read from the sim, never written). */
export type CelActing = {
  t: number; // seconds, render clock
  speed: number; // 0..1 of top speed
  sprint: boolean;
  grounded: boolean;
  vy: number;
  climbing: boolean;
  turn: number; // signed turn rate, for the sideways glance
  chitter: number; // seconds since the last chitter (large = none)
  land: number; // seconds since the last landing (large = none)
  caught: boolean; // dangling from Officer Barb's arms
  stun: boolean; // dazed at the gate
  holding: boolean; // food in its mouth
};

export function makeCelRaccoon(player: 0 | 1, style: Style): THREE.Group {
  faceTex ??= raccoonFaces();
  mouthTex ??= raccoonMouths();
  const m = (c: Parameters<Style["material"]>[0]) => style.material(c);
  const root = new THREE.Group();
  const add = (parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, shadow = true) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = shadow;
    parent.add(mesh);
    return mesh;
  };
  const pivot = (parent: THREE.Object3D, x = 0, y = 0, z = 0) => { const p = new THREE.Group(); p.position.set(x, y, z); parent.add(p); return p; };
  const S = (r: number, w = 24, h = 16) => new THREE.SphereGeometry(r, w, h);

  // The sample's raccoon is a bit taller than the game's collision size, so scale it down.
  // The two raccoons look different at a glance, not just by scarf colour: the first is the classic
  // grey, a bit bigger and broader-shouldered; the second is smaller, rounder and a warm brown, with a
  // bobble hat and bolder tail rings.
  const two = player === 1;
  const furC = new THREE.Color(style.palette.fur), lightC = new THREE.Color(style.palette.furLight);
  const fur = two ? style.material(furC.clone().lerp(new THREE.Color(0xa0714a), 0.6).getHex()) : m("fur");
  const furLight = two ? style.material(lightC.clone().lerp(new THREE.Color(0xf6d6a8), 0.6).getHex()) : m("furLight");
  const rig = pivot(root);
  rig.scale.setScalar(two ? 0.72 : 0.8);
  const body = pivot(rig);
  add(body, S(0.3), fur, 0, 0.4, -0.04).scale.set(two ? 1.12 : 1.02, two ? 0.92 : 0.86, two ? 1.1 : 1.26);
  add(body, S(0.2), furLight, 0, 0.34, 0.16).scale.set(1.05, 1, 0.75);
  const head = pivot(body, 0, 0.74, 0.3);
  const hm = add(head, S(0.34), fur, 0, 0, 0);
  hm.scale.set(two ? 1.18 : 1.08, two ? 1.0 : 0.93, 0.95);
  const faceMat = decalMat(faceTex.normal);
  add(hm, decalGeo(0.345, 2.3, 0.72, 1.95), faceMat, 0, 0, 0, false).userData.noOutline = true;
  const muzzle = add(head, S(0.15), furLight, 0, -0.1, 0.27);
  muzzle.scale.set(1.15, 0.85, 1);
  const mouthMat = decalMat(mouthTex.w);
  add(muzzle, decalGeo(0.153, 2.0, 1.45, 2.55), mouthMat, 0, 0, 0, false).userData.noOutline = true;
  add(head, S(0.06), m("mask"), 0, -0.03, 0.42).scale.set(1.3, 0.9, 1);
  const ears: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const e = pivot(head, s * 0.24, 0.22, -0.04);
    e.rotation.z = -s * 0.3;
    add(e, new THREE.ConeGeometry(two ? 0.12 : 0.13, two ? 0.17 : 0.24, 16), fur, 0, 0.08, 0);
    add(e, new THREE.ConeGeometry(0.075, 0.13, 12), m("mask"), 0, 0.06, 0.05, false).userData.noOutline = true;
    ears.push(e);
  }
  // The second raccoon's bobble hat (sits between the ears, so they still poke out).
  if (two) {
    const hat = pivot(head, 0, 0.24, -0.03);
    hat.rotation.x = -0.2;
    add(hat, new THREE.SphereGeometry(0.29, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), m("scarf1"), 0, 0, 0).scale.set(1.1, 1.05, 1.02);
    add(hat, new THREE.TorusGeometry(0.29, 0.06, 8, 24), m("cream"), 0, 0.01, 0).rotation.x = Math.PI / 2;
    add(hat, S(0.11, 12, 8), m("cream"), 0, 0.32, 0);
  }
  // Scarf so the two players can tell their raccoons apart.
  const scarf = add(body, new THREE.TorusGeometry(0.25, 0.08, 8, 20), m(player ? "scarf1" : "scarf0"), 0, 0.55, 0.16);
  scarf.rotation.x = Math.PI / 2 - 0.5;
  // A scarf tail flapping off the back so it reads from behind (the usual camera view).
  const flap = add(body, new THREE.BoxGeometry(0.14, 0.05, 0.3), m(player ? "scarf1" : "scarf0"), player ? -0.12 : 0.12, 0.62, -0.08);
  flap.rotation.set(-0.5, 0, player ? 0.3 : -0.3);
  const legs: THREE.Object3D[] = [];
  for (const [x, z] of [[-0.15, 0.22], [0.15, 0.22], [-0.16, -0.24], [0.16, -0.24]]) {
    const l = pivot(body, x, 0.24, z);
    add(l, new THREE.CapsuleGeometry(0.07, 0.11, 6, 12), m("mask"), 0, -0.13, 0);
    add(l, S(0.08, 14, 10), m("mask"), 0, -0.22, 0.03).scale.set(1, 0.7, 1.2);
    legs.push(l);
  }
  // Big bushy tail: fat ringed bulbs on a chain of pivots.
  const tail: THREE.Object3D[] = [];
  let parent: THREE.Object3D = pivot(body, 0, 0.48, -0.4);
  const radii = [0.12, 0.16, 0.17, 0.15, 0.11];
  for (let i = 0; i < 5; i++) {
    const sg = pivot(parent, 0, 0, i === 0 ? 0 : -0.17);
    sg.userData.restX = i === 0 ? 0.8 : -0.16;
    add(sg, S(radii[i] * (two ? 1.08 : 1), 18, 12), i % 2 ? m("mask") : two && i > 0 ? furLight : fur, 0, 0, -0.09).scale.set(1, 1, 1.25);
    tail.push(sg);
    parent = sg;
  }
  mergeStatic(root); // fewer draw calls; animated pivots stay separate
  inkOutlines(root, style.outline ?? 0x17142a, 0.02);

  // Springy follow-through state for the tail (render only).
  let sway = 0, swayV = 0;
  // Walk cycle: the gait advances with distance covered, so feet don't skate at any speed.
  let gait = 0, lastT = -1, stillSince = -1;
  // Where held food goes: in the mouth, sticking out sideways.
  const carry = pivot(head, 0.05, -0.2, 0.44);
  carry.rotation.z = Math.PI / 2;
  root.userData.mouth = carry;
  root.userData.tail = tail[0];
  root.userData.head = head;
  root.userData.legs = legs;
  root.userData.animate = (a: CelActing) => {
    const t = a.t;
    // Squash on landing, stretch while rising, a little bob when walking.
    const landK = a.land < 0.25 ? Math.sin((a.land / 0.25) * Math.PI) : 0;
    let sy = 1 - landK * 0.28;
    if (!a.grounded && !a.climbing) sy = 1 + THREE.MathUtils.clamp(a.vy * 0.035, -0.12, 0.22);
    const dt = lastT < 0 ? 0 : Math.min(0.1, Math.max(0, t - lastT)); lastT = t;
    const mps = a.speed * 5; // a.speed is 0..1 of sprint speed (5 m/s)
    if (a.grounded && !a.climbing) gait += dt * mps * (a.sprint ? 4.6 : 5.2);
    const bound = a.sprint && a.speed > 0.6; // running: a bounding gallop (front pair, then back pair)
    const moving = a.grounded && a.speed > 0.05, k = Math.min(1, a.speed * 2.2);
    if (moving) sy *= 1 - Math.abs(Math.sin(gait)) * (bound ? 0.12 : 0.07) * k;
    const sxz = 1 / Math.sqrt(sy);
    body.scale.set(sxz, sy, sxz);
    body.position.y = moving ? Math.abs(Math.sin(gait)) * (bound ? 0.13 : 0.08) * k : 0;
    body.rotation.x = a.climbing ? -1.0 : a.grounded ? a.speed * (a.sprint ? 0.16 : 0.08) + (bound && moving ? Math.sin(gait) * 0.18 : 0) : THREE.MathUtils.clamp(-a.vy * 0.05, -0.35, 0.35);
    body.rotation.z = moving && !bound ? Math.sin(gait) * 0.07 * k : 0; // a waddle side to side
    // Legs: trot when moving, tuck in the air, scrabble when climbing.
    legs.forEach((l, i) => {
      const ph = bound ? (i < 2 ? 0 : Math.PI * 0.8) : i === 0 || i === 3 ? 0 : Math.PI; // trot: diagonal pairs; gallop: front then back
      l.position.y = 0.24;
      if (a.climbing) l.rotation.x = Math.sin(t * 22 + ph) * 0.9;
      else if (!a.grounded) l.rotation.x = i < 2 ? -0.9 : 0.8;
      else {
        const sw = Math.sin(gait + ph);
        l.rotation.x = sw * (bound ? 1.15 : 0.95) * k;
        l.position.y = 0.24 + Math.max(0, Math.cos(gait + ph)) * 0.06 * k; // lift the paw on the way forward
      }
    });
    // Standing still a while: look around, now and then a quick scratch behind the ear (render only).
    if (moving || !a.grounded || a.climbing || a.caught) stillSince = -1; else if (stillSince < 0) stillSince = t;
    const idle = stillSince >= 0 ? t - stillSince : 0;
    // Head leads into turns; ears flatten when sprinting and perk on a chitter.
    head.rotation.y = THREE.MathUtils.clamp(a.turn * 0.25, -0.5, 0.5) + (idle > 2.5 ? Math.sin((idle - 2.5) * 1.3) * 0.6 * Math.min(1, (idle - 2.5) * 2) : 0);
    if (idle > 2.5 && (idle % 7) > 5.6) { legs[3].rotation.x = -1.4 + Math.sin(t * 40) * 0.35; head.rotation.z = 0.35; } else head.rotation.z = 0;
    head.rotation.x = !a.grounded ? -0.2 : a.chitter < 0.4 ? -0.35 : moving ? Math.sin(gait * 2 + 0.6) * 0.06 * k : 0; // a little nod each step
    ears.forEach((e) => (e.rotation.x = a.sprint ? -0.5 : a.chitter < 0.5 ? 0.3 : Math.sin(t * 2.1) * 0.06));
    // Tail: a damped spring chasing the body's motion.
    const target = (a.speed > 0.05 ? Math.sin(gait) * 0.45 : Math.sin(t * 1.7) * 0.2) - a.turn * 0.3;
    swayV += (target - sway) * 0.25; swayV *= 0.75; sway += swayV;
    tail.forEach((sg, i) => {
      sg.rotation.y = sway * (0.5 + i * 0.15);
      sg.rotation.x = sg.userData.restX + (i === 0 ? (1 - sy) * 1.2 + (a.climbing ? 0.6 : 0) : (sy - 1) * 0.4);
    });
    // Face: blink now and then, glance into turns, set the jaw when sprinting or jumping, shock when falling.
    let face: CelFace = "normal", mouth: CelMouth = "w";
    if (a.chitter < 0.6) { face = "happy"; mouth = "grin"; }
    else if (a.climbing) { face = "set"; mouth = "smirk"; }
    else if (!a.grounded && a.vy < -3) { face = "shock"; mouth = "o"; }
    else if (!a.grounded) { face = "set"; mouth = "o"; }
    else if (a.land < 0.2) { face = "shock"; mouth = "o"; }
    else if (a.holding) { face = "happy"; mouth = "smirk"; }
    else if (a.sprint && a.speed > 0.3) { face = "set"; mouth = "grin"; }
    else if (Math.abs(a.turn) > 1) face = a.turn > 0 ? "lookL" : "lookR";
    else if (a.speed > 0.05) mouth = "smirk";
    else if ((t + player * 1.3) % 3.4 < 0.12) face = "blink";
    if (a.caught) {
      // Dangling: legs hang, tail droops, a little wriggle.
      legs.forEach((l, i) => (l.rotation.x = 0.5 + Math.sin(t * 14 + i) * 0.25));
      body.rotation.x = 0.3; body.rotation.z = Math.sin(t * 9) * 0.15;
      face = "shock"; mouth = "o";
    } else body.rotation.z = 0;
    if (a.stun) { face = "blink"; mouth = "w"; body.rotation.z = Math.sin(t * 5) * 0.12; }
    faceMat.map = faceTex![face];
    mouthMat.map = mouthTex![mouth];
  };
  return root;
}

// ---------- painted sky ----------

function cloudTexture() {
  return canvasTex(512, 256, (g) => {
    const x = 256, y = 140, s = 70;
    const lobes = [[-1.2, 0.2, 0.55], [-0.5, -0.25, 0.75], [0.3, -0.35, 0.85], [1.1, 0.05, 0.6], [0.2, 0.25, 0.7], [-0.6, 0.3, 0.6]];
    g.fillStyle = "#c9cdf4";
    for (const [lx, ly, r] of lobes) { g.beginPath(); g.arc(x + lx * s, y + ly * s + s * 0.12, r * s, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = "#ffffff";
    for (const [lx, ly, r] of lobes) { g.beginPath(); g.arc(x + lx * s, y + ly * s, r * s, 0, Math.PI * 2); g.fill(); }
    g.save(); g.beginPath(); g.rect(x - 3 * s, y + 0.55 * s, 6 * s, 2 * s); g.clip();
    g.fillStyle = "#c9cdf4"; for (const [lx, ly, r] of lobes) { g.beginPath(); g.arc(x + lx * s, y + ly * s + s * 0.12, r * s, 0, Math.PI * 2); g.fill(); }
    g.restore();
    g.strokeStyle = "#b5bcf0"; g.lineWidth = s * 0.1; g.lineCap = "round"; g.beginPath();
    for (let a = 0; a < Math.PI * 3.2; a += 0.2) { const rr = s * 0.07 * a; const px = x + 0.2 * s + Math.cos(a) * rr * 0.7, py = y - 0.1 * s + Math.sin(a) * rr * 0.5; if (a === 0) g.moveTo(px, py); else g.lineTo(px, py); }
    g.stroke();
  });
}

/** A sky dome of stepped colour bands plus flat curly clouds, recoloured from the time of day. */
export function makeCelSky() {
  const group = new THREE.Group();
  const uniforms = { top: { value: new THREE.Color() }, horizon: { value: new THREE.Color() } };
  const dome = new THREE.Mesh(new THREE.SphereGeometry(90, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms,
    vertexShader: "varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `uniform vec3 top; uniform vec3 horizon; varying vec3 vP;
      void main(){
        float h = clamp(normalize(vP).y * 1.6, 0.0, 1.0);
        float band = floor(h * 6.0) / 5.0; // six hard bands, like a painted backdrop
        gl_FragColor = vec4(mix(horizon, top, clamp(band, 0.0, 1.0)), 1.0);
      }`,
  }));
  dome.renderOrder = -10;
  group.add(dome);
  const tex = cloudTexture();
  const cloudMat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, fog: false });
  const clouds: THREE.Mesh[] = [];
  const spots = [[0.2, 18, 1.1], [1.1, 24, 0.8], [1.9, 15, 1.3], [2.8, 21, 0.9], [3.6, 17, 1.2], [4.5, 26, 0.7], [5.4, 19, 1.0]];
  for (const [a, y, s] of spots) {
    const c = new THREE.Mesh(new THREE.PlaneGeometry(36 * s, 18 * s), cloudMat);
    c.position.set(Math.sin(a) * 80, y, Math.cos(a) * 80);
    c.lookAt(0, y, 0);
    c.renderOrder = -9;
    group.add(c);
    clouds.push(c);
  }
  const white = new THREE.Color(0xffffff);
  return {
    group,
    update(L: Light, camera: THREE.Camera, t: number) {
      group.position.copy(camera.position);
      const sky = new THREE.Color(L.sky);
      uniforms.horizon.value.copy(sky).lerp(white, 0.35 * (1 - L.lamps));
      uniforms.top.value.copy(sky).offsetHSL(0, 0.2, -0.28 - 0.1 * L.lamps);
      cloudMat.color.copy(new THREE.Color(L.hemiSky)).lerp(white, 0.6 * (1 - L.lamps)).multiplyScalar(0.55 + 0.45 * (1 - L.lamps));
      group.rotation.y = t * 0.004; // clouds drift slowly
    },
  };
}

// ---------- human faces (guests and Officer Barb) ----------

export type HumanFace = "normal" | "blink" | "squint" | "shock" | "yell" | "happy" | "chew";
const humanFaceCache = new Map<number, Record<HumanFace, THREE.Texture>>();

function humanFaces(browHex: number): Record<HumanFace, THREE.Texture> {
  const hit = humanFaceCache.get(browHex);
  if (hit) return hit;
  const browCol = `#${new THREE.Color(browHex).multiplyScalar(0.8).getHexString()}`;
  const ink = "#15152a", mouthCol = "#6a2a1a", inside = "#3a0f1a";
  const E = (g: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, pr: number, px = 0, py = 0) => {
    ell(g, x, y, rx, ry, "#ffffff");
    g.save(); g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.clip();
    ell(g, x + px, y + py, pr * 0.85, pr, ink); ell(g, x + px - pr * 0.3, y + py - pr * 0.35, pr * 0.3, pr * 0.3, "#fff");
    g.restore();
    g.strokeStyle = ink; g.lineWidth = 5; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.stroke();
  };
  const brow = (g: CanvasRenderingContext2D, x: number, y: number, rot: number, w = 58) => {
    g.save(); g.translate(x, y); g.rotate(rot); g.fillStyle = browCol; g.beginPath(); g.roundRect(-w / 2, -8, w, 16, 8); g.fill(); g.restore();
  };
  const L = 128, R = 256, Y = 128;
  const smile = (g: CanvasRenderingContext2D) => curve(g, 9, mouthCol, [160, 214, 192, 236, 224, 214]);
  const draws: Record<HumanFace, (g: CanvasRenderingContext2D) => void> = {
    normal: (g) => { E(g, L, Y, 24, 32, 14, 2, 4); E(g, R, Y, 24, 32, 14, 2, 4); brow(g, L, 78, 0.1); brow(g, R, 78, -0.1); smile(g); },
    blink: (g) => { curve(g, 8, ink, [L - 24, Y + 4, L, Y + 14, L + 24, Y + 4]); curve(g, 8, ink, [R - 24, Y + 4, R, Y + 14, R + 24, Y + 4]); brow(g, L, 84, 0.1); brow(g, R, 84, -0.1); smile(g); },
    squint: (g) => {
      ell(g, L, Y + 6, 26, 8, "#ffffff"); ell(g, L + 8, Y + 6, 7, 7, ink);
      g.strokeStyle = ink; g.lineWidth = 5; g.beginPath(); g.ellipse(L, Y + 6, 26, 8, 0, 0, Math.PI * 2); g.stroke();
      E(g, R, Y - 2, 26, 34, 12, 8, 2);
      brow(g, L, 96, 0.3, 62); brow(g, R, 58, -0.35, 58);
      curve(g, 9, mouthCol, [156, 226, 200, 222, 236, 210]);
    },
    shock: (g) => {
      E(g, L - 6, Y - 8, 40, 54, 8); E(g, R + 6, Y - 8, 40, 54, 8);
      brow(g, L - 6, 34, 0.25, 54); brow(g, R + 6, 34, -0.25, 54);
      ell(g, 192, 238, 28, 34, inside); g.strokeStyle = ink; g.lineWidth = 5; g.beginPath(); g.ellipse(192, 238, 28, 34, 0, 0, Math.PI * 2); g.stroke();
    },
    yell: (g) => {
      E(g, L, Y + 2, 26, 28, 12, 6, 2); E(g, R, Y + 2, 26, 28, 12, -6, 2);
      brow(g, L + 4, 88, 0.5, 66); brow(g, R - 4, 88, -0.5, 66);
      g.fillStyle = inside; g.beginPath(); g.roundRect(140, 200, 104, 60, 24); g.fill();
      g.fillStyle = "#ffffff"; g.fillRect(152, 200, 80, 12);
      g.strokeStyle = ink; g.lineWidth = 5; g.beginPath(); g.roundRect(140, 200, 104, 60, 24); g.stroke();
    },
    happy: (g) => {
      curve(g, 9, ink, [L - 24, Y + 8, L, Y - 12, L + 24, Y + 8]); curve(g, 9, ink, [R - 24, Y + 8, R, Y - 12, R + 24, Y + 8]);
      brow(g, L, 76, 0.05); brow(g, R, 76, -0.05);
      g.fillStyle = inside; g.beginPath(); g.moveTo(150, 206); g.quadraticCurveTo(192, 270, 234, 206); g.closePath(); g.fill();
    },
    chew: (g) => { E(g, L, Y, 24, 30, 13, 0, 6); E(g, R, Y, 24, 30, 13, 0, 6); brow(g, L, 80, 0.1); brow(g, R, 80, -0.1); ell(g, 192, 226, 30, 14, inside); },
  };
  const out = {} as Record<HumanFace, THREE.Texture>;
  for (const k of Object.keys(draws) as HumanFace[]) out[k] = canvasTex(384, 288, draws[k]);
  humanFaceCache.set(browHex, out);
  return out;
}

/** A face decal for a person's head sphere of radius r; set() swaps the expression. */
export function humanFaceDecal(r: number, browHex: number) {
  const faces = humanFaces(browHex);
  const mat = decalMat(faces.normal);
  const mesh = new THREE.Mesh(decalGeo(r * 1.01, 2.0, 0.95, 2.35), mat);
  mesh.userData.noOutline = true;
  let cur: HumanFace = "normal";
  return { mesh, set(f: HumanFace) { if (f !== cur) { cur = f; mat.map = faces[f]; } } };
}
