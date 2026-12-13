// Time-of-day lighting, shared by every look. Five named times are keyframes on a
// 24 h clock; anything in between is blended, so the park drifts smoothly through
// the day as the round goes on. Render only: the clock itself comes from the sim.
import * as THREE from "three";

export type TimeName = "night" | "morning" | "day" | "afternoon" | "evening";

export type Light = {
  sky: number; fog: number;
  sun: number; sunI: number; elev: number; az: number; // degrees; az 90 = east (+x)
  hemiSky: number; hemiGround: number; hemiI: number;
  lamps: number; // 0 = lamps and bulbs off, 1 = fully on
  glow: number; // bloom strength
};

/** Hour at which each named time looks its most typical. */
export const TIME_HOURS: Record<TimeName, number> = { night: 23.5, morning: 7, day: 12.5, afternoon: 16, evening: 19.3 };
export const TIME_LABELS: Record<TimeName, string> = {
  night: "Night", morning: "Early morning", day: "Daytime", afternoon: "Afternoon", evening: "Early evening",
};

const night: Light = { sky: 0x0f1530, fog: 0x141b38, sun: 0x9fb4ff, sunI: 0.5, elev: 55, az: 200, hemiSky: 0x6070c8, hemiGround: 0x1a2232, hemiI: 1.25, lamps: 1, glow: 0.75 };

const keys: [number, Light][] = [
  [0, night],
  [5.2, { ...night, sky: 0x1c2148, fog: 0x232a52 }],
  [6.2, { sky: 0x8a7ab0, fog: 0x9a88b0, sun: 0xff9f8a, sunI: 0.6, elev: 3, az: 85, hemiSky: 0xb0a0d0, hemiGround: 0x404058, hemiI: 1.0, lamps: 0.8, glow: 0.45 }],
  [7, { sky: 0xf7c9a6, fog: 0xf2d2bd, sun: 0xffc59a, sunI: 1.35, elev: 13, az: 90, hemiSky: 0xffe6d4, hemiGround: 0x707a88, hemiI: 1.05, lamps: 0.25, glow: 0.15 }],
  [9, { sky: 0xcfe6f7, fog: 0xdcebf2, sun: 0xfff0dc, sunI: 1.8, elev: 35, az: 115, hemiSky: 0xf4fbff, hemiGround: 0x7a9068, hemiI: 1.25, lamps: 0, glow: 0 }],
  [12.5, { sky: 0xbfe3ff, fog: 0xd2ecff, sun: 0xfff8ec, sunI: 2.1, elev: 66, az: 165, hemiSky: 0xffffff, hemiGround: 0x7f9a6a, hemiI: 1.35, lamps: 0, glow: 0 }],
  [16, { sky: 0xffd9a5, fog: 0xffe2bd, sun: 0xffd396, sunI: 2.0, elev: 30, az: 240, hemiSky: 0xfff0d8, hemiGround: 0x6a7a58, hemiI: 1.15, lamps: 0, glow: 0 }],
  [18.3, { sky: 0xf6a77c, fog: 0xf0b494, sun: 0xff9c5e, sunI: 1.5, elev: 10, az: 275, hemiSky: 0xffc8b0, hemiGround: 0x5a5060, hemiI: 1.0, lamps: 0.4, glow: 0.3 }],
  [19.3, { sky: 0xb06a8c, fog: 0x8f6a90, sun: 0xff8a6a, sunI: 0.85, elev: 3, az: 285, hemiSky: 0xc89ac8, hemiGround: 0x3a3550, hemiI: 0.95, lamps: 0.9, glow: 0.6 }],
  [20.6, { ...night, sky: 0x232050, fog: 0x2a2858 }],
  [24, night],
];

const ca = new THREE.Color(), cb = new THREE.Color();
const mixHex = (a: number, b: number, t: number) => ca.set(a).lerp(cb.set(b), t).getHex();

export function lightAt(hour: number): Light {
  const h = ((hour % 24) + 24) % 24;
  let i = 0;
  while (i < keys.length - 2 && keys[i + 1][0] <= h) i++;
  const [h0, a] = keys[i], [h1, b] = keys[i + 1];
  const t = h1 === h0 ? 0 : (h - h0) / (h1 - h0);
  const n = (x: number, y: number) => x + (y - x) * t;
  // Azimuth across the night jump (sunset in the west to moon in the south) takes the short way.
  let dAz = b.az - a.az;
  if (dAz > 180) dAz -= 360;
  if (dAz < -180) dAz += 360;
  return {
    sky: mixHex(a.sky, b.sky, t), fog: mixHex(a.fog, b.fog, t),
    sun: mixHex(a.sun, b.sun, t), sunI: n(a.sunI, b.sunI), elev: n(a.elev, b.elev), az: a.az + dAz * t,
    hemiSky: mixHex(a.hemiSky, b.hemiSky, t), hemiGround: mixHex(a.hemiGround, b.hemiGround, t), hemiI: n(a.hemiI, b.hemiI),
    lamps: n(a.lamps, b.lamps), glow: n(a.glow, b.glow),
  };
}

export function timeNameOf(hour: number): TimeName {
  const h = ((hour % 24) + 24) % 24;
  if (h < 5.5 || h >= 20.5) return "night";
  if (h < 9) return "morning";
  if (h < 14.5) return "day";
  if (h < 18) return "afternoon";
  return "evening";
}

/** "2:30 pm" style clock text. */
export function clockText(hour: number): string {
  const h = Math.floor(hour), m = Math.floor((hour - h) * 60 / 15) * 15;
  const h12 = ((h + 11) % 12) + 1;
  return `${h12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}

/** Parse ?time= values: a name (night, morning, ...) or an hour like 17.5. */
export function parseTime(v: string | null): number | null {
  if (!v) return null;
  if (v in TIME_HOURS) return TIME_HOURS[v as TimeName];
  const n = Number(v);
  return Number.isFinite(n) ? ((n % 24) + 24) % 24 : null;
}
