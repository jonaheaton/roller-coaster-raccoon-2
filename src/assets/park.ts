// Dressed (less blocky) park models. Render only: collision still uses the boxes in
// src/sim/level.ts, so each model is built to fit inside its box, with its top
// surface at the box's top so raccoons stand where they appear to stand.
import * as THREE from "three";
import { makeNaturalBush, makeNaturalTree } from "./foliage";
import type { Box } from "../sim/level";
import { groundAt } from "../render/terrain";

/** Sim-driven values the renderer hands to animated props (so the drawing matches the rules). */
export type SimClock = { carousel: number; ride?: number }; // ride: seconds since the finale's coaster ride began
import type { ColorName, Style } from "../render/styles";

type M = (c: ColorName, o?: Parameters<Style["material"]>[1]) => THREE.Material;

export type Dressing = { group: THREE.Group; animate?: (t: number, sim?: SimClock) => void; lights?: THREE.Vector3[] };

function kit(style: Style) {
  const m: M = (c, o) => style.material(c, o);
  const mesh = (geo: THREE.BufferGeometry, c: ColorName | THREE.Material, x = 0, y = 0, z = 0, parent?: THREE.Object3D) => {
    const me = new THREE.Mesh(geo, typeof c === "string" ? m(c) : c);
    me.position.set(x, y, z);
    me.castShadow = me.receiveShadow = style.shadows;
    parent?.add(me);
    return me;
  };
  const box = (w: number, h: number, d: number, c: ColorName | THREE.Material, x = 0, y = 0, z = 0, p?: THREE.Object3D) =>
    mesh(new THREE.BoxGeometry(w, h, d), c, x, y + h / 2, z, p);
  const cyl = (rt: number, rb: number, h: number, c: ColorName | THREE.Material, x = 0, y = 0, z = 0, p?: THREE.Object3D, seg = 16) =>
    mesh(new THREE.CylinderGeometry(rt, rb, h, seg), c, x, y + h / 2, z, p);
  return { m, mesh, box, cyl };
}

/** A sign with painted lettering, drawn on a canvas. */
function signTexture(text: string, bg: string, fg: string, w = 256, h = 64): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const g = c.getContext("2d")!;
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  g.strokeStyle = fg; g.lineWidth = 6; g.strokeRect(6, 6, w - 12, h - 12);
  g.fillStyle = fg;
  g.font = `900 ${Math.floor(h * 0.55)}px "Trebuchet MS", system-ui, sans-serif`;
  g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText(text, w / 2, h / 2 + 2);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Vertical candy stripes for awnings and roofs. */
function stripeTexture(a: number, b: number, n = 8): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128; c.height = 8;
  const g = c.getContext("2d")!;
  for (let i = 0; i < n; i++) {
    g.fillStyle = `#${(i % 2 ? b : a).toString(16).padStart(6, "0")}`;
    g.fillRect((i * 128) / n, 0, 128 / n + 1, 8);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.NearestFilter;
  return t;
}

const hex = (n: number) => `#${n.toString(16).padStart(6, "0")}`;

export function dressBox(bx: Box, style: Style): Dressing {
  const { m, mesh, box, cyl } = kit(style);
  const P = style.palette;
  const g = new THREE.Group();
  g.position.set(bx.x, bx.y0 + groundAt(bx.x, bx.z), bx.z); // lifted onto its (flattened) patch of hill
  const h = bx.y1 - bx.y0;
  const lights: THREE.Vector3[] = [];
  let animate: ((t: number, sim?: SimClock) => void) | undefined;

  switch (bx.kind) {
    case "fence": {
      // A hedge with iron railings in front. (Collision is still a tall invisible wall.)
      const long = bx.w > bx.d, len = Math.max(bx.w, bx.d);
      const hedge = box(long ? len : 1.2, 1.4, long ? 1.2 : len, "foliage", 0, 0, 0, g);
      hedge.scale.set(1, 1, 1);
      const rail = m("dark");
      for (let i = -len / 2; i <= len / 2; i += 0.6) {
        const [x, z] = long ? [i, 0] : [0, i];
        mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.8, 5), rail, x, 0.9, z, g);
      }
      box(long ? len : 0.08, 0.08, long ? 0.08 : len, rail, 0, 1.7, 0, g);
      break;
    }
    case "turnstile": {
      // A guest gate: an iron frame with a full-height turnstile (bars all the way up, so raccoons can't squeeze
      // through) and a sign of open hours. Guests use it; raccoons find it locked. Collision is the full fence height.
      const long = bx.w > bx.d, len = Math.max(bx.w, bx.d), iron = m("dark");
      box(long ? len : 0.1, 0.1, long ? 0.1 : len, iron, 0, 2.4, 0, g);
      box(long ? len : 0.1, 0.06, long ? 0.1 : len, iron, 0, 0.05, 0, g);
      for (let i = -len / 2 + 0.12; i <= len / 2 - 0.1; i += 0.16) { const [x, z] = long ? [i, 0] : [0, i]; mesh(new THREE.CylinderGeometry(0.025, 0.025, 2.35, 5), iron, x, 1.2, z, g); }
      const hub = mesh(new THREE.CylinderGeometry(0.09, 0.09, 1.1, 8), m("metal"), 0, 0.55, 0, g); hub.rotation.set(0, 0, 0);
      for (let k = 0; k < 3; k++) { const arm = mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.75, 6), m("metal"), 0, 0.75, 0, g); arm.rotation.z = Math.PI / 2; arm.rotation.y = (k * Math.PI * 2) / 3; arm.position.set(Math.cos((k * Math.PI * 2) / 3) * 0.36 * (long ? 1 : 0), 0.75, -Math.sin((k * Math.PI * 2) / 3) * 0.36); }
      break;
    }
    case "dumpster": {
      const body = box(bx.w, h - 0.12, bx.d, "green", 0, 0.1, 0, g);
      body.scale.set(1, 1, 1);
      // Slanted lid in two halves, one propped open a little.
      const lidA = box(bx.w / 2 - 0.02, 0.06, bx.d + 0.08, "dark", -bx.w / 4, h - 0.04, 0, g);
      const lidB = box(bx.w / 2 - 0.02, 0.06, bx.d + 0.08, "dark", bx.w / 4, h - 0.04, 0, g);
      lidA.rotation.x = 0.04; lidB.rotation.z = -0.12; lidB.position.y += 0.08;
      box(bx.w + 0.06, 0.1, 0.12, "dark", 0, 0.5, bx.d / 2, g); // bumper rail
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const wheel = mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.08, 10), "dark", sx * (bx.w / 2 - 0.2), 0.1, sz * (bx.d / 2 - 0.2), g);
        wheel.rotation.x = Math.PI / 2;
      }
      break;
    }
    case "crate": {
      box(bx.w * 0.96, h, bx.d * 0.96, "wood", 0, 0, 0, g);
      const darker = m("dark", {});
      for (let y = 0.48; y < h; y += 1) {
        for (const s of [-1, 1]) {
          box(bx.w, 0.1, 0.04, darker, 0, y, s * bx.d * 0.49, g).material = m("wood", { smooth: true });
          const brace = box(0.08, 0.95, 0.04, m("wood"), 0, y - 0.47, s * bx.d * 0.5, g);
          brace.rotation.z = 0.78;
        }
      }
      break;
    }
    case "stand": {
      box(bx.w, h - 0.15, bx.d, "cream", 0, 0, 0, g);
      box(bx.w + 0.2, 0.15, bx.d + 0.2, "red", 0, h - 0.15, 0, g); // roof cap = walkable top
      // Sign standing on the roof's back edge, so it shows above the awning.
      const sign = mesh(new THREE.PlaneGeometry(bx.w * 0.85, 0.7), new THREE.MeshBasicMaterial({ map: signTexture("SNACKS", hex(P.yellow), hex(P.red)), side: THREE.DoubleSide }), 0, h + 0.4, -bx.d / 2 + 0.08, g);
      sign.userData.noOutline = true;
      box(0.1, 0.5, 0.1, "dark", -bx.w * 0.3, h, -bx.d / 2 + 0.03, g);
      box(0.1, 0.5, 0.1, "dark", bx.w * 0.3, h, -bx.d / 2 + 0.03, g);
      box(0.9, 1.6, 0.04, "red", bx.w / 2 - 0.8, 0, bx.d / 2 + 0.01, g); // door
      lights.push(new THREE.Vector3(bx.x, 1.7, bx.z + 3.4));
      break;
    }
    case "counter": {
      box(bx.w, h - 0.1, bx.d, "red", 0, 0, 0, g);
      box(bx.w + 0.1, 0.1, bx.d + 0.1, "cream", 0, h - 0.1, 0, g);
      for (let i = 0; i < 5; i++) box(0.35, 0.05, bx.d * 0.98, "yellow", -bx.w / 2 + 0.5 + i * (bx.w - 1) / 4, 0.45, 0, g);
      // A few snacks on the counter.
      for (let i = 0; i < 3; i++) cyl(0.09, 0.07, 0.22, i % 2 ? "yellow" : "pink", -1.2 + i * 1.2, h, 0, g, 8);
      break;
    }
    case "awning": {
      const tex = stripeTexture(P.red, P.cream, 10);
      const top = mesh(new THREE.BoxGeometry(bx.w, h, bx.d), m("cream", { map: tex }), 0, h / 2, 0, g);
      top.rotation.x = 0.06;
      // Pennant valance hanging off the front edge.
      const tri = new THREE.CircleGeometry(bx.w / 20, 3);
      for (let i = 0; i < 10; i++) {
        const f = mesh(tri, m(i % 2 ? "cream" : "red"), -bx.w / 2 + bx.w / 20 + (i * bx.w) / 10, -0.02, bx.d / 2 + 0.02, g);
        f.rotation.z = -Math.PI / 2; // point down
        (f.material as THREE.Material).side = THREE.DoubleSide;
        f.castShadow = false;
        f.userData.noOutline = true;
      }
      // Bulb string under the awning edge.
      for (let i = 0; i < 9; i++) mesh(new THREE.SphereGeometry(0.06, 6, 4), m("bulb", { emissive: true }), -bx.w / 2 + 0.3 + i * (bx.w - 0.6) / 8, -0.18, bx.d / 2 - 0.05, g);
      break;
    }
    case "fountain": {
      const r = bx.w / 2;
      cyl(r, r + 0.05, h - 0.15, "stone", 0, 0, 0, g, 28);
      // Raised rim as a turned ring, so the water inside shows.
      const rim = mesh(new THREE.LatheGeometry([new THREE.Vector2(r - 0.3, 0), new THREE.Vector2(r - 0.3, 0.17), new THREE.Vector2(r - 0.25, 0.2),
        new THREE.Vector2(r + 0.02, 0.2), new THREE.Vector2(r + 0.05, 0.15), new THREE.Vector2(r + 0.05, 0)], 32), "cream", 0, h - 0.17, 0, g);
      rim.receiveShadow = style.shadows;
      const water = mesh(new THREE.CylinderGeometry(r - 0.3, r - 0.3, 0.02, 28), m("water", { transparent: true, opacity: 0.9, smooth: true }), 0, h - 0.06, 0, g);
      water.userData.noOutline = true;
      water.castShadow = false;
      break;
    }
    case "pole": {
      if (bx.id === "pillar") {
        cyl(bx.w * 0.42, bx.w * 0.55, h, "stone", 0, 0, 0, g, 12);
      } else {
        // Carousel centre: a striped barber-pole column with a mirrored drum.
        const tex = stripeTexture(P.gold, P.cream, 6);
        tex.wrapS = THREE.RepeatWrapping; tex.repeat.set(1, 1);
        mesh(new THREE.CylinderGeometry(bx.w / 2, bx.w / 2, h, 16), m("cream", { map: tex }), 0, h / 2, 0, g);
        cyl(bx.w * 0.75, bx.w * 0.75, 0.8, "pink", 0, h - 1.0, 0, g, 16);
      }
      break;
    }
    case "basin": {
      // Upper bowl: a lathe-turned basin with a spout above.
      const pts = [new THREE.Vector2(0.2, 0), new THREE.Vector2(bx.w / 2 - 0.1, 0.1), new THREE.Vector2(bx.w / 2, h), new THREE.Vector2(bx.w / 2 - 0.1, h)];
      mesh(new THREE.LatheGeometry(pts, 24), "stone", 0, 0, 0, g);
      const w2 = mesh(new THREE.CylinderGeometry(bx.w / 2 - 0.15, bx.w / 2 - 0.15, 0.03, 24), m("water", { transparent: true, opacity: 0.85, smooth: true }), 0, h - 0.04, 0, g);
      w2.userData.noOutline = true;
      cyl(0.12, 0.16, 0.5, "stone", 0, h, 0, g, 8);
      const spray = mesh(new THREE.ConeGeometry(0.35, 0.6, 10, 1, true), m("water", { transparent: true, opacity: 0.45, smooth: true }), 0, h + 0.55, 0, g);
      spray.rotation.x = Math.PI;
      spray.userData.noOutline = true;
      // (The glinting coins in the bowl are drawn by people-view, so they can vanish when wished for.)
      animate = (t) => { spray.scale.y = 1 + Math.sin(t * 6) * 0.08; };
      break;
    }
    case "carousel": {
      const r = bx.w / 2;
      cyl(r, r, h, "pink", 0, 0, 0, g, 24);
      // Gold trim: an open band round the edge only. (A capped one shared the floor's top face and z-fought into streaks.)
      const trim = mesh(new THREE.CylinderGeometry(r + 0.05, r + 0.05, 0.1, 32, 1, true), "gold", 0, h - 0.05, 0, g);
      trim.castShadow = false;
      // Horses on golden poles, bobbing and turning (render only).
      const ride = new THREE.Group();
      ride.position.y = h;
      g.add(ride);
      const horses: THREE.Object3D[] = [];
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const pole = mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.3, 6), "gold", Math.cos(a) * (r - 0.8), 1.15, Math.sin(a) * (r - 0.8), ride);
        pole.castShadow = false;
        const horse = new THREE.Group();
        horse.position.set(Math.cos(a) * (r - 0.8), 0.9, Math.sin(a) * (r - 0.8));
        horse.rotation.y = -a;
        const col: ColorName = (["cream", "blue", "yellow"] as const)[i % 3];
        box(0.25, 0.32, 0.8, col, 0, 0, 0, horse);
        const neck = box(0.2, 0.45, 0.22, col, 0, 0.2, 0.35, horse);
        neck.rotation.x = -0.4;
        box(0.18, 0.2, 0.36, col, 0, 0.55, 0.5, horse);
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(0.07, 0.4, 0.07, col, sx * 0.08, -0.38, sz * 0.28, horse);
        box(0.27, 0.06, 0.3, "red", 0, 0.32, -0.05, horse); // saddle
        ride.add(horse);
        horses.push(horse);
      }
      animate = (t, sim) => {
        ride.rotation.y = sim ? sim.carousel : t * 0.35; // the sim turns it, so riders and horses stay in step
        horses.forEach((hh, i) => { hh.position.y = 0.95 + Math.sin(t * 2.2 + i * 1.3) * 0.18; });
      };
      lights.push(new THREE.Vector3(bx.x, 2.4, bx.z));
      break;
    }
    case "roof": {
      // Flat walkable deck at the box top, with a scalloped valance and a small striped cap.
      const r = bx.w / 2;
      const tex = stripeTexture(P.pink, P.cream, 16);
      mesh(new THREE.CylinderGeometry(r, r, h, 24), m("cream", { map: tex }), 0, h / 2, 0, g);
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        const s = mesh(new THREE.SphereGeometry(0.28, 8, 4, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), i % 2 ? "pink" : "cream", Math.cos(a) * r, 0.02, Math.sin(a) * r, g);
        s.scale.y = 0.9;
      }
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        mesh(new THREE.SphereGeometry(0.07, 6, 4), m("bulb", { emissive: true }), Math.cos(a) * (r - 0.05), -0.08, Math.sin(a) * (r - 0.05), g);
      }
      const cap = mesh(new THREE.ConeGeometry(1.1, 1.3, 12), m("cream", { map: stripeTexture(P.pink, P.cream, 12) }), 0, h + 0.65, 0, g);
      cap.castShadow = style.shadows;
      mesh(new THREE.SphereGeometry(0.16, 8, 6), "gold", 0, h + 1.35, 0, g);
      // Flag on top.
      const flag = box(0.5, 0.3, 0.02, "red", 0.25, h + 1.6, 0, g);
      flag.userData.noMerge = true; // it waves on its own
      box(0.03, 0.6, 0.03, "dark", 0, h + 1.35, 0, g);
      animate = (t) => { flag.rotation.y = Math.sin(t * 3) * 0.3; };
      break;
    }
    case "lamp": {
      cyl(0.12, 0.18, 0.25, "dark", 0, 0, 0, g, 8);
      cyl(0.06, 0.08, h - 0.5, "dark", 0, 0.25, 0, g, 8);
      box(0.4, 0.06, 0.4, "dark", 0, h - 0.06, 0, g); // top plate (raccoon perch)
      const glass = mesh(new THREE.SphereGeometry(0.17, 10, 8), m("bulb", { emissive: true }), 0, h - 0.24, 0, g);
      glass.userData.noOutline = true;
      lights.push(new THREE.Vector3(bx.x, h - 0.2, bx.z));
      break;
    }
    case "booth": {
      box(bx.w, h - 0.2, bx.d, "blue", 0, 0, 0, g);
      box(bx.w + 0.4, 0.2, bx.d + 0.4, "cream", 0, h - 0.2, 0, g);
      box(bx.w * 0.6, 0.7, 0.05, "dark", 0, 1.0, bx.d / 2 + 0.01, g); // window
      box(bx.w * 0.7, 0.08, 0.3, "cream", 0, 0.95, bx.d / 2 + 0.12, g); // ledge
      const sign = mesh(new THREE.PlaneGeometry(bx.w * 0.9, 0.38), new THREE.MeshBasicMaterial({ map: signTexture("TICKETS", hex(P.cream), hex(P.blue)) }), 0, h - 0.5, bx.d / 2 + 0.02, g);
      sign.userData.noOutline = true;
      // Back door on the plaza side, with the lost-property hook beside it (the coat hangs there).
      box(0.8, 1.7, 0.05, "wood", -0.4, 0, -bx.d / 2 - 0.01, g);
      mesh(new THREE.SphereGeometry(0.04, 6, 4), "gold", -0.1, 0.85, -bx.d / 2 - 0.05, g);
      const lf = mesh(new THREE.PlaneGeometry(0.9, 0.22), new THREE.MeshBasicMaterial({ map: signTexture("LOST & FOUND", hex(P.cream), hex(P.red), 256, 64) }), 0.8, 1.45, -bx.d / 2 - 0.02, g);
      lf.rotation.y = Math.PI;
      lf.userData.noOutline = true;
      box(0.06, 0.06, 0.12, "dark", 0.8, 1.15, -bx.d / 2 - 0.06, g); // the hook
      lights.push(new THREE.Vector3(bx.x, 2, bx.z + 1.6));
      break;
    }
    case "bench": {
      for (let i = 0; i < 3; i++) box(bx.w, 0.06, bx.d / 3 - 0.04, "wood", 0, h - 0.06, -bx.d / 3 + i * bx.d / 3, g);
      for (const s of [-1, 1]) box(0.08, h - 0.06, bx.d * 0.9, "dark", s * (bx.w / 2 - 0.15), 0, 0, g);
      box(bx.w, 0.4, 0.06, "wood", 0, h + 0.05, -bx.d / 2 + 0.03, g).userData.noOutline = false; // backrest (visual only, slightly above the seat)
      break;
    }
    case "queue": {
      const long = bx.w > bx.d, len = Math.max(bx.w, bx.d);
      for (let i = -len / 2; i <= len / 2 + 0.01; i += len / 4) {
        const [x, z] = long ? [i, 0] : [0, i];
        cyl(0.06, 0.06, h, "gold", x, 0, z, g, 8);
      }
      for (const y of [h - 0.08, h * 0.5]) box(long ? len : 0.06, 0.06, long ? 0.06 : len, "red", 0, y, 0, g);
      break;
    }
    case "station": {
      box(bx.w, h, bx.d, "stone", 0, 0, 0, g);
      box(bx.w + 0.1, 0.1, 0.3, "yellow", 0, h - 0.1, bx.d / 2 - 0.15, g); // safety edge
      for (const s of [-1, 1]) cyl(0.1, 0.1, 2.2, "red", s * (bx.w / 2 - 0.4), h, -bx.d / 2 + 0.3, g, 8);
      box(bx.w, 0.15, 1.2, "red", 0, h + 2.2, -bx.d / 2 + 0.5, g);
      const sign = mesh(new THREE.PlaneGeometry(4, 0.6), new THREE.MeshBasicMaterial({ map: signTexture("THE RACCOONATOR", hex(P.red), hex(P.cream), 512, 64) }), 0, h + 2.65, -bx.d / 2 + 0.5, g);
      sign.userData.noOutline = true;
      break;
    }
    case "wall": {
      box(bx.w, h - 0.12, bx.d, "stone", 0, 0, 0, g);
      box(bx.w + 0.1, 0.12, bx.d + 0.1, "cream", 0, h - 0.12, 0, g);
      break;
    }
  }
  return { group: g, animate, lights };
}

// ---------------- scenery that isn't part of the collision world ----------------

export function makeTreeStyled(style: Style, seed: number): THREE.Group { return makeNaturalTree(style, seed); }

export function makeBush(style: Style, seed: number): THREE.Group { return makeNaturalBush(style, seed); }

export function makeTrashCan(style: Style): THREE.Group {
  const { cyl } = kit(style);
  const g = new THREE.Group();
  cyl(0.28, 0.24, 0.75, "green", 0, 0, 0, g, 10);
  cyl(0.31, 0.31, 0.08, "dark", 0, 0.75, 0, g, 10);
  return g;
}

export function makeBalloons(style: Style): THREE.Group {
  const { mesh, m } = kit(style);
  const g = new THREE.Group();
  const cols: ColorName[] = ["red", "yellow", "blue", "pink"];
  for (let i = 0; i < 4; i++) {
    const b = mesh(new THREE.SphereGeometry(0.22, 10, 8), m(cols[i], { smooth: true }), Math.cos(i * 1.6) * 0.25, 2.3 + (i % 2) * 0.3, Math.sin(i * 1.6) * 0.25, g);
    b.scale.y = 1.2;
  }
  mesh(new THREE.CylinderGeometry(0.01, 0.01, 2.2, 3), "dark", 0, 1.1, 0, g);
  return g;
}

/** A proper coaster: twin rails, cross ties, white lattice supports and a train. */
export function makeCoasterStyled(style: Style, rideSecs = 14): { group: THREE.Group; animate: (t: number, sim?: SimClock) => void; front: THREE.Group } {
  const { mesh, m } = kit(style);
  const g = new THREE.Group();
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < 96; i++) {
    const a = (i / 96) * Math.PI * 2;
    const y = 3.5 + 6 * Math.max(0, Math.sin(a * 2 + 0.6)) ** 1.5 + 3.5 * Math.max(0, Math.sin(a * 3 - 1));
    const px = Math.cos(a) * 24, pz = -37 + Math.sin(a) * 5.5; // loops outside the north fence, behind Raccoon Ridge
    pts.push(new THREE.Vector3(px, y + groundAt(px, pz), pz));
  }
  const curve = new THREE.CatmullRomCurve3(pts, true);
  const frames = curve.computeFrenetFrames(400, true);
  const railMat = m("red");
  for (const off of [-0.35, 0.35]) {
    const shifted = new THREE.CatmullRomCurve3(curve.getSpacedPoints(400).map((p, i) => {
      const side = new THREE.Vector3().crossVectors(frames.tangents[i % 400], new THREE.Vector3(0, 1, 0)).normalize();
      return p.clone().addScaledVector(side, off);
    }), true);
    const tube = mesh(new THREE.TubeGeometry(shifted, 400, 0.07, 5, true), railMat, 0, 0, 0, g);
    tube.castShadow = false;
  }
  const tieGeo = new THREE.BoxGeometry(0.9, 0.06, 0.14);
  const tieMat = m("dark");
  for (let i = 0; i < 400; i += 4) {
    const p = curve.getPointAt(i / 400), t = curve.getTangentAt(i / 400);
    const tie = mesh(tieGeo, tieMat, p.x, p.y - 0.06, p.z, g);
    tie.lookAt(p.clone().add(t));
    tie.castShadow = false;
  }
  const sup = m("cream");
  for (let i = 0; i < 96; i += 3) {
    const p = pts[i];
    const gy = groundAt(p.x, p.z), hh = p.y - gy;
    const leg = mesh(new THREE.CylinderGeometry(0.08, 0.12, hh, 5), sup, p.x, gy + hh / 2, p.z, g);
    leg.castShadow = false;
    if (hh > 5) {
      const brace = mesh(new THREE.BoxGeometry(0.06, hh * 0.8, 0.06), sup, p.x, gy + hh * 0.45, p.z + 0.5, g);
      brace.rotation.x = 0.35;
      brace.castShadow = false;
    }
  }
  // Bulbs along the track (lit after dark by the renderer).
  {
    const bulb = m("bulb", { emissive: true });
    const geo = new THREE.SphereGeometry(0.08, 5, 4);
    for (let i = 0; i < 400; i += 5) { const p = curve.getPointAt(i / 400); mesh(geo, bulb, p.x, p.y + 0.15, p.z, g).castShadow = false; }
  }
  // Train of three cars.
  const cars: THREE.Group[] = [];
  for (let i = 0; i < 3; i++) {
    const car = new THREE.Group();
    const body = mesh(new THREE.BoxGeometry(0.8, 0.45, 1.1), i === 0 ? "yellow" : "blue", 0, 0.3, 0, car);
    body.castShadow = false;
    g.add(car);
    cars.push(car);
  }
  // In the finale the train leaves from the point nearest the station (u = 0.25) with the raccoons in the front car.
  const animate = (t: number, sim?: SimClock) => {
    cars.forEach((car, i) => {
      const base = sim?.ride !== undefined ? 0.25 + Math.min(1, sim.ride / rideSecs) ** 1.15 : t * 0.045;
      const u = ((base - i * 0.012) % 1 + 1) % 1;
      const p = curve.getPointAt(u);
      car.position.copy(p);
      car.lookAt(p.clone().add(curve.getTangentAt(u)));
    });
  };
  return { group: g, animate, front: cars[0] };
}

/** Grass with gentle colour variation, and paved paths with a tile pattern. */
export function makeGround(style: Style): THREE.Group {
  const g = new THREE.Group();
  const geo = new THREE.PlaneGeometry(140, 140, 70, 70);
  const a = new THREE.Color(style.palette.grass), b = new THREE.Color(style.palette.grass2);
  const cols: number[] = [];
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const n = Math.sin(pos.getX(i) * 0.31) * Math.cos(pos.getY(i) * 0.27) * 0.5 + 0.5;
    const c = a.clone().lerp(b, n);
    cols.push(c.r, c.g, c.b);
  }
  geo.setAttribute("color", new THREE.Float32BufferAttribute(cols, 3));
  const base = style.material("grass") as THREE.MeshStandardMaterial;
  const grassMat = base.clone();
  grassMat.color.set(0xffffff);
  (grassMat as THREE.MeshStandardMaterial).vertexColors = true;
  const ground = new THREE.Mesh(geo, grassMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = style.shadows;
  g.add(ground);

  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const x = c.getContext("2d")!;
  const path = new THREE.Color(style.palette.path);
  x.fillStyle = `#${path.getHexString()}`;
  x.fillRect(0, 0, 64, 64);
  x.strokeStyle = `#${path.clone().offsetHSL(0, 0, -0.08).getHexString()}`;
  x.lineWidth = 2;
  for (let i = 0; i <= 64; i += 32) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 64); x.stroke(); x.beginPath(); x.moveTo(0, i); x.lineTo(64, i); x.stroke(); }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  const pave = (geo2: THREE.BufferGeometry, px: number, pz: number, rep: [number, number]) => {
    const t = tex.clone();
    t.repeat.set(...rep);
    t.needsUpdate = true;
    const mm = new THREE.Mesh(geo2, style.material("cream", { map: t }));
    mm.rotation.x = -Math.PI / 2;
    mm.position.set(px, 0.012, pz);
    mm.receiveShadow = style.shadows;
    g.add(mm);
  };
  pave(new THREE.CircleGeometry(9.5, 40), 0, 0, [9, 9]);
  for (const [px, pz, w, d] of [[-10, 8.5, 16, 4], [0, -8.5, 5, 9], [10, 6, 4.5, 10], [-8, 2, 10, 3.5], [9, -2, 10, 9]]) {
    pave(new THREE.PlaneGeometry(w, d), px, pz, [w / 2, d / 2]);
  }
  return g;
}
