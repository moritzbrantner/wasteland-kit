// The people who build with what is there. They take pieces from a pile, lay them against each other and tie, weld or
// bolt them where they touch. Every fastening that is seen is a joint that `hold.ts` counts, and there are no others.
import * as THREE from "three";
import { type Random, random } from "@moritzbrantner/asset-kit-core";
import { type Fall, fall, type Hold, hold, type Joint, type JointKind, type Part } from "./hold.ts";
import { type Bar, bar, carPanel, corrugated, girth, grid, plank, plate, type Scrap, type ScrapKind, sign, stone, oldTyre } from "./scrap.ts";
import { area, band, clip, type P2, rect } from "./sheet.ts";
import type { Tint, Yard } from "./yard.ts";

export const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
export type Pile = Partial<Record<ScrapKind, number>>;
export type Member = Part & { name: string; kind: ScrapKind | "leaf" | "stairs" | "gear"; node: THREE.Group; /** For a long piece: its two ends and half its thickness. */ line?: { from: THREE.Vector3; to: THREE.Vector3; r: number; metal: boolean } };
export type Door = { /** Middle of the threshold. */ at: THREE.Vector3; /** Way out. */ way: THREE.Vector3; width: number; height: number };
/** A wall or a roof to be covered. `u` runs along it, `v` up, and `out` is where the weather comes from. */
export type Face = { origin: THREE.Vector3; u: THREE.Vector3; v: THREE.Vector3; out: THREE.Vector3 };
/** A long piece behind a face: its height `v` where `u` is zero, how much it climbs along `u`, and its ends. */
export type Rail = { part: number; v: number; climb?: number; from: number; to: number };

export type Building = {
  object: THREE.Group;
  parts: Member[];
  joints: Joint[];
  doors: Door[];
  /** Places for a lamp, and which way it looks. */
  lamps: { at: THREE.Vector3; way: THREE.Vector3 }[];
  /** What was taken from the pile, and what was asked for but not there. */
  used: Pile; missing: Pile;
  hold(): Hold;
  /** Take parts away and see what comes down. */
  without(parts: number[], seconds?: number): Fall;
  ground: (x: number, z: number) => number;
};
export type Plot = { seed?: number; pile?: Pile; ground?: (x: number, z: number) => number };

const metal = (k: ScrapKind | string) => k === "pipe" || k === "beam" || k === "container";
export class Crew {
  readonly parts: Member[] = [];
  readonly joints: Joint[] = [];
  readonly doors: Door[] = [];
  readonly lamps: Building["lamps"] = [];
  readonly object = new THREE.Group();
  readonly used: Pile = {};
  readonly missing: Pile = {};
  readonly rnd: Random;
  readonly ground: (x: number, z: number) => number;
  private readonly pile: Pile;
  private count = 0;
  constructor(readonly yard: Yard, name: string, plot: Plot) {
    this.rnd = random(`${name}/${plot.seed ?? 1}`);
    this.pile = { ...plot.pile };
    this.ground = plot.ground ?? (() => 0);
    this.object.name = name;
  }
  get style() { return this.yard.style; }
  next() { return ++this.count + Math.floor(this.rnd() * 1e4); }
  /** Take one of a kind from the pile. A kind that the pile does not name never runs out. */
  take(kind: ScrapKind): boolean {
    const left = this.pile[kind];
    if (left !== undefined && left <= 0) { this.missing[kind] = (this.missing[kind] ?? 0) + 1; return false; }
    if (left !== undefined) this.pile[kind] = left - 1;
    this.used[kind] = (this.used[kind] ?? 0) + 1;
    return true;
  }
  /** The first of these kinds that is still there. */
  any<K extends ScrapKind>(kinds: readonly K[]): K | undefined { return kinds.find((k) => (this.pile[k] ?? 1) > 0 && this.take(k)); }

  put(scrap: Scrap, at: THREE.Vector3, turn: THREE.Quaternion, name: string, kind: Member["kind"] = scrap.kind): number {
    const node = scrap.object, i = this.parts.length;
    node.position.copy(at); node.quaternion.copy(turn); node.name = `${name}-${i}`;
    node.updateMatrixWorld(true);
    this.object.add(node);
    this.parts.push({ name: node.name, kind, node, mass: scrap.mass, half: scrap.size.map((v) => v / 2) as Part["half"], at: at.clone(), turn: turn.clone() });
    return i;
  }
  /** A long piece from one place to another. */
  bar(kinds: readonly Bar[], from: THREE.Vector3, to: THREE.Vector3, name: string, r?: number): number {
    const kind = this.any(kinds) ?? this.any(["pole", "pipe", "beam", "timber"] as const);
    if (!kind) throw new Error("The pile has no long pieces left");
    return this.stick(kind, from, to, name, r);
  }
  stick(kind: Bar, from: THREE.Vector3, to: THREE.Vector3, name: string, r = girth[kind]): number {
    const way = to.clone().sub(from), long = way.length(), turn = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), way.divideScalar(long)), i = this.put(bar(this.yard, kind, long, this.next(), r), from.clone().lerp(to, 0.5), turn, name);
    this.parts[i].line = { from: from.clone(), to: to.clone(), r, metal: metal(kind) };
    return i;
  }
  /** Half the thickness of a part that is a long piece. */
  r(i: number) { return this.parts[i].line!.r; }
  /** Fix something that is seen to a part, at a place in the building. */
  dress(part: number, ...objects: THREE.Object3D[]) {
    const back = this.parts[part].node.matrixWorld.clone().invert();
    for (const o of objects) { o.updateMatrix(); o.applyMatrix4(back); this.parts[part].node.add(o); }
  }
  joint(a: number, b: number, kind: JointKind, at: THREE.Vector3, up?: THREE.Vector3) { this.joints.push({ a, b, kind, at: at.clone(), ...(up ? { up: up.clone().normalize() } : {}) }); }

  /** Dig a post in: its foot is held at the surface and at its lower end. */
  dig(i: number) {
    const { from, to } = this.parts[i].line!, low = from.y < to.y ? from : to, high = low === from ? to : from, t = (this.ground(low.x, low.z) - low.y) / (high.y - low.y);
    this.joint(i, -1, "ground", low); this.joint(i, -1, "ground", low.clone().lerp(high, Math.max(0.02, t)));
  }
  /** Tie or weld two long pieces where they come closest. */
  meet(a: number, b: number, kind?: "tie" | "weld"): number {
    const A = this.parts[a].line!, B = this.parts[b].line!, u = A.to.clone().sub(A.from), v = B.to.clone().sub(B.from), w = A.from.clone().sub(B.from);
    const uu = u.dot(u), uv = u.dot(v), vv = v.dot(v), uw = u.dot(w), vw = v.dot(w), d = uu * vv - uv * uv, clampAt = (x: number) => Math.min(1, Math.max(0, x));
    let s = d > 1e-9 ? clampAt((uv * vw - vv * uw) / d) : 0.5, t = clampAt((uv * s + vw) / vv);
    s = clampAt((uv * t - uw) / uu); t = clampAt((uv * s + vw) / vv);
    const p = A.from.clone().addScaledVector(u, s), q = B.from.clone().addScaledVector(v, t), n = p.clone().sub(q), gap = n.length() - A.r - B.r, how = kind ?? (A.metal && B.metal ? "weld" : "tie");
    if (n.length() < 1e-6) n.set(0, 1, 0);
    n.normalize();
    const at = q.clone().addScaledVector(n, B.r + gap / 2);
    // Rope and weld have some width. That keeps the piece from rolling about its own axis.
    const grip = v.clone().normalize().cross(u).lengthSq() > 0.05 * uu ? v.clone().normalize().multiplyScalar(A.r * 0.5) : u.clone().normalize().multiplyScalar(0.06);
    this.joint(a, b, how, at.clone().add(grip)); this.joint(a, b, how, at.clone().sub(grip));
    this.dress(a, how === "tie" ? lashing(this.yard, at, u.normalize(), A.r, v.normalize(), B.r, n, this.next()) : bead(this.yard, at, u.normalize(), n, Math.min(A.r, B.r), this.next()));
    return gap;
  }
  /** Bolt a flat piece to what lies behind it. */
  bolt(a: number, b: number, at: THREE.Vector3, out: THREE.Vector3, head = 0.012) {
    this.joint(a, b, "bolt", at);
    this.dress(a, this.yard.bolts([{ at: at.clone().addScaledVector(out, head), facing: out }], 0.009));
  }
  rest(a: number, b: number, at: THREE.Vector3, up = V(0, 1, 0)) { this.joint(a, b, "rest", at, up); }

  /** Cover a face with whatever is flat, and fix every piece to at least two rails. Then patch the worst places. */
  clad(face: Face, region: P2[], behind: Rail[], options: { window?: P2; patches?: number; planks?: number; ragged?: number; name?: string; painted?: number } = {}): number[] {
    const { rnd, yard, style } = this, { window, patches = 0.4, planks = 0.25, ragged = 0.14, name = "clad", painted = 0.34 } = options, turn = turnOf(face), us = region.map((p) => p[0]), end = Math.max(...us), laid: { part: number; box: [number, number, number, number]; deep: number }[] = [];
    const spot = (u: number, v: number, d: number) => face.origin.clone().addScaledVector(face.u, u).addScaledVector(face.v, v).addScaledVector(face.out, d);
    // No bolt goes where the rail has ended.
    const rails = behind.map((r) => { const { from, to } = this.parts[r.part].line!, [a, b] = [from, to].map((p) => p.clone().sub(face.origin).dot(face.u)); return { ...r, from: Math.max(r.from, Math.min(a, b)), to: Math.min(r.to, Math.max(a, b)) }; });
    const fix = (part: number, o: P2[], deep: number) => {
      const x0 = Math.min(...o.map((p) => p[0])), x1 = Math.max(...o.map((p) => p[0])), y0 = Math.min(...o.map((p) => p[1])), y1 = Math.max(...o.map((p) => p[1]));
      for (const rail of rails) {
        const a = Math.max(x0, rail.from), b = Math.min(x1, rail.to);
        if (b - a < 0.06) continue;
        for (const t of b - a > 0.3 ? [0.14, 0.86] : b - a > 0.1 ? [0.25, 0.75] : [0.5]) {
          const x = a + (b - a) * t, v = rail.v + (rail.climb ?? 0) * x, cut = band(o, x - 1e-3, x + 1e-3).map((p) => p[1]);
          if (v > Math.min(...cut) + 0.02 && v < Math.max(...cut) - 0.01) this.bolt(part, rail.part, spot(x, v, 0), face.out, deep + 0.012);
        }
      }
      laid.push({ part, box: [x0, y0, x1, y1], deep });
    };
    let u = Math.min(...us), layer = 0;
    const open = window ? rect(window[0] - 0.26, window[1] - 0.21, window[0] + 0.26, window[1] + 0.21) : undefined;
    while (u < end - 0.05) {
      let w = Math.min(rnd.range(0.72, 1.0), end - u);
      if (end - u - w < 0.25) w = end - u;
      // The sheet with the window takes its whole width.
      if (window && open && u < window[0] + 0.3 && u + w > window[0] - 0.3) { if (u > window[0] - 0.34) w = Math.max(0.2, w); else if (window[0] - 0.36 - u > 0.2) w = window[0] - 0.36 - u; else w = 0.72 + (window[0] - 0.36 - u); }
      const here = window && u <= window[0] - 0.3 && u + w >= window[0] + 0.3;
      const strip = (from: number, to: number, down: number, lift: number) => { const o = band(region, from, to); if (o.length < 3) return o; const low = Math.min(...o.map((p) => p[1])); return clip(clip(o.map(([x, y]): P2 => [x, y > low + 0.4 ? y - down : y]), (p) => p[1] - low - lift), () => 1); };
      // Single boards only where at least two rails run behind all of them.
      const backed = rails.filter((r) => r.from < u + 0.02 && r.to > u + w - 0.02 && [u, u + w].every((x) => { const v = r.v + (r.climb ?? 0) * x, c = band(region, x - 0.02, x + 0.02).map((p) => p[1]); return v > Math.min(...c) + 0.08 && v < Math.max(...c) - 0.01 - (r === rails.at(-1) ? 0 : ragged); })).length;
      if (!here && backed > 1 && rnd() < planks && this.take("plank")) {
        for (let x = u; x < u + w - 0.03;) {
          const rest = u + w - x, wide = rnd.range(0.11, 0.19), b = rest - wide < 0.1 ? Math.min(rest, 0.24) : wide, o = strip(x, x + b - 0.008, backed > 2 ? rnd.range(0, ragged) : 0, rnd.range(0, 0.05));
          if (o.length > 2 && b > 0.05) { const [x0, y0, x1, y1] = extent(o), p = this.put(plank(yard, y1 - y0, x1 - x0, this.next()), spot((x0 + x1) / 2, (y0 + y1) / 2, 0.015 + (layer % 2) * 0.012), turn, "plank"); fix(p, o, 0.028); }
          x += b; layer++;
        }
      } else if (this.take("sheet")) {
        const o = strip(u, Math.min(end, u + w + 0.06), here ? 0 : rnd.range(0, ragged) * (rnd() > 0.5 ? 1 : 0.2), rnd.range(0, 0.04));
        if (o.length > 2) {
          const [x0, y0, x1, y1] = extent(o), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, own = o.map(([x, y]): P2 => [x - cx, y - cy]), deep = 0.014 + (layer % 2) * 0.026;
          const piece = corrugated(yard, own, { seed: this.next(), tint: rnd() < painted ? rnd.pick(style.paints) : undefined, holes: here && open ? [open.map(([x, y]): P2 => [x - cx, y - cy])] : [], pitch: rnd() > 0.7 ? 0.13 : 0.085 });
          if (here && open) for (const [x, y, a, b] of [[0, 0.23, 0.6, 0.05], [0, -0.23, 0.6, 0.05], [-0.28, 0, 0.05, 0.42], [0.28, 0, 0.05, 0.42]]) piece.object.add(yard.box(a, b, 0.035, "timber", [window![0] - cx + x, window![1] - cy + y, 0.03]));
          if (here && open) for (const x of [-0.13, 0, 0.13]) piece.object.add(yard.rod(V(window![0] - cx + x, window![1] - cy - 0.23, 0.02), V(window![0] - cx + x, window![1] - cy + 0.23, 0.02), 0.008, "steel", undefined, 6));
          const p = this.put(piece, spot(cx, cy, deep), turn, name);
          fix(p, o, deep);
        }
      }
      u += w; layer++;
    }
    const [x0, y0, x1, y1] = extent(region), many = Math.round(Math.abs(area(region)) * patches), taken: [number, number, number, number][] = open ? [extent(open)] : [];
    for (let i = 0, tries = 0; i < many && tries < many * 6; tries++) {
      const roll = rnd(), what = roll < 0.3 ? "door" : roll < 0.45 ? "bonnet" : roll < 0.75 ? "sign" : roll < 0.9 ? "plate" : "grid", seed = this.next(), tint = rnd.pick(style.paints);
      if ((this.pile[what] ?? 1) <= 0) { i++; this.take(what); continue; }
      const piece = what === "door" || what === "bonnet" ? carPanel(yard, what, tint, seed) : what === "sign" ? sign(yard, seed) : what === "plate" ? plate(yard, rnd.range(0.4, 0.8), rnd.range(0.35, 0.7), { seed, tint: rnd() > 0.4 ? tint : undefined }) : grid(yard, 0.8, 0.6), [w, h, d] = piece.size;
      if (w > x1 - x0 || h > y1 - y0) continue;
      const cx = rnd.range(x0 + w / 2, x1 - w / 2), cy = rnd.range(y0 + h / 2, y1 - h / 2), box: [number, number, number, number] = [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2];
      if (taken.some((t) => t[0] < box[2] + 0.03 && t[2] > box[0] - 0.03 && t[1] < box[3] + 0.03 && t[3] > box[1] - 0.03) || !inside(region, box)) continue;
      const lean = rnd.range(-0.07, 0.07), under = [[-0.36, -0.36], [0.36, -0.36], [0.36, 0.36], [-0.36, 0.36]].flatMap(([a, b]) => { const p: P2 = [cx + a * w, cy + b * h], l = laid.find((q) => q.box[0] < p[0] && q.box[2] > p[0] && q.box[1] < p[1] && q.box[3] > p[1]); return l ? [{ p, l }] : []; });
      if (under.length < 3) continue;
      this.take(what);
      const part = this.put(piece, spot(cx, cy, 0.056 + d / 2), turn.clone().multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), lean)), what);
      for (const { p, l } of under) this.bolt(part, l.part, spot(p[0], p[1], 0.05), face.out, what === "door" || what === "bonnet" ? 0.03 : d + 0.006);
      taken.push(box); i++;
    }
    return laid.map((l) => l.part);
  }

  /** Lay a roof over beams that run along X. It falls towards -Z by `pitch` degrees. */
  roof(beams: number[], left: number, right: number, options: { over?: [number, number]; weights?: boolean; patches?: number } = {}): { sheets: number[]; under(z: number): number; tilt: number } {
    const { over = [0.25, 0.45], weights = this.style.build.weights, patches = 0.12 } = options, ends = beams.map((b) => this.parts[b].line!), from = Math.max(left, ...ends.map((l) => Math.min(l.from.x, l.to.x) - 0.1)), to = Math.min(right, ...ends.map((l) => Math.max(l.from.x, l.to.x) + 0.1)), line = beams.map((b) => ({ b, at: this.parts[b].at, r: this.r(b) })).sort((a, b) => a.at.z - b.at.z), low = line[0], high = line.at(-1)!;
    const tilt = Math.atan2(high.at.y - low.at.y, high.at.z - low.at.z), out = V(0, Math.cos(tilt), -Math.sin(tilt)), v = V(0, Math.sin(tilt), Math.cos(tilt)), u = V(-1, 0, 0), span = low.at.distanceTo(high.at);
    const face: Face = { origin: low.at.clone().setX(0).addScaledVector(out, low.r), u, v, out }, region = rect(-to, -over[0], -from, span + over[1]);
    const rails = line.map(({ b, at }): Rail => { const { from: p, to: q } = this.parts[b].line!; return { part: b, v: at.clone().setX(0).sub(face.origin).dot(v), from: -Math.max(p.x, q.x), to: -Math.min(p.x, q.x) }; });
    const sheets = this.clad(face, region, rails, { planks: 0, patches, ragged: 0.10, name: "roof", painted: 0.25 });
    const turn = turnOf(face).multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), Math.PI / 2));
    if (weights && tilt < 0.42) for (let i = 0, n = Math.round((to - from) * 1.3); i < n; i++) {
      const heavy = this.rnd() > 0.55 && this.take("tyre") ? oldTyre(this.yard, this.rnd.range(0.29, 0.34)) : this.take("stone") ? stone(this.yard, this.rnd.range(0.2, 0.34), this.next()) : undefined;
      if (!heavy) continue;
      const x = -to + 0.35 + (to - from - 0.7) * (i + this.rnd.range(0.2, 0.8)) / n, y = this.rnd() > 0.5 ? this.rnd.range(0.15, 0.45) : span - this.rnd.range(0.05, 0.4), r = heavy.size[0] / 2, foot = [[-0.6, 0], [0.6, 0], [0, 0.6], [0, -0.6]].map(([a, b]) => ({ x: x + a * r, y: y + b * r }));
      const under = foot.map((f) => sheets.find((s) => { const l = this.parts[s], p = l.at.clone().sub(face.origin); return Math.abs(p.dot(u) - f.x) < l.half[0] && Math.abs(p.dot(v) - f.y) < l.half[1]; }));
      if (under.some((q) => q === undefined)) continue;
      const spot = (a: number, b: number, d: number) => face.origin.clone().addScaledVector(u, a).addScaledVector(v, b).addScaledVector(out, d), part = this.put(heavy, spot(x, y, 0.045 + heavy.size[1] / 2 - (heavy.kind === "stone" ? 0.03 : 0)), turn, heavy.kind);
      foot.forEach((f, k) => this.rest(part, under[k]!, spot(f.x, f.y, 0.045), out));
    }
    return { sheets, tilt, under: (z) => face.origin.y + (z - face.origin.z) * Math.tan(tilt) };
  }
  /** Boards across beams that run along X, from one z to another. */
  deck(beams: number[], x0: number, x1: number, z0: number, z1: number, name = "floor"): number[] {
    const out: number[] = [], turn = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -Math.PI / 2), tops = beams.map((b) => this.parts[b].at.y + this.r(b)), y = Math.max(...tops);
    for (let x = x0; x < x1 - 0.04;) {
      const w = Math.min(this.rnd.range(0.14, 0.21), x1 - x), a = z0 - this.rnd.range(0, 0.05), b = z1 + this.rnd.range(0, 0.05);
      if (!this.take("plank")) break;
      const p = this.put(plank(this.yard, b - a, w - 0.01, this.next(), 0.034), V(x + w / 2, y + 0.017, (a + b) / 2), turn, name);
      for (const q of beams) { const at = this.parts[q].at; if (at.z > a && at.z < b) { this.bolt(p, q, V(x + w * 0.3, y, at.z), V(0, 1, 0), 0.034); this.joint(p, q, "bolt", V(x + w * 0.7, y, at.z)); } }
      out.push(p); x += w;
    }
    return out;
  }
  finish(): Building {
    const { parts, joints, object, doors, lamps, used, missing, ground } = this;
    return { object, parts, joints, doors, lamps, used, missing, ground, hold: () => hold(parts, joints), without: (gone, seconds = 4) => fall(parts, joints, { without: gone, seconds, ground }) };
  }
  tint(): Tint { return this.rnd.pick(this.style.paints); }
}
export const turnOf = (f: Face) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(f.u, f.v, f.out));
const extent = (o: P2[]): [number, number, number, number] => [Math.min(...o.map((p) => p[0])), Math.min(...o.map((p) => p[1])), Math.max(...o.map((p) => p[0])), Math.max(...o.map((p) => p[1]))];
/** Whether all corners of a box lie in a convex region. */
const inside = (o: P2[], [x0, y0, x1, y1]: [number, number, number, number]) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].every(([x, y]) => { const way = Math.sign(area(o)); return o.every((a, i) => { const b = o[(i + 1) % o.length]; return way * ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) >= -1e-6; }); });

/** Rope round two pieces, crosswise where they cross and side by side where they run along each other. */
export function lashing(yard: Yard, at: THREE.Vector3, u: THREE.Vector3, ra: number, v: THREE.Vector3, rb: number, n: THREE.Vector3, seed: number): THREE.Object3D {
  const rnd = random(`rope/${seed}`), cross = u.clone().cross(v).length() > 0.45, out: THREE.Object3D[] = [], rope = 0.0065, front = n, high = ra * 2 + rope, low = rb * 2 + rope;
  const flip = u.dot(v) < 0 ? -1 : 1, ways = cross ? [u.clone().addScaledVector(v, 1), u.clone().addScaledVector(v, -1)] : [u.clone().cross(n)];
  for (const way of ways) {
    way.addScaledVector(n, -way.dot(n)).normalize();
    const beside = way.clone().cross(n), turns = cross ? 3 : 6, half = cross ? Math.max(ra, rb) * 1.55 : Math.max(ra, rb) + rope;
    for (let i = 0; i < turns; i++) {
      const c = at.clone().addScaledVector(beside, (i - (turns - 1) / 2) * rope * 2.05 + rnd.range(-0.002, 0.002)).addScaledVector(cross ? way : u, cross ? 0 : 0), pts: THREE.Vector3[] = [], sides = 12;
      for (let k = 0; k < sides; k++) { const a = (k / sides) * Math.PI * 2, x = Math.cos(a), y = Math.sin(a), s = (t: number) => Math.sign(t) * Math.abs(t) ** 0.72; pts.push(c.clone().addScaledVector(way, s(x) * half * (1 + 0.05 * rnd.range(-1, 1))).addScaledVector(front, y > 0 ? s(y) * high : s(y) * low)); }
      out.push(yard.pipe(pts, rope, "rope", undefined, { sides: 5, smooth: 1, closed: true }));
    }
  }
  // Two loose ends.
  for (const s of [-1, 1]) { const a = at.clone().addScaledVector(n, high * 0.9), b = a.clone().add(V(rnd.range(-0.03, 0.03), -rnd.range(0.05, 0.16), 0)).addScaledVector(n, 0.012).addScaledVector(u.clone().cross(n), s * 0.02); out.push(yard.pipe([a, a.clone().lerp(b, 0.5).addScaledVector(n, 0.012), b], 0.004, "rope", undefined, { sides: 4, smooth: 2 })); }
  void flip;
  const g = new THREE.Group(); g.add(...out); return g;
}
/** A weld: a lumpy seam on both sides of the contact. */
export function bead(yard: Yard, at: THREE.Vector3, u: THREE.Vector3, n: THREE.Vector3, r: number, seed: number): THREE.Object3D {
  const rnd = random(`weld/${seed}`), side = u.clone().cross(n).normalize(), g = new THREE.Group();
  for (const s of [-1, 1]) g.add(yard.pipe(Array.from({ length: 6 }, (_, i) => at.clone().addScaledVector(u, (i / 5 - 0.5) * r * 1.9).addScaledVector(side, s * r * 0.42 + rnd.range(-0.002, 0.002)).addScaledVector(n, rnd.range(-0.002, 0.002))), 0.0085, "iron", undefined, { sides: 5, smooth: 2 }));
  return g;
}
