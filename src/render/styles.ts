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
import { RenderPixelatedPass } from "three/examples/jsm/postprocessing/RenderPixelatedPass.js";
import { HorizontalTiltShiftShader } from "three/examples/jsm/shaders/HorizontalTiltShiftShader.js";
import { VerticalTiltShiftShader } from "three/examples/jsm/shaders/VerticalTiltShiftShader.js";

export type ColorName =
  | "grass" | "grass2" | "path" | "red" | "cream" | "blue" | "green" | "pink" | "yellow" | "wood" | "metal"
  | "dark" | "water" | "foliage" | "stone" | "sky" | "fur" | "furLight" | "mask" | "scarf0" | "scarf1" | "bulb" | "gold";

export type MatOpts = { emissive?: boolean; transparent?: boolean; opacity?: number; smooth?: boolean; map?: THREE.Texture };

export type StyleId = "greybox" | "toon" | "diorama" | "paper" | "retro";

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

type Recipe = "standard" | "toon" | "lambert" | "paper";

function makeMaterialFactory(palette: Record<ColorName, number>, recipe: Recipe, flat: boolean, tint: (hex: number) => number = (h) => h) {
  const cache = new Map<string, THREE.Material>();
  let gradient: THREE.DataTexture | null = null;
  let grain: THREE.Texture | null = null;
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
    } else if (recipe === "lambert") m = new THREE.MeshLambertMaterial({ ...common, flatShading: flat && !o.smooth });
    else if (recipe === "paper") {
      grain ??= paperGrain();
      m = new THREE.MeshLambertMaterial({ ...common, map: o.map ?? grain, flatShading: true });
    } else m = new THREE.MeshStandardMaterial({ ...common, flatShading: flat && !o.smooth, roughness: 0.75, metalness: 0 });
    cache.set(key, m);
    return m;
  };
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
  passes(c);
  c.addPass(new OutputPass());
  return {
    render: () => c.render(),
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

const ditherQuantize = {
  uniforms: { tDiffuse: { value: null }, levels: { value: 9.0 }, resolution: { value: new THREE.Vector2(1, 1) }, pixel: { value: 4.0 } },
  vertexShader: "varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }",
  fragmentShader: `uniform sampler2D tDiffuse; uniform float levels; uniform vec2 resolution; uniform float pixel; varying vec2 vUv;
    float bayer(vec2 p){ int x=int(mod(p.x,4.0)); int y=int(mod(p.y,4.0)); int i=x+y*4;
      float m[16]; m[0]=0.;m[1]=8.;m[2]=2.;m[3]=10.;m[4]=12.;m[5]=4.;m[6]=14.;m[7]=6.;m[8]=3.;m[9]=11.;m[10]=1.;m[11]=9.;m[12]=15.;m[13]=7.;m[14]=13.;m[15]=5.;
      for(int k=0;k<16;k++){ if(k==i) return m[k]/16.0; } return 0.0; }
    void main(){ vec4 c=texture2D(tDiffuse,vUv); vec2 px=floor(vUv*resolution/pixel);
      float d=(bayer(px)-0.5)*0.55; c.rgb=floor(c.rgb*levels+d+0.5)/levels; gl_FragColor=c; }`,
};

export function createStyle(id: StyleId | "night"): Style {
  const mk = (s: Omit<Style, "material"> & { recipe: Recipe; flat?: boolean }): Style => {
    const p = { ...base, ...s.palette } as Record<ColorName, number>;
    if (!p.grass2) p.grass2 = new THREE.Color(p.grass).offsetHSL(0.01, 0, -0.05).getHex();
    // Off-palette colours (skin tones, clothes) get nudged toward the look: muted for paper, bolder for retro.
    const tint = (hex: number) => {
      const c = new THREE.Color(hex);
      if (s.recipe === "paper") c.lerp(new THREE.Color(p.cream), 0.3);
      if (s.recipe === "lambert") { const hsl = { h: 0, s: 0, l: 0 }; c.getHSL(hsl); c.setHSL(hsl.h, Math.min(1, hsl.s * 1.25), hsl.l); }
      if (s.recipe === "standard" && !s.flat) c.lerp(new THREE.Color(0xffffff), 0.08);
      return c.getHex();
    };
    return { ...s, palette: p, material: makeMaterialFactory(p, s.recipe, s.flat ?? true, tint) };
  };
  switch (id) {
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
    case "retro": return mk({
      id, name: "Pocket Retro", recipe: "lambert", outline: null, shadows: false,
      grade: { skyTo: null, skyAmt: 0, light: 1, fogNear: 18, fogFar: 45, shadowSoft: 0 },
      palette: { grass: 0x4e9a3b, path: 0xc9a46b, red: 0xd63c3c, cream: 0xf0e0b0, blue: 0x3c6cd6, green: 0x2f8f4f, pink: 0xe060a0,
        yellow: 0xf0c020, wood: 0x9a6030, metal: 0x8090a0, dark: 0x202028, water: 0x3090d0, foliage: 0x3a8a3a, stone: 0xa09888,
        sky: 0x88b8f0, fur: 0x8890a0, furLight: 0xe8e0d0, mask: 0x202028 } as Style["palette"],
      post(renderer, scene, camera) {
        const px = new RenderPixelatedPass(4, scene, camera, { normalEdgeStrength: 0.25, depthEdgeStrength: 0.35 });
        const dq = new ShaderPass(ditherQuantize);
        const c = new EffectComposer(renderer);
        c.addPass(px); c.addPass(dq); c.addPass(new OutputPass());
        return {
          render: () => c.render(),
          setSize: (w, h) => {
            c.setPixelRatio(1); c.setSize(w, h); dq.uniforms.resolution.value.set(w, h);
            const ps = Math.max(3, Math.round(Math.min(w, h) / 110));
            px.setPixelSize(ps); dq.uniforms.pixel.value = ps;
          },
          setGlow: () => {}, // chunky pixels and glow don't mix
        };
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

export const STYLE_IDS: StyleId[] = ["greybox", "toon", "diorama", "paper", "retro"];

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
