// The crowd renderer: every crowd guest who isn't drawn as a full model this frame (people-view draws those).
//  "batched" (the game's way): the six real guest looks, each fused into a body and two legs (colours baked in),
//   plus ink outlines and drawn faces, each drawn for every guest of that look at once (InstancedMesh): ~40 draws.
//  "separate": one full guest model per person, only for comparison in the ?crowd test panel.
import * as THREE from "three";
import type { Crowd } from "../sim/crowd";
import type { Guest } from "../sim/world";
import type { Style } from "./styles";
import { makeGuestLook, type Person } from "../assets/people";
import { mergeStatic } from "./merge";
import { mergeGeometries, mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { groundAt } from "./terrain";

export type CrowdView = { mode: "batched" | "separate"; update(c: Crowd, timeS: number, awake?: Guest[], full?: Set<number>): void; setMode(m: "batched" | "separate"): void; dispose(): void };

export function createCrowdView(scene: THREE.Scene, style: Style, outline: (o: THREE.Object3D) => void, max: number): CrowdView {
  const root = new THREE.Group(); root.name = "crowd"; scene.add(root);
  // ---- batched ----
  const looks = [0, 1, 2, 3, 4, 5].map((k) => bakeLook(style, k, max));
  for (const L of looks) for (const m of L.meshes) root.add(m);
  const blob = new THREE.InstancedMesh(new THREE.CircleGeometry(0.36, 12).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.25, depthWrite: false }), max);
  blob.frustumCulled = false; blob.count = 0; blob.renderOrder = 1; root.add(blob);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), pos = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), legM = new THREE.Matrix4(), rot = new THREE.Matrix4();
  // Per crowd guest: last drawn x, z and a smoothed "walking" amount (0 standing to 1 walking), for leg swing.
  const last = new Float32Array(max * 3).fill(NaN);
  const byAg = new Map<number, Guest>(); // awake crowd guests by crowd index (reused every frame)
  const n = [0, 0, 0, 0, 0, 0];
  // ---- separate ----
  const pool: Person[] = [];
  let mode: "batched" | "separate" = "batched";
  function hideBatched() { for (const L of looks) for (const m of L.meshes) m.count = 0; blob.count = 0 }
  function hideSeparate() { for (const p of pool) p.group.visible = false }
  return {
    get mode() { return mode },
    setMode(m) { mode = m; hideBatched(); hideSeparate() },
    update(c, t, awake = [], full) {
      // Who to draw: sleeping guests on their routines, plus awake ones that aren't full models this frame.
      byAg.clear(); for (const g of awake) if (g.ag !== undefined) byAg.set(g.ag, g);
      let shown = 0;
      if (mode === "batched") n.fill(0);
      c.agents.forEach((a, idx) => {
        const g = a.awake ? byAg.get(idx) : undefined;
        if (!a.here || (a.awake && (!g || full?.has(g.id)))) { last[idx * 3] = NaN; return }
        const x = g ? g.x : a.x, z = g ? g.z : a.z, facing = g ? g.facing : a.facing, hop = g && g.startled > 0 ? 0.3 : 0;
        const y = groundAt(x, z);
        if (mode === "separate") {
          let p = pool[shown]; if (!p) { p = makeGuestLook(style, pool.length % 6); mergeStatic(p.group); p.group.traverse((o) => { o.castShadow = false }); outline(p.group); root.add(p.group); pool.push(p) }
          p.group.visible = true; p.animate(t + shown * 0.37); p.group.position.set(x, p.group.position.y + y + hop, z); p.group.rotation.y = facing; shown++;
          return;
        }
        const L = looks[a.look % 6], k = n[a.look % 6]++;
        const px = last[idx * 3], moved = Number.isNaN(px) ? 0 : Math.hypot(x - px, z - last[idx * 3 + 1]);
        const walk = Number.isNaN(px) ? 0 : last[idx * 3 + 2] * 0.8 + Math.min(1, moved * 25) * 0.2;
        last[idx * 3] = x; last[idx * 3 + 1] = z; last[idx * 3 + 2] = walk;
        const swing = Math.sin(t * 9 + idx) * 0.55 * walk;
        q.setFromAxisAngle(up, facing); pos.set(x, y + hop + Math.abs(Math.sin(t * 9 + idx)) * 0.03 * walk, z);
        m4.compose(pos, q, one);
        for (const m of L.body) m.setMatrixAt(k, m4);
        L.legs.forEach((leg, s) => { rot.makeRotationX(s ? swing : -swing); legM.copy(m4).multiply(leg.at).multiply(rot); for (const m of leg.meshes) m.setMatrixAt(k, legM) });
        pos.set(x, y + 0.03, z); m4.compose(pos, q.identity(), one); blob.setMatrixAt(shown++, m4);
      });
      if (mode === "batched") {
        looks.forEach((L, li) => { for (const m of L.meshes) { m.count = n[li]; m.visible = n[li] > 0; m.instanceMatrix.needsUpdate = true } });
        blob.count = shown; blob.instanceMatrix.needsUpdate = true;
      } else for (let i = shown; i < pool.length; i++) pool[i].group.visible = false;
    },
    dispose() { scene.remove(root); root.traverse((o) => { const me = o as THREE.Mesh; if (me.isMesh) { me.geometry.dispose(); for (const mt of [me.material].flat()) mt.dispose(); } }) },
  };
}

// ---------- baking a guest look into instanced pieces ----------
const inkInstanced = new Map<string, THREE.ShaderMaterial>();
/** The cel ink shell (as in assets/cel.ts), for instanced meshes. */
export function inkMatInstanced(color: number, w: number) {
  const key = `${color}|${w}`; let m = inkInstanced.get(key);
  if (!m) {
    m = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: { w: { value: w }, color: { value: new THREE.Color(color) } },
      vertexShader: `uniform float w;
        void main(){
          vec3 n = normalize(normalMatrix * mat3(instanceMatrix) * normal);
          vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
          mv.xyz += n * w * clamp(-mv.z / 8.0, 1.0, 3.0);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: "uniform vec3 color; void main(){ gl_FragColor = vec4(color, 1.0); }",
    });
    inkInstanced.set(key, m);
  }
  return m;
}

/** One guest look as instanced meshes: the body (everything but the legs) and each leg, colours baked into the
 *  vertices so a whole part is one draw; ink shells for each; drawn faces (textured) kept as their own pieces. */
function bakeLook(style: Style, look: number, max: number) {
  const p = makeGuestLook(style, look);
  p.group.updateMatrixWorld(true);
  const legSet = new Set<THREE.Object3D>(); for (const l of p.parts.legs) l.traverse((o) => legSet.add(o));
  const vertexMat = (style.material(0xffffff) as THREE.Material).clone() as THREE.MeshToonMaterial; vertexMat.vertexColors = true;
  const inst = (geo: THREE.BufferGeometry, mat: THREE.Material) => { const m = new THREE.InstancedMesh(geo, mat, max); m.frustumCulled = false; m.count = 0; m.castShadow = false; return m };
  const meshes: THREE.InstancedMesh[] = [];
  function bake(rootObj: THREE.Object3D, inPart: (o: THREE.Object3D) => boolean): THREE.InstancedMesh[] {
    const inv = new THREE.Matrix4().copy(rootObj.matrixWorld).invert();
    const geos: THREE.BufferGeometry[] = [], out: THREE.InstancedMesh[] = [];
    rootObj.traverse((o) => {
      const me = o as THREE.Mesh; if (!me.isMesh || !inPart(me)) return;
      const mat = me.material as THREE.MeshToonMaterial;
      const rel = new THREE.Matrix4().multiplyMatrices(inv, me.matrixWorld);
      if (mat.transparent && !mat.map) return; // blush: too faint to matter at crowd size
      if (mat.map) { const g = me.geometry.clone().applyMatrix4(rel); const im = inst(g, mat); out.push(im); return } // drawn face
      let g = me.geometry.index ? me.geometry.toNonIndexed() : me.geometry.clone();
      for (const k of Object.keys(g.attributes)) if (k !== "position" && k !== "normal") g.deleteAttribute(k);
      g.applyMatrix4(rel);
      const col = new THREE.Color().copy(mat.color ?? new THREE.Color(0xffffff)), cnt = g.attributes.position.count, arr = new Float32Array(cnt * 3);
      for (let i = 0; i < cnt; i++) { arr[i * 3] = col.r; arr[i * 3 + 1] = col.g; arr[i * 3 + 2] = col.b }
      g.setAttribute("color", new THREE.BufferAttribute(arr, 3));
      geos.push(g);
    });
    if (!geos.length) return out;
    const merged = mergeGeometries(geos)!;
    out.unshift(inst(merged, vertexMat));
    if (style.outline !== null) {
      const hull = new THREE.BufferGeometry(); hull.setAttribute("position", merged.attributes.position.clone());
      const h = mergeVertices(hull, 1e-3); h.computeVertexNormals();
      out.push(inst(h, inkMatInstanced(style.outline, 0.02)));
    }
    return out;
  }
  const body = bake(p.group, (o) => !legSet.has(o));
  const legs = p.parts.legs.map((leg) => { const at = new THREE.Matrix4().copy(leg.matrixWorld); return { at, meshes: bake(leg, () => true) } });
  meshes.push(...body, ...legs.flatMap((l) => l.meshes));
  return { body, legs, meshes };
}
