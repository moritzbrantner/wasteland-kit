// How far each point of a surface is from the nearest bare edge, in metres. Every corner of a triangle carries its
// height over the opposite side. Blended across the triangle, the smallest of the three is the distance to its rim.
import * as THREE from "three";

const FAR = 9;
/** A copy without shared corners and with the attribute `edge`. Sides that are not sharp count as far away. */
export function withEdges(source: THREE.BufferGeometry, degrees = 32): THREE.BufferGeometry {
  if (source.attributes.edge) return source;
  const geometry = source.index ? source.toNonIndexed() : source.clone(), p = geometry.attributes.position, count = p.count;
  const ids = new Map<string, number>(), id = new Int32Array(count);
  for (let i = 0; i < count; i++) {
    const key = `${Math.round(p.getX(i) * 5e3)},${Math.round(p.getY(i) * 5e3)},${Math.round(p.getZ(i) * 5e3)}`;
    let n = ids.get(key);
    if (n === undefined) ids.set(key, n = ids.size);
    id[i] = n;
  }
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new Float32Array(count), area = new Float32Array(count / 3), sides = new Map<number, number[]>();
  for (let t = 0; t < count; t += 3) {
    a.fromBufferAttribute(p, t); b.fromBufferAttribute(p, t + 1).sub(a); c.fromBufferAttribute(p, t + 2).sub(a);
    b.cross(c);
    const l = b.length();
    area[t / 3] = l;
    b.divideScalar(l || 1).toArray(n, t);
    if (l < 1e-10) continue;
    for (let s = 0; s < 3; s++) {
      const u = id[t + (s + 1) % 3], v = id[t + (s + 2) % 3], key = Math.min(u, v) * ids.size + Math.max(u, v), list = sides.get(key);
      if (list) list.push(t); else sides.set(key, [t]);
    }
  }
  const limit = Math.cos(degrees * Math.PI / 180), edge = new Float32Array(count * 3);
  for (let t = 0; t < count; t += 3) for (let s = 0; s < 3; s++) {
    const i1 = t + (s + 1) % 3, i2 = t + (s + 2) % 3, u = id[i1], v = id[i2], key = Math.min(u, v) * ids.size + Math.max(u, v);
    const bare = !(sides.get(key) ?? []).some((o) => o !== t && n[o] * n[t] + n[o + 1] * n[t + 1] + n[o + 2] * n[t + 2] > limit);
    const long = a.fromBufferAttribute(p, i1).distanceTo(b.fromBufferAttribute(p, i2)), high = area[t / 3] / (long || 1);
    for (let corner = 0; corner < 3; corner++) edge[(t + corner) * 3 + s] = bare ? (corner === s ? high : 0) : FAR;
  }
  geometry.setAttribute("edge", new THREE.BufferAttribute(edge, 3));
  return geometry;
}
