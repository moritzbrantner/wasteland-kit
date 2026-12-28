import { describe, expect, test } from "bun:test";
import * as THREE from "three";
import { fall, hold, type Joint, type Part } from "../src/hold.ts";

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), up = V(0, 1, 0), G = 9.81;
const part = (mass: number, w: number, h: number, d: number, x: number, y: number, z = 0): Part => ({ mass, half: [w / 2, h / 2, d / 2], at: V(x, y, z), turn: new THREE.Quaternion() });
/** A post stands a little in the ground: held at its foot and again below. */
const dug = (a: number, x: number, z = 0): Joint[] => [{ a, b: -1, kind: "ground", at: V(x, 0, z) }, { a, b: -1, kind: "ground", at: V(x, -0.5, z) }];
const table = () => {
  const parts = [part(20, 0.1, 2.5, 0.1, -1, 0.75), part(20, 0.1, 2.5, 0.1, 1, 0.75), part(60, 2.4, 0.1, 0.1, 0, 2.05)];
  const joints: Joint[] = [...dug(0, -1), ...dug(1, 1), { a: 2, b: 0, kind: "tie", at: V(-1, 2, 0) }, { a: 2, b: 1, kind: "tie", at: V(1, 2, 0) }];
  return { parts, joints };
};

describe("what holds what", () => {
  test("two posts share a beam, and the ground carries all of it", () => {
    const { parts, joints } = table(), h = hold(parts, joints);
    expect(h.stands).toBe(true);
    expect(h.load[4]).toBeCloseTo(30 * G, -1);
    expect(h.load[5]).toBeCloseTo(30 * G, -1);
    expect(h.ground / (100 * G)).toBeCloseTo(1, 2);
  });
  test("a load off the middle leans on the nearer post", () => {
    const { parts, joints } = table();
    parts[2].at.x = 0.5;
    const h = hold(parts, joints);
    expect(h.load[5] / h.load[4]).toBeGreaterThan(2.5);
    expect(h.load[5] / h.load[4]).toBeLessThan(3.5);
  });
  test("a part without a joint falls, and only that part", () => {
    const { parts, joints } = table();
    parts.push(part(5, 0.3, 0.3, 0.3, 0, 3));
    expect(hold(parts, joints).falls).toEqual([3]);
  });
  test("a board that rests past its balance tips", () => {
    const lay = (x: number) => hold([part(200, 1, 1, 1, 0, 0.5), part(10, 2, 0.05, 0.4, x, 1.025)], [...[-0.5, 0.5].flatMap((q): Joint[] => [{ a: 0, b: -1, kind: "ground", at: V(q, 0, -0.4) }, { a: 0, b: -1, kind: "ground", at: V(q, 0, 0.4) }]), ...[-0.5, 0.5].flatMap((q): Joint[] => [{ a: 1, b: 0, kind: "rest", at: V(q, 1, -0.2), up }, { a: 1, b: 0, kind: "rest", at: V(q, 1, 0.2), up }])]);
    expect(lay(0.3).stands).toBe(true);
    expect(lay(0.7).falls).toEqual([1]);
  });
  test("a thing at rest slides off a steep slope and stays on a flat one", () => {
    const on = (degrees: number) => {
      const a = degrees * Math.PI / 180, n = V(-Math.sin(a), Math.cos(a), 0), turn = new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), a), foot = [-0.3, 0.3].flatMap((x) => [-0.3, 0.3].map((z) => V(x, -0.05, z).applyQuaternion(turn)));
      return hold([{ mass: 10, half: [0.3, 0.05, 0.3], at: V(0, 0, 0), turn }], foot.map((at): Joint => ({ a: 0, b: -1, kind: "rest", at, up: n }))).stands;
    };
    expect(on(10)).toBe(true);
    expect(on(25)).toBe(true);
    expect(on(40)).toBe(false);
  });
  test("too much weight is named", () => {
    const { parts, joints } = table();
    parts[2].mass = 1500;
    expect(hold(parts, joints).overloaded).toEqual([4, 5]);
  });
});

describe("how it comes down", () => {
  test("what stands does not move", () => {
    const { parts, joints } = table(), f = fall(parts, joints, { seconds: 2 }), at = V(0, 0, 0), turn = new THREE.Quaternion();
    parts.forEach((p, i) => { f.pose(i, 2, at, turn); expect(at.distanceTo(p.at)).toBeLessThan(0.02); });
    expect(f.broke.every((t) => t === Infinity)).toBe(true);
  });
  test("without a post the beam swings down and the other post stands", () => {
    const { parts, joints } = table(), f = fall(parts, joints, { without: [0], seconds: 4 }), at = V(0, 0, 0), turn = new THREE.Quaternion();
    f.pose(2, 4, at, turn);
    expect(at.y).toBeLessThan(1.6);
    expect(at.y).toBeGreaterThan(0);
    f.pose(1, 4, at, turn);
    expect(at.distanceTo(parts[1].at)).toBeLessThan(0.08);
  });
  test("a dropped box ends on the ground and lies still", () => {
    const f = fall([part(12, 0.6, 0.4, 0.5, 0, 2)], [], { seconds: 4 }), a = V(0, 0, 0), b = V(0, 0, 0), turn = new THREE.Quaternion();
    f.pose(0, 0.5, a, turn);
    expect(a.y).toBeCloseTo(2 - G / 2 * 0.25, 1);
    f.pose(0, 3.5, a, turn); f.pose(0, 4, b, turn);
    expect(a.distanceTo(b)).toBeLessThan(0.02);
    expect(b.y).toBeGreaterThan(0.15); expect(b.y).toBeLessThan(0.36);
  });
});
