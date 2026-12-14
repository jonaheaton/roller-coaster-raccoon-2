// Shared contract for the animation-style samples (samples.html).
// Each style supplies its own models AND its own way of moving; the stage only
// supplies the choreography (where things are and what they're doing at time t).
import type * as THREE from "three";

export type Gait = "idle" | "sneak" | "run" | "hop" | "walk" | "look" | "lunge";

export type Pose = {
  x: number; y: number; z: number;
  facing: number; // radians, 0 = facing the camera (+z)
  gait: Gait;
  cycle: number; // 0..1 repeating walk/run cycle phase
  speed: number; // m/s, for stride size
  hop: number; // 0..1 progress through a hop, or -1
  look: number; // head turn, radians
  alert: 0 | 1 | 2; // none, "?", "!"
  alertAge: number; // seconds since alert changed (for takes and pops)
  carrying: boolean;
};

export type Rig = {
  group: THREE.Group;
  /** Pose the model for this moment. t is scene time in seconds. */
  pose(p: Pose, t: number): void;
  /** Where a carried item sits (raccoon's mouth). */
  mouth?: THREE.Object3D;
};

export type StandRig = Rig & { cornDog: THREE.Object3D; counterTop: number };

export type SampleStyle = {
  id: string;
  name: string;
  /** Background, lights, ground, sky, fog; may also add props. */
  setup(scene: THREE.Scene, renderer: THREE.WebGLRenderer): void;
  raccoon(): Rig;
  guard(): Rig;
  stand(): StandRig;
  /** Draw the "?" / "!" mark in this style onto a 128x128 canvas. */
  mark(g: CanvasRenderingContext2D, ch: "?" | "!"): void;
  /** Stop-motion steps time; others pass it through. */
  quantize?(t: number): number;
  /** Per-frame hook (line boil, etc.). */
  frame?(t: number, scene: THREE.Scene, camera: THREE.PerspectiveCamera): void;
  /** Optional post-processing; return a render function. */
  post?(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera): { render(): void; setSize(w: number, h: number): void };
  fov?: number;
};
