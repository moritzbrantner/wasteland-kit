// The yard: what every part is cut from. Finishes come by role, colour comes with the part, and texture coordinates are
// in metres, so a finish has the same grain on a bolt and on a wall. The shapes come from steampunk-kit's shop.ts.
import * as THREE from "three";
import { toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";
import type { Look } from "./decay.ts";
import { withEdges } from "./edges.ts";
import { type Role, roles, span, type Style } from "./styles.ts";

export type Tint = THREE.ColorRepresentation;
export type Finisher = (role: Role) => THREE.Material;
/** Roles that a part colours itself. All others are the colour of their photograph. */
const tinted = new Set<Role>(["paint", "cloth", "plastic"]);

export class Yard {
  constructor(readonly finish: Finisher, readonly style: Style) {}

  mesh(geometry: THREE.BufferGeometry, role: Role, tint?: Tint) {
    // In the photographs wood grain runs along the first coordinate. In a part it runs along the longest side.
    if (role === "timber") along(geometry);
    const mesh = new THREE.Mesh(paint(geometry, tint ?? (tinted.has(role) ? "#b9ad94" : "#ffffff")), this.finish(role));
    mesh.name = role;
    return mesh;
  }

  /** A block with its edges taken off, because no real edge is sharp and the bevel is what catches the light. */
  box(width: number, height: number, depth: number, role: Role, at: [number, number, number] = [0, 0, 0], tint?: Tint, bevel = Math.min(Math.min(width, height, depth) * 0.12, 0.012)) {
    const half = [width / 2, height / 2, depth / 2], tile = span[role];
    const position: number[] = [], normal: number[] = [], uv: number[] = [];
    // The corner point on the face of one axis, for a corner given by its three signs.
    const point = (axis: number, sign: number[]) => half.map((h, i) => sign[i] * (i === axis ? h : h - bevel));
    const face = (points: number[][], way: number[]) => {
      const long = Math.hypot(...way), n = way.map((v) => v / long), a = points[0], ab = points[1].map((v, i) => v - a[i]), ac = points[2].map((v, i) => v - a[i]);
      const turn = (ab[1] * ac[2] - ab[2] * ac[1]) * n[0] + (ab[2] * ac[0] - ab[0] * ac[2]) * n[1] + (ab[0] * ac[1] - ab[1] * ac[0]) * n[2];
      const loop = turn > 0 ? points : [...points].reverse();
      const flat = n.map(Math.abs), major = flat.indexOf(Math.max(...flat));
      for (let i = 1; i + 1 < loop.length; i++) for (const p of [loop[0], loop[i], loop[i + 1]]) {
        position.push(...p);
        normal.push(...n);
        uv.push((major === 0 ? p[2] : p[0]) / tile, (major === 1 ? p[2] : p[1]) / tile);
      }
    };
    for (let axis = 0; axis < 3; axis++) for (const s of [-1, 1]) {
      const [b, c] = [(axis + 1) % 3, (axis + 2) % 3], corner = (x: number, y: number) => { const sign = [0, 0, 0]; sign[axis] = s; sign[b] = x; sign[c] = y; return sign; };
      const way = [0, 0, 0];
      way[axis] = s;
      face([corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)].map((k) => point(axis, k)), way);
      // One bevel runs along each pair of faces. Take each pair once.
      for (const t of [-1, 1]) {
        const lean = [0, 0, 0];
        lean[axis] = s;
        lean[b] = t;
        face([point(axis, corner(t, -1)), point(axis, corner(t, 1)), point(b, corner(t, 1)), point(b, corner(t, -1))], lean);
      }
    }
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) face([0, 1, 2].map((axis) => point(axis, [x, y, z])), [x, y, z]);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    const mesh = this.mesh(geometry, role, tint);
    mesh.position.fromArray(at);
    return mesh;
  }

  /** A round bar between two points. */
  rod(from: THREE.Vector3Like, to: THREE.Vector3Like, radius: number, role: Role, tint?: Tint, sides = 10, end = radius) {
    const a = new THREE.Vector3().copy(from), way = new THREE.Vector3().copy(to).sub(a), length = way.length();
    const geometry = new THREE.CylinderGeometry(end, radius, length, sides).translate(0, length / 2, 0);
    const { uv } = geometry.attributes, tile = span[role], round = Math.max(1, Math.round((Math.PI * 2 * radius) / tile * 2));
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * round, (uv.getY(i) * length) / tile);
    const mesh = this.mesh(geometry, role, tint);
    mesh.position.copy(a);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.normalize());
    return mesh;
  }

  /** Turned stock: a profile of [radius, height] pairs round the vertical axis, with crisp corners. */
  turned(profile: [number, number][], role: Role, tint?: Tint, sides = 20) {
    const position: number[] = [], normal: number[] = [], uv: number[] = [], index: number[] = [];
    const tile = span[role];
    let along = 0;
    for (let i = 1; i < profile.length; i++) {
      const [r0, y0] = profile[i - 1], [r1, y1] = profile[i], length = Math.hypot(r1 - r0, y1 - y0);
      if (!length) continue;
      const nr = (y1 - y0) / length, ny = -(r1 - r0) / length, first = position.length / 3;
      const round = Math.max(1, Math.round((Math.PI * 2 * Math.max(r0, r1)) / tile));
      for (const [r, y, v] of [[r0, y0, along], [r1, y1, along + length]]) for (let j = 0; j <= sides; j++) {
        const a = (j / sides) * Math.PI * 2, s = Math.sin(a), c = Math.cos(a);
        position.push(r * s, y, r * c);
        normal.push(nr * s, ny, nr * c);
        uv.push((j / sides) * round, v / tile);
      }
      for (let j = 0; j < sides; j++) {
        const a = first + j, b = a + sides + 1;
        if (r0 > 1e-6) index.push(a, a + 1, b + 1);
        if (r1 > 1e-6) index.push(a, b + 1, b);
      }
      along += length;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    geometry.setIndex(index);
    return this.mesh(geometry, role, tint);
  }

  /** A flat plate cut along a shape in the XY plane, centred on Z. */
  plate(shape: THREE.Shape, thickness: number, role: Role, tint?: Tint, curveSegments = 8) {
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false, curveSegments });
    geometry.translate(0, 0, -thickness / 2).clearGroups();
    const { uv } = geometry.attributes;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / span[role], uv.getY(i) / span[role]);
    return this.mesh(toCreasedNormals(geometry, 0.6), role, tint);
  }

  at<T extends THREE.Object3D>(object: T, x: number, y: number, z: number) { object.position.set(x, y, z); return object; }
  sphere(at: THREE.Vector3Like, radius: number, role: Role, tint?: Tint) { return this.at(this.mesh(new THREE.SphereGeometry(radius, 16, 10), role, tint), at.x, at.y, at.z); }

  /** Bolt heads: six-sided, with a washer. `facing` is where they look. */
  bolts(points: { at: THREE.Vector3Like; facing: THREE.Vector3Like }[], size = 0.011, role: Role = "steel") {
    head ??= boltHead();
    const mesh = new THREE.InstancedMesh(head, this.finish(role), points.length), turn = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), scale = new THREE.Vector3(size, size, size), way = new THREE.Vector3();
    mesh.name = "bolts";
    points.forEach((p, i) => mesh.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3().copy(p.at), turn.setFromUnitVectors(up, way.copy(p.facing).normalize()), scale)));
    return mesh;
  }

  /** A bent bar or pipe along points, with rounded corners. */
  pipe(points: THREE.Vector3Like[], radius: number, role: Role, tint?: Tint, options: { sides?: number; smooth?: number; closed?: boolean } = {}) {
    const { sides = 8, smooth = 4, closed = false } = options, curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3().copy(p)), closed, "centripetal"), length = curve.getLength(), steps = Math.max(2, (points.length - 1) * smooth);
    const geometry = new THREE.TubeGeometry(curve, steps, radius, sides, closed), { uv } = geometry.attributes, tile = span[role], round = Math.max(1, Math.round(Math.PI * 2 * radius / tile * 2));
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i) * round, uv.getX(i) * length / tile);
    return this.mesh(geometry, role, tint);
  }
}
function along(geometry: THREE.BufferGeometry) {
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox!, size = max.clone().sub(min), { position: p, uv, normal: n } = geometry.attributes, long = size.y >= size.x && size.y >= size.z ? 1 : size.x >= size.z ? 0 : 2;
  if (!uv) return;
  for (let i = 0; i < p.count; i++) {
    // Where the long side runs along the second coordinate, turn the picture.
    const major = Math.abs(n.getX(i)) > Math.abs(n.getZ(i)) && Math.abs(n.getX(i)) >= Math.abs(n.getY(i)) ? 0 : Math.abs(n.getY(i)) > Math.abs(n.getZ(i)) ? 1 : 2;
    if (long === (major === 1 ? 2 : 1)) uv.setXY(i, uv.getY(i), uv.getX(i));
  }
}
let head: THREE.BufferGeometry | undefined;
function boltHead() {
  const hex = new THREE.CylinderGeometry(0.95, 1, 0.75, 6).toNonIndexed().translate(0, 0.5, 0), ring = new THREE.CylinderGeometry(1.7, 1.75, 0.18, 10).toNonIndexed().translate(0, 0.06, 0), result = new THREE.BufferGeometry();
  for (const name of ["position", "normal", "uv"]) result.setAttribute(name, new THREE.BufferAttribute(Float32Array.from([...hex.attributes[name].array, ...ring.attributes[name].array]), hex.attributes[name].itemSize));
  return paint(result, "#ffffff");
}

/** Give every corner a colour. */
export function paint(geometry: THREE.BufferGeometry, tint: Tint) {
  const c = new THREE.Color(tint), count = geometry.attributes.position.count, color = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) color.set([c.r, c.g, c.b], i * 3);
  geometry.setAttribute("color", new THREE.BufferAttribute(color, 3));
  return geometry;
}

/** Finishes of plain colours, for tests and for any caller without photographs. Materials are marked with how they rust. */
export function plainYard(style: Style) {
  const made = new Map<Role, THREE.MeshStandardMaterial>();
  return new Yard((role) => {
    let material = made.get(role);
    if (!material) {
      made.set(role, material = new THREE.MeshStandardMaterial({ name: role, color: roles[role], roughness: 0.7, vertexColors: true }));
      material.userData = { role, rusts: ["paint", "zinc", "steel", "iron", "chrome"].includes(role) ? 1 : 0 };
    }
    return material;
  }, style);
}

/** Give a finished object of a plain yard the weathered materials of a look, and its meshes what those need. */
export function dress<T extends THREE.Object3D>(root: T, look: Look): T {
  root.updateMatrixWorld(true);
  const home = root.matrixWorld.clone().invert(), still = new THREE.Matrix4(), edged = new Map<THREE.BufferGeometry, THREE.BufferGeometry>();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || o.userData.guide) return;
    const role = (mesh.material as THREE.Material).userData.role as Role | undefined, own = new THREE.Matrix4().multiplyMatrices(home, mesh.matrixWorld), rest = same(own, still) ? undefined : own;
    if (role === undefined) return;
    mesh.material = look.finish(role, rest);
    if (role === "glass" || role === "lamp" || role === "ice") return;
    let next = edged.get(mesh.geometry);
    if (!next) edged.set(mesh.geometry, next = withEdges(mesh.geometry));
    mesh.geometry = next;
  });
  return root;
}
const same = (a: THREE.Matrix4, b: THREE.Matrix4) => a.elements.every((v, i) => Math.abs(v - b.elements[i]) < 1e-6);
