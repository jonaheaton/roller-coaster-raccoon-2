// Draws the messes (sim/messes.ts): the food-court bins, standing or on their sides, and the litter. Each is one instanced mesh
// plus its ink outline, however many pieces there are. Where every wrapper lies is worked out here from the mess's id.
// Render only: reads GameState, never changes it.
import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { GameState } from "../sim/state";
import { BIN, BIN_SPOTS, BINS } from "../sim/level";
import { binsUp, litterPieces, litterSpots, messOf } from "../sim/messes";
import { defaultTunables } from "../sim/tunables";
import { inkMatInstanced } from "./crowd-view";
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
  /** One mesh for all the copies, and its outline. Both stay in this corner of the park, so say so: then they're only drawn when it's in view. */
  function copies(parts: THREE.BufferGeometry[], n: number, ink: number, shadow: boolean) {
    const geo = mergeGeometries(parts)!, out: THREE.InstancedMesh[] = [new THREE.InstancedMesh(geo, mat, n)];
    out[0].castShadow = shadow; out[0].receiveShadow = style.shadows;
    if (style.outline !== null) {
      const hull = new THREE.BufferGeometry(); hull.setAttribute("position", geo.attributes.position.clone());
      const h = mergeVertices(hull, 1e-3); h.computeVertexNormals();
      out.push(new THREE.InstancedMesh(h, inkMatInstanced(style.outline, ink), n)); out[1].userData.outline = true;
    }
    for (const m of out) { m.boundingSphere = new THREE.Sphere(middle, 4.5); m.boundingBox = new THREE.Box3().setFromCenterAndSize(middle, new THREE.Vector3(6, 1.6, 6)); m.userData.noOutline = true; m.count = 0; root.add(m); }
    return { set(i: number, m4: THREE.Matrix4) { for (const m of out) m.setMatrixAt(i, m4); }, show(k: number) { for (const m of out) { m.count = k; m.visible = k > 0; m.instanceMatrix.needsUpdate = true; } } };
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
    },
  };
}
