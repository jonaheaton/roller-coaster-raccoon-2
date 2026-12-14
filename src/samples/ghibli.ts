// ANIME / GHIBLI: hand-painted sky with towering cumulus, lush grass, crisp two-tone
// cel shading with thin warm-brown outlines. Slimmer, more naturalistic proportions:
// a tanuki-like raccoon with a pointed muzzle and bushy tail, a tall guard with
// expressive anime eyes and swaying hair. Smooth, fluid motion with wind in the grass.
import * as THREE from "three";
import type { SampleStyle, StandRig } from "./types";
import { animateGuard, animateRaccoon, hash, type Acting, type GuardParts, type RaccoonParts } from "./anim";
import { mk, pivot, canvasTex, markText } from "./kit";

const acting: Acting = { squash: 0.15, overlap: 0.85, bounce: 0.05, crouch: 0.9, lean: 0.35, waddle: 0.02, take: 0.55, blink: true };

let grad: THREE.DataTexture | null = null;
const cel = (c: number) => {
  grad ??= (() => { const t = new THREE.DataTexture(new Uint8Array([150, 255]), 2, 1, THREE.RedFormat); t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t; })();
  return new THREE.MeshToonMaterial({ color: c, gradientMap: grad });
};
const S = (r: number) => new THREE.SphereGeometry(r, 28, 20);
const sway: { o: THREE.Object3D; amp: number; ph: number }[] = [];

/** Thin warm-brown outlines (inverted hull), the anime line. */
function outline(root: THREE.Object3D, w = 0.012) {
  const ink = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: { w: { value: w } },
    vertexShader: "uniform float w; void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position + normal * w, 1.0); }",
    fragmentShader: "void main(){ gl_FragColor = vec4(0.27, 0.17, 0.12, 1.0); }",
  });
  const list: THREE.Mesh[] = [];
  root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && !m.userData.noLine) list.push(m); });
  for (const m of list) { const s = new THREE.Mesh(m.geometry, ink); s.userData.noLine = true; m.add(s); }
}

/** Anime eye: tall dark oval, coloured iris, two bright highlights; lid for blinks. */
function animeEye(head: THREE.Object3D, s: number, x: number, y: number, z: number, iris: number, h: number) {
  const e = pivot(head, x, y, z);
  mk(e, S(h * 0.55), new THREE.MeshBasicMaterial({ color: 0xffffff }), 0, 0, 0, false).scale.set(0.8, 1.2, 0.35);
  mk(e, S(h * 0.4), new THREE.MeshBasicMaterial({ color: iris }), 0, -h * 0.05, h * 0.12, false).scale.set(0.8, 1.25, 0.3);
  mk(e, S(h * 0.22), new THREE.MeshBasicMaterial({ color: 0x1a1018 }), 0, -h * 0.02, h * 0.2, false).scale.set(0.8, 1.2, 0.3);
  mk(e, S(h * 0.1), new THREE.MeshBasicMaterial({ color: 0xffffff }), s * -h * 0.1, h * 0.16, h * 0.26, false);
  mk(e, S(h * 0.05), new THREE.MeshBasicMaterial({ color: 0xffffff }), s * h * 0.12, -h * 0.18, h * 0.26, false);
  e.children.forEach((c) => (c.userData.noLine = true));
  const lid = mk(e, S(h * 0.58), cel(0xf0c8a8), 0, 0, 0.005, false);
  lid.scale.set(0.82, 1.22, 0.38); lid.visible = false; lid.userData.noLine = true;
  return { e, lid };
}

function raccoon() {
  const root = new THREE.Group();
  const body = pivot(root);
  const grey = cel(0x8b8478), light = cel(0xe9dfcc), dark = cel(0x3a2f2a);
  // Longer, leaner body; longer legs (more naturalistic).
  const torso = mk(body, S(0.3), grey, 0, 0.5, -0.05);
  torso.scale.set(0.95, 0.85, 1.55);
  mk(body, S(0.2), light, 0, 0.42, 0.18).scale.set(0.95, 0.8, 1.1);
  const head = pivot(body, 0, 0.8, 0.42);
  mk(head, S(0.22), grey, 0, 0, 0).scale.set(1.1, 0.95, 1);
  const muzzle = mk(head, new THREE.ConeGeometry(0.11, 0.26, 20), light, 0, -0.06, 0.25);
  muzzle.rotation.x = Math.PI / 2;
  mk(head, S(0.04), cel(0x1a1416), 0, -0.05, 0.38);
  const mask = mk(head, S(0.16), dark, 0, 0.02, 0.1);
  mask.scale.set(1.5, 0.45, 0.9);
  // Cheek fur tufts.
  for (const s of [-1, 1]) for (let k = 0; k < 3; k++) {
    const tuft = mk(head, new THREE.ConeGeometry(0.05, 0.16, 8), light, s * (0.2 + k * 0.03), -0.06 - k * 0.04, 0.02);
    tuft.rotation.z = s * (1.6 + k * 0.25);
    sway.push({ o: tuft, amp: 0.08, ph: k });
  }
  const lids: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const e = pivot(head, s * 0.1, 0.05, 0.2);
    mk(e, S(0.035), new THREE.MeshBasicMaterial({ color: 0x120c0c }), 0, 0, 0, false).userData.noLine = true;
    mk(e, S(0.012), new THREE.MeshBasicMaterial({ color: 0xffffff }), 0.012, 0.012, 0.03, false).userData.noLine = true;
    const lid = mk(e, S(0.04), dark, 0, 0, 0.002, false); lid.visible = false; lid.userData.noLine = true;
    lids.push(lid);
  }
  const ears: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const e = pivot(head, s * 0.15, 0.17, -0.04);
    mk(e, new THREE.ConeGeometry(0.075, 0.16, 12), dark, 0, 0.07, 0).rotation.z = -s * 0.2;
    ears.push(e);
  }
  const mouth = pivot(head, 0, -0.13, 0.32);
  const legs: THREE.Object3D[] = [];
  for (const [x, z] of [[-0.13, 0.3], [0.13, 0.3], [-0.14, -0.35], [0.14, -0.35]]) {
    const l = pivot(body, x, 0.36, z);
    mk(l, new THREE.CylinderGeometry(0.045, 0.04, 0.34, 12), dark, 0, -0.17, 0);
    mk(l, S(0.05), dark, 0, -0.34, 0.02).scale.set(1, 0.6, 1.4);
    legs.push(l);
  }
  // Big bushy tail, rounded tip.
  const tail: THREE.Object3D[] = [];
  let parent: THREE.Object3D = pivot(body, 0, 0.56, -0.48);
  for (let i = 0; i < 5; i++) {
    const seg = pivot(parent, 0, 0, i === 0 ? 0 : -0.14);
    seg.userData.restX = i === 0 ? -0.35 : 0.08;
    mk(seg, S(0.12 + Math.sin((i / 4) * Math.PI) * 0.04), i % 2 ? dark : grey, 0, 0, -0.07).scale.set(1, 1, 1.25);
    tail.push(seg);
    parent = seg;
  }
  outline(root);
  const parts: RaccoonParts = { root, body, torso, head, legs, tail, ears, lids, mouth };
  return { group: root, mouth, pose: (p: Parameters<typeof animateRaccoon>[1], t: number) => animateRaccoon(parts, p, t, acting) };
}

function guard() {
  const root = new THREE.Group();
  const body = pivot(root);
  const uniform = cel(0x3d5a8a), skin = cel(0xf3cfb0), hairC = cel(0x4a2e22);
  const legs: THREE.Object3D[] = [];
  for (const s of [-1, 1]) { // long legs: taller, slimmer proportions
    const l = pivot(body, s * 0.11, 0.9, 0);
    mk(l, new THREE.CylinderGeometry(0.075, 0.06, 0.82, 14), cel(0x2c3f63), 0, -0.41, 0);
    mk(l, new THREE.BoxGeometry(0.13, 0.08, 0.26), cel(0x2a2420), 0, -0.86, 0.05);
    legs.push(l);
  }
  const torso = mk(body, new THREE.CylinderGeometry(0.2, 0.17, 0.7, 20), uniform, 0, 1.25, 0);
  torso.userData.k = 1;
  mk(body, new THREE.CylinderGeometry(0.205, 0.205, 0.06, 20), cel(0x2a2420), 0, 0.95, 0);
  mk(body, new THREE.BoxGeometry(0.05, 0.06, 0.02), cel(0xf2c14e), -0.08, 1.42, 0.19);
  const arms: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const a = pivot(body, s * 0.25, 1.55, 0);
    mk(a, new THREE.CylinderGeometry(0.055, 0.045, 0.6, 12), uniform, 0, -0.3, 0);
    mk(a, S(0.055), skin, 0, -0.62, 0);
    arms.push(a);
  }
  mk(body, new THREE.CylinderGeometry(0.06, 0.07, 0.1, 12), skin, 0, 1.66, 0); // neck
  const head = pivot(body, 0, 1.88, 0.02);
  mk(head, S(0.2), skin, 0, 0, 0).scale.set(0.95, 1.08, 0.95);
  const eyes: THREE.Object3D[] = [], lids: THREE.Object3D[] = [];
  for (const s of [-1, 1]) { const { e, lid } = animeEye(head, s, s * 0.075, -0.0, 0.17, 0x6a4a2e, 0.09); eyes.push(e); lids.push(lid); }
  const brows: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const b = mk(head, new THREE.BoxGeometry(0.07, 0.012, 0.01), cel(0x3a2418), s * 0.075, 0.075, 0.19, false);
    b.userData.restY = 0.075; b.userData.restRot = -s * 0.1; b.rotation.z = -s * 0.1; b.userData.noLine = true;
    brows.push(b);
  }
  // Hair: a cap of locks plus a ponytail that sways.
  mk(head, new THREE.SphereGeometry(0.215, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.55), hairC, 0, 0.02, -0.01);
  for (let k = 0; k < 5; k++) {
    const lock = mk(head, new THREE.ConeGeometry(0.05, 0.16, 8), hairC, -0.12 + k * 0.06, 0.08, 0.16);
    lock.rotation.x = 2.7; lock.rotation.z = (k - 2) * 0.15;
  }
  const tailPivot = pivot(head, 0, 0.05, -0.2);
  const pony = mk(tailPivot, new THREE.ConeGeometry(0.07, 0.38, 12), hairC, 0, -0.17, -0.02);
  pony.rotation.x = Math.PI + 0.2;
  sway.push({ o: tailPivot, amp: 0.18, ph: 1 });
  const hat = pivot(head, 0, 0.17, 0);
  hat.userData.restY = 0.17;
  mk(hat, new THREE.CylinderGeometry(0.2, 0.22, 0.12, 24), cel(0x2c3f63), 0, 0.04, 0);
  mk(hat, new THREE.CylinderGeometry(0.17, 0.17, 0.02, 24, 1, false, -Math.PI / 2, Math.PI), cel(0x1a1a22), 0, -0.02, 0.09);
  outline(root, 0.01);
  const parts: GuardParts = { root, body, head, legs, arms, hat, eyes, brows, lids };
  return { group: root, pose: (p: Parameters<typeof animateGuard>[1], t: number) => animateGuard(parts, p, t, acting) };
}

function stand(): StandRig {
  const g = new THREE.Group();
  // Wooden stall with a timber frame, painted boards, cloth awning.
  const wood = cel(0xa8744a), plaster = cel(0xf4ead2), red = cel(0xc8483a);
  mk(g, new THREE.BoxGeometry(3.1, 2.3, 1.3), plaster, 0, 1.15, -0.3);
  for (const x of [-1.5, 1.5]) mk(g, new THREE.BoxGeometry(0.14, 2.5, 0.14), wood, x, 1.25, 0.38);
  mk(g, new THREE.BoxGeometry(3.3, 0.16, 0.16), wood, 0, 2.45, 0.38);
  mk(g, new THREE.BoxGeometry(3.2, 1.0, 0.9), red, 0, 0.5, 0.65);
  for (let i = 0; i < 8; i++) mk(g, new THREE.BoxGeometry(0.02, 0.9, 0.01), cel(0x9e3a2e), -1.4 + i * 0.4, 0.5, 1.105);
  mk(g, new THREE.BoxGeometry(3.3, 0.08, 1.0), wood, 0, 1.04, 0.65);
  // Cloth awning panels that ripple in the breeze.
  for (let i = 0; i < 8; i++) {
    const p = pivot(g, -1.4 + i * 0.4, 2.42, 0.38);
    const f = mk(p, new THREE.BoxGeometry(0.4, 0.02, 0.95), cel(i % 2 ? 0xf4ead2 : 0x5f8fb8), 0, 0, 0.45);
    f.rotation.x = 0.42;
    sway.push({ o: p, amp: 0.04, ph: i * 0.7 });
  }
  const sign = mk(g, new THREE.PlaneGeometry(1.7, 0.45), new THREE.MeshBasicMaterial({ map: canvasTex(512, 128, (c) => {
    c.fillStyle = "#3a5f3a"; c.fillRect(0, 0, 512, 128);
    c.strokeStyle = "#e8c070"; c.lineWidth = 8; c.strokeRect(10, 10, 492, 108);
    c.fillStyle = "#f4e6c0"; c.font = "700 70px Georgia, serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("Snacks", 256, 68);
  }) }), 0, 2.78, 0.46, false);
  sign.userData.noLine = true;
  const dog = new THREE.Group();
  mk(dog, new THREE.CapsuleGeometry(0.055, 0.2, 6, 12), cel(0xd39a3a), 0, 0, 0).rotation.z = Math.PI / 2;
  mk(dog, new THREE.CylinderGeometry(0.012, 0.012, 0.2, 6), cel(0xeadcbc), 0.2, 0, 0).rotation.z = Math.PI / 2;
  dog.position.set(-0.6, 1.13, 0.7);
  dog.userData.home = dog.position.clone();
  g.add(dog);
  outline(g, 0.012);
  return { group: g, cornDog: dog, counterTop: 1.08, pose: () => {} };
}

export const ghibli: SampleStyle = {
  id: "ghibli", name: "Anime / Ghibli", fov: 30,
  setup(scene) {
    // Painted sky: deep blue to pale horizon, with towering cumulus.
    scene.background = canvasTex(1024, 512, (c) => {
      const gr = c.createLinearGradient(0, 0, 0, 512);
      gr.addColorStop(0, "#2f7fd8"); gr.addColorStop(0.55, "#8cc6f0"); gr.addColorStop(1, "#e6f2f6");
      c.fillStyle = gr; c.fillRect(0, 0, 1024, 512);
      for (let k = 0; k < 4; k++) { // cloud towers: many overlapping puffs, lit from the top-left
        const cx = 120 + k * 260, cy = 300;
        for (let i = 0; i < 26; i++) {
          const x = cx + (hash(k * 40 + i) - 0.5) * 220, y = cy - hash(k * 40 + i + 9) * 200, r = 30 + hash(k * 40 + i + 3) * 45;
          const cg = c.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.1, x, y, r);
          cg.addColorStop(0, "#ffffff"); cg.addColorStop(0.7, "#f2f6fb"); cg.addColorStop(1, "#c9d9ea");
          c.fillStyle = cg; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
        }
      }
    });
    scene.add(new THREE.HemisphereLight(0xdfefff, 0x6a8aa8, 1.4)); // cool shadow tint
    const sun = new THREE.DirectionalLight(0xfff6e0, 2.4);
    sun.position.set(-6, 10, 5);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0004;
    Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9 });
    scene.add(sun);
    const ground = mk(scene, new THREE.CircleGeometry(30, 64), cel(0x6fae4a), 0, 0, 0);
    ground.rotation.x = -Math.PI / 2;
    const path = mk(scene, new THREE.CircleGeometry(5.5, 48), cel(0xd8c49a), 0, 0.01, 0.6);
    path.rotation.x = -Math.PI / 2;
    // Lush grass clumps that sway in the wind (instanced blades).
    const blade = new THREE.ConeGeometry(0.035, 0.32, 4);
    blade.translate(0, 0.16, 0);
    const grass = new THREE.InstancedMesh(blade, cel(0x5f9e3a), 1400);
    const m = new THREE.Matrix4();
    let n = 0;
    for (let i = 0; i < 4000 && n < 1400; i++) {
      const a = hash(i) * Math.PI * 2, r = 5.6 + hash(i + 1) * 9;
      const x = Math.cos(a) * r, z = Math.sin(a) * r + 0.6;
      if (z < -6) continue;
      m.makeRotationZ((hash(i + 2) - 0.5) * 0.5).setPosition(x, 0, z);
      m.scale(new THREE.Vector3(1, 0.7 + hash(i + 3) * 0.8, 1));
      grass.setMatrixAt(n++, m);
    }
    grass.count = n;
    scene.add(grass);
    sway.push({ o: grass, amp: 0.015, ph: 0 });
    for (const [x, z, r] of [[-5.5, -3.5, 1.2], [5.2, -4.2, 1.5], [6.6, 1.2, 1]]) {
      const tree = new THREE.Group();
      mk(tree, new THREE.CylinderGeometry(0.12, 0.2, 1.6, 10), cel(0x6a4a30), 0, 0.8, 0);
      for (let k = 0; k < 5; k++) mk(tree, S(r * (0.7 + hash(k + x) * 0.3)), cel(k % 2 ? 0x3f8a3a : 0x58a848), (hash(k + 1) - 0.5) * r, 1.6 + r * 0.5 + hash(k + 2) * r * 0.6, (hash(k + 3) - 0.5) * r);
      tree.position.set(x, 0, z);
      outline(tree, 0.02);
      scene.add(tree);
    }
  },
  raccoon, guard, stand,
  frame(t) {
    for (const s of sway) s.o.rotation.z = (s.o.userData.baseZ ??= s.o.rotation.z) + Math.sin(t * 2.2 + s.ph) * s.amp;
  },
  mark: (g, ch) => {
    markText(g, ch, { font: "900 92px 'Trebuchet MS', sans-serif", fill: ch === "!" ? "#e8453c" : "#3d5a8a", stroke: "#ffffff", strokeW: 12 });
    if (ch === "!") { // anime sweat drop
      g.fillStyle = "#9fd4ff"; g.strokeStyle = "#3a6a9a"; g.lineWidth = 4;
      g.beginPath(); g.moveTo(104, 30); g.quadraticCurveTo(122, 58, 104, 66); g.quadraticCurveTo(88, 58, 104, 30); g.fill(); g.stroke();
    }
  },
};
