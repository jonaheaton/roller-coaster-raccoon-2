// Draws the messes (sim/messes.ts): the food-court bins, standing or on their sides, the litter, the condiment table and the lane of
// ketchup (one flat shape, laid over the ground). The bins and the litter are each one instanced mesh
// plus its ink outline, however many pieces there are. Where every wrapper lies is worked out here from the mess's id.
// Render only: reads GameState, never changes it.
import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { GameState } from "../sim/state";
import { BALLOONS, BIN, BIN_SPOTS, BINS, CONDIMENTS, POPCART } from "../sim/level";
import { type Mess, foamReach, inFoam, messReach, binsUp, laneLeft, lanePoint, litterPieces, litterSpots, messAmount, messOf, scatter } from "../sim/messes";
import { FOUNTAIN } from "../sim/world";
import { defaultTunables } from "../sim/tunables";
import { inkMatInstanced } from "./crowd-view";
import { OWL, TANGLE } from "../sim/nightowl";
import { inkOutlines } from "../assets/cel";
import { fuseFigure, mergeStatic } from "./merge";
import { groundAt } from "./terrain";
import type { Style } from "./styles";

const CREAM = 0xfff6e2, RED = 0xe5303a, YELLOW = 0xffcf33, DARK = 0x23202a;
/** A shape with its colour baked into the vertices, so that differently coloured parts are one draw. */
function part(geo: THREE.BufferGeometry, color: number, place: (o: THREE.Object3D) => void = () => {}) {
  const o = new THREE.Object3D(); place(o); o.updateMatrix();
  const g = geo.index ? geo.toNonIndexed() : geo.clone(); g.deleteAttribute("uv"); g.applyMatrix4(o.matrix);
  const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  g.setAttribute("color", new THREE.BufferAttribute(a, 3));
  return g;
}

export function createMessView(scene: THREE.Scene, style: Style) {
  const root = new THREE.Group(); root.name = "messes"; scene.add(root);
  const mat = (style.material(0xffffff) as THREE.Material).clone() as THREE.MeshToonMaterial; mat.vertexColors = true;
  const middle = new THREE.Vector3(BINS.x, groundAt(BINS.x, BINS.z) + 0.4, BINS.z);
  const tone = new THREE.Color();
  /** One mesh for all the copies, and its outline. Both stay in this corner of the park, so say so: then they're only drawn when it's in view. */
  function copies(parts: THREE.BufferGeometry[], n: number, ink: number, shadow: boolean, at = { middle, r: 4.5, name: "" }) {
    const geo = mergeGeometries(parts)!, out: THREE.InstancedMesh[] = [new THREE.InstancedMesh(geo, mat, n)];
    out[0].castShadow = shadow; out[0].receiveShadow = style.shadows;
    if (style.outline !== null) {
      const hull = new THREE.BufferGeometry(); hull.setAttribute("position", geo.attributes.position.clone());
      const h = mergeVertices(hull, 1e-3); h.computeVertexNormals();
      out.push(new THREE.InstancedMesh(h, inkMatInstanced(style.outline, ink), n)); out[1].userData.outline = true;
    }
    for (const m of out) { m.boundingSphere = new THREE.Sphere(at.middle, at.r); m.boundingBox = new THREE.Box3().setFromCenterAndSize(at.middle, new THREE.Vector3(at.r * 1.4, 1.6, at.r * 1.4)); m.userData.noOutline = true; m.count = 0; if (at.name) { m.name = at.name; m.visible = false; m.userData.noCull = true; scene.add(m); } else root.add(m); }
    return { hue(i: number, c: number) { out[0].setColorAt(i, tone.set(c)); if (out[0].instanceColor) out[0].instanceColor.needsUpdate = true; }, around(p: THREE.Vector3, r: number) { for (const m of out) m.boundingSphere!.set(p, r); }, set(i: number, m4: THREE.Matrix4) { for (const m of out) m.setMatrixAt(i, m4); }, show(k: number) { for (const m of out) { m.count = k; m.visible = k > 0; m.instanceMatrix.needsUpdate = true; } } };
  }
  // A bin: a fat green tub with a pale band and a bag folded over the rim, dark inside.
  const R = BIN.w / 2, cyl = (rt: number, rb: number, h: number) => new THREE.CylinderGeometry(rt, rb, h, 12);
  const bins = copies([
    part(cyl(R, R * 0.82, BIN.h - 0.06), 0x1f8f6a, (o) => o.position.set(0, (BIN.h - 0.06) / 2, 0)),
    part(cyl(R * 0.97, R * 0.93, 0.16), CREAM, (o) => { o.position.set(0, BIN.h * 0.5, 0); o.scale.setScalar(1.03); }),
    part(cyl(R * 1.12, R * 1.08, 0.1), CREAM, (o) => o.position.set(0, BIN.h - 0.05, 0)),
    part(cyl(R * 0.9, R * 0.9, 0.02), DARK, (o) => o.position.set(0, BIN.h + 0.005, 0)),
  ], BIN_SPOTS.length, 0.02, style.shadows);
  // A handful of rubbish: a paper cup on its side, a screwed-up wrapper and a flat one.
  const n = defaultTunables.litter_max_pieces;
  const litter = copies([
    part(cyl(0.1, 0.07, 0.24), RED, (o) => { o.position.set(-0.13, 0.1, 0.02); o.rotation.set(0, 0.5, 1.45); }),
    part(cyl(0.105, 0.105, 0.03), CREAM, (o) => { o.position.set(-0.25, 0.12, 0.08); o.rotation.set(0, 0.5, 1.45); }),
    part(new THREE.IcosahedronGeometry(0.12, 0), CREAM, (o) => { o.position.set(0.14, 0.09, -0.12); o.scale.set(1.1, 0.75, 1); }),
    part(new THREE.BoxGeometry(0.26, 0.03, 0.2), YELLOW, (o) => { o.position.set(0.12, 0.04, 0.16); o.rotation.set(0.12, 0.7, 0.1); }),
  ], n, 0.014, false);

  // The balloon cart's balloons, each with its string: over the cart, adrift, or bunched up in the Night Owl's rail.
  const bn = defaultTunables.balloon_count, HUES = [0xf0322c, 0xffcf1a, 0xff5fae, 0x25b85a, 0x2f7ff0, 0xff8a1f, 0x9a4fe0];
  const bunch = copies([
    part(new THREE.SphereGeometry(0.27, 12, 9), 0xffffff, (o) => o.scale.set(1, 1.2, 1)), part(new THREE.ConeGeometry(0.06, 0.09, 6), 0xffffff, (o) => o.position.set(0, -0.35, 0)), part(cyl(0.012, 0.012, 0.95), CREAM, (o) => o.position.set(0, -0.85, 0)),
  ], bn, 0.016, false, { middle: new THREE.Vector3(BALLOONS.x, groundAt(BALLOONS.x, BALLOONS.z) + 2.5, BALLOONS.z), r: 2.5, name: "balloons" });
  for (let i = 0; i < bn; i++) bunch.hue(i, HUES[i % HUES.length]);
  const ups = new Float32Array(bn).fill(1), home = groundAt(BALLOONS.x, BALLOONS.z), rail = groundAt(TANGLE.x, TANGLE.z) + OWL.railY;

  // Popcorn: fat pale clumps with butter on them, much bigger and yellower than the litter, and all over the place.
  const CORN = 0xfffae0, BUTTER = 0xffbe2e, pn = defaultTunables.popcorn_max_pieces, lump = (x: number, y: number, z: number, r: number, c: number) => part(new THREE.IcosahedronGeometry(r, 1), c, (o) => { o.position.set(x, y, z); o.rotation.set(x * 9, z * 7, 0); });
  /** One popped kernel: four pale lobes bursting out of a buttery middle. */
  const kernel = (x: number, y: number, z: number, r: number, turn: number) => [lump(x, y + r * 0.42, z, r * 0.62, BUTTER), ...[0, 1, 2, 3].map((k) => { const a = turn + k * 1.571, up = k % 2 ? 0.15 : 0.55; return lump(x + Math.sin(a) * r * 0.62, y + r * up, z + Math.cos(a) * r * 0.62, r * (k % 2 ? 0.6 : 0.68), CORN); })];
  const corn = copies([
    ...kernel(0, 0.1, 0, 0.2, 0.3), ...kernel(0.3, 0.06, 0.1, 0.16, 1.1), ...kernel(-0.24, 0.06, 0.2, 0.17, 0.7), ...kernel(-0.1, 0.06, -0.3, 0.16, 0.1), ...kernel(0.46, 0.04, -0.3, 0.12, 0.9), ...kernel(-0.5, 0.04, -0.14, 0.13, 0.5), ...kernel(0.12, 0.04, 0.5, 0.12, 0.2),
  ], pn, 0.014, false, { middle: new THREE.Vector3(POPCART.x, groundAt(POPCART.x, POPCART.z) + 0.3, POPCART.z), r: 6.5, name: "popcorn" });
  let cornId = 0, cornSpots: ReturnType<typeof scatter> = [], corny = false; const cornSize = new Float32Array(pn);
  // The popcorn cart: a red trolley with a copper kettle under a big lid at one end, and a dial the size of a dinner plate at the other.
  const pop = new THREE.Group(), lid = new THREE.Group(), dial = new THREE.Group(), PC = POPCART; pop.name = "popcart";
  {
    const add = (g: THREE.BufferGeometry, c: number, x: number, y: number, z: number, to: THREE.Object3D = pop) => { const m = new THREE.Mesh(g, style.material(c, { smooth: true })); m.position.set(x, y, z); m.castShadow = style.shadows; to.add(m); return m; };
    const box = (w: number, h: number, d: number, c: number, x: number, y: number, z: number) => add(new THREE.BoxGeometry(w, h, d), c, x, y, z), W = PC.w, D = PC.d, H = PC.h;
    box(W, H - 0.42, D, RED, 0, (H + 0.3) / 2, 0); box(W + 0.1, 0.1, D + 0.1, CREAM, 0, H - 0.05, 0);
    for (let i = 0; i < 4; i++) box(W / 8, H - 0.5, D + 0.03, CREAM, -W / 2 + (i * 2 + 1.5) * (W / 8), (H + 0.26) / 2, 0);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const w2 = add(cyl(0.27, 0.27, 0.08), YELLOW, sx * W * 0.32, 0.27, sz * (D / 2 + 0.02)); w2.rotation.x = Math.PI / 2; const hub = add(cyl(0.09, 0.09, 0.12), RED, sx * W * 0.32, 0.27, sz * (D / 2 + 0.02)); hub.rotation.x = Math.PI / 2; }
    add(cyl(0.44, 0.36, 0.2), 0xc8743a, -0.35, H + 0.08, 0); // the kettle
    lid.position.set(-0.35, H + 0.18, 0); pop.add(lid);
    const dome = add(new THREE.SphereGeometry(0.45, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), 0xd9e2ea, 0, 0, 0, lid); dome.scale.y = 0.55; add(new THREE.SphereGeometry(0.08, 8, 6), DARK, 0, 0.29, 0, lid);
    // The heat dial, facing up and out over the east end, with its pointer; and a paper bag of the last batch.
    dial.position.set(W / 2 - 0.12, H + 0.16, 0.12); dial.rotation.set(0.5, 0, -0.5, "ZXY"); pop.add(dial);
    add(cyl(0.24, 0.24, 0.07), CREAM, 0, 0, 0, dial); add(cyl(0.18, 0.18, 0.09), DARK, 0, 0.01, 0, dial); add(new THREE.BoxGeometry(0.07, 0.05, 0.2), RED, 0, 0.07, 0.09, dial);
    add(cyl(0.13, 0.09, 0.26), RED, W / 2 - 0.3, H + 0.13, -0.28); for (const [x, z] of [[0, 0], [0.07, 0.04], [-0.06, 0.05], [0.01, -0.07]]) add(new THREE.IcosahedronGeometry(0.075, 0), CORN, W / 2 - 0.3 + x, H + 0.28, -0.28 + z);
    if (style.id === "cel") { fuseFigure(pop, 2.2); inkOutlines(pop, style.outline!, 0.02); } else mergeStatic(pop);
    pop.position.set(PC.x, groundAt(PC.x, PC.z), PC.z); pop.traverse((o) => { o.userData.noOutline = true; }); scene.add(pop);
  }
  let heat = 0, lidUp = 0;

  // The condiment table: a red and white cloth, and three big pump bottles along the back that squash flat when they're stomped on.
  const T = CONDIMENTS, ty = groundAt(T.x, T.z), solid = (parts: THREE.BufferGeometry[], ink: number) => {
    const geo = mergeGeometries(parts)!, g = new THREE.Group(), body = new THREE.Mesh(geo, mat); body.castShadow = body.receiveShadow = style.shadows; g.add(body);
    if (style.outline !== null) { const hull = new THREE.BufferGeometry(); hull.setAttribute("position", geo.attributes.position.clone()); const h = mergeVertices(hull, 1e-3); h.computeVertexNormals(); const im = new THREE.InstancedMesh(h, inkMatInstanced(style.outline, ink), 1); im.setMatrixAt(0, new THREE.Matrix4()); im.userData.outline = true; g.add(im); }
    g.traverse((o) => { o.userData.noOutline = true; }); g.name = "condiments"; scene.add(g); return g;
  };
  const cloth: THREE.BufferGeometry[] = [part(new THREE.BoxGeometry(T.w, T.h - 0.12, T.d), CREAM, (o) => o.position.set(0, (T.h - 0.12) / 2 + 0.06, 0)), part(new THREE.BoxGeometry(T.w + 0.1, 0.1, T.d + 0.1), RED, (o) => o.position.set(0, T.h - 0.05, 0))];
  for (let i = 0; i < 4; i++) cloth.push(part(new THREE.BoxGeometry(T.w / 8, T.h - 0.14, T.d + 0.03), RED, (o) => o.position.set(-T.w / 2 + (i * 2 + 1) * (T.w / 8), (T.h - 0.12) / 2 + 0.06, 0)));
  solid(cloth, 0.02).position.set(T.x, ty, T.z);
  const bottle = (x: number, color: number) => [
    part(cyl(0.16, 0.19, 0.42), color, (o) => o.position.set(x, 0.21, 0)), part(cyl(0.07, 0.16, 0.12), color, (o) => o.position.set(x, 0.48, 0)), part(cyl(0.165, 0.185, 0.14), CREAM, (o) => { o.position.set(x, 0.22, 0); o.scale.set(1.05, 1, 1.05); }),
    part(cyl(0.035, 0.035, 0.14), CREAM, (o) => o.position.set(x, 0.6, 0)), part(new THREE.BoxGeometry(0.1, 0.07, 0.24), CREAM, (o) => o.position.set(x, 0.68, 0.06)),
  ];
  const bottles = solid([...bottle(-0.5, RED), ...bottle(0, YELLOW), ...bottle(0.5, RED)], 0.018); bottles.position.set(T.x, ty + T.h, T.z - 0.28);
  let squash = 1;
  // The lane: a ribbon with ragged edges and splashes to either side, in order from the table outward, so that showing less of it is
  // drawing fewer triangles.
  const laneMat = (style.material(0xffffff) as THREE.Material).clone() as THREE.MeshToonMaterial;
  Object.assign(laneMat, { vertexColors: true, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6, side: THREE.DoubleSide });
  const lane = new THREE.Mesh(new THREE.BufferGeometry(), laneMat); lane.name = "ketchup"; lane.visible = false; lane.renderOrder = 1; lane.receiveShadow = style.shadows; lane.userData.noOutline = true; scene.add(lane);
  let laneId = 0, laneShown = 0, ends: number[] = [];
  const STEP = 0.12;
  function layLane(m: Mess, width: number) {
    const P: number[] = [], C: number[] = [], red = new THREE.Color(0xe0141e), dark = new THREE.Color(0x8e0a12), shine = new THREE.Color(0xff6a6a), n = Math.ceil(m.len! / STEP);
    const rnd = (i: number) => { const h = Math.sin(i * 127.1 + m.id * 311.7) * 43758.5453; return h - Math.floor(h); };
    const at = (d: number, side: number, up = 0) => { const p = lanePoint(m, d, side); return [p.x, groundAt(p.x, p.z) + 0.045 + up, p.z]; };
    const tri = (a: number[], b: number[], c: number[], col: THREE.Color) => { P.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) C.push(col.r, col.g, col.b); };
    const half = (i: number, s: number) => (width / 2) * (0.82 + 0.3 * rnd(Math.floor(i / 2) + s * 50)) * (i > n - 4 ? Math.max(0.15, (n - i) / 4) : i < 3 ? 0.55 + i * 0.15 : 1);
    ends = [0];
    for (let i = 0; i < n; i++) {
      const d0 = i * STEP, d1 = d0 + STEP * 1.02, l0 = -half(i, 1), l1 = -half(i + 1, 1), r0 = half(i, 2), r1 = half(i + 1, 2), e = 0.07;
      const strip = (a0: number, b0: number, a1: number, b1: number, col: THREE.Color, up = 0) => { tri(at(d0, a0, up), at(d1, a1, up), at(d0, b0, up), col); tri(at(d1, a1, up), at(d1, b1, up), at(d0, b0, up), col); };
      strip(l0 - e, l0, l1 - e, l1, dark); strip(l0, 0, l1, 0, red); strip(0, r0, 0, r1, red); strip(r0, r0 + e, r1, r1 + e, dark);
      if (i % 9 > 1 && i % 9 < 7) strip(l0 * 0.55, l0 * 0.55 + 0.07, l1 * 0.55, l1 * 0.55 + 0.07, shine, 0.006); // a wet glint
      if (i % 5 === 2) { const sd = rnd(i) > 0.5 ? 1 : -1, off = sd * (width / 2 + 0.16 + rnd(i + 9) * 0.22), rad = 0.07 + rnd(i + 5) * 0.1; for (let k = 0; k < 8; k++) { const f = (q: number) => at(d0 + Math.sin((q / 8) * Math.PI * 2) * rad, off + Math.cos((q / 8) * Math.PI * 2) * rad); tri(at(d0, off), f(k), f(k + 1), k > 5 ? dark : red); } }
      ends.push(P.length / 3);
    }
    lane.geometry.dispose(); lane.geometry = new THREE.BufferGeometry();
    lane.geometry.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); lane.geometry.setAttribute("color", new THREE.Float32BufferAttribute(C, 3));
    lane.geometry.setAttribute("normal", new THREE.Float32BufferAttribute(P.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); lane.geometry.computeBoundingSphere();
  }

  // The fountain's overflow: a sheet spilling down the rim and a pool round it, foam at its edge, one see-through shape whose points
  // move out as it spreads.
  const AROUND = 80, ROWS = 12, pool = new THREE.BufferGeometry(), pp = new Float32Array((AROUND + 1) * (ROWS + 2) * 3), poolMat = (style.material(0xffffff) as THREE.Material).clone() as THREE.MeshToonMaterial;
  {
    const c = new Float32Array(pp.length), nrm = new Float32Array(pp.length), idx: number[] = [], deep = new THREE.Color(0x2f9be8), pale = new THREE.Color(0x7fd0ff), foam = new THREE.Color(0xffffff);
    for (let j = 0; j < ROWS + 2; j++) for (let i = 0; i <= AROUND; i++) {
      const k = j * (AROUND + 1) + i, col = j === ROWS + 1 ? foam : j < 2 ? pale : j % 2 ? deep : pale; c.set([col.r, col.g, col.b], k * 3); nrm[k * 3 + 1] = 1;
      if (j < ROWS + 1 && i < AROUND) idx.push(k, k + AROUND + 1, k + 1, k + 1, k + AROUND + 1, k + AROUND + 2);
    }
    pool.setAttribute("position", new THREE.BufferAttribute(pp, 3)); pool.setAttribute("color", new THREE.BufferAttribute(c, 3)); pool.setAttribute("normal", new THREE.BufferAttribute(nrm, 3)); pool.setIndex(idx);
    pool.boundingSphere = new THREE.Sphere(new THREE.Vector3(FOUNTAIN.x, groundAt(FOUNTAIN.x, FOUNTAIN.z), FOUNTAIN.z), 8.5);
    Object.assign(poolMat, { vertexColors: true, transparent: true, opacity: 0.72, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 });
  }
  const water = new THREE.Mesh(pool, poolMat); water.name = "overflow"; water.visible = false; water.renderOrder = 2; water.userData.noOutline = water.userData.noCull = true; scene.add(water);
  let wet = 0, clock = 0;
  // The highest ground right around each place in the ring, looked up once: the ground is drawn in coarser steps than the water, and mustn't poke through.
  const R0 = 2.8, RSTEP = 0.25, RN = 24, tops = new Float32Array((AROUND + 1) * RN);
  for (let i = 0; i <= AROUND; i++) for (let n2 = 0; n2 < RN; n2++) {
    const a = (i / AROUND) * Math.PI * 2, x = FOUNTAIN.x + Math.sin(a) * (R0 + n2 * RSTEP), z = FOUNTAIN.z + Math.cos(a) * (R0 + n2 * RSTEP); let y = groundAt(x, z);
    for (let k = 0; k < 8; k++) y = Math.max(y, groundAt(x + Math.sin(k * 0.785) * 0.7, z + Math.cos(k * 0.785) * 0.7));
    tops[i * RN + n2] = y;
  }
  /** Ground height for the pool, `i` steps round and `r` metres out. */
  const topAt = (i: number, r: number) => { const f = Math.max(0, Math.min(RN - 1.001, (r - R0) / RSTEP)), n2 = Math.floor(f), k = i * RN + n2; return tops[k] + (tops[k + 1] - tops[k]) * (f - n2); };
  function layPool(rim: number, reach: number) {
    for (let j = 0; j < ROWS + 2; j++) for (let i = 0; i <= AROUND; i++) {
      const a = (i / AROUND) * Math.PI * 2, edge = rim + 0.12 + (reach - rim) * (1 + 0.07 * Math.sin(a * 5 + 1) + 0.05 * Math.sin(a * 11)), r = j === 0 ? rim + 0.02 : j === ROWS + 1 ? edge + 0.14 : rim + 0.12 + (edge - rim - 0.12) * ((j - 1) / (ROWS - 1));
      const x = FOUNTAIN.x + Math.sin(a) * r, z = FOUNTAIN.z + Math.cos(a) * r; pp.set([x, topAt(i, r) + (j === 0 ? 0.59 : 0.07 + 0.016 * Math.sin(clock * 5 - r * 3.2 + a)), z], (j * (AROUND + 1) + i) * 3);
    }
    pool.attributes.position.needsUpdate = true;
  }

  // Foam on the overflow: a bank of fat round blobs, each up as soon as the foam reaches it. They sink a little round a raccoon, so its
  // head and tail stick out: officers can't make it out, but its player always can.
  const BLOBS = 190, RIM_BLOBS = 26, blobs = Array.from({ length: BLOBS }, (_, i) => {
    const inside = i < RIM_BLOBS, k = inside ? (i + 0.5) / RIM_BLOBS : (i - RIM_BLOBS + 0.5) / (BLOBS - RIM_BLOBS), a = i * 2.39996, r = inside ? 1.5 + 1.3 * k : Math.sqrt(3.15 * 3.15 + k * (6.95 * 6.95 - 3.15 * 3.15));
    const x = FOUNTAIN.x + Math.sin(a) * r, z = FOUNTAIN.z + Math.cos(a) * r; return { x, z, r: inside ? 3 : r, y: groundAt(x, z) + (inside ? 0.52 : 0.04), size: 0.42 + ((i * 7) % 11) * 0.022, up: 0, flat: 0.72 + ((i * 5) % 7) * 0.05 };
  });
  const froth = copies([
    part(new THREE.SphereGeometry(1, 10, 7), 0xffffff), part(new THREE.SphereGeometry(0.62, 8, 6), 0xffffff, (o) => o.position.set(0.62, 0.3, 0.3)), part(new THREE.SphereGeometry(0.5, 8, 6), 0xdff3ff, (o) => o.position.set(-0.55, 0.42, -0.35)),
  ], BLOBS + 2, 0.016, false, { middle: new THREE.Vector3(FOUNTAIN.x, groundAt(FOUNTAIN.x, FOUNTAIN.z) + 0.4, FOUNTAIN.z), r: 8.5, name: "foam" });
  let frothy = false;

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), pos = new THREE.Vector3(), sc = new THREE.Vector3(1, 1, 1);
  const fall = BIN_SPOTS.map(() => ({ k: 0, v: 0, wait: 0 })); // how far over each bin is (0 standing, 1 lying), with a bit of bounce
  let wasUp = BIN_SPOTS.length, id = 0, spots: ReturnType<typeof litterSpots> = [], binsMoved = true;
  const size = new Float32Array(n);
  return {
    update(s: GameState, dt: number) {
      const up = binsUp(s.w, s.t), m = messOf(s.w, "litter");
      if (up === 0 && wasUp > 0) fall.forEach((f, i) => { f.wait = i * 0.1; }); // one after another, like dominoes
      wasUp = up;
      fall.forEach((f, i) => {
        const to = i < up ? 0 : 1;
        if (f.wait > 0) { f.wait -= dt; return; }
        if (f.k === to && f.v === 0) return;
        binsMoved = true;
        f.v += ((to - f.k) * 90 - f.v * 9) * dt; f.k += f.v * dt;
        if (f.k > 1) { f.k = 1; f.v *= -0.35; } else if (f.k < 0) { f.k = 0; f.v *= -0.35; }
        if (Math.abs(f.k - to) < 0.002 && Math.abs(f.v) < 0.05) { f.k = to; f.v = 0; }
      });
      if (binsMoved) {
        BIN_SPOTS.forEach((b, i) => {
          const k = fall[i].k, a = (k * Math.PI) / 2;
          e.set(a, (i - 1) * 0.4 * k, 0, "YXZ"); q.setFromEuler(e);
          pos.set(b.x, groundAt(b.x, b.z) + Math.sin(a) * R, b.z - k * BIN.h * 0.4); bins.set(i, m4.compose(pos, q, sc.setScalar(1)));
        });
        bins.show(BIN_SPOTS.length); binsMoved = false;
      }
      // Wrappers pop up as they land and shrink away as they're swept.
      if (m && m.id !== id) { id = m.id; spots = litterSpots(m, s.t); size.fill(0); }
      const want = m ? litterPieces(m, s.t) : 0; let shown = 0;
      for (let i = 0; i < Math.min(n, spots.length); i++) {
        size[i] += ((i < want ? 1 : 0) - size[i]) * Math.min(1, dt * 7);
        if (size[i] < 0.03) continue;
        const p = spots[i]; q.setFromEuler(e.set(0, p.turn, 0, "YXZ"));
        litter.set(shown++, m4.compose(pos.set(p.x, groundAt(p.x, p.z) + 0.01, p.z), q, sc.setScalar(size[i] * (1 + (i % 3) * 0.14))));
      }
      litter.show(shown);
      // Ketchup shoots out from the table, and goes back the same way under the mop.
      const k = messOf(s.w, "ketchup");
      if (k && k.id !== laneId) { laneId = k.id; laneShown = 0; layLane(k, s.t.ketchup_width); }
      if (k) { const left = laneLeft(k, s.t); laneShown = Math.min(left, laneShown + dt * 16); lane.geometry.setDrawRange(0, ends[Math.min(ends.length - 1, Math.round(laneShown / STEP))]); }
      lane.visible = !!k && laneShown > STEP;
      const o = messOf(s.w, "overflow"), to = o ? messReach(o, s.t) - s.t.overflow_rim : 0; clock += dt;
      wet += (to - wet) * Math.min(1, dt * (to > wet ? 3 : 2)); water.visible = wet > 0.06; if (water.visible) layPool(s.t.overflow_rim, s.t.overflow_rim + wet);
      // Foam.
      if ((o && o.foam !== undefined) || frothy) {
        const far = o ? foamReach(o, s.t) : 0; let n2 = 0;
        for (const [i, b] of blobs.entries()) {
          const want = o && o.foam !== undefined && b.r < far + 0.1 ? 1 : 0; b.up += (want - b.up) * Math.min(1, dt * 5); if (b.up < 0.04) continue;
          let low = 1; for (const r of s.raccoons) if (!r.caught && !r.sewer && r.y < 1) low = Math.min(low, 0.55 + 0.45 * Math.max(0, Math.min(1, (Math.hypot(r.x - b.x, r.z - b.z) - 0.4) / 0.5)));
          const sz = b.size * b.up * (1 + 0.05 * Math.sin(clock * 2 + i)); froth.set(n2++, m4.compose(pos.set(b.x, b.y, b.z), q.setFromEuler(e.set(0, i * 1.7, 0, "YXZ")), sc.set(sz, sz * b.flat * low, sz)));
        }
        for (const r of s.raccoons) if (o && inFoam(s.w, r, s.t) && !r.caught && !r.sewer) { const a = r.facing; froth.set(n2++, m4.compose(pos.set(r.x - Math.sin(a) * 0.12, groundAt(r.x, r.z) + 0.86, r.z - Math.cos(a) * 0.12), q.setFromEuler(e.set(0, a, 0, "YXZ")), sc.setScalar(0.13))); } // a dollop on its head
        froth.show(n2); frothy = n2 > 0; sc.setScalar(1);
      }
      // Balloons: they drift off one after another, bunch up in the rail, and pop free (or just pop) one by one under the pole. New ones are blown up later.
      {
        const b = messOf(s.w, "balloons"), tps = s.t.ticksPerSecond, gone = !b && (s.w.messes.rest.balloons ?? 0) > 0, left = b ? Math.ceil(messAmount(b, s.t) * bn - 1e-9) : gone ? 0 : bn, go = b ? b.age / (s.t.balloon_drift_time * tps) : 0; let n4 = 0;
        for (let i = 0; i < bn; i++) {
          ups[i] += ((i < left ? 1 : 0) - ups[i]) * Math.min(1, dt * (i < left ? 3 : 14)); if (ups[i] < 0.03) continue;
          const a = i * 2.4, r = 0.2 + (i % 4) * 0.17, k = Math.max(0, Math.min(1, go * 1.35 - (i / bn) * 0.35)), e2 = k * k * (3 - 2 * k), side = ((i * 5) % 7 - 3) * 0.28, along = ((i * 3) % bn - bn / 2) * 0.27;
          const hx = BALLOONS.x + Math.cos(a) * r, hy = home + 2.15 + (i % 4) * 0.27, hz = BALLOONS.z + Math.sin(a) * r, tx = TANGLE.x + TANGLE.tx * along - TANGLE.tz * side, ty = rail + 0.15 + ((i * 7) % 5) * 0.2, tz = TANGLE.z + TANGLE.tz * along + TANGLE.tx * side;
          pos.set(hx + (tx - hx) * e2 + Math.sin(clock * 1.3 + i) * (0.05 + Math.sin(k * Math.PI) * 0.5), hy + (ty - hy) * Math.min(1, k * 1.6) + Math.sin(k * Math.PI) * 2.2 + Math.sin(clock * 1.7 + i * 2) * 0.05, hz + (tz - hz) * e2);
          q.setFromEuler(e.set(Math.sin(clock * 1.1 + i) * 0.12, 0, (k > 0.98 ? side * 0.5 : 0) + Math.cos(clock * 1.4 + i) * 0.1, "YXZ")); bunch.set(n4, m4.compose(pos, q, sc.setScalar(ups[i]))); bunch.hue(n4++, HUES[i % HUES.length]);
        }
        const h = Math.min(1, go); bunch.around(pos.set(BALLOONS.x + (TANGLE.x - BALLOONS.x) * h, home + 2.5 + (rail - home - 2) * h, BALLOONS.z + (TANGLE.z - BALLOONS.z) * h), h > 0 && h < 1 ? 14 : 3); bunch.show(n4); sc.setScalar(1);
      }
      // The popcorn cart: the dial turns, the lid rattles (harder and harder while it's held), and off it comes. Then popcorn, shrinking as it's swept.
      const P = s.w.popper, c = messOf(s.w, "popcorn"), hot = P.heat >= 0, near = P.t / (s.t.popcorn_hold_time * s.t.ticksPerSecond);
      heat += ((hot ? 1 : 0) - heat) * Math.min(1, dt * 8); dial.rotation.y = -heat * 2.4;
      const open = c || (s.w.messes.rest.popcorn ?? 0) > 0 ? 1 : 0; lidUp += (open - lidUp) * Math.min(1, dt * (open ? 14 : 4));
      const rattle = heat * (P.lid >= 0 ? 0.012 + near * 0.05 : 0.05); lid.position.y = PC.h + 0.18 + Math.abs(Math.sin(clock * 31)) * rattle * (1 - lidUp) + lidUp * 0.12; lid.position.x = -0.35 - lidUp * 0.42; lid.rotation.set(Math.sin(clock * 27) * rattle * 1.5, 0, lidUp * 1.1 + Math.sin(clock * 23) * rattle * 1.5);
      pop.rotation.z = Math.sin(clock * 37) * near * 0.03;
      if (c || corny) {
        if (c && c.id !== cornId) { cornId = c.id; cornSpots = scatter(c, pn, s.t.popcorn_radius); cornSize.fill(0); }
        const n3 = c ? litterPieces(c, s.t, pn) : 0; let up2 = 0;
        for (let i = 0; i < Math.min(pn, cornSpots.length); i++) {
          cornSize[i] += ((i < n3 ? 1 : 0) - cornSize[i]) * Math.min(1, dt * 7); if (cornSize[i] < 0.03) continue;
          const p = cornSpots[i]; corn.set(up2++, m4.compose(pos.set(p.x, groundAt(p.x, p.z), p.z), q.setFromEuler(e.set(0, p.turn, 0, "YXZ")), sc.setScalar(cornSize[i] * (1.15 + (i % 4) * 0.15))));
        }
        corn.show(up2); corny = up2 > 0; sc.setScalar(1);
      }
      const flat = k || (s.w.messes.rest.ketchup ?? 0) > 0 ? 0.35 : 1;
      if (Math.abs(squash - flat) > 0.001) { squash += (flat - squash) * Math.min(1, dt * (flat < 1 ? 18 : 5)); bottles.scale.set(1 + (1 - squash) * 0.35, squash, 1 + (1 - squash) * 0.35); }
    },
  };
}
