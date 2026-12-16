// Distance culling, render only. Anything small that stands deeper in the fog than the fog's far
// end is drawn in plain fog colour over fog-coloured ground, so it can be skipped (main pass and
// shadow pass) without changing the picture. Each top-level object of the scene is one unit; its
// bounding sphere is measured once and then follows the object as it moves. Tall things (rides,
// trees) are never culled, because their silhouette can still show against the sky.
// Culling works through layers (mask 0 = drawn by no camera), so it never fights the game's own
// use of .visible.
import * as THREE from "three";

type Unit = { obj: THREE.Object3D; off: THREE.Vector3; r: number; meshes: THREE.Object3D[]; masks: number[]; culled: boolean };

export type Culler = { update(camera: THREE.Camera, limit: number): void; stats(): { units: number; culled: number }; setDetail(base: number, perM: number): void };

export function createCuller(scene: THREE.Scene, opts: { maxRadius?: number; maxHeight?: number; detailBase?: number; detailPerM?: number } = {}): Culler {
  const maxRadius = opts.maxRadius ?? 4, maxHeight = opts.maxHeight ?? 4;
  let detailBase = opts.detailBase ?? 35, detailPerM = opts.detailPerM ?? 12;
  const units = new Map<THREE.Object3D, Unit>();
  const skipped = new Set<THREE.Object3D>();
  const box = new THREE.Box3(), sph = new THREE.Sphere(), p = new THREE.Vector3(), fwd = new THREE.Vector3(), camPos = new THREE.Vector3();
  let seenChildren = -1, frame = 0, refreshAt = 0;

  const drawables = (o: THREE.Object3D) => {
    const list: THREE.Object3D[] = [];
    o.traverse((c) => { const d = c as THREE.Mesh & { isPoints?: boolean; isSprite?: boolean; isLine?: boolean }; if (d.isMesh || d.isPoints || d.isSprite || d.isLine) list.push(c); });
    return list;
  };
  function register(o: THREE.Object3D) {
    const l = o as THREE.Light & THREE.Camera;
    if (l.isLight || l.isCamera || o.userData.noCull) { skipped.add(o); return; }
    o.updateWorldMatrix(true, true);
    box.setFromObject(o);
    if (box.isEmpty()) return; // nothing to draw yet: look again when the scene changes
    box.getBoundingSphere(sph);
    if (sph.radius > maxRadius || box.max.y - box.min.y > maxHeight) { skipped.add(o); return; }
    const off = sph.center.clone().sub(o.position);
    const meshes = drawables(o);
    units.set(o, { obj: o, off, r: sph.radius + 0.25, meshes, masks: meshes.map((m) => m.layers.mask), culled: false });
  }
  function setCulled(u: Unit, on: boolean) {
    u.culled = on;
    u.meshes.forEach((m, i) => { if (on) { u.masks[i] = m.layers.mask; m.layers.mask = 0; } else m.layers.mask = u.masks[i] || 1; });
  }
  function scan() {
    for (const [o, u] of units) if (o.parent !== scene) { if (u.culled) setCulled(u, false); units.delete(o); }
    for (const o of scene.children) if (!units.has(o) && !skipped.has(o)) register(o);
    seenChildren = scene.children.length;
  }

  function update(camera: THREE.Camera, limit: number) {
    frame++;
    if (scene.children.length !== seenChildren) scan();
    // Children come and go inside units (a held snack, a sack): refresh a few units' mesh lists per frame.
    if (frame >= refreshAt) {
      refreshAt = frame + 30;
      for (const u of units.values()) {
        if (u.culled) setCulled(u, false);
        u.meshes = drawables(u.obj); u.masks = u.meshes.map((m) => m.layers.mask);
      }
    }
    camera.getWorldPosition(camPos);
    camera.getWorldDirection(fwd);
    for (const u of units.values()) {
      p.copy(u.obj.position).add(u.off).sub(camPos);
      // Past the fog's end, or past this unit's detail distance: the smaller it is, the sooner it goes
      // (a raccoon-sized thing at ~47 m is a few pixels). A metre of slack stops flicker at the edge.
      const reach = Math.min(limit, detailBase + u.r * detailPerM) + (u.culled ? 0 : 1);
      const cull = p.dot(fwd) - u.r > reach;
      if (cull !== u.culled) setCulled(u, cull);
    }
  }

  return { update, setDetail: (b: number, k: number) => { detailBase = b; detailPerM = k; }, stats: () => ({ units: units.size, culled: [...units.values()].filter((u) => u.culled).length }) };
}
