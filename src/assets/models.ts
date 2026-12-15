// Code-built low-poly models. One palette for the whole game.
import * as THREE from "three";
import type { Box, Kind } from "../sim/level";
import type { Style } from "../render/styles";

export const palette = {
  fur: 0x8a8f99,
  furLight: 0xd9d6cf,
  mask: 0x2b2d33,
  scarf: [0xff8a3d, 0x3ec7c2] as const,
  grass: 0x6fae5a,
  path: 0xe8d6b0,
  sky: 0xffd9a8,
};

const kindColor: Partial<Record<Kind, number>> = {
  fence: 0x7a6a58, dumpster: 0x3f7f5b, crate: 0xb98a52, stand: 0xe86a5c, counter: 0xf2e2c4,
  awning: 0xf4b942, fountain: 0xb9c3cc, basin: 0x9fb0bf, carousel: 0xc76fae, pole: 0xf2d16b,
  roof: 0xe25f8f, booth: 0x5b8fd9, bench: 0x9b6b43, lamp: 0x2f3542, queue: 0xc9ccd1, station: 0x8d7bd1,
  wall: 0xa8a29a, ivy: 0x3f8f3a, gatepost: 0xe5303a, water: 0x5bb4e8, bound: 0xa08a78,
};

export const mat = (color: number, extra: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.85, ...extra });

export function makeBox(bx: Box): THREE.Mesh {
  const h = bx.y1 - bx.y0;
  const m: THREE.Mesh = new THREE.Mesh(new THREE.BoxGeometry(bx.w, h, bx.d), mat(kindColor[bx.kind] ?? 0xb0a89c));
  m.position.set(bx.x, bx.y0 + h / 2, bx.z);
  m.castShadow = bx.kind !== "fence";
  // Climbable things get a light top edge so players can read "I can stand there".
  if (bx.climbable) {
    // Sits slightly proud of the top face so the two never z-fight.
    const lip = new THREE.Mesh(new THREE.BoxGeometry(bx.w + 0.04, 0.06, bx.d + 0.04), mat(0xfff3d6));
    lip.position.y = h / 2 - 0.01;
    lip.scale.set(1, 1, 1);
    m.add(lip);
  }
  return m;
}

export function makeRaccoon(player: 0 | 1, style?: Style): THREE.Group {
  const g = new THREE.Group();
  const sm = (c: "fur" | "furLight" | "mask" | "scarf0" | "scarf1") => (style ? style.material(c, { smooth: (style.id === "diorama" || style.id === "clay") }) : null);
  const fur = sm("fur") ?? mat(palette.fur), light = sm("furLight") ?? mat(palette.furLight), dark = sm("mask") ?? mat(palette.mask);
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = g) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const body = add(new THREE.SphereGeometry(0.32, 8, 6), fur, 0, 0.32, 0);
  body.scale.set(1, 0.85, 1.25);
  add(new THREE.SphereGeometry(0.2, 8, 6), light, 0, 0.26, 0.12).scale.set(1, 0.8, 1.2); // belly
  const head = new THREE.Group();
  head.position.set(0, 0.52, 0.34);
  g.add(head);
  add(new THREE.SphereGeometry(0.22, 8, 6), fur, 0, 0, 0, head);
  add(new THREE.BoxGeometry(0.4, 0.09, 0.1), dark, 0, 0.03, 0.15, head); // the bandit mask
  for (const s of [-1, 1]) {
    add(new THREE.SphereGeometry(0.035, 6, 4), style ? style.material("cream", { emissive: true }) : mat(0xffffff), 0.08 * s, 0.04, 0.21, head);
    add(new THREE.ConeGeometry(0.08, 0.14, 4), dark, 0.13 * s, 0.2, -0.02, head); // ears
    add(new THREE.CylinderGeometry(0.05, 0.05, 0.18, 5), dark, 0.16 * s, 0.08, 0.1); // front legs
    add(new THREE.CylinderGeometry(0.05, 0.05, 0.18, 5), dark, 0.16 * s, 0.08, -0.22); // back legs
  }
  const snout = add(new THREE.ConeGeometry(0.09, 0.18, 6), light, 0, -0.04, 0.24, head);
  snout.rotation.x = Math.PI / 2;
  add(new THREE.SphereGeometry(0.035, 6, 4), dark, 0, -0.04, 0.34, head); // nose
  // Ringed tail.
  const tail = new THREE.Group();
  tail.position.set(0, 0.38, -0.38);
  tail.rotation.x = -0.9;
  g.add(tail);
  for (let i = 0; i < 5; i++) {
    const r = 0.11 - i * 0.012;
    add(new THREE.CylinderGeometry(r, r, 0.1, 7), i % 2 ? dark : fur, 0, i * 0.1, 0, tail);
  }
  // Scarf so the two players can tell their raccoons apart.
  const scarf = add(new THREE.TorusGeometry(0.17, 0.05, 5, 10), sm(player ? "scarf1" : "scarf0") ?? mat(palette.scarf[player]), 0, 0.42, 0.25);
  scarf.rotation.x = Math.PI / 2 - 0.4;
  g.userData.tail = tail;
  g.userData.head = head;
  return g;
}

/** The roller coaster on the skyline: visible from the first second, ridden in the finale. */
export function makeCoaster(): THREE.Group {
  const g = new THREE.Group();
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < 80; i++) {
    const a = (i / 80) * Math.PI * 2;
    const x = Math.cos(a) * 16;
    const z = -22 + Math.sin(a) * 4;
    const y = 4 + 5 * Math.max(0, Math.sin(a * 2 + 0.6)) + 3 * Math.max(0, Math.sin(a * 3 - 1));
    pts.push(new THREE.Vector3(x, y, z));
  }
  const curve = new THREE.CatmullRomCurve3(pts, true);
  const track = new THREE.Mesh(new THREE.TubeGeometry(curve, 300, 0.18, 6, true), mat(0xe2463f));
  track.castShadow = true;
  g.add(track);
  const support = mat(0xf2f2ee);
  for (let i = 0; i < 80; i += 4) {
    const p = pts[i];
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, p.y, 5), support);
    leg.position.set(p.x, p.y / 2, p.z);
    g.add(leg);
  }
  return g;
}

export function makeTree(): THREE.Group {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.2, 1.2, 5), mat(0x7a5536));
  trunk.position.y = 0.6;
  const top = new THREE.Mesh(new THREE.IcosahedronGeometry(1.1, 0), mat(0x4f9a4a));
  top.position.y = 1.9;
  top.castShadow = trunk.castShadow = true;
  g.add(trunk, top);
  return g;
}

// Register every model here so models.html can show them all.
export const catalog: Record<string, () => THREE.Object3D> = {
  raccoon: () => makeRaccoon(0), raccoon2: () => makeRaccoon(1), coaster: makeCoaster, tree: makeTree,
};
