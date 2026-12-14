// STOP-MOTION (Aardman / Laika): handmade puppets on a miniature set. Lumpy clay
// with thumbprints, felt fabric, egg-shaped eyes with pupils, a toothy grin; the
// set is cardboard, felt and painted board, slightly crooked. Animated "on twos"
// at 12 frames a second, with the tiny frame-to-frame jitter of hands-on posing.
import * as THREE from "three";
import type { SampleStyle, StandRig } from "./types";
import { animateGuard, animateRaccoon, hash, type Acting, type GuardParts, type RaccoonParts } from "./anim";
import { mk, pivot, canvasTex, lumpy, markText } from "./kit";

const acting: Acting = { squash: 0.3, overlap: 0.35, bounce: 0.06, crouch: 0.8, lean: 0.22, waddle: 0.06, take: 0.7, blink: true };

let thumb: THREE.Texture | null = null;
function fingerprints() {
  return thumb ??= canvasTex(256, 256, (g) => {
    g.fillStyle = "#808080"; g.fillRect(0, 0, 256, 256);
    for (let k = 0; k < 14; k++) {
      const cx = hash(k) * 256, cy = hash(k + 50) * 256, r0 = 14 + hash(k + 9) * 26;
      for (let r = 3; r < r0; r += 3) {
        g.strokeStyle = `rgba(${k % 2 ? "50,50,50" : "210,210,210"},0.45)`;
        g.lineWidth = 1.3;
        g.beginPath(); g.ellipse(cx, cy, r * 1.3, r, hash(k + 3) * 3, 0, Math.PI * 2); g.stroke();
      }
    }
  }, true);
}
const clay = (c: number) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.5, sheen: 0.35, sheenColor: new THREE.Color(0xffffff), bumpMap: fingerprints(), bumpScale: 3 });
const felt = (c: number) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 1, sheen: 1, sheenRoughness: 0.9, sheenColor: new THREE.Color(c).lerp(new THREE.Color(0xffffff), 0.35), bumpMap: fingerprints(), bumpScale: 0.6 });
const card = (c: number) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.95 });
let seed = 1;
const lump = (r: number, amt = 0.03) => lumpy(new THREE.SphereGeometry(r, 28, 20), amt, seed++);

/** Classic plasticine eyes: two white eggs touching, black dot pupils. */
function eggEyes(head: THREE.Object3D, r: number, y: number, z: number, lidMat: THREE.Material) {
  const eyes: THREE.Object3D[] = [], lids: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const e = pivot(head, s * r * 0.85, y, z);
    mk(e, lump(r, 0.004), clay(0xfbf7ee), 0, 0, 0).scale.set(0.85, 1.15, 0.7);
    mk(e, new THREE.SphereGeometry(r * 0.32, 16, 12), clay(0x111111), -s * r * 0.15, -r * 0.1, r * 0.6);
    const lid = mk(e, new THREE.SphereGeometry(r * 1.02, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), lidMat, 0, 0, 0);
    lid.scale.set(0.87, 1.17, 0.72);
    lid.visible = false;
    eyes.push(e); lids.push(lid);
  }
  return { eyes, lids };
}

function raccoon() {
  const root = new THREE.Group();
  const body = pivot(root);
  const grey = clay(0x8a8790), cream = clay(0xe9e0cf), dark = clay(0x33303a);
  const torso = mk(body, lump(0.34, 0.04), grey, 0, 0.42, -0.04);
  torso.scale.set(1, 0.85, 1.25);
  mk(body, lump(0.22, 0.03), cream, 0, 0.34, 0.15).scale.set(1, 0.9, 0.8);
  const head = pivot(body, 0, 0.74, 0.3);
  mk(head, lump(0.28, 0.03), grey, 0, 0, 0).scale.set(1.15, 0.9, 1);
  const mask = mk(head, lump(0.2, 0.02), dark, 0, 0.04, 0.12);
  mask.scale.set(1.45, 0.5, 0.9);
  const snout = mk(head, lump(0.13, 0.015), cream, 0, -0.07, 0.26);
  snout.scale.set(1, 0.8, 1.3);
  mk(head, new THREE.SphereGeometry(0.05, 16, 12), clay(0x1c1a20), 0, -0.03, 0.43);
  const { lids } = eggEyes(head, 0.085, 0.07, 0.24, grey);
  const ears: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const e = pivot(head, s * 0.2, 0.2, -0.02);
    mk(e, lump(0.085, 0.01), dark, 0, 0.05, 0).scale.set(1, 1.1, 0.45);
    e.rotation.z = -s * 0.35;
    ears.push(e);
  }
  const mouth = pivot(head, 0, -0.17, 0.35);
  const legs: THREE.Object3D[] = [];
  for (const [x, z] of [[-0.15, 0.22], [0.15, 0.22], [-0.16, -0.26], [0.16, -0.26]]) {
    const l = pivot(body, x, 0.26, z);
    mk(l, lumpy(new THREE.CylinderGeometry(0.07, 0.065, 0.24, 14, 4), 0.01, seed++), dark, 0, -0.12, 0);
    mk(l, lump(0.08, 0.01), dark, 0, -0.24, 0.03).scale.set(1, 0.55, 1.3);
    legs.push(l);
  }
  // Tail rolled from separate clay sausages: grey and dark rings.
  const tail: THREE.Object3D[] = [];
  let parent: THREE.Object3D = pivot(body, 0, 0.45, -0.42);
  for (let i = 0; i < 5; i++) {
    const seg = pivot(parent, 0, 0, i === 0 ? 0 : -0.13);
    seg.userData.restX = i === 0 ? -0.5 : 0.1;
    const c = mk(seg, lumpy(new THREE.CapsuleGeometry(0.1 - i * 0.008, 0.05, 6, 14), 0.012, seed++), i % 2 ? dark : grey, 0, 0, -0.06);
    c.rotation.x = Math.PI / 2;
    tail.push(seg);
    parent = seg;
  }
  root.userData.boil = true;
  const parts: RaccoonParts = { root, body, torso, head, legs, tail, ears, lids, mouth };
  return { group: root, mouth, pose: (p: Parameters<typeof animateRaccoon>[1], t: number) => animateRaccoon(parts, p, t, acting) };
}

function guard() {
  const root = new THREE.Group();
  const body = pivot(root);
  const uniform = felt(0x34507e), skin = clay(0xe0a98a);
  const legs: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const l = pivot(body, s * 0.15, 0.5, 0);
    mk(l, lumpy(new THREE.CylinderGeometry(0.1, 0.09, 0.45, 14, 4), 0.01, seed++), felt(0x283c60), 0, -0.22, 0);
    mk(l, lump(0.12, 0.015), clay(0x2a2626), 0, -0.47, 0.07).scale.set(0.9, 0.55, 1.5);
    legs.push(l);
  }
  const torso = mk(body, lump(0.4, 0.035), uniform, 0, 0.95, 0);
  torso.scale.set(1, 1.2, 0.85);
  for (let i = 0; i < 3; i++) mk(body, new THREE.SphereGeometry(0.035, 10, 8), clay(0xd8b45a), 0, 1.15 - i * 0.18, 0.34);
  const arms: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const a = pivot(body, s * 0.42, 1.25, 0);
    mk(a, lumpy(new THREE.CylinderGeometry(0.08, 0.07, 0.45, 14, 4), 0.01, seed++), uniform, 0, -0.22, 0);
    mk(a, lump(0.09, 0.015), skin, 0, -0.48, 0);
    arms.push(a);
  }
  // A wide Aardman head: big nose, toothy grin, egg eyes, heavy brows.
  const head = pivot(body, 0, 1.68, 0.03);
  mk(head, lump(0.34, 0.03), skin, 0, 0, 0).scale.set(1.25, 0.95, 1);
  mk(head, lump(0.12, 0.01), skin, 0, -0.02, 0.33).scale.set(0.9, 1, 1.1);
  const grin = mk(head, new THREE.SphereGeometry(0.2, 24, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), clay(0x4a1e1e), 0, -0.12, 0.22);
  grin.scale.set(1.3, 0.45, 0.6);
  mk(head, new THREE.BoxGeometry(0.34, 0.05, 0.05), clay(0xfbf7ee), 0, -0.14, 0.34);
  const { eyes, lids } = eggEyes(head, 0.08, 0.1, 0.27, skin);
  const brows: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const b = mk(head, lumpy(new THREE.CapsuleGeometry(0.03, 0.12, 4, 10), 0.005, seed++), clay(0x3a2618), s * 0.08, 0.22, 0.3);
    b.rotation.z = Math.PI / 2 + s * 0.15;
    b.userData.restY = 0.22; b.userData.restRot = Math.PI / 2 + s * 0.15;
    brows.push(b);
  }
  const hat = pivot(head, 0, 0.26, 0);
  hat.userData.restY = 0.26;
  mk(hat, lumpy(new THREE.CylinderGeometry(0.34, 0.38, 0.2, 24, 3), 0.01, seed++), felt(0x283c60), 0, 0.06, 0);
  mk(hat, new THREE.CylinderGeometry(0.28, 0.28, 0.04, 24, 1, false, -Math.PI / 2, Math.PI), clay(0x1a1a1a), 0, -0.02, 0.14);
  root.userData.boil = true;
  const parts: GuardParts = { root, body, head, legs, arms, hat, eyes, brows, lids };
  return { group: root, pose: (p: Parameters<typeof animateGuard>[1], t: number) => animateGuard(parts, p, t, acting) };
}

function stand(): StandRig {
  const g = new THREE.Group();
  const board = canvasTex(256, 256, (c) => { // painted cardboard with brush marks
    c.fillStyle = "#efe2c8"; c.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 120; i++) { c.strokeStyle = `rgba(${150 + hash(i) * 60},${120 + hash(i + 1) * 50},90,0.18)`; c.lineWidth = 2 + hash(i + 2) * 5; c.beginPath(); const y = hash(i + 3) * 256; c.moveTo(0, y); c.lineTo(256, y + (hash(i + 4) - 0.5) * 20); c.stroke(); }
  });
  const shed = mk(g, new THREE.BoxGeometry(3.1, 2.3, 1.3), new THREE.MeshStandardMaterial({ map: board, roughness: 1 }), 0, 1.15, -0.3);
  shed.rotation.y = 0.02;
  const counter = mk(g, new THREE.BoxGeometry(3.2, 1.0, 0.9), card(0xc9452f), 0, 0.5, 0.65);
  counter.rotation.z = -0.012;
  mk(g, new THREE.BoxGeometry(3.3, 0.08, 1.0), card(0x9b6b43), 0, 1.04, 0.65);
  // Felt awning: separate slightly droopy flaps, each a little crooked.
  for (let i = 0; i < 9; i++) {
    const f = mk(g, new THREE.BoxGeometry(0.38, 0.03, 1.2), felt(i % 2 ? 0xf3ead6 : 0xd6452f), -1.55 + i * 0.39, 2.25, 0.5);
    f.rotation.x = 0.45 + (hash(i) - 0.5) * 0.08;
    f.rotation.z = (hash(i + 7) - 0.5) * 0.06;
  }
  const sign = mk(g, new THREE.PlaneGeometry(1.9, 0.5), new THREE.MeshStandardMaterial({ roughness: 1, map: canvasTex(512, 128, (c) => {
    c.fillStyle = "#f0c64a"; c.fillRect(0, 0, 512, 128);
    c.fillStyle = "#b0321f"; c.font = "italic 900 80px Georgia, serif"; c.textAlign = "center"; c.textBaseline = "middle";
    c.save(); c.translate(256, 66); c.rotate(-0.03); c.fillText("Snacks", 0, 0); c.restore();
  }) }), 0.1, 2.7, 0.36);
  sign.rotation.z = 0.04;
  const dog = new THREE.Group();
  mk(dog, lumpy(new THREE.CapsuleGeometry(0.065, 0.2, 6, 12), 0.01, 99), clay(0xc98a3a), 0, 0, 0).rotation.z = Math.PI / 2;
  mk(dog, new THREE.CylinderGeometry(0.014, 0.014, 0.2, 6), card(0xe8d2a6), 0.2, 0, 0).rotation.z = Math.PI / 2;
  dog.position.set(-0.6, 1.14, 0.7);
  dog.userData.home = dog.position.clone();
  g.add(dog);
  return { group: g, cornDog: dog, counterTop: 1.08, pose: () => {} };
}

export const stopmo: SampleStyle = {
  id: "stopmo", name: "Stop-motion", fov: 30,
  setup(scene, renderer) {
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    // Painted backdrop with visible brush strokes, like a studio set.
    scene.background = canvasTex(512, 256, (c) => {
      const gr = c.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, "#9cc4d8"); gr.addColorStop(1, "#e9dcc0");
      c.fillStyle = gr; c.fillRect(0, 0, 512, 256);
      for (let i = 0; i < 18; i++) { c.fillStyle = "rgba(255,255,255,0.35)"; c.beginPath(); c.ellipse(hash(i) * 512, 40 + hash(i + 5) * 80, 40 + hash(i + 2) * 50, 14 + hash(i + 3) * 10, 0, 0, Math.PI * 2); c.fill(); }
    });
    scene.add(new THREE.HemisphereLight(0xfff4e0, 0x5a4a3a, 0.9));
    const key = new THREE.SpotLight(0xffd9a8, 90, 30, 0.6, 0.5, 1.6);
    key.position.set(-5, 9, 7);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.bias = -0.0004;
    scene.add(key, key.target);
    const fill = new THREE.PointLight(0xa8c8ff, 12, 20);
    fill.position.set(6, 3, 5);
    scene.add(fill);
    // Felt grass mat on a painted board, with a few cotton-wool bushes.
    const mat = mk(scene, new THREE.CircleGeometry(16, 48), felt(0x6f9a4a), 0, 0, 0);
    mat.rotation.x = -Math.PI / 2;
    const path = mk(scene, lumpy(new THREE.CircleGeometry(6, 40), 0.1, 7), card(0xd9c29a), 0, 0.01, 0.4);
    path.rotation.x = -Math.PI / 2;
    for (const [x, z, r] of [[-5.5, -3.5, 1], [5, -4, 1.3], [6.5, 1.5, 0.8]]) {
      mk(scene, lumpy(new THREE.CylinderGeometry(0.12, 0.16, 1.3, 10, 3), 0.02, seed++), clay(0x7a5232), x, 0.65, z);
      mk(scene, lump(r, 0.12), felt(0x4f8a3a), x, 1.3 + r * 0.6, z);
    }
  },
  raccoon, guard, stand,
  // Twelve poses a second, like hand-animated puppets.
  quantize: (t) => Math.floor(t * 12) / 12,
  frame(t, scene) {
    const f = Math.round(t * 12);
    scene.traverse((o) => {
      if (!o.userData.boil) return;
      o.rotation.x = (hash(f + o.id) - 0.5) * 0.025;
      o.rotation.z = (hash(f * 3 + o.id) - 0.5) * 0.025;
    });
  },
  mark: (g, ch) => markText(g, ch, { font: "italic 900 100px Georgia, serif", fill: "#b0321f", bg: "#f0c64a", rot: -0.12 }),
};
