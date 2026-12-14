// TOY PARK (Sneaky Sasquatch-like): chunky, rounded toy shapes made of a few simple
// forms; solid colours with no textures or outlines; soft, bright daylight. Humans
// are blocky with dot eyes. Motion is simple and readable: a lumbering body bob and
// side-to-side waddle, legs that swing, a small hop of surprise, and no facial acting
// beyond the dot eyes popping wide. The comedy comes from the situation, not the acting.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { SampleStyle, StandRig } from "./types";
import { animateGuard, animateRaccoon, type Acting, type GuardParts, type RaccoonParts } from "./anim";
import { mk, pivot, markText, canvasTex } from "./kit";

const acting: Acting = { squash: 0.15, overlap: 0.35, bounce: 0.07, crouch: 0.6, lean: 0.15, waddle: 0.07, take: 0.6, blink: false };

const cache = new Map<number, THREE.Material>();
const mat = (c: number) => {
  if (!cache.has(c)) cache.set(c, new THREE.MeshStandardMaterial({ color: c, roughness: 0.95, metalness: 0 }));
  return cache.get(c)!;
};
const S = (r: number) => new THREE.SphereGeometry(r, 18, 12);
const box = (w: number, h: number, d: number, r = 0.06) => new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001));
const cap = (r: number, l: number) => new THREE.CapsuleGeometry(r, l, 4, 12);

const C = {
  grey: 0x8f939c, light: 0xe9e4da, dark: 0x34343b, ink: 0x15151a,
  grass: 0x86c65a, path: 0xe6cf98, trunk: 0x8a5d3b, leaf: 0x4fa54a, leaf2: 0x6cbf52, pine: 0x2f7d4a,
  navy: 0x3a5584, navyDark: 0x2a3d63, skin: 0xe3a77c, hair: 0x5a3a26, gold: 0xf2c14e,
  red: 0xe5584b, cream: 0xfff1d6, yellow: 0xffc53d, mustard: 0xd9952f, wood: 0xc98f55,
};

function raccoon() {
  const root = new THREE.Group();
  const body = pivot(root);
  // Body: one chunky rounded lump.
  const torso = mk(body, cap(0.3, 0.32), mat(C.grey), 0, 0.42, -0.05);
  torso.rotation.x = Math.PI / 2;
  mk(body, S(0.22), mat(C.light), 0, 0.36, 0.17).scale.set(1, 0.9, 0.7); // chest
  // Head: a big ball with a dark mask band and two dot eyes.
  const head = pivot(body, 0, 0.75, 0.3);
  mk(head, S(0.3), mat(C.grey), 0, 0, 0).scale.set(1.12, 0.95, 1);
  const band = mk(head, new THREE.CylinderGeometry(0.31, 0.31, 0.12, 20, 1, true, -1.2, 2.4), mat(C.dark), 0, 0.04, 0.02, false);
  band.scale.set(1.12, 1, 1.02);
  for (const s of [-1, 1]) mk(head, S(0.045), mat(C.ink), s * 0.12, 0.05, 0.3, false);
  mk(head, S(0.13), mat(C.light), 0, -0.1, 0.24).scale.set(1.1, 0.75, 1); // muzzle
  mk(head, S(0.045), mat(C.ink), 0, -0.06, 0.37, false); // nose
  const ears: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const e = pivot(head, s * 0.2, 0.22, -0.04);
    mk(e, new THREE.ConeGeometry(0.1, 0.16, 10), mat(C.grey), 0, 0.06, 0);
    e.rotation.z = -s * 0.25;
    ears.push(e);
  }
  const mouth = pivot(head, 0, -0.16, 0.34);
  const legs: THREE.Object3D[] = [];
  for (const [x, z] of [[-0.15, 0.2], [0.15, 0.2], [-0.15, -0.26], [0.15, -0.26]]) {
    const l = pivot(body, x, 0.26, z);
    mk(l, new THREE.CylinderGeometry(0.075, 0.085, 0.26, 10), mat(C.dark), 0, -0.13, 0);
    legs.push(l);
  }
  // Tail: four fat rings.
  const tail: THREE.Object3D[] = [];
  let parent: THREE.Object3D = pivot(body, 0, 0.44, -0.4);
  for (let i = 0; i < 4; i++) {
    const seg = pivot(parent, 0, 0, i === 0 ? 0 : -0.15);
    seg.userData.restX = i === 0 ? -0.55 : 0.12;
    mk(seg, new THREE.CylinderGeometry(0.11 - i * 0.012, 0.12 - i * 0.012, 0.16, 12), mat(i % 2 ? C.dark : C.grey), 0, 0, -0.08).rotation.x = Math.PI / 2;
    tail.push(seg);
    parent = seg;
  }
  const parts: RaccoonParts = { root, body, torso, head, legs, tail, ears, mouth };
  return { group: root, mouth, pose: (p: Parameters<typeof animateRaccoon>[1], t: number) => animateRaccoon(parts, p, t, acting) };
}

function guard() {
  const root = new THREE.Group();
  const body = pivot(root);
  const legs: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const l = pivot(body, s * 0.15, 0.6, 0);
    mk(l, box(0.2, 0.56, 0.22, 0.08), mat(C.navyDark), 0, -0.28, 0);
    mk(l, box(0.22, 0.1, 0.3, 0.04), mat(C.ink), 0, -0.56, 0.04);
    legs.push(l);
  }
  // A chunky block of a torso, a little wider at the belly.
  mk(body, box(0.62, 0.72, 0.42, 0.14), mat(C.navy), 0, 0.98, 0);
  mk(body, box(0.64, 0.08, 0.44, 0.03), mat(C.ink), 0, 0.66, 0); // belt
  mk(body, new THREE.CylinderGeometry(0.05, 0.05, 0.02, 8), mat(C.gold), -0.15, 1.15, 0.22).rotation.x = Math.PI / 2;
  const arms: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const a = pivot(body, s * 0.39, 1.26, 0);
    mk(a, cap(0.08, 0.36), mat(C.navy), 0, -0.24, 0);
    mk(a, S(0.085), mat(C.skin), 0, -0.48, 0);
    arms.push(a);
  }
  const head = pivot(body, 0, 1.6, 0);
  mk(head, box(0.44, 0.44, 0.4, 0.16), mat(C.skin), 0, 0, 0);
  const eyes: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const e = pivot(head, s * 0.1, 0.03, 0.2);
    mk(e, S(0.04), mat(C.ink), 0, 0, 0, false);
    eyes.push(e);
  }
  mk(head, S(0.06), mat(0xd98f63), 0, -0.05, 0.22, false); // nose
  mk(head, box(0.46, 0.12, 0.3, 0.05), mat(C.hair), 0, 0.12, -0.08); // hair
  const hat = pivot(head, 0, 0.26, 0);
  hat.userData.restY = 0.26;
  mk(hat, new THREE.CylinderGeometry(0.24, 0.26, 0.14, 16), mat(C.navyDark), 0, 0.02, 0);
  mk(hat, box(0.4, 0.03, 0.18, 0.01), mat(C.ink), 0, -0.04, 0.17);
  mk(hat, S(0.04), mat(C.gold), 0, 0.04, 0.25, false);
  const parts: GuardParts = { root, body, head, legs, arms, hat, eyes };
  return { group: root, pose: (p: Parameters<typeof animateGuard>[1], t: number) => animateGuard(parts, p, t, acting) };
}

function stand(): StandRig {
  const g = new THREE.Group();
  mk(g, box(3.1, 2.3, 1.3, 0.1), mat(C.cream), 0, 1.15, -0.3);
  mk(g, box(3.2, 1.0, 0.9, 0.1), mat(C.red), 0, 0.5, 0.65); // counter
  mk(g, box(3.35, 0.1, 1.0, 0.04), mat(C.cream), 0, 1.03, 0.65);
  // Awning: alternating chunky slats instead of a printed texture.
  for (let i = 0; i < 7; i++) {
    const slat = mk(g, box(0.5, 0.08, 1.35, 0.03), mat(i % 2 ? C.cream : C.red), -1.5 + i * 0.5, 2.15, 0.75);
    slat.rotation.x = 0.42;
  }
  for (const s of [-1, 1]) mk(g, new THREE.CylinderGeometry(0.05, 0.05, 1.1, 8), mat(C.wood), s * 1.5, 1.6, 1.3);
  const sign = mk(g, new THREE.PlaneGeometry(2.0, 0.5), new THREE.MeshBasicMaterial({ map: canvasTex(512, 128, (c) => {
    c.fillStyle = "#ffc53d"; c.beginPath(); c.roundRect(4, 4, 504, 120, 30); c.fill();
    c.fillStyle = "#e5584b"; c.font = "900 80px system-ui, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("SNACKS", 256, 68);
  }), transparent: true }), 0, 2.7, 0.36, false);
  sign.castShadow = false;
  const dog = new THREE.Group();
  mk(dog, cap(0.065, 0.18), mat(C.mustard), 0, 0, 0).rotation.z = Math.PI / 2;
  mk(dog, new THREE.CylinderGeometry(0.014, 0.014, 0.2, 6), mat(C.wood), 0.2, 0, 0).rotation.z = Math.PI / 2;
  dog.position.set(-0.6, 1.14, 0.7);
  dog.userData.home = dog.position.clone();
  g.add(dog);
  return { group: g, cornDog: dog, counterTop: 1.08, pose: () => {} };
}

function tree(scene: THREE.Scene, x: number, z: number, kind: number) {
  const t = pivot(scene, x, 0, z);
  mk(t, new THREE.CylinderGeometry(0.14, 0.2, 1.2, 10), mat(C.trunk), 0, 0.6, 0);
  if (kind === 0) {
    mk(t, S(1.0), mat(C.leaf), 0, 1.75, 0).scale.set(1, 0.9, 1);
    mk(t, S(0.6), mat(C.leaf2), 0.45, 2.3, 0.2);
  } else {
    for (let i = 0; i < 3; i++) mk(t, new THREE.ConeGeometry(0.95 - i * 0.22, 0.9, 12), mat(C.pine), 0, 1.4 + i * 0.55, 0);
  }
}

export const toy: SampleStyle = {
  id: "toy", name: "Toy park (Sneaky Sasquatch-like)", fov: 30,
  setup(scene, renderer) {
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    scene.background = new THREE.Color(0x9fd8f5);
    scene.fog = new THREE.Fog(0x9fd8f5, 22, 40);
    scene.add(new THREE.HemisphereLight(0xe8f6ff, 0x7ea860, 1.9));
    const sun = new THREE.DirectionalLight(0xfff3dc, 1.9);
    sun.position.set(-5, 10, 7);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.radius = 5;
    sun.shadow.bias = -0.0005;
    Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9 });
    scene.add(sun);
    const ground = mk(scene, new THREE.CircleGeometry(30, 48), mat(C.grass), 0, 0, 0);
    ground.rotation.x = -Math.PI / 2;
    const path = mk(scene, new THREE.CircleGeometry(5.5, 40), mat(C.path), 0, 0.01, 0.6);
    path.rotation.x = -Math.PI / 2;
    tree(scene, -5.5, -3.5, 0);
    tree(scene, 5, -4, 1);
    tree(scene, 6.4, 1.4, 0);
    tree(scene, -7, 0.5, 1);
    // A couple of simple props so it reads as a park.
    const bin = pivot(scene, 3.4, 0, 1.6);
    mk(bin, new THREE.CylinderGeometry(0.3, 0.27, 0.8, 14), mat(0x3f8f5a), 0, 0.4, 0);
    mk(bin, new THREE.CylinderGeometry(0.33, 0.33, 0.08, 14), mat(0x2f6d44), 0, 0.82, 0);
    for (const [x, z, r] of [[-3.4, 2.2, 0.45], [4.4, -1.2, 0.35], [-4.6, -1.4, 0.4]]) mk(scene, S(r), mat(C.leaf2), x, r * 0.7, z).scale.set(1.2, 0.8, 1);
  },
  raccoon, guard, stand,
  mark: (g, ch) => markText(g, ch, { font: "900 96px system-ui, sans-serif", fill: ch === "!" ? "#e5584b" : "#ffc53d", stroke: "#ffffff", strokeW: 14, bg: undefined }),
};
