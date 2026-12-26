// Draws GameState with three.js. Reads state, never writes it.
import * as THREE from "three";
import type { GameState, Who } from "../sim/state";
import { boxes, insidePark } from "../sim/level";
import { supportAt } from "../sim/state";
import type { CameraControl } from "./camera-control";
import { makeBox, makeCoaster, makeRaccoon, makeTree, mat, palette } from "../assets/models";
import { type SimClock, dressBox, makeBush, makeCoasterStyled, makeTreeStyled } from "../assets/park";
import { makeFence, makeParkGround } from "../assets/ground";
import { groundAt } from "./terrain";
import { CONDIMENTS, LAYOUT, POPCART } from "../sim/level";
import { FOUNTAIN, RELEASE, VAN_STOPS } from "../sim/world";
import { addOutlines, type Style } from "./styles";
import { createCrowdView, type CrowdView } from "./crowd-view";
import { moodOf } from "../sim/moods";
import type { CrowdDay } from "../sim/crowd";
import WEEK from "../sim/crowd-week.json";
import { inkOutlines, makeCelRaccoon, makeCelSky, type CelActing } from "../assets/cel";
import { createPeopleView, makeThing, makeTicket, setPeopleInkDistance } from "./people-view";
import { mergeFlatten, mergeStatic } from "./merge";
import { defaultTunables } from "../sim/tunables";
import type { Thing } from "../sim/world";
import { lightAt } from "./timeofday";
import { cast, makeGuard, makeGuard2, makeGuestLook, makeGus, makeInes, makeMo, makeOperator, makeOwner, makePat, type Person } from "../assets/people";
import { createPark2View } from "./park2-view";
import { createPropsView, watchProps } from "./props-view";
import { FX, MOVING, type Prop } from "../sim/props";
import { createMessView } from "./mess-view";
import { createCuller } from "./cull";
import { createMoversView } from "./movers-view";
import { type Shot, createPictures } from "./pictures";
import { createClueView } from "./clue-view";
import type { Project } from "../ui/look";
import { FERRIS } from "../sim/level";
import { inFoam } from "../sim/messes";
import { BINS, MANHOLES, inBush, pipesFrom } from "../sim/attractions";
import { carouselAngle, hourOf } from "../sim/state";

export type Renderer = { /** Where a spot in the park (metres above the ground there) is on the screen, in px. */ project: Project; /** A small picture of a thing, a person or a place. */ picture(kind: string, place: { x: number; y: number; z: number; r: number; yaw?: number; pitch?: number } | null, got: (url: string) => void): void; saying(): string; /** for test overlays (the crowd test) */ scene: THREE.Scene; style: Style; outline: (o: THREE.Object3D) => void; setCrowdMode(m: "batched" | "separate"): void; render(s: GameState, active: Who): void; resize(): void; info(): { calls: number; triangles: number; units?: number; culled?: number }; setQuality(level: number): void; breakdown(): [string, number][] };

export function createRenderer(parent: HTMLElement, cam: CameraControl, style: Style, hourOverride: () => number | null = () => null, opts: { cast?: boolean } = {}): Renderer {
  const renderer = new THREE.WebGLRenderer({ antialias: false });
  renderer.info.autoReset = false; // count draw calls across all post-processing passes; reset once per frame
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = style.shadows;
  renderer.shadowMap.autoUpdate = false;
  let shadowFrame = 0;
  const isCel = style.id === "cel";
  renderer.shadowMap.type = isCel ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap; // cel: hard-edged (unblurred) shadows
  parent.appendChild(renderer.domElement);
  // A phone can take the 3D graphics away (memory pressure, switching apps). Without this the game goes grey for
  // good: say so, and reload (the URL keeps the room and settings) when the graphics come back or on a tap.
  renderer.domElement.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    if (document.getElementById("gl-lost")) return;
    const d = document.createElement("div"); d.id = "gl-lost";
    d.textContent = "The phone reset the game's graphics. Tap to reload.";
    d.style.cssText = "position:fixed;inset:0;display:grid;place-items:center;padding:24px;text-align:center;background:#17142acc;color:#fff;font:600 18px system-ui,sans-serif;z-index:100";
    d.addEventListener("click", () => location.reload());
    document.body.appendChild(d);
  });
  renderer.domElement.addEventListener("webglcontextrestored", () => location.reload());
  // Cel uses constant-width ink shells; the other looks use the original world-space hull.
  const outlineFn = isCel ? (root: THREE.Object3D, c: number) => inkOutlines(root, c, 0.02) : addOutlines;

  const scene = new THREE.Scene();
  if (location.search.includes("test")) (window as unknown as { __scene: THREE.Scene }).__scene = scene; // for draw-call audits in tests
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 150);
  // Time-of-day rig: a hemisphere fill and one directional light that is the sun by day
  // and the moon by night. Values are set every frame from the park clock.
  const hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 1);
  scene.add(hemi);
  const sunLight = new THREE.DirectionalLight(0xffffff, 1);
  if (style.shadows) {
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(1536, 1536); // (the shadow box follows you, so this is still ~4-5 cm per texel close up)
    sunLight.shadow.radius = style.grade.shadowSoft;
    sunLight.shadow.bias = -0.0005;
    sunLight.shadow.normalBias = 0.03;
    Object.assign(sunLight.shadow.camera, { left: -28, right: 28, top: 24, bottom: -24, near: 1, far: 90 });
  }
  scene.add(sunLight, sunLight.target);
  scene.background = new THREE.Color();
  scene.fog = new THREE.Fog(0xffffff, style.grade.fogNear, style.grade.fogFar);
  const culler = createCuller(scene);
  const lampLights: THREE.PointLight[] = [];
  let parkLights = true;
  const bulbMats: THREE.MeshBasicMaterial[] = [];
  const bulbOn = new THREE.Color(style.palette.bulb), bulbOff = new THREE.Color(0x8c877c);
  const post = style.post(renderer, scene, camera);
  const animators: ((t: number, sim?: SimClock) => void)[] = [];
  const glowSpots: THREE.Vector3[] = [];

  let boxMeshes: THREE.Object3D[];
  let park2: ReturnType<typeof createPark2View> | null = null;
  let moversView: ReturnType<typeof createMoversView> | null = null;
  let propsView: ReturnType<typeof createPropsView> | null = null;
  let messView: ReturnType<typeof createMessView> | null = null;
  let coasterFront: THREE.Group | null = null; // the front car, for the finale ride
  if (style.id === "greybox") {
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), mat(palette.grass));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);
    boxMeshes = boxes.map((bx) => { const m = makeBox(bx); scene.add(m); return m; });
    scene.add(makeCoaster());
    for (let i = 0; i < 18; i++) {
      const tree = makeTree();
      const a = (i / 18) * Math.PI * 2;
      tree.position.set(Math.cos(a) * 30, 0, 2 + Math.sin(a) * 24);
      scene.add(tree);
    }
  } else {
    const ground = makeParkGround(style);
    ground.userData.noOutline = true;
    // One draw per material instead of one per path ribbon, plaza and road dash (~60 draws to ~8).
    const keep = ground.children.filter((o) => ((o as THREE.Mesh).material as THREE.MeshStandardMaterial)?.vertexColors); // (the grass: its colours live in the vertices)
    keep.forEach((o) => ground.remove(o));
    mergeStatic(ground);
    keep.forEach((o) => ground.add(o));
    ground.traverse((o) => { const me = o as THREE.Mesh; if (me.isMesh && (me.material as THREE.MeshStandardMaterial).map) me.renderOrder = 1; }); // paths over the grass
    scene.add(ground);
    const fence = makeFence(style);
    mergeFlatten(fence);
    scene.add(fence);
    // Low fixed props (benches, counters, crates) can never hide a raccoon from the camera, so
    // they skip the fading machinery and are flattened together into a few meshes.
    const lowStatic = new THREE.Group();
    lowStatic.name = "box:low";
    boxMeshes = [];
    for (const bx of boxes.filter((b) => !b.seg && !b.poly && b.kind !== "bin" && b.kind !== "condiments" && b.kind !== "popcart" && b.kind !== "bench" && b.kind !== "prop")) { // (those: mess-view.ts and props-view.ts)
      const d = dressBox(bx, style);
      if (d.animate) animators.push(d.animate);
      if (d.lights) glowSpots.push(...d.lights);
      if (!bx.dyn && !d.animate && !d.lights?.length && bx.y1 - bx.y0 <= 1.2) { lowStatic.add(d.group); continue; }
      d.group.name = `box:${bx.kind}`;
      mergeStatic(d.group); // fewer draw calls (see merge.ts)
      // Own copies of materials, so fading one object never fades its twins.
      d.group.traverse((o) => {
        const me = o as THREE.Mesh;
        if (me.isMesh && !me.userData.outline) me.material = (me.material as THREE.Material).clone();
      });
      if (style.outline !== null) outlineFn(d.group, style.outline);
      scene.add(d.group);
      boxMeshes.push(d.group);
    }
    mergeFlatten(lowStatic);
    if (style.outline !== null) outlineFn(lowStatic, style.outline);
    scene.add(lowStatic);
    const coaster = makeCoasterStyled(style, defaultTunables.finale_ride_time);
    scene.add(coaster.group);
    coasterFront = coaster.front;
    animators.push(coaster.animate);
    // Scenery outside the play area and a few props inside it (no collision). None of it moves,
    // so it is all fused into a handful of meshes (one per material type) for speed.
    const scenery = new THREE.Group();
    scenery.name = "scenery";
    scene.add(scenery);
    // Trees in the park (climbable in the next stage), a ring of them beyond the outer walls, bushes, bins.
    const outerTrees: [number, number][] = [];
    for (let i = 0; i < 26; i++) { const a = (i / 26) * Math.PI * 2; outerTrees.push([Math.cos(a) * (50 + (i % 3) * 3), -3 + Math.sin(a) * (40 + (i % 2) * 3)]); }
    for (let i = outerTrees.length - 1; i >= 0; i--) { const [x, z] = outerTrees[i]; if (insidePark(x, z) || insidePark(x + 3, z) || insidePark(x - 3, z) || insidePark(x, z + 3) || insidePark(x, z - 3)) outerTrees.splice(i, 1); } // not in the zoo
    outerTrees.push([-61, -10], [-61, -26], [-52, -40], [-40, -40]); // round the zoo instead
    outerTrees.forEach(([x, z], i) => { // (the park's own trees are climbable: drawn by park2-view)
      const tree = makeTreeStyled(style, i);
      tree.position.set(x, groundAt(x, z), z);
      tree.scale.setScalar(1.2 + (i % 3) * 0.25);
      scenery.add(tree);
    });
    LAYOUT.bushes.forEach(([x, z], k) => { const bush = makeBush(style, k + 1); bush.position.set(x, groundAt(x, z), z); bush.scale.setScalar(1.3); scenery.add(bush); });
    mergeFlatten(scenery);
    for (const o of scene.children) if (!boxMeshes.includes(o) && o.type === "Group" && !o.userData.noOutline) mergeStatic(o);
    if (style.outline !== null) for (const o of scene.children) if (!boxMeshes.includes(o) && o.type === "Group" && !o.userData.noOutline && o !== fence && o !== lowStatic) outlineFn(o, style.outline, 0.03);
    // Preview of the human cast (?cast=1): a row on the plaza facing the default camera.
    if (opts.cast) {
      cast.forEach((make, i) => {
        const p = make(style);
        p.group.position.set(-4.35 + i * 1.45, 0, 3.7);
        if (style.outline !== null) outlineFn(p.group, style.outline, 0.018);
        scene.add(p.group);
        animators.push(p.animate);
      });
    }
    for (const p of glowSpots) {
      const l = new THREE.PointLight(0xffc878, 0, 8, 1.6);
      l.position.copy(p);
      scene.add(l);
      lampLights.push(l);
    }
    // Park 2.0: poles and wires, climbable trees, bridges, the tunnel, rides, games and the backlot.
    park2 = createPark2View(scene, style, style.outline === null ? () => {} : (o) => outlineFn(o, style.outline!, 0.03));
    boxMeshes.push(...park2.fadeables);
    moversView = createMoversView(scene, style, style.outline === null ? () => {} : (o) => outlineFn(o, style.outline!, 0.03));
    messView = createMessView(scene, style);
    propsView = createPropsView(scene, style);
    // Every bulb (unlit material in the bulb colour) dims and brightens with the lamps.
    scene.traverse((o) => {
      const me = o as THREE.Mesh;
      const mt = me.material as THREE.MeshBasicMaterial;
      if (me.isMesh && mt?.isMeshBasicMaterial && !mt.map && mt.color?.getHex() === style.palette.bulb) bulbMats.push(mt);
    });
  }
  // Claymation: rebuild flat boxes with more segments so the clay wobble can bulge them into pillowy lumps.
  if (style.id === "clay") {
    scene.traverse((o) => {
      const me = o as THREE.Mesh;
      const g = me.geometry as THREE.BoxGeometry;
      if (me.isMesh && g?.type === "BoxGeometry") {
        const { width, height, depth } = g.parameters;
        const seg = (v: number) => Math.max(2, Math.min(8, Math.round(v * 3)));
        me.geometry = new THREE.BoxGeometry(width, height, depth, seg(width), seg(height), seg(depth));
      }
    });
  }
  // Small fixed props (a lever knob, a padlock, a duck) cast shadows a few pixels wide but cost
  // a draw call each in the shadow pass: let only the bigger shapes cast.
  scene.updateMatrixWorld(true);
  const ws = new THREE.Vector3();
  scene.traverse((o) => {
    const me = o as THREE.Mesh;
    if (!me.isMesh || !me.castShadow || !me.geometry) return;
    me.geometry.computeBoundingSphere();
    me.getWorldScale(ws);
    if (me.geometry.boundingSphere!.radius * Math.max(ws.x, ws.y, ws.z) < 0.3) me.castShadow = false;
  });
  // Everything a box mesh is drawn with, so it can be faded when it blocks the view.
  const fadeMats = boxMeshes.map((m) => {
    const mats: THREE.Material[] = [];
    m.traverse((o) => { const me = o as THREE.Mesh; if (me.isMesh && !me.userData.outline) mats.push(me.material as THREE.Material); });
    for (const mt of mats) mt.transparent = true;
    return mats;
  });
  const outlinesOf = boxMeshes.map((m) => { const o: THREE.Object3D[] = []; m.traverse((c) => { if (c.userData.outline) o.push(c); }); return o; });
  const faded = boxMeshes.map(() => 1);
  const ray = new THREE.Raycaster();
  const clock = new THREE.Clock();

  const raccoons = isCel ? [makeCelRaccoon(0, style), makeCelRaccoon(1, style)] : [makeRaccoon(0, style), makeRaccoon(1, style)];
  if (style.outline !== null && !isCel) raccoons.forEach((r) => addOutlines(r, style.outline!, 0.02));
  const celSky = isCel ? makeCelSky() : null;
  if (celSky) scene.add(celSky.group);
  // Per-raccoon acting memory for the cel look (render only).
  const wasGrounded = [true, true], landedAt = [-9, -9];
  // Guests, Officer Barb, food and coins.
  const outlineRoot = style.outline === null ? () => {} : isCel ? (o: THREE.Object3D) => inkOutlines(o, style.outline!, 0.02) : (o: THREE.Object3D) => addOutlines(o, style.outline!, 0.018);
  let fullGuests = 16;
  const ranked: { id: number; k: number }[] = [], fullSet = new Set<number>();
  let crowdView: CrowdView | null = null, crowdModeWanted: CrowdView["mode"] | null = null;
  const crowdMax = (s: GameState) => Math.ceil(Math.max(...(WEEK.days as CrowdDay[]).map((d) => d.groups.reduce((n, g) => n + g.m.length, 0))) * Math.max(1, s.t.crowd_size) * 1.1);
  const people = createPeopleView(scene, style, outlineRoot, defaultTunables.guard_sight_range, defaultTunables.guard_sight_angle);
  // Food in each raccoon's mouth, and dizzy stars after being put out at the gate.
  const held: { kind: Thing | null; mesh: THREE.Group | null; onHead?: boolean }[] = [{ kind: null, mesh: null }, { kind: null, mesh: null }];
  const caps: (THREE.Group | null)[] = [null, null];
  const MOUTH: Partial<Record<Thing, number>> = { coat: 1.1, hat: 1.4, fish: 1.5, toolbox: 1.3, duck: 1.6, moneybag: 1 }; // how much bigger than life, so that it can be told from a phone's distance (the rest: 2.3)
  const heldProtos = new Map<Thing, THREE.Group>();
  // The trench coat, worn by a stack: shoulders, lapels, a turned-up collar, belt and flared hem,
  // with the bottom raccoon's paws out of the sleeves and its feet and striped tail poking out below.
  const coatWorn = (() => {
    const g = new THREE.Group(), body = new THREE.Group();
    g.add(body);
    const tan = style.material(0xc49a5c), light = style.material(0xdcb67a), dark = style.material(0x6e4f2c), fur = style.material(0x8a8f99), ink = style.material(0x2b2d33);
    const add = (parent: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => { const me = new THREE.Mesh(geo, m); me.position.set(x, y, z); me.castShadow = style.shadows; parent.add(me); return me; };
    const prof = [[0.47, 0.1], [0.45, 0.16], [0.37, 0.42], [0.3, 0.62], [0.33, 0.78], [0.37, 0.9], [0.3, 0.97], [0.17, 1.0]].map(([r, y]) => new THREE.Vector2(r, y));
    add(body, new THREE.LatheGeometry(prof, 18), tan, 0, 0, 0).scale.z = 0.86;
    const collar = add(body, new THREE.CylinderGeometry(0.26, 0.2, 0.17, 14, 1, true), light, 0, 1.06, -0.01);
    (collar.material as THREE.Material).side = THREE.DoubleSide;
    for (const sx of [-1, 1]) {
      const lapel = add(body, new THREE.BoxGeometry(0.1, 0.3, 0.03), light, sx * 0.09, 0.86, 0.29);
      lapel.rotation.set(-0.25, 0, sx * 0.38);
      add(body, new THREE.SphereGeometry(0.11, 8, 6), tan, sx * 0.33, 0.9, 0).scale.set(1, 0.6, 1); // shoulder
      const sleeve = add(body, new THREE.CylinderGeometry(0.075, 0.1, 0.46, 8), tan, sx * 0.39, 0.68, 0.06);
      sleeve.rotation.z = sx * 0.16; sleeve.rotation.x = -0.15;
      add(body, new THREE.CylinderGeometry(0.105, 0.105, 0.05, 8), dark, sx * 0.43, 0.46, 0.09); // cuff
      add(body, new THREE.SphereGeometry(0.06, 8, 6), fur, sx * 0.44, 0.41, 0.1); // paw out of the sleeve
      for (const y of [0.42, 0.52]) add(body, new THREE.SphereGeometry(0.024, 6, 4), ink, sx * 0.075, y, 0.335 - (y - 0.42) * 0.3);
    }
    add(body, new THREE.CylinderGeometry(0.315, 0.315, 0.06, 16), dark, 0, 0.62, 0).scale.z = 0.86;
    add(body, new THREE.BoxGeometry(0.09, 0.07, 0.03), style.material("gold"), 0, 0.62, 0.275);
    for (let k = 0; k < 4; k++) { // the tail, sticking out of the back vent
      const seg = add(body, new THREE.CylinderGeometry(0.075 - k * 0.008, 0.08 - k * 0.008, 0.12, 8), k % 2 ? ink : fur, 0, 0.16 + k * 0.035, -0.4 - k * 0.1);
      seg.rotation.x = -1.2;
    }
    mergeStatic(body);
    const feet = [-1, 1].map((sx) => { const f = add(g, new THREE.SphereGeometry(0.07, 8, 6), ink, sx * 0.12, 0.05, 0.16); f.scale.set(1, 0.6, 1.4); return f; });
    outlineRoot(g);
    g.visible = false;
    scene.add(g);
    return { g, body, feet, phase: 0 };
  })();
  const starTex = (() => {
    const c = document.createElement("canvas"); c.width = c.height = 64;
    const g = c.getContext("2d")!; g.fillStyle = "#ffe14a"; g.strokeStyle = "#16142a"; g.lineWidth = 4; g.beginPath();
    for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2 - Math.PI / 2, rr = i % 2 ? 12 : 28; g.lineTo(32 + Math.cos(a) * rr, 32 + Math.sin(a) * rr); }
    g.closePath(); g.fill(); g.stroke();
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const stars = [0, 1].map(() => {
    const grp = new THREE.Group();
    for (let k = 0; k < 3; k++) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: starTex, transparent: true, depthWrite: false })); sp.scale.setScalar(0.22); grp.add(sp); }
    grp.visible = false; scene.add(grp); return grp;
  });
  let lastT = 0, lastFrameT = 0;
  raccoons.forEach((r) => { r.rotation.order = "YXZ"; scene.add(r); });
  const shownFacing = [0, 0];
  // A soft dark blob straight under each raccoon, so you can judge where a jump will land.
  const blobs = [0, 1].map(() => {
    const b = new THREE.Mesh(new THREE.CircleGeometry(0.42, 16), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false }));
    b.rotation.x = -Math.PI / 2;
    b.renderOrder = 1;
    scene.add(b);
    return b;
  });

  // Which raccoon is yours: a pale ring on the ground round its feet. An arrow over its head comes only for a moment after
  // you swap, and while it's somewhere it can hardly be seen (a bush, the foam). (It used to be there all the time, and
  // looked like a picture of what the raccoon was carrying: Jonah, 2026-12-25.)
  const marker = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.3, 4), mat(0xffffff, { emissive: 0xffffff, emissiveIntensity: 0.5 }).clone());
  marker.rotation.x = Math.PI;
  marker.name = "you-arrow";
  scene.add(marker);
  const youRing = new THREE.Mesh(new THREE.RingGeometry(0.46, 0.54, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75, depthWrite: false }));
  youRing.renderOrder = 2; youRing.name = "you-ring"; scene.add(youRing);
  let markedWho = -1, markedAt = -9;
  const clues = createClueView(scene);

  // Chitter rings (one per raccoon).
  const rings = [0, 1].map(() => {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.05, 4, 32), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true }));
    ring.rotation.x = Math.PI / 2;
    ring.visible = false;
    scene.add(ring);
    return ring;
  });

  // Underground: a pair of eyes glinting under the street, and arrows toward the next manholes.
  const sewerEyes = [0, 1].map(() => {
    const g = new THREE.Group(), eye = new THREE.MeshBasicMaterial({ color: 0xfff7c0 });
    for (const sx of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), eye); e.position.set(sx * 0.09, 0.05, 0); g.add(e); }
    const shade = new THREE.Mesh(new THREE.CircleGeometry(0.42, 16), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.55, depthWrite: false }));
    shade.rotation.x = -Math.PI / 2; shade.position.y = 0.02; g.add(shade);
    g.visible = false; scene.add(g); return g;
  });
  // Big white arrows with a dark rim, drawn on top of everything so they show on sunny paving too (Jonah's bug #2).
  const sewerArrows = Array.from({ length: 4 }, () => {
    const a = new THREE.Group();
    const flat = (r: number, c: number, y: number) => { const m = new THREE.Mesh(new THREE.ConeGeometry(r, r * 2.4, 3), new THREE.MeshBasicMaterial({ color: c, depthTest: false, depthWrite: false })); m.position.y = y; m.renderOrder = 20; m.scale.z = 0.25; a.add(m); return m; };
    flat(0.42, 0x17142a, -0.04); flat(0.32, 0xffffff, 0.04);
    a.rotation.order = "YXZ"; a.visible = false; scene.add(a); return a;
  });
  // Little bursts: confetti for a finished prank, dust when landing hard, sparks off a live wire, a splash in the lake.
  // One draw call: a pool of points with their own colours.
  const NP = 220, pPos = new Float32Array(NP * 3), pCol = new Float32Array(NP * 3), pVel = new Float32Array(NP * 3), pLife = new Float32Array(NP), pGrav = new Float32Array(NP);
  const pGeo = new THREE.BufferGeometry(); pGeo.setAttribute("position", new THREE.BufferAttribute(pPos, 3)); pGeo.setAttribute("color", new THREE.BufferAttribute(pCol, 3));
  const dotTex = (() => { const c = document.createElement("canvas"); c.width = c.height = 32; const g = c.getContext("2d")!; g.fillStyle = "#fff"; g.beginPath(); g.arc(16, 16, 14, 0, Math.PI * 2); g.fill(); const t = new THREE.CanvasTexture(c); return t; })();
  const parts = new THREE.Points(pGeo, new THREE.PointsMaterial({ size: 0.16, vertexColors: true, map: dotTex, alphaTest: 0.5, sizeAttenuation: true }));
  parts.frustumCulled = false; scene.add(parts);
  for (let i = 0; i < NP; i++) pPos[i * 3 + 1] = -999;
  let pNext = 0;
  const burst = (x: number, y: number, z: number, n: number, cols: number[], speed: number, up: number, grav = 9, life = 1.1) => {
    for (let k = 0; k < n; k++) {
      const i = pNext; pNext = (pNext + 1) % NP;
      const a = Math.random() * Math.PI * 2, v = speed * (0.4 + Math.random() * 0.6), c = new THREE.Color(cols[k % cols.length]);
      pPos.set([x, y, z], i * 3); pVel.set([Math.cos(a) * v, up * (0.5 + Math.random() * 0.7), Math.sin(a) * v], i * 3); pCol.set([c.r, c.g, c.b], i * 3);
      pLife[i] = life * (0.7 + Math.random() * 0.5); pGrav[i] = grav;
    }
  };
  const CONFETTI = [0xff5a6e, 0xffd84a, 0x5ab0ff, 0x7ee06a, 0xff9de0, 0xffffff];
  const fxSeen: { avalanches: number; foams: number; plugs: number; tips: number; squirts: number; pranks: number; zaps: number; splashes: number; lands: number[]; sprays?: number; mis?: number[] } = { avalanches: 0, foams: 0, plugs: 0, tips: 0, squirts: 0, pranks: -1, zaps: 0, splashes: 0, lands: [0, 0] };
  function stepParticles(s: GameState, dt: number) {
    // What happened since last frame (render only: diffing counters in state).
    const done = Object.values(s.w.pranks).filter((v) => v >= 0).length;
    if (fxSeen.pranks >= 0 && done > fxSeen.pranks && s.w.finale < 0) {
      const r = s.raccoons[Math.max(0, s.w.payBy)], gy = groundAt(r.x, r.z) + r.y + 0.9;
      burst(r.x, gy, r.z, 70, CONFETTI, 3.2, 6, 7, 1.8);
    }
    fxSeen.pranks = done;
    if (s.w.ev.zaps > fxSeen.zaps) for (const r of s.raccoons) if (r.stun > 0) burst(r.x, groundAt(r.x, r.z) + r.y + 0.3, r.z, 24, [0xfff27a, 0xffffff, 0x9fe8ff], 2.6, 3, 4, 0.6);
    fxSeen.zaps = s.w.ev.zaps;
    if (s.w.ev.splashes > fxSeen.splashes) for (const r of s.raccoons) if (r.stun > 0) burst(r.x, groundAt(r.x, r.z) + 0.2, r.z, 30, [0x9fd3f0, 0xffffff, 0x5ab0ff], 1.6, 4.5, 12, 0.8);
    fxSeen.splashes = s.w.ev.splashes;
    if (s.w.ev.tips > fxSeen.tips) burst(BINS.x, groundAt(BINS.x, BINS.z) + 0.7, BINS.z - 0.9, 60, [0xffffff, 0xe5303a, 0xffd84a, 0xd9c9a8], 3.4, 4.5, 8, 1.2); // wrappers fly
    fxSeen.tips = s.w.ev.tips;
    if (s.w.ev.squirts > fxSeen.squirts) burst(CONDIMENTS.x, groundAt(CONDIMENTS.x, CONDIMENTS.z) + 1, CONDIMENTS.z, 50, [0xd8202a, 0xe5303a, 0xb0141e, 0xffcf33], 3, 4.2, 9, 1); // ketchup flies
    fxSeen.squirts = s.w.ev.squirts;
    if (s.w.ev.plugs + s.w.ev.unplugs > fxSeen.plugs) burst(FOUNTAIN.x + 1, groundAt(FOUNTAIN.x, FOUNTAIN.z) + 0.8, FOUNTAIN.z + 1.6, 60, [0x9fd3f0, 0xffffff, 0x5ab0ff], 3, 5, 11, 1);
    if (s.w.ev.foams > fxSeen.foams) burst(FOUNTAIN.x, groundAt(FOUNTAIN.x, FOUNTAIN.z) + 0.8, FOUNTAIN.z, 60, [0xffffff, 0xdff3ff, 0xffb3dc], 3.5, 4, 3, 1.6);
    fxSeen.foams = s.w.ev.foams;
    if (s.w.ev.avalanches > fxSeen.avalanches) burst(POPCART.x - 0.35, groundAt(POPCART.x, POPCART.z) + 1.3, POPCART.z, 90, [0xfff3c4, 0xffffff, 0xffd84a], 4.2, 8.5, 10, 1.7);
    fxSeen.avalanches = s.w.ev.avalanches;
    fxSeen.plugs = s.w.ev.plugs + s.w.ev.unplugs;
    puffs(s);
    s.raccoons.forEach((r, i) => {
      if (r.lands > fxSeen.lands[i] && !r.sewer) burst(r.x, groundAt(r.x, r.z) + r.y + 0.05, r.z, 10, [0xd9c9a8, 0xc8b894, 0xe8dcc4], 1.4, 0.9, 3, 0.45);
      fxSeen.lands[i] = r.lands;
    });
    for (let i = 0; i < NP; i++) {
      if (pLife[i] <= 0) continue;
      pLife[i] -= dt;
      if (pLife[i] <= 0) { pPos[i * 3 + 1] = -999; continue; }
      pVel[i * 3 + 1] -= pGrav[i] * dt;
      const drag = Math.exp(-1.8 * dt); pVel[i * 3] *= drag; pVel[i * 3 + 2] *= drag;
      pPos[i * 3] += pVel[i * 3] * dt; pPos[i * 3 + 1] += pVel[i * 3 + 1] * dt; pPos[i * 3 + 2] += pVel[i * 3 + 2] * dt;
    }
    pGeo.attributes.position.needsUpdate = true; pGeo.attributes.color.needsUpdate = true;
  }
  // The Mischief button's fallout: dust, dirt, leaves, water, feathers and worse, where and when things are messed with.
  const news = watchProps(), DUST = [0xe8dcc4, 0xd9c9a8, 0xffffff], WATER = [0x9fd3f0, 0xffffff, 0x5ab0ff];
  function puffs(s: GameState) {
    for (const { p, what } of news(s)) {
      const y = groundAt(p.x, p.z), at = (dy: number, n: number, cols: number[], v: number, up: number, g = 8, life = 0.8) => burst(p.x, y + dy, p.z, n, cols, v, up, g, life);
      if (what === "knock") at(0.4, 14, [0xffffff, 0xffe14a], 2.6, 2.4, 6, 0.4);
      else if (what === "rest") at(0.1, 14, p.kind === "pot" ? [0x5e3b22, 0x8a5a34, 0xd9683c] : DUST, 1.6, 1.1, 4, 0.5);
      else if (p.kind === "fart") { at(0.35, 70, [0x9bd13c, 0xb9e05a, 0x7fae2a], 1.9, 0.9, -0.5, 1.9); at(0.5, 30, [0xd8f08a, 0x9bd13c], 3.2, 0.7, -0.3, 1.5); }
      else if (p.kind === "water") at(0.5, 46, WATER, 2.6, 4.6, 11, 0.9);
      else if (p.kind === "bush") at(0.7, 34, [0x46a83c, 0x6cc84a, 0x2f7f35], 2, 3, 5, 0.9);
      else if (p.kind === "tree") at(2.8, 30, [0x46a83c, 0x6cc84a, 0xd9b04a], 1.8, 0.8, 3, 1.3);
      else if (p.kind === "bunch") at(2.2, 26, [0xf0322c, 0xffcf1a, 0x2f7ff0, 0xffffff], 3.4, 2, 7, 0.7);
      else if (p.kind === "cards") at(1.1, 26, [0xffffff, 0xffcf33, 0x2bb7b0], 2.6, 2.4, 3, 1.2);
      else if (p.kind === "gumballs") at(0.5, 24, [0xf0322c, 0xffcf1a, 0x25b85a, 0x2f7ff0], 2, 2.6, 9, 0.7);
      else if (p.kind === "splat") at(0.4, 22, [0xe0141e, 0xb0141e], 1.8, 2, 9, 0.6);
      else if (p.kind === "lamp") at(2.3, 14, [0xfff27a, 0xffffff], 1.2, 0.6, 4, 0.7);
      else if (p.st === MOVING) at(0.15, 10, DUST, 1.4, 1, 4, 0.45);
    }
    if (s.w.ev.sprays > (fxSeen.sprays ?? 0)) for (const q of s.raccoons) if (q.misK === "squirt" && s.tick - q.misT < 20) { const red = s.w.props.some((p) => p.kind === "splat" && p.t < 20); for (let k = 1; k < 6; k++) burst(q.x + Math.sin(q.facing) * k * 0.42, groundAt(q.x, q.z) + q.y + 0.55, q.z + Math.cos(q.facing) * k * 0.42, 6, red ? [0xe0141e, 0xff5a5a] : [0xb05a2a, 0xe0a060, 0xffffff], 0.5, 0.9, 5, 0.5); }
    fxSeen.sprays = s.w.ev.sprays;
    s.raccoons.forEach((q, i) => { if (q.misT > (fxSeen.mis?.[i] ?? 0) && s.tick - q.misT < 20) { if (q.misK === "bubbles") burst(q.x, groundAt(q.x, q.z) + q.y + 0.7, q.z, 40, [0xdff3ff, 0xffb3dc, 0xffffff], 1.2, 1.4, -0.4, 2.2); if (q.misK === "eat") burst(q.x + Math.sin(q.facing) * 0.4, groundAt(q.x, q.z) + q.y + 0.5, q.z + Math.cos(q.facing) * 0.4, 12, [0xe8b068, 0xffd84a, 0xfff6e2], 1, 1.4, 6, 0.5); } });
    fxSeen.mis = s.raccoons.map((q) => q.misT);
  }
  // Trees and lamp posts that are being shaken.
  let shaken: { o: THREE.Object3D; p: Prop }[] = [];
  function shakes(s: GameState) {
    const now = s.w.props.filter((p) => p.st === FX && (p.kind === "tree" || p.kind === "lamp"));
    for (const { o, p } of shaken) if (!now.some((q) => q.id === p.id)) o.rotation.set(0, 0, 0);
    shaken = shaken.filter(({ p }) => now.some((q) => q.id === p.id));
    for (const p of now) if (!shaken.some((q) => q.p.id === p.id)) { const o = scene.children.find((c) => c.type === "Group" && Math.hypot(c.position.x - p.x, c.position.z - p.z) < 0.02 && (p.kind === "lamp" ? c.name === "box:lamp" : !c.name.startsWith("box:"))); if (o) shaken.push({ o, p }); }
    for (const q of shaken) { const p = now.find((k) => k.id === q.p.id)!, sec = p.t / s.t.ticksPerSecond, k = Math.exp(-sec * 2.6) * (p.kind === "lamp" ? 0.06 : 0.05); q.o.rotation.set(Math.sin(sec * 31) * k, 0, Math.sin(sec * 26 + 1) * k); }
  }
  const camTarget = new THREE.Vector3(-37, 0, 15);
  // The animal-control van: pulls up at the stop nearest the catch, then drives off to the alley.
  const van = (() => {
    const v = new THREE.Group();
    const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => { const me = new THREE.Mesh(geo, m); me.position.set(x, y, z); me.castShadow = style.shadows; v.add(me); return me; };
    add(new THREE.BoxGeometry(3.4, 1.7, 1.8), style.material("cream"), -0.3, 1.2, 0);
    add(new THREE.BoxGeometry(1.2, 1.2, 1.75), style.material("cream"), 1.9, 0.95, 0);
    add(new THREE.BoxGeometry(3.45, 0.3, 1.85), style.material(0xffb020), -0.3, 1.15, 0);
    add(new THREE.BoxGeometry(0.05, 0.6, 1.4), style.material(0x7fb6d9), 2.5, 1.25, 0);
    add(new THREE.BoxGeometry(0.4, 0.2, 0.6), style.material("red"), -0.3, 2.15, 0);
    for (const x of [-1.3, 1.6]) for (const z of [-0.85, 0.85]) { const w = add(new THREE.CylinderGeometry(0.36, 0.36, 0.25, 12), style.material("dark"), x, 0.36, z); w.rotation.x = Math.PI / 2; }
    mergeStatic(v);
    outlineRoot(v);
    v.visible = false;
    scene.add(v);
    return v;
  })();
  const rideTmp = { p: new THREE.Vector3(), f: new THREE.Vector3(), q: new THREE.Quaternion(), want: new THREE.Vector3(), look: new THREE.Vector3(), up: new THREE.Vector3(0, 2.2, 0) };
  let rideCamOn = false;
  let autoZoom = 1; // the camera pulls back when you're high up, and closes in in tight spots (on top of your own zoom)

  function resize() {
    const w = parent.clientWidth, h = parent.clientHeight;
    renderer.setSize(w, h, false);
    post.setSize(w, h);
    camera.aspect = w / h;
    // Upright phones: a 45° vertical view would leave a narrow slit sideways, so open it up until the
    // sideways view is about 36° (taller screens see more sky and ground, not less park).
    const hfov = 2 * Math.atan(Math.tan((45 * Math.PI) / 360) * camera.aspect);
    camera.fov = camera.aspect < 1 ? Math.min(75, (2 * Math.atan(Math.tan(Math.max(hfov, (36 * Math.PI) / 180) / 2) / camera.aspect) * 180) / Math.PI) : 45;
    camera.updateProjectionMatrix();
  }
  window.addEventListener("resize", resize);
  resize();

  const skyTo = style.grade.skyTo === null ? null : new THREE.Color(style.grade.skyTo);
  let lastLight = lightAt(12);
  function applyTime(hour: number, follow: THREE.Vector3) {
    const L = lightAt(hour);
    lastLight = L;
    const sky = new THREE.Color(L.sky), fog = new THREE.Color(L.fog);
    if (skyTo) { sky.lerp(skyTo, style.grade.skyAmt * (1 - L.lamps * 0.7)); fog.lerp(skyTo, style.grade.skyAmt * (1 - L.lamps * 0.7)); }
    (scene.background as THREE.Color).copy(sky);
    (scene.fog as THREE.Fog).color.copy(fog);
    const dim = parkLights ? 1 : 1 - 0.5 * L.lamps; // the park lights out after dark: only the moon (it's L.lamps that says how night it is)
    hemi.color.set(L.hemiSky); hemi.groundColor.set(L.hemiGround); hemi.intensity = L.hemiI * style.grade.light * dim;
    sunLight.color.set(L.sun); sunLight.intensity = L.sunI * style.grade.light * dim;
    const el = THREE.MathUtils.degToRad(Math.max(4, L.elev)), az = THREE.MathUtils.degToRad(L.az);
    // The shadow box follows the player and grows with the zoom, so the shadow pass only draws
    // what is near enough to be seen, however big the park gets. Snapped to whole shadow-map
    // texels so shadow edges don't crawl as the camera glides.
    if (style.shadows) {
      const half = Math.round(Math.min(40, Math.max(18, 12 + cam.dist * 0.9)));
      const sc = sunLight.shadow.camera;
      if (sc.right !== half) { Object.assign(sc, { left: -half, right: half, top: half, bottom: -half }); sc.updateProjectionMatrix(); }
      const texel = (half * 2) / sunLight.shadow.mapSize.x;
      follow.set(Math.round(follow.x / texel) * texel, 0, Math.round(follow.z / texel) * texel);
    }
    sunLight.target.position.copy(follow);
    sunLight.position.set(follow.x + Math.sin(az) * Math.cos(el) * 35, Math.sin(el) * 35, follow.z + Math.cos(az) * Math.cos(el) * 35);
    const lamps = parkLights ? L.lamps : 0; // the park lights breaker off: every lamp in the park goes dark
    for (const l of lampLights) { l.intensity = 5 * lamps; l.visible = lamps > 0.02; }
    for (const m of bulbMats) m.color.copy(bulbOff).lerp(bulbOn, lamps);
    post.setGlow(L.glow * (parkLights ? 1 : 0.35));
  }

  // ---- pictures (pictures.ts) ----
  const PEOPLE: Record<string, () => Person> = { barb: () => makeGuard(style), dale: () => makeGuard2(style), pembrook: () => makeOwner(style), operator: () => makeOperator(style), pat: () => makePat(style), mo: () => makeMo(style), gus: () => makeGus(style), ines: () => makeInes(style), guest: () => makeGuestLook(style, 2) };
  const THINGS = new Set<string>(["corndog", "icecream", "popcorn", "hat", "coat", "ring", "coin", "moneybag", "keys", "keycard", "tag", "fish", "peel", "ball", "duck", "toolbox", "soap", "drink", "ketchup", "cap", "acorn", "ticket"]);
  const modelOf = (kind: string): THREE.Object3D => {
    const g = kind === "partner" ? new THREE.Group() : PEOPLE[kind] ? PEOPLE[kind]().group : kind === "ticket" ? makeTicket(style) : makeThing(style, kind as Thing);
    if (kind === "partner") g.add(isCel ? makeCelRaccoon(1, style) : makeRaccoon(1, style));
    // (in proportion: a bean is drawn with the same ink line as a raccoon would be, so small things are made bigger first)
    if (THINGS.has(kind)) { const b = new THREE.Box3().setFromObject(g), v = b.getSize(new THREE.Vector3()); g.scale.setScalar(0.9 / Math.max(v.x, v.y, v.z)); }
    if (g.userData.long) (g.userData.long as THREE.Object3D).removeFromParent(); // (Ines's pole: she'd be a dot beside it)
    if (kind !== "partner") outlineRoot(g);
    const holder = new THREE.Group(); holder.add(g); if (["keycard", "keys", "ring", "peel", "coat"].includes(kind)) holder.children[0].rotation.x = 1.0;
    return holder;
  };
  const pictures = createPictures(renderer, scene, {
    noon: (at) => { const lit = lampLights.map((l) => l.visible); applyTime(12.5, new THREE.Vector3(at.x, 0, at.z)); lampLights.forEach((l, i) => { l.visible = lit[i]; }); return () => {}; }, // (the frame that follows sets its own time again)
    hide: () => { const gone = scene.children.filter((o) => o.visible && (o.name === "person" || o.name === "crowd" || (o as THREE.Sprite).isSprite || raccoons.includes(o as THREE.Group) || o === marker || o === youRing || o === celSky?.group || o.name === "clues" || o === parts || blobs.includes(o as (typeof blobs)[number]))); for (const o of gone) o.visible = false; return () => { for (const o of gone) o.visible = true; }; },
    cull: (c) => culler.update(c, 90),
  });
  const picture: Renderer["picture"] = (kind, place, got) => pictures.get(kind, (): Shot | null => (THINGS.has(kind) || PEOPLE[kind] || kind === "partner" ? { model: () => modelOf(kind), yaw: PEOPLE[kind] || kind === "partner" ? 0.35 : kind === "keycard" || kind === "keys" || kind === "ticket" ? 0.12 : 0.5 } : place ? { ...place, y: groundAt(place.x, place.z) + place.y } : null), got);
  const onScreen = new THREE.Vector3();
  const project: Project = (x, y, z) => {
    onScreen.set(x, groundAt(x, z) + y, z);
    const dist = onScreen.distanceTo(camera.position); onScreen.applyMatrix4(camera.matrixWorldInverse); if (onScreen.z > -0.2) return null;
    const h = parent.clientHeight, perM = h / 2 / Math.tan((camera.fov * Math.PI) / 360) / -onScreen.z; onScreen.applyMatrix4(camera.projectionMatrix);
    if (Math.abs(onScreen.x) > 1.05 || Math.abs(onScreen.y) > 1.05) return null;
    return { x: ((onScreen.x + 1) / 2) * parent.clientWidth, y: ((1 - onScreen.y) / 2) * h, perM, dist };
  };

  function render(s: GameState, active: Who) {
    pictures.step();
    renderer.info.reset();
    const tps = s.t.ticksPerSecond;
    const nowT = clock.getElapsedTime(), frameDt = Math.max(0, nowT - lastFrameT); lastFrameT = nowT;
    applyTime(hourOverride() ?? hourOf(s), new THREE.Vector3(s.raccoons[active].x, 0, s.raccoons[active].z));
    // Animate the park first, so the raccoons ride the coaster car where it is this frame.
    const sim: SimClock | undefined = s.phase !== "title" ? { carousel: carouselAngle(s), ride: s.w.finale >= 0 ? (s.tick - s.w.finale) / tps : undefined } : undefined;
    { const t = clock.getElapsedTime(); for (const a of animators) a(t, sim); park2?.update(s, t); moversView?.update(s); messView?.update(s, Math.min(0.1, frameDt)); propsView?.update(s, Math.min(0.1, frameDt), t); shakes(s); stepParticles(s, Math.min(0.1, frameDt)); }
    const st = s.w.stack;
    const riding = s.w.finale >= 0 && !!coasterFront && (s.phase === "playing" || s.phase === "done");
    const wobble = st ? Math.min(1, st.wobble / (s.t.stack_wobble_time * tps)) : 0;
    const lean = Math.sin(clock.getElapsedTime() * 16) * wobble * 0.3;
    if (riding) coasterFront!.updateWorldMatrix(true, false);
    s.raccoons.forEach((r, i) => {
      const g = raccoons[i];
      const gy = r.ride ? groundAt(FERRIS.x, FERRIS.z) : groundAt(r.x, r.z); // the hills (render only); a Ferris wheel car shares the wheel's
      const hidden = inBush(r) && !st; // tucked into a bush: just the ears and eyes show
      g.position.set(r.x, r.y + gy - (hidden ? 0.22 : 0), r.z);
      g.visible = !r.caught; // in the officer's sack (drawn by the people view)
      // Turn smoothly toward the sim's facing (render only).
      let d = r.facing - shownFacing[i];
      d -= Math.PI * 2 * Math.round(d / (Math.PI * 2));
      shownFacing[i] += d * 0.3;
      g.rotation.set(0, shownFacing[i], 0);
      const isTop = !!st && st.top === i;
      g.visible = !r.caught && !r.sewer && !(st?.coat && st.bottom === i); // in an officer's sack, underground, or inside the coat
      if (isTop) { g.rotation.z = lean; g.position.x += Math.sin(shownFacing[i] + Math.PI / 2) * lean * 0.4; }
      if (riding) {
        // Front row of the coaster: the bottom raccoon in the seat, the top one on its shoulders (still in the coat).
        const seat = new THREE.Vector3(0, i === (st?.top ?? 0) && st ? 0.75 : 0.25, 0.05);
        g.position.copy(coasterFront!.localToWorld(seat));
        g.quaternion.copy(coasterFront!.getWorldQuaternion(new THREE.Quaternion()));
      }
      const ground = supportAt(r.x, r.z, r.y, s.t);
      const blob = blobs[i];
      blob.visible = !isTop && !riding && !r.sewer && !r.ride;
      blob.position.set(r.x, ground + gy + 0.02, r.z);
      const above = Math.max(0, r.y - ground);
      blob.scale.setScalar(Math.max(0.45, 1 - above * 0.15));
      (blob.material as THREE.MeshBasicMaterial).opacity = Math.max(0.12, 0.38 - above * 0.06);
      const moving = Math.abs(r.dx) + Math.abs(r.dz) > 0.05 && r.grounded;
      if (isCel) {
        const now = clock.getElapsedTime();
        if (r.grounded && !wasGrounded[i]) landedAt[i] = now;
        wasGrounded[i] = r.grounded;
        const acting: CelActing = {
          t: now, speed: Math.min(1, (Math.hypot(r.vx, r.vz) * tps) / s.t.raccoon_sprint_speed), sprint: r.sprint, grounded: r.grounded, // vx is metres per tick
          vy: r.vy, climbing: !!r.climb, turn: THREE.MathUtils.clamp(d * 8, -3, 3),
          chitter: (s.tick - r.lastChitterTick) / tps, land: now - landedAt[i],
          caught: r.caught, stun: r.stun > 0, holding: !!r.holding,
        };
        g.userData.animate(acting);
      } else {
        // Render-only bob and tail wag.
        g.userData.tail.rotation.z = Math.sin(s.tick / (moving ? 4 : 14)) * (moving ? 0.5 : 0.2);
        g.position.y += moving ? Math.abs(Math.sin(s.tick / (r.sprint ? 3 : 5))) * 0.06 : 0;
        g.rotation.x = r.climb ? -1.1 : 0;
      }
      // A bit of mischief: rears back, then puts its shoulder into it (or gulps, or lifts its tail).
      { const sec = (s.tick - r.misT) / tps;
        if (sec >= 0 && sec < 0.5 && !riding && !st) {
          const k = Math.sin(Math.min(1, sec / 0.45) * Math.PI), soft = ["eat", "wear", "squeak", "bubbles", "laces"].includes(r.misK);
          if (r.misK === "fart") { g.rotateX(0.55 * k); g.position.y += 0.1 * k; g.scale.set(1 + 0.12 * k, 1 - 0.12 * k, 1 + 0.12 * k); }
          else if (soft) { g.rotateX(-0.3 * k); g.scale.set(1 + 0.07 * k, 1 - 0.08 * Math.sin(sec * 26), 1 + 0.07 * k); }
          else { const push = sec < 0.1 ? -sec * 1.6 : k * 0.3; g.position.x += Math.sin(shownFacing[i]) * push; g.position.z += Math.cos(shownFacing[i]) * push; g.rotateX(sec < 0.1 ? -0.25 : 0.32 * k); }
        } else g.scale.set(1, 1, 1);
      }
      // A guest's hat, much too big.
      if (r.wear !== !!caps[i]) {
        caps[i]?.removeFromParent(); caps[i] = null;
        if (r.wear) { let pr = heldProtos.get("cap"); if (!pr) { pr = makeThing(style, "cap"); mergeStatic(pr); pr.scale.setScalar(1.8); outlineRoot(pr); heldProtos.set("cap", pr); } const m = pr.clone(); (g.userData.head ?? g).add(m); m.position.set(0, 0.24, -0.02); m.scale.setScalar(1.5); m.rotation.set(-0.12, 0, 0.1); caps[i] = m; }
      }
      // Food in the mouth.
      const onHead = r.holding === "hat" && !!st?.coat && st.top === i; // a gentleman wears it
      if (held[i].kind !== r.holding || held[i].onHead !== onHead) {
        held[i].onHead = onHead;
        held[i].mesh?.removeFromParent();
        held[i].mesh = null;
        held[i].kind = r.holding;
        if (r.holding) {
          let pr = heldProtos.get(r.holding);
          if (!pr) { pr = makeThing(style, r.holding); mergeStatic(pr); pr.scale.setScalar(MOUTH[r.holding] ?? 2.3); outlineRoot(pr); heldProtos.set(r.holding, pr); }
          const m = pr.clone(); // shares geometry, so picking food up again and again leaks nothing
          if (onHead && g.userData.head) { g.userData.head.add(m); m.position.set(0, 0.27, -0.02); m.scale.setScalar(1.6); m.rotation.set(-0.1, 0, 0.08); }
          else {
            (g.userData.mouth ?? g.userData.head ?? g).add(m);
            if (!g.userData.mouth) m.position.set(0, -0.08, 0.3);
          }
          held[i].mesh = m;
        }
      }
      const dizzy = stars[i];
      dizzy.visible = r.stun > 0;
      if (dizzy.visible) {
        dizzy.position.set(r.x, r.y + gy + 1.05, r.z);
        dizzy.children.forEach((c, k) => { const a = clock.getElapsedTime() * 4 + (k * Math.PI * 2) / 3; c.position.set(Math.cos(a) * 0.32, Math.sin(a * 2) * 0.05, Math.sin(a) * 0.32); });
      }
      const ring = rings[i];
      const age = (s.tick - r.lastChitterTick) / tps;
      ring.visible = age < 0.6;
      if (ring.visible) {
        const k = age / 0.6;
        ring.position.set(r.x, r.y + gy + 0.4, r.z);
        ring.scale.setScalar(0.5 + k * s.t.chitter_radius);
        (ring.material as THREE.MeshBasicMaterial).opacity = 1 - k;
      }
    });
    s.raccoons.forEach((r, i) => {
      const e = sewerEyes[i];
      e.visible = !!r.sewer;
      if (r.sewer) { e.position.set(r.x, groundAt(r.x, r.z) + 0.04, r.z); e.rotation.y = r.facing; e.children[0].visible = e.children[1].visible = Math.sin(clock.getElapsedTime() * 3 + i) > -0.85; }
    });
    { const mr = s.raccoons[active], at = mr.sewer && mr.sewer.to < 0 ? pipesFrom(mr.sewer.at) : [];
      sewerArrows.forEach((a, k) => {
        a.visible = k < at.length;
        if (!a.visible) return;
        const from = MANHOLES[mr.sewer!.at], to = MANHOLES[at[k]], d = Math.hypot(to.x - from.x, to.z - from.z), ux = (to.x - from.x) / d, uz = (to.z - from.z) / d;
        const bob = 1.4 + Math.sin(clock.getElapsedTime() * 4) * 0.12;
        a.position.set(from.x + ux * bob, groundAt(from.x + ux * bob, from.z + uz * bob) + 0.25, from.z + uz * bob);
        a.rotation.set(Math.PI / 2, Math.atan2(ux, uz), 0);
      }); }
    const me = s.raccoons[active];
    const gme = me.ride ? groundAt(FERRIS.x, FERRIS.z) : groundAt(me.x, me.z);
    { const foamy = !me.sewer && inFoam(s.w, me, s.t); const c = foamy ? 0xff5a1f : 0xffffff; marker.material.color.set(c); marker.material.emissive.set(c); marker.scale.setScalar(foamy ? 1.5 : 1); } // (white on white foam wouldn't show)
    marker.position.set(me.x, gme + me.y + (st && st.bottom === active ? 1.95 : 1.25) + Math.sin(s.tick / 12) * 0.08, me.z);
    marker.rotation.y = s.tick / 40;
    if (markedWho !== active) { markedWho = active; markedAt = clock.getElapsedTime(); }
    const alone = st ? st.bottom !== active && st.top !== active : true, tucked = !me.sewer && ((inBush(me) && !st) || inFoam(s.w, me, s.t));
    marker.visible = !riding && !me.caught && s.phase === "playing" && (tucked || clock.getElapsedTime() - markedAt < 1.8);
    youRing.visible = !riding && !me.caught && !me.sewer && !me.ride && s.phase === "playing" && (alone || st!.bottom === active) && !tucked;
    youRing.position.set(me.x, supportAt(me.x, me.z, me.y, s.t) + gme + 0.035, me.z);
    // The trench coat on a stack (it rides the coaster too).
    coatWorn.g.visible = !!st?.coat;
    if (st?.coat) {
      const b = raccoons[st.bottom], br = s.raccoons[st.bottom];
      coatWorn.g.position.copy(b.position);
      // Shuffling along: tiny quick steps, the coat swaying, trying very hard to look normal.
      const speed = riding ? 0 : Math.hypot(br.vx, br.vz) * tps;
      coatWorn.phase += Math.min(0.1, frameDt) * speed * 9;
      const k = Math.min(1, speed / 1.2), ph = coatWorn.phase;
      coatWorn.body.rotation.z = Math.sin(ph) * 0.07 * k + lean * 0.5;
      coatWorn.body.position.y = Math.abs(Math.sin(ph)) * 0.035 * k;
      coatWorn.feet.forEach((f, n) => { f.position.z = 0.16 + Math.sin(ph + n * Math.PI) * 0.09 * k; f.position.y = 0.05 + Math.max(0, Math.sin(ph + n * Math.PI)) * 0.04 * k; });
      if (riding) coatWorn.g.quaternion.copy(b.quaternion);
      else coatWorn.g.rotation.set(0, shownFacing[st.bottom], 0);
      // The top raccoon sways with the coat.
      const top = raccoons[st.top];
      if (!riding) { top.rotation.z += coatWorn.body.rotation.z; top.position.y += coatWorn.body.position.y; }
    }

    // The van: parked for a moment at its stop, then away down the street.
    const vt = s.w.van.stop >= 0 ? (s.tick - s.w.van.tick) / tps : 99;
    van.visible = vt >= 0 && vt < 4;
    if (van.visible) {
      const st0 = VAN_STOPS[s.w.van.stop], east = st0.x > 38, alleyStop = st0.x < -30;
      const go = Math.max(0, vt - 1.2) ** 2 * 3;
      const vx = east ? st0.x : st0.x + (alleyStop ? 0 : go), vz = east ? st0.z - go : alleyStop ? st0.z - go : st0.z;
      van.position.set(vx, groundAt(vx, vz), vz);
      van.rotation.y = east || alleyStop ? Math.PI / 2 : 0;
    }
    void RELEASE;

    // Orbit camera that follows the raccoon you control (or the coaster's front car in the finale).
    const follow = riding ? raccoons[active].position : new THREE.Vector3(me.x, gme + me.y * (me.ride || me.y > 4 ? 0.9 : 0.6), me.z);
    camTarget.lerp(riding ? new THREE.Vector3(follow.x, follow.y * 0.85, follow.z) : follow, riding ? 0.2 : 0.12);
    if (riding) {
      // Chase camera behind and above the front car, looking down the track.
      const car = coasterFront!, pos = car.getWorldPosition(rideTmp.p), fwd = rideTmp.f.set(0, 0, 1).applyQuaternion(car.getWorldQuaternion(rideTmp.q));
      fwd.y *= 0.3; fwd.normalize();
      rideTmp.want.copy(pos).addScaledVector(fwd, -4.2).add(rideTmp.up);
      if (!rideCamOn) { camera.position.copy(rideTmp.want); rideCamOn = true; } else camera.position.lerp(rideTmp.want, 0.15);
      camera.lookAt(rideTmp.look.copy(pos).addScaledVector(fwd, 3.5));
    } else {
      rideCamOn = false;
      const tight = (me.y < 1 && Math.hypot(me.x - 32.5, me.z + 11) < 10 && me.x > 28.5) || (me.y < 1.5 && LAYOUT.tunnels.some((tn) => tn.pts.some(([x, z]) => Math.hypot(me.x - x, me.z - z) < 2.2)));
      const want = me.ride || me.y > 4 ? 1.45 : me.y > 2 ? 1.2 : tight ? 0.72 : 1;
      autoZoom += (want - autoZoom) * 0.04;
      const camDist = cam.dist * autoZoom;
      const cp = Math.cos(cam.pitch);
      camera.position.set(
        camTarget.x + Math.sin(cam.yaw) * cp * camDist,
        camTarget.y + Math.sin(cam.pitch) * camDist,
        camTarget.z + Math.cos(cam.yaw) * cp * camDist);
      camera.lookAt(camTarget.x, camTarget.y + 0.6, camTarget.z);
    }
    clues.update(s, active, clock.getElapsedTime(), camera, renderer.domElement.height);
    if (celSky) celSky.update(lastLight, camera, clock.getElapsedTime());
    culler.update(camera, (scene.fog as THREE.Fog).far);

    // Fade anything standing between the camera and your raccoon.
    const head = new THREE.Vector3(me.x, gme + me.y + 0.4, me.z);
    const toMe = head.clone().sub(camera.position);
    ray.set(camera.position, toMe.clone().normalize());
    ray.far = toMe.length() - 0.3;
    const hits = new Set(ray.intersectObjects(boxMeshes, true).map((h) => {
      let o: THREE.Object3D | null = h.object;
      while (o && !boxMeshes.includes(o as THREE.Mesh)) o = o.parent;
      return o;
    }));
    boxMeshes.forEach((m, i) => {
      const goal = hits.has(m) ? 0.15 : 1;
      faded[i] += (goal - faded[i]) * 0.2;
      for (const mt of fadeMats[i]) { mt.opacity = faded[i]; mt.depthWrite = faded[i] > 0.95; }
      for (const o of outlinesOf[i]) o.visible = faded[i] > 0.9;
    });
    const t = clock.getElapsedTime();
    // Level of detail for guests: at most fullGuests full models: anyone doing something (startled, pointing,
    // eating, crowding round popcorn) first, then the nearest. Everyone else is drawn in batches with the crowd.
    let full: Set<number> | undefined;
    if (s.w.crowd) {
      const cx = camera.position.x, cz = camera.position.z;
      ranked.length = 0;
      for (const g of s.w.guests) {
        const md = g.ag === undefined ? null : moodOf(s.w, g, s.t);
        const busy = g.ag === undefined ? -2e6 : g.startled > 0 || g.pointing > 0 || g.lure !== -1 || md === "angry" ? -1e6 : g.food || md ? -5e5 : 0;
        ranked.push({ id: g.id, k: busy + (g.x - cx) ** 2 + (g.z - cz) ** 2 - (fullSet.has(g.id) ? 25 : 0) }); // (a head start for those already full: no flicker at the cut-off)
      }
      ranked.sort((a, b) => a.k - b.k);
      fullSet.clear(); for (let i = 0; i < Math.min(fullGuests, ranked.length); i++) fullSet.add(ranked[i].id);
      full = fullSet;
    }
    parkLights = s.w.att.lights;
    people.update(s, Math.min(0.1, t - lastT), t, camera.position, full);
    // The sleeping crowd (everyone not near a raccoon), drawn in batches; awake ones are full guests above.
    if (s.w.crowd) { crowdView ??= createCrowdView(scene, style, outlineRoot, crowdMax(s)); if (crowdModeWanted && crowdView.mode !== crowdModeWanted) crowdView.setMode(crowdModeWanted); crowdView.update(s.w.crowd, t, s.w.guests, full); }
    lastT = t;
    // In play the sim drives the carousel (riders move with it); on the title screen it just idles.

    // Shadows are redrawn every other frame: the shadow pass draws every shadow-casting thing again,
    // and at 30-60 fps a shadow a frame behind can't be seen.
    renderer.shadowMap.needsUpdate = (++shadowFrame & 1) === 0 || shadowFrame < 3;
    post.render();
  }

  /** Quality steps for slower phones: 0 full, 1 lower resolution, 2 fewer outlines, 3 no shadows. */
  function setQuality(level: number) {
    const dpr = Math.min(window.devicePixelRatio, 2);
    renderer.setPixelRatio(level >= 3 ? 1 : level >= 2 ? Math.min(dpr, 1.25) : level >= 1 ? Math.min(dpr, 1.5) : dpr);
    setPeopleInkDistance(level >= 2 ? 6 : 11);
    fullGuests = level >= 3 ? 6 : level >= 2 ? 10 : 16; // slower phones: fewer full-model guests (the rest join the batched crowd)
    culler.setDetail(level >= 2 ? 26 : 35, level >= 2 ? 10 : 12); // (slower phones: small things drop out a little sooner)
    if (level >= 3) { sunLight.castShadow = false; }
    // Slower phones see a little less far: thicker fog, and the culler skips what it hides.
    const fogK = level >= 3 ? 0.6 : level >= 2 ? 0.75 : 1;
    (scene.fog as THREE.Fog).near = style.grade.fogNear * fogK; (scene.fog as THREE.Fog).far = style.grade.fogFar * fogK;
    resize();
  }
  /** Debug: which top-level objects make the most visible meshes (draw calls) right now. */
  function breakdown() {
    const fr = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const out = new Map<string, number>();
    for (const top of scene.children) {
      let n = 0;
      top.traverseVisible((o) => { const me = o as THREE.Mesh; if ((me.isMesh || (o as THREE.Line).isLine || (o as THREE.Sprite).isSprite) && o.layers.mask && (!me.geometry?.boundingSphere || fr.intersectsObject(o))) n++; });
      if (n) { const k = top.name || `${top.type}@${Math.round(top.position.x)},${Math.round(top.position.z)}#${top.children.length}:${top.children.slice(0, 3).map((c) => c.name || c.type).join('/')}`; out.set(k, (out.get(k) ?? 0) + n); }
    }
    return [...out.entries()].sort((a, b) => b[1] - a[1]).slice(0, 30);
  }
  return { project, picture, saying: clues.saying, scene, style, outline: outlineRoot, setCrowdMode: (m: "batched" | "separate") => { crowdModeWanted = m; }, render, resize, setQuality, breakdown, info: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, ...culler.stats() }) };
}
