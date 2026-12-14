// The MVP park block as axis-aligned boxes. Pure data, shared by sim and render.
// x runs left to right, z runs from the back of the park (negative, the coaster)
// toward the camera (positive, the dumpster yard). y is up. Units are metres.

export type Kind =
  | "fence" | "dumpster" | "crate" | "stand" | "counter" | "awning" | "fountain"
  | "basin" | "carousel" | "pole" | "roof" | "booth" | "bench" | "lamp" | "queue" | "station" | "wall";

export type Box = {
  id: string;
  kind: Kind;
  x: number; z: number; // centre
  w: number; d: number; // size along x and z
  y0: number; y1: number; // bottom and top
  climbable: boolean;
  jumpOnly?: boolean; // climbable only by jumping at it, not by walking into it
  round?: boolean; // a cylinder of diameter w (w = d), not a box: the carousel parts
};

const b = (id: string, kind: Kind, x: number, z: number, w: number, d: number, y1: number, climbable = true, y0 = 0): Box =>
  ({ id, kind, x, z, w, d, y0, y1, climbable });

export const PARK = { minX: -20, maxX: 20, minZ: -15, maxZ: 14 };

export const boxes: Box[] = [
  // Perimeter (too tall to climb, so the park has edges).
  b("fence-n", "fence", 0, -15.5, 42, 1, 4, false),
  b("fence-s", "fence", 0, 14.5, 42, 1, 4, false),
  b("fence-w", "fence", -20.5, 0, 1, 31, 4, false),
  b("fence-e", "fence", 20.5, 0, 1, 31, 4, false),

  // Dumpster yard (south-west): where the raccoons start.
  b("dumpster-1", "dumpster", -15.5, 10.5, 2.6, 1.5, 1.3),
  b("dumpster-2", "dumpster", -12.4, 10.5, 2.6, 1.5, 1.3),
  b("crate-1", "crate", -9.8, 11.2, 1, 1, 1),
  b("crate-2", "crate", -9.8, 12.2, 1, 1, 2),
  b("yard-wall", "wall", -13, 7.6, 8, 0.4, 1.8),

  // Snack stand (west): counter in front, building behind, awning over the counter.
  b("stand", "stand", -12, 1.5, 5, 2, 2.8),
  b("counter", "counter", -12, 3.1, 5, 1.1, 1.1),
  b("awning", "awning", -12, 3.4, 5.6, 2.2, 3.15, true, 2.95),

  // Fountain plaza (centre): low basin, pillar, high top basin (coins need a stack).
  // All three are round (cylinders), matching how they're drawn: no standing on thin air at the corners.
  { ...b("fountain", "fountain", 0, 0, 6, 6, 0.6), round: true },
  { ...b("pillar", "pole", 0, 0, 0.9, 0.9, 1.9, false), round: true }, // wet and slippery
  { ...b("basin", "basin", 0, 0, 2.6, 2.6, 2.2, true, 1.9), round: true },

  // Carousel (east): round platform (approximated), centre pole, roof on top.
  { ...b("carousel", "carousel", 11, -2, 7, 7, 0.5), round: true },
  { ...b("carousel-pole", "pole", 11, -2, 1.2, 1.2, 2.8, false), round: true },
  { ...b("carousel-roof", "roof", 11, -2, 8, 8, 3.2, true, 2.8), jumpOnly: true, round: true }, // from the lamp post you have to jump for it
  b("lamp-1", "lamp", 6.35, -2, 0.4, 0.4, 2.4), // the way up to the carousel roof: jump from its top

  // Ticket booth (south-east).
  b("booth", "booth", 12, 9, 3, 2.5, 2.4),

  // Coaster entrance (north): queue rails and the station platform.
  b("queue-1", "queue", -3, -9, 8, 0.25, 1.0),
  b("queue-2", "queue", 1, -10.6, 8, 0.25, 1.0),
  b("station", "station", 0, -13.2, 10, 3, 1.4),

  // Benches around the plaza.
  b("bench-1", "bench", -4.8, 4.8, 2, 0.7, 0.5),
  b("bench-2", "bench", 4.8, 4.8, 2, 0.7, 0.5),
  b("bench-3", "bench", -5.5, -4.5, 2, 0.7, 0.5),
];

// Where the two raccoons start: popping out of the dumpsters.
export const spawns = [
  { x: -15.5, z: 12.2 },
  { x: -12.4, z: 12.2 },
];
