// Where blown sand, snow or salt comes to rest. Wind carries grain over the ground. It lets go of it in front of a wall
// that stops it and in the lee behind one, where the air is calm. What lies too steep slides. Nothing is lost: what was
// there and what blew in is there, or it blew out.
import { clamp } from "./noise.ts";

export type Drift = {
  /** Cells along x and z, the edge of one in metres, and where the first lies. */
  nx: number; nz: number; cell: number; x0: number; z0: number;
  /** Depth of loose grain and height of the hard ground, by cell. */
  sand: Float32Array; ground: Float32Array;
  /** Top of what stands there, or -Infinity. */
  wall: Float32Array;
  budget: { before: number; in: number; out: number };
  /** Height of the surface at a place. */
  height(x: number, z: number): number;
  depth(x: number, z: number): number;
};
export type DriftOptions = {
  size: [number, number]; centre?: [number, number]; cell?: number;
  /** Hard ground. */
  ground?: (x: number, z: number) => number;
  /** Top of an obstacle that stops wind close to the ground, or nothing. */
  wall?: (x: number, z: number) => number | undefined;
  /** Loose grain that already lies there, in metres. */
  bed?: number | ((x: number, z: number) => number);
  /** Direction the wind blows towards in degrees, 0 = +X, 90 = +Z. */
  wind: number;
  /** How long it blows. 1 is a season. */
  time: number;
  /** Grain that the wind brings along, as a share of what it can carry. */
  supply?: number;
  /** Steepest slope at which it stays, in degrees. */
  repose: number;
  /** A little unevenness, by place. */
  rough?: (x: number, z: number) => number;
};
/** Angle at which sheltered air reaches the ground again behind an obstacle. */
const LEE = Math.tan(14 * Math.PI / 180);

export function drift(options: DriftOptions): Drift {
  const { size, centre = [0, 0], cell = 0.2, ground: hard = () => 0, wall: stands = () => undefined, bed = 0.05, time, supply = 0.8, rough = () => 0 } = options;
  const nx = Math.ceil(size[0] / cell), nz = Math.ceil(size[1] / cell), N = nx * nz, x0 = centre[0] - (nx * cell) / 2, z0 = centre[1] - (nz * cell) / 2;
  const sand = new Float32Array(N), ground = new Float32Array(N), wall = new Float32Array(N), uneven = new Float32Array(N);
  let before = 0;
  for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) {
    const c = i + k * nx, x = x0 + (i + 0.5) * cell, z = z0 + (k + 0.5) * cell;
    ground[c] = hard(x, z);
    wall[c] = stands(x, z) ?? -Infinity;
    // Nothing lies inside a wall.
    before += sand[c] = Number.isFinite(wall[c]) ? 0 : typeof bed === "number" ? bed : bed(x, z);
    uneven[c] = rough(x, z);
  }
  const a = options.wind * Math.PI / 180, wx = Math.cos(a), wz = Math.sin(a), px = Math.abs(wx) / (Math.abs(wx) + Math.abs(wz)), sx = wx < 0 ? -1 : 1, sz = wz < 0 ? -1 : 1;
  // Upwind cells come first, so that one pass carries grain across the whole field.
  const ks = Array.from({ length: nz }, (_, k) => sz > 0 ? k : nz - 1 - k), is = Array.from({ length: nx }, (_, i) => sx > 0 ? i : nx - 1 - i);
  const top = (c: number) => ground[c] + sand[c], blocked = (c: number) => wall[c] > top(c) + 0.02;
  const passes = Math.max(0, Math.round(time * 70)), lift = 0.0045, steep = Math.tan(options.repose * Math.PI / 180) * cell;
  const load = new Float32Array(N), calm = new Float32Array(N), slope = cell / Math.max(Math.abs(wx), Math.abs(wz)) * LEE;
  let came = 0, gone = 0;
  for (let pass = 0; pass < passes; pass++) {
    load.fill(0);
    for (const k of ks) for (const i of is) {
      const c = i + k * nx, ux = i - sx, uz = k - sz, hasX = ux >= 0 && ux < nx, hasZ = uz >= 0 && uz < nz, before_ = hasX ? c - sx : -1, beside = hasZ ? c - sz * nx : -1;
      // Height of the calm air here: what an upwind cell hides, less what the wind has come down since.
      const over = (u: number) => u < 0 ? -1e3 : Math.max(calm[u], blocked(u) ? wall[u] : top(u)) - slope;
      calm[c] = px * Math.max(-1e3, over(before_)) + (1 - px) * Math.max(-1e3, over(beside));
      let q = load[c];
      if (before_ < 0 && px > 0) { q += supply * lift * 3.2 * px; came += supply * lift * 3.2 * px; }
      if (beside < 0 && px < 1) { q += supply * lift * 3.2 * (1 - px); came += supply * lift * 3.2 * (1 - px); }
      const h = top(c), nextX = i + sx >= 0 && i + sx < nx ? c + sx : -1, nextZ = k + sz >= 0 && k + sz < nz ? c + sz * nx : -1;
      if (!blocked(c)) {
        const hidden = clamp((calm[c] - h) / 0.35), stop = (nextX >= 0 && blocked(nextX) ? px : 0) + (nextZ >= 0 && blocked(nextZ) ? 1 - px : 0);
        const down = q * clamp(0.09 + 0.5 * hidden + 0.55 * stop + uneven[c] * 0.05);
        const picked = Math.min(sand[c], lift * (1 - hidden) * (1 - 0.8 * stop) * clamp(1 + uneven[c]));
        sand[c] += down - picked;
        q += picked - down;
      }
      // Pass it on. What a wall stops goes round it on the free side.
      const pass_ = (to: number, share: number, away: number[]) => {
        if (share <= 0 || q <= 0) return;
        if (to < 0) { gone += q * share; return; }
        if (!blocked(to) || blocked(c)) { load[to] += q * share; return; }
        const free = away.filter((e) => e >= 0 && !blocked(e));
        if (!free.length) { sand[c] += q * share; return; }
        for (const e of free) { const part = q * share / free.length; if (e === nextX || e === nextZ) load[e] += part; else sand[e] += part; }
      };
      pass_(nextX, px, [nextZ, k - sz >= 0 && k - sz < nz ? c - sz * nx : -1]);
      pass_(nextZ, 1 - px, [nextX, i - sx >= 0 && i - sx < nx ? c - sx : -1]);
    }
    slide(3);
  }
  slide(200);
  soften(10);
  const skin = cover();
  /** Wind rounds what slides leave sharp. Only grain moves, from high to low, so slopes get gentler and none is lost. */
  function soften(turns: number) {
    for (let t = 0; t < turns; t++) for (let c = 0; c < N; c++) for (const e of [c % nx + 1 < nx ? c + 1 : -1, c + nx < N ? c + nx : -1]) {
      if (e < 0 || blocked(c) || blocked(e)) continue;
      const d = (top(c) - top(e)) * 0.18, from = d > 0 ? c : e, move = Math.min(Math.abs(d), sand[from] * 0.5);
      sand[from] -= move; sand[from === c ? e : c] += move;
    }
  }
  /** Depth to draw. Inside a wall the surface runs on for a few cells, so that it meets the wall and does not dive before it. */
  function cover() {
    const out = Float32Array.from(sand), known = Uint8Array.from({ length: N }, (_, c) => blocked(c) ? 0 : 1);
    for (const keep of [1, 0.6, 0.25]) {
      const next: [number, number][] = [];
      for (let c = 0; c < N; c++) { if (known[c]) continue; let sum = 0, n = 0; const i = c % nx, k = (c / nx) | 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const x = i + a, z = k + b, e = x + z * nx; if (x < 0 || z < 0 || x >= nx || z >= nz || !known[e]) continue; sum += out[e]; n++; } if (n) next.push([c, sum / n * keep]); }
      for (const [c, v] of next) { out[c] = v; known[c] = 1; }
    }
    return out;
  }
  function slide(turns: number) {
    for (let t = 0; t < turns; t++) {
      let most = 0;
      for (let q = 0; q < N; q++) {
        const c = t % 2 ? N - 1 - q : q, i = c % nx, k = (c / nx) | 0;
        if (sand[c] <= 0) continue;
        for (const [e, inside] of [[c + 1, i + 1 < nx], [c - 1, i > 0], [c + nx, k + 1 < nz], [c - nx, k > 0]] as const) {
          if (!inside || (Number.isFinite(wall[e]) && wall[e] > top(c))) continue;
          const over = top(c) - Math.max(top(e), Number.isFinite(wall[e]) ? wall[e] : -Infinity) - steep;
          if (over <= 1e-4) continue;
          const move = Math.min(sand[c], over * 0.4);
          sand[c] -= move; sand[e] += move;
          most = Math.max(most, move);
        }
      }
      if (most < 2e-4) break;
    }
  }
  const at = (list: (c: number) => number) => (x: number, z: number) => {
    const u = clamp((x - x0) / cell - 0.5, 0, nx - 1.001), v = clamp((z - z0) / cell - 0.5, 0, nz - 1.001), i = Math.floor(u), k = Math.floor(v), f = u - i, g = v - k, c = i + k * nx;
    return (list(c) * (1 - f) + list(c + 1) * f) * (1 - g) + (list(c + nx) * (1 - f) + list(c + nx + 1) * f) * g;
  };
  return { nx, nz, cell, x0, z0, sand, ground, wall, budget: { before, in: came, out: gone }, height: at((c) => ground[c] + skin[c]), depth: at((c) => skin[c]) };
}
