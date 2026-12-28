import { describe, expect, setDefaultTimeout, test } from "bun:test";
import * as THREE from "three";
import { bodies, bodyPlan, Shell } from "../src/body.ts";
import { bend, carry, dents, rect, sheet } from "../src/sheet.ts";
import { styles } from "../src/styles.ts";
import { buildWreck, layOut, stripOrder } from "../src/wreck.ts";
import { plainYard } from "../src/yard.ts";

setDefaultTimeout(60_000);

const yard = plainYard(styles[0]), V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const volume = (g: THREE.BufferGeometry) => {
  const { position: p } = g.attributes, a = V(0, 0, 0), b = V(0, 0, 0), c = V(0, 0, 0), ix = g.index;
  let v = 0;
  for (let i = 0; i < (ix?.count ?? p.count); i += 3) { const at = (k: number) => ix ? ix.getX(i + k) : i + k; v += a.fromBufferAttribute(p, at(0)).dot(b.fromBufferAttribute(p, at(1)).cross(c.fromBufferAttribute(p, at(2)))) / 6; }
  return v;
};
const roles = (o: THREE.Object3D) => { const found = new Set<string>(); o.traverse((m) => { if ((m as THREE.Mesh).isMesh) found.add(((m as THREE.Mesh).material as THREE.Material).name); }); return found; };
const boxOf = (o: THREE.Object3D) => new THREE.Box3().setFromObject(o);

describe("sheet", () => {
  test("is closed and faces out, whichever way it is laid", () => {
    // Volume of a closed skin is area times thickness. A hole or a face turned inside out would change it.
    for (const flip of [false, true]) {
      const g = sheet(rect(0, 0, 1, 0.8), (u, v) => V(u, v, 0), { thick: 0.02, cell: 0.13, flip, holes: [rect(0.3, 0.3, 0.6, 0.5)] });
      expect(volume(g)).toBeCloseTo((0.8 - 0.06) * 0.02, 5);
    }
  });
  test("a carried section faces out in either sense", () => {
    const path = [V(0, 0, 0), V(0, 0, 1), V(0, 0, 2)], square: [number, number][] = [[-0.1, -0.1], [0.1, -0.1], [0.1, 0.1], [-0.1, 0.1]];
    expect(volume(carry(square, path, V(0, 1, 0)))).toBeCloseTo(0.08, 5);
    expect(volume(carry([...square].reverse(), path, V(0, 1, 0)))).toBeCloseTo(0.08, 5);
  });
  test("a dent goes in where the blow falls and nowhere else", () => {
    const mesh = new THREE.Mesh(sheet(rect(-1, -1, 1, 1), (u, v) => V(u, v, 0), { cell: 0.1 })), root = new THREE.Group().add(mesh);
    bend(root, dents([{ at: V(0, 0, 0), way: V(0, 0, -1), depth: 0.1, reach: 0.3 }]));
    const { position: p, normal: n } = mesh.geometry.attributes;
    let deep = 0;
    for (let i = 0; i < p.count; i++) { deep = Math.min(deep, p.getZ(i)); if (Math.hypot(p.getX(i), p.getY(i)) > 0.7) expect(p.getZ(i)).toBeGreaterThan(-0.0121); expect(Math.hypot(n.getX(i), n.getY(i), n.getZ(i))).toBeCloseTo(1, 3); }
    expect(deep).toBeLessThan(-0.095);
  });
});

describe("vehicles", () => {
  for (const plan of bodies) test(`${plan.title}: the parts make up its weight, and it stands on its wheels`, () => {
    const w = buildWreck(yard, plan, { flat: false, dents: 0 });
    expect(Math.abs(w.parts.reduce((s, p) => s + p.mass, 0) - plan.mass)).toBeLessThan(plan.mass * 0.01);
    expect(new Set(w.parts.map((p) => p.id)).size).toBe(w.parts.length);
    expect(Math.abs(boxOf(w.object).min.y)).toBeLessThan(0.02);
    for (const p of w.parts) for (const n of p.needs) expect(w.parts.some((q) => q.id === n)).toBe(true);
  });
  test("the corner between flank and roof meets both", () => {
    for (const plan of bodies) {
      const shell = new Shell(plan), bow = shell.bow(1);
      for (let s = 0.3; s < shell.length - 0.3; s += 0.21) {
        const roof = shell.across(s, plan.half), edge = bow(s, 0), low = bow(s, 1);
        expect(edge.distanceTo(roof)).toBeLessThan(0.012);
        expect(low.distanceTo(shell.flank(1)(low.x, low.y))).toBeLessThan(1e-6);
      }
    }
  });
  test("nothing comes off before what holds it", () => {
    const { parts } = buildWreck(yard, bodyPlan("saloon"));
    for (const seed of [1, 2, 3, 4, 5]) {
      const order = stripOrder(parts.map((p) => ({ ...p, weight: p.mass, fixed: p.kind === "frame" })), seed), place = new Map(order.map((id, i) => [id, i]));
      for (const p of parts) for (const n of p.needs) if (place.has(p.id)) expect(place.get(n)!).toBeLessThan(place.get(p.id)!);
    }
  });
  test("what is taken lies beside the car, apart from the rest", () => {
    const w = buildWreck(yard, bodyPlan("saloon"), { strip: 1 }), out = layOut(w);
    expect(w.loot.size).toBeGreaterThan(20);
    expect(w.parts.filter((p) => p.state === "taken").length).toBe(w.loot.size);
    const boxes = out.children.map(boxOf), body = boxOf(w.object);
    boxes.forEach((a, i) => {
      expect(Math.abs(a.min.y)).toBeLessThan(0.01);
      expect(a.intersectsBox(body)).toBe(false);
      for (const b of boxes.slice(i + 1)) expect(a.clone().expandByScalar(-0.005).intersectsBox(b)).toBe(false);
    });
  });
  test("fire takes glass, rubber and cloth and leaves the iron", () => {
    const w = buildWreck(yard, bodyPlan("van"), { burnt: true }), left = roles(w.object);
    for (const r of ["glass", "rubber", "leather", "plastic", "cloth"]) expect(left.has(r)).toBe(false);
    expect(left.has("paint")).toBe(true);
    for (const p of w.parts) if (p.kind === "glass") expect(p.state).toBe("burnt");
  });
  test("the press takes height and leaves width", () => {
    const plain = buildWreck(yard, bodyPlan("saloon"), { dents: 0 }), half = buildWreck(yard, bodyPlan("saloon"), { crush: 0.5, dents: 0 }), full = buildWreck(yard, bodyPlan("saloon"), { crush: 1, dents: 0 });
    expect(half.height).toBeLessThan(plain.height - 0.1);
    expect(full.height).toBeLessThan(half.height - 0.1);
    expect(boxOf(full.object).getSize(V(0, 0, 0)).z).toBeGreaterThanOrEqual(boxOf(plain.object).getSize(V(0, 0, 0)).z - 0.05);
  });
  test("one seed gives one wreck", () => {
    const a = buildWreck(yard, bodyPlan("pickup"), { seed: 9, strip: 0.5 }), b = buildWreck(yard, bodyPlan("pickup"), { seed: 9, strip: 0.5 }), c = buildWreck(yard, bodyPlan("pickup"), { seed: 10, strip: 0.5 });
    expect(boxOf(a.object)).toEqual(boxOf(b.object));
    expect([...a.loot.keys()]).toEqual([...b.loot.keys()]);
    expect([...a.loot.keys()]).not.toEqual([...c.loot.keys()]);
  });
});
