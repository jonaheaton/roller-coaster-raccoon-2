// THICK-LINE WEB CARTOON (Castle Crashers / early-2000s Flash cartoon spirit): unlit flat
// fills, thick uniform black outlines that stay the same width on screen, big round heads
// on little bodies, dot eyes, a flat sky with outlined clouds and hills.
// Motion is puppet pose-to-pose: characters snap into key poses (eased in over a few
// frames) and HOLD them; every footstep and landing gives a little scale pulse; when the
// guard spots the raccoon the whole scene freezes for a beat with a camera shake (hit
// pause); impact stars, a burst and speed lines pop in as flat outlined shapes.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { Pose, SampleStyle, StandRig } from "./types";
import { mk, pivot, canvasTex } from "./kit";
import { hash } from "./anim";
import { guardPose, raccoonPose, LOOP } from "./stage";
import { hullGeo } from "./cel";

const TOP = 1.08;
const SNAP = 0.06; // seconds to snap into a key pose
const LINE_PX = 3.2; // outline width in CSS pixels

// ---------- materials ----------

const flatCache = new Map<number, THREE.MeshBasicMaterial>();
const flat = (c: number) => {
  if (!flatCache.has(c)) flatCache.set(c, new THREE.MeshBasicMaterial({ color: c }));
  return flatCache.get(c)!;
};

/** Screen-constant black outline: the shell is pushed out a fixed number of pixels. */
const lineU = { res: { value: new THREE.Vector2(1280, 720) }, px: { value: LINE_PX * 2 } };
const INK = new THREE.ShaderMaterial({
  side: THREE.BackSide,
  uniforms: lineU,
  vertexShader: `uniform vec2 res; uniform float px;
    void main(){
      vec4 clip = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      vec3 vn = normalize(normalMatrix * normal);
      vec2 d = (projectionMatrix * vec4(vn, 0.0)).xy * res;
      float l = length(d);
      if (l > 1e-5) clip.xy += (d / l) * px * 2.0 / res * clip.w;
      gl_Position = clip;
    }`,
  fragmentShader: "void main(){ gl_FragColor = vec4(0.04, 0.03, 0.05, 1.0); }",
});
function outline(root: THREE.Object3D) {
  const list: THREE.Mesh[] = [];
  root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && !m.userData.noLine) list.push(m); });
  for (const m of list) { const s = new THREE.Mesh(hullGeo(m.geometry), INK); s.userData.noLine = true; m.add(s); }
}
const noLine = <T extends THREE.Object3D>(o: T) => { o.userData.noLine = true; return o; };

const S = (r: number, w = 24, h = 16) => new THREE.SphereGeometry(r, w, h);
const cap = (r: number, l: number) => new THREE.CapsuleGeometry(r, l, 4, 12);
const box = (w: number, h: number, d: number, r = 0.05) => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001));

const C = {
  grey: 0xa3a9b8, dark: 0x3a3c4c, white: 0xffffff, black: 0x111111,
  navy: 0x2e4fb5, navyDark: 0x203a85, skin: 0xffcf9e, nose: 0xf5a77a, hair: 0x6b3a1e, gold: 0xffd21f,
  sky: 0x8fdcff, grass: 0x7ad04a, grass2: 0x5bb83a, path: 0xf6dc9c, red: 0xff4b3e, cream: 0xfff1d2, wood: 0xc98445,
};

// ---------- pose-to-pose engine ----------

type P = Record<string, number>;
/** Ease very fast into the new key pose, then hold it. */
function snapPose(prev: P, cur: P, dt: number): P {
  const u = Math.min(1, Math.max(0, dt / SNAP));
  const w = 1 - (1 - u) ** 3;
  const out: P = {};
  for (const k in cur) out[k] = (prev[k] ?? cur[k]) + (cur[k] - (prev[k] ?? cur[k])) * w;
  return out;
}
type Key = { pose: P; prev: P; dt: number; pulse: number };
/** Cyclic key poses (walks and runs): n keys per cycle at frequency f. */
function cyc(p: Pose, f: number, ks: P[], pulses: number[]): Key {
  const n = ks.length;
  const ph = p.cycle * n, k = Math.floor(ph) % n;
  return { pose: ks[k], prev: ks[(k + n - 1) % n], dt: (ph - Math.floor(ph)) / (f * n), pulse: pulses[k] };
}
/** Timed key poses: [[start, pose, pulse]] - picks the last one whose start has passed. */
function timed(t: number, ks: [number, P, number?][], before: P): Key {
  let i = -1;
  for (let j = 0; j < ks.length; j++) if (t >= ks[j][0]) i = j;
  if (i < 0) return { pose: before, prev: before, dt: 1, pulse: 0 };
  return { pose: ks[i][1], prev: i > 0 ? ks[i - 1][1] : before, dt: t - ks[i][0], pulse: ks[i][2] ?? 0 };
}
function resolve(k: Key, base: P): P {
  const full = (q: P) => ({ ...base, ...q });
  const o = snapPose(full(k.prev), full(k.pose), k.dt);
  const e = k.pulse * Math.exp(-k.dt * 26); // scale pulse on footsteps and landings
  o.sx *= 1 + 0.16 * e; o.sy *= 1 - 0.16 * e;
  return o;
}

// ---------- raccoon ----------

const R0: P = { by: 0, brx: 0, sx: 1, sy: 1, hrx: 0, hry: 0, hz: 0, l0: 0, l1: 0, l2: 0, l3: 0, trx: 0.6, tr: 0, ear: 0, eye: 1, eyeY: 1, pup: 1, pupX: 0 };
const RK: Record<string, P> = {
  sneakA: { by: -0.03, brx: 0.18, l0: 0.7, l3: 0.7, l1: -0.6, l2: -0.6, hrx: 0.1, tr: 0.35, pupX: 0.035, eyeY: 0.6, trx: 0.45 },
  sneakB: { by: 0.04, brx: 0.1, l0: -0.6, l3: -0.6, l1: 0.7, l2: 0.7, hrx: -0.05, tr: -0.35, pupX: -0.035, eyeY: 0.6, trx: 0.55 },
  peekR: { by: -0.08, sy: 0.9, sx: 1.06, brx: 0.12, hry: 0.55, pupX: 0.04, eyeY: 0.7, l0: -0.3, l1: -0.3 },
  peekL: { by: -0.08, sy: 0.9, sx: 1.06, brx: 0.12, hry: -0.45, pupX: -0.04, eyeY: 0.7, l0: -0.3, l1: -0.3 },
  windup: { by: -0.12, sy: 0.72, sx: 1.18, brx: -0.35, hrx: -0.2, trx: 1.1, l0: -0.6, l1: -0.6, l2: 0.5, l3: 0.5, ear: -0.4, eyeY: 0.55 },
  launch: { by: 0.05, sy: 1.3, sx: 0.85, brx: -0.5, l0: 0.9, l1: 0.9, l2: 1.2, l3: 1.2, trx: 0.1, ear: 0.6 },
  air: { sy: 1.05, brx: 0.1, l0: -0.9, l1: -0.9, l2: 0.6, l3: 0.6, trx: 0.9, ear: 0.3 },
  land: { by: -0.06, sy: 0.75, sx: 1.2, brx: 0.3, l0: -0.4, l1: -0.4, l2: 0.4, l3: 0.4, trx: 1.0 },
  stand: { brx: 0, trx: 0.8, eye: 1.1 },
  reach: { brx: 0.45, hrx: 0.5, hz: 0.14, l0: -0.6, l1: -0.6, trx: 1.0, eye: 1.25, pup: 1.2 },
  gotIt: { by: 0.03, sy: 1.08, brx: -0.15, hrx: -0.35, trx: 1.3, tr: 0.4, eyeY: 0.25 },
  startle: { by: 0.28, sy: 1.25, sx: 0.84, brx: -0.2, hry: -1.0, l0: -0.8, l1: -0.8, l2: 0.8, l3: 0.8, trx: 1.55, ear: 0.7, eye: 1.6, pup: 0.45 },
  launch2: { by: 0.04, sy: 1.28, sx: 0.86, brx: -0.4, l0: 0.9, l1: 0.9, l2: 1.2, l3: 1.2, trx: 0.2, eye: 1.5, pup: 0.5, ear: 0.6 },
  air2: { sy: 1.05, brx: 0.15, l0: -0.9, l1: -0.9, l2: 0.6, l3: 0.6, trx: 0.9, eye: 1.4, pup: 0.5 },
  gallopOut: { by: 0.12, sy: 0.95, sx: 1.08, brx: 0.15, l0: -1.1, l1: -1.1, l2: 1.1, l3: 1.1, trx: 0.15, tr: 0.15, ear: 0.9, eyeY: 0.6 },
  gallopIn: { by: 0, sy: 1.05, brx: 0.3, l0: 0.6, l1: 0.6, l2: -0.6, l3: -0.6, trx: 0.35, tr: -0.15, ear: 0.9, eyeY: 0.6 },
};

function racKey(lt: number, p: Pose): Key {
  if (p.gait === "sneak") return cyc(p, 1.6, [RK.sneakA, RK.sneakB], [1, 1]);
  if (p.gait === "run") {
    const k = cyc(p, 3.2, [RK.gallopOut, RK.gallopIn], [0, 1]);
    if (lt < 5.08) return { pose: RK.gallopIn, prev: RK.land, dt: lt - 5.0, pulse: 1 };
    return k;
  }
  if (p.gait === "hop") {
    const t0 = lt < 4 ? 3.0 : 4.3, d = lt < 4 ? 0.6 : 0.7, two = lt > 4;
    return timed(lt, [[t0, two ? RK.launch2 : RK.launch, 0], [t0 + d * 0.22, two ? RK.air2 : RK.air, 0], [t0 + d * 0.86, RK.land, 1]], RK.windup);
  }
  if (lt >= 2.2 && lt < 3.0) return timed(lt, [[2.2, RK.peekR, 1], [2.72, RK.peekL], [2.86, RK.windup, 1]], RK.sneakB);
  if (lt >= 3.6 && lt < 4.3) return timed(lt, [[3.6, RK.land, 1], [3.7, RK.stand], [3.76, RK.reach], [3.86, RK.gotIt, 1], [4.1, RK.startle, 1]], RK.air);
  return { pose: RK.stand, prev: RK.stand, dt: 1, pulse: 0 };
}

function raccoon() {
  const root = new THREE.Group();
  const body = pivot(root);
  const shadow = noLine(mk(root, new THREE.CircleGeometry(0.4, 24), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22, depthWrite: false }), 0, 0.02, 0, false));
  shadow.rotation.x = -Math.PI / 2; shadow.scale.set(0.8, 1.2, 1);
  mk(body, S(0.22), flat(C.grey), 0, 0.3, -0.05, false).scale.set(1, 0.85, 1.25);
  const head = pivot(body, 0, 0.56, 0.2);
  mk(head, S(0.4), flat(C.grey), 0, 0, 0, false).scale.set(1.08, 0.95, 0.95);
  mk(head, S(0.24), flat(C.dark), 0, 0.04, 0.22, false).scale.set(1.55, 0.62, 0.62); // bandit mask
  mk(head, S(0.17), flat(C.white), 0, -0.14, 0.27, false).scale.set(1.15, 0.8, 1); // muzzle
  mk(head, S(0.05), flat(C.white), -0.17, 0.2, 0.27, false); // brow dots
  mk(head, S(0.05), flat(C.white), 0.17, 0.2, 0.27, false);
  noLine(mk(head, S(0.06), flat(C.black), 0, -0.08, 0.44, false)); // nose
  const eyes: THREE.Object3D[] = [], pups: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const e = pivot(head, s * 0.15, 0.05, 0.345);
    noLine(mk(e, S(0.075), flat(C.white), 0, 0, 0, false)).scale.set(0.85, 1.15, 0.4);
    const pp = pivot(e, 0, 0, 0.03);
    noLine(mk(pp, S(0.04), flat(C.black), 0, 0, 0, false)).scale.set(0.85, 1.15, 0.5);
    eyes.push(e); pups.push(pp);
  }
  const ears: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const e = pivot(head, s * 0.27, 0.28, -0.04);
    mk(e, S(0.12), flat(C.grey), 0, 0.04, 0, false).scale.set(1, 1.15, 0.5);
    mk(e, S(0.06), flat(C.dark), 0, 0.03, 0.04, false).scale.set(1, 1.2, 0.4);
    ears.push(e);
  }
  const mouth = pivot(head, 0, -0.2, 0.4);
  const legs: THREE.Object3D[] = [];
  for (const [x, z] of [[-0.11, 0.13], [0.11, 0.13], [-0.11, -0.2], [0.11, -0.2]]) {
    const l = pivot(body, x, 0.2, z);
    mk(l, cap(0.06, 0.1), flat(C.dark), 0, -0.1, 0, false);
    legs.push(l);
  }
  const tail = pivot(body, 0, 0.32, -0.3);
  for (let i = 0; i < 4; i++) mk(tail, cap(0.11 - i * 0.008, 0.07), flat(i % 2 ? C.dark : C.grey), 0, 0, -0.08 - i * 0.15, false).rotation.x = Math.PI / 2;
  outline(root);
  return {
    group: root, mouth,
    pose(p: Pose, t: number) {
      const lt = ((t % LOOP) + LOOP) % LOOP;
      root.position.set(p.x, p.y, p.z);
      root.rotation.y = p.facing;
      const o = resolve(racKey(lt, p), R0);
      body.position.y = o.by;
      body.rotation.x = o.brx;
      body.scale.set(o.sx, o.sy, o.sx);
      head.rotation.set(o.hrx, o.hry, 0);
      head.position.z = 0.2 + o.hz;
      legs.forEach((l, i) => (l.rotation.x = o["l" + i]));
      tail.rotation.set(o.trx, o.tr, 0);
      ears.forEach((e) => (e.rotation.x = -o.ear * 0.5));
      eyes.forEach((e) => e.scale.set(o.eye, o.eye * o.eyeY, 1));
      pups.forEach((pp) => { pp.scale.setScalar(o.pup); pp.position.x = o.pupX; });
      // Flat shadow stays on whatever surface the raccoon is standing over.
      const onCounter = p.y > TOP - 0.05;
      shadow.position.y = (onCounter ? 0 : -p.y) + 0.05;
      shadow.visible = p.x > -8;
    },
  };
}

// ---------- guard ----------

const G0: P = { by: 0, brx: 0, brz: 0, sx: 1, sy: 1, hrx: 0, hry: 0, hrz: 0, lL: 0, lR: 0, aLx: 0, aLz: 0.15, aRx: 0, aRz: -0.15, eyeL: 1, eyeR: 1, mouth: 0, hat: 0 };
const GK: Record<string, P> = {
  contactL: { lL: -0.55, lR: 0.55, aLx: 0.55, aRx: -0.55, hrx: 0.06, brz: 0.06 },
  passL: { by: 0.07, hrx: -0.04, brz: 0.02 },
  contactR: { lL: 0.55, lR: -0.55, aLx: -0.55, aRx: 0.55, hrx: 0.06, brz: -0.06 },
  passR: { by: 0.07, hrx: -0.04, brz: -0.02 },
  halt: { sy: 0.92, sx: 1.05 },
  suspR: { brx: 0.15, hry: 0.7, hrz: 0.18, aLx: -0.1, aLz: 0.9, aRx: -2.2, aRz: -0.75, eyeL: 0.3, eyeR: 1.25 },
  suspL: { brx: 0.15, hry: -0.7, hrz: -0.18, aLx: -2.2, aLz: 0.75, aRx: -0.1, aRz: -0.9, eyeL: 1.25, eyeR: 0.3 },
  shock: { by: 0.38, sy: 1.22, sx: 0.86, hrx: -0.2, lL: 0.45, lR: -0.45, aLx: -0.3, aLz: 1.9, aRx: -0.3, aRz: -1.9, eyeL: 1.9, eyeR: 1.9, mouth: 1, hat: 0.4 },
  windup: { by: -0.05, sy: 0.86, sx: 1.08, brx: -0.35, hrx: 0.1, lL: -0.3, lR: 0.3, aLx: 1.1, aLz: 0.3, aRx: 1.1, aRz: -0.3, eyeL: 1.2, eyeR: 1.2, mouth: 0.5 },
  diveA: { brx: 0.5, hrx: -0.45, lL: 1.0, lR: -0.8, aLx: -1.8, aLz: 0.2, aRx: -1.4, aRz: -0.2, eyeL: 1.3, eyeR: 1.3, mouth: 1, hat: 0.08 },
  diveB: { brx: 0.5, by: 0.08, hrx: -0.45, lL: -0.8, lR: 1.0, aLx: -1.4, aLz: 0.2, aRx: -1.8, aRz: -0.2, eyeL: 1.3, eyeR: 1.3, mouth: 1, hat: 0.08 },
  huff: { brx: 0.3, hrx: 0.35, sy: 0.94, aLz: 0.05, aRz: -0.05, eyeL: 0.4, eyeR: 0.4 },
};

function guardKey(lt: number, p: Pose): Key {
  if (p.gait === "walk") return cyc(p, 0.9, [GK.contactL, GK.passL, GK.contactR, GK.passR], [1, 0, 1, 0]);
  if (p.gait === "look" && p.alert === 1) return timed(lt, [[2.6, GK.halt, 1], [2.75, GK.suspR], [3.58, GK.suspL]], GK.passR);
  if (p.gait === "look" && p.alert === 2) return timed(p.alertAge, [[0, GK.shock, 1], [0.45, GK.windup, 1]], GK.suspL);
  if (p.gait === "lunge") {
    if (lt < 5.06) return { pose: GK.diveA, prev: GK.windup, dt: lt - 5.0, pulse: 1 };
    return cyc(p, 2, [GK.diveA, GK.diveB], [1, 1]);
  }
  if (lt >= 6.4) return { pose: GK.huff, prev: GK.diveB, dt: lt - 6.4, pulse: 1 };
  return { pose: GK.passR, prev: GK.passR, dt: 1, pulse: 0 };
}

function guard() {
  const root = new THREE.Group();
  const body = pivot(root);
  const shadow = noLine(mk(root, new THREE.CircleGeometry(0.45, 24), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22, depthWrite: false }), 0, 0.02, 0, false));
  shadow.rotation.x = -Math.PI / 2;
  const legs: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const l = pivot(body, s * 0.12, 0.36, 0);
    mk(l, cap(0.085, 0.18), flat(C.navyDark), 0, -0.15, 0, false);
    mk(l, S(0.11), flat(C.black), 0, -0.3, 0.05, false).scale.set(0.9, 0.6, 1.3);
    legs.push(l);
  }
  mk(body, box(0.5, 0.52, 0.36, 0.16), flat(C.navy), 0, 0.6, 0, false);
  mk(body, box(0.52, 0.07, 0.38, 0.03), flat(C.black), 0, 0.4, 0, false); // belt
  noLine(mk(body, new THREE.CircleGeometry(0.055, 5), flat(C.gold), -0.12, 0.7, 0.185, false)); // badge
  const arms: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const a = pivot(body, s * 0.28, 0.8, 0);
    mk(a, cap(0.065, 0.2), flat(C.navy), 0, -0.15, 0, false);
    mk(a, S(0.085), flat(C.skin), 0, -0.32, 0, false);
    arms.push(a);
  }
  const head = pivot(body, 0, 1.22, 0);
  mk(head, S(0.45), flat(C.skin), 0, 0, 0, false);
  mk(head, S(0.44), flat(C.hair), 0, 0.03, -0.08, false).scale.set(0.98, 0.98, 0.95);
  mk(head, S(0.1), flat(C.nose), 0, -0.05, 0.45, false).scale.set(1, 0.85, 0.9);
  const eyes: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const e = pivot(head, s * 0.15, 0.07, 0.41);
    noLine(mk(e, S(0.05), flat(C.black), 0, 0, 0, false)).scale.set(0.8, 1.35, 0.5);
    eyes.push(e);
  }
  const mouthM = noLine(mk(head, S(0.07), flat(0x2a0a10), 0, -0.22, 0.4, false));
  const hat = pivot(head, 0, 0.4, 0);
  mk(hat, new THREE.CylinderGeometry(0.4, 0.43, 0.2, 24), flat(C.navyDark), 0, 0.04, -0.02, false);
  mk(hat, new THREE.CylinderGeometry(0.4, 0.4, 0.04, 24, 1, false, -Math.PI / 2, Math.PI), flat(C.black), 0, -0.05, 0.15, false);
  noLine(mk(hat, new THREE.CircleGeometry(0.06, 5), flat(C.gold), 0, 0.06, 0.4, false)).rotation.x = -0.1;
  outline(root);
  return {
    group: root,
    pose(p: Pose, t: number) {
      const lt = ((t % LOOP) + LOOP) % LOOP;
      root.position.set(p.x, 0, p.z);
      // Facing snaps too: no smooth turn on the double-take.
      root.rotation.y = p.gait === "look" && p.alert === 2 ? (p.alertAge < 0.03 ? p.facing : -2.4) : p.facing;
      const o = resolve(guardKey(lt, p), G0);
      body.position.y = o.by;
      body.rotation.set(o.brx, 0, o.brz);
      body.scale.set(o.sx, o.sy, o.sx);
      head.rotation.set(o.hrx, o.hry, o.hrz);
      legs[0].rotation.x = o.lL; legs[1].rotation.x = o.lR;
      arms[0].rotation.set(o.aLx, 0, -o.aLz); arms[1].rotation.set(o.aRx, 0, -o.aRz);
      eyes[0].scale.set(Math.max(1, o.eyeL), o.eyeL, 1); eyes[1].scale.set(Math.max(1, o.eyeR), o.eyeR, 1);
      mouthM.scale.set(1.4 - o.mouth * 0.3, 0.25 + o.mouth * 1.2, 0.5);
      hat.position.y = 0.4 + o.hat;
      hat.rotation.z = o.hat * 0.6;
      shadow.scale.setScalar(1 - o.by * 0.8);
      shadow.position.y = 0.05;
    },
  };
}

// ---------- stand ----------

function stand(): StandRig {
  const g = new THREE.Group();
  mk(g, box(3.0, 2.2, 1.2, 0.06), flat(0xffd98a), 0, 1.1, -0.3, false);
  noLine(mk(g, box(2.4, 1.0, 0.08, 0.03), flat(0x5a3418), 0, 1.55, 0.3, false));
  mk(g, box(3.1, 1.0, 0.85, 0.06), flat(C.red), 0, 0.5, 0.65, false);
  mk(g, box(3.25, 0.12, 1.0, 0.04), flat(C.cream), 0, 1.02, 0.65, false);
  for (let i = 0; i < 6; i++) {
    const slat = mk(g, box(0.52, 0.08, 1.3, 0.03), flat(i % 2 ? C.white : C.red), -1.3 + i * 0.52, 2.15, 0.7, false);
    slat.rotation.x = 0.4;
  }
  for (const sd of [-1, 1]) mk(g, cap(0.05, 1.0), flat(C.wood), sd * 1.5, 1.6, 1.25, false);
  const board = mk(g, box(2.1, 0.6, 0.08, 0.04), flat(C.gold), 0, 2.72, 0.3, false);
  noLine(mk(board, new THREE.PlaneGeometry(1.95, 0.5), new THREE.MeshBasicMaterial({ transparent: true, map: canvasTex(512, 128, (c) => {
    c.font = "900 90px 'Arial Black', Impact, system-ui, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
    c.lineJoin = "round"; c.lineWidth = 20; c.strokeStyle = "#111"; c.strokeText("SNACKS", 256, 68);
    c.fillStyle = "#ff4b3e"; c.fillText("SNACKS", 256, 68);
  }) }), 0, 0, 0.05, false));
  const dog = new THREE.Group();
  mk(dog, cap(0.075, 0.2), flat(0xe8902c), 0, 0, 0, false).rotation.z = Math.PI / 2;
  mk(dog, new THREE.CylinderGeometry(0.02, 0.02, 0.2, 6), flat(C.cream), 0.22, 0, 0, false).rotation.z = Math.PI / 2;
  dog.position.set(-0.6, 1.17, 0.7);
  dog.userData.home = dog.position.clone();
  g.add(dog);
  mk(g, cap(0.08, 0.1), flat(0x55d0ff), 0.9, 1.2, 0.7, false);
  outline(g);
  return { group: g, cornDog: dog, counterTop: TOP, pose: () => {} };
}

// ---------- flat effects ----------

function fxTex(draw: (g: CanvasRenderingContext2D) => void) {
  return canvasTex(128, 128, (g) => { g.lineJoin = "round"; g.lineCap = "round"; draw(g); });
}
const starPath = (g: CanvasRenderingContext2D, n: number, r0: number, r1: number) => {
  g.beginPath();
  for (let i = 0; i < n * 2; i++) { const a = (i / (n * 2)) * Math.PI * 2 - Math.PI / 2, r = i % 2 ? r0 : r1; g.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r); }
  g.closePath();
};
type Fx = { star: THREE.Sprite[]; burst: THREE.Sprite; speed: THREE.Sprite[]; puff: THREE.Sprite[] };
let fx: Fx | null = null;
let rend: THREE.WebGLRenderer | null = null;
let rawT = 0;

function makeFx(scene: THREE.Scene): Fx {
  const sprite = (tex: THREE.Texture) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
    s.visible = false; s.renderOrder = 5; scene.add(s); return s;
  };
  const star = fxTex((g) => { starPath(g, 5, 22, 54); g.fillStyle = "#ffe23a"; g.fill(); g.lineWidth = 9; g.strokeStyle = "#111"; g.stroke(); });
  const burst = fxTex((g) => { starPath(g, 12, 38, 62); g.fillStyle = "#ffffff"; g.fill(); g.lineWidth = 6; g.strokeStyle = "#111"; g.stroke(); });
  const speed = fxTex((g) => {
    g.strokeStyle = "#111"; g.lineWidth = 7;
    for (const [y, x0, x1] of [[34, 20, 110], [58, 40, 124], [82, 10, 96], [104, 50, 118]]) { g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke(); }
  });
  const puff = fxTex((g) => {
    g.fillStyle = "#ffffff"; g.strokeStyle = "#111"; g.lineWidth = 8;
    g.beginPath(); g.arc(46, 72, 30, 0, Math.PI * 2); g.arc(82, 66, 34, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(46, 72, 30, 0.6, 5.3); g.stroke(); g.beginPath(); g.arc(82, 66, 34, -2.2, 2.6); g.stroke();
  });
  return {
    star: [0, 1, 2].map(() => sprite(star)), burst: sprite(burst),
    speed: [0, 1].map(() => sprite(speed)), puff: [0, 1].map(() => sprite(puff)),
  };
}

function updateFx(lt: number) {
  if (!fx) return;
  const all = [...fx.star, fx.burst, ...fx.speed, ...fx.puff];
  all.forEach((s) => (s.visible = false));
  const rp = raccoonPose(lt, TOP), gp = guardPose(lt);
  // Stars pop out where the raccoon lands on the counter, then blink off.
  if (lt >= 3.58 && lt < 3.82) {
    fx.star.forEach((s, i) => {
      const a = -0.9 + i * 0.9, d = lt < 3.62 ? 0.25 : 0.45;
      s.visible = true; s.scale.setScalar(lt < 3.62 ? 0.18 : 0.3);
      s.position.set(rp.x + Math.sin(a) * d, rp.y + 0.35 + Math.cos(a) * d * 0.7, rp.z + 0.2);
      s.material.rotation = i * 0.5;
    });
  }
  // The take: a white burst behind the guard's head with two stars.
  if (gp.alert === 2 && gp.alertAge < 0.5) {
    fx.burst.visible = true; fx.burst.scale.setScalar(gp.alertAge < 0.04 ? 0.9 : 1.5);
    fx.burst.position.set(gp.x + 0.25, 1.7, gp.z - 0.5);
    fx.star.slice(0, 2).forEach((s, i) => { s.visible = true; s.scale.setScalar(0.28); s.position.set(gp.x + (i ? 0.75 : -0.65), 1.95 - i * 0.3, gp.z); });
  }
  // Dust puffs on the landing back on the ground.
  if (lt >= 4.95 && lt < 5.2) {
    fx.puff.forEach((s, i) => { s.visible = true; s.scale.setScalar(lt < 5.02 ? 0.3 : 0.45); s.position.set(rp.x + (i ? 0.45 : -0.35), 0.18, rp.z + 0.1); });
  }
  // Speed lines trailing the runners.
  if (rp.gait === "run") { const s = fx.speed[0]; s.visible = true; s.scale.set(1.0, 0.55, 1); s.position.set(rp.x + 0.85, 0.4, rp.z); }
  if (gp.gait === "lunge") { const s = fx.speed[1]; s.visible = true; s.scale.set(1.2, 0.8, 1); s.position.set(gp.x + 1.0, 0.95, gp.z); }
}

// Hit pause: hold the frame at 4.25 s for 0.2 s, then catch up by 4.7 s.
const HOLD0 = 4.25, HOLD1 = 4.45, CATCH = 4.7;
function quantize(t: number) {
  rawT = t;
  const lt = ((t % LOOP) + LOOP) % LOOP, base = t - lt;
  if (lt >= HOLD0 && lt < HOLD1) return base + HOLD0;
  if (lt >= HOLD1 && lt < CATCH) return base + HOLD0 + (lt - HOLD1) * ((CATCH - HOLD0) / (CATCH - HOLD1));
  return t;
}

function cloud(scene: THREE.Scene, x: number, y: number, z: number, s: number) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2 * s, s), new THREE.MeshBasicMaterial({ transparent: true, map: canvasTex(256, 128, (g) => {
    const lobes = [[60, 80, 34], [105, 58, 44], [155, 62, 40], [195, 84, 30], [128, 90, 36]];
    g.fillStyle = "#111"; for (const [cx, cy, r] of lobes) { g.beginPath(); g.arc(cx, cy, r + 7, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = "#fff"; for (const [cx, cy, r] of lobes) { g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill(); }
  }) }));
  m.position.set(x, y, z);
  scene.add(m);
}

export const thick: SampleStyle = {
  id: "thick", name: "Thick-line web cartoon", fov: 32,
  setup(scene, renderer) {
    rend = renderer;
    renderer.toneMapping = THREE.NoToneMapping;
    scene.background = new THREE.Color(C.sky);
    const ground = noLine(mk(scene, new THREE.CircleGeometry(12, 64), flat(C.grass), 0, 0, 0, false));
    ground.rotation.x = -Math.PI / 2;
    const path = mk(scene, new THREE.CylinderGeometry(5.3, 5.3, 0.02, 48), flat(C.path), 0, 0.01, 0.6, false);
    path.scale.set(1.1, 1, 0.85);
    outline(path);
    // Rolling hills along the back edge, each a flat lump with a fat outline.
    const hills = new THREE.Group();
    for (let i = 0; i < 9; i++) {
      const a = -1.25 + i * 0.31, r = 10.5;
      const h = mk(hills, S(2.6 + hash(i) * 1.4, 28, 14), flat(i % 2 ? C.grass2 : 0x69c443), Math.sin(a) * r, -0.6, -Math.cos(a) * r, false);
      h.scale.set(1.3, 0.3 + hash(i + 3) * 0.18, 0.6);
    }
    outline(hills);
    scene.add(hills);
    cloud(scene, -5.5, 2.0, -13, 2.0);
    cloud(scene, 1.5, 2.4, -14, 2.6);
    cloud(scene, 7, 1.9, -12.5, 1.7);
    // Lollipop trees and round bushes.
    const deco = new THREE.Group();
    for (const [x, z, s] of [[-5.6, -3.3, 1.1], [5.3, -3.6, 1.25], [6.6, 1.5, 0.85], [-7, 0.8, 0.95]]) {
      const t = pivot(deco, x, 0, z); t.scale.setScalar(s);
      mk(t, cap(0.14, 1.1), flat(C.wood), 0, 0.6, 0, false);
      mk(t, S(0.95), flat(C.grass2), 0, 1.85, 0, false);
    }
    for (const [x, z, r] of [[-3.4, 2.4, 0.45], [4.3, -1.3, 0.4], [-4.6, -1.5, 0.5], [3.9, 3.1, 0.35]]) mk(deco, S(r), flat(C.grass2), x, r * 0.5, z, false).scale.set(1.3, 0.9, 1.1);
    outline(deco);
    scene.add(deco);
    fx = makeFx(scene);
  },
  raccoon, guard, stand,
  quantize,
  frame(t, _scene, camera) {
    if (rend) {
      rend.getDrawingBufferSize(lineU.res.value);
      lineU.px.value = LINE_PX * rend.getPixelRatio();
    }
    const lt = ((t % LOOP) + LOOP) % LOOP;
    updateFx(lt);
    // Camera shake during the hit pause (uses real time, so it moves while the scene is frozen).
    const rl = ((rawT % LOOP) + LOOP) % LOOP;
    if (rl >= HOLD0 - 0.12 && rl < HOLD1 + 0.05) {
      const f = Math.floor(rawT * 30);
      const amp = 0.14 * (1 - Math.max(0, rl - HOLD0) / (HOLD1 + 0.05 - HOLD0) * 0.7);
      camera.position.x += (hash(f) - 0.5) * 2 * amp;
      camera.position.y += (hash(f + 7) - 0.5) * 2 * amp;
    }
  },
  mark(g, ch) {
    g.clearRect(0, 0, 128, 128);
    g.lineJoin = "round";
    g.beginPath(); g.arc(64, 60, 50, 0, Math.PI * 2);
    g.moveTo(40, 100); g.lineTo(30, 124); g.lineTo(64, 106);
    g.fillStyle = ch === "!" ? "#ffe23a" : "#ffffff"; g.fill();
    g.lineWidth = 9; g.strokeStyle = "#111"; g.stroke();
    g.font = "900 78px 'Arial Black', Impact, system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillStyle = ch === "!" ? "#ff3b2e" : "#111";
    if (ch === "!") { g.lineWidth = 10; g.strokeText(ch, 64, 64); }
    g.fillText(ch, 64, 64);
  },
};
