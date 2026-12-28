// The pile: what lies around after the collapse and can be built with. Every piece has a weight and a true size. A flat
// piece lies in its own XY plane and looks along +Z. A long one runs along its own Y. The middle of its box is at zero.
import * as THREE from "three";
import { type Random, random } from "@moritzbrantner/asset-kit-core";
import { bodyPlan } from "./body.ts";
import { clamp, noise } from "./noise.ts";
import { band, carry, circle, clip, type P2, rect, sheet } from "./sheet.ts";
import { type Role, span } from "./styles.ts";
import { tyre } from "./wheel.ts";
import { buildWreck } from "./wreck.ts";
import type { Tint, Yard } from "./yard.ts";

export type ScrapKind = "sheet" | "plate" | "door" | "bonnet" | "sign" | "pallet" | "plank" | "pole" | "pipe" | "beam" | "timber" | "drum" | "tyre" | "container" | "tarp" | "grid" | "stone";
export type Scrap = { kind: ScrapKind; mass: number; size: [number, number, number]; object: THREE.Group };
/** Half the thickness of a long piece, for whatever is laid against it. */
export const girth: Record<"pole" | "pipe" | "beam" | "timber", number> = { pole: 0.058, pipe: 0.038, beam: 0.05, timber: 0.045 };
export type Bar = keyof typeof girth;

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const group = (...o: THREE.Object3D[]) => { const g = new THREE.Group(); g.add(...o); return g; };
const made = (kind: ScrapKind, mass: number, size: [number, number, number], ...o: THREE.Object3D[]): Scrap => ({ kind, mass: Math.round(mass * 10) / 10, size, object: group(...o) });

/** Corrugated iron, cut to an outline. Corners curl, edges are torn, and no two lie quite flat. */
export function corrugated(yard: Yard, outline: P2[], options: { seed?: number; tint?: Tint; torn?: number; holes?: P2[][]; pitch?: number; deep?: number; role?: Role; box?: boolean } = {}): Scrap {
  const { seed = 1, tint, torn = 0.3, holes = [], pitch = 0.09, deep = 0.011, box = false } = options, role = options.role ?? (tint ? "paint" : "zinc"), rnd = random(`sheet/${seed}`);
  const xs = outline.map((p) => p[0]), ys = outline.map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const curls = Array.from({ length: 2 }, () => ({ x: rnd() > 0.5 ? x1 : x0, y: rnd() > 0.5 ? y1 : y0, r: rnd.range(0.12, 0.38), h: rnd.range(-0.02, 0.075) * torn * 3 }));
  const wave = (x: number) => { if (!box) return Math.sin(x / pitch * Math.PI * 2) * deep; const t = ((x / pitch) % 1 + 1) % 1; return deep * (clamp((t - 0.12) / 0.13) - clamp((t - 0.62) / 0.13)) * 2 - deep; };
  const at = (x: number, y: number) => {
    let z = wave(x) + (box ? 0 : noise(x * 1.3, y * 0.9, seed * 7.1, 5) * 0.012);
    for (const c of curls) { const d = Math.hypot(x - c.x, y - c.y); if (d < c.r) z += c.h * (1 - d / c.r) ** 2; }
    return V(x, y, z);
  };
  // Small bites out of the lower edge, where it rusted first.
  let cut = outline;
  if (torn > 0 && !box) {
    const bites = Array.from({ length: Math.round(torn * 4) }, () => ({ x: rnd.range(x0, x1), w: rnd.range(0.03, 0.12), h: rnd.range(0.02, 0.09) }));
    for (const b of bites) cut = notch(cut, b.x, b.w, y0 + b.h, y0);
  }
  // Cells are narrow across the waves and long along them.
  const across = pitch / (box ? 8 : 6), long = 0.36, k = across / long, thin = (o: P2[]): P2[] => o.map(([x, y]) => [x / k, y]);
  const g = sheet(thin(cut), (u, y) => at(u * k, y), { cell: long, thick: box ? 0.004 : 0.0025, holes: holes.map(thin) }), { uv } = g.attributes, tile = span[role];
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * k / tile + seed * 0.37, uv.getY(i) / tile + seed * 0.13);
  const mesh = yard.mesh(g, role, tint);
  return made("sheet", Math.abs(xs.length ? (x1 - x0) * (y1 - y0) : 0) * (box ? 14 : 6.2), [x1 - x0, y1 - y0, deep * 2 + 0.004], mesh);
}
/** Take a small bite out of the lower edge of an outline. */
function notch(o: P2[], x: number, w: number, high: number, low: number): P2[] {
  const out: P2[] = [];
  o.forEach((a, i) => {
    const b = o[(i + 1) % o.length];
    out.push(a);
    if (Math.abs(a[1] - low) < 1e-6 && Math.abs(b[1] - low) < 1e-6 && Math.min(a[0], b[0]) < x - w && Math.max(a[0], b[0]) > x + w) { const s = Math.sign(b[0] - a[0]); out.push([x - w * s, low], [x - w * 0.4 * s, low + (high - low) * 0.7], [x + w * 0.2 * s, high], [x + w * s, low]); }
  });
  return out;
}

/** Flat plate with a turned edge: tank wall, car roof, locker side. */
export function plate(yard: Yard, w: number, h: number, options: { seed?: number; tint?: Tint; role?: Role } = {}): Scrap {
  const { seed = 1, tint, role = tint ? "paint" : "steel" } = options, o = rect(-w / 2, -h / 2, w / 2, h / 2, 0.02);
  const mesh = yard.mesh(sheet(o, (x, y) => V(x, y, noise(x * 1.7, y * 1.7, seed * 3.3, 9) * 0.014), { cell: 0.16, thick: 0.004, tile: span[role] }), role, tint);
  return made("plate", w * h * 16, [w, h, 0.02], mesh);
}

const signs: { shape: "round" | "square" | "point" | "long"; field: Tint; rim: Tint; mark?: "bar" | "arrow" | "stripes" }[] = [
  { shape: "round", field: "#d8d2c2", rim: "#a3271d" }, { shape: "round", field: "#a3271d", rim: "#d8d2c2", mark: "bar" }, { shape: "point", field: "#d8d2c2", rim: "#a3271d", mark: "bar" }, { shape: "long", field: "#2f5f45", rim: "#d8d2c2", mark: "arrow" }, { shape: "square", field: "#c9982b", rim: "#201d1a", mark: "arrow" }, { shape: "long", field: "#a3271d", rim: "#d8d2c2", mark: "stripes" }, { shape: "square", field: "#2b5478", rim: "#d8d2c2", mark: "bar" },
];
/** A road sign, painted in layers a hair apart. */
export function sign(yard: Yard, seed: number): Scrap {
  const rnd = random(`sign/${seed}`), s = signs[Math.floor(rnd() * signs.length)], r = rnd.range(0.3, 0.38), w = s.shape === "long" ? 1.1 : r * 2, h = s.shape === "long" ? 0.42 : r * 2;
  const shape = (inset: number): P2[] => s.shape === "round" ? circle(0, 0, r - inset, 28) : s.shape === "point" ? ([90, 210, 330].map((a) => [Math.cos(a * Math.PI / 180) * (r - inset * 2) * 1.12, Math.sin(a * Math.PI / 180) * (r - inset * 2) * 1.12]) as P2[]) : rect(-w / 2 + inset, -h / 2 + inset, w / 2 - inset, h / 2 - inset, 0.04);
  const lay = (o: P2[], z: number, tint: Tint, thick = 0.0015) => yard.mesh(sheet(o, (x, y) => V(x, y, z + noise(x * 2.3, y * 2.3, seed, 4) * 0.02), { cell: 0.14, thick, tile: span.paint }), "paint", tint), all = [lay(shape(0), 0, s.rim, 0.004), lay(shape(0.045), 0.0022, s.field)];
  if (s.mark === "bar") all.push(lay(rect(-r * 0.55, -0.05, r * 0.55, 0.05), 0.0044, s.rim));
  if (s.mark === "arrow") all.push(lay([[-w * 0.3, -0.035], [w * 0.12, -0.035], [w * 0.12, -0.11], [w * 0.32, 0], [w * 0.12, 0.11], [w * 0.12, 0.035], [-w * 0.3, 0.035]], 0.0044, s.rim));
  if (s.mark === "stripes") for (let i = -2; i < 2; i++) all.push(lay([[i * 0.22 + 0.02, -h / 2 + 0.05], [i * 0.22 + 0.12, -h / 2 + 0.05], [i * 0.22 + 0.26, h / 2 - 0.05], [i * 0.22 + 0.16, h / 2 - 0.05]], 0.0044, s.rim));
  return made("sign", w * h * 11, [w, h, 0.02], ...all);
}

const panels = new Map<string, { door: THREE.Object3D; bonnet: THREE.Object3D; doorSize: THREE.Vector3; bonnetSize: THREE.Vector3 }>();
/** A door or a bonnet, taken off a real car of this kit and laid flat. */
export function carPanel(yard: Yard, what: "door" | "bonnet", tint: Tint, seed = 1): Scrap {
  const plan = seed % 2 ? "saloon" : "pickup", key = `${yard.style.id}/${plan}`;
  let set = panels.get(key);
  if (!set) {
    const car = buildWreck(yard, bodyPlan(plan), { seed: 5, strip: 1, dents: 7, paint: "#ffffff" }), flat = (id: string, upright = false) => {
      const o = car.loot.get(id)!, holder = group(o);
      // It lies with its outside up or down. Stand it so that the outside looks along +Z.
      holder.rotation.x = Math.PI / 2;
      if (upright) holder.rotation.x = -Math.PI / 2;
      const out = group(holder), box = new THREE.Box3().setFromObject(out), m = box.getCenter(V(0, 0, 0));
      holder.position.sub(m);
      return { o: out, size: box.getSize(V(0, 0, 0)) };
    }, door = flat("door-front-right", true), bonnet = flat("bonnet");
    panels.set(key, set = { door: door.o, bonnet: bonnet.o, doorSize: door.size, bonnetSize: bonnet.size });
  }
  const c = new THREE.Color(tint), copy = set[what].clone(true), size = what === "door" ? set.doorSize : set.bonnetSize;
  copy.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || (mesh.material as THREE.Material).name !== "paint") return;
    mesh.geometry = mesh.geometry.clone();
    const a = mesh.geometry.attributes.color, next = new Float32Array(a.count * 3);
    for (let i = 0; i < a.count; i++) next.set([a.getX(i) * c.r, a.getY(i) * c.g, a.getZ(i) * c.b], i * 3);
    mesh.geometry.setAttribute("color", new THREE.BufferAttribute(next, 3));
  });
  return made(what, what === "door" ? 24 : 16, [size.x, size.y, size.z], copy);
}

export function pallet(yard: Yard, seed = 1): Scrap {
  const w = 1.2, h = 0.8, rnd = random(`pallet/${seed}`), out: THREE.Object3D[] = [];
  for (let i = 0; i < 7; i++) if (i % 3 === 0 || rnd() > 0.14) { const b = yard.box(0.1, h, 0.02, "timber", [-w / 2 + 0.05 + i * (w - 0.1) / 6, 0, 0.055], shade(rnd)); b.rotation.z = rnd.range(-0.012, 0.012); out.push(b); }
  for (const y of [-h / 2 + 0.05, 0, h / 2 - 0.05]) { out.push(yard.box(w, 0.1, 0.02, "timber", [0, y, 0.034], shade(rnd))); for (const x of [-w / 2 + 0.07, 0, w / 2 - 0.07]) out.push(yard.box(0.14, 0.1, 0.075, "timber", [x, y, -0.014], shade(rnd))); }
  for (const x of [-w / 2 + 0.07, 0, w / 2 - 0.07]) out.push(yard.box(0.1, h, 0.018, "timber", [x, 0, -0.06], shade(rnd)));
  return made("pallet", 22, [w, h, 0.14], ...out);
}
const shade = (rnd: Random) => { const v = rnd.range(0.72, 1.1); return new THREE.Color(v, v * 0.98, v * 0.95); };

export function plank(yard: Yard, long: number, wide = 0.15, seed = 1, thick = 0.028): Scrap {
  const mesh = yard.box(wide, long, thick, "timber", [0, 0, 0], shade(random(`plank/${seed}`)), 0.004), { uv } = mesh.geometry.attributes;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) + seed * 0.317, uv.getY(i) + seed * 0.173);
  return made("plank", long * wide * thick * 620, [wide, long, thick], mesh);
}

/** A long piece of a kind: a pole that grew, a water pipe, a rolled beam, a sawn timber. */
export function bar(yard: Yard, kind: Bar, long: number, seed = 1, r = girth[kind]): Scrap {
  const rnd = random(`bar/${kind}/${seed}`);
  if (kind === "pole") {
    const n = Math.max(3, Math.round(long / 0.5)), sides = 9, geometry = new THREE.CylinderGeometry(r, r, long, sides, n), { position: p, uv } = geometry.attributes;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i), k = 1 + 0.12 * noise(p.getX(i) * 9, y * 1.7, seed * 1.9, 3) - 0.07 * (y / long + 0.5), knot = 0.10 * Math.max(0, noise(Math.atan2(p.getX(i), p.getZ(i)) * 1.2, y * 3.1, seed, 8) - 0.35);
      p.setXYZ(i, p.getX(i) * (k + knot) + noise(0.3, y * 0.7, seed, 1) * 0.012, y, p.getZ(i) * (k + knot) + noise(7.3, y * 0.7, seed, 2) * 0.012);
      uv.setXY(i, uv.getX(i) * 0.35, uv.getY(i) * long / span.timber + seed * 0.21);
    }
    geometry.computeVertexNormals();
    return made(kind, long * Math.PI * r * r * 650, [r * 2, long, r * 2], yard.mesh(geometry, "timber", shade(rnd)));
  }
  if (kind === "pipe") {
    const role = rnd.pick(["zinc", "steel", "paint"] as Role[]), o: THREE.Object3D[] = [yard.rod(V(0, -long / 2, 0), V(0, long / 2, 0), r, role, role === "paint" ? rnd.pick(yard.style.paints) : undefined, 12)];
    if (long > 1.6) { const y = rnd.range(-0.3, 0.3) * long; o.push(yard.turned([[r, y - 0.05], [r * 1.22, y - 0.05], [r * 1.22, y + 0.05], [r, y + 0.05]], "steel", undefined, 12)); }
    return made(kind, long * 5.4, [r * 2, long, r * 2], ...o);
  }
  if (kind === "beam") {
    const t = 0.012, w = r, s: P2[] = [[-w, -w], [w, -w], [w, -w + t], [t / 2, -w + t], [t / 2, w - t], [w, w - t], [w, w], [-w, w], [-w, w - t], [-t / 2, w - t], [-t / 2, -w + t], [-w, -w + t]];
    const painted = rnd() > 0.55, role: Role = painted ? "paint" : "steel";
    return made(kind, long * 17, [w * 2, long, w * 2], yard.mesh(carry(s, Array.from({ length: 2 + Math.floor(long) }, (_, i, ) => V(0, -long / 2 + long * i / (1 + Math.floor(long)), 0)), V(0, 0, 1), span[role]), role, painted ? rnd.pick(yard.style.paints) : undefined));
  }
  const mesh = yard.box(r * 2, long, r * 2, "timber", [0, 0, 0], shade(rnd), 0.006);
  return made(kind, long * r * r * 4 * 600, [r * 2, long, r * 2], mesh);
}

export function drum(yard: Yard, tint: Tint, options: { open?: boolean } = {}): Scrap {
  const r = 0.29, h = 0.88, y = h / 2, ring = (at: number): [number, number][] => [[r, at - 0.022], [r + 0.012, at - 0.006], [r + 0.012, at + 0.006], [r, at + 0.022]];
  const lid: [number, number][] = options.open ? [[r + 0.008, y], [r - 0.006, y], [r - 0.006, -y + 0.05], [0, -y + 0.05]] : [[r + 0.008, y], [r - 0.012, y], [r - 0.014, y - 0.016], [0, y - 0.014]];
  const o: THREE.Object3D[] = [yard.turned([[0, -y + 0.01], [r - 0.01, -y + 0.01], [r - 0.01, -y], [r + 0.008, -y], [r + 0.008, -y + 0.014], [r, -y + 0.018], ...ring(-h / 6), ...ring(h / 6), [r, y - 0.018], [r + 0.008, y - 0.014], ...lid], "paint", tint, 26)];
  if (!options.open) for (const [x, z, s] of [[0.19, 0, 0.03], [-0.17, 0.06, 0.018]]) o.push(yard.at(yard.turned([[0, 0.012], [s, 0.012], [s, 0]].reverse() as [number, number][], "steel", undefined, 8), x, y - 0.014, z));
  return made("drum", 18, [r * 2 + 0.02, h, r * 2 + 0.02], ...o);
}
export function oldTyre(yard: Yard, radius = 0.32, width = 0.2): Scrap {
  const mesh = tyre(yard, radius, width, radius * 0.62, { coarse: true }), box = new THREE.Box3().setFromObject(mesh), s = box.getSize(V(0, 0, 0)), holder = group(mesh);
  mesh.position.sub(box.getCenter(V(0, 0, 0)));
  // Lying flat: its axis is up.
  if (s.z < s.y) holder.rotation.x = Math.PI / 2;
  return made("tyre", 9, [radius * 2, width, radius * 2], holder);
}
export function stone(yard: Yard, size: number, seed: number): Scrap {
  const g = new THREE.IcosahedronGeometry(size / 2, 2), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const v = V(p.getX(i), p.getY(i), p.getZ(i)), k = 0.82 + 0.3 * noise(v.x * 3 / size, v.y * 3 / size, v.z * 3 / size + seed, seed); p.setXYZ(i, v.x * k * 1.15, v.y * k * 0.7, v.z * k * 0.95); }
  g.computeVertexNormals();
  return made("stone", size ** 3 * 900, [size, size * 0.6, size * 0.9], yard.mesh(g, "concrete", "#a99e8e"));
}
/** Welded wire, with a frame of angle iron. */
export function grid(yard: Yard, w: number, h: number, step = 0.12): Scrap {
  const o: THREE.Object3D[] = [];
  for (let i = 1; i * step < w; i++) o.push(yard.rod(V(-w / 2 + i * step, -h / 2, 0), V(-w / 2 + i * step, h / 2, 0), 0.003, "steel", undefined, 4));
  for (let i = 1; i * step < h; i++) o.push(yard.rod(V(-w / 2, -h / 2 + i * step, 0.005), V(w / 2, -h / 2 + i * step, 0.005), 0.003, "steel", undefined, 4));
  for (const s of [-1, 1]) o.push(yard.box(0.025, h, 0.025, "steel", [s * w / 2, 0, 0]), yard.box(w, 0.025, 0.025, "steel", [0, s * h / 2, 0]));
  return made("grid", w * h * 5, [w + 0.025, h + 0.025, 0.03], ...o);
}

export type Opening = { x: number; y: number; w: number; h: number };
export const BOX = { long: 6.06, wide: 2.44, high: 2.59 };
/** A freight container. Its long axis is X, its doors are at +X. Openings are cut into the sides at +Z and -Z. */
export function container(yard: Yard, tint: Tint, options: { seed?: number; front?: Opening[]; back?: Opening[]; doors?: number } = {}): Scrap {
  const { seed = 1, front = [], back = [], doors = 0 } = options, { long: L, wide: W, high: H } = BOX, o: THREE.Object3D[] = [], post = 0.09, dark = new THREE.Color(tint).multiplyScalar(0.82);
  const wall = (w: number, h: number, holes: Opening[], s: number) => { const g = corrugated(yard, rect(-w / 2, -h / 2, w / 2, h / 2), { seed: seed * 10 + s, tint, box: true, pitch: 0.28, deep: 0.018, torn: 0, holes: holes.map((q) => rect(q.x - q.w / 2, q.y - q.h / 2, q.x + q.w / 2, q.y + q.h / 2)) }); return g.object; };
  const ph = H - 0.28, pw = L - post * 2, y0 = 0.02;
  const add = (g: THREE.Object3D, x: number, y: number, z: number, ry = 0, rx = 0) => { g.position.set(x, y, z); g.rotation.set(rx, ry, 0); o.push(g); };
  add(wall(pw, ph, front, 1), 0, y0, W / 2 - 0.045);
  add(wall(pw, ph, back.map((q) => ({ ...q, x: -q.x })), 2), 0, y0, -W / 2 + 0.045, Math.PI);
  add(wall(W - post * 2, ph, [], 3), -L / 2 + 0.045, y0, 0, -Math.PI / 2);
  add(wall(pw, W - 0.16, [], 4), 0, H / 2 - 0.03, 0, 0, -Math.PI / 2);
  o.push(yard.box(L - 0.12, 0.03, W - 0.12, "timber", [0, -H / 2 + 0.15, 0], undefined, 0.002));
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    o.push(yard.box(post, H - 0.24, post, "paint", [x * (L / 2 - post / 2), 0, z * (W / 2 - post / 2)], dark));
    for (const y of [-1, 1]) o.push(yard.box(0.178, 0.118, 0.162, "steel", [x * (L / 2 - 0.089), y * (H / 2 - 0.059), z * (W / 2 - 0.081)]));
  }
  for (const z of [-1, 1]) o.push(yard.box(L - 0.35, 0.15, 0.06, "paint", [0, -H / 2 + 0.085, z * (W / 2 - 0.035)], dark), yard.box(L - 0.35, 0.09, 0.06, "paint", [0, H / 2 - 0.06, z * (W / 2 - 0.035)], dark));
  for (const x of [-1, 1]) o.push(yard.box(0.06, 0.15, W - 0.3, "paint", [x * (L / 2 - 0.035), -H / 2 + 0.085, 0], dark), yard.box(0.06, 0.11, W - 0.3, "paint", [x * (L / 2 - 0.035), H / 2 - 0.065, 0], dark));
  // Doors with their lock bars, each swung by its own amount.
  const dw = W / 2 - 0.10, dh = H - 0.36;
  for (const s of [-1, 1]) {
    const leaf = new THREE.Group(), swing = doors * (s > 0 ? 1.9 : 1.55);
    leaf.add(yard.box(0.05, dh, dw, "paint", [0, 0, -s * dw / 2], tint, 0.006));
    for (const y of [-0.62, 0, 0.62]) leaf.add(yard.box(0.014, 0.4, dw - 0.16, "paint", [0.03, y, -s * dw / 2], dark, 0.006));
    for (const q of [0.28, 0.72]) {
      leaf.add(yard.rod(V(0.062, -dh / 2 + 0.03, -s * dw * q), V(0.062, dh / 2 - 0.03, -s * dw * q), 0.016, "zinc", undefined, 8), yard.box(0.02, 0.035, 0.34, "zinc", [0.078, -0.1 - q * 0.2, -s * (dw * q + 0.1)]));
      for (const y of [-dh / 2 + 0.08, -0.45, 0.45, dh / 2 - 0.08]) leaf.add(yard.box(0.035, 0.05, 0.07, "steel", [0.055, y, -s * dw * q]));
    }
    leaf.position.set(L / 2 - 0.03, 0, s * (W / 2 - 0.10));
    leaf.rotation.y = -s * swing;
    o.push(leaf);
  }
  return made("container", 2250, [L, H, W], ...o);
}

/** Cloth hung from points: it sags between them and flaps at the free edge. `corner` gives where its four corners are, in the frame of the part. */
export function tarp(yard: Yard, corner: [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3], options: { sag?: number; tint?: Tint; seed?: number } = {}): Scrap {
  const { sag = 0.16, tint = yard.style.cloths[0], seed = 1 } = options, [a, b, c, d] = corner, w = (a.distanceTo(b) + c.distanceTo(d)) / 2, h = (a.distanceTo(d) + b.distanceTo(c)) / 2;
  const at = (u: number, v: number) => {
    const s = clamp(u / w), t = clamp(v / h), p = a.clone().multiplyScalar((1 - s) * (1 - t)).addScaledVector(b, s * (1 - t)).addScaledVector(c, s * t).addScaledVector(d, (1 - s) * t), belly = 4 * s * (1 - s) * (0.35 + 0.65 * 4 * t * (1 - t)) + 0.45 * 4 * t * (1 - t);
    // Edges between two ropes hang in.
    const pull = 0.10 * sag * 6 * 4 * s * (1 - s), way = d.clone().sub(a).normalize();
    p.addScaledVector(way, pull * (0.5 - t) * 0.9);
    p.y -= sag * belly + 0.02 * noise(u * 2.2, v * 2.2, seed, 6) * (0.3 + belly) + 0.012 * Math.sin((s * 9 + t * 4) * 2.1) * belly;
    return p;
  };
  const g = sheet(rect(0, 0, w, h), at, { cell: 0.17, thick: 0.003, tile: span.cloth, front: true, flip: true }), mesh = yard.mesh(g, "cloth", tint), box = new THREE.Box3().setFromPoints(corner), s = box.getSize(V(0, 0, 0));
  mesh.userData.soft = false;
  return made("tarp", w * h * 0.55, [Math.max(s.x, 0.05), Math.max(s.y, 0.05), Math.max(s.z, 0.05)], mesh);
}
export { band, clip, rect };
