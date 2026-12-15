// The park's ground (hills, paths, plazas, the lake and creek, the street and alley outside),
// its curving fence with the front gate and ivy patches, and the walls round the outside.
// Built once from the layout; render only.
import * as THREE from "three";
import { FENCE_PTS, LAYOUT, boxes, insidePark, smoothCurve, type Pt } from "../sim/level";
import { WATER_Y, groundAt, terrainAt } from "../render/terrain";
import type { Style } from "../render/styles";

/** A flat ribbon of width w that follows the ground along pts (paths, the creek, the street). */
function ribbon(pts: Pt[], w: number, lift: number, closed = false): THREE.BufferGeometry {
  const P = smoothCurve(pts, closed, 0.6);
  if (closed) P.push(P[0]);
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  let run = 0;
  P.forEach(([x, z], i) => {
    const [ax, az] = P[Math.max(0, i - 1)], [bx, bz] = P[Math.min(P.length - 1, i + 1)];
    let dx = bx - ax, dz = bz - az; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    const nx = -dz * w / 2, nz = dx * w / 2;
    if (i > 0) run += Math.hypot(x - P[i - 1][0], z - P[i - 1][1]);
    for (const s of [-1, 1]) { const px = x + nx * s, pz = z + nz * s; pos.push(px, groundAt(px, pz) + lift, pz); uv.push(s < 0 ? 0 : w / 2, run / 2); }
    if (i > 0) { const k = i * 2; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** A flat disc of radius r on the ground at (x, z). */
function disc(x: number, z: number, r: number, lift: number) {
  const g = new THREE.CircleGeometry(r, 40);
  g.rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, groundAt(p.getX(i) + x, p.getZ(i) + z) + lift);
  g.translate(x, 0, z);
  g.computeVertexNormals();
  return g;
}

function tileTexture(base: THREE.Color, line: number) {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const x = c.getContext("2d")!;
  x.fillStyle = `#${base.getHexString()}`; x.fillRect(0, 0, 64, 64);
  x.strokeStyle = `#${base.clone().offsetHSL(0, 0, line).getHexString()}`; x.lineWidth = 2;
  for (let i = 0; i <= 64; i += 32) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 64); x.stroke(); x.beginPath(); x.moveTo(0, i); x.lineTo(64, i); x.stroke(); }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function makeParkGround(style: Style): THREE.Group {
  const g = new THREE.Group();
  const shadows = style.shadows;
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material) => { const m = new THREE.Mesh(geo, mat); m.receiveShadow = shadows; g.add(m); return m; };

  // Terrain: grass inside the fence (darker in hollows, sunnier up the hills), pavement outside.
  const W = 132, D = 112, cx = 2, cz = 7; // (wide enough for the zoo to the west and the festival green and street to the south)
  const geo = new THREE.PlaneGeometry(W, D, 264, 224);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position, cols: number[] = [];
  const grassA = new THREE.Color(style.palette.grass), grassB = new THREE.Color(style.palette.grass2), sun = new THREE.Color(0xd8e07a), pave = new THREE.Color(0xb9b4a8);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + cx, z = pos.getZ(i) + cz, h = terrainAt(x, z);
    pos.setY(i, h); pos.setX(i, x); pos.setZ(i, z);
    let c: THREE.Color;
    if (insidePark(x, z) || z < -26 || z > LAYOUT.outside.street_south.z + 3.2) { // (lawns across the street)
      const n = Math.sin(x * 0.31) * Math.cos(z * 0.27) * 0.5 + 0.5;
      c = grassA.clone().lerp(grassB, n).lerp(sun, Math.max(0, Math.min(0.35, (h - 2) * 0.06)));
    } else c = pave.clone().offsetHSL(0, 0, Math.sin(x * 1.7) * Math.cos(z * 1.3) * 0.015);
    cols.push(c.r, c.g, c.b);
  }
  geo.setAttribute("color", new THREE.Float32BufferAttribute(cols, 3));
  geo.computeVertexNormals();
  const grassMat = (style.material("grass") as THREE.MeshStandardMaterial).clone();
  grassMat.color.set(0xffffff); grassMat.vertexColors = true;
  add(geo, grassMat);

  // Paths and plazas: tiled paving that follows the ground.
  const pathCol = new THREE.Color(style.palette.path);
  const tex = tileTexture(pathCol, -0.08);
  const pathMat = style.material("cream", { map: tex });
  for (const p of LAYOUT.paths) {
    if (p.name === "Lake bridge") continue; // planks, drawn with the bridge
    add(ribbon(p.pts, 2.6, 0.035, !!p.closed), pathMat).renderOrder = 1;
  }
  const plazaTex = tex.clone(); plazaTex.repeat.set(1, 1); plazaTex.needsUpdate = true;
  for (const [x, z, r] of [[0, 5, 7.5], [0, 17, 6]] as [number, number, number][]) {
    const d = disc(x, z, r, 0.03);
    const uv = d.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * r, uv.getY(i) * r);
    add(d, pathMat);
  }

  // Water: the lake and the creek running down from the ridge.
  const waterMat = style.material("water", { transparent: true, opacity: 0.9, smooth: true });
  const lake = boxes.find((b) => b.kind === "water")!.poly!;
  const shape = new THREE.Shape(lake.map(([x, z]) => new THREE.Vector2(x, -z)));
  const lakeGeo = new THREE.ShapeGeometry(shape, 12);
  lakeGeo.rotateX(-Math.PI / 2);
  const lm = add(lakeGeo, waterMat); lm.position.y = WATER_Y;
  add(ribbon(LAYOUT.terrain.creek, 1.4, 0.06), waterMat);

  // Outside: the street (with a centre line), the sidewalk and the alley are the pavement above;
  // the street itself is darker asphalt.
  const asphalt = style.material(0x6c6f78);
  const SZ = LAYOUT.outside.street_south.z;
  add(ribbon([[-42, SZ], [0, SZ], [44, SZ]], 4.4, 0.03), asphalt);
  add(ribbon([[41.2, SZ - 2], [41.2, 0], [41.2, -15]], 4, 0.03), asphalt);
  const lineMat = style.material("cream");
  for (let x = -40; x < 42; x += 4) add(ribbon([[x, SZ], [x + 2, SZ]], 0.15, 0.05), lineMat);
  return g;
}

/** The fence: a hedge with iron railings along the curve, the front gate, and ivy-covered patches you can climb. */
export function makeFence(style: Style): THREE.Group {
  const g = new THREE.Group();
  const hedge = style.material("foliage"), rail = style.material("dark"), ivyM = style.material(0x3f8f3a), brick = style.material(0xb8705a);
  const mesh = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, ry = 0) => { const me = new THREE.Mesh(geo, m); me.position.set(x, y, z); me.rotation.y = ry; me.castShadow = style.shadows; me.receiveShadow = style.shadows; g.add(me); return me; };
  for (const bx of boxes) {
    if (!bx.seg) continue;
    const [ax, az, ex, ez] = bx.seg, len = Math.hypot(ex - ax, ez - az), ry = Math.atan2(-(ez - az), ex - ax);
    const mx = (ax + ex) / 2, mz = (az + ez) / 2, y = groundAt(mx, mz);
    if (bx.kind === "fence") {
      mesh(new THREE.BoxGeometry(len + 0.3, 1.5, 1.1), hedge, mx, y + 0.75, mz, ry);
      mesh(new THREE.BoxGeometry(len + 0.05, 0.08, 0.08), rail, mx, y + 2.0, mz, ry);
      for (let k = 0; k < Math.max(1, Math.round(len / 0.6)); k++) {
        const u = (k + 0.5) / Math.max(1, Math.round(len / 0.6)), px = ax + (ex - ax) * u, pz = az + (ez - az) * u;
        mesh(new THREE.CylinderGeometry(0.035, 0.035, 2.1, 5), rail, px, groundAt(px, pz) + 1.05, pz);
      }
    } else if (bx.kind === "ivy") {
      mesh(new THREE.BoxGeometry(len, bx.y1, bx.th!), brick, mx, y + bx.y1 / 2, mz, ry);
      const leaves = mesh(new THREE.BoxGeometry(len * 0.92, bx.y1 * 0.9, bx.th! + 0.12), ivyM, mx, y + bx.y1 * 0.47, mz, ry);
      leaves.scale.set(1, 1, 1);
    } else if (bx.kind === "bound") {
      mesh(new THREE.BoxGeometry(len, 3.2, bx.th!), style.material(0xa08a78), mx, y + 1.6, mz, ry);
    }
  }
  // The front gate: two red posts and an arch sign.
  const [gx, gz] = LAYOUT.gate, gy = groundAt(gx, gz);
  for (const s of [-1, 1]) mesh(new THREE.CylinderGeometry(0.28, 0.32, 3.4, 10), style.material("red"), gx + s * 2.5, gy + 1.7, gz);
  mesh(new THREE.BoxGeometry(5.6, 0.7, 0.3), style.material("yellow"), gx, gy + 3.6, gz);
  return g;
}
