// Draws Festival Green (src/sim/festival.ts) and the new front of the park: the stage, the party
// pavilion and its piñata, the dunk tank, the cotton-candy cart and its cloud, the balloon cart,
// the gift shop, the fireworks rack and the show in the sky, flower beds and bunting; and outside
// the gate, the houses and parked cars across the street. Reads state, never writes it.
import * as THREE from "three";
import type { GameState } from "../sim/state";
import { FEST, HOUSES, PARKED } from "../sim/festival";
import { GUEST_GATES, LAYOUT } from "../sim/level";
import type { ZooKit } from "./zoo-view";
import type { Style } from "./styles";
import { makeNaturalTree } from "../assets/foliage";

export function createFestivalView(scene: THREE.Scene, style: Style, k: ZooKit) {
  const { m, mesh, box, cyl, strut, sign, gy, statics, addGroup } = k;
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const wood = m("wood"), white = m("cream"), dark = m("dark"), red = m("red"), yellow = m("yellow"), pink = m("pink"), blue = m("blue"), green = m("green");
  const glass = style.material(0x9fd8f0, { transparent: true, opacity: 0.45, smooth: true });
  const waterM = style.material("water", { transparent: true, opacity: 0.85, smooth: true });
  const place = (s: THREE.Mesh, x: number, y: number, z: number, yaw: number) => { s.position.set(x, y, z); s.rotation.y = yaw; scene.add(s); const b2 = s.clone(); b2.rotation.y = yaw + Math.PI; b2.position.set(x - Math.sin(yaw) * 0.03, y, z - Math.cos(yaw) * 0.03); scene.add(b2); return s; };
  const stripes = [red, white];

  // ---------- the stage ----------
  {
    const S = FEST.stage, y = gy(S.x, S.z), g = new THREE.Group();
    box(S.w, S.h, S.d, wood, S.x, y, S.z, g);
    box(S.w, 0.08, S.d + 0.1, m(0x8a4a3a), S.x, y + S.h, S.z, g); // boards
    box(S.w + 0.4, 2.6, 0.2, m(0x6a2a4a), S.x, y + S.h, S.z + S.d / 2 - 0.05, g); // back curtain (south side)
    for (const sx of [-1, 1]) { cyl(0.12, 0.12, 3.6, dark, S.x + (sx * (S.w + 0.4)) / 2, y, S.z + S.d / 2 - 0.05, g, 6); cyl(0.18, 0.18, 0.3, yellow, S.x + (sx * (S.w + 0.4)) / 2, y + 3.5, S.z + S.d / 2 - 0.2, g, 8); }
    strut(V(S.x - S.w / 2 - 0.2, y + 3.55, S.z + S.d / 2 - 0.05), V(S.x + S.w / 2 + 0.2, y + 3.55, S.z + S.d / 2 - 0.05), 0.06, dark, g, 5);
    for (let i = 0; i < 3; i++) box(0.9, 0.18, 0.5, wood, S.x - 1.2 + i * 1.2, y, S.z - S.d / 2 - 0.3, g); // a step
    addGroup(g);
    place(sign("TALENT SHOW", "#6a2a4a", "#ffe58a", 2.4, 0.5), S.x, y + S.h + 2.95, S.z + S.d / 2 - 0.17, Math.PI);
  }

  // ---------- the party pavilion: striped canopy, a table with a cake, and the piñata ----------
  const pinata = new THREE.Group();
  {
    const P = FEST.pavilion, y = gy(P.x, P.z), g = new THREE.Group(), R = P.roof;
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) cyl(0.11, 0.12, R, white, P.x + (sx * P.w) / 2, y, P.z + (sz * P.d) / 2, g, 8);
    // A peaked canopy in stripes.
    const n = 8;
    for (let i = 0; i < n; i++) {
      const x0 = P.x - P.w / 2 - 0.2 + ((P.w + 0.4) * i) / n, w = (P.w + 0.4) / n;
      for (const side of [-1, 1]) {
        const panel = new THREE.Mesh(new THREE.BoxGeometry(w, 0.05, (P.d + 0.4) / 2 + 0.15), stripes[i % 2]);
        panel.position.set(x0 + w / 2, y + R + 0.45, P.z + side * ((P.d + 0.4) / 4)); panel.rotation.x = side * 0.42; g.add(panel);
      }
    }
    // Scalloped edge.
    // A pennant valance along both long edges (like a real party tent), not balls.
    for (let i = 0; i < 12; i++) for (const sz of [-1, 1]) {
      const pn = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.32, 3), stripes[(i + (sz > 0 ? 1 : 0)) % 2]);
      pn.scale.z = 0.15; pn.rotation.x = Math.PI; pn.position.set(P.x - P.w / 2 - 0.1 + ((P.w + 0.2) * (i + 0.5)) / 12, y + R - 0.06, P.z + sz * (P.d / 2 + 0.2)); g.add(pn);
    }
    // Party table, cake, cups.
    const T = FEST.table;
    box(2.2, 0.06, 0.9, white, T.x, gy(T.x, T.z) + 0.72, T.z, g);
    for (const [dx, dz] of [[-1, -0.38], [1, -0.38], [-1, 0.38], [1, 0.38]]) cyl(0.04, 0.04, 0.72, dark, T.x + dx, gy(T.x, T.z), T.z + dz, g, 5);
    cyl(0.3, 0.3, 0.22, pink, T.x - 0.4, gy(T.x, T.z) + 0.78, T.z, g, 14); cyl(0.22, 0.22, 0.16, white, T.x - 0.4, gy(T.x, T.z) + 1.0, T.z, g, 12);
    for (let c = 0; c < 4; c++) cyl(0.015, 0.015, 0.14, yellow, T.x - 0.5 + c * 0.07, gy(T.x, T.z) + 1.16, T.z + (c % 2 ? 0.05 : -0.05), g, 4);
    for (let c = 0; c < 4; c++) cyl(0.06, 0.05, 0.14, [blue, green, yellow, red][c], T.x + 0.3 + c * 0.2, gy(T.x, T.z) + 0.78, T.z + (c % 2 ? 0.2 : -0.2), g, 6);
    addGroup(g);
    // The piñata: a bright star on a rope (it swings; when it bursts, only the rope is left).
    const py = gy(P.x, P.z) + FEST.pinata.y;
    pinata.position.set(FEST.pinata.x, py, FEST.pinata.z);
    const body = new THREE.Group(); body.name = "body";
    mesh(new THREE.IcosahedronGeometry(0.32, 0), yellow, 0, 0, 0, body);
    const cols = [pink, blue, green, red, m(0xff8a3a), m(0x9a5ad8)];
    for (let i = 0; i < 6; i++) {
      const dir = [V(1, 0, 0), V(-1, 0, 0), V(0, 1, 0), V(0, -1, 0), V(0, 0, 1), V(0, 0, -1)][i];
      const cone = mesh(new THREE.ConeGeometry(0.13, 0.42, 6), cols[i], dir.x * 0.38, dir.y * 0.38, dir.z * 0.38, body);
      cone.quaternion.setFromUnitVectors(V(0, 1, 0), dir);
      for (let tt = 0; tt < 2; tt++) { const tas = mesh(new THREE.BoxGeometry(0.03, 0.22, 0.01), cols[(i + tt + 2) % 6], dir.x * 0.58 + (tt - 0.5) * 0.05, dir.y * 0.58 - 0.12, dir.z * 0.58, body); tas.rotation.z = (tt - 0.5) * 0.4; }
    }
    pinata.add(body);
    const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, R + 0.45 - FEST.pinata.y, 4), wood); rope.position.y = (R + 0.45 - FEST.pinata.y) / 2 + 0.3; pinata.add(rope);
    scene.add(pinata);
    place(sign("BIRTHDAY PARTY", "#d8336a", "#fff4c2", 2.2, 0.42), P.x, y + R - 0.25, P.z - P.d / 2 - 0.22, 0);
  }
  // Candy that sprays out when it bursts (render only: a short burst of bright bits).
  const candy = Array.from({ length: 22 }, (_, i) => { const c = mesh(new THREE.BoxGeometry(0.09, 0.05, 0.05), [pink, blue, yellow, green, red][i % 5], 0, 0, 0, scene); c.visible = false; c.castShadow = false; c.userData.noCull = true; return c; });
  let burstAt = -1;

  // ---------- the dunk tank ----------
  const dunkWater = new THREE.Group(), plank = new THREE.Group(), target = new THREE.Group();
  {
    const T = FEST.tank, y = gy(T.x, T.z), g = new THREE.Group();
    cyl(T.r + 0.08, T.r + 0.1, 0.25, red, T.x, y, T.z, g, 20); // base ring
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(T.r, T.r, T.h - 0.25, 20, 1, true), glass); tank.position.set(T.x, y + 0.25 + (T.h - 0.25) / 2, T.z); tank.userData.noOutline = true; scene.add(tank);
    cyl(T.r + 0.06, T.r + 0.06, 0.08, red, T.x, y + T.h - 0.05, T.z, g, 20); // rim
    const water = new THREE.Mesh(new THREE.CylinderGeometry(T.r - 0.03, T.r - 0.03, T.h - 0.45, 20), waterM); water.position.y = (T.h - 0.45) / 2; water.userData.noOutline = true; dunkWater.add(water);
    dunkWater.position.set(T.x, y + 0.25, T.z); scene.add(dunkWater);
    // The cage over the top and the seat (it drops away when someone hits the target).
    for (const sx of [-1, 1]) strut(V(T.x + sx * T.r, y + T.h, T.z), V(T.x + sx * T.r * 0.9, y + T.seatY + 0.9, T.z), 0.05, dark, g, 5);
    strut(V(T.x - T.r * 0.9, y + T.seatY + 0.9, T.z), V(T.x + T.r * 0.9, y + T.seatY + 0.9, T.z), 0.05, dark, g, 5);
    box(1.2, 0.08, 0.45, wood, 0, 0, 0, plank); plank.position.set(T.x, y + T.seatY - 0.08, T.z + 0.2); scene.add(plank);
    // A ladder at the back.
    for (const sx of [-0.22, 0.22]) strut(V(T.x + sx, y, T.z - T.r - 0.25), V(T.x + sx, y + T.seatY, T.z - T.r + 0.05), 0.03, dark, g, 4);
    for (let i = 1; i < 6; i++) { const f = i / 6; strut(V(T.x - 0.22, y + T.seatY * f, T.z - T.r - 0.25 + 0.3 * f), V(T.x + 0.22, y + T.seatY * f, T.z - T.r - 0.25 + 0.3 * f), 0.02, dark, g, 4); }
    // The target on its arm.
    const G = FEST.target, ty = gy(G.x, G.z);
    cyl(0.05, 0.06, G.y - 0.25, dark, G.x, ty, G.z, g, 6);
    strut(V(G.x, ty + G.y - 0.3, G.z), V(T.x + T.r, y + T.seatY - 0.15, T.z + 0.2), 0.03, dark, g, 4);
    target.position.set(G.x, ty + G.y, G.z);
    for (const [r, c] of [[0.42, red], [0.3, white], [0.18, red], [0.07, white]] as [number, THREE.Material][]) { const d = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.05 + (0.42 - r) * 0.1, 20), c); d.rotation.x = Math.PI / 2; target.add(d); }
    scene.add(target);
    // The bucket of softballs by the target.
    { const Bk = FEST.balls, by = gy(Bk.x, Bk.z); cyl(0.3, 0.24, 0.34, m(0x8a8f98), Bk.x, by, Bk.z, g, 12); cyl(0.31, 0.31, 0.04, dark, Bk.x, by + 0.32, Bk.z, g, 12); }
    addGroup(g);
    place(sign("DUNK DALE!", "#1d5fa8", "#ffffff", 1.8, 0.42), T.x, y + T.seatY + 1.25, T.z + 0.05, 0);
  }
  const drops = Array.from({ length: 16 }, (_, i) => { const d = mesh(new THREE.SphereGeometry(0.05, 5, 4), waterM, 0, 0, 0, scene); d.visible = false; d.userData.i = i; d.userData.noCull = true; return d; });
  let splashAt = -1, lastDunks = 0;

  // ---------- the cotton-candy cart and its cloud ----------
  const crank = new THREE.Group(), cloud = new THREE.Group();
  {
    const C = FEST.cart, y = gy(C.x, C.z), g = new THREE.Group();
    box(1.6, 0.85, 0.9, white, C.x, y + 0.25, C.z, g);
    box(1.62, 0.12, 0.92, pink, C.x, y + 0.6, C.z, g);
    for (const sx of [-0.6, 0.6]) { const wh = mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.08, 12), dark, C.x + sx, y + 0.25, C.z + 0.47, g); wh.rotation.x = Math.PI / 2; }
    cyl(0.42, 0.3, 0.25, m(0xd8d8e0), C.x - 0.2, y + 1.1, C.z, g, 16); // the spinning bowl
    for (const sx of [-0.75, 0.75]) cyl(0.03, 0.03, 1.4, white, C.x + sx, y + 1.1, C.z - 0.4, g, 5);
    for (let i = 0; i < 6; i++) { const a = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.04, 1.0), i % 2 ? pink : white); a.position.set(C.x - 0.75 + 0.15 + i * 0.25, y + 2.5, C.z - 0.15); a.rotation.x = 0.2; g.add(a); }
    for (let i = 0; i < 3; i++) { cyl(0.012, 0.012, 0.35, white, C.x + 0.4 + i * 0.12, y + 1.1, C.z + 0.3, g, 4); mesh(new THREE.SphereGeometry(0.11, 8, 6), pink, C.x + 0.4 + i * 0.12, y + 1.5, C.z + 0.3, g); }
    addGroup(g);
    // The crank, on the end of the cart.
    const K = FEST.crank;
    crank.position.set(K.x - 0.35, y + 0.75, K.z);
    const arm = mesh(new THREE.BoxGeometry(0.06, 0.38, 0.06), dark, 0, 0.15, 0, crank);
    mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.18, 6), red, 0, 0.32, 0.08, crank).rotation.x = Math.PI / 2;
    void arm; scene.add(crank);
    place(sign("COTTON CANDY", "#ff7ab8", "#ffffff", 1.4, 0.32), C.x, y + 2.85, C.z + 0.35, 0);
    // The cloud: soft pink blobs.
    const puff = style.material(0xffa8d8, { transparent: true, opacity: 0.78, smooth: true });
    for (let i = 0; i < 26; i++) {
      const a = i * 2.39, r = 0.6 + ((i * 37) % 10) / 10 * 2.4, s = 0.6 + ((i * 53) % 10) / 10 * 0.8;
      const b2 = mesh(new THREE.SphereGeometry(s, 10, 8), puff, Math.cos(a) * r, 0.5 + ((i * 17) % 10) / 10 * 1.6, Math.sin(a) * r, cloud);
      b2.castShadow = false; b2.userData.noOutline = true; b2.userData.base = b2.position.clone();
    }
    cloud.position.set(C.x, y, C.z); cloud.visible = false; scene.add(cloud);
  }

  // ---------- the balloon cart ----------
  const balloons = new THREE.Group();
  {
    const B = FEST.balloons, y = gy(B.x, B.z), g = new THREE.Group();
    box(1.1, 0.7, 0.8, blue, B.x, y + 0.2, B.z, g);
    for (const sx of [-0.4, 0.4]) { const wh = mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.06, 10), dark, B.x + sx, y + 0.2, B.z + 0.42, g); wh.rotation.x = Math.PI / 2; }
    addGroup(g);
    const cols = [red, yellow, pink, green, blue, m(0xff8a3a), m(0x9a5ad8)];
    for (let i = 0; i < 9; i++) {
      const a = i * 2.1, r = 0.25 + (i % 3) * 0.18, h = 1.9 + (i % 4) * 0.25;
      const bx = B.x + Math.cos(a) * r, bz = B.z + Math.sin(a) * r;
      strut(V(B.x, y + 0.9, B.z), V(bx, y + h - 0.25, bz), 0.006, white, balloons, 3);
      const bl = mesh(new THREE.SphereGeometry(0.24, 10, 8), cols[i % cols.length], bx, y + h, bz, balloons); bl.scale.y = 1.2; bl.userData.ph = i;
    }
    scene.add(balloons);
  }

  // ---------- the gift shop ----------
  {
    const S = FEST.shop, y = gy(S.x, S.z), g = new THREE.Group();
    box(S.w, S.h, S.d, m(0xf2d6a2), S.x, y, S.z, g);
    // A striped awning over the front (north side, facing the green) and a window.
    for (let i = 0; i < 8; i++) { const a = new THREE.Mesh(new THREE.BoxGeometry(S.w / 8, 0.04, 0.8), i % 2 ? red : white); a.position.set(S.x - S.w / 2 + S.w / 16 + (i * S.w) / 8, y + 2.0, S.z - S.d / 2 - 0.35); a.rotation.x = -0.35; g.add(a); }
    box(1.6, 0.9, 0.05, m(0x9fd8f0), S.x + 0.8, y + 0.8, S.z - S.d / 2 - 0.01, g);
    box(0.8, 1.6, 0.05, m(0x7a4a2a), S.x - 1.1, y, S.z - S.d / 2 - 0.01, g);
    box(S.w + 0.3, 0.25, S.d + 0.3, m(0x8a3a3a), S.x, y + S.h, S.z, g); // roof trim
    addGroup(g);
    place(sign("GIFT SHOP", "#8a3a3a", "#fff4c2", 2.0, 0.42), S.x, y + S.h - 0.25, S.z - S.d / 2 - 0.04, 0);
  }

  // ---------- the fireworks rack and the show ----------
  {
    const R = FEST.rack, y = gy(R.x, R.z), g = new THREE.Group();
    box(0.9, 0.5, 2.0, wood, R.x, y, R.z, g);
    for (let i = 0; i < 8; i++) { const tube = mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.7, 8), i % 2 ? red : blue, R.x - 0.2 + (i % 2) * 0.35, y + 0.8, R.z - 0.8 + i * 0.22, g); tube.rotation.z = (i % 2 ? -1 : 1) * 0.15; }
    const F2 = FEST.fuse;
    box(0.3, 0.4, 0.2, m(0xd8c23a), F2.x, y + 0.4, F2.z, g); cyl(0.04, 0.04, 0.4, dark, F2.x, y, F2.z, g, 5);
    addGroup(g);
    place(sign("FIREWORKS 9 PM", "#1a1a1a", "#ffd84a", 1.8, 0.36), R.x - 0.5, y + 1.5, R.z, -Math.PI / 2);
  }
  const SHOW = 7, sparkM = [0xff4a6a, 0xffe04a, 0x6ae0ff, 0x9aff6a, 0xff9aff].map((c) => style.material(c, { emissive: true, transparent: true, opacity: 1 }));
  const bursts = Array.from({ length: SHOW }, (_, i) => {
    const g = new THREE.Group();
    for (let j = 0; j < 30; j++) { const s = new THREE.Mesh(new THREE.SphereGeometry(0.55, 6, 4), sparkM[(i + j) % sparkM.length]); s.userData.dir = V(Math.cos(j * 2.4) * Math.sin(0.3 + j * 0.21), Math.cos(0.3 + j * 0.21), Math.sin(j * 2.4) * Math.sin(0.3 + j * 0.21)).normalize(); s.castShadow = false; s.userData.noOutline = true; g.add(s); }
    g.visible = false; g.userData.noCull = true; scene.add(g); return g;
  });

  // ---------- flower beds and bunting ----------
  {
    const g = new THREE.Group();
    // Planted beds, not discs: a soft mound of dark soil with an irregular edge of rounded stones,
    // leafy clumps of a few sizes, flowers in drifts of one colour, and tall spikes toward the middle.
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    const soil = m(0x4a3524), stoneM = m(0xa8a294), leafA = m(0x3f8a3a), leafB = m(0x5aa845), leafC = m(0x3d7d3c);
    const drifts = [[0xff6fa8, 0xffb3d1], [0xffd23f, 0xfff2a8], [0xe8483a, 0xff8a5c], [0x9a6ad8, 0xc9a8f0], [0xfafafa, 0xffe8f0], [0xff8a3a, 0xffc070]].map(([c1, c2]) => [m(c1), m(c2)]);
    const leafGeo = new THREE.IcosahedronGeometry(1, 0), bloomGeo = new THREE.IcosahedronGeometry(1, 0), stoneGeo = new THREE.DodecahedronGeometry(1, 0);
    for (const [x, z, r] of FEST.flowers) {
      const y = gy(x, z);
      // The bed's outline wobbles a little, and the soil is domed, not a flat cylinder.
      const edge = (a: number) => r * (0.9 + 0.1 * Math.sin(a * 3 + x) + 0.05 * Math.sin(a * 5 + z));
      const mound = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 6, 0, Math.PI * 2, 0, Math.PI / 2), soil);
      mound.scale.set(r * 0.98, 0.16, r * 0.98); mound.position.set(x, y - 0.02, z); g.add(mound);
      const ns = Math.round(r * 9);
      for (let i = 0; i < ns; i++) {
        const a = (i / ns) * Math.PI * 2 + rnd() * 0.2, e = edge(a), sz = 0.1 + rnd() * 0.08;
        const st = mesh(stoneGeo, stoneM, x + Math.cos(a) * e, y + sz * 0.4, z + Math.sin(a) * e, g);
        st.scale.set(sz * 1.3, sz * 0.7, sz); st.rotation.set(rnd(), rnd() * 6, rnd());
      }
      // Drifts: each a patch of one colour, leaves underneath, blooms of slightly different sizes.
      const nd = Math.max(2, Math.round(r * 2.2));
      for (let d = 0; d < nd; d++) {
        const [c1, c2] = drifts[(((d + Math.round(x * 3)) % drifts.length) + drifts.length) % drifts.length];
        const da = (d / nd) * Math.PI * 2 + rnd(), dr = r * (0.2 + rnd() * 0.45), dx = x + Math.cos(da) * dr, dz = z + Math.sin(da) * dr;
        const n = 5 + Math.round(rnd() * 5);
        for (let i = 0; i < n; i++) {
          const fx = dx + (rnd() - 0.5) * r * 0.6, fz = dz + (rnd() - 0.5) * r * 0.6;
          if (Math.hypot(fx - x, fz - z) > r * 0.8) continue;
          const lh = 0.12 + rnd() * 0.12;
          const lf = mesh(leafGeo, [leafA, leafB, leafC][i % 3], fx, y + 0.08 + lh * 0.5, fz, g); lf.scale.set(0.2 + rnd() * 0.08, lh, 0.2 + rnd() * 0.08); lf.rotation.y = rnd() * 6;
          const bs = 0.09 + rnd() * 0.05;
          const bl = mesh(bloomGeo, rnd() < 0.7 ? c1 : c2, fx + (rnd() - 0.5) * 0.08, y + 0.12 + lh + bs * 0.9, fz + (rnd() - 0.5) * 0.08, g); bl.scale.set(bs, bs * 0.7, bs); bl.rotation.set(rnd(), rnd() * 6, 0);
        }
      }
      // A few tall spikes (like lupins) in the middle, and one round shrub, so it isn't all one height.
      const tall = [m(0x7a5ad8), m(0x3a7ad8), m(0xff5f9a)][((Math.round(z) % 3) + 3) % 3];
      for (let i = 0; i < Math.round(r * 2); i++) {
        const a = rnd() * Math.PI * 2, d = rnd() * r * 0.35, h = 0.45 + rnd() * 0.25, fx = x + Math.cos(a) * d, fz = z + Math.sin(a) * d;
        cyl(0.012, 0.015, h, leafC, fx, y + 0.1, fz, g, 3);
        const sp = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.28, 6), tall); sp.position.set(fx, y + 0.1 + h - 0.05, fz); g.add(sp);
      }
      if (r > 1.2) { const sh = mesh(leafGeo, leafC, x + r * 0.35, y + 0.35, z - r * 0.3, g); sh.scale.set(0.42, 0.36, 0.4); sh.rotation.y = rnd() * 6; }
    }
    statics.add(g);
    // Bunting: poles at each end, a sagging string of little flags.
    const flagCols = [red, yellow, blue, green, pink, white];
    for (const [[ax, az], [bx, bz]] of FEST.bunting) {
      const ya = gy(ax, az) + 3.2, yb = gy(bx, bz) + 3.2;
      cyl(0.05, 0.05, 3.3, white, ax, gy(ax, az), az + 1.5, g, 5); cyl(0.05, 0.05, 3.3, white, bx, gy(bx, bz), bz + 1.5, g, 5);
      const len = Math.hypot(bx - ax, bz - az), n = Math.round(len / 0.5), yaw = Math.atan2(bx - ax, bz - az);
      let prev = V(ax, ya, az + 1.5);
      for (let i = 1; i <= n; i++) {
        const f = i / n, sag = Math.sin(f * Math.PI) * 0.6, p = V(ax + (bx - ax) * f, ya + (yb - ya) * f - sag, az + (bz - az) * f + 1.5);
        strut(prev, p, 0.008, dark, g, 3); prev = p;
        if (i < n) { const fl = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.3, 3), flagCols[i % flagCols.length]); fl.position.set(p.x, p.y - 0.16, p.z); fl.rotation.set(Math.PI, yaw, 0); g.add(fl); }
      }
    }
  }

  // ---------- across the street: houses, parked cars, street lamps ----------
  {
    const SZ = LAYOUT.outside.street_south.z, g = new THREE.Group();
    const wallCols = [0xe8d6b8, 0xb8d0e0, 0xf0c8a8, 0xc8e0b8, 0xe0c0d8, 0xf2e2a0];
    const roofCols = [0x8a3a3a, 0x4a5a7a, 0x6a4a3a, 0x3a5a4a];
    for (const H of HOUSES) {
      const { x, i, w, d, h, z } = H, y = gy(x, z);
      box(w, h, d, m(wallCols[i % wallCols.length]), x, y, z, g);
      // A pitched roof.
      for (const side of [-1, 1]) { const r = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.15, d / 2 + 0.6), m(roofCols[i % roofCols.length])); r.position.set(x, y + h + 0.75, z + side * (d / 4 + 0.05)); r.rotation.x = side * 0.62; g.add(r); }
      box(0.9, 1.9, 0.08, m(0x6a3a2a), x - w / 4, y, z - d / 2 - 0.02, g);
      for (const wx of [w / 6, w / 3]) box(0.8, 0.8, 0.06, m(0x9fd8f0), x + wx, y + 1.3, z - d / 2 - 0.02, g);
      if (h > 4) for (const wx of [-w / 4, w / 4]) box(0.8, 0.8, 0.06, m(0x9fd8f0), x + wx, y + h - 1.4, z - d / 2 - 0.02, g);
      // A picket fence along the front garden.
      for (let px = x - w / 2; px <= x + w / 2; px += 0.35) box(0.07, 0.7, 0.05, white, px, gy(px, SZ + 4.6), SZ + 4.6, g);
      strut(V(x - w / 2, y + 0.5, SZ + 4.6), V(x + w / 2, y + 0.5, SZ + 4.6), 0.025, white, g, 3);
      // A front-garden tree.
      if (i % 2 === 0) { const tr = makeNaturalTree(style, i * 7 + 3, i % 4 ? "broad" : "birch"); tr.position.set(x + w / 2 - 0.7, y, SZ + 5.4); tr.scale.setScalar(0.85); g.add(tr); }
    }
    // The little park opposite the gate: a lawn, a bench and a bus stop.
    box(2.4, 0.08, 0.5, wood, 0, gy(0, SZ + 5.2) + 0.45, SZ + 5.2, g);
    for (const sx of [-1, 1]) cyl(0.04, 0.04, 0.45, dark, sx, gy(sx, SZ + 5.2), SZ + 5.2, g, 4);
    cyl(0.05, 0.05, 2.6, dark, 3.2, gy(3.2, SZ + 3.4), SZ + 3.4, g, 5);
    statics.add(g);
    place(sign("BUS", "#1d5fa8", "#ffffff", 0.55, 0.4), 3.2, gy(3.2, SZ + 3.4) + 2.45, SZ + 3.36, Math.PI);
    // Parked cars along the far kerb.
    const carCols = [0xd84a3a, 0x3a7ad8, 0xe8e0d0, 0x4a8a4a, 0xe8c23a, 0x6a6a7a];
    const cg = new THREE.Group();
    PARKED.forEach(({ x, z }, k) => {
      const y = gy(x, z), c = m(carCols[k % carCols.length]);
      box(3.6, 0.7, 1.7, c, x, y + 0.3, z, cg);
      box(2.0, 0.55, 1.5, c, x - 0.2, y + 1.0, z, cg);
      box(2.04, 0.4, 1.52, m(0x9fd8f0), x - 0.2, y + 1.05, z, cg);
      for (const sx of [-1.15, 1.15]) for (const sz of [-0.86, 0.86]) { const wh = mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.2, 10), dark, x + sx, y + 0.32, z + sz, cg); wh.rotation.x = Math.PI / 2; }
    });
    addGroup(cg);
    // Street lamps on the park side of the road.
    const lg = new THREE.Group(), lampM = style.material("bulb", { emissive: true });
    for (let x = -34; x <= 38; x += 12) {
      if (Math.abs(x - LAYOUT.gate[0]) < 4) continue;
      const z = SZ - 2.6, y = gy(x, z);
      cyl(0.07, 0.09, 4.2, dark, x, y, z, lg, 6);
      strut(V(x, y + 4.1, z), V(x, y + 4.3, z + 0.8), 0.05, dark, lg, 5);
      mesh(new THREE.SphereGeometry(0.18, 8, 6), lampM, x, y + 4.15, z + 0.85, lg);
    }
    addGroup(lg);
  }

  // The front gate's arch gets a welcome sign, both sides.
  { const [gx, gz] = LAYOUT.gate, y = gy(gx, gz) + 3.6; for (const side of [1, -1]) { const w = sign("WELCOME!", "#ffd84a", "#c8302a", 3.2, 0.55); w.position.set(gx, y, gz + side * 0.17); w.rotation.y = side > 0 ? 0 : Math.PI; scene.add(w); } }
  // The guest gates (zoo, east): a sign over each turnstile, facing in and out.
  for (const g of GUEST_GATES) {
    const [x, z] = g.at, rot = Math.atan2(g.inside[0] - x, g.inside[1] - z), y = gy(x, z) + 3.3;
    for (const side of [1, -1]) { const w = sign(g.name.toUpperCase(), "#ffd84a", "#c8302a", 2.6, 0.5); w.position.set(x + Math.sin(rot) * 0.17 * side, y, z + Math.cos(rot) * 0.17 * side); w.rotation.y = side > 0 ? rot : rot + Math.PI; scene.add(w); }
  }

  // ---------- per frame ----------
  function update(s: GameState, t: number) {
    const f = s.w.fest;
    if (!f) return;
    const tps = s.t.ticksPerSecond;
    // The piñata swings when whacked; when it bursts, candy sprays and only the rope is left.
    const body = pinata.getObjectByName("body")!;
    const sw = f.swing / tps;
    pinata.rotation.z = Math.sin(t * 9) * Math.min(0.6, sw * 0.6); pinata.rotation.x = Math.cos(t * 7) * Math.min(0.3, sw * 0.3);
    body.rotation.y = t * 0.4;
    if (f.pinata === -1 && body.visible) { body.visible = false; burstAt = t; }
    if (f.pinata >= 0 && !body.visible) body.visible = true;
    const bt = t - burstAt;
    candy.forEach((c, i) => {
      c.visible = burstAt >= 0 && bt < 1.6;
      if (!c.visible) return;
      const a = i * 2.39, sp = 1.4 + (i % 5) * 0.4;
      c.position.set(FEST.pinata.x + Math.cos(a) * sp * bt, gy(FEST.pinata.x, FEST.pinata.z) + FEST.pinata.y + 2.4 * bt - 4.9 * bt * bt, FEST.pinata.z + Math.sin(a) * sp * bt);
      c.rotation.set(bt * 9 + i, bt * 7, 0);
      if (c.position.y < gy(c.position.x, c.position.z) + 0.03) c.position.y = gy(c.position.x, c.position.z) + 0.03;
    });
    // The dunk tank: the plank drops when Dale goes in; a splash.
    const wet = f.duty === "wet";
    plank.rotation.z += ((wet ? -1.2 : 0) - plank.rotation.z) * 0.3;
    if (f.dunks > lastDunks) { splashAt = t; lastDunks = f.dunks; }
    if (f.dunks < lastDunks) lastDunks = f.dunks;
    const st = t - splashAt;
    target.rotation.y = st < 0.5 ? Math.sin(st * 40) * (0.5 - st) : 0;
    drops.forEach((d, i) => {
      d.visible = splashAt >= 0 && st < 1.0;
      if (!d.visible) return;
      const a = i * 2.39, sp = 0.8 + (i % 4) * 0.35, T = FEST.tank;
      d.position.set(T.x + Math.cos(a) * sp * st, gy(T.x, T.z) + T.h + 3 * st - 4.9 * st * st, T.z + Math.sin(a) * sp * st);
    });
    dunkWater.children[0].position.y = (FEST.tank.h - 0.45) / 2 + (st < 1.2 ? Math.sin(st * 20) * 0.05 * (1.2 - st) : 0);
    // Cotton candy: the crank turns, and the cloud billows.
    const cl = f.cloud / tps;
    crank.rotation.z = cl > 0 ? t * 12 : 0;
    cloud.visible = cl > 0;
    if (cloud.visible) {
      const grow = Math.min(1, (s.t.cotton_time - cl) / 1.2), fade = Math.min(1, cl / 1.5);
      const sc = (0.3 + grow * 0.7) * (0.85 + fade * 0.15) * (s.t.cotton_radius / 3.2);
      cloud.scale.set(sc, sc * fade, sc);
      cloud.children.forEach((c, i) => { const b0 = c.userData.base as THREE.Vector3; c.position.set(b0.x + Math.sin(t * 0.8 + i) * 0.15, b0.y + Math.sin(t * 1.1 + i * 2) * 0.12, b0.z + Math.cos(t * 0.7 + i) * 0.15); });
    }
    balloons.children.forEach((b2) => { if (b2.userData.ph !== undefined) b2.position.y += Math.sin(t * 1.5 + b2.userData.ph) * 0.0015; });
    // Fireworks: bursts high over the green, one after another.
    const fw = f.fireworks / tps;
    bursts.forEach((g, i) => {
      if (fw <= 0) { g.visible = false; return; }
      const el = s.t.fireworks_time - fw, start = i * 0.7 + 0.3, bt2 = el - start, cyc = bt2 % (SHOW * 0.7);
      const on = bt2 >= 0 && cyc < 1.6; // (two or three in the air at once)
      g.visible = on;
      if (!on) return;
      // In a ring round the raccoons, so some are in view whichever way the camera faces (and low
      // enough to be in frame: the camera mostly looks down at the raccoon).
      const R0 = s.raccoons[i % 2] ?? s.raccoons[0], mx = R0.x, mz = R0.z, ang = (i * 2 * Math.PI) / SHOW + 0.4, dd = 12 + ((i * 5) % 5);
      const cx = mx + Math.sin(ang) * dd, cz = mz + Math.cos(ang) * dd, cy = gy(mx, mz) + 5.5 + ((i * 7) % 3);
      g.position.set(cx, cy, cz);
      const r = 0.6 + cyc * 4.6;
      g.children.forEach((c) => { const d = c.userData.dir as THREE.Vector3; c.position.set(d.x * r, d.y * r - cyc * cyc * 1.2, d.z * r); c.scale.setScalar(Math.max(0.2, 1.2 - cyc * 0.6)); });
    });
  }
  return { update };
}
