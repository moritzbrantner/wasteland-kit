// Tyres and rims. The axis is Z and the middle is at the origin.
import * as THREE from "three";
import { toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";
import type { Role } from "./styles.ts";
import type { Tint, Yard } from "./yard.ts";

/** A tyre with tread blocks. `flat` lets the air out: the lowest part lies on the ground, this far above the old one. */
export function tyre(yard: Yard, radius: number, width: number, rim: number, options: { flat?: number; coarse?: boolean } = {}): THREE.Mesh {
  const { flat = 0, coarse = false } = options, w = width / 2, around = coarse ? 28 : 60, wall = radius - rim;
  // Across: from the inner bead over the wall, the shoulder and the tread to the other bead.
  const half: [number, number, boolean][] = [[rim * 0.985, -w * 0.62, false], [rim + wall * 0.12, -w * 0.86, false], [rim + wall * 0.45, -w * 1.02, false], [rim + wall * 0.78, -w * 0.97, false], [radius * 0.985, -w * 0.84, true], [radius, -w * 0.62, true], [radius, -w * 0.30, true], [radius, -w * 0.24, true]];
  const across = [...half, ...half.map(([r, z, t]): [number, number, boolean] => [r, -z, t]).reverse()], n = across.length, position: number[] = [], uv: number[] = [], index: number[] = [], groove = radius * 0.022;
  for (let i = 0; i <= around; i++) for (let j = 0; j < n; j++) {
    const [r0, z0, tread] = across[j], a = (i / around) * Math.PI * 2, side = j < n / 2 ? 0 : 1, cut = tread && !coarse && ((i + side) % 3 === 0 && j !== 7 && j !== n - 8), r = r0 - (cut ? groove : 0) - (tread && (j === 7 || j === n - 8) ? groove : 0);
    let x = Math.cos(a) * r, y = Math.sin(a) * r, z = z0;
    if (flat) { const low = -radius + flat; if (y < low) { const over = low - y; y = low + (tread ? 0 : over * 0.08); z += Math.sign(z0) * Math.min(w * 0.5, over * 0.9) * (tread ? 0.6 : 1); } else if (y < low + wall) z += Math.sign(z0) * w * 0.16 * (1 - (y - low) / wall); }
    position.push(x, y, z);
    uv.push((i / around) * Math.round(Math.PI * 2 * radius / 0.35), j / n * 1.5);
  }
  for (let i = 0; i < around; i++) for (let j = 0; j + 1 < n; j++) { const a = i * n + j, b = a + n; index.push(a, b, b + 1, a, b + 1, a + 1); }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  const mesh = yard.mesh(toCreasedNormals(geometry, 0.55), "rubber");
  mesh.name = "tyre";
  return mesh;
}
/** A pressed steel rim with holes, its face towards +Z. */
export function rim(yard: Yard, radius: number, width: number, role: Role = "steel", tint?: Tint, cap = false): THREE.Group {
  const group = new THREE.Group(), w = width / 2, turn = (o: THREE.Object3D) => { o.rotation.x = Math.PI / 2; group.add(o); return o; };
  const well: [number, number][] = [[radius * 1.03, -w * 0.72], [radius * 0.98, -w * 0.66], [radius * 0.95, -w * 0.4], [radius * 0.84, -w * 0.15], [radius * 0.84, w * 0.2], [radius * 0.95, w * 0.45], [radius * 0.98, w * 0.66], [radius * 1.03, w * 0.72], [radius * 1.02, w * 0.76], [radius * 0.95, w * 0.70], [radius * 0.915, w * 0.45], [radius * 0.80, w * 0.2], [radius * 0.80, -w * 0.15], [radius * 0.915, -w * 0.40], [radius * 0.95, -w * 0.7], [radius * 1.03, -w * 0.72]];
  turn(yard.turned(well, role, tint, 30));
  const disc = new THREE.Shape().absarc(0, 0, radius * 0.86, 0, Math.PI * 2, false), holes = 8;
  for (let i = 0; i < holes; i++) { const a = (i / holes) * Math.PI * 2; disc.holes.push(new THREE.Path().absarc(Math.cos(a) * radius * 0.64, Math.sin(a) * radius * 0.64, radius * 0.105, 0, Math.PI * 2, true)); }
  const face = yard.plate(disc, 0.008, role, tint, 14), { position } = face.geometry.attributes;
  // Dish it, so that it is not a flat plate.
  for (let i = 0; i < position.count; i++) { const r = Math.hypot(position.getX(i), position.getY(i)) / radius; position.setZ(i, position.getZ(i) + w * (0.34 - 0.5 * (r - 0.5) ** 2 * 3)); }
  face.geometry.computeVertexNormals();
  face.geometry = toCreasedNormals(face.geometry, 0.5);
  group.add(face);
  turn(yard.turned([[0, w * 0.12], [radius * 0.30, w * 0.16], [radius * 0.31, w * 0.42], [radius * 0.27, w * 0.52], [radius * 0.12, w * 0.55], [radius * 0.10, w * 0.75], [0, w * 0.78]], cap ? "chrome" : "iron", undefined, 16));
  group.add(yard.bolts(Array.from({ length: 5 }, (_, i) => { const a = (i / 5) * Math.PI * 2 + 0.3; return { at: { x: Math.cos(a) * radius * 0.42, y: Math.sin(a) * radius * 0.42, z: w * 0.36 }, facing: { x: 0, y: 0, z: 1 } }; }), radius * 0.045));
  return group;
}
export function wheel(yard: Yard, radius: number, width: number, options: { flat?: number; tint?: Tint; cap?: boolean; bare?: boolean; coarse?: boolean } = {}) {
  const group = new THREE.Group(), r = radius * 0.64;
  group.add(rim(yard, r, width, options.tint ? "paint" : "steel", options.tint, options.cap));
  if (!options.bare) group.add(tyre(yard, radius, width, r, options));
  return group;
}
