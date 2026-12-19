// Draws Wildside Zoo (src/sim/zoo.ts): the bear pit with its moat and Bruno, the penguin pool and
// its penguins, the monkey house with monkeys behind bars, the keepers' yard with the shed, the
// bolt lever and the quarantine pen, the vet cart, the entrance arch. Reads state, never writes it.
import * as THREE from "three";
import type { GameState } from "../sim/state";
import { ZOO } from "../sim/zoo";
import type { ColorName, Style } from "./styles";

type Col = ColorName | number | THREE.Material;
export type ZooKit = {
  m: (c: ColorName | number) => THREE.Material;
  mesh: (geo: THREE.BufferGeometry, c: Col, x: number, y: number, z: number, p: THREE.Object3D) => THREE.Mesh;
  box: (w: number, h: number, d: number, c: Col, x: number, y: number, z: number, p: THREE.Object3D) => THREE.Mesh;
  cyl: (rt: number, rb: number, h: number, c: Col, x: number, y: number, z: number, p: THREE.Object3D, seg?: number) => THREE.Mesh;
  strut: (a: THREE.Vector3, b: THREE.Vector3, r: number, c: Col, p: THREE.Object3D, seg?: number) => THREE.Mesh;
  sign: (text: string, bg: string, fg: string, w: number, h: number) => THREE.Mesh;
  gy: (x: number, z: number) => number;
  statics: THREE.Group;
  addGroup: (g: THREE.Group, fade?: boolean) => THREE.Group;
};

export function createZooView(scene: THREE.Scene, style: Style, outline: (o: THREE.Object3D, c?: number, w?: number) => void, k: ZooKit) {
  const { m, mesh, box, cyl, strut, sign, gy, statics, addGroup } = k;
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const fenceMat = m(0xa5b0a8), postMat = m(0x5c6862), water = m(0x5bb4e8), rock = m(0x9a9a9a), dirt = m(0xb39563), wood = m("wood");
  // Signs read from both sides, on a post when they're low.
  const placeSign = (text: string, bg: string, fg: string, w: number, h: number, x: number, y: number, z: number, yaw: number) => {
    const s = sign(text, bg, fg, w, h); s.position.set(x, y, z); s.rotation.y = yaw; scene.add(s);
    const b2 = sign(text, bg, fg, w, h); b2.position.set(x - Math.sin(yaw) * 0.03, y, z - Math.cos(yaw) * 0.03); b2.rotation.y = yaw + Math.PI; scene.add(b2);
    if (y - gy(x, z) < 2.6) cyl(0.04, 0.04, y - gy(x, z) - h / 2, postMat, x - Math.sin(yaw) * 0.06, gy(x, z), z - Math.cos(yaw) * 0.06, statics, 5);
    return s;
  };

  /** A chain-link fence run from a to b: posts, rails, and close vertical wires (merged later). */
  const chainFence = (ax: number, az: number, bx: number, bz: number, h: number, p: THREE.Object3D) => {
    const len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / 1.6));
    for (let i = 0; i <= n; i++) { const x = ax + ((bx - ax) * i) / n, z = az + ((bz - az) * i) / n; cyl(0.05, 0.05, h, postMat, x, gy(x, z), z, p, 6); }
    for (const y of [0.15, h - 0.05]) strut(V(ax, gy(ax, az) + y, az), V(bx, gy(bx, bz) + y, bz), 0.03, postMat, p, 4);
    const nb = Math.round(len / 0.34);
    for (let i = 1; i < nb; i++) { const x = ax + ((bx - ax) * i) / nb, z = az + ((bz - az) * i) / nb; box(0.02, h - 0.2, 0.02, fenceMat, x, gy(x, z) + 0.15, z, p); }
  };

  // ---------- entrance arch ----------
  {
    const e = ZOO.entrance, yaw = Math.atan2(-33.5 + 28.5, -6.5 + 2) + Math.PI / 2, s = Math.sin(yaw), c = Math.cos(yaw), y = gy(e.x, e.z);
    const g = new THREE.Group();
    for (const d of [-1.9, 1.9]) cyl(0.18, 0.22, 3.4, wood, e.x + c * d, y, e.z - s * d, g, 8);
    strut(V(e.x - c * 2.2, y + 3.3, e.z + s * 2.2), V(e.x + c * 2.2, y + 3.3, e.z - s * 2.2), 0.14, wood, g, 6);
    addGroup(g);
    placeSign("WILDSIDE ZOO", "#2f6b3a", "#ffd84a", 3.4, 0.6, e.x, y + 3.75, e.z, yaw);
  }

  // ---------- the bear pit: moat, rocky island with a cave, railing, gate ----------
  const B = ZOO.bear;
  {
    const y = gy(B.x, B.z);
    const moat = new THREE.Mesh(new THREE.RingGeometry(B.r - 1.4, B.r + 0.05, 40), water); moat.rotation.x = -Math.PI / 2; moat.position.set(B.x, y + 0.04, B.z); moat.receiveShadow = true; moat.userData.noOutline = true; scene.add(moat);
    const island = new THREE.Mesh(new THREE.CylinderGeometry(B.r - 1.4, B.r - 1.2, 0.3, 28), dirt); island.position.set(B.x, y + 0.15, B.z); island.receiveShadow = true; statics.add(island);
    const g = new THREE.Group();
    // Rocks and a cave at the back (north).
    const rk = (x: number, z: number, r: number, h: number) => { const me = mesh(new THREE.DodecahedronGeometry(r, 0), rock, B.x + x, y + h, B.z + z, g); me.scale.y = 0.75; return me; };
    rk(-1.2, -2.6, 1.3, 0.7); rk(0.8, -2.9, 1.1, 0.6); rk(2.4, -1.8, 0.8, 0.4); rk(-2.8, -0.6, 0.7, 0.35);
    mesh(new THREE.SphereGeometry(0.75, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), m(0x3d3d3d), B.x - 0.2, y + 0.3, B.z - 1.75, g).scale.set(1, 0.9, 0.5);
    cyl(0.12, 0.15, 1.4, wood, B.x + 1.8, y + 0.3, B.z + 1.4, g, 6); strut(V(B.x + 0.9, y + 0.45, B.z + 1.9), V(B.x + 2.4, y + 0.45, B.z + 0.6), 0.12, wood, g, 6); // a log
    // The railing round the pit, leaving the gate's gap.
    const R = B.railR, gapHalf = 0.95 / R, n = 36;
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2, mid = (a0 + a1) / 2;
      let d = Math.abs(mid - B.gateAngle) % (Math.PI * 2); if (d > Math.PI) d = Math.PI * 2 - d;
      if (d < gapHalf + 0.02) continue;
      const ax = B.x + Math.cos(a0) * R, az = B.z + Math.sin(a0) * R, bx = B.x + Math.cos(a1) * R, bz = B.z + Math.sin(a1) * R;
      cyl(0.045, 0.045, 1.1, postMat, ax, gy(ax, az), az, g, 5);
      for (const yy of [0.55, 1.08]) strut(V(ax, gy(ax, az) + yy, az), V(bx, gy(bx, bz) + yy, bz), 0.03, m("metal"), g, 4);
    }
    addGroup(g);
    const gp = ZOO.bearGate;
    placeSign("BRUNO THE BEAR", "#7a4e2d", "#fff1d0", 1.9, 0.42, B.x + Math.cos(B.gateAngle + 0.35) * (R + 0.15), gy(gp.x, gp.z) + 1.5, B.z + Math.sin(B.gateAngle + 0.35) * (R + 0.15), Math.atan2(Math.cos(B.gateAngle + 0.35), Math.sin(B.gateAngle + 0.35)));
  }
  // Gates that swing: a hinge group per gate.
  const gate = (ax: number, az: number, bx: number, bz: number, h: number, bars: number, c: Col) => {
    const hinge = new THREE.Group(); hinge.position.set(ax, gy(ax, az), az);
    const len = Math.hypot(bx - ax, bz - az), yaw = Math.atan2(bz - az, bx - ax);
    hinge.rotation.y = -yaw;
    const leaf = new THREE.Group(); hinge.add(leaf);
    box(len, 0.06, 0.06, c, len / 2, h - 0.06, 0, leaf); box(len, 0.06, 0.06, c, len / 2, 0.12, 0, leaf);
    for (let i = 0; i <= bars; i++) box(0.04, h - 0.1, 0.04, c, (len * i) / bars, 0.06, 0, leaf);
    outline(hinge); scene.add(hinge);
    return { hinge, leaf, open: 0 };
  };
  const bg = (() => { const g = ZOO.bearGate, t = { x: -Math.sin(B.gateAngle), z: Math.cos(B.gateAngle) }; return gate(g.x - t.x * 0.95, g.z - t.z * 0.95, g.x + t.x * 0.95, g.z + t.z * 0.95, 1.8, 6, m(0x4a5650)); })();

  // ---------- Bruno ----------
  const bear = new THREE.Group();
  {
    const fur = m(0x6b4426), muzzle = m(0xc49a6c), dark = m(0x2b2d33);
    const body = mesh(new THREE.SphereGeometry(0.75, 12, 9), fur, 0, 0.95, 0, bear); body.scale.set(0.95, 0.85, 1.35);
    mesh(new THREE.SphereGeometry(0.5, 10, 8), fur, 0, 1.25, -0.55, bear).scale.set(1.05, 0.95, 1); // the hump
    const head = new THREE.Group(); head.position.set(0, 1.25, 1.05); bear.add(head);
    mesh(new THREE.SphereGeometry(0.42, 12, 9), fur, 0, 0, 0, head);
    mesh(new THREE.SphereGeometry(0.2, 10, 7), muzzle, 0, -0.08, 0.36, head).scale.set(1, 0.8, 1.1);
    mesh(new THREE.SphereGeometry(0.07, 6, 5), dark, 0, -0.02, 0.56, head);
    for (const s of [-1, 1]) { mesh(new THREE.SphereGeometry(0.12, 8, 6), fur, s * 0.3, 0.3, -0.02, head); mesh(new THREE.SphereGeometry(0.05, 6, 5), dark, s * 0.15, 0.1, 0.35, head); }
    const legs: THREE.Mesh[] = [];
    for (const [x, z] of [[-0.38, 0.6], [0.38, 0.6], [-0.38, -0.65], [0.38, -0.65]]) legs.push(cyl(0.2, 0.17, 0.7, fur, x, 0, z, bear, 8));
    bear.userData.legs = legs; bear.userData.head = head;
    outline(bear); scene.add(bear);
  }

  // ---------- the penguin pool ----------
  const P = ZOO.pool;
  {
    const y = gy(P.x, P.z), g = new THREE.Group();
    const pool = new THREE.Mesh(new THREE.CircleGeometry(1, 32), water); pool.scale.set(P.rx, P.rz, 1); pool.rotation.x = -Math.PI / 2; pool.position.set(P.x - 0.6, y + 0.05, P.z); pool.userData.noOutline = true; scene.add(pool);
    const ice = mesh(new THREE.DodecahedronGeometry(1.1, 0), m(0xeef8ff), P.x + 1.6, y + 0.2, P.z - 0.6, g); ice.scale.set(1.3, 0.45, 1);
    mesh(new THREE.DodecahedronGeometry(0.7, 0), m(0xd6ecf7), P.x + 0.6, y + 0.15, P.z + 1.4, g).scale.set(1.2, 0.4, 1);
    const wallMat = m(0xbfe0f2), n = 30;
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2, mid = (a0 + a1) / 2;
      if (Math.min(mid, Math.PI * 2 - mid) < 0.75 / P.wallRx + 0.03) continue;
      const ax = P.x + Math.cos(a0) * P.wallRx, az = P.z + Math.sin(a0) * P.wallRz, bx = P.x + Math.cos(a1) * P.wallRx, bz = P.z + Math.sin(a1) * P.wallRz;
      const l = Math.hypot(bx - ax, bz - az), me = box(l + 0.02, 0.9, 0.08, wallMat, (ax + bx) / 2, gy(ax, az), (az + bz) / 2, g); me.rotation.y = -Math.atan2(bz - az, bx - ax);
    }
    addGroup(g);
    placeSign("PENGUINS", "#1f3b57", "#ffffff", 1.4, 0.36, ZOO.poolGate.x + 0.6, gy(ZOO.poolGate.x, ZOO.poolGate.z) + 1.5, ZOO.poolGate.z - 1.5, Math.PI / 2);
  }
  const pg = gate(ZOO.poolGate.x, ZOO.poolGate.z - 0.75, ZOO.poolGate.x, ZOO.poolGate.z + 0.75, 0.9, 5, m(0x9fc8dd));
  const penguins = [0, 1, 2, 3].map(() => {
    const g = new THREE.Group();
    const body = mesh(new THREE.SphereGeometry(0.18, 10, 8), m(0x2b2d33), 0, 0.26, 0, g); body.scale.set(1, 1.45, 0.9);
    const belly = mesh(new THREE.SphereGeometry(0.15, 10, 8), m(0xffffff), 0, 0.24, 0.06, g); belly.scale.set(0.9, 1.35, 0.8);
    mesh(new THREE.SphereGeometry(0.11, 8, 6), m(0x2b2d33), 0, 0.55, 0.02, g);
    mesh(new THREE.ConeGeometry(0.035, 0.1, 5), m(0xf0a020), 0, 0.54, 0.15, g).rotation.x = Math.PI / 2;
    for (const s of [-1, 1]) { const wing = mesh(new THREE.BoxGeometry(0.03, 0.22, 0.1), m(0x2b2d33), s * 0.17, 0.27, 0, g); wing.rotation.z = s * 0.25; mesh(new THREE.BoxGeometry(0.07, 0.03, 0.12), m(0xf0a020), s * 0.06, 0.015, 0.05, g); }
    outline(g); scene.add(g); return g;
  });

  // ---------- the monkey house ----------
  const M = ZOO.monkeys;
  const monkeys: THREE.Group[] = [];
  {
    const y = gy(M.x, M.z), g = new THREE.Group();
    box(M.w, M.h, 0.25, m(0xc98a4b), M.x, y, M.z - M.d / 2 + 0.12, g); // back wall
    for (const s of [-1, 1]) box(0.25, M.h, M.d, m(0xc98a4b), M.x + s * (M.w / 2 - 0.12), y, M.z, g);
    box(M.w + 0.6, 0.3, M.d + 0.6, m(0x8a5a32), M.x, y + M.h, M.z, g); // roof
    box(M.w - 0.4, 0.12, M.d - 0.4, m(0x79c45a), M.x, y + 0.02, M.z, g); // grass floor
    for (let i = 0; i <= 26; i++) { const x = M.x - M.w / 2 + 0.25 + ((M.w - 0.5) * i) / 26; cyl(0.025, 0.025, M.h, postMat, x, y, M.frontZ, g, 4); } // bars
    strut(V(M.x - M.w / 2, y + M.h - 0.1, M.frontZ), V(M.x + M.w / 2, y + M.h - 0.1, M.frontZ), 0.05, postMat, g, 4);
    // A climbing frame and a tyre swing inside.
    for (const s of [-1.6, 0.6]) cyl(0.08, 0.08, 2.6, wood, M.x + s, y, M.z - 0.5, g, 6);
    strut(V(M.x - 1.6, y + 2.4, M.z - 0.5), V(M.x + 0.6, y + 2.4, M.z - 0.5), 0.07, wood, g, 6);
    mesh(new THREE.TorusGeometry(0.28, 0.09, 6, 12), m(0x2b2d33), M.x + 1.8, y + 1.0, M.z - 0.2, g);
    addGroup(g);
    placeSign("MONKEYS", "#8a5a32", "#ffd84a", 1.6, 0.4, M.x, y + M.h + 0.55, M.frontZ + 0.2, 0);
    for (let k = 0; k < 3; k++) {
      const mk = new THREE.Group(), fur = m(0x8a5a32), face = m(0xe0b48a);
      mesh(new THREE.SphereGeometry(0.2, 8, 6), fur, 0, 0.3, 0, mk).scale.set(1, 1.2, 0.9);
      mesh(new THREE.SphereGeometry(0.15, 8, 6), fur, 0, 0.62, 0.02, mk);
      mesh(new THREE.SphereGeometry(0.1, 8, 6), face, 0, 0.6, 0.1, mk);
      for (const s of [-1, 1]) mesh(new THREE.SphereGeometry(0.05, 6, 4), face, s * 0.15, 0.66, 0, mk);
      strut(V(0, 0.2, -0.15), V(0, 0.55, -0.4), 0.03, fur, mk, 4); // tail
      outline(mk); scene.add(mk); monkeys.push(mk);
    }
  }

  // ---------- the keepers' yard: fence, gate, shed, bolt lever, quarantine pen ----------
  const Y = ZOO.yard, PN = ZOO.pen;
  {
    const g = new THREE.Group(), h = Y.h;
    chainFence(Y.x0, Y.z0, Y.x1, Y.z0, h, g); chainFence(Y.x0, Y.z0, Y.x0, Y.z1, h, g); chainFence(Y.x1, Y.z0, Y.x1, Y.z1, h, g);
    chainFence(Y.x0, Y.z1, Y.gate_x - 0.9, Y.z1, h, g); chainFence(Y.gate_x + 0.9, Y.z1, Y.x1, Y.z1, h, g);
    chainFence(PN.x0, PN.z0, PN.x1, PN.z0, h, g); chainFence(PN.x0, PN.z0, PN.x0, PN.door_z - 0.7, h, g); chainFence(PN.x0, PN.door_z + 0.7, PN.x0, PN.z1, h, g);
    // The shed.
    const S = ZOO.shed, sy = gy(S.x, S.z);
    box(S.w, S.h, S.d, m(0xb88a5a), S.x, sy, S.z, g); box(S.w + 0.4, 0.15, S.d + 0.4, m(0x9aa4ad), S.x, sy + S.h, S.z, g);
    box(0.8, 1.6, 0.06, m(0x6e4c2c), S.x + 0.4, sy, S.z + S.d / 2 + 0.03, g);
    // Hay and a water trough in the pen.
    box(1.0, 0.35, 0.6, m(0xe0c060), PN.x1 - 0.8, gy(PN.x1, PN.z0), PN.z0 + 0.6, g);
    box(1.1, 0.3, 0.4, m(0x5bb4e8), PN.x0 + 1.4, gy(PN.x0, PN.z0), PN.z0 + 0.4, g);
    // The bolt lever's post, and a run of pipe to the bear gate.
    const L = ZOO.lever, ly = gy(L.x, L.z);
    box(0.35, 1.0, 0.35, m(0x6a6f78), L.x - 0.5, ly, L.z - 0.5, g);
    strut(V(L.x - 0.5, ly + 0.15, L.z - 0.5), V(Y.x0 - 0.05, gy(Y.x0, Y.z0) + 0.15, Y.z0 + 0.6), 0.05, m(0x6a6f78), g, 5);
    addGroup(g);
    placeSign("KEEPERS ONLY", "#c0392b", "#ffffff", 1.5, 0.36, Y.gate_x + 1.6, gy(Y.gate_x, Y.z1) + 1.7, Y.z1 + 0.08, 0);
    placeSign("QUARANTINE", "#ffd84a", "#2b2d33", 1.3, 0.3, (PN.x0 + PN.x1) / 2, gy(PN.x0, PN.z0) + 2.4, PN.z0 - 0.06, Math.PI);
  }
  const yg = gate(Y.gate_x - 0.9, Y.z1, Y.gate_x + 0.9, Y.z1, Y.h, 8, postMat);
  const pd = gate(PN.x0, PN.door_z - 0.7, PN.x0, PN.door_z + 0.7, Y.h, 6, postMat);
  const lever = new THREE.Group();
  {
    const L = ZOO.lever; lever.position.set(L.x - 0.5, gy(L.x, L.z) + 0.9, L.z - 0.5);
    strut(V(0, 0, 0), V(0.5, 0, 0), 0.035, "red", lever, 5); mesh(new THREE.SphereGeometry(0.07, 8, 6), "red", 0.5, 0, 0, lever);
    outline(lever); scene.add(lever);
  }

  let keycardMesh: THREE.Group | null = null;
  // ---------- the vet cart, with a box of ear tags and the keeper's keycard ----------
  {
    const C = ZOO.vetCart, y = gy(C.x, C.z), g = new THREE.Group();
    box(1.4, 0.7, 0.8, m(0xffffff), C.x, y + 0.25, C.z, g);
    for (const s of [-1, 1]) cyl(0.18, 0.18, 0.08, m(0x2b2d33), C.x + s * 0.5, y + 0.18, C.z + 0.42, g, 10).rotation.x = Math.PI / 2;
    box(0.5, 0.18, 0.3, m(0xc0392b), C.x - 0.2, y + 0.95, C.z, g);
    for (let i = 0; i < 4; i++) box(0.08, 0.1, 0.02, m(0xffd84a), C.x - 0.35 + i * 0.1, y + 1.13, C.z, g);
    box(0.3, 0.3, 0.02, m(0xc0392b), C.x + 0.4, y + 0.55, C.z + 0.41, g);
    addGroup(g);
    placeSign("VET", "#ffffff", "#c0392b", 0.6, 0.3, C.x + 0.4, y + 1.35, C.z, 0);
    // the clipboard, with the keeper's keycard clipped to it
    const cb = new THREE.Group(); box(0.26, 0.02, 0.34, m(0x8a5a2b), 0, 0, 0, cb); box(0.22, 0.012, 0.28, m(0xffffff), 0, 0.02, 0, cb);
    cb.position.set(ZOO.clipboard.x, y + 0.96, ZOO.clipboard.z); addGroup(cb);
    keycardMesh = new THREE.Group(); box(0.12, 0.012, 0.08, m(0x2b6fd6), 0, 0, 0, keycardMesh); keycardMesh.position.set(ZOO.clipboard.x + 0.04, y + 0.995, ZOO.clipboard.z - 0.06); keycardMesh.rotation.y = 0.3; scene.add(keycardMesh); // (its own object, not merged into the static scenery, so it can disappear when taken)
  }
  // The zoo's service gate for the animal-control van, in the west fence.
  placeSign("ZOO SERVICE GATE", "#2f6b3a", "#ffffff", 1.9, 0.4, ZOO.serviceGate.x + 0.35, gy(ZOO.serviceGate.x, ZOO.serviceGate.z) + 2.2, ZOO.serviceGate.z, Math.PI / 2);

  const swing = (gt: { hinge: THREE.Group; leaf: THREE.Group; open: number }, open: boolean) => { gt.open += ((open ? 1 : 0) - gt.open) * 0.15; gt.leaf.rotation.y = gt.open * 1.4; };
  function update(s: GameState, t: number) {
    const z = s.w.zoo;
    if (!z) return;
    if (keycardMesh) keycardMesh.visible = !z.cardTaken;
    swing(bg, z.gates.beargate); swing(pg, z.gates.poolgate); swing(yg, z.gates.yardgate); swing(pd, z.gates.pendoor);
    lever.rotation.z = z.leverBy >= 0 ? 0.9 : -0.3;
    // Bruno: walking bob and leg swing when he's moving, a sniff when he's still.
    const b = z.bear, bmoving = b.mode !== "home" && b.mode !== "eat" && !(b.mode === "raid" && b.timer > 0);
    const prev = bear.userData.prev as THREE.Vector3 | undefined, speed = prev ? Math.hypot(b.x - prev.x, b.z - prev.z) : 0;
    bear.userData.prev = new THREE.Vector3(b.x, 0, b.z);
    bear.userData.ph = (bear.userData.ph ?? 0) + speed * 3.2;
    const ph = bear.userData.ph as number;
    bear.position.set(b.x, gy(b.x, b.z) + (b.mode === "home" ? 0.3 : 0) + (bmoving ? Math.abs(Math.sin(ph)) * 0.06 : 0), b.z);
    bear.rotation.y = b.facing;
    (bear.userData.legs as THREE.Mesh[]).forEach((l, i) => { l.rotation.x = Math.sin(ph + (i % 2 ? Math.PI : 0) + (i > 1 ? Math.PI / 2 : 0)) * 0.5; });
    (bear.userData.head as THREE.Group).rotation.x = b.mode === "eat" || (b.mode === "raid" && b.timer > 0) ? 0.5 + Math.sin(t * 9) * 0.15 : Math.sin(t * 1.3) * 0.08;
    // Penguins: a waddle.
    z.penguins.forEach((p, i) => {
      const g = penguins[i], y = gy(p.x, p.z) + (p.mode === "home" ? 0.08 : 0);
      g.position.set(p.x, y + Math.abs(Math.sin(t * 9 + i)) * 0.03, p.z);
      g.rotation.y = p.f; g.rotation.z = Math.sin(t * 9 + i) * (p.mode === "home" ? 0.06 : 0.14);
    });
    // Monkeys: swinging about; leaping at the bars and shrieking when you chitter.
    const shriek = z.monkeyShriek > 0;
    monkeys.forEach((mk, i) => {
      const ph2 = t * (shriek ? 6 : 1.1) + i * 2.1, x = M.x - 1.8 + i * 1.8 + Math.sin(ph2 * 0.7) * 0.6;
      const zz = shriek ? M.frontZ - 0.3 : M.z - 0.2 + Math.cos(ph2 * 0.5) * 0.5;
      mk.position.set(x, gy(M.x, M.z) + 0.1 + (shriek ? Math.abs(Math.sin(ph2)) * 0.9 : Math.max(0, Math.sin(ph2)) * (i === 1 ? 1.9 : 0.3)), zz);
      mk.rotation.y = shriek ? 0 : Math.sin(ph2) * 1.2;
    });
  }
  return { update };
}
