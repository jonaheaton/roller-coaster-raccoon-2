// 1930s RUBBER HOSE (Fleischer / Cuphead spirit): bipedal cartoon characters with
// noodle limbs that bend in one smooth curve (no elbows or knees), pie-cut eyes, white
// four-finger gloves, big shoes, thick black ink lines and soft painted shading in a
// faded two-strip palette. A post pass adds film grain, flicker, scratches, dust,
// a vignette and gate weave. MOTION: everything (characters, stand, trees, lamp) bounces
// on one jazzy beat even when standing still; extreme squash and stretch with rubbery
// overshoot; limbs stretch past their length; the guard's take pops his eyes out on
// stalks and sends his cap flying.
import * as THREE from "three";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import type { Pose, SampleStyle, StandRig } from "./types";
import { hash } from "./anim";
import { mk, pivot, canvasTex } from "./kit";

// ---------------------------------------------------------------- the beat
const BEAT = 0.42; // seconds per beat (~143 bpm, a hot-jazz two-step)
function beat(t: number) {
  const b = (((t % BEAT) + BEAT) % BEAT) / BEAT;
  return { b, up: Math.sin(Math.PI * b), hit: Math.exp(-b * 9) };
}
/** Rubbery settle: starts at 1, overshoots and wobbles back to 0. */
const wobble = (x: number, k = 7, f = 22) => (x < 0 ? 0 : Math.exp(-x * k) * Math.cos(x * f));
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const ease = (u: number) => u * u * (3 - 2 * u);
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// ---------------------------------------------------------------- paint + ink
const LIGHT = V(-0.5, 0.8, 0.6).normalize();
const paintCache = new Map<number, THREE.ShaderMaterial>();
/** Flat cel paint with a soft painted falloff (no hard terminator) and a warm top glow. */
function paint(hex: number) {
  if (paintCache.has(hex)) return paintCache.get(hex)!;
  const m = new THREE.ShaderMaterial({
    uniforms: { base: { value: new THREE.Color(hex) }, L: { value: LIGHT } },
    vertexShader: `varying vec3 vN; void main(){ vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform vec3 base; uniform vec3 L; varying vec3 vN;
      void main(){ float d = dot(normalize(vN), L);
        vec3 c = base * (0.72 + 0.28 * smoothstep(-0.5, 0.7, d)) + vec3(0.05, 0.035, 0.0) * smoothstep(0.6, 1.0, d);
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  paintCache.set(hex, m);
  return m;
}
const flatCache = new Map<number, THREE.MeshBasicMaterial>();
const flat = (hex: number, side: THREE.Side = THREE.FrontSide) => {
  const k = hex + side * 1e8;
  if (!flatCache.has(k)) flatCache.set(k, new THREE.MeshBasicMaterial({ color: hex, side }));
  return flatCache.get(k)!;
};
/** Thick black ink: a back-face shell pushed out along smooth normals. */
const inkShells = new Map<number, THREE.ShaderMaterial>();
function inkMat(w: number) {
  if (!inkShells.has(w)) inkShells.set(w, new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: { w: { value: w } },
    vertexShader: "uniform float w; void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position + normal * w, 1.0); }",
    fragmentShader: "void main(){ gl_FragColor = vec4(0.07, 0.05, 0.04, 1.0); }",
  }));
  return inkShells.get(w)!;
}
/** Hard-edged shapes (boxes) get a scaled hull instead, so corners don't crack. */
function ink(root: THREE.Object3D, w = 0.025) {
  const list: THREE.Mesh[] = [];
  root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && !m.userData.noLine) list.push(m); });
  for (const m of list) {
    const box = m.geometry.type === "BoxGeometry";
    if (!box) { const s = new THREE.Mesh(m.geometry, inkMat(w)); s.userData.noLine = true; m.add(s); continue; }
    m.geometry.computeBoundingBox();
    const s = V(); m.geometry.boundingBox!.getSize(s);
    const h = new THREE.Mesh(m.geometry, flat(0x120d0a, THREE.BackSide));
    h.userData.noLine = true;
    h.scale.set(1 + (2 * w) / Math.max(s.x, 0.05), 1 + (2 * w) / Math.max(s.y, 0.05), 1 + (2 * w) / Math.max(s.z, 0.05));
    m.add(h);
  }
}
const S = (r: number) => new THREE.SphereGeometry(r, 20, 14);
const M = (parent: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => mk(parent, geo, m, x, y, z, false);

// Faded two-strip / early three-strip palette.
const C = {
  grey: 0x9a918a, greyL: 0xe6d9c2, black: 0x1d1814, navy: 0x3f5370, navyD: 0x2c3a52, skin: 0xe9b48e, nose: 0xc9645a,
  glove: 0xf6efdf, gold: 0xd9a845, red: 0xc2543f, cream: 0xf0e2c0, teal: 0x6f9c8e, mustard: 0xcf9a3e, wood: 0xa77649,
  grass: 0x8fa868, grassD: 0x6f8a52, path: 0xe2cc9c,
};

// ---------------------------------------------------------------- noodle limbs
/** A tube along a quadratic curve, rebuilt in place every frame (no elbows, no knees). */
class Hose {
  geo = new THREE.BufferGeometry();
  mesh: THREE.Mesh;
  private pos: Float32Array; private nor: Float32Array;
  constructor(parent: THREE.Object3D, private r: number, color: number, private n = 14, private k = 8, private taper = 0.85, line = 0.022) {
    const count = (n + 1) * k;
    this.pos = new Float32Array(count * 3); this.nor = new Float32Array(count * 3);
    const idx: number[] = [];
    for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) {
      const a = i * k + j, b = i * k + ((j + 1) % k), c = (i + 1) * k + j, d = (i + 1) * k + ((j + 1) % k);
      idx.push(a, c, b, b, c, d);
    }
    this.geo.setIndex(idx);
    this.geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3));
    this.geo.setAttribute("normal", new THREE.BufferAttribute(this.nor, 3));
    this.mesh = M(parent, this.geo, paint(color));
    this.mesh.frustumCulled = false;
    const shell = new THREE.Mesh(this.geo, inkMat(line));
    shell.frustumCulled = false;
    shell.userData.noLine = true;
    this.mesh.add(shell);
    this.mesh.userData.noLine = true;
  }
  /** a -> b, bent toward control point c. */
  set(a: THREE.Vector3, c: THREE.Vector3, b: THREE.Vector3) {
    const P = V(), T = V(), N = V(), B = V(), tmp = V();
    let prevN: THREE.Vector3 | null = null;
    for (let i = 0; i <= this.n; i++) {
      const u = i / this.n, iu = 1 - u;
      P.set(0, 0, 0).addScaledVector(a, iu * iu).addScaledVector(c, 2 * u * iu).addScaledVector(b, u * u);
      T.copy(c).sub(a).multiplyScalar(2 * iu).add(tmp.copy(b).sub(c).multiplyScalar(2 * u));
      if (T.lengthSq() < 1e-9) T.set(0, 1, 0);
      T.normalize();
      if (!prevN) { N.set(0, 0, 1); if (Math.abs(T.dot(N)) > 0.9) N.set(1, 0, 0); }
      else N.copy(prevN);
      N.addScaledVector(T, -N.dot(T)).normalize();
      prevN = N.clone();
      B.crossVectors(T, N);
      const r = this.r * (1 - (1 - this.taper) * u);
      for (let j = 0; j < this.k; j++) {
        const th = (j / this.k) * Math.PI * 2, cs = Math.cos(th), sn = Math.sin(th);
        const nx = N.x * cs + B.x * sn, ny = N.y * cs + B.y * sn, nz = N.z * cs + B.z * sn;
        const o = (i * this.k + j) * 3;
        this.nor[o] = nx; this.nor[o + 1] = ny; this.nor[o + 2] = nz;
        this.pos[o] = P.x + nx * r; this.pos[o + 1] = P.y + ny * r; this.pos[o + 2] = P.z + nz * r;
      }
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.normal.needsUpdate = true;
  }
}
/** A noodle limb of rest length L from a to b, bowing toward `bend` when shorter, stretching when longer. */
function limb(h: Hose, a: THREE.Vector3, b: THREE.Vector3, L: number, bend: THREE.Vector3) {
  const chord = b.clone().sub(a), d = chord.length();
  const sag = Math.sqrt(Math.max(0, L * L - d * d)) * 0.6;
  const dir = chord.clone().normalize();
  const perp = bend.clone().addScaledVector(dir, -bend.dot(dir));
  if (perp.lengthSq() > 1e-6) perp.normalize();
  const c = a.clone().add(b).multiplyScalar(0.5).addScaledVector(perp, sag);
  h.set(a, c, b);
  return b.clone().sub(c).normalize(); // end tangent, for hands and feet
}
const UP = V(0, 1, 0);

/** Pie-cut eye: white oval with a black pupil missing a wedge. */
function pieEye(parent: THREE.Object3D, w: number, x: number, y: number, z: number, ry: number) {
  const e = pivot(parent, x, y, z);
  e.rotation.y = ry;
  const white = M(e, S(w), paint(0xfbf6ea), 0, 0, 0);
  white.scale.set(0.75, 1.15, 0.45);
  const pupil = pivot(e, 0, -w * 0.1, w * 0.47);
  const pie = M(pupil, new THREE.CircleGeometry(w * 0.48, 28, Math.PI * 0.18, Math.PI * 2 - 0.75), flat(0x14100c), 0, 0, 0);
  pie.scale.y = 1.45;
  pie.userData.noLine = true;
  return { e, pupil };
}

/** White four-finger cartoon glove (three fingers and a thumb) with a rolled cuff. */
function glove(parent: THREE.Object3D, s = 1) {
  const g = pivot(parent);
  const w = paint(C.glove);
  M(g, S(0.09 * s), w, 0, 0, 0).scale.set(1, 1.05, 0.7);
  const cuff = M(g, new THREE.TorusGeometry(0.075 * s, 0.03 * s, 8, 16), w, 0, 0.06 * s, 0);
  cuff.rotation.x = Math.PI / 2;
  const fingers: THREE.Object3D[] = [];
  for (let i = 0; i < 3; i++) {
    const f = pivot(g, (i - 1) * 0.055 * s, -0.07 * s, 0);
    M(f, new THREE.CapsuleGeometry(0.03 * s, 0.06 * s, 4, 8), w, 0, -0.04 * s, 0);
    f.rotation.z = (i - 1) * 0.25;
    fingers.push(f);
  }
  const th = pivot(g, 0.08 * s, -0.01 * s, 0.02);
  M(th, new THREE.CapsuleGeometry(0.028 * s, 0.05 * s, 4, 8), w, 0, -0.03 * s, 0);
  th.rotation.z = 1.0;
  ink(g, 0.016);
  return { g, fingers, spread(x: number) { fingers.forEach((f, i) => (f.rotation.z = (i - 1) * (0.25 + x))); th.rotation.z = 1 + x; } };
}

/** Orient a hand/foot so its local -y follows the limb's end tangent. */
function aim(o: THREE.Object3D, at: THREE.Vector3, tangent: THREE.Vector3) {
  o.position.copy(at);
  o.quaternion.setFromUnitVectors(V(0, -1, 0), tangent);
}

// ---------------------------------------------------------------- dust puffs (shared, world space)
function puffs(n: number) {
  const g = new THREE.Group();
  const list = Array.from({ length: n }, () => { const m = M(g, S(0.17), paint(C.cream)); ink(m, 0.02); m.visible = false; return m; });
  return {
    g,
    show(i: number, p: THREE.Vector3, s: number) { const m = list[i]; m.visible = s > 0.02; m.position.copy(p); m.scale.setScalar(s); },
    hide() { list.forEach((m) => (m.visible = false)); },
  };
}

// ---------------------------------------------------------------- raccoon
function raccoon() {
  const root = new THREE.Group();
  const body = pivot(root);
  const grey = paint(C.grey), light = paint(C.greyL), black = paint(C.black);
  // Pear-shaped body, pale belly.
  M(body, S(0.27), grey, 0, 0.58, 0).scale.set(1, 1.18, 0.9);
  M(body, S(0.19), light, 0, 0.52, 0.1).scale.set(1, 1.15, 0.8);
  const head = pivot(body, 0, 0.98, 0.02);
  M(head, S(0.29), grey, 0, 0, 0).scale.set(1.12, 0.95, 0.95);
  // Big robber mask with white pie eyes on it.
  M(head, S(0.21), black, 0, 0.04, 0.1).scale.set(1.45, 0.62, 0.95);
  const eyes = [pieEye(head, 0.085, -0.1, 0.06, 0.25, -0.2), pieEye(head, 0.085, 0.1, 0.06, 0.25, 0.2)];
  M(head, S(0.14), light, 0, -0.1, 0.22).scale.set(1.15, 0.8, 1);
  M(head, S(0.065), black, 0, -0.05, 0.36);
  const grin = M(head, new THREE.TorusGeometry(0.085, 0.018, 6, 16, Math.PI), flat(0x14100c), 0, -0.13, 0.31);
  grin.rotation.z = Math.PI; grin.userData.noLine = true;
  const ears: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const e = pivot(head, s * 0.2, 0.2, -0.02);
    M(e, S(0.1), grey, 0, 0.06, 0).scale.set(0.9, 1.15, 0.45);
    M(e, S(0.06), black, 0, 0.06, 0.035).scale.set(0.9, 1.1, 0.3);
    e.rotation.z = -s * 0.35;
    ears.push(e);
  }
  const mouth = pivot(head, 0, -0.14, 0.33);
  // Ringed tail: a springy chain.
  const tail: THREE.Object3D[] = [];
  let par: THREE.Object3D = pivot(body, 0, 0.4, -0.22);
  for (let i = 0; i < 6; i++) {
    const seg = pivot(par, 0, 0, i ? -0.12 : 0);
    M(seg, S(0.11 - i * 0.006), i % 2 ? black : grey, 0, 0, -0.06).scale.set(1, 1, 1.15);
    tail.push(seg);
    par = seg;
  }
  ink(root, 0.028);
  // Noodle limbs live in root space and are rebuilt each frame.
  const legs = [new Hose(root, 0.05, C.black, 12, 8, 0.9, 0.024), new Hose(root, 0.05, C.black, 12, 8, 0.9, 0.024)];
  const arms = [new Hose(root, 0.042, C.grey, 12, 8, 0.85, 0.022), new Hose(root, 0.042, C.grey, 12, 8, 0.85, 0.022)];
  const feet = [0, 1].map(() => { const f = pivot(root); M(f, S(0.08), black, 0, -0.02, 0.05).scale.set(0.9, 0.55, 1.5); ink(f, 0.02); return f; });
  const paws = [0, 1].map(() => { const f = pivot(root); M(f, S(0.06), black, 0, -0.03, 0).scale.set(1, 1.1, 0.8); ink(f, 0.018); return f; });
  const hips = [V(-0.12, 0.42, 0), V(0.12, 0.42, 0)], shoulders = [V(-0.22, 0.75, 0.02), V(0.22, 0.75, 0.02)];
  const shadow = M(root, new THREE.CircleGeometry(0.35, 24), new THREE.MeshBasicMaterial({ color: 0x2a2018, transparent: true, opacity: 0.35, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.userData.noLine = true;
  const dust = puffs(6);
  const SC = 0.82;
  root.scale.setScalar(SC);

  function pose(p: Pose, t: number) {
    if (root.parent && dust.g.parent !== root.parent) root.parent.add(dust.g);
    dust.hide();
    root.position.set(p.x, p.y, p.z);
    root.rotation.y = p.facing;
    const { up, hit } = beat(t);
    // Defaults: idle bounce on the beat.
    let by = 0.05 * up, sy = 1 + 0.07 * up - 0.16 * hit, lean = 0, headTurn = p.look, headTilt = Math.sin(t * Math.PI / BEAT) * 0.12;
    let eyePop = 1, earUp = 0, tailUp = 0.6 + 0.25 * up, tailWave = Math.sin(t * Math.PI * 2 / BEAT) * 0.35;
    const foot = [V(-0.13, 0, 0.02), V(0.13, 0, 0.02)];
    const hand = [V(-0.3, 0.5, 0.1), V(0.3, 0.5, 0.1)];
    const footT = [V(0, -1, 0.3), V(0, -1, 0.3)];
    let legBend = V(0, 0, 1), armBend = V(0, -0.3, -1), spread = 0;
    if (p.gait === "sneak") {
      // Tiptoe sneak: one step per beat, knees high, paws held up like a cartoon burglar.
      const ph = (t / (2 * BEAT)) % 1;
      for (let s = 0; s < 2; s++) {
        const q = (ph + s * 0.5) % 1;
        if (q < 0.5) { foot[s].set(s ? 0.12 : -0.12, 0, 0.22 - 0.44 * (q / 0.5)); }
        else { const u = (q - 0.5) / 0.5; foot[s].set(s ? 0.12 : -0.12, 0.32 * Math.sin(Math.PI * u), -0.22 + 0.52 * ease(u)); }
        footT[s].set(0, -1, -0.6).normalize(); // toes pointed
      }
      lean = 0.22; by = 0.1 + 0.08 * up;
      hand[0].set(-0.16, 0.82 + 0.06 * Math.sin(ph * Math.PI * 4), 0.32); hand[1].set(0.16, 0.82 - 0.06 * Math.sin(ph * Math.PI * 4), 0.32);
      armBend.set(0, -1, 0.2); spread = 0.5;
      headTurn = Math.sin(t * Math.PI / BEAT) * 0.35;
    } else if (p.gait === "hop") {
      const u = p.hop;
      const ant = clamp01(1 - u / 0.14);
      const air = Math.sin(Math.PI * clamp01((u - 0.1) / 0.85));
      sy = 1 - 0.42 * ant + 0.55 * air;
      by = -0.1 * ant;
      foot[0].set(-0.1, -0.25 * air, -0.1 * air); foot[1].set(0.1, -0.3 * air, -0.15 * air); // noodle legs dangle and stretch
      footT[0].set(0, -1, -0.8).normalize(); footT[1].copy(footT[0]);
      hand[0].set(-0.35, 1.25 * air + 0.5 * (1 - air), 0.05); hand[1].set(0.35, 1.25 * air + 0.5 * (1 - air), 0.05);
      armBend.set(0, 0, -1); spread = air;
      tailUp = 1.4 * air; eyePop = 1 + 0.25 * air; earUp = air;
      lean = p.carrying ? -0.15 : 0.15;
    } else if (p.gait === "run") {
      // Windmill run: feet whirl in circles, body leans way over, ears and tail stream back.
      const w = (t / 0.22) * Math.PI * 2;
      for (let s = 0; s < 2; s++) {
        const a = w + s * Math.PI;
        foot[s].set(s ? 0.1 : -0.1, Math.max(0, 0.2 + 0.2 * Math.sin(a)), 0.1 + 0.32 * Math.cos(a));
        footT[s].set(0, -1, 0.4 * Math.cos(a)).normalize();
      }
      lean = 0.45; by = 0.08 + 0.04 * Math.abs(Math.sin(w)); sy = 1.08;
      hand[0].set(-0.28, 0.6 + 0.15 * Math.sin(w), 0.25 * Math.cos(w)); hand[1].set(0.28, 0.6 - 0.15 * Math.sin(w), -0.25 * Math.cos(w));
      tailUp = 0.15; tailWave = Math.sin(w * 2) * 0.15; earUp = -0.6; headTurn = 0;
      for (let i = 0; i < 6; i++) {
        const age = ((t / BEAT) * 2 + i / 3) % 2; // trail of puffs behind
        const local = V((hash(i) - 0.5) * 0.3, 0.1 + age * 0.08, -0.3 - age * 0.9).applyAxisAngle(UP, p.facing).add(root.position);
        local.y = 0.1 + age * 0.08;
        dust.show(i, local, 0.9 * Math.max(0, 1 - age / 2) * (0.6 + age * 0.5));
      }
    } else {
      // Standing: crouched wait by the stand, grab on the counter, busted.
      if (t % 7 < 3.0) { // waiting: low crouch, paws rubbing on the beat
        sy = 0.86 + 0.06 * up - 0.1 * hit; by = 0;
        foot[0].set(-0.2, 0, 0.05); foot[1].set(0.2, 0, 0.05);
        const rub = Math.sin(t * Math.PI * 2 / BEAT) * 0.06;
        hand[0].set(-0.05 + rub, 0.62, 0.3); hand[1].set(0.05 + rub, 0.6, 0.32);
        armBend.set(0, -1, 0); lean = 0.12;
        headTurn = p.look * 1.6;
        eyes.forEach((e) => (e.pupil.position.x = Math.sign(p.look) * 0.03));
      }
      const lt = t % 7;
      if (lt >= 3.6 && lt < 4.3) {
        // Landing: big squash with rubbery overshoot.
        sy = 1 - 0.45 * wobble(lt - 3.6) + 0.05 * up;
        foot[0].set(-0.18, 0, 0.05); foot[1].set(0.18, 0, 0.05);
        if (lt < 3.85) {
          // Rubber arm stretches way out to snatch the corn dog.
          const reach = Math.sin(Math.PI * clamp01((lt - 3.62) / 0.23));
          const dogW = V(-0.6, 1.15, -0.5);
          const target = root.worldToLocal(dogW.clone());
          hand[1].copy(V(0.3, 0.55, 0.15).lerp(target, reach));
          armBend.set(0, 1, 0); spread = 0.6 * reach;
          lean = 0.35 * reach;
        } else if (lt < 4.1) {
          // Munch munch, grinning, bouncing double time.
          const dbl = beat(t * 2);
          sy = 1 + 0.12 * dbl.up - 0.12 * dbl.hit;
          hand[0].set(-0.12, 0.9, 0.3); hand[1].set(0.12, 0.9, 0.3); armBend.set(0, -1, 0);
          headTilt = Math.sin(t * Math.PI * 4 / BEAT) * 0.2;
        } else {
          // Busted: stiff as a board, eyes pop, tail bristles straight up.
          const k = lt - 4.1;
          sy = 1.25 + 0.25 * wobble(k, 5, 30); by = 0.12;
          eyePop = 1.7 + 0.5 * wobble(k, 6, 35); earUp = 1.2; tailUp = 1.6; tailWave = 0;
          hand[0].set(-0.45, 1.1, 0); hand[1].set(0.45, 1.1, 0); spread = 1;
          foot[0].set(-0.08, -0.12, 0); foot[1].set(0.08, -0.12, 0);
        }
      }
    }
    body.position.y = by;
    const sx = 1 / Math.sqrt(Math.max(0.3, sy));
    body.scale.set(sx, sy, sx);
    body.rotation.x = lean;
    head.rotation.set(0.05, headTurn, headTilt);
    head.scale.setScalar(1 / Math.sqrt(sy) * (sy > 1.2 ? 0.95 : 1));
    eyes.forEach((e) => { e.e.scale.setScalar(eyePop); e.e.position.z = 0.25 + (eyePop - 1) * 0.1; });
    ears.forEach((e, i) => (e.rotation.x = -earUp * 0.6, e.rotation.z = (i ? -1 : 1) * (0.35 - earUp * 0.3)));
    tail.forEach((s, i) => { s.rotation.x = i === 0 ? tailUp : 0.18 + Math.sin(t * 9 - i) * 0.05; s.rotation.y = tailWave * (i ? 0.4 : 1) * Math.cos(t * 6 - i * 0.7); });
    // Rebuild the noodles from the squashed body's hips and shoulders.
    body.updateMatrix();
    for (let s = 0; s < 2; s++) {
      const hip = hips[s].clone().applyMatrix4(body.matrix);
      const ft = foot[s].clone();
      if (p.gait !== "hop" && !(t % 7 >= 4.1 && t % 7 < 4.3)) ft.y = Math.max(ft.y, -p.y + (p.y > 0.5 ? p.y : 0));
      const tan = limb(legs[s], hip, ft, 0.5, legBend);
      feet[s].position.copy(ft);
      feet[s].quaternion.setFromUnitVectors(V(0, 0, 1), V(0, footT[s].y < -0.9 ? 0 : footT[s].z, 1).normalize());
      void tan;
      const sh = shoulders[s].clone().applyMatrix4(body.matrix);
      const at = limb(arms[s], sh, hand[s], 0.42, armBend.clone().setX(s ? 0.4 : -0.4));
      aim(paws[s], hand[s], at);
    }
    void spread;
    shadow.position.y = (-p.y + (p.y > 0.9 && p.gait !== "hop" ? p.y : 0) + 0.015) / SC;
    shadow.scale.setScalar(1 - Math.min(0.5, (p.gait === "hop" ? 0.4 : 0)));
  }
  return { group: root, mouth, pose };
}

// ---------------------------------------------------------------- guard
function guard() {
  const root = new THREE.Group();
  const body = pivot(root);
  const navy = paint(C.navy), skin = paint(C.skin), black = paint(C.black);
  M(body, S(0.38), navy, 0, 1.12, 0).scale.set(1.05, 1.2, 0.85); // barrel chest
  const belt = M(body, new THREE.CylinderGeometry(0.37, 0.37, 0.09, 24), black, 0, 0.86, 0);
  belt.scale.z = 0.85;
  for (const y of [1.0, 1.18, 1.36]) M(body, S(0.03), paint(C.gold), 0, y, 0.33 - Math.abs(y - 1.18) * 0.2);
  const star = M(body, new THREE.CylinderGeometry(0.06, 0.06, 0.02, 5), paint(C.gold), -0.18, 1.3, 0.28);
  star.rotation.x = Math.PI / 2 - 0.3;
  const head = pivot(body, 0, 1.72, 0.02);
  M(head, S(0.3), skin, 0, 0, 0).scale.set(1, 1.05, 0.95);
  for (const s of [-1, 1]) M(head, S(0.07), skin, s * 0.3, 0, 0).scale.set(0.5, 1, 0.8);
  // Eyes on stalks so they can pop out in the take.
  const eyes = [pieEye(head, 0.09, -0.1, 0.08, 0.27, -0.15), pieEye(head, 0.09, 0.1, 0.08, 0.27, 0.15)];
  const stalks = [new Hose(head, 0.025, C.glove, 6, 6, 1, 0.012), new Hose(head, 0.025, C.glove, 6, 6, 1, 0.012)];
  const nose = M(head, S(0.09), paint(C.nose), 0, -0.04, 0.3);
  nose.scale.set(1.1, 0.9, 1);
  for (const s of [-1, 1]) { // handlebar moustache
    const m = M(head, S(0.08), black, s * 0.09, -0.13, 0.27);
    m.scale.set(1.3, 0.45, 0.5); m.rotation.z = s * 0.3;
  }
  const mouthO = M(head, S(0.06), flat(0x3a1410), 0, -0.21, 0.24);
  mouthO.scale.set(1, 1.2, 0.4); mouthO.userData.noLine = true;
  const hat = pivot(head, 0, 0.22, -0.02);
  M(hat, new THREE.CylinderGeometry(0.3, 0.26, 0.2, 24), paint(C.navyD), 0, 0.08, 0);
  M(hat, new THREE.CylinderGeometry(0.31, 0.31, 0.05, 24), black, 0, 0.0, 0).scale.z = 1.0;
  const visor = M(hat, new THREE.CylinderGeometry(0.22, 0.22, 0.03, 20, 1, false, -Math.PI / 2, Math.PI), black, 0, -0.01, 0.17);
  visor.rotation.x = 0.15;
  M(hat, new THREE.CylinderGeometry(0.05, 0.05, 0.02, 6), paint(C.gold), 0, 0.1, 0.28).rotation.x = Math.PI / 2;
  ink(root, 0.03);
  const legs = [new Hose(root, 0.075, C.navyD, 14, 8, 0.85, 0.028), new Hose(root, 0.075, C.navyD, 14, 8, 0.85, 0.028)];
  const arms = [new Hose(root, 0.065, C.navy, 14, 8, 0.8, 0.026), new Hose(root, 0.065, C.navy, 14, 8, 0.8, 0.026)];
  const shoes = [0, 1].map(() => { const f = pivot(root); M(f, S(0.13), black, 0, 0.02, 0.1).scale.set(0.85, 0.6, 1.6); ink(f, 0.025); return f; });
  const gloves = [glove(root, 1.25), glove(root, 1.25)];
  // Nightstick twirled in the right glove while he struts.
  const stick = pivot(gloves[1].g, 0, -0.06, 0.03);
  M(stick, new THREE.CylinderGeometry(0.025, 0.03, 0.5, 8), paint(0x5a3a26), 0, 0, 0).rotation.x = Math.PI / 2;
  ink(stick, 0.015);
  const hips = [V(-0.16, 0.85, 0), V(0.16, 0.85, 0)], shoulders = [V(-0.36, 1.42, 0), V(0.36, 1.42, 0)];
  const shadow = M(root, new THREE.CircleGeometry(0.5, 24), new THREE.MeshBasicMaterial({ color: 0x2a2018, transparent: true, opacity: 0.35, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.015; shadow.userData.noLine = true;
  const dust = puffs(6);

  function pose(p: Pose, t: number) {
    if (root.parent && dust.g.parent !== root.parent) root.parent.add(dust.g);
    dust.hide();
    root.position.set(p.x, 0, p.z);
    root.rotation.y = p.facing;
    const lt = t % 7;
    const { up, hit } = beat(t);
    let by = 0.04 * up, sy = 1 + 0.06 * up - 0.12 * hit, lean = 0, headTurn = 0, headTilt = Math.sin(t * Math.PI / BEAT) * 0.1;
    let eyePop = 0, hatY = 0, hatSpin = 0, mouthOpen = 0.2, stickSpin = 0, stickOn = false;
    const foot = [V(-0.17, 0, 0.02), V(0.17, 0, 0.02)];
    const hand = [V(-0.5, 0.85, 0.05), V(0.5, 0.85, 0.05)];
    let armBend = V(0, 0, -1), spread = [0, 0];
    if (p.gait === "walk") {
      // Strut: a step on every beat, knees kicking high, nightstick twirling.
      const ph = (t / (2 * BEAT)) % 1;
      for (let s = 0; s < 2; s++) {
        const q = (ph + s * 0.5) % 1;
        if (q < 0.5) foot[s].set(s ? 0.16 : -0.16, 0, 0.3 - 0.6 * (q / 0.5));
        else { const u = (q - 0.5) / 0.5; foot[s].set(s ? 0.16 : -0.16, 0.35 * Math.sin(Math.PI * u), -0.3 + 0.6 * ease(u)); }
      }
      by = 0.1 * up; sy = 1 + 0.1 * up - 0.14 * hit; lean = -0.08;
      const sw = Math.sin(ph * Math.PI * 2);
      hand[0].set(-0.42, 0.85 + 0.1 * Math.abs(sw), 0.35 * sw);
      hand[1].set(0.45, 1.0, 0.25);
      stickOn = true; stickSpin = t * 14;
      headTilt = Math.sin(t * Math.PI / BEAT) * 0.18;
    } else if (p.gait === "look") {
      if (lt < 4.1) {
        // Suspicious: leans in, glove shading his eyes, swaying on the beat.
        lean = 0.18; by = 0.03 * up;
        foot[0].set(-0.24, 0, 0.1); foot[1].set(0.24, 0, -0.05);
        hand[1].set(0.1, 1.98, 0.42); armBend.set(1, 0.5, 0);
        hand[0].set(-0.42, 0.8, 0.15);
        headTurn = p.look * 0.9;
        eyes.forEach((e) => (e.pupil.position.x = p.look * 0.04));
        mouthOpen = 0.1;
      } else {
        // THE TAKE: freeze, then shoot up tall, eyes rocket out on stalks, cap flies off.
        const k = lt - 4.1;
        const pop = clamp01((k - 0.08) / 0.07);
        const settle = k > 0.15 ? wobble(k - 0.15, 3.5, 24) : 1;
        sy = 1 + 0.65 * pop * settle; by = 0.25 * pop * Math.max(0, settle);
        eyePop = pop * (0.4 + 0.6 * Math.max(0, settle)) * 1.0;
        hatY = k < 0.08 ? 0 : Math.max(0, 1.5 * Math.sin(Math.PI * clamp01((k - 0.08) / 0.8)));
        hatSpin = hatY * 4;
        foot[0].set(-0.12, 0, 0); foot[1].set(0.12, 0, 0);
        hand[0].set(-0.7, 1.9 * pop + 0.8 * (1 - pop), 0); hand[1].set(0.7, 1.9 * pop + 0.8 * (1 - pop), 0);
        spread = [pop, pop]; mouthOpen = 0.2 + pop;
        headTurn = 1.7 * pop; // cheat the face toward the audience
        if (k > 0.6) { // then points at the thief, shaking with rage on the beat
          hand[1].set(0.25, 1.45, 0.9); armBend.set(0, 1, 0); spread = [1, 0];
          headTilt = Math.sin(t * 40) * 0.05;
        }
      }
    } else if (p.gait === "lunge") {
      // Windmill chase: legs whirl, arms out grabbing, hat clamped on.
      const w = (t / 0.3) * Math.PI * 2;
      for (let s = 0; s < 2; s++) {
        const a = w + s * Math.PI;
        foot[s].set(s ? 0.15 : -0.15, Math.max(0, 0.3 + 0.32 * Math.sin(a)), 0.1 + 0.45 * Math.cos(a));
      }
      lean = 0.4; by = 0.12; sy = 1.08;
      hand[0].set(-0.25, 1.5 + 0.1 * Math.sin(w * 2), 0.75); hand[1].set(0.25, 1.5 - 0.1 * Math.sin(w * 2), 0.75);
      spread = [0.5 + 0.5 * Math.sin(w * 2), 0.5 - 0.5 * Math.sin(w * 2)]; armBend.set(0, 1, 0);
      mouthOpen = 0.9;
      for (let i = 0; i < 6; i++) {
        const age = ((t / BEAT) * 2 + i / 3) % 2;
        const pt = V((hash(i + 9) - 0.5) * 0.4, 0, -0.4 - age * 1.0).applyAxisAngle(UP, p.facing).add(root.position);
        pt.y = 0.12 + age * 0.1;
        dust.show(i, pt, 1.2 * Math.max(0, 1 - age / 2) * (0.6 + age * 0.5));
      }
    } else {
      // Idle at the end: scratches his head, still bouncing.
      hand[1].set(0.2, 2.05, 0.1); armBend.set(1, 0, 0);
      headTurn = 0.3;
    }
    body.position.y = by;
    const sx = 1 / Math.sqrt(Math.max(0.3, sy));
    body.scale.set(sx, sy, sx);
    body.rotation.x = lean;
    head.rotation.set(0, headTurn, headTilt);
    head.scale.set(1 / sx * 0.9 + 0.1, 1 / sy, 1);
    eyes.forEach((e, i) => {
      const s = i ? 1 : -1;
      const base = V(s * 0.1, 0.08, 0.27);
      const out = V(s * (0.1 + 0.12 * eyePop), 0.08 + 0.2 * eyePop, 0.27 + 0.55 * eyePop);
      e.e.position.copy(out);
      e.e.scale.setScalar(1 + 1.2 * eyePop);
      stalks[i].mesh.visible = eyePop > 0.05;
      if (eyePop > 0.05) stalks[i].set(base, base.clone().lerp(out, 0.5).add(V(0, 0.08, 0)), out);
    });
    hat.position.y = 0.22 + hatY;
    hat.rotation.set(0, hatSpin, hatY * 0.25);
    guardTop = (1.72 + 0.35) * sy + by;
    mouthO.scale.set(1, 0.3 + mouthOpen * 1.2, 0.4);
    stick.visible = stickOn;
    stick.rotation.set(stickSpin, 0, 0);
    body.updateMatrix();
    for (let s = 0; s < 2; s++) {
      const hip = hips[s].clone().applyMatrix4(body.matrix);
      limb(legs[s], hip, foot[s], 0.92, V(0, 0, 1));
      shoes[s].position.copy(foot[s]);
      const sh = shoulders[s].clone().applyMatrix4(body.matrix);
      const at = limb(arms[s], sh, hand[s], 0.8, armBend.clone().setX(armBend.x + (s ? 0.5 : -0.5)));
      aim(gloves[s].g, hand[s], at);
      gloves[s].spread(spread[s]);
    }
  }
  return { group: root, pose };
}

// ---------------------------------------------------------------- stand and set
let guardTop = 2.1;
const bouncers: { o: THREE.Object3D; amp: number; ph: number }[] = [];
function stand(): StandRig {
  const g = new THREE.Group();
  const inner = pivot(g); // squashes on the beat; the corn dog sits on the outer group
  M(inner, new THREE.BoxGeometry(3.0, 2.6, 1.2), paint(C.cream), 0, 1.3, -0.3);
  M(inner, new THREE.BoxGeometry(3.1, 1.0, 0.85), paint(C.red), 0, 0.5, 0.65);
  for (let i = 0; i < 5; i++) M(inner, new THREE.BoxGeometry(0.08, 0.85, 0.02), paint(C.cream), -1.2 + i * 0.6, 0.5, 1.08);
  M(inner, new THREE.BoxGeometry(3.25, 0.09, 1.0), paint(C.wood), 0, 1.03, 0.65);
  // Scalloped striped awning.
  for (let i = 0; i < 8; i++) {
    const col = i % 2 ? C.cream : C.red;
    const a = M(inner, new THREE.BoxGeometry(0.4, 0.04, 1.1), paint(col), -1.4 + i * 0.4, 2.68, 0.5);
    a.rotation.x = 0.35;
    const sc = M(inner, new THREE.CylinderGeometry(0.2, 0.2, 0.04, 16, 1, false, 0, Math.PI), paint(col), -1.4 + i * 0.4, 2.48, 1.04);
    sc.rotation.set(Math.PI / 2, 0, Math.PI / 2);
  }
  for (const s of [-1, 1]) M(inner, new THREE.CylinderGeometry(0.05, 0.05, 1.5, 8), paint(C.wood), s * 1.45, 1.8, 1.05);
  ink(inner, 0.03);
  const sign = M(inner, new THREE.PlaneGeometry(2.0, 0.6), new THREE.MeshBasicMaterial({ transparent: true, map: canvasTex(512, 160, (c) => {
    c.fillStyle = "#1d1814"; c.beginPath(); c.ellipse(256, 80, 250, 74, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = "#ecd9a8"; c.beginPath(); c.ellipse(256, 80, 238, 62, 0, 0, Math.PI * 2); c.fill();
    c.font = "bold 84px Georgia, 'Times New Roman', serif"; c.textAlign = "center"; c.textBaseline = "middle";
    c.fillStyle = "#1d1814"; c.fillText("SNACKS", 260, 88);
    c.fillStyle = "#c2543f"; c.fillText("SNACKS", 254, 82);
  }) }), 0, 3.12, 0.4);
  sign.userData.noLine = true;
  const dog = new THREE.Group();
  M(dog, new THREE.CapsuleGeometry(0.07, 0.2, 4, 12), paint(C.mustard), 0, 0, 0).rotation.z = Math.PI / 2;
  M(dog, new THREE.CylinderGeometry(0.016, 0.016, 0.2, 6), paint(C.cream), 0.21, 0, 0).rotation.z = Math.PI / 2;
  ink(dog, 0.018);
  dog.position.set(-0.6, 1.15, 0.7);
  dog.userData.home = dog.position.clone();
  g.add(dog);
  return {
    group: g, cornDog: dog, counterTop: 1.08,
    pose: (_p, t) => {
      const { up, hit } = beat(t + 0.05);
      const sy = 1 + 0.035 * up - 0.05 * hit;
      inner.scale.set(1 / Math.sqrt(sy), sy, 1);
      inner.position.y = 0;
      if (dog.parent === g) dog.position.y = 1.15 + 0.05 * up;
    },
  };
}

function backdrop() {
  // Faded painted backdrop: pale sky, outlined puffy clouds, rolling hills and a distant coaster.
  const tex = canvasTex(1024, 256, (c) => {
    const gr = c.createLinearGradient(0, 0, 0, 256);
    gr.addColorStop(0, "#a9c4b4"); gr.addColorStop(0.6, "#e3dcb6"); gr.addColorStop(0.85, "#f0dfb4");
    c.fillStyle = gr; c.fillRect(0, 0, 1024, 256);
    c.lineWidth = 3; c.strokeStyle = "#2a201a";
    for (let k = 0; k < 6; k++) {
      const x = 80 + k * 170 + hash(k) * 40, y = 60 + hash(k + 3) * 40;
      c.fillStyle = "#f6efdc";
      c.beginPath();
      for (let i = 0; i < 5; i++) c.arc(x + i * 22 - 44, y - Math.sin((i / 4) * Math.PI) * 18, 18 + hash(k * 5 + i) * 6, Math.PI, 0);
      c.closePath(); c.fill(); c.stroke();
    }
    // Distant wooden roller coaster silhouette.
    c.strokeStyle = "#7d6a58"; c.lineWidth = 2;
    c.beginPath();
    for (let x = 560; x <= 860; x += 4) { const y = 185 - Math.max(0, Math.sin((x - 560) * 0.021)) * 55 - Math.max(0, Math.sin((x - 560) * 0.045)) * 15; if (x === 560) c.moveTo(x, y); else c.lineTo(x, y); }
    c.stroke();
    for (let x = 568; x <= 860; x += 16) { const y = 185 - Math.max(0, Math.sin((x - 560) * 0.021)) * 55 - Math.max(0, Math.sin((x - 560) * 0.045)) * 15; c.beginPath(); c.moveTo(x, y); c.lineTo(x, 205); c.stroke(); }
    c.fillStyle = "#8fa27a"; c.strokeStyle = "#2a201a"; c.lineWidth = 3;
    c.beginPath(); c.moveTo(0, 256);
    for (let x = 0; x <= 1024; x += 8) c.lineTo(x, 200 - Math.abs(Math.sin(x * 0.012)) * 30);
    c.lineTo(1024, 256); c.closePath(); c.fill(); c.stroke();
  });
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.x = 3;
  return tex;
}

function tree(scene: THREE.Scene, x: number, z: number, s: number, ph: number) {
  const t = pivot(scene, x, 0, z);
  const trunk = new Hose(t, 0.13 * s, C.wood, 10, 8, 0.7, 0.035);
  trunk.mesh.userData.trunk = s;
  const crown = pivot(t, 0, 1.6 * s, 0);
  for (const [dx, dy, r] of [[0, 0.2, 0.7], [0.5, -0.1, 0.45], [-0.5, -0.05, 0.5], [0.1, 0.65, 0.45]]) M(crown, S(r * s), paint(0x7f9a5a), dx * s, dy * s, 0);
  ink(crown, 0.04);
  bouncers.push({ o: t, amp: s, ph });
  t.userData.trunk = trunk; t.userData.crown = crown; t.userData.h = 1.6 * s;
}

/** Film look: two-strip fade, gate weave, flicker, grain, scratches, dust, vignette. */
const filmU = { frame: { value: 0 } };
const film = {
  uniforms: { tDiffuse: { value: null }, frame: filmU.frame, aspect: { value: 1 } },
  vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
  fragmentShader: `uniform sampler2D tDiffuse; uniform float frame; uniform float aspect; varying vec2 vUv;
    float h(float n){ return fract(sin(n * 91.345) * 47453.5453); }
    float h2(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + frame * 1.618) * 43758.5453); }
    void main(){
      vec2 uv = vUv + (vec2(h(frame), h(frame + 7.0)) - 0.5) * vec2(0.003, 0.005); // gate weave
      uv = (uv - 0.5) * 0.985 + 0.5;
      vec3 c = texture2D(tDiffuse, uv).rgb;
      float l = dot(c, vec3(0.3, 0.59, 0.11));
      c = mix(c, vec3(l), 0.35);                       // faded early colour
      c = c * vec3(1.06, 0.98, 0.82) + vec3(0.035, 0.025, 0.0); // warm, lifted blacks
      c *= 0.93 + 0.1 * h(frame * 3.1);               // flicker
      c += (h2(floor(vUv * vec2(640.0 * aspect, 640.0))) - 0.5) * 0.11; // grain
      float sx = h(floor(frame / 2.0) + 3.0);          // a scratch on some frames
      if (h(floor(frame / 2.0)) > 0.55 && abs(vUv.x - sx) < 0.0012) c = mix(c, vec3(0.95, 0.92, 0.8), 0.6);
      for (int i = 0; i < 3; i++) { vec2 d = vec2(h(frame + float(i) * 13.0), h(frame + float(i) * 29.0));
        if (h(frame + float(i)) > 0.6 && length((vUv - d) * vec2(aspect, 1.0)) < 0.004 + 0.004 * h(float(i) + frame)) c *= 0.25; }
      vec2 q = (vUv - 0.5) * vec2(aspect * 0.8, 1.0);
      c *= smoothstep(0.95, 0.3, length(q));           // vignette
      gl_FragColor = vec4(c, 1.0);
    }`,
};

export const hose: SampleStyle = {
  id: "hose", name: "1930s rubber hose", fov: 31,
  setup(scene, renderer) {
    renderer.toneMapping = THREE.NoToneMapping;
    bouncers.length = 0;
    scene.background = new THREE.Color(0xa9c4b4);
    const drum = M(scene, new THREE.CylinderGeometry(12, 12, 4.5, 64, 1, true), new THREE.MeshBasicMaterial({ map: backdrop(), side: THREE.BackSide }), 0, 2.2, 0);
    drum.userData.noLine = true;
    const ground = M(scene, new THREE.CircleGeometry(12.2, 64), paint(C.grass), 0, 0, 0);
    ground.rotation.x = -Math.PI / 2;
    const path = M(scene, new THREE.CircleGeometry(5.6, 48), paint(C.path), 0, 0.005, 0.6);
    path.rotation.x = -Math.PI / 2;
    tree(scene, -5.5, -3.3, 1.1, 0);
    tree(scene, 5.1, -3.6, 1.3, 1);
    tree(scene, 6.4, 1.3, 0.9, 0);
    tree(scene, -7.0, 0.8, 1.0, 1);
    // A lamp post that bounces too.
    const lamp = pivot(scene, 3.3, 0, -0.6);
    const pole = new Hose(lamp, 0.05, 0x2c2a2a, 8, 8, 0.8, 0.025);
    pole.mesh.userData.trunk = 1.2;
    const lampHead = pivot(lamp, 0, 2.5, 0);
    M(lampHead, S(0.17), paint(0xf2e3a8), 0, 0, 0);
    ink(lampHead, 0.03);
    lamp.userData.trunk = pole; lamp.userData.crown = lampHead; lamp.userData.h = 2.5;
    bouncers.push({ o: lamp, amp: 0.4, ph: 1 });
  },
  raccoon, guard, stand,
  frame(t, scene) {
    filmU.frame.value = Math.floor(t * 24);
    // Keep the stage's "?"/"!" card above the guard's head as he stretches.
    scene.children.forEach((o) => { if ((o as THREE.Sprite).isSprite && o.renderOrder === 10 && o.visible) o.position.y = Math.max(2.45, guardTop + 0.35); });
    // The whole set dances: trunks bend side to side, crowns squash on the beat.
    for (const { o, amp, ph } of bouncers) {
      const { up, hit } = beat(t);
      const sway = Math.sin((t / BEAT) * Math.PI + ph * Math.PI) * 0.25 * amp;
      const h = o.userData.h as number;
      const top = V(sway, h * (1 - 0.06 * hit + 0.03 * up), 0);
      (o.userData.trunk as Hose).set(V(0, 0, 0), V(-sway * 0.6, h * 0.5, 0), top);
      const crown = o.userData.crown as THREE.Object3D;
      crown.position.copy(top);
      const sq = 1 + 0.08 * up - 0.12 * hit;
      crown.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq));
      crown.rotation.z = -sway * 0.4;
    }
  },
  post(renderer, scene, camera) {
    const c = new EffectComposer(renderer);
    c.addPass(new RenderPass(scene, camera));
    const fp = new ShaderPass(film);
    fp.uniforms.frame = filmU.frame;
    c.addPass(fp);
    c.addPass(new OutputPass());
    return {
      render: () => c.render(),
      setSize: (w, h) => { const d = renderer.getPixelRatio(); c.setPixelRatio(d); c.setSize(w, h); fp.uniforms.aspect.value = w / h; },
    };
  },
  mark(g, ch) {
    // Ink on a cream card, wobbly and outlined like an old title card.
    g.clearRect(0, 0, 128, 128);
    g.save(); g.translate(64, 64);
    g.fillStyle = "#f3e6c6"; g.strokeStyle = "#1d1814"; g.lineWidth = 6;
    g.beginPath();
    for (let i = 0; i <= 24; i++) { const a = (i / 24) * Math.PI * 2, r = 50 + Math.sin(i * 2.7) * 4; g.lineTo(Math.cos(a) * r, Math.sin(a) * r * 0.95); }
    g.closePath(); g.fill(); g.stroke();
    g.font = "bold 86px Georgia, 'Times New Roman', serif"; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillStyle = ch === "!" ? "#b8402e" : "#1d1814";
    g.fillText(ch, 0, 6);
    g.lineWidth = 3; g.strokeStyle = "#1d1814"; g.strokeText(ch, 0, 6);
    g.restore();
  },
};
