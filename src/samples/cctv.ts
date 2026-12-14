// FOUND FOOTAGE: SECURITY CAMERA. The heist is "caught" by the park's CCTV: a fixed,
// high-mounted corner camera with a wide barrel-distorted lens, washed-out green/blue
// colour, compression blocks and banding, interlace lines, noise, colour fringing,
// auto-exposure pumping, a 12.5 fps frame rate and a burned-in REC / timestamp OSD.
// Under it, everything is played straight: realistic proportions, PBR materials,
// a real raccoon gait (lateral-sequence walk, half-bound run, climbing, using its
// hands) and a guard who walks, glances, double-takes head-first and runs out of shot.
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { Pose, SampleStyle, StandRig } from "./types";
import { mk, pivot, canvasTex } from "./kit";

const LOOP = 7;
const FPS = 12.5;
const TAU = Math.PI * 2;
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const seg = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
const sm = (u: number) => u * u * (3 - 2 * u);
const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
function hash(n: number) { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }
/** Shortest-path angle blend. */
function alerp(a: number, b: number, u: number) { let d = b - a; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU; return a + d * u; }

// Shared between the rigs and the camera/OSD hook (one stage per page).
const guardHead = new THREE.Vector3(1.3, 1.9, 1.9);
const tmpV = new THREE.Vector3();

// ---------- materials ----------
function noiseTex(base: [number, number, number], spread: number, streak = false, size = 128) {
  return canvasTex(size, size, (g) => {
    const img = g.createImageData(size, size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const n = streak ? hash(x * 0.37 + Math.floor(y / 3) * 13.1) * 0.6 + hash(x * 7.1 + y * 3.3) * 0.4 : hash(x * 12.9 + y * 78.2);
      const v = (n - 0.5) * spread;
      const i = (y * size + x) * 4;
      img.data[i] = clamp(base[0] + v, 0, 255); img.data[i + 1] = clamp(base[1] + v, 0, 255); img.data[i + 2] = clamp(base[2] + v, 0, 255); img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }, true);
}
const furTex = noiseTex([200, 200, 200], 70, true);
const clothTex = noiseTex([215, 215, 215], 30);
const std = (color: number, roughness: number, metalness = 0, map?: THREE.Texture) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness, map: map ?? null });
const M = {
  fur: std(0x57534e, 0.95, 0, furTex), furLight: std(0xa39d92, 0.95, 0, furTex), furDark: std(0x1a1817, 0.9, 0, furTex),
  nose: std(0x111111, 0.35), eye: new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.1, emissive: 0x6a7a50, emissiveIntensity: 0.6 }),
  shirt: std(0x27304a, 0.85, 0, clothTex), pants: std(0x1a1d27, 0.8, 0, clothTex), shoe: std(0x0d0d0f, 0.4),
  skin: std(0xb98a6e, 0.6), belt: std(0x111114, 0.5), brass: std(0xb89a52, 0.35, 0.9), radio: std(0x16161a, 0.5),
  steel: std(0xb8bcc0, 0.32, 0.85), paint: std(0xd9d6cc, 0.7), trim: std(0x6c2a24, 0.6),
  dark: std(0x141416, 0.9), batter: std(0xa8682c, 0.7), stick: std(0xd8c7a0, 0.8), mustard: std(0xc9a21e, 0.5),
};
const S = (r: number, w = 16, h = 12) => new THREE.SphereGeometry(r, w, h);
const cap = (r: number, l: number) => new THREE.CapsuleGeometry(r, l, 4, 10);

// ---------- raccoon ----------
type Leg = { hip: THREE.Object3D; knee: THREE.Object3D; l1: number; l2: number };
function makeLeg(parent: THREE.Object3D, x: number, y: number, z: number, l1: number, l2: number, r: number, front: boolean): Leg {
  const hip = pivot(parent, x, y, z);
  mk(hip, cap(r, l1), M.fur, 0, -l1 / 2, 0).scale.set(1, 1, front ? 0.9 : 1.25);
  const knee = pivot(hip, 0, -l1, 0);
  mk(knee, cap(r * 0.7, l2), front ? M.furDark : M.fur, 0, -l2 / 2, 0);
  const paw = mk(knee, S(r * 0.9, 10, 8), M.furDark, 0, -l2, front ? 0.015 : 0.03);
  paw.scale.set(1, 0.45, front ? 1.4 : 2.2);
  return { hip, knee, l1, l2 };
}
/** Hip and knee angles: hip > 0 swings the foot forward, knee > 0 folds the foot back. */
function setLeg(l: Leg, hip: number, knee: number) { l.hip.rotation.x = -hip; l.knee.rotation.x = knee; }
const legDrop = (l: Leg, hip: number, knee: number) => l.l1 * Math.cos(hip) + l.l2 * Math.cos(hip - knee);

function raccoon() {
  const root = new THREE.Group();
  const body = pivot(root, 0, 0.3, 0); // pivot near the centre of mass
  // Hunched body: rump higher than shoulders, thick winter coat.
  const torso = mk(body, S(1, 20, 14), M.fur, 0, 0.03, -0.03); torso.scale.set(0.17, 0.15, 0.3); torso.rotation.x = 0.12;
  mk(body, S(1, 16, 12), M.fur, 0, 0.06, -0.19).scale.set(0.18, 0.17, 0.17);
  mk(body, S(1, 16, 12), M.furLight, 0, -0.04, 0.12).scale.set(0.12, 0.1, 0.14); // pale chest/belly
  const neck = pivot(body, 0, 0.04, 0.24);
  const head = pivot(neck, 0, 0.02, 0.04);
  mk(head, S(1, 18, 14), M.fur, 0, 0.01, 0.02).scale.set(0.085, 0.07, 0.09);
  mk(head, S(1, 14, 10), M.furLight, 0, 0.0, 0.0).scale.set(0.1, 0.055, 0.06); // pale cheek ruff
  const snout = mk(head, new THREE.ConeGeometry(0.038, 0.11, 12), M.furLight, 0, -0.012, 0.13); snout.rotation.x = Math.PI / 2;
  mk(head, S(0.014, 8, 6), M.nose, 0, -0.008, 0.185);
  mk(head, S(1, 14, 10), M.furDark, 0, 0.022, 0.075).scale.set(0.075, 0.026, 0.045); // the mask
  mk(head, S(1, 12, 8), M.furLight, 0, 0.048, 0.07).scale.set(0.06, 0.014, 0.035); // pale brows
  mk(head, new THREE.BoxGeometry(0.012, 0.05, 0.04), M.furDark, 0, 0.03, 0.12); // dark stripe down the nose
  for (const s of [-1, 1]) {
    mk(head, S(0.011, 8, 6), M.eye, s * 0.035, 0.024, 0.105, false);
    const ear = mk(head, S(1, 10, 8), M.fur, s * 0.05, 0.07, -0.02); ear.scale.set(0.028, 0.034, 0.01); ear.rotation.z = -s * 0.4;
    mk(ear, S(1, 8, 6), M.furLight, 0, 0.3, 0.6).scale.set(0.8, 0.6, 0.5);
  }
  const mouth = pivot(head, 0, -0.04, 0.14);
  mouth.scale.setScalar(0.85);
  const legs = [
    makeLeg(body, -0.075, -0.03, 0.17, 0.13, 0.13, 0.038, true), // front left
    makeLeg(body, 0.075, -0.03, 0.17, 0.13, 0.13, 0.038, true), // front right (the grabbing hand)
    makeLeg(body, -0.085, 0.0, -0.2, 0.14, 0.15, 0.048, false), // hind left
    makeLeg(body, 0.085, 0.0, -0.2, 0.14, 0.15, 0.048, false), // hind right
  ];
  const tail: THREE.Object3D[] = [];
  let parent: THREE.Object3D = pivot(body, 0, 0.08, -0.33);
  for (let i = 0; i < 7; i++) {
    const p = pivot(parent, 0, 0, i ? -0.058 : 0);
    const r = 0.052 - i * 0.003;
    const ring = mk(p, new THREE.CylinderGeometry(r, r * 1.02, 0.062, 12), i % 2 ? M.furDark : M.fur, 0, 0, -0.03);
    ring.rotation.x = Math.PI / 2;
    if (i === 6) mk(p, S(r, 10, 8), M.furDark, 0, 0, -0.06).scale.set(1, 1, 1.3);
    tail.push(p); parent = p;
  }
  root.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });

  function pose(_: Pose, t: number) {
    const lt = ((t % LOOP) + LOOP) % LOOP;
    const st = racState(lt);
    root.position.set(st.x, st.y, st.z);
    root.rotation.y = st.facing;
    body.rotation.set(st.pitch, 0, st.roll);
    neck.rotation.set(st.headPitch, st.headYaw, 0);
    for (let i = 0; i < 4; i++) setLeg(legs[i], st.legs[i][0], st.legs[i][1]);
    // Grounded: lift the body so the lowest paw just touches the surface.
    if (st.grounded) {
      const f = Math.max(legDrop(legs[0], st.legs[0][0], st.legs[0][1]), legDrop(legs[1], st.legs[1][0], st.legs[1][1])) + 0.03 + 0.03;
      const h = Math.max(legDrop(legs[2], st.legs[2][0], st.legs[2][1]), legDrop(legs[3], st.legs[3][0], st.legs[3][1])) + 0.0 + 0.02;
      body.position.y = (f + h) / 2 + st.bob;
      body.rotation.x += Math.atan2(h - f, 0.4) * 0.6;
    } else body.position.y = 0.3 + st.bob;
    // Tail hangs low and trails, swinging a little against the gait.
    tail.forEach((p, i) => {
      p.rotation.x = (i === 0 ? -0.35 : 0.05) + st.tailLift * (i === 0 ? 1 : 0.15);
      p.rotation.y = Math.sin(st.phase * TAU - i * 0.5) * st.tailSwing * (i === 0 ? 1 : 0.5);
    });
  }
  return { group: root, pose, mouth };
}

type RacState = {
  x: number; y: number; z: number; facing: number; pitch: number; roll: number; bob: number;
  headYaw: number; headPitch: number; legs: [number, number][]; grounded: boolean; phase: number; tailSwing: number; tailLift: number;
};
const COUNTER = { x: -0.85, y: 1.08, z: -0.43 };
const face = (dx: number, dz: number) => Math.atan2(dx, dz);

/** Lateral-sequence walk (LH, LF, RH, RF) or a half-bound run (hinds together, then fronts). */
function gaitLegs(phase: number, kind: "walk" | "bound", amp: number): [number, number][] {
  const offs = kind === "walk" ? [0.25, 0.75, 0, 0.5] : [0.5, 0.58, 0, 0.07];
  const duty = kind === "walk" ? 0.62 : 0.38;
  return offs.map((o, i) => {
    const q = (phase + o) % 1;
    const front = i < 2;
    const A = amp * (front ? 0.9 : 1);
    if (q < duty) return [A * (1 - (2 * q) / duty), front ? 0.05 : 0.2] as [number, number];
    const s = (q - duty) / (1 - duty);
    return [-A + 2 * A * sm(s), Math.sin(Math.PI * s) * (front ? 1.3 : 1.0) + (front ? 0.05 : 0.2)] as [number, number];
  });
}
const STAND: [number, number][] = [[0, 0.05], [0, 0.05], [0, 0.2], [0, 0.2]];

function racState(lt: number): RacState {
  const s: RacState = { x: -9, y: 0, z: 2, facing: 0, pitch: 0, roll: 0, bob: 0, headYaw: 0, headPitch: 0, legs: STAND.map((l) => [...l] as [number, number]), grounded: true, phase: 0, tailSwing: 0, tailLift: 0 };
  const a = { x: -4.4, z: 1.45 }, b = { x: -1.15, z: 0.38 };
  if (lt < 2.2) {
    // Walk in, stop to sniff the air, walk on. Distance drives the stride.
    const d1 = sm(seg(lt, 0, 1.0)) * 0.55 + sm(seg(lt, 1.3, 2.2)) * 0.45;
    s.x = lerp(a.x, b.x, d1); s.z = lerp(a.z, b.z, d1);
    s.facing = face(b.x - a.x, b.z - a.z);
    const dist = d1 * Math.hypot(b.x - a.x, b.z - a.z);
    s.phase = dist / 0.42;
    const moving = lt < 1.0 || lt > 1.3;
    s.legs = moving ? gaitLegs(s.phase, "walk", 0.42) : s.legs;
    s.bob = moving ? Math.cos(s.phase * TAU * 2) * 0.006 - 0.02 : -0.03;
    s.headPitch = moving ? 0.35 + Math.sin(lt * 9) * 0.05 : -0.25 + Math.sin(lt * 30) * 0.03; // nose down, then up to sniff
    s.headYaw = moving ? 0 : 0.5 * sm(seg(lt, 1.0, 1.1));
    s.tailSwing = 0.15;
  } else if (lt < 2.95) {
    // Freeze, low, watching the guard; quick little head glances.
    s.x = b.x; s.z = b.z; s.facing = face(1, -0.9);
    s.bob = -0.05; s.legs = [[0.2, 0.5], [0.2, 0.5], [-0.3, 0.7], [-0.3, 0.7]];
    s.headYaw = lt < 2.5 ? 0.9 : lt < 2.7 ? 0.2 : 0.75; s.headPitch = -0.1;
  } else if (lt < 3.12) {
    // Scurry to the base of the counter.
    const u = seg(lt, 2.95, 3.12);
    s.x = lerp(b.x, COUNTER.x, u); s.z = lerp(b.z, -0.22, u); s.facing = face(COUNTER.x - b.x, -0.6);
    s.phase = u * 1.2; s.legs = gaitLegs(s.phase, "bound", 0.6); s.bob = Math.sin(s.phase * TAU) * 0.02;
  } else if (lt < 3.62) {
    // Climb: rear up, hands on the counter lip, hind feet scrabble, pull over the top.
    const u = seg(lt, 3.12, 3.62);
    s.grounded = false;
    s.x = COUNTER.x; s.facing = Math.PI;
    s.z = lerp(-0.22, COUNTER.z, sm(seg(u, 0.5, 1)));
    const up = sm(seg(u, 0.1, 0.85));
    s.y = lerp(0, COUNTER.y, up) - (u < 0.85 ? 0.12 * Math.sin(Math.PI * up) : 0);
    s.pitch = -1.25 * Math.sin(Math.PI * clamp(u * 1.1));
    const scrab = Math.sin(u * TAU * 3);
    s.legs = [[2.2 - u * 1.4, 0.4], [2.0 - u * 1.2 + scrab * 0.15, 0.5], [0.3 + scrab * 0.5, 0.6], [0.3 - scrab * 0.5, 0.6]];
    s.headPitch = -0.6 * Math.sin(Math.PI * u);
    s.tailLift = -0.3; s.tailSwing = 0.3; s.phase = u * 3;
  } else if (lt < 4.38) {
    // On the counter: turn toward the corn dog, sit up, take it with a hand, eat.
    s.y = COUNTER.y; s.z = COUNTER.z;
    const turn = sm(seg(lt, 3.62, 3.78));
    s.facing = alerp(Math.PI, Math.PI / 2, turn);
    s.x = COUNTER.x - 0.05 * (1 - turn);
    const sit = sm(seg(lt, 3.72, 3.86));
    s.pitch = -1.0 * sit;
    s.bob = 0.05 * sit;
    const reach = lt < 3.9 ? sm(seg(lt, 3.74, 3.84)) : 1 - sm(seg(lt, 3.9, 3.98));
    s.legs = [
      [0.4 * sit + 0.9 * (lt > 3.9 ? 1 - reach : 0), 0.9 * sit],
      [0.4 * sit + 1.2 * reach + (lt > 3.9 ? 0.9 * (1 - reach) : 0), 0.9 * sit * (1 - reach) + (lt > 3.9 ? 0.6 : 0)],
      [-0.6 * sit, 1.4 * sit + 0.2], [-0.6 * sit, 1.4 * sit + 0.2],
    ];
    const nibble = lt > 3.95 && lt < 4.1 ? Math.sin(lt * 40) * 0.08 : 0;
    s.headPitch = 0.5 * sit + nibble - (lt < 3.86 ? 0.2 : 0);
    // 4.1: it hears the guard and freezes mid-chew, staring right at him.
    const stare = lt >= 4.12 ? 1 : 0;
    s.headYaw = stare * 0.95; s.headPitch -= stare * 0.35;
    s.grounded = false;
  } else if (lt < 5.0) {
    // Drop off the counter, nose first, and land running.
    const land = { x: -1.85, z: 0.95 };
    const turn = sm(seg(lt, 4.38, 4.5));
    s.facing = alerp(Math.PI / 2, face(land.x - COUNTER.x, land.z - COUNTER.z), turn);
    const u = seg(lt, 4.5, 4.86);
    s.x = lerp(COUNTER.x, land.x, u); s.z = lerp(COUNTER.z, land.z, u);
    s.y = COUNTER.y * (1 - u * u) + Math.sin(Math.PI * u) * 0.18;
    s.grounded = u >= 1;
    s.pitch = lt < 4.5 ? -0.6 * (1 - turn) : u < 1 ? 0.55 * Math.sin(Math.PI * u) : 0;
    s.legs = u <= 0 ? [[0.3, 0.6], [0.3, 0.6], [-0.4, 1.2], [-0.4, 1.2]] : u < 1 ? [[0.9, 0.1], [0.8, 0.1], [-0.7, 0.4], [-0.6, 0.4]] : gaitLegs(seg(lt, 4.86, 5.0) * 0.5, "bound", 0.7);
    s.tailLift = u > 0 && u < 1 ? 0.4 : 0; s.headPitch = 0.2;
  } else if (lt < 6.45) {
    // Run: a low, quick half-bound with the corn dog, out of shot.
    const u = seg(lt, 5.0, 6.45);
    const p0 = { x: -1.85, z: 0.95 }, p1 = { x: -7.2, z: 2.0 };
    const d = u * 0.35 + u * u * 0.65;
    s.x = lerp(p0.x, p1.x, d); s.z = lerp(p0.z, p1.z, d);
    s.facing = face(p1.x - p0.x, p1.z - p0.z);
    s.phase = (d * Math.hypot(p1.x - p0.x, p1.z - p0.z)) / 0.7;
    s.legs = gaitLegs(s.phase, "bound", 0.75);
    s.pitch = Math.sin(s.phase * TAU) * 0.1; s.bob = Math.abs(Math.sin(s.phase * TAU)) * 0.03 - 0.02;
    s.headPitch = 0.15; s.tailSwing = 0.25; s.tailLift = 0.15;
  }
  return s;
}

// ---------- guard ----------
type GLeg = { hip: THREE.Object3D; knee: THREE.Object3D; ankle: THREE.Object3D };
function guard() {
  const root = new THREE.Group();
  const pelvis = pivot(root, 0, 0.95, 0);
  mk(pelvis, new THREE.BoxGeometry(0.34, 0.18, 0.21), M.pants, 0, 0, 0);
  mk(pelvis, new THREE.BoxGeometry(0.36, 0.06, 0.23), M.belt, 0, 0.07, 0);
  mk(pelvis, new THREE.BoxGeometry(0.06, 0.12, 0.08), M.radio, -0.19, 0.02, 0.02); // holstered radio / flashlight
  const T1 = 0.44, T2 = 0.44;
  const legs: GLeg[] = [-1, 1].map((sx) => {
    const hip = pivot(pelvis, sx * 0.1, -0.05, 0);
    mk(hip, cap(0.075, T1 - 0.1), M.pants, 0, -T1 / 2, 0);
    const knee = pivot(hip, 0, -T1, 0);
    mk(knee, cap(0.058, T2 - 0.08), M.pants, 0, -T2 / 2, 0);
    const ankle = pivot(knee, 0, -T2, 0);
    mk(ankle, new THREE.BoxGeometry(0.1, 0.075, 0.27), M.shoe, 0, -0.035, 0.05);
    return { hip, knee, ankle };
  });
  const spine = pivot(pelvis, 0, 0.08, 0);
  const chest = mk(spine, cap(0.17, 0.28), M.shirt, 0, 0.27, 0); chest.scale.set(1.1, 1, 0.68);
  mk(spine, new THREE.BoxGeometry(0.05, 0.06, 0.012), M.brass, 0.09, 0.42, 0.12); // badge
  mk(spine, new THREE.BoxGeometry(0.06, 0.08, 0.03), M.radio, -0.13, 0.5, 0.08); // shoulder radio
  mk(spine, new THREE.CylinderGeometry(0.055, 0.06, 0.1, 10), M.skin, 0, 0.58, 0);
  const neck = pivot(spine, 0, 0.62, 0);
  const head = pivot(neck, 0, 0.02, 0);
  mk(head, S(1, 18, 14), M.skin, 0, 0.11, 0.0).scale.set(0.095, 0.12, 0.11);
  mk(head, S(0.022, 8, 6), M.skin, 0, 0.1, 0.11);
  for (const s of [-1, 1]) mk(head, S(1, 8, 6), M.skin, s * 0.095, 0.11, -0.01).scale.set(0.015, 0.03, 0.02);
  mk(head, new THREE.CylinderGeometry(0.104, 0.104, 0.075, 18), M.shirt, 0, 0.215, -0.005);
  mk(head, S(1, 16, 8, ), M.shirt, 0, 0.25, -0.005).scale.set(0.104, 0.035, 0.11);
  const brim = mk(head, new THREE.CylinderGeometry(0.1, 0.1, 0.012, 16, 1, false, -Math.PI / 2, Math.PI), M.belt, 0, 0.18, 0.06);
  brim.scale.set(1, 1, 0.9);
  mk(head, new THREE.BoxGeometry(0.035, 0.03, 0.01), M.brass, 0, 0.225, 0.1);
  const arms = [-1, 1].map((sx) => {
    const sh = pivot(spine, sx * 0.23, 0.47, 0);
    mk(sh, cap(0.052, 0.22), M.shirt, 0, -0.15, 0);
    const el = pivot(sh, 0, -0.3, 0);
    mk(el, cap(0.045, 0.2), M.shirt, 0, -0.13, 0);
    mk(el, S(1, 10, 8), M.skin, 0, -0.29, 0.01).scale.set(0.04, 0.06, 0.03);
    return { sh, el };
  });
  root.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });

  function pose(_: Pose, t: number) {
    const lt = ((t % LOOP) + LOOP) % LOOP;
    const g = guardState(lt);
    root.position.set(g.x, 0, g.z);
    root.rotation.y = g.facing;
    // Legs with feet kept flat; the pelvis rides on the lowest foot.
    let drop = 0;
    g.legs.forEach(([h, k], i) => {
      const L = legs[i];
      L.hip.rotation.x = -h; L.knee.rotation.x = k; L.ankle.rotation.x = h - k - g.lean * 0.5;
      drop = Math.max(drop, T1 * Math.cos(h) + T2 * Math.cos(h - k));
    });
    pelvis.position.y = drop + 0.05 + 0.075;
    pelvis.rotation.y = g.pelvisYaw;
    spine.rotation.set(g.lean, -g.pelvisYaw * 1.6 + g.torsoYaw, 0);
    neck.rotation.set(g.headPitch, g.headYaw, 0);
    g.arms.forEach(([s, e, ab], i) => { arms[i].sh.rotation.set(-s, 0, (i ? 1 : -1) * ab); arms[i].el.rotation.x = -e; });
    root.updateMatrixWorld(true);
    head.getWorldPosition(guardHead);
  }
  return { group: root, pose };
}

type GState = { x: number; z: number; facing: number; legs: [number, number][]; arms: [number, number, number][]; lean: number; pelvisYaw: number; torsoYaw: number; headYaw: number; headPitch: number };
const RAC_ON_COUNTER = new THREE.Vector2(COUNTER.x, COUNTER.z);
function guardState(lt: number): GState {
  const g: GState = { x: 1.3, z: 1.9, facing: -Math.PI / 2, legs: [[0, 0.05], [0, 0.05]], arms: [[0, 0.2, 0.08], [0, 0.2, 0.08]], lean: 0, pelvisYaw: 0, torsoYaw: 0, headYaw: 0, headPitch: 0 };
  const GX = 4.6 - (2.1 * 1.3 + 0.5 * 1.3 * 0.5);
  const toTarget = Math.atan2(RAC_ON_COUNTER.x - GX, RAC_ON_COUNTER.y - 1.9);
  const walkCycle = (dist: number, stride: number, hipA: number, kneeA: number, armA: number) => {
    const c = (dist / stride) * TAU;
    g.legs = [0, Math.PI].map((o) => {
      const h = Math.sin(c + o) * hipA;
      const swing = Math.max(0, Math.cos(c + o));
      return [h, 0.08 + kneeA * swing * swing] as [number, number];
    });
    g.arms = [0, Math.PI].map((o) => [-Math.sin(c + o) * armA, 0.25 + armA * 0.6 * Math.max(0, -Math.sin(c + o)), 0.08] as [number, number, number]);
    g.pelvisYaw = Math.sin(c) * 0.07;
  };
  if (lt < 2.6) {
    // Patrol walk; the last step slows into a stop.
    const d = lt < 2.1 ? lt * 1.3 : 2.1 * 1.3 + (lt - 2.1) * 1.3 * (1 - (lt - 2.1) / 1.0);
    g.x = 4.6 - d;
    walkCycle(d, 1.45, 0.38 * (lt < 2.3 ? 1 : 1 - seg(lt, 2.3, 2.6)), 0.75, 0.22);
    g.headYaw = Math.sin(lt * 1.3) * 0.15;
  } else if (lt < 4.1) {
    // Stops, glances around: head leads, shoulders follow a little. Hands to belt.
    g.x = 4.6 - (2.1 * 1.3 + 0.5 * 1.3 * 0.5);
    const u = lt - 2.6;
    const look = u < 0.5 ? 0.9 * sm(seg(u, 0.05, 0.3)) : u < 1.0 ? lerp(0.9, -0.7, sm(seg(u, 0.5, 0.75))) : lerp(-0.7, -0.2, sm(seg(u, 1.1, 1.4)));
    g.facing = -Math.PI / 2 + 0.35;
    g.headYaw = look; g.torsoYaw = look * 0.25; g.headPitch = 0.05;
    g.arms = [[0.15, 0.9, 0.3], [0.15, 0.9, 0.3]]; // thumbs in the belt
    g.legs = [[0.05, 0.08], [-0.08, 0.05]];
  } else if (lt < 5.0) {
    // Double-take: head snaps to the counter, a beat, glance away, snap back,
    // then the body turns to follow. Points and yells.
    g.x = 4.6 - (2.1 * 1.3 + 0.5 * 1.3 * 0.5);
    const u = lt - 4.1;
    const b0 = -Math.PI / 2 + 0.35;
    const bodyTurn = sm(seg(u, 0.35, 0.6));
    g.facing = alerp(b0, toTarget, bodyTurn);
    let rel = toTarget - b0; while (rel < -Math.PI) rel += TAU; while (rel > Math.PI) rel -= TAU;
    const headWorld = u < 0.08 ? lerp(-0.2, rel * 0.85, sm(u / 0.08)) : u < 0.2 ? rel * 0.85 : u < 0.27 ? rel * 0.4 : rel;
    g.headYaw = clamp(headWorld - (g.facing - b0), -1.4, 1.4);
    g.torsoYaw = u < 0.35 ? g.headYaw * 0.2 : 0;
    g.lean = u > 0.27 && u < 0.45 ? -0.08 : 0; // startled rock back
    const step = Math.sin(Math.PI * seg(u, 0.35, 0.6));
    g.legs = [[0.2 * step, 0.08 + 0.4 * step], [-0.1 * step, 0.08]];
    const pt = sm(seg(u, 0.5, 0.62));
    g.arms = [[0.15 * (1 - pt), 0.9 * (1 - pt) + 0.25 * pt, 0.3], [0.15 + 1.35 * pt, 0.9 * (1 - pt) + 0.1, 0.3 - 0.2 * pt]];
    g.headPitch = pt * -0.1;
    if (u > 0.62) g.lean = 0.12 * Math.sin(Math.PI * seg(u, 0.62, 0.9)); // leans into the shout
  } else {
    // Chase: push off, accelerate into a run, out of shot.
    const u = lt - 5.0;
    const x0 = 4.6 - (2.1 * 1.3 + 0.5 * 1.3 * 0.5);
    const d = u < 0.6 ? 3.5 * u * u : 1.26 + 4.2 * (u - 0.6);
    const dir = Math.atan2(-1, -0.12);
    g.facing = alerp(toTarget, dir, sm(seg(u, 0, 0.25)));
    g.x = x0 + Math.sin(dir) * d; g.z = 1.9 + Math.cos(dir) * d;
    const r = sm(seg(u, 0, 0.5));
    walkCycle(d, lerp(1.5, 2.6, r), lerp(0.45, 0.75, r), lerp(0.9, 1.6, r), lerp(0.3, 0.7, r));
    g.arms = g.arms.map(([s], i) => [s * 1.2, lerp(0.4, 1.5, r), 0.12] as [number, number, number]);
    if (u < 0.5) g.arms[1] = [1.3 - u, 0.15, 0.15]; // still pointing as he sets off
    g.lean = lerp(0.1, 0.28, r);
    g.headPitch = -g.lean * 0.6;
  }
  return g;
}

// ---------- kiosk ----------
function stand(): StandRig {
  const g = new THREE.Group();
  const ribTex = canvasTex(256, 64, (c) => {
    c.fillStyle = "#bdb9ae"; c.fillRect(0, 0, 256, 64);
    for (let i = 0; i < 16; i++) { c.fillStyle = "#8e8a80"; c.fillRect(i * 16, 0, 3, 64); c.fillStyle = "#d4d0c6"; c.fillRect(i * 16 + 4, 0, 2, 64); }
    for (let i = 0; i < 40; i++) { c.fillStyle = `rgba(80,60,40,${0.05 + hash(i) * 0.1})`; c.fillRect(hash(i + 1) * 256, 40 + hash(i + 2) * 24, 2 + hash(i + 3) * 6, 10 + hash(i + 4) * 20); }
  }, true);
  ribTex.repeat.set(3, 1);
  const wall = new THREE.MeshStandardMaterial({ color: 0x6f8a78, roughness: 0.6, metalness: 0.3, map: ribTex });
  const W = 3.0, H = 2.5, FZ = 0.6; // front face at local z 0.6 (world -0.6)
  mk(g, new THREE.BoxGeometry(W, 1.05, 1.8), wall, 0, 0.525, FZ - 0.9);
  mk(g, new THREE.BoxGeometry(W, 0.55, 1.8), wall, 0, H - 0.275, FZ - 0.9);
  for (const s of [-1, 1]) mk(g, new THREE.BoxGeometry(0.3, 0.9, 1.8), wall, s * (W / 2 - 0.15), 1.5, FZ - 0.9);
  mk(g, new THREE.BoxGeometry(W - 0.6, 0.9, 0.05), M.dark, 0, 1.5, FZ - 1.75); // dim interior back wall
  // Interior: shelves of stock and a lit drinks fridge.
  mk(g, new THREE.BoxGeometry(0.6, 0.8, 0.3), new THREE.MeshStandardMaterial({ color: 0x223322, emissive: 0x8fb8c8, emissiveIntensity: 0.55, roughness: 0.2 }), 0.7, 1.45, FZ - 1.5);
  for (let i = 0; i < 6; i++) mk(g, new THREE.BoxGeometry(0.18, 0.22, 0.15), std([0x8a3a2a, 0xc0a040, 0x2a4a7a][i % 3], 0.7), -1.0 + i * 0.2, 1.78, FZ - 1.6);
  // Fluorescent tube spilling out of the window.
  mk(g, new THREE.BoxGeometry(2.2, 0.04, 0.06), new THREE.MeshBasicMaterial({ color: 0xf0fff4 }), 0, 1.93, FZ - 0.25, false);
  // Rolled-up shutter, steel counter, trim.
  const sh = mk(g, new THREE.CylinderGeometry(0.1, 0.1, W - 0.6, 14), M.steel, 0, 1.92, FZ + 0.08); sh.rotation.z = Math.PI / 2;
  mk(g, new THREE.BoxGeometry(W - 0.4, 0.045, 0.42), M.steel, 0, 1.06, FZ + 0.17);
  mk(g, new THREE.BoxGeometry(W + 0.02, 0.12, 0.02), M.trim, 0, 0.06, FZ + 0.005);
  // Awning: flat sheet metal on two brackets.
  const aw = mk(g, new THREE.BoxGeometry(W + 0.2, 0.04, 0.7), M.trim, 0, 2.2, FZ + 0.3); aw.rotation.x = 0.18;
  // Counter clutter: napkins, mustard, a paper tray for the corn dog.
  mk(g, new THREE.BoxGeometry(0.14, 0.16, 0.1), M.steel, 0.5, 1.16, FZ + 0.15);
  mk(g, new THREE.CylinderGeometry(0.03, 0.035, 0.18, 10), M.mustard, 0.75, 1.17, FZ + 0.2);
  mk(g, new THREE.BoxGeometry(0.3, 0.025, 0.12), M.paint, -0.3, 1.095, FZ + 0.22);
  // Lightbox sign on the roof.
  const signTex = canvasTex(512, 128, (c) => {
    c.fillStyle = "#b8261c"; c.fillRect(0, 0, 512, 128);
    c.fillStyle = "#fff6e0"; c.font = "800 92px Arial, Helvetica, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
    c.fillText("SNACKS", 256, 68);
  });
  const signMat = new THREE.MeshStandardMaterial({ map: signTex, emissiveMap: signTex, emissive: 0xffffff, emissiveIntensity: 0.9, roughness: 0.4 });
  const sign = mk(g, new THREE.BoxGeometry(2.0, 0.5, 0.14), [M.dark, M.dark, M.dark, M.dark, signMat, M.dark] as unknown as THREE.Material, 0, H + 0.36, FZ - 0.4);
  sign.castShadow = false;
  for (const s of [-1, 1]) mk(g, new THREE.BoxGeometry(0.04, 0.2, 0.04), M.steel, s * 0.8, H + 0.05, FZ - 0.4);
  // The corn dog, on its tray.
  const dog = new THREE.Group();
  mk(dog, cap(0.032, 0.13), M.batter, 0, 0, 0).rotation.z = Math.PI / 2;
  mk(dog, new THREE.CylinderGeometry(0.006, 0.006, 0.14, 6), M.stick, 0.13, 0, 0).rotation.z = Math.PI / 2;
  dog.position.set(-0.3, 1.13, FZ + 0.22);
  dog.userData.home = dog.position.clone();
  g.add(dog);
  return { group: g, cornDog: dog, counterTop: COUNTER.y, pose: () => {} };
}

// ---------- set dressing ----------
function pavementTex() {
  const t = canvasTex(512, 512, (c) => {
    const img = c.createImageData(512, 512);
    for (let i = 0; i < 512 * 512; i++) { const v = 128 + (hash(i * 0.731) - 0.5) * 40 + (hash(Math.floor(i / 2048) * 3.1) - 0.5) * 10; img.data[i * 4] = v; img.data[i * 4 + 1] = v - 2; img.data[i * 4 + 2] = v - 6; img.data[i * 4 + 3] = 255; }
    c.putImageData(img, 0, 0);
    c.fillStyle = "rgba(40,38,36,0.55)";
    for (let k = 0; k <= 4; k++) { c.fillRect(k * 128 - 2, 0, 4, 512); c.fillRect(0, k * 128 - 2, 512, 4); }
    for (let i = 0; i < 28; i++) { // stains and gum
      c.fillStyle = `rgba(30,28,25,${0.08 + hash(i + 5) * 0.12})`;
      c.beginPath(); c.ellipse(hash(i) * 512, hash(i + 9) * 512, 6 + hash(i + 2) * 40, 4 + hash(i + 3) * 24, hash(i + 4) * 3, 0, TAU); c.fill();
    }
  }, true);
  t.repeat.set(10, 10);
  t.anisotropy = 4;
  return t;
}
function dressing(scene: THREE.Scene) {
  const pav = pavementTex();
  const ground = mk(scene, new THREE.PlaneGeometry(20, 20), new THREE.MeshStandardMaterial({ map: pav, roughness: 0.95, color: 0x8a8880 }), 0, 0, 0);
  ground.rotation.x = -Math.PI / 2; ground.castShadow = false;
  // Grass and hedge behind the pavement.
  const grass = mk(scene, new THREE.PlaneGeometry(40, 20), new THREE.MeshStandardMaterial({ color: 0x3d4a2c, roughness: 1, map: noiseTex([170, 170, 170], 120) }), 0, 0.005, -13.5, false);
  grass.rotation.x = -Math.PI / 2; grass.receiveShadow = true;
  const curb = mk(scene, new THREE.BoxGeometry(40, 0.12, 0.2), std(0xa8a69c, 0.9), 0, 0.06, -3.5); curb.castShadow = false;
  for (let i = 0; i < 9; i++) {
    const hx = -9 + i * 2.4 + hash(i) * 0.6;
    mk(scene, S(1, 12, 8), std(0x26321e, 1, 0, furTex), hx, 0.5, -4.6 - hash(i + 3) * 0.4).scale.set(1.4, 0.8 + hash(i + 7) * 0.3, 0.8);
  }
  // Lamp post (lit, casting the main shadow).
  const lamp = new THREE.Group();
  const pole = std(0x2a2d2c, 0.5, 0.7);
  mk(lamp, new THREE.CylinderGeometry(0.06, 0.09, 4.2, 10), pole, 0, 2.1, 0);
  mk(lamp, new THREE.CylinderGeometry(0.16, 0.16, 0.3, 10), pole, 0, 0.15, 0);
  const arm = mk(lamp, new THREE.BoxGeometry(0.7, 0.05, 0.06), pole, 0.32, 4.15, 0); arm.castShadow = false;
  mk(lamp, new THREE.CylinderGeometry(0.1, 0.22, 0.18, 12), pole, 0.62, 4.08, 0);
  mk(lamp, new THREE.CylinderGeometry(0.18, 0.18, 0.02, 12), new THREE.MeshBasicMaterial({ color: 0xffe2b0 }), 0.62, 3.98, 0, false);
  lamp.position.set(-2.9, 0, -1.6);
  scene.add(lamp);
  const spot = new THREE.SpotLight(0xffd29a, 70, 16, 1.0, 0.55, 1.5);
  spot.position.set(-2.28, 3.95, -1.6);
  spot.target.position.set(-0.6, 0, 0.6);
  spot.castShadow = true;
  spot.shadow.mapSize.set(1024, 1024);
  spot.shadow.bias = -0.0004;
  spot.shadow.radius = 3;
  scene.add(spot, spot.target);
  // Bench.
  const bench = new THREE.Group();
  const wood = std(0x5a4632, 0.85);
  for (let i = 0; i < 3; i++) mk(bench, new THREE.BoxGeometry(1.6, 0.04, 0.12), wood, 0, 0.45, -0.15 + i * 0.15);
  for (let i = 0; i < 2; i++) mk(bench, new THREE.BoxGeometry(1.6, 0.1, 0.03), wood, 0, 0.65 + i * 0.14, -0.26).rotation.x = -0.15;
  for (const s of [-1, 1]) { mk(bench, new THREE.BoxGeometry(0.05, 0.45, 0.45), pole, s * 0.7, 0.22, -0.05); mk(bench, new THREE.BoxGeometry(0.05, 0.5, 0.05), pole, s * 0.7, 0.65, -0.28); }
  bench.position.set(3.4, 0, -1.4);
  scene.add(bench);
  // Litter bin.
  const bin = new THREE.Group();
  mk(bin, new THREE.CylinderGeometry(0.27, 0.24, 0.85, 16, 1, true), std(0x2f3d33, 0.6, 0.6), 0, 0.425, 0);
  mk(bin, new THREE.CylinderGeometry(0.29, 0.29, 0.06, 16), std(0x222a24, 0.5, 0.6), 0, 0.86, 0);
  mk(bin, new THREE.CylinderGeometry(0.25, 0.25, 0.02, 12), M.dark, 0, 0.1, 0);
  bin.position.set(1.95, 0, -0.25);
  scene.add(bin);
  // A dropped cup on the pavement.
  mk(scene, new THREE.CylinderGeometry(0.04, 0.03, 0.1, 10), std(0xd8d8d0, 0.6), 2.4, 0.04, 0.7).rotation.z = Math.PI / 2;
}

// ---------- camera, OSD and post ----------
const BASE_FOV = 46;
const CAM_POS = new THREE.Vector3(-3.5, 4.4, 5.6);
const AIM = new THREE.Vector3(0.15, 1.15, 0.1);
const ZOOM_AIM = new THREE.Vector3(-0.1, 1.15, 0.35);
const U = {
  tDiffuse: { value: null as THREE.Texture | null },
  tOverlay: { value: null as THREE.Texture | null },
  vres: { value: new THREE.Vector2(640, 360) },
  aspect: { value: 16 / 9 },
  frame: { value: 0 },
  expo: { value: 1 },
};
let osd: { canvas: HTMLCanvasElement; tex: THREE.CanvasTexture; key: string } | null = null;
let lastT = 0;

function drawOSD(t: number) {
  if (!osd) return;
  const c = osd.canvas, g = c.getContext("2d")!;
  const lt = ((t % LOOP) + LOOP) % LOOP;
  const secs = 21 * 3600 + 47 * 60 + 13 + Math.floor(t);
  const hh = String(Math.floor(secs / 3600) % 24).padStart(2, "0"), mm = String(Math.floor(secs / 60) % 60).padStart(2, "0"), ss = String(secs % 60).padStart(2, "0");
  const ff = String(Math.floor((t % 1) * FPS)).padStart(2, "0");
  const rec = Math.floor(t * 2) % 2 === 0;
  const motion = lt > 4.15 && lt < 6.6 && Math.floor(t * 3) % 2 === 0;
  const key = `${hh}${mm}${ss}${ff}${rec}${motion}${c.width}`;
  if (key === osd.key) return;
  osd.key = key;
  const W = c.width, H = c.height;
  g.clearRect(0, 0, W, H);
  const fs = Math.round(Math.max(11, Math.min(W, H * 1.6) * 0.034));
  g.font = `700 ${fs}px "Courier New", Courier, monospace`;
  g.textBaseline = "top";
  const text = (s: string, x: number, y: number, align: CanvasTextAlign, col = "#f2f2ea") => {
    g.textAlign = align;
    g.fillStyle = "rgba(0,0,0,0.85)";
    g.fillText(s, x + 1, y + 1);
    g.fillStyle = col; g.fillText(s, x, y);
  };
  const m = Math.round(fs * 0.9);
  text("REC", W - m, m, "right");
  if (rec) { g.fillStyle = "#e5201b"; g.beginPath(); g.arc(W - m - fs * 2.4, m + fs * 0.5, fs * 0.38, 0, TAU); g.fill(); }
  text("10-17-2026 SAT", W - m, m + fs * 1.3, "right");
  text(`${hh}:${mm}:${ss}:${ff}`, W - m, m + fs * 2.5, "right");
  text("CAM 03  SNACK STAND", m, H - m - fs, "left");
  if (motion) text("MOTION", W - m, H - m - fs, "right", "#ffd84a");
  osd.tex.needsUpdate = true;
}

const cctvShader = {
  uniforms: U,
  vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform sampler2D tOverlay; uniform vec2 vres; uniform float aspect; uniform float frame; uniform float expo;
    varying vec2 vUv;
    float h(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
    // Wide-angle barrel distortion: the long axis fits exactly, corners fall off into black.
    vec2 barrel(vec2 uv, float k){
      vec2 p = uv * 2.0 - 1.0;
      vec2 q = p * vec2(aspect, 1.0) / max(aspect, 1.0);
      float r2 = dot(q, q);
      p *= (1.0 + k * r2) / (1.0 + k);
      return p * 0.5 + 0.5;
    }
    vec3 tap(vec2 uv){
      float k = 0.2;
      vec2 a = barrel(uv, k + 0.012), b = barrel(uv, k), c = barrel(uv, k - 0.012);
      vec3 col = vec3(texture2D(tDiffuse, a).r, texture2D(tDiffuse, b).g, texture2D(tDiffuse, c).b);
      vec2 e = step(vec2(0.0), b) * step(b, vec2(1.0));
      return col * e.x * e.y;
    }
    vec3 vpx(vec2 px){ return tap((px + 0.5) / vres); }
    void main(){
      vec2 px = floor(vUv * vres);
      float odd = mod(px.y, 2.0);
      // Interlace: odd fields sit half a pixel over and are a touch darker.
      vec2 spx = px + vec2(odd * 0.5 - 0.25, 0.0);
      vec3 c = (vpx(spx) * 2.0 + vpx(spx + vec2(1.0, 0.0))) / 3.0;
      // Compression: 8x8 blocks, luma pulled toward the block average, chroma per block.
      vec2 b = floor(px / 8.0) * 8.0;
      vec3 dc = (vpx(b + vec2(2.0, 2.0)) + vpx(b + vec2(6.0, 2.0)) + vpx(b + vec2(2.0, 6.0)) + vpx(b + vec2(6.0, 6.0))) * 0.25;
      float Y = dot(c, vec3(0.299, 0.587, 0.114));
      float dY = dot(dc, vec3(0.299, 0.587, 0.114));
      Y = mix(dY, Y, 0.72);
      Y = floor(Y * 34.0 + h(b + frame) * 0.6) / 34.0; // banding
      float cb = (dc.b - dY) * 0.8, cr = (dc.r - dY) * 0.8;
      vec3 col = vec3(Y + cr, 0.0, Y + cb);
      col.g = (Y - 0.299 * col.r - 0.114 * col.b) / 0.587;
      // Auto exposure, washed-out blacks, low saturation, green/blue sensor cast.
      col *= expo;
      float L = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(vec3(L), col, 0.5);
      col = col * 0.84 + 0.075;
      col *= vec3(0.86, 1.02, 0.98);
      col += vec3(0.0, 0.012, 0.03);
      // Sensor noise, a rolling hum bar, scanlines, vignette.
      col += (h(px + frame * 17.0) - 0.5) * 0.09;
      col *= 0.97 + 0.03 * sin(vUv.y * 9.0 - frame * 0.35);
      col *= 0.9 + 0.1 * odd;
      vec2 v = vUv - 0.5;
      col *= 1.0 - dot(v, v) * 0.7;
      vec4 o = texture2D(tOverlay, vUv);
      col = mix(col, o.rgb, o.a);
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }`,
};

export const cctv: SampleStyle = {
  id: "cctv", name: "Found footage: security camera", fov: BASE_FOV,
  setup(scene, renderer) {
    renderer.toneMapping = THREE.AgXToneMapping;
    renderer.toneMappingExposure = 1.25;
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.35;
    scene.background = new THREE.Color(0x10141a);
    scene.fog = new THREE.Fog(0x161b22, 9, 22);
    scene.add(new THREE.HemisphereLight(0x8aa0c0, 0x2a2620, 0.6));
    const moon = new THREE.DirectionalLight(0xa8b8d8, 0.35);
    moon.position.set(4, 8, 3);
    scene.add(moon);
    // Fluorescent spill from the kiosk window onto the pavement.
    const spill = new THREE.PointLight(0xe8fff0, 9, 6, 1.4);
    spill.position.set(0, 1.8, -0.45);
    scene.add(spill);
    dressing(scene);
  },
  raccoon, guard, stand,
  quantize: (t) => Math.floor(t * FPS) / FPS,
  frame(t, scene, camera) {
    const lt = ((t % LOOP) + LOOP) % LOOP;
    // Fixed camera; the PTZ auto-tracker punches in when the guard shouts and
    // backs out as the chase leaves the frame. It moves in coarse steps.
    const zin = sm(seg(lt, 4.62, 4.9)), zout = sm(seg(lt, 5.5, 5.9));
    const z = Math.round((zin - zout * 0.85) * 6) / 6;
    const portrait = camera.aspect < 1;
    const aim = tmpV.copy(AIM).lerp(ZOOM_AIM, z);
    if (portrait) aim.add(new THREE.Vector3(0.35, -0.2, 0)); // tall screens: centre on the action
    camera.position.copy(CAM_POS);
    camera.lookAt(aim);
    const fov0 = portrait ? 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(BASE_FOV * 0.86)) / Math.max(camera.aspect, 0.5) * 0.72) * THREE.MathUtils.RAD2DEG : BASE_FOV;
    camera.fov = fov0 / (1 + 0.28 * z);
    camera.updateProjectionMatrix();
    // Auto-exposure hunts after each zoom step and breathes a little all the time.
    const pump = Math.exp(-Math.max(0, lt - 4.9) * 4) * (lt > 4.62 ? 0.28 : 0) - Math.exp(-Math.max(0, lt - 5.9) * 3) * (lt > 5.5 ? 0.15 : 0);
    U.expo.value = 1 + Math.sin(t * 0.9) * 0.05 + pump;
    U.frame.value = Math.floor(t * FPS);
    // "?" and "!" ride on the guard's head.
    scene.children.forEach((o) => { if ((o as THREE.Sprite).isSprite && o.visible) o.position.copy(guardHead).add(new THREE.Vector3(0, 0.62, 0)); });
    lastT = t;
    drawOSD(t);
  },
  post(renderer, scene, camera) {
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
    const comp = new EffectComposer(renderer, rt);
    comp.addPass(new RenderPass(scene, camera));
    comp.addPass(new OutputPass());
    const pass = new ShaderPass(cctvShader);
    pass.uniforms = U as unknown as typeof pass.uniforms;
    (pass.material as THREE.ShaderMaterial).uniforms = U;
    comp.addPass(pass);
    const canvas = document.createElement("canvas");
    const tex = new THREE.CanvasTexture(canvas);
    tex.minFilter = tex.magFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    osd = { canvas, tex, key: "" };
    U.tOverlay.value = tex;
    return {
      render: () => comp.render(),
      setSize: (w, h) => {
        comp.setPixelRatio(1);
        comp.setSize(w, h);
        const s = 360 / Math.min(w, h);
        U.vres.value.set(Math.round(w * s), Math.round(h * s));
        U.aspect.value = w / h;
        canvas.width = U.vres.value.x; canvas.height = U.vres.value.y;
        osd!.key = "";
        drawOSD(lastT);
      },
    };
  },
  // Video analytics tags rather than cartoon marks: a yellow query box, then a red alarm box.
  mark(g, ch) {
    g.clearRect(0, 0, 128, 128);
    const col = ch === "?" ? "#ffd84a" : "#ff3b30";
    g.strokeStyle = col; g.lineWidth = 6;
    g.strokeRect(14, 14, 100, 100);
    g.fillStyle = ch === "?" ? "rgba(255,216,74,0.18)" : "rgba(255,59,48,0.3)";
    g.fillRect(14, 14, 100, 100);
    g.fillStyle = col;
    g.font = "700 84px 'Courier New', Courier, monospace";
    g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText(ch, 64, 70);
  },
};
