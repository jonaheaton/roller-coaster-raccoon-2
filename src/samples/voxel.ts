// VOXEL BLOCKS (Crossy Road spirit): every model is built from small flat-coloured
// cubes merged per part, on a ground of chunky grass and path tiles, lit by one hard
// sun with crisp shadows. Motion is hop-based and rigid: characters travel in little
// discrete hops (a squash on every landing), parts are solid blocks that snap and
// rotate, turns snap to 45-degree steps, the guard's take is a squashy jump, and the
// grab pops a burst of cube confetti.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Pose, SampleStyle, StandRig } from "./types";
import { hash } from "./anim";
import { raccoonPose, guardPose } from "./stage";
import { pivot } from "./kit";

type Box = [number, number, number, number, number, number, number]; // x0, y0, z0, sx, sy, sz (voxel units), colour

const mat = new THREE.MeshLambertMaterial({ vertexColors: true });

/** Merge a list of voxel boxes into one mesh (one draw call per rigid part). */
function vox(parent: THREE.Object3D, v: number, boxes: Box[], shadow = true) {
  const col = new THREE.Color();
  const geos = boxes.map(([x, y, z, sx, sy, sz, c]) => {
    const g = new THREE.BoxGeometry(sx * v, sy * v, sz * v).translate((x + sx / 2) * v, (y + sy / 2) * v, (z + sz / 2) * v);
    col.setHex(c).convertSRGBToLinear();
    const n = g.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { arr[i * 3] = col.r; arr[i * 3 + 1] = col.g; arr[i * 3 + 2] = col.b; }
    g.setAttribute("color", new THREE.BufferAttribute(arr, 3));
    return g;
  });
  const m = new THREE.Mesh(mergeGeometries(geos), mat);
  m.castShadow = shadow; m.receiveShadow = true;
  parent.add(m);
  return m;
}

const C = {
  grey: 0x9aa0aa, greyD: 0x7d838e, light: 0xf2efe8, dark: 0x3a3a44, ink: 0x18181c, white: 0xffffff,
  navy: 0x2f5aa8, navyD: 0x223f78, skin: 0xf2b88a, hair: 0x6b4226, gold: 0xffcc33, black: 0x202024,
  red: 0xf2453d, cream: 0xfff3d9, yellow: 0xffd23f, mustard: 0xe39a2b, wood: 0xb8834f,
  grass: 0x8fdc4f, grass2: 0x7fcf45, path: 0xf2d79a, path2: 0xe8cb8b, trunk: 0x8a5a33, leaf: 0x5cbf3a, leaf2: 0x46a838,
};

const COUNTER_TOP = 1.02;
const snap = (a: number, step = Math.PI / 4) => Math.round(a / step) * step;
const ease = (u: number) => u * u * (3 - 2 * u);

type Hop = { x: number; z: number; y: number; air: number; land: number; n: number };
/** Turn a smooth path into discrete hops: still on the ground, moving only while airborne. */
function hopAlong(path: (t: number) => Pose, lt: number, T: number, H: number): Hop {
  const k = Math.floor(lt / T), ph = lt / T - k;
  const a = path(k * T), b = path((k + 1) * T);
  const AIR = 0.68;
  const u = Math.min(1, ph / AIR);
  const air = ph < AIR ? Math.sin(u * Math.PI) : 0;
  const land = ph >= AIR ? Math.sin(((ph - AIR) / (1 - AIR)) * Math.PI) : 0;
  return { x: a.x + (b.x - a.x) * ease(u), z: a.z + (b.z - a.z) * ease(u), y: air * H, air, land, n: k };
}

// ---------- Raccoon ----------
function raccoon() {
  const v = 0.08;
  const root = new THREE.Group();
  const body = pivot(root); // squash pivot at the feet
  vox(body, v, [
    [-3, 2, -4, 6, 4, 8, C.grey],
    [-2, 1.7, -2, 4, 0.4, 5, C.light], // belly
    [-1, 5.9, -4, 2, 0.3, 7, C.greyD], // back stripe
  ]);
  const head = pivot(body, 0, 4 * v, 3 * v);
  vox(head, v, [
    [-3.5, 0, 0, 7, 5, 5, C.grey],
    [-3.6, 2, 2.6, 7.2, 1.5, 2.6, C.dark], // mask band
    [-3.4, 3.5, 4.6, 6.8, 0.6, 0.5, C.light], // brow
    [-3.6, 0.2, 3.2, 7.2, 1.4, 1.9, C.light], // cheeks
    [-1.5, 0.2, 5, 3, 2, 2, C.light], // snout
    [-0.6, 1.6, 6.9, 1.2, 0.8, 0.4, C.ink], // nose
    [-3.5, 5, 1, 2, 1.6, 1.4, C.grey], [1.5, 5, 1, 2, 1.6, 1.4, C.grey], // ears
    [-3.1, 5.2, 2.3, 1.2, 1.0, 0.2, C.dark], [1.9, 5.2, 2.3, 1.2, 1.0, 0.2, C.dark],
  ]);
  const eyes: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const e = pivot(head, s * 1.6 * v, 2.75 * v, 5.25 * v);
    vox(e, v, [[-0.65, -0.55, -0.1, 1.3, 1.1, 0.25, C.white], [-0.3 + s * 0.15, -0.4, 0.1, 0.6, 0.8, 0.15, C.ink]], false);
    eyes.push(e);
  }
  const mouthPos = pivot(head, 0, 0.5 * v, 7.2 * v);
  const mouth = pivot(mouthPos);
  mouth.rotation.y = -Math.PI / 2; // the stage turns the corn dog +90 degrees; keep it crosswise in the jaws
  const legs: THREE.Object3D[] = [];
  for (const [x, z] of [[-2, 2.5], [2, 2.5], [-2, -2.5], [2, -2.5]]) {
    const l = pivot(body, x * v, 2.2 * v, z * v);
    vox(l, v, [[-1, -2.2, -1, 2, 2.4, 2, C.dark]]);
    legs.push(l);
  }
  const tail = pivot(body, 0, 4 * v, -4 * v);
  tail.rotation.x = -0.55;
  vox(tail, v, [
    [-1.5, -1.5, -2.5, 3, 3, 2.5, C.grey], [-1.4, -1.4, -4.5, 2.8, 2.8, 2, C.dark],
    [-1.3, -1.3, -6.5, 2.6, 2.6, 2, C.grey], [-1.2, -1.2, -8.3, 2.4, 2.4, 1.8, C.dark],
  ]);

  function pose(p: Pose, t: number) {
    const lt = t % 7;
    let x = p.x, y = p.y, z = p.z, sy = 1, pitch = 0, legRot = 0, tailRot = -0.55;
    let facing = snap(p.facing);
    if (p.gait === "sneak" || p.gait === "run") {
      const run = p.gait === "run";
      const h = hopAlong((tt) => raccoonPose(tt, COUNTER_TOP), lt, run ? 0.2 : 0.275, run ? 0.22 : 0.1);
      x = h.x; z = h.z; y = h.y;
      sy = 1 - h.land * (run ? 0.3 : 0.22);
      legRot = h.air * (h.n % 2 ? 0.5 : -0.5);
      pitch = run ? -h.air * 0.25 : 0.08;
      tailRot = -0.55 + h.air * 0.5;
    } else if (p.gait === "hop") {
      const u = p.hop;
      if (u < 0.15) sy = 1 - Math.sin((u / 0.15) * Math.PI) * 0.3;
      else if (u > 0.85) sy = 1 - Math.sin(((u - 0.85) / 0.15) * Math.PI) * 0.3;
      else sy = 1.12;
      pitch = u < 0.5 ? -0.35 : 0.3;
      legRot = u > 0.15 && u < 0.85 ? 0.7 : 0;
      tailRot = -0.1;
    } else if (p.y > 0.5) { // on the counter
      if (!p.carrying) { head.rotation.x = 0.45 * Math.min(1, (lt - 3.6) * 8); } // dip for the corn dog
      if (p.look !== 0) { // spotted: a startled hop in place
        const a = lt - 4.1;
        y += Math.max(0, Math.sin(Math.min(1, a / 0.16) * Math.PI)) * 0.18;
        if (a > 0.16) sy = 1 - Math.sin(Math.min(1, (a - 0.16) / 0.04) * Math.PI) * 0.25;
      }
    } else if (p.look !== 0) { // crouched at the corner
      sy = 0.85;
    }
    root.position.set(x, y, z);
    root.rotation.y = facing;
    body.scale.set(1 + (1 - sy) * 0.6, sy, 1 + (1 - sy) * 0.6);
    body.rotation.x = pitch;
    if (!(p.y > 0.5 && !p.carrying && p.gait === "idle")) head.rotation.x = p.gait === "sneak" ? 0.12 : 0;
    head.rotation.y = snap(p.look, Math.PI / 6);
    legs.forEach((l, i) => { l.rotation.x = i < 2 ? -legRot : legRot; });
    tail.rotation.x = tailRot;
    tail.rotation.y = p.gait === "idle" ? snap(Math.sin(t * 3) * 0.4, 0.2) : 0;
    const wide = p.carrying && p.look !== 0 ? 1.5 : 1;
    eyes.forEach((e) => e.scale.set(wide, wide, 1));
  }
  return { group: root, mouth, pose };
}

// ---------- Guard ----------
function guard() {
  const v = 0.1;
  const root = new THREE.Group();
  const body = pivot(root);
  const legs: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const l = pivot(body, s * 1.2 * v, 8 * v, 0);
    vox(l, v, [[-1, -7.2, -1.1, 2, 7.2, 2.2, C.navyD], [-1.1, -8, -1.2, 2.2, 1, 3.2, C.black]]);
    legs.push(l);
  }
  const upper = pivot(body, 0, 8 * v, 0);
  vox(upper, v, [
    [-2.8, 0, -1.6, 5.6, 6, 3.2, C.navy],
    [-2.9, -0.1, -1.7, 5.8, 0.9, 3.4, C.black], // belt
    [-0.5, 0, 1.65, 1, 0.8, 0.2, C.gold], // buckle
    [-2.0, 4.0, 1.6, 1, 1.1, 0.3, C.gold], // badge
    [0.8, 3.6, 1.6, 1.4, 1.2, 0.2, C.navyD], // pocket
    [-1, 5.4, 1.5, 2, 0.6, 0.3, 0xe8eef8], // collar
  ]);
  const arms: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const a = pivot(upper, s * 3.6 * v, 5.4 * v, 0);
    vox(a, v, [[-0.8, -4.6, -0.8, 1.6, 5, 1.6, C.navy], [-0.75, -5.8, -0.75, 1.5, 1.2, 1.5, C.skin]]);
    arms.push(a);
  }
  const head = pivot(upper, 0, 6 * v, 0);
  vox(head, v, [
    [-0.8, 0, -0.8, 1.6, 0.6, 1.6, C.skin], // neck
    [-2.1, 0.5, -2, 4.2, 4, 4, C.skin],
    [-2.2, 2.4, -2.2, 4.4, 2.2, 1.6, C.hair], // back hair
    [-0.5, 1.6, 2, 1, 1, 0.8, 0xe39f73], // nose
    [-1.4, 1.1, 2, 2.8, 0.5, 0.3, C.hair], // moustache
    [-2.4, 2, -0.5, 0.3, 1, 1, 0xe39f73], [2.1, 2, -0.5, 0.3, 1, 1, 0xe39f73], // ears
  ]);
  const eyes: THREE.Object3D[] = [];
  const brows: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const e = pivot(head, s * 1.0 * v, 2.9 * v, 2.05 * v);
    vox(e, v, [[-0.4, -0.45, 0, 0.8, 0.9, 0.2, C.ink]], false);
    eyes.push(e);
    const b = pivot(head, s * 1.0 * v, 3.75 * v, 2.05 * v);
    vox(b, v, [[-0.7, -0.15, 0, 1.4, 0.3, 0.25, C.hair]], false);
    brows.push(b);
  }
  const hat = pivot(head, 0, 4.3 * v, 0);
  vox(hat, v, [
    [-2.4, 0, -2.3, 4.8, 1.6, 4.6, C.navyD],
    [-2.2, 0, 2.3, 4.4, 0.4, 1.6, C.black], // visor
    [-0.5, 0.5, 2.3, 1, 0.9, 0.2, C.gold],
  ]);

  function pose(p: Pose, t: number) {
    const lt = t % 7;
    let x = p.x, z = p.z, y = 0, sy = 1, lean = 0, hatY = 4.3 * v, legRot = 0;
    let armL = 0, armR = 0;
    const facing = snap(p.facing);
    if (p.gait === "walk" || p.gait === "lunge") {
      const lunge = p.gait === "lunge";
      const h = hopAlong(guardPose, lt, lunge ? 0.26 : 0.33, lunge ? 0.26 : 0.1);
      x = h.x; z = h.z; y = h.y;
      sy = 1 - h.land * (lunge ? 0.22 : 0.14);
      legRot = h.air * (h.n % 2 ? 0.45 : -0.45);
      if (lunge) { armL = armR = -1.55; lean = 0.3; }
      else { armL = legRot * 0.8; armR = -legRot * 0.8; }
    } else if (p.alert === 1) {
      armR = -2.9; // scratching his cap
      armL = 0;
    } else if (p.alert === 2) {
      const a = p.alertAge;
      if (a < 0.08) sy = 1 - Math.sin((a / 0.08) * Math.PI * 0.5) * 0.25; // crouch before the jump
      else if (a < 0.42) { const u = (a - 0.08) / 0.34; y = Math.sin(u * Math.PI) * 0.65; sy = 1.15; armL = armR = -2.9; legRot = 0.35; }
      else if (a < 0.56) sy = 1 - Math.sin(((a - 0.42) / 0.14) * Math.PI) * 0.3;
      hatY = 4.3 * v + Math.max(0, Math.sin(Math.min(1, a / 0.55) * Math.PI)) * 0.35;
    }
    root.position.set(x, y, z);
    root.rotation.y = facing;
    body.scale.set(1 + (1 - sy) * 0.6, sy, 1 + (1 - sy) * 0.6);
    upper.rotation.x = lean;
    legs[0].rotation.x = legRot; legs[1].rotation.x = -legRot;
    arms[0].rotation.x = armL; arms[1].rotation.x = armR;
    if (p.alert === 2 && p.gait !== "lunge") arms[0].rotation.z = -0.4, arms[1].rotation.z = 0.4; else arms[0].rotation.z = arms[1].rotation.z = 0;
    head.rotation.y = snap(p.look, Math.PI / 4);
    hat.position.y = hatY;
    const big = p.alert === 2 && p.alertAge < 0.9 ? 1.7 : 1;
    eyes.forEach((e) => e.scale.set(big, p.alert === 1 ? 0.35 : big, 1));
    brows.forEach((b, i) => {
      b.position.y = (3.75 + (p.alert === 2 ? 0.6 : 0)) * v;
      b.rotation.z = p.alert === 1 ? (i === 0 ? -0.35 : 0.35) : p.gait === "lunge" ? (i === 0 ? -0.4 : 0.4) : 0;
    });
  }
  return { group: root, pose };
}

// ---------- Stand ----------
// 3x5 pixel letters for the voxel SNACKS sign.
const FONT: Record<string, string[]> = {
  S: ["1111", "1000", "1111", "0001", "1111"], N: ["1001", "1101", "1011", "1001", "1001"], A: ["0110", "1001", "1111", "1001", "1001"],
  C: ["1111", "1000", "1000", "1000", "1111"], K: ["1001", "1010", "1100", "1010", "1001"],
};

function stand(): StandRig {
  const g = new THREE.Group();
  const v = 0.1;
  const boxes: Box[] = [
    [-15, 0, -10, 30, 24, 9, C.cream], // booth
    [-13, 11, -1.1, 26, 9, 0.2, 0x5b3e35], // window
    [-13, 14.5, -1.0, 26, 0.4, 0.4, C.wood], [-13, 17.5, -1.0, 26, 0.4, 0.4, C.wood], // shelves
    [-16, 0, 2, 32, 9.4, 9, C.red], // counter
    [-16.5, 9.4, 1.5, 33, 0.8, 10, C.cream], // counter top -> 1.02
    [-16, 2, 10.9, 32, 0.8, 0.3, C.cream], [-16, 7, 10.9, 32, 0.8, 0.3, C.cream], // trim stripes
    [-15.5, 10.2, 9.3, 0.8, 11.4, 0.8, C.wood], [14.7, 10.2, 9.3, 0.8, 11.4, 0.8, C.wood], // posts
  ];
  // Shelf goods: little coloured blocks.
  const goods = [C.red, C.yellow, 0x6cc3ef, C.mustard, 0x8fdc4f];
  for (let i = 0; i < 12; i++) boxes.push([-12 + i * 2.1, 14.9, -1.6, 1.3, 1.2 + (i % 3) * 0.4, 0.8, goods[i % 5]]);
  for (let i = 0; i < 10; i++) boxes.push([-11.5 + i * 2.4, 11.2, -1.6, 1.4, 1.6, 0.8, goods[(i + 2) % 5]]);
  // Stepped, striped awning.
  for (let i = 0; i < 8; i++) {
    for (let k = 0; k < 4; k++) boxes.push([-16.5 + i * 4.125, 21.4 + (3 - k) * 0.9, -1 + k * 3, 4.125, 1, 3.2, i % 2 ? C.cream : C.red]);
  }
  // Scalloped edge: hanging blocks.
  for (let i = 0; i < 16; i++) boxes.push([-16.5 + i * 2.0625 + 0.3, 20.4, 10.2, 1.45, 1, 1, i % 2 ? C.red : C.cream]);
  // Sign board with pixel letters.
  boxes.push([-12, 24.0, -2, 24, 4.6, 1, C.yellow], [-12.4, 23.6, -2.4, 24.8, 0.5, 1.4, C.red], [-12.4, 28.5, -2.4, 24.8, 0.5, 1.4, C.red]);
  "SNACKS".split("").forEach((ch, li) => {
    FONT[ch].forEach((row, ry) => row.split("").forEach((bit, rx) => {
      if (bit === "1") boxes.push([-10.6 + li * 3.6 + rx * 0.7, 27.4 - ry * 0.7, -1.0, 0.7, 0.7, 0.6, C.red]);
    }));
  });
  vox(g, v, boxes);
  // Corn dog: blocks along x.
  const dog = new THREE.Group();
  vox(dog, 0.05, [[-3, -1.2, -1.2, 5, 2.4, 2.4, C.mustard], [-3.2, -1, -1, 0.4, 2, 2, C.mustard], [2, -0.4, -0.4, 3, 0.8, 0.8, C.wood], [-2, 1.2, -0.4, 1, 0.2, 0.8, 0xf2453d], [0, 1.2, -0.4, 1, 0.2, 0.8, C.yellow]]);
  dog.position.set(-0.55, COUNTER_TOP + 0.08, 0.8);
  dog.userData.home = dog.position.clone();
  g.add(dog);
  // Cube confetti for the grab.
  const N = 18;
  const parts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.09, 0.09, 0.09), new THREE.MeshLambertMaterial(), N);
  parts.castShadow = true;
  const pc = [C.yellow, C.mustard, C.white, C.red, 0xffe680];
  for (let i = 0; i < N; i++) parts.setColorAt(i, new THREE.Color(pc[i % pc.length]));
  parts.frustumCulled = false;
  g.add(parts);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), pos = new THREE.Vector3();
  const home = dog.userData.home as THREE.Vector3;
  function pose(_p: Pose, t: number) {
    const age = (t % 7) - 3.85;
    for (let i = 0; i < N; i++) {
      if (age < 0 || age > 0.7) { m4.makeScale(0, 0, 0); parts.setMatrixAt(i, m4); continue; }
      const a = hash(i * 3.3) * Math.PI * 2, sp = 1.1 + hash(i * 1.7) * 1.4, up = 2.2 + hash(i * 5.1) * 1.8;
      pos.set(home.x + Math.cos(a) * sp * age, Math.max(COUNTER_TOP + 0.04, home.y + up * age - 4.9 * age * age), home.z + Math.sin(a) * sp * age * 0.7 + 0.1);
      const s = Math.max(0, 1 - Math.pow(age / 0.7, 3)) * (0.7 + hash(i) * 0.7);
      e.set(age * 8 + i, age * 6, 0); q.setFromEuler(e); sc.setScalar(s);
      m4.compose(pos, q, sc);
      parts.setMatrixAt(i, m4);
    }
    parts.instanceMatrix.needsUpdate = true;
  }
  pose(undefined as unknown as Pose, 0);
  return { group: g, cornDog: dog, counterTop: COUNTER_TOP, pose };
}

// ---------- World ----------
function tree(scene: THREE.Scene, x: number, z: number, kind: number) {
  const t = pivot(scene, x, 0, z);
  const v = 0.2;
  if (kind === 0) {
    vox(t, v, [[-1, 0, -1, 2, 4, 2, C.trunk], [-3, 4, -3, 6, 4, 6, C.leaf], [-2, 8, -2, 4, 2, 4, C.leaf2], [-3.1, 6, 1, 1, 1, 1, 0xf2453d]]);
  } else {
    vox(t, v, [[-1, 0, -1, 2, 3, 2, C.trunk], [-3, 3, -3, 6, 2, 6, C.leaf2], [-2, 5, -2, 4, 2, 4, C.leaf2], [-1, 7, -1, 2, 3, 2, C.leaf2]]);
  }
}

export const voxel: SampleStyle = {
  id: "voxel", name: "Voxel blocks", fov: 32,
  setup(scene, renderer) {
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.shadowMap.type = THREE.PCFShadowMap; // crisp edges
    scene.background = new THREE.Color(0x8fe0ff);
    scene.fog = new THREE.Fog(0x8fe0ff, 24, 42);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x9bbf7a, 1.5));
    const sun = new THREE.DirectionalLight(0xffffff, 2.3);
    sun.position.set(-6, 12, 5);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.02;
    Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11 });
    scene.add(sun);
    // Tile ground: rows of grass in two greens, a path of sand tiles in front of the stand.
    const tiles: [number, number, number][] = [];
    for (let ix = -14; ix <= 14; ix++) for (let iz = -14; iz <= 6; iz++) {
      const onPath = Math.abs(ix) <= 5 && iz >= -1 && iz <= 2 || (iz === 1 && Math.abs(ix) <= 9);
      const col = onPath ? ((ix + iz) % 2 ? C.path : C.path2) : (iz % 2 ? C.grass : C.grass2);
      tiles.push([ix, iz, col]);
    }
    const inst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.98, 0.4, 0.98), new THREE.MeshLambertMaterial(), tiles.length);
    const m4 = new THREE.Matrix4(), cc = new THREE.Color();
    tiles.forEach(([ix, iz, col], i) => {
      const path = col === C.path || col === C.path2;
      m4.makeTranslation(ix, -0.2 - (path ? 0.03 : 0), iz);
      inst.setMatrixAt(i, m4);
      inst.setColorAt(i, cc.setHex(col).offsetHSL(0, 0, (hash(i) - 0.5) * 0.03));
    });
    inst.receiveShadow = true;
    scene.add(inst);
    const under = new THREE.Mesh(new THREE.PlaneGeometry(200, 200).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x5aa83a }));
    under.position.y = -0.4;
    scene.add(under);
    tree(scene, -5.2, -3.6, 0);
    tree(scene, 5, -4, 1);
    tree(scene, 6.3, 1.2, 0);
    tree(scene, -7, 0.4, 1);
    tree(scene, -3.8, -6, 1);
    tree(scene, 2.6, -6.5, 0);
    // Rocks, a bin and little bushes, all blocks.
    vox(pivot(scene, 3.4, 0, 1.6), 0.1, [[-3, 0, -3, 6, 7, 6, 0x3f9a5a], [-3.3, 7, -3.3, 6.6, 1, 6.6, 0x2e7a46]]);
    vox(pivot(scene, -3.4, 0, 2.4), 0.15, [[-2, 0, -2, 4, 2, 3, 0x6fc944], [-1, 2, -1, 2, 1, 2, 0x6fc944]]);
    vox(pivot(scene, 4.4, 0, -1.4), 0.15, [[-2, 0, -2, 4, 2, 4, 0x6fc944], [-1, 2, -1, 3, 1, 2, 0x86d655]]);
    vox(pivot(scene, -4.6, 0, -1.4), 0.15, [[-2, 0, -1, 3, 1.5, 3, 0xb7b9bf], [-1, 1.5, 0, 1.6, 1, 1.4, 0xcfd1d6]]);
  },
  raccoon, guard, stand,
  mark: (g, ch) => {
    g.clearRect(0, 0, 128, 128);
    const glyph = ch === "?" ? ["01110", "10001", "00001", "00110", "00100", "00000", "00100"] : ["0110", "0110", "0110", "0110", "0110", "0000", "0110"];
    const cell = 16, w = glyph[0].length * cell, h = glyph.length * cell;
    const ox = 64 - w / 2, oy = 64 - h / 2;
    const fillCol = ch === "!" ? "#f2453d" : "#ffd23f", side = ch === "!" ? "#a82a24" : "#c99a1a";
    glyph.forEach((row, y) => row.split("").forEach((b, x) => {
      if (b !== "1") return;
      const px = ox + x * cell, py = oy + y * cell;
      g.fillStyle = "#18181c"; g.fillRect(px - 3, py - 3, cell + 9, cell + 9); // outline
    }));
    glyph.forEach((row, y) => row.split("").forEach((b, x) => {
      if (b !== "1") return;
      const px = ox + x * cell, py = oy + y * cell;
      g.fillStyle = side; g.fillRect(px + 3, py + 3, cell, cell); // block depth
      g.fillStyle = fillCol; g.fillRect(px, py, cell, cell);
      g.fillStyle = "rgba(255,255,255,0.45)"; g.fillRect(px, py, cell, 3);
    }));
  },
};
