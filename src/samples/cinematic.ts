// CINEMATIC REALISM (the open-world-blockbuster look, as far as honest procedural three.js goes).
// Look: golden-hour Sky baked into PMREM, AgX tone mapping, soft sun shadows plus contact blobs,
// exp haze, instanced wind-blown grass, a weathered metal-and-wood kiosk, a shell-fur raccoon with
// real proportions and an ordinary guard. Post: depth-blended half-res focus pull, bloom, a split-tone
// grade (warm highlights, teal shadows), vignette, film grain, handheld camera.
// Motion: no squash, no takes. Feet are planted by a phase clock (every footfall is computed from where
// the body will be at mid-stance) and legs reach them with analytic two-bone IK. Pelvis, tail, head and
// arms ride damped springs. The comedy is played straight.
import * as THREE from "three";
import { Sky } from "three/examples/jsm/objects/Sky.js";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Pose, Rig, SampleStyle, StandRig } from "./types";

const LOOP = 7;
const COUNTER_H = 0.95;
const STAND_Z = -1.2;
const TAU = Math.PI * 2;

// ---------------------------------------------------------------- small math
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const sstep = (a: number, b: number, x: number) => { const u = clamp((x - a) / (b - a)); return u * u * (3 - 2 * u); };
const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
const win = (t: number, a: number, b: number, c: number, d: number) => sstep(a, b, t) * (1 - sstep(c, d, t));
function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** Smooth noise-ish signal from a few incommensurate sines (deterministic handheld / breathing). */
const wob = (t: number, s: number) => Math.sin(t * 1.13 + s) * 0.5 + Math.sin(t * 2.71 + s * 2.3) * 0.3 + Math.sin(t * 5.3 + s * 4.1) * 0.2;

/** Hermite keyframe track: Catmull-Rom tangents, zero tangents on holds and extrema (no overshoot). */
function track(keys: number[][]) {
  const n = keys.length, dim = keys[0].length - 1;
  const tan = keys.map((k, i) => {
    const out: number[] = [];
    for (let d = 1; d <= dim; d++) {
      if (i === 0 || i === n - 1) { out.push(0); continue; }
      const a = keys[i - 1], b = keys[i + 1];
      if ((k[d] - a[d]) * (b[d] - k[d]) <= 1e-9) { out.push(0); continue; }
      out.push((b[d] - a[d]) / (b[0] - a[0]));
    }
    return out;
  });
  return (t: number): number[] => {
    if (t <= keys[0][0]) return keys[0].slice(1);
    if (t >= keys[n - 1][0]) return keys[n - 1].slice(1);
    let i = 0;
    while (keys[i + 1][0] < t) i++;
    const a = keys[i], b = keys[i + 1], h = b[0] - a[0], u = (t - a[0]) / h;
    const u2 = u * u, u3 = u2 * u;
    const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
    const r: number[] = [];
    for (let d = 1; d <= dim; d++) r.push(h00 * a[d] + h10 * h * tan[i][d - 1] + h01 * b[d] + h11 * h * tan[i + 1][d - 1]);
    return r;
  };
}
const track1 = (keys: number[][]) => { const f = track(keys); return (t: number) => f(t)[0]; };

/** Critically-damped-ish spring, integrated in fixed substeps; snaps on time jumps. */
class Spr {
  x = 0; v = 0; ok = false;
  step(target: number, dt: number, f = 4, z = 0.75) {
    if (!this.ok || dt <= 0 || dt > 0.25) { this.x = target; this.v = 0; this.ok = true; return this.x; }
    const w = TAU * f, n = Math.ceil(dt * 240), h = dt / n;
    for (let i = 0; i < n; i++) { this.v += (w * w * (target - this.x) - 2 * z * w * this.v) * h; this.x += this.v * h; }
    return this.x;
  }
}

/** Ground height: the counter top is a walkable surface. */
const groundAt = (x: number, z: number) => (x > -1.27 && x < 1.27 && z > -2.0 && z < -0.25 ? COUNTER_H : 0);

// ---------------------------------------------------------------- phase clock + foot planting
type Body = { x: number; z: number; yaw: number };
type GaitP = { duty: number; lift: number };
/** Integrates a step frequency over the loop so phase is a pure function of time. */
function phaseClock(freq: (t: number) => number) {
  const dt = 1 / 240, N = Math.ceil(LOOP / dt) + 2;
  const tab = new Float64Array(N);
  for (let i = 1; i < N; i++) tab[i] = tab[i - 1] + freq((i - 0.5) * dt) * dt;
  const at = (t: number) => { const f = clamp(t, 0, LOOP) / dt, i = Math.min(N - 2, Math.floor(f)); return lerp(tab[i], tab[i + 1], f - i); };
  const inv = (P: number) => {
    if (P <= tab[0]) return 0;
    if (P >= tab[N - 1]) return (N - 1) * dt;
    let lo = 0, hi = N - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (tab[m] <= P) lo = m; else hi = m; }
    return (lo + (P - tab[lo]) / (tab[hi] - tab[lo])) * dt;
  };
  return { at, inv };
}
type FootOut = { pos: THREE.Vector3; stance: boolean; s: number };
/** Where a foot is at time t: planted at the hip's ground point at mid-stance, or swinging between plants. */
function footAt(clock: ReturnType<typeof phaseClock>, off: number, t: number, offX: number, offZ: number,
  body: (t: number) => Body, gp: (t: number) => GaitP, out: THREE.Vector3): FootOut {
  const P = clock.at(t) + off, k = Math.floor(P), u = P - k;
  const plant = (kk: number, v: THREE.Vector3) => {
    const tl = clock.inv(kk - off), d = gp(tl).duty;
    const b = body(clock.inv(kk - off + d / 2));
    const c = Math.cos(b.yaw), s = Math.sin(b.yaw);
    const x = b.x + offX * c + offZ * s, z = b.z - offX * s + offZ * c;
    return v.set(x, groundAt(x, z), z);
  };
  const g = gp(clock.inv(k - off));
  if (u < g.duty) { plant(k, out); return { pos: out, stance: true, s: u / g.duty }; }
  const s = (u - g.duty) / (1 - g.duty);
  const a = plant(k, _fa), b = plant(k + 1, _fb);
  const dist = Math.hypot(b.x - a.x, b.z - a.z);
  const e = s * s * (3 - 2 * s);
  out.set(lerp(a.x, b.x, e), lerp(a.y, b.y, e), lerp(a.z, b.z, e));
  out.y += Math.sin(Math.PI * Math.pow(s, 0.8)) * g.lift * clamp(dist / 0.12) + Math.abs(b.y - a.y) * 0.15 * Math.sin(Math.PI * s);
  return { pos: out, stance: false, s };
}
const _fa = new THREE.Vector3(), _fb = new THREE.Vector3();

// ---------------------------------------------------------------- analytic two-bone IK leg
class Leg {
  hip: THREE.Group; knee: THREE.Group; ankle: THREE.Group;
  constructor(parent: THREE.Object3D, at: THREE.Vector3, public L1: number, public L2: number, public bend: 1 | -1) {
    this.hip = new THREE.Group(); this.hip.position.copy(at); this.hip.rotation.order = "ZXY"; parent.add(this.hip);
    this.knee = new THREE.Group(); this.knee.position.set(0, -L1, 0); this.hip.add(this.knee);
    this.ankle = new THREE.Group(); this.ankle.position.set(0, -L2, 0); this.knee.add(this.ankle);
  }
  /** Reach a world-space target; orient the foot to footQ (world) if given. */
  solve(target: THREE.Vector3, footQ?: THREE.Quaternion) {
    const par = this.hip.parent!;
    const d = par.worldToLocal(_v1.copy(target)).sub(this.hip.position);
    const phi = Math.atan2(d.x, -d.y);
    const yz = Math.hypot(d.x, d.y);
    const len = clamp(d.length(), Math.abs(this.L1 - this.L2) + 0.01, (this.L1 + this.L2) * 0.999);
    const th = Math.atan2(-d.z, yz);
    const a1 = Math.acos(clamp((this.L1 ** 2 + len ** 2 - this.L2 ** 2) / (2 * this.L1 * len), -1, 1));
    const kIn = Math.acos(clamp((this.L1 ** 2 + this.L2 ** 2 - len ** 2) / (2 * this.L1 * this.L2), -1, 1));
    const bend = Math.PI - kIn;
    this.hip.rotation.set(th - this.bend * a1, 0, phi);
    this.knee.rotation.set(this.bend * bend, 0, 0);
    if (footQ) {
      this.knee.updateWorldMatrix(true, false);
      this.knee.getWorldQuaternion(_q1);
      this.ankle.quaternion.copy(_q1.invert().multiply(footQ));
    }
  }
}
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q1 = new THREE.Quaternion(), _e1 = new THREE.Euler();
const worldQ = (pitch: number, yaw: number, roll = 0) => new THREE.Quaternion().setFromEuler(_e1.set(pitch, yaw, roll, "YXZ"));

// ---------------------------------------------------------------- geometry helpers
/** Revolve a profile [axial, radius][] around +Z, then let a deform function sculpt it. */
function latheZ(profile: [number, number][], seg: number, deform?: (v: THREE.Vector3) => void) {
  const pts = profile.map(([a, r]) => new THREE.Vector2(Math.max(r, 0.0001), a));
  let g: THREE.BufferGeometry = new THREE.LatheGeometry(pts, seg);
  g.rotateX(Math.PI / 2);
  g.deleteAttribute("uv"); g.deleteAttribute("normal");
  g = mergeVertices(g, 1e-5);
  if (deform) {
    const p = g.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); deform(v); p.setXYZ(i, v.x, v.y, v.z); }
  }
  g.computeVertexNormals();
  return g;
}
/** Revolve around +Y (for limbs and the guard's torso). */
function latheY(profile: [number, number][], seg: number, sx = 1, sz = 1) {
  const g = new THREE.LatheGeometry(profile.map(([y, r]) => new THREE.Vector2(Math.max(r, 0.0001), y)), seg);
  g.scale(sx, 1, sz);
  g.computeVertexNormals();
  return g;
}
/** Tapered limb hanging down from its pivot. */
const limb = (L: number, r0: number, r1: number, seg = 12) =>
  latheY([[0.012, 0], [0.008, r0 * 0.8], [0, r0], [-L * 0.5, (r0 + r1) / 2], [-L, r1], [-L - r1 * 0.5, r1 * 0.7], [-L - r1 * 0.8, 0]], seg);
function mesh(parent: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, cast = true) {
  const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = cast; o.receiveShadow = true; parent.add(o); return o;
}
const grp = (parent: THREE.Object3D, x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };
const ell = (rx: number, ry: number, rz: number, w = 18, h = 12) => new THREE.SphereGeometry(1, w, h).scale(rx, ry, rz);

// ---------------------------------------------------------------- procedural textures
function canv(w: number, h: number) { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; }
function tex(c: HTMLCanvasElement, color: boolean, rx = 1, ry = 1) {
  const t = new THREE.CanvasTexture(c);
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry);
  t.anisotropy = 4;
  return t;
}
type WearOpts = { base: string; under?: string; rough?: number; corr?: number; planks?: number; chips?: number; rust?: number; dirt?: number; scratches?: number; blotch?: number };
/** Weathered surface: paint with blotches, chipped to primer, rust streaks, grime at the bottom; plus a matching roughness map. */
function wear(w: number, h: number, seed: number, o: WearOpts, rx = 1, ry = 1) {
  const R = rng(seed);
  const c = canv(w, h), g = c.getContext("2d")!;
  const rc = canv(w, h), r = rc.getContext("2d")!;
  const rv = Math.round((o.rough ?? 0.6) * 255);
  g.fillStyle = o.base; g.fillRect(0, 0, w, h);
  r.fillStyle = `rgb(${rv},${rv},${rv})`; r.fillRect(0, 0, w, h);
  for (let i = 0; i < (o.blotch ?? 160); i++) { // uneven fading
    const x = R() * w, y = R() * h, s = 6 + R() * w * 0.12, l = R() < 0.5;
    const gr = g.createRadialGradient(x, y, 0, x, y, s);
    gr.addColorStop(0, l ? "rgba(255,250,235,0.09)" : "rgba(30,20,10,0.08)"); gr.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = gr; g.fillRect(x - s, y - s, s * 2, s * 2);
    const q = Math.round(rv + (l ? 25 : -20));
    const rg = r.createRadialGradient(x, y, 0, x, y, s); rg.addColorStop(0, `rgba(${q},${q},${q},0.35)`); rg.addColorStop(1, `rgba(${q},${q},${q},0)`);
    r.fillStyle = rg; r.fillRect(x - s, y - s, s * 2, s * 2);
  }
  if (o.corr) { // corrugation shading
    const n = o.corr;
    for (let i = 0; i < n; i++) {
      const x0 = (i / n) * w, gr = g.createLinearGradient(x0, 0, x0 + w / n, 0);
      gr.addColorStop(0, "rgba(0,0,0,0.16)"); gr.addColorStop(0.5, "rgba(255,255,255,0.07)"); gr.addColorStop(1, "rgba(0,0,0,0.16)");
      g.fillStyle = gr; g.fillRect(x0, 0, w / n + 1, h);
    }
  }
  if (o.planks) { // planks + grain
    const n = o.planks;
    for (let i = 0; i < n; i++) {
      const y0 = (i / n) * h;
      g.fillStyle = `rgba(${R() < 0.5 ? "40,25,10" : "255,240,220"},${0.04 + R() * 0.06})`; g.fillRect(0, y0, w, h / n);
      for (let k = 0; k < 14; k++) {
        g.strokeStyle = `rgba(50,30,15,${0.05 + R() * 0.12})`; g.lineWidth = 0.6 + R();
        g.beginPath(); const yy = y0 + R() * (h / n); g.moveTo(0, yy);
        for (let x = 0; x <= w; x += w / 8) g.lineTo(x, yy + Math.sin(x * 0.02 + k) * 2 * R());
        g.stroke();
      }
      g.fillStyle = "rgba(20,12,6,0.55)"; g.fillRect(0, y0, w, 1.5);
      r.fillStyle = "rgba(255,255,255,0.5)"; r.fillRect(0, y0, w, 2);
    }
  }
  for (let i = 0; i < (o.chips ?? 0); i++) { // chipped paint
    const x = R() * w, y = (R() ** 0.7) * h, s = 1 + R() * 4;
    g.fillStyle = o.under ?? "#777"; r.fillStyle = "rgb(235,235,235)";
    g.beginPath(); r.beginPath();
    for (let k = 0; k < 7; k++) { const a = (k / 7) * TAU, rr = s * (0.5 + R()); const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr * 0.7; if (k) { g.lineTo(px, py); r.lineTo(px, py); } else { g.moveTo(px, py); r.moveTo(px, py); } }
    g.fill(); r.fill();
  }
  for (let i = 0; i < (o.rust ?? 0); i++) { // rust streaks running down from fixings
    const x = R() * w, y = R() * h * 0.5, l = h * (0.15 + R() * 0.5), ww = 2 + R() * 6;
    const gr = g.createLinearGradient(0, y, 0, y + l);
    gr.addColorStop(0, "rgba(110,50,20,0.55)"); gr.addColorStop(1, "rgba(110,60,25,0)");
    g.fillStyle = gr; g.fillRect(x, y, ww, l);
    g.fillStyle = "rgba(80,35,15,0.7)"; g.beginPath(); g.arc(x + ww / 2, y, ww * 0.6, 0, TAU); g.fill();
    r.fillStyle = "rgba(240,240,240,0.5)"; r.fillRect(x, y, ww, l * 0.6);
  }
  for (let i = 0; i < (o.scratches ?? 0); i++) {
    g.strokeStyle = `rgba(255,245,230,${0.08 + R() * 0.15})`; g.lineWidth = 0.7;
    const x = R() * w, y = R() * h, a = R() * TAU, l = 5 + R() * 30;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  if (o.dirt) {
    const gr = g.createLinearGradient(0, h * (1 - o.dirt), 0, h);
    gr.addColorStop(0, "rgba(60,45,30,0)"); gr.addColorStop(1, "rgba(55,40,25,0.6)");
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  }
  return { map: tex(c, true, rx, ry), rough: tex(rc, false, rx, ry) };
}
const pbr = (o: WearOpts, seed: number, w = 256, h = 256, metal = 0, rx = 1, ry = 1) => {
  const t = wear(w, h, seed, o, rx, ry);
  return new THREE.MeshStandardMaterial({ map: t.map, roughnessMap: t.rough, roughness: 1, metalness: metal });
};
function blobTex() {
  const c = canv(128, 128), g = c.getContext("2d")!;
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, "rgba(0,0,0,0.75)"); gr.addColorStop(0.45, "rgba(0,0,0,0.38)"); gr.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}
let _blob: THREE.Texture | null = null;
function contactBlob(parent: THREE.Object3D, sx: number, sz: number, op = 0.6) {
  _blob ??= blobTex();
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: _blob, transparent: true, opacity: op, depthWrite: false, toneMapped: false }));
  m.scale.set(sx, 1, sz); m.renderOrder = 1; parent.add(m);
  return m;
}

// ---------------------------------------------------------------- shell fur
type FurU = { [k: string]: THREE.IUniform };
/** Shell-textured fur: an InstancedMesh draws the same geometry N times, each pushed out along the normal;
 *  a 3D hash strand mask discards between strands. Mode picks the coat pattern (body, head mask, tail rings, limb). */
function furMat(mode: number, c1: number, c2: number, c3: number, len: number, shells: number, dens: number, tailLen = -1) {
  const u: FurU = {
    uLen: { value: len }, uShells: { value: shells }, uMode: { value: mode }, uDens: { value: dens }, uTailLen: { value: tailLen },
    uBend: { value: new THREE.Vector2() },
    uC1: { value: new THREE.Color(c1) }, uC2: { value: new THREE.Color(c2) }, uC3: { value: new THREE.Color(c3) },
  };
  const head = /* glsl */`
    uniform float uLen, uShells, uTailLen; uniform vec2 uBend;
    varying float vShell; varying vec3 vObj;
    mat3 tailRot(float bx, float by){
      mat3 RX = mat3(1.,0.,0., 0.,cos(bx),sin(bx), 0.,-sin(bx),cos(bx));
      mat3 RY = mat3(cos(by),0.,-sin(by), 0.,1.,0., sin(by),0.,cos(by));
      return RY * RX;
    }
`;
  const begin = /* glsl */`
    float tS = uTailLen > 0. ? max(0., -position.z) / uTailLen : 0.;
    mat3 RB = tailRot(uBend.x * tS, uBend.y * tS);
    mat3 RH = tailRot(uBend.x * tS * 0.5, uBend.y * tS * 0.5);
    vec3 transformed = uTailLen > 0. ? RB * vec3(position.xy, 0.) + RH * vec3(0., 0., position.z) : vec3(position);
    #ifdef USE_INSTANCING
      float hS = float(gl_InstanceID) / uShells;
    #else
      float hS = 0.;
    #endif
    vShell = hS; vObj = position;
    transformed += normalize(RB * normal) * hS * uLen + vec3(0., -1., 0.) * hS * hS * uLen * 0.45;`;
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.93, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = head + sh.vertexShader
      .replace("#include <beginnormal_vertex>", `float tS0 = uTailLen > 0. ? max(0., -position.z) / uTailLen : 0.;
        vec3 objectNormal = tailRot(uBend.x * tS0, uBend.y * tS0) * vec3(normal);
        #ifdef USE_TANGENT
        vec3 objectTangent = vec3(tangent.xyz);
        #endif`)
      .replace("#include <begin_vertex>", begin);
    sh.fragmentShader = /* glsl */`
      uniform float uMode, uDens, uShells, uTailLen; uniform vec3 uC1, uC2, uC3;
      varying float vShell; varying vec3 vObj;
      float hash13(vec3 p3){ p3 = fract(p3 * .1031); p3 += dot(p3, p3.zyx + 31.32); return fract((p3.x + p3.y) * p3.z); }
      float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
        return mix(mix(mix(hash13(i), hash13(i+vec3(1,0,0)), f.x), mix(hash13(i+vec3(0,1,0)), hash13(i+vec3(1,1,0)), f.x), f.y),
                   mix(mix(hash13(i+vec3(0,0,1)), hash13(i+vec3(1,0,1)), f.x), mix(hash13(i+vec3(0,1,1)), hash13(i+vec3(1,1,1)), f.x), f.y), f.z); }
      vec3 coat(vec3 p){
        vec3 col = uC1;
        float big = n3(p * 18.);
        if (uMode < 0.5) {            // body: darker saddle, paler belly, grizzle
          col *= mix(0.85, 1.12, big);
          col = mix(col, uC2, smoothstep(0.05, 0.13, p.y) * 0.45);
          col = mix(col, uC3 * 0.8, smoothstep(-0.03, -0.11, p.y) * 0.5);
        } else if (uMode < 1.5) {     // head: black mask, white brows and muzzle, dark nose bridge
          float ax = abs(p.x);
          float white = 0.;
          white = max(white, smoothstep(0.055, 0.075, p.z) * smoothstep(0.004, -0.008, p.y));
          white = max(white, step(0.026, p.y) * step(p.y, 0.046) * step(0.008, ax) * step(ax, 0.06) * step(0.012, p.z));
          white = max(white, step(-0.034, p.y) * step(p.y, -0.006) * step(0.022, ax) * step(-0.01, p.z) * step(p.z, 0.07));
          col = mix(col, uC3, white);
          float m1 = length(vec2((ax - 0.033) / 0.027, (p.y - 0.010) / 0.018));
          float m2 = length(vec2((ax - 0.05) / 0.02, (p.y + 0.008) / 0.02)) + step(p.z, -0.02) * 2.;
          float mask = (1. - smoothstep(0.85, 1.05, min(m1, m2))) * step(-0.005, p.z) * step(p.z, 0.1);
          col = mix(col, uC2, mask);
          col = mix(col, mix(uC1, uC2, 0.55), step(ax, 0.011) * step(0.02, p.z) * step(-0.004, p.y) * (1. - mask));
          col = mix(col, uC2 * 1.4, step(ax, 0.006) * step(p.z, 0.0) * step(0.03, p.y) * 0.6);
        } else if (uMode < 2.5) {     // tail: rings, black tip
          float s = clamp(-p.z / uTailLen, 0., 1.);
          float ring = step(fract(s * 5.0 + 0.15), 0.42) * step(0.1, s);
          col = mix(uC1 * mix(0.9, 1.1, big), uC2, max(ring, step(0.88, s)));
        } else {                      // limb: grey to dark brown toward the paw
          col = mix(uC1, uC2, smoothstep(-0.02, -0.1, p.y));
        }
        return col;
      }
    ` + sh.fragmentShader.replace("#include <color_fragment>", /* glsl */`
      #include <color_fragment>
      {
        vec3 cell = floor(vObj * uDens);
        float rnd = hash13(cell);
        vec3 fr = fract(vObj * uDens) - 0.5;
        float hS = vShell;
        if (hS > 0.001) {
          float sh = 0.3 + 0.7 * rnd;
          if (hS > sh) discard;
          if (length(fr) > 0.62 * (1. - hS / sh) + 0.06) discard;
        }
        vec3 col = coat(vObj);
        col *= mix(0.42, 1.05, sqrt(hS));                                         // root self-shadowing
        col = mix(col, uC3, smoothstep(0.65, 1.0, hS) * step(0.55, rnd) * (uMode < 1.5 ? 0.3 : 0.12)); // pale agouti tips
        col = mix(col, uC2 * 0.6, step(0.93, rnd) * smoothstep(0.4, 0.9, hS) * 0.6);                    // dark guard hairs
        col *= mix(0.9, 1.1, hash13(cell + 17.));
        diffuseColor.rgb = col;
      }`);
  };
  m.customProgramCacheKey = () => "cine-fur";
  m.userData.u = u;
  // Shadows: bend the tail in the depth pass too.
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  depth.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = head + sh.vertexShader.replace("#include <begin_vertex>", begin);
  };
  depth.customProgramCacheKey = () => "cine-fur-depth";
  m.userData.depth = depth;
  return m;
}
function furMesh(parent: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.MeshStandardMaterial, x = 0, y = 0, z = 0) {
  const n = (m.userData.u as FurU).uShells.value as number;
  const o = new THREE.InstancedMesh(g, m, n + 1);
  o.position.set(x, y, z);
  o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
  o.customDepthMaterial = m.userData.depth;
  parent.add(o);
  return o;
}

// ---------------------------------------------------------------- raccoon timeline (its own choreography inside the stage's beats)
const rXZ = track([
  [0, -2.95, 1.05], [0.95, -2.05, 0.8], [1.4, -2.05, 0.8], [2.15, -1.2, 0.55], [3.0, -1.2, 0.55],
  [3.14, -1.0, 0.2], [3.32, -0.82, -0.14], [3.47, -0.7, -0.4], [3.62, -0.6, -0.52], [3.72, -0.52, -0.54],
  [4.32, -0.52, -0.54], [4.5, -0.64, -0.44], [4.6, -0.8, -0.32], [4.82, -1.42, 0.42], [5.0, -1.8, 0.9],
  [5.6, -3.4, 1.25], [6.4, -6.2, 1.85], [7, -8.6, 2.2],
]);
const rYk = track1([[0, 0], [3.14, 0], [3.32, 0.42], [3.47, 0.8], [3.62, COUNTER_H], [4.6, COUNTER_H], [4.67, 1.0], [4.84, 0.0], [7, 0]]);
const rPitch = track1([[0, 0], [2.9, 0], [3.08, -0.07], [3.16, -0.12], [3.3, 0.85], [3.45, 0.6], [3.6, 0.1], [3.7, 0], [3.74, 0], [3.84, 0.85],
  [3.98, 0.8], [4.1, 0.08], [4.32, 0.04], [4.55, -0.2], [4.62, -0.28], [4.74, -0.6], [4.84, -0.3], [5.0, 0], [7, 0]]);
const rCrouch = track1([[0, 0.035], [0.95, 0.045], [1.4, 0.05], [2.15, 0.055], [3.0, 0.07], [3.14, 0.11], [3.2, 0], [3.6, 0.04], [3.7, 0.01],
  [4.32, 0.03], [4.58, 0.09], [4.64, 0], [4.86, 0.07], [5.0, 0.02], [7, 0.02]]);
const rYaw = track1([[0, 1.84], [0.95, 1.86], [1.4, 1.92], [2.15, 1.86], [2.6, 1.95], [3.0, 2.3], [3.14, 2.55], [3.6, 2.45], [3.74, 1.62],
  [4.32, 1.62], [4.6, -0.85], [5.0, -1.2], [5.5, -1.36], [7, -1.36]]);
const rLook = track1([[0, 0], [0.9, 0.1], [1.05, -0.3], [1.22, 0.25], [1.4, 0], [2.15, 0], [2.3, -0.85], [2.75, -0.85], [2.9, -0.2], [3.0, 0.05],
  [3.6, 0], [4.1, 0], [4.16, -0.97], [4.3, -0.97], [4.45, 0.3], [4.6, 0], [7, 0]]);
const rHeadP = track1([[0, -0.15], [0.9, -0.3], [1.02, -0.62], [1.35, -0.55], [1.45, -0.12], [2.15, -0.05], [2.9, 0.05], [3.05, 0.45], [3.2, 0.3],
  [3.6, -0.1], [3.72, -0.4], [3.82, -0.1], [3.98, 0], [4.1, 0.1], [4.32, 0.1], [4.55, -0.55], [4.8, -0.3], [5.0, -0.05], [7, -0.05]]);
const rSniff = track1([[0, 0], [0.92, 0], [1.02, 1], [1.33, 1], [1.43, 0], [2.3, 0], [2.4, 0.5], [2.8, 0.5], [2.9, 0], [3.64, 0], [3.7, 1], [3.77, 0], [7, 0]]);
const rBody = (t: number): Body => { const [x, z] = rXZ(t); return { x, z, yaw: rYaw(t) }; };
const rSpeed = (t: number) => { const a = rXZ(t - 0.01), b = rXZ(t + 0.01); return Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.02; };
const gallopW = (t: number) => sstep(4.9, 5.0, t);
const rClock = phaseClock((t) => lerp(1.3 + Math.min(rSpeed(t), 1.6) / 0.42, 0.5 + rSpeed(t) / 0.95, gallopW(t)));
const rGait = (t: number): GaitP => gallopW(t) > 0.5 ? { duty: 0.36, lift: 0.07 } : { duty: 0.64, lift: 0.045 };
// Leg order: front-left, front-right, hind-left, hind-right (left = +x).
const WALK_OFF = [0.25, 0.75, 0, 0.5], GALLOP_OFF = [0.44, 0.56, 0, 0.09];

/** Where the raccoon's right hand holds the corn dog (stand-local), shared with the stand's pose. */
const dogHold = { on: false, pos: new THREE.Vector3(), q: new THREE.Quaternion() };

function raccoon(): Rig {
  const root = new THREE.Group();
  const HIP_H = 0.27;
  const body = grp(root, 0, HIP_H, -0.19); // pitch pivot at the hind hips
  body.rotation.order = "YXZ";
  const GREY = 0x77726b, DARK = 0x16130f, PALE = 0xd8d2c6;
  // Torso: hunched, rump higher and heavier than the chest.
  const torsoG = latheZ([[-0.15, 0], [-0.135, 0.06], [-0.1, 0.105], [-0.03, 0.128], [0.06, 0.125], [0.16, 0.112], [0.26, 0.1], [0.34, 0.088], [0.4, 0.07], [0.43, 0]], 28,
    (v) => { v.x *= 0.92; if (v.y < 0) v.y *= 1.08; v.y += 0.02 - 0.075 * sstep(-0.05, 0.42, v.z); });
  furMesh(body, torsoG, furMat(0, GREY, DARK, PALE, 0.024, 10, 240));
  // Neck and head (held low, below the line of the back).
  const neckG = ell(0.068, 0.07, 0.09);
  furMesh(body, neckG, furMat(0, GREY, DARK, PALE, 0.02, 8, 240), 0, -0.04, 0.42);
  const headPivot = grp(body, 0, -0.03, 0.47);
  const head = grp(headPivot, 0, 0, 0.05);
  const headG = latheZ([[-0.06, 0], [-0.055, 0.034], [-0.035, 0.058], [0, 0.066], [0.03, 0.056], [0.06, 0.04], [0.09, 0.024], [0.115, 0.013], [0.126, 0]], 26,
    (v) => { v.x *= lerp(1.3, 1.0, sstep(0, 0.09, v.z)); v.y *= 0.86; v.y -= 0.02 * sstep(0.02, 0.11, v.z); if (v.y > 0.03) v.y = 0.03 + (v.y - 0.03) * 0.6; });
  furMesh(head, headG, furMat(1, GREY, DARK, PALE, 0.011, 7, 420));
  const black = new THREE.MeshStandardMaterial({ color: 0x0b0a09, roughness: 0.35 });
  const eyeM = new THREE.MeshStandardMaterial({ color: 0x050403, roughness: 0.08 });
  mesh(head, ell(0.012, 0.009, 0.01), black, 0, -0.018, 0.124);
  for (const s of [-1, 1]) {
    mesh(head, ell(0.0085, 0.0085, 0.0075), eyeM, s * 0.031, 0.013, 0.05);
    const ear = grp(head, s * 0.04, 0.042, -0.025);
    ear.rotation.set(-0.2, s * 0.3, -s * 0.35);
    mesh(ear, ell(0.022, 0.026, 0.008), new THREE.MeshStandardMaterial({ color: 0xcfc8bb, roughness: 0.9 }), 0, 0.012, 0);
    mesh(ear, ell(0.016, 0.019, 0.006), new THREE.MeshStandardMaterial({ color: 0x2a2420, roughness: 0.9 }), 0, 0.01, 0.004);
  }
  const mouth = grp(head, 0, -0.04, 0.085);
  // Legs: front elbows point back, hind knees forward; plantigrade hind feet, dark dexterous hands.
  const limbFur = furMat(3, GREY, 0x2a231d, PALE, 0.008, 5, 360);
  const pawM = new THREE.MeshStandardMaterial({ color: 0x1c1814, roughness: 0.75 });
  const legs: Leg[] = [];
  for (const [i, s] of [[0, 1], [1, -1]] as const) {
    const l = new Leg(body, new THREE.Vector3(s * 0.058, -0.055, 0.33), 0.1, 0.1, -1);
    furMesh(l.hip, limb(0.1, 0.034, 0.024), limbFur);
    mesh(l.knee, limb(0.1, 0.022, 0.015, 10), pawM);
    const hand = grp(l.ankle, 0, -0.006, 0.008);
    mesh(hand, ell(0.019, 0.008, 0.02), pawM, 0, 0, 0);
    for (let f = 0; f < 5; f++) {
      const a = (f - 2) * 0.32;
      const fg = mesh(hand, new THREE.CapsuleGeometry(0.0035, 0.018, 3, 6), pawM, Math.sin(a) * 0.016, -0.002, 0.016 + Math.cos(a) * 0.008);
      fg.rotation.set(Math.PI / 2 - 0.25, a, 0);
    }
    legs[i] = l;
  }
  for (const [i, s] of [[2, 1], [3, -1]] as const) {
    const l = new Leg(body, new THREE.Vector3(s * 0.062, -0.03, 0.0), 0.125, 0.118, 1);
    furMesh(l.hip, limb(0.125, 0.052, 0.03), furMat(3, GREY, 0x3a322a, PALE, 0.014, 6, 300));
    mesh(l.knee, limb(0.118, 0.024, 0.016, 10), pawM);
    const foot = mesh(l.ankle, ell(0.019, 0.009, 0.045), pawM, 0, -0.008, 0.026);
    for (let f = 0; f < 5; f++) mesh(foot, new THREE.CapsuleGeometry(0.0035, 0.012, 3, 6).rotateX(Math.PI / 2), pawM, (f - 2) * 0.0075 / 0.019, 0, 0.95);
    legs[i] = l;
  }
  // Tail: one bushy lathe, bent in the vertex shader (droop + sway), ringed by the coat shader.
  const TL = 0.33;
  const tailBase = grp(body, 0, 0.0, -0.13);
  tailBase.rotation.order = "YXZ";
  const tailG = latheZ([[0, 0.028], [-0.04, 0.043], [-0.14, 0.052], [-0.24, 0.048], [-0.3, 0.034], [-0.33, 0.0]], 18, (v) => { v.z = Math.min(v.z, 0); });
  const tailMat = furMat(2, 0x8a847b, 0x14110e, PALE, 0.03, 10, 220, TL);
  furMesh(tailBase, tailG, tailMat);
  // Contact shadow.
  const blob = contactBlob(root, 0.62, 0.42, 0.55);
  const pawBlobs = [0, 1, 2, 3].map(() => contactBlob(root, 0.09, 0.09, 0.5));

  const S = { pitch: new Spr(), y: new Spr(), roll: new Spr(), tailP: new Spr(), tailB: new Spr(), tailY: new Spr(), headY: new Spr(), headP: new Spr(), ear: new Spr() };
  let lastT = -1;
  const tgt = [0, 1, 2, 3].map(() => new THREE.Vector3());
  const loco = [0, 1, 2, 3].map(() => new THREE.Vector3());
  const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();
  const offX = [0.058, -0.058, 0.062, -0.062], offZ = [-0.19 + 0.33 + 0.03, -0.19 + 0.33 + 0.03, -0.19 + 0.02, -0.19 + 0.02];

  function pose(_p: Pose, tRaw: number) {
    const t = ((tRaw % LOOP) + LOOP) % LOOP;
    const dt = tRaw - lastT; lastT = tRaw;
    const [x, z] = rXZ(t);
    const yaw = rYaw(t), sp = rSpeed(t), gw = gallopW(t);
    const ph = rClock.at(t);
    root.position.set(x, rYk(t), z);
    root.rotation.y = yaw;
    // Gait-driven body motion: walk has a small double bob; the gallop rocks and lifts.
    const walkBob = Math.cos(ph * TAU * 2) * 0.006 * clamp(sp / 1.2);
    const galBob = Math.max(0, Math.sin(ph * TAU)) * 0.045 * gw;
    const galPitch = Math.sin(ph * TAU + 0.6) * 0.14 * gw;
    const turn = rYaw(t + 0.05) - rYaw(t - 0.05);
    const y = S.y.step(HIP_H - rCrouch(t) + walkBob + galBob, dt, 7, 0.6);
    body.position.y = y;
    body.rotation.x = -S.pitch.step(rPitch(t) + galPitch, dt, 6, 0.7);
    body.rotation.z = S.roll.step(-turn * 1.2 * clamp(sp / 2), dt, 3, 0.8);
    // Head: stabilised against body pitch, with look and sniff.
    const sn = rSniff(t);
    const sniff = sn * (Math.sin(tRaw * 47) * 0.025 + Math.max(0, Math.sin(tRaw * 9.5)) * 0.05);
    headPivot.rotation.order = "YXZ";
    headPivot.rotation.y = S.headY.step(rLook(t), dt, 5, 0.85);
    headPivot.rotation.x = -(S.headP.step(rHeadP(t), dt, 5, 0.85) + sniff) - body.rotation.x * 0.85;
    headPivot.rotation.z = -body.rotation.z;
    // Ears flick back toward the guard at the alerts.
    const earBack = S.ear.step(win(t, 2.25, 2.35, 2.8, 3.0) * 0.4 + win(t, 4.1, 4.15, 4.3, 4.5) * 0.7, dt, 6, 0.6);
    head.children.forEach((c) => { if (c instanceof THREE.Group && c !== mouth && c.position.y > 0.03) c.rotation.x = -0.2 + earBack; });
    // Tail: hangs and trails with lag, streams in the gallop, sways against the hips.
    const sway = Math.sin(ph * TAU) * 0.18 * clamp(sp) * (1 - gw);
    tailBase.rotation.x = S.tailP.step(lerp(0.5, 0.15, gw) - body.rotation.x * -0.55, dt, 3.5, 0.55);
    tailBase.rotation.y = S.tailY.step(sway - turn * 3, dt, 3, 0.5);
    (tailMat.userData.u as FurU).uBend.value.set(S.tailB.step(lerp(-0.55, -0.15, gw) - win(t, 3.74, 3.84, 3.98, 4.1) * 0.6, dt, 3, 0.5), -tailBase.rotation.y * 0.8);
    root.updateMatrixWorld(true);

    // --- feet: planted locomotion targets
    const off = gw > 0.5 ? GALLOP_OFF : WALK_OFF;
    for (let i = 0; i < 4; i++) footAt(rClock, off[i], t, offX[i], offZ[i], rBody, rGait, loco[i]);
    // climb: crouch, spring, front paws hook the counter, hind legs scramble up the panel
    const wClimbF = win(t, 3.14, 3.2, 3.58, 3.66), wClimbH = win(t, 3.18, 3.24, 3.52, 3.64);
    // sit up on the counter: both hands take the corn dog, then lift it to the mouth
    const wHands = win(t, 3.72, 3.76, 3.98, 4.08);
    // leap down: front legs reach for the ground, hinds tuck, then land into the gallop
    const wLeapF = win(t, 4.58, 4.63, 4.84, 4.94), wLeapH = win(t, 4.62, 4.68, 4.9, 5.02);
    const fwd = tmp.set(Math.sin(yaw), 0, Math.cos(yaw));
    for (let i = 0; i < 4; i++) {
      const front = i < 2;
      const T = tgt[i].copy(loco[i]);
      const hipW = legs[i].hip.getWorldPosition(tmp2);
      if (front && wClimbF > 0) {
        const grip = _v2.set(hipW.x, COUNTER_H + 0.005, Math.min(hipW.z, -0.34));
        const reach = new THREE.Vector3().copy(hipW).addScaledVector(fwd, 0.12).add(new THREE.Vector3(0, 0.1, 0));
        const g = t < 3.3 ? reach : grip.set(lerp(-0.74, -0.86, i), COUNTER_H + 0.005, -0.38);
        T.lerp(g, wClimbF);
      }
      if (!front && wClimbH > 0) {
        const k = (t * 9 + i * 0.5) % 1;
        const scr = new THREE.Vector3(hipW.x, clamp(hipW.y - 0.2 + Math.sin(k * TAU) * 0.05, 0.03, 0.9), -0.34 + Math.max(0, Math.cos(k * TAU)) * 0.04);
        T.lerp(scr, wClimbH);
      }
      if (front && wHands > 0) {
        const mouthW = mouth.getWorldPosition(new THREE.Vector3());
        const dogW = new THREE.Vector3(-0.15, COUNTER_H + 0.03, STAND_Z + 0.72);
        const g = t < 3.79 ? dogW.add(new THREE.Vector3(0, 0, i ? -0.03 : 0.03)) : mouthW.add(new THREE.Vector3(i ? -0.02 : 0.02, -0.035, -0.02));
        if (t > 3.86) g.lerp(hipW.clone().addScaledVector(fwd, 0.06).add(new THREE.Vector3(0, -0.08, 0)), sstep(3.86, 3.98, t) * 0.6);
        T.lerp(g, wHands);
      }
      if (front && wLeapF > 0) T.lerp(hipW.clone().addScaledVector(fwd, 0.14).add(new THREE.Vector3(0, -0.17, 0)), wLeapF * (1 - sstep(4.74, 4.82, t)));
      if (!front && wLeapH > 0) T.lerp(hipW.clone().addScaledVector(fwd, -0.1).add(new THREE.Vector3(0, -0.14, 0)), wLeapH * (1 - sstep(4.84, 4.92, t)));
      const flat = front && wHands > 0.5 ? worldQ(-1.0, yaw) : worldQ(!front && wClimbH > 0.5 ? -1.1 : 0, yaw);
      legs[i].solve(T, flat);
      // per-paw contact shadow on whatever surface is below
      const gy = groundAt(T.x, T.z);
      const pb = pawBlobs[i];
      root.worldToLocal(pb.position.set(T.x, gy + 0.004, T.z));
      (pb.material as THREE.MeshBasicMaterial).opacity = 0.5 * clamp(1 - (T.y - gy) / 0.08);
    }
    const gy = groundAt(x + fwd.x * 0.05, z + fwd.z * 0.05);
    blob.position.set(0, gy - root.position.y + 0.003, 0.0);
    (blob.material as THREE.MeshBasicMaterial).opacity = 0.55 * clamp(1 - (root.position.y + y - 0.27 - gy) / 0.6);
    // the right hand carries the dog until it goes into the mouth
    dogHold.on = t > 3.78 && t < 3.85;
    if (dogHold.on) {
      legs[1].ankle.getWorldPosition(dogHold.pos);
      dogHold.pos.z -= STAND_Z;
      dogHold.q.setFromEuler(_e1.set(-0.9, yaw, 0, "YXZ"));
    }
  }
  return { group: root, pose, mouth };
}

// ---------------------------------------------------------------- guard timeline
const gXZ = track([[0, 4.6, 1.95], [2.2, 1.63, 1.92], [2.6, 1.3, 1.9], [4.22, 1.3, 1.9], [4.5, 1.44, 2.06], [5.02, 1.44, 2.06],
  [5.35, 0.98, 1.96], [6.0, -0.55, 1.72], [6.42, -1.5, 1.6], [6.85, -1.85, 1.58], [7, -1.85, 1.58]]);
const gYaw = track1([[0, -1.571], [2.35, -1.571], [2.8, -1.1], [4.18, -1.1], [4.45, -2.45], [5.0, -2.3], [5.3, -1.75], [6.4, -1.62], [7, -1.65]]);
const gLook = track1([[0, 0], [1.4, 0.12], [2.0, -0.1], [2.6, 0], [2.85, 0.55], [3.25, 0.6], [3.55, -0.3], [3.72, -0.55], [3.9, -1.05], [4.04, -0.25],
  [4.1, -0.2], [4.16, -1.4], [4.21, -1.38], [4.45, -0.1], [5.0, -0.15], [5.3, 0], [6.4, 0.05], [6.6, -0.35], [7, -0.25]]);
const gLean = track1([[0, 0.03], [2.6, 0.03], [3.0, 0], [4.1, 0], [4.2, -0.09], [4.5, -0.03], [5.0, 0.03], [5.3, 0.2], [6.0, 0.13], [6.4, 0.1], [6.8, 0.02], [7, 0.02]]);
const gBody = (t: number): Body => { const [x, z] = gXZ(t); return { x, z, yaw: gYaw(t) }; };
const gSpeed = (t: number) => { const a = gXZ(t - 0.01), b = gXZ(t + 0.01); return Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.02; };
const jogW = (t: number) => sstep(1.6, 2.1, gSpeed(t));
const gClock = phaseClock((t) => { const s = gSpeed(t), w = sstep(0.05, 0.5, s); return lerp(1.6, s / lerp(1.12, 1.6, jogW(t)) + 0.08, w); });
const gGait = (t: number): GaitP => { const j = jogW(t); return { duty: lerp(0.62, 0.38, j), lift: lerp(0.1, 0.17, j) * (gSpeed(t) < 0.3 ? 0.6 : 1) }; };

function guard(): Rig {
  const root = new THREE.Group();
  const shirt = pbr({ base: "#1f2a40", rough: 0.82, blotch: 120 }, 11, 128, 128);
  const pants = pbr({ base: "#151b28", rough: 0.85, blotch: 100 }, 12, 128, 128);
  const skin = new THREE.MeshStandardMaterial({ color: 0xb98568, roughness: 0.58 });
  const leather = new THREE.MeshStandardMaterial({ color: 0x0d0c0b, roughness: 0.42 });
  const metal = new THREE.MeshStandardMaterial({ color: 0xc9b27a, roughness: 0.3, metalness: 1 });
  const plastic = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.5 });
  const hairM = new THREE.MeshStandardMaterial({ color: 0x2b1f17, roughness: 0.8 });
  const PELVIS_H = 0.95;
  const pelvis = grp(root, 0, PELVIS_H, 0);
  pelvis.rotation.order = "YXZ";
  mesh(pelvis, ell(0.165, 0.13, 0.115), pants, 0, 0.0, 0);
  const spine = grp(pelvis, 0, 0.05, 0);
  spine.rotation.order = "YXZ";
  const chest = grp(spine);
  mesh(chest, latheY([[0, 0.155], [0.12, 0.15], [0.26, 0.168], [0.38, 0.175], [0.46, 0.16], [0.51, 0.12], [0.535, 0.06], [0.54, 0]], 24, 1.12, 0.7), shirt, 0, 0, 0.0);
  // belt, buckle, radio, badge, shoulder mic, sleeve patch
  mesh(spine, new THREE.CylinderGeometry(0.162, 0.162, 0.045, 24).scale(1.13, 1, 0.73), leather, 0, -0.005, 0);
  mesh(spine, new THREE.BoxGeometry(0.05, 0.035, 0.01), metal, 0, -0.005, 0.12);
  const radio = mesh(spine, new THREE.BoxGeometry(0.055, 0.1, 0.035), plastic, 0.155, -0.03, 0.06);
  mesh(radio, new THREE.CylinderGeometry(0.004, 0.006, 0.09, 6), plastic, 0.015, 0.09, 0);
  mesh(chest, new THREE.CylinderGeometry(0.022, 0.022, 0.006, 6).rotateX(Math.PI / 2), metal, -0.085, 0.36, 0.122);
  const mic = mesh(chest, new THREE.BoxGeometry(0.035, 0.05, 0.022), plastic, 0.1, 0.45, 0.1);
  mesh(chest, new THREE.BoxGeometry(0.008, 0.2, 0.008), plastic, 0.12, 0.35, 0.115).rotation.z = 0.2;
  // neck + head
  mesh(spine, new THREE.CylinderGeometry(0.05, 0.056, 0.11, 14), skin, 0, 0.57, 0.005);
  const head = grp(spine, 0, 0.66, 0.012);
  head.rotation.order = "YXZ";
  mesh(head, ell(0.092, 0.112, 0.102, 24, 18), skin, 0, 0.0, 0);
  mesh(head, ell(0.078, 0.06, 0.085), skin, 0, -0.055, 0.022);
  mesh(head, new THREE.ConeGeometry(0.016, 0.045, 8).rotateX(Math.PI / 2 + 0.3), skin, 0, -0.012, 0.104);
  mesh(head, ell(0.03, 0.007, 0.012), hairM, 0, -0.045, 0.094); // moustache
  for (const s of [-1, 1]) {
    mesh(head, ell(0.012, 0.024, 0.014), skin, s * 0.092, -0.005, 0);
    mesh(head, ell(0.011, 0.006, 0.004), new THREE.MeshStandardMaterial({ color: 0xe8e2d8, roughness: 0.3 }), s * 0.034, 0.012, 0.092);
    mesh(head, ell(0.0055, 0.0055, 0.004), new THREE.MeshStandardMaterial({ color: 0x1d140e, roughness: 0.15 }), s * 0.034, 0.012, 0.095);
    mesh(head, new THREE.BoxGeometry(0.03, 0.007, 0.01), hairM, s * 0.035, 0.034, 0.092).rotation.z = s * -0.1;
  }
  mesh(head, ell(0.095, 0.06, 0.098), hairM, 0, 0.0, -0.018); // short hair at back/sides
  // cap
  const cap = grp(head, 0, 0.055, 0.0);
  cap.rotation.x = -0.06;
  const capM = pbr({ base: "#1b2438", rough: 0.75 }, 13, 64, 64);
  mesh(cap, new THREE.SphereGeometry(0.104, 24, 12, 0, TAU, 0, Math.PI / 2).scale(1, 0.62, 1.04), capM, 0, 0.0, -0.005);
  mesh(cap, new THREE.CylinderGeometry(0.104, 0.104, 0.03, 24).scale(1, 1, 1.04), capM, 0, 0.0, -0.005);
  mesh(cap, new THREE.CylinderGeometry(0.085, 0.085, 0.006, 20, 1, false, -Math.PI / 2, Math.PI).scale(1, 1, 0.75), leather, 0, -0.01, 0.07).rotation.x = 0.12;
  mesh(cap, new THREE.CylinderGeometry(0.015, 0.015, 0.004, 6).rotateX(Math.PI / 2), metal, 0, 0.025, 0.104);
  // arms (FK with springs)
  const arms = [1, -1].map((s) => {
    const sh = grp(spine, s * 0.205, 0.46, -0.005); sh.rotation.order = "ZXY";
    mesh(sh, ell(0.052, 0.05, 0.052), shirt, -s * 0.012, 0, 0);
    mesh(sh, limb(0.29, 0.052, 0.043), shirt);
    if (s < 0) mesh(sh, new THREE.CylinderGeometry(0.03, 0.03, 0.005, 12).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x8c7a3c, roughness: 0.8 }), -0.052, -0.08, 0);
    const el = grp(sh, 0, -0.29, 0);
    mesh(el, limb(0.25, 0.042, 0.034), shirt);
    const hand = grp(el, 0, -0.26, 0);
    mesh(hand, ell(0.024, 0.048, 0.042), skin, 0, -0.04, 0.005);
    mesh(hand, new THREE.CapsuleGeometry(0.011, 0.03, 3, 6), skin, -s * 0.0, -0.02, 0.04).rotation.x = 0.6;
    return { s, sh, el, hand, x: new Spr(), z: new Spr(), e: new Spr() };
  });
  // legs (IK, heel-toe roll)
  const shoe = new THREE.MeshStandardMaterial({ color: 0x0b0b0c, roughness: 0.35 });
  const legs = [1, -1].map((s) => {
    const l = new Leg(pelvis, new THREE.Vector3(s * 0.088, -0.04, 0), 0.44, 0.43, 1);
    mesh(l.hip, limb(0.44, 0.078, 0.055, 16), pants);
    mesh(l.knee, limb(0.43, 0.054, 0.042, 14), pants);
    mesh(l.ankle, ell(0.05, 0.042, 0.135), shoe, 0, -0.035, 0.05);
    mesh(l.ankle, new THREE.BoxGeometry(0.095, 0.018, 0.27), leather, 0, -0.068, 0.05);
    return l;
  });
  const blob = contactBlob(root, 0.9, 0.6, 0.45);
  const footBlobs = [0, 1].map(() => contactBlob(root, 0.2, 0.34, 0.6));
  const S = { y: new Spr(), sx: new Spr(), lean: new Spr(), twist: new Spr(), headY: new Spr(), headP: new Spr(), roll: new Spr(), shrug: new Spr() };
  let lastT = -1;
  const ft = [new THREE.Vector3(), new THREE.Vector3()];
  const ANK = 0.075, LMAX = (0.44 + 0.43) * 0.985;

  function pose(_p: Pose, tRaw: number) {
    const t = ((tRaw % LOOP) + LOOP) % LOOP;
    const dt = tRaw - lastT; lastT = tRaw;
    const [x, z] = gXZ(t), yaw = gYaw(t), sp = gSpeed(t), jw = jogW(t), g = gGait(t);
    root.position.set(x, 0, z);
    root.rotation.y = yaw;
    // feet first: they decide how high the pelvis can be (inverted pendulum bob comes for free)
    const info = [0, 1].map((i) => footAt(gClock, i * 0.5, t, i ? -0.1 : 0.1, 0.02, gBody, gGait, ft[i]));
    const pitches: number[] = [];
    info.forEach((f, i) => {
      let p = 0;
      if (f.stance) {
        if (f.s < 0.18) p = -0.28 * (1 - f.s / 0.18) * (1 - jw * 0.7);           // heel strike, toe up
        else if (f.s > 0.55) p = 0.75 * ((f.s - 0.55) / 0.45) ** 2;            // heel off, toe push
        if (p > 0) f.pos.y += 0.14 * Math.sin(p);
        else f.pos.y += 0.05 * Math.sin(-p);
      } else p = lerp(0.35, -0.2, sstep(0, 1, f.s)) * clamp(sp);
      f.pos.y += ANK;
      pitches[i] = p;
    });
    root.updateMatrixWorld(true);
    let maxH = 9;
    info.forEach((f, i) => {
      const hp = _v1.set(i ? -0.088 : 0.088, PELVIS_H - 0.04, 0).applyMatrix4(root.matrixWorld);
      const hor = Math.hypot(f.pos.x - hp.x, f.pos.z - hp.z);
      maxH = Math.min(maxH, f.pos.y + Math.sqrt(Math.max(0.01, LMAX * LMAX - hor * hor)) + 0.04);
    });
    const crouch = win(t, 4.12, 4.18, 4.3, 4.5) * 0.035 + jw * 0.03;
    const jogBob = jw * Math.abs(Math.sin(gClock.at(t) * TAU * 2 + 1.2)) * 0.035;
    const py = S.y.step(Math.min(PELVIS_H, maxH) - crouch + jogBob, dt, 9, 0.7);
    // weight over the stance foot; idle weight shift onto one hip while he looks around
    const lf = root.worldToLocal(_v2.copy(ft[0])).clone(), rf = root.worldToLocal(_v2.copy(ft[1])).clone();
    const stanceX = info[0].stance && !info[1].stance ? lf.x : info[1].stance && !info[0].stance ? rf.x : 0;
    const shift = win(t, 2.75, 3.05, 4.08, 4.2) * 0.045;
    pelvis.position.set(S.sx.step(stanceX * 0.28 + shift, dt, 3, 0.8), py, 0);
    const pYaw = -0.35 * (lf.z - rf.z) * (1 - win(t, 4.1, 4.15, 4.4, 4.6));
    pelvis.rotation.set(0, pYaw, S.roll.step(-shift * 1.6 + (info[0].stance ? 1 : -1) * 0.02 * clamp(sp), dt, 3, 0.8));
    // spine: counter-twist, lean, startle; head leads the double-take
    const look = gLook(t);
    const twist = S.twist.step(-pYaw * 1.4 + clamp(look, -0.5, 0.5) * 0.35, dt, 5, 0.75);
    const breath = Math.sin(tRaw * 1.6) * (0.006 + jw * 0.01);
    spine.rotation.set(S.lean.step(gLean(t), dt, 4, 0.7), twist, -pelvis.rotation.z * 0.8);
    chest.scale.set(1 + breath, 1 + breath * 0.6, 1 + breath * 1.5);
    const hy = S.headY.step(look - twist * 0.9, dt, t > 4.1 && t < 4.25 ? 14 : 5, 0.8);
    head.rotation.set(-spine.rotation.x * 0.7 + win(t, 3.85, 3.92, 4.0, 4.06) * 0.1 - win(t, 4.16, 4.2, 4.35, 4.5) * 0.06, hy, 0);
    const shrug = S.shrug.step(win(t, 4.14, 4.18, 4.3, 4.55) * 0.025, dt, 8, 0.5);
    root.updateMatrixWorld(true);
    // legs
    legs.forEach((l, i) => l.solve(ft[i], worldQ(pitches[i], yaw + pYaw * 0.3)));
    // arms: swing from the opposite foot, hands to belt while he looks, flinch, then the shoulder mic
    const belt = win(t, 2.7, 3.0, 4.08, 4.16);
    const flinch = win(t, 4.12, 4.17, 4.3, 4.5);
    const micW = win(t, 4.42, 4.62, 6.5, 6.8);
    arms.forEach((a, i) => {
      const opp = i ? lf.z - rf.z : rf.z - lf.z;
      const sw = -opp * lerp(0.5, 0.9, jw);
      let px = sw - 0.04, pz = a.s * 0.07, el = 0.18 + Math.max(0, -sw) * 0.3 + jw * 1.3;
      px = lerp(px, 0.25, belt); pz = lerp(pz, a.s * 0.42, belt); el = lerp(el, 1.45, belt);
      px = lerp(px, -0.12, flinch); pz = lerp(pz, a.s * 0.15, flinch); el = lerp(el, 0.9, flinch);
      if (i === 0) { px = lerp(px, -0.55, micW); pz = lerp(pz, -0.25, micW); el = lerp(el, 2.35, micW); }
      a.sh.position.y = 0.46 + shrug;
      a.sh.rotation.set(a.x.step(px, dt, 3.2, 0.6), a.s * 1.25 * belt, a.z.step(pz, dt, 4, 0.7));
      a.el.rotation.x = -a.e.step(el, dt, 4, 0.65);
      a.hand.rotation.x = -0.1 - el * 0.1;
    });
    mic.position.y = 0.45 - micW * 0.0;
    // contact shadows
    blob.position.set(0, 0.003, 0);
    footBlobs.forEach((b, i) => {
      root.worldToLocal(b.position.set(ft[i].x, 0.004, ft[i].z));
      b.position.addScaledVector(_v1.set(0, 0, 1), 0.04);
      b.rotation.y = 0;
      (b.material as THREE.MeshBasicMaterial).opacity = 0.6 * clamp(1 - (ft[i].y - ANK) / 0.12);
    });
  }
  return { group: root, pose };
}

// ---------------------------------------------------------------- the kiosk
function stand(): StandRig {
  const g = new THREE.Group();
  const W = 2.5, D = 1.6;
  const red = pbr({ base: "#8e3a2c", under: "#6f6a62", rough: 0.55, corr: 22, chips: 45, rust: 14, dirt: 0.35, scratches: 60 }, 21, 512, 256, 0.25);
  const cream = pbr({ base: "#d3c8ad", under: "#7a6a55", rough: 0.6, chips: 90, rust: 4, dirt: 0.2, scratches: 40 }, 22, 256, 256);
  const wood = pbr({ base: "#8a6b4a", rough: 0.5, planks: 4, scratches: 120, blotch: 200 }, 23, 512, 128);
  const roofM = pbr({ base: "#8d918f", rough: 0.45, corr: 30, rust: 30, blotch: 240 }, 24, 512, 256, 0.85);
  const darkIn = new THREE.MeshStandardMaterial({ color: 0x1d1814, roughness: 0.9 });
  // lower body: corrugated red panels on three sides
  mesh(g, new THREE.BoxGeometry(W - 0.12, 0.92, 0.03), red, 0, 0.46, D / 2 + 0.05);
  for (const s of [-1, 1]) mesh(g, new THREE.BoxGeometry(0.03, 2.25, D), red, s * (W / 2 - 0.05), 1.125, 0);
  mesh(g, new THREE.BoxGeometry(W - 0.1, 2.25, 0.04), darkIn, 0, 1.125, -D / 2);
  // posts + frame (cream painted wood)
  for (const s of [-1, 1]) mesh(g, new THREE.BoxGeometry(0.1, 2.35, 0.1), cream, s * (W / 2 - 0.02), 1.175, D / 2 + 0.03);
  mesh(g, new THREE.BoxGeometry(W + 0.04, 0.08, 0.06), cream, 0, 0.04, D / 2 + 0.06);
  // counter: worn wooden slab with an overhang
  mesh(g, new THREE.BoxGeometry(W + 0.04, 0.05, 0.48), wood, 0, COUNTER_H - 0.025, D / 2 - 0.02 + 0.08);
  // inside: shelf, bottles, menu board, a warm bulb
  mesh(g, new THREE.BoxGeometry(W - 0.2, 0.9, 0.5), darkIn, 0, 0.45, 0.2);
  mesh(g, new THREE.BoxGeometry(W - 0.3, 0.03, 0.25), wood, 0, 1.45, -0.65);
  const R = rng(31);
  for (let i = 0; i < 12; i++) {
    const c = [0xb23a2a, 0x2f6a3a, 0xd9a032, 0x3b5f9a][i % 4];
    mesh(g, new THREE.CylinderGeometry(0.03, 0.035, 0.2, 10), new THREE.MeshStandardMaterial({ color: c, roughness: 0.25 }), -1.0 + i * 0.18, 1.565, -0.65 + R() * 0.05);
  }
  const menuC = canv(512, 256), mg = menuC.getContext("2d")!;
  mg.fillStyle = "#16181a"; mg.fillRect(0, 0, 512, 256);
  mg.fillStyle = "#e8e0c8"; mg.font = "bold 34px Arial, sans-serif"; mg.fillText("CORN DOG ........ 4.50", 30, 70);
  mg.fillText("HOT DOG ......... 4.00", 30, 130); mg.fillText("PRETZEL ......... 3.75", 30, 190);
  mesh(g, new THREE.PlaneGeometry(1.2, 0.6), new THREE.MeshStandardMaterial({ map: tex(menuC, true), roughness: 0.7, emissive: 0x332a20, emissiveIntensity: 0.4 }), 0, 1.85, -D / 2 + 0.03, false);
  const bulb = mesh(g, new THREE.SphereGeometry(0.035, 12, 8), new THREE.MeshStandardMaterial({ color: 0xffe0a0, emissive: 0xffb860, emissiveIntensity: 6 }), 0.5, 2.05, 0.1, false);
  const pl = new THREE.PointLight(0xffb060, 1.6, 3.5, 2); pl.position.copy(bulb.position); g.add(pl);
  // fascia board with the printed SNACKS sign
  const sc = canv(1024, 176), sg = sc.getContext("2d")!;
  const sr = rng(41);
  sg.fillStyle = "#ddd2b4"; sg.fillRect(0, 0, 1024, 176);
  for (let i = 0; i < 400; i++) { sg.fillStyle = `rgba(${sr() < 0.5 ? "120,100,70" : "255,250,235"},${sr() * 0.08})`; sg.fillRect(sr() * 1024, sr() * 176, 4 + sr() * 40, 2 + sr() * 10); }
  sg.font = "900 128px 'Arial Black', Impact, Arial, sans-serif"; sg.textAlign = "center"; sg.textBaseline = "middle";
  sg.fillStyle = "#7c1d15"; sg.fillText("SNACKS", 512, 92);
  sg.globalCompositeOperation = "destination-out";
  for (let i = 0; i < 260; i++) { sg.fillStyle = `rgba(0,0,0,${0.25 + sr() * 0.6})`; sg.beginPath(); sg.arc(sr() * 1024, sr() * 176, 1 + sr() * 4, 0, TAU); sg.fill(); }
  sg.globalCompositeOperation = "destination-over"; sg.fillStyle = "#ddd2b4"; sg.fillRect(0, 0, 1024, 176);
  sg.globalCompositeOperation = "source-over";
  const grime = sg.createLinearGradient(0, 0, 0, 176); grime.addColorStop(0, "rgba(60,40,20,0.25)"); grime.addColorStop(0.3, "rgba(0,0,0,0)"); grime.addColorStop(1, "rgba(60,40,20,0.15)");
  sg.fillStyle = grime; sg.fillRect(0, 0, 1024, 176);
  for (let i = 0; i < 6; i++) { const x = 40 + i * 190, gr = sg.createLinearGradient(0, 0, 0, 176); gr.addColorStop(0, "rgba(100,50,20,0.5)"); gr.addColorStop(1, "rgba(100,50,20,0)"); sg.fillStyle = gr; sg.fillRect(x, 8, 3, 120); }
  const signTex = tex(sc, true);
  mesh(g, new THREE.BoxGeometry(W + 0.06, 0.44, 0.05), [cream, cream, cream, cream, new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.75 }), cream] as unknown as THREE.Material, 0, 2.17, D / 2 + 0.07);
  // corrugated galvanised roof
  const roof = mesh(g, new THREE.BoxGeometry(W + 0.35, 0.05, D + 0.5), roofM, 0, 2.43, 0.12);
  roof.rotation.x = 0.06;
  // counter props: napkin box, condiment bottles, paper tray
  mesh(g, new THREE.BoxGeometry(0.12, 0.14, 0.1), new THREE.MeshStandardMaterial({ color: 0xb8bcc0, metalness: 1, roughness: 0.28 }), 0.55, COUNTER_H + 0.07, 0.75);
  mesh(g, new THREE.CylinderGeometry(0.03, 0.032, 0.17, 12), new THREE.MeshStandardMaterial({ color: 0xd8a41c, roughness: 0.35 }), 0.75, COUNTER_H + 0.085, 0.72);
  mesh(g, new THREE.CylinderGeometry(0.03, 0.032, 0.17, 12), new THREE.MeshStandardMaterial({ color: 0xa8231a, roughness: 0.35 }), 0.83, COUNTER_H + 0.085, 0.76);
  mesh(g, new THREE.BoxGeometry(0.11, 0.02, 0.2), new THREE.MeshStandardMaterial({ color: 0xe9e2d0, roughness: 0.9 }), -0.15, COUNTER_H + 0.01, 0.72);
  // the corn dog: battered sausage, mustard line, wooden stick; centred so the mouth holds its middle
  const cornDog = new THREE.Group();
  const batter = new THREE.MeshStandardMaterial({ color: 0xa8601f, roughness: 0.62 });
  mesh(cornDog, new THREE.CapsuleGeometry(0.021, 0.1, 4, 12).rotateX(Math.PI / 2), batter, 0, 0, 0.03);
  const mpts = Array.from({ length: 12 }, (_, i) => new THREE.Vector3(Math.sin(i * 1.4) * 0.008, 0.02, -0.02 + i * 0.009));
  mesh(cornDog, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(mpts), 24, 0.003, 5), new THREE.MeshStandardMaterial({ color: 0xe0b020, roughness: 0.3 }), 0, 0, 0);
  mesh(cornDog, new THREE.CylinderGeometry(0.004, 0.004, 0.11, 6).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xd8c49a, roughness: 0.8 }), 0, 0, -0.085);
  cornDog.userData.home = new THREE.Vector3(-0.15, COUNTER_H + 0.042, 0.72);
  cornDog.position.copy(cornDog.userData.home);
  g.add(cornDog);
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.receiveShadow = true; } });
  // contact darkening where the kiosk meets the paving
  const cb = contactBlob(g, W + 0.8, D + 0.8, 0.55); cb.position.y = 0.004;
  return {
    group: g, cornDog, counterTop: COUNTER_H,
    pose() {
      if (cornDog.parent !== g) return;
      if (dogHold.on) { cornDog.position.copy(dogHold.pos); cornDog.quaternion.copy(dogHold.q); }
      else { cornDog.position.copy(cornDog.userData.home); cornDog.rotation.set(0, 0, 0); }
    },
  };
}

// ---------------------------------------------------------------- world: sky, light, ground, grass, park
const grassTime = { value: 0 };
const SUN = new THREE.Vector3(-0.82, 0.26, 0.32).normalize();
function setup(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  // Sky (also baked once into the environment for image-based light)
  const sky = new Sky();
  sky.scale.setScalar(150);
  const su = sky.material.uniforms;
  su.turbidity.value = 7; su.rayleigh.value = 1.6; su.mieCoefficient.value = 0.006; su.mieDirectionalG.value = 0.86;
  su.sunPosition.value.copy(SUN);
  scene.add(sky);
  const pm = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const sky2 = new Sky(); sky2.scale.setScalar(100);
  Object.entries(su).forEach(([k, v]) => { (sky2.material.uniforms[k].value as unknown) = (v.value as { clone?: () => unknown }).clone ? (v.value as { clone: () => unknown }).clone() : v.value; });
  envScene.add(sky2);
  const groundEnv = new THREE.Mesh(new THREE.CircleGeometry(90, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x3a3226 }));
  groundEnv.position.y = -1; envScene.add(groundEnv);
  scene.environment = pm.fromScene(envScene, 0.02).texture;
  scene.environmentIntensity = 0.45;
  scene.fog = new THREE.FogExp2(0xd8b088, 0.017);
  // Sun
  const sun = new THREE.DirectionalLight(0xffbd7a, 4.2);
  sun.position.copy(SUN).multiplyScalar(30);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = -9; sc.right = 9; sc.top = 7; sc.bottom = -7; sc.near = 5; sc.far = 70;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.015; sun.shadow.radius = 3;
  scene.add(sun, sun.target);
  // a cool bounce from the open sky side
  const fill = new THREE.DirectionalLight(0x9db4d6, 0.35); fill.position.set(6, 5, 8); scene.add(fill);
  // ground: dry grass soil, then a paved plaza with curbs
  const soil = wear(512, 512, 51, { base: "#5b5a34", blotch: 700, rough: 0.95 }, 26, 26);
  const groundM = new THREE.MeshStandardMaterial({ map: soil.map, roughnessMap: soil.rough, roughness: 1 });
  const ground = mesh(scene, new THREE.PlaneGeometry(160, 160).rotateX(-Math.PI / 2), groundM, 0, 0, 0, false);
  ground.receiveShadow = true;
  const pc = canv(512, 512), pg = pc.getContext("2d")!, prc = canv(512, 512), prg = prc.getContext("2d")!;
  const PR = rng(61);
  pg.fillStyle = "#8d857a"; pg.fillRect(0, 0, 512, 512); prg.fillStyle = "#d8d8d8"; prg.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { // concrete pavers with individual tone
    const v = PR() * 18 - 9; pg.fillStyle = `rgb(${141 + v},${133 + v},${122 + v})`; pg.fillRect(i * 128 + 2, j * 128 + 2, 124, 124);
  }
  for (let i = 0; i < 900; i++) { pg.fillStyle = `rgba(${PR() < 0.5 ? "40,35,30" : "220,210,190"},${PR() * 0.1})`; const s = 1 + PR() * 14; pg.fillRect(PR() * 512, PR() * 512, s, s); }
  for (let i = 0; i < 14; i++) { const x = PR() * 512, y = PR() * 512, gr = pg.createRadialGradient(x, y, 0, x, y, 10 + PR() * 40); gr.addColorStop(0, "rgba(45,35,28,0.25)"); gr.addColorStop(1, "rgba(45,35,28,0)"); pg.fillStyle = gr; pg.fillRect(x - 50, y - 50, 100, 100); }
  pg.strokeStyle = "rgba(30,25,20,0.5)"; pg.lineWidth = 1;
  for (let i = 0; i < 8; i++) { pg.beginPath(); let x = PR() * 512, y = PR() * 512; pg.moveTo(x, y); for (let k = 0; k < 8; k++) { x += PR() * 24 - 12; y += PR() * 24 - 12; pg.lineTo(x, y); } pg.stroke(); }
  pg.fillStyle = "rgba(60,55,48,0.55)"; prg.fillStyle = "#ffffff";
  for (let i = 0; i <= 4; i++) { pg.fillRect(i * 128 - 1, 0, 2, 512); pg.fillRect(0, i * 128 - 1, 512, 2); prg.fillRect(i * 128 - 2, 0, 4, 512); prg.fillRect(0, i * 128 - 2, 512, 4); }
  const PW = 22, PD = 6.6;
  const paveM = new THREE.MeshStandardMaterial({ map: tex(pc, true, PW / 1.6, PD / 1.6), roughnessMap: tex(prc, false, PW / 1.6, PD / 1.6), roughness: 1 });
  const pave = mesh(scene, new THREE.PlaneGeometry(PW, PD).rotateX(-Math.PI / 2), paveM, -1, 0.004, 0.6, false);
  pave.receiveShadow = true;
  const curbM = pbr({ base: "#a49c8f", rough: 0.85, blotch: 200, dirt: 0.5 }, 62, 256, 64, 0, 8, 1);
  for (const zz of [0.6 - PD / 2, 0.6 + PD / 2]) mesh(scene, new THREE.BoxGeometry(PW, 0.1, 0.16), curbM, -1, 0.05, zz);
  // instanced, wind-blown grass beside and in front of the plaza
  const blade = new THREE.BufferGeometry();
  blade.setAttribute("position", new THREE.Float32BufferAttribute([-0.012, 0, 0, 0.012, 0, 0, -0.008, 0.45, 0, 0.008, 0.45, 0, 0, 1, 0], 3));
  blade.setAttribute("normal", new THREE.Float32BufferAttribute([0, 0.6, 0.8, 0, 0.6, 0.8, 0, 0.7, 0.7, 0, 0.7, 0.7, 0, 0.9, 0.4], 3));
  blade.setAttribute("color", new THREE.Float32BufferAttribute([0.35, 0.33, 0.2, 0.35, 0.33, 0.2, 0.75, 0.72, 0.45, 0.75, 0.72, 0.45, 1, 0.95, 0.65], 3));
  blade.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4]);
  const gm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide });
  gm.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = grassTime;
    sh.vertexShader = "uniform float uTime;\n" + sh.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
      vec4 gw = instanceMatrix * vec4(0., 0., 0., 1.);
      float wv = sin(uTime * 1.6 + gw.x * 0.7 + gw.z * 0.4) * 0.6 + sin(uTime * 3.7 + gw.x * 2.1 - gw.z * 1.3) * 0.25 + 0.35;
      transformed.x += wv * 0.18 * position.y * position.y;
      transformed.z += wv * 0.08 * position.y * position.y;`);
  };
  const GR = rng(71), N = 9000;
  const grass = new THREE.InstancedMesh(blade, gm, N);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sv = new THREE.Vector3(), pv = new THREE.Vector3(), col = new THREE.Color();
  for (let i = 0; i < N; i++) {
    let x: number, z: number;
    const band = GR();
    if (band < 0.45) { x = -12 + GR() * 22; z = 0.6 + PD / 2 + 0.1 + GR() ** 1.4 * 4.5; }
    else { x = -14 + GR() * 26; z = 0.6 - PD / 2 - 0.1 - GR() ** 1.2 * 7; }
    const h = 0.16 + GR() * 0.22 * (0.6 + Math.sin(x * 0.9) * 0.3 + Math.sin(z * 1.7) * 0.2);
    pv.set(x, 0, z); q.setFromEuler(_e1.set((GR() - 0.5) * 0.4, GR() * TAU, (GR() - 0.5) * 0.4)); sv.set(1, h, 1);
    grass.setMatrixAt(i, m4.compose(pv, q, sv));
    grass.setColorAt(i, col.setHSL(0.15 + GR() * 0.07, 0.35 + GR() * 0.2, 0.32 + GR() * 0.18));
  }
  grass.receiveShadow = true; grass.castShadow = false; grass.frustumCulled = false;
  scene.add(grass);
  // set dressing: lamp posts, bin, bench, trees, a distant wooden coaster and a Ferris wheel in the haze
  const iron = new THREE.MeshStandardMaterial({ color: 0x1e2221, roughness: 0.5, metalness: 0.8 });
  for (const lx of [-5.2, 3.6]) {
    mesh(scene, new THREE.CylinderGeometry(0.05, 0.07, 3.6, 10), iron, lx, 1.8, -2.4);
    mesh(scene, new THREE.CylinderGeometry(0.16, 0.1, 0.32, 10), iron, lx, 3.7, -2.4);
    mesh(scene, new THREE.SphereGeometry(0.11, 12, 8), new THREE.MeshStandardMaterial({ color: 0xfff0d0, emissive: 0xffd8a0, emissiveIntensity: 0.6 }), lx, 3.55, -2.4, false);
  }
  const bin = pbr({ base: "#2f4a36", under: "#4a4640", rough: 0.5, chips: 25, rust: 10, dirt: 0.3, corr: 16 }, 81, 256, 128, 0.6);
  mesh(scene, new THREE.CylinderGeometry(0.28, 0.25, 0.85, 18), bin, 2.25, 0.425, -1.5);
  const benchWood = pbr({ base: "#7a5a3c", rough: 0.6, planks: 3 }, 82, 256, 64);
  mesh(scene, new THREE.BoxGeometry(1.8, 0.05, 0.42), benchWood, -4.0, 0.46, -2.25);
  mesh(scene, new THREE.BoxGeometry(1.8, 0.35, 0.05), benchWood, -4.0, 0.72, -2.47);
  for (const s of [-1, 1]) mesh(scene, new THREE.BoxGeometry(0.06, 0.46, 0.42), iron, -4 + s * 0.8, 0.23, -2.25);
  const leaf = new THREE.MeshStandardMaterial({ color: 0x3d4a22, roughness: 0.9 });
  const bark = new THREE.MeshStandardMaterial({ color: 0x3a2e24, roughness: 0.95 });
  const TR = rng(91);
  for (let i = 0; i < 16; i++) {
    const tx = -22 + i * 3 + TR() * 2, tz = -9 - TR() * 9, s = 0.8 + TR() * 0.9;
    mesh(scene, new THREE.CylinderGeometry(0.12 * s, 0.2 * s, 2.4 * s, 8), bark, tx, 1.2 * s, tz);
    for (let k = 0; k < 5; k++) mesh(scene, new THREE.IcosahedronGeometry((0.9 + TR() * 0.7) * s, 1), leaf, tx + (TR() - 0.5) * 1.6 * s, (2.6 + TR() * 1.6) * s, tz + (TR() - 0.5) * 1.4 * s);
  }
  const timber = new THREE.MeshStandardMaterial({ color: 0x9a8a72, roughness: 0.9 });
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 40; i++) { const u = i / 40, x = -30 + u * 60; pts.push(new THREE.Vector3(x, 6 + Math.sin(u * 9) * 3.5 + Math.sin(u * 23) * 1.2 + (u < 0.15 ? (0.15 - u) * 50 : 0), -42 + Math.sin(u * 5) * 4)); }
  const curve = new THREE.CatmullRomCurve3(pts);
  mesh(scene, new THREE.TubeGeometry(curve, 200, 0.25, 6), timber, 0, 0, 0, false);
  for (let i = 0; i <= 60; i++) { const p = curve.getPoint(i / 60); mesh(scene, new THREE.BoxGeometry(0.2, p.y, 0.2), timber, p.x, p.y / 2, p.z, false); if (i % 2 === 0) mesh(scene, new THREE.BoxGeometry(0.1, 0.1, 2.5), timber, p.x, p.y * 0.5, p.z, false).rotation.x = 0.8; }
  const wheel = new THREE.Group(); wheel.position.set(26, 14, -50); scene.add(wheel);
  mesh(wheel, new THREE.TorusGeometry(12, 0.25, 6, 48), iron, 0, 0, 0, false);
  for (let i = 0; i < 16; i++) { const sp = mesh(wheel, new THREE.BoxGeometry(0.12, 24, 0.12), iron, 0, 0, 0, false); sp.rotation.z = (i / 16) * Math.PI; }
  for (const s of [-1, 1]) { const leg = mesh(scene, new THREE.BoxGeometry(0.4, 16, 0.4), iron, 26 + s * 4, 7, -50, false); leg.rotation.z = s * 0.25; }
  void renderer;
}

// ---------------------------------------------------------------- post: focus pull, bloom, grade, vignette, grain
const postU = { focus: { value: 8 }, time: { value: 0 } };
function post(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
  const mkRT = (ms = 0, depth = false) => {
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: ms });
    if (depth) rt.depthTexture = new THREE.DepthTexture(4, 4);
    return rt;
  };
  const main = mkRT(4, true), hA = mkRT(), hB = mkRT(), qA = mkRT(), qB = mkRT();
  const vs = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }";
  const blurM = new THREE.ShaderMaterial({
    uniforms: { src: { value: null }, dir: { value: new THREE.Vector2() }, thr: { value: 0 } }, vertexShader: vs,
    fragmentShader: `uniform sampler2D src; uniform vec2 dir; uniform float thr; varying vec2 vUv;
      void main(){
        vec3 c = texture2D(src, vUv).rgb * 0.227;
        c += (texture2D(src, vUv + dir * 1.385).rgb + texture2D(src, vUv - dir * 1.385).rgb) * 0.316;
        c += (texture2D(src, vUv + dir * 3.23).rgb + texture2D(src, vUv - dir * 3.23).rgb) * 0.07;
        if (thr > 0.) { float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c *= smoothstep(thr, thr * 2.5, l); }
        gl_FragColor = vec4(c, 1.);
      }`,
    depthTest: false, depthWrite: false, toneMapped: false,
  });
  const finalM = new THREE.ShaderMaterial({
    uniforms: {
      sharp: { value: main.texture }, soft: { value: hA.texture }, bloom: { value: qA.texture }, depth: { value: main.depthTexture },
      near: { value: camera.near }, far: { value: camera.far }, focus: postU.focus, time: postU.time, res: { value: new THREE.Vector2(1, 1) },
    },
    vertexShader: vs,
    fragmentShader: `#include <packing>
      uniform sampler2D sharp, soft, bloom, depth; uniform float near, far, focus, time; uniform vec2 res; varying vec2 vUv;
      float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
      void main(){
        float z = texture2D(depth, vUv).x;
        float d = -perspectiveDepthToViewZ(z, near, far);
        float coc = clamp(abs(1. - focus / d) * 1.5 - 0.08, 0., 1.);
        // tiny lateral chromatic fringe toward the corners
        vec2 cc = vUv - 0.5;
        vec3 s = vec3(texture2D(sharp, vUv + cc * 0.0015).r, texture2D(sharp, vUv).g, texture2D(sharp, vUv - cc * 0.0015).b);
        vec3 c = mix(s, texture2D(soft, vUv).rgb, coc);
        c += texture2D(bloom, vUv).rgb * 0.22;
        c = toneMapping(c);
        // grade: teal in the shadows, warm highlights, gentle S-curve
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
        c += vec3(-0.025, 0.006, 0.03) * pow(1. - l, 3.);
        c *= mix(vec3(1.), vec3(1.07, 1.0, 0.88), smoothstep(0.35, 0.95, l));
        c = mix(vec3(l), c, 0.92);
        c = c * c * (3. - 2. * c) * 0.35 + c * 0.65;
        c *= 1. - 0.42 * pow(length(cc * vec2(1.0, 0.85)) * 1.25, 2.4);
        gl_FragColor = vec4(c, 1.);
        #include <colorspace_fragment>
        float gr = hash12(vUv * res + fract(time * 7.13) * 917.) - 0.5;
        gl_FragColor.rgb += gr * 0.05 * (1. - abs(l - 0.5) * 1.2);
      }`,
    depthTest: false, depthWrite: false,
  });
  const quad = new FullScreenQuad(blurM);
  const pass = (src: THREE.Texture, dst: THREE.WebGLRenderTarget, dx: number, dy: number, thr = 0) => {
    blurM.uniforms.src.value = src; blurM.uniforms.dir.value.set(dx / dst.width, dy / dst.height); blurM.uniforms.thr.value = thr;
    renderer.setRenderTarget(dst); quad.material = blurM; quad.render(renderer);
  };
  return {
    setSize(w: number, h: number) {
      const d = renderer.getPixelRatio(), W = Math.max(4, Math.round(w * d)), H = Math.max(4, Math.round(h * d));
      main.setSize(W, H); hA.setSize(W >> 1, H >> 1); hB.setSize(W >> 1, H >> 1); qA.setSize(W >> 2, H >> 2); qB.setSize(W >> 2, H >> 2);
      finalM.uniforms.res.value.set(W, H);
    },
    render() {
      renderer.setRenderTarget(main); renderer.render(scene, camera);
      pass(main.texture, hB, 1, 0); pass(hB.texture, hA, 0, 1);                     // depth-of-field source
      pass(hA.texture, qB, 1.5, 0, 0.9); pass(qB.texture, qA, 0, 1.5);              // bloom
      pass(qA.texture, qB, 3, 0); pass(qB.texture, qA, 0, 3);
      finalM.uniforms.near.value = camera.near; finalM.uniforms.far.value = camera.far;
      renderer.setRenderTarget(null); quad.material = finalM; quad.render(renderer);
    },
  };
}

// ---------------------------------------------------------------- camera: slow tracking dolly, handheld, focus pull
const camK = track([[0, 0.9, 0.75, 1.0, 8.2], [2.2, -0.2, 0.7, 0.75, 7.4], [3.0, -0.25, 0.85, 0.4, 7.0], [3.9, -0.15, 0.95, 0.35, 6.8],
  [4.4, 0.0, 0.95, 0.5, 7.2], [5.2, -1.0, 0.9, 0.9, 7.8], [6.4, -2.3, 0.85, 1.2, 8.2], [7, -2.5, 0.85, 1.2, 8.3]]);
const focusSel = track1([[0, 1], [2.5, 1], [2.72, 0], [3.05, 0], [3.28, 1], [4.1, 1], [4.18, 0], [4.48, 0], [4.72, 1], [7, 1]]);
let marksFixed = false;
function frame(t: number, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
  const lt = ((t % LOOP) + LOOP) % LOOP;
  grassTime.value = t; postU.time.value = t;
  if (!marksFixed) { // let the HUD marks write depth so the focus pull treats them as being at the guard
    scene.traverse((o) => { if ((o as THREE.Sprite).isSprite) { const m = (o as THREE.Sprite).material; m.depthTest = true; m.depthWrite = true; } });
    marksFixed = true;
  }
  const [tx, ty, tz, d0] = camK(lt);
  const dist = d0 * Math.max(1, 0.8 / camera.aspect); // portrait: pull back to keep both actors framed
  const az = 0.1 + Math.sin(t * 0.13) * 0.04;
  const shake = 1 + win(lt, 4.1, 4.15, 4.4, 4.8) * 1.5 + win(lt, 5.0, 5.3, 6.2, 6.6) * 0.8;
  camera.position.set(tx + Math.sin(az) * dist + wob(t * 0.7, 1) * 0.02 * shake, ty + 1.25 + dist * 0.16 + wob(t * 0.8, 2) * 0.012 * shake, tz + Math.cos(az) * dist);
  camera.lookAt(tx, ty, tz);
  camera.rotateX(wob(t * 1.1, 3) * 0.0035 * shake);
  camera.rotateY(wob(t * 0.9, 4) * 0.0045 * shake);
  camera.rotateZ(wob(t * 0.6, 5) * 0.004);
  const [rx, rz] = rXZ(lt), ry = rYk(lt) + 0.3;
  const [gx, gz] = gXZ(lt);
  const dR = camera.position.distanceTo(_v1.set(rx, ry, rz)), dG = camera.position.distanceTo(_v1.set(gx, 1.6, gz));
  postU.focus.value = lerp(dG, dR, focusSel(lt));
}

// ---------------------------------------------------------------- HUD-like alert marks
function mark(g: CanvasRenderingContext2D, ch: "?" | "!") {
  g.clearRect(0, 0, 128, 128);
  const alarm = ch === "!";
  const gr = g.createRadialGradient(64, 64, 20, 64, 64, 62);
  gr.addColorStop(0, "rgba(8,10,14,0.55)"); gr.addColorStop(0.75, "rgba(8,10,14,0.35)"); gr.addColorStop(1, "rgba(8,10,14,0)");
  g.fillStyle = gr; g.beginPath(); g.arc(64, 64, 62, 0, TAU); g.fill();
  g.lineWidth = 4; g.strokeStyle = alarm ? "#f2a23a" : "rgba(240,236,228,0.9)";
  g.beginPath(); g.arc(64, 64, 44, 0, TAU); g.stroke();
  g.font = "600 62px 'Helvetica Neue', Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
  g.shadowColor = "rgba(0,0,0,0.6)"; g.shadowBlur = 6;
  g.fillStyle = alarm ? "#ffd9a0" : "#f4f1ea"; g.fillText(ch, 64, 68);
}

export const cinematic: SampleStyle = {
  id: "cinematic",
  name: "Cinematic realism",
  setup, raccoon, guard, stand, mark, frame, post,
  fov: 30,
};
