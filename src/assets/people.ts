// The park's humans, built from primitives like the raccoons: chunky toy proportions
// (big heads, short legs) so they read at phone size and look friendly, not creepy.
// Render only for now. Guards and guests become sim entities when their systems land.
import * as THREE from "three";
import type { ColorName, Style } from "../render/styles";
import { type HumanFace, humanFaceDecal } from "./cel";
export type { HumanFace };

export type Person = {
  group: THREE.Group; animate(t: number): void; name: string;
  parts: { head: THREE.Group; arms: THREE.Group[]; legs: THREE.Object3D[]; hand: THREE.Group; hat?: THREE.Object3D };
  /** Drawn-face looks only (cel): swap the expression. */
  setFace(f: HumanFace): void;
  height: number;
};

const SKIN = [0xf1c8a8, 0xd9a27a, 0xa86f4c, 0x7a4b31, 0xe8b894, 0x5c3a26];

type Outfit = {
  name: string;
  height: number; // metres to top of head
  skin: number;
  top: number | ColorName; bottom: number | ColorName; shoes?: number | ColorName;
  hair?: number; hairStyle?: "short" | "bun" | "long" | "none";
  shorts?: boolean; skirt?: boolean;
  hat?: "cap" | "topHat" | "visor" | "propeller" | "police";
  hatColor?: number | ColorName;
  extras?: (k: Kit, body: Body) => void;
  wide?: number; // body girth
};

type Kit = ReturnType<typeof kit>;
type Body = { root: THREE.Group; torso: THREE.Object3D; head: THREE.Group; armL: THREE.Group; armR: THREE.Group; legL: THREE.Object3D; legR: THREE.Object3D; headY: number; shoulderY: number };

function kit(style: Style) {
  const smooth = style.id === "diorama" || style.id === "clay";
  const m = (c: number | ColorName, o: Parameters<Style["material"]>[1] = {}) => style.material(c, { smooth, ...o });
  const mesh = (geo: THREE.BufferGeometry, c: number | ColorName | THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D) => {
    const me = new THREE.Mesh(geo, c instanceof THREE.Material ? c : m(c));
    me.position.set(x, y, z);
    me.castShadow = style.shadows;
    parent.add(me);
    return me;
  };
  const seg = smooth ? 16 : 8;
  return { m, mesh, seg };
}

function buildPerson(style: Style, o: Outfit): Person {
  const k = kit(style);
  const { mesh, seg } = k;
  const root = new THREE.Group();
  const H = o.height, w = o.wide ?? 1;
  const legH = H * 0.3, torsoH = H * 0.36, headR = H * 0.14;
  const hipY = legH, shoulderY = legH + torsoH, headY = shoulderY + headR * 0.95;

  // Legs (as trousers or bare under shorts/skirt), shoes.
  const legs: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(s * 0.09 * w, hipY, 0);
    root.add(leg);
    const upperCol = o.shorts || o.skirt ? o.skin : o.bottom;
    mesh(new THREE.CylinderGeometry(0.065 * w, 0.06, legH, seg), upperCol, 0, -legH / 2, 0, leg);
    if (o.shorts) mesh(new THREE.CylinderGeometry(0.085 * w, 0.08 * w, legH * 0.45, seg), o.bottom, 0, -legH * 0.2, 0, leg);
    mesh(new THREE.BoxGeometry(0.12, 0.07, 0.2), o.shoes ?? "dark", 0, -legH + 0.03, 0.03, leg);
    legs.push(leg);
  }
  if (o.skirt) mesh(new THREE.ConeGeometry(0.24 * w, legH * 0.6, seg, 1, true), o.bottom, 0, hipY - legH * 0.2, 0, root);

  // Torso: a slightly tapered capsule-ish cylinder.
  const torso = mesh(new THREE.CylinderGeometry(0.17 * w, 0.2 * w, torsoH, seg), o.top, 0, hipY + torsoH / 2, 0, root);
  mesh(new THREE.SphereGeometry(0.17 * w, seg, seg / 2, 0, Math.PI * 2, 0, Math.PI / 2), o.top, 0, shoulderY, 0, root);

  // Arms hang from the shoulders, swing a little.
  const arms: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(s * 0.22 * w, shoulderY - 0.03, 0);
    root.add(arm);
    mesh(new THREE.CylinderGeometry(0.05, 0.045, torsoH * 0.9, seg), o.top, 0, -torsoH * 0.45, 0, arm);
    mesh(new THREE.SphereGeometry(0.055, seg, seg / 2), o.skin, 0, -torsoH * 0.95, 0, arm);
    arm.rotation.z = s * 0.12;
    arms.push(arm);
  }

  // Head with simple face: dot eyes, little nose, rosy cheeks in the softer looks.
  const head = new THREE.Group();
  head.position.set(0, headY, 0);
  root.add(head);
  mesh(new THREE.SphereGeometry(headR, seg + 4, seg), o.skin, 0, 0, 0, head);
  const eye = k.m("dark");
  const drawn = style.id === "cel" ? humanFaceDecal(headR, o.hair ?? 0x3a2a20) : null;
  if (drawn) head.add(drawn.mesh);
  if (!drawn) for (const s of [-1, 1]) {
    const e = mesh(new THREE.SphereGeometry(headR * 0.11, 6, 4), eye, s * headR * 0.36, headR * 0.12, headR * 0.92, head);
    e.scale.set(1, 1.3, 0.6);
    e.castShadow = false;
    e.userData.noOutline = true;
  }
  mesh(new THREE.SphereGeometry(headR * 0.13, 6, 4), o.skin, 0, -headR * 0.08, headR * 1.0, head).userData.noOutline = true;
  if (style.id !== "poster") for (const s of [-1, 1]) {
    const cheek = mesh(new THREE.SphereGeometry(headR * 0.14, 6, 4), k.m(0xf08a8a, { transparent: true, opacity: 0.35 }), s * headR * 0.55, -headR * 0.15, headR * 0.8, head);
    cheek.scale.z = 0.3; cheek.castShadow = false; cheek.userData.noOutline = true;
  }

  // Hair.
  const hair = o.hair ?? 0x3a2a20;
  if (o.hairStyle !== "none") {
    const cap = mesh(new THREE.SphereGeometry(headR * 1.04, seg + 4, seg, 0, Math.PI * 2, 0, Math.PI * 0.5), hair, 0, headR * 0.05, -headR * 0.04, head);
    cap.rotation.x = -0.25;
    if (o.hairStyle === "bun") mesh(new THREE.SphereGeometry(headR * 0.42, seg, seg / 2), hair, 0, headR * 0.6, -headR * 0.75, head);
    if (o.hairStyle === "long") mesh(new THREE.CylinderGeometry(headR * 0.95, headR * 1.05, headR * 1.3, seg, 1, true, Math.PI * 0.6, Math.PI * 0.8), hair, 0, -headR * 0.45, -headR * 0.15, head);
  }

  // Hats.
  const hc = o.hatColor ?? "red";
  const hatAt = head.children.length;
  if (o.hat === "cap" || o.hat === "police" || o.hat === "visor") {
    if (o.hat !== "visor") mesh(new THREE.SphereGeometry(headR * 1.08, seg + 4, seg, 0, Math.PI * 2, 0, Math.PI * 0.42), hc, 0, headR * 0.12, 0, head);
    if (o.hat === "visor") { const band = mesh(new THREE.TorusGeometry(headR * 1.02, headR * 0.12, 4, seg + 4), hc, 0, headR * 0.45, 0, head); band.rotation.x = Math.PI / 2; }
    const brim = mesh(new THREE.CylinderGeometry(headR * 0.75, headR * 0.75, 0.025, seg, 1, false, -Math.PI / 2, Math.PI), o.hat === "police" ? "dark" : hc, 0, headR * 0.42, headR * 0.55, head);
    brim.rotation.y = Math.PI / 2;
    if (o.hat === "police") {
      mesh(new THREE.CylinderGeometry(headR * 1.12, headR * 1.05, headR * 0.45, seg + 4), hc, 0, headR * 0.75, 0, head);
      mesh(new THREE.SphereGeometry(headR * 0.16, 6, 4), "gold", 0, headR * 0.8, headR * 1.08, head).userData.noOutline = true;
    }
  }
  if (o.hat === "topHat") {
    mesh(new THREE.CylinderGeometry(headR * 1.35, headR * 1.35, 0.03, seg + 4), hc, 0, headR * 0.72, 0, head);
    mesh(new THREE.CylinderGeometry(headR * 0.85, headR * 0.8, headR * 1.5, seg + 4), hc, 0, headR * 1.45, 0, head);
    mesh(new THREE.CylinderGeometry(headR * 0.82, headR * 0.82, headR * 0.22, seg + 4), "red", 0, headR * 0.92, 0, head);
  }
  if (o.hat === "propeller") {
    mesh(new THREE.SphereGeometry(headR * 1.06, seg + 4, seg, 0, Math.PI * 2, 0, Math.PI * 0.42), hc, 0, headR * 0.1, 0, head);
    mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.1, 4), "dark", 0, headR * 1.15, 0, head);
    const prop = new THREE.Group();
    prop.position.y = headR * 1.15 + 0.05;
    head.add(prop);
    mesh(new THREE.BoxGeometry(0.3, 0.01, 0.05), "yellow", 0, 0, 0, prop);
    mesh(new THREE.BoxGeometry(0.05, 0.01, 0.3), "blue", 0, 0, 0, prop);
    root.userData.prop = prop;
  }

  // Group everything the hat added, so it can fly off in a double-take.
  let hat: THREE.Group | undefined;
  if (head.children.length > hatAt) {
    hat = new THREE.Group();
    for (const c of head.children.slice(hatAt)) hat.add(c);
    head.add(hat);
  }
  const hand = new THREE.Group();
  hand.position.set(0, -torsoH * 0.95, 0.06);
  arms[1].add(hand);
  const body: Body = { root, torso, head, armL: arms[0], armR: arms[1], legL: legs[0], legR: legs[1], headY, shoulderY };
  o.extras?.(k, body);

  const phase = (o.name.length * 1.7) % 6;
  return {
    group: root,
    name: o.name,
    parts: { head, arms, legs, hand, hat },
    height: H,
    setFace(f) { drawn?.set(f); },
    animate(t) {
      // Idle: gentle breathing bob, a little head turn, propeller spins.
      root.position.y = Math.abs(Math.sin(t * 1.6 + phase)) * 0.015;
      head.rotation.y = Math.sin(t * 0.5 + phase) * 0.25;
      arms[0].rotation.x = Math.sin(t * 1.2 + phase) * 0.05;
      if (root.userData.prop) root.userData.prop.rotation.y = t * 9;
    },
  };
}

// ------------------------------ the cast ------------------------------

export function makeGuard(style: Style): Person {
  return buildPerson(style, {
    name: "Officer Barb", height: 1.75, wide: 1.2, skin: SKIN[2], top: 0x2c3e66, bottom: 0x243352, shoes: "dark",
    hair: 0x2a1c14, hairStyle: "bun", hat: "police", hatColor: 0x243352,
    extras: (k, b) => {
      k.mesh(new THREE.SphereGeometry(0.035, 6, 4), "gold", -0.09, b.shoulderY - 0.12, 0.19, b.root).userData.noOutline = true; // badge
      k.mesh(new THREE.TorusGeometry(0.2 * 1.2, 0.025, 4, 16), "dark", 0, b.shoulderY - 0.34, 0, b.root).rotation.x = Math.PI / 2; // belt
      // Flashlight in the right hand, pointing ahead.
      b.armR.rotation.x = -0.9;
      const fl = k.mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.22, 8), "dark", 0, -0.62, 0.08, b.armR);
      fl.rotation.x = Math.PI / 2;
      k.mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.02, 8), k.m("bulb", { emissive: true }), 0, -0.62, 0.2, b.armR).rotation.x = Math.PI / 2;
    },
  });
}

/** Officer Dale, Barb's partner on the east beat: tall, lanky, a big moustache and a cap, same uniform. */
export function makeGuard2(style: Style): Person {
  return buildPerson(style, {
    name: "Officer Dale", height: 1.9, wide: 0.95, skin: SKIN[0], top: 0x2c3e66, bottom: 0x243352, shoes: "dark",
    hair: 0xc9702e, hairStyle: "short", hat: "police", hatColor: 0x243352,
    extras: (k, b) => {
      k.mesh(new THREE.SphereGeometry(0.035, 6, 4), "gold", -0.09, b.shoulderY - 0.12, 0.17, b.root).userData.noOutline = true; // badge
      k.mesh(new THREE.TorusGeometry(0.2, 0.025, 4, 16), "dark", 0, b.shoulderY - 0.36, 0, b.root).rotation.x = Math.PI / 2; // belt
      const r = 1.9 * 0.14;
      for (const s of [-1, 1]) { const mo = k.mesh(new THREE.SphereGeometry(r * 0.28, 8, 4), 0xc9702e, s * r * 0.26, -r * 0.32, r * 0.92, b.head); mo.scale.set(1.5, 0.55, 0.6); mo.rotation.z = s * -0.25; }
      b.armR.rotation.x = -0.9;
      const fl = k.mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.22, 8), "dark", 0, -0.62, 0.08, b.armR);
      fl.rotation.x = Math.PI / 2;
      k.mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.02, 8), k.m("bulb", { emissive: true }), 0, -0.62, 0.2, b.armR).rotation.x = Math.PI / 2;
    },
  });
}

// The janitors. Arms and tool are one piece turning at the shoulders (group.userData.tool), which keeps each of them to a dozen draws.
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
function rigFor(k: Kit, b: Body) {
  const g = new THREE.Group(); g.position.set(0, b.shoulderY - 0.04, 0); b.root.add(g);
  const rod = (p0: THREE.Vector3, p1: THREE.Vector3, r0: number, r1: number, c: number | ColorName) => {
    const d = p1.clone().sub(p0), me = k.mesh(new THREE.CylinderGeometry(r1, r0, d.length(), 8), c, 0, 0, 0, g);
    me.position.copy(p0).addScaledVector(d, 0.5); me.quaternion.setFromUnitVectors(v3(0, 1, 0), d.normalize());
  };
  /** An arm from the shoulder (side: 1 right, -1 left) to a gloved hand. */
  const arm = (side: number, hand: THREE.Vector3, sleeve: number, glove: number, wide = 0.25) => { rod(v3(side * wide, 0, 0), hand, 0.062, 0.05, sleeve); k.mesh(new THREE.SphereGeometry(0.08, 8, 6), glove, hand.x, hand.y, hand.z, g); };
  return { g, rod, arm };
}
/** Fewer draws: the hat never flies off, and there's no blush or button nose. */
function plainHead(style: Style, p: Person) {
  const { head, hat } = p.parts;
  if (hat) { for (const c of [...hat.children]) head.add(c); hat.removeFromParent(); p.parts.hat = undefined; }
  if (style.id === "cel") for (const c of [...head.children]) if (c.userData.noOutline && !((c as THREE.Mesh).material as THREE.MeshBasicMaterial).map) c.removeFromParent();
  return p;
}

/** Pat, the food court's janitor: short and square, orange dungarees and cap, yellow gloves, and a push broom held in both hands. */
export function makePat(style: Style): Person {
  const ORANGE = 0xf47a20, H = 1.64;
  return plainHead(style, buildPerson(style, {
    name: "Pat", height: H, wide: 1.2, skin: SKIN[1], top: 0xfff3dc, bottom: ORANGE, shoes: "dark", hair: 0xb9b4ae, hairStyle: "bun", hat: "cap", hatColor: ORANGE,
    extras: (k, b) => {
      // Dungarees: a bib, a waist and two straps over a pale shirt.
      const hip = H * 0.3, r = 0.2 * 1.2;
      k.mesh(new THREE.CylinderGeometry(r * 0.97, r * 1.04, 0.24, 10), ORANGE, 0, hip + 0.11, 0, b.root);
      k.mesh(new THREE.BoxGeometry(0.27, 0.24, 0.08), ORANGE, 0, hip + 0.33, r * 0.76, b.root);
      for (const s of [-1, 1]) k.mesh(new THREE.TorusGeometry(0.2, 0.028, 4, 12, Math.PI), ORANGE, s * 0.11, b.shoulderY - 0.03, 0, b.root).rotation.y = Math.PI / 2;
      for (const a of [b.armL, b.armR]) a.clear();
      // The broom's handle runs from up by the right shoulder down to the ground in front.
      const { g, rod, arm } = rigFor(k, b), top = v3(0.12, 0.3, 0.2), foot = v3(-0.06, 0.12 - g.position.y, 0.98);
      b.root.userData.tool = g;
      rod(top, foot, 0.034, 0.034, 0xc98a4a);
      arm(1, top.clone().lerp(foot, 0.24), 0xfff3dc, 0xffd93b); arm(-1, top.clone().lerp(foot, 0.5), 0xfff3dc, 0xffd93b);
      // The head: a wide block of bright bristles.
      k.mesh(new THREE.BoxGeometry(0.88, 0.09, 0.17), 0xc98a4a, foot.x, foot.y + 0.09, foot.z, g);
      k.mesh(new THREE.BoxGeometry(0.94, 0.17, 0.22), 0x2f9bff, foot.x, foot.y - 0.03, foot.z, g);
    },
  }));
}

/** Mo, the other janitor: a head taller than Pat and thin as a rake, a long teal oilskin coat, yellow sou'wester and boots, a big dark
 *  beard and a string mop. Pushes a cart (userData.push: arms on its handle, the mop riding upright in the bucket) and mops when it's parked. */
export function makeMo(style: Style): Person {
  const TEAL = 0x0fa3a0, YELLOW = 0xffd21a, H = 2.02, BEARD = 0x2a1c14;
  return plainHead(style, buildPerson(style, {
    name: "Mo", height: H, wide: 0.92, skin: SKIN[3], top: TEAL, bottom: TEAL, shoes: YELLOW, hair: BEARD, hairStyle: "short",
    extras: (k, b) => {
      const r = H * 0.14, hip = H * 0.3;
      // A long oilskin coat, flaring to the knee, buttoned in yellow; tall boots.
      k.mesh(new THREE.CylinderGeometry(0.17, 0.3, 0.52, 12), TEAL, 0, hip + 0.02, 0, b.root);
      for (let i = 0; i < 3; i++) k.mesh(new THREE.SphereGeometry(0.035, 6, 4), YELLOW, 0, hip + 0.22 + i * 0.17, 0.19 - i * 0.012, b.root);
      for (const l of [b.legL, b.legR]) k.mesh(new THREE.CylinderGeometry(0.095, 0.085, 0.3, 8), YELLOW, 0, -hip + 0.17, 0, l);
      // The sou'wester: a dome with a wide brim, longer at the back.
      k.mesh(new THREE.SphereGeometry(r * 1.1, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.45), YELLOW, 0, r * 0.22, 0, b.head);
      const brim = k.mesh(new THREE.CylinderGeometry(r * 1.2, r * 1.75, r * 0.3, 14), YELLOW, 0, r * 0.32, -r * 0.18, b.head); brim.rotation.x = -0.12;
      // The beard.
      const beard = k.mesh(new THREE.SphereGeometry(r * 0.74, 10, 8), BEARD, 0, -r * 0.78, r * 0.42, b.head); beard.scale.set(1.1, 1.15, 0.75);
      for (const a of [b.armL, b.armR]) a.clear();
      const mopHead = (g: THREE.Group, x: number, y: number, z: number, up: number) => {
        k.mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.08, 8), YELLOW, x, y + up * -0.1, z, g);
        for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2, s = k.mesh(new THREE.SphereGeometry(0.13, 6, 5), 0xf4f1ea, x + Math.sin(a) * 0.17, y, z + Math.cos(a) * 0.15, g); s.scale.set(0.8, 0.75, 1.3); s.rotation.y = a; }
      };
      const mop = rigFor(k, b), top = v3(0.12, 0.34, 0.2), foot = v3(-0.05, 0.12 - mop.g.position.y, 0.95);
      mop.rod(top, foot, 0.032, 0.032, 0xe9d3a3); mop.arm(1, top.clone().lerp(foot, 0.22), TEAL, YELLOW, 0.21); mop.arm(-1, top.clone().lerp(foot, 0.46), TEAL, YELLOW, 0.21); mopHead(mop.g, foot.x, foot.y, foot.z, -1);
      const push = rigFor(k, b), y = 0.95 - push.g.position.y;
      for (const s of [-1, 1]) push.arm(s, v3(s * 0.17, y, 0.42), TEAL, YELLOW, 0.21);
      push.rod(v3(0.16, 0.45 - push.g.position.y, 1.08), v3(0.2, 1.75 - push.g.position.y, 0.98), 0.03, 0.03, 0xe9d3a3); mopHead(push.g, 0.2, 1.84 - push.g.position.y, 0.98, 1);
      push.g.visible = false;
      b.root.userData.tool = mop.g; b.root.userData.push = push.g;
    },
  }));
}

/** Gus the mechanic: as wide as he's tall, a raspberry boiler suit, a white hard hat, a grey walrus moustache and a spanner as long as
 *  his arm. Walks with his toolbox (userData.push) and swings the spanner in both hands when it's put down. */
export function makeGus(style: Style): Person {
  const PINK = 0xe0357f, CREAM = 0xfff6e2, STEEL = 0xc9d3dc, H = 1.72;
  return plainHead(style, buildPerson(style, {
    name: "Gus", height: H, wide: 1.6, skin: SKIN[4], top: PINK, bottom: PINK, shoes: "dark", hair: 0xa9a49c, hairStyle: "short",
    extras: (k, b) => {
      const r = H * 0.14, hip = H * 0.3;
      // The belly, a pale zip and a belt under it.
      const belly = k.mesh(new THREE.SphereGeometry(0.37, 14, 10), PINK, 0, hip + 0.2, 0.05, b.root); belly.scale.set(1.05, 0.95, 0.95);
      k.mesh(new THREE.BoxGeometry(0.05, 0.5, 0.05), CREAM, 0, hip + 0.3, 0.37, b.root).rotation.x = -0.18;
      k.mesh(new THREE.CylinderGeometry(0.36, 0.35, 0.08, 14), "dark", 0, hip - 0.02, 0.02, b.root);
      // The hard hat: a dome, a ridge and a peak.
      k.mesh(new THREE.SphereGeometry(r * 1.12, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.48), CREAM, 0, r * 0.2, 0, b.head);
      k.mesh(new THREE.BoxGeometry(r * 0.3, r * 0.2, r * 1.7), CREAM, 0, r * 1.25, 0, b.head);
      k.mesh(new THREE.CylinderGeometry(r * 1.3, r * 1.36, r * 0.12, 14), CREAM, 0, r * 0.26, r * 0.14, b.head);
      for (const s of [-1, 1]) { const mo = k.mesh(new THREE.SphereGeometry(r * 0.36, 8, 6), 0xa9a49c, s * r * 0.32, -r * 0.42, r * 0.9, b.head); mo.scale.set(1.35, 0.75, 0.6); mo.rotation.z = s * -0.45; }
      for (const a of [b.armL, b.armR]) a.clear();
      const work = rigFor(k, b), grip = v3(0.05, -0.16, 0.5), tip = v3(-0.05, -0.36, 1.12);
      work.rod(grip, tip, 0.045, 0.055, STEEL); work.arm(1, grip, PINK, CREAM, 0.36); work.arm(-1, grip.clone().lerp(tip, 0.3), PINK, CREAM, 0.36);
      for (const s of [-1, 1]) { const jaw = k.mesh(new THREE.BoxGeometry(0.07, 0.07, 0.22), STEEL, tip.x + s * 0.085, tip.y - 0.03, tip.z + 0.1, work.g); jaw.rotation.y = s * 0.2; }
      const walk = rigFor(k, b), y = -0.5; walk.arm(1, v3(0.52, y, 0.05), PINK, CREAM, 0.36); walk.arm(-1, v3(-0.5, y + 0.04, 0.08), PINK, CREAM, 0.36);
      k.mesh(new THREE.BoxGeometry(0.24, 0.22, 0.52), 0xe5303a, 0.54, y - 0.24, 0.05, walk.g); k.mesh(new THREE.BoxGeometry(0.26, 0.07, 0.54), 0xe5303a, 0.54, y - 0.1, 0.05, walk.g); k.mesh(new THREE.BoxGeometry(0.265, 0.035, 0.545), CREAM, 0.54, y - 0.15, 0.05, walk.g);
      b.root.userData.tool = work.g; b.root.userData.push = walk.g; work.g.visible = false;
    },
  }));
}

/** Ines the other mechanic: all legs, a white jumpsuit with a scarlet sash and boots, a great round puff of black hair with goggles pushed
 *  up in it, and a hooked pole twice her height. Carries it upright with the toolbox in the other hand (userData.push); works with it raised. */
export function makeInes(style: Style): Person {
  const WHITE = 0xf7f7fb, SCARLET = 0xf0322c, HAIR = 0x17131c, H = 1.86;
  return plainHead(style, buildPerson(style, {
    name: "Ines", height: H, wide: 0.95, skin: SKIN[2], top: WHITE, bottom: WHITE, shoes: SCARLET, hair: HAIR, hairStyle: "none",
    extras: (k, b) => {
      const r = H * 0.14, hip = H * 0.3;
      // The hair: one enormous puff behind and above the face, and the goggles across the front of it.
      const puff = k.mesh(new THREE.SphereGeometry(r * 1.62, 14, 11), HAIR, 0, r * 0.62, -r * 0.62, b.head); puff.scale.set(1.12, 1, 0.92);
      for (const s of [-1, 1]) { const lens = k.mesh(new THREE.CylinderGeometry(r * 0.36, r * 0.36, r * 0.24, 10), 0x35d6ff, s * r * 0.4, r * 0.92, r * 0.82, b.head); lens.rotation.x = Math.PI / 2 - 0.45; const rim = k.mesh(new THREE.TorusGeometry(r * 0.38, r * 0.1, 5, 12), SCARLET, s * r * 0.4, r * 0.95, r * 0.9, b.head); rim.rotation.x = -0.45; }
      // The sash, a collar and tall boots.
      k.mesh(new THREE.CylinderGeometry(0.205, 0.215, 0.13, 12), SCARLET, 0, hip + 0.09, 0, b.root); k.mesh(new THREE.BoxGeometry(0.12, 0.34, 0.05), SCARLET, 0.17, hip - 0.08, 0.13, b.root).rotation.z = 0.12;
      k.mesh(new THREE.CylinderGeometry(0.12, 0.17, 0.08, 10), SCARLET, 0, b.shoulderY + 0.05, 0, b.root);
      for (const l of [b.legL, b.legR]) k.mesh(new THREE.CylinderGeometry(0.088, 0.08, 0.3, 8), SCARLET, 0, -hip + 0.17, 0, l);
      for (const a of [b.armL, b.armR]) a.clear();
      /** The pole from p0 to p1, with a brass hook at the far end. */
      const pole = (g: ReturnType<typeof rigFor>, p0: THREE.Vector3, p1: THREE.Vector3) => { g.rod(p0, p1, 0.034, 0.034, 0xd98b3a); const h = k.mesh(new THREE.TorusGeometry(0.13, 0.035, 5, 12, Math.PI * 1.4), 0xffcf33, p1.x, p1.y + 0.1, p1.z, g.g); h.rotation.set(0, Math.PI / 2, 0.4); };
      const work = rigFor(k, b), a0 = v3(0.05, -0.35, 0.35), a1 = v3(-0.05, 2.1, 1.0); pole(work, a0, a1); work.arm(1, a0.clone().lerp(a1, 0.12), WHITE, SCARLET, 0.21); work.arm(-1, a0.clone().lerp(a1, 0.3), WHITE, SCARLET, 0.21);
      // For the rail it slides out to three times the length.
      const long = new THREE.Group(); long.visible = false; work.g.add(long); b.root.userData.long = long;
      { const e0 = a1, e1 = v3(-0.12, 5.1, 1.75), d = e1.clone().sub(e0), rod = k.mesh(new THREE.CylinderGeometry(0.026, 0.032, d.length(), 7), 0xf0b060, 0, 0, 0, long); rod.position.copy(e0).addScaledVector(d, 0.5); rod.quaternion.setFromUnitVectors(v3(0, 1, 0), d.normalize()); const h = k.mesh(new THREE.TorusGeometry(0.16, 0.04, 5, 12, Math.PI * 1.4), 0xffcf33, e1.x, e1.y + 0.12, e1.z, long); h.rotation.set(0, Math.PI / 2, 0.4); }
      const walk = rigFor(k, b), w0 = v3(-0.32, -1.1, 0.12), w1 = v3(-0.36, 1.75, 0.0), y = -0.5; pole(walk, w0, w1); walk.arm(-1, w0.clone().lerp(w1, 0.32), WHITE, SCARLET, 0.21); walk.arm(1, v3(0.32, y, 0.05), WHITE, SCARLET, 0.21);
      k.mesh(new THREE.BoxGeometry(0.22, 0.22, 0.5), 0xe5303a, 0.34, y - 0.24, 0.05, walk.g); k.mesh(new THREE.BoxGeometry(0.24, 0.07, 0.52), 0xe5303a, 0.34, y - 0.1, 0.05, walk.g); k.mesh(new THREE.BoxGeometry(0.245, 0.035, 0.525), 0xfff6e2, 0.34, y - 0.15, 0.05, walk.g);
      b.root.userData.tool = work.g; b.root.userData.push = walk.g; work.g.visible = false;
    },
  }));
}

/** A bar of soap about 0.3 m long, lying at the origin: add(shape, colour) puts each part in place. */
export function soapBar(add: (g: THREE.BufferGeometry, c: number) => THREE.Object3D) {
  add(new THREE.BoxGeometry(0.3, 0.11, 0.19), 0xff5fae).position.set(0, 0.065, 0);
  add(new THREE.BoxGeometry(0.25, 0.03, 0.14), 0xffb3dc).position.set(0, 0.13, 0);
  for (const [x, y, z, r] of [[0.15, 0.15, 0.05, 0.05], [-0.12, 0.17, -0.05, 0.04], [0.06, 0.2, -0.04, 0.03]]) add(new THREE.SphereGeometry(r, 8, 6), 0xffffff).position.set(x, y, z);
}

/** The janitor's cart: a yellow trolley with a red bucket and a bar of soap, about 0.8 m long, its handle at the back. */
export function makeCart(style: Style): THREE.Group {
  const k = kit(style), g = new THREE.Group(), box = (w: number, h: number, d: number, c: number | ColorName, x: number, y: number, z: number) => k.mesh(new THREE.BoxGeometry(w, h, d), c, x, y, z, g);
  box(0.62, 0.1, 0.95, 0xd9a400, 0, 0.22, 0.02);
  box(0.58, 0.5, 0.42, 0xffcf33, 0, 0.5, -0.2); box(0.62, 0.05, 0.46, 0xfff6e2, 0, 0.77, -0.2);
  k.mesh(new THREE.CylinderGeometry(0.24, 0.19, 0.38, 12), 0xe5303a, 0.02, 0.45, 0.26, g); k.mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.02, 12), 0x9fd8f0, 0.02, 0.63, 0.26, g);
  const soap = new THREE.Group(); soap.position.set(0, 0.79, -0.18); soap.scale.setScalar(1.5); g.add(soap); g.userData.soap = soap; // a big bar of soap on the lid, gone once it's taken
  soapBar((geo, c) => k.mesh(geo, c, 0, 0, 0, soap));
  for (const s of [-1, 1]) { const p = k.mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.55, 6), "metal", s * 0.26, 0.72, -0.42, g); p.rotation.x = -0.12; for (const z of [-0.34, 0.36]) k.mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.07, 10), "dark", s * 0.3, 0.1, z, g).rotation.z = Math.PI / 2; }
  k.mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.58, 6), "metal", 0, 0.98, -0.45, g).rotation.z = Math.PI / 2;
  return g;
}

export function makeOwner(style: Style): Person {
  return buildPerson(style, {
    name: "Mr. Pembrook", height: 1.95, wide: 0.95, skin: SKIN[0], top: 0x6b3fa0, bottom: 0x2b2440, shoes: "dark",
    hair: 0xe8e4dc, hairStyle: "short", hat: "topHat", hatColor: 0x23202a,
    extras: (k, b) => {
      // Grand white moustache, gold watch chain, cane.
      const r = 1.95 * 0.14;
      for (const s of [-1, 1]) {
        const mo = k.mesh(new THREE.SphereGeometry(r * 0.3, 8, 4), 0xf2efe8, s * r * 0.28, -r * 0.3, r * 0.92, b.head);
        mo.scale.set(1.4, 0.5, 0.6);
        mo.rotation.z = s * -0.3;
      }
      const chain = k.mesh(new THREE.TorusGeometry(0.08, 0.008, 4, 12, Math.PI), "gold", 0.05, b.shoulderY - 0.28, 0.18, b.root);
      chain.rotation.z = Math.PI;
      // Coat tails.
      for (const s of [-1, 1]) {
        const tail = k.mesh(new THREE.BoxGeometry(0.12, 0.35, 0.04), 0x6b3fa0, s * 0.07, 1.95 * 0.3 - 0.05, -0.18, b.root);
        tail.rotation.x = 0.15;
      }
      b.armR.rotation.x = -0.25;
      k.mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.85, 6), "dark", 0, -0.95, 0.12, b.armR);
      k.mesh(new THREE.SphereGeometry(0.04, 8, 6), "gold", 0, -0.55, 0.12, b.armR);
    },
  });
}

export function makeOperator(style: Style): Person {
  return buildPerson(style, {
    name: "Ride operator", height: 1.7, skin: SKIN[4], top: 0xe8524a, bottom: 0x3a4a6a, hair: 0xc9702e, hairStyle: "long",
    hat: "visor", hatColor: "yellow",
    extras: (k, b) => {
      // Striped vest and a clipboard.
      for (let i = 0; i < 3; i++) {
        const band = k.mesh(new THREE.CylinderGeometry(0.175, 0.19, 0.05, 10), "cream", 0, 1.7 * 0.3 + 0.1 + i * 0.16, 0, b.root);
        band.userData.noOutline = true;
      }
      b.armL.rotation.x = -1.1;
      k.mesh(new THREE.BoxGeometry(0.2, 0.26, 0.02), "wood", 0, -0.55, 0.12, b.armL).rotation.x = 1.1;
    },
  });
}

export function makeGuestDad(style: Style): Person {
  return buildPerson(style, {
    name: "Guest with a corn dog", height: 1.82, wide: 1.15, skin: SKIN[1], top: 0x3ec7c2, bottom: 0xc9b48a, shorts: true,
    hair: 0x2a1c14, hairStyle: "short", hat: "cap", hatColor: "red", shoes: 0xf2f2f2,
    extras: (k, b) => {
      b.armR.rotation.x = -1.3;
      k.mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.2, 4), "wood", 0, -0.6, 0.15, b.armR).rotation.x = 1.3;
      const dog = k.mesh(new THREE.CapsuleGeometry(0.04, 0.14, 4, 8), "yellow", 0, -0.62, 0.3, b.armR);
      dog.rotation.x = 1.3;
      // Sunglasses.
      const r = 1.82 * 0.14;
      k.mesh(new THREE.BoxGeometry(r * 1.1, r * 0.2, 0.02), "dark", 0, r * 0.12, r * 0.96, b.head).userData.noOutline = true;
    },
  });
}

export function makeGuestMom(style: Style): Person {
  return buildPerson(style, {
    name: "Guest with a camera", height: 1.68, skin: SKIN[3], top: 0xffc53d, bottom: 0x4f8fe0, skirt: true,
    hair: 0x1a1410, hairStyle: "long", shoes: 0xe8524a,
    extras: (k, b) => {
      b.armL.rotation.x = -1.4; b.armR.rotation.x = -1.4;
      b.armL.rotation.z = 0.35; b.armR.rotation.z = -0.35;
      k.mesh(new THREE.BoxGeometry(0.16, 0.1, 0.07), "dark", 0, b.shoulderY - 0.02, 0.38, b.root);
      k.mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.05, 8), "metal", 0, b.shoulderY - 0.02, 0.43, b.root).rotation.x = Math.PI / 2;
    },
  });
}

export function makeKid(style: Style): Person {
  return buildPerson(style, {
    name: "Kid with a balloon", height: 1.15, skin: SKIN[5], top: 0xf27fb4, bottom: 0x3a4a6a, shorts: true,
    hairStyle: "short", hair: 0x1a1410, hat: "propeller", hatColor: "green", shoes: "yellow",
    extras: (k, b) => {
      b.armR.rotation.z = -0.5; b.armR.rotation.x = -0.4;
      k.mesh(new THREE.CylinderGeometry(0.004, 0.004, 1.0, 3), "dark", 0.25, 1.25, 0.05, b.root);
      const balloon = k.mesh(new THREE.SphereGeometry(0.2, 12, 10), k.m("red", { smooth: true }), 0.25, 1.85, 0.05, b.root);
      balloon.scale.y = 1.2;
    },
  });
}

export function makeTeen(style: Style): Person {
  return buildPerson(style, {
    name: "Guest with cotton candy", height: 1.7, skin: SKIN[0], top: 0x7fae5a, bottom: 0x2f2f3a,
    hair: 0xd9b04a, hairStyle: "bun", shoes: 0xf2f2f2,
    extras: (k, b) => {
      b.armL.rotation.x = -1.0;
      k.mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.25, 4), "cream", 0, -0.55, 0.1, b.armL).rotation.x = 1.0;
      const fluff = k.mesh(new THREE.IcosahedronGeometry(0.13, style.id === "diorama" ? 2 : 1), k.m("pink", { smooth: true }), 0, -0.6, 0.32, b.armL);
      fluff.scale.set(1, 1.2, 1);
    },
  });
}

export const cast = [makeGuard, makeOwner, makeOperator, makeGuestDad, makeGuestMom, makeTeen, makeKid];

/** Park guests for the sim: six plain outfits (what they hold is drawn separately). */
const GUEST_LOOKS: Outfit[] = [
  { name: "Dad", height: 1.82, wide: 1.15, skin: SKIN[1], top: 0x3ec7c2, bottom: 0xc9b48a, shorts: true, hair: 0x2a1c14, hairStyle: "short", hat: "cap", hatColor: "red", shoes: 0xf2f2f2 },
  { name: "Mom", height: 1.68, skin: SKIN[3], top: 0xffc53d, bottom: 0x4f8fe0, skirt: true, hair: 0x1a1410, hairStyle: "long", shoes: 0xe8524a },
  { name: "Teen", height: 1.7, skin: SKIN[0], top: 0x7fae5a, bottom: 0x2f2f3a, hair: 0xd9b04a, hairStyle: "bun", shoes: 0xf2f2f2 },
  { name: "Kid", height: 1.15, skin: SKIN[5], top: 0xf27fb4, bottom: 0x3a4a6a, shorts: true, hairStyle: "short", hair: 0x1a1410, hat: "propeller", hatColor: "green", shoes: "yellow" },
  { name: "Grandpa", height: 1.72, wide: 1.1, skin: SKIN[4], top: 0xb07ad9, bottom: 0x5a4a3a, hair: 0xe8e4dc, hairStyle: "short", hat: "visor", hatColor: "blue", shoes: "dark" },
  { name: "Tourist", height: 1.78, skin: SKIN[2], top: 0xff8a3d, bottom: 0x2f6f8f, shorts: true, hair: 0x3a2214, hairStyle: "none", hat: "cap", hatColor: "yellow", shoes: 0xf2f2f2 },
];
export function makeGuestLook(style: Style, look: number): Person {
  return buildPerson(style, GUEST_LOOKS[look % GUEST_LOOKS.length]);
}
