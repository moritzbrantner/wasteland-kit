import { describe, expect, test } from "bun:test";
import * as THREE from "three";
import { drift } from "../src/drift.ts";
import { withEdges } from "../src/edges.ts";
import { weather } from "../src/field.ts";

const block = (w: number, h: number, d: number, x = 0, y = 0, z = 0) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d).translate(x, y, z), new THREE.MeshStandardMaterial());
const group = (...o: THREE.Object3D[]) => new THREE.Group().add(...o);
const top = { x: 0, y: 1, z: 0 };

describe("water", () => {
  // A plate with one bolt halfway up. The bolt is the only iron.
  const plate = weather(group(block(1.6, 2, 0.1, 0, 1, 0)), { cell: 0.05, edges: false, wind: -90, sources: [{ at: { x: 0.2, y: 1.2, z: 0.05 }, iron: 1 }] });
  const at = (x: number, y: number) => plate.read({ x, y, z: 0.05 }, { x: 0, y: 0, z: 1 }).stain;
  test("runs down from the iron and never up or sideways", () => {
    expect(at(0.2, 0.9)).toBeGreaterThan(0.1);
    expect(at(0.2, 1.6)).toBe(0);
    expect(at(-0.4, 0.9)).toBe(0);
  });
  test("leaves less the further it has run", () => {
    expect(at(0.2, 1.05)).toBeGreaterThan(at(0.2, 0.7));
    expect(at(0.2, 0.7)).toBeGreaterThan(at(0.2, 0.2));
  });
  test("stands in a tray and runs off a table", () => {
    const table = weather(group(block(1.2, 0.1, 1.2, 0, 1, 0)), { cell: 0.05, edges: false });
    const rims = [[0, 0.6, 1.2, 0.1], [0, -0.6, 1.2, 0.1], [0.6, 0, 0.1, 1.2], [-0.6, 0, 0.1, 1.2]].map(([x, z, w, d]) => block(w, 0.3, d, x, 1.15, z));
    const tray = weather(group(block(1.2, 0.1, 1.2, 0, 1, 0), ...rims), { cell: 0.05, edges: false });
    expect(tray.read({ x: 0.2, y: 1.05, z: 0.2 }, top).stand).toBe(1);
    expect(table.read({ x: 0.2, y: 1.05, z: 0.2 }, top).stand).toBeLessThan(0.5);
    expect(tray.water.stood).toBeGreaterThan(200);
    expect(table.water.stood).toBe(0);
  });
  test("is neither lost nor made", () => {
    for (const o of [group(block(1, 1, 1, 0, 1, 0), block(3, 0.1, 0.4, 0, 2.2, 0)), group(block(2, 0.1, 2, 0, 1, 0), block(0.1, 0.6, 2, 0.9, 1.3, 0))]) {
      const { fell, left, stood } = weather(o, { cell: 0.06 }).water;
      expect(fell).toBeGreaterThan(100);
      expect(Math.abs(left + stood - fell) / fell).toBeLessThan(0.01);
    }
  });
  test("the sunny side sees the sun, and a roof keeps it out", () => {
    const f = weather(group(block(1, 2, 1, 0, 1, 0), block(3, 0.1, 3, 4, 2, 0), block(0.5, 0.5, 0.5, 4, 0.3, 0)), { cell: 0.07, sun: { toward: 0, height: 50 } });
    expect(f.read({ x: 0.5, y: 1.2, z: 0 }, { x: 1, y: 0, z: 0 }).sun).toBeGreaterThan(0.6);
    expect(f.read({ x: -0.5, y: 1.2, z: 0 }, { x: -1, y: 0, z: 0 }).sun).toBeLessThan(0.05);
    expect(f.read({ x: 4, y: 0.55, z: 0 }, top).sky).toBeLessThan(f.read({ x: 4, y: 2.05, z: 0 }, top).sky);
  });
});

describe("edges", () => {
  test("measure the way to the nearest sharp edge", () => {
    const g = withEdges(new THREE.BoxGeometry(2, 2, 2)), { edge, position } = g.attributes;
    for (let t = 0; t < position.count; t += 3) {
      // At the middle of each triangle of a cube, the diagonal must not count.
      const mid = [0, 1, 2].map((a) => (position.getComponent(t, a) + position.getComponent(t + 1, a) + position.getComponent(t + 2, a)) / 3);
      const far = Math.min(...[0, 1, 2].map((s) => (edge.getComponent(t, s) + edge.getComponent(t + 1, s) + edge.getComponent(t + 2, s)) / 3));
      const flat = mid.filter((v) => Math.abs(Math.abs(v) - 1) > 1e-6);
      expect(far).toBeCloseTo(1 - Math.max(...flat.map(Math.abs)), 5);
    }
  });
  test("the number is the same on both sides of a seam between triangles, so that rust ends in a line and not in teeth", () => {
    // A plate cut into many triangles. Every second one touches the rim with one corner only.
    const g = withEdges(new THREE.PlaneGeometry(2, 1, 20, 10)), { edge, position } = g.attributes, near = (i: number, k: number, u: number) => Math.min(...[0, 1, 2].map((s) => edge.getComponent(i, s) * (1 - u) + edge.getComponent(k, s) * u));
    for (let t = 0; t < position.count; t += 3) for (let c = 0; c < 3; c++) {
      const i = t + c, k = t + (c + 1) % 3, y = 0.5 - (position.getY(i) + position.getY(k)) / 2, x = 1 - Math.abs((position.getX(i) + position.getX(k)) / 2);
      if (y < 0.099 && x > 0.3) expect(near(i, k, 0.5)).toBeCloseTo(y, 5);
    }
  });
  test("a smooth ball has none", () => {
    const { edge } = withEdges(new THREE.SphereGeometry(1, 32, 24)).attributes;
    expect(Math.min(...[0, 300, 600].map((i) => Math.max(edge.getX(i), edge.getY(i), edge.getZ(i))))).toBeGreaterThan(1);
  });
});

describe("drift", () => {
  const wall = (x: number, z: number) => Math.abs(x) < 0.2 && Math.abs(z) < 2 ? 1.6 : undefined;
  const blow = (wind: number, more = {}) => drift({ size: [14, 10], cell: 0.2, wall, bed: 0.06, wind, time: 1, repose: 33, ...more });
  const total = (d: ReturnType<typeof drift>) => d.sand.reduce((a, b) => a + b, 0);
  test("sand is neither lost nor made", () => {
    for (const w of [0, 37, 200]) {
      const d = blow(w), { before, in: came, out } = d.budget;
      expect(came).toBeGreaterThan(5);
      expect(Math.abs(total(d) - (before + came - out)) / total(d)).toBeLessThan(1e-3);
    }
  });
  test("banks up at the wall and not in the open", () => {
    const d = blow(0);
    expect(Math.max(d.depth(-0.5, 0), d.depth(-0.8, 0))).toBeGreaterThan(3 * d.depth(0, 4.2));
    expect(d.depth(1.2, 0)).toBeGreaterThan(1.5 * d.depth(0, 4.2));
  });
  test("turns with the wind", () => {
    // The pattern of one wind is the mirror image of the other.
    const a = blow(0), b = blow(180);
    for (const x of [-3, -1, -0.5, 0.5, 1, 3]) expect(b.depth(-x, 0.3)).toBeCloseTo(a.depth(x, 0.3), 1);
  });
  test("no slope is steeper than the grain can hold", () => {
    for (const repose of [33, 48]) {
      const d = blow(20, { repose, time: 2 }), most = Math.tan(repose * Math.PI / 180) * d.cell + 0.012;
      for (let k = 1; k < d.nz - 1; k++) for (let i = 1; i < d.nx - 1; i++) {
        const c = i + k * d.nx;
        for (const e of [c + 1, c + d.nx]) if (!Number.isFinite(d.wall[c]) && !Number.isFinite(d.wall[e])) expect(Math.abs(d.sand[c] - d.sand[e])).toBeLessThan(most);
      }
    }
  });
  test("buries more the longer it blows", () => {
    expect(blow(0, { time: 2 }).depth(-0.5, 0)).toBeGreaterThan(blow(0, { time: 0.4 }).depth(-0.5, 0));
  });
});
