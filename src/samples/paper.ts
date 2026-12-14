// PAPER CUTOUTS (Paper Mario / Bug Fables spirit): the characters are flat card
// cutouts with a white paper border, built from separate hinged pieces (body, head,
// legs, arms, tail) drawn on canvases with a paper grain. They stand in a 3D
// papercraft diorama: a cardboard base, layered green paper, a folded-paper snack
// stand with a pleated awning, and tree cards propped up on little paper stands.
// Motion is cutout animation: pieces swing on hinges in the card plane, a turn is a
// card flip (scale x through 0), hops flutter the card, and faces swap expressions.
import * as THREE from "three";
import type { Pose, SampleStyle, StandRig } from "./types";
import { hash } from "./anim";
import { mk, pivot } from "./kit";

type G = CanvasRenderingContext2D;
type Shape = { d: (g: G) => void; fill: string };
type Bounds = [number, number, number, number]; // x0, y0, x1, y1 in metres, y up, origin = hinge

const PX = 220; // canvas pixels per metre
const PAD = 0.04;
const BORDER = 0.05;

/** Paper grain: faint fibres and specks over whatever is already painted. */
function grain(g: G, w: number, h: number, seed: number) {
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = "source-atop";
  const n = Math.floor((w * h) / 180);
  for (let i = 0; i < n; i++) {
    const x = hash(i * 3.1 + seed) * w, y = hash(i * 7.7 + seed + 1) * h;
    const dark = hash(i + seed * 2) > 0.5;
    g.fillStyle = dark ? "rgba(60,40,20,0.06)" : "rgba(255,255,255,0.09)";
    g.fillRect(x, y, 1 + hash(i + 9) * 5, 1);
  }
  g.restore();
}

/** Draw a cutout: grey cut edge, white paper border around every shape, then the fills, then details. */
function cutTex(b: Bounds, shapes: Shape[], detail?: (g: G) => void, seed = 1) {
  const [x0, y0, x1, y1] = [b[0] - PAD, b[1] - PAD, b[2] + PAD, b[3] + PAD];
  const c = document.createElement("canvas");
  c.width = Math.ceil((x1 - x0) * PX);
  c.height = Math.ceil((y1 - y0) * PX);
  const g = c.getContext("2d")!;
  g.setTransform(PX, 0, 0, -PX, -x0 * PX, y1 * PX);
  g.lineJoin = g.lineCap = "round";
  for (const [w, col] of [[BORDER * 2 + 0.016, "#b9b2a4"], [BORDER * 2, "#fdfbf5"]] as const) {
    g.strokeStyle = col; g.fillStyle = col; g.lineWidth = w;
    for (const s of shapes) { g.beginPath(); s.d(g); g.fill(); g.stroke(); }
  }
  for (const s of shapes) { g.fillStyle = s.fill; g.beginPath(); s.d(g); g.fill(); }
  detail?.(g);
  grain(g, c.width, c.height, seed);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function card(parent: THREE.Object3D, b: Bounds, tex: THREE.Texture, z = 0, tint = 0xffffff) {
  const [x0, y0, x1, y1] = [b[0] - PAD, b[1] - PAD, b[2] + PAD, b[3] + PAD];
  const geo = new THREE.PlaneGeometry(x1 - x0, y1 - y0).translate((x0 + x1) / 2, (y0 + y1) / 2, 0);
  const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.5, side: THREE.DoubleSide, color: tint }));
  m.position.z = z;
  parent.add(m);
  return m;
}

// Path helpers (all in metres, y up).
const ell = (x: number, y: number, rx: number, ry: number, rot = 0) => (g: G) => g.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
const rr = (x: number, y: number, w: number, h: number, r: number) => (g: G) => g.roundRect(x, y, w, h, r);
const poly = (...pts: number[]) => (g: G) => { g.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]); g.closePath(); };
function fill(g: G, col: string, d: (g: G) => void) { g.fillStyle = col; g.beginPath(); d(g); g.fill(); }
function line(g: G, col: string, w: number, ...pts: number[]) {
  g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
  g.stroke();
}
function arc(g: G, col: string, w: number, x: number, y: number, r: number, a0: number, a1: number) {
  g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.arc(x, y, r, a0, a1); g.stroke();
}

const INK = "#24212a";

// ---------- Card characters: billboard yaw + flip + content ----------

type CardRig = {
  root: THREE.Group; yaw: THREE.Group; flip: THREE.Group; content: THREE.Group; shadow: THREE.Mesh;
  theta: number; target: number; lastT: number;
};
const billboards: CardRig[] = [];

let shadowTex: THREE.Texture | null = null;
function blob() {
  shadowTex ??= (() => {
    const c = document.createElement("canvas"); c.width = c.height = 64;
    const g = c.getContext("2d")!;
    const gr = g.createRadialGradient(32, 32, 4, 32, 32, 32);
    gr.addColorStop(0, "rgba(40,30,20,0.55)"); gr.addColorStop(0.6, "rgba(40,30,20,0.25)"); gr.addColorStop(1, "rgba(40,30,20,0)");
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
  m.renderOrder = 1;
  return m;
}

function cardRig(shadowW: number, shadowD: number): CardRig {
  const root = new THREE.Group();
  const yaw = pivot(root);
  const flip = pivot(yaw);
  const content = pivot(flip);
  const shadow = blob();
  shadow.scale.set(shadowW, 1, shadowD);
  root.add(shadow);
  const r: CardRig = { root, yaw, flip, content, shadow, theta: 0, target: 0, lastT: -99 };
  billboards.push(r);
  return r;
}

/** Card flip: the card turns like a real card (x scale = cos of the turn angle). */
const FLIP_TIME = 0.17;
function updateFlip(r: CardRig, side: number, t: number) {
  r.target = side > 0 ? 0 : Math.PI;
  const dt = t - r.lastT;
  if (dt < 0 || dt > 0.4) r.theta = r.target;
  else {
    const step = (Math.PI / FLIP_TIME) * dt;
    r.theta += Math.max(-step, Math.min(step, r.target - r.theta));
  }
  r.lastT = t;
  const s = Math.cos(r.theta);
  r.flip.scale.x = Math.abs(s) < 0.02 ? 0.02 * Math.sign(s || 1) : s;
  return Math.sin(r.theta); // 0 when settled, 1 mid-flip
}

/** Where's the floor under a card: the counter top or the ground. */
function floorAt(x: number, y: number, z: number, counterTop: number) {
  return Math.abs(x) < 1.65 && z > -1.05 && z < -0.05 && y > counterTop * 0.85 ? counterTop : 0;
}
function placeShadow(r: CardRig, p: Pose, counterTop: number, scale = 1) {
  const fl = floorAt(p.x, p.y, p.z, counterTop);
  const hgt = Math.max(0, p.y - fl + r.content.position.y);
  r.shadow.position.y = fl - p.y + 0.015;
  const k = 1 - Math.min(0.55, hgt * 0.45);
  r.shadow.scale.set(r.shadow.userData.w * k * scale, 1, r.shadow.userData.d * k * scale);
  (r.shadow.material as THREE.MeshBasicMaterial).opacity = 0.45 + k * 0.55;
}

// ---------- Raccoon ----------
const COUNTER_TOP = 1.08;

function raccoonHead(expr: "sneaky" | "shocked" | "grin") {
  const grey = "#9a9ea8";
  const b: Bounds = [-0.12, -0.14, 0.42, 0.36];
  return cutTex(b, [
    { d: ell(0.1, 0.08, 0.17, 0.155), fill: grey },
    { d: poly(0.14, 0.17, 0.39, 0.03, 0.37, -0.03, 0.14, -0.07), fill: grey },
    { d: poly(-0.04, 0.16, 0.0, 0.33, 0.1, 0.2), fill: grey },
    { d: poly(0.08, 0.22, 0.16, 0.34, 0.21, 0.19), fill: grey },
  ], (g) => {
    fill(g, "#4a4752", poly(0.0, 0.2, 0.01, 0.28, 0.06, 0.21));
    fill(g, "#4a4752", poly(0.12, 0.23, 0.16, 0.3, 0.18, 0.21));
    fill(g, "#f3efe6", ell(0.17, -0.025, 0.14, 0.055, 0.12)); // cheek and muzzle
    fill(g, "#f3efe6", ell(0.17, 0.155, 0.12, 0.03, -0.1)); // brow stripe
    fill(g, "#2f2c36", ell(0.17, 0.085, 0.15, 0.055, -0.12)); // the mask
    fill(g, INK, ell(0.375, 0.0, 0.035, 0.03)); // nose
    if (expr === "sneaky") {
      fill(g, "#ffffff", (gg) => gg.ellipse(0.2, 0.085, 0.04, 0.03, 0, Math.PI, Math.PI * 2));
      fill(g, INK, ell(0.225, 0.075, 0.015, 0.015));
      line(g, "#f3efe6", 0.014, 0.155, 0.09, 0.245, 0.095); // half-shut lid
      line(g, INK, 0.012, 0.25, -0.055, 0.29, -0.06, 0.325, -0.035); // smirk
    } else if (expr === "shocked") {
      fill(g, "#ffffff", ell(0.2, 0.09, 0.052, 0.052));
      fill(g, INK, ell(0.205, 0.09, 0.012, 0.012));
      fill(g, INK, ell(0.3, -0.065, 0.028, 0.035)); // gasp
      fill(g, "#8fd0f2", (gg) => { gg.moveTo(-0.07, 0.3); gg.quadraticCurveTo(-0.03, 0.22, -0.07, 0.2); gg.quadraticCurveTo(-0.11, 0.22, -0.07, 0.3); }); // sweat drop
    } else {
      arc(g, "#ffffff", 0.018, 0.2, 0.06, 0.035, Math.PI * 0.15, Math.PI * 0.85); // happy ^ eye
      fill(g, INK, (gg) => { gg.moveTo(0.21, -0.04); gg.quadraticCurveTo(0.29, -0.11, 0.36, -0.03); gg.closePath(); });
      fill(g, "#ffffff", poly(0.23, -0.045, 0.34, -0.035, 0.33, -0.05, 0.24, -0.058));
    }
  }, 11);
}

function raccoon() {
  const r = cardRig(0.9, 0.38);
  r.shadow.userData = { w: 0.9, d: 0.38 };
  const c = r.content;
  const body = pivot(c, 0, 0.4, 0);
  const legTex = cutTex([-0.055, -0.35, 0.065, 0.03], [{ d: rr(-0.045, -0.3, 0.09, 0.32, 0.04), fill: "#4b4a55" }, { d: rr(-0.05, -0.35, 0.115, 0.07, 0.03), fill: "#2c2a31" }], undefined, 3);
  const legs: THREE.Object3D[] = [];
  // far legs (behind body, darker), then near legs (in front)
  for (const [x, z, tint] of [[0.22, -0.03, 0xa0a0b0], [-0.22, -0.03, 0xa0a0b0], [0.2, 0.02, 0xffffff], [-0.24, 0.02, 0xffffff]] as const) {
    const l = pivot(body, x, -0.07, z);
    card(l, [-0.055, -0.35, 0.065, 0.03], legTex, 0, tint);
    legs.push(l);
  }
  const tail = pivot(body, -0.3, 0.06, -0.015);
  const tailB: Bounds = [-0.62, -0.08, 0.06, 0.32];
  const tailShape = ell(-0.28, 0.12, 0.31, 0.1, -0.35);
  card(tail, tailB, cutTex(tailB, [{ d: tailShape, fill: "#9a9ea8" }], (g) => {
    g.save(); g.beginPath(); tailShape(g); g.clip();
    g.fillStyle = "#34313b";
    for (const x of [-0.13, -0.3, -0.47]) { g.save(); g.translate(x, 0.12); g.rotate(-0.35); g.fillRect(-0.04, -0.2, 0.075, 0.4); g.restore(); }
    g.restore();
  }, 5));
  const bodyB: Bounds = [-0.4, -0.24, 0.4, 0.24];
  card(body, bodyB, cutTex(bodyB, [{ d: ell(0, 0, 0.37, 0.21), fill: "#9a9ea8" }], (g) => {
    fill(g, "#dcd7cd", ell(0.08, -0.09, 0.24, 0.09));
    fill(g, "#878b95", ell(-0.06, 0.12, 0.25, 0.06));
  }, 7), 0);
  const head = pivot(body, 0.26, 0.12, 0.03);
  const exprs = { sneaky: raccoonHead("sneaky"), shocked: raccoonHead("shocked"), grin: raccoonHead("grin") };
  const headMesh = card(head, [-0.12, -0.14, 0.42, 0.36], exprs.sneaky);
  const mouthTilt = pivot(head, 0.33, -0.06, 0.01);
  mouthTilt.rotation.z = -0.25;
  const mouth = pivot(mouthTilt);
  mouth.rotation.y = -Math.PI / 2; // the stage turns the corn dog by +90 degrees; cancel it so it stays in the card plane
  let expr: keyof typeof exprs = "sneaky";

  function pose(p: Pose, t: number) {
    r.root.position.set(p.x, p.y, p.z);
    const s = Math.sin(p.facing);
    const side = Math.abs(s) > 0.15 ? Math.sign(s) : (r.target === 0 ? 1 : -1);
    const mid = updateFlip(r, side, t);
    const cyc = p.cycle * Math.PI * 2;
    let lift = mid * 0.07, tilt = 0, flutter = 0, sy = 1;
    let headRot = 0, tailRot = Math.sin(t * 2) * 0.08;
    let swing = 0;
    if (p.gait === "sneak") {
      swing = 0.45;
      lift += Math.abs(Math.sin(cyc)) * 0.03 - 0.03;
      headRot = -0.12 + Math.sin(cyc * 2) * 0.03;
      tilt = -0.04;
      tailRot = Math.sin(cyc) * 0.2;
    } else if (p.gait === "run") {
      swing = 0.9;
      lift += Math.abs(Math.sin(cyc)) * 0.12;
      tilt = -0.12 + Math.sin(cyc * 2) * 0.05;
      tailRot = 0.35 + Math.sin(cyc * 2) * 0.25;
      flutter = Math.sin(cyc * 2) * 0.12;
    } else if (p.gait === "hop") {
      const h = p.hop;
      if (h < 0.12) { sy = 1 - Math.sin((h / 0.12) * Math.PI) * 0.12; }
      else if (h > 0.88) { sy = 1 - Math.sin(((h - 0.88) / 0.12) * Math.PI) * 0.1; }
      const air = h > 0.12 && h < 0.88 ? Math.sin(((h - 0.12) / 0.76) * Math.PI) : 0;
      tilt = (0.5 - h) * 0.7; // nose up on the way up, nose down coming down
      flutter = Math.sin(h * Math.PI * 4) * 0.45 * air; // the card wobbles like paper in a draught
      tailRot = 0.5 * air + Math.sin(h * 20) * 0.15 * air;
      legs.forEach((l, i) => { l.rotation.z = air * (i % 2 === 0 ? 0.9 : -0.9); });
    } else if (p.gait === "idle") {
      if (p.y < 0.01 && p.look !== 0) { // crouched peeking at the corner
        lift -= 0.04; headRot = p.look * 0.6 - 0.05;
      }
      if (p.y > 0.5 && !p.carrying) { headRot = -0.55 * Math.min(1, (t % 7 - 3.6) * 5); } // dip for the corn dog
      if (p.y > 0.5 && p.carrying) {
        headRot = 0.15;
        if (p.look !== 0) { // spotted! a little startled jump on the counter
          const a = (t % 7) - 4.1;
          lift += Math.max(0, Math.sin(Math.min(1, a / 0.18) * Math.PI)) * 0.12;
          tailRot = 0.9;
        }
      }
    }
    if (p.gait !== "hop") legs.forEach((l, i) => { l.rotation.z = swing * Math.sin(cyc + (i === 0 || i === 3 ? 0 : Math.PI)); });
    c.position.y = lift;
    c.rotation.x = flutter;
    c.scale.y = sy;
    body.rotation.z = tilt;
    head.rotation.z = headRot;
    tail.rotation.z = tailRot;
    // Expressions swap faces.
    const lt = t % 7;
    const want: keyof typeof exprs = p.carrying && (p.look !== 0 || (p.gait === "hop" && lt < 4.6)) ? "shocked" : p.carrying ? "grin" : "sneaky";
    if (want !== expr) { expr = want; (headMesh.material as THREE.MeshLambertMaterial).map = exprs[want]; }
    placeShadow(r, p, COUNTER_TOP);
  }
  return { group: r.root, mouth, pose };
}

// ---------- Guard ----------
type GExpr = "neutral" | "suspicious" | "shocked" | "angry";
function guardHead(expr: GExpr) {
  const skin = "#eab58c";
  const b: Bounds = [-0.21, -0.06, 0.26, 0.42];
  return cutTex(b, [
    { d: rr(-0.07, -0.06, 0.14, 0.14, 0.03), fill: skin },
    { d: ell(0.02, 0.2, 0.17, 0.2), fill: skin },
    { d: ell(0.19, 0.17, 0.05, 0.045), fill: skin },
  ], (g) => {
    fill(g, "#5b3a27", (gg) => { gg.moveTo(-0.17, 0.3); gg.quadraticCurveTo(-0.2, 0.12, -0.1, 0.05); gg.lineTo(-0.05, 0.12); gg.lineTo(-0.04, 0.3); gg.closePath(); }); // hair
    fill(g, "#d49a72", ell(-0.03, 0.18, 0.035, 0.055)); // ear
    fill(g, "#5b3a27", ell(0.14, 0.1, 0.075, 0.03, 0.15)); // moustache
    const brow = (x0: number, y0: number, x1: number, y1: number) => line(g, "#3d2618", 0.028, x0, y0, x1, y1);
    if (expr === "neutral") {
      fill(g, INK, ell(0.1, 0.23, 0.02, 0.026));
      brow(0.05, 0.29, 0.15, 0.295);
      line(g, INK, 0.012, 0.09, 0.045, 0.16, 0.045);
    } else if (expr === "suspicious") {
      line(g, INK, 0.022, 0.06, 0.225, 0.15, 0.22);
      brow(0.03, 0.31, 0.16, 0.255);
      line(g, INK, 0.012, 0.08, 0.05, 0.16, 0.035);
    } else if (expr === "shocked") {
      fill(g, "#ffffff", ell(0.1, 0.235, 0.05, 0.058));
      fill(g, INK, ell(0.11, 0.235, 0.014, 0.014));
      g.strokeStyle = "#3d2618"; g.lineWidth = 0.024; g.beginPath(); g.arc(0.1, 0.27, 0.07, Math.PI * 0.2, Math.PI * 0.8); g.stroke();
      fill(g, "#5a1f22", ell(0.13, 0.03, 0.035, 0.045));
    } else {
      fill(g, INK, ell(0.1, 0.22, 0.022, 0.022));
      brow(0.03, 0.3, 0.16, 0.245);
      fill(g, "#ffffff", rr(0.07, 0.02, 0.1, 0.045, 0.01));
      line(g, INK, 0.008, 0.07, 0.042, 0.17, 0.042);
      line(g, INK, 0.008, 0.1, 0.02, 0.1, 0.065); line(g, INK, 0.008, 0.135, 0.02, 0.135, 0.065);
    }
  }, 21);
}

function guard() {
  const r = cardRig(0.85, 0.42);
  r.shadow.userData = { w: 0.85, d: 0.42 };
  const c = r.content;
  const navy = "#34507f", navyD = "#25395c";
  const legB: Bounds = [-0.11, -0.9, 0.22, 0.04];
  const legTex = cutTex(legB, [{ d: rr(-0.09, -0.83, 0.18, 0.86, 0.05), fill: navyD }, { d: rr(-0.1, -0.9, 0.31, 0.1, 0.04), fill: "#1d1b20" }], (g) => {
    line(g, "#1c2a45", 0.01, 0.0, -0.05, 0.0, -0.8);
  }, 31);
  const legs: THREE.Object3D[] = [];
  for (const [z, tint] of [[-0.04, 0xa0a0b4], [0.04, 0xffffff]] as const) {
    const l = pivot(c, 0, 0.9, z);
    card(l, legB, legTex, 0, tint);
    legs.push(l);
  }
  const upper = pivot(c, 0, 0.9, 0);
  const armB: Bounds = [-0.09, -0.62, 0.09, 0.06];
  const armTex = cutTex(armB, [{ d: rr(-0.07, -0.46, 0.14, 0.52, 0.06), fill: navy }, { d: ell(0, -0.53, 0.075, 0.075), fill: "#eab58c" }], (g) => {
    fill(g, navyD, rr(-0.07, -0.47, 0.14, 0.05, 0.02));
  }, 41);
  const armFar = pivot(upper, 0.0, 0.58, -0.06);
  card(armFar, armB, armTex, 0, 0xa0a0b4);
  const torsoB: Bounds = [-0.22, -0.05, 0.27, 0.68];
  card(upper, torsoB, cutTex(torsoB, [{ d: poly(-0.17, -0.02, -0.2, 0.5, -0.13, 0.65, 0.12, 0.66, 0.19, 0.52, 0.25, 0.22, 0.2, -0.02), fill: navy }], (g) => {
    fill(g, "#1d1b20", rr(-0.2, -0.03, 0.45, 0.09, 0.02)); // belt
    fill(g, "#f2c14e", rr(0.17, -0.01, 0.06, 0.05, 0.01));
    fill(g, "#f2c14e", poly(0.12, 0.52, 0.14, 0.47, 0.19, 0.47, 0.15, 0.44, 0.17, 0.39, 0.12, 0.42, 0.07, 0.39, 0.09, 0.44, 0.05, 0.47, 0.1, 0.47)); // star badge
    fill(g, "#4a6aa0", poly(-0.05, 0.66, 0.12, 0.66, 0.06, 0.57)); // collar
    line(g, navyD, 0.012, 0.0, 0.34, 0.12, 0.34);
    for (const y of [0.15, 0.27, 0.39]) fill(g, "#d8d2c4", ell(0.205, y, 0.013, 0.013));
  }, 51));
  const head = pivot(upper, 0.02, 0.64, 0.02);
  const exprs: Record<GExpr, THREE.Texture> = { neutral: guardHead("neutral"), suspicious: guardHead("suspicious"), shocked: guardHead("shocked"), angry: guardHead("angry") };
  const headMesh = card(head, [-0.21, -0.06, 0.26, 0.42], exprs.neutral);
  const hat = pivot(head, 0.0, 0.32, 0.01);
  const hatB: Bounds = [-0.2, -0.04, 0.34, 0.19];
  card(hat, hatB, cutTex(hatB, [
    { d: (g) => { g.moveTo(-0.19, 0.0); g.quadraticCurveTo(-0.17, 0.17, 0.0, 0.17); g.quadraticCurveTo(0.16, 0.16, 0.17, 0.0); g.closePath(); }, fill: navyD },
    { d: poly(0.1, 0.02, 0.33, -0.01, 0.32, -0.035, 0.1, -0.03), fill: "#1d1b20" },
  ], (g) => {
    fill(g, "#1d1b20", rr(-0.19, -0.02, 0.36, 0.045, 0.01));
    fill(g, "#f2c14e", ell(0.06, 0.09, 0.032, 0.035));
  }, 61));
  const armNear = pivot(upper, 0.0, 0.58, 0.05);
  card(armNear, armB, armTex);
  let expr: GExpr = "neutral";

  function pose(p: Pose, t: number) {
    r.root.position.set(p.x, 0, p.z);
    const lt = t % 7;
    // Facing: left while walking; during "?" he glances back and forth, then stares
    // off to the right while the raccoon steals; on "!" he flips back with a jump.
    let side = Math.sin(p.facing) > 0 ? 1 : -1;
    if (p.alert === 1) side = p.alertAge < 0.35 ? -1 : p.alertAge < 0.7 ? 1 : p.alertAge < 0.95 ? -1 : 1;
    if (p.alert === 2) side = p.gait === "lunge" ? -1 : p.alertAge < 0.08 ? 1 : -1;
    const mid = updateFlip(r, side, t);
    const cyc = p.cycle * Math.PI * 2;
    let lift = mid * 0.06, lean = 0, flutter = 0, headRot = 0, hatY = 0.32, hatRot = 0;
    let armA = 0, armB2 = 0, legA = 0;
    if (p.gait === "walk") {
      legA = Math.sin(cyc) * 0.38;
      armA = -Math.sin(cyc) * 0.3; armB2 = -armA;
      lift += Math.abs(Math.cos(cyc)) * 0.04;
      lean = Math.sin(cyc * 2) * 0.02;
    } else if (p.gait === "look" && p.alert === 1) {
      armA = 2.25; armB2 = -0.35; // hand shading his eyes, peering about
      headRot = 0.08 + Math.sin(p.alertAge * 5) * 0.06;
    } else if (p.gait === "look" && p.alert === 2) {
      const a = p.alertAge;
      const u = Math.min(1, Math.max(0, (a - 0.08) / 0.42));
      const j = Math.sin(u * Math.PI);
      lift += j * 0.5; // the jump of the take
      flutter = Math.sin(u * Math.PI * 3) * 0.3 * j;
      armA = 2.7 * j + (1 - j) * 0.4; armB2 = -2.5 * j - 0.3;
      legA = 0.45 * j;
      hatY = 0.32 + Math.sin(Math.min(1, a / 0.6) * Math.PI) * 0.3;
      hatRot = Math.sin(Math.min(1, a / 0.6) * Math.PI) * 0.5;
      headRot = 0.1 * j;
    } else if (p.gait === "lunge") {
      legA = Math.sin(cyc) * 0.75;
      armA = 1.55 + Math.sin(cyc * 2) * 0.12; armB2 = 1.35 - Math.sin(cyc * 2) * 0.12;
      lean = -0.32;
      lift += Math.abs(Math.cos(cyc)) * 0.07;
      headRot = 0.25;
    }
    legs[0].rotation.z = legA; legs[1].rotation.z = -legA;
    armFar.rotation.z = armB2; armNear.rotation.z = armA;
    upper.rotation.z = lean;
    head.rotation.z = headRot;
    hat.position.y = hatY; hat.rotation.z = hatRot;
    c.position.y = lift;
    c.rotation.x = flutter;
    const want: GExpr = p.alert === 1 ? "suspicious" : p.alert === 2 ? (p.gait === "lunge" || lt > 4.75 ? "angry" : "shocked") : "neutral";
    if (want !== expr) { expr = want; (headMesh.material as THREE.MeshLambertMaterial).map = exprs[want]; }
    placeShadow(r, { ...p, y: 0 }, COUNTER_TOP);
  }
  return { group: r.root, pose };
}

// ---------- Papercraft diorama ----------
const paperCache = new Map<string, THREE.Material>();
/** Folded paper: a flat colour with grain and darker creases along every edge. */
function foldPaper(col: string, crease = "rgba(60,30,20,0.28)") {
  const key = col + crease;
  if (!paperCache.has(key)) {
    const c = document.createElement("canvas"); c.width = c.height = 128;
    const g = c.getContext("2d")!;
    g.fillStyle = col; g.fillRect(0, 0, 128, 128);
    grain(g, 128, 128, col.length * 3.7);
    g.strokeStyle = crease; g.lineWidth = 3; g.strokeRect(1.5, 1.5, 125, 125);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    paperCache.set(key, new THREE.MeshLambertMaterial({ map: t }));
  }
  return paperCache.get(key)!;
}

function flatCard(w: number, h: number, draw: (g: G, W: number, H: number) => void, px = 128) {
  const c = document.createElement("canvas"); c.width = Math.ceil(w * px); c.height = Math.ceil(h * px);
  const g = c.getContext("2d")!;
  draw(g, c.width, c.height);
  grain(g, c.width, c.height, w * 13);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return new THREE.MeshLambertMaterial({ map: t, alphaTest: 0.5, side: THREE.DoubleSide });
}

function stand(): StandRig {
  const g = new THREE.Group();
  const B = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) => mk(g, new THREE.BoxGeometry(w, h, d), m, x, y, z);
  // Booth: a folded cream box with a printed dark window.
  B(3.0, 2.45, 1.0, foldPaper("#f6ead0"), 0, 1.225, -0.45);
  const win = mk(g, new THREE.PlaneGeometry(2.5, 0.9), flatCard(2.5, 0.9, (c, W, H) => {
    c.fillStyle = "#5b3e35"; c.fillRect(0, 0, W, H);
    c.fillStyle = "#e0c49a"; for (let i = 0; i < 3; i++) c.fillRect(0, H * (0.3 + i * 0.3), W, 5);
    const items = ["#e5584b", "#ffc53d", "#7fc3e8", "#f39a3d", "#e5584b", "#9bd36a", "#ffc53d"];
    items.forEach((col, i) => { c.fillStyle = col; c.fillRect(20 + i * 44, H * 0.3 - 22, 26, 22); c.fillRect(30 + i * 44, H * 0.6 - 18, 20, 18); });
  }), 0, 1.6, 0.06, false);
  win.receiveShadow = true;
  // Counter: red paper box with a scalloped stripe and a cream top slab.
  const counterMat = flatCard(3.2, 1.0, (c, W, H) => {
    c.fillStyle = "#e0584a"; c.fillRect(0, 0, W, H);
    c.fillStyle = "#fbf3e1"; for (let i = 0; i < 16; i++) { c.beginPath(); c.arc((i + 0.5) * (W / 16), 0, W / 32, 0, Math.PI); c.fill(); }
    c.fillStyle = "#c74639"; c.fillRect(0, H * 0.6, W, 8);
    c.strokeStyle = "rgba(60,30,20,0.3)"; c.lineWidth = 4; c.strokeRect(2, 2, W - 4, H - 4);
  });
  counterMat.side = THREE.FrontSide;
  const red = foldPaper("#e0584a");
  const counter = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.0, 0.9), [red, red, red, red, counterMat, red]);
  counter.position.set(0, 0.5, 0.65);
  g.add(counter);
  B(3.35, 0.08, 1.0, foldPaper("#fbf3e1"), 0, COUNTER_TOP - 0.04, 0.65);
  // Awning: one pleated (accordion-folded) strip of red and white paper.
  const aw = pivot(g, 0, 2.72, -0.05);
  aw.rotation.x = 0.2;
  const N = 10, w = 0.36, phi = 0.38, L = 1.28;
  for (let i = 0; i < N; i++) {
    const m = mk(aw, new THREE.PlaneGeometry(w, L).rotateX(-Math.PI / 2).translate(0, 0, L / 2), foldPaper(i % 2 ? "#fbf3e1" : "#e0584a"), (i - (N - 1) / 2) * w * Math.cos(phi), 0, 0);
    (m.material as THREE.Material).side = THREE.DoubleSide;
    m.rotation.z = i % 2 ? phi : -phi;
  }
  // Scalloped valance hanging from the awning's front edge.
  const val = mk(aw, new THREE.PlaneGeometry(3.5, 0.24), flatCard(3.5, 0.24, (c, W, H) => {
    const n = 10;
    for (let i = 0; i < n; i++) {
      c.fillStyle = "#fdfbf5"; c.beginPath(); c.arc((i + 0.5) * W / n, H * 0.35, W / n / 2, 0, Math.PI); c.rect(i * W / n, 0, W / n, H * 0.35); c.fill();
      c.fillStyle = i % 2 ? "#fbf3e1" : "#e0584a"; c.beginPath(); c.arc((i + 0.5) * W / n, H * 0.35, W / n / 2 - 5, 0, Math.PI); c.rect(i * W / n + 5, 0, W / n - 10, H * 0.35); c.fill();
    }
  }, 160), 0, -0.1, L);
  val.rotation.x = -0.2;
  // Rolled-paper posts.
  for (const s of [-1, 1]) mk(g, new THREE.CylinderGeometry(0.045, 0.045, 1.38, 10), foldPaper("#fdfbf5", "rgba(60,30,20,0.1)"), s * 1.52, COUNTER_TOP + 0.68, 1.08);
  // SNACKS sign: a cutout card propped on a folded tab, on top of the booth.
  const signB: Bounds = [-1.05, -0.32, 1.05, 0.32];
  const signTex = cutTex(signB, [{ d: rr(-1.0, -0.28, 2.0, 0.56, 0.14), fill: "#ffc53d" }], (c) => {
    c.save(); c.scale(1, -1);
    c.font = "900 0.4px system-ui, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
    c.lineJoin = "round"; c.lineWidth = 0.09; c.strokeStyle = "#fdfbf5"; c.strokeText("SNACKS", 0, 0.02);
    c.fillStyle = "#e0584a"; c.fillText("SNACKS", 0, 0.02);
    c.restore();
    c.strokeStyle = "#e0584a"; c.lineWidth = 0.03; c.beginPath(); c.roundRect(-0.94, -0.22, 1.88, 0.44, 0.1); c.stroke();
  }, 71);
  const sign = pivot(g, 0, 3.0, -0.12);
  sign.scale.setScalar(0.85);
  const signMesh = card(sign, signB, signTex);
  signMesh.castShadow = true;
  const tab = mk(sign, new THREE.PlaneGeometry(0.5, 0.45), foldPaper("#d9c7a2"), 0, -0.1, -0.2);
  tab.rotation.x = -0.6;
  (tab.material as THREE.Material).side = THREE.DoubleSide;
  // A paper soda cup cutout for set dressing.
  const cupB: Bounds = [-0.12, 0, 0.12, 0.38];
  card(pivot(g, 0.9, COUNTER_TOP, 0.7), cupB, cutTex(cupB, [{ d: poly(-0.1, 0.3, 0.1, 0.3, 0.075, 0.0, -0.075, 0.0), fill: "#7fc3e8" }, { d: rr(-0.11, 0.29, 0.22, 0.04, 0.01), fill: "#fdfbf5" }, { d: rr(0.02, 0.32, 0.025, 0.06, 0.005), fill: "#e0584a" }], (c) => {
    fill(c, "#fdfbf5", rr(-0.08, 0.12, 0.16, 0.06, 0.01));
  }, 81));
  // The corn dog: a cutout card lying across the counter.
  const dog = new THREE.Group();
  const dogB: Bounds = [-0.12, -0.06, 0.3, 0.06];
  card(dog, dogB, cutTex(dogB, [{ d: rr(-0.12, -0.055, 0.3, 0.11, 0.055), fill: "#d9952f" }, { d: rr(0.16, -0.012, 0.14, 0.024, 0.01), fill: "#c9a06a" }], (c) => {
    fill(c, "#f2c14e", ell(-0.04, 0.02, 0.05, 0.015));
    line(c, "#e8452f", 0.018, -0.08, -0.01, -0.04, 0.02, 0.0, -0.01, 0.04, 0.02, 0.08, -0.01, 0.12, 0.02); // mustard and ketchup zigzag
  }, 91), 0.0);
  dog.position.set(-0.55, COUNTER_TOP + 0.1, 0.75);
  dog.userData.home = dog.position.clone();
  g.add(dog);
  g.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  return { group: g, cornDog: dog, counterTop: COUNTER_TOP, pose: () => {} };
}

/** A tree or bush cutout propped up on a folded paper stand. */
function treeCard(scene: THREE.Scene, x: number, z: number, kind: number, s = 1) {
  const t = pivot(scene, x, 0, z);
  t.rotation.y = -x * 0.04;
  t.scale.setScalar(s);
  const b: Bounds = kind === 2 ? [-0.7, 0, 0.7, 0.75] : [-0.9, 0, 0.9, 2.6];
  const greens = ["#4f9e4a", "#6cbf52", "#3f8a45"];
  const shapes: Shape[] = kind === 0
    ? [{ d: rr(-0.12, 0, 0.24, 1.2, 0.05), fill: "#8a5d3b" }, { d: ell(0, 1.7, 0.85, 0.78), fill: greens[0] }, { d: ell(0.35, 2.15, 0.45, 0.4), fill: greens[0] }, { d: ell(-0.4, 1.95, 0.42, 0.38), fill: greens[0] }]
    : kind === 1
      ? [{ d: rr(-0.1, 0, 0.2, 0.7, 0.04), fill: "#8a5d3b" }, { d: poly(-0.85, 0.55, 0.85, 0.55, 0, 1.55), fill: greens[2] }, { d: poly(-0.7, 1.1, 0.7, 1.1, 0, 2.0), fill: greens[2] }, { d: poly(-0.5, 1.6, 0.5, 1.6, 0, 2.55), fill: greens[2] }]
      : [{ d: ell(0, 0.32, 0.62, 0.32), fill: greens[1] }, { d: ell(-0.3, 0.45, 0.32, 0.25), fill: greens[1] }, { d: ell(0.3, 0.48, 0.3, 0.25), fill: greens[1] }];
  const tex = cutTex(b, shapes, (g) => {
    if (kind === 0) { fill(g, greens[1], ell(-0.2, 1.85, 0.4, 0.3)); fill(g, greens[1], ell(0.4, 2.2, 0.22, 0.18)); fill(g, "#e5584b", ell(0.3, 1.5, 0.05, 0.05)); fill(g, "#e5584b", ell(-0.35, 1.3, 0.05, 0.05)); }
    if (kind === 1) for (const y of [0.6, 1.15, 1.65]) line(g, "#2f7040", 0.03, -0.5, y + 0.05, 0.5, y + 0.05);
    if (kind === 2) fill(g, "#86d066", ell(-0.15, 0.45, 0.25, 0.12));
  }, x * 7 + z);
  const m = card(t, b, tex);
  m.castShadow = true; m.receiveShadow = true;
  const tab = mk(t, new THREE.PlaneGeometry(0.35, b[3] * 0.4), foldPaper("#c9b48a"), 0, b[3] * 0.18, -0.16);
  tab.rotation.x = -0.45;
  (tab.material as THREE.Material).side = THREE.DoubleSide;
}

/** Big flat paper shape lying on the ground. */
function groundSheet(scene: THREE.Scene, w: number, d: number, y: number, x: number, z: number, col: string, wobble: number, seed: number) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), flatCard(w, d, (g, W, H) => {
    g.fillStyle = col; g.beginPath();
    const n = 40;
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2;
      const r = 0.46 - wobble * hash(i * 1.7 + seed) - 0.02;
      const px = W / 2 + Math.cos(a) * r * W, py = H / 2 + Math.sin(a) * r * H;
      if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
    }
    g.closePath();
    g.save(); g.shadowColor = "rgba(50,35,20,0.35)"; g.shadowBlur = 6; g.shadowOffsetY = 4; g.fill(); g.restore();
  }, 48));
  m.position.set(x, y, z);
  m.receiveShadow = true;
  scene.add(m);
}

export const paper: SampleStyle = {
  id: "paper", name: "Paper cutouts in a papercraft world", fov: 32,
  setup(scene, renderer) {
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    scene.background = new THREE.Color(0xbfe3ef);
    scene.add(new THREE.HemisphereLight(0xfffaf0, 0xb59a72, 1.7));
    const sun = new THREE.DirectionalLight(0xfff1dc, 1.6);
    sun.position.set(-4, 9, 8);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.radius = 4;
    sun.shadow.bias = -0.0008;
    Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10 });
    scene.add(sun);
    // Corrugated cardboard base.
    const cb = flatCard(4, 4, (g, W, H) => {
      g.fillStyle = "#c89d68"; g.fillRect(0, 0, W, H);
      for (let x = 0; x < W; x += 8) { g.fillStyle = "rgba(90,60,30,0.12)"; g.fillRect(x, 0, 3, H); }
    }, 64);
    const map = (cb.map as THREE.Texture);
    map.wrapS = map.wrapT = THREE.RepeatWrapping; map.repeat.set(12, 10);
    const base = new THREE.Mesh(new THREE.PlaneGeometry(60, 50).rotateX(-Math.PI / 2), cb);
    base.receiveShadow = true;
    scene.add(base);
    groundSheet(scene, 22, 15, 0.01, 0, -1.5, "#7cbf55", 0.04, 1);
    groundSheet(scene, 11, 6.5, 0.02, 0, 0.9, "#f1deb0", 0.05, 5);
    // Painted paper backdrop with cutout clouds and layered hills.
    const back = new THREE.Mesh(new THREE.PlaneGeometry(60, 18), flatCard(12, 3.6, (g, W, H) => {
      const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, "#8fcde6"); gr.addColorStop(1, "#d9f0f4");
      g.fillStyle = gr; g.fillRect(0, 0, W, H);
      for (let i = 0; i < 9; i++) {
        const cx = hash(i * 2.3) * W, cy = H * (0.15 + hash(i * 5.1) * 0.4), s = 20 + hash(i) * 30;
        g.fillStyle = "#fdfbf5";
        g.save(); g.shadowColor = "rgba(60,90,110,0.3)"; g.shadowOffsetY = 3; g.shadowBlur = 3;
        g.beginPath(); g.ellipse(cx, cy, s * 1.6, s * 0.6, 0, 0, Math.PI * 2); g.ellipse(cx - s * 0.6, cy - s * 0.3, s * 0.7, s * 0.6, 0, 0, Math.PI * 2); g.ellipse(cx + s * 0.5, cy - s * 0.45, s * 0.8, s * 0.7, 0, 0, Math.PI * 2); g.fill();
        g.restore();
      }
    }, 64));
    back.position.set(0, 9, -12);
    scene.add(back);
    const hills = (z: number, col: string, h: number, seed: number) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(40, h), flatCard(20, h / 2, (g, W, H) => {
        g.fillStyle = col; g.beginPath(); g.moveTo(0, H);
        for (let x = 0; x <= W; x += 8) g.lineTo(x, H * (0.35 + 0.25 * Math.sin(x / W * 9 + seed) * Math.sin(x / W * 4 + seed * 2)));
        g.lineTo(W, H); g.closePath();
        g.save(); g.strokeStyle = "#fdfbf5"; g.lineWidth = 6; g.stroke(); g.restore();
        g.fill();
      }, 48));
      m.position.set(0, h / 2, z);
      scene.add(m);
    };
    hills(-10, "#9fcf7a", 5, 1);
    hills(-8, "#78b45c", 3.6, 4);
    treeCard(scene, -5.2, -3.4, 0);
    treeCard(scene, 4.8, -3.8, 1);
    treeCard(scene, -6.8, 0.2, 1, 0.9);
    treeCard(scene, 6.2, -0.8, 0, 0.9);
    treeCard(scene, -3.4, -2.6, 2);
    treeCard(scene, 3.3, -2.4, 2, 0.9);
    treeCard(scene, 3.6, 2.6, 2, 0.8);
    // A paper flower patch or two.
    for (const [x, z, col] of [[-2.8, 2.6, "#ff8fb1"], [4.4, 0.8, "#ffd54d"], [-4.6, -1.2, "#ffffff"]] as const) {
      const b: Bounds = [-0.12, 0, 0.12, 0.34];
      const f = pivot(scene, x as number, 0, z as number);
      card(f, b, cutTex(b, [{ d: rr(-0.015, 0, 0.03, 0.22, 0.01), fill: "#4f9e4a" }, { d: ell(0, 0.25, 0.08, 0.08), fill: col as string }], (g) => fill(g, "#f2a23a", ell(0, 0.25, 0.03, 0.03)), x as number));
    }
  },
  raccoon, guard, stand,
  mark: (g, ch) => {
    g.clearRect(0, 0, 128, 128);
    g.save(); g.translate(64, 66); g.rotate(ch === "!" ? 0.12 : -0.1);
    g.font = "900 100px system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
    g.lineJoin = "round";
    g.lineWidth = 22; g.strokeStyle = "#b9b2a4"; g.strokeText(ch, 3, 5);
    g.lineWidth = 20; g.strokeStyle = "#fdfbf5"; g.strokeText(ch, 0, 0);
    g.fillStyle = ch === "!" ? "#e0584a" : "#ffc53d"; g.fillText(ch, 0, 0);
    g.restore();
    grain(g, 128, 128, ch === "!" ? 3 : 4);
  },
  frame(_t, _scene, camera) {
    for (const r of billboards) {
      r.yaw.rotation.y = Math.atan2(camera.position.x - r.root.position.x, camera.position.z - r.root.position.z);
    }
  },
};
