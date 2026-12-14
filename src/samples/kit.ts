// Small helpers shared by the sample styles.
import * as THREE from "three";

export function mk(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, shadow = true) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = shadow;
  m.receiveShadow = shadow;
  parent.add(m);
  return m;
}

export function pivot(parent: THREE.Object3D, x = 0, y = 0, z = 0) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}

export function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, repeat = false) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Vertical gradient for skies. */
export function skyTex(stops: [number, string][]) {
  return canvasTex(4, 256, (g) => {
    const gr = g.createLinearGradient(0, 0, 0, 256);
    for (const [o, c] of stops) gr.addColorStop(o, c);
    g.fillStyle = gr;
    g.fillRect(0, 0, 4, 256);
  });
}

export function stripes(a: string, b: string, n: number, w = 256, h = 16) {
  return canvasTex(w, h, (g) => {
    for (let i = 0; i < n; i++) { g.fillStyle = i % 2 ? b : a; g.fillRect((i * w) / n, 0, w / n + 1, h); }
  });
}

/** Deterministic lumps: push each vertex in or out a little (for handmade, sculpted shapes). */
export function lumpy(geo: THREE.BufferGeometry, amount: number, seed = 1) {
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n = Math.sin(v.x * 9.1 + seed) * Math.sin(v.y * 7.3 + seed * 2) * Math.sin(v.z * 8.7 + seed * 3);
    const len = v.length() || 1;
    v.multiplyScalar(1 + (n * amount) / len);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

export function markText(g: CanvasRenderingContext2D, ch: string, opts: { font: string; fill: string; stroke?: string; strokeW?: number; bg?: string; rot?: number }) {
  g.clearRect(0, 0, 128, 128);
  g.save();
  g.translate(64, 64);
  g.rotate(opts.rot ?? 0);
  if (opts.bg) { g.fillStyle = opts.bg; g.beginPath(); g.arc(0, 0, 54, 0, Math.PI * 2); g.fill(); }
  g.font = opts.font;
  g.textAlign = "center";
  g.textBaseline = "middle";
  if (opts.stroke) { g.lineWidth = opts.strokeW ?? 8; g.strokeStyle = opts.stroke; g.lineJoin = "round"; g.strokeText(ch, 0, 6); }
  g.fillStyle = opts.fill;
  g.fillText(ch, 0, 6);
  g.restore();
}
