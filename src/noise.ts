// Repeatable noise. From rock-kit's noise.ts.

/** A number in 0..1 for up to four whole numbers. */
export function hash(a: number, b = 0, c = 0, d = 0): number {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15) ^ b, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 13) ^ c, 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 14) ^ d, 0x165667b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x9e3779b1);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const wrapped = (n: number, period: number) => (period ? ((n % period) + period) % period : n);
const smooth = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

function corner(h: number, x: number, y: number, z: number) {
  switch ((h * 12) | 0) {
    case 0: return x + y;
    case 1: return y - x;
    case 2: return x - y;
    case 3: return -x - y;
    case 4: return x + z;
    case 5: return z - x;
    case 6: return x - z;
    case 7: return -x - z;
    case 8: return y + z;
    case 9: return z - y;
    case 10: return y - z;
    default: return -y - z;
  }
}

/** Gradient noise, about -1..1. With `px` or `py`, it repeats after that many whole units along x or y. */
export function noise(x: number, y: number, z: number, seed: number, px = 0, py = 0): number {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz, u = smooth(fx), v = smooth(fy), w = smooth(fz);
  const x0 = wrapped(ix, px), x1 = wrapped(ix + 1, px), y0 = wrapped(iy, py), y1 = wrapped(iy + 1, py);
  const a = corner(hash(x0, y0, iz, seed), fx, fy, fz), b = corner(hash(x1, y0, iz, seed), fx - 1, fy, fz);
  const c = corner(hash(x0, y1, iz, seed), fx, fy - 1, fz), d = corner(hash(x1, y1, iz, seed), fx - 1, fy - 1, fz);
  const e = corner(hash(x0, y0, iz + 1, seed), fx, fy, fz - 1), f = corner(hash(x1, y0, iz + 1, seed), fx - 1, fy, fz - 1);
  const g = corner(hash(x0, y1, iz + 1, seed), fx, fy - 1, fz - 1), h = corner(hash(x1, y1, iz + 1, seed), fx - 1, fy - 1, fz - 1);
  const p = a + u * (b - a), q = c + u * (d - c), r = e + u * (f - e), s = g + u * (h - g);
  const near = p + v * (q - p), far = r + v * (s - r);
  return near + w * (far - near);
}

/** Octaves of noise, each half as large and twice as fine. */
export function fbm(x: number, y: number, z: number, seed: number, octaves = 4): number {
  let sum = 0, size = 0.5;
  for (let i = 0; i < octaves; i++) {
    sum += noise(x, y, z, seed + i * 101) * size;
    x = x * 2.03 + 11.3;
    y = y * 2.03 + 5.7;
    z = z * 2.03 + 3.1;
    size *= 0.5;
  }
  return sum;
}

export const clamp = (x: number, low = 0, high = 1) => (x < low ? low : x > high ? high : x);
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const step = (low: number, high: number, x: number) => {
  const t = clamp((x - low) / (high - low));
  return t * t * (3 - 2 * t);
};
