// Pressed sheet: a flat outline, cut into small cells and laid over a curved surface. Normals come from the surface
// itself, so a panel shades smoothly however it was cut, and it can be dented or crushed afterwards.
import * as THREE from "three";

export type P2 = [number, number];
export type Surface = (u: number, v: number) => THREE.Vector3;

/** The part of a closed outline on the side of a line where `side` is not negative. */
export function clip(outline: P2[], side: (p: P2) => number): P2[] {
  const out: P2[] = [];
  outline.forEach((a, i) => {
    const b = outline[(i + 1) % outline.length], da = side(a), db = side(b);
    if (da >= 0) out.push(a);
    if ((da > 0 && db < 0) || (da < 0 && db > 0)) { const t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  });
  return out.filter((p, i) => { const q = out[(i + 1) % out.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-5; });
}
export const band = (outline: P2[], low: number, high: number, axis: 0 | 1 = 0) => clip(clip(outline, (p) => p[axis] - low), (p) => high - p[axis]);
export const area = (o: P2[]) => o.reduce((s, a, i) => { const b = o[(i + 1) % o.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2;
export const circle = (x: number, y: number, r: number, sides = 24): P2[] => Array.from({ length: sides }, (_, i) => [x + Math.cos(i / sides * Math.PI * 2) * r, y + Math.sin(i / sides * Math.PI * 2) * r]);
export const rect = (x0: number, y0: number, x1: number, y1: number, r = 0, steps = 3): P2[] => {
  if (!r) return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const out: P2[] = [];
  for (const [cx, cy, a] of [[x1 - r, y0 + r, -90], [x1 - r, y1 - r, 0], [x0 + r, y1 - r, 90], [x0 + r, y0 + r, 180]]) for (let i = 0; i <= steps; i++) { const t = (a + i / steps * 90) * Math.PI / 180; out.push([cx + Math.cos(t) * r, cy + Math.sin(t) * r]); }
  return out;
};

export type SheetOptions = {
  holes?: P2[][];
  /** Metres of sheet; the back lies this far behind the front. */
  thick?: number;
  cell?: number;
  /** Turn the front to the other side. */
  flip?: boolean;
  /** Metres that one repeat of the finish covers. */
  tile?: number;
  /** Leave the back and the rim out, for sheet nobody can see behind. */
  front?: boolean;
};
export function sheet(outline: P2[], at: Surface, options: SheetOptions = {}): THREE.BufferGeometry {
  const { holes = [], thick = 0.012, cell = 0.07, flip = false, tile = 1, front = false } = options;
  const position: number[] = [], normal: number[] = [], uv: number[] = [];
  const turned = (o: P2[], way: number) => (Math.sign(area(o)) === way ? o : [...o].reverse()), rim = turned(outline, 1), cuts = holes.map((h) => turned(h, -1));
  const known = new Map<string, { p: THREE.Vector3; n: THREE.Vector3 }>(), e = 2e-3;
  const spot = ([u, v]: P2) => {
    const key = `${Math.round(u * 1e5)},${Math.round(v * 1e5)}`;
    let s = known.get(key);
    if (!s) {
      const n = at(u + e, v).sub(at(u - e, v)).cross(at(u, v + e).sub(at(u, v - e))).normalize();
      if (flip) n.negate();
      known.set(key, s = { p: at(u, v), n });
    }
    return s;
  };
  const corner = (p: THREE.Vector3, n: THREE.Vector3, q: P2) => { position.push(p.x, p.y, p.z); normal.push(n.x, n.y, n.z); uv.push(q[0] / tile, q[1] / tile); };
  const back = new THREE.Vector3(), behind = new THREE.Vector3();
  const flat = [...rim, ...cuts.flat()].map(([x, y]) => new THREE.Vector2(x, y));
  const faces = THREE.ShapeUtils.triangulateShape(rim.map(([x, y]) => new THREE.Vector2(x, y)), cuts.map((h) => h.map(([x, y]) => new THREE.Vector2(x, y))));
  for (const face of faces) {
    let strip: P2[] = face.map((i) => [flat[i].x, flat[i].y]);
    if (area(strip) < 0) strip.reverse();
    const u0 = Math.floor(Math.min(...strip.map((p) => p[0])) / cell), u1 = Math.ceil(Math.max(...strip.map((p) => p[0])) / cell);
    for (let i = u0; i < u1; i++) {
      const column = band(strip, i * cell, (i + 1) * cell);
      if (column.length < 3) continue;
      const v0 = Math.floor(Math.min(...column.map((p) => p[1])) / cell), v1 = Math.ceil(Math.max(...column.map((p) => p[1])) / cell);
      for (let j = v0; j < v1; j++) {
        const piece = band(column, j * cell, (j + 1) * cell, 1);
        if (piece.length < 3 || Math.abs(area(piece)) < 1e-8) continue;
        for (let k = 1; k + 1 < piece.length; k++) {
          const three = [piece[0], piece[k], piece[k + 1]];
          if (Math.abs(area(three)) < 1e-9) continue;
          for (const q of flip ? [three[0], three[2], three[1]] : three) { const s = spot(q); corner(s.p, s.n, q); }
          if (!front) for (const q of flip ? three : [three[0], three[2], three[1]]) { const s = spot(q); corner(behind.copy(s.p).addScaledVector(s.n, -thick), back.copy(s.n).negate(), q); }
        }
      }
    }
  }
  // The cut edge joins front and back.
  if (!front) for (const loop of [rim, ...cuts]) loop.forEach((a, i) => {
    const b = loop[(i + 1) % loop.length], stops = new Set([0, 1]);
    for (const axis of [0, 1] as const) { const d = b[axis] - a[axis]; if (Math.abs(d) > 1e-6) for (let g = Math.ceil(Math.min(a[axis], b[axis]) / cell); g * cell < Math.max(a[axis], b[axis]); g++) stops.add(Math.min(1, Math.max(0, (g * cell - a[axis]) / d))); }
    const ts = [...stops].sort((x, y) => x - y);
    for (let k = 1; k < ts.length; k++) {
      if (ts[k] - ts[k - 1] < 1e-6) continue;
      const p0: P2 = [a[0] + (b[0] - a[0]) * ts[k - 1], a[1] + (b[1] - a[1]) * ts[k - 1]], p1: P2 = [a[0] + (b[0] - a[0]) * ts[k], a[1] + (b[1] - a[1]) * ts[k]], s0 = spot(p0), s1 = spot(p1);
      const f0 = s0.p, f1 = s1.p, b0 = f0.clone().addScaledVector(s0.n, -thick), b1 = f1.clone().addScaledVector(s1.n, -thick), out = f1.clone().sub(f0).cross(s0.n).normalize();
      if (flip) out.negate();
      const quad = flip ? [f0, b1, f1, f0, b0, b1] : [f0, f1, b1, f0, b1, b0];
      // Counter-clockwise seen from outside the rim.
      const facing = new THREE.Vector3().subVectors(quad[1], quad[0]).cross(new THREE.Vector3().subVectors(quad[2], quad[0]));
      if (facing.dot(out) < 0) { [quad[1], quad[2]] = [quad[2], quad[1]]; [quad[4], quad[5]] = [quad[5], quad[4]]; }
      quad.forEach((q) => corner(q, out, q === f0 || q === b0 ? p0 : p1));
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  return geometry;
}

/** Carry a cross-section along a path. The section's first number goes sideways, its second along `up`. */
export function carry(section: P2[], path: THREE.Vector3[], up: THREE.Vector3 | ((i: number) => THREE.Vector3), tile = 1, closed = true): THREE.BufferGeometry {
  const position: number[] = [], uv: number[] = [], m = section.length, along = [0];
  for (let i = 1; i < path.length; i++) along.push(along[i - 1] + path[i].distanceTo(path[i - 1]));
  const around = [0];
  for (let i = 1; i <= m; i++) around.push(around[i - 1] + Math.hypot(section[i % m][0] - section[i - 1][0], section[i % m][1] - section[i - 1][1]));
  const rings = path.map((p, i) => {
    const way = path[Math.min(i + 1, path.length - 1)].clone().sub(path[Math.max(0, i - 1)]).normalize(), side = way.clone().cross(typeof up === "function" ? up(i) : up).normalize(), high = side.clone().cross(way);
    return section.map(([a, b]) => p.clone().addScaledVector(side, a).addScaledVector(high, b));
  });
  for (let i = 1; i < rings.length; i++) for (let j = 0; j < m; j++) {
    const k = (j + 1) % m, quad = [[i - 1, j], [i, j], [i, j + 1], [i - 1, j], [i, j + 1], [i - 1, j + 1]];
    if (!closed && k === 0) continue;
    for (const [r, s] of quad) { const p = rings[r][s % m]; position.push(p.x, p.y, p.z); uv.push(around[s] / tile, along[r] / tile); }
  }
  if (closed) for (const [ring, back] of [[rings[0], false], [rings.at(-1)!, true]] as const) for (const face of THREE.ShapeUtils.triangulateShape(section.map(([x, y]) => new THREE.Vector2(x, y)), [])) for (const j of back === area(section) > 0 ? [...face].reverse() : face) { const p = ring[j]; position.push(p.x, p.y, p.z); uv.push(section[j][0] / tile, section[j][1] / tile); }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  if (area(section) < 0) for (let i = 0; i < position.length / 9; i++) flipFace(geometry, i);
  geometry.computeVertexNormals();
  return geometry;
}
function flipFace(geometry: THREE.BufferGeometry, face: number) {
  for (const { array, itemSize } of Object.values(geometry.attributes)) for (let c = 0; c < itemSize; c++) { const a = (face * 3 + 1) * itemSize + c, b = (face * 3 + 2) * itemSize + c, t = array[a]; array[a] = array[b]; array[b] = t; }
}

/** A change of shape: where each point of space goes. */
export type Bend = (p: THREE.Vector3) => THREE.Vector3;
/** Bend everything under `root`, in the root's own frame. Normals follow from how the space around each point is stretched. */
export function bend(root: THREE.Object3D, shape: Bend) {
  root.updateMatrixWorld(true);
  const home = root.matrixWorld.clone().invert(), e = 1e-3, p = new THREE.Vector3(), n = new THREE.Vector3(), q = new THREE.Vector3();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || (mesh as THREE.InstancedMesh).isInstancedMesh) return;
    const to = new THREE.Matrix4().multiplyMatrices(home, mesh.matrixWorld), from = to.clone().invert(), turn = new THREE.Matrix3().getNormalMatrix(to), back = new THREE.Matrix3().getNormalMatrix(from), geometry = mesh.geometry.clone(), { position, normal } = geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i).applyMatrix4(to);
      n.fromBufferAttribute(normal, i).applyMatrix3(turn).normalize();
      const t = q.set(Math.abs(n.y) < 0.8 ? 0 : 1, Math.abs(n.y) < 0.8 ? 1 : 0, 0).cross(n).normalize().clone(), b = n.clone().cross(t), at = shape(p.clone());
      const dt = shape(p.clone().addScaledVector(t, e)).sub(shape(p.clone().addScaledVector(t, -e))), db = shape(p.clone().addScaledVector(b, e)).sub(shape(p.clone().addScaledVector(b, -e)));
      at.applyMatrix4(from);
      position.setXYZ(i, at.x, at.y, at.z);
      const next = dt.cross(db);
      if (next.lengthSq() > 1e-16) { next.normalize().applyMatrix3(back).normalize(); normal.setXYZ(i, next.x, next.y, next.z); }
    }
    // The copy still knows the size it had before.
    geometry.boundingBox = geometry.boundingSphere = null;
    mesh.geometry = geometry;
  });
  return root;
}
/** Blows that push the sheet in: each has a place, a direction and a depth, and spreads as far as `reach`. */
export function dents(blows: { at: THREE.Vector3; way: THREE.Vector3; depth: number; reach: number }[]): Bend {
  return (p) => {
    let x = 0, y = 0, z = 0;
    for (const { at, way, depth, reach } of blows) {
      const d2 = p.distanceToSquared(at) / (reach * reach);
      if (d2 > 4) continue;
      const w = depth * Math.exp(-d2 * 2.2);
      x += way.x * w; y += way.y * w; z += way.z * w;
    }
    return p.set(p.x + x, p.y + y, p.z + z);
  };
}
