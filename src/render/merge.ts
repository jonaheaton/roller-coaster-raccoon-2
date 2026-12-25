// Draw-call diet. Models are built from many small primitives (a hat is a brim, a band and a
// badge), which is handy to write but costs one draw call each, twice with ink outlines.
// mergeStatic() walks a model and, under every node, fuses the plain solid meshes that sit
// directly beneath it into one mesh per material type, keeping each piece's colour as a
// vertex colour. Child nodes (arms, heads, horses that move) stay separate, so animation
// still works. Skipped: textured, transparent, unlit (MeshBasic: lamps and bulbs) and
// shader materials, and anything marked userData.noMerge.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

const mergeable = (m: THREE.Mesh) => {
  if (!m.isMesh || (m as unknown as THREE.Sprite).isSprite || Array.isArray(m.material) || m.userData.noMerge || m.userData.outline) return false;
  const mt = m.material as THREE.MeshStandardMaterial;
  if (!mt || mt.transparent || mt.map || (mt as unknown as THREE.ShaderMaterial).isShaderMaterial) return false;
  const g = m.geometry;
  return !!(g?.attributes.position && g.attributes.normal) && !m.morphTargetInfluences;
};

/** Where a part goes while the node it hangs from is hidden: far under the park, out of every view. */
const AWAY = 1e4;
/** A skeleton of ordinary nodes. A part whose node (or anything it hangs from) is hidden isn't drawn. */
class NodeSkeleton extends THREE.Skeleton {
  constructor(private nodes: THREE.Object3D[], private top: THREE.Object3D) { super(nodes as unknown as THREE.Bone[]); }
  update() {
    super.update();
    this.nodes.forEach((n, i) => { for (let o: THREE.Object3D | null = n; o && o !== this.top; o = o.parent) if (!o.visible) { this.boneMatrices![i * 16 + 13] -= AWAY; return; } });
  }
}
/**
 * One step further than mergeStatic, for a figure that moves: all its plain solid parts become one skinned mesh, each part
 * following the node it hung from (head, legs, tool...), so the animation code doesn't change. One draw, and one for its ink.
 * r: how far from the figure's origin any part ever gets, for telling whether it's in view.
 */
export function fuseFigure(root: THREE.Object3D, r = 3): void {
  root.updateMatrixWorld(true);
  const groups = new Map<string, THREE.Mesh[]>();
  root.traverse((o) => {
    const m = o as THREE.Mesh; if (o === root || !mergeable(m) || m.children.length || !m.parent) return;
    const mt = m.material as THREE.MeshToonMaterial, key = `${basicKey(mt)}${mt.type}|${mt.side}|${mt.gradientMap?.uuid ?? ""}`;
    (groups.get(key) ?? groups.set(key, []).get(key)!).push(m);
  });
  for (const list of groups.values()) {
    const nodes = [...new Set(list.map((m) => m.parent!))], all: THREE.BufferGeometry[] = [], inked: THREE.BufferGeometry[] = [], inv = root.matrixWorld.clone().invert();
    for (const m of list) {
      const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone(), n = g.attributes.position.count, bone = nodes.indexOf(m.parent!), mt = m.material as THREE.MeshToonMaterial;
      for (const name of Object.keys(g.attributes)) if (name !== "position" && name !== "normal" && !(name === "color" && mt.vertexColors)) g.deleteAttribute(name);
      g.morphAttributes = {}; g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
      const idx = new Uint16Array(n * 4), wt = new Float32Array(n * 4), col = new Float32Array(n * 3), old = g.attributes.color, c = mt.color ?? new THREE.Color(0xffffff);
      for (let i = 0; i < n; i++) { idx[i * 4] = bone; wt[i * 4] = 1; col.set(old ? [old.getX(i) * c.r, old.getY(i) * c.g, old.getZ(i) * c.b] : [c.r, c.g, c.b], i * 3); }
      g.setAttribute("color", new THREE.BufferAttribute(col, 3)); g.setAttribute("skinIndex", new THREE.BufferAttribute(idx, 4)); g.setAttribute("skinWeight", new THREE.BufferAttribute(wt, 4));
      all.push(g); if (!m.userData.noOutline) inked.push(g);
    }
    const merged = mergeGeometries(all, false); if (!merged) continue;
    const mesh = new THREE.SkinnedMesh(merged, vertexColourMaterial(list[0].material as THREE.Material));
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), r);
    mesh.castShadow = list.some((m) => m.castShadow); mesh.receiveShadow = list.some((m) => m.receiveShadow);
    if (inked.length) mesh.userData.inkGeo = mergeGeometries(inked, false); else mesh.userData.noOutline = true;
    for (const m of list) m.removeFromParent();
    root.add(mesh); mesh.updateMatrixWorld(true);
    mesh.bind(new NodeSkeleton(nodes, root));
  }
}

/** Unlit materials (lamps, bulbs) are merged only with meshes sharing the very same material, and keep it. */
const basicKey = (mt: THREE.Material) => ((mt as THREE.MeshBasicMaterial).isMeshBasicMaterial ? `basic:${mt.uuid}|` : "");

const vcMats = new Map<string, THREE.Material>();
function vertexColourMaterial(src: THREE.Material): THREE.Material {
  if ((src as THREE.MeshBasicMaterial).isMeshBasicMaterial) return src;
  const key = `${src.type}|${(src as THREE.MeshStandardMaterial).flatShading}|${src.side}|${(src as THREE.MeshToonMaterial).gradientMap?.uuid ?? ""}|${(src as THREE.MeshStandardMaterial).roughness ?? ""}`;
  let m = vcMats.get(key);
  if (!m) {
    m = src.clone();
    (m as THREE.MeshStandardMaterial).color?.set(0xffffff);
    (m as THREE.MeshStandardMaterial).vertexColors = true;
    vcMats.set(key, m);
  }
  return m;
}

export function mergeStatic(root: THREE.Object3D): void {
  const nodes: THREE.Object3D[] = [];
  root.traverse((o) => { if (!(o as THREE.Mesh).isMesh || o.children.length) nodes.push(o); });
  for (const node of nodes) {
    const groups = new Map<string, THREE.Mesh[]>();
    for (const c of node.children) {
      const m = c as THREE.Mesh;
      if (!mergeable(m) || m.children.length) continue;
      const mt = m.material as THREE.Material;
      const key = `${basicKey(mt)}${mt.type}|${(mt as THREE.MeshStandardMaterial).flatShading}|${mt.side}|${(mt as THREE.MeshToonMaterial).gradientMap?.uuid ?? ""}|${!!m.userData.noOutline}|${m.visible}`;
      (groups.get(key) ?? groups.set(key, []).get(key)!).push(m);
    }
    for (const list of groups.values()) {
      if (list.length < 2) continue;
      const geos: THREE.BufferGeometry[] = [];
      let cast = false, receive = false;
      for (const m of list) {
        m.updateMatrix();
        let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
        for (const name of Object.keys(g.attributes)) if (name !== "position" && name !== "normal") g.deleteAttribute(name);
        g.applyMatrix4(m.matrix);
        const col = (m.material as THREE.MeshStandardMaterial).color ?? new THREE.Color(0xffffff);
        const n = g.attributes.position.count, arr = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) { arr[i * 3] = col.r; arr[i * 3 + 1] = col.g; arr[i * 3 + 2] = col.b; }
        g.setAttribute("color", new THREE.BufferAttribute(arr, 3));
        g.morphAttributes = {};
        geos.push(g);
        cast ||= m.castShadow; receive ||= m.receiveShadow;
      }
      const merged = mergeGeometries(geos, false);
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, vertexColourMaterial(list[0].material as THREE.Material));
      mesh.castShadow = cast; mesh.receiveShadow = receive;
      mesh.userData.noOutline = !!list[0].userData.noOutline;
      mesh.userData.merged = true;
      for (const m of list) m.removeFromParent();
      node.add(mesh);
    }
  }
}

/**
 * Like mergeStatic, but flattens a whole static subtree (scenery that never moves on its own:
 * trees, bushes, bins) into one mesh per material type, whatever the nesting.
 */
export function mergeFlatten(root: THREE.Object3D): void {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const groups = new Map<string, { m: THREE.Mesh; mat: THREE.Matrix4 }[]>();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (o === root || !mergeable(m) || m.children.length) return;
    const mt = m.material as THREE.Material;
    const key = `${basicKey(mt)}${mt.type}|${(mt as THREE.MeshStandardMaterial).flatShading}|${mt.side}|${(mt as THREE.MeshToonMaterial).gradientMap?.uuid ?? ""}|${!!m.userData.noOutline}`;
    (groups.get(key) ?? groups.set(key, []).get(key)!).push({ m, mat: new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld) });
  });
  for (const list of groups.values()) {
    const geos: THREE.BufferGeometry[] = [];
    let cast = false, receive = false;
    for (const { m, mat } of list) {
      const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      for (const name of Object.keys(g.attributes)) if (name !== "position" && name !== "normal") g.deleteAttribute(name);
      g.applyMatrix4(mat);
      const col = (m.material as THREE.MeshStandardMaterial).color ?? new THREE.Color(0xffffff);
      const n = g.attributes.position.count, arr = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { arr[i * 3] = col.r; arr[i * 3 + 1] = col.g; arr[i * 3 + 2] = col.b; }
      g.setAttribute("color", new THREE.BufferAttribute(arr, 3));
      g.morphAttributes = {};
      geos.push(g);
      cast ||= m.castShadow; receive ||= m.receiveShadow;
    }
    const merged = mergeGeometries(geos, false);
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, vertexColourMaterial(list[0].m.material as THREE.Material));
    mesh.castShadow = cast; mesh.receiveShadow = receive;
    mesh.userData.noOutline = !!list[0].m.userData.noOutline;
    for (const { m } of list) m.removeFromParent();
    root.add(mesh);
  }
}
