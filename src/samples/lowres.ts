// LOW-RES PIXEL 3D (A Short Hike spirit): the whole 3D scene is drawn into a small
// render target (about a quarter of the screen's pixels) and blown up with nearest
// filtering, so every edge is a staircase of chunky pixels. Cosy limited palette,
// 3-band toon light, a 1-pixel dark outline found from depth in the low-res image,
// and soft peach-blue fog. Characters are chunky with big heads. Motion is simple,
// bouncy and exaggerated in silhouette (huge squash and stretch, big poses), and
// every character and the camera move on whole low-res pixels, so nothing shimmers.
import * as THREE from "three";
import type { Pose, SampleStyle, StandRig } from "./types";
import { mk, pivot, canvasTex } from "./kit";

const LOOP = 7;
const PIXEL = 4.5; // device pixels per low-res pixel
const seg = (t: number, a: number, b: number) => Math.min(1, Math.max(0, (t - a) / (b - a)));
const wob = (tau: number, amp: number, freq: number, decay: number) => (tau < 0 ? 0 : amp * Math.exp(-decay * tau) * Math.cos(freq * tau));
const lowSize = { w: 284, h: 160 };
const snapRoots: THREE.Object3D[] = [];

// 3-band toon ramp.
const ramp = (() => {
  const t = new THREE.DataTexture(new Uint8Array([70, 160, 255]), 3, 1, THREE.RedFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
})();
const cache = new Map<number, THREE.Material>();
const toon = (c: number) => {
  if (!cache.has(c)) cache.set(c, new THREE.MeshToonMaterial({ color: c, gradientMap: ramp }));
  return cache.get(c)!;
};
const unlit = (c: number) => new THREE.MeshBasicMaterial({ color: c });
// Low-poly shapes: few segments read as chunky at low res.
const S = (r: number) => new THREE.SphereGeometry(r, 10, 7);
const B = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const Cy = (rt: number, rb: number, h: number, n = 8) => new THREE.CylinderGeometry(rt, rb, h, n);

// Cosy palette.
const P = {
  grey: 0x9a98a6, greyLight: 0xd9d4cc, mask: 0x3a3442, ink: 0x221c26, pink: 0xe08a8a,
  navy: 0x34477a, navyDark: 0x26315a, skin: 0xf0b48a, hair: 0x6a4630, gold: 0xf2c14e,
  grass: 0x8cbf66, grass2: 0x78ad5a, path: 0xe8cf9c, pine: 0x3f7f5a, pine2: 0x4f9a68, trunk: 0x8a5a3c,
  rock: 0xa6a0a8, red: 0xe0604e, cream: 0xfff0d2, wood: 0xc08a5a, mustard: 0xe39a33, sky: 0x9fd6e8, peach: 0xf6d3b4,
};

/** Volume-keeping squash/stretch: s > 1 tall and thin, s < 1 short and fat. */
function stretch(o: THREE.Object3D, s: number) {
  const w = 1 / Math.sqrt(s);
  o.scale.set(w, s, w);
}

// ---------- raccoon ----------
function raccoon() {
  const root = new THREE.Group();
  snapRoots.push(root);
  const body = pivot(root);
  mk(body, S(0.27), toon(P.grey), 0, 0.32, -0.05).scale.set(1, 0.9, 1.25);
  mk(body, S(0.16), toon(P.greyLight), 0, 0.3, 0.13).scale.set(1, 0.9, 0.7);
  const head = pivot(body, 0, 0.66, 0.2);
  mk(head, S(0.36), toon(P.grey), 0, 0, 0).scale.set(1.15, 0.92, 1);
  mk(head, B(0.66, 0.15, 0.3), toon(P.mask), 0, 0.03, 0.2); // mask band
  mk(head, S(0.15), toon(P.greyLight), 0, -0.13, 0.27).scale.set(1.2, 0.7, 1);
  mk(head, B(0.09, 0.07, 0.06), unlit(P.ink), 0, -0.07, 0.42); // nose
  const eyes: THREE.Mesh[] = [];
  for (const s of [-1, 1]) {
    eyes.push(mk(head, B(0.08, 0.11, 0.04), unlit(0xffffff), s * 0.14, 0.04, 0.36, false));
    mk(head, B(0.12, 0.06, 0.06), toon(P.greyLight), s * 0.15, 0.17, 0.3, false); // light brows
  }
  const ears: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    const e = pivot(head, s * 0.24, 0.24, -0.03);
    mk(e, new THREE.ConeGeometry(0.13, 0.24, 4), toon(P.grey), 0, 0.1, 0).rotation.y = Math.PI / 4;
    e.rotation.z = -s * 0.3;
    ears.push(e);
  }
  const mouth = pivot(head, 0, -0.22, 0.36);
  const legs: THREE.Group[] = [];
  for (const [x, z] of [[-0.14, 0.14], [0.14, 0.14], [-0.14, -0.24], [0.14, -0.24]]) {
    const l = pivot(body, x, 0.2, z);
    mk(l, B(0.12, 0.2, 0.13), toon(P.mask), 0, -0.1, 0);
    legs.push(l);
  }
  const tail = pivot(body, 0, 0.36, -0.36);
  for (let i = 0; i < 4; i++) mk(tail, Cy(0.13 - i * 0.015, 0.14 - i * 0.015, 0.15, 8), toon(i % 2 ? P.mask : P.grey), 0, 0, -0.07 - i * 0.14).rotation.x = Math.PI / 2;

  function pose(p: Pose, t: number) {
    const lt = ((t % LOOP) + LOOP) % LOOP;
    root.position.set(p.x, p.y, p.z);
    root.rotation.y = p.facing;
    let y = 0, s = 1, pitch = 0, hx = 0, tailX = -0.5, tailY = 0;
    let leg = [0, 0, 0, 0];
    let earX = 0;
    if (p.gait === "sneak") { // exaggerated tiptoe: low, then up on its toes
      const ph = (p.cycle * 2) % 1, k = Math.sin(ph * Math.PI);
      y = k * 0.16; s = 0.72 + k * 0.32; hx = 0.25 - k * 0.2;
      const sw = Math.sin(p.cycle * Math.PI * 2) * 0.9;
      leg = [sw, -sw, -sw, sw];
      earX = -0.5; tailX = -0.2 + k * 0.4; tailY = Math.sin(p.cycle * Math.PI * 2) * 0.5;
    } else if (p.gait === "run") { // bounding gallop: flat on the ground, a long stretch in the air
      const ph = (p.cycle * 2) % 1, k = Math.sin(ph * Math.PI);
      y = k * 0.3; s = 1 - 0.4 * Math.cos(ph * Math.PI * 2); pitch = 0.35 - k * 0.3;
      leg = [-1.3 * k, -1.3 * k, 1.3 * k, 1.3 * k];
      earX = -1; tailX = 0.4;
    } else if (p.gait === "hop") {
      const h = p.hop;
      s = h < 0.15 ? 1 - 0.45 * Math.sin((h / 0.15) * Math.PI / 2) : h < 0.3 ? 0.55 + (h - 0.15) / 0.15 * 0.95 : h < 0.85 ? 1.5 - (h - 0.3) / 0.55 * 0.5 : 1 - 0.4 * Math.sin(((h - 0.85) / 0.15) * Math.PI / 2);
      pitch = h < 0.5 ? -0.5 : 0.4;
      const tuck = h < 0.5 ? 1 : -1;
      leg = [-1.1 * tuck, -1.1 * tuck, 1.1 * tuck, 1.1 * tuck];
      earX = h < 0.5 ? -1 : 0.6; tailX = h < 0.5 ? 0.6 : -1.0;
    } else { // idle: crouched hiding, or on the counter
      const onCounter = p.y > 0.5;
      if (!onCounter && lt > 2 && lt < 3.1) { s = 0.7 + Math.sin(lt * 9) * 0.03; hx = 0.2; earX = -0.6; } // pressed flat, peeking
      if (onCounter) {
        // Lands with a big squash, then rears up proudly with the prize, then freezes on "!".
        s = 1 + wob(lt - 3.6, -0.4, 22, 8);
        const rear = seg(lt, 3.8, 3.95) - seg(lt, 4.1, 4.2);
        pitch = -0.7 * rear; s += 0.25 * rear;
        leg = [-1.2 * rear, -1.2 * rear, 0, 0];
        if (lt > 4.1) { s = 1.25 + wob(lt - 4.1, 0.2, 30, 10); earX = -0.4; } // stiff with fright
        tailY = Math.sin(lt * 14) * 0.6 * rear;
      }
      if (!onCounter && lt > 6.4) { s = 1; }
    }
    // Landing squash after the hop down.
    if (p.gait === "run") s *= 1 + wob(lt - 5.0, -0.25, 22, 9);
    body.position.y = y;
    stretch(body, s);
    body.rotation.x = pitch;
    head.rotation.set(hx, p.look, 0);
    // Counter the body's squash on the head a little so the face stays readable.
    stretch(head, 1 / Math.sqrt(s));
    legs.forEach((l, i) => { l.rotation.x = leg[i]; });
    ears.forEach((e) => { e.rotation.x = earX; });
    tail.rotation.set(tailX, tailY, 0);
    const big = lt > 4.1 && lt < 5.0 ? 1.5 : 1;
    eyes.forEach((e) => e.scale.set(big, big, 1));
  }
  return { group: root, mouth, pose };
}

// ---------- guard ----------
function guard() {
  const root = new THREE.Group();
  root.scale.setScalar(0.85);
  snapRoots.push(root);
  const body = pivot(root);
  const legs: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    const l = pivot(body, s * 0.14, 0.42, 0);
    mk(l, B(0.18, 0.36, 0.2), toon(P.navyDark), 0, -0.2, 0);
    mk(l, B(0.2, 0.1, 0.3), unlit(P.ink), 0, -0.38, 0.04);
    legs.push(l);
  }
  const torso = pivot(body, 0, 0.42, 0);
  mk(torso, B(0.56, 0.62, 0.4), toon(P.navy), 0, 0.31, 0);
  mk(torso, B(0.58, 0.08, 0.42), unlit(P.ink), 0, 0.04, 0); // belt
  mk(torso, B(0.18, 0.28, 0.04), toon(0xbfd4f2), 0, 0.46, 0.2); // shirt
  mk(torso, B(0.1, 0.1, 0.04), toon(P.gold), -0.16, 0.42, 0.21); // badge
  const arms: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    const a = pivot(torso, s * 0.35, 0.56, 0);
    mk(a, B(0.15, 0.44, 0.16), toon(P.navy), 0, -0.2, 0);
    mk(a, B(0.15, 0.13, 0.15), toon(P.skin), 0, -0.47, 0);
    arms.push(a);
  }
  // Big head, big cap.
  const head = pivot(torso, 0, 0.62, 0);
  mk(head, S(0.42), toon(P.skin), 0, 0.36, 0).scale.set(1.05, 0.95, 1);
  mk(head, B(0.12, 0.1, 0.1), toon(0xd98f68), 0, 0.3, 0.42); // nose
  mk(head, B(0.3, 0.07, 0.06), toon(P.hair), 0, 0.2, 0.4); // moustache
  const eyes: THREE.Mesh[] = [];
  for (const s of [-1, 1]) eyes.push(mk(head, B(0.08, 0.13, 0.04), unlit(P.ink), s * 0.15, 0.42, 0.39, false));
  const brows: THREE.Mesh[] = [];
  for (const s of [-1, 1]) brows.push(mk(head, B(0.15, 0.05, 0.04), unlit(P.hair), s * 0.15, 0.56, 0.38, false));
  const hat = pivot(head, 0, 0.66, 0);
  mk(hat, Cy(0.4, 0.42, 0.26, 8), toon(P.navyDark), 0, 0.08, 0);
  mk(hat, B(0.6, 0.06, 0.3), unlit(P.ink), 0, -0.04, 0.38);
  mk(hat, B(0.12, 0.12, 0.04), toon(P.gold), 0, 0.1, 0.41);

  function pose(p: Pose, t: number) {
    const lt = ((t % LOOP) + LOOP) % LOOP;
    root.position.set(p.x, 0, p.z);
    root.rotation.y = p.facing;
    let y = 0, s = 1, pitch = 0, roll = 0, hatY = 0, hatR = 0, eye = 1, eyeH = 1, browY = 0, browR = 0, headZ = 0;
    let lg = [0, 0], ax = [0, 0], az = [-0.1, 0.1];
    if (p.gait === "walk") { // stiff bouncy march
      const c = p.cycle * Math.PI * 2, ph = (p.cycle * 2) % 1;
      y = Math.sin(ph * Math.PI) * 0.14; s = 1 - 0.14 * Math.cos(ph * Math.PI * 2);
      lg = [Math.sin(c) * 0.8, -Math.sin(c) * 0.8];
      ax = [-Math.sin(c) * 1.1, Math.sin(c) * 1.1];
      roll = Math.sin(c) * 0.12;
    } else if (p.gait === "look" && p.alert === 1) { // leans in, hand on chin, head cocked
      pitch = 0.18; s = 0.92;
      ax = [0, -2.3]; az = [-0.1, -0.4];
      headZ = 0.25 * Math.sign(Math.sin((lt - 2.6) * 3.2));
      eyeH = 0.45; browR = 0.3;
    } else if (p.alert === 2 && p.gait !== "lunge") { // the take: a huge stretched jump, arms straight up, cap flies
      const a = p.alertAge;
      if (a < 0.08) s = 1 - (a / 0.08) * 0.4;
      else if (a < 0.5) { const u = (a - 0.08) / 0.42; y = Math.sin(u * Math.PI) * 0.45; s = 1.5 - u * 0.5; }
      else s = 1 + wob(a - 0.5, -0.35, 20, 7);
      const up = a < 0.55 ? 1 : 0.5;
      ax = [0, 0]; az = [-2.9 * up, 2.9 * up];
      hatY = a < 0.8 ? Math.sin(Math.min(1, a / 0.8) * Math.PI) * 0.5 : 0;
      hatR = a < 0.8 ? Math.sin(Math.min(1, a / 0.8) * Math.PI) * 0.6 : 0;
      eye = 1.7; browY = 0.08;
    } else if (p.gait === "lunge") { // big diving leaps, arms locked straight ahead
      const ph = p.cycle % 1, k = Math.sin(ph * Math.PI);
      y = k * 0.3; s = 1 + 0.25 * k - 0.25 * (1 - k); pitch = 0.65;
      lg = [-1.1 * k, 1.1 * k];
      ax = [-1.75 + Math.sin(lt * 18) * 0.12, -1.75 - Math.sin(lt * 18) * 0.12];
      eye = 1.4; browY = 0.06; browR = -0.3;
    } else if (lt > 6.4) { // out of breath, gasping
      s = 1 + Math.sin(lt * 14) * 0.07; pitch = 0.25;
      ax = [0.2, 0.2];
    }
    body.position.y = y;
    stretch(body, s);
    body.rotation.set(pitch, 0, roll);
    head.rotation.set(0, p.look, headZ);
    stretch(head, 1 / Math.sqrt(s));
    legs.forEach((l, i) => { l.rotation.x = lg[i]; });
    arms.forEach((a, i) => { a.rotation.set(ax[i], 0, az[i]); });
    hat.position.y = 0.66 + hatY;
    hat.rotation.z = hatR;
    eyes.forEach((e) => e.scale.set(eye, eye * eyeH, 1));
    brows.forEach((b, i) => { b.position.y = 0.56 + browY; b.rotation.z = (i ? -1 : 1) * browR; });
  }
  return { group: root, pose };
}

// ---------- snack stand ----------
function stand(): StandRig {
  const g = new THREE.Group();
  mk(g, B(3.0, 2.2, 1.2), toon(P.cream), 0, 1.1, -0.3);
  mk(g, B(3.1, 1.0, 0.9), toon(P.red), 0, 0.5, 0.65); // counter
  mk(g, B(3.3, 0.12, 1.0), toon(P.wood), 0, 1.06, 0.65);
  for (let i = 0; i < 6; i++) { // chunky awning stripes
    const a = mk(g, B(0.52, 0.1, 1.3), toon(i % 2 ? P.cream : P.red), -1.3 + i * 0.52, 2.35, 0.7);
    a.rotation.x = 0.35;
  }
  for (const s of [-1, 1]) mk(g, B(0.1, 1.3, 0.1), toon(P.wood), s * 1.45, 1.7, 1.25);
  // Big bold sign: drawn small with no smoothing so the letters are already pixel-art.
  const tex = canvasTex(64, 16, (c) => {
    c.imageSmoothingEnabled = false;
    c.fillStyle = "#f2c14e"; c.fillRect(0, 0, 64, 16);
    c.fillStyle = "#b0442f"; c.fillRect(0, 15, 64, 1);
    c.fillStyle = "#3a2430"; c.font = "bold 13px monospace"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("SNACKS", 32, 9);
  });
  tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false;
  mk(g, new THREE.PlaneGeometry(2.6, 0.65), new THREE.MeshBasicMaterial({ map: tex }), 0, 0.55, 1.11, false);
  // Snacks on the back shelf.
  for (let i = 0; i < 4; i++) mk(g, B(0.25, 0.3, 0.2), toon([P.mustard, 0x7fb0d8, P.pink, 0x9ccf7a][i]), -0.9 + i * 0.6, 1.5, 0.32);
  const dog = new THREE.Group();
  mk(dog, new THREE.CapsuleGeometry(0.08, 0.2, 2, 6), toon(P.mustard), 0, 0, 0).rotation.z = Math.PI / 2;
  mk(dog, B(0.2, 0.03, 0.03), toon(P.wood), 0.22, 0, 0);
  dog.position.set(-0.6, 1.2, 0.7);
  dog.userData.home = dog.position.clone();
  g.add(dog);
  return { group: g, cornDog: dog, counterTop: 1.12, pose: () => {} };
}

function setDressing(scene: THREE.Scene) {
  const ground = mk(scene, new THREE.CircleGeometry(40, 24), toon(P.grass), 0, 0, 0);
  ground.rotation.x = -Math.PI / 2;
  const path = mk(scene, new THREE.CircleGeometry(5.2, 12), toon(P.path), 0, 0.01, 0.8);
  path.rotation.x = -Math.PI / 2;
  // Chunky pines, a few rocks, grass tufts, a fence.
  const pine = (x: number, z: number, h: number) => {
    const p = pivot(scene, x, 0, z);
    mk(p, Cy(0.15, 0.2, 0.6, 6), toon(P.trunk), 0, 0.3, 0);
    for (let i = 0; i < 3; i++) mk(p, new THREE.ConeGeometry((1 - i * 0.25) * h * 0.45, h * 0.5, 7), toon(i % 2 ? P.pine2 : P.pine), 0, 0.6 + i * h * 0.27 + h * 0.2, 0);
  };
  for (const [x, z, h] of [[-5.5, -3.5, 3], [-7, -1, 2.4], [5.2, -3.8, 3.4], [6.8, -0.8, 2.5], [-3.2, -6, 3.2], [2.6, -6.5, 2.8], [9, -5, 3.6], [-9.5, -5, 3.4]]) pine(x, z, h);
  for (const [x, z, r] of [[-4, 2.6, 0.4], [4.3, 2.8, 0.3], [3.5, -1.8, 0.45]]) mk(scene, new THREE.IcosahedronGeometry(r, 0), toon(P.rock), x, r * 0.5, z);
  for (const [x, z] of [[-2.6, 3.0], [2.4, 3.3], [-5, 0.8], [5.4, 1.2], [1.2, -2.6]]) {
    for (let i = 0; i < 3; i++) mk(scene, new THREE.ConeGeometry(0.07, 0.3, 4), toon(P.grass2), x + i * 0.12 - 0.12, 0.15, z + (i % 2) * 0.1);
  }
  for (let i = 0; i < 6; i++) {
    mk(scene, B(0.12, 0.6, 0.12), toon(P.wood), 3.2 + i * 0.7, 0.3, -2.4 - i * 0.12);
    if (i < 5) mk(scene, B(0.72, 0.08, 0.06), toon(P.wood), 3.55 + i * 0.7, 0.45, -2.46 - i * 0.12).rotation.y = 0.17;
  }
  // Distant hills for fog layers.
  for (const [x, z, r] of [[-12, -16, 7], [2, -20, 9], [15, -15, 7]]) mk(scene, new THREE.IcosahedronGeometry(r, 1), toon(0x9cc48a), x, -r * 0.45, z, false);
}

// Final pass: nearest upscale, 1-pixel depth outline, sRGB out.
const upscale = {
  uniforms: { tColor: { value: null as THREE.Texture | null }, tDepth: { value: null as THREE.Texture | null }, texel: { value: new THREE.Vector2() }, near: { value: 0.1 }, far: { value: 200 } },
  vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
  fragmentShader: `uniform sampler2D tColor; uniform sampler2D tDepth; uniform vec2 texel; uniform float near; uniform float far; varying vec2 vUv;
    float lin(vec2 uv){ float z = texture2D(tDepth, uv).x; return (near * far) / (far - z * (far - near)); }
    void main(){
      vec3 c = texture2D(tColor, vUv).rgb;
      float d = lin(vUv);
      float edge = 0.0;
      vec2 o[4]; o[0] = vec2(texel.x, 0.0); o[1] = vec2(-texel.x, 0.0); o[2] = vec2(0.0, texel.y); o[3] = vec2(0.0, -texel.y);
      for (int i = 0; i < 4; i++) { float n = lin(vUv + o[i]); edge = max(edge, step(0.18 + d * 0.03, d - n)); }
      c = mix(c, vec3(0.13, 0.1, 0.16), edge * 0.85);
      gl_FragColor = linearToOutputTexel(vec4(c, 1.0));
    }`,
};

export const lowres: SampleStyle = {
  id: "lowres", name: "Low-res pixel 3D (cosy hike)", fov: 30,
  setup(scene, renderer) {
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.shadowMap.type = THREE.BasicShadowMap;
    scene.background = canvasTex(4, 64, (g) => {
      const gr = g.createLinearGradient(0, 0, 0, 64);
      gr.addColorStop(0, "#7fc4e0"); gr.addColorStop(0.6, "#bfe3ea"); gr.addColorStop(1, "#f6d3b4");
      g.fillStyle = gr; g.fillRect(0, 0, 4, 64);
    });
    scene.fog = new THREE.Fog(0xe6dcc8, 13, 30);
    scene.add(new THREE.HemisphereLight(0xfff4e0, 0x8fae7a, 1.6));
    const sun = new THREE.DirectionalLight(0xfff0d8, 2.2);
    sun.position.set(-5, 9, 6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(512, 512);
    sun.shadow.bias = -0.002;
    Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8 });
    scene.add(sun);
    setDressing(scene);
  },
  raccoon, guard, stand,
  frame(_t, _scene, camera) {
    // Pan (not orbit) with a fixed view direction, stepping the camera and the
    // characters on whole low-res pixels so edges never crawl.
    const target = new THREE.Vector3(0, 0.75, 0.2);
    const ref = new THREE.Vector3(0, 4.6, 10);
    const pan = camera.position.x * 0.6;
    camera.position.copy(ref);
    camera.lookAt(target.x, target.y, target.z);
    camera.position.x = ref.x + pan;
    const dist = ref.distanceTo(target);
    const pix = (2 * dist * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) / lowSize.h;
    // Camera: snap along its own right axis (the pan direction is horizontal).
    camera.position.x = Math.round(camera.position.x / pix) * pix;
    camera.updateMatrixWorld();
    const v = new THREE.Vector3();
    for (const r of snapRoots) {
      v.copy(r.position).applyMatrix4(camera.matrixWorldInverse);
      const pz = (2 * -v.z * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) / lowSize.h;
      v.x = Math.round(v.x / pz) * pz;
      v.y = Math.round(v.y / pz) * pz;
      r.position.copy(v.applyMatrix4(camera.matrixWorld));
    }
  },
  post(renderer, scene, camera) {
    const rt = new THREE.WebGLRenderTarget(lowSize.w, lowSize.h, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true });
    rt.depthTexture = new THREE.DepthTexture(lowSize.w, lowSize.h);
    rt.depthTexture.minFilter = rt.depthTexture.magFilter = THREE.NearestFilter;
    const mat = new THREE.ShaderMaterial({ ...upscale, depthTest: false, depthWrite: false });
    mat.uniforms.tColor.value = rt.texture;
    mat.uniforms.tDepth.value = rt.depthTexture;
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
    quad.frustumCulled = false;
    const qs = new THREE.Scene();
    qs.add(quad);
    const qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    return {
      render() {
        mat.uniforms.near.value = camera.near; mat.uniforms.far.value = camera.far;
        renderer.setRenderTarget(rt);
        renderer.render(scene, camera);
        renderer.setRenderTarget(null);
        renderer.render(qs, qc);
      },
      setSize(w, h) {
        const d = renderer.getPixelRatio();
        lowSize.h = Math.max(60, Math.round((h * d) / PIXEL));
        lowSize.w = Math.max(60, Math.round((w * d) / PIXEL));
        rt.setSize(lowSize.w, lowSize.h);
        mat.uniforms.texel.value.set(1 / lowSize.w, 1 / lowSize.h);
      },
    };
  },
  mark(g, ch) {
    // Pixel-art marks on an 8x12 grid with a dark outline.
    g.clearRect(0, 0, 128, 128);
    g.imageSmoothingEnabled = false;
    const q = [".XXXX.", "XX..XX", "XX..XX", "...XX.", "..XX..", "..XX..", "......", "..XX.."];
    const e = ["..XX..", "..XX..", "..XX..", "..XX..", "..XX..", "..XX..", "......", "..XX.."];
    const rows = ch === "?" ? q : e;
    const cell = 12, ox = 28, oy = 16;
    const fill = (col: string, grow: number) => {
      g.fillStyle = col;
      rows.forEach((r, y) => [...r].forEach((k, x) => { if (k === "X") g.fillRect(ox + x * cell - grow, oy + y * cell - grow, cell + grow * 2, cell + grow * 2); }));
    };
    fill("#2a1f2e", 9);
    fill("#ffffff", 5);
    fill(ch === "!" ? "#e0604e" : "#f2c14e", 0);
  },
};
