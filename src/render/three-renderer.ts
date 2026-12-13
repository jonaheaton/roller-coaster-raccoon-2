// Draws GameState with three.js. Reads state, never writes it.
import * as THREE from "three";
import type { GameState, Who } from "../sim/state";
import { boxes, PARK } from "../sim/level";
import { makeBox, makeCoaster, makeRaccoon, makeTree, mat, palette } from "../assets/models";

export type Renderer = { render(s: GameState, active: Who): void; resize(): void };

export function createRenderer(parent: HTMLElement): Renderer {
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

  for (const bx of boxes) scene.add(makeBox(bx));
  scene.add(makeCoaster());
  for (let i = 0; i < 18; i++) {
    const tree = makeTree();
    const a = (i / 18) * Math.PI * 2;
    tree.position.set(Math.cos(a) * 30, 0, 2 + Math.sin(a) * 24);
    tree.scale.setScalar(1.2 + (i % 3) * 0.3);
    scene.add(tree);
  }

  const raccoons = [makeRaccoon(0), makeRaccoon(1)];
  raccoons.forEach((r) => scene.add(r));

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

  const camTarget = new THREE.Vector3(spawnX(), 0, 10);
  const camOffset = new THREE.Vector3(0, 7.5, 7);
  let lastActive: Who = 0;

  function spawnX() { return -14; }

  function resize() {
    const w = parent.clientWidth, h = parent.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Portrait screens are narrow: back the camera off so the play area stays readable.
    camOffset.set(0, w < h ? 11 : 7.5, w < h ? 10 : 7);
    camera.updateProjectionMatrix();
  }
  window.addEventListener("resize", resize);
  resize();

  function render(s: GameState, active: Who) {
    const tps = s.t.ticksPerSecond;
    s.raccoons.forEach((r, i) => {
      const g = raccoons[i];
      g.position.set(r.x, r.y, r.z);
      g.rotation.y = r.facing;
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

    // Fixed three-quarter camera that follows, with a quick swoop when you swap raccoons.
    const lerp = active !== lastActive ? 0.06 : 0.12;
    if (camTarget.distanceTo(new THREE.Vector3(me.x, me.y * 0.5, me.z)) < 0.5) lastActive = active;
    camTarget.lerp(new THREE.Vector3(
      Math.max(PARK.minX + 4, Math.min(PARK.maxX - 4, me.x)), me.y * 0.5, me.z), lerp);
    camera.position.copy(camTarget).add(camOffset);
    camera.lookAt(camTarget.x, camTarget.y + 0.5, camTarget.z - 1);
    renderer.render(scene, camera);
  }

  return { render, resize };
}
