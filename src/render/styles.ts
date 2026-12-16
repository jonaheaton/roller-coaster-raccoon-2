// Art styles ("looks"): one palette, material recipe, colour grade and post-processing
// chain each. Lighting comes from the time of day (timeofday.ts), so every look has a
// night, early morning, daytime, afternoon and early evening version.
// Models ask the active style for materials by colour *name*. Pick a look with ?style=<id>.
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { HorizontalTiltShiftShader } from "three/examples/jsm/shaders/HorizontalTiltShiftShader.js";
import { VerticalTiltShiftShader } from "three/examples/jsm/shaders/VerticalTiltShiftShader.js";

export type ColorName =
  | "grass" | "grass2" | "path" | "red" | "cream" | "blue" | "green" | "pink" | "yellow" | "wood" | "metal"
  | "dark" | "water" | "foliage" | "stone" | "sky" | "fur" | "furLight" | "mask" | "scarf0" | "scarf1" | "bulb" | "gold";

export type MatOpts = { emissive?: boolean; transparent?: boolean; opacity?: number; smooth?: boolean; map?: THREE.Texture };

export type StyleId = "greybox" | "cel" | "toon" | "diorama" | "paper" | "poster" | "clay" | "comic";

export type Style = {
  id: StyleId;
  name: string;
  palette: Record<ColorName, number>;
  outline: number | null; // ink colour for inverted-hull outlines, or none
  shadows: boolean;
  /** How this look bends the time-of-day light: pull the sky toward a colour, scale the light. */
  grade: { skyTo: number | null; skyAmt: number; light: number; fogNear: number; fogFar: number; shadowSoft: number };
  material(c: ColorName | number, o?: MatOpts): THREE.Material;
  post(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera): Post;
};

/** setGlow: bloom strength from the time of day (0 in daylight turns the pass off). */
export type Post = { render(): void; setSize(w: number, h: number): void; setGlow(k: number): void };

const base = {
  grass2: 0, scarf0: 0xff8a3d, scarf1: 0x3ec7c2, bulb: 0xffe7a3, gold: 0xe8b84a,
};

type Recipe = "standard" | "toon" | "lambert" | "paper" | "poster" | "clay" | "comic";

function makeMaterialFactory(palette: Record<ColorName, number>, recipe: Recipe, flat: boolean, tint: (hex: number) => number = (h) => h) {
  const cache = new Map<string, THREE.Material>();
  let gradient: THREE.DataTexture | null = null;
  let grain: THREE.Texture | null = null;
  let thumb: THREE.Texture | null = null;
  const steps = (v: number[]) => {
    const g = new THREE.DataTexture(new Uint8Array(v), v.length, 1, THREE.RedFormat);
    g.minFilter = g.magFilter = THREE.NearestFilter;
    g.needsUpdate = true;
    return g;
  };
  return (c: ColorName | number, o: MatOpts = {}) => {
    const key = `${c}|${o.emissive}|${o.transparent}|${o.opacity}|${o.smooth}|${o.map?.uuid}`;
    const hit = cache.get(key);
    if (hit) return hit;
    // A raw hex (skin tones, clothes) is graded toward the look's palette by tint().
    const color = typeof c === "number" ? tint(c) : palette[c];
    const common = {
      color, transparent: !!o.transparent, opacity: o.opacity ?? 1,
      ...(o.map ? { map: o.map } : {}),
    };
    let m: THREE.Material;
    if (o.emissive) m = new THREE.MeshBasicMaterial({ ...common });
    else if (recipe === "toon") {
      if (!gradient) {
        gradient = new THREE.DataTexture(new Uint8Array([90, 170, 255]), 3, 1, THREE.RedFormat);
        gradient.minFilter = gradient.magFilter = THREE.NearestFilter;
        gradient.needsUpdate = true;
      }
      m = new THREE.MeshToonMaterial({ ...common, gradientMap: gradient });
    } else if (recipe === "poster") {
      // Silkscreen: two flat "inks" per colour (lit and shade), hard edges, no outlines.
      gradient ??= steps([128, 255]);
      m = new THREE.MeshToonMaterial({ ...common, gradientMap: gradient });
    } else if (recipe === "comic") {
      // Comic: lit and shadow tones only; the halftone pass dots the shadows.
      gradient ??= steps([120, 255]);
      m = new THREE.MeshToonMaterial({ ...common, gradientMap: gradient });
    } else if (recipe === "clay") {
      // Plasticine: waxy sheen, fingerprint bumps, and a static lumpy wobble so nothing is perfectly round.
      thumb ??= fingerprints();
      const cm = new THREE.MeshPhysicalMaterial({ ...common, roughness: 0.58, sheen: 0.6, sheenRoughness: 0.5,
        sheenColor: new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.5), bumpMap: thumb, bumpScale: 4.0 });
      cm.onBeforeCompile = (sh) => {
        sh.vertexShader = sh.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
          vec3 wp = (modelMatrix * vec4(position, 1.0)).xyz;
          float n = sin(wp.x * 2.3 + wp.z * 1.7) * sin(wp.y * 2.1 + wp.x * 1.3) * sin(wp.z * 2.7 + wp.y * 1.9);
          vec3 dir = normalize(position + vec3(1e-4));
          float size = clamp(length(position), 0.0, 1.5);
          transformed += dir * (n * 0.05 + 0.035 * size * (1.0 - abs(dot(dir, normalize(objectNormal)))*0.0));`);
      };
      m = cm;
    } else if (recipe === "lambert") m = new THREE.MeshLambertMaterial({ ...common, flatShading: flat && !o.smooth });
    else if (recipe === "paper") {
      grain ??= paperGrain();
      m = new THREE.MeshLambertMaterial({ ...common, map: o.map ?? grain, flatShading: true });
    } else m = new THREE.MeshStandardMaterial({ ...common, flatShading: flat && !o.smooth, roughness: 0.75, metalness: 0 });
    cache.set(key, m);
    return m;
  };
}

/** Swirly thumbprint marks for clay, drawn once on a canvas and used as a bump map. */
function fingerprints(): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  g.fillStyle = "#808080";
  g.fillRect(0, 0, 256, 256);
  let seed = 3;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let k = 0; k < 9; k++) {
    const cx = rnd() * 256, cy = rnd() * 256, r0 = 14 + rnd() * 26;
    for (let r = 4; r < r0; r += 3.2) {
      g.strokeStyle = `rgba(${rnd() < 0.5 ? "60,60,60" : "200,200,200"},0.35)`;
      g.lineWidth = 1.2;
      g.beginPath();
      g.ellipse(cx, cy, r * 1.3, r, rnd() * 3, 0, Math.PI * 2);
      g.stroke();
    }
  }
  for (let i = 0; i < 900; i++) { const v = 100 + rnd() * 60; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(rnd() * 256, rnd() * 256, 2, 2); }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2, 2);
  return t;
}

/** A soft fibrous paper texture, drawn once on a canvas. */
function paperGrain(): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff";
  g.fillRect(0, 0, 128, 128);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 4200; i++) {
    const v = 200 + Math.floor(rnd() * 55);
    g.fillStyle = `rgb(${v},${v},${v - 4})`;
    g.fillRect(rnd() * 128, rnd() * 128, 1 + rnd() * 3, 1);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2, 2);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Render pass, the look's own passes, a bloom pass that only runs when lamps glow, then output. */
function composer(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera,
  passes: (c: EffectComposer) => void = () => {}, onSize?: (w: number, h: number) => void): Post {
  const c = new EffectComposer(renderer);
  c.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0, 0.45, 0.82);
  bloom.enabled = false;
  c.addPass(bloom);
  const before = c.passes.length;
  passes(c);
  const ownPasses = c.passes.length > before;
  c.addPass(new OutputPass());
  return {
    // With no passes of its own and the bloom off (daytime), draw straight to the screen: the composer
    // would render into an offscreen buffer (without antialiasing) and copy it across, a whole extra
    // screenful of pixels every frame. Tone mapping and colour space are the same either way.
    render: () => (ownPasses || bloom.enabled ? c.render() : renderer.render(scene, camera)),
    setSize: (w, h) => { c.setPixelRatio(renderer.getPixelRatio()); c.setSize(w, h); bloom.setSize(w, h); onSize?.(w, h); },
    setGlow: (k) => { bloom.strength = k; bloom.enabled = k > 0.04; },
  };
}

const vignetteGrain = {
  uniforms: { tDiffuse: { value: null }, strength: { value: 0.35 }, grain: { value: 0.06 } },
  vertexShader: "varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }",
  fragmentShader: `uniform sampler2D tDiffuse; uniform float strength; uniform float grain; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
    void main(){ vec4 c=texture2D(tDiffuse,vUv);
      float v=smoothstep(0.85,0.25,distance(vUv,vec2(0.5)));
      c.rgb*=mix(1.0-strength,1.0,v);
      c.rgb+= (h(floor(vUv*700.0))-0.5)*grain;
      c.rgb = mix(c.rgb, vec3(dot(c.rgb, vec3(0.3,0.59,0.11))), 0.12);
      gl_FragColor=c; }`,
};

/** Screen-print: posterize to a few ink levels, a slightly mis-registered dark plate, faint print grain. */
const screenPrint = {
  uniforms: { tDiffuse: { value: null }, resolution: { value: new THREE.Vector2(1, 1) }, levels: { value: 5.0 } },
  vertexShader: "varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }",
  fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 resolution; uniform float levels; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      vec2 off = vec2(2.0, -1.5) / resolution;
      float dk = dot(texture2D(tDiffuse, vUv + off).rgb, vec3(0.3,0.59,0.11));
      c *= mix(0.86, 1.0, smoothstep(0.1, 0.28, dk));
      c += (h(floor(vUv * resolution / 2.0)) - 0.5) * 0.035;
      gl_FragColor = vec4(c, 1.0);
    }`,
};

/** Comic print: Ben-Day dots in the darker areas, newsprint tint, tiny colour misregistration. */
const halftone = {
  uniforms: { tDiffuse: { value: null }, resolution: { value: new THREE.Vector2(1, 1) }, cell: { value: 7.0 } },
  vertexShader: "varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }",
  fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 resolution; uniform float cell; varying vec2 vUv;
    void main(){
      vec2 px = vUv * resolution;
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      c.r = texture2D(tDiffuse, vUv + vec2(1.2, 0.0) / resolution).r;
      float lum = dot(c, vec3(0.3, 0.59, 0.11));
      // Rotated dot grid; dot size grows as the area gets darker.
      mat2 rot = mat2(0.707, -0.707, 0.707, 0.707);
      vec2 g = rot * px / cell;
      vec2 f = fract(g) - 0.5;
      float r = clamp((0.5 - lum) * 1.7, 0.0, 0.62);
      float dotMask = 1.0 - smoothstep(r - 0.06, r + 0.06, length(f));
      c *= mix(1.0, 0.55, dotMask * step(0.02, r));
      c = mix(c, c * vec3(1.0, 0.98, 0.9) + vec3(0.03, 0.025, 0.0), 0.5);
      gl_FragColor = vec4(c, 1.0);
    }`,
};

export function createStyle(id: StyleId | "night"): Style {
  const mk = (s: Omit<Style, "material"> & { recipe: Recipe; flat?: boolean }): Style => {
    const p = { ...base, ...s.palette } as Record<ColorName, number>;
    if (!p.grass2) p.grass2 = new THREE.Color(p.grass).offsetHSL(0.01, 0, -0.05).getHex();
    // Off-palette colours (skin tones, clothes) get nudged toward the look: muted for paper, bolder for retro.
    const tint = (hex: number) => {
      const c = new THREE.Color(hex);
      if (s.recipe === "paper") c.lerp(new THREE.Color(p.cream), 0.3);
      if (s.recipe === "comic") { const hsl = { h: 0, s: 0, l: 0 }; c.getHSL(hsl); c.setHSL(hsl.h, Math.min(1, hsl.s * 1.25), hsl.l); }
      if (s.recipe === "poster") c.lerp(new THREE.Color(p.cream), 0.12);
      if (s.recipe === "standard" && !s.flat) c.lerp(new THREE.Color(0xffffff), 0.08);
      return c.getHex();
    };
    return { ...s, palette: p, material: makeMaterialFactory(p, s.recipe, s.flat ?? true, tint) };
  };
  switch (id) {
    case "cel": return mk({
      // Classic cel shading (from the samples page): bright saturated colours, three hard light
      // bands, hard shadows, navy ink outlines, a painted stepped sky and drawn raccoon faces.
      id: "cel", name: "Classic Cel Shading", recipe: "toon", outline: 0x17142a, shadows: true,
      grade: { skyTo: null, skyAmt: 0, light: 1.05, fogNear: 45, fogFar: 95, shadowSoft: 0 },
      palette: { grass: 0x58d040, grass2: 0x46b93a, path: 0xffe08a, red: 0xf23d3d, cream: 0xfffaf0, blue: 0x2f7ff0, green: 0x2fae4a,
        pink: 0xff6fa8, yellow: 0xffcc22, wood: 0xd68a3c, metal: 0x9aa8c0, dark: 0x2a2c3e, water: 0x1f8ce8, foliage: 0x3fc23a,
        stone: 0xf0e2c0, sky: 0x55a0f4, fur: 0x9aa6bd, furLight: 0xfff2d8, mask: 0x2a2c3e, gold: 0xffcc22 } as Style["palette"],
      post: (r, sc, cam) => composer(r, sc, cam),
    });
    case "night": // Night Carnival became the night phase of every look.
    case "toon": return mk({
      id: "toon", name: "Golden-Hour Toon", recipe: "toon", outline: 0x2a2233, shadows: true,
      grade: { skyTo: null, skyAmt: 0, light: 1, fogNear: 40, fogFar: 80, shadowSoft: 1 },
      palette: { grass: 0x7cc46a, path: 0xf1d9a7, red: 0xe8524a, cream: 0xfff1d6, blue: 0x4f8fe0, green: 0x3f9e6a, pink: 0xf27fb4,
        yellow: 0xffc53d, wood: 0xb07a4a, metal: 0x8c96a3, dark: 0x3a3442, water: 0x5cc8e8, foliage: 0x4fae57, stone: 0xd9cfbf,
        sky: 0xffcf96, fur: 0x8f95a3, furLight: 0xf0ebe2, mask: 0x2a2833 } as Style["palette"],
      post: (r, sc, cam) => composer(r, sc, cam),
    });
    case "diorama": return mk({
      id, name: "Toy Diorama", recipe: "standard", flat: false, outline: null, shadows: true,
      grade: { skyTo: null, skyAmt: 0, light: 1.1, fogNear: 45, fogFar: 90, shadowSoft: 6 },
      palette: { grass: 0x8ed36f, path: 0xf7e3bd, red: 0xff5d5d, cream: 0xfff7ea, blue: 0x5ea8ff, green: 0x45b97c, pink: 0xff8fc8,
        yellow: 0xffd54a, wood: 0xd39a63, metal: 0xb8c2cc, dark: 0x4a4658, water: 0x7fdcff, foliage: 0x5cc46a, stone: 0xeae4da,
        sky: 0xbfe6ff, fur: 0x9aa0ad, furLight: 0xfaf6ef, mask: 0x3b3946 } as Style["palette"],
      post(renderer, scene, camera) {
        const h = new ShaderPass(HorizontalTiltShiftShader), v = new ShaderPass(VerticalTiltShiftShader);
        h.uniforms.r.value = v.uniforms.r.value = 0.42;
        return composer(renderer, scene, camera, (c) => { c.addPass(h); c.addPass(v); }, (w, hh) => {
          h.uniforms.h.value = 4.5 / (w * renderer.getPixelRatio());
          v.uniforms.v.value = 4.5 / (hh * renderer.getPixelRatio());
        });
      },
    });
    case "paper": return mk({
      id, name: "Paper Craft", recipe: "paper", outline: 0x6b5a4a, shadows: true,
      grade: { skyTo: 0xf3ead8, skyAmt: 0.45, light: 1.05, fogNear: 40, fogFar: 85, shadowSoft: 8 },
      palette: { grass: 0xa9c98f, path: 0xeadfc8, red: 0xd9806e, cream: 0xf6eee0, blue: 0x8fb2d6, green: 0x7fae8f, pink: 0xe3a5bd,
        yellow: 0xead17d, wood: 0xc4a27f, metal: 0xb3b3b3, dark: 0x5a5560, water: 0xa7d3df, foliage: 0x8dbd84, stone: 0xdcd5c8,
        sky: 0xf3ead8, fur: 0xa3a3ad, furLight: 0xf7f3ea, mask: 0x4f4a57 } as Style["palette"],
      post(renderer, scene, camera) {
        return composer(renderer, scene, camera, (c) => c.addPass(new ShaderPass(vignetteGrain)));
      },
    });
    case "poster": return mk({
      id, name: "Attraction Poster", recipe: "poster", outline: null, shadows: true,
      // Strong colour fog flattens the distance into poster layers, like a 1950s attraction poster.
      grade: { skyTo: 0xf2e3c6, skyAmt: 0.25, light: 0.95, fogNear: 20, fogFar: 66, shadowSoft: 0 },
      palette: { grass: 0x9cc9b5, path: 0xf2e3c6, red: 0xe8553b, cream: 0xf7ecd6, blue: 0x2f8f9d, green: 0x3d7f6e, pink: 0xe98a8a,
        yellow: 0xf4b63f, wood: 0xc98a4b, metal: 0x8a93a6, dark: 0x3a3f6b, water: 0x5fb8c2, foliage: 0x5f9e7d, stone: 0xe6d6b8,
        sky: 0xf2e3c6, fur: 0x8c8fa3, furLight: 0xf7ecd6, mask: 0x3a3f6b, gold: 0xf4b63f } as Style["palette"],
      post(renderer, scene, camera) {
        const sp = new ShaderPass(screenPrint);
        return composer(renderer, scene, camera, (c) => c.addPass(sp), (w, h) => sp.uniforms.resolution.value.set(w * renderer.getPixelRatio(), h * renderer.getPixelRatio()));
      },
    });
    case "clay": return mk({
      id, name: "Claymation", recipe: "clay", outline: null, shadows: true,
      grade: { skyTo: null, skyAmt: 0, light: 1.05, fogNear: 40, fogFar: 85, shadowSoft: 5 },
      palette: { grass: 0x5e9e3a, path: 0xf0c58a, red: 0xe0482b, cream: 0xf6ead2, blue: 0x3e6fb8, green: 0x2f7d3a, pink: 0xf07a96,
        yellow: 0xf5b82e, wood: 0xb5652e, metal: 0x8f8a86, dark: 0x3b2f2f, water: 0x58b0d8, foliage: 0x4f9a33, stone: 0xe0c9a6,
        sky: 0xbfe0ee, fur: 0x8d8a94, furLight: 0xf2ead9, mask: 0x332a2c, gold: 0xe0a43a } as Style["palette"],
      post: (r, sc, cam) => composer(r, sc, cam),
    });
    case "comic": return mk({
      id, name: "Funny Pages", recipe: "comic", outline: 0x1d1d2c, shadows: true,
      grade: { skyTo: 0xfff4d6, skyAmt: 0.15, light: 1.1, fogNear: 45, fogFar: 90, shadowSoft: 0 },
      palette: { grass: 0x7fcf6a, path: 0xfff0c8, red: 0xee4b3e, cream: 0xfff4d6, blue: 0x2da8d8, green: 0x2f9e5e, pink: 0xf49ac1,
        yellow: 0xffd23f, wood: 0xc9813f, metal: 0x9aa3b5, dark: 0x1d1d2c, water: 0x4fc3f7, foliage: 0x45b35a, stone: 0xf0e2c4,
        sky: 0x9fdcf5, fur: 0x9097a8, furLight: 0xfff8ec, mask: 0x1d1d2c } as Style["palette"],
      post(renderer, scene, camera) {
        const ht = new ShaderPass(halftone);
        return composer(renderer, scene, camera, (c) => c.addPass(ht), (w, h) => {
          const dpr = renderer.getPixelRatio();
          ht.uniforms.resolution.value.set(w * dpr, h * dpr);
          ht.uniforms.cell.value = 4.5 * dpr; // dot spacing in CSS pixels, so it looks the same on every phone
        });
      },
    });
    default: return mk({
      id: "greybox", name: "Greybox (original)", recipe: "standard", outline: null, shadows: true,
      grade: { skyTo: null, skyAmt: 0, light: 1, fogNear: 35, fogFar: 70, shadowSoft: 3 },
      palette: { grass: 0x6fae5a, path: 0xe8d6b0, red: 0xe86a5c, cream: 0xf2e2c4, blue: 0x5b8fd9, green: 0x3f7f5b, pink: 0xc76fae,
        yellow: 0xf4b942, wood: 0xb98a52, metal: 0x8a8f99, dark: 0x2f3542, water: 0x9fb0bf, foliage: 0x4f9a4a, stone: 0xa8a29a,
        sky: 0xffd9a8, fur: 0x8a8f99, furLight: 0xd9d6cf, mask: 0x2b2d33 } as Style["palette"],
      post: (r, sc, cam) => ({ render: () => r.render(sc, cam), setSize: () => {}, setGlow: () => {} }),
    });
  }
}

export const STYLE_IDS: StyleId[] = ["greybox", "cel", "toon", "diorama", "paper", "poster", "clay", "comic"];

/** Ink outlines: a back-face shell pushed out along normals (the classic "inverted hull"). */
export function addOutlines(root: THREE.Object3D, color: number, width = 0.035) {
  const ink = new THREE.ShaderMaterial({
    uniforms: { color: { value: new THREE.Color(color) }, width: { value: width }, opacity: { value: 1 } },
    side: THREE.BackSide,
    transparent: true,
    vertexShader: `uniform float width; void main(){ vec3 p = position + normal * width;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
    fragmentShader: "uniform vec3 color; uniform float opacity; void main(){ gl_FragColor = vec4(color, opacity); }",
  });
  const meshes: THREE.Mesh[] = [];
  root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && !m.userData.noOutline) meshes.push(m); });
  for (const m of meshes) {
    const shell = new THREE.Mesh(m.geometry, ink);
    shell.userData.noOutline = true;
    shell.userData.outline = true;
    m.add(shell);
  }
}
