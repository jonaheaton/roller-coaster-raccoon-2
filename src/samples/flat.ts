// FLAT GRAPHIC (Untitled Goose Game, Hey Duggee): simple geometric shapes, no
// textures, no outlines, no real lighting. Each surface gets one of three flat
// tones (top, side, shade) baked from its direction, and shadows are flat dark
// shapes. Characters are minimal: beans, circles and dots. Motion is snappy,
// with a side-to-side waddle and quick pops.
import * as THREE from "three";
import type { SampleStyle, StandRig } from "./types";
import { animateGuard, animateRaccoon, type Acting, type GuardParts, type RaccoonParts } from "./anim";
import { mk, pivot, markText } from "./kit";

const acting: Acting = { squash: 0.45, overlap: 0, bounce: 0.1, crouch: 0.6, lean: 0.15, waddle: 0.2, take: 0.9, blink: false };

/** Three flat tones by face direction, like a vector illustration. Unlit. */
function flat(geo: THREE.BufferGeometry, hex: number) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.computeVertexNormals();
  const n = g.attributes.normal, base = new THREE.Color(hex);
  const top = base.clone().offsetHSL(0, 0, 0.06), side = base.clone(), shade = base.clone().offsetHSL(0, 0.02, -0.12);
  const cols: number[] = [];
  for (let i = 0; i < n.count; i++) {
    const ny = n.getY(i), nx = n.getX(i);
    const c = ny > 0.55 ? top : nx > 0.25 ? shade : side;
    cols.push(c.r, c.g, c.b);
  }
  g.setAttribute("color", new THREE.Float32BufferAttribute(cols, 3));
  return g;
}
const mat = new THREE.MeshBasicMaterial({ vertexColors: true });
const F = (parent: THREE.Object3D, geo: THREE.BufferGeometry, hex: number, x = 0, y = 0, z = 0) => mk(parent, flat(geo, hex), mat, x, y, z, false);
const S = (r: number) => new THREE.SphereGeometry(r, 14, 10);

/** Flat drop shadow: a dark squashed disc on the ground. */
function blob(parent: THREE.Object3D, r: number) {
  const b = mk(parent, new THREE.CircleGeometry(r, 24), new THREE.MeshBasicMaterial({ color: 0x5f8a54 }), 0, 0.01, 0, false);
  b.rotation.x = -Math.PI / 2;
  return b;
}

function raccoon() {
  const root = new THREE.Group();
  blob(root, 0.38).scale.set(1, 1.5, 1);
  const body = pivot(root);
  // A grey bean with a white bib.
  const torso = F(body, new THREE.CapsuleGeometry(0.25, 0.35, 6, 14), 0x8e939e, 0, 0.36, 0);
  torso.rotation.x = Math.PI / 2;
  const head = pivot(body, 0, 0.62, 0.32);
  F(head, S(0.24), 0x8e939e);
  F(head, new THREE.BoxGeometry(0.5, 0.1, 0.3), 0x2b2b33, 0, 0.03, 0.08); // mask band
  F(head, S(0.11), 0xf3efe6, 0, -0.08, 0.17).scale.set(1, 0.8, 1); // muzzle
  F(head, S(0.04), 0x2b2b33, 0, -0.05, 0.28);
  for (const s of [-1, 1]) mk(head, new THREE.CircleGeometry(0.035, 16), new THREE.MeshBasicMaterial({ color: 0xffffff }), s * 0.09, 0.04, 0.235, false);
  for (const s of [-1, 1]) mk(head, new THREE.CircleGeometry(0.018, 12), new THREE.MeshBasicMaterial({ color: 0x111111 }), s * 0.09, 0.04, 0.237, false);
  const ears: THREE.Object3D[] = [];
  for (const s of [-1, 1]) { const e = pivot(head, s * 0.15, 0.2, 0); F(e, new THREE.ConeGeometry(0.07, 0.13, 3), 0x2b2b33, 0, 0.04, 0); ears.push(e); }
  const mouth = pivot(head, 0, -0.14, 0.24);
  const legs: THREE.Object3D[] = [];
  for (const [x, z] of [[-0.13, 0.2], [0.13, 0.2], [-0.13, -0.2], [0.13, -0.2]]) {
    const l = pivot(body, x, 0.16, z);
    F(l, new THREE.CylinderGeometry(0.055, 0.055, 0.16, 10), 0x2b2b33, 0, -0.08, 0);
    legs.push(l);
  }
  // A simple striped stick of a tail.
  const tail: THREE.Object3D[] = [];
  const tp = pivot(body, 0, 0.42, -0.42);
  tp.userData.restX = -0.7;
  for (let i = 0; i < 4; i++) F(tp, new THREE.CylinderGeometry(0.08, 0.08, 0.1, 12), i % 2 ? 0x2b2b33 : 0x8e939e, 0, 0, -0.05 - i * 0.1).rotation.x = Math.PI / 2;
  tail.push(tp);
  const parts: RaccoonParts = { root, body, torso, head, legs, tail, ears, mouth };
  return { group: root, mouth, pose: (p: Parameters<typeof animateRaccoon>[1], t: number) => animateRaccoon(parts, p, t, acting) };
}

function guard() {
  const root = new THREE.Group();
  blob(root, 0.42);
  const body = pivot(root);
  const legs: THREE.Object3D[] = [];
  for (const s of [-1, 1]) { const l = pivot(body, s * 0.13, 0.35, 0); F(l, new THREE.CylinderGeometry(0.08, 0.08, 0.35, 10), 0x24365c, 0, -0.17, 0); legs.push(l); }
  // A navy capsule body; no neck, just a round head on top.
  F(body, new THREE.CapsuleGeometry(0.32, 0.5, 6, 16), 0x34508a, 0, 0.95, 0);
  F(body, new THREE.CircleGeometry(0.05, 12), 0xf2c14e, -0.12, 1.12, 0.32);
  const arms: THREE.Object3D[] = [];
  for (const s of [-1, 1]) { const a = pivot(body, s * 0.35, 1.15, 0); F(a, new THREE.CapsuleGeometry(0.07, 0.35, 4, 10), 0x34508a, 0, -0.22, 0); arms.push(a); }
  const head = pivot(body, 0, 1.62, 0);
  F(head, S(0.27), 0xe3a079);
  const eyes: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const e = pivot(head, s * 0.09, 0.02, 0.265);
    mk(e, new THREE.CircleGeometry(0.035, 16), new THREE.MeshBasicMaterial({ color: 0x1a1a1a }), 0, 0, 0, false);
    eyes.push(e);
  }
  const brows: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const b = mk(head, new THREE.PlaneGeometry(0.1, 0.022), new THREE.MeshBasicMaterial({ color: 0x1a1a1a }), s * 0.09, 0.1, 0.262, false);
    b.userData.restY = 0.1; b.userData.restRot = 0;
    brows.push(b);
  }
  const hat = pivot(head, 0, 0.2, 0);
  hat.userData.restY = 0.2;
  F(hat, new THREE.CylinderGeometry(0.26, 0.28, 0.18, 16), 0x24365c, 0, 0.06, 0);
  F(hat, new THREE.BoxGeometry(0.38, 0.03, 0.18), 0x1a1a1a, 0, -0.02, 0.2);
  const parts: GuardParts = { root, body, head, legs, arms, hat, eyes, brows };
  return { group: root, pose: (p: Parameters<typeof animateGuard>[1], t: number) => animateGuard(parts, p, t, acting) };
}

function stand(): StandRig {
  const g = new THREE.Group();
  const sh = mk(g, new THREE.PlaneGeometry(3.9, 2.2), new THREE.MeshBasicMaterial({ color: 0x5f8a54 }), 0.5, 0.01, 0.2, false);
  sh.rotation.x = -Math.PI / 2;
  F(g, new THREE.BoxGeometry(3.1, 2.3, 1.3), 0xf3e9d6, 0, 1.15, -0.3);
  F(g, new THREE.BoxGeometry(3.2, 1.0, 0.9), 0xe0533d, 0, 0.5, 0.65);
  F(g, new THREE.BoxGeometry(3.3, 0.07, 1.0), 0xf3e9d6, 0, 1.03, 0.65);
  // Flat striped awning: alternating slabs.
  for (let i = 0; i < 8; i++) {
    const a = F(g, new THREE.BoxGeometry(0.41, 0.04, 1.15), i % 2 ? 0xf3e9d6 : 0xe0533d, -1.43 + i * 0.41, 2.25, 0.55);
    a.rotation.x = 0.45;
  }
  // Sign: a flat yellow pill with a dark word (no texture: built from shapes).
  F(g, new THREE.CapsuleGeometry(0.22, 1.3, 4, 16), 0xf4b942, 0, 2.75, 0.3).rotation.z = Math.PI / 2;
  const dog = new THREE.Group();
  F(dog, new THREE.CapsuleGeometry(0.06, 0.2, 4, 10), 0xd99a3a).rotation.z = Math.PI / 2;
  F(dog, new THREE.CylinderGeometry(0.014, 0.014, 0.2, 6), 0xf3e9d6, 0.2, 0, 0).rotation.z = Math.PI / 2;
  dog.position.set(-0.6, 1.13, 0.7);
  dog.userData.home = dog.position.clone();
  g.add(dog);
  return { group: g, cornDog: dog, counterTop: 1.07, pose: () => {} };
}

export const flatStyle: SampleStyle = {
  id: "flat", name: "Flat graphic", fov: 30,
  setup(scene) {
    scene.background = new THREE.Color(0xdfe9d0);
    const grass = mk(scene, new THREE.CircleGeometry(40, 48), new THREE.MeshBasicMaterial({ color: 0x8cb87a }), 0, 0, 0, false);
    grass.rotation.x = -Math.PI / 2;
    const path = mk(scene, new THREE.CircleGeometry(5.5, 6), new THREE.MeshBasicMaterial({ color: 0xe8dcbf }), 0, 0.005, 0.6, false);
    path.rotation.x = -Math.PI / 2;
    path.rotation.z = 0.3;
    // Lollipop trees: a stick and a ball.
    for (const [x, z, r] of [[-5, -3.5, 1], [4.8, -4, 1.3], [6, 1.5, 0.8]]) {
      F(scene, new THREE.CylinderGeometry(0.1, 0.1, 1.4, 8), 0x9a6a46, x, 0.7, z);
      F(scene, S(r), 0x5f9a4c, x, 1.4 + r * 0.8, z);
      blob(scene, r * 0.9).position.set(x + 0.3, 0.01, z + 0.3);
    }
  },
  raccoon, guard, stand,
  mark: (g, ch) => markText(g, ch, { font: "900 100px 'Arial Black', Arial, sans-serif", fill: "#1a1a1a" }),
};
