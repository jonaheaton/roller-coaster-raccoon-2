// Deterministic math for src/sim/. Browsers may differ in the last bits of
// Math.sin/cos/atan2/exp, which desynchronizes replays and lockstep multiplayer.
// These use only + - * / and Math.sqrt/floor/abs, which are exact under IEEE 754.

const PI = 3.141592653589793;
const TAU = 6.283185307179586;
const HALF_PI = 1.5707963267948966;

function wrapPi(x: number): number {
  // Reduce to [-PI, PI].
  x = x - TAU * Math.floor((x + PI) / TAU);
  return x;
}

// Sine via range reduction to [-PI/2, PI/2] and an odd polynomial (Taylor to x^15).
export function fsin(x: number): number {
  x = wrapPi(x);
  if (x > HALF_PI) x = PI - x;
  else if (x < -HALF_PI) x = -PI - x;
  const x2 = x * x;
  // Horner form of x - x^3/3! + x^5/5! - ... + x^13/13! - x^15/15!
  return x * (1 + x2 * (-1 / 6 + x2 * (1 / 120 + x2 * (-1 / 5040 + x2 * (1 / 362880 +
    x2 * (-1 / 39916800 + x2 * (1 / 6227020800 + x2 * (-1 / 1307674368000))))))));
}

export function fcos(x: number): number {
  return fsin(x + HALF_PI);
}

// atan for |x| <= 1 via a rational-free series with argument halving for accuracy.
function fatanUnit(x: number): number {
  // Two halvings: atan(x) = 2*atan(x / (1 + sqrt(1 + x^2)))
  let k = 1;
  for (let i = 0; i < 2; i++) {
    x = x / (1 + Math.sqrt(1 + x * x));
    k *= 2;
  }
  const x2 = x * x;
  let term = x, sum = x;
  for (let n = 1; n < 12; n++) {
    term *= -x2;
    sum += term / (2 * n + 1);
  }
  return k * sum;
}

export function fatan2(y: number, x: number): number {
  if (x === 0 && y === 0) return 0;
  const ax = Math.abs(x), ay = Math.abs(y);
  let a = ax >= ay ? fatanUnit(ay / ax) : HALF_PI - fatanUnit(ax / ay);
  if (x < 0) a = PI - a;
  return y < 0 ? -a : a;
}

export const fsqrt = Math.sqrt; // exact under IEEE 754
export const FPI = PI;
