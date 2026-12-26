// Draws the loose things (sim/props.ts): every bin, sign, stroller, cart and crate, how they teeter, topple, roll and burst, and what
// spills out. Each corner of the park is fused into one mesh whose parts move on their own (merge.ts fuseFigure), so eighty things cost
// a handful of draws. Everything about a tumble is worked out here from where the sim says the thing is. Render only.
import * as THREE from "three";
import type { GameState } from "../sim/state";
import { AWAY, BUNCH, DOWN, FX, GONE, KINDS, LOOSE, MOVING, type Prop, type PropKind, SPOTS, WHIZZ } from "../sim/props";
import { inkOutlines } from "../assets/cel";
import { fuseFigure } from "./merge";
import { groundAt } from "./terrain";
import type { Style } from "./styles";

/** Notices when a thing is messed with, knocks into something or comes to rest, for the sounds and the puffs of dust. */
export function watchProps() {
  const seen = new Map<number, { start: number; st: number; n: number; v: number }>(); let primed = false;
  return (s: GameState): { p: Prop; what: "start" | "knock" | "rest" }[] => {
    const out: { p: Prop; what: "start" | "knock" | "rest" }[] = [], here = new Set<number>();
    for (const p of s.w.props) {
      here.add(p.id); const start = s.tick - p.t, v = Math.hypot(p.vx, p.vz), o = seen.get(p.id);
      const again = !o || (p.st !== DOWN && p.st !== AWAY ? Math.abs(start - o.start) > 6 : p.n !== o.n);
      if (again) out.push({ p, what: "start" });
      else if (o.st === MOVING && p.st === MOVING && o.v - v > 0.7) out.push({ p, what: "knock" });
      else if (o.st === MOVING && p.st === DOWN) out.push({ p, what: "rest" });
      seen.set(p.id, { start, st: p.st, n: p.n, v });
    }
    for (const id of seen.keys()) if (!here.has(id)) seen.delete(id);
    if (!primed) { primed = true; return []; }
    return out;
  };
}

const RED = 0xe5303a, CREAM = 0xfff6e2, YELLOW = 0xffcf33, GREEN = 0x1f8f6a, DARK = 0x2b2733, WOOD = 0xb9793f, BLUE = 0x2f7ff0, PINK = 0xff6fb5, TEAL = 0x2bb7b0, SOIL = 0x5e3b22, LEAF = 0x46a83c, METAL = 0xc9d3dc;
const HUES = [0xf0322c, 0xffcf1a, 0xff5fae, 0x25b85a, 0x2f7ff0, 0xff8a1f, 0x9a4fe0];
type Part = (geo: THREE.BufferGeometry, color: number, x: number, y: number, z: number, to?: THREE.Object3D, turn?: [number, number, number]) => THREE.Mesh;
/** n: where it stands. b: what tips over (about its foot). core: what spins inside that. spill: what's strewn about once it's gone over. bits: anything else that moves. */
type Model = { n: THREE.Group; b: THREE.Group; core: THREE.Group; spill: THREE.Group; bits: THREE.Object3D[] };
const cyl = (a: number, c: number, h: number, seg = 10) => new THREE.CylinderGeometry(a, c, h, seg), box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d), ball = (r: number, a = 9, c = 6) => new THREE.SphereGeometry(r, a, c);

function build(kind: PropKind, i: number, part: Part): Model {
  const n = new THREE.Group(), b = new THREE.Group(), core = new THREE.Group(), spill = new THREE.Group(), bits: THREE.Object3D[] = [], hue = HUES[i % HUES.length];
  n.add(b, spill); b.add(core); const p: Part = (g, c, x, y, z, to = core, t) => part(g, c, x, y, z, to, t);
  const node = (x: number, y: number, z: number, to: THREE.Object3D = core) => { const g = new THREE.Group(); g.position.set(x, y, z); to.add(g); bits.push(g); return g; };
  switch (kind) {
    case "trashcan":
      p(cyl(0.3, 0.25, 0.72), GREEN, 0, 0.36, 0); p(cyl(0.305, 0.29, 0.13), CREAM, 0, 0.42, 0); p(cyl(0.34, 0.34, 0.08), CREAM, 0, 0.74, 0); p(cyl(0.26, 0.26, 0.02), DARK, 0, 0.785, 0);
      for (const [x, z, c, r] of [[0.1, 0.75, RED, 0.3], [-0.35, 0.95, CREAM, 1.2], [0.42, 1.05, YELLOW, 2], [-0.1, 1.3, RED, 2.7], [0.2, 0.45, CREAM, 0.8]]) c === CREAM ? p(new THREE.IcosahedronGeometry(0.11, 0), c, x, 0.08, z, spill) : p(cyl(0.09, 0.065, 0.2, 8), c, x, 0.08, z, spill, [1.5, 0, r]);
      break;
    case "sign": // an A-board with a big arrow
      for (const s of [-1, 1]) p(box(0.62, 0.9, 0.05), s > 0 ? hue : DARK, 0, 0.44, s * 0.14, core, [s * -0.2, 0, 0]);
      p(box(0.5, 0.62, 0.02), CREAM, 0, 0.5, 0.165, core, [-0.2, 0, 0]); p(box(0.3, 0.1, 0.02), RED, -0.03, 0.5, 0.182, core, [-0.2, 0, 0]); p(cyl(0.13, 0.13, 0.02, 3), RED, 0.15, 0.5, 0.182, core, [Math.PI / 2 - 0.2, 0, -Math.PI / 2]);
      break;
    case "pot":
      p(cyl(0.3, 0.2, 0.38), 0xd9683c, 0, 0.19, 0); p(cyl(0.33, 0.33, 0.09), 0xe98050, 0, 0.38, 0); p(cyl(0.27, 0.27, 0.02), SOIL, 0, 0.43, 0); p(ball(0.25), LEAF, 0, 0.55, 0);
      for (let k = 0; k < 6; k++) p(ball(0.085, 7, 5), k % 2 ? CREAM : hue, Math.sin(k * 1.05) * 0.2, 0.62 + (k % 3) * 0.06, Math.cos(k * 1.05) * 0.2);
      p(ball(0.42, 9, 5), SOIL, 0.02, 0, 0.62, spill).scale.set(1, 0.16, 1.2); for (let k = 0; k < 3; k++) p(ball(0.08, 7, 5), hue, -0.35 + k * 0.35, 0.07, 0.9 + (k % 2) * 0.25, spill);
      break;
    case "stroller": { // nobody in it but a teddy
      for (const sx of [-1, 1]) for (const z of [-0.26, 0.3]) { const w = node(sx * 0.24, 0.14, z); p(cyl(0.14, 0.14, 0.06), DARK, 0, 0, 0, w, [0, 0, Math.PI / 2]); p(cyl(0.05, 0.05, 0.07, 6), CREAM, 0, 0, 0, w, [0, 0, Math.PI / 2]); }
      p(box(0.42, 0.3, 0.62), hue, 0, 0.42, 0.02); p(new THREE.SphereGeometry(0.36, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), hue, 0, 0.56, 0.12, core, [0.7, 0, 0]).scale.set(0.72, 0.9, 1); p(box(0.36, 0.05, 0.3), CREAM, 0, 0.58, -0.05);
      for (const sx of [-1, 1]) p(cyl(0.02, 0.02, 0.62, 5), METAL, sx * 0.19, 0.72, -0.42, core, [-0.65, 0, 0]); p(cyl(0.03, 0.03, 0.44, 6), DARK, 0, 0.97, -0.6, core, [0, 0, Math.PI / 2]);
      const ted = node(0, 0.66, 0.0); p(ball(0.12), 0xb98650, 0, 0, 0, ted); p(ball(0.1), 0xb98650, 0, 0.16, 0, ted); for (const s of [-1, 1]) p(ball(0.04, 6, 4), 0xb98650, s * 0.08, 0.25, 0, ted);
      break;
    }
    case "hotdogcart": {
      p(box(0.86, 0.5, 0.82), RED, 0, 0.56, 0); for (let k = 0; k < 3; k++) p(box(0.12, 0.5, 0.84), CREAM, -0.28 + k * 0.28, 0.56, 0); p(box(0.94, 0.09, 0.9), CREAM, 0, 0.85, 0);
      for (const sx of [-1, 1]) for (const z of [-0.26, 0.26]) { const w = node(sx * 0.45, 0.2, z); p(cyl(0.2, 0.2, 0.07), DARK, 0, 0, 0, w, [0, 0, Math.PI / 2]); p(box(0.09, 0.3, 0.05), YELLOW, 0, 0, 0, w); p(box(0.09, 0.05, 0.3), YELLOW, 0, 0, 0, w); }
      p(cyl(0.03, 0.03, 0.8, 6), METAL, 0, 0.8, -0.62, core, [0, 0, Math.PI / 2]); for (const sx of [-1, 1]) p(cyl(0.022, 0.022, 0.28, 5), METAL, sx * 0.34, 0.78, -0.52, core, [1.3, 0, 0]);
      const dog = node(0, 0.98, 0.0); p(new THREE.CapsuleGeometry(0.13, 0.5, 3, 8), 0xe8b068, 0, 0, 0, dog, [0, 0, Math.PI / 2]); p(new THREE.CapsuleGeometry(0.08, 0.66, 3, 8), 0xc8452c, 0, 0.09, 0, dog, [0, 0, Math.PI / 2]); p(box(0.5, 0.03, 0.03), YELLOW, 0, 0.18, 0, dog);
      break;
    }
    case "balloon": { // one on a string, tied to a little weight
      p(cyl(0.12, 0.16, 0.14, 8), hue, 0, 0.07, 0, b); const s = node(0, 0, 0, b); p(cyl(0.012, 0.012, 1.1, 4), CREAM, 0, 0.68, 0, s); const a = node(0, 1.5, 0); p(ball(0.3, 12, 9), hue, 0, 0, 0, a).scale.set(1, 1.2, 1); p(new THREE.ConeGeometry(0.07, 0.1, 6), hue, 0, -0.4, 0, a);
      break;
    }
    case "bunch":
      p(cyl(0.3, 0.34, 0.12), YELLOW, 0, 0.06, 0, b); p(cyl(0.03, 0.03, 1.5, 6), CREAM, 0, 0.75, 0, b);
      for (let k = 0; k < BUNCH; k++) { const a = node(Math.sin(k * 2.4) * 0.38, 1.9 + (k % 3) * 0.34, Math.cos(k * 2.4) * 0.38); p(ball(0.27, 11, 8), HUES[k], 0, 0, 0, a).scale.set(1, 1.2, 1); p(cyl(0.01, 0.01, 0.75, 3), CREAM, -Math.sin(k * 2.4) * 0.17, -0.6, -Math.cos(k * 2.4) * 0.17, a, [-Math.cos(k * 2.4) * -0.5, 0, Math.sin(k * 2.4) * -0.5]); }
      break;
    case "cone": p(box(0.38, 0.05, 0.38), 0xff6a1a, 0, 0.025, 0); p(cyl(0.05, 0.16, 0.48), 0xff6a1a, 0, 0.28, 0); p(cyl(0.092, 0.118, 0.12), CREAM, 0, 0.32, 0); break;
    case "barrel": p(cyl(0.3, 0.3, 0.84, 12), WOOD, 0, 0.42, 0); p(cyl(0.355, 0.355, 0.34, 12), 0xc98a4c, 0, 0.42, 0); for (const y of [0.14, 0.7]) p(cyl(0.325, 0.325, 0.07, 12), DARK, 0, y, 0); p(cyl(0.25, 0.25, 0.03, 12), 0xe2ad6e, 0, 0.84, 0); break;
    case "ballbin": {
      for (let k = 0; k < 8; k++) p(box(0.05, 0.7, 0.05), BLUE, Math.sin(k * 0.785) * 0.4, 0.35, Math.cos(k * 0.785) * 0.4); for (const y of [0.05, 0.68]) p(new THREE.TorusGeometry(0.41, 0.04, 5, 14), CREAM, 0, y, 0, core, [Math.PI / 2, 0, 0]); p(cyl(0.38, 0.38, 0.03), DARK, 0, 0.04, 0);
      const full = node(0, 0, 0); for (let k = 0; k < 4; k++) p(ball(0.24), [RED, YELLOW, TEAL, PINK][k], Math.sin(k * 1.6) * 0.17, 0.42 + (k % 2) * 0.32, Math.cos(k * 1.6) * 0.17, full);
      break;
    }
    case "beachball": for (let k = 0; k < 6; k++) p(new THREE.SphereGeometry(0.3, 3, 8, (k * Math.PI) / 3, Math.PI / 3), k % 2 ? CREAM : [RED, BLUE, YELLOW][k >> 1], 0, 0, 0); break;
    case "gumball": {
      p(cyl(0.18, 0.26, 0.5), RED, 0, 0.25, 0); p(cyl(0.29, 0.22, 0.12), RED, 0, 0.55, 0); p(ball(0.32, 12, 9), 0xdff3ff, 0, 0.86, 0); p(cyl(0.15, 0.2, 0.08), RED, 0, 1.17, 0); p(box(0.14, 0.12, 0.06), METAL, 0, 0.42, 0.24);
      for (let k = 0; k < 14; k++) { const y = -0.18 + (k % 5) * 0.09, r = Math.sqrt(Math.max(0, 0.31 * 0.31 - y * y)); p(ball(0.075, 6, 4), HUES[k % 7], Math.sin(k * 2.4) * r, 0.86 + y, Math.cos(k * 2.4) * r); }
      break;
    }
    case "gumballs": for (let k = 0; k < 20; k++) { const r = 0.95 * Math.sqrt((k + 0.5) / 20); p(ball(0.085, 6, 5), HUES[k % 7], Math.sin(k * 2.4) * r, 0.075, Math.cos(k * 2.4) * r); } break;
    case "splat": p(ball(0.5, 12, 4), 0xe0141e, 0, 0, 0).scale.set(1, 0.09, 1.15); for (let k = 0; k < 6; k++) p(ball(0.13, 7, 4), 0xe0141e, Math.sin(k * 1.1) * 0.62, 0, Math.cos(k * 1.1) * 0.66).scale.set(1, 0.2, 1); p(ball(0.16, 7, 4), 0xff6a6a, -0.12, 0.035, 0.1).scale.set(1, 0.08, 0.5); break;
    case "fart": for (let k = 0; k < 9; k++) { const g = node(0, 0, 0); p(new THREE.IcosahedronGeometry(0.3 + (k % 3) * 0.06, 1), [0xa6d84a, 0x8cc63a, 0xc4e870][k % 3], 0, 0, 0, g); } break;
    case "water": for (let k = 0; k < 11; k++) { const g = node(0, 0, 0); p(ball(0.1 + (k % 3) * 0.035, 7, 5), k % 3 ? 0x5ab0ff : 0xe6f6ff, 0, 0, 0, g).scale.set(0.85, 1.25, 0.85); } break;
    case "cards": // a rack of postcards
      p(cyl(0.24, 0.28, 0.06), DARK, 0, 0.03, 0, b); p(cyl(0.03, 0.03, 1.5, 6), METAL, 0, 0.75, 0, b); for (let y = 0; y < 4; y++) for (let k = 0; k < 4; k++) p(box(0.26, 0.24, 0.05), [CREAM, hue, YELLOW, TEAL][(k + y) % 4], Math.sin(k * 1.571) * 0.17, 0.5 + y * 0.29, Math.cos(k * 1.571) * 0.17, core, [0, k * 1.571, 0]);
      for (let k = 0; k < 7; k++) p(box(0.2, 0.02, 0.15), [CREAM, hue, YELLOW, TEAL][k % 4], Math.sin(k * 2.4) * (0.5 + k * 0.07), 0.02, Math.cos(k * 2.4) * (0.5 + k * 0.07), spill, [0, k, 0]);
      break;
    case "suitcase": {
      p(box(0.46, 0.55, 0.13), hue, 0, 0.36, -0.07); const lid = node(0, 0.08, 0.0); p(box(0.46, 0.55, 0.13), hue, 0, 0.28, 0.065, lid); p(box(0.47, 0.06, 0.14), CREAM, 0, 0.28, 0.066, lid); for (const s of [-1, 1]) p(cyl(0.05, 0.05, 0.05, 6), DARK, s * 0.17, 0.05, 0, core, [0, 0, Math.PI / 2]);
      p(box(0.2, 0.05, 0.05), DARK, 0, 0.71, 0); for (const s of [-1, 1]) p(box(0.03, 0.1, 0.04), DARK, s * 0.09, 0.67, 0);
      for (const [x, z, c, w] of [[0.35, 0.5, PINK, 0.3], [-0.4, 0.55, YELLOW, 0.26], [0, 0.95, BLUE, 0.34], [-0.55, 0, CREAM, 0.2], [0.55, 0.05, RED, 0.22]]) p(box(w, 0.05, 0.24), c, x, 0.03, z, spill, [0, x * 4, 0]);
      break;
    }
    case "boxes": for (let k = 0; k < 3; k++) { const s = 0.62 - k * 0.1, g = node(0, [0, 0.52, 0.94][k], 0, b); p(box(s, [0.52, 0.42, 0.36][k], s), [BLUE, PINK, YELLOW][(k + i) % 3], 0, [0.26, 0.21, 0.18][k], 0, g, [0, k * 0.35, 0]); p(box(s + 0.02, [0.525, 0.425, 0.365][k], 0.1), CREAM, 0, [0.26, 0.21, 0.18][k], 0, g, [0, k * 0.35, 0]); } break;
    case "crate": p(box(0.8, 0.77, 0.8), WOOD, 0, 0.42, 0); for (const y of [0.06, 0.79]) p(box(0.9, 0.12, 0.9), 0xd9a05c, 0, y, 0); for (const x of [-1, 1]) for (const z of [-1, 1]) p(box(0.12, 0.7, 0.12), 0xd9a05c, x * 0.39, 0.42, z * 0.39); for (const z of [-1, 1]) p(box(0.09, 0.86, 0.04), 0xd9a05c, 0, 0.42, z * 0.41, core, [0, 0, 0.75]); break;
    case "bench": for (let k = 0; k < 3; k++) p(box(2, 0.07, 0.2), WOOD, 0, 0.465, -0.235 + k * 0.235); for (const s of [-1, 1]) p(box(0.09, 0.43, 0.62), DARK, s * 0.82, 0.215, 0); for (const y of [0.66, 0.86]) p(box(2, 0.14, 0.06), WOOD, 0, y, -0.33); for (const s of [-1, 1]) p(box(0.07, 0.46, 0.05), DARK, s * 0.7, 0.7, -0.37); break;
    case "pigeons": for (let k = 0; k < 7; k++) { const r = 0.25 + (k % 3) * 0.3, g = node(Math.sin(k * 2.4) * r, 0, Math.cos(k * 2.4) * r); g.rotation.y = k * 1.9; const c = k % 3 ? 0x8b93a7 : 0xe9e4dc; p(ball(0.11, 8, 6), c, 0, 0.14, 0, g).scale.set(0.8, 0.85, 1.35); p(ball(0.065, 7, 5), k % 3 ? 0x4f7a86 : c, 0, 0.27, 0.11, g); p(new THREE.ConeGeometry(0.02, 0.06, 4), YELLOW, 0, 0.27, 0.19, g, [Math.PI / 2, 0, 0]); p(box(0.09, 0.02, 0.14), 0x5f667a, 0, 0.15, -0.19, g); const wing = new THREE.Group(); wing.position.y = 0.17; g.add(wing); p(box(0.42, 0.02, 0.13), c, 0, 0, 0, wing); } break;
  }
  return { n, b, core, spill, bits };
}

/** Falling over: slow to go, then all at once, a bounce or two, and still. 0 up, 1 down. */
const topple = (sec: number) => { const T = 0.34; if (sec <= 0) return 0; if (sec < T) return (sec / T) ** 2; const u = sec - T; return 1 - Math.abs(Math.sin(u * 11)) * 0.16 * Math.exp(-u * 6); };
const wobble = (sec: number, hz: number, decay: number) => Math.sin(sec * hz) * Math.exp(-sec * decay);
type View = Model & { id: number; kind: PropKind; x: number; z: number; a: number; roll: number; home: { x: number; z: number; a: number } | null; pop: number; was: boolean; on: boolean };

export function createPropsView(scene: THREE.Scene, style: Style) {
  const mats = new Map<number, THREE.Material>(), mat = (c: number) => { let m = mats.get(c); if (!m) mats.set(c, (m = style.material(c, { smooth: true }) as THREE.Material)); return m; };
  const part: Part = (geo, color, x, y, z, to, turn) => { const m = new THREE.Mesh(geo, mat(color)); m.position.set(x, y, z); if (turn) m.rotation.set(...turn); m.castShadow = m.receiveShadow = style.shadows; to!.add(m); return m; };
  const views = new Map<number, View>(), spare: View[] = [], regions: THREE.Group[] = [];
  const add = (root: THREE.Group, kind: PropKind, id: number, home: View["home"]) => { const v: View = { ...build(kind, id, part), id, kind, x: home?.x ?? 0, z: home?.z ?? 0, a: home?.a ?? 0, roll: 0, home, pop: 1, was: false, on: !!home }; v.b.rotation.order = "YXZ"; root.add(v.n); return v; };
  const finish = (root: THREE.Group, r: number) => { fuseFigure(root, r); if (style.outline !== null) inkOutlines(root, style.outline, 0.018); root.traverse((o) => { o.userData.noOutline = true; }); root.userData.noCull = true; scene.add(root); regions.push(root); };
  const mine = SPOTS.filter((q) => !KINDS[q.kind].fixed || q.kind === "pigeons");
  for (const [name, z0, z1] of [["gate", 24, 99], ["plaza", -7.1, 24], ["midway", -99, -7.1]] as const) {
    const root = new THREE.Group(), list = mine.filter((q) => q.z >= z0 && q.z < z1); root.name = `props:${name}`;
    const cx = list.reduce((a, q) => a + q.x, 0) / list.length, cz = list.reduce((a, q) => a + q.z, 0) / list.length; root.position.set(cx, 0, cz);
    for (const q of list) { const v = add(root, q.kind, q.id, q); v.n.position.set(q.x - cx, groundAt(q.x, q.z), q.z - cz); views.set(q.id, v); }
    finish(root, Math.max(...list.map((q) => Math.hypot(q.x - cx, q.z - cz))) + 8);
  }
  const loose = new THREE.Group(); loose.name = "props:loose";
  for (const [kind, n] of [["beachball", 6], ["gumballs", 3], ["splat", 5], ["fart", 2], ["water", 2]] as const) for (let i = 0; i < n; i++) spare.push(add(loose, kind, i, null));
  loose.traverse((o) => { o.castShadow = false; }); finish(loose, 60);

  return {
    update(s: GameState, dt: number, t: number) {
      const tps = s.t.ticksPerSecond, by = new Map(s.w.props.map((p) => [p.id, p]));
      for (const v of spare) if (v.on && !by.has(v.id)) v.on = false;
      for (const p of s.w.props) if (p.id >= LOOSE || p.kind === "water") { let v = spare.find((q) => q.on && q.id === p.id && q.kind === p.kind); if (!v && (v = spare.find((q) => !q.on && q.kind === p.kind))) Object.assign(v, { id: p.id, on: true, x: p.x, z: p.z, a: p.a, roll: 0 }); }
      loose.visible = spare.some((v) => v.on);
      for (const v of [...views.values(), ...spare]) {
        v.n.visible = v.on; if (!v.on) continue;
        const p = by.get(v.id), sec = p ? p.t / tps : 0, x = p?.x ?? v.home!.x, z = p?.z ?? v.home!.z, root = v.n.parent!.position;
        if (!p && v.was) { v.pop = 0; v.x = x; v.z = z; v.roll = 0; } v.was = !!p; // (put back: it pops up)
        v.pop = Math.min(1, v.pop + dt * 3.5);
        const x0 = v.x, z0 = v.z, k = Math.hypot(x - v.x, z - v.z) > 2 ? 1 : Math.min(1, dt * 22); v.x += (x - v.x) * k; v.z += (z - v.z) * k;
        const went = Math.hypot(v.x - x0, v.z - z0); if (!p || p.st === MOVING) v.roll += went;
        v.a = p && p.kind !== "bench" ? p.a : v.home?.a ?? v.a; if (v.kind === "bench") v.a = 0;
        v.n.position.set(v.x - root.x, groundAt(v.x, v.z), v.z - root.z);
        const sp = v.pop < 1 ? 0.55 + 0.45 * v.pop + Math.sin(v.pop * Math.PI) * 0.22 : 1; v.n.scale.set(1, 1, 1).multiplyScalar(sp);
        // Everything's the right way up unless something says otherwise.
        const { b, core } = v; b.position.set(0, 0, 0); b.rotation.set(0, v.a, 0); b.scale.set(1, 1, 1); core.position.set(0, 0, 0); core.rotation.set(0, 0, 0); v.spill.rotation.y = v.a; v.spill.visible = false; v.n.visible = !p || p.st !== GONE || p.kind === "balloon" || p.kind === "bunch";
        const idle = v.kind === "balloon" || v.kind === "bunch" || v.kind === "pigeons"; if (!p && !idle) continue;
        const st = p?.st ?? AWAY, down = st === DOWN, fell = down ? 1 : st === MOVING ? topple(sec) : 0;
        // Winding up: it leans back against the shove first.
        if (p && sec <= 0 && st === MOVING) { const u = 1 + (p.t / tps) / s.t.prop_wind_time; b.rotation.x = -0.2 * Math.sin(u * Math.PI); b.scale.set(1.06, 1 - 0.1 * Math.sin(u * Math.PI), 1.06); continue; }
        switch (v.kind) {
          case "trashcan": case "barrel": { // over on its side, then rolling along on it
            const r = v.kind === "barrel" ? 0.35 : 0.3; b.rotation.z = (fell * Math.PI) / 2; b.position.y = fell * r; core.position.y = 0; core.rotation.y = -v.roll / r; b.position.x = Math.cos(v.a) * fell * 0.35; b.position.z = -Math.sin(v.a) * fell * 0.35; v.spill.visible = v.kind === "trashcan" && fell > 0.9; break;
          }
          case "sign": b.rotation.x = fell * 1.42; b.position.y = fell * 0.05; break;
          case "pot": b.rotation.x = fell * 1.5; b.position.y = fell * 0.22; v.spill.visible = fell > 0.85; break;
          case "cone": if (st === MOVING) { b.rotation.x = v.roll * 4; b.position.y = 0.12 + Math.abs(Math.sin(sec * 9)) * 0.55 * Math.exp(-sec * 2.2); } else if (down) { b.rotation.x = Math.PI / 2; b.position.y = 0.16; } break;
          case "ballbin": b.rotation.x = fell * 1.5; b.position.y = fell * 0.36; v.bits[0].visible = fell < 0.6; break;
          case "beachball": { const v2 = Math.hypot(p!.vx, p!.vz); core.position.y = 0; b.position.y = 0.3 + (st === MOVING ? Math.abs(Math.sin(sec * 6)) * Math.min(0.9, v2 * 0.16) : 0); b.rotation.x = v.roll / 0.3; break; }
          case "boxes": { const g = v.bits, q = (d: number) => (down ? 1 : st === MOVING ? topple(sec - d) : 0); [0.12, 0.05, 0].forEach((d, i) => { const f = q(d); g[i].position.set(i === 1 ? f * 0.35 : 0, [0, 0.52, 0.94][i] * (1 - f), f * [0.1, 0.85, 1.35][i]); g[i].rotation.x = f * [0, Math.PI / 2, Math.PI][i]; if (i === 2) g[i].position.y += f * 0.36; if (i === 1) g[i].position.y += f * 0.22; }); break; }
          case "stroller": case "suitcase": case "hotdogcart": case "crate": {
            const v2 = Math.hypot(p!.vx, p!.vz), cart = v.kind === "stroller" || v.kind === "hotdogcart";
            if (cart) for (const w of v.bits.slice(0, 4)) w.rotation.x = v.roll / (v.kind === "stroller" ? 0.14 : 0.2);
            if (st === MOVING) { b.position.y = Math.abs(Math.sin(v.roll * 5)) * 0.05 * Math.min(1, v2 / 2); b.rotation.z = Math.sin(v.roll * 3.1) * 0.05 * Math.min(1, v2 / 2); if (v.kind === "crate") b.rotation.x = Math.min(0.12, v2 * 0.05); }
            const jolt = p!.n ? v.bits[4] : undefined; if (cart && jolt) { const u = down || st === AWAY ? 1 : Math.min(1, sec); jolt.visible = v.kind === "hotdogcart" || u < 1 || down; jolt.rotation.z = v.kind === "hotdogcart" ? 0.35 : 0; if (v.kind === "stroller") { jolt.position.set(0, down ? 0.1 : 0.66, down ? 0.95 : 0); } } else if (cart && v.kind === "stroller") v.bits[4].position.set(0, 0.66, 0);
            if (v.kind === "stroller" && down) { b.rotation.z = Math.PI / 2 * 0.93; b.position.y = 0.22; }
            if (v.kind === "suitcase") { v.bits[0].rotation.x = p!.n ? 1.5 : 0; v.spill.visible = !!p!.n; if (down) { b.rotation.x = -1.5; b.position.y = 0.14; v.bits[0].rotation.x = 2.6; } }
            break;
          }
          case "bench": { const f = down ? topple(sec) : 0; b.rotation.x = -f * 1.35; b.position.y = f * 0.3; b.position.z = -f * 0.3; break; }
          case "gumball": core.rotation.z = wobble(sec, 34, 3.5) * 0.22; core.rotation.x = wobble(sec, 27, 3.5) * 0.14; break;
          case "gumballs": case "splat": { const u = Math.min(1, sec / 0.18), left = s.t.spill_time - sec; b.scale.set(1, 1, 1).multiplyScalar(Math.max(0.01, (v.kind === "splat" ? u * (1 + 0.25 * Math.sin(u * Math.PI)) : u) * Math.min(1, left / 1.5))); break; }
          case "fart": v.bits.forEach((g, i) => { // a rolling green cloud, out and up, then gone
            const u = Math.max(0, Math.min(1, (sec - i * 0.035) / (s.t.prop_shake_time - 0.35))), a = i * 2.4 + u, d = (0.35 + (i % 3) * 0.45) * (1 - (1 - u) ** 3) * 1.5; g.position.set(Math.sin(a) * d, 0.35 + u * (0.5 + (i % 4) * 0.25), Math.cos(a) * d); g.scale.setScalar(Math.max(0.01, Math.min(1, u * 5) * (1 - u ** 3) * (1 + u * 0.7))); g.rotation.y = a;
          }); break;
          case "water": v.bits.forEach((g, i) => { const u = sec / (0.55 + (i % 4) * 0.09), a = i * 2.4, d = u * (0.5 + (i % 3) * 0.4); g.visible = u < 1; g.position.set(Math.sin(a) * d, 0.45 + 4 * u * (1 - u) * (0.7 + (i % 4) * 0.35), Math.cos(a) * d); }); break;
          case "cards": core.rotation.y = 26 * (1 - Math.exp(-sec * 1.1)); b.rotation.z = wobble(sec, 16, 2) * 0.08; v.spill.visible = sec > 0.25; break;
          case "balloon": {
            const [str, a] = v.bits, bob = t * 1.6 + v.id; str.visible = !p || st === AWAY; a.visible = st !== GONE; a.scale.setScalar(1);
            if (st === WHIZZ) { v.n.position.y += Math.sin(sec * 7) * 0.6 + sec * 0.25; const k2 = Math.max(0.28, 1 - sec / s.t.balloon_whizz_time * 0.75); a.scale.set(k2, k2 * 1.15, k2); a.rotation.set(Math.PI / 2 + Math.sin(sec * 30) * 0.4, 0, Math.sin(sec * 23) * 0.5); v.b.children[0].visible = true; }
            else { a.rotation.set(Math.sin(bob) * 0.06, 0, Math.cos(bob * 0.8) * 0.08); a.position.set(Math.cos(bob * 0.8) * -0.06, 1.5, 0); }
            break;
          }
          case "bunch": { const left = p ? p.n : BUNCH; v.bits.forEach((a, i) => { a.visible = i < left; a.rotation.z = Math.sin(t * 1.4 + i) * 0.07 + (p ? wobble(sec, 15, 2.5) * 0.35 : 0); }); break; }
          case "pigeons": v.bits.forEach((g, i) => { // up in a flap, round, and back down to peck
            const wing = g.children[g.children.length - 1], gone = st === FX ? sec - i * 0.03 : -1, T = s.t.pigeon_time, r = 0.25 + (i % 3) * 0.3, a = i * 2.4;
            const out = gone > 0 ? Math.min(gone / 1.6, Math.max(0, (T - sec) / 1.6), 1) : 0, e = out * out * (3 - 2 * out);
            g.position.set(Math.sin(a) * r + Math.sin(a + e * 2) * e * 7, e * (3.6 + (i % 3)) , Math.cos(a) * r + Math.cos(a + e * 2) * e * 7); g.visible = e < 0.999; g.rotation.y = e > 0 ? a + e * 2 + (sec > T / 2 ? Math.PI : 0) : i * 1.9 + Math.floor(t * 0.4 + i * 0.37) * 0.8;
            g.rotation.x = e > 0 ? -0.3 : Math.max(0, Math.sin(t * 5 + i * 2.1)) * (Math.sin(t * 0.9 + i) > 0 ? 0.5 : 0); wing.visible = e > 0; wing.rotation.z = Math.sin(t * 38 + i) * 0.9;
          }); break;
        }
      }
    },
  };
}
