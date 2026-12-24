// Sends a changing tree of plain data as differences, knowing nothing about what's in it.
// Both phones keep the last two trees sent. From those they make the same guess at the next one (a whole
// number that just went up or down one per tick is a timer or a counter, and is taken to carry on), and only
// what differs from the guess is sent. The result is exact: the receiver ends with the sender's tree.
//
// A patch for one value is:
//   a plain value     it is now this
//   [v]               it is now this object or array
//   []                it's gone
//   { key: patch }    look inside. For arrays the keys are positions, after dropping the ones listed in "-";
//                     positions past the end are new items
export type Json = null | boolean | number | string | Json[] | { [k: string]: Json };
type Obj = { [k: string]: Json };
export type Patch = Json;

const isBox = (v: unknown): v is Json[] | Obj => typeof v === "object" && v !== null;

/** A copy as JSON would carry it (no undefined, no functions), with numbers rounded to 1/scale. */
export function clean(v: unknown, scale: number): Json {
  if (typeof v === "number") return Number.isFinite(v) ? (Number.isInteger(v) ? v : Math.round(v * scale) / scale) + 0 : null; // (+ 0: no -0)
  if (!isBox(v)) return v === undefined ? null : (v as Json);
  if (Array.isArray(v)) return v.map((x) => clean(x, scale));
  const out: Obj = {};
  for (const k of Object.keys(v)) if ((v as Obj)[k] !== undefined) out[k] = clean((v as Obj)[k], scale);
  return out;
}

export const copy = <T extends Json>(v: T): T => (!isBox(v) ? v : Array.isArray(v) ? v.map(copy) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, copy(x)]))) as T;

/** The shared guess: `now` moved on by dt ticks, given the tree dt0 ticks before it. */
export function guess(before: Json | undefined, now: Json, dt0: number, dt: number): Json {
  if (typeof now === "number") return dt0 > 0 && typeof before === "number" && Number.isInteger(now) && Math.abs(now - before) === dt0 ? now + Math.sign(now - before) * dt : now;
  if (!isBox(now) || !isBox(before) || now === before) return now;
  if (Array.isArray(now)) return now.map((v, i) => guess((before as Obj)[i], v, dt0, dt));
  const out: Obj = {};
  for (const k of Object.keys(now)) out[k] = guess((before as Obj)[k], now[k], dt0, dt);
  return out;
}

/** What tells array items apart when the array grows or shrinks: their id if they have one, otherwise their content. */
const hasId = (v: Json) => isBox(v) && !Array.isArray(v) && "id" in v;
const nameOf = (v: Json) => (hasId(v) ? `#${(v as Obj).id}` : JSON.stringify(v));

/** Positions in `a` to drop so that what's left lines up with the start of `b`. */
function dropped(a: Json[], b: Json[]): number[] {
  if (a.length === b.length && a.every((v, i) => !(hasId(v) || hasId(b[i])) || nameOf(v) === nameOf(b[i]))) return [];
  const out: number[] = [];
  let j = 0;
  a.forEach((v, i) => { if (j < b.length && nameOf(v) === nameOf(b[j])) j++; else out.push(i); });
  return out;
}

const whole = (v: Json): Patch => (isBox(v) ? [v] : v);

/** The patch that turns a into b, or undefined if they're the same. */
export function diff(a: Json, b: Json): Patch | undefined {
  if (a === b) return undefined;
  if (!isBox(a) || !isBox(b) || Array.isArray(a) !== Array.isArray(b)) return whole(b);
  const out: Obj = {};
  let same = true;
  const put = (k: string | number, p: Patch | undefined) => { if (p !== undefined) { out[k] = p; same = false; } };
  if (Array.isArray(a) && Array.isArray(b)) {
    const gone = dropped(a, b), set = new Set(gone), left = gone.length ? a.filter((_, i) => !set.has(i)) : a;
    if (gone.length) put("-", gone);
    b.forEach((v, i) => put(i, i < left.length ? diff(left[i], v) : whole(v)));
  } else {
    const A = a as Obj, B = b as Obj;
    for (const k of Object.keys(B)) put(k, Object.hasOwn(A, k) ? diff(A[k], B[k]) : whole(B[k]));
    for (const k of Object.keys(A)) if (!Object.hasOwn(B, k)) put(k, []);
  }
  return same ? undefined : out;
}

/** a with the patch applied. Never changes a (parts that didn't change are shared with it). */
export function patch(a: Json | undefined, p: Patch | undefined): Json {
  if (p === undefined) return a as Json;
  if (!isBox(p)) return p;
  if (Array.isArray(p)) return p[0];
  if (Array.isArray(a)) {
    const gone = new Set((p["-"] as number[] | undefined) ?? []), out = gone.size ? a.filter((_, i) => !gone.has(i)) : a.slice();
    for (const k of Object.keys(p)) if (k !== "-") out[Number(k)] = patch(out[Number(k)], p[k]);
    return out;
  }
  if (!isBox(a)) throw new Error("patch doesn't fit");
  const out: Obj = { ...a };
  for (const k of Object.keys(p)) { const q = p[k]; if (Array.isArray(q) && q.length === 0) delete out[k]; else out[k] = patch(out[k], q); }
  return out;
}
