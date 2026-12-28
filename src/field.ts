// What the weather does to each place of an object, worked out from its shape alone. The object is laid into a grid of
// small cells. Rain falls on it, runs down over it, picks up iron where bare edges and bolts are, and leaves it below.
// Four numbers per cell come out, for the air right beside a surface:
//   stain  iron that water left there
//   stand  water that has no way to run off, or stays long
//   sun    share of the day's light
//   sky    share of the sky that is seen, which also says how sheltered the place is
// It asks nothing of the mesh: no coordinates, no closed surface. Made and sourced pieces are treated alike.
import * as THREE from "three";
import { clamp } from "./noise.ts";

export type Source = { at: THREE.Vector3Like; /** How much iron it gives, 1 for a bolt */ iron: number };
export type FieldOptions = {
  /** Edge of a cell in metres. */
  cell?: number;
  /** Direction the wind blows towards, in plan: degrees, 0 = +X, 90 = +Z. Rain leans with it. */
  wind?: number;
  /** Degrees in plan of the noon sun, and its height. */
  sun?: { toward: number; height: number };
  sources?: Source[];
  /** Level ground below the object. Nothing under it is open. */
  ground?: number;
  /** Look for sharp and open edges and take them as sources too. */
  edges?: boolean;
};
export type Field = {
  cell: number;
  n: [number, number, number];
  min: THREE.Vector3;
  size: THREE.Vector3;
  /** stain, stand, sun, sky as bytes, x fastest, then y, then z. */
  data: Uint8Array;
  solid: Uint8Array;
  /** Water that fell on the object and water that left it, in the same unit. */
  water: { fell: number; left: number; stood: number };
  read(at: THREE.Vector3Like, normal?: THREE.Vector3Like): { stain: number; stand: number; sun: number; sky: number };
};

const every = 30;
const around = Array.from({ length: every }, (_, i) => { const y = 1 - (2 * i + 1) / every, r = Math.sqrt(1 - y * y), a = i * 2.399963; return [r * Math.cos(a), y, r * Math.sin(a)] as const; }).filter((d) => d[1] > -0.35);

/** Visit points on every triangle of a tree, no further apart than `step`. */
export function sweep(root: THREE.Object3D, step: number, visit: (x: number, y: number, z: number) => void) {
  root.updateMatrixWorld(true);
  const home = root.matrixWorld.clone().invert(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), m = new THREE.Matrix4(), one = new THREE.Matrix4();
  root.traverse((o) => {
    const mesh = o as THREE.InstancedMesh;
    if (!mesh.isMesh || o.userData.guide || o.userData.soft) return;
    const p = mesh.geometry.attributes.position, index = mesh.geometry.index, count = index?.count ?? p.count;
    for (let k = 0; k < (mesh.isInstancedMesh ? mesh.count : 1); k++) {
      m.multiplyMatrices(home, mesh.matrixWorld);
      if (mesh.isInstancedMesh) { mesh.getMatrixAt(k, one); m.multiply(one); }
      for (let i = 0; i + 2 < count; i += 3) {
        a.fromBufferAttribute(p, index ? index.getX(i) : i).applyMatrix4(m);
        b.fromBufferAttribute(p, index ? index.getX(i + 1) : i + 1).applyMatrix4(m);
        c.fromBufferAttribute(p, index ? index.getX(i + 2) : i + 2).applyMatrix4(m);
        const steps = Math.max(1, Math.ceil(Math.sqrt(Math.max(a.distanceToSquared(b), b.distanceToSquared(c), c.distanceToSquared(a))) / step));
        for (let u = 0; u <= steps; u++) for (let v = 0; v <= steps - u; v++) {
          const w = steps - u - v;
          visit((a.x * u + b.x * v + c.x * w) / steps, (a.y * u + b.y * v + c.y * w) / steps, (a.z * u + b.z * v + c.z * w) / steps);
        }
      }
    }
  });
}

export function weather(root: THREE.Object3D, options: FieldOptions = {}): Field {
  const { cell = 0.05, wind = 0, sun = { toward: 60, height: 55 }, sources = [], ground = 0, edges = true } = options;
  const box = new THREE.Box3(), at = new THREE.Vector3();
  sweep(root, 1e3, (x, y, z) => { box.expandByPoint(at.set(x, y, z)); });
  if (box.isEmpty()) throw new Error("There is nothing to weather");
  box.expandByScalar(cell * 2.5);
  const min = box.min.clone(), n = [0, 1, 2].map((a) => Math.max(4, Math.ceil((box.max.getComponent(a) - min.getComponent(a)) / cell))) as [number, number, number], [nx, ny, nz] = n, total = nx * ny * nz;
  if (total > 24e6) throw new Error(`${total} cells are too many. Use larger cells than ${cell} m`);
  const solid = new Uint8Array(total), up = nx, back = nx * ny;
  const place = (x: number, y: number, z: number) => {
    const i = Math.floor((x - min.x) / cell), j = Math.floor((y - min.y) / cell), k = Math.floor((z - min.z) / cell);
    return i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz ? -1 : i + up * j + back * k;
  };
  sweep(root, cell * 0.8, (x, y, z) => { const c = place(x, y, z); if (c >= 0) solid[c] = 1; });
  // The ground carries water away and hides the sky.
  const floor = Math.floor((ground - min.y) / cell);

  // Air that touches a surface. Everything below happens there.
  const skin: number[] = [], isSkin = new Uint8Array(total);
  for (let k = 1; k < nz - 1; k++) for (let j = Math.max(1, floor); j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const c = i + up * j + back * k;
    if (solid[c]) continue;
    if (solid[c - 1] || solid[c + 1] || solid[c - up] || solid[c + up] || solid[c - back] || solid[c + back]) { skin.push(c); isSkin[c] = 1; }
  }
  const open = (c: number, dx: number, dy: number, dz: number, far: number) => {
    let x = (c % nx) + 0.5, y = (Math.floor(c / up) % ny) + 0.5, z = Math.floor(c / back) + 0.5;
    for (let t = 0; t < far; t++) {
      x += dx; y += dy; z += dz;
      if (y < floor) return false;
      if (x < 0 || y < 0 || z < 0 || x >= nx || y >= ny || z >= nz) return true;
      if (solid[(x | 0) + up * (y | 0) + back * (z | 0)]) return false;
    }
    return true;
  };
  const reach = Math.ceil(6 / cell), lean = 0.22, wx = Math.cos(wind * Math.PI / 180), wz = Math.sin(wind * Math.PI / 180);
  const day = [-60, -30, 0, 30, 60].map((h) => { const a = (sun.toward + h * 1.4) * Math.PI / 180, e = Math.asin(Math.sin(sun.height * Math.PI / 180) * Math.cos(h * Math.PI / 180)); return [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)] as const; });
  const data = new Uint8Array(total * 4), water = new Float32Array(total), iron = new Float32Array(total), stain = new Float32Array(total), stand = new Float32Array(total);
  let fell = 0, left = 0, stood = 0;
  for (const c of skin) {
    // The surface looks away from its solid neighbours.
    let nX = 0, nY = 0, nZ = 0;
    if (solid[c - 1]) nX++; if (solid[c + 1]) nX--; if (solid[c - up]) nY++; if (solid[c + up]) nY--; if (solid[c - back]) nZ++; if (solid[c + back]) nZ--;
    let seen = 0, all = 0, lit = 0, most = 0;
    const l = Math.hypot(nX, nY, nZ) || 1;
    for (const [dx, dy, dz] of around) { const w = Math.max(0.15, (dx * nX + dy * nY + dz * nZ) / l); all += w; if (open(c, dx, dy, dz, reach)) seen += w; }
    for (const [dx, dy, dz] of day) { const w = Math.max(0, (dx * nX + dy * nY + dz * nZ) / l); most += 0.55; if (w > 0 && open(c, dx, dy, dz, reach)) lit += w; }
    data[c * 4 + 2] = clamp(lit / most) * 255;
    data[c * 4 + 3] = clamp(seen / all) * 255;
    // Rain comes from above and leans with the wind. On a wall only the leaning part lands.
    const falls = open(c, -wx * lean, 1, -wz * lean, reach) ? (solid[c - up] ? 1 : lean * Math.max(0, -(nX * wx + nZ * wz) / l)) : 0;
    water[c] = falls;
    fell += falls;
  }

  // Iron: what the caller names, and every edge the shape itself has.
  const give = (x: number, y: number, z: number, amount: number) => {
    const c = place(x, y, z);
    if (c < 0) return;
    for (const d of [0, 1, -1, up, -up, back, -back]) if (isSkin[c + d]) iron[c + d] = Math.max(iron[c + d], amount);
  };
  for (const s of sources) give(s.at.x, s.at.y, s.at.z, s.iron);
  if (edges) for (const [x, y, z, w] of sharp(root, cell)) give(x, y, z, w);

  // Water goes down one layer at a time. On a level part it first finds the nearest rim.
  const far = new Int32Array(total).fill(-1);
  const sides = [1, -1, back, -back], carried = new Float32Array(total);
  const byLayer: number[][] = Array.from({ length: ny }, () => []);
  for (const c of skin) byLayer[Math.floor(c / up) % ny].push(c);
  const deposit = 1 - Math.exp(-cell / 0.55);
  for (let j = ny - 2; j >= 1; j--) {
    const layer = byLayer[j], beds = layer.filter((c) => solid[c - up]);
    // Distance to a place where the floor ends, over the floor of this layer.
    let front: number[] = [];
    for (const c of beds) for (const d of sides) { const e = c + d; if (!solid[e] && !solid[e - up]) { far[c] = 1; front.push(c); break; } }
    const order = [...front];
    while (front.length) {
      const next: number[] = [];
      for (const c of front) for (const d of sides) { const e = c + d; if (isSkin[e] && solid[e - up] && far[e] < 0) { far[e] = far[c] + 1; next.push(e); order.push(e); } }
      front = next;
    }
    for (const c of beds) if (far[c] < 0) {
      // No rim to run over: it stands here until it dries.
      stand[c] = Math.max(stand[c], water[c] > 0 ? 1 : 0);
      stain[c] += (carried[c] + iron[c] * Math.min(1, water[c]) * 0.5) * 1.2;
      stood += water[c];
    }
    for (let q = order.length - 1; q >= 0; q--) {
      const c = order[q], w = water[c];
      if (!w) continue;
      stand[c] = Math.max(stand[c], clamp(Math.log1p(w) * 0.16 + (far[c] * cell - 0.25) * 0.22) * Math.min(1, w));
      const load = carried[c] + iron[c] * Math.min(1, w) * 0.35, drop = load * deposit;
      stain[c] += drop * 1.6;
      const to: number[] = [];
      // Over the rim it goes down the side of what it stood on.
      for (const d of sides) { const e = c + d; if (solid[e]) continue; if (!solid[e - up]) { if (far[c] === 1) to.push(e - up); } else if (far[e] >= 0 && far[e] < far[c]) to.push(e); }
      if (!to.length) { left += w; continue; }
      for (const e of to) { if (isSkin[e]) { water[e] += w / to.length; carried[e] += (load - drop) / to.length; } else drip(e, w / to.length, (load - drop) / to.length); }
    }
    for (const c of layer) {
      const w = water[c];
      if (!w || solid[c - up]) continue;
      fall(c, w, carried[c] + iron[c] * Math.min(1, w));
    }
  }
  function fall(c: number, w: number, load: number) {
    // Along a wall some iron stays on every step. A free drop takes all of it down.
    const drop = load * deposit;
    stain[c] += drop * 2.2;
    drip(c - up, w, load - drop);
  }
  /** Hand water to a cell, or let it drop until it meets a surface or the ground. */
  function drip(e: number, w: number, load: number) {
    let j = Math.floor(e / up) % ny;
    if (j < Math.max(1, floor) || solid[e]) { left += w; return; }
    if (!isSkin[e]) {
      // A thread of water finds a wall again if it is one cell away, or else it falls free and splashes.
      const near = sides.map((d) => e + d).find((q) => isSkin[q] && !solid[q - up]);
      if (near !== undefined) e = near;
      else {
        while (!isSkin[e]) { e -= up; if (--j < Math.max(1, floor)) { left += w; return; } }
        left += w * 0.4; w *= 0.6; load *= 0.5;
      }
    }
    water[e] += w;
    carried[e] += load;
  }
  for (const c of skin) {
    data[c * 4] = clamp(1 - Math.exp(-stain[c] * 1.5)) * 255;
    data[c * 4 + 1] = clamp(stand[c]) * 255;
  }
  // Solid cells and the first layer of free air take the mean of the skin beside them, so that blending finds no black.
  for (let pass = 0; pass < 2; pass++) {
    const known = pass ? new Uint8Array(isSkin) : isSkin, sum = [0, 0, 0, 0];
    if (pass) for (let c = 0; c < total; c++) if (!known[c] && data[c * 4 + 3]) known[c] = 1;
    const fill: [number, number[]][] = [];
    for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
      const c = i + up * j + back * k;
      if (known[c]) continue;
      let m = 0;
      sum.fill(0);
      for (const d of [1, -1, up, -up, back, -back]) if (known[c + d]) { m++; for (let s = 0; s < 4; s++) sum[s] += data[(c + d) * 4 + s]; }
      if (m) fill.push([c, sum.map((v) => Math.max(1, v / m))]);
    }
    for (const [c, v] of fill) data.set(v, c * 4);
  }
  const size = new THREE.Vector3(nx, ny, nz).multiplyScalar(cell);
  return {
    cell, n, min, size, data, solid, water: { fell, left, stood },
    read({ x, y, z }, normal = { x: 0, y: 0, z: 0 }) {
      const c = place(x + normal.x * cell * 1.1, y + normal.y * cell * 1.1, z + normal.z * cell * 1.1), v = (s: number) => c < 0 ? 0 : data[c * 4 + s] / 255;
      return { stain: v(0), stand: v(1), sun: v(2), sky: v(3) };
    },
  };
}

/** Points along open edges and edges sharper than about 50 degrees, with how much iron they bare. */
export function* sharp(root: THREE.Object3D, step: number): Generator<[number, number, number, number]> {
  root.updateMatrixWorld(true);
  const home = root.matrixWorld.clone().invert(), found: [THREE.BufferGeometry, THREE.Matrix4][] = [];
  root.traverse((o) => {
    const mesh = o as THREE.InstancedMesh, m = [mesh.material].flat()[0];
    if (!mesh.isMesh || o.userData.guide || (m?.userData.rusts ?? 1) <= 0) return;
    const own = new THREE.Matrix4().multiplyMatrices(home, mesh.matrixWorld);
    if (!mesh.isInstancedMesh) found.push([mesh.geometry, own]);
    else for (let i = 0; i < mesh.count; i++) { const one = new THREE.Matrix4(); mesh.getMatrixAt(i, one); found.push([mesh.geometry, one.premultiply(own)]); }
  });
  const cache = new Map<THREE.BufferGeometry, Float32Array>(), a = new THREE.Vector3(), b = new THREE.Vector3();
  for (const [geometry, matrix] of found) {
    let lines = cache.get(geometry);
    if (!lines) cache.set(geometry, lines = new THREE.EdgesGeometry(geometry, 50).attributes.position.array as Float32Array);
    for (let i = 0; i < lines.length; i += 6) {
      a.fromArray(lines, i).applyMatrix4(matrix);
      b.fromArray(lines, i + 3).applyMatrix4(matrix);
      const steps = Math.max(1, Math.ceil(a.distanceTo(b) / step));
      // Not every stretch of an edge has lost its paint.
      for (let s = 0; s <= steps; s++) { a.lerp(b, s ? 1 / (steps - s + 1) : 0); const h = Math.abs(Math.sin(a.x * 12.9898 + a.y * 78.233 + a.z * 37.719) * 43758.5453) % 1; if (h > 0.72) yield [a.x, a.y, a.z, (h - 0.6) * 1.3]; }
    }
  }
}

/** The field as a picture a shader can look up. */
export function fieldTexture(field: Field): THREE.Data3DTexture {
  const texture = new THREE.Data3DTexture(field.data as Uint8Array<ArrayBuffer>, ...field.n);
  texture.format = THREE.RGBAFormat;
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  return texture;
}
