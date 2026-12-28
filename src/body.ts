// A car body from its side view. One line runs from the front bumper over bonnet, screen, roof and tail. Everything
// below it is the side, everything on it is a strip across. Doors, bonnet, glass and pillars are cut from these two
// surfaces with real gaps between them, so that each can be taken off.
import * as THREE from "three";
import { clamp, step } from "./noise.ts";
import { area, band, circle, clip, type P2, rect } from "./sheet.ts";

export type SegmentName = "nose" | "bonnet" | "screen" | "roof" | "back" | "deck" | "tail";
export type SidePart = { id: string; title: string; from: number; to: number; kind: "wing" | "door" | "panel"; window?: boolean | { low?: number; low2?: number }; hinge?: "front" | "back" };
export type BodyPlan = {
  id: string;
  title: string;
  /** Half width, height of the lower edge, and the line below the windows. */
  half: number; sill: number; belt: number;
  /** How far the sides lean in above the belt, per metre. */
  lean: number;
  /** Radius that joins side and top. */
  round: number;
  /** The side view, one list of points for each stretch of the line. */
  line: Partial<Record<SegmentName, P2[]>>;
  sides: SidePart[];
  wheels: { x: number; radius: number; width: number; twin?: boolean }[];
  /** Rows of seats: place and width. */
  seats: { x: number; y: number; bench?: boolean }[];
  /** Loading bed behind the cab: from, to, floor. */
  bed?: { from: number; to: number; floor: number; rim: number };
  /** Lamps in the nose, by distance from the middle and height. */
  lamps: { z: number; y: number; size: number; round: boolean };
  grille: { half: number; low: number; high: number };
  engine: { x: number; y: number };
  /** Weight of the whole, in kilograms. The parts share it. */
  mass: number;
  paints?: number;
};

const saloon: BodyPlan = {
  id: "saloon", title: "Saloon", half: 0.86, sill: 0.27, belt: 0.92, lean: 0.36, round: 0.075, mass: 1180,
  line: {
    nose: [[2.13, 0.33], [2.21, 0.42], [2.235, 0.56], [2.21, 0.70], [2.13, 0.785]], bonnet: [[2.13, 0.785], [1.85, 0.835], [1.4, 0.885], [0.92, 0.925]], screen: [[0.92, 0.925], [0.62, 1.14], [0.34, 1.335]],
    roof: [[0.34, 1.335], [0.1, 1.395], [-0.3, 1.42], [-0.7, 1.405], [-1.02, 1.345]], back: [[-1.02, 1.345], [-1.3, 1.155], [-1.56, 0.975]], deck: [[-1.56, 0.975], [-1.85, 0.965], [-2.18, 0.925]], tail: [[-2.18, 0.925], [-2.27, 0.85], [-2.265, 0.62], [-2.2, 0.42], [-2.12, 0.34]],
  },
  sides: [{ id: "wing-front", title: "Front wing", from: 0.93, to: 9, kind: "wing" }, { id: "door-front", title: "Front door", from: -0.17, to: 0.93, kind: "door", window: true, hinge: "front" }, { id: "door-rear", title: "Rear door", from: -1.02, to: -0.17, kind: "door", window: true, hinge: "front" }, { id: "wing-rear", title: "Rear wing", from: -9, to: -1.02, kind: "wing" }],
  wheels: [{ x: 1.43, radius: 0.315, width: 0.185 }, { x: -1.33, radius: 0.315, width: 0.185 }], seats: [{ x: 0.02, y: 0.36 }, { x: -0.86, y: 0.38, bench: true }], lamps: { z: 0.6, y: 0.625, size: 0.085, round: true }, grille: { half: 0.44, low: 0.53, high: 0.71 }, engine: { x: 1.45, y: 0.42 },
};
const pickup: BodyPlan = {
  id: "pickup", title: "Pick-up", half: 0.95, sill: 0.42, belt: 1.12, lean: 0.24, round: 0.07, mass: 1650,
  line: {
    nose: [[2.42, 0.5], [2.49, 0.62], [2.5, 0.86], [2.46, 1.0]], bonnet: [[2.46, 1.0], [2.2, 1.065], [1.7, 1.10], [1.12, 1.125]], screen: [[1.12, 1.125], [0.9, 1.39], [0.68, 1.635]],
    roof: [[0.68, 1.635], [0.4, 1.70], [0.05, 1.715], [-0.36, 1.68]], back: [[-0.36, 1.68], [-0.46, 1.4], [-0.5, 1.10]], deck: [[-0.5, 1.10], [-1.5, 1.095], [-2.62, 1.09]], tail: [[-2.62, 1.09], [-2.645, 0.8], [-2.6, 0.5]],
  },
  sides: [{ id: "wing-front", title: "Front wing", from: 1.13, to: 9, kind: "wing" }, { id: "door-front", title: "Door", from: -0.12, to: 1.13, kind: "door", window: true, hinge: "front" }, { id: "cab-rear", title: "Cab corner", from: -0.52, to: -0.12, kind: "panel" }, { id: "bed-side", title: "Bed side", from: -9, to: -0.56, kind: "panel" }],
  wheels: [{ x: 1.72, radius: 0.4, width: 0.25 }, { x: -1.55, radius: 0.4, width: 0.25 }], seats: [{ x: 0.18, y: 0.56, bench: true }], bed: { from: -2.58, to: -0.6, floor: 0.68, rim: 1.095 }, lamps: { z: 0.7, y: 0.85, size: 0.1, round: false }, grille: { half: 0.52, low: 0.72, high: 0.95 }, engine: { x: 1.75, y: 0.6 },
};
const van: BodyPlan = {
  id: "van", title: "Van", half: 0.98, sill: 0.33, belt: 1.2, lean: 0.10, round: 0.12, mass: 1720,
  line: {
    nose: [[2.36, 0.4], [2.44, 0.52], [2.45, 0.78], [2.38, 0.98]], bonnet: [[2.38, 0.98], [2.18, 1.07], [1.82, 1.20]], screen: [[1.82, 1.20], [1.5, 1.6], [1.24, 1.93]],
    roof: [[1.24, 1.93], [0.9, 2.02], [0, 2.06], [-1.4, 2.06], [-2.34, 2.0]], tail: [[-2.34, 2.0], [-2.46, 1.6], [-2.48, 1.0], [-2.44, 0.42]],
  },
  sides: [{ id: "wing-front", title: "Front wing", from: 1.72, to: 9, kind: "wing" }, { id: "door-front", title: "Cab door", from: 0.62, to: 1.72, kind: "door", window: true, hinge: "front" }, { id: "side-front", title: "Side panel", from: -0.62, to: 0.62, kind: "door", hinge: "front" }, { id: "side-rear", title: "Rear side", from: -9, to: -0.62, kind: "panel" }],
  wheels: [{ x: 1.62, radius: 0.34, width: 0.21 }, { x: -1.5, radius: 0.34, width: 0.21 }], seats: [{ x: 0.86, y: 0.62 }], lamps: { z: 0.72, y: 0.76, size: 0.1, round: false }, grille: { half: 0.5, low: 0.64, high: 0.86 }, engine: { x: 1.9, y: 0.5 },
};
const coach: BodyPlan = {
  id: "coach", title: "Coach", half: 1.24, sill: 0.42, belt: 1.36, lean: 0.07, round: 0.16, mass: 8200,
  line: {
    nose: [[4.62, 0.48], [4.74, 0.62], [4.77, 1.0], [4.74, 1.34]], screen: [[4.74, 1.34], [4.64, 2.0], [4.46, 2.62]],
    roof: [[4.46, 2.62], [4.2, 2.83], [3.4, 2.92], [0, 2.95], [-3.6, 2.92], [-4.36, 2.8]], tail: [[-4.36, 2.8], [-4.66, 2.3], [-4.72, 1.4], [-4.62, 0.5]],
  },
  sides: [{ id: "door-front", title: "Door", from: 3.62, to: 4.52, kind: "door", window: { low: 0.75 }, hinge: "front" }, { id: "front-corner", title: "Front corner", from: 4.52, to: 9, kind: "wing" }, ...[0, 1, 2, 3, 4].map((i): SidePart => ({ id: `bay-${i + 1}`, title: `Window bay ${i + 1}`, from: 3.62 - (i + 1) * 1.5, to: 3.62 - i * 1.5, kind: "panel", window: true })), { id: "rear-corner", title: "Rear corner", from: -9, to: -3.88, kind: "wing" }],
  wheels: [{ x: 2.72, radius: 0.48, width: 0.28 }, { x: -2.35, radius: 0.48, width: 0.28, twin: true }], seats: [3.0, 2.2, 1.4, 0.6, -0.2, -1.0, -1.8, -2.6, -3.4].map((x) => ({ x, y: 0.95 })), lamps: { z: 0.88, y: 0.86, size: 0.12, round: true }, grille: { half: 0.55, low: 0.72, high: 1.02 }, engine: { x: -4.0, y: 0.7 },
};
export const bodies: BodyPlan[] = [saloon, pickup, van, coach];
export const bodyPlan = (id: string) => bodies.find((b) => b.id === id) ?? saloon;

const smoothLine = (points: P2[]) => new THREE.CatmullRomCurve3(points.map(([x, y]) => new THREE.Vector3(x, y, 0)), false, "centripetal");

/** The two surfaces of a body, and the outlines that parts are cut from. */
export class Shell {
  /** The whole line, front to back, with the distance along it. */
  readonly line: { p: P2; s: number }[] = [];
  readonly segments = new Map<SegmentName, { from: number; to: number }>();
  readonly front: number;
  readonly rear: number;
  constructor(readonly plan: BodyPlan) {
    let s = 0;
    for (const name of ["nose", "bonnet", "screen", "roof", "back", "deck", "tail"] as SegmentName[]) {
      const points = plan.line[name];
      if (!points) continue;
      const curve = smoothLine(points), n = Math.ceil(curve.getLength() / 0.02), from = s;
      for (let i = this.line.length ? 1 : 0; i <= n; i++) {
        const { x, y } = curve.getPoint(i / n), last = this.line.at(-1);
        if (last) s += Math.hypot(x - last.p[0], y - last.p[1]);
        this.line.push({ p: [x, y], s });
      }
      this.segments.set(name, { from, to: s });
    }
    this.front = Math.max(...this.line.map((l) => l.p[0]));
    this.rear = Math.min(...this.line.map((l) => l.p[0]));
  }
  get length() { return this.line.at(-1)!.s; }
  /** Place on the line, and the way out of the body there. */
  on(s: number): { x: number; y: number; nx: number; ny: number } {
    const { line } = this, at = clamp(s, 0, this.length);
    let low = 0, high = line.length - 1;
    while (high - low > 1) { const m = (low + high) >> 1; if (line[m].s <= at) low = m; else high = m; }
    const a = line[low], b = line[high], t = (at - a.s) / (b.s - a.s || 1), dx = b.p[0] - a.p[0], dy = b.p[1] - a.p[1], l = Math.hypot(dx, dy) || 1, more = s - at;
    return { x: a.p[0] + dx * t + dx / l * more, y: a.p[1] + dy * t + dy / l * more, nx: -(-dy) / l, ny: -dx / l };
  }
  /** Distance to the line in the side view. */
  private near(x: number, y: number) {
    let best = 1e9;
    for (let i = 1; i < this.line.length; i++) {
      const [ax, ay] = this.line[i - 1].p, [bx, by] = this.line[i].p, dx = bx - ax, dy = by - ay, t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)), d = (ax + dx * t - x) ** 2 + (ay + dy * t - y) ** 2;
      if (d < best) best = d;
    }
    return Math.sqrt(best);
  }
  /** Radius of the corner between side and top at a place along the vehicle. */
  private corner(x: number) { return this.plan.round * (1 - 0.35 * Math.abs(x > 0 ? x / this.front : x / this.rear) ** 8); }
  /** The way out of the body at a place on the line, without the kinks where two stretches meet. */
  private out(s: number): P2 {
    let x = 0, y = 0;
    for (let i = -9; i <= 9; i++) { const p = this.on(clamp(s + i * 0.025, 0, this.length)), w = 10 - Math.abs(i); x += p.nx * w; y += p.ny * w; }
    const l = Math.hypot(x, y) || 1;
    return [x / l, y / l];
  }
  private readonly widths = new Map<number, number>();
  private readonly rounded = new Map<number, number>();
  /** Half width of the body at a place in the side view. */
  side(x: number, y: number): number {
    const key = Math.round(x * 5e3) * 40000 + Math.round(y * 5e3), known = this.rounded.get(key);
    if (known !== undefined) return known;
    const r = this.corner(x), d = Math.min(this.near(x, y), r), z = this.slab(x, y) - r * (1 - Math.sqrt(Math.max(0, 1 - ((r - d) / r) ** 2)));
    this.rounded.set(key, z);
    return z;
  }
  /** The same without the round corner at the top. */
  private slab(x: number, y: number): number {
    const key = Math.round(x * 5e3) * 40000 + Math.round(y * 5e3), known = this.widths.get(key);
    if (known !== undefined) return known;
    const { half, sill, belt, lean, wheels } = this.plan, u = x > 0 ? x / this.front : x / this.rear, t = clamp((y - sill) / (belt - sill));
    let z = half * (1 - 0.085 * u ** 6 - 0.02 * u * u) * (0.94 + 0.06 * Math.sin(Math.PI * clamp(0.12 + t * 0.82)));
    // A pressed line along the flank keeps the light busy.
    z += 0.010 * step(0.56, 0.64, t) * (1 - step(0.64, 0.98, t));
    if (y > belt) z -= (y - belt) * lean + 0.022 * step(0, 0.05, y - belt);
    for (const w of wheels) { const d = Math.hypot(x - w.x, y - w.radius), rim = w.radius * 1.2; if (y > w.radius * 0.6) z += 0.016 * Math.exp(-(((d - rim) / 0.055) ** 2)); }
    this.widths.set(key, z);
    return z;
  }
  /** A point on the flank, below the round corner that `bow` makes. `hand` is 1 for the right side and -1 for the left. */
  flank(hand: number) { return (x: number, y: number) => new THREE.Vector3(x, y, hand * this.slab(x, y)); }
  /** A point on the round corner that joins flank and top: distance along the line, and 0 at the top to 1 at the flank. */
  bow(hand: number, from = -9, to = 9) {
    return (s: number, t: number) => {
      // At a gap between two parts the corner keeps to the gap.
      const p = this.on(s), [nx, ny] = this.out(s), r = this.corner(p.x), a = t * Math.PI / 2, d = r * (1 - Math.cos(a)), x = p.x - nx * d * step(0, 0.12, Math.min(p.x - from, to - p.x)), y = p.y - ny * d;
      return new THREE.Vector3(x, y, hand * (this.slab(x, y) - r * (1 - Math.sin(a))));
    };
  }
  /** Where along the line a stretch between two places lies, for the parts whose top edge is the line. */
  stretch(from: number, to: number): [number, number] {
    const inside = this.line.filter(({ p }) => p[0] >= from && p[0] <= to);
    return [inside[0].s, inside.at(-1)!.s];
  }
  /** A point on the strip: distance along the line, and metres from the middle at full width. */
  across = (s: number, v: number) => {
    const { x, y, nx, ny } = this.on(s), { half } = this.plan, q = v / half, w = this.side(x, y), crown = 0.034 * (1 - q * q) + 0.012 * (1 - q ** 6);
    return new THREE.Vector3(x + nx * crown, y + ny * crown, q * w);
  };
  /** The flank as one outline, with the wheel arches cut out. */
  outline(): P2[] {
    const { sill, wheels } = this.plan, top = this.line.filter((_, i) => i % 2 === 0 || i === this.line.length - 1).map(({ p: [x, y], s }): P2 => { const [nx, ny] = this.out(s), r = this.corner(x); return [x - nx * r, y - ny * r]; }), low: P2[] = [], lift = (x: number) => sill + 0.06 * Math.max(0, Math.abs(x > 0 ? x / this.front : x / this.rear) - 0.8) * 5 * 0.2;
    for (const w of [...wheels].sort((a, b) => a.x - b.x)) {
      const r = w.radius * 1.2, y0 = sill, dy = y0 - w.radius, dx = Math.sqrt(Math.max(0, r * r - dy * dy)), from = Math.atan2(dy, -dx), n = 18;
      low.push([w.x - dx, lift(w.x - dx)]);
      const a0 = Math.PI - Math.asin(clamp(dy / r, -1, 1)), a1 = Math.asin(clamp(dy / r, -1, 1));
      void from;
      for (let i = 1; i < n; i++) { const a = a0 + (a1 - a0) * i / n; low.push([w.x + Math.cos(a) * r, w.radius + Math.sin(a) * r]); }
      low.push([w.x + dx, lift(w.x + dx)]);
    }
    const all = [...top, ...low];
    return area(all) > 0 ? all : all.reverse();
  }
  /** The outline drawn in by a distance, for window openings. */
  inset(by: number): P2[] {
    const out: P2[] = [];
    for (let i = 0; i < this.line.length; i += 2) { const { x, y, nx, ny } = this.on(this.line[i].s); out.push([x - nx * by, y - ny * by]); }
    return area(out) > 0 ? out : out.reverse();
  }
  part(from: number, to: number, gap = 0.004): P2[] {
    let piece = band(this.outline(), from + gap, to - gap);
    const { bed } = this.plan;
    if (bed) piece = piece.length ? piece : piece;
    return piece;
  }
  window(from: number, to: number, low = this.plan.belt + 0.035, frame = 0.055): P2[] | undefined {
    const o = clip(band(this.inset(Math.max(frame, this.plan.round + 0.012)), from + frame, to - frame), (p) => p[1] - low);
    return o.length > 2 && Math.abs(area(o)) > 0.03 ? round(o, 0.03) : undefined;
  }
}

/** Take the corners off an outline. */
export function round(o: P2[], r: number): P2[] {
  return o.flatMap((p, i): P2[] => {
    const a = o[(i + o.length - 1) % o.length], b = o[(i + 1) % o.length], la = Math.hypot(a[0] - p[0], a[1] - p[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]);
    const turn = ((a[0] - p[0]) * (b[0] - p[0]) + (a[1] - p[1]) * (b[1] - p[1])) / (la * lb);
    if (turn < -0.9) return [p];
    const ra = Math.min(r, la / 2.1), rb = Math.min(r, lb / 2.1), s: P2 = [p[0] + (a[0] - p[0]) / la * ra, p[1] + (a[1] - p[1]) / la * ra], e: P2 = [p[0] + (b[0] - p[0]) / lb * rb, p[1] + (b[1] - p[1]) / lb * rb];
    return [0, 0.33, 0.67, 1].map((t): P2 => [(1 - t) ** 2 * s[0] + 2 * t * (1 - t) * p[0] + t * t * e[0], (1 - t) ** 2 * s[1] + 2 * t * (1 - t) * p[1] + t * t * e[1]]);
  });
}
export { circle, rect };
