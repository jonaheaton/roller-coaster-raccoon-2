// Trees and bushes that read as plants rather than geometry: lumpy leaf clusters (noise-displaced
// spheres) in three greens, darker underneath and lighter on top; tapering trunks with a root flare
// and a few limbs; a few species (round broadleaf, tall pine, white birch) so a row of trees isn't a
// row of copies. Render only; everything is seeded so a tree looks the same every load.
import * as THREE from "three";
import type { Style } from "../render/styles";

/** A small seeded random generator. */
export function seeded(seed: number) {
  let s = (Math.abs(Math.floor(seed * 9301 + 49297)) % 233280) + 1;
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
}

/** Three leaf greens from the look's own foliage colour: shade, mid and sunlit. */
export function leafMaterials(style: Style) {
  const base = new THREE.Color(style.palette.foliage);
  const shade = base.clone().offsetHSL(0.01, 0.02, -0.1), sun = base.clone().offsetHSL(-0.03, 0.05, 0.09);
  return [style.material(shade.getHex()), style.material(base.getHex()), style.material(sun.getHex())];
}

const blobCache = new Map<number, THREE.BufferGeometry>();
/** A lumpy leaf cluster: a sphere pushed in and out by smooth noise (variant 0-5). */
export function leafBlob(variant: number): THREE.BufferGeometry {
  const v = ((variant % 6) + 6) % 6;
  const hit = blobCache.get(v);
  if (hit) return hit;
  const geo = new THREE.IcosahedronGeometry(1, 2);
  const p = geo.attributes.position, d = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    d.set(p.getX(i), p.getY(i), p.getZ(i)).normalize();
    const n = Math.sin(d.x * 3.1 + v * 1.7) * Math.cos(d.y * 2.7 - v) + Math.sin(d.z * 3.7 + d.x * 1.3 + v * 0.9) * 0.6;
    const r = 1 + n * 0.14 + Math.sin(d.x * 9 + d.z * 7 + v) * 0.035; // big lumps, plus a little leafy roughness
    p.setXYZ(i, d.x * r, d.y * r * 0.9, d.z * r);
  }
  geo.computeVertexNormals();
  blobCache.set(v, geo);
  return geo;
}

type Kit = { leaf: THREE.Material[]; bark: THREE.Material; birch: THREE.Material; dark: THREE.Material };
export function foliageKit(style: Style): Kit {
  return { leaf: leafMaterials(style), bark: style.material(0x7a5236), birch: style.material(0xeee8dc), dark: style.material(0x3a3a3a) };
}

const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, p: THREE.Object3D) => {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; p.add(m); return m;
};
/** A tapering limb from a to b. */
function limb(a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number, mat: THREE.Material, p: THREE.Object3D) {
  const len = a.distanceTo(b), geo = new THREE.CylinderGeometry(r1, r0, len, 6);
  const m = mesh(geo, mat, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2, p);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  return m;
}

/** A leaf crown of several clusters round (cx, cy, cz), radius R: shaded below, sunlit on top. */
function crown(k: Kit, rnd: () => number, cx: number, cy: number, cz: number, R: number, n: number, p: THREE.Object3D) {
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2, up = rnd() * 2 - 1, d = R * (0.35 + rnd() * 0.45);
    const x = cx + Math.cos(a) * d * Math.sqrt(1 - up * up), y = cy + up * R * 0.55, z = cz + Math.sin(a) * d * Math.sqrt(1 - up * up);
    const s = R * (0.45 + rnd() * 0.25);
    const shade = up < -0.3 ? 0 : up > 0.3 ? 2 : 1;
    const b = mesh(leafBlob(Math.floor(rnd() * 6)), k.leaf[shade], x, y, z, p);
    b.scale.set(s, s * (0.8 + rnd() * 0.25), s); b.rotation.y = rnd() * 6;
  }
  // A big core so there are no see-through gaps.
  const c = mesh(leafBlob(Math.floor(rnd() * 6)), k.leaf[1], cx, cy, cz, p); c.scale.setScalar(R * 0.75);
}

/** A tree: "broad" (round broadleaf), "pine" or "birch". Its base is at the group's origin. */
export function makeNaturalTree(style: Style, seed: number, kind?: "broad" | "pine" | "birch"): THREE.Group {
  const k = foliageKit(style), rnd = seeded(seed), g = new THREE.Group();
  kind ??= (["broad", "broad", "pine", "broad", "birch"] as const)[Math.abs(seed) % 5];
  if (kind === "pine") {
    limb(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 3.6, 0), 0.2, 0.05, k.bark, g);
    // Drooping tiers of needles, each a lumpy cone, smaller toward the top.
    for (let i = 0; i < 4; i++) {
      const r = 1.35 - i * 0.28, y = 0.9 + i * 0.75;
      const tier = mesh(new THREE.ConeGeometry(r, 1.3, 9, 1), k.leaf[i === 3 ? 2 : i === 0 ? 0 : 1], (rnd() - 0.5) * 0.1, y + 0.65, (rnd() - 0.5) * 0.1, g);
      tier.rotation.y = rnd() * 6;
      const pos = (tier.geometry as THREE.BufferGeometry).attributes.position;
      for (let j = 0; j < pos.count; j++) if (pos.getY(j) < 0) { const a = Math.atan2(pos.getZ(j), pos.getX(j)); const w = 1 + Math.sin(a * 4 + i + seed) * 0.12; pos.setXYZ(j, pos.getX(j) * w, pos.getY(j) - Math.abs(Math.sin(a * 4)) * 0.12, pos.getZ(j) * w); }
      tier.geometry.computeVertexNormals();
    }
    return g;
  }
  const birch = kind === "birch", H = birch ? 2.6 : 1.9 + rnd() * 0.4, lean = (rnd() - 0.5) * 0.25;
  const bark = birch ? k.birch : k.bark;
  // Trunk with a root flare, then two or three limbs up into the crown.
  const top = new THREE.Vector3(lean, H, lean * 0.5);
  limb(new THREE.Vector3(0, 0, 0), top, birch ? 0.14 : 0.24, birch ? 0.09 : 0.15, bark, g);
  mesh(new THREE.ConeGeometry(birch ? 0.22 : 0.36, 0.45, 7), bark, 0, 0.18, 0, g);
  if (birch) for (let i = 0; i < 5; i++) { const y = 0.4 + i * 0.42; const m = mesh(new THREE.BoxGeometry(0.1, 0.04, 0.02), k.dark, lean * (y / H), y, 0.125 + lean * 0.5 * (y / H), g); m.rotation.y = rnd() * 0.6; }
  const nl = 2 + Math.floor(rnd() * 2);
  for (let i = 0; i < nl; i++) {
    const a = (i / nl) * Math.PI * 2 + rnd(), end = new THREE.Vector3(top.x + Math.cos(a) * 0.8, H + 0.8 + rnd() * 0.4, top.z + Math.sin(a) * 0.8);
    limb(top.clone().setY(H - 0.2), end, birch ? 0.07 : 0.11, 0.04, bark, g);
  }
  crown(k, rnd, top.x, H + (birch ? 1.25 : 1.2), top.z, birch ? 1.05 : 1.35, birch ? 7 : 9, g);
  return g;
}

/** A bush: a low, wide mound of leaf clusters (darker at the base), with a few flowers or berries on some. */
export function makeNaturalBush(style: Style, seed: number): THREE.Group {
  const k = foliageKit(style), rnd = seeded(seed + 101), g = new THREE.Group();
  const n = 4 + Math.floor(rnd() * 3);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rnd() * 0.6, d = 0.2 + rnd() * 0.3, s = 0.32 + rnd() * 0.16;
    const b = mesh(leafBlob(Math.floor(rnd() * 6)), k.leaf[i % 2 ? 0 : 1], Math.cos(a) * d, s * 0.7, Math.sin(a) * d, g);
    b.scale.set(s * 1.15, s * 0.85, s * 1.15); b.rotation.y = rnd() * 6;
  }
  for (let i = 0; i < 3; i++) { const s = 0.26 + rnd() * 0.1; const b = mesh(leafBlob(Math.floor(rnd() * 6)), k.leaf[2], (rnd() - 0.5) * 0.35, 0.55 + rnd() * 0.12, (rnd() - 0.5) * 0.35, g); b.scale.set(s, s * 0.8, s); }
  if (seed % 3 !== 0) {
    const col = style.material([0xff7aa8, 0xfff2f2, 0xd8404a, 0xffd34a][seed % 4]), geo = new THREE.IcosahedronGeometry(0.045, 0);
    for (let i = 0; i < 9; i++) { const a = rnd() * Math.PI * 2, up = 0.3 + rnd() * 0.6, r = 0.5 + rnd() * 0.1; mesh(geo, col, Math.cos(a) * r * Math.sqrt(1 - up * up) * 1.1, 0.3 + up * 0.45, Math.sin(a) * r * Math.sqrt(1 - up * up) * 1.1, g).castShadow = false; }
  }
  return g;
}
