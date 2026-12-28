import { describe, expect, setDefaultTimeout, test } from "bun:test";
import * as THREE from "three";
import { OBB } from "three/addons/math/OBB.js";
import { type BuildingKind, buildings } from "../src/build.ts";
import type { Building, Member } from "../src/crew.ts";
import { type Style, styles } from "../src/styles.ts";
import { plainYard } from "../src/yard.ts";

setDefaultTimeout(60_000);

const kinds = Object.keys(buildings) as BuildingKind[], seeds = [1, 2, 3], slope = (x: number, z: number) => 0.12 * Math.sin(x * 0.7) + 0.05 * z;
/** Distance from a point to the box of a part. */
const away = (p: Member, at: THREE.Vector3) => { const q = at.clone().sub(p.at).applyQuaternion(p.turn.clone().invert()); return Math.hypot(...q.toArray().map((v, i) => Math.max(0, Math.abs(v) - p.half[i]))); };

export const buildingTests = (s: Style) => {
const all = kinds.flatMap((kind) => seeds.map((seed) => ({ name: `${s.id} ${kind} ${seed}`, kind, b: buildings[kind](plainYard(s), { seed, ground: seed === 2 ? slope : undefined }) as Building })));
describe(`buildings of ${s.title}`, () => {
  test("every one of them stands, and no joint bears too much", () => {
    for (const { name, b } of all) {
      const h = b.hold();
      expect(`${name}: ${h.falls.map((i) => b.parts[i].name)}`).toBe(`${name}: `);
      expect(`${name}: ${h.overloaded.map((i) => `${b.joints[i].kind} ${Math.round(h.load[i])}`)}`).toBe(`${name}: `);
      const weight = b.parts.reduce((m, p) => m + p.mass, 0) * 9.81;
      expect(Math.abs(h.ground - weight) / weight).toBeLessThan(0.02);
    }
  });
  test("parts touch where they are joined", () => {
    for (const { name, b } of all) for (const j of b.joints) for (const p of [j.a, j.b]) if (p >= 0) { const d = away(b.parts[p], j.at); if (d > 0.05) throw new Error(`${name}: ${j.kind} of ${b.parts[j.a].name} and ${b.parts[j.b]?.name} is ${d.toFixed(3)} m from ${b.parts[p].name}`); }
  });
  test("a grown person walks through every door", () => {
    for (const { b } of all) (b as { swing?: (open: number) => void }).swing?.(1);
    for (const { name, b } of all) for (const d of b.doors) {
      expect(d.width).toBeGreaterThan(0.8);
      const side = new THREE.Vector3(0, 1, 0).cross(d.way), person = new OBB(new THREE.Vector3(), new THREE.Vector3(0.3, 0.86, 0.15));
      person.rotation.setFromMatrix4(new THREE.Matrix4().makeBasis(side, new THREE.Vector3(0, 1, 0), d.way));
      for (let t = -0.8; t <= 0.7; t += 0.1) {
        person.center.copy(d.at).addScaledVector(d.way, t).add(new THREE.Vector3(0, 0.96, 0));
        for (const p of b.parts) {
          if (p.kind === "container" || p.kind === "stairs") continue;
          const box = new OBB(p.at.clone(), new THREE.Vector3(...p.half)); box.rotation.setFromMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(p.turn));
          if (person.intersectsOBB(box)) throw new Error(`${name}: ${p.name} is in the way at ${t.toFixed(1)} m`);
        }
      }
    }
  });
});
};
