// The world as the host sends it to the other phone, kept small:
// - the crowd is never sent: both phones work out every sleeping guest from its routine and the shared clock;
// - guests (the awake ones) go as short arrays instead of named fields;
// - every other number is rounded to the millimetre.
import { FOODS, type Guest, type World } from "../sim/world";

const r3 = (v: number) => Math.round(v * 1000) / 1000, r2 = (v: number) => Math.round(v * 100) / 100;
export type PackedWorld = Omit<World, "guests" | "crowd" | "crowdDay" | "crowdHour"> & { gp: number[][] };

function packGuest(g: Guest): number[] {
  return [g.id, r2(g.x), r2(g.z), r2(g.facing), g.look, g.from, g.to, g.wait, g.food ? FOODS.indexOf(g.food) : -1, g.bites, g.startled, g.pointing, r2(g.pointX), r2(g.pointZ), g.calm, g.lure, g.lureT, r2(g.rx), r2(g.rz), g.back ? 1 : 0, g.ag ?? -1];
}
function unpackGuest(a: number[]): Guest {
  const [id, x, z, facing, look, from, to, wait, food, bites, startled, pointing, pointX, pointZ, calm, lure, lureT, rx, rz, back, ag] = a;
  const g: Guest = { id, x, z, facing, look, from, to, wait, food: food >= 0 ? FOODS[food] : null, bites, startled, pointing, pointX, pointZ, calm, lure, lureT, rx, rz, back: back === 1 };
  if (ag >= 0) g.ag = ag;
  return g;
}

export function packWorld(w: World): PackedWorld {
  const { guests, crowd: _c, crowdDay: _d, crowdHour: _h, ...rest } = w;
  const out = JSON.parse(JSON.stringify(rest, (_k, v) => (typeof v === "number" && !Number.isInteger(v) ? r3(v) : v)));
  out.gp = guests.map(packGuest);
  return out;
}

/** The host's world, keeping this phone's own crowd (it's the same: same clock, same routines). */
export function unpackWorld(p: PackedWorld, mine: World): World {
  const { gp, ...rest } = p;
  const w = rest as unknown as World;
  w.guests = gp.map(unpackGuest);
  w.crowd = mine.crowd; w.crowdDay = mine.crowdDay; w.crowdHour = mine.crowdHour;
  return w;
}
