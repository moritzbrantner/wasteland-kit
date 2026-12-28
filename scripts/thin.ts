// Coarse levels, made before a piece is unwrapped. In a finished file every seam of the atlas holds its corners in place
// and little can be left out. Here corners are joined by place and colour alone, so a level loses what its distance
// allows. It then gets an atlas of its own.
import { MeshoptSimplifier } from "meshoptimizer";
import * as THREE from "three";
import { toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";
import { type Role, span } from "../src/styles.ts";

/** A copy that is off by at most `error` metres. */
export async function thin(root: THREE.Object3D, error: number): Promise<THREE.Object3D> {
  await MeshoptSimplifier.ready;
  const result = root.clone(), drop: THREE.Object3D[] = [];
  result.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const { position: p, color: c } = mesh.geometry.attributes, from = mesh.geometry.index, count = from?.count ?? p.count, ids = new Map<string, number>(), points: number[] = [], colors: number[] = [], index = new Uint32Array(count);
    for (let k = 0; k < count; k++) {
      const i = from ? from.getX(k) : k, key = `${Math.round(p.getX(i) * 2e3)},${Math.round(p.getY(i) * 2e3)},${Math.round(p.getZ(i) * 2e3)}${c ? `,${Math.round(c.getX(i) * 99)},${Math.round(c.getY(i) * 99)},${Math.round(c.getZ(i) * 99)}` : ""}`;
      let id = ids.get(key);
      if (id === undefined) { ids.set(key, id = ids.size); points.push(p.getX(i), p.getY(i), p.getZ(i)); if (c) colors.push(c.getX(i), c.getY(i), c.getZ(i)); else colors.push(1, 1, 1); }
      index[k] = id;
    }
    const solid: number[] = [];
    for (let k = 0; k < count; k += 3) if (index[k] !== index[k + 1] && index[k + 1] !== index[k + 2] && index[k] !== index[k + 2]) solid.push(index[k], index[k + 1], index[k + 2]);
    if (!solid.length) { drop.push(mesh); return; }
    // The marks on a sign lie two millimetres before its plate. Thinned like the rest they would sink into it.
    const marks = signs(solid, points), run = (list: number[], off: number) => (list.length ? [...MeshoptSimplifier.simplify(Uint32Array.from(list), Float32Array.from(points), 3, 0, off, ["Prune", "ErrorAbsolute"])[0]] : []), less = [...run(solid.filter((_, k) => !marks[k - k % 3]), error), ...run(solid.filter((_, k) => marks[k - k % 3]), Math.min(error, 0.0012))];
    if (!less.length) { drop.push(mesh); return; }
    const flat = new THREE.BufferGeometry(), place = new Float32Array(less.length * 3), tint = new Float32Array(less.length * 3);
    less.forEach((i, k) => { for (let a = 0; a < 3; a++) { place[k * 3 + a] = points[i * 3 + a]; tint[k * 3 + a] = colors[i * 3 + a]; } });
    flat.setAttribute("position", new THREE.BufferAttribute(place, 3)); flat.setAttribute("color", new THREE.BufferAttribute(tint, 3));
    const g = toCreasedNormals(flat, 0.75), { position, normal } = g.attributes, uv = new Float32Array(position.count * 2), tile = span[(mesh.material as THREE.Material).userData.role as Role] ?? 1;
    // The photographs are laid on from the side that a triangle faces most.
    for (let t = 0; t < position.count; t += 3) { const n = [0, 1, 2].map((a) => Math.abs(normal.getComponent(t, a) + normal.getComponent(t + 1, a) + normal.getComponent(t + 2, a))), major = n.indexOf(Math.max(...n)); for (let k = t; k < t + 3; k++) { uv[k * 2] = (major === 0 ? position.getZ(k) : position.getX(k)) / tile; uv[k * 2 + 1] = (major === 1 ? position.getZ(k) : position.getY(k)) / tile; } }
    g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    mesh.geometry = g;
  });
  for (const mesh of drop) mesh.removeFromParent();
  return result;
}

/** Triangles of small plates that are flat all over: signs and what is painted on them. */
function signs(index: number[], points: number[]): Uint8Array {
  const parent = Int32Array.from({ length: points.length / 3 }, (_, i) => i), root = (i: number) => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  for (let k = 0; k < index.length; k += 3) { parent[root(index[k + 1])] = root(index[k]); parent[root(index[k + 2])] = root(index[k]); }
  const pieces = new Map<number, { box: THREE.Box3; area: number; along: number; way: THREE.Vector3 }>(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  // The way a piece looks, from its largest triangle first and then from all, front and back alike.
  for (const turn of [0, 1]) for (let k = 0; k < index.length; k += 3) {
    const r = root(index[k]); let e = pieces.get(r); if (!e) pieces.set(r, e = { box: new THREE.Box3(), area: 0, along: 0, way: new THREE.Vector3() });
    a.fromArray(points, index[k] * 3); b.fromArray(points, index[k + 1] * 3); c.fromArray(points, index[k + 2] * 3); e.box.expandByPoint(a).expandByPoint(b).expandByPoint(c);
    b.sub(a).cross(c.sub(a));
    if (!turn) { if (b.length() > e.way.length()) e.way.copy(b); } else { e.area += b.length(); e.along += Math.abs(b.dot(e.way)) / (e.way.length() || 1); }
  }
  const flat = new Set([...pieces].filter(([, e]) => e.along > e.area * 0.93 && e.box.min.distanceTo(e.box.max) < 1.4).map(([r]) => r));
  return Uint8Array.from(index, (i) => (flat.has(root(i)) ? 1 : 0));
}
