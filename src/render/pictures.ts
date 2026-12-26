// The little pictures on the slot, the cards and in the scrapbook: taken with the game's own renderer. Things and people
// are photographed on their own on a plain card; places are photographed where they stand, at noon with nobody about.
// One picture a frame, only when something on the screen wants it, and kept until the game is closed.
import * as THREE from "three";

export type Shot = { model: () => THREE.Object3D; yaw?: number } | { x: number; y: number; z: number; r: number; yaw?: number; pitch?: number };
const SIZE = 160, PAPER = 0xf3e4c0;

export function createPictures(renderer: THREE.WebGLRenderer, scene: THREE.Scene, hooks: { noon: (at: THREE.Vector3) => () => void; hide: () => (() => void); cull: (cam: THREE.Camera) => void }) {
  const done = new Map<string, string>(), waiting = new Map<string, { shot: Shot; got: ((url: string) => void)[] }>();
  const cam = new THREE.PerspectiveCamera(30, 1, 0.05, 90), box = new THREE.Box3(), mid = new THREE.Vector3(), size = new THREE.Vector3(), paper = new THREE.Color(PAPER);
  const out = document.createElement("canvas"); out.width = out.height = SIZE;
  const pen = out.getContext("2d")!; pen.imageSmoothingQuality = "high";

  function take(shot: Shot): string {
    const cvs = renderer.domElement, px = Math.min(SIZE * 2, cvs.width, cvs.height), css = px / renderer.getPixelRatio(), oldView = renderer.getViewport(new THREE.Vector4());
    const bg = scene.background, fog = scene.fog, haze = fog as THREE.Fog | null, near = haze?.near ?? 0, far = haze?.far ?? 0, undo: (() => void)[] = [hooks.hide()]; let prop: THREE.Object3D | null = null, yaw: number, pitch: number, dist: number, plain = false;
    if ("model" in shot) {
      // (inside the park's own scene, far below it, so that nothing has to be compiled again for other lights)
      prop = shot.model(); prop.position.set(0, -300, 0); prop.rotation.set(0, 0, 0); scene.add(prop); prop.updateMatrixWorld(true);
      box.setFromObject(prop); box.getCenter(mid); box.getSize(size);
      yaw = shot.yaw ?? 0.5; pitch = 0.42; dist = (Math.max(size.x, size.y, size.z) * 0.62 + 0.02) / Math.tan((15 * Math.PI) / 180);
      plain = true;
    } else { mid.set(shot.x, shot.y, shot.z); yaw = shot.yaw ?? 0; pitch = shot.pitch ?? 0.55; dist = (shot.r * 0.6) / Math.tan((15 * Math.PI) / 180); }
    undo.push(hooks.noon(mid)); if (plain) scene.background = paper;
    if (haze) { haze.near = 500; haze.far = 1000; } // (no haze, without taking the fog away: that would mean compiling everything again)
    cam.position.set(mid.x + Math.sin(yaw) * Math.cos(pitch) * dist, mid.y + Math.sin(pitch) * dist, mid.z + Math.cos(yaw) * Math.cos(pitch) * dist); cam.lookAt(mid); cam.updateMatrixWorld();
    if (!prop) hooks.cull(cam);
    const shadows = renderer.shadowMap.needsUpdate; renderer.shadowMap.needsUpdate = false;
    renderer.setRenderTarget(null); renderer.setViewport(0, 0, css, css); renderer.setScissor(0, 0, css, css); renderer.setScissorTest(true);
    renderer.render(scene, cam);
    pen.drawImage(cvs, 0, cvs.height - px, px, px, 0, 0, SIZE, SIZE); // (straight away, while the frame is still there)
    renderer.setScissorTest(false); renderer.setViewport(oldView); renderer.shadowMap.needsUpdate = shadows;
    prop?.removeFromParent(); scene.background = bg; if (haze) { haze.near = near; haze.far = far; } for (const f of undo.reverse()) f();
    return out.toDataURL("image/jpeg", 0.86);
  }
  return {
    /** A picture for this key, now if there is one already, otherwise a frame or so later. */
    get(key: string, shot: () => Shot | null, got: (url: string) => void) {
      const old = done.get(key); if (old) return got(old);
      const w = waiting.get(key); if (w) { w.got.push(got); return; }
      const q = shot(); if (q) waiting.set(key, { shot: q, got: [got] });
    },
    /** Take one of those waiting. Call it just before the frame is drawn: it draws over the canvas. */
    step() {
      const first = waiting.entries().next(); if (first.done) return;
      const [key, { shot, got }] = first.value; waiting.delete(key);
      const url = take(shot); done.set(key, url); for (const f of got) f(url);
    },
  };
}
