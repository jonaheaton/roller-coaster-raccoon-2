// SQUISHY PHYSICS COMEDY (Fall Guys / Gang Beasts spirit): soft jelly-bean bodies
// with simple faces in bright candy colours, a glossy clear-coated jelly material
// under soft studio light, on a pastel inflatable playground. The motion is the
// point: every body is a set of damped springs driven by its own velocity and
// acceleration, so it squashes on landing and wobbles back, stretches in the air,
// and leans past its target when it stops. Ears, tail and arms are floppy spring
// chains that lag behind. The guard flails on the lunge, trips and faceplants.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { Pose, SampleStyle, StandRig } from "./types";
import { mk, pivot, canvasTex } from "./kit";

const LOOP = 7;
const seg = (t: number, a: number, b: number) => Math.min(1, Math.max(0, (t - a) / (b - a)));
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
/** A damped wobble that starts at time 0 (for one-off impacts). */
const wob = (tau: number, amp: number, freq: number, decay: number) => (tau < 0 ? 0 : amp * Math.exp(-decay * tau) * Math.cos(freq * tau));

// ---------- springs ----------
class Spring {
  x = 0; v = 0;
  constructor(public k: number, public c: number, public lo = -Infinity, public hi = Infinity) {}
  step(target: number, dt: number) {
    const n = Math.max(1, Math.ceil(dt * 120));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      this.v += (-this.k * (this.x - target) - this.c * this.v) * h;
      this.x += this.v * h;
      if (this.x < this.lo) { this.x = this.lo; if (this.v < 0) this.v *= -0.3; }
      if (this.x > this.hi) { this.x = this.hi; if (this.v > 0) this.v *= -0.3; }
    }
  }
  kick(dv: number) { this.v += dv; }
  reset(x = 0) { this.x = x; this.v = 0; }
}

/** Tracks a body's motion between frames: local-frame velocity change and yaw rate. */
class Mover {
  lastT = NaN;
  prev = new THREE.Vector3();
  pv = new THREE.Vector3();
  pyaw = 0;
  primed = 0;
  springs: Spring[] = [];
  dv = new THREE.Vector3(); // change in velocity this frame, in the body's local frame
  v = new THREE.Vector3(); // velocity, local frame
  dyaw = 0; // yaw rate
  dt = 0;
  /** Returns false when nothing should be integrated (same frame, or a time jump). */
  update(pos: THREE.Vector3, yaw: number, t: number) {
    const dt = t - this.lastT;
    this.lastT = t;
    this.dv.set(0, 0, 0); this.dyaw = 0; this.dt = 0;
    if (!(dt > 0)) { if (dt === 0) return false; } // same frame: keep state
    if (!(dt > 0) || dt > 0.25 || pos.distanceTo(this.prev) > 1.2) { // jump: start fresh
      this.springs.forEach((s) => s.reset());
      this.prev.copy(pos); this.pv.set(0, 0, 0); this.pyaw = yaw; this.primed = 0;
      return false;
    }
    const vw = pos.clone().sub(this.prev).divideScalar(dt);
    const c = Math.cos(-yaw), s = Math.sin(-yaw);
    const vl = new THREE.Vector3(vw.x * c + vw.z * s, vw.y, -vw.x * s + vw.z * c);
    if (this.primed) this.dv.copy(vl).sub(this.pv);
    let dy = yaw - this.pyaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    this.dyaw = this.primed ? dy / dt : 0;
    this.v.copy(vl);
    this.pv.copy(vl); this.prev.copy(pos); this.pyaw = yaw; this.primed = 1; this.dt = dt;
    return true;
  }
  sp(k: number, c: number, lo?: number, hi?: number) { const s = new Spring(k, c, lo, hi); this.springs.push(s); return s; }
}

// ---------- materials ----------
const cache = new Map<string, THREE.Material>();
/** Glossy jelly: soft diffuse with a clear coat and a little sheen. */
const jelly = (c: number, gloss = 1) => {
  const key = `j${c}-${gloss}`;
  if (!cache.has(key)) cache.set(key, new THREE.MeshPhysicalMaterial({
    color: c, roughness: 0.42, metalness: 0, clearcoat: gloss, clearcoatRoughness: 0.12,
    sheen: 0.4, sheenColor: new THREE.Color(0xffffff), sheenRoughness: 0.5,
  }));
  return cache.get(key)!;
};
const flat = (c: number) => {
  const key = `f${c}`;
  if (!cache.has(key)) cache.set(key, new THREE.MeshBasicMaterial({ color: c }));
  return cache.get(key)!;
};
const S = (r: number, w = 28, h = 20) => new THREE.SphereGeometry(r, w, h);
const cap = (r: number, l: number) => new THREE.CapsuleGeometry(r, l, 8, 20);
const box = (w: number, h: number, d: number, r: number) => new RoundedBoxGeometry(w, h, d, 4, r);

const C = {
  grey: 0x9796ad, greyDark: 0x625f78, mask: 0x3b3550, cream: 0xfff3e6, pink: 0xff8fb1, ink: 0x1c1726,
  navy: 0x2f4fb0, navyDark: 0x22398a, shirt: 0x9fc4ff, skin: 0xffc29c, blush: 0xff8f8f, gold: 0xffc93c, brow: 0x5a3a2a,
  mint: 0x7fe0c0, lemon: 0xffe066, bubble: 0xff6fa8, lilac: 0xc6a8ff, sky: 0x8fd3ff, orange: 0xff9a4d,
  mustard: 0xe89a2c, stick: 0xd9a066,
};

/** Big glossy cartoon eye: white ball, black pupil, a highlight. Returns the eye pivot. */
function eye(parent: THREE.Object3D, x: number, y: number, z: number, r: number, rotY: number) {
  const e = pivot(parent, x, y, z);
  e.rotation.y = rotY;
  mk(e, S(r, 20, 14), jelly(0xffffff), 0, 0, 0, false).scale.set(1, 1.15, 0.6);
  mk(e, S(r * 0.55, 16, 12), flat(C.ink), 0, -r * 0.05, r * 0.38, false).scale.set(1, 1.15, 0.5);
  mk(e, S(r * 0.18, 8, 6), flat(0xffffff), r * 0.18, r * 0.25, r * 0.62, false);
  return e;
}

// ---------- raccoon ----------
function raccoon() {
  const root = new THREE.Group();
  root.scale.setScalar(1.2);
  const body = pivot(root); // squash pivot at the feet
  const bean = mk(body, cap(0.3, 0.36), jelly(C.grey), 0, 0.42, -0.04);
  bean.rotation.x = Math.PI / 2 - 0.25; // a jelly bean lying slightly nose-up
  mk(body, S(0.24), jelly(C.cream), 0, 0.36, 0.14).scale.set(1, 0.85, 0.75); // tummy

  const neck = pivot(body, 0, 0.62, 0.22);
  const head = pivot(neck, 0, 0.14, 0.06);
  mk(head, S(0.3), jelly(C.grey), 0, 0, 0).scale.set(1.15, 0.95, 0.95);
  const mask = mk(head, S(0.2), jelly(C.mask), 0, 0.03, 0.13);
  mask.scale.set(1.55, 0.6, 0.9);
  mk(head, S(0.14), jelly(C.cream), 0, -0.1, 0.2).scale.set(1.15, 0.75, 1); // muzzle
  mk(head, S(0.05), jelly(C.ink), 0, -0.06, 0.34, false).scale.set(1.3, 0.9, 1); // nose
  mk(head, S(0.07), jelly(C.cream), 0, 0.17, 0.2).scale.set(2.2, 0.5, 0.6); // white brow stripe
  const eyes = [eye(head, -0.11, 0.05, 0.27, 0.075, -0.25), eye(head, 0.11, 0.05, 0.27, 0.075, 0.25)];
  for (const s of [-1, 1]) mk(head, S(0.04, 10, 8), jelly(C.pink), s * 0.2, -0.08, 0.2, false).scale.set(1, 0.6, 0.5);
  const ears: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    const e = pivot(head, s * 0.19, 0.2, -0.04);
    e.rotation.z = -s * 0.35;
    mk(e, S(0.1), jelly(C.grey), 0, 0.08, 0).scale.set(1, 1.2, 0.55);
    mk(e, S(0.06), jelly(C.pink), 0, 0.08, 0.04).scale.set(1, 1.2, 0.4);
    ears.push(e);
  }
  const mouth = pivot(head, 0, -0.17, 0.32);

  const legs: THREE.Group[] = [];
  for (const [x, z] of [[-0.17, 0.18], [0.17, 0.18], [-0.16, -0.26], [0.16, -0.26]]) {
    const l = pivot(body, x, 0.26, z);
    mk(l, cap(0.075, 0.12), jelly(C.greyDark), 0, -0.13, 0);
    mk(l, S(0.085, 14, 10), jelly(C.mask), 0, -0.22, 0.03).scale.set(1, 0.6, 1.2);
    legs.push(l);
  }
  // Tail: a chain of fat jelly rings, each a child of the one before.
  const tail: THREE.Group[] = [];
  let par: THREE.Object3D = pivot(body, 0, 0.48, -0.42);
  for (let i = 0; i < 5; i++) {
    const sg = pivot(par, 0, 0, i === 0 ? 0 : -0.14);
    mk(sg, S(0.13 - i * 0.012, 18, 14), jelly(i % 2 ? C.mask : C.grey), 0, 0, -0.07).scale.set(1, 1, 1.2);
    tail.push(sg);
    par = sg;
  }

  const m = new Mover();
  const sq = m.sp(220, 6, -0.42, 0.45);
  const pitch = m.sp(120, 5, -0.6, 0.7);
  const roll = m.sp(120, 5, -0.5, 0.5);
  const hPitch = m.sp(160, 6, -0.8, 0.8);
  const hYaw = m.sp(140, 7);
  const earS = [m.sp(90, 3, -1.2, 1.0), m.sp(90, 3, -1.2, 1.0)];
  const earR = [m.sp(70, 3), m.sp(70, 3)];
  const legS = legs.map(() => m.sp(400, 16));
  const tY = tail.map((_, i) => m.sp(70 - i * 9, 3.2));
  const tX = tail.map((_, i) => m.sp(70 - i * 9, 3.2));
  const eyeS = m.sp(250, 9);
  const drive = new THREE.Vector3();

  function pose(p: Pose, t: number) {
    const lt = ((t % LOOP) + LOOP) % LOOP;
    root.position.set(p.x, p.y, p.z);
    root.rotation.y = p.facing;
    const c = p.cycle * Math.PI * 2;
    // Analytic drive: tiptoe bounces, bounding gallop, a dip when it grabs the snack.
    let bob = 0;
    if (p.gait === "sneak") bob = Math.abs(Math.sin(c * 2)) * 0.07;
    if (p.gait === "run") bob = Math.abs(Math.sin(c * 2)) * 0.13;
    bob -= 0.1 * Math.sin(Math.PI * seg(lt, 3.72, 3.92)); // chomp
    const crouching = p.gait === "sneak" || (p.gait === "idle" && p.y < 0.01 && lt > 2.1 && lt < 3.05);
    drive.set(p.x, p.y + bob, p.z);
    const live = m.update(drive, p.facing, t);
    const dt = m.dt;
    if (live) {
      const dv = m.dv;
      sq.kick(-dv.y * 1.15);
      pitch.kick(-dv.z * 2.4 - dv.y * 0.25);
      roll.kick(dv.x * 2.0 + m.dyaw * m.v.z * 0.02);
      hPitch.kick(dv.y * 1.6 - dv.z * 1.2);
      earS.forEach((e) => e.kick(dv.y * 4 + dv.z * 3));
      earR.forEach((e, i) => e.kick((i ? -1 : 1) * dv.y * 2 - dv.x * 3 - m.dyaw * 0.05));
      tX.forEach((s, i) => s.kick(-dv.y * (2.2 + i * 0.6) + dv.z * 1.2));
      tY.forEach((s, i) => s.kick(-dv.x * 2 - m.dyaw * (0.1 + i * 0.05)));
      if (lt > 3.85 && lt - dt <= 3.85) eyeS.kick(9); // eyes pop at the grab
      const airborne = p.gait === "hop";
      const stretch = airborne ? clamp(Math.abs(m.v.y) * 0.07, 0, 0.3) : 0;
      sq.step((crouching ? -0.16 : 0) + stretch, dt);
      pitch.step(p.gait === "run" ? 0.3 : p.gait === "sneak" ? 0.12 : airborne ? clamp(-m.v.y * 0.12, -0.4, 0.4) : 0, dt);
      roll.step(p.gait === "sneak" ? Math.sin(c * 2) * 0.12 : 0, dt);
      hPitch.step(p.gait === "sneak" ? 0.18 : 0, dt);
      hYaw.step(p.look, dt);
      earS.forEach((e) => e.step(p.gait === "run" ? -0.8 : p.gait === "sneak" ? -0.45 : 0, dt));
      earR.forEach((e) => e.step(0, dt));
      legs.forEach((l, i) => {
        const ph = i === 0 || i === 3 ? 0 : Math.PI;
        const sw = p.gait === "run" ? 1.1 : p.gait === "sneak" ? 0.6 : 0;
        const tgt = sw ? Math.sin(c + ph) * sw : airborne ? (p.hop < 0.5 ? -0.9 : 0.7) * (i < 2 ? 1 : -1) : 0;
        legS[i].step(tgt, dt);
      });
      tail.forEach((_, i) => {
        const wag = i === 0 ? (p.gait === "idle" ? Math.sin(t * 2.4) * 0.35 : p.gait === "sneak" ? Math.sin(c) * 0.3 : 0) : tY[i - 1].x * 0.8;
        tY[i].step(wag, dt);
        tX[i].step(i === 0 ? (p.gait === "run" ? -0.1 : -0.6) : 0.16 + tX[i - 1].x * 0.25, dt);
      });
      eyeS.step(lt > 4.1 && lt < 5.0 ? 0.35 : 0, dt);
    }
    // Apply: volume-preserving squash and stretch, leans, floppy chains.
    const s = sq.x;
    const w = 1 / Math.sqrt(1 + s);
    body.position.y = bob;
    body.scale.set(w, 1 + s, w);
    body.rotation.set(pitch.x, 0, roll.x);
    neck.rotation.x = hPitch.x;
    head.rotation.y = hYaw.x;
    head.scale.set(1 + s * -0.3, 1 + s * 0.4, 1 + s * -0.3);
    ears.forEach((e, i) => { e.rotation.x = earS[i].x; e.rotation.z = (i ? 1 : -1) * -0.35 + earR[i].x; });
    legs.forEach((l, i) => { l.rotation.x = legS[i].x; });
    tail.forEach((sg, i) => { sg.rotation.y = tY[i].x; sg.rotation.x = tX[i].x; });
    eyes.forEach((e) => e.scale.setScalar(1 + eyeS.x));
  }
  return { group: root, mouth, pose };
}

// ---------- guard ----------
function guard() {
  const root = new THREE.Group();
  root.scale.setScalar(0.9);
  const trip = pivot(root); // falls forward about the feet
  const body = pivot(trip); // squash pivot
  // Bean body in uniform navy, with a shirt bib, belt and badge.
  mk(body, cap(0.42, 0.66), jelly(C.navy), 0, 1.0, 0);
  mk(body, S(0.2), jelly(C.shirt), 0, 1.18, 0.3).scale.set(1, 1.1, 0.5);
  mk(body, S(0.06, 10, 8), jelly(0xd8404f), 0, 1.12, 0.39, false).scale.set(0.8, 1.6, 0.5); // tie
  mk(body, new THREE.TorusGeometry(0.415, 0.045, 10, 40), jelly(C.ink), 0, 0.78, 0).rotation.x = Math.PI / 2;
  mk(body, S(0.05, 12, 8), jelly(C.gold), 0, 0.78, 0.45, false).scale.set(1.3, 1, 0.5); // buckle
  const badge = mk(body, new THREE.CylinderGeometry(0.06, 0.06, 0.03, 6), jelly(C.gold), -0.22, 1.12, 0.35, false);
  badge.rotation.set(Math.PI / 2, 0, 0); badge.lookAt(-0.6, 1.12, 1.4);

  // The "head" is a pivot about the bean's axis: the face slides around the bean when he looks.
  const head = pivot(body, 0, 0, 0);
  const face = mk(head, S(0.3), jelly(C.skin), 0, 1.42, 0.2);
  face.scale.set(1.15, 0.95, 0.75);
  const eyes = [eye(head, -0.12, 1.48, 0.4, 0.085, -0.25), eye(head, 0.12, 1.48, 0.4, 0.085, 0.25)];
  const brows: THREE.Mesh[] = [];
  for (const s of [-1, 1]) {
    const b = mk(head, cap(0.025, 0.1), jelly(C.brow), s * 0.12, 1.6, 0.4, false);
    b.rotation.z = Math.PI / 2;
    b.userData.restY = 1.6;
    brows.push(b);
  }
  mk(head, S(0.055, 12, 10), jelly(0xf59a7a), 0, 1.38, 0.45, false); // nose
  const stache = mk(head, cap(0.04, 0.16), jelly(C.brow), 0, 1.32, 0.43, false);
  stache.rotation.z = Math.PI / 2;
  for (const s of [-1, 1]) mk(head, S(0.05, 10, 8), jelly(C.blush), s * 0.21, 1.36, 0.36, false).scale.set(1, 0.6, 0.4);
  const hat = pivot(head, 0, 1.76, 0);
  mk(hat, new THREE.CylinderGeometry(0.33, 0.36, 0.2, 28), jelly(C.navyDark), 0, 0.06, 0);
  mk(hat, S(0.33, 24, 10, ), jelly(C.navyDark), 0, 0.15, 0).scale.set(1, 0.25, 1);
  mk(hat, box(0.46, 0.05, 0.26, 0.024), jelly(C.ink), 0, -0.03, 0.3).rotation.x = 0.15;
  mk(hat, S(0.06, 12, 8), jelly(C.gold), 0, 0.1, 0.33, false).scale.set(1, 1, 0.4);

  const legs: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    const l = pivot(body, s * 0.18, 0.38, 0);
    mk(l, cap(0.11, 0.14), jelly(C.navyDark), 0, -0.14, 0);
    mk(l, S(0.13, 16, 12), jelly(C.ink), 0, -0.3, 0.06).scale.set(1, 0.6, 1.4);
    legs.push(l);
  }
  // Floppy arms: shoulder -> elbow -> mitten, each joint a spring.
  const arms: { up: THREE.Group; low: THREE.Group }[] = [];
  for (const s of [-1, 1]) {
    const up = pivot(body, s * 0.42, 1.2, 0);
    mk(up, cap(0.1, 0.16), jelly(C.navy), 0, -0.14, 0);
    const low = pivot(up, 0, -0.28, 0);
    mk(low, cap(0.09, 0.12), jelly(C.navy), 0, -0.1, 0);
    mk(low, S(0.12, 16, 12), jelly(0xffffff), 0, -0.25, 0); // big white glove
    arms.push({ up, low });
  }

  const m = new Mover();
  const sq = m.sp(160, 5, -0.4, 0.4);
  const pitch = m.sp(90, 4.5, -0.7, 0.8);
  const roll = m.sp(90, 4, -0.5, 0.5);
  const yaw = m.sp(130, 6);
  const hatY = m.sp(120, 4, -0.03, 0.8);
  const hatTilt = m.sp(90, 3);
  const eyeS = m.sp(220, 8);
  const legS = legs.map(() => m.sp(350, 14));
  const armX = arms.map(() => m.sp(110, 4.5));
  const armZ = arms.map(() => m.sp(110, 4.5));
  const lowX = arms.map(() => m.sp(80, 3.5));
  const drive = new THREE.Vector3();
  const TRIP = 5.78, FALL = 0.3;

  function pose(p: Pose, t: number) {
    const lt = ((t % LOOP) + LOOP) % LOOP;
    const after = lt >= 6.4;
    const facing = after ? -Math.PI / 2 - 0.15 : p.facing;
    root.position.set(p.x, 0, p.z);
    root.rotation.y = facing;
    const c = p.cycle * Math.PI * 2;
    const walking = p.gait === "walk", lunging = p.gait === "lunge" && lt < TRIP;
    // Trip and faceplant: accelerate over, smack, one bounce, settle.
    const tf = lt - TRIP;
    let fall = 0;
    if (tf > 0) {
      if (tf < FALL) fall = 1.52 * (tf / FALL) ** 2;
      else { const b = tf - FALL; fall = 1.52 - 0.3 * Math.exp(-4.5 * b) * Math.abs(Math.sin(b * 10)); }
    }
    trip.rotation.x = fall;
    const tripping = tf > 0;
    // Analytic drive: waddle steps, the take's hop, scrambling run.
    let bob = 0;
    if (walking) bob = Math.abs(Math.sin(c * 2)) * 0.07;
    if (lunging) bob = Math.abs(Math.sin(c * 2)) * 0.12;
    if (p.alert === 2 && p.alertAge < 0.42) bob += Math.sin((p.alertAge / 0.42) * Math.PI) * 0.42;
    drive.set(p.x, bob, p.z);
    const live = m.update(drive, facing, t);
    const dt = m.dt;
    if (live) {
      const dv = m.dv;
      const ff = tripping ? 0 : 1;
      sq.kick(-dv.y * 1.0 * ff);
      pitch.kick((-dv.z * 1.8 - dv.y * 0.15) * ff);
      roll.kick(dv.x * 1.6 * ff);
      hatY.kick(-dv.y * 0.35);
      hatTilt.kick(-dv.z * 1.5 + m.dyaw * 0.08);
      arms.forEach((_, i) => {
        armX[i].kick(dv.z * 2.2 + dv.y * 1.2);
        armZ[i].kick((i ? 1 : -1) * dv.y * 2.4 - dv.x * 2 + m.dyaw * 0.15);
        lowX[i].kick(dv.z * 2.5 + dv.y * 1.5);
      });
      if (lt > 4.1 && lt - dt <= 4.1) eyeS.kick(10);
      if (lt > TRIP + FALL && lt - dt <= TRIP + FALL) { // smack: everything floppy flies forward
        hatY.kick(3); hatTilt.kick(8); arms.forEach((_, i) => { armX[i].kick(-14); lowX[i].kick(-10); armZ[i].kick((i ? 1 : -1) * 6); });
        legS.forEach((l) => l.kick(-12));
      }
      const airborne = p.alert === 2 && p.alertAge < 0.42;
      sq.step(airborne ? clamp(Math.abs(m.v.y) * 0.08, 0, 0.25) : 0, dt);
      pitch.step(lunging ? 0.38 : p.gait === "look" ? Math.sin(lt * 2.2) * 0.06 : 0, dt);
      roll.step(walking ? Math.sin(c * 2) * 0.13 : lunging ? Math.sin(c * 2) * 0.16 : 0, dt);
      yaw.step(p.look, dt);
      hatY.step(0, dt);
      hatTilt.step(0, dt);
      eyeS.step(p.alert === 2 ? 0.45 : 0, dt);
      legs.forEach((_, i) => {
        const ph = i * Math.PI;
        const tgt = tripping ? 0.9 + Math.sin(lt * 25 + ph) * 0.3 * Math.exp(-tf * 3) : walking ? Math.sin(c * 2 + ph) * 0.55 : lunging ? Math.sin(c * 2 + ph) * 1.0 : 0;
        legS[i].step(tgt, dt);
      });
      arms.forEach((_, i) => {
        const sd = i ? 1 : -1;
        let x = 0, z = sd * 0.15, lx = -0.1;
        if (walking) { x = Math.sin(c * 2 + i * Math.PI) * 0.5; lx = -0.2; }
        if (p.gait === "look" && p.alert === 1 && i === 1) { x = -2.3; z = 0.25 + Math.sin(lt * 9) * 0.12; lx = -1.6; } // scratching his cap
        if (p.gait === "look" && p.alert === 2) { x = -0.6; z = sd * 1.9; lx = -0.4; } // hands up in shock
        if (lunging) { // windmilling flail
          const ph = lt * 14 + i * 2.1;
          x = -1.6 + Math.sin(ph) * 2.0; z = sd * (1.2 + Math.sin(ph * 0.7 + i) * 0.9); lx = -0.6 + Math.sin(ph + 1) * 0.6;
        }
        if (tripping) { x = -2.9; z = sd * 0.45; lx = -0.1; } // superman splat
        armX[i].step(x, dt); armZ[i].step(z, dt); lowX[i].step(lx, dt);
      });
    }
    // Impact flattening (local z points at the floor once he is down).
    const flatten = wob(lt - TRIP - FALL, -0.32, 17, 4.5);
    const s = sq.x;
    const w = 1 / Math.sqrt(1 + s);
    body.position.y = bob;
    const fz = 1 + flatten, fw = 1 / Math.sqrt(fz);
    body.scale.set(w * fw, (1 + s) * fw, w * fz);
    body.rotation.set(pitch.x, 0, roll.x);
    head.rotation.y = yaw.x;
    hat.position.y = 1.76 + hatY.x;
    hat.rotation.x = hatTilt.x * 0.5;
    hat.rotation.z = hatTilt.x * 0.2;
    const e = 1 + eyeS.x;
    const squint = p.alert === 1 ? 0.55 : 1;
    eyes.forEach((ey) => ey.scale.set(e, e * squint, e));
    brows.forEach((b, i) => {
      b.position.y = b.userData.restY + (p.alert === 2 ? 0.08 : 0) + eyeS.x * 0.05;
      b.rotation.z = Math.PI / 2 + (p.alert === 1 ? (i ? 0.35 : -0.35) : p.alert === 2 ? (i ? -0.25 : 0.25) : 0);
    });
    legs.forEach((l, i) => { l.rotation.x = legS[i].x; });
    arms.forEach((a, i) => { a.up.rotation.set(armX[i].x, 0, armZ[i].x); a.low.rotation.x = lowX[i].x; });
  }
  return { group: root, pose };
}

// ---------- snack stand ----------
function stand(): StandRig {
  const g = new THREE.Group();
  const wobbly = pivot(g); // the whole stand is a little bouncy too
  mk(wobbly, box(3.1, 2.5, 1.2, 0.25), jelly(C.lilac), 0, 1.25, -0.3);
  mk(wobbly, box(3.2, 1.0, 0.9, 0.3), jelly(C.bubble), 0, 0.5, 0.65); // counter
  mk(wobbly, box(3.35, 0.14, 1.0, 0.07), jelly(C.mint), 0, 1.03, 0.65);
  for (let i = 0; i < 2; i++) mk(wobbly, S(0.13, 14, 10), jelly(C.lemon), -1.35 + i * 2.7, 0.5, 1.1).scale.set(1, 1, 0.4); // gumdrop studs
  // Puffy awning: a row of fat pillows in alternating candy colours.
  for (let i = 0; i < 7; i++) {
    const p = mk(wobbly, cap(0.24, 1.0), jelly(i % 2 ? 0xffffff : C.bubble), -1.5 + i * 0.5, 2.5, 0.6);
    p.rotation.x = Math.PI / 2 + 0.3;
  }
  for (const s of [-1, 1]) mk(wobbly, cap(0.07, 1.3), jelly(C.lemon), s * 1.5, 1.75, 1.2);
  const sign = mk(wobbly, new THREE.PlaneGeometry(2.1, 0.62), new THREE.MeshBasicMaterial({ map: canvasTex(512, 152, (c) => {
    c.fillStyle = "#ffffff"; c.beginPath(); c.roundRect(4, 4, 504, 144, 70); c.fill();
    c.fillStyle = "#ffe066"; c.beginPath(); c.roundRect(14, 14, 484, 124, 60); c.fill();
    c.font = "900 92px 'Arial Rounded MT Bold', 'Nunito', system-ui, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
    c.lineJoin = "round"; c.lineWidth = 16; c.strokeStyle = "#ffffff"; c.strokeText("SNACKS", 256, 82);
    c.fillStyle = "#ff4f8b"; c.fillText("SNACKS", 256, 82);
    c.fillStyle = "rgba(255,255,255,0.55)"; c.beginPath(); c.ellipse(150, 42, 80, 10, 0, 0, Math.PI * 2); c.fill();
  }), transparent: true }), 0, 0.52, 1.13, false);
  sign.castShadow = false;
  const dog = new THREE.Group();
  mk(dog, cap(0.07, 0.2), jelly(C.mustard), 0, 0, 0).rotation.z = Math.PI / 2;
  mk(dog, cap(0.016, 0.2), jelly(C.stick), 0.22, 0, 0).rotation.z = Math.PI / 2;
  mk(dog, cap(0.02, 0.16), jelly(0xff5a4d), 0, 0.06, 0, false).rotation.z = Math.PI / 2; // ketchup squiggle
  dog.position.set(-0.6, 1.17, 0.7);
  dog.userData.home = dog.position.clone();
  g.add(dog);
  return {
    group: g, cornDog: dog, counterTop: 1.1,
    pose: (_p, t) => {
      const lt = ((t % LOOP) + LOOP) % LOOP;
      // The raccoon's landing (3.6) and push-off (4.3) make the stand jiggle.
      const s = wob(lt - 3.6, -0.06, 22, 6) + wob(lt - 4.32, -0.04, 22, 6);
      wobbly.scale.set(1 - s * 0.5, 1 + s, 1 - s * 0.5);
    },
  };
}

// ---------- set ----------
function setDressing(scene: THREE.Scene) {
  const ground = mk(scene, new THREE.CircleGeometry(30, 64), jelly(0x9be8c8, 0.2), 0, 0, 0);
  ground.rotation.x = -Math.PI / 2;
  const pad = mk(scene, new THREE.CylinderGeometry(5.6, 5.8, 0.12, 64), jelly(0xffd6e8, 0.6), 0, 0.0, 0.6);
  pad.receiveShadow = true;
  const ring = mk(scene, new THREE.TorusGeometry(5.7, 0.16, 12, 80), jelly(C.sky), 0, 0.06, 0.6);
  ring.rotation.x = Math.PI / 2;
  // Big bouncy balls and foam bumpers.
  for (const [x, z, r, col] of [[-4.6, -1.8, 0.6, C.orange], [4.2, -1.6, 0.45, C.sky], [5.6, 1.4, 0.35, C.lemon], [-3.6, 2.9, 0.3, C.lilac], [3.2, -3.4, 0.7, C.bubble]] as const) {
    mk(scene, S(r), jelly(col), x, r * 0.92, z).scale.set(1.04, 0.92, 1.04);
  }
  for (const [x, z] of [[-5.8, -0.2], [6.3, -0.6], [-2.6, -3.6]]) {
    const post = pivot(scene, x, 0, z);
    for (let i = 0; i < 3; i++) mk(post, cap(0.32, 0.12), jelly(i % 2 ? 0xffffff : C.mint), 0, 0.3 + i * 0.5, 0);
  }
  // Rolling candy hills and puffy clouds behind.
  for (const [x, z, r, col] of [[-9, -9, 4, 0x8fdcb6], [-2, -11, 5, 0xa7e8c4], [7, -9.5, 4.5, 0x8fdcb6], [13, -6, 4, 0xa7e8c4]] as const) {
    mk(scene, S(r, 32, 16), jelly(col, 0.4), x, -r * 0.6, z).scale.set(1.3, 1, 1);
  }
  for (const [x, y, z] of [[-6, 6.5, -12], [5, 7.5, -13], [12, 6, -10]]) {
    const cl = pivot(scene, x, y, z);
    for (const [dx, dy, r] of [[0, 0, 1], [1.1, -0.2, 0.75], [-1.1, -0.25, 0.7], [0.4, 0.5, 0.7]]) mk(cl, S(r, 16, 12), jelly(0xffffff, 0.3), dx, dy, 0, false);
  }
}

export const squishy: SampleStyle = {
  id: "squishy", name: "Squishy physics comedy (jelly beans)", fov: 30,
  // Once the guard has faceplanted, hide the "!" the stage keeps over his old spot.
  frame(t, scene) {
    if (t % 7 < 5.78) return;
    scene.traverse((o) => { if ((o as THREE.Sprite).isSprite && o.renderOrder === 10) o.visible = false; });
  },
  setup(scene, renderer) {
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.55;
    scene.background = canvasTex(4, 256, (g) => {
      const gr = g.createLinearGradient(0, 0, 0, 256);
      gr.addColorStop(0, "#7cc8ff"); gr.addColorStop(0.55, "#c9e6ff"); gr.addColorStop(1, "#ffd9ec");
      g.fillStyle = gr; g.fillRect(0, 0, 4, 256);
    });
    scene.fog = new THREE.Fog(0xe4ecff, 20, 42);
    scene.add(new THREE.HemisphereLight(0xffffff, 0xffc6dc, 1.3));
    const sun = new THREE.DirectionalLight(0xfff6ea, 1.6);
    sun.position.set(-4, 10, 7);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.radius = 8;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.02;
    Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8 });
    scene.add(sun);
    const rim = new THREE.DirectionalLight(0xffd0f0, 0.8);
    rim.position.set(5, 4, -6);
    scene.add(rim);
    setDressing(scene);
  },
  raccoon, guard, stand,
  mark(g, ch) {
    // Bubbly jelly letter: fat white outline, candy gradient, a shine.
    g.clearRect(0, 0, 128, 128);
    g.save();
    g.translate(64, 64);
    g.rotate(ch === "?" ? -0.12 : 0.1);
    g.font = "900 104px 'Arial Rounded MT Bold', 'Nunito', system-ui, sans-serif";
    g.textAlign = "center"; g.textBaseline = "middle";
    g.lineJoin = "round";
    g.lineWidth = 22; g.strokeStyle = "rgba(60,20,80,0.25)"; g.strokeText(ch, 3, 12);
    g.lineWidth = 18; g.strokeStyle = "#ffffff"; g.strokeText(ch, 0, 8);
    const gr = g.createLinearGradient(0, -40, 0, 50);
    if (ch === "!") { gr.addColorStop(0, "#ff8fb8"); gr.addColorStop(1, "#ff2f6e"); } else { gr.addColorStop(0, "#fff08a"); gr.addColorStop(1, "#ffb21f"); }
    g.fillStyle = gr; g.fillText(ch, 0, 8);
    g.globalCompositeOperation = "source-atop";
    g.fillStyle = "rgba(255,255,255,0.6)";
    g.beginPath(); g.ellipse(-12, -28, 10, 18, -0.4, 0, Math.PI * 2); g.fill();
    g.restore();
  },
};
