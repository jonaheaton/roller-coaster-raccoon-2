// What messing about sounds like: one sound for each kind of loose thing (sim/props.ts) and each thing you can do with what you're
// holding. All made in code. k: how near it is, 0 (far off) to 1 (right here).
import { hiss, sweep, squeak } from "./audio";
import type { PropKind } from "../sim/props";

type Sound = (k: number) => void;
const times = (n: number, gap: number, f: (i: number, at: number) => void) => { for (let i = 0; i < n; i++) f(i, i * gap); };
const clang: Sound = (k) => { sweep(420, 180, 240, "square", 0.08 * k, 60); sweep(1330, 900, 200, "triangle", 0.07 * k, 60); hiss(1900, 120, 0.2 * k, 60); times(4, 95, (i, at) => sweep(300 - i * 20, 210, 60, "square", 0.035 * k, 340 + at)); hiss(5200, 420, 0.06 * k, 240); };
const wheels: Sound = (k) => times(6, 110, (i, at) => sweep(1500 + (i % 2) * 260, 1900 + (i % 2) * 200, 70, "sine", 0.035 * k * (1 - i * 0.12), 60 + at));
const twang: Sound = (k) => { sweep(190, 150, 420, "sawtooth", 0.05 * k); sweep(570, 520, 300, "triangle", 0.05 * k); };
const boing: Sound = (k) => { sweep(170, 520, 130, "sine", 0.13 * k, 30); sweep(480, 260, 160, "sine", 0.08 * k, 160); };
export const PROP_SOUNDS: Partial<Record<PropKind, Sound>> = {
  trashcan: clang,
  sign: (k) => { sweep(360, 120, 110, "square", 0.07 * k, 200); hiss(900, 90, 0.2 * k, 200); },
  pot: (k) => { hiss(700, 160, 0.14 * k, 60); sweep(900, 640, 70, "triangle", 0.07 * k, 230); times(4, 45, (i, at) => sweep(1900 + i * 330, 1500, 50, "triangle", 0.04 * k, 260 + at)); },
  stroller: wheels,
  hotdogcart: (k) => { times(7, 90, (i, at) => sweep(150 + (i % 2) * 30, 90, 70, "square", 0.05 * k, 80 + at)); [1568, 2093].forEach((f, i) => sweep(f, f, 260, "sine", 0.05 * k, 60 + i * 90)); },
  balloon: (k) => { times(9, 150, (i, at) => sweep(330 + (i % 3) * 120, 230 + (i % 2) * 190, 150, "sawtooth", 0.05 * k, at)); times(6, 210, (_, at) => hiss(1500, 170, 0.05 * k, at)); },
  bunch: (k) => { hiss(1400, 90, 0.4 * k); sweep(900, 90, 90, "square", 0.12 * k); },
  cone: (k) => { sweep(260, 620, 90, "triangle", 0.12 * k); times(3, 170, (i, at) => sweep(420 - i * 40, 250, 60, "triangle", 0.06 * k, 220 + at)); },
  barrel: (k) => times(9, 120, (i, at) => { sweep(105 + (i % 2) * 22, 62, 100, "sine", 0.13 * k * (1 - i * 0.07), 60 + at); hiss(320, 70, 0.07 * k, 60 + at); }),
  ballbin: (k) => { hiss(1200, 130, 0.15 * k, 160); times(4, 130, (i, at) => sweep(150 + i * 40, 360 + i * 40, 100, "sine", 0.1 * k, 220 + at)); },
  beachball: boing,
  gumball: (k) => times(12, 45, (i, at) => sweep(1100 + ((i * 7) % 5) * 260, 900, 45, "triangle", 0.045 * k, at)),
  cards: (k) => times(16, 42, (i, at) => hiss(3400 - i * 90, 26, 0.12 * k * (1 - i * 0.04), at + i * i * 2)),
  suitcase: (k) => { hiss(520, 420, 0.13 * k, 80, 1.6); times(2, 60, (i, at) => sweep(1250, 900, 40, "square", 0.04 * k, 420 + at)); },
  boxes: (k) => [170, 270, 400].forEach((d, i) => { sweep(210 - i * 35, 80, 130, "sine", 0.15 * k, d); hiss(480, 100, 0.16 * k, d); }),
  crate: (k) => { hiss(300, 400, 0.25 * k, 90, 1.8); sweep(130, 105, 350, "sawtooth", 0.05 * k, 90); },
  bench: (k) => { sweep(220, 160, 160, "sawtooth", 0.05 * k); sweep(180, 60, 200, "square", 0.1 * k, 300); hiss(600, 140, 0.2 * k, 300); },
  tree: (k) => { hiss(2600, 420, 0.15 * k, 0, 0.5); hiss(1700, 300, 0.1 * k, 180, 0.5); sweep(240, 170, 90, "triangle", 0.09 * k, 420); },
  lamp: twang,
  bush: (k) => times(3, 130, (_, at) => hiss(3100, 120, 0.16 * k, at, 0.5)),
  water: (k) => { sweep(700, 160, 150, "sine", 0.11 * k); hiss(1300, 380, 0.24 * k, 40, 0.5); times(4, 80, (i, at) => sweep(700 + i * 160, 1000 + i * 160, 50, "sine", 0.04 * k, 260 + at)); },
  bell: (k) => times(2, 150, (_, at) => { sweep(2093, 2085, 700, "sine", 0.09 * k, at); sweep(4186, 4170, 350, "sine", 0.035 * k, at); }),
  wall: (k) => [0, 130, 300, 390].forEach((d) => { sweep(230, 130, 55, "square", 0.09 * k, d); hiss(700, 40, 0.14 * k, d); }),
  pigeons: (k) => { times(12, 48, (i, at) => hiss(1000 + (i % 3) * 200, 34, 0.16 * k * (1 - i * 0.05), at)); times(3, 140, (_, at) => sweep(420, 330, 110, "sine", 0.05 * k, at)); },
  splat: (k) => hiss(600, 160, 0.2 * k, 60, 1.5),
};
export const knockSound: Sound = (k) => { sweep(300, 110, 90, "square", 0.08 * k); hiss(1300, 60, 0.16 * k); };
/** Coming to rest on its side. */
export const tumble = (kind: PropKind, k: number) => { if (kind === "beachball") return; sweep(kind === "cone" ? 380 : 170, 80, 90, "sine", 0.1 * k); };
/** The one everybody's waiting for. */
export const fartSound: Sound = (k) => { times(11, 42, (i, at) => sweep(125 + Math.sin(i * 1.3) * 22 - i * 3, 82, 46, "sawtooth", 0.15 * k, at)); sweep(150, 330, 170, "sawtooth", 0.1 * k, 470); hiss(420, 480, 0.07 * k, 30, 1.2); };
export const squirtSound: Sound = (k) => { hiss(2300, 230, 0.16 * k, 0, 1.4); sweep(880, 260, 190, "sawtooth", 0.05 * k); };
export const bonkSound: Sound = (k) => { sweep(640, 300, 90, "sine", 0.16 * k); sweep(980, 720, 60, "square", 0.04 * k); };
const USE: Record<string, Sound> = {
  eat: (k) => { times(3, 130, (_, at) => hiss(1500, 70, 0.18 * k, at, 1.2)); sweep(420, 190, 130, "sine", 0.1 * k, 420); }, wear: (k) => sweep(500, 800, 90, "triangle", 0.08 * k), frisbee: (k) => sweep(500, 1100, 330, "sine", 0.07 * k), throw: (k) => sweep(350, 800, 170, "sine", 0.07 * k),
  boo: (k) => { sweep(230, 480, 260, "sawtooth", 0.1 * k); sweep(480, 170, 420, "sawtooth", 0.08 * k, 250); }, squeak: (k) => { squeak(); void k; }, jingle: (k) => times(6, 60, (i, at) => sweep(2600 + ((i * 5) % 4) * 330, 2500, 70, "triangle", 0.05 * k, at)),
  flash: (k) => [1319, 1760].forEach((f, i) => sweep(f, f, 120, "square", 0.04 * k, i * 100)), slap: (k) => { hiss(1000, 90, 0.35 * k, 90, 0.6); sweep(420, 140, 90, "sine", 0.1 * k, 90); }, clatter: (k) => times(8, 70, (i, at) => { sweep(900 + ((i * 7) % 5) * 280, 600, 60, "square", 0.05 * k, at); hiss(3000, 40, 0.1 * k, at); }),
  bubbles: (k) => times(8, 90, (i, at) => sweep(500 + ((i * 5) % 7) * 130, 1100 + ((i * 5) % 7) * 130, 60, "sine", 0.05 * k, at)), laces: (k) => times(2, 110, (_, at) => hiss(3600, 60, 0.1 * k, at, 1)), hat: (k) => sweep(420, 980, 110, "triangle", 0.09 * k),
};
export const useSound = (kind: string, k: number) => USE[kind]?.(k);
