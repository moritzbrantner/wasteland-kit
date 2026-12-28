import { describe, expect, test } from "bun:test";
import * as THREE from "three";
import { land, obstacles } from "../src/land.ts";
import { highrise } from "../src/skyline.ts";
import { styles } from "../src/styles.ts";
import { plainYard } from "../src/yard.ts";

const block = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d).translate(x, y, z), new THREE.MeshStandardMaterial());

describe("land", () => {
  test("only what reaches the ground stops the sand", () => {
    const at = obstacles([new THREE.Group().add(block(1, 1.4, 1, 0, 0.7, 0), block(2, 0.2, 2, 5, 1.8, 0))], () => 0, 0.25);
    expect(at(0, 0.45)).toBeGreaterThan(1.1);
    expect(at(5, 0.9)).toBeUndefined();
  });
  test("a wreck is buried on the side the wind comes from, and the mesh says what the drift says", () => {
    const o = new THREE.Group().add(block(1.6, 1.2, 4, 0, 0.6, 0)), l = land(styles[0], undefined, { size: [16, 14], wind: 0, objects: [o], bed: 0.1, dunes: 0, reach: 60, time: 1.2 });
    const beside = Math.max(l.depth(-1.2, 0), l.depth(-1.5, 0)), open = l.depth(0, 5.5);
    expect(beside).toBeGreaterThan(open * 2);
    const p = ((l.object.children[0] as THREE.Mesh).geometry).attributes.position;
    for (let i = 0; i < 3000; i += 37) expect(p.getY(i)).toBeCloseTo(l.height(p.getX(i), p.getZ(i)), 4);
  });
  test("a ruin has no floor without a floor below it", () => {
    const g = highrise(plainYard(styles[0]), { seed: 4, floors: 12, ruin: 0.6 }), floors = g.children.filter((c) => { const b = new THREE.Box3().setFromObject(c), s = b.getSize(new THREE.Vector3()); return s.y < 0.4 && s.x > 3 && s.z > 5; }).map((c) => new THREE.Box3().setFromObject(c));
    expect(floors.length).toBeGreaterThan(40);
    for (const f of floors) { const m = f.getCenter(new THREE.Vector3()); if (m.y < 4) continue; expect(floors.some((q) => Math.abs(q.max.y - f.max.y + 3.5) < 0.01 && q.containsPoint(m.clone().setY(q.max.y - 0.1)))).toBe(true); }
  });
});
