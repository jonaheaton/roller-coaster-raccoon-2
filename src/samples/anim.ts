// Shared animation for the samples. Each style builds its own model parts and
// passes its own "acting" settings: how much squash and stretch, whether the
// tail lags behind (follow-through), how bouncy the walk is, how big the take is.
import * as THREE from "three";
import type { Pose } from "./types";

export type RaccoonParts = {
  root: THREE.Group; // positioned in the world
  body: THREE.Group; // squash/stretch pivot at the feet
  torso: THREE.Object3D;
  head: THREE.Group;
  legs: THREE.Object3D[]; // front-left, front-right, back-left, back-right (pivots at hips)
  tail: THREE.Object3D[]; // chain from base to tip, each a child of the previous
  ears?: THREE.Object3D[];
  lids?: THREE.Object3D[]; // eyelids: scale.y 0 = open, 1 = shut
  mouth: THREE.Object3D;
};

export type Acting = {
  squash: number; // 0 = rigid puppet, 1 = full cartoon squash and stretch
  overlap: number; // 0 = tail stiff, 1 = big follow-through
  bounce: number; // body bob on each step
  crouch: number; // how low the sneak is
  lean: number; // forward lean when running
  waddle: number; // side-to-side rock (flat graphic style)
  take: number; // size of the guard's double-take jump
  blink: boolean;
};

const springs = new WeakMap<object, { v: number; x: number }[]>();

export function animateRaccoon(p: RaccoonParts, pose: Pose, t: number, a: Acting) {
  p.root.position.set(pose.x, pose.y, pose.z);
  p.root.rotation.y = pose.facing;
  const c = pose.cycle * Math.PI * 2;
  const moving = pose.gait === "sneak" || pose.gait === "run";
  // Gait: legs swing in diagonal pairs.
  const swing = pose.gait === "run" ? 0.9 : pose.gait === "sneak" ? 0.55 : 0;
  p.legs.forEach((l, i) => {
    const ph = i === 0 || i === 3 ? 0 : Math.PI;
    l.rotation.x = moving ? Math.sin(c + ph) * swing : pose.gait === "hop" ? (pose.hop < 0.5 ? -0.6 : 0.5) * (i < 2 ? 1 : -1) : 0;
  });
  // Body height and lean.
  let sx = 1, sy = 1;
  let bob = 0;
  if (moving) bob = Math.abs(Math.sin(c)) * a.bounce * (pose.gait === "run" ? 1.4 : 0.7);
  const crouch = pose.gait === "sneak" || (pose.gait === "idle" && pose.y < 0.01 && pose.look !== 0) ? a.crouch : 0;
  p.body.position.y = bob - crouch * 0.12;
  p.body.rotation.x = pose.gait === "run" ? a.lean : pose.gait === "sneak" ? a.lean * 0.4 : 0;
  p.body.rotation.z = moving ? Math.sin(c) * a.waddle : 0;
  // Hops: anticipation squash, stretch in the air, squash on landing.
  if (pose.gait === "hop") {
    const h = pose.hop;
    const s = h < 0.12 ? -Math.sin((h / 0.12) * Math.PI) : h > 0.85 ? -Math.sin(((h - 0.85) / 0.15) * Math.PI) : Math.sin(((h - 0.12) / 0.73) * Math.PI) * 0.6;
    sy = 1 + s * 0.3 * a.squash;
    sx = 1 - s * 0.18 * a.squash;
  }
  if (crouch) { sy *= 1 - 0.12 * a.squash; sx *= 1 + 0.06 * a.squash; }
  p.body.scale.set(sx, sy, sx);
  // Head: look around; tuck down while sneaking.
  p.head.rotation.y = pose.look;
  p.head.rotation.x = pose.gait === "sneak" ? 0.15 : 0;
  // Tail: a chain of springs that lags behind the body (follow-through).
  let st = springs.get(p.tail);
  if (!st) { st = p.tail.map(() => ({ v: 0, x: 0 })); springs.set(p.tail, st); }
  const drive = (moving ? Math.sin(c * (pose.gait === "run" ? 1 : 0.5)) * 0.5 : Math.sin(t * 1.5) * 0.15) + (pose.gait === "hop" ? (pose.hop < 0.5 ? 0.6 : -0.5) : 0);
  p.tail.forEach((seg, i) => {
    const s = st![i];
    const target = i === 0 ? drive : st![i - 1].x;
    // A simple per-frame spring; overlap 0 makes it follow exactly.
    if (a.overlap <= 0) s.x = target;
    else {
      const k = 0.12 + (1 - a.overlap) * 0.5;
      s.v = s.v * 0.7 + (target - s.x) * k;
      s.x += s.v;
    }
    seg.rotation.y = s.x * (0.4 + a.overlap * 0.5);
    seg.rotation.x = (seg.userData.restX ?? 0) + (pose.gait === "run" ? 0.3 : 0);
  });
  p.ears?.forEach((e, i) => { e.rotation.x = pose.gait === "run" ? -0.6 : pose.gait === "sneak" ? -0.3 : Math.sin(t * 2 + i) * 0.05; });
  // Blinks every few seconds.
  if (a.blink && p.lids) {
    const b = (t % 2.7) < 0.12 ? 1 : 0;
    p.lids.forEach((l) => { l.scale.y = Math.max(0.001, b); l.visible = b > 0; });
  }
}

export type GuardParts = {
  root: THREE.Group;
  body: THREE.Group; // pivot at feet
  head: THREE.Group;
  legs: THREE.Object3D[];
  arms: THREE.Object3D[];
  hat?: THREE.Object3D;
  eyes?: THREE.Object3D[];
  brows?: THREE.Object3D[];
  lids?: THREE.Object3D[];
};

export function animateGuard(p: GuardParts, pose: Pose, t: number, a: Acting) {
  p.root.position.set(pose.x, 0, pose.z);
  p.root.rotation.y = pose.facing;
  const c = pose.cycle * Math.PI * 2;
  const walking = pose.gait === "walk" || pose.gait === "lunge";
  const swing = pose.gait === "lunge" ? 0.8 : 0.45;
  p.legs.forEach((l, i) => { l.rotation.x = walking ? Math.sin(c + i * Math.PI) * swing : 0; });
  p.arms.forEach((ar, i) => {
    ar.rotation.x = walking ? -Math.sin(c + i * Math.PI) * swing * 0.8 : 0;
    if (pose.gait === "lunge") ar.rotation.x = -1.4; // reaching out
    if (pose.gait === "look" && pose.alert === 1 && i === 1) ar.rotation.x = -0.5; // hand on hip-ish / flashlight up
  });
  let bob = walking ? Math.abs(Math.sin(c)) * a.bounce : 0;
  // The take: a jump of surprise when the alert becomes "!", bigger in cartoon styles.
  let sy = 1;
  if (pose.alert === 2 && pose.alertAge < 0.5) {
    const u = pose.alertAge / 0.5;
    bob += Math.sin(u * Math.PI) * 0.35 * a.take;
    sy = 1 + Math.sin(u * Math.PI) * 0.18 * a.squash;
  }
  p.body.position.y = bob;
  p.body.scale.set(1 / Math.sqrt(sy), sy, 1 / Math.sqrt(sy));
  p.body.rotation.x = pose.gait === "lunge" ? 0.35 * a.lean / 0.3 : 0;
  p.body.rotation.z = walking ? Math.sin(c) * a.waddle : 0;
  p.head.rotation.y = pose.look;
  if (p.hat) p.hat.position.y = p.hat.userData.restY + (pose.alert === 2 && pose.alertAge < 0.6 ? Math.sin((pose.alertAge / 0.6) * Math.PI) * 0.25 * a.take : 0);
  // Eyes widen on "!", narrow (suspicious) on "?".
  const eyeScale = pose.alert === 2 ? 1 + 0.45 * a.take * Math.min(1, pose.alertAge * 8) : pose.alert === 1 ? 0.75 : 1;
  p.eyes?.forEach((e) => e.scale.set(eyeScale, pose.alert === 1 ? 0.55 : eyeScale, eyeScale));
  p.brows?.forEach((b, i) => {
    b.position.y = b.userData.restY + (pose.alert === 2 ? 0.05 : pose.alert === 1 && i === 0 ? 0.04 : 0);
    b.rotation.z = (b.userData.restRot ?? 0) + (pose.alert === 1 ? (i === 0 ? -0.3 : 0.25) : 0);
  });
  if (a.blink && p.lids) {
    const b = (t % 3.1) < 0.12 && pose.alert !== 2 ? 1 : 0;
    p.lids.forEach((l) => { l.visible = b > 0; });
  }
}

/** Deterministic pseudo-random in [0, 1) from a number (for stop-motion jitter and line boil). */
export function hash(n: number) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}
