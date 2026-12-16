// Crowd test: draws the sleep/wake crowd (src/sim/crowd.ts) two ways, to compare on a phone.
//  "batched": every guest drawn together, a handful of draws in all (InstancedMesh): body, legs, head, hat, shadow.
//  "separate": today's way, one full guest model per person (as people-view does), animated.
import * as THREE from "three";
import type { Crowd } from "../sim/crowd";
import type { Style } from "./styles";
import { makeGuestLook, type Person } from "../assets/people";
import { mergeStatic } from "./merge";
import { groundAt } from "./terrain";

// Outfit colours per look, matching the game's six guest outfits (assets/people.ts GUEST_LOOKS).
const LOOKS = [
  { h: 1.82, top: 0x3ec7c2, bottom: 0xc9b48a, skin: 0xe0ac69, hat: 0xe2432f }, { h: 1.68, top: 0xffc53d, bottom: 0x4f8fe0, skin: 0x8d5524, hat: -1 },
  { h: 1.7, top: 0x7fae5a, bottom: 0x2f2f3a, skin: 0xffdbac, hat: -1 }, { h: 1.15, top: 0xf27fb4, bottom: 0x3a4a6a, skin: 0x5c3836, hat: 0x3aa85a },
  { h: 1.72, top: 0xb07ad9, bottom: 0x5a4a3a, skin: 0xc68642, hat: 0x2b6fd6 }, { h: 1.78, top: 0xff8a3d, bottom: 0x2f6f8f, skin: 0xf1c27d, hat: 0xffc531 },
];

export type CrowdView = { mode: "batched" | "separate"; update(c: Crowd, timeS: number): void; setMode(m: "batched" | "separate"): void; dispose(): void };

export function createCrowdView(scene: THREE.Scene, style: Style, outline: (o: THREE.Object3D) => void, max: number): CrowdView {
  const root = new THREE.Group(); root.name = "crowd-test"; scene.add(root);
  // ---- batched ----
  const mk = (geo: THREE.BufferGeometry, mat: THREE.Material) => { const m = new THREE.InstancedMesh(geo, mat, max); m.frustumCulled = false; m.count = 0; root.add(m); return m };
  const white = () => style.material(0xffffff);
  const body = mk(new THREE.CylinderGeometry(0.17, 0.22, 0.55, 8).translate(0, 0.27, 0), white());
  const legs = mk(new THREE.CylinderGeometry(0.2, 0.16, 0.45, 8).translate(0, -0.22, 0), white());
  const head = mk(new THREE.SphereGeometry(0.17, 10, 8), white());
  const hat = mk(new THREE.CylinderGeometry(0.16, 0.18, 0.1, 8), white());
  const blob = mk(new THREE.CircleGeometry(0.36, 12).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.25, depthWrite: false }));
  const col = new THREE.Color(), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), pos = new THREE.Vector3(), sc = new THREE.Vector3();
  // ---- separate ----
  const pool: Person[] = [];
  let mode: "batched" | "separate" = "batched";
  function hideBatched() { for (const m of [body, legs, head, hat, blob]) m.count = 0 }
  function hideSeparate() { for (const p of pool) p.group.visible = false }
  return {
    get mode() { return mode },
    setMode(m) { mode = m; hideBatched(); hideSeparate() },
    update(c, t) {
      const here = c.agents.filter((a) => a.here);
      if (mode === "batched") {
        let nh = 0;
        here.forEach((a, i) => {
          const L = LOOKS[a.look % 6], s = L.h / 1.75, y = groundAt(a.x, a.z), bob = Math.abs(Math.sin(t * 7 + i)) * 0.04 * (a.awake ? 1 : 0.6);
          q.setFromAxisAngle(up, a.facing);
          const put = (m: THREE.InstancedMesh, k: number, hy: number, color: number, sx = s) => { pos.set(a.x, y + hy * s + bob, a.z); sc.set(sx, s, sx); m4.compose(pos, q, sc); m.setMatrixAt(k, m4); m.setColorAt(k, col.setHex(color)) };
          put(legs, i, 0.45, L.bottom); put(body, i, 0.92, L.top); put(head, i, 1.62, L.skin);
          if (L.hat >= 0) put(hat, nh++, 1.8, L.hat);
          pos.set(a.x, y + 0.03, a.z); sc.set(s, 1, s); m4.compose(pos, q.identity(), sc); blob.setMatrixAt(i, m4);
        });
        for (const m of [body, legs, head, blob]) { m.count = here.length; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true }
        hat.count = nh; hat.instanceMatrix.needsUpdate = true; if (hat.instanceColor) hat.instanceColor.needsUpdate = true;
      } else {
        while (pool.length < here.length) { const p = makeGuestLook(style, pool.length % 6); mergeStatic(p.group); p.group.traverse((o) => { o.castShadow = false }); outline(p.group); root.add(p.group); pool.push(p) }
        here.forEach((a, i) => { const p = pool[i]; p.group.visible = true; p.animate(t + i * 0.37); p.group.position.set(a.x, p.group.position.y + groundAt(a.x, a.z), a.z); p.group.rotation.y = a.facing });
        for (let i = here.length; i < pool.length; i++) pool[i].group.visible = false;
      }
    },
    dispose() { scene.remove(root) },
  };
}
