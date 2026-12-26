// Draws the park's people and things from the sim: guests, Officer Barb (with her vision
// cone and her "?" meter), food in hands, in the air and on the ground, and coin bursts.
// Render only: reads GameState, never changes it.
import { moodOf } from "../sim/moods";
import * as THREE from "three";
import { BACKLOT } from "../sim/level";
import type { GameState } from "../sim/state";
import { CAROUSEL, COAT_HOOK, FOUNTAIN, OPERATOR, TICKET_WINDOW, type Food, type Guest, type Thing } from "../sim/world";
import type { Style } from "./styles";
import { CART_AHEAD, CREW } from "../sim/crew";
import { INES, tiptoeing } from "../sim/messes";
import { FEST } from "../sim/festival";
import { soapBar, makeGuard, makeGuard2, makePat, makeMo, makeGus, makeInes, makeCart, makeGuestLook, makeOperator, makeOwner, type Person } from "../assets/people";
import { groundAt } from "./terrain";
import { defaultTunables } from "../sim/tunables";
import { fuseFigure, mergeStatic } from "./merge";

type Outline = (root: THREE.Object3D) => void;

/** Seconds a slip lasts, and how much of it is left when they start getting up. */
const SLIP = defaultTunables.slip_time, SPRAWL = defaultTunables.startle_time + 0.35;

// ---------- food ----------

export function makeFood(style: Style, kind: Food): THREE.Group {
  const g = new THREE.Group();
  const m = (c: Parameters<Style["material"]>[0]) => style.material(c);
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
    const me = new THREE.Mesh(geo, mat); me.position.set(x, y, z); me.castShadow = true; g.add(me); return me;
  };
  if (kind === "corndog") {
    add(new THREE.CapsuleGeometry(0.055, 0.16, 4, 10), m(0xe0a030), 0, 0.14, 0);
    add(new THREE.CylinderGeometry(0.012, 0.012, 0.16, 5), m("wood"), 0, -0.02, 0);
    add(new THREE.CylinderGeometry(0.012, 0.012, 0.18, 5), m("red"), 0.03, 0.15, 0.045).rotation.z = 0.2; // ketchup squiggle
  } else if (kind === "icecream") {
    add(new THREE.ConeGeometry(0.06, 0.18, 10), m(0xd9a05a), 0, 0, 0).rotation.x = Math.PI;
    add(new THREE.SphereGeometry(0.075, 12, 8), m("pink"), 0, 0.11, 0);
    add(new THREE.SphereGeometry(0.02, 6, 4), m("red"), 0, 0.19, 0);
  } else {
    const box = add(new THREE.CylinderGeometry(0.075, 0.055, 0.16, 8), m("red"), 0, 0.02, 0);
    box.userData.noOutline = false;
    for (let i = 0; i < 6; i++) add(new THREE.IcosahedronGeometry(0.035, 0), m(0xfff1b0), Math.cos(i) * 0.04, 0.12 + (i % 2) * 0.02, Math.sin(i * 1.7) * 0.04);
  }
  return g;
}

/** Food, Mr. Pembrook's top hat, or the trench coat (folded, for carrying and lying about). */
export function makeThing(style: Style, kind: Thing): THREE.Group {
  const g = new THREE.Group();
  const m = (c: Parameters<Style["material"]>[0]) => style.material(c);
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
    const me = new THREE.Mesh(geo, mat); me.position.set(x, y, z); me.castShadow = true; g.add(me); return me;
  };
  if (kind === "ball") { add(new THREE.SphereGeometry(0.1, 10, 8), m("cream"), 0, 0.1, 0); add(new THREE.TorusGeometry(0.1, 0.008, 4, 16), m("red"), 0, 0.1, 0).rotation.y = 0.6; return g; }
  if (kind === "ring") { const r = add(new THREE.TorusGeometry(0.13, 0.025, 6, 18), m(0xff4fa0), 0, 0.03, 0); r.rotation.x = Math.PI / 2; return g; }
  if (kind === "coin") { const c = add(new THREE.CylinderGeometry(0.1, 0.1, 0.025, 14), m("gold"), 0, 0.1, 0); c.rotation.z = Math.PI / 2; return g; }
  if (kind === "moneybag") {
    add(new THREE.SphereGeometry(0.28, 12, 9), m(0xc9a36a), 0, 0.26, 0).scale.set(1, 0.95, 1);
    add(new THREE.CylinderGeometry(0.07, 0.12, 0.12, 10), m(0xc9a36a), 0, 0.55, 0);
    add(new THREE.TorusGeometry(0.08, 0.02, 5, 12), m("red"), 0, 0.5, 0).rotation.x = Math.PI / 2;
    add(new THREE.BoxGeometry(0.16, 0.2, 0.03), m("gold"), 0, 0.3, 0.27);
    return g;
  }
  if (kind === "keys") { // a ring with three big keys fanned out below it
    const ring = add(new THREE.TorusGeometry(0.055, 0.012, 5, 14), m("metal"), 0, 0.09, -0.07); ring.rotation.x = Math.PI / 2;
    for (let i = 0; i < 3; i++) {
      const c = m(i === 1 ? "gold" : i ? 0xe5303a : "metal"), k = new THREE.Group(); k.position.set(0, 0.09 + i * 0.004, -0.03); k.rotation.y = (i - 1) * 0.6; g.add(k);
      const part = (geo: THREE.BufferGeometry, x: number, z: number, flat = false) => { const me = new THREE.Mesh(geo, c); me.position.set(x, 0, z); if (flat) me.rotation.x = Math.PI / 2; k.add(me); };
      part(new THREE.TorusGeometry(0.03, 0.013, 5, 10), 0, 0.02, true); part(new THREE.BoxGeometry(0.018, 0.016, 0.13), 0, 0.11); part(new THREE.BoxGeometry(0.035, 0.016, 0.016), 0.02, 0.13); part(new THREE.BoxGeometry(0.03, 0.016, 0.016), 0.018, 0.165);
    }
    return g;
  }
  if (kind === "keycard") { // the keeper's keycard: a big blue card that says ZOO, on a short red lanyard
    const c = add(new THREE.BoxGeometry(0.24, 0.014, 0.16), m(0x2b6fd6), 0, 0.09, 0); void c;
    const face = add(new THREE.PlaneGeometry(0.22, 0.14), new THREE.MeshBasicMaterial({ map: zooCard() }), 0, 0.0985, 0); face.rotation.x = -Math.PI / 2; face.castShadow = false; face.userData.noOutline = true;
    add(new THREE.TorusGeometry(0.035, 0.009, 4, 12), m("red"), 0, 0.09, -0.105).rotation.x = Math.PI / 2;
    return g;
  }
  if (kind === "tag") { // a zoo ear tag: a bright yellow plastic tag with a number
    const tg = add(new THREE.BoxGeometry(0.11, 0.14, 0.02), m(0xffd84a), 0, 0.09, 0); tg.rotation.x = -0.3;
    add(new THREE.CylinderGeometry(0.03, 0.03, 0.03, 8), m(0xffd84a), 0, 0.18, 0);
    return g;
  }
  if (kind === "fish") { // a keeper's bucket of fish
    add(new THREE.CylinderGeometry(0.17, 0.13, 0.26, 12), m(0x9fb8c8), 0, 0.13, 0);
    for (let i = 0; i < 3; i++) { const f = add(new THREE.ConeGeometry(0.04, 0.2, 5), m(0xc8d4dc), Math.cos(i * 2.1) * 0.06, 0.3, Math.sin(i * 2.1) * 0.06); f.rotation.z = 0.4 * (i - 1); }
    const h = add(new THREE.TorusGeometry(0.16, 0.012, 4, 14, Math.PI), m("metal"), 0, 0.26, 0); h.rotation.y = Math.PI / 2;
    return g;
  }
  if (kind === "peel") { // a banana peel: three floppy yellow petals
    for (let i = 0; i < 3; i++) { const p = add(new THREE.BoxGeometry(0.06, 0.015, 0.16), m(0xffd84a), Math.cos(i * 2.1) * 0.07, 0.02, Math.sin(i * 2.1) * 0.07); p.rotation.y = -i * 2.1 + Math.PI / 2; }
    add(new THREE.SphereGeometry(0.035, 6, 4), m(0x8a6a2a), 0, 0.03, 0);
    return g;
  }
  if (kind === "duck") { // a rubber duck off the pond
    add(new THREE.SphereGeometry(0.13, 10, 8), m(0xffd84a), 0, 0.09, 0).scale.set(1, 0.8, 1.3);
    add(new THREE.SphereGeometry(0.085, 10, 8), m(0xffd84a), 0, 0.22, 0.1);
    add(new THREE.ConeGeometry(0.04, 0.09, 6), m("red"), 0, 0.21, 0.21).rotation.x = Math.PI / 2;
    return g;
  }
  if (kind === "soap") { // a fat pink bar with its name pressed in, and a bubble or two
    const solid = (c: Parameters<Style["material"]>[0]) => style.material(c, { smooth: true });
    soapBar((geo, c) => add(geo, solid(c), 0, 0, 0));
    return g;
  }
  if (kind === "toolbox") { // the mechanic's: red, a pale lid, a big handle and a spanner sticking out
    const solid = (c: Parameters<Style["material"]>[0]) => style.material(c, { smooth: true }); // (its own copies, so that they fuse into one: some of the shared ones are two-sided)
    add(new THREE.BoxGeometry(0.36, 0.16, 0.2), solid("red"), 0, 0.09, 0);
    add(new THREE.BoxGeometry(0.38, 0.05, 0.22), solid("red"), 0, 0.19, 0); add(new THREE.BoxGeometry(0.385, 0.025, 0.225), solid("cream"), 0, 0.155, 0);
    add(new THREE.BoxGeometry(0.08, 0.06, 0.02), solid("gold"), 0, 0.15, 0.11);
    for (const sx of [-1, 1]) add(new THREE.CylinderGeometry(0.014, 0.014, 0.11, 6), solid("dark"), sx * 0.11, 0.26, 0);
    add(new THREE.CylinderGeometry(0.02, 0.02, 0.24, 6), solid("dark"), 0, 0.31, 0).rotation.z = Math.PI / 2;
    add(new THREE.BoxGeometry(0.22, 0.025, 0.05), solid("metal"), 0.18, 0.23, -0.06).rotation.z = 0.5;
    return g;
  }
  const flat = () => { g.traverse((o) => { o.castShadow = false; }); return g; }; // (too small for a shadow to be worth a draw)
  const one = (c: Parameters<Style["material"]>[0]) => style.material(c, { smooth: true }); // (all alike, so that each of these fuses into one)
  if (kind === "drink") { // a big paper cup with a lid and a bendy straw
    add(new THREE.CylinderGeometry(0.1, 0.07, 0.24, 12), one("red"), 0, 0.12, 0); add(new THREE.CylinderGeometry(0.102, 0.092, 0.07, 12), one("cream"), 0, 0.13, 0);
    add(new THREE.CylinderGeometry(0.108, 0.108, 0.025, 12), one("cream"), 0, 0.25, 0); add(new THREE.CylinderGeometry(0.012, 0.012, 0.16, 6), one("red"), 0.03, 0.32, 0).rotation.z = -0.3;
    return flat();
  }
  if (kind === "ketchup") { // a fat red squeezy bottle
    add(new THREE.CylinderGeometry(0.085, 0.095, 0.22, 12), one(0xe0141e), 0, 0.11, 0); add(new THREE.CylinderGeometry(0.088, 0.093, 0.08, 12), one("cream"), 0, 0.1, 0);
    add(new THREE.ConeGeometry(0.06, 0.15, 10), one(0xe0141e), 0, 0.29, 0); add(new THREE.SphereGeometry(0.02, 6, 5), one("cream"), 0, 0.37, 0);
    return flat();
  }
  if (kind === "cap") { // somebody's sun hat, too big for a raccoon
    add(new THREE.CylinderGeometry(0.2, 0.21, 0.02, 16), one("yellow"), 0, 0.01, 0); add(new THREE.SphereGeometry(0.125, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), one("yellow"), 0, 0.02, 0);
    add(new THREE.CylinderGeometry(0.128, 0.13, 0.035, 14), one("red"), 0, 0.035, 0);
    return flat();
  }
  if (kind === "acorn") {
    add(new THREE.SphereGeometry(0.085, 10, 8), one(0xb9762f), 0, 0.09, 0).scale.set(1, 1.25, 1); add(new THREE.SphereGeometry(0.095, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), one(0x6e4a24), 0, 0.12, 0); add(new THREE.CylinderGeometry(0.014, 0.014, 0.07, 5), one(0x6e4a24), 0, 0.24, 0);
    return flat();
  }
  if (kind !== "hat" && kind !== "coat") return makeFood(style, kind);
  if (kind === "hat") {
    add(new THREE.CylinderGeometry(0.17, 0.17, 0.02, 16), m(0x23202a), 0, 0, 0);
    add(new THREE.CylinderGeometry(0.11, 0.115, 0.24, 14), m(0x23202a), 0, 0.12, 0);
    add(new THREE.CylinderGeometry(0.117, 0.117, 0.05, 14), m(0x6b3fa0), 0, 0.04, 0);
  } else {
    // A tan trench coat, folded over: body, collar and belt.
    add(new THREE.BoxGeometry(0.42, 0.1, 0.5), m(0xc8a165), 0, 0.05, 0);
    add(new THREE.BoxGeometry(0.44, 0.04, 0.08), m(0x7a5a32), 0, 0.1, 0.05);
    add(new THREE.BoxGeometry(0.3, 0.06, 0.12), m(0xd8b47a), 0, 0.12, -0.2);
  }
  return g;
}

let zooTex: THREE.Texture | null = null;
const zooCard = () => (zooTex ??= spriteTex(176, 112, (g) => { g.fillStyle = "#2b6fd6"; g.fillRect(0, 0, 176, 112); g.fillStyle = "#fff8ec"; g.fillRect(0, 8, 176, 58); g.fillStyle = "#16142a"; g.font = "900 56px 'Arial Black', Impact, system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("ZOO", 88, 39); g.fillStyle = "#ffd84a"; g.fillRect(12, 80, 70, 18); }));
/** The coaster ticket: a big one, with a notch at each end. */
export function makeTicket(style: Style): THREE.Group {
  const g = new THREE.Group(), add = (w: number, h: number, d: number, c: Parameters<Style["material"]>[0], x: number, y: number, z: number) => { const me = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), style.material(c)); me.position.set(x, y, z); g.add(me); };
  add(0.5, 0.28, 0.02, 0xffc94a, 0, 0, 0); add(0.06, 0.12, 0.024, "cream", -0.25, 0, 0); add(0.06, 0.12, 0.024, "cream", 0.25, 0, 0);
  add(0.3, 0.04, 0.03, "red", 0, 0.05, 0); add(0.2, 0.03, 0.03, "dark", 0, -0.04, 0); add(0.012, 0.24, 0.03, "cream", 0.15, 0, 0);
  g.rotation.z = 0.15; const out = new THREE.Group(); out.add(g); return out;
}
/** The trench coat hanging on its hook: long, with sleeves. */
function makeHangingCoat(style: Style): THREE.Group {
  const g = new THREE.Group();
  const m = (c: number) => style.material(c);
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.28, 0.9, 10), m(0xc8a165)); body.position.y = -0.45; body.scale.z = 0.45; g.add(body);
  for (const sx of [-1, 1]) { const sl = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.55, 6), m(0xc8a165)); sl.position.set(sx * 0.19, -0.33, 0); sl.rotation.z = sx * 0.12; g.add(sl); }
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.05, 10), m(0x7a5a32)); belt.position.y = -0.5; belt.scale.z = 0.45; g.add(belt);
  return g;
}

// ---------- canvas sprites ----------

function spriteTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const meterCache = new Map<number, THREE.Texture>();
/** Barb's "?" filling up from the bottom; level 0..10. Level 11 is the red "!". */
function meterTex(level: number) {
  let t = meterCache.get(level);
  if (t) return t;
  t = spriteTex(128, 128, (g) => {
    const ch = level > 10 ? "!" : "?";
    g.font = "900 104px 'Arial Black', Impact, system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
    g.lineJoin = "round"; g.lineWidth = 16; g.strokeStyle = "#16142a"; g.strokeText(ch, 64, 70);
    if (level > 10) { g.fillStyle = "#f23d3d"; g.fillText(ch, 64, 70); return; }
    g.fillStyle = "#ffffff"; g.fillText(ch, 64, 70);
    g.save(); g.beginPath(); const top = 120 - (level / 10) * 100; g.rect(0, top, 128, 128); g.clip();
    g.fillStyle = "#ffb020"; g.fillText(ch, 64, 70); g.restore();
  });
  meterCache.set(level, t);
  return t;
}
let bubbleTex: THREE.Texture | null = null;
function raccoonBubble() {
  bubbleTex ??= spriteTex(256, 112, (g) => {
    g.fillStyle = "#ffffff"; g.strokeStyle = "#16142a"; g.lineWidth = 6;
    g.beginPath(); g.roundRect(8, 8, 240, 72, 30); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(108, 78); g.lineTo(128, 106); g.lineTo(140, 78); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = "#ffffff"; g.fillRect(104, 72, 42, 10);
    g.fillStyle = "#e5303a"; g.font = "900 40px 'Arial Black', Impact, system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText("RACCOON!", 128, 46);
  });
  return bubbleTex;
}
/** A speech bubble with any short line in it (cached per line). */
const sayCache = new Map<string, { tex: THREE.Texture; aspect: number; tall: number }>(); // tall: height against a one-line bubble's
export function sayTex(text: string, red: boolean) {
  const key = (red ? "!" : "") + text;
  let c = sayCache.get(key);
  if (c) return c;
  const font = "800 34px system-ui, sans-serif";
  const probe = document.createElement("canvas").getContext("2d")!; probe.font = font;
  // (A long remark goes on two lines, broken where the longer half is shortest.)
  const wide = (q: string) => probe.measureText(q).width, all = text.split(" "); let lines = [text];
  if (wide(text) > 420) for (let i = 1; i < all.length; i++) { const two = [all.slice(0, i).join(" "), all.slice(i).join(" ")]; if (lines.length === 1 || Math.max(...two.map(wide)) < Math.max(...lines.map(wide))) lines = two; }
  const more = (lines.length - 1) * 38, w = Math.min(640, Math.ceil(Math.max(...lines.map(wide))) + 48), h = 100 + more;
  const tex = spriteTex(w, h, (g) => {
    g.fillStyle = "#ffffff"; g.strokeStyle = "#16142a"; g.lineWidth = 5;
    g.beginPath(); g.roundRect(4, 4, w - 8, 66 + more, 26); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(w / 2 - 14, 68 + more); g.lineTo(w / 2, 94 + more); g.lineTo(w / 2 + 12, 68 + more); g.closePath(); g.fill(); g.stroke();
    g.fillRect(w / 2 - 16, 62 + more, 30, 9);
    g.fillStyle = red ? "#e5303a" : "#2b2d33"; g.font = font; g.textAlign = "center"; g.textBaseline = "middle";
    lines.forEach((q, i) => g.fillText(q, w / 2, 38 + i * 38));
  });
  c = { tex, aspect: w / h, tall: h / 100 };
  sayCache.set(key, c);
  return c;
}

export const sprite = (tex: THREE.Texture, w: number, h: number) => {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false }));
  s.scale.set(w, h, 1);
  s.renderOrder = 20;
  return s;
};

// ---------- people ----------

type PersonView = {
  p: Person; x: number; z: number; facing: number; phase: number; speed: number; held: Food | null; food?: THREE.Group;
  bubble?: THREE.Sprite; blinkAt: number; shells: THREE.Object3D[]; inked: boolean; details: THREE.Object3D[]; detailed: boolean;
};

const lerpAngle = (a: number, b: number, k: number) => { let d = b - a; d -= Math.PI * 2 * Math.round(d / (Math.PI * 2)); return a + d * k; };

function place(v: PersonView, x: number, z: number, facing: number, dt: number) {
  const nx = v.x + (x - v.x) * 0.35, nz = v.z + (z - v.z) * 0.35;
  const moved = Math.hypot(nx - v.x, nz - v.z);
  v.speed += ((dt > 0 ? moved / dt : 0) - v.speed) * 0.3;
  v.x = nx; v.z = nz;
  v.facing = lerpAngle(v.facing, facing, 0.3);
  v.p.group.position.set(v.x, 0, v.z);
  v.p.group.rotation.y = v.facing;
}
/** Keep the blob shadow on the ground while the body hops. */
function groundBlob(v: PersonView) { const b = v.p.group.userData.blob as THREE.Object3D | undefined; if (b) b.position.y = 0.03 - v.p.group.position.y; }

/** Walking legs and arms; returns the walk phase. */
function walkCycle(v: PersonView, dt: number, rate: number, armSwing: number) {
  const k = Math.min(1, v.speed / 1.2);
  v.phase += dt * rate * Math.max(0.2, k);
  const { legs, arms } = v.p.parts;
  legs[0].rotation.x = Math.sin(v.phase) * 0.6 * k;
  legs[1].rotation.x = -Math.sin(v.phase) * 0.6 * k;
  arms[0].rotation.x = -Math.sin(v.phase) * armSwing * k;
  arms[1].rotation.x = Math.sin(v.phase) * armSwing * k;
  v.p.group.position.y = Math.abs(Math.sin(v.phase)) * 0.05 * k;
  return k;
}

function setHeld(v: PersonView, food: Food | null, make: (k: Food, scale: number) => THREE.Group) {
  if (food === v.held) return;
  if (v.food) { v.food.removeFromParent(); v.food = undefined; }
  v.held = food;
  if (food) { v.food = make(food, 1.3); v.p.parts.hand.add(v.food); }
}

/** Ink outlines only on people near the camera: far away they're a few pixels and cost draw calls. */
let INK_DISTANCE = 11;
/** Lower quality: outlines on people only very close (0 turns them off). */
export function setPeopleInkDistance(d: number) { INK_DISTANCE = d; }
function inkLod(v: PersonView, cam: THREE.Vector3) {
  const d = Math.hypot(v.x - cam.x, v.z - cam.z);
  const near = d < INK_DISTANCE;
  if (near !== v.inked) { v.inked = near; for (const sh of v.shells) sh.visible = near; }
  // Tiny face and costume details (nose, cheeks, badges) are a pixel or two from further away.
  const detail = d < INK_DISTANCE * 1.6 + 4;
  if (detail !== v.detailed) { v.detailed = detail; for (const m of v.details) m.visible = detail; }
}

export function createPeopleView(scene: THREE.Scene, style: Style, outline: Outline, sightRange: number, sightAngle: number) {
  const guests = new Map<number, PersonView>();
  const spare: PersonView[][] = [[], [], [], [], [], []], looks = new Map<PersonView, number>();
  // People get a soft blob shadow instead of real-time shadows: one draw each, instead of
  // drawing every limb a second time into the shadow map.
  const blobGeo = new THREE.CircleGeometry(0.38, 18).rotateX(-Math.PI / 2);
  const blobMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false });
  const make = (p: Person, fuse = false): PersonView => {
    if (fuse && style.id === "cel") fuseFigure(p.group, p.group.userData.long ? 7 : 3); else mergeStatic(p.group);
    p.group.traverse((o) => { o.castShadow = false; });
    outline(p.group);
    const blob = new THREE.Mesh(blobGeo, blobMat);
    blob.position.y = 0.03; blob.renderOrder = 1;
    p.group.add(blob);
    p.group.userData.blob = blob;
    if (!p.group.name) p.group.name = "person";
    scene.add(p.group);
    const shells: THREE.Object3D[] = [];
    p.group.traverse((o) => { if (o.userData.outline) shells.push(o); });
    const details: THREE.Object3D[] = [];
    p.group.traverse((o) => {
      const me = o as THREE.Mesh;
      if (!me.isMesh || !me.userData.noOutline || me === blob || (me.material as THREE.MeshBasicMaterial).map) return;
      me.geometry.computeBoundingSphere();
      if (me.geometry.boundingSphere!.radius * Math.max(me.scale.x, me.scale.y, me.scale.z) < 0.07) details.push(me);
    });
    return { p, x: 0, z: 0, facing: 0, phase: Math.random() * 6, speed: 0, held: null, blinkAt: Math.random() * 4, shells, inked: true, details, detailed: true };
  };
  // The two officers, each with a vision cone that lies on the ground (over the hills) and a "?" meter.
  const half = (sightAngle * Math.PI) / 360, RINGS = 6, SEGS = 24;
  const officers = [makeGuard(style), makeGuard2(style)].map((person) => {
    const v = make(person);
    v.p.parts.arms[1].rotation.x = 0; // the cast pose holds the flashlight up; they swing it now
    const local: [number, number][] = [[0, 0]];
    for (let r = 1; r <= RINGS; r++) for (let k = 0; k <= SEGS; k++) { const a = -half + (k / SEGS) * half * 2, rr = (r / RINGS) * sightRange; local.push([Math.cos(a) * rr, -Math.sin(a) * rr]); }
    const idx: number[] = [];
    for (let k = 0; k < SEGS; k++) idx.push(0, 1 + k, 2 + k);
    for (let r = 1; r < RINGS; r++) for (let k = 0; k < SEGS; k++) {
      const a = 1 + (r - 1) * (SEGS + 1) + k, b = a + SEGS + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(local.length * 3), 3));
    geo.setIndex(idx);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffe14a, transparent: true, opacity: 0.22, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, side: THREE.DoubleSide });
    const cone = new THREE.Mesh(geo, mat);
    cone.renderOrder = 2; cone.frustumCulled = false;
    scene.add(cone);
    // A bright rim so the cone's edge reads on the yellow plaza too.
    const rimIdx = [0, ...Array.from({ length: SEGS + 1 }, (_, k) => 1 + (RINGS - 1) * (SEGS + 1) + k), 0];
    const rimGeo = new THREE.BufferGeometry();
    rimGeo.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(rimIdx.length * 3), 3));
    const rim = new THREE.Line(rimGeo, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false }));
    rim.renderOrder = 3; rim.frustumCulled = false;
    scene.add(rim);
    const meter = sprite(meterTex(0), 0.9, 0.9);
    scene.add(meter);
    // A sack in the officer's hand while she waits for the animal-control van.
    const sack = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), style.material(0x9a7a4e));
    sack.scale.set(1, 1.15, 1); sack.visible = false;
    outline(sack);
    scene.add(sack);
    return { v, local, cone, mat, rim, rimIdx, meter, meterLevel: -1, hatHop: 0, wasChasing: false, sack };
  });
  /** Lay a cone on the ground: each vertex follows the hills under it. */
  function layCone(o: (typeof officers)[number], gx: number, gz: number, th: number, k = 1) {
    const c = Math.cos(th), sn = Math.sin(th), p = o.cone.geometry.attributes.position as THREE.BufferAttribute, rp = o.rim.geometry.attributes.position as THREE.BufferAttribute;
    o.local.forEach(([lx0, lz0], i) => { const lx = lx0 * k, lz = lz0 * k, wx = gx + lx * c + lz * sn, wz = gz - lx * sn + lz * c; p.setXYZ(i, wx, groundAt(wx, wz) + 0.05, wz); });
    p.needsUpdate = true;
    o.rimIdx.forEach((k, i) => rp.setXYZ(i, p.getX(k), p.getY(k) + 0.01, p.getZ(k)));
    rp.needsUpdate = true;
  }
  /** Lift a person onto the hills (after their animation set their height above the ground). */
  const lift = (v: PersonView) => { v.p.group.position.y += groundAt(v.x, v.z); };
  // Mr. Pembrook (with or without his hat) and the ride operator at the coaster entrance.
  const owner = make(makeOwner(style));
  const operator = make(makeOperator(style));
  operator.x = OPERATOR.x; operator.z = OPERATOR.z;
  // The cleanup crew, one model each in the order of CREW (sim/crew.ts).
  const crew = [makePat(style), makeMo(style), makeGus(style), makeInes(style)].map((p) => make(p, true));
  const carts = CREW.map((c) => { if (!c.cart) return null; const g = makeCart(style); if (style.id === "cel") fuseFigure(g, 2); else mergeStatic(g); outline(g); g.name = "cart"; scene.add(g); return g; });
  // Speech bubbles: Pembrook, the operator, the ticket clerk, and kids remarking on the weird man.
  const bubble = () => { const b = sprite(sayTex("…", false).tex, 1, 0.3); b.visible = false; scene.add(b); return b; };
  const bubbles = { owner: bubble(), operator: bubble(), clerk: bubble(), staff: bubble() };
  // Officers talk too (render only, from what they're doing): a line each time their mode changes.
  const LINES: Record<string, string[]> = {
    chase: ["HEY! YOU!", "Stop right there!", "Not again!", "Come back here!"],
    bag: ["Gotcha!", "In the sack!", "Animal control, please!"],
    search: ["Where'd it go?", "Huh?", "I saw something…"],
    slip: ["WHOA!", "My back!"],
    snack: ["Ooh, a corn dog!", "Just one bite…"],
    investigate: ["What was that?", "Hmm?"],
    bear: ["BEAR!!", "Everybody stay calm!", "Who let Bruno out?!"],
    penguins: ["Penguins?!", "Back to the zoo, you lot!", "Aww… I mean, HEY!"],
    cotton: ["I'm STUCK!", "Ugh, so sticky!", "Get me outta this!"],
    gaze: ["Ooooh!", "Aaaah!", "Pretty…"],
    dunk: ["Step right up!", "Can't hit me!", "Three throws a dollar!"],
    fart: ["Pee-YEW!", "What IS that?!", "Nope. Nope."],
    squirt: ["My eyes!", "BLEH!"],
    hit: ["OW! Who threw that?!", "Hey!"],
    brawl: ["Break it up!", "Settle DOWN, folks!", "Hey! Hands off!"],
  };
  const crewTalk = crew.map(() => bubble());
  const guardTalk = [0, 1].map(() => ({ b: bubble(), mode: "", cue: "", until: 0, n: 0 }));
  // Bubbles grow with distance from the camera so their text stays readable on a phone.
  let camPos = new THREE.Vector3();
  const bubbleH = (x: number, y: number, z: number, base: number) => Math.max(base, Math.hypot(x - camPos.x, y - camPos.y, z - camPos.z) * 0.055);
  const showLine = (b: THREE.Sprite, text: string, x: number, y: number, z: number, red = /RACCOON|HAT/.test(text)) => {
    const c = sayTex(text, red);
    if (b.material.map !== c.tex) { b.material.map = c.tex; b.material.needsUpdate = true; }
    const h = bubbleH(x, y, z, 0.55) * c.tall;
    b.scale.set(h * c.aspect, h, 1);
    b.position.set(x, y, z);
    b.visible = true;
  };
  const weird = new Map<number, THREE.Sprite>();
  const moodB: THREE.Sprite[] = []; // hungry / angry guests say so: a pool of four bubbles for the nearest few
  // A brawl at the food court: a tumbling cloud of dust with stars and an arm or two sticking out.
  const brawlCloud = new THREE.Group(); brawlCloud.visible = false; scene.add(brawlCloud);
  { const dust = new THREE.MeshBasicMaterial({ color: 0xe8dcc2 }); for (let i = 0; i < 9; i++) { const p = new THREE.Mesh(new THREE.IcosahedronGeometry(0.45 + (i % 3) * 0.15, 0), dust); p.position.set(Math.cos(i * 0.7) * 0.8, 0.5 + (i % 4) * 0.3, Math.sin(i * 0.7) * 0.8); brawlCloud.add(p); }
    const star = new THREE.MeshBasicMaterial({ color: 0xffd84a }); for (let i = 0; i < 4; i++) { const st = new THREE.Mesh(new THREE.OctahedronGeometry(0.12, 0), star); st.position.set(Math.cos(i * 1.6) * 1.1, 1.6, Math.sin(i * 1.6) * 1.1); brawlCloud.add(st); }
    const arm = new THREE.MeshBasicMaterial({ color: 0xe0ac69 }); for (let i = 0; i < 3; i++) { const a = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.7, 6), arm); a.position.set(Math.cos(i * 2.1) * 1.0, 0.9, Math.sin(i * 2.1) * 1.0); a.rotation.z = 1.2; a.rotation.y = i * 2.1; brawlCloud.add(a); } }
  // Coins glinting in the fountain's top basin until someone makes a wish.
  const basinCoins = new THREE.Group();
  for (let i = 0; i < 7; i++) {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.02, 10), style.material("gold"));
    c.position.set(Math.cos(i * 2.3) * 0.55, 2.17, Math.sin(i * 1.7) * 0.55); // around the fountain's centre (the group sits there)
    c.rotation.x = (i % 3) * 0.2;
    basinCoins.add(c);
  }
  scene.add(basinCoins);
  basinCoins.position.set(FOUNTAIN.x, groundAt(FOUNTAIN.x, FOUNTAIN.z), FOUNTAIN.z);
  const hangingCoat = makeHangingCoat(style);
  outline(hangingCoat);
  hangingCoat.visible = false;
  scene.add(hangingCoat);



  // Food lying around or flying, by item id.
  const items = new Map<number, THREE.Group>();
  // One built model per food kind; every copy shares its geometry and materials, so nothing leaks.
  const protos = new Map<string, THREE.Group>();
  const food = (kind: Thing, scale: number) => {
    const key = kind + scale;
    let pr = protos.get(key);
    if (!pr) { pr = makeThing(style, kind); mergeStatic(pr); pr.scale.setScalar(scale); outline(pr); protos.set(key, pr); }
    return pr.clone();
  };
  // Coin bursts.
  const coins: { m: THREE.Mesh; vx: number; vy: number; vz: number; age: number }[] = [];
  const coinGeo = new THREE.CylinderGeometry(0.09, 0.09, 0.02, 12);
  const coinMat = style.material("gold");
  let lastCoinPops = 0;

  const calm = new THREE.Color(0xffe14a), alarm = new THREE.Color(0xff3b2a);

  return {
    /** full: the guests to draw as full models (the rest of the crowd is drawn in batches); all of them if not given. */
    update(s: GameState, dt: number, t: number, cam: THREE.Vector3, full?: Set<number>) {
      const w = s.w;
      camPos = cam;
      // ---- guests ----
      // Crowd guests come and go (they wake near a raccoon and go back to sleep): reuse their models.
      const seen = new Set<number>();
      for (const gu of w.guests) {
        if (full && !full.has(gu.id)) continue;
        seen.add(gu.id);
        let v = guests.get(gu.id);
        if (!v) { v = spare[gu.look % 6].pop() ?? make(makeGuestLook(style, gu.look)); v.p.group.visible = true; v.x = gu.x; v.z = gu.z; v.facing = gu.facing; looks.set(v, gu.look % 6); guests.set(gu.id, v); }
        place(v, gu.x, gu.z, gu.facing, dt);
        drawGuest(v, gu, dt, t, s.t.ticksPerSecond);
        groundBlob(v);
        lift(v);
        inkLod(v, cam);
        setHeld(v, gu.food, food);
      }
      for (const [id, v] of guests) if (!seen.has(id)) { v.p.group.visible = false; setHeld(v, null, food); spare[looks.get(v) ?? 0].push(v); guests.delete(id); const b = weird.get(id); if (b) { scene.remove(b); b.material.dispose(); weird.delete(id); } }
      // ---- the officers ----
      w.guards.forEach((g, gi) => {
        const o = officers[gi], guard = o.v;
        place(guard, g.x, g.z, g.facing, dt);
        const talk = guardTalk[gi];
        const cue = g.mode === "investigate" || g.mode === "slip" ? g.cue ?? "" : "";
        if (g.mode !== talk.mode || cue !== talk.cue) {
          talk.cue = cue;
          const lines = LINES[cue || g.mode];
          if (lines && !(g.mode === "investigate" && talk.mode === "chase")) { talk.n++; talk.until = t + (g.mode === "bag" ? 2.2 : 1.6); talk.b.userData.line = lines[(talk.n + gi) % lines.length]; }
          talk.mode = g.mode;
        }
        if (t < talk.until && talk.b.userData.line) showLine(talk.b, talk.b.userData.line, g.x, groundAt(g.x, g.z) + guard.p.height + 0.75, g.z, g.mode === "chase" || g.mode === "bag");
        else talk.b.visible = false;
        const p = guard.p, { arms, head } = p.parts;
        const sus = Math.max(g.sus[0], g.sus[1]);
        if (g.mode === "chase" && !o.wasChasing) o.hatHop = 0.5;
        o.wasChasing = g.mode === "chase";
        head.rotation.y = g.look;
        head.rotation.x = 0;
        guard.p.group.rotation.x = 0;
        const atTank = g.mode === "dunk" && (w.fest?.duty === "seated" || w.fest?.duty === "wet");
        if (atTank) {
          // On the dunk tank's plank, waving at the crowd; or up to the chest in the water, spluttering.
          guard.speed = 0;
          const wet = w.fest.duty === "wet";
          guard.p.group.position.y = wet ? 0.0 : FEST.tank.seatY - 0.62;
          guard.p.group.rotation.x = wet ? 0 : -0.15;
          arms[0].rotation.x = wet ? -2.9 + Math.sin(t * 9) * 0.3 : -0.3; arms[1].rotation.x = wet ? -2.9 - Math.sin(t * 9) * 0.3 : -2.6 + Math.sin(t * 6) * 0.5;
          p.setFace(wet ? "shock" : "happy");
        } else if (g.mode === "gaze") {
          // Staring up at the fireworks, mouth open.
          guard.speed = 0; guard.p.group.position.y = 0;
          head.rotation.x = -0.55; arms[0].rotation.x = arms[1].rotation.x = 0;
          p.setFace("shock");
        } else if (g.mode === "slip" && g.cue === "cotton") {
          // Stuck fast in the cotton candy, flailing.
          guard.speed = 0; guard.p.group.position.y = 0;
          arms[0].rotation.x = -2.4 + Math.sin(t * 7) * 0.5; arms[1].rotation.x = -2.4 - Math.sin(t * 7) * 0.5;
          p.setFace("shock");
        } else if (g.mode === "slip") {
          // Flat on her back in the ice cream.
          guard.p.group.rotation.x = -1.45; guard.p.group.position.y = 0.25;
          arms[0].rotation.x = arms[1].rotation.x = -2.8;
          p.setFace("shock");
        } else if (g.mode === "snack" && g.timer > 0) {
          // Munching the corn dog, oblivious.
          guard.speed = 0;
          arms[1].rotation.x = -2.2 + Math.sin(t * 8) * 0.15; arms[0].rotation.x = -0.3; // corn dog in the hand, up to her mouth
          guard.p.group.position.y = 0;
          p.setFace((t * 3) % 1 < 0.5 ? "chew" : "happy");
        } else if (g.mode === "snack") {
          walkCycle(guard, dt, 12, 0.6);
          p.setFace("happy");
        } else if (g.mode === "chase") {
          walkCycle(guard, dt, 16, 1.1);
          arms[0].rotation.x = -0.4 + Math.sin(guard.phase) * 0.9; arms[1].rotation.x = -0.4 - Math.sin(guard.phase) * 0.9;
          p.setFace("yell");
        } else if (g.mode === "bag") {
          // Holding up the sack, radioing for the van.
          guard.speed = 0; guard.p.group.position.y = 0;
          arms[0].rotation.x = -1.5; arms[1].rotation.x = -2.6 + Math.sin(t * 5) * 0.1;
          p.setFace("happy");
        } else {
          const tip = w.messes.list.length > 0 && tiptoeing(w, g, s.t); // through the ketchup, second time round: high steps, arms out
          walkCycle(guard, dt, tip ? 11 : 8.5, tip ? 0.1 : 0.45);
          arms[0].rotation.z = tip ? -1.1 : -0.12; arms[1].rotation.z = tip ? 1.1 : 0.12;
          if (tip) guard.p.group.position.y += 0.06;
          p.setFace(sus > 0.25 ? "squint" : (t + 1.3 + gi) % 3.7 < 0.13 ? "blink" : "normal");
        }
        setHeld(guard, g.mode === "snack" && g.timer > 0 ? "corndog" : null, food);
        groundBlob(guard);
        lift(guard);
        if (p.parts.hat) { o.hatHop = Math.max(0, o.hatHop - dt); p.parts.hat.position.y = Math.sin((o.hatHop / 0.5) * Math.PI) * 0.25; }
        o.cone.visible = o.rim.visible = g.mode !== "bag" && g.mode !== "slip" && g.mode !== "gaze" && g.mode !== "dunk" && g.mode !== "brawl" && !(g.mode === "snack" && g.timer > 0);
        if (o.cone.visible) layCone(o, guard.x, guard.z, guard.facing + g.look - Math.PI / 2, w.dark ? s.t.guard_dark_sight_range / sightRange : 1); // shorter on a dark night
        o.mat.color.copy(calm).lerp(alarm, g.mode === "chase" ? 1 : sus * 0.8);
        o.mat.opacity = g.mode === "chase" ? 0.3 : 0.18 + sus * 0.12;
        const level = g.mode === "chase" ? 11 : sus > 0.04 ? Math.round(sus * 10) : -1;
        o.meter.visible = level >= 0;
        if (level >= 0 && level !== o.meterLevel) { o.meter.material.map = meterTex(level); o.meterLevel = level; }
        o.meter.position.set(guard.x, guard.p.group.position.y + p.height + 0.55 + Math.sin(t * 6) * 0.04, guard.z);
        o.sack.visible = g.mode === "bag";
        if (o.sack.visible) { const r = s.raccoons[g.target]; o.sack.position.set(r.x, r.y + groundAt(r.x, r.z) + 0.15 + Math.sin(t * 14) * 0.03, r.z); o.sack.rotation.z = Math.sin(t * 9) * 0.25; }
      });

      // ---- Mr. Pembrook ----
      const o = w.owner;
      place(owner, o.x, o.z, o.facing, dt);
      {
        const op = owner.p, { arms } = op.parts;
        if (op.parts.hat) op.parts.hat.visible = o.hat;
        arms[0].rotation.z = 0.12; arms[1].rotation.z = -0.12;
        if (o.mode === "shocked") {
          owner.p.group.position.y = 0.1;
          arms[0].rotation.x = arms[1].rotation.x = -2.6; // hands to his (bare) head
          op.setFace("shock");
        } else if (o.mode === "chasehat" || o.mode === "follow") {
          walkCycle(owner, dt, 13, 0.9);
          arms[0].rotation.x = -1.2 + Math.sin(owner.phase) * 0.5; // reaching for it
          op.setFace("yell");
        } else if (o.mode === "lured" && Math.hypot(o.x - o.tx, o.z - o.tz) < 0.3) {
          owner.speed *= 0.8; walkCycle(owner, dt, 8, 0.3);
          arms[1].rotation.x = -0.25; arms[0].rotation.x = -1.0; // shaking a fist
          arms[0].rotation.z = 0.4 + Math.sin(t * 12) * 0.15;
          op.setFace("squint");
        } else {
          walkCycle(owner, dt, 7, 0.35);
          arms[1].rotation.x = -0.25; // cane
          op.setFace(o.mode === "sulk" ? "squint" : (t + 2.1) % 4.4 < 0.13 ? "blink" : "normal");
        }
        groundBlob(owner);
        lift(owner);
        inkLod(owner, cam);
      }
      // ---- the ride operator ----
      {
        place(operator, OPERATOR.x, OPERATOR.z, w.finale >= 0 ? Math.PI : 0, dt);
        const { arms } = operator.p.parts;
        const busy = w.say.operator.until > s.tick;
        arms[1].rotation.x = w.finale >= 0 ? -2.6 + Math.sin(t * 10) * 0.3 : busy ? -1.4 : 0; // waves them off, or points at the sign
        arms[1].rotation.z = w.finale >= 0 ? -0.3 : -0.12;
        operator.p.group.position.y = 0;
        operator.p.setFace(busy && /RACCOON/.test(w.say.operator.text) ? "yell" : busy ? "happy" : (t + 0.7) % 3.9 < 0.13 ? "blink" : "normal");
        groundBlob(operator);
        lift(operator);
        inkLod(operator, cam);
      }
      // ---- the cleanup crew ----
      w.crew.forEach((c, i) => {
        const v = crew[i]; if (!v) return;
        place(v, c.x, c.z, c.facing, dt);
        const p = v.p, tool = p.group.userData.tool as THREE.Object3D, push = p.group.userData.push as THREE.Object3D | undefined, still = v.speed < 0.25, sweep = c.mode === "work" || (c.mode === "pause" && c.job < 0 && !push);
        const cart = carts[i], smith = !!CREW[i].tools, pushing = !!push && (smith ? c.box === -1 && c.mode !== "work" : !c.cart);
        if (push) { push.visible = pushing; tool.visible = !pushing; }
        p.group.rotation.x = 0; p.parts.head.rotation.set(0, 0, 0); tool.rotation.set(0, 0, 0);
        if (c.mode === "slip") {
          p.group.rotation.x = -1.45; p.group.position.y = 0.25; tool.rotation.x = -1.1; // flat on their back, broom in the air
          for (const l of p.parts.legs) l.rotation.x = -0.5;
          p.setFace("shock");
        } else {
          walkCycle(v, dt, sweep ? 6 : 8.5, 0);
          if (smith && c.mode === "work") {
            // Bent over it, heaving on the spanner.
            const k = Math.sin(t * 5.2), up = w.messes.list.find((m) => m.id === c.job)?.kind === "balloons";
            if (p.group.userData.long) (p.group.userData.long as THREE.Object3D).visible = up;
            if (i === INES) { tool.rotation.x = up ? -0.12 + k * 0.1 : 0.95 + k * 0.22; p.parts.head.rotation.x = up ? -0.45 : 0.15; } // poking at the rail, or down at a drain or a box
            else { tool.rotation.x = 0.35 + k * 0.4; p.group.rotation.x = 0.16 + k * 0.05; p.parts.head.rotation.x = 0.2; }
          } else if (c.mode === "after") { tool.rotation.x = -1.7 + Math.sin(t * 11) * 0.25; p.setFace("yell"); // waving the spanner
          } else if (sweep) {
            // Long strokes from side to side, the whole body going with them.
            const k = Math.sin(t * (c.mode === "work" ? 5.2 : 3) + i); tool.rotation.y = k * 0.75; p.group.rotation.y += k * 0.22; p.parts.head.rotation.x = 0.28;
          } else if (!still) tool.rotation.x = -0.12; // carried just off the ground
          if (c.mode === "gaze") { p.parts.head.rotation.x = -0.6; p.setFace("shock"); }
          else if (c.mode === "look") p.setFace(c.job >= 0 ? "yell" : "squint");
          else if (c.mode !== "after") p.setFace(c.say.until > s.tick && c.job >= 0 ? "yell" : c.mode === "wait" ? "squint" : (t + 2.9 + i) % 4.1 < 0.13 ? "blink" : "normal");
        }
        if (cart) {
          (cart.userData.soap as THREE.Object3D).visible = c.soap;
          const x = c.cart ? c.cart.x : v.x + Math.sin(v.facing) * CART_AHEAD, z = c.cart ? c.cart.z : v.z + Math.cos(v.facing) * CART_AHEAD;
          cart.position.set(x, groundAt(x, z), z); cart.rotation.y = c.cart ? c.cart.facing : v.facing;
        }
        groundBlob(v); lift(v); inkLod(v, cam);
        if (c.say.until > s.tick && c.say.text) showLine(crewTalk[i], c.say.text, v.x, groundAt(v.x, v.z) + p.height + 0.7, v.z, false); else crewTalk[i].visible = false;
      });
      // ---- speech ----
      const speak = (who: keyof typeof bubbles, x: number, y: number, z: number) => {
        const line = w.say[who];
        if (line.until > s.tick && line.text) showLine(bubbles[who], line.text, x, y, z); else bubbles[who].visible = false;
      };
      speak("owner", owner.x, groundAt(owner.x, owner.z) + owner.p.height + 0.75, owner.z);
      speak("operator", OPERATOR.x, groundAt(OPERATOR.x, OPERATOR.z) + operator.p.height + 0.6, OPERATOR.z);
      { const [dx, dz] = BACKLOT.door; speak("staff", dx, groundAt(dx, dz) + 3.3, dz); } // a voice from behind the staff door
      speak("clerk", TICKET_WINDOW.x, groundAt(TICKET_WINDOW.x, TICKET_WINDOW.z) + 2.1, TICKET_WINDOW.z - 0.2);
      // Kids point at the weird man in the coat (a joke with no effect).
      const coat = w.stack?.coat ? s.raccoons[w.stack.bottom] : null;
      let oneKid = false; // one remark at a time
      for (const gu of w.guests) {
        const v = guests.get(gu.id); if (!v) continue;
        let b = weird.get(gu.id);
        const near = !oneKid && coat && gu.look === 3 && gu.startled === 0 && Math.hypot(gu.x - coat.x, gu.z - coat.z) < 4;
        if (near) oneKid = true;
        if (near && !b) { b = sprite(sayTex(gu.id % 2 ? "That man looks weird" : "Mommy, look at that man!", false).tex, 1, 0.3); const a = sayCache.get(gu.id % 2 ? "That man looks weird" : "Mommy, look at that man!")!.aspect; b.scale.set(0.45 * a, 0.45, 1); scene.add(b); weird.set(gu.id, b); }
        if (b) {
          b.visible = !!near;
          if (near) { b.position.set(v.x, groundAt(v.x, v.z) + v.p.height + 0.6, v.z); const h = bubbleH(v.x, v.p.height, v.z, 0.45); b.scale.set(h * (b.scale.x / b.scale.y), h, 1); }
        }
        if (near) { v.p.parts.arms[1].rotation.set(-1.55, 0, -0.12); v.p.group.rotation.y = Math.atan2(coat!.x - gu.x, coat!.z - gu.z); }
      }
      // Hungry and angry guests (the nearest few say so; angry ones shake their fists).
      { let shown = 0;
        for (const gu of w.guests) {
          const v = guests.get(gu.id); if (!v || gu.startled > 0) continue;
          const md = moodOf(w, gu, s.t); if (!md) continue;
          if (md === "angry") { const k = Math.sin(t * 14 + gu.id) * 0.25; v.p.parts.arms[0].rotation.set(-2.7 + k, 0, 0.2); v.p.parts.arms[1].rotation.set(-2.7 - k, 0, -0.2); }
          if (shown >= 4 || Math.hypot(v.x - camPos.x, v.z - camPos.z) > 20) continue;
          const b = moodB[shown] ?? (moodB[shown] = bubble()); shown++;
          const lines = md === "angry" ? ["GRRR!", "This is an OUTRAGE!", "I want a REFUND!", "Who ate all the snacks?!"] : ["I'm starving…", "Where's the food?", w.att.stock === 0 ? "Sold OUT?!" : "The food court's shut?!", "My tummy's rumbling…"];
          showLine(b, lines[gu.id % lines.length], v.x, groundAt(v.x, v.z) + v.p.height + 0.6, v.z, md === "angry");
        }
        for (let i = shown; i < moodB.length; i++) moodB[i].visible = false; }
      { const br = w.moods?.brawl; brawlCloud.visible = !!br;
        if (br) { brawlCloud.position.set(br.x, groundAt(br.x, br.z), br.z); brawlCloud.rotation.y = t * 3; brawlCloud.children.forEach((c, i) => { c.position.y = (i < 9 ? 0.5 + (i % 4) * 0.3 : i < 13 ? 1.6 : 0.9) /* children: 9 dust puffs, 4 stars, 3 arms */ + Math.abs(Math.sin(t * 9 + i)) * 0.25; }); } }
      basinCoins.visible = w.pranks.wish < 0;
      if (basinCoins.visible) basinCoins.rotation.y = Math.sin(t * 0.5) * 0.1;

      // ---- food in the world ----
      const alive = new Set<number>();
      let coatOnHook = false;
      for (const it of w.items) {
        // The coat on its hook is drawn hanging, not lying about.
        if (it.kind === "coat" && !it.flying && Math.hypot(it.x - COAT_HOOK.x, it.z - COAT_HOOK.z) < 0.05 && it.y > 0.5) {
          coatOnHook = true;
          hangingCoat.position.set(COAT_HOOK.x, groundAt(COAT_HOOK.x, COAT_HOOK.z) + COAT_HOOK.y + 0.3, COAT_HOOK.z);
          hangingCoat.rotation.z = Math.sin(t * 1.3) * 0.04;
          continue;
        }
        alive.add(it.id);
        let m = items.get(it.id);
        const fresh = !m;
        if (!m) { m = food(it.kind, it.kind === "hat" ? 1.8 : it.kind === "coat" ? 1.3 : 1.6); scene.add(m); items.set(it.id, m); }
        // On the guest phone items arrive 20 times a second: glide between snapshots.
        const gy = groundAt(it.x, it.z);
        if (fresh || !s.remoteWorld) m.position.set(it.x, gy + it.y + (it.flying ? 0 : 0.06), it.z);
        else m.position.lerp(new THREE.Vector3(it.x, gy + it.y + (it.flying ? 0 : 0.06), it.z), Math.min(1, dt * 18));
        if (it.flying) { m.rotation.x += dt * 9; m.rotation.z += dt * 5; }
        else if (it.kind === "toolbox" || it.kind === "duck" || it.kind === "soap") { m.rotation.set(0, (it.id * 1.3) % 6, 0); m.position.y = gy + it.y + 0.01; } // the right way up
        else if (it.kind === "hat" || it.kind === "coat") { m.rotation.set(0, Math.atan2(it.x - CAROUSEL.x, it.z - CAROUSEL.z), 0); m.position.y = gy + it.y + 0.01; } // sits upright (the hat rides the carousel)
        else { m.rotation.set(Math.PI / 2, 0, (it.id * 1.3) % 6); m.position.y = gy + it.y + 0.07 + Math.abs(Math.sin(t * 3 + it.id)) * 0.04; } // lying down, with a little bob so it reads as a pickup
      }
      hangingCoat.visible = coatOnHook;
      for (const [id, m] of items) if (!alive.has(id)) { m.removeFromParent(); items.delete(id); }

      // ---- coin bursts when a prank pays out ----
      if (w.ev.coinPops > lastCoinPops) {
        lastCoinPops = w.ev.coinPops;
        const who = s.raccoons[w.payBy] ?? s.raccoons.find((r) => r.holding) ?? s.raccoons[0];
        for (let i = 0; i < 12; i++) {
          const m = new THREE.Mesh(coinGeo, coinMat);
          m.position.set(who.x, groundAt(who.x, who.z) + who.y + 0.6, who.z);
          scene.add(m);
          const a = (i / 12) * Math.PI * 2;
          coins.push({ m, vx: Math.cos(a) * 1.6, vy: 4 + (i % 3), vz: Math.sin(a) * 1.6, age: 0 });
        }
      }
      for (let i = coins.length - 1; i >= 0; i--) {
        const c = coins[i];
        c.age += dt; c.vy -= 12 * dt;
        c.m.position.x += c.vx * dt; c.m.position.y += c.vy * dt; c.m.position.z += c.vz * dt;
        c.m.rotation.x += dt * 10;
        if (c.age > 1.1) { c.m.removeFromParent(); coins.splice(i, 1); }
      }
    },
  };

  function drawGuest(v: PersonView, gu: Guest, dt: number, t: number, tps: number) {
    const p = v.p, { arms, head } = p.parts;
    head.rotation.set(0, 0, 0); p.group.rotation.order = "YXZ"; p.group.rotation.x = 0;
    if (p.parts.hat) p.parts.hat.visible = !gu.bare;
    if (gu.startled > SPRAWL * tps) {
      // Flat out: feet from under them, arms and legs in the air.
      const k = Math.min(1, (SLIP * tps - gu.startled) / (0.3 * tps)), up = Math.sin(k * Math.PI) * 0.45;
      p.group.rotation.x = -1.5 * k; p.group.position.y = 0.18 * k + up;
      arms[0].rotation.set(-2.6 + Math.sin(t * 13) * 0.4, 0, 0.7); arms[1].rotation.set(-2.6 + Math.cos(t * 12) * 0.4, 0, -0.7);
      p.parts.legs.forEach((l, i) => (l.rotation.x = k < 1 ? -1.2 : -0.5 + Math.sin(t * 11 + i * 3) * 0.35));
      p.setFace("shock");
    } else if (gu.goT && (gu.goV ?? 0) > 1.5) {
      // Clearing off, holding their nose.
      walkCycle(v, dt, 13, 0.8); arms[1].rotation.set(-2.35, 0, 0.5); arms[0].rotation.set(-0.4, 0, 0.9); p.setFace("yell");
    } else if (gu.startled > 0) {
      // Jump with arms up, face frozen in horror.
      const k = 1 - gu.startled / (0.8 * tps);
      p.group.position.y = Math.sin(Math.min(1, k * 1.6) * Math.PI) * 0.35;
      arms[0].rotation.x = arms[1].rotation.x = -2.7;
      arms[0].rotation.z = 0.5; arms[1].rotation.z = -0.5;
      p.parts.legs.forEach((l) => (l.rotation.x = 0));
      p.setFace("shock");
    } else if (gu.pointing > 0) {
      arms[0].rotation.set(0.2, 0, 0.12);
      arms[1].rotation.set(-1.55, 0, -0.12);
      p.parts.legs.forEach((l) => (l.rotation.x = 0));
      p.group.position.y = Math.abs(Math.sin(t * 9)) * 0.03;
      p.setFace("yell");
    } else {
      arms[0].rotation.z = 0.12; arms[1].rotation.z = -0.12;
      walkCycle(v, dt, 8, 0.5);
      if (gu.food) {
        // Food up near the mouth now and then for a bite.
        const bite = (t + gu.id * 0.9) % 4 < 0.6;
        arms[1].rotation.x = bite ? -2.3 : -1.1;
        p.setFace(bite ? "chew" : "happy");
      } else p.setFace((t + v.blinkAt) % 4.2 < 0.13 ? "blink" : "normal");
    }
    // "RACCOON!" bubble while pointing.
    if (gu.pointing > 0 && gu.startled === 0) {
      if (!v.bubble) { v.bubble = sprite(raccoonBubble(), 1.5, 0.66); scene.add(v.bubble); }
      v.bubble.visible = true;
      v.bubble.position.set(v.x, groundAt(v.x, v.z) + p.height + 0.55, v.z);
    } else if (v.bubble) v.bubble.visible = false;
  }
}
