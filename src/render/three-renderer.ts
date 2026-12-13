// Draws GameState with three.js. Reads state, never writes it.
import * as THREE from "three";
import type { GameState, Who } from "../sim/state";
import { boxes } from "../sim/level";
import { supportAt } from "../sim/state";
import type { CameraControl } from "./camera-control";
import { makeBox, makeCoaster, makeRaccoon, makeTree, mat, palette } from "../assets/models";

export type Renderer = { render(s: GameState, active: Who): void; resize(): void };

export function createRenderer(parent: HTMLElement, cam: CameraControl): Renderer {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  parent.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(palette.sky);
  scene.fog = new THREE.Fog(palette.sky, 35, 70);
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 150);
  scene.add(new THREE.HemisphereLight(0xfff1dc, 0x6b7a5a, 1.3));
  const sun = new THREE.DirectionalLight(0xffe2b8, 1.8);
  sun.position.set(-14, 22, 10);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 22, bottom: -22, near: 1, far: 70 });
  scene.add(sun);

  // Ground: grass with a sandy path loop through the plaza.
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), mat(palette.grass));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);
  const pathMat = mat(palette.path);
  const plaza = new THREE.Mesh(new THREE.CircleGeometry(9, 24), pathMat);
  plaza.rotation.x = -Math.PI / 2;
  plaza.position.y = 0.01;
  plaza.receiveShadow = true;
  scene.add(plaza);
  for (const [x, z, w, d] of [[-10, 8, 14, 3], [0, -8, 4, 10], [10, 6, 4, 10], [-8, 2, 10, 3]]) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, d), pathMat);
    p.rotation.x = -Math.PI / 2;
    p.position.set(x, 0.012, z);
    p.receiveShadow = true;
    scene.add(p);
  }

  const boxMeshes = boxes.map((bx) => { const m = makeBox(bx); scene.add(m); return m; });
  // Everything a box mesh is drawn with, so it can be faded when it blocks the view.
  const fadeMats = boxMeshes.map((m) => {
    const mats: THREE.MeshStandardMaterial[] = [];
    m.traverse((o) => { if ((o as THREE.Mesh).material) mats.push((o as THREE.Mesh).material as THREE.MeshStandardMaterial); });
    for (const mt of mats) mt.transparent = true;
    return mats;
  });
  const faded = boxMeshes.map(() => 1);
  const ray = new THREE.Raycaster();
  scene.add(makeCoaster());
  for (let i = 0; i < 18; i++) {
    const tree = makeTree();
    const a = (i / 18) * Math.PI * 2;
    tree.position.set(Math.cos(a) * 30, 0, 2 + Math.sin(a) * 24);
    tree.scale.setScalar(1.2 + (i % 3) * 0.3);
    scene.add(tree);
  }

  const raccoons = [makeRaccoon(0), makeRaccoon(1)];
  raccoons.forEach((r) => { r.rotation.order = "YXZ"; scene.add(r); });
  const shownFacing = [0, 0];
  // A soft dark blob straight under each raccoon, so you can judge where a jump will land.
  const blobs = [0, 1].map(() => {
    const b = new THREE.Mesh(new THREE.CircleGeometry(0.42, 16), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false }));
    b.rotation.x = -Math.PI / 2;
    b.renderOrder = 1;
    scene.add(b);
    return b;
  });

  // Marker over the raccoon you are controlling.
  const marker = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.3, 4), mat(0xffffff, { emissive: 0xffffff, emissiveIntensity: 0.5 }));
  marker.rotation.x = Math.PI;
  scene.add(marker);

  // Chitter rings (one per raccoon).
  const rings = [0, 1].map(() => {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.05, 4, 32), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true }));
    ring.rotation.x = Math.PI / 2;
    ring.visible = false;
    scene.add(ring);
    return ring;
  });

  const camTarget = new THREE.Vector3(-14, 0, 10);

  function resize() {
    const w = parent.clientWidth, h = parent.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  window.addEventListener("resize", resize);
  resize();

  function render(s: GameState, active: Who) {
    const tps = s.t.ticksPerSecond;
    s.raccoons.forEach((r, i) => {
      const g = raccoons[i];
      g.position.set(r.x, r.y, r.z);
      // Turn smoothly toward the sim's facing (render only).
      let d = r.facing - shownFacing[i];
      d -= Math.PI * 2 * Math.round(d / (Math.PI * 2));
      shownFacing[i] += d * 0.3;
      g.rotation.y = shownFacing[i];
      const ground = supportAt(r.x, r.z, r.y, s.t);
      const blob = blobs[i];
      blob.position.set(r.x, ground + 0.02, r.z);
      const above = Math.max(0, r.y - ground);
      blob.scale.setScalar(Math.max(0.45, 1 - above * 0.15));
      (blob.material as THREE.MeshBasicMaterial).opacity = Math.max(0.12, 0.38 - above * 0.06);
      const moving = Math.abs(r.dx) + Math.abs(r.dz) > 0.05 && r.grounded;
      // Render-only bob and tail wag.
      g.userData.tail.rotation.z = Math.sin(s.tick / (moving ? 4 : 14)) * (moving ? 0.5 : 0.2);
      g.position.y += moving ? Math.abs(Math.sin(s.tick / (r.sprint ? 3 : 5))) * 0.06 : 0;
      g.rotation.x = r.climb ? -1.1 : 0;
      const ring = rings[i];
      const age = (s.tick - r.lastChitterTick) / tps;
      ring.visible = age < 0.6;
      if (ring.visible) {
        const k = age / 0.6;
        ring.position.set(r.x, r.y + 0.4, r.z);
        ring.scale.setScalar(0.5 + k * s.t.chitter_radius);
        (ring.material as THREE.MeshBasicMaterial).opacity = 1 - k;
      }
    });
    const me = s.raccoons[active];
    marker.position.set(me.x, me.y + 1.25 + Math.sin(s.tick / 12) * 0.08, me.z);
    marker.rotation.y = s.tick / 40;

    // Orbit camera that follows the raccoon you control.
    camTarget.lerp(new THREE.Vector3(me.x, me.y * 0.6, me.z), 0.12);
    const cp = Math.cos(cam.pitch);
    camera.position.set(
      camTarget.x + Math.sin(cam.yaw) * cp * cam.dist,
      camTarget.y + Math.sin(cam.pitch) * cam.dist,
      camTarget.z + Math.cos(cam.yaw) * cp * cam.dist);
    camera.lookAt(camTarget.x, camTarget.y + 0.6, camTarget.z);

    // Fade anything standing between the camera and your raccoon.
    const head = new THREE.Vector3(me.x, me.y + 0.4, me.z);
    const toMe = head.clone().sub(camera.position);
    ray.set(camera.position, toMe.clone().normalize());
    ray.far = toMe.length() - 0.3;
    const hits = new Set(ray.intersectObjects(boxMeshes, true).map((h) => {
      let o: THREE.Object3D | null = h.object;
      while (o && !boxMeshes.includes(o as THREE.Mesh)) o = o.parent;
      return o;
    }));
    boxMeshes.forEach((m, i) => {
      const goal = hits.has(m) ? 0.15 : 1;
      faded[i] += (goal - faded[i]) * 0.2;
      for (const mt of fadeMats[i]) { mt.opacity = faded[i]; mt.depthWrite = faded[i] > 0.95; }
    });
    renderer.render(scene, camera);
  }

  return { render, resize };
}
