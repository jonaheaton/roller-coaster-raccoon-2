// MINIATURE DIORAMA (model-railway scale, tilt-shift photography, Tiny Glade):
// a photo of a real hand-built model park on a baseboard. Painted resin figurines
// with glossy enamel and tiny paint flaws, a scale-model kiosk with a printed SNACKS
// sign, static-grass flock, foam/lichen trees, a gravel path, a painted sky board at
// the back edge of the baseboard, warm studio lamps, AgX tone mapping and a strong
// tilt-shift blur. Motion is realistic (a real raccoon gait with IK-planted paws, a
// natural hop, a natural double-take) but the figures are stepped at 15 fps with a
// hair of hand-placed jitter, while the camera drifts smoothly.
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";
import type { Pose, SampleStyle, StandRig } from "./types";
import { LOOP, guardPose, raccoonPose } from "./stage";
import { hash } from "./anim";
import { mk, pivot, canvasTex } from "./kit";

const FPS = 15;
const COUNTER = 1.01;
const stepT = (t: number) => Math.floor(t * FPS + 1e-6) / FPS;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const sm = (u: number) => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };

// ---------- textures ----------
function noise2(x: number, y: number, seed = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const h = (a: number, b: number) => hash(a * 157.31 + b * 31.7 + seed * 11.3);
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const fbm = (x: number, y: number, seed = 0) => noise2(x, y, seed) * 0.55 + noise2(x * 2.1, y * 2.1, seed + 3) * 0.3 + noise2(x * 4.3, y * 4.3, seed + 7) * 0.15;

function pixelTex(w: number, h: number, f: (x: number, y: number) => [number, number, number], repeat = true, srgb = true) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const g = c.getContext("2d")!;
  const img = g.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [r, gg, b] = f(x, y);
    const i = (y * w + x) * 4;
    img.data[i] = r; img.data[i + 1] = gg; img.data[i + 2] = b; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

let _paint: THREE.Texture | null = null, _rough: THREE.Texture | null = null, _brush: THREE.Texture | null = null;
/** Hand-painted enamel: faint mottling and a few specks where the brush missed. */
const paintMap = () => _paint ??= pixelTex(128, 128, (x, y) => {
  let v = 236 + fbm(x / 9, y / 9, 1) * 19;
  if (hash(x * 13.1 + y * 7.7) > 0.996) v -= 70;
  return [v, v, v];
});
/** Gloss varies: thicker enamel shines, thinner areas go satin. */
const roughMap = () => _rough ??= pixelTex(128, 128, (x, y) => {
  const v = 120 + fbm(x / 14, y / 14, 5) * 135;
  return [v, v, v];
}, true, false);
/** Drybrushed fur strokes for the raccoon figure. */
const brushMap = () => _brush ??= canvasTex(256, 256, (g) => {
  g.fillStyle = "#e6e6e6"; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 900; i++) {
    const x = hash(i) * 256, y = hash(i + 0.5) * 256, l = 4 + hash(i + 0.3) * 8;
    const v = hash(i + 0.7) > 0.5 ? 255 : 150;
    g.strokeStyle = `rgba(${v},${v},${v},0.5)`; g.lineWidth = 1;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + (hash(i + 0.9) - 0.5) * 2, y + l); g.stroke();
  }
}, true);

const matCache = new Map<string, THREE.MeshStandardMaterial>();
/** Enamel paint on resin: slightly glossy, mottled, with tiny imperfections. */
function enamel(color: number, rough = 0.42, fur = false) {
  const k = `${color}-${rough}-${fur}`;
  if (!matCache.has(k)) matCache.set(k, new THREE.MeshStandardMaterial({
    color, roughness: rough, metalness: 0, map: fur ? brushMap() : paintMap(), roughnessMap: roughMap(),
    bumpMap: fur ? brushMap() : roughMap(), bumpScale: fur ? 0.6 : 0.15, envMapIntensity: 1.0,
  }));
  return matCache.get(k)!;
}
const matte = (color: number, rough = 0.9) => enamel(color, rough);

const S = (r: number, w = 20, h = 14) => new THREE.SphereGeometry(r, w, h);
const cap = (r: number, l: number) => new THREE.CapsuleGeometry(r, l, 4, 12);

// ---------- two-bone IK in the leg's sagittal plane ----------
type Leg = { hip: THREE.Group; knee: THREE.Group; a: number; b: number; bend: 1 | -1; height: number };
/** Put the paw at (forward dz, height lift) relative to straight below the hip at rest. */
function solveLeg(l: Leg, dz: number, ty: number) {
  const d = clamp(Math.hypot(dz, ty), 0.05, l.a + l.b - 1e-3);
  const base = Math.atan2(dz, -ty);
  const alpha = Math.acos(clamp((l.a * l.a + d * d - l.b * l.b) / (2 * l.a * d), -1, 1));
  const beta = Math.PI - Math.acos(clamp((l.a * l.a + l.b * l.b - d * d) / (2 * l.a * l.b), -1, 1));
  l.hip.rotation.x = -base + l.bend * alpha;
  l.knee.rotation.x = -l.bend * beta;
}

// ---------- the raccoon figurine ----------
function raccoon() {
  const root = new THREE.Group();
  root.scale.setScalar(1.15);
  const body = pivot(root, 0, 0.38, 0); // pitch pivot
  const grey = enamel(0x6e6b6c, 0.48, true), pale = enamel(0xe2ddd2, 0.45, true), dark = enamel(0x1c1917, 0.34, true);
  const black = enamel(0x0c0b0c, 0.12);
  const o = -0.38;
  // Hunched raccoon body: haunches higher and heavier than the shoulders.
  mk(body, S(0.22), grey, 0, 0.44 + o, -0.22).scale.set(1, 0.95, 1.15);
  mk(body, S(0.2), grey, 0, 0.41 + o, -0.02).scale.set(0.98, 0.88, 1.4);
  mk(body, S(0.16), grey, 0, 0.37 + o, 0.2).scale.set(1, 1, 1.1);
  mk(body, S(0.13), pale, 0, 0.3 + o, 0.12).scale.set(0.9, 0.7, 1.3); // lighter belly
  mk(body, S(0.1), grey, 0, 0.42 + o, 0.33).scale.set(0.9, 0.9, 1.1); // neck
  const head = pivot(body, 0, 0.43 + o, 0.35);
  mk(head, S(0.12), grey, 0, 0.03, 0.07).scale.set(1.05, 0.9, 1);
  const snout = mk(head, new THREE.ConeGeometry(0.055, 0.13, 14), pale, 0, -0.01, 0.2);
  snout.rotation.x = Math.PI / 2;
  mk(head, S(0.022), black, 0, -0.005, 0.265);
  // The mask: two dark eye patches joined by a bridge, with white brows and cheeks.
  for (const s of [-1, 1]) {
    const patch = mk(head, S(0.07), dark, s * 0.058, 0.035, 0.145);
    patch.scale.set(1.25, 0.6, 0.6); patch.rotation.z = s * 0.25;
    mk(head, S(0.016, 10, 8), black, s * 0.056, 0.045, 0.18, false);
    mk(head, S(0.04), pale, s * 0.05, 0.085, 0.14).scale.set(1.2, 0.35, 0.6);
    mk(head, S(0.045), pale, s * 0.085, -0.02, 0.12).scale.set(0.8, 0.8, 1);
    const ear = pivot(head, s * 0.075, 0.12, 0.02);
    ear.rotation.z = -s * 0.3;
    mk(ear, S(0.045), pale, 0, 0.02, -0.004).scale.set(1, 1.1, 0.4);
    mk(ear, S(0.04), grey, 0, 0.018, 0.003).scale.set(1, 1.05, 0.42);
  }
  mk(head, S(0.05), dark, 0, 0.05, 0.17).scale.set(0.5, 0.5, 0.6); // bridge
  const mouth = pivot(head, 0, -0.06, 0.2);
  mouth.rotation.y = -Math.PI / 2;
  // Legs: thigh + shin with dark lower legs and plantigrade paws.
  const legs: Leg[] = [];
  for (const [x, z, h] of [[0.1, 0.22, 0.34], [-0.1, 0.22, 0.34], [0.12, -0.26, 0.4], [-0.12, -0.26, 0.4]] as const) {
    const front = z > 0;
    const hipP = pivot(body, x, h + o, z);
    const a = front ? 0.18 : 0.21, b = front ? 0.17 : 0.2;
    mk(hipP, cap(front ? 0.055 : 0.075, a * 0.6), grey, 0, -a / 2, 0);
    const knee = pivot(hipP, 0, -a, 0);
    mk(knee, cap(0.038, b * 0.75), dark, 0, -b / 2, 0);
    mk(knee, S(0.04), dark, 0, -b + 0.012, 0.03).scale.set(1, 0.45, front ? 1.3 : 1.8);
    legs.push({ hip: hipP, knee, a, b, bend: front ? 1 : -1, height: h });
  }
  // Bushy ringed tail.
  const tail: THREE.Group[] = [];
  let parent: THREE.Object3D = pivot(body, 0, 0.45 + o, -0.44);
  for (let i = 0; i < 7; i++) {
    const seg = pivot(parent, 0, 0, i === 0 ? 0 : -0.075);
    const r = 0.06 + Math.sin((i / 6) * Math.PI * 0.8) * 0.03 - (i === 6 ? 0.012 : 0);
    mk(seg, S(r, 14, 10), i % 2 ? dark : grey, 0, 0, -0.04).scale.set(1, 1, 1.15);
    tail.push(seg);
    parent = seg;
  }
  const smooth = { pitch: 0 };

  function pose(_p: Pose, t: number) {
    const q = stepT(t), f = Math.round(q * FPS), lt = q % LOOP;
    const p = raccoonPose(lt, COUNTER);
    const n = raccoonPose(Math.min(lt + 1 / 30, LOOP - 1e-3), COUNTER);
    const vh = Math.hypot(n.x - p.x, n.z - p.z) * 30, vy = (n.y - p.y) * 30;
    root.visible = p.x > -8.2;
    const jit = (k: number) => (hash(f * 3.17 + k) - 0.5) * 0.012; // hands-on posing jitter
    root.position.set(p.x + jit(1), p.y, p.z + jit(2));
    root.rotation.y = p.facing + jit(3) * 2;
    let crouch = 0, pitch = 0, headPitch = 0, headY = 0.43 + o, headZ = 0.35, tailLift = 0, tailSway = 0.15, tailPh = lt * 2;
    head.rotation.y = p.look;
    if (p.gait === "sneak" || p.gait === "run") {
      const run = p.gait === "run";
      // Lateral-sequence walk (LH, LF, RH, RF) when sneaking; half-bound when running.
      const freq = run ? 3.4 : 2.0, D = run ? 0.4 : 0.66;
      const stride = (vh * D) / freq, lift = run ? 0.09 : 0.045;
      const ph = lt * freq;
      const off = run ? [0.5, 0.6, 0, 0.1] : [0.25, 0.75, 0, 0.5];
      crouch = run ? 0.02 : 0.085;
      legs.forEach((l, i) => {
        const u = (((ph + off[i]) % 1) + 1) % 1;
        let dz: number, up = 0;
        if (u < D) dz = (stride / 2) * (1 - (2 * u) / D);
        else { const s = (u - D) / (1 - D); dz = (stride / 2) * (-1 + 2 * sm(s)); up = lift * Math.sin(Math.PI * s); }
        solveLeg(l, dz, -(l.height - crouch) + up);
      });
      const c = ph * Math.PI * 2;
      pitch = run ? Math.sin(c) * 0.09 + 0.04 : 0.1;
      body.position.y = 0.38 - crouch + (run ? Math.abs(Math.sin(c)) * 0.035 : Math.abs(Math.sin(c * 2)) * 0.008);
      body.rotation.z = run ? 0 : Math.sin(c) * 0.03;
      headPitch = run ? -0.05 : 0.3; headY += run ? 0.02 : -0.04; headZ += run ? 0.02 : 0.03;
      tailLift = run ? 0.35 : 0.05; tailSway = run ? 0.12 : 0.22; tailPh = c;
    } else if (p.gait === "hop") {
      const k = clamp(vy / 2.2, -1, 1);
      pitch = clamp(-Math.atan2(vy, Math.max(vh, 0.5)) * 0.55, -0.55, 0.55);
      legs.forEach((l, i) => {
        const front = i < 2;
        let dz = 0, up = 0;
        if (k > 0) { if (front) { dz = 0.06; up = 0.15 * k; } else { dz = -0.18 * k; up = 0; } }
        else { if (front) { dz = 0.14 * -k; up = 0; } else { dz = 0.06; up = 0.12 * -k; } }
        if (p.hop > 0.88) { const s = (p.hop - 0.88) / 0.12; dz *= 1 - s; up *= 1 - s; crouch = 0.07 * Math.sin(s * Math.PI); }
        solveLeg(l, dz, -(l.height - crouch) + up);
      });
      body.position.y = 0.38 - crouch;
      body.rotation.z = 0;
      headPitch = -pitch * 0.6; tailLift = 0.25 * k + 0.1; tailSway = 0.05;
    } else {
      // Standing / crouched: on the ground, a gathering crouch before the jump.
      const onGround = p.y < 0.01;
      const gather = onGround && lt > 2.78 && lt < 3.0 ? sm((lt - 2.78) / 0.15) : 0;
      crouch = onGround && lt > 2.2 && lt < 3.0 ? 0.07 + gather * 0.06 : 0.01;
      let frontDip = 0;
      if (!onGround && lt < 3.9) { // bending down to grab the corn dog
        const u = sm((lt - 3.6) / 0.15) * (1 - sm((lt - 3.82) / 0.12));
        headPitch = 0.75 * u; frontDip = 0.07 * u; headZ += 0.04 * u;
      }
      legs.forEach((l, i) => solveLeg(l, i < 2 ? 0.02 : -0.02 - gather * 0.04, -(l.height - crouch - (i < 2 ? frontDip : 0) + (i >= 2 ? gather * 0.03 : 0))));
      body.position.y = 0.38 - crouch;
      pitch = frontDip * 1.2 - gather * 0.12;
      body.rotation.z = 0;
      if (lt > 4.1 && lt < 4.3) headPitch = -0.15; // freeze, eyes on the guard
      tailLift = 0.05 - gather * 0.1;
    }
    smooth.pitch = pitch;
    body.rotation.x = smooth.pitch;
    head.rotation.x = headPitch - pitch * 0.5;
    head.position.set(0, headY, headZ);
    tail.forEach((s, i) => {
      s.rotation.x = i === 0 ? 0.5 - tailLift : -0.08 + (i > 3 ? -0.03 : 0);
      s.rotation.y = Math.sin(tailPh - i * 0.55) * tailSway * (0.5 + i * 0.12);
    });
  }
  return { group: root, mouth, pose };
}

// ---------- human figurines (guard and guests) ----------
type Person = {
  root: THREE.Group; hips: THREE.Group; torso: THREE.Group; head: THREE.Group; cap?: THREE.Group;
  legs: { thigh: THREE.Group; knee: THREE.Group }[]; arms: { sh: THREE.Group; el: THREE.Group }[];
};
function person(o: { shirt: number; pants: number; skin: number; hair: number; shoes: number; guard?: boolean; scale?: number; skirt?: boolean }): Person {
  const root = new THREE.Group();
  const shirt = enamel(o.shirt, 0.5), pants = enamel(o.pants, 0.55), skin = enamel(o.skin, 0.38), hair = enamel(o.hair, 0.5), shoe = enamel(o.shoes, 0.18);
  const hips = pivot(root, 0, 0.94, 0);
  mk(hips, S(0.17), pants, 0, 0.02, 0).scale.set(1.05, 0.75, 0.72);
  const legs: Person["legs"] = [];
  for (const s of [1, -1]) {
    const thigh = pivot(hips, s * 0.085, 0, 0);
    mk(thigh, cap(0.07, 0.3), pants, 0, -0.22, 0);
    const knee = pivot(thigh, 0, -0.46, 0);
    mk(knee, cap(0.055, 0.3), pants, 0, -0.2, 0);
    mk(knee, new THREE.BoxGeometry(0.085, 0.06, 0.2), shoe, 0, -0.44, 0.04);
    legs.push({ thigh, knee });
  }
  if (o.skirt) mk(hips, new THREE.CylinderGeometry(0.16, 0.24, 0.4, 16), pants, 0, -0.14, 0);
  const torso = pivot(hips, 0, 0.04, 0);
  mk(torso, cap(0.165, 0.28), shirt, 0, 0.3, 0).scale.set(1.12, 1, 0.74);
  const arms: Person["arms"] = [];
  for (const s of [1, -1]) {
    const sh = pivot(torso, s * 0.215, 0.52, 0);
    mk(sh, cap(0.052, 0.2), shirt, 0, -0.14, 0);
    const el = pivot(sh, 0, -0.29, 0);
    mk(el, cap(0.045, 0.18), o.guard ? shirt : skin, 0, -0.12, 0);
    mk(el, S(0.048), skin, 0, -0.27, 0.005).scale.set(0.8, 1.1, 0.9);
    arms.push({ sh, el });
  }
  mk(torso, new THREE.CylinderGeometry(0.048, 0.05, 0.08, 10), skin, 0, 0.6, 0);
  const head = pivot(torso, 0, 0.62, 0);
  mk(head, S(0.105), skin, 0, 0.11, 0).scale.set(0.92, 1.12, 1);
  mk(head, S(0.11), hair, 0, 0.14, -0.022).scale.set(0.95, 1.05, 0.95);
  mk(head, S(0.016, 8, 6), skin, 0, 0.1, 0.103, false);
  for (const s of [1, -1]) {
    mk(head, S(0.011, 8, 6), enamel(0x1a1412, 0.15), s * 0.037, 0.13, 0.092, false);
    mk(head, S(0.02, 8, 6), skin, s * 0.098, 0.11, 0, false).scale.set(0.5, 1, 0.8);
  }
  const P: Person = { root, hips, torso, head, legs, arms };
  if (o.guard) {
    const navy = enamel(0x1d2a4a, 0.45), black = enamel(0x111114, 0.15), gold = new THREE.MeshStandardMaterial({ color: 0xd9a63a, metalness: 0.9, roughness: 0.3 });
    mk(hips, new THREE.CylinderGeometry(0.17, 0.17, 0.05, 18), black, 0, 0.08, 0).scale.set(1.08, 1, 0.78);
    mk(hips, new THREE.BoxGeometry(0.045, 0.035, 0.02), gold, 0, 0.08, 0.135, false);
    mk(hips, new THREE.BoxGeometry(0.05, 0.08, 0.05), black, -0.17, 0.02, 0.02, false); // radio holster
    mk(torso, new THREE.BoxGeometry(0.04, 0.05, 0.015), gold, 0.08, 0.44, 0.125, false); // badge
    mk(torso, new THREE.BoxGeometry(0.07, 0.012, 0.015), enamel(0xe8e4d8, 0.5), -0.08, 0.45, 0.126, false); // name tag
    mk(torso, new THREE.BoxGeometry(0.006, 0.3, 0.012), enamel(0x15203a, 0.4), 0, 0.3, 0.127, false); // placket
    for (const s of [1, -1]) mk(torso, new THREE.BoxGeometry(0.1, 0.02, 0.1), navy, s * 0.17, 0.555, 0, false); // epaulettes
    const c = pivot(head, 0, 0.2, 0.005);
    c.rotation.x = -0.06;
    mk(c, new THREE.CylinderGeometry(0.112, 0.104, 0.075, 22), navy, 0, 0.03, 0);
    mk(c, new THREE.CylinderGeometry(0.122, 0.122, 0.022, 22), navy, 0, 0.075, 0.006);
    const visor = mk(c, new THREE.CylinderGeometry(0.1, 0.1, 0.012, 20, 1, false, -Math.PI / 2, Math.PI), black, 0, 0.0, 0.055);
    visor.rotation.x = 0.12; visor.scale.set(1, 1, 0.8);
    mk(c, new THREE.CylinderGeometry(0.113, 0.113, 0.018, 22), black, 0, 0.0, 0);
    mk(c, new THREE.BoxGeometry(0.035, 0.035, 0.01), gold, 0, 0.045, 0.112, false);
    P.cap = c;
  }
  root.scale.setScalar(o.scale ?? 1);
  return P;
}

function standPose(P: Person) {
  P.hips.position.y = 0.94; P.hips.rotation.set(0, 0, 0); P.torso.rotation.set(0, 0, 0); P.head.rotation.set(0, 0, 0);
  P.legs.forEach((l) => { l.thigh.rotation.set(0, 0, 0); l.knee.rotation.set(0, 0, 0); });
  P.arms.forEach((a, i) => { a.sh.rotation.set(0.05, 0, (i ? -1 : 1) * 0.08); a.el.rotation.set(-0.15, 0, 0); });
}

function guard() {
  const P = person({ shirt: 0x26365c, pants: 0x1a2440, skin: 0xd9a07c, hair: 0x3b2a1e, shoes: 0x0e0e10, guard: true });
  function pose(_p: Pose, t: number) {
    const q = stepT(t), f = Math.round(q * FPS), lt = q % LOOP;
    const p = guardPose(lt);
    const jit = (k: number) => (hash(f * 5.31 + k) - 0.5) * 0.012;
    P.root.position.set(p.x + jit(1), 0, p.z + jit(2));
    P.root.rotation.y = p.facing + jit(3) * 1.5;
    standPose(P);
    const [L, R] = P.legs, [AL, AR] = P.arms;
    if (p.gait === "walk" || p.gait === "lunge") {
      const run = p.gait === "lunge";
      const c = lt * (run ? 1.55 : 0.9) * Math.PI * 2;
      const A = run ? 0.7 : 0.4;
      [L, R].forEach((l, i) => {
        const ph = c + i * Math.PI;
        l.thigh.rotation.x = -A * Math.sin(ph) - (run ? 0.2 : 0);
        l.knee.rotation.x = (run ? 1.5 : 0.85) * Math.pow(Math.max(0, Math.cos(ph)), 1.6) + 0.06;
      });
      P.hips.position.y = 0.94 + (run ? 0.04 * Math.abs(Math.cos(c)) - 0.04 : 0.018 * Math.cos(2 * c) - 0.01);
      P.hips.rotation.z = 0.035 * Math.sin(c);
      P.hips.rotation.y = 0.07 * Math.sin(c);
      P.torso.rotation.y = -0.1 * Math.sin(c);
      if (run) {
        P.hips.rotation.x = 0.12; P.torso.rotation.x = 0.22;
        AR.sh.rotation.set(-1.35, 0, -0.08); AR.el.rotation.x = -0.15; // reaching for the thief
        AL.sh.rotation.x = 0.6 * Math.sin(c); AL.el.rotation.x = -1.3;
        P.head.rotation.x = -0.25;
      } else {
        AL.sh.rotation.x = 0.32 * Math.sin(c); AR.sh.rotation.x = -0.32 * Math.sin(c);
        AL.el.rotation.x = -0.2 - 0.15 * Math.max(0, -Math.sin(c)); AR.el.rotation.x = -0.2 - 0.15 * Math.max(0, Math.sin(c));
      }
    } else if (p.gait === "look") {
      // Weight on one leg, thumb in the belt, head scanning.
      const a = p.alertAge;
      L.knee.rotation.x = 0.12; L.thigh.rotation.x = -0.06; P.hips.rotation.z = -0.03; P.hips.position.y = 0.935;
      if (p.alert === 1) {
        const settle = sm(a / 0.3);
        P.head.rotation.y = p.look * 0.85;
        P.torso.rotation.y = p.look * 0.2;
        P.head.rotation.z = 0.08 * settle;
        P.head.rotation.x = 0.06 * settle;
        AR.sh.rotation.set(0.15, 0, -0.42 * settle); AR.el.rotation.x = -1.35 * settle; // hand on belt
        AL.sh.rotation.x = 0.05;
      } else {
        // Double-take: a beat of "wait...", head snaps round ahead of the body,
        // a small startled straightening, then he leans in to give chase.
        const target = -2.4;
        const lead = a < 0.08 ? 0 : sm((a - 0.08) / 0.1);
        const prevLook = Math.sin(1.5 * 3.2) * 0.8 * 0.85;
        P.head.rotation.y = prevLook * (1 - lead) + clamp(target - p.facing, -1.1, 1.1) * lead;
        P.torso.rotation.y = clamp(target - p.facing, -1, 1) * 0.3 * lead;
        const startle = Math.sin(clamp((a - 0.1) / 0.45, 0, 1) * Math.PI);
        P.torso.rotation.x = -0.1 * startle + 0.14 * sm((a - 0.55) / 0.3);
        P.head.rotation.x = -0.08 * startle;
        P.hips.position.y = 0.935 - 0.025 * sm((a - 0.55) / 0.3);
        L.knee.rotation.x = 0.12 + 0.12 * sm((a - 0.55) / 0.3); R.knee.rotation.x = 0.1 * sm((a - 0.55) / 0.3);
        AL.sh.rotation.set(-0.2 * startle, 0, 0.25 * startle + 0.08); AR.sh.rotation.set(-0.25 * startle, 0, -0.25 * startle - 0.08);
        AL.el.rotation.x = -0.5 * startle - 0.15; AR.el.rotation.x = -0.6 * startle - 0.15;
        if (P.cap) P.cap.position.y = 0.2;
      }
    }
  }
  return { group: P.root, pose };
}

// ---------- the scale-model kiosk ----------
function stand(): StandRig {
  const g = new THREE.Group();
  const clap = canvasTex(256, 256, (c) => {
    c.fillStyle = "#efe6d2"; c.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 16) {
      c.fillStyle = "rgba(90,70,50,0.28)"; c.fillRect(0, y + 14, 256, 2);
      c.fillStyle = "rgba(255,255,255,0.35)"; c.fillRect(0, y, 256, 2);
    }
  }, true);
  clap.repeat.set(3, 2);
  const siding = new THREE.MeshStandardMaterial({ color: 0xffffff, map: clap, roughness: 0.62, roughnessMap: roughMap() });
  const red = enamel(0xb8322a, 0.32), white = enamel(0xf3efe6, 0.35), green = enamel(0x24553f, 0.35), wood = matte(0x9a6a40, 0.7);
  mk(g, new THREE.BoxGeometry(3.3, 0.07, 2.3), matte(0xb9b2a4, 0.85), 0, 0.035, 0.15); // concrete pad
  mk(g, new THREE.BoxGeometry(2.8, 2.7, 1.2), siding, 0, 1.35, -0.45);
  mk(g, new THREE.BoxGeometry(2.0, 1.0, 0.04), enamel(0x1b1712, 0.2), 0, 1.65, 0.16); // service window (dark interior)
  for (const x of [-1.0, 1.0]) mk(g, new THREE.BoxGeometry(0.06, 1.1, 0.07), green, x, 1.65, 0.17);
  mk(g, new THREE.BoxGeometry(2.1, 0.06, 0.07), green, 0, 2.18, 0.17);
  // Shelves of tiny jars and cups glimpsed inside.
  for (let i = 0; i < 9; i++) mk(g, new THREE.CylinderGeometry(0.04, 0.04, 0.1, 8), enamel([0xd9a23a, 0xc0392b, 0xf2f0ea][i % 3], 0.3), -0.8 + i * 0.2, 1.72, 0.12, false);
  mk(g, new THREE.BoxGeometry(1.9, 0.02, 0.1), wood, 0, 1.66, 0.12, false);
  // Counter cabinet with painted panels and a laminate top.
  mk(g, new THREE.BoxGeometry(2.9, 0.92, 0.62), red, 0, 0.5, 0.75);
  for (let i = 0; i < 4; i++) mk(g, new THREE.BoxGeometry(0.58, 0.55, 0.02), white, -1.04 + i * 0.69, 0.52, 1.07, false);
  for (let i = 0; i < 4; i++) mk(g, new THREE.BoxGeometry(0.5, 0.47, 0.02), red, -1.04 + i * 0.69, 0.52, 1.08, false);
  mk(g, new THREE.BoxGeometry(3.0, 0.06, 0.78), enamel(0xe9dfc6, 0.3), 0, COUNTER - 0.03, 0.72);
  mk(g, new THREE.BoxGeometry(3.0, 0.025, 0.02), enamel(0xb3a98f, 0.3), 0, COUNTER - 0.05, 1.11, false);
  // Corner posts and roof.
  for (const x of [-1.42, 1.42]) mk(g, new THREE.BoxGeometry(0.06, 1.45, 0.06), white, x, 1.73, 0.66);
  mk(g, new THREE.BoxGeometry(3.05, 0.1, 1.55), green, 0, 2.75, -0.3);
  // Striped awning: crisp painted stripes on a sloped sheet, with a scalloped valance.
  const n = 12;
  for (let i = 0; i < n; i++) {
    const s = mk(g, new THREE.BoxGeometry(3.0 / n + 0.002, 0.025, 0.62), i % 2 ? white : red, -1.5 + (i + 0.5) * (3.0 / n), 2.56, 0.5);
    s.rotation.x = 0.3;
  }
  const valTex = canvasTex(512, 64, (c) => {
    c.clearRect(0, 0, 512, 64);
    for (let i = 0; i < n; i++) {
      c.fillStyle = i % 2 ? "#f3efe6" : "#b8322a";
      const x0 = (i * 512) / n, w = 512 / n;
      c.fillRect(x0, 0, w + 1, 30);
      c.beginPath(); c.arc(x0 + w / 2, 30, w / 2, 0, Math.PI); c.fill();
    }
  });
  const val = mk(g, new THREE.PlaneGeometry(3.0, 0.2), new THREE.MeshStandardMaterial({ map: valTex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.4 }), 0, 2.37, 0.8);
  val.castShadow = true;
  // Printed SNACKS sign on a little frame on the roof.
  const signTex = canvasTex(1024, 256, (c) => {
    c.fillStyle = "#f7f1e1"; c.fillRect(0, 0, 1024, 256);
    c.strokeStyle = "#b8322a"; c.lineWidth = 14; c.strokeRect(16, 16, 992, 224);
    c.strokeStyle = "#1d2a4a"; c.lineWidth = 3; c.strokeRect(34, 34, 956, 188);
    c.fillStyle = "#b8322a"; c.font = "900 172px 'Helvetica Neue', Arial, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
    c.fillText("SNACKS", 512, 116);
    c.fillStyle = "#1d2a4a"; c.font = "700 34px 'Helvetica Neue', Arial, sans-serif";
    c.fillText("CORN DOGS  ·  POPCORN  ·  COLD DRINKS", 512, 205);
  });
  const signFace = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.35, roughnessMap: roughMap() });
  const sign = mk(g, new THREE.BoxGeometry(2.7, 0.68, 0.04), [white, white, white, white, signFace, white] as unknown as THREE.Material, 0, 3.2, 0.2);
  sign.rotation.x = -0.35;
  for (const x of [-0.9, 0.9]) mk(g, new THREE.BoxGeometry(0.04, 0.4, 0.04), green, x, 2.95, 0.18);
  // Counter clutter: condiments, napkins, cups.
  mk(g, new THREE.CylinderGeometry(0.035, 0.04, 0.16, 10), enamel(0xd03a2a, 0.25), 0.9, COUNTER + 0.08, 0.6);
  mk(g, new THREE.CylinderGeometry(0.035, 0.04, 0.16, 10), enamel(0xe8b12a, 0.25), 0.99, COUNTER + 0.08, 0.6);
  mk(g, new THREE.BoxGeometry(0.14, 0.12, 0.1), enamel(0xc8c8cc, 0.2), 0.62, COUNTER + 0.06, 0.55);
  for (let i = 0; i < 3; i++) mk(g, new THREE.CylinderGeometry(0.05, 0.04, 0.12, 12), white, 1.2, COUNTER + 0.06 + i * 0.03, 0.7);
  // Tray and the corn dog.
  mk(g, new THREE.BoxGeometry(0.42, 0.02, 0.18), enamel(0xf3efe6, 0.5), -0.45, COUNTER + 0.01, 0.78);
  const dog = new THREE.Group();
  const batter = new THREE.MeshStandardMaterial({ color: 0xc98a3a, roughness: 0.55, bumpMap: roughMap(), bumpScale: 1.2, map: paintMap() });
  const bd = mk(dog, cap(0.045, 0.2), batter, 0, 0, 0); bd.rotation.z = Math.PI / 2;
  const st = mk(dog, new THREE.CylinderGeometry(0.009, 0.009, 0.16, 6), matte(0xd9c49a, 0.8), 0.19, 0, 0); st.rotation.z = Math.PI / 2;
  mk(dog, new THREE.BoxGeometry(0.12, 0.008, 0.02), enamel(0xe0b020, 0.3), -0.02, 0.045, 0, false); // mustard zigzag
  dog.position.set(-0.47, COUNTER + 0.065, 0.78);
  dog.userData.home = dog.position.clone();
  g.add(dog);
  // Trash bin beside the kiosk.
  mk(g, new THREE.CylinderGeometry(0.18, 0.16, 0.55, 16), green, 1.85, 0.28, 0.9);
  mk(g, new THREE.CylinderGeometry(0.2, 0.2, 0.05, 16), green, 1.85, 0.57, 0.9);
  return { group: g, cornDog: dog, counterTop: COUNTER, pose: () => {} };
}

// ---------- the baseboard and set dressing ----------
const BX = 8, BZ0 = -4.6, BZ1 = 3.2;
const pathCenter = (x: number) => 1.45 + 0.22 * Math.sin(x * 0.5 + 0.4);
function pathMask(x: number, z: number) {
  const edge = (fbm(x * 2.2, z * 2.2, 9) - 0.5) * 0.35;
  const main = 0.95 + edge - Math.abs(z - pathCenter(x));
  const plaza = Math.min(2.35 + edge - Math.abs(x), 1.1 + edge - Math.abs(z - 0.2));
  return Math.max(main, plaza); // > 0 on gravel
}

function ground(scene: THREE.Scene) {
  const W = 16, D = BZ1 - BZ0;
  const texW = 1024, texH = Math.round((texW * D) / W);
  const tex = pixelTex(texW, texH, (px, py) => {
    const x = -BX + (px / texW) * W, z = BZ0 + (py / texH) * D;
    const m = pathMask(x, z);
    const r = hash(px * 12.9898 + py * 78.233);
    if (m > 0) {
      const v = 118 + fbm(x * 8, z * 8, 2) * 45 + (r - 0.5) * 80;
      const warm = hash(px * 3.3 + py * 9.1) > 0.8 ? 18 : 0;
      const shade = m < 0.08 ? 0.82 : 1;
      return [(v + warm) * shade, (v * 0.95 + warm * 0.6) * shade, v * 0.86 * shade];
    }
    // Static-grass flock: patchy greens with straw and darker clumps.
    const n = fbm(x * 0.9, z * 0.9, 4), n2 = fbm(x * 5, z * 5, 6);
    const straw = clamp((n - 0.55) * 3, 0, 1);
    let R = 70 + n2 * 30 + straw * 70, G = 105 + n2 * 40 + straw * 50, B = 40 + n2 * 15 + straw * 10;
    const f = 0.75 + r * 0.45;
    R *= f; G *= f; B *= f;
    if (hash(px * 7.7 + py * 3.1) > 0.997) { R = 235; G = 225; B = 150; }
    return [R, G, B];
  }, false);
  const top = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95, bumpMap: tex, bumpScale: 1.5 });
  const side = matte(0x3a2d22, 0.6);
  const board = mk(scene, new THREE.BoxGeometry(W, 0.5, D), [side, side, top, side, side, side] as unknown as THREE.Material, 0, -0.25, (BZ0 + BZ1) / 2);
  board.castShadow = false;
  // Workbench the baseboard sits on.
  const bench = mk(scene, new THREE.PlaneGeometry(60, 40), matte(0x4a3424, 0.7), 0, -0.5, 4, false);
  bench.rotation.x = -Math.PI / 2; bench.receiveShadow = true;

  // Instanced static-grass tufts.
  const blade = new THREE.BufferGeometry();
  const pos: number[] = [], col: number[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + hash(i) * 0.5, lean = 0.02 + hash(i + 3) * 0.03, h = 0.06 + hash(i + 7) * 0.05;
    const cx = Math.cos(a), cz = Math.sin(a), px = -cz * 0.008, pz = cx * 0.008;
    pos.push(px, 0, pz, -px, 0, -pz, cx * lean, h, cz * lean);
    col.push(0.45, 0.45, 0.45, 0.45, 0.45, 0.45, 1.25, 1.2, 1.0);
  }
  blade.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  blade.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  blade.computeVertexNormals();
  const tuftMat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.85 });
  const N = 5200;
  const tufts = new THREE.InstancedMesh(blade, tuftMat, N);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), p3 = new THREE.Vector3(), c = new THREE.Color();
  let k = 0;
  for (let i = 0; k < N && i < N * 4; i++) {
    const x = -BX + 0.1 + hash(i * 1.37) * (W - 0.2), z = BZ0 + 0.1 + hash(i * 2.71 + 5) * (D - 0.2);
    const m = pathMask(x, z);
    if (m > 0.05) continue;
    if (Math.abs(x) < 1.7 && z > -2.5 && z < -0.9) continue; // under the kiosk
    const s = (m > -0.15 ? 0.6 : 0.8) + hash(i + 0.3) * 0.7;
    p3.set(x, 0, z); e.set(0, hash(i + 0.6) * 6.28, 0); q.setFromEuler(e); sc.set(s, s * (0.8 + hash(i + 0.8) * 0.6), s);
    tufts.setMatrixAt(k, m4.compose(p3, q, sc));
    const n = fbm(x * 0.9, z * 0.9, 4);
    c.setHSL(0.2 + hash(i + 0.9) * 0.08 - (n > 0.6 ? 0.06 : 0), 0.5 + hash(i + 0.2) * 0.2, 0.2 + hash(i + 0.4) * 0.12 + (n > 0.6 ? 0.1 : 0));
    tufts.setColorAt(k, c);
    k++;
  }
  tufts.count = k;
  tufts.receiveShadow = true;
  scene.add(tufts);

  // Gravel: individual tiny stones on the path.
  const stone = new THREE.IcosahedronGeometry(0.028, 0);
  const NP = 2600;
  const stones = new THREE.InstancedMesh(stone, new THREE.MeshStandardMaterial({ roughness: 0.8 }), NP);
  k = 0;
  for (let i = 0; k < NP && i < NP * 6; i++) {
    const x = -BX + hash(i * 3.17 + 1) * W, z = BZ0 + hash(i * 1.91 + 2) * D;
    if (pathMask(x, z) < 0.02) continue;
    if (Math.abs(x) < 1.65 && z > -1.2 && z < 0.0) continue; // kiosk pad
    const s = 0.5 + hash(i + 0.1) * 0.9;
    p3.set(x, 0.005, z); e.set(hash(i + 0.2) * 3, hash(i + 0.4) * 3, 0); q.setFromEuler(e); sc.set(s, s * 0.55, s * (0.8 + hash(i) * 0.4));
    stones.setMatrixAt(k, m4.compose(p3, q, sc));
    const v = 0.35 + hash(i + 0.5) * 0.35;
    c.setRGB(v, v * 0.95, v * 0.86);
    stones.setColorAt(k, c);
    k++;
  }
  stones.count = k;
  stones.receiveShadow = true;
  scene.add(stones);
}

/** Foam-and-lichen trees and bushes, built from clumps of rough foam blobs. */
function foliage(scene: THREE.Scene) {
  const foam = pixelTex(128, 128, (x, y) => {
    const n = fbm(x / 6, y / 6, 3), pore = hash(x * 5.1 + y * 9.7) > 0.86 ? 0.45 : 1;
    const v = (150 + n * 105) * pore;
    return [v, v, v];
  });
  const mat = new THREE.MeshStandardMaterial({ map: foam, bumpMap: foam, bumpScale: 4, roughness: 1 });
  const blob = new THREE.IcosahedronGeometry(1, 2);
  const p = blob.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); v.multiplyScalar(1 + (noise2(v.x * 3 + 5, v.y * 3 + v.z * 2, 1) - 0.5) * 0.35); p.setXYZ(i, v.x, v.y, v.z); }
  blob.computeVertexNormals();
  const trees: [number, number, number][] = [[-6.2, -3.0, 1.15], [-3.6, -3.7, 1.0], [3.7, -3.6, 1.1], [6.3, -2.6, 1.25], [-7.0, -0.9, 0.8], [7.0, 0.6, 0.85], [-2.4, -3.4, 0.7]];
  const bushes: [number, number][] = [[-1.95, -1.1], [1.95, -1.7], [-4.8, -1.6], [4.9, -1.3], [-6.9, 2.9], [6.6, 2.85], [-3.5, 2.95], [2.6, 2.9], [5.2, -3.9]];
  const total = trees.length * 26 + bushes.length * 6;
  const inst = new THREE.InstancedMesh(blob, mat, total);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), p3 = new THREE.Vector3(), c = new THREE.Color();
  let k = 0;
  const trunkMat = matte(0x4e3a2a, 0.9);
  trees.forEach(([x, z, s], ti) => {
    const trunk = mk(scene, new THREE.CylinderGeometry(0.04 * s, 0.09 * s, 1.6 * s, 7), trunkMat, x, 0.8 * s, z);
    trunk.rotation.z = (hash(ti) - 0.5) * 0.12;
    const hue = 0.24 + hash(ti + 0.5) * 0.08;
    for (let j = 0; j < 26; j++) {
      const a = hash(ti * 31 + j) * Math.PI * 2, r = Math.sqrt(hash(ti * 17 + j * 3.3)) * 0.55 * s;
      const y = (1.25 + hash(ti * 7 + j * 1.9) * 1.1) * s;
      const taper = 1 - (y / s - 1.25) / 1.6;
      const rr = (0.22 + hash(j + ti) * 0.14) * s;
      p3.set(x + Math.cos(a) * r * taper, y, z + Math.sin(a) * r * taper);
      e.set(hash(j) * 3, hash(j + 1) * 3, 0); q.setFromEuler(e); sc.setScalar(rr);
      inst.setMatrixAt(k, m4.compose(p3, q, sc));
      c.setHSL(hue + (hash(j * 1.3 + ti) - 0.5) * 0.04, 0.42, 0.16 + hash(j * 2.1 + ti) * 0.1);
      inst.setColorAt(k++, c);
    }
  });
  bushes.forEach(([x, z], bi) => {
    for (let j = 0; j < 6; j++) {
      const a = hash(bi * 13 + j) * 6.28, r = hash(bi + j * 1.7) * 0.25;
      p3.set(x + Math.cos(a) * r, 0.1 + hash(j + bi) * 0.08, z + Math.sin(a) * r);
      sc.set(0.2 + hash(j * 3 + bi) * 0.1, 0.16, 0.2 + hash(j * 5 + bi) * 0.1); q.identity();
      inst.setMatrixAt(k, m4.compose(p3, q, sc));
      c.setHSL(0.27 + hash(bi) * 0.08, 0.4, 0.2 + hash(j + bi * 2) * 0.08);
      inst.setColorAt(k++, c);
    }
  });
  inst.count = k;
  inst.castShadow = true; inst.receiveShadow = true;
  scene.add(inst);
}

/** Painted sky board standing at the back edge of the baseboard. */
function backdrop(scene: THREE.Scene) {
  const tex = canvasTex(1024, 320, (c) => {
    const gr = c.createLinearGradient(0, 0, 0, 320);
    gr.addColorStop(0, "#5f8fc4"); gr.addColorStop(0.6, "#a9c8e0"); gr.addColorStop(1, "#e8e2cf");
    c.fillStyle = gr; c.fillRect(0, 0, 1024, 320);
    // Brushy painted clouds.
    for (let i = 0; i < 26; i++) {
      const x = hash(i * 2.3) * 1024, y = 40 + hash(i * 4.1) * 120, r = 20 + hash(i * 7.7) * 40;
      for (let j = 0; j < 7; j++) {
        c.fillStyle = `rgba(255,252,245,${0.18 + hash(i + j) * 0.2})`;
        c.beginPath(); c.ellipse(x + (j - 3) * r * 0.5, y + hash(j * 3 + i) * 12, r, r * 0.45, 0, 0, Math.PI * 2); c.fill();
      }
    }
    // Distant painted hills and tree line.
    c.fillStyle = "#8ea98a";
    c.beginPath(); c.moveTo(0, 320);
    for (let x = 0; x <= 1024; x += 16) c.lineTo(x, 235 - Math.sin(x * 0.006) * 30 - Math.sin(x * 0.019 + 1) * 10);
    c.lineTo(1024, 320); c.fill();
    c.fillStyle = "#5e7d5f";
    for (let x = 0; x < 1024; x += 9) { const h = 14 + hash(x) * 16; c.beginPath(); c.ellipse(x, 282 - h * 0.4, 9, h, 0, 0, Math.PI * 2); c.fill(); }
    c.fillRect(0, 280, 1024, 40);
    for (let i = 0; i < 4000; i++) { c.fillStyle = `rgba(0,0,0,${hash(i) * 0.04})`; c.fillRect(hash(i * 1.1) * 1024, hash(i * 2.2) * 320, 2, 2); }
  });
  const board = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92 });
  const edge = matte(0xe8e2d4, 0.9);
  mk(scene, new THREE.BoxGeometry(16, 5.0, 0.06), [edge, edge, edge, edge, board, edge] as unknown as THREE.Material, 0, 2.25, BZ0 + 0.03, false).receiveShadow = true;
  for (const x of [-7.5, 0, 7.5]) mk(scene, new THREE.BoxGeometry(0.08, 4.9, 0.25), matte(0x6b5440, 0.8), x, 2.25, BZ0 - 0.15, false);
}

/** Lamp post, fence, and a few background figurine guests. */
function props(scene: THREE.Scene) {
  const iron = enamel(0x1c2420, 0.3);
  const lamp = new THREE.Group();
  mk(lamp, new THREE.CylinderGeometry(0.09, 0.11, 0.14, 12), iron, 0, 0.07, 0);
  mk(lamp, new THREE.CylinderGeometry(0.03, 0.04, 2.3, 10), iron, 0, 1.2, 0);
  mk(lamp, new THREE.CylinderGeometry(0.11, 0.07, 0.07, 6), iron, 0, 2.38, 0);
  mk(lamp, new THREE.CylinderGeometry(0.09, 0.07, 0.26, 6), new THREE.MeshStandardMaterial({ color: 0xffe2a8, emissive: 0xffb347, emissiveIntensity: 2.2, roughness: 0.3 }), 0, 2.55, 0, false);
  mk(lamp, new THREE.ConeGeometry(0.15, 0.13, 6), iron, 0, 2.74, 0);
  lamp.position.set(2.75, 0, 0.0);
  scene.add(lamp);
  // Post-and-rail fence along the back.
  const fence = enamel(0xf1ece0, 0.5);
  const posts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.05, 0.42, 0.05), fence, 40);
  const m4 = new THREE.Matrix4();
  let k = 0;
  for (let x = -7.6; x <= 7.6 && k < 40; x += 0.8) posts.setMatrixAt(k++, m4.makeTranslation(x, 0.21, -4.15));
  posts.count = k; posts.castShadow = true;
  scene.add(posts);
  for (const y of [0.17, 0.34]) mk(scene, new THREE.BoxGeometry(15.3, 0.03, 0.025), fence, 0, y, -4.15);
  // Tiny figurine guests, frozen mid-step the way model figures are.
  const guests: [Parameters<typeof person>[0], number, number, number, (P: Person) => void][] = [
    [{ shirt: 0xc8553d, pants: 0x3f4a5c, skin: 0xe2b08f, hair: 0x6b4a2b, shoes: 0x2a2a2a }, -4.6, -2.7, 0.5, (P) => { P.legs[0].thigh.rotation.x = -0.3; P.legs[1].thigh.rotation.x = 0.25; P.legs[1].knee.rotation.x = 0.3; P.arms[0].sh.rotation.x = 0.25; P.arms[1].sh.rotation.x = -0.25; }],
    [{ shirt: 0xf2c94c, pants: 0x4b6f9e, skin: 0xb07a55, hair: 0x1e1612, shoes: 0xeeeeee, scale: 0.6 }, -4.05, -2.9, 0.4, (P) => { P.arms[1].sh.rotation.set(-0.4, 0, -0.5); P.arms[1].el.rotation.x = -0.2; }],
    [{ shirt: 0x6a9b7a, pants: 0x8c3b4a, skin: 0xd9a989, hair: 0xb58a4c, shoes: 0x5a3a2a, skirt: true }, 4.3, -2.5, -0.6, (P) => { P.arms[0].sh.rotation.set(-0.5, 0, 0.2); P.arms[0].el.rotation.x = -1.2; }],
    [{ shirt: 0x2f5fa8, pants: 0xd8cfb8, skin: 0x8a5a3c, hair: 0x15100c, shoes: 0x7a4a2a }, 5.1, -2.1, -0.9, (P) => { P.head.rotation.x = 0.2; }],
  ];
  guests.forEach(([o, x, z, f, posefn], i) => {
    const P = person(o);
    standPose(P);
    posefn(P);
    P.root.position.set(x, 0, z); P.root.rotation.y = f;
    scene.add(P.root);
    if (i === 1) { // a red balloon on a wire held by the child
      const b = mk(P.root, S(0.13), enamel(0xd8262a, 0.15), -0.5, 2.6, 0.2);
      b.scale.set(1, 1.15, 1);
      const w = mk(P.root, new THREE.CylinderGeometry(0.004, 0.004, 1.55, 4), matte(0xdddddd), -0.38, 1.84, 0.12, false);
      w.rotation.z = 0.17;
    }
  });
}

// ---------- dust in the lamp light ----------
let dust: THREE.Points | null = null;
const dustBase: number[] = [];
function addDust(scene: THREE.Scene) {
  const N = 140, pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    dustBase.push(-5 + hash(i * 1.1) * 9, 0.4 + hash(i * 2.3) * 3.6, -3 + hash(i * 3.7) * 6.5);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const tex = canvasTex(32, 32, (c) => {
    const gr = c.createRadialGradient(16, 16, 0, 16, 16, 16);
    gr.addColorStop(0, "rgba(255,240,210,1)"); gr.addColorStop(0.4, "rgba(255,230,190,0.5)"); gr.addColorStop(1, "rgba(255,230,190,0)");
    c.fillStyle = gr; c.fillRect(0, 0, 32, 32);
  });
  dust = new THREE.Points(g, new THREE.PointsMaterial({ map: tex, size: 0.035, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xffe2b0 }));
  dust.frustumCulled = false;
  scene.add(dust);
}

// ---------- tilt-shift post ----------
const blurShader = {
  uniforms: { src: { value: null as THREE.Texture | null }, dir: { value: new THREE.Vector2() }, center: { value: 0.5 }, band: { value: 0.1 }, ramp: { value: 0.22 } },
  vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
  fragmentShader: `uniform sampler2D src; uniform vec2 dir; uniform float center, band, ramp; varying vec2 vUv;
    void main(){
      float coc = clamp((abs(vUv.y - center) - band) / ramp, 0.0, 1.0);
      vec3 acc = vec3(0.0); float wsum = 0.0;
      for (int i = -6; i <= 6; i++) {
        float fi = float(i);
        float w = exp(-fi * fi / 18.0);
        acc += texture2D(src, vUv + dir * fi * (0.3 + coc * 2.2)).rgb * w;
        wsum += w;
      }
      gl_FragColor = vec4(acc / wsum, 1.0);
    }`,
};
const compositeShader = {
  uniforms: { sharp: { value: null as THREE.Texture | null }, blur: { value: null as THREE.Texture | null }, center: { value: 0.5 }, band: { value: 0.1 }, ramp: { value: 0.22 }, res: { value: new THREE.Vector2(1, 1) } },
  vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
  fragmentShader: `uniform sampler2D sharp, blur; uniform float center, band, ramp; uniform vec2 res; varying vec2 vUv;
    void main(){
      float coc = clamp((abs(vUv.y - center) - band) / ramp, 0.0, 1.0);
      vec3 c = mix(texture2D(sharp, vUv).rgb, texture2D(blur, vUv).rgb, smoothstep(0.0, 0.7, coc));
      // Photo grade: a little extra saturation and contrast, gentle vignette.
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = max(mix(vec3(l), c, 1.22), 0.0);
      c = 0.18 * pow(c / 0.18 + 1e-5, vec3(1.16));
      vec2 d = vUv - 0.5; d.x *= res.x / res.y;
      c *= 1.0 - 0.32 * smoothstep(0.35, 1.0, length(d));
      gl_FragColor = vec4(c, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
};

export const miniature: SampleStyle = {
  id: "miniature", name: "Miniature diorama", fov: 30,
  setup(scene, renderer) {
    renderer.toneMapping = THREE.AgXToneMapping;
    renderer.toneMappingExposure = 1.0;
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.35;
    scene.background = new THREE.Color(0x15110e);
    // Warm studio key with a soft edge, a cool bounce fill, and a rim.
    const key = new THREE.SpotLight(0xffd6a0, 900, 40, 0.55, 0.85, 1.6);
    key.position.set(-7, 13, 7);
    key.target.position.set(0, 0, -0.3);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.bias = -0.0003;
    key.shadow.normalBias = 0.02;
    key.shadow.radius = 6;
    key.shadow.camera.near = 6; key.shadow.camera.far = 30;
    scene.add(key, key.target);
    scene.add(new THREE.HemisphereLight(0xcfe0ff, 0x6a5030, 0.45));
    const rim = new THREE.DirectionalLight(0xfff0dd, 0.8);
    rim.position.set(6, 6, -6);
    scene.add(rim);
    ground(scene);
    foliage(scene);
    backdrop(scene);
    props(scene);
    addDust(scene);
  },
  raccoon, guard, stand,
  frame(t, scene, camera) {
    // A higher, downward look at the baseboard; the camera glides smoothly.
    const a = Math.sin(t * 0.22) * 0.13;
    camera.position.set(Math.sin(a) * 11.5 - 0.5, 8.4 + Math.sin(t * 0.31) * 0.12, Math.cos(a) * 11.5 + 0.4);
    camera.lookAt(-0.6, 0.7, 0.1);
    // Marks follow the figure's stepped position, not the smooth one.
    const gp = guardPose(stepT(t) % LOOP);
    scene.children.forEach((o) => { if ((o as THREE.Sprite).isSprite && o.renderOrder === 10) { o.position.x = gp.x; o.position.z = gp.z; o.position.y += 0.05; } });
    if (dust) {
      const arr = dust.geometry.attributes.position.array as Float32Array;
      for (let i = 0; i < arr.length / 3; i++) {
        arr[i * 3] = dustBase[i * 3] + Math.sin(t * 0.3 + i) * 0.25;
        arr[i * 3 + 1] = dustBase[i * 3 + 1] + Math.sin(t * 0.2 + i * 1.7) * 0.2;
        arr[i * 3 + 2] = dustBase[i * 3 + 2] + Math.cos(t * 0.25 + i * 0.7) * 0.25;
      }
      dust.geometry.attributes.position.needsUpdate = true;
    }
  },
  post(renderer, scene, camera) {
    const rtScene = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    const rtA = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
    const rtB = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
    const blurMat = new THREE.ShaderMaterial({ ...blurShader, uniforms: THREE.UniformsUtils.clone(blurShader.uniforms), depthTest: false, depthWrite: false });
    const compMat = new THREE.ShaderMaterial({ ...compositeShader, uniforms: THREE.UniformsUtils.clone(compositeShader.uniforms), depthTest: false, depthWrite: false });
    const quad = new FullScreenQuad(blurMat);
    let hw = 1, hh = 1;
    const focus = () => {
      const portrait = hh > hw;
      for (const m of [blurMat, compMat]) {
        m.uniforms.center.value = portrait ? 0.52 : 0.54;
        m.uniforms.band.value = portrait ? 0.1 : 0.14;
        m.uniforms.ramp.value = portrait ? 0.2 : 0.26;
      }
    };
    return {
      render() {
        renderer.setRenderTarget(rtScene);
        renderer.render(scene, camera);
        quad.material = blurMat;
        blurMat.uniforms.src.value = rtScene.texture; blurMat.uniforms.dir.value.set(1 / hw, 0);
        renderer.setRenderTarget(rtA); quad.render(renderer);
        blurMat.uniforms.src.value = rtA.texture; blurMat.uniforms.dir.value.set(0, 1 / hh);
        renderer.setRenderTarget(rtB); quad.render(renderer);
        quad.material = compMat;
        compMat.uniforms.sharp.value = rtScene.texture; compMat.uniforms.blur.value = rtB.texture;
        renderer.setRenderTarget(null); quad.render(renderer);
      },
      setSize(w, h) {
        const d = renderer.getPixelRatio();
        rtScene.setSize(w * d, h * d);
        hw = Math.max(1, Math.floor((w * d) / 2)); hh = Math.max(1, Math.floor((h * d) / 2));
        rtA.setSize(hw, hh); rtB.setSize(hw, hh);
        compMat.uniforms.res.value.set(w, h);
        focus();
      },
    };
  },
  mark(g, ch) {
    // A tiny printed card on a wire, like a hand-made sign on the diorama.
    g.clearRect(0, 0, 128, 128);
    g.save();
    g.translate(64, 60); g.rotate(ch === "!" ? 0.08 : -0.06);
    g.fillStyle = "rgba(0,0,0,0.35)"; g.fillRect(-30, -34, 64, 70);
    g.fillStyle = "#f7f1e1"; g.fillRect(-33, -38, 64, 70);
    g.strokeStyle = ch === "!" ? "#b8322a" : "#1d2a4a"; g.lineWidth = 4; g.strokeRect(-29, -34, 56, 62);
    g.fillStyle = ch === "!" ? "#b8322a" : "#1d2a4a";
    g.font = "900 58px 'Helvetica Neue', Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText(ch, -1, 0);
    g.restore();
    g.fillStyle = "#888"; g.fillRect(63, 92, 2, 36);
  },
};
