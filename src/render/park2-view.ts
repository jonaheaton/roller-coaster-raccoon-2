// Park 2.0 stages 2-4, drawn: telephone poles and wires, climbable trees, the lake bridge and creek
// footbridges, the old tunnel, manholes, the Ferris wheel, drop tower, bumper cars, the four carnival
// games and the backlot. Reads state, never writes it.
import { createZooView } from "./zoo-view";
import { createFestivalView } from "./festival-view";
import { OWL, OWL_MOVER, owlSnack } from "../sim/nightowl";
import { carPlace } from "../sim/movers";
import { makeThing } from "./people-view";
import { FOUNTAIN } from "../sim/world";
import * as THREE from "three";
import { leafBlob, leafMaterials, seeded } from "../assets/foliage";
import type { GameState } from "../sim/state";
import { BACKLOT, BUMPER, DROP, DUCKS, FERRIS, LAYOUT, MOLES, SEESAW, STRIKER, TOSS, WIRE_Y, boxes, smoothCurve } from "../sim/level";
import { BOTTLES, BREAKER, BUTTON, JUNCTION, RIDE_BOXES, STOCK, type RideId, CAMERAS, CASH, CRANK, DESK, FOOD_COURT, JACKPOT, JAR, LEVERS, MANHOLES, MOLE_HOLES, PURSE, RING_PEG, carPos, duckSpots } from "../sim/attractions";
import { groundAt, terrainAt } from "./terrain";
import type { ColorName, Style } from "./styles";
import { mergeFlatten, mergeStatic } from "./merge";

type Out = (o: THREE.Object3D) => void;

/** Where paths cross the creek: a short span along the path, centred on the crossing. */
export function creekCrossings(): [[number, number], [number, number]][] {
  const out: [[number, number], [number, number]][] = [], cr = LAYOUT.terrain.creek;
  for (const p of LAYOUT.paths as { pts: [number, number][]; name: string; closed?: boolean }[]) {
    if (p.name === "Lake bridge") continue;
    const P = smoothCurve(p.pts, !!p.closed, 1);
    for (let i = 0; i + 1 < P.length; i++) for (let j = 0; j + 1 < cr.length; j++) {
      const [ax, az] = P[i], [bx, bz] = P[i + 1], [cx, cz] = cr[j], [dx, dz] = cr[j + 1];
      const den = (bx - ax) * (dz - cz) - (bz - az) * (dx - cx);
      if (Math.abs(den) < 1e-9) continue;
      const u = ((cx - ax) * (dz - cz) - (cz - az) * (dx - cx)) / den, v = ((cx - ax) * (bz - az) - (cz - az) * (bx - ax)) / den;
      if (u < 0 || u > 1 || v < 0 || v > 1) continue;
      const x = ax + (bx - ax) * u, z = az + (bz - az) * u, l = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / l, uz = (bz - az) / l;
      if (out.some(([q]) => Math.hypot(q[0] + ux * 1.3 - x, q[1] + uz * 1.3 - z) < 2)) continue;
      out.push([[x - ux * 1.3, z - uz * 1.3], [x + ux * 1.3, z + uz * 1.3]]);
    }
  }
  return out;
}

export function createPark2View(scene: THREE.Scene, style: Style, outline: Out) {
  const sh = style.shadows;
  const m = (c: ColorName | number, o?: Parameters<Style["material"]>[1]) => style.material(c, o);
  const mesh = (geo: THREE.BufferGeometry, c: ColorName | number | THREE.Material, x: number, y: number, z: number, p: THREE.Object3D) => {
    const me = new THREE.Mesh(geo, c instanceof THREE.Material ? c : m(c)); me.position.set(x, y, z); me.castShadow = me.receiveShadow = sh; p.add(me); return me;
  };
  const box = (w: number, h: number, d: number, c: ColorName | number | THREE.Material, x: number, y: number, z: number, p: THREE.Object3D) => mesh(new THREE.BoxGeometry(w, h, d), c, x, y + h / 2, z, p);
  const cyl = (rt: number, rb: number, h: number, c: ColorName | number | THREE.Material, x: number, y: number, z: number, p: THREE.Object3D, seg = 10) => mesh(new THREE.CylinderGeometry(rt, rb, h, seg), c, x, y + h / 2, z, p);
  const up = new THREE.Vector3(0, 1, 0);
  /** A rod between two points. */
  const strut = (a: THREE.Vector3, b: THREE.Vector3, r: number, c: ColorName | number | THREE.Material, p: THREE.Object3D, seg = 6) => {
    const d = b.clone().sub(a), me = mesh(new THREE.CylinderGeometry(r, r, d.length(), seg), c, 0, 0, 0, p);
    me.position.copy(a).addScaledVector(d, 0.5); me.quaternion.setFromUnitVectors(up, d.normalize()); return me;
  };
  const bulbMat = new THREE.MeshBasicMaterial({ color: style.palette.bulb });
  const sign = (text: string, bg: string, fg: string, w: number, h: number) => {
    const c = document.createElement("canvas"); c.width = 256; c.height = Math.round(256 * (h / w));
    const g = c.getContext("2d")!; g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height); g.strokeStyle = fg; g.lineWidth = 8; g.strokeRect(6, 6, c.width - 12, c.height - 12);
    g.fillStyle = fg; g.font = `900 ${Math.floor(c.height * 0.42)}px "Trebuchet MS", system-ui, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(text, c.width / 2, c.height / 2 + 2);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const me = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t })); me.userData.noOutline = true;
    const back = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(bg) })); back.rotation.y = Math.PI; back.position.z = -0.01; back.userData.noOutline = true; me.add(back);
    return me;
  };
  const statics = new THREE.Group(); // merged into a few meshes at the end
  const fadeables: THREE.Group[] = []; // things the camera fades when they hide your raccoon
  // Fixed attraction parts (never move, never fade) are flattened together at the end: a few
  // meshes for the whole park instead of a few per attraction.
  const attrStatic = new THREE.Group(); attrStatic.name = "park2:static";
  const addGroup = (g: THREE.Group, fade = false) => { if (!fade) { attrStatic.add(g); return g; } if (!g.name) g.name = "park2:fade"; mergeStatic(g); if (fade) { g.traverse((o) => { const me = o as THREE.Mesh; if (me.isMesh && !me.userData.outline) me.material = (me.material as THREE.Material).clone(); }); fadeables.push(g); } outline(g); scene.add(g); return g; };
  const gy = groundAt;

  // ---------- telephone poles and wires ----------
  for (const [x, z] of LAYOUT.climb.poles) {
    const y = gy(x, z);
    cyl(0.1, 0.14, WIRE_Y, "wood", x, y, z, statics, 7);
    box(1.1, 0.1, 0.12, "wood", x, y + WIRE_Y - 0.45, z, statics);
    for (const s of [-1, 1]) cyl(0.04, 0.04, 0.12, "cream", x + s * 0.45, y + WIRE_Y - 0.35, z, statics, 5);
    cyl(0.19, 0.19, 0.05, "dark", x, y + WIRE_Y - 0.05, z, statics, 10); // the cap you stand on
  }
  const wireMat = m("dark");
  for (const [[ax, az], [bx, bz]] of LAYOUT.climb.wires) {
    const n = Math.max(2, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.8)), pts: THREE.Vector3[] = [];
    for (let i = 0; i <= n; i++) { const x = ax + ((bx - ax) * i) / n, z = az + ((bz - az) * i) / n; pts.push(new THREE.Vector3(x, gy(x, z) + WIRE_Y - 0.03, z)); }
    const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n * 2, 0.035, 5), wireMat);
    tube.castShadow = sh; tube.userData.noOutline = true; statics.add(tube);
  }

  // ---------- climbable trees: trunk to a fork you can sit in, leaves round it ----------
  const lm = leafMaterials(style), bark = m(0x7a5236);
  LAYOUT.climb.trees.forEach(([x, z], i) => {
    const g = new THREE.Group(); g.position.set(x, gy(x, z), z);
    // A stout trunk with a root flare to a crook at 2.2 m where four big limbs spread (that's where
    // you sit), and a leafy crown above, high enough that a raccoon in the crook stays in view.
    cyl(0.2, 0.32, 2.3, bark, 0, 0, 0, g, 8);
    cyl(0.18, 0.5, 0.4, bark, 0, 0, 0, g, 8);
    cyl(0.42, 0.3, 0.16, bark, 0, 2.12, 0, g, 8);
    const ends: THREE.Vector3[] = [];
    for (let k = 0; k < 4; k++) { const a = (k / 4) * Math.PI * 2 + i, e = new THREE.Vector3(Math.sin(a) * 1.0, 3.0 + (k % 2) * 0.35, Math.cos(a) * 1.0); ends.push(e); strut(new THREE.Vector3(Math.sin(a) * 0.15, 2.15, Math.cos(a) * 0.15), e, 0.1, bark, g, 6); }
    const rnd = seeded(i + 31);
    for (let k = 0; k < 10; k++) {
      const e = ends[k % 4], up = k >= 6, s = up ? 0.75 + rnd() * 0.2 : 0.6 + rnd() * 0.2;
      const b = mesh(leafBlob(k + i), lm[up ? 2 : k % 2], e.x * (up ? 0.4 : 1.05) + (rnd() - 0.5) * 0.4, e.y + 0.35 + (up ? 0.65 : 0) + rnd() * 0.2, e.z * (up ? 0.4 : 1.05) + (rnd() - 0.5) * 0.4, g);
      b.scale.set(s * 1.1, s * 0.85, s * 1.1); b.rotation.y = rnd() * 6;
    }
    addGroup(g, true);
  });

  // ---------- the lake bridge and the creek footbridges ----------
  const planks = m("wood"), posts = m("dark");
  const bridgeOver = (a: [number, number], b: [number, number], half: number, piers: boolean) => {
    const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz), ux = dx / len, uz = dz / len, nx = -uz, nz = ux, yaw = Math.atan2(dx, dz);
    for (let s = -0.6; s <= len + 0.6; s += 0.42) {
      const x = a[0] + ux * s, z = a[1] + uz * s, pl = box(half * 2 + 0.2, 0.08, 0.36, planks, x, gy(x, z) - 0.07, z, statics);
      pl.rotation.y = yaw;
    }
    for (const sd of [-1, 1]) {
      const pts: THREE.Vector3[] = [];
      for (let s = -0.4; s <= len + 0.41; s += len / 8) {
        const x = a[0] + ux * s + nx * sd * (half + 0.12), z = a[1] + uz * s + nz * sd * (half + 0.12), y = gy(x - nx * sd * 0.3, z - nz * sd * 0.3);
        cyl(0.05, 0.05, 1.0, posts, x, y, z, statics, 5);
        if (piers) cyl(0.12, 0.12, Math.max(0.2, y - terrainAt(x, z) + 0.3), "wood", x, terrainAt(x, z) - 0.3, z, statics, 6);
        pts.push(new THREE.Vector3(x, y + 1.0, z));
      }
      const rail = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.05, 5), m("wood")); rail.castShadow = sh; statics.add(rail);
    }
  };
  const lb = LAYOUT.lake_bridge;
  bridgeOver(lb.a, lb.b, lb.half, true);
  for (const [a, b] of creekCrossings()) bridgeOver(a, b, 1.15, false);

  // ---------- the old tunnel: stone walls, a grassy roof, arched portals ----------
  for (const tn of LAYOUT.tunnels) {
    const g = new THREE.Group();
    tn.pts.slice(1).forEach((q, k) => {
      const p = tn.pts[k], dx = q[0] - p[0], dz = q[1] - p[1], len = Math.hypot(dx, dz), yaw = Math.atan2(dx, dz), mx = (p[0] + q[0]) / 2, mz = (p[1] + q[1]) / 2, y = gy(mx, mz), w = (tn.half + 0.4) * 2;
      for (const s of [-1, 1]) { const o = tn.half + 0.2, wl = box(0.4, tn.h, len + 0.4, "stone", mx + (-dz / len) * o * s, y, mz + (dx / len) * o * s, g); wl.rotation.y = yaw; }
      const roof = box(w, 0.25, len + 0.4, "stone", mx, y + tn.h - 0.25, mz, g); roof.rotation.y = yaw;
      const turf = box(w + 0.3, 0.35, len + 0.2, "grass", mx, y + tn.h, mz, g); turf.rotation.y = yaw;
      // Earth banked up against both walls, so it reads as a tunnel through the hill rather than a box.
      for (const s of [-1, 1]) {
        const sh2 = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(1.7, 0), new THREE.Vector2(0, tn.h + 0.35)].map((v) => v));
        const bank = new THREE.Mesh(new THREE.ExtrudeGeometry(sh2, { depth: len + 0.2, bevelEnabled: false }), m("grass"));
        bank.geometry.translate(0, 0, -(len + 0.2) / 2);
        bank.position.set(mx + (-dz / len) * (w / 2 + 0.1) * s, y - 0.3, mz + (dx / len) * (w / 2 + 0.1) * s);
        bank.rotation.y = yaw + (s > 0 ? Math.PI : 0); // the slope faces outward on each side
        bank.castShadow = bank.receiveShadow = sh; g.add(bank);
      }
    });
    for (const end of [0, tn.pts.length - 1]) {
      const [x, z] = tn.pts[end], [ox, oz] = tn.pts[end === 0 ? 1 : end - 1], yaw = Math.atan2(ox - x, oz - z), y = gy(x, z);
      const arch = new THREE.Mesh(new THREE.TorusGeometry(tn.half + 0.25, 0.22, 6, 14, Math.PI), m("stone"));
      arch.position.set(x, y + tn.h - tn.half - 0.15, z); arch.rotation.y = yaw; arch.castShadow = sh; g.add(arch);
    }
    const s = sign("OLD TUNNEL", "#5a4a3a", "#f3e6c8", 2.2, 0.45); const [x0, z0] = tn.pts[0], [x1, z1] = tn.pts[1];
    s.position.set(x0, gy(x0, z0) + tn.h + 0.5, z0); s.rotation.y = Math.atan2(x0 - x1, z0 - z1); g.add(s);
    addGroup(g, true);
  }

  // ---------- manholes ----------
  MANHOLES.forEach((h, i) => {
    const y = gy(h.x, h.z);
    cyl(0.5, 0.5, 0.04, i === 0 ? "metal" : "dark", h.x, y + 0.005, h.z, statics, 16);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.03, 4, 16), m("metal")); ring.rotation.x = Math.PI / 2; ring.position.set(h.x, y + 0.05, h.z); statics.add(ring);
    if (i === 0) for (let k = -2; k <= 2; k++) box(0.06, 0.02, 0.8, "dark", h.x + k * 0.15, y + 0.045, h.z, statics); // the storm drain grate
  });

  // ---------- Ferris wheel ----------
  const fy = gy(FERRIS.x, FERRIS.z), hubY = fy + FERRIS.hub + 1.0; // the cars hang 1 m below the rim
  const ferris = new THREE.Group(); scene.add(ferris);
  {
    const frame = new THREE.Group();
    for (const sz of [-1, 1]) for (const sx of [-1, 1]) strut(new THREE.Vector3(FERRIS.x + sx * 3.4, fy, FERRIS.z + sz * 1.6), new THREE.Vector3(FERRIS.x, hubY, FERRIS.z + sz * 0.55), 0.13, "metal", frame, 7);
    const axle = mesh(new THREE.CylinderGeometry(0.22, 0.22, 1.3, 10), "dark", FERRIS.x, hubY, FERRIS.z, frame); axle.rotation.x = Math.PI / 2;
    box(2.4, 0.3, 2.2, "wood", FERRIS.x, fy, FERRIS.z, frame); // boarding deck
    box(0.3, 0.3, 1.0, "wood", FERRIS.x, fy - 0.15, FERRIS.z + 1.5, frame);
    // The mast on the north side, where the lost balloons got tangled.
    strut(new THREE.Vector3(FERRIS.x, hubY, FERRIS.z - 0.6), new THREE.Vector3(FERRIS.x, fy + PURSE.y + 1.0, PURSE.z), 0.07, "metal", frame);
    const s = sign("FERRIS WHEEL", "#e5303a", "#fff4d0", 3.2, 0.7); s.position.set(FERRIS.x, fy + 2.6, FERRIS.z + 1.75); frame.add(s);
    addGroup(frame);
  }
  const wheel = new THREE.Group(); wheel.position.set(FERRIS.x, hubY, FERRIS.z); ferris.add(wheel);
  for (const s of [-1, 1]) {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(FERRIS.radius, 0.07, 5, 48), m("red")); rim.position.z = s * 0.32; rim.castShadow = sh; wheel.add(rim);
    const inner = new THREE.Mesh(new THREE.TorusGeometry(FERRIS.radius * 0.55, 0.05, 4, 32), m("yellow")); inner.position.z = s * 0.32; wheel.add(inner);
    for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2, sp = mesh(new THREE.BoxGeometry(0.06, FERRIS.radius, 0.06), "metal", Math.sin(a) * FERRIS.radius / 2, -Math.cos(a) * FERRIS.radius / 2, s * 0.32, wheel); sp.rotation.z = a; }
  }
  for (let k = 0; k < 24; k++) { const a = (k / 24) * Math.PI * 2; mesh(new THREE.SphereGeometry(0.08, 5, 4), bulbMat, Math.sin(a) * (FERRIS.radius + 0.1), -Math.cos(a) * (FERRIS.radius + 0.1), 0.4, wheel); }
  mergeStatic(wheel); outline(wheel);
  const carCols: ColorName[] = ["blue", "pink", "yellow", "green"];
  const cars = Array.from({ length: FERRIS.cars }, (_, k) => {
    const c = new THREE.Group();
    cyl(0.55, 0.45, 0.5, carCols[k % 4], 0, -0.02, 0, c, 12); // the tub you stand in
    cyl(0.6, 0.6, 0.06, "cream", 0, 0.44, 0, c, 12);
    strut(new THREE.Vector3(0, 0.5, 0), new THREE.Vector3(0, 1.0, 0), 0.04, "metal", c);
    mesh(new THREE.ConeGeometry(0.7, 0.3, 12), carCols[(k + 2) % 4], 0, 1.12, 0, c);
    mergeStatic(c); outline(c); ferris.add(c); return c;
  });
  const purse = new THREE.Group();
  { cyl(0.16, 0.13, 0.22, 0xb03060, 0, -0.1, 0, purse, 8); const cols = [0xff5a6e, 0x5ab0ff, 0xffd84a, 0x7ee06a]; cols.forEach((c, i) => { mesh(new THREE.SphereGeometry(0.22, 8, 6), c, Math.sin(i * 1.7) * 0.3, 0.9 + (i % 2) * 0.25, Math.cos(i * 1.7) * 0.3, purse).scale.y = 1.2; strut(new THREE.Vector3(0, 0.1, 0), new THREE.Vector3(Math.sin(i * 1.7) * 0.3, 0.7 + (i % 2) * 0.25, Math.cos(i * 1.7) * 0.3), 0.008, "cream", purse, 3); }); }
  purse.position.set(PURSE.x, fy + PURSE.y, PURSE.z); outline(purse); scene.add(purse);

  // ---------- Drop tower ----------
  const dy0 = gy(DROP.x, DROP.z);
  {
    const g = new THREE.Group();
    for (let k = 0; k < 8; k++) cyl(0.55, 0.55, (DROP.top + 2) / 8, k % 2 ? "cream" : "red", DROP.x, dy0 + (k * (DROP.top + 2)) / 8, DROP.z, g, 12);
    cyl(1.0, 0.8, 0.5, "dark", DROP.x, dy0 + DROP.top + 2, DROP.z, g, 12);
    box(2.8, 0.18, 0.25, "metal", DROP.x + 1.3, dy0 + DROP.top + 2.1, DROP.z, g); // the jackpot arm
    strut(new THREE.Vector3(JACKPOT.x, dy0 + DROP.top + 2.1, JACKPOT.z), new THREE.Vector3(JACKPOT.x, dy0 + JACKPOT.y + 0.6, JACKPOT.z), 0.02, "dark", g, 3);
    for (let k = 0; k < 10; k++) mesh(new THREE.SphereGeometry(0.09, 5, 4), bulbMat, DROP.x + Math.sin(k) * 0.57, dy0 + 1.5 + k * 1.4, DROP.z + Math.cos(k) * 0.57, g);
    const s = sign("THE PLUNGE", "#20204a", "#ffd84a", 2.4, 0.55); s.position.set(DROP.x, dy0 + 2.6, DROP.z + 0.58); g.add(s);
    cyl(2.2, 2.2, 0.06, "stone", DROP.x, dy0, DROP.z, g, 20);
    addGroup(g);
  }
  const ring = new THREE.Group(); scene.add(ring);
  { const r = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.33, 6, 20), m("yellow")); r.rotation.x = Math.PI / 2; r.position.y = -0.15; r.castShadow = sh; ring.add(r);
    for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2, seat = box(0.42, 0.55, 0.3, "blue", Math.sin(a) * 1.25, -0.1, Math.cos(a) * 1.25, ring); seat.rotation.y = a; }
    mergeStatic(ring); outline(ring); }
  const bag = new THREE.Group(); { cyl(0.28, 0.3, 0.5, 0xc9a36a, 0, 0, 0, bag, 10); cyl(0.07, 0.12, 0.14, 0xc9a36a, 0, 0.5, 0, bag, 8); const lbl = sign("$", "#c9a36a", "#2b6b2b", 0.3, 0.3); lbl.position.set(0, 0.25, 0.31); bag.add(lbl); outline(bag); scene.add(bag); }
  bag.position.set(JACKPOT.x, dy0 + JACKPOT.y - 0.3, JACKPOT.z);
  const xMark = new THREE.Mesh(new THREE.RingGeometry(0.35, 0.5, 20), new THREE.MeshBasicMaterial({ color: 0xffd84a, transparent: true, opacity: 0.85, depthWrite: false }));
  xMark.rotation.x = -Math.PI / 2; xMark.position.set(JACKPOT.x, gy(JACKPOT.x, JACKPOT.z) + 0.04, JACKPOT.z); scene.add(xMark);

  // ---------- Bumper cars ----------
  const by0 = gy(BUMPER.x, BUMPER.z);
  {
    const g = new THREE.Group();
    box(BUMPER.w, 0.05, BUMPER.d, "metal", BUMPER.x, by0, BUMPER.z, g);
    for (const b of boxes.filter((q) => q.kind === "bumperrail")) { const [ax, az, ex, ez] = b.seg!; const r = box(Math.hypot(ex - ax, ez - az), 0.25, 0.2, "red", (ax + ex) / 2, by0 + 0.35, (az + ez) / 2, g); r.rotation.y = -Math.atan2(ez - az, ex - ax); box(0.12, 0.35, 0.12, "dark", ax, by0, az, g); }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const px = BUMPER.x + sx * BUMPER.w / 2, pz = BUMPER.z + sz * BUMPER.d / 2; cyl(0.1, 0.1, 3.2, "metal", px, by0, pz, g, 6); }
    for (let k = 0; k <= 12; k++) { const x = BUMPER.x - BUMPER.w / 2 + (k * BUMPER.w) / 12; for (const sz of [-1, 1]) mesh(new THREE.SphereGeometry(0.08, 5, 4), bulbMat, x, by0 + 3.15, BUMPER.z + sz * BUMPER.d / 2, g); }
    for (const sz of [-1, 1]) box(BUMPER.w, 0.08, 0.08, "metal", BUMPER.x, by0 + 3.1, BUMPER.z + sz * BUMPER.d / 2, g);
    const s = sign("BUMPER CARS", "#2b8fd9", "#fff4d0", 3, 0.6); s.position.set(BUMPER.x, by0 + 3.6, BUMPER.z + BUMPER.d / 2); g.add(s);
    addGroup(g);
  }
  const bumperCols: ColorName[] = ["red", "blue", "yellow", "green"];
  const bumpers = bumperCols.map((c) => {
    const g = new THREE.Group();
    const body = box(0.95, 0.38, 1.25, c, 0, 0.12, 0, g); body.scale.set(1, 1, 1);
    const bump = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.1, 5, 16), m("dark")); bump.rotation.x = Math.PI / 2; bump.position.y = 0.2; bump.scale.set(0.85, 1.12, 1); g.add(bump);
    box(0.6, 0.35, 0.35, "cream", 0, 0.45, -0.25, g);
    strut(new THREE.Vector3(0, 0.5, -0.45), new THREE.Vector3(0, 2.9, -0.45), 0.03, "metal", g, 4);
    // A guest at the wheel, mid-bump.
    cyl(0.17, 0.2, 0.45, ["pink", "blue", "green", "yellow"][bumperCols.indexOf(c)] as ColorName, 0, 0.5, 0.05, g, 8);
    mesh(new THREE.SphereGeometry(0.14, 8, 6), 0xf0c8a0, 0, 1.1, 0.05, g);
    mergeStatic(g); outline(g); scene.add(g); return g;
  });

  // ---------- Carnival games ----------
  {
    const g = new THREE.Group(), y = gy(DUCKS.x, DUCKS.z);
    cyl(DUCKS.r, DUCKS.r + 0.05, 0.7, "blue", DUCKS.x, y, DUCKS.z, g, 20);
    cyl(DUCKS.r - 0.1, DUCKS.r - 0.1, 0.06, "water", DUCKS.x, y + 0.58, DUCKS.z, g, 20);
    cyl(0.25, 0.25, 0.1, "cream", DUCKS.x, y + 0.62, DUCKS.z, g, 10);
    cyl(0.06, 0.06, 2.6, "dark", DUCKS.x, y, DUCKS.z, g, 5);
    const s = sign("DUCK POND", "#ffd84a", "#c0303a", 1.8, 0.5); s.position.set(DUCKS.x, y + 2.8, DUCKS.z); g.add(s);
    const s2 = sign("DUCK POND", "#ffd84a", "#c0303a", 1.8, 0.5); s2.position.set(DUCKS.x, y + 2.8, DUCKS.z - 0.03); s2.rotation.y = Math.PI; g.add(s2);
    addGroup(g);
  }
  const ducks = Array.from({ length: 7 }, (_, i) => {
    const d = new THREE.Group(), gold = i === 0, c = gold ? m("gold") : m(0xffd84a);
    mesh(new THREE.SphereGeometry(0.13, 8, 6), c, 0, 0.06, 0, d).scale.set(1, 0.8, 1.3);
    mesh(new THREE.SphereGeometry(0.08, 8, 6), c, 0, 0.18, 0.1, d);
    mesh(new THREE.ConeGeometry(0.035, 0.08, 6), "red", 0, 0.17, 0.2, d).rotation.x = Math.PI / 2;
    if (gold) mesh(new THREE.ConeGeometry(0.06, 0.1, 5), "red", 0, 0.29, 0.1, d);
    if (gold) d.scale.setScalar(1.3);
    mergeStatic(d); outline(d); scene.add(d); return d;
  });
  {
    const g = new THREE.Group(), y = gy(TOSS.x, TOSS.z);
    box(3, 1.0, 0.6, "red", TOSS.x, y, TOSS.z, g); box(3.1, 0.08, 0.7, "cream", TOSS.x, y + 1.0, TOSS.z, g);
    box(2.6, 0.9, 0.8, "wood", TOSS.x, y, TOSS.z + 3, g);
    for (const b of BOTTLES) { cyl(0.09, 0.09, 0.22, 0x2e8b57, b.x, y + 0.9, b.z, g, 8); cyl(0.03, 0.06, 0.16, 0x2e8b57, b.x, y + 1.12, b.z, g, 8); }
    box(3, 2.6, 0.15, "cream", TOSS.x, y, TOSS.z + 3.7, g);
    for (let k = 0; k < 5; k++) mesh(new THREE.SphereGeometry(0.2, 8, 6), (["pink", "blue", "yellow", "green", "red"] as ColorName[])[k], TOSS.x - 1.1 + k * 0.55, y + 1.9, TOSS.z + 3.55, g);
    cyl(0.04, 0.04, 0.9, "dark", RING_PEG.x, y, RING_PEG.z, g, 5);
    for (let k = 0; k < 4; k++) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.025, 6, 14), m(0xff4fa0)); r.rotation.x = Math.PI / 2; r.position.set(RING_PEG.x, y + 0.5 + k * 0.06, RING_PEG.z); g.add(r); }
    const s = sign("RING TOSS", "#ff4fa0", "#fff4d0", 2, 0.5); s.position.set(TOSS.x, y + 2.95, TOSS.z + 3.6); s.rotation.y = Math.PI; g.add(s);
    addGroup(g);
  }
  const sy0 = gy(STRIKER.x, STRIKER.z);
  {
    const g = new THREE.Group();
    cyl(0.42, 0.45, 0.15, "red", STRIKER.x, sy0, STRIKER.z, g, 14); cyl(0.25, 0.25, 0.03, "cream", STRIKER.x, sy0 + 0.15, STRIKER.z, g, 12);
    cyl(0.12, 0.15, 4.4, "cream", STRIKER.x, sy0, STRIKER.z - 0.85, g, 8);
    for (let k = 1; k < 8; k++) cyl(0.155, 0.155, 0.05, k > 5 ? "red" : "yellow", STRIKER.x, sy0 + k * 0.55, STRIKER.z - 0.85, g, 8);
    mesh(new THREE.SphereGeometry(0.28, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), "gold", STRIKER.x, sy0 + 4.4, STRIKER.z - 0.85, g);
    box(0.9, 2.1, 0.9, "wood", STRIKER.x + 1.35, sy0, STRIKER.z - 0.2, g);
    for (const s of [-1, 1]) { strut(new THREE.Vector3(STRIKER.x + 1.35 + s * 0.3, sy0, STRIKER.z + 0.3), new THREE.Vector3(STRIKER.x + 1.35 + s * 0.3, sy0 + 1.4, STRIKER.z + 0.3), 0.03, "wood", g); box(0.3, 0.18, 0.18, "red", STRIKER.x + 1.35 + s * 0.3, sy0 + 1.35, STRIKER.z + 0.3, g); }
    const s = sign("HIGH STRIKER", "#e5303a", "#fff4d0", 1.8, 0.45); s.position.set(STRIKER.x, sy0 + 2.6, STRIKER.z - 0.68); g.add(s);
    addGroup(g);
  }
  const puck = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.14, 0.26), m("dark")); puck.castShadow = sh; scene.add(puck);
  const my0 = gy(MOLES.x, MOLES.z);
  {
    const g = new THREE.Group();
    box(2.4, 0.8, 1.4, "green", MOLES.x, my0, MOLES.z, g);
    for (const h of MOLE_HOLES) cyl(0.2, 0.2, 0.02, "dark", h.x, my0 + 0.8, h.z, g, 12);
    box(2.4, 0.7, 0.1, "yellow", MOLES.x, my0 + 0.8, MOLES.z - 0.75, g);
    const s = sign("WHACK-A-MOLE", "#7a3fa0", "#ffd84a", 2, 0.45); s.position.set(MOLES.x, my0 + 1.3, MOLES.z - 0.69); g.add(s);
    addGroup(g);
  }
  const moles = MOLE_HOLES.map(() => { const g = new THREE.Group(); mesh(new THREE.SphereGeometry(0.17, 8, 6), 0x8b5a2b, 0, 0, 0, g).scale.y = 1.2; mesh(new THREE.SphereGeometry(0.05, 6, 4), "pink", 0, 0.03, 0.16, g); mergeStatic(g); outline(g); g.visible = false; scene.add(g); return g; });

  // ---------- the backlot ----------
  const xs = BACKLOT.poly.map((p) => p[0]), zs = BACKLOT.poly.map((p) => p[1]);
  const ly = gy((Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...zs) + Math.max(...zs)) / 2);
  {
    const floor = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(BACKLOT.poly.map(([x, z]) => new THREE.Vector2(x, -z)))), m("stone"));
    floor.rotation.x = -Math.PI / 2; floor.position.y = ly + 0.02; floor.receiveShadow = true; floor.userData.noOutline = true; scene.add(floor);
    const walls = new THREE.Group();
    for (const b of boxes.filter((q) => q.kind === "backwall")) { const [ax, az, ex, ez] = b.seg!; const wl = box(Math.hypot(ex - ax, ez - az) + 0.4, BACKLOT.wall_h, 0.5, 0xb5654a, (ax + ex) / 2, ly, (az + ez) / 2, walls); wl.rotation.y = -Math.atan2(ez - az, ex - ax); }
    const s = sign("STAFF ONLY", "#c0303a", "#ffffff", 1.6, 0.45), [dx, dz] = BACKLOT.door, on = Math.hypot(3.5, 2.5), ox = -3.5 / on, oz = 2.5 / on;
    s.position.set(dx + ox * 0.3, ly + 3.2, dz + oz * 0.3); s.rotation.y = Math.atan2(ox, oz); walls.add(s);
    addGroup(walls, true);
    const g = new THREE.Group();
    box(1.4, 0.8, 0.7, "wood", DESK.x, ly, DESK.z, g);
    box(0.5, 2.4, 1.6, "metal", BACKLOT.ride_panel[0], ly, BACKLOT.ride_panel[1], g);
    const shelf = new THREE.Group(), office = new THREE.Group(); // (each fades when it hides your raccoon, or you couldn't see yourself in the office)
    box(1.3, 3.8, 1.3, "wood", BACKLOT.loft[0], ly, BACKLOT.loft[1], shelf);
    for (let k = 1; k < 4; k++) box(1.35, 0.06, 1.35, "dark", BACKLOT.loft[0], ly + k * 0.95, BACKLOT.loft[1], shelf);
    addGroup(shelf, true);
    // Hoist post and arm over the bucket; the crank on its own post.
    cyl(0.1, 0.1, 5.4, "metal", BACKLOT.bucket[0] - 0.75, ly, BACKLOT.bucket[1] - 0.6, g, 6);
    box(1.0, 0.1, 0.1, "metal", BACKLOT.bucket[0] - 0.3, ly + 5.35, BACKLOT.bucket[1] - 0.6, g);
    cyl(0.06, 0.06, 0.9, "dark", CRANK.x, ly, CRANK.z, g, 5);
    box(0.8, 0.06, 0.8, "yellow", BUTTON.x, ly, BUTTON.z, g);
    // Pembrook's office: walls, a roof, a picture of himself, the cash box on a table.
    const o = BACKLOT.office;
    for (const b of boxes.filter((q) => q.kind === "office" && q.seg)) { const [ax, az, ex, ez] = b.seg!; const wl = box(Math.hypot(ex - ax, ez - az) + 0.2, 2.4, 0.2, "cream", (ax + ex) / 2, ly, (az + ez) / 2, office); wl.rotation.y = -Math.atan2(ez - az, ex - ax); }
    box(o.w + 0.4, 0.2, o.d + 0.4, "red", o.at[0], ly + 2.4, o.at[1], office);
    box(0.7, 0.6, 0.5, "wood", CASH.x, ly, CASH.z, office);
    const ps = sign("MR. P", "#6b3fa0", "#ffd84a", 0.8, 0.5); ps.position.set(o.at[0] + o.w / 2 - 0.12, ly + 1.6, o.at[1]); ps.rotation.y = -Math.PI / 2; office.add(ps);
    addGroup(office, true);
    for (const c of CAMERAS) { const br = box(0.12, 0.12, 0.6, "dark", c.x, ly + c.y - 0.06, c.z, g); br.rotation.y = c.facing; }
    addGroup(g);
  }
  const monitors = [-0.4, 0, 0.4].map((dx) => { const sc = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.26, 0.06), new THREE.MeshBasicMaterial({ color: 0x66c8ff })); sc.position.set(DESK.x + dx, ly + 1.0, DESK.z - 0.15); sc.rotation.y = Math.PI; scene.add(sc); return sc; });
  const levers = [LEVERS.brake, LEVERS.drop].map((p) => { const g = new THREE.Group(); strut(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0.55, 0), 0.03, "dark", g); mesh(new THREE.SphereGeometry(0.08, 8, 6), "red", 0, 0.58, 0, g); g.position.set(p.x + 0.1, ly + 1.1, p.z); outline(g); scene.add(g); return g; });
  const door = new THREE.Group();
  { const b = boxes.find((q) => q.kind === "staffdoor")!, [ax, az, ex, ez] = b.seg!; const panel = box(Math.hypot(ex - ax, ez - az), 3.0, 0.15, 0x6b4a2b, Math.hypot(ex - ax, ez - az) / 2, 0, 0, door);
    void panel; door.position.set(ax, ly, az); door.rotation.y = -Math.atan2(ez - az, ex - ax); mergeStatic(door); outline(door); scene.add(door); }
  const doorYaw = door.rotation.y;
  const cage = new THREE.Group();
  { const o = BACKLOT.office; for (let k = 0; k < 6; k++) cyl(0.025, 0.025, 2.3, "metal", 0, 0, -0.45 + k * 0.18, cage, 4); box(0.06, 0.06, 1.0, "metal", 0, 2.2, 0, cage); box(0.1, 0.3, 0.22, "yellow", 0.08, 0.75, 0.3, cage); /* the latch, on the inside */ cage.position.set(o.at[0] - o.w / 2, ly, o.at[1]); mergeStatic(cage); scene.add(cage); }
  const cashBox = new THREE.Group(); { box(0.4, 0.25, 0.3, 0x2e7d32, 0, 0, 0, cashBox); box(0.1, 0.06, 0.02, "gold", 0, 0.12, 0.16, cashBox); cashBox.position.set(CASH.x, ly + 0.6, CASH.z); outline(cashBox); scene.add(cashBox); }
  const jar = new THREE.Group(); { cyl(0.2, 0.2, 0.42, 0xbfe6ff, 0, 0, 0, jar, 12); cyl(0.17, 0.17, 0.25, "gold", 0, 0.02, 0, jar, 12); cyl(0.21, 0.21, 0.06, "red", 0, 0.42, 0, jar, 12); jar.position.set(JAR.x, ly + JAR.y, JAR.z); outline(jar); scene.add(jar); }
  const bucket = new THREE.Group(); { cyl(0.5, 0.42, 0.5, "wood", 0, -0.5, 0, bucket, 12); cyl(0.52, 0.52, 0.05, "dark", 0, -0.08, 0, bucket, 12); outline(bucket); scene.add(bucket); }
  const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1, 4), m("cream")); scene.add(rope);
  const crankWheel = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.04, 4, 10), m("red")); crankWheel.position.set(CRANK.x, ly + 0.95, CRANK.z); scene.add(crankWheel);
  const camLeds = CAMERAS.map((c) => { const l = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 4), new THREE.MeshBasicMaterial({ color: 0xff2020 })); l.position.set(c.x + Math.sin(c.facing) * 0.32, ly + c.y + 0.02, c.z + Math.cos(c.facing) * 0.32); scene.add(l); return l; });
  // Cameras' view on the ground (faint red), like the officers' cones.
  const camCones = CAMERAS.map((c) => {
    const n = 12, pos = [0, 0, 0], half = (35 * Math.PI) / 180;
    for (let i = 0; i <= n; i++) { const a = c.facing - half + (2 * half * i) / n; pos.push(Math.sin(a) * 8, 0, Math.cos(a) * 8); }
    const idx: number[] = []; for (let i = 1; i <= n; i++) idx.push(0, i, i + 1);
    const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx);
    const me = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xff3030, transparent: true, opacity: 0.13, depthWrite: false, side: THREE.DoubleSide }));
    me.position.set(c.x, ly + 0.06, c.z); me.renderOrder = 2; scene.add(me); return me;
  });
  // Seesaw: a fulcrum and a plank that kicks when someone's launched.
  const seesawPlank = new THREE.Group();
  const ssy = gy(SEESAW.at[0], SEESAW.at[1]);
  { mesh(new THREE.ConeGeometry(0.3, 0.3, 3), "red", SEESAW.at[0], ssy + 0.15, SEESAW.at[1], statics); box(SEESAW.len, 0.08, 0.5, "wood", 0, -0.04, 0, seesawPlank); for (const s of [-1, 1]) box(0.1, 0.25, 0.4, "dark", s * (SEESAW.len / 2 - 0.15), 0, 0, seesawPlank); seesawPlank.position.set(SEESAW.at[0], ssy + 0.3, SEESAW.at[1]); mergeStatic(seesawPlank); outline(seesawPlank); scene.add(seesawPlank); }

  // ---------- power, keys and rats ----------
  // The main breaker on the backlot wall, its handle up (on) or down (off).
  const by = gy(BREAKER.x, BREAKER.z), bnx = BREAKER.nx, bnz = BREAKER.nz, byaw = Math.atan2(bnx, bnz);
  const bxAt = (d: number) => [BREAKER.x - bnx * d, BREAKER.z - bnz * d] as const; // d metres back toward the wall
  { const [cx, cz] = bxAt(0.37); box(0.5, 0.7, 0.3, 0x6c7a89, cx, by + BREAKER.y - 0.55, cz, statics).rotation.y = byaw; }
  { const [cx, cz] = bxAt(0.21); const warn = sign("⚡ PARK LIGHTS", "#ffd84a", "#17142a", 0.46, 0.16); warn.position.set(cx, by + BREAKER.y + 0.27, cz); warn.rotation.y = byaw; scene.add(warn); }
  const handle = new THREE.Group(); { const [cx, cz] = bxAt(0.21); strut(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.28, 0, 0), 0.03, "red", handle); handle.position.set(cx, by + BREAKER.y - 0.25, cz); handle.rotation.y = byaw - Math.PI / 2; outline(handle); scene.add(handle); }
  // Each ride's own power box (grey cabinet, a sign, a lamp: green running, red off), and the wires' junction box up the alley pole.
  const rideLamps: [RideId, THREE.MeshBasicMaterial][] = [];
  for (const [k, p] of Object.entries(RIDE_BOXES) as [RideId, (typeof RIDE_BOXES)[RideId]][]) {
    const y0 = gy(p.x, p.z);
    box(0.6, 1.0, 0.35, 0x6c7a89, p.x, y0, p.z + 0.45, statics);
    const sg = sign(`⚡ ${p.name.toUpperCase()}`, "#ffd84a", "#17142a", 0.62, 0.17); sg.position.set(p.x, y0 + 0.82, p.z + 0.27); sg.rotation.y = Math.PI; scene.add(sg);
    const lm = new THREE.MeshBasicMaterial({ color: 0x3ad16a }); const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), lm); lamp.position.set(p.x + 0.2, y0 + 0.6, p.z + 0.26); scene.add(lamp); rideLamps.push([k, lm]);
  }
  { const jy = gy(JUNCTION.x, JUNCTION.z), cx = JUNCTION.x - JUNCTION.nx * 0.3, cz = JUNCTION.z - JUNCTION.nz * 0.3, jyaw = Math.atan2(JUNCTION.nx, JUNCTION.nz);
    box(0.45, 0.55, 0.25, 0x5a6a5a, cx, jy + JUNCTION.y - 0.45, cz, statics).rotation.y = jyaw;
    const sg = sign("PHONE CO. ⚠ ZAPPER", "#ffffff", "#17142a", 0.5, 0.14); sg.position.set(cx + JUNCTION.nx * 0.14, jy + JUNCTION.y + 0.2, cz + JUNCTION.nz * 0.14); sg.rotation.y = jyaw; scene.add(sg); }
  const junctionLamp = new THREE.MeshBasicMaterial({ color: 0xff3a2a }); { const l = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), junctionLamp); l.position.set(JUNCTION.x - JUNCTION.nx * 0.16, gy(JUNCTION.x, JUNCTION.z) + JUNCTION.y - 0.1, JUNCTION.z - JUNCTION.nz * 0.16); scene.add(l); }
  // The snack stand's stock crate (snacks on top while there are any) and a SOLD OUT board over the counter.
  { const cy = gy(STOCK.x, STOCK.z); box(0.8, 0.55, 0.6, 0x9a6a3a, STOCK.x - 0.55, cy, STOCK.z, statics); const lb = sign("SNACK STOCK", "#ffffff", "#17142a", 0.6, 0.15); lb.position.set(STOCK.x - 0.14, cy + 0.35, STOCK.z); lb.rotation.y = Math.PI / 2; scene.add(lb); }
  const stockSnacks: THREE.Mesh[] = [];
  { const cy = gy(STOCK.x, STOCK.z) + 0.6, cols = [0xd8902a, 0xf3e6c4, 0xffe066]; for (let i = 0; i < 6; i++) { const sn = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 0.16), new THREE.MeshBasicMaterial({ color: cols[i % 3] })); sn.position.set(STOCK.x - 0.75 + (i % 3) * 0.2, cy + Math.floor(i / 3) * 0.13, STOCK.z - 0.12 + Math.floor(i / 3) * 0.22); scene.add(sn); stockSnacks.push(sn); } }
  const soldOut = sign("SOLD OUT", "#ffffff", "#c8302a", 2.2, 0.55); soldOut.position.set(LAYOUT.snack.at[0], gy(LAYOUT.snack.at[0], LAYOUT.snack.counter_z) + 2.05, LAYOUT.snack.counter_z + 0.62); soldOut.visible = false; scene.add(soldOut);
  // Sparks crawling along the wires while the zapper is armed.
  const sparkMat = new THREE.MeshBasicMaterial({ color: 0xfff27a, transparent: true, depthWrite: false });
  const wirePts = LAYOUT.climb.wires;
  const sparks = Array.from({ length: 18 }, () => { const sp = new THREE.Mesh(new THREE.IcosahedronGeometry(0.07, 0), sparkMat); scene.add(sp); return sp; });
  // Padlocks on the manhole covers until the sewer is unlocked.
  const locks = MANHOLES.map((h) => { const g = new THREE.Group(); box(0.22, 0.18, 0.08, "gold", 0, 0, 0, g); const sh2 = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.018, 4, 10, Math.PI), m("metal")); sh2.position.y = 0.18; g.add(sh2); g.position.set(h.x, gy(h.x, h.z) + 0.05, h.z); outline(g); scene.add(g); return g; });
  // Rats: little grey bodies with pink tails.
  const ratMeshes = Array.from({ length: 16 }, () => {
    const g = new THREE.Group();
    mesh(new THREE.SphereGeometry(0.12, 8, 6), 0x6e6a70, 0, 0.1, 0, g).scale.set(0.8, 0.7, 1.3);
    mesh(new THREE.SphereGeometry(0.07, 8, 6), 0x6e6a70, 0, 0.13, 0.17, g);
    for (const sx of [-1, 1]) mesh(new THREE.SphereGeometry(0.035, 6, 4), "pink", sx * 0.05, 0.2, 0.15, g);
    strut(new THREE.Vector3(0, 0.08, -0.14), new THREE.Vector3(0, 0.05, -0.42), 0.012, "pink", g, 3);
    mergeStatic(g); outline(g); g.visible = false; scene.add(g); return g;
  });
  // The cordon: posts and red-white tape round the food court, and a CLOSED sign.
  const cordon = new THREE.Group();
  { const n = 22, tape = m(0xe5303a); let prev: THREE.Vector3 | null = null;
    for (let k = 0; k <= n; k++) { const a = (k / n) * Math.PI * 2, x = FOOD_COURT.x + Math.sin(a) * FOOD_COURT.r, z = FOOD_COURT.z + Math.cos(a) * FOOD_COURT.r, y = gy(x, z);
      if (k < n && k % 2 === 0) cyl(0.05, 0.06, 0.95, "yellow", x, y, z, cordon, 6);
      const p = new THREE.Vector3(x, y + 0.85, z); if (prev) strut(prev, p, 0.025, k % 2 ? tape : "cream", cordon, 4); prev = p; }
    const cs = sign("CLOSED: RATS!", "#e5303a", "#ffffff", 1.8, 0.45); const cx = FOOD_COURT.x, cz = FOOD_COURT.z + FOOD_COURT.r; cs.position.set(cx, gy(cx, cz) + 1.5, cz); cordon.add(cs);
    mergeStatic(cordon); cordon.visible = false; scene.add(cordon); }
  // Guests stuck up the Ferris wheel (always riding; you notice them in a blackout).
  const riders = [1, 4, 6].map((k, i) => { const g = new THREE.Group(); cyl(0.13, 0.15, 0.35, (["pink", "green", "blue"] as ColorName[])[i], 0, 0.1, 0, g, 8); mesh(new THREE.SphereGeometry(0.11, 8, 6), 0xf0c8a0, 0, 0.57, 0, g); mergeStatic(g); outline(g); scene.add(g); return { g, k }; });

  // ---------- the Night Owl: a suspended coaster over the plaza ----------
  // An indigo box-beam rail on tall posts, with a grated walkway on top; cars hang beneath it.
  const owlBeam = m(0x3b3f6b), owlPost = m(0x2b2d4a), owlGrate = m(0x9aa3b5), owlCarMat = m(0x5b3f8c), owlEye = m(0xffd84a);
  {
    // In chunks, each fading on its own when it comes between the camera and your raccoon.
    const CH = 7, chunks = Array.from({ length: Math.ceil(OWL.curve.length / CH) }, () => new THREE.Group());
    let owl = chunks[0];
    OWL.curve.forEach((a, i) => {
      owl = chunks[Math.floor(i / CH)];
      const b = OWL.curve[(i + 1) % OWL.curve.length];
      const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2, len = Math.hypot(b[0] - a[0], b[1] - a[1]) + 0.06, yaw = Math.atan2(b[0] - a[0], b[1] - a[1]), y = OWL.railY + gy(mx, mz);
      box(0.6, 0.42, len, owlBeam, mx, y - 0.48, mz, owl).rotation.y = yaw;
      box(0.9, 0.06, len, owlGrate, mx, y - 0.06, mz, owl).rotation.y = yaw;
    });
    OWL.supports.forEach((sp) => {
      const y0 = gy(sp.x, sp.z);
      const near = OWL.curve.reduce((bi, q, i) => (Math.hypot(q[0] - sp.rx, q[1] - sp.rz) < Math.hypot(OWL.curve[bi][0] - sp.rx, OWL.curve[bi][1] - sp.rz) ? i : bi), 0);
      owl = chunks[Math.floor(near / CH)];
      cyl(0.24, 0.3, OWL.railY, owlPost, sp.x, y0, sp.z, owl, 8);
      strut(new THREE.Vector3(sp.x, y0 + OWL.railY - 0.2, sp.z), new THREE.Vector3(sp.rx, gy(sp.rx, sp.rz) + OWL.railY - 0.2, sp.rz), 0.17, owlPost, owl, 6);
      strut(new THREE.Vector3(sp.x, y0 + OWL.railY - 1.6, sp.z), new THREE.Vector3(sp.rx, gy(sp.rx, sp.rz) + OWL.railY - 0.45, sp.rz), 0.08, owlPost, owl, 5);
    });
    // The station: a stair tower up to a platform at seat height, under a little roof with the ride's sign.
    const st = OWL.station, sy = gy(st.x, st.z), tower = new THREE.Group();
    tower.position.set(st.x, sy, st.z); tower.rotation.y = st.yaw;
    box(st.d, OWL.seatY, st.w, owlPost, 0, 0, 0, tower);
    for (let k = 0; k < 9; k++) box(st.d + 0.04, 0.08, 0.5, owlGrate, 0, 0.4 + k * 0.56, -st.w / 2 + 0.35 + (k % 2) * 0.4, tower); // the stairs, zigzagging up
    box(st.d + 0.1, 0.1, st.w + 0.1, owlGrate, 0, OWL.seatY - 0.1, 0, tower);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl(0.05, 0.05, 1.9, owlPost, sx * (st.d / 2 - 0.1), OWL.seatY, sz * (st.w / 2 - 0.1), tower, 6);
    box(st.d + 0.5, 0.12, st.w + 0.5, owlBeam, 0, OWL.seatY + 1.9, 0, tower);
    const nameSign = sign("NIGHT OWL", "#3b3f6b", "#ffd84a", 2.4, 0.5); nameSign.position.set(-st.d / 2 - 0.26, OWL.seatY + 2.3, 0); nameSign.rotation.y = -Math.PI / 2; tower.add(nameSign);
    const back = sign("NIGHT OWL", "#3b3f6b", "#ffd84a", 2.4, 0.5); back.position.set(st.d / 2 + 0.26, OWL.seatY + 2.3, 0); back.rotation.y = Math.PI / 2; tower.add(back);
    const station = new THREE.Group(); station.add(tower);
    for (const c of [...chunks, station]) { c.name = "owl"; addGroup(c, true); }
  }
  // The cars: an open gondola with owl eyes on the nose, hung from a bogie inside the beam; one rider each, with a snack.
  const owlCars = Array.from({ length: OWL.cars }, (_v, k) => {
    const g = new THREE.Group();
    const hang = OWL.railY - OWL.seatY;
    box(0.9, 0.18, 1.5, owlCarMat, 0, -0.18, 0, g); // floor (the raccoon stands on it)
    for (const sx of [-1, 1]) box(0.08, 0.38, 1.5, owlCarMat, sx * 0.45, 0, 0, g);
    box(0.9, 0.5, 0.08, owlCarMat, 0, 0, 0.72, g); box(0.9, 0.38, 0.08, owlCarMat, 0, 0, -0.72, g);
    for (const sx of [-1, 1]) mesh(new THREE.SphereGeometry(0.09, 8, 6), owlEye, sx * 0.18, 0.36, 0.77, g);
    strut(new THREE.Vector3(0, 0.5, 0), new THREE.Vector3(0, hang - 0.6, 0), 0.06, owlPost, g, 6);
    box(0.4, 0.3, 0.7, owlPost, 0, hang - 0.72, 0, g); // the bogie, up inside the beam
    const rider = new THREE.Group(); rider.position.set(0, 0, -0.35);
    cyl(0.14, 0.16, 0.42, (["pink", "green", "blue"] as ColorName[])[k % 3], 0, 0.02, 0, rider, 8);
    mesh(new THREE.SphereGeometry(0.12, 8, 6), 0xf0c8a0, 0, 0.58, 0, rider);
    g.add(rider);
    mergeStatic(g); outline(g);
    const snack = makeThing(style, owlSnack(k)); snack.scale.setScalar(0.8); snack.position.set(0.22, 0.42, -0.2); g.add(snack);
    scene.add(g);
    return { g, snack };
  });

  const zooView = createZooView(scene, style, outline, { m, mesh, box, cyl, strut, sign, gy, statics, addGroup });
  const festView = createFestivalView(scene, style, { m, mesh, box, cyl, strut, sign, gy, statics, addGroup });

  mergeStatic(statics);
  outline(statics);
  statics.name = "park2:statics";
  scene.add(statics);
  mergeFlatten(attrStatic);
  outline(attrStatic);
  scene.add(attrStatic);

  // ---------- per frame ----------
  function update(s: GameState, t: number) {
    zooView.update(s, t);
    festView.update(s, t);
    owlCars.forEach((c, k) => {
      const st = s.w.movers?.[OWL_MOVER];
      if (!st) return;
      const p = carPlace(OWL_MOVER, st, k);
      c.g.position.set(p.x, p.y + gy(p.x, p.z), p.z);
      c.g.rotation.y = p.heading;
      c.snack.visible = !!s.w.owl?.snacks[k];
    });
    const a = s.w.att, tps = s.t.ticksPerSecond, tick = s.tick;
    // Power, keys, rats.
    handle.rotation.z += ((a.lights ? 0.9 : -0.9) - handle.rotation.z) * 0.3;
    bulbMat.color.set(a.lights ? style.palette.bulb : 0x55504a);
    { const left = a.stock < 0 ? s.t.snack_stock : a.stock; stockSnacks.forEach((m, i) => { m.visible = i < Math.ceil((left / s.t.snack_stock) * stockSnacks.length); }); soldOut.visible = a.stock === 0; }
    for (const [k, m] of rideLamps) m.color.set(a.ridePower[k] ? 0x3ad16a : (Math.sin(t * 6) > 0 ? 0xff3a2a : 0x4a1010));
    junctionLamp.color.set(a.wiresLive ? (Math.sin(t * 3) > 0 ? 0xff3a2a : 0x701810) : 0x3ad16a);
    sparks.forEach((sp, i) => {
      sp.visible = a.wiresLive;
      if (!a.wiresLive) return;
      const [[ax, az], [bx, bz]] = wirePts[(i * 7 + Math.floor(t * 1.3 + i)) % wirePts.length], k = (t * 0.9 + i * 0.37) % 1;
      const x = ax + (bx - ax) * k, z = az + (bz - az) * k;
      sp.position.set(x, gy(x, z) + WIRE_Y + 0.02, z); sp.scale.setScalar(0.6 + Math.abs(Math.sin(t * 23 + i)) * 0.9);
    });
    locks.forEach((l) => { l.visible = !a.sewerOpen; });
    ratMeshes.forEach((rm, i) => {
      const rt = a.rats[i]; rm.visible = !!rt;
      if (!rt) return;
      const dx = rt.tx - rt.x, dz = rt.tz - rt.z;
      rm.position.set(rt.x, gy(rt.x, rt.z) + Math.abs(Math.sin(t * 18 + i)) * 0.03, rt.z); if (Math.abs(dx) + Math.abs(dz) > 0.05) rm.rotation.y = Math.atan2(dx, dz);
    });
    cordon.visible = a.closed > 0;
    riders.forEach(({ g, k }) => { const p = carPos(s.w, k); g.position.set(p.x, fy + p.y + Math.max(0, Math.sin(t * (a.ridePower.ferris ? 2 : 14) + k)) * (a.ridePower.ferris ? 0.02 : 0.08), p.z); });
    wheel.rotation.z = a.ferris;
    cars.forEach((c, k) => { const p = carPos(s.w, k); c.position.set(p.x, fy + p.y, p.z); });
    purse.visible = !a.purse;
    purse.rotation.y = Math.sin(t * 0.8) * 0.3;
    ring.position.set(DROP.x, dy0 + a.dropY, DROP.z);
    bag.visible = a.jackpotBack < 0;
    bag.rotation.y = Math.sin(t * 1.3) * 0.2;
    if (a.dropLever > 0) bag.position.x = JACKPOT.x + Math.sin(t * 40) * 0.04;
    xMark.visible = bag.visible || s.w.items.some((it) => it.kind === "moneybag");
    (xMark.material as THREE.MeshBasicMaterial).opacity = 0.55 + Math.sin(t * 5) * 0.3;
    bumpers.forEach((g, i) => { const c = a.bumper[i]; g.position.set(c.x, by0 + 0.05, c.z); g.rotation.y = Math.atan2(c.vx, c.vz); });
    duckSpots(tick, s.t).forEach((d, i) => { ducks[i].visible = !a.away.includes(i); ducks[i].position.set(d.x, gy(DUCKS.x, DUCKS.z) + 0.62 + Math.sin(t * 3 + i) * 0.02, d.z); ducks[i].rotation.y = Math.atan2(d.x - DUCKS.x, d.z - DUCKS.z) + Math.PI / 2; });
    if (s.w.messes.list.some((q) => q.kind === "overflow") && a.away.length) { // the one that's plugging the fountain bobs about in it
      const d = ducks[a.away[0]], x = FOUNTAIN.x + 1.6, z = FOUNTAIN.z + 1.7; d.visible = true; d.position.set(x, gy(x, z) + 0.66 + Math.sin(t * 5) * 0.05, z); d.rotation.y = Math.sin(t * 1.7) * 0.8 + 0.8;
    }
    const since = (tick - a.bell) / tps, k = since < 0.35 ? since / 0.35 : since < 1.2 ? 1 : Math.max(0, 1 - (since - 1.2) / 0.6);
    puck.position.set(STRIKER.x, sy0 + 0.3 + k * 3.95, STRIKER.z - 0.68);
    moles.forEach((mo, i) => { mo.visible = a.moles.hole === i; mo.position.set(MOLE_HOLES[i].x, my0 + 0.86 + Math.min(0.1, Math.max(0, (a.moles.until - tick) / tps) * 0.1), MOLE_HOLES[i].z); });
    for (const sc of monitors) (sc.material as THREE.MeshBasicMaterial).color.set(a.cams > 0 || !a.lights ? 0x10141c : 0x66c8ff);
    camLeds.forEach((l) => { l.visible = a.lights && a.cams === 0 && Math.sin(t * 4) > -0.6; });
    camCones.forEach((c) => { c.visible = a.lights && a.cams === 0; });
    levers[0].rotation.x = a.brake > 0 ? -0.9 : 0.4; levers[1].rotation.x = a.dropLever > 0 ? -0.9 : 0.4;
    door.rotation.y += ((a.door > 0 ? doorYaw - 1.5 : doorYaw) - door.rotation.y) * 0.25;
    cage.position.y += ((a.cage > 0 ? ly + 2.2 : ly) - cage.position.y) * 0.4;
    cashBox.visible = !a.cash; jar.visible = !a.jar;
    bucket.position.set(BACKLOT.bucket[0], ly + a.bucket + 0.2, BACKLOT.bucket[1]);
    const topY = ly + 5.35; rope.position.set(BACKLOT.bucket[0], (topY + bucket.position.y) / 2, BACKLOT.bucket[1]); rope.scale.y = Math.max(0.1, topY - bucket.position.y);
    if (a.crank > 0) crankWheel.rotation.z = t * 6;
    const ls = (tick - a.seesaw) / tps;
    seesawPlank.rotation.z = ls < 0.6 ? 0.28 * (1 - ls / 0.6) : 0.0;
  }
  return { update, fadeables };
}
