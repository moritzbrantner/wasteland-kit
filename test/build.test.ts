import { describe, expect, setDefaultTimeout, test } from "bun:test";
import * as THREE from "three";
import { hut } from "../src/build.ts";
import { styles } from "../src/styles.ts";
import { plainYard } from "../src/yard.ts";

setDefaultTimeout(60_000);

describe("a hut", () => {
  test("nothing is used that the pile does not have", () => {
    const pile = { sheet: 9, plank: 6, door: 1, sign: 0, tyre: 1 };
    for (const s of styles) { const b = hut(plainYard(s), { seed: 4, pile }); for (const [k, n] of Object.entries(pile)) expect(b.used[k as "sheet"] ?? 0).toBeLessThanOrEqual(n); expect(b.missing.sheet).toBeGreaterThan(0); expect(b.hold().stands).toBe(true); }
  });
  test("without a post something comes down, and the rest stays", () => {
    const b = hut(plainYard(styles[0]), { seed: 1 }), post = b.parts.findIndex((p) => p.name.startsWith("post")), f = b.without([post], 1.5), at = new THREE.Vector3(), q = new THREE.Quaternion();
    let moved = 0, stayed = 0;
    b.parts.forEach((p, i) => { if (i === post) return; f.pose(i, 1.5, at, q); expect(Number.isFinite(at.y)).toBe(true); if (at.distanceTo(p.at) > 0.03) moved++; else stayed++; });
    expect(moved).toBeGreaterThan(0); expect(stayed).toBeGreaterThan(0);
  });
  test("one seed, one building", () => {
    const [a, b, c] = [5, 5, 6].map((seed) => hut(plainYard(styles[1]), { seed }));
    expect(a.parts.map((p) => [p.name, ...p.at.toArray()])).toEqual(b.parts.map((p) => [p.name, ...p.at.toArray()]));
    expect(a.parts.length === c.parts.length && a.parts.every((p, i) => p.at.equals(c.parts[i].at))).toBe(false);
  });
});
