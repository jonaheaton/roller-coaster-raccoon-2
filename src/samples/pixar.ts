// PIXAR-STYLE 3D: smooth, rounded, appealing shapes; big glossy eyes with lids and
// brows; soft fur sheen; warm key light with a cool rim; full cartoon acting with
// anticipation, squash and stretch, follow-through and a big double-take.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { SampleStyle, StandRig } from "./types";
import { animateGuard, animateRaccoon, type Acting, type GuardParts, type RaccoonParts } from "./anim";
import { mk, pivot, skyTex, stripes, markText, canvasTex } from "./kit";

const acting: Acting = { squash: 1, overlap: 1, bounce: 0.08, crouch: 1, lean: 0.3, waddle: 0.04, take: 1, blink: true };

const fur = (c: number) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.75, sheen: 1, sheenRoughness: 0.6, sheenColor: new THREE.Color(c).lerp(new THREE.Color(0xffffff), 0.45) });
const gloss = (c: number) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.15, clearcoat: 1, clearcoatRoughness: 0.05 });
const soft = (c: number, r = 0.55) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
const S = (r: number, w = 32, h = 24) => new THREE.SphereGeometry(r, w, h);

/** A big, appealing cartoon eye: white, iris, pupil, two highlights, and an eyelid for blinks. */
function eye(parent: THREE.Object3D, r: number, iris: number, x: number, y: number, z: number) {
  const g = pivot(parent, x, y, z);
  mk(g, S(r), gloss(0xffffff), 0, 0, 0, false);
  mk(g, S(r * 0.62), gloss(iris), 0, 0, r * 0.48, false).scale.z = 0.5;
  mk(g, S(r * 0.36), gloss(0x111111), 0, 0, r * 0.66, false).scale.z = 0.5;
  mk(g, S(r * 0.14), new THREE.MeshBasicMaterial({ color: 0xffffff }), r * 0.22, r * 0.25, r * 0.86, false);
  mk(g, S(r * 0.07), new THREE.MeshBasicMaterial({ color: 0xffffff }), -r * 0.2, -r * 0.22, r * 0.88, false);
  const lid = mk(g, S(r * 1.06, 24, 12), fur(0x7d8291), 0, 0, 0, false);
  lid.visible = false;
  return { eye: g, lid };
}

function raccoon() {
  const root = new THREE.Group();
  const body = pivot(root);
  const grey = fur(0x8d93a3), light = fur(0xf1ece4), dark = fur(0x2c2c36);
  const torso = mk(body, S(0.36), grey, 0, 0.42, -0.05);
  torso.scale.set(1, 0.92, 1.2);
  mk(body, S(0.26), light, 0, 0.36, 0.14).scale.set(1, 0.95, 0.9); // belly
  const head = pivot(body, 0, 0.78, 0.28);
  mk(head, S(0.33), grey, 0, 0, 0).scale.set(1.08, 0.95, 1);
  for (const s of [-1, 1]) mk(head, S(0.15), light, s * 0.24, -0.1, 0.12).scale.set(1, 0.8, 0.8); // cheek fluff
  // Bandit mask: two dark ovals behind the eyes.
  for (const s of [-1, 1]) { const m = mk(head, S(0.14), dark, s * 0.13, 0.04, 0.24); m.scale.set(1.3, 0.75, 0.6); m.rotation.z = s * 0.25; }
  const muzzle = mk(head, S(0.15), light, 0, -0.08, 0.3);
  muzzle.scale.set(1.1, 0.8, 1);
  mk(head, S(0.055), gloss(0x1b1b22), 0, -0.03, 0.44); // nose
  const lids: THREE.Object3D[] = [];
  for (const s of [-1, 1]) lids.push(eye(head, 0.085, 0x5a3a1e, s * 0.13, 0.05, 0.29).lid);
  const ears: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const e = pivot(head, s * 0.22, 0.24, -0.02);
    mk(e, S(0.1), grey, 0, 0.06, 0).scale.set(1, 1.2, 0.5);
    mk(e, S(0.06), fur(0xe8a3a8), 0, 0.06, 0.03).scale.set(1, 1.2, 0.4);
    e.rotation.z = -s * 0.3;
    ears.push(e);
  }
  const mouth = pivot(head, 0, -0.18, 0.4);
  const legs: THREE.Object3D[] = [];
  for (const [x, z] of [[-0.16, 0.22], [0.16, 0.22], [-0.17, -0.25], [0.17, -0.25]]) {
    const l = pivot(body, x, 0.26, z);
    mk(l, new THREE.CapsuleGeometry(0.075, 0.14, 8, 16), dark, 0, -0.14, 0);
    mk(l, S(0.085), dark, 0, -0.24, 0.03).scale.set(1, 0.6, 1.2);
    legs.push(l);
  }
  // Big fluffy ringed tail made of a chain of spheres.
  const tail: THREE.Object3D[] = [];
  let parent: THREE.Object3D = pivot(body, 0, 0.45, -0.42);
  for (let i = 0; i < 6; i++) {
    const seg = pivot(parent, 0, 0, i === 0 ? 0 : -0.12);
    seg.userData.restX = i === 0 ? -0.6 : 0.12;
    mk(seg, S(0.13 - i * 0.008), i % 2 ? dark : grey, 0, 0, -0.06).scale.set(1, 1, 1.3);
    tail.push(seg);
    parent = seg;
  }
  const parts: RaccoonParts = { root, body, torso, head, legs, tail, ears, lids, mouth };
  return { group: root, mouth, pose: (p: Parameters<typeof animateRaccoon>[1], t: number) => animateRaccoon(parts, p, t, acting) };
}

function guard() {
  const root = new THREE.Group();
  const body = pivot(root);
  const navy = soft(0x2f4a7a, 0.6), skin = new THREE.MeshPhysicalMaterial({ color: 0xc98a5e, roughness: 0.5, sheen: 0.4, sheenColor: new THREE.Color(0xffc0a0) });
  const legs: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const l = pivot(body, s * 0.16, 0.55, 0);
    mk(l, new THREE.CapsuleGeometry(0.1, 0.32, 8, 16), soft(0x22355a), 0, -0.25, 0);
    mk(l, new RoundedBoxGeometry(0.2, 0.12, 0.32, 3, 0.05), gloss(0x1a1a20), 0, -0.5, 0.05);
    legs.push(l);
  }
  // Pear-shaped torso: big and soft, cartoon proportions.
  const torso = mk(body, S(0.42), navy, 0, 1.0, 0);
  torso.scale.set(1, 1.15, 0.9);
  mk(body, new THREE.TorusGeometry(0.4, 0.05, 12, 32), gloss(0x2a2a2a), 0, 0.8, 0).rotation.x = Math.PI / 2;
  mk(body, new THREE.CylinderGeometry(0.06, 0.06, 0.02, 6), gloss(0xf2c14e), -0.16, 1.2, 0.38).rotation.x = Math.PI / 2;
  const arms: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const a = pivot(body, s * 0.44, 1.25, 0);
    mk(a, new THREE.CapsuleGeometry(0.085, 0.35, 8, 16), navy, 0, -0.25, 0);
    mk(a, S(0.1), skin, 0, -0.5, 0);
    arms.push(a);
  }
  const head = pivot(body, 0, 1.72, 0.02);
  mk(head, S(0.36), skin, 0, 0, 0).scale.set(1, 1.05, 0.95);
  mk(head, S(0.09), skin, 0, -0.04, 0.35); // nose
  const eyes: THREE.Object3D[] = [], lids: THREE.Object3D[] = [], brows: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const e = eye(head, 0.09, 0x3a2414, s * 0.14, 0.06, 0.29);
    e.lid.material = skin;
    eyes.push(e.eye); lids.push(e.lid);
    const b = mk(head, new RoundedBoxGeometry(0.16, 0.04, 0.04, 2, 0.015), soft(0x2a1c14), s * 0.15, 0.2, 0.32, false);
    b.userData.restY = 0.2; b.userData.restRot = s * 0.1; b.rotation.z = s * 0.1;
    brows.push(b);
  }
  // Hair bun and police cap.
  mk(head, S(0.16), soft(0x2a1c14), 0, 0.12, -0.34);
  const hat = pivot(head, 0, 0.27, 0);
  hat.userData.restY = 0.27;
  mk(hat, new THREE.CylinderGeometry(0.33, 0.36, 0.2, 32), soft(0x22355a), 0, 0.08, 0);
  mk(hat, new THREE.CylinderGeometry(0.26, 0.26, 0.03, 32, 1, false, -Math.PI / 2, Math.PI), gloss(0x111111), 0, -0.01, 0.12);
  mk(hat, S(0.05), gloss(0xf2c14e), 0, 0.1, 0.33);
  const parts: GuardParts = { root, body, head, legs, arms, hat, eyes, brows, lids };
  return { group: root, pose: (p: Parameters<typeof animateGuard>[1], t: number) => animateGuard(parts, p, t, acting) };
}

function stand(): StandRig {
  const g = new THREE.Group();
  const cream = soft(0xfff2dc, 0.45), red = soft(0xe8524a, 0.4);
  mk(g, new RoundedBoxGeometry(3.2, 2.4, 1.4, 4, 0.12), cream, 0, 1.2, -0.3);
  mk(g, new RoundedBoxGeometry(3.3, 1.0, 0.9, 4, 0.1), red, 0, 0.5, 0.65); // counter
  mk(g, new RoundedBoxGeometry(3.45, 0.1, 1.0, 3, 0.04), cream, 0, 1.03, 0.65);
  // Curved striped awning with scallops.
  // Gently bowed awning: a bent plane, sloping down toward the front.
  const awGeo = new THREE.PlaneGeometry(3.5, 1.3, 1, 12);
  const ap = awGeo.attributes.position;
  for (let i = 0; i < ap.count; i++) ap.setZ(i, Math.sin(((ap.getY(i) + 0.65) / 1.3) * Math.PI) * 0.12);
  awGeo.computeVertexNormals();
  const aw = mk(g, awGeo, new THREE.MeshStandardMaterial({ map: stripes("#e8524a", "#fff2dc", 14), side: THREE.DoubleSide, roughness: 0.5 }), 0, 2.2, 0.55);
  aw.rotation.x = -1.05;
  for (let i = 0; i < 12; i++) mk(g, S(0.15, 16, 8), i % 2 ? red : cream, -1.6 + i * 0.29, 1.86, 1.12).scale.set(1, 0.6, 0.4);
  const sign = mk(g, new THREE.PlaneGeometry(2.2, 0.55), new THREE.MeshBasicMaterial({ map: canvasTex(512, 128, (c) => {
    c.fillStyle = "#ffc53d"; c.beginPath(); c.roundRect(4, 4, 504, 120, 40); c.fill();
    c.fillStyle = "#e8524a"; c.font = "900 84px 'Trebuchet MS', sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("SNACKS", 256, 68);
  }), transparent: true }), 0, 2.75, 0.45, false);
  sign.castShadow = false;
  // Corn dog on the counter (the prize).
  const dog = new THREE.Group();
  mk(dog, new THREE.CapsuleGeometry(0.06, 0.2, 8, 16), soft(0xd99a3a, 0.4), 0, 0, 0).rotation.z = Math.PI / 2;
  mk(dog, new THREE.CylinderGeometry(0.012, 0.012, 0.2, 8), soft(0xe8d2a6), 0.2, 0, 0).rotation.z = Math.PI / 2;
  dog.position.set(-0.6, 1.13, 0.7);
  dog.userData.home = dog.position.clone();
  g.add(dog);
  return { group: g, cornDog: dog, counterTop: 1.08, pose: () => {} };
}

export const pixar: SampleStyle = {
  id: "pixar", name: "Pixar-style 3D", fov: 30,
  setup(scene, renderer) {
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    scene.background = skyTex([[0, "#7fb8ec"], [0.6, "#cfe6f7"], [1, "#fde7c8"]]);
    scene.add(new THREE.HemisphereLight(0xcfe6ff, 0x8a7a5a, 1.2));
    const key = new THREE.DirectionalLight(0xffe2c0, 2.6);
    key.position.set(-5, 8, 6);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.radius = 6;
    key.shadow.bias = -0.0004;
    Object.assign(key.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8 });
    scene.add(key);
    const rim = new THREE.DirectionalLight(0xbfd8ff, 1.8);
    rim.position.set(3, 4, -8);
    scene.add(rim);
    const ground = mk(scene, new THREE.CircleGeometry(14, 64), soft(0xf2d9ae, 0.8), 0, 0, 0);
    ground.rotation.x = -Math.PI / 2;
    const grass = mk(scene, new THREE.RingGeometry(6.5, 30, 64), soft(0x7cc46a, 0.9), 0, 0.005, 0);
    grass.rotation.x = -Math.PI / 2;
    for (const [x, z, r] of [[-6, -4, 1.2], [5.5, -4.5, 1.5], [7, 1, 1]]) {
      mk(scene, new THREE.CylinderGeometry(0.12, 0.18, 1.4, 16), soft(0x8a5a3a), x, 0.7, z);
      mk(scene, S(r), fur(0x58b05a), x, 1.4 + r * 0.7, z);
    }
  },
  raccoon, guard, stand,
  mark: (g, ch) => markText(g, ch, { font: "900 96px 'Trebuchet MS', sans-serif", fill: ch === "!" ? "#ff4d4d" : "#ffc53d", stroke: "#ffffff", strokeW: 14 }),
};
