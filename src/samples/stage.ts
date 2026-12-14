// The sample scene every style plays: a 7-second loop.
//  0.0-2.2  raccoon sneaks in from the left toward the side of the snack stand
//  0.0-2.6  guard strolls in from the right along the front
//  2.6-3.4  guard stops and looks around: "?"
//  3.0-3.6  raccoon hops up onto the counter
//  3.6-4.1  raccoon grabs the corn dog
//  4.1      guard turns: "!" double-take
//  4.3-5.0  raccoon hops down
//  5.0-6.4  raccoon runs off left, guard lunges after
//  6.4-7.0  empty beat, then loop
import * as THREE from "three";
import type { Gait, Pose, SampleStyle } from "./types";

export const LOOP = 7;

const ease = (u: number) => u * u * (3 - 2 * u);
const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
const seg = (t: number, a: number, b: number) => Math.min(1, Math.max(0, (t - a) / (b - a)));

function base(): Pose {
  return { x: 0, y: 0, z: 0, facing: 0, gait: "idle", cycle: 0, speed: 0, hop: -1, look: 0, alert: 0, alertAge: 0, carrying: false };
}

/** Where the raccoon is and what it's doing at time t (counter top height h). */
export function raccoonPose(t: number, h: number): Pose {
  const p = base();
  const face = (dx: number, dz: number) => Math.atan2(dx, dz);
  if (t < 2.2) { // sneak in
    const u = seg(t, 0, 2.2);
    p.x = lerp(-4.2, -1.2, u); p.z = lerp(1.4, 0.55, u);
    p.gait = "sneak"; p.speed = 1.5; p.cycle = (t * 1.6) % 1; p.facing = face(3, -0.85);
  } else if (t < 3.0) { // crouch, wait for the guard to look away
    p.x = -1.2; p.z = 0.55; p.gait = "idle"; p.facing = face(1, -0.4); p.look = Math.sin((t - 2.2) * 6) * 0.3;
  } else if (t < 3.6) { // hop onto the counter
    const u = seg(t, 3.0, 3.6);
    p.x = lerp(-1.2, -0.5, u); p.z = lerp(0.55, -0.5, u);
    p.y = lerp(0, h, u) + Math.sin(u * Math.PI) * 0.7;
    p.gait = "hop"; p.hop = u; p.facing = face(1, -0.6);
  } else if (t < 4.3) { // grab the corn dog
    p.x = -0.5; p.z = -0.5; p.y = h; p.gait = "idle"; p.facing = face(1, 0.2);
    p.carrying = t > 3.85; p.look = t > 4.1 ? -0.9 : 0;
  } else if (t < 5.0) { // hop down, away from the guard
    const u = seg(t, 4.3, 5.0);
    p.x = lerp(-0.5, -1.8, u); p.z = lerp(-0.5, 0.9, u);
    p.y = lerp(h, 0, u) + Math.sin(u * Math.PI) * 0.6;
    p.gait = "hop"; p.hop = u; p.facing = face(-1.3, 1.05); p.carrying = true;
  } else if (t < 6.4) { // run off
    const u = seg(t, 5.0, 6.4);
    p.x = lerp(-1.8, -6, ease(u) * 0.5 + u * 0.5); p.z = lerp(0.9, 1.8, u);
    p.gait = "run"; p.speed = 4; p.cycle = (t * 3.2) % 1; p.facing = face(-4, 0.9); p.carrying = true;
  } else { p.x = -9; p.z = 2; p.gait = "idle"; }
  return p;
}

export function guardPose(t: number): Pose {
  const p = base();
  if (t < 2.6) { // patrol stroll
    const u = seg(t, 0, 2.6);
    p.x = lerp(4.5, 1.3, u); p.z = 1.9; p.gait = "walk"; p.speed = 1.3; p.cycle = (t * 0.9) % 1; p.facing = -Math.PI / 2;
  } else if (t < 4.1) { // stop and look around, suspicious
    p.x = 1.3; p.z = 1.9; p.gait = "look"; p.facing = -Math.PI / 2 + 0.5;
    p.look = Math.sin((t - 2.6) * 3.2) * 0.8;
    p.alert = 1; p.alertAge = t - 2.6;
  } else if (t < 5.0) { // double take: spins to face the counter
    p.x = 1.3; p.z = 1.9; p.gait = "look"; p.facing = lerp(-Math.PI / 2 + 0.5, -2.4, ease(seg(t, 4.1, 4.35)));
    p.alert = 2; p.alertAge = t - 4.1;
  } else if (t < 6.4) { // lunge after the raccoon
    const u = seg(t, 5.0, 6.4);
    p.x = lerp(1.3, -1.6, ease(u)); p.z = lerp(1.9, 1.6, u); p.gait = "lunge"; p.speed = 3; p.cycle = (t * 2) % 1;
    p.facing = -Math.PI / 2 - 0.15; p.alert = 2; p.alertAge = t - 4.1;
  } else {
    p.x = -1.6; p.z = 1.6; p.gait = "idle"; p.facing = -Math.PI / 2;
  }
  return p;
}

export type Stage = { render(t: number): void; resize(): void; style: SampleStyle };

export function createStage(parent: HTMLElement, style: SampleStyle): Stage {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  parent.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(style.fov ?? 32, 1, 0.1, 200);
  style.setup(scene, renderer);

  const stand = style.stand();
  stand.group.position.set(0, 0, -1.2);
  scene.add(stand.group);
  const raccoon = style.raccoon();
  const guard = style.guard();
  scene.add(raccoon.group, guard.group);

  // Alert marks above the guard, drawn by the style.
  const marks = (["?", "!"] as const).map((ch) => {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    style.mark(c.getContext("2d")!, ch);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
    s.renderOrder = 10;
    s.visible = false;
    scene.add(s);
    return s;
  });

  const post = style.post?.(renderer, scene, camera);
  function resize() {
    const w = parent.clientWidth, h = parent.clientHeight;
    renderer.setSize(w, h, false);
    post?.setSize(w, h);
    camera.aspect = w / h;
    // Keep the whole little scene in frame on narrow (portrait) screens.
    camera.fov = (style.fov ?? 32) * (w < h ? 1.7 : 1);
    camera.updateProjectionMatrix();
  }
  window.addEventListener("resize", resize);
  resize();

  function render(tRaw: number) {
    const t = style.quantize ? style.quantize(tRaw) : tRaw;
    const lt = t % LOOP;
    const rp = raccoonPose(lt, stand.counterTop);
    const gp = guardPose(lt);
    raccoon.pose(rp, t);
    guard.pose(gp, t);
    stand.pose(base(), t);
    // The corn dog moves from the counter to the raccoon's mouth.
    const dog = stand.cornDog;
    if (rp.carrying && raccoon.mouth) {
      if (dog.parent !== raccoon.mouth) raccoon.mouth.add(dog);
      dog.position.set(0, 0, 0);
      dog.rotation.set(0, Math.PI / 2, 0);
    } else if (!rp.carrying && dog.parent !== stand.group) {
      stand.group.add(dog);
      dog.position.copy(dog.userData.home);
      dog.rotation.set(0, 0, 0);
    }
    // Marks pop in with a little overshoot.
    marks.forEach((m, i) => {
      const on = gp.alert === i + 1;
      m.visible = on;
      if (on) {
        const pop = Math.min(1, gp.alertAge * 6);
        const sc = 0.55 * (pop < 1 ? pop * 1.25 : 1 + Math.sin(gp.alertAge * 10) * 0.03 * Math.exp(-gp.alertAge * 2));
        m.scale.setScalar(sc);
        m.position.set(gp.x, 2.45 + (i === 1 ? Math.min(0.15, gp.alertAge) : 0), gp.z);
      }
    });
    // Camera: three-quarter view with a slow drift so shapes read in 3D.
    const a = Math.sin(tRaw * 0.25) * 0.18;
    camera.position.set(Math.sin(a) * 9.5, 4.6, Math.cos(a) * 9.5 + 0.5);
    camera.lookAt(0, 0.75, 0.2);
    style.frame?.(t, scene, camera);
    if (post) post.render(); else renderer.render(scene, camera);
  }
  return { render, resize, style };
}

export { ease, lerp, seg };
export type { Gait };
