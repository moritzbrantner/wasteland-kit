// How far each point of a surface is from the nearest bare edge, in metres. Every corner of a triangle carries its
// distance to up to three bare lines near it. Distance to a line is linear in the plane, so the blend between corners is exact.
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
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new Float32Array(count), sides = new Map<number, number[]>();
  for (let t = 0; t < count; t += 3) {
    a.fromBufferAttribute(p, t); b.fromBufferAttribute(p, t + 1).sub(a); c.fromBufferAttribute(p, t + 2).sub(a);
    b.cross(c);
    const l = b.length();
    b.divideScalar(l || 1).toArray(n, t);
    if (l < 1e-10) continue;
    for (let s = 0; s < 3; s++) {
      const u = id[t + (s + 1) % 3], v = id[t + (s + 2) % 3], key = Math.min(u, v) * ids.size + Math.max(u, v), list = sides.get(key);
      if (list) list.push(t); else sides.set(key, [t]);
    }
  }
  const limit = Math.cos(degrees * Math.PI / 180), edge = new Float32Array(count * 3).fill(FAR), bare = new Uint8Array(count), meet = new Map<number, number[]>();
  // Side `s` of a triangle lies across from its corner `s`. Bare sides are noted at both of their ends.
  for (let t = 0; t < count; t += 3) for (let s = 0; s < 3; s++) {
    const i1 = t + (s + 1) % 3, i2 = t + (s + 2) % 3, u = id[i1], v = id[i2], key = Math.min(u, v) * ids.size + Math.max(u, v);
    if (u === v || (sides.get(key) ?? []).some((o) => o !== t && n[o] * n[t] + n[o + 1] * n[t + 1] + n[o + 2] * n[t + 2] > limit)) continue;
    bare[t + s] = 1;
    for (const w of [u, v]) { const list = meet.get(w); if (!list) meet.set(w, [t + s]); else if (list.length < 12) list.push(t + s); }
  }
  // A triangle that only touches a bare side with one corner is near it as well. Without it rust would end in teeth.
  const line = new THREE.Vector3(), from = new THREE.Vector3(), found: number[][] = [];
  for (let t = 0; t < count; t += 3) {
    found.length = 0;
    const add = (side: number) => {
      const o = side - side % 3, s = side % 3;
      from.fromBufferAttribute(p, o + (s + 1) % 3); line.fromBufferAttribute(p, o + (s + 2) % 3).sub(from).normalize();
      const d = [0, 1, 2].map((k) => a.fromBufferAttribute(p, t + k).sub(from).cross(line).length());
      if (!found.some((f) => Math.abs(f[0] - d[0]) + Math.abs(f[1] - d[1]) + Math.abs(f[2] - d[2]) < 2e-3)) found.push(d);
    };
    for (let s = 0; s < 3; s++) if (bare[t + s]) add(t + s);
    if (found.length < 3) for (let k = 0; k < 3; k++) for (const side of meet.get(id[t + k]) ?? []) add(side);
    if (found.length > 3) found.sort((x, y) => x[0] + x[1] + x[2] - y[0] - y[1] - y[2]);
    for (let s = 0; s < Math.min(3, found.length); s++) for (let k = 0; k < 3; k++) edge[(t + k) * 3 + s] = found[s][k];
  }
  geometry.setAttribute("edge", new THREE.BufferAttribute(edge, 3));
  return geometry;
}
