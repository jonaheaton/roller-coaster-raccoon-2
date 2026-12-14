// ANIME ON TWOS (Guilty Gear Strive / Hi-Fi Rush spirit): crisp cel shading with one hard
// shadow shape per form, shadows tinted lilac instead of darkened, a thin warm rim light,
// and outlines in a deep shade of each part's own colour. Vivid anime sky with big
// cel-shaded cumulus. A raccoon mascot with a red scarf; a spiky-haired guard.
// MOTION: the characters are drawn in held poses at about 12 a second on an irregular
// exposure sheet (2s and 3s, key poses held 4-10 frames), while the camera stays smooth.
// Smear frames on hops and the guard's turn, speed lines and dust on runs, impact stars
// on landings, a cheeky pose with a sparkle on the grab, and a big anime take with
// focus lines, a sweat drop and shock lines.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { SampleStyle, StandRig } from "./types";
import { raccoonPose, guardPose, LOOP } from "./stage";
import { hash } from "./anim";
import { mk, pivot, canvasTex } from "./kit";

// ---------------------------------------------------------------- exposure sheet
const FPS = 24;
type Key = [time: number, holdFrames: number];
/** Drawing start frames over the loop: mostly 2s and 3s, snapping to keys, keys held longer. */
function sheet(keys: Key[]) {
  const pattern = [2, 2, 3, 2, 3, 2, 2, 3, 2];
  const ks = keys.map(([t, h]) => [Math.ceil(t * FPS - 1e-6), h] as const);
  const out: number[] = [];
  let f = 0, i = 0;
  while (f < LOOP * FPS) {
    out.push(f);
    const key = ks.find((k) => k[0] === f);
    let next = f + (key ? key[1] : pattern[i++ % pattern.length]);
    for (const [kf] of ks) if (kf > f && kf < next) next = kf;
    f = next;
  }
  return out;
}
const RS = sheet([[2.2, 6], [3.0, 5], [3.6, 4], [3.85, 9], [4.1, 5], [4.3, 4], [5.0, 3], [6.4, 6]]);
const GS = sheet([[2.6, 6], [3.2, 6], [3.65, 6], [4.1, 3], [4.25, 2], [4.3, 10], [4.75, 5], [5.0, 3], [6.4, 8]]);
function drawing(s: number[], t: number) {
  const lt = ((t % LOOP) + LOOP) % LOOP;
  const f = lt * FPS;
  let i = 0;
  while (i + 1 < s.length && s[i + 1] <= f + 1e-6) i++;
  return i;
}
const at = (s: number[], i: number) => s[(i + s.length) % s.length] / FPS;
/** Index of the first drawing at or after time t0. */
const first = (s: number[], t0: number) => s.findIndex((f) => f >= Math.ceil(t0 * FPS - 1e-6));

// ---------------------------------------------------------------- cel material + coloured lines
const LIGHT = new THREE.Vector3(-0.55, 0.75, 0.5).normalize();
const celCache = new Map<string, THREE.ShaderMaterial>();
function cel(hex: number, rim = 0.55, thresh = 0.12) {
  const k = `${hex}-${rim}-${thresh}`;
  if (celCache.has(k)) return celCache.get(k)!;
  const base = new THREE.Color(hex);
  const shade = base.clone().multiply(new THREE.Color(0.42, 0.38, 0.7)); // lilac shadow, not black
  const m = new THREE.ShaderMaterial({
    uniforms: { base: { value: base }, shade: { value: shade }, L: { value: LIGHT }, rim: { value: rim }, th: { value: thresh } },
    vertexShader: `varying vec3 vN; varying vec3 vW;
      void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform vec3 base; uniform vec3 shade; uniform vec3 L; uniform float rim; uniform float th;
      varying vec3 vN; varying vec3 vW;
      void main(){
        vec3 n = normalize(vN);
        float d = dot(n, L);
        vec3 c = d > th ? base : shade;
        vec3 v = normalize(cameraPosition - vW);
        float f = 1.0 - max(dot(n, v), 0.0);
        if (f > 0.74 && d > -0.25) c = mix(c, vec3(1.0, 0.95, 0.85), rim);
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  celCache.set(k, m);
  return m;
}
const flatCache = new Map<number, THREE.MeshBasicMaterial>();
const flat = (hex: number) => {
  if (!flatCache.has(hex)) flatCache.set(hex, new THREE.MeshBasicMaterial({ color: hex }));
  return flatCache.get(hex)!;
};
/** Outline colour: a deep, saturated shade of the fill. */
const lineCache = new Map<string, THREE.MeshBasicMaterial>();
function lineMat(c: THREE.Color) {
  const hsl = { h: 0, s: 0, l: 0 };
  c.clone().convertLinearToSRGB().getHSL(hsl);
  const k = hsl.h.toFixed(2) + hsl.s.toFixed(2) + hsl.l.toFixed(2);
  if (!lineCache.has(k)) {
    const col = new THREE.Color().setHSL(hsl.s < 0.08 ? 0.68 : hsl.h, Math.min(0.7, Math.max(0.35, hsl.s)), Math.min(0.24, hsl.l * 0.36));
    lineCache.set(k, new THREE.MeshBasicMaterial({ color: col, side: THREE.BackSide }));
  }
  return lineCache.get(k)!;
}
/** Inverted hull per mesh, scaled about its own centre so hard-edged boxes don't crack. */
function ink(root: THREE.Object3D, w = 0.022) {
  const list: THREE.Mesh[] = [];
  root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && !m.userData.noLine) list.push(m); });
  for (const m of list) {
    const mm = m.material as THREE.ShaderMaterial | THREE.MeshBasicMaterial;
    const col = (mm as THREE.ShaderMaterial).uniforms?.base?.value ?? (mm as THREE.MeshBasicMaterial).color;
    if (!col) continue;
    m.geometry.computeBoundingBox();
    const s = new THREE.Vector3();
    m.geometry.boundingBox!.getSize(s);
    const c = new THREE.Vector3();
    m.geometry.boundingBox!.getCenter(c);
    const h = new THREE.Mesh(m.geometry, lineMat(col));
    h.userData.noLine = true;
    const sc = (x: number) => 1 + (2 * w) / Math.max(x, 0.08);
    h.scale.set(sc(s.x), sc(s.y), sc(s.z));
    h.position.copy(c).multiply(new THREE.Vector3(1 - h.scale.x, 1 - h.scale.y, 1 - h.scale.z));
    m.add(h);
  }
}
const S = (r: number, w = 20, h = 14) => new THREE.SphereGeometry(r, w, h);
const cap = (r: number, l: number) => new THREE.CapsuleGeometry(r, l, 4, 12);
const rbox = (w: number, h: number, d: number, r = 0.04) => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001));
const M = (parent: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => mk(parent, geo, m, x, y, z, false);

const C = {
  grey: 0x9097a8, light: 0xf4efe6, dark: 0x2e2c3c, scarf: 0xee3b4a, nose: 0x1b1822,
  navy: 0x2f4a86, navyD: 0x22335e, shirt: 0xbfe0ff, skin: 0xffd2b0, hair: 0x5b3423, gold: 0xffc93a, tie: 0xe23b3b, shoe: 0x1e1e28,
  grass: 0x63c454, grassD: 0x3e9a46, path: 0xf3dfaa, cream: 0xfff4dc, red: 0xff5a4a, wood: 0xc78a52, mustard: 0xf0a531,
};

// ---------------------------------------------------------------- shared effects
function sprite(draw: (g: CanvasRenderingContext2D) => void, size = 128) {
  const tex = canvasTex(size, size, draw);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  s.renderOrder = 8;
  return s;
}
const sparkleTex = (g: CanvasRenderingContext2D) => {
  g.translate(64, 64);
  for (const [r, col] of [[60, "#ff9f1a"], [48, "#fff6a8"]] as const) {
    g.fillStyle = col; g.beginPath();
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2, rr = i % 2 ? r * 0.22 : r; g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
    g.fill();
  }
};
function focusTex(seed: number) {
  return canvasTex(512, 512, (g) => {
    g.translate(256, 256); g.scale(2, 2);
    g.fillStyle = "rgba(30,20,50,0.85)";
    for (let i = 0; i < 70; i++) {
      const a = hash(i * 3.1 + seed) * Math.PI * 2, w = 0.01 + hash(i + seed * 7) * 0.025, r0 = 50 + hash(i * 1.7 + seed) * 40, r1 = 127;
      g.beginPath(); g.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
      g.lineTo(Math.cos(a - w) * r1, Math.sin(a - w) * r1); g.lineTo(Math.cos(a + w) * r1, Math.sin(a + w) * r1); g.fill();
    }
  });
}

/** World-space effects for one character: smear streaks, speed lines, dust, impact star. */
function makeFx(colors: number[]) {
  const g = new THREE.Group();
  const streaks: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const m = M(g, new THREE.CylinderGeometry(0.015, 1, 1, 12), cel(colors[i % colors.length], 0.3));
    ink(m, 0.012);
    streaks.push(m);
  }
  const lines: THREE.Mesh[] = [];
  for (let i = 0; i < 10; i++) {
    const m = M(g, new THREE.BoxGeometry(0.03, 0.03, 1), flat(i % 3 === 2 ? 0x2a3a78 : 0xffffff));
    lines.push(m);
  }
  const dust: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i++) {
    const m = M(g, S(0.14, 12, 8), cel(0xf6ead0, 0.2, 0.0));
    ink(m, 0.015);
    dust.push(m);
  }
  const starShape = new THREE.Shape();
  for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2, r = i % 2 ? 0.22 : 0.75; const x = Math.cos(a) * r, y = Math.sin(a) * r; if (i) starShape.lineTo(x, y); else starShape.moveTo(x, y); }
  const star = M(g, new THREE.ShapeGeometry(starShape), new THREE.MeshBasicMaterial({ color: 0xfff2a0, transparent: true, opacity: 0.95, depthWrite: false }));
  star.rotation.x = -Math.PI / 2;
  const hide = () => { [...streaks, ...lines, ...dust].forEach((m) => (m.visible = false)); star.visible = false; };
  const up = new THREE.Vector3(0, 1, 0);
  return {
    group: g, hide,
    /** Three tapered streaks from where the last drawing was to where this one is. */
    smear(was: THREE.Vector3, to: THREE.Vector3, r: number, spread: number) {
      const from = to.clone().lerp(was, 1.5);
      from.y = Math.max(from.y, to.y - 0.25);
      const d = to.clone().sub(from);
      const len = d.length();
      if (len < 0.05) return;
      const dir = d.clone().normalize();
      const side = new THREE.Vector3().crossVectors(dir, up).normalize();
      streaks.forEach((m, i) => {
        const o = (i - 1) * spread;
        m.visible = true;
        m.position.copy(from).add(to).multiplyScalar(0.5).addScaledVector(side, o).addScaledVector(up, (i === 1 ? 0.06 : -0.04));
        m.quaternion.setFromUnitVectors(up, dir.clone().negate());
        m.scale.set(r * (i === 1 ? 1 : 0.7), len * (i === 1 ? 1.1 : 0.85), r * (i === 1 ? 1 : 0.7));
      });
    },
    speed(pos: THREE.Vector3, dir: THREE.Vector3, seed: number, height: number) {
      const side = new THREE.Vector3().crossVectors(dir, up).normalize();
      lines.forEach((m, i) => {
        const h = (k: number) => hash(seed * 13.7 + i * 5.3 + k);
        m.visible = true;
        const L = 0.6 + h(1) * 1.3;
        m.position.copy(pos).addScaledVector(dir, -(0.5 + h(2) * 1.2) - L / 2).addScaledVector(side, (h(3) - 0.5) * 1.2);
        m.position.y = 0.08 + h(4) * height;
        m.scale.set(1, 1, L);
        m.lookAt(m.position.clone().add(dir));
      });
    },
    puff(pos: THREE.Vector3, dir: THREE.Vector3, seed: number, n = 3, size = 1) {
      dust.forEach((m, i) => {
        if (i >= n) return;
        const h = (k: number) => hash(seed * 7.1 + i * 3.7 + k);
        m.visible = true;
        m.position.copy(pos).addScaledVector(dir, -0.25 - i * 0.22).add(new THREE.Vector3((h(1) - 0.5) * 0.4, 0.06 + h(2) * 0.15, (h(3) - 0.5) * 0.4));
        m.scale.setScalar(size * (0.6 + h(4) * 0.8) * (1 - i * 0.15));
      });
    },
    impact(pos: THREE.Vector3, size: number, seed: number) {
      star.visible = true;
      star.position.copy(pos).setY(pos.y + 0.015);
      star.scale.setScalar(size);
      star.rotation.z = hash(seed) * 3;
    },
  };
}
function attach(fx: THREE.Object3D, root: THREE.Object3D) {
  if (root.parent && fx.parent !== root.parent) root.parent.add(fx);
}
function contactShadow(root: THREE.Object3D, r: number) {
  const m = M(root, new THREE.CircleGeometry(r, 24), new THREE.MeshBasicMaterial({ color: 0x3b2f6e, transparent: true, opacity: 0.45, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  m.scale.y = 0.75;
  m.userData.noLine = true;
  return m;
}

// ---------------------------------------------------------------- raccoon
type Eyes = "open" | "happy" | "shock" | "narrow";
type RJ = {
  y: number; sx: number; sy: number; sz: number; tp: number; tr: number; hx: number; hy: number; hz: number;
  fl: [number, number]; fr: [number, number]; bl: [number, number]; br: [number, number];
  tail: number; curl: number; tside: number; puff: number; ear: number; eyes: Eyes; look: number; scarf: number;
  sweat: boolean;
};
const R0 = (): RJ => ({ y: 0, sx: 1, sy: 1, sz: 1, tp: 0, tr: 0, hx: 0, hy: 0, hz: 0, fl: [0, 0], fr: [0, 0], bl: [0, 0], br: [0, 0], tail: 0.45, curl: 0.15, tside: 0, puff: 1, ear: 0, eyes: "open", look: 0, scarf: 0.4, sweat: false });

const TOP = 1.08;
let guardNow = { x: 1.3, z: 1.9, ht: 0, i: 0 };

function raccoon() {
  const root = new THREE.Group();
  const body = pivot(root);
  const torso = pivot(body, 0, 0.36, -0.2);
  const grey = cel(C.grey), light = cel(C.light), dark = cel(C.dark);
  M(torso, S(0.3), grey, 0, 0.04, 0.18).scale.set(0.95, 0.85, 1.3);
  M(torso, S(0.2), light, 0, -0.02, 0.4).scale.set(0.95, 0.85, 0.8);
  // Red scarf: a ring and two trailing ends.
  const ring = M(torso, new THREE.TorusGeometry(0.17, 0.055, 8, 20), cel(C.scarf), 0, 0.16, 0.42);
  ring.rotation.x = Math.PI / 2 - 0.5;
  const scarf = pivot(torso, 0.05, 0.24, 0.3);
  M(scarf, rbox(0.12, 0.03, 0.42, 0.012), cel(C.scarf), 0, 0, -0.21).rotation.z = 0.2;
  M(scarf, rbox(0.1, 0.03, 0.3, 0.012), cel(C.scarf), 0.08, -0.03, -0.15).rotation.y = 0.35;
  // Head: big mascot head, pointed muzzle, angular mask with swept tips, anime eyes.
  const head = pivot(torso, 0, 0.36, 0.48);
  M(head, S(0.27), grey, 0, 0, 0).scale.set(1.15, 0.95, 1);
  const muz = M(head, new THREE.ConeGeometry(0.12, 0.24, 16), light, 0, -0.08, 0.27);
  muz.rotation.x = Math.PI / 2;
  M(head, S(0.045), flat(C.nose), 0, -0.07, 0.4).userData.noLine = true;
  M(head, S(0.18), dark, 0, 0.03, 0.12).scale.set(1.55, 0.5, 0.85);
  for (const s of [-1, 1]) {
    const tip = M(head, new THREE.ConeGeometry(0.05, 0.14, 8), dark, s * 0.26, 0.06, 0.02);
    tip.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(s, 0.35, -0.5).normalize());
    tip.scale.z = 0.5;
    for (const [y, z, l] of [[-0.1, 0.04, 0.18], [-0.17, 0.08, 0.13]]) {
      const fl = M(head, new THREE.ConeGeometry(0.055, l, 12), light, s * 0.27, y, z);
      fl.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(s, -0.5, -0.2).normalize());
      fl.scale.z = 0.5;
      fl.userData.noLine = true;
    }
  }
  const eyeSet: Record<Eyes, THREE.Object3D[]> = { open: [], happy: [], shock: [], narrow: [] };
  const pupils: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const e = pivot(head, s * 0.105, 0.045, 0.235);
    e.rotation.y = s * 0.35;
    const open = pivot(e);
    M(open, S(0.06), flat(0xffffff), 0, 0, 0).scale.set(0.8, 1.15, 0.4);
    const pup = pivot(open, 0, -0.005, 0.02);
    M(pup, S(0.038), flat(0x14111c), 0, 0, 0).scale.set(0.8, 1.1, 0.4);
    M(pup, S(0.013), flat(0xffffff), 0.012, 0.018, 0.012);
    pupils.push(pup);
    const narrow = pivot(e);
    M(narrow, S(0.06), flat(0xffffff), 0, -0.01, 0).scale.set(0.95, 0.42, 0.4);
    M(narrow, S(0.035), flat(0x14111c), 0, -0.012, 0.02).scale.set(0.9, 0.45, 0.4);
    narrow.rotation.z = -s * 0.25;
    const happy = pivot(e);
    M(happy, new THREE.TorusGeometry(0.04, 0.013, 6, 12, Math.PI), flat(0xffffff), 0, -0.01, 0.01);
    const shock = pivot(e);
    M(shock, S(0.075), flat(0xffffff), 0, 0, 0).scale.set(0.9, 1.15, 0.4);
    M(shock, S(0.012), flat(0x14111c), 0, 0, 0.03);
    eyeSet.open.push(open); eyeSet.narrow.push(narrow); eyeSet.happy.push(happy); eyeSet.shock.push(shock);
    e.traverse((o) => (o.userData.noLine = true));
  }
  const ears: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const e = pivot(head, s * 0.19, 0.2, -0.03);
    M(e, new THREE.ConeGeometry(0.1, 0.2, 10), dark, 0, 0.08, 0);
    M(e, new THREE.ConeGeometry(0.06, 0.12, 8), light, 0, 0.06, 0.04).userData.noLine = true;
    e.rotation.z = -s * 0.3;
    e.userData.s = s;
    ears.push(e);
  }
  const sweat = pivot(head, 0.3, 0.2, 0.1);
  M(sweat, S(0.05), flat(0x7cc8ff), 0, 0, 0);
  M(sweat, new THREE.ConeGeometry(0.05, 0.09, 12), flat(0x7cc8ff), 0, 0.06, 0);
  M(sweat, S(0.015), flat(0xffffff), -0.015, 0.01, 0.04).userData.noLine = true;
  const mouth = pivot(head, 0, -0.15, 0.3);
  // Legs: hip and knee joints, so poses can fold and reach.
  const legs: { hip: THREE.Object3D; knee: THREE.Object3D }[] = [];
  const legAt: [THREE.Object3D, number, number, number][] = [
    [torso, -0.14, -0.06, 0.42], [torso, 0.14, -0.06, 0.42], [body, -0.15, 0.3, -0.24], [body, 0.15, 0.3, -0.24],
  ];
  for (const [par, x, y, z] of legAt) {
    const hip = pivot(par, x, y, z);
    M(hip, cap(0.065, 0.1), grey, 0, -0.08, 0);
    const knee = pivot(hip, 0, -0.16, 0);
    M(knee, cap(0.05, 0.06), dark, 0, -0.05, 0);
    M(knee, S(0.06), dark, 0, -0.12, 0.03).scale.set(1, 0.6, 1.3);
    legs.push({ hip, knee });
  }
  // Tail: thick rings, spiky tip.
  const tail: THREE.Object3D[] = [];
  let parent: THREE.Object3D = pivot(torso, 0, 0.08, -0.18);
  for (let i = 0; i < 5; i++) {
    const seg = pivot(parent, 0, 0, i === 0 ? 0 : -0.13);
    M(seg, S(0.12 - i * 0.008), cel(i % 2 ? C.dark : C.grey), 0, 0, -0.06).scale.set(1, 1, 1.2);
    tail.push(seg);
    parent = seg;
  }
  const tip = M(parent, new THREE.ConeGeometry(0.08, 0.2, 10), dark, 0, 0, -0.2);
  tip.rotation.x = -Math.PI / 2;
  ink(root, 0.02);
  const shadow = contactShadow(root, 0.42);
  const sparkle = sprite(sparkleTex);
  root.add(sparkle);
  const fx = makeFx([C.light, C.grey, C.light]);

  function apply(j: RJ) {
    body.position.y = j.y;
    body.scale.set(j.sx, j.sy, j.sz);
    torso.rotation.set(j.tp, 0, j.tr);
    head.rotation.set(j.hx, j.hy, j.hz);
    [j.fl, j.fr, j.bl, j.br].forEach(([h, k], i) => { legs[i].hip.rotation.x = h; legs[i].knee.rotation.x = k; });
    tail.forEach((s, i) => { s.rotation.x = i === 0 ? j.tail : j.curl; s.rotation.y = j.tside; s.scale.setScalar(i === 0 ? j.puff : 1); });
    ears.forEach((e) => { e.rotation.x = j.ear; });
    (Object.keys(eyeSet) as Eyes[]).forEach((k) => eyeSet[k].forEach((o) => (o.visible = k === j.eyes)));
    pupils.forEach((p) => (p.position.x = j.look * 0.02));
    scarf.rotation.x = j.scarf;
    sweat.visible = j.sweat;
  }

  function pose(_p: unknown, t: number) {
    const i = drawing(RS, t);
    const ht = at(RS, i), pt = at(RS, i - 1);
    const p = raccoonPose(ht, TOP);
    const prev = raccoonPose(pt, TOP);
    attach(fx.group, root);
    fx.hide();
    sparkle.visible = false;
    root.position.set(p.x, p.y, p.z);
    root.rotation.y = p.facing;
    shadow.position.y = -p.y + 0.012 + (p.y > TOP - 0.05 && Math.abs(p.z + 0.5) < 0.6 && p.gait !== "hop" ? TOP : 0);
    const air = p.gait === "hop" ? Math.max(0, p.y - (ht < 4 ? 0 : 0)) : 0;
    shadow.scale.set(1 / (1 + air), 1 / (1 + air), 1);
    const here = new THREE.Vector3(p.x, p.y, p.z), was = new THREE.Vector3(prev.x, prev.y, prev.z);
    const fwd = new THREE.Vector3(Math.sin(p.facing), 0, Math.cos(p.facing));
    const j = R0();
    if (ht < 2.2) {
      // SNEAK: exaggerated tiptoe, 8 drawings a stride, head low, eyes darting.
      const n = (i - first(RS, 0)) % 8, sub = n % 4, a = n < 4 ? 0 : 1;
      const lifted: [number, number] = [-1.1, 1.5], reach: [number, number] = [-0.55, 0.15], back: [number, number] = [0.5, 0.25], under: [number, number] = [0.05, 0.1];
      j.tp = 0.12; j.hx = -0.15; j.tail = 1.0; j.curl = 0.3; j.scarf = 0.2; j.ear = -0.2;
      if (sub === 0) { j.y = -0.02; j[a ? "fr" : "fl"] = reach; j[a ? "fl" : "fr"] = back; j[a ? "bl" : "br"] = [-0.4, 0.3]; j[a ? "br" : "bl"] = [0.45, 0.2]; }
      if (sub === 1) { j.y = -0.07; j.sy = 0.92; j.sx = 1.06; j.fl = under; j.fr = under; j.bl = [0.1, 0.4]; j.br = [0.1, 0.4]; }
      if (sub === 2) { j.y = 0.02; j[a ? "fl" : "fr"] = lifted; j[a ? "fr" : "fl"] = [0.15, 0.0]; j[a ? "br" : "bl"] = [-0.5, 0.9]; j[a ? "bl" : "br"] = [0.2, -0.05]; j.hx = -0.25; }
      if (sub === 3) { j.y = 0.06; j.sy = 1.07; j[a ? "fl" : "fr"] = [-0.8, 0.6]; j[a ? "fr" : "fl"] = [0.3, -0.1]; j.bl = [0.3, -0.2]; j.br = [0.25, -0.2]; j.tp = 0.05; }
      j.look = n < 4 ? 1 : -1;
      j.eyes = n % 3 === 0 ? "narrow" : "open";
    } else if (ht < 3.0) {
      // WAIT: flattened, peeking; head snaps between looks.
      j.y = -0.1; j.sy = 0.85; j.sx = 1.12; j.tp = 0.15; j.hx = -0.1;
      j.fl = [-0.6, 1.2]; j.fr = [-0.6, 1.2]; j.bl = [0.4, 0.9]; j.br = [0.4, 0.9];
      j.hy = p.look > 0.05 ? 0.45 : p.look < -0.05 ? -0.4 : 0; j.look = Math.sign(j.hy);
      j.tail = 0.9; j.curl = 0.45; j.eyes = "narrow"; j.ear = -0.4; j.scarf = 0.1;
    } else if (ht < 3.6 || (ht >= 4.3 && ht < 5.0)) {
      // HOP: anticipation crouch (held), smear stretch for 2 drawings, tuck, then spread to land.
      const start = ht < 3.6 ? 3.0 : 4.3;
      const n = i - first(RS, start);
      if (n === 0) {
        j.y = -0.12; j.sy = 0.68; j.sx = 1.25; j.sz = 1.1; j.tp = 0.25; j.hx = 0.25; j.ear = -0.6; j.tail = -0.1; j.curl = 0.2;
        j.fl = [-0.4, 1.3]; j.fr = [-0.4, 1.3]; j.bl = [0.5, 1.1]; j.br = [0.5, 1.1]; j.eyes = ht < 4 ? "narrow" : "shock";
      } else if (n <= 2) {
        j.sy = 0.75; j.sx = 0.8; j.sz = 1.9; j.tp = start < 4 ? -0.5 : 0.35; j.hx = start < 4 ? 0.3 : -0.2;
        j.fl = [-1.4, 0]; j.fr = [-1.4, 0]; j.bl = [1.3, 0]; j.br = [1.3, 0]; j.tail = 0; j.curl = 0; j.ear = -0.9; j.scarf = -0.2;
        j.eyes = start < 4 ? "narrow" : "shock";
        fx.smear(was.clone().setY(was.y + 0.35), here.clone().setY(here.y + 0.35), 0.15, 0.16);
      } else if (n <= 4) {
        j.sy = 1.05; j.sx = 1.05; j.tp = start < 4 ? -0.15 : 0.2; j.fl = [-0.9, 1.6]; j.fr = [-0.9, 1.6]; j.bl = [-0.7, 1.4]; j.br = [-0.7, 1.4];
        j.tail = 1.1; j.curl = 0.4; j.ear = -0.3; j.scarf = 0.8; j.eyes = start < 4 ? "open" : "shock";
      } else {
        j.sy = 1.15; j.sx = 0.92; j.tp = start < 4 ? 0.3 : 0.4; j.fl = [-0.7, 0.1]; j.fr = [-0.7, 0.1]; j.bl = [0.6, 0.2]; j.br = [0.6, 0.2];
        j.tail = 1.3; j.curl = 0.3; j.ear = 0.3; j.scarf = 1.0; j.eyes = "open";
      }
      j.sweat = start > 4;
    } else if (ht < 4.3) {
      if (ht < 3.85) {
        // LAND then REACH: first drawing an impact squash, then neck out toward the corn dog.
        const n = i - first(RS, 3.6);
        if (n === 0) {
          j.y = -0.1; j.sy = 0.62; j.sx = 1.3; j.sz = 1.15; j.fl = [-0.6, 0.9]; j.fr = [-0.6, 0.9]; j.bl = [0.6, 0.9]; j.br = [0.6, 0.9];
          j.tail = 1.4; j.curl = 0.1; j.ear = 0.5; j.scarf = 1.1;
          fx.impact(here, 0.7, i); fx.puff(here, fwd.clone().negate(), i, 2, 0.8);
        } else {
          j.sz = 1.15; j.tp = 0.35; j.hx = -0.25; j.fl = [-1.3, 0.2]; j.fr = [-0.2, 0.3]; j.bl = [0.3, 0.1]; j.br = [0.2, 0.1];
          j.tail = 0.8; j.ear = 0.3; j.eyes = "open"; j.look = 1; j.hy = 0.2;
        }
      } else if (ht < 4.1) {
        // CHEEKY: sits up proud with the corn dog, paw out, head cocked, happy eyes, sparkle.
        root.rotation.y = 0.45;
        j.tp = -0.85; j.hx = 0.6; j.hz = 0.3; j.hy = 0.15; j.eyes = "happy";
        j.fl = [-1.0, -1.2]; j.fr = [0.6, 1.9]; j.bl = [-0.6, 0.6]; j.br = [-0.9, 0.9];
        j.tail = 1.7; j.curl = 0.55; j.tside = 0.25; j.ear = 0.2; j.scarf = 1.2; j.y = 0.05;
        sparkle.visible = true;
        const k = i - first(RS, 3.85);
        sparkle.position.set(0.38, 1.15, 0.35);
        sparkle.scale.setScalar(k === 0 ? 0.5 : 0.32);
        sparkle.material.rotation = k * 0.4;
      } else {
        // BUSTED: snaps to look at the guard, fur and tail puff up, shock eyes and a sweat drop.
        j.y = 0.06; j.sy = 1.1; j.sx = 1.1; j.puff = 1.35; j.tail = 1.15; j.curl = -0.1; j.hy = -0.9; j.hx = -0.15; j.eyes = "shock"; j.ear = 0.5;
        j.fl = [-0.3, 0]; j.fr = [-0.3, 0]; j.bl = [0.2, 0]; j.br = [0.2, 0]; j.sweat = true; j.scarf = 1.3;
      }
    } else if (ht < 6.4) {
      // RUN: anime dash, 4 drawings a stride, body stretched low, speed lines and dust.
      const n = (i - first(RS, 5.0)) % 4;
      j.tp = 0.2; j.hx = -0.15; j.sz = 1.2; j.sy = 0.9; j.ear = -1.0; j.tail = 0.25; j.curl = 0.02; j.scarf = -0.35; j.eyes = "narrow";
      if (n === 0) { j.y = 0.05; j.fl = [-1.3, 0.1]; j.fr = [-1.1, 0.3]; j.bl = [1.2, 0.1]; j.br = [1.0, 0.2]; j.sz = 1.4; }
      if (n === 1) { j.y = -0.05; j.sy = 0.82; j.fl = [-0.3, 0.6]; j.fr = [0.1, 0.4]; j.bl = [0.6, 0.6]; j.br = [0.3, 0.5]; }
      if (n === 2) { j.y = 0.02; j.fl = [0.6, 1.2]; j.fr = [0.8, 1.3]; j.bl = [-0.9, 1.0]; j.br = [-0.7, 1.1]; j.sz = 1.0; j.sy = 1.0; j.tp = 0.05; }
      if (n === 3) { j.y = 0.1; j.fl = [-0.6, 0.4]; j.fr = [-0.8, 0.3]; j.bl = [0.3, 0.9]; j.br = [0.1, 1.0]; }
      const dir = here.clone().sub(was).setY(0);
      if (dir.lengthSq() < 1e-6) dir.copy(fwd); else dir.normalize();
      fx.speed(here, dir, i, 1.0);
      fx.puff(here, dir, i, n === 1 ? 3 : 2, n === 1 ? 1 : 0.7);
      if (i === first(RS, 5.0)) fx.impact(here, 0.6, i);
    }
    apply(j);
  }
  return { group: root, mouth, pose };
}

// ---------------------------------------------------------------- guard
type GEyes = "open" | "narrow" | "shut" | "shock";
type GMouth = "line" | "open" | "shout";
type Arm = [x: number, out: number, elbow: number];
type GJ = {
  y: number; sx: number; sy: number; lean: number; twist: number; side: number; hx: number; hy: number; hz: number;
  aL: Arm; aR: Arm; lL: [number, number]; lR: [number, number]; hat: number; hatTilt: number;
  eyes: GEyes; mouth: GMouth; brow: number; sweat: number; lines: boolean; look: number; smear: boolean;
};
const G0 = (): GJ => ({ y: 0, sx: 1, sy: 1, lean: 0, twist: 0, side: 0, hx: 0, hy: 0, hz: 0, aL: [0, 0.08, -0.15], aR: [0, 0.08, -0.15], lL: [0, 0], lR: [0, 0], hat: 0, hatTilt: 0, eyes: "open", mouth: "line", brow: 0, sweat: -1, lines: false, look: 0, smear: false });

function guard() {
  const root = new THREE.Group();
  const body = pivot(root);
  const navy = cel(C.navy), navyD = cel(C.navyD), skin = cel(C.skin), hairM = cel(C.hair);
  const legs: { hip: THREE.Object3D; knee: THREE.Object3D }[] = [];
  for (const s of [-1, 1]) {
    const hip = pivot(body, s * 0.13, 0.95, 0);
    M(hip, cap(0.095, 0.26), navyD, 0, -0.2, 0);
    const knee = pivot(hip, 0, -0.44, 0);
    M(knee, cap(0.085, 0.26), navyD, 0, -0.2, 0);
    M(knee, rbox(0.17, 0.1, 0.3, 0.04), cel(C.shoe), 0, -0.45, 0.05);
    legs.push({ hip, knee });
  }
  const torso = pivot(body, 0, 0.95, 0);
  M(torso, rbox(0.54, 0.62, 0.34, 0.1), navy, 0, 0.34, 0);
  M(torso, rbox(0.7, 0.14, 0.36, 0.05), navy, 0, 0.6, 0); // sharp shoulders
  M(torso, rbox(0.56, 0.08, 0.36, 0.03), cel(C.shoe), 0, 0.06, 0);
  M(torso, new THREE.BoxGeometry(0.14, 0.12, 0.02), cel(C.shirt), 0, 0.6, 0.18).rotation.z = Math.PI / 4;
  M(torso, rbox(0.07, 0.26, 0.03, 0.01), cel(C.tie), 0, 0.44, 0.18);
  const badge = M(torso, new THREE.CylinderGeometry(0.055, 0.055, 0.03, 6), cel(C.gold), -0.15, 0.46, 0.18);
  badge.rotation.x = Math.PI / 2;
  const arms: { sh: THREE.Object3D; el: THREE.Object3D; s: number }[] = [];
  for (const s of [-1, 1]) {
    const sh = pivot(torso, s * 0.37, 0.58, 0);
    M(sh, cap(0.075, 0.2), navy, 0, -0.15, 0);
    const el = pivot(sh, 0, -0.3, 0);
    M(el, cap(0.068, 0.16), navy, 0, -0.12, 0);
    M(el, S(0.08), skin, 0, -0.28, 0.01);
    arms.push({ sh, el, s });
  }
  const neck = pivot(torso, 0, 0.7, 0);
  M(neck, new THREE.CylinderGeometry(0.08, 0.09, 0.12, 12), skin, 0, 0.02, 0);
  const head = pivot(neck, 0, 0.06, 0);
  const face = pivot(head, 0, 0.22, 0);
  M(face, S(0.25), skin, 0, 0, 0).scale.set(1, 1.08, 1);
  M(face, S(0.15), skin, 0, -0.12, 0.06).scale.set(1, 0.8, 0.9); // jaw
  M(face, S(0.03), cel(0xf0a888), 0, -0.04, 0.25).userData.noLine = true;
  for (const s of [-1, 1]) M(face, S(0.05), skin, s * 0.25, -0.02, 0); // ears
  // Spiky anime hair under the cap.
  for (let k = 0; k < 9; k++) {
    const a = Math.PI * 0.5 + (k / 8) * Math.PI; // sides and back only
    const cone = M(face, new THREE.ConeGeometry(0.075, 0.22, 6), hairM, Math.sin(a) * 0.23, 0.06, Math.cos(a) * 0.21);
    cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(Math.sin(a), -0.35, Math.cos(a)).normalize());
  }
  for (const [x, rz] of [[-0.11, -0.3], [0.0, 0.05], [0.12, 0.35]]) {
    const f = M(face, new THREE.ConeGeometry(0.055, 0.13, 6), hairM, x, 0.2, 0.17);
    f.rotation.set(Math.PI - 0.9, 0, rz);
  }
  const eyeSet: Record<GEyes, THREE.Object3D[]> = { open: [], narrow: [], shut: [], shock: [] };
  const irises: THREE.Object3D[] = [];
  const brows: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const e = pivot(face, s * 0.1, 0.03, 0.22);
    e.rotation.y = s * 0.4;
    const open = pivot(e);
    M(open, S(0.07), flat(0xffffff), 0, 0, 0).scale.set(0.75, 1.1, 0.35);
    const iris = pivot(open, 0, -0.01, 0.015);
    M(iris, S(0.05), flat(0x2b5fb8), 0, 0, 0).scale.set(0.75, 1.1, 0.35);
    M(iris, S(0.025), flat(0x0e0d18), 0, 0, 0.012).scale.set(0.8, 1.1, 0.35);
    M(iris, S(0.014), flat(0xffffff), 0.014, 0.022, 0.02);
    irises.push(iris);
    const narrow = pivot(e);
    M(narrow, S(0.07), flat(0xffffff), 0, -0.015, 0).scale.set(0.85, 0.42, 0.35);
    M(narrow, S(0.04), flat(0x2b5fb8), 0, -0.018, 0.015).scale.set(0.8, 0.42, 0.35);
    const shut = pivot(e);
    M(shut, new THREE.BoxGeometry(0.11, 0.022, 0.02), flat(0x1a1420), 0, -0.01, 0.02).rotation.z = s * 0.25;
    const shock = pivot(e);
    M(shock, S(0.1), flat(0xffffff), 0, 0.02, 0).scale.set(0.85, 1.15, 0.35);
    M(shock, S(0.016), flat(0x0e0d18), 0, 0.02, 0.035);
    eyeSet.open.push(open); eyeSet.narrow.push(narrow); eyeSet.shut.push(shut); eyeSet.shock.push(shock);
    const b = M(face, new THREE.BoxGeometry(0.13, 0.028, 0.03), flat(0x3a2218), s * 0.105, 0.13, 0.215);
    b.userData.s = s;
    brows.push(b);
    e.traverse((o) => (o.userData.noLine = true));
    b.userData.noLine = true;
  }
  const mouthSet: Record<GMouth, THREE.Object3D> = {
    line: M(face, new THREE.BoxGeometry(0.09, 0.018, 0.02), flat(0x5a2a2a), 0, -0.13, 0.215),
    open: M(face, S(0.06), flat(0x6a1f2a), 0, -0.14, 0.2),
    shout: M(face, S(0.07), flat(0x6a1f2a), 0, -0.15, 0.19),
  };
  mouthSet.open.scale.set(0.9, 1.15, 0.4);
  mouthSet.shout.scale.set(1.3, 0.85, 0.4);
  Object.values(mouthSet).forEach((m) => (m.userData.noLine = true));
  // Cap: pivot so it can fly off in the take.
  const hat = pivot(face, 0, 0.13, 0);
  M(hat, new THREE.CylinderGeometry(0.28, 0.26, 0.17, 20), navyD, 0, 0.08, -0.01);
  const visor = M(hat, new THREE.CylinderGeometry(0.25, 0.25, 0.025, 20, 1, false, -Math.PI / 2, Math.PI), cel(0x15151e), 0, -0.0, 0.12);
  visor.rotation.x = 0.12;
  M(hat, new THREE.CylinderGeometry(0.045, 0.045, 0.02, 6), cel(C.gold), 0, 0.09, 0.27).rotation.x = Math.PI / 2;
  // Anime acting props: sweat drop, shock lines, turn-smear arcs.
  const sweat = pivot(face, 0.31, 0.2, -0.02);
  M(sweat, S(0.065), flat(0x7cc8ff), 0, 0, 0);
  M(sweat, new THREE.ConeGeometry(0.065, 0.12, 12), flat(0x7cc8ff), 0, 0.08, 0);
  M(sweat, S(0.02), flat(0xffffff), -0.02, 0.01, 0.055).userData.noLine = true;
  const lines = pivot(face, 0, 0, 0);
  for (const [a, l] of [[-0.9, 0.2], [-0.35, 0.16], [0.35, 0.16], [0.9, 0.2]]) {
    const ln = M(lines, new THREE.BoxGeometry(0.035, l, 0.035), flat(0x1a1430), Math.sin(a) * 0.45, Math.cos(a) * 0.5, 0.05);
    ln.rotation.z = -a;
    ln.userData.noLine = true;
  }
  const arcs = pivot(root, 0, 0, 0);
  for (const [y, c, r] of [[1.35, C.navy, 0.5], [1.95, C.skin, 0.36], [0.6, C.navyD, 0.36]] as const) {
    const a = M(arcs, new THREE.TorusGeometry(r, 0.12, 6, 20, 1.8), cel(c, 0.2), 0, y, 0);
    a.rotation.x = -Math.PI / 2;
    a.scale.set(1, 1, 3);
  }
  ink(root, 0.022);
  const shadow = contactShadow(root, 0.5);
  const focus = [focusTex(1), focusTex(2)].map((tex) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
    s.renderOrder = 7;
    return s;
  });
  const fx = makeFx([C.navy, C.navyD, C.navy]);
  focus.forEach((f) => fx.group.add(f));

  function apply(j: GJ) {
    body.position.y = j.y;
    body.scale.set(j.sx, j.sy, 1);
    torso.rotation.set(j.lean, j.twist, j.side);
    head.rotation.set(j.hx, j.hy, j.hz);
    arms.forEach(({ sh, el, s }) => {
      const a = s < 0 ? j.aR : j.aL;
      sh.rotation.set(a[0], 0, s * a[1]);
      el.rotation.x = a[2];
    });
    [j.lR, j.lL].forEach(([h, k], i) => { legs[i].hip.rotation.x = h; legs[i].knee.rotation.x = k; });
    hat.position.y = 0.13 + j.hat;
    hat.rotation.z = j.hatTilt;
    (Object.keys(eyeSet) as GEyes[]).forEach((k) => eyeSet[k].forEach((o) => (o.visible = k === j.eyes)));
    irises.forEach((o) => (o.position.x = j.look * 0.018));
    (Object.keys(mouthSet) as GMouth[]).forEach((k) => (mouthSet[k].visible = k === j.mouth));
    brows.forEach((b) => { b.position.y = 0.13 + Math.abs(j.brow) * 0.04 * (j.brow > 0 ? 1 : -0.5); b.rotation.z = b.userData.s * (j.brow < 0 ? 0.35 : j.brow > 0 ? -0.15 : 0.05); });
    sweat.visible = j.sweat >= 0;
    sweat.position.y = 0.12 - Math.max(0, j.sweat) * 0.12;
    lines.visible = j.lines;
    arcs.visible = j.smear;
  }

  function pose(_p: unknown, t: number) {
    const i = drawing(GS, t);
    const ht = at(GS, i), pt = at(GS, i - 1);
    const p = guardPose(ht), prev = guardPose(pt);
    guardNow = { x: p.x, z: p.z, ht, i };
    attach(fx.group, root);
    fx.hide();
    focus.forEach((f) => (f.visible = false));
    root.position.set(p.x, 0, p.z);
    root.rotation.y = p.facing;
    shadow.position.y = 0.012;
    const here = new THREE.Vector3(p.x, 0, p.z), was = new THREE.Vector3(prev.x, 0, prev.z);
    const j = G0();
    if (ht < 2.6) {
      // STROLL: 8-drawing walk with a cocky shoulder swagger.
      const n = (i - first(GS, 0)) % 8, sub = n % 4, a = n < 4;
      const A = a ? "lL" : "lR", B = a ? "lR" : "lL", aA = a ? "aR" : "aL", aB = a ? "aL" : "aR";
      if (sub === 0) { j[A] = [-0.45, 0.05]; j[B] = [0.4, 0.25]; j[aA] = [-0.45, 0.1, -0.35]; j[aB] = [0.4, 0.1, -0.1]; }
      if (sub === 1) { j.y = -0.05; j[A] = [-0.2, 0.15]; j[B] = [0.35, 0.95]; j[aA] = [-0.25, 0.1, -0.3]; j[aB] = [0.25, 0.1, -0.1]; }
      if (sub === 2) { j[A] = [0.0, 0.05]; j[B] = [-0.35, 0.9]; j[aA] = [0, 0.1, -0.2]; j[aB] = [0, 0.1, -0.2]; }
      if (sub === 3) { j.y = 0.05; j[A] = [0.25, 0.1]; j[B] = [-0.6, 0.35]; j[aA] = [0.25, 0.1, -0.1]; j[aB] = [-0.3, 0.1, -0.3]; }
      j.side = a ? 0.06 : -0.06; j.twist = a ? 0.1 : -0.1; j.hz = -j.side * 0.6; j.hx = -0.05;
    } else if (ht < 4.1) {
      // SUSPICIOUS: leaning in, hand at chin, eyes narrowed; head snaps between held looks.
      const n = i - first(GS, 2.6);
      j.lean = 0.22; j.hx = 0.05; j.eyes = n === 0 ? "open" : "narrow"; j.brow = -1;
      j.aR = [-0.9, 0.3, -1.7]; j.aL = [0.1, 0.5, -1.4];
      j.lL = [-0.2, 0.2]; j.lR = [0.15, 0.1];
      j.hy = p.look > 0.25 ? 0.6 : p.look < -0.25 ? -0.6 : 0;
      j.look = Math.sign(j.hy);
      j.hz = j.hy * 0.15;
      if (n === 0) { j.y = 0.03; j.eyes = "open"; j.brow = 1; j.lean = -0.05; }
    } else if (ht < 5.0) {
      // THE TAKE: squash with eyes shut, smear-turn, then a huge held shock pose, then a point.
      const n = i - first(GS, 4.1);
      if (ht < 4.24) {
        j.y = -0.08; j.sy = 0.86; j.sx = 1.1; j.lean = 0.25; j.hx = 0.3; j.eyes = "shut"; j.brow = -1;
        j.aL = [0.2, 0.05, -0.2]; j.aR = [0.2, 0.05, -0.2]; j.lL = [-0.3, 0.6]; j.lR = [0.1, 0.5];
      } else if (ht < 4.3) {
        j.sx = 1.75; j.sy = 0.88; j.twist = 0.7; j.hz = 0.3; j.lean = -0.1; j.eyes = "shock"; j.mouth = "open"; j.smear = true;
        j.aL = [0.6, 0.9, -0.1]; j.aR = [0.6, 0.9, -0.1]; j.hy = 0.4;
        const rel = guardPose(at(GS, i - 1)).facing - p.facing;
        arcs.rotation.y = -Math.PI / 2 - 0.1 + (rel - 1.0) * 0.5;
      } else if (ht < 4.75) {
        const k = i - first(GS, 4.3);
        j.y = k === 0 ? 0.3 : 0.24; j.sy = k === 0 ? 1.12 : 1.06; j.lean = -0.38; j.hx = -0.25; j.eyes = "shock"; j.mouth = "open"; j.brow = 1;
        j.aL = [-0.5, 2.4, -0.6]; j.aR = [-0.5, 2.4, -0.6]; j.lL = [-0.9, 1.2]; j.lR = [0.2, 0.1];
        j.hat = 0.5; j.hatTilt = 0.45; j.sweat = 0; j.lines = true; j.hy = 1.1; j.hz = -0.2;
        focus.forEach((f, q) => {
          f.visible = q === k % 2;
          f.position.set(p.x, 1.9, p.z);
          f.scale.setScalar(k === 0 ? 8.5 : 9.5);
        });
      } else {
        // Points after the thief, hat dropping back on.
        const k = i - first(GS, 4.75);
        j.lean = 0.12; j.eyes = "open"; j.mouth = "shout"; j.brow = -1; j.hy = -0.2;
        j.aR = [-1.55, 0.15, -0.05]; j.aL = [0.35, 0.35, -0.6]; j.lL = [-0.35, 0.3]; j.lR = [0.35, 0.2];
        j.hat = Math.max(0, 0.25 - k * 0.12); j.hatTilt = Math.max(0, 0.3 - k * 0.15); j.sweat = 0.4 + k * 0.4;
      }
      j.look = 0;
      void n;
    } else if (ht < 6.4) {
      // CHASE: 4-drawing sprint, one arm grabbing ahead, shouting; speed lines and dust.
      const n = (i - first(GS, 5.0)) % 4;
      j.lean = 0.45; j.hx = -0.35; j.mouth = "shout"; j.brow = -1; j.eyes = "narrow";
      j.aR = [-1.7, 0.15, -0.1];
      if (n === 0) { j.lL = [-1.0, 0.3]; j.lR = [0.7, 0.5]; j.aL = [0.8, 0.2, -1.0]; j.y = 0.04; }
      if (n === 1) { j.lL = [-0.4, 0.4]; j.lR = [0.5, 1.4]; j.aL = [0.4, 0.2, -1.2]; j.y = -0.08; j.sy = 0.94; }
      if (n === 2) { j.lR = [-1.0, 0.3]; j.lL = [0.7, 0.5]; j.aL = [-0.6, 0.2, -1.4]; j.y = 0.04; }
      if (n === 3) { j.lR = [-0.4, 0.4]; j.lL = [0.5, 1.4]; j.aL = [-0.2, 0.2, -1.2]; j.y = 0.1; j.sy = 1.04; }
      const dir = here.clone().sub(was).setY(0);
      if (dir.lengthSq() < 1e-6) dir.set(-1, 0, 0); else dir.normalize();
      fx.speed(here, dir, i + 50, 1.9);
      fx.puff(here, dir, i + 50, n === 1 || n === 3 ? 3 : 1, 1.2);
      j.sweat = 0.2;
    } else {
      // WINDED: hands on knees, panting (two drawings alternating).
      const n = i - first(GS, 6.4);
      j.lean = 0.75; j.hx = -0.7; j.y = -0.1; j.lL = [-0.5, 0.7]; j.lR = [-0.2, 0.5];
      j.aL = [-0.9, 0.25, -0.3]; j.aR = [-0.9, 0.25, -0.3]; j.eyes = "shut"; j.mouth = n % 2 ? "open" : "line"; j.sweat = 0.2;
      j.sy = n % 2 ? 0.97 : 1.0;
    }
    apply(j);
  }
  return { group: root, pose };
}

// ---------------------------------------------------------------- stand and set
function stand(): StandRig {
  const g = new THREE.Group();
  M(g, rbox(3.1, 2.6, 1.3, 0.05), cel(C.cream, 0.3), 0, 1.3, -0.3);
  M(g, rbox(3.2, 1.0, 0.9, 0.05), cel(C.red, 0.3), 0, 0.5, 0.65);
  for (let i = 0; i < 4; i++) M(g, new THREE.BoxGeometry(0.06, 0.8, 0.02), cel(0xffd34a, 0.1), -1.2 + i * 0.8, 0.5, 1.105).userData.noLine = true;
  M(g, rbox(3.36, 0.1, 1.04, 0.03), cel(C.wood, 0.3), 0, 1.03, 0.65);
  for (let i = 0; i < 8; i++) {
    const a = M(g, rbox(0.41, 0.05, 1.0, 0.02), cel(i % 2 ? C.cream : C.red, 0.3), -1.44 + i * 0.41, 2.55, 0.5);
    a.rotation.x = 0.25;
  }
  for (const s of [-1, 1]) M(g, new THREE.CylinderGeometry(0.05, 0.05, 1.4, 8), cel(C.wood, 0.2), s * 1.5, 1.75, 1.15);
  const sign = M(g, new THREE.PlaneGeometry(2.1, 0.6), new THREE.MeshBasicMaterial({ transparent: true, map: canvasTex(512, 160, (c) => {
    c.save(); c.transform(1, 0, -0.18, 1, 20, 0);
    c.fillStyle = "#1b1640"; c.beginPath(); c.roundRect(14, 14, 480, 132, 10); c.fill();
    c.fillStyle = "#ffd23a"; c.beginPath(); c.roundRect(24, 22, 460, 116, 8); c.fill();
    c.font = "italic 900 96px Impact, 'Arial Black', sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
    c.lineJoin = "round"; c.lineWidth = 16; c.strokeStyle = "#1b1640"; c.strokeText("SNACKS", 254, 84);
    c.fillStyle = "#ff3b5c"; c.fillText("SNACKS", 254, 84);
    c.fillStyle = "#ffffff"; c.fillText("SNACKS", 250, 80);
    c.globalCompositeOperation = "source-atop"; c.fillStyle = "#ff3b5c"; c.fillRect(0, 84, 512, 60);
    c.restore();
  }) }), 0, 0.55, 1.12);
  sign.userData.noLine = true;
  const dog = new THREE.Group();
  M(dog, cap(0.07, 0.2), cel(C.mustard), 0, 0, 0).rotation.z = Math.PI / 2;
  const ketchup = M(dog, new THREE.TorusGeometry(0.05, 0.015, 6, 10, Math.PI * 1.5), flat(0xe0283a), 0, 0.06, 0);
  ketchup.rotation.x = Math.PI / 2; ketchup.userData.noLine = true;
  M(dog, new THREE.CylinderGeometry(0.016, 0.016, 0.2, 6), cel(0xf7e6c0, 0.1), 0.21, 0, 0).rotation.z = Math.PI / 2;
  dog.position.set(-0.6, 1.15, 0.7);
  dog.userData.home = dog.position.clone();
  g.add(dog);
  ink(g, 0.026);
  return { group: g, cornDog: dog, counterTop: TOP, pose: () => {} };
}

function animeSky() {
  // Painted onto a backdrop drum around the set: deep anime blue, cel cumulus, teal hills.
  const tex = canvasTex(1024, 256, (c) => {
    const gr = c.createLinearGradient(0, 0, 0, 256);
    gr.addColorStop(0, "#0f44c0"); gr.addColorStop(0.4, "#2f86f0"); gr.addColorStop(0.72, "#8fd0ff"); gr.addColorStop(0.85, "#e6f7ff");
    c.fillStyle = gr; c.fillRect(0, 0, 1024, 256);
    const cloud = (x: number, y: number, s: number, seed: number) => {
      const blobs: [number, number, number][] = [];
      for (let i = 0; i < 8; i++) blobs.push([x + (hash(seed + i) - 0.5) * 150 * s, y - hash(seed + i * 2) * 30 * s - Math.sin((i / 7) * Math.PI) * 40 * s, (18 + hash(seed + i * 3) * 24) * s]);
      blobs.push([x, y + 6 * s, 50 * s], [x - 60 * s, y + 10 * s, 32 * s], [x + 60 * s, y + 10 * s, 34 * s]);
      c.fillStyle = "#aeb0ea";
      for (const [bx, by, r] of blobs) { c.beginPath(); c.arc(bx, by, r, 0, Math.PI * 2); c.fill(); }
      c.fillStyle = "#ffffff";
      for (const [bx, by, r] of blobs) { c.beginPath(); c.arc(bx - r * 0.15, by - r * 0.22, r * 0.85, 0, Math.PI * 2); c.fill(); }
    };
    for (let k = 0; k < 5; k++) cloud(100 + k * 205 + hash(k) * 60, 120 + hash(k + 5) * 25, 0.8 + hash(k + 9) * 0.6, k * 7 + 3);
    c.strokeStyle = "rgba(255,255,255,0.75)"; c.lineWidth = 2;
    for (let i = 0; i < 8; i++) { const y = 18 + i * 8, x = hash(i) * 900; c.beginPath(); c.moveTo(x, y); c.lineTo(x + 120 + hash(i + 3) * 200, y - 4); c.stroke(); }
    c.fillStyle = "#4f9f98";
    c.beginPath(); c.moveTo(0, 256);
    for (let x = 0; x <= 1024; x += 16) c.lineTo(x, 212 - Math.sin(x * 0.0123) * 14 - Math.sin(x * 0.037 + 1) * 6);
    c.lineTo(1024, 256); c.fill();
    c.fillStyle = "#3b8a6c";
    c.beginPath(); c.moveTo(0, 256);
    for (let x = 0; x <= 1024; x += 16) c.lineTo(x, 236 - Math.sin(x * 0.02 + 2) * 8);
    c.lineTo(1024, 256); c.fill();
  });
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.x = 3;
  return tex;
}

function tree(scene: THREE.Scene, x: number, z: number, s: number) {
  const t = pivot(scene, x, 0, z);
  M(t, new THREE.CylinderGeometry(0.12 * s, 0.18 * s, 1.4 * s, 8), cel(0x8b5a3c, 0.1), 0, 0.7 * s, 0);
  for (const [dx, dy, r] of [[0, 1.9, 0.95], [0.6, 1.5, 0.6], [-0.55, 1.6, 0.65], [0.15, 2.5, 0.6]]) M(t, S(r * s, 14, 10), cel(0x46b04e, 0.25, 0.2), dx * s, dy * s, 0);
  ink(t, 0.04);
}

export const twos: SampleStyle = {
  id: "twos", name: "Anime on twos", fov: 31,
  setup(scene, renderer) {
    renderer.toneMapping = THREE.NoToneMapping;
    scene.background = new THREE.Color(0x0f44c0);
    const drum = M(scene, new THREE.CylinderGeometry(12, 12, 4.5, 64, 1, true), new THREE.MeshBasicMaterial({ map: animeSky(), side: THREE.BackSide, fog: false }), 0, 2.2, 0);
    drum.userData.noLine = true;
    const ground = M(scene, new THREE.CircleGeometry(12.2, 64), cel(C.grass, 0, -2), 0, 0, 0);
    ground.rotation.x = -Math.PI / 2;
    const path = M(scene, new THREE.CircleGeometry(5.6, 40), cel(C.path, 0, -2), 0, 0.005, 0.6);
    path.rotation.x = -Math.PI / 2;
    // Painted grass tufts: hard-edged dark blades.
    for (let i = 0; i < 26; i++) {
      const a = hash(i) * Math.PI * 2, r = 6.2 + hash(i + 40) * 4.5;
      const tuft = M(scene, new THREE.ConeGeometry(0.08, 0.3, 4), cel(C.grassD, 0, -2), Math.cos(a) * r, 0.15, Math.sin(a) * r - 1);
      tuft.rotation.z = (hash(i + 3) - 0.5) * 0.6;
    }
    tree(scene, -5.6, -3.4, 1.1);
    tree(scene, 5.2, -3.8, 1.3);
    tree(scene, 6.6, 1.2, 0.9);
    tree(scene, -7.2, 0.8, 1.0);
    // Lamp post and a bench for set dressing.
    const lamp = pivot(scene, 3.3, 0, -0.6);
    M(lamp, new THREE.CylinderGeometry(0.05, 0.07, 2.6, 8), cel(0x2a2f4a, 0.3), 0, 1.3, 0);
    M(lamp, S(0.16), cel(0xfff3b0, 0, -2), 0, 2.7, 0);
    ink(lamp, 0.03);
    const bench = pivot(scene, -3.4, 0, -1.6);
    bench.rotation.y = 0.4;
    M(bench, rbox(1.3, 0.08, 0.4, 0.02), cel(C.wood, 0.2), 0, 0.45, 0);
    M(bench, rbox(1.3, 0.3, 0.06, 0.02), cel(C.wood, 0.2), 0, 0.7, -0.18);
    for (const s of [-1, 1]) M(bench, rbox(0.06, 0.45, 0.36, 0.01), cel(0x2a2f4a, 0.2), s * 0.55, 0.22, 0);
    ink(bench, 0.025);
  },
  raccoon, guard, stand,
  frame(_t, scene) {
    // Keep the stage's "?"/"!" marks on the guard's held drawing (not sliding smoothly),
    // and give "!" an anime pop: oversized on its first drawing.
    const p = guardPose(guardNow.ht);
    scene.children.forEach((o) => {
      const s = o as THREE.Sprite;
      if (!s.isSprite || s.renderOrder !== 10 || !s.visible) return;
      s.position.x = guardNow.x; s.position.z = guardNow.z;
      const age = p.alertAge;
      const k = Math.max(0, Math.round(age * FPS));
      s.scale.setScalar(k < 2 ? 0.8 : k < 4 ? 0.62 : 0.55);
      s.position.y = 2.6;
    });
  },
  mark(g, ch) {
    g.clearRect(0, 0, 128, 128);
    g.save(); g.translate(64, 64);
    // Jagged burst behind, like an anime reaction panel.
    g.fillStyle = ch === "!" ? "#ff3b5c" : "#ffd23a";
    g.strokeStyle = "#1b1640"; g.lineWidth = 6; g.lineJoin = "round";
    g.beginPath();
    for (let i = 0; i < 20; i++) { const a = (i / 20) * Math.PI * 2, r = i % 2 ? 40 : 58; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
    g.closePath(); g.fill(); g.stroke();
    g.rotate(ch === "!" ? 0.12 : -0.12);
    g.font = "italic 900 84px Impact, 'Arial Black', sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
    g.lineWidth = 10; g.strokeStyle = "#1b1640"; g.strokeText(ch, 0, 4);
    g.fillStyle = "#ffffff"; g.fillText(ch, 0, 4);
    g.restore();
  },
};
