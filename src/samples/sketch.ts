// HAND-DRAWN SKETCHY (Lil Gator Game, picture-book sketches): everything sits on
// paper, filled with loose watercolour washes, outlined in wobbly sepia ink that
// "boils" (redraws itself) eight times a second, with pencil hatching in the
// shadows. Chunky, cute shapes; the motion is smooth but the lines live.
import * as THREE from "three";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import type { SampleStyle, StandRig } from "./types";
import { animateGuard, animateRaccoon, hash, type Acting, type GuardParts, type RaccoonParts } from "./anim";
import { mk, pivot, canvasTex, markText } from "./kit";

const acting: Acting = { squash: 0.6, overlap: 0.6, bounce: 0.07, crouch: 0.8, lean: 0.25, waddle: 0.05, take: 0.8, blink: true };
const frameU = { value: 0 };

let wash: THREE.Texture | null = null;
/** Watercolour: uneven pigment with darker pooled edges, drawn once. */
function washTex() {
  return wash ??= canvasTex(256, 256, (g) => {
    g.fillStyle = "#ffffff"; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 60; i++) {
      const x = hash(i) * 256, y = hash(i + 1) * 256, r = 20 + hash(i + 2) * 60;
      const gr = g.createRadialGradient(x, y, r * 0.2, x, y, r);
      const v = 200 + Math.floor(hash(i + 3) * 40);
      gr.addColorStop(0, `rgba(${v},${v},${v},0.14)`); gr.addColorStop(0.85, `rgba(${v - 40},${v - 40},${v - 40},0.2)`); gr.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
  }, true);
}
const paint = (c: number) => new THREE.MeshLambertMaterial({ color: new THREE.Color(c).lerp(new THREE.Color(0xfff8ea), 0.2).multiplyScalar(1.15), map: washTex() });
const S = (r: number) => new THREE.SphereGeometry(r, 22, 16);

/** Wobbly ink: silhouette shell plus crease lines, both jittered per drawn frame. */
const inkShell = new THREE.ShaderMaterial({
  side: THREE.BackSide,
  uniforms: { frame: frameU },
  vertexShader: `uniform float frame;
    float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,45.164)) + frame * 17.0) * 43758.5453); }
    void main(){
      float w = 0.035 + h(floor(position * 9.0)) * 0.03;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position + normal * w, 1.0);
    }`,
  fragmentShader: "void main(){ gl_FragColor = vec4(0.17, 0.11, 0.08, 1.0); }",
});
const creaseMat = new THREE.LineBasicMaterial({ color: 0x3d2b1f });
creaseMat.onBeforeCompile = (sh) => {
  sh.uniforms.frame = frameU;
  sh.vertexShader = "uniform float frame;\n" + sh.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
    transformed += (vec3(fract(sin(dot(position, vec3(3.1,7.7,5.3)) + frame) * 917.3), fract(sin(dot(position, vec3(9.2,1.3,4.1)) + frame) * 613.1), fract(sin(dot(position, vec3(2.7,6.1,8.9)) + frame) * 411.7)) - 0.5) * 0.03;`);
};
function ink(root: THREE.Object3D) {
  const list: THREE.Mesh[] = [];
  root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && !m.userData.noInk) list.push(m); });
  for (const m of list) {
    const s = new THREE.Mesh(m.geometry, inkShell); s.userData.noInk = true; m.add(s);
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry, 35), creaseMat);
    m.add(edges);
  }
}

function raccoon() {
  const root = new THREE.Group();
  const body = pivot(root);
  const grey = paint(0x9aa0ac), light = paint(0xfaf3e4), dark = paint(0x4a4552);
  const torso = mk(body, S(0.34), grey, 0, 0.4, -0.04);
  torso.scale.set(1.05, 0.9, 1.2);
  const head = pivot(body, 0, 0.74, 0.3);
  mk(head, S(0.28), grey, 0, 0, 0).scale.set(1.15, 0.92, 1);
  mk(head, S(0.17), dark, 0, 0.03, 0.14).scale.set(1.55, 0.55, 0.85);
  mk(head, S(0.13), light, 0, -0.08, 0.22).scale.set(1.1, 0.75, 1);
  const nose = mk(head, S(0.045), dark, 0, -0.04, 0.35);
  nose.userData.noInk = true;
  const lids: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const e = mk(head, S(0.045), new THREE.MeshBasicMaterial({ color: 0x2a1e18 }), s * 0.11, 0.05, 0.27, false);
    e.userData.noInk = true;
    const lid = mk(head, new THREE.BoxGeometry(0.1, 0.015, 0.02), new THREE.MeshBasicMaterial({ color: 0x2a1e18 }), s * 0.11, 0.05, 0.3, false);
    lid.visible = false; lid.userData.noInk = true;
    lids.push(lid);
  }
  const ears: THREE.Object3D[] = [];
  for (const s of [-1, 1]) { const e = pivot(head, s * 0.2, 0.2, -0.02); mk(e, new THREE.ConeGeometry(0.09, 0.16, 10), grey, 0, 0.06, 0).rotation.z = -s * 0.25; ears.push(e); }
  const mouth = pivot(head, 0, -0.17, 0.32);
  const legs: THREE.Object3D[] = [];
  for (const [x, z] of [[-0.15, 0.22], [0.15, 0.22], [-0.16, -0.25], [0.16, -0.25]]) {
    const l = pivot(body, x, 0.25, z);
    mk(l, new THREE.CapsuleGeometry(0.07, 0.12, 4, 10), dark, 0, -0.13, 0);
    legs.push(l);
  }
  const tail: THREE.Object3D[] = [];
  let parent: THREE.Object3D = pivot(body, 0, 0.45, -0.42);
  for (let i = 0; i < 4; i++) {
    const seg = pivot(parent, 0, 0, i === 0 ? 0 : -0.15);
    seg.userData.restX = i === 0 ? -0.55 : 0.12;
    mk(seg, S(0.13 - i * 0.01), i % 2 ? dark : grey, 0, 0, -0.07).scale.set(1, 1, 1.3);
    tail.push(seg);
    parent = seg;
  }
  ink(root);
  const parts: RaccoonParts = { root, body, torso, head, legs, tail, ears, lids, mouth };
  return { group: root, mouth, pose: (p: Parameters<typeof animateRaccoon>[1], t: number) => animateRaccoon(parts, p, t, acting) };
}

function guard() {
  const root = new THREE.Group();
  const body = pivot(root);
  const navy = paint(0x4f6aa0), skin = paint(0xf0c0a0);
  const legs: THREE.Object3D[] = [];
  for (const s of [-1, 1]) { const l = pivot(body, s * 0.15, 0.5, 0); mk(l, new THREE.CapsuleGeometry(0.1, 0.3, 4, 10), paint(0x3b4f7a), 0, -0.25, 0); legs.push(l); }
  mk(body, S(0.4), navy, 0, 0.98, 0).scale.set(1, 1.2, 0.85);
  const arms: THREE.Object3D[] = [];
  for (const s of [-1, 1]) { const a = pivot(body, s * 0.42, 1.25, 0); mk(a, new THREE.CapsuleGeometry(0.08, 0.36, 4, 10), navy, 0, -0.24, 0); arms.push(a); }
  const head = pivot(body, 0, 1.68, 0);
  mk(head, S(0.32), skin, 0, 0, 0);
  mk(head, S(0.07), skin, 0, -0.03, 0.31);
  const eyes: THREE.Object3D[] = [], lids: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const e = pivot(head, s * 0.12, 0.05, 0.29);
    mk(e, S(0.04), new THREE.MeshBasicMaterial({ color: 0x2a1e18 }), 0, 0, 0, false).userData.noInk = true;
    eyes.push(e);
    const lid = mk(head, new THREE.BoxGeometry(0.1, 0.015, 0.02), new THREE.MeshBasicMaterial({ color: 0x2a1e18 }), s * 0.12, 0.05, 0.32, false);
    lid.visible = false; lid.userData.noInk = true; lids.push(lid);
  }
  const brows: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const b = mk(head, new THREE.BoxGeometry(0.12, 0.02, 0.02), new THREE.MeshBasicMaterial({ color: 0x2a1e18 }), s * 0.12, 0.15, 0.29, false);
    b.userData.restY = 0.15; b.userData.restRot = 0; b.userData.noInk = true;
    brows.push(b);
  }
  const hat = pivot(head, 0, 0.24, 0);
  hat.userData.restY = 0.24;
  mk(hat, new THREE.CylinderGeometry(0.3, 0.33, 0.2, 20), paint(0x3b4f7a), 0, 0.06, 0);
  mk(hat, new THREE.CylinderGeometry(0.24, 0.24, 0.03, 20, 1, false, -Math.PI / 2, Math.PI), paint(0x2a2a30), 0, -0.02, 0.12);
  ink(root);
  const parts: GuardParts = { root, body, head, legs, arms, hat, eyes, brows, lids };
  return { group: root, pose: (p: Parameters<typeof animateGuard>[1], t: number) => animateGuard(parts, p, t, acting) };
}

function stand(): StandRig {
  const g = new THREE.Group();
  mk(g, new THREE.BoxGeometry(3.1, 2.3, 1.3), paint(0xf6ecd8), 0, 1.15, -0.3);
  mk(g, new THREE.BoxGeometry(3.2, 1.0, 0.9), paint(0xe2664e), 0, 0.5, 0.65);
  mk(g, new THREE.BoxGeometry(3.3, 0.08, 1.0), paint(0xc69a6a), 0, 1.04, 0.65);
  for (let i = 0; i < 8; i++) {
    const a = mk(g, new THREE.BoxGeometry(0.4, 0.03, 1.15), paint(i % 2 ? 0xf6ecd8 : 0xe2664e), -1.4 + i * 0.4, 2.25, 0.55);
    a.rotation.x = 0.45;
  }
  const sign = mk(g, new THREE.PlaneGeometry(1.9, 0.5), new THREE.MeshBasicMaterial({ transparent: true, map: canvasTex(512, 128, (c) => {
    c.fillStyle = "#f6d070"; c.beginPath(); c.ellipse(256, 64, 240, 56, -0.02, 0, Math.PI * 2); c.fill();
    c.strokeStyle = "#3d2b1f"; c.lineWidth = 5; c.stroke();
    c.fillStyle = "#3d2b1f"; c.font = "700 64px 'Comic Sans MS', 'Chalkboard SE', cursive"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("snacks!", 256, 68);
  }) }), 0, 2.75, 0.4, false);
  sign.userData.noInk = true;
  const dog = new THREE.Group();
  mk(dog, new THREE.CapsuleGeometry(0.06, 0.2, 4, 10), paint(0xd99a3a), 0, 0, 0).rotation.z = Math.PI / 2;
  mk(dog, new THREE.CylinderGeometry(0.014, 0.014, 0.2, 6), paint(0xf6ecd8), 0.2, 0, 0).rotation.z = Math.PI / 2;
  dog.position.set(-0.6, 1.13, 0.7);
  dog.userData.home = dog.position.clone();
  g.add(dog);
  ink(g);
  return { group: g, cornDog: dog, counterTop: 1.08, pose: () => {} };
}

/** Pencil hatching in the darker areas, plus paper tooth over everything. */
const hatch = {
  uniforms: { tDiffuse: { value: null }, resolution: { value: new THREE.Vector2(1, 1) }, frame: frameU, dpr: { value: 1 } },
  vertexShader: "varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }",
  fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 resolution; uniform float frame; uniform float dpr; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)) + frame) * 43758.5453); }
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      vec2 px = vUv * resolution / dpr;
      float lum = dot(c, vec3(0.3,0.59,0.11));
      float wob = h(floor(px / 18.0)) * 2.0;
      float l1 = smoothstep(0.92, 0.98, abs(sin((px.x + px.y + wob) * 0.45)));
      float l2 = smoothstep(0.92, 0.98, abs(sin((px.x - px.y + wob) * 0.45)));
      float ink = l1 * step(lum, 0.36) * 0.55 + l2 * step(lum, 0.24) * 0.55;
      c = mix(c, vec3(0.3, 0.22, 0.17), ink);
      c *= 0.97 + 0.03 * h(floor(px));
      gl_FragColor = vec4(c, 1.0);
    }`,
};

export const sketch: SampleStyle = {
  id: "sketch", name: "Hand-drawn sketchy", fov: 30,
  setup(scene) {
    // Paper everywhere: sky and ground are the same sheet with a loose watercolour horizon.
    scene.background = canvasTex(512, 256, (c) => {
      c.fillStyle = "#fbf4e6"; c.fillRect(0, 0, 512, 256);
      c.fillStyle = "rgba(140,190,230,0.35)";
      for (let i = 0; i < 6; i++) { c.beginPath(); c.ellipse(hash(i) * 512, 30 + hash(i + 4) * 60, 90, 22, 0, 0, Math.PI * 2); c.fill(); }
      c.strokeStyle = "rgba(60,43,31,0.5)"; c.lineWidth = 2;
      for (let i = 0; i < 5; i++) { const x = hash(i + 9) * 512, y = 40 + hash(i + 2) * 50; c.beginPath(); c.arc(x, y, 18, Math.PI, 0); c.arc(x + 30, y - 6, 22, Math.PI, 0); c.arc(x + 62, y, 16, Math.PI, 0); c.stroke(); }
    });
    scene.add(new THREE.HemisphereLight(0xffffff, 0xe8dcc8, 2.3));
    const sun = new THREE.DirectionalLight(0xffffff, 1.4);
    sun.position.set(-5, 9, 6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.bias = -0.0005;
    Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9 });
    scene.add(sun);
    const ground = mk(scene, new THREE.CircleGeometry(30, 48), paint(0xc8dca0), 0, 0, 0);
    ground.rotation.x = -Math.PI / 2;
    const path = mk(scene, new THREE.CircleGeometry(5.5, 40), paint(0xf0dfbc), 0, 0.01, 0.6);
    path.rotation.x = -Math.PI / 2;
    for (const [x, z, r] of [[-5.5, -3.5, 1.1], [5, -4, 1.4], [6.3, 1.4, 0.9]]) {
      const tree = new THREE.Group();
      mk(tree, new THREE.CylinderGeometry(0.1, 0.16, 1.4, 8), paint(0x9a6a46), 0, 0.7, 0);
      mk(tree, S(r), paint(0x7fb060), 0, 1.4 + r * 0.7, 0);
      tree.position.set(x, 0, z);
      ink(tree);
      scene.add(tree);
    }
  },
  raccoon, guard, stand,
  frame(t) { frameU.value = Math.floor(t * 8); }, // the ink redraws eight times a second
  post(renderer, scene, camera) {
    const c = new EffectComposer(renderer);
    c.addPass(new RenderPass(scene, camera));
    const hp = new ShaderPass(hatch);
    hp.uniforms.frame = frameU;
    c.addPass(hp);
    c.addPass(new OutputPass());
    return {
      render: () => c.render(),
      setSize: (w, h) => { const d = renderer.getPixelRatio(); c.setPixelRatio(d); c.setSize(w, h); hp.uniforms.resolution.value.set(w * d, h * d); hp.uniforms.dpr.value = d; },
    };
  },
  mark: (g, ch) => markText(g, ch, { font: "700 100px 'Comic Sans MS', 'Chalkboard SE', cursive", fill: "#3d2b1f", rot: 0.15 }),
};
