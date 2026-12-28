// The files a game loads, read back from the built kit. They have to hold what the systems promise.
import { beforeAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { existsSync } from "node:fs";
import { join } from "node:path";
import * as THREE from "three";
import { type Collision, type KitManifest, readGlb } from "@moritzbrantner/asset-kit-core";

setDefaultTimeout(120_000);
const root = join(import.meta.dir, "../dist/kit"), built = existsSync(join(root, "kit.json"));
type File = { scene: THREE.Group; clips: THREE.AnimationClip[] };

/** `bun run check` builds the kit first. Only a quick `bun test` on a desk may go without these. */
if (!built && process.env.CI) throw new Error("dist/kit is missing: build the kit before testing its files");
describe.if(built)("files of the kit", () => {
  let kit: KitManifest, made: KitManifest["pieces"];
  const read = async (path: string): Promise<File> => {
    // Pictures lie beside the models. Here only the shapes count.
    const { NodeIO } = await import("@gltf-transform/core"), { ALL_EXTENSIONS } = await import("@gltf-transform/extensions"), io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
    return readGlb(await io.writeBinary(await io.read(join(root, path))));
  };
  beforeAll(async () => { kit = await Bun.file(join(root, "kit.json")).json(); made = kit.pieces.filter((p) => p.origin.kind === "made"); });

  test("every kind of thing is there in every wasteland", () => {
    for (const style of ["dustbowl", "ironfrost", "drowned", "saltpan"]) for (const name of ["hut", "tower", "gate", "house", "wall-a", "wall-b", "container", "drum"]) expect(made.some((p) => p.key === `${style}-${name}`)).toBe(true);
    for (const family of ["Wrecks", "Loot", "Buildings", "Machines", "Scrap", "Skyline"]) expect(made.filter((p) => p.family === family).length).toBeGreaterThan(4);
  });

  test("each piece is one material and what is clear or glows", async () => {
    for (const p of made) expect(p.files[0].materials).toBeLessThanOrEqual(4);
  });

  test("coarse levels keep the outline of the finest one", async () => {
    for (const p of made) {
      const views = await Promise.all(p.files.map(async (f) => ({ f, scene: (await read(f.path)).scene }))), full = shadows(views[0].scene, 48);
      for (const { f, scene } of views.slice(1)) {
        expect(f.distance!).toBeGreaterThan(0);
        const less = shadows(scene, 48, views[0].scene);
        // A cell counts as kept if the other outline fills it or one beside it. Edges fall into this cell or the next by chance.
        full.forEach((a, side) => { const b = less[side], kept = near(a, b, 48), true_ = near(b, a, 48); if (Math.min(kept, true_) < 0.88) throw new Error(`${p.key} ${f.level}: ${Math.round(kept * 100)} percent of its outline is left, ${Math.round(true_ * 100)} percent was there before`); });
      }
    }
  });

  test("collision shapes are far simpler than what they stand for", () => {
    for (const { key, collision } of made) if (typeof collision === "object" && "mesh" in collision) expect([key, collision.mesh.triangles.length < 6000]).toEqual([key, true]);
    expect(Bun.file(join(root, "kit.json")).size).toBeLessThan(12e6);
  });

  test("a person still walks through the doors of the exported shapes", () => {
    let doors = 0;
    for (const p of made.filter((q) => q.family === "Buildings" && !q.key.endsWith("gate"))) for (const d of (p.data as { doors: { at: number[]; way: number[]; width: number }[] }).doors) {
      doors++;
      const triangles = solid(p.collision), way = new THREE.Vector3(...d.way), side = new THREE.Vector3(0, 1, 0).cross(way), ray = new THREE.Ray(), hit = new THREE.Vector3();
      // Straight lines through the opening at the height of knees, chest and head, half a body to each side.
      for (const h of [0.5, 1.1, 1.65]) for (const s of [-0.28, 0, 0.28]) {
        ray.set(new THREE.Vector3(...d.at).addScaledVector(way, -0.7).addScaledVector(side, s).add(new THREE.Vector3(0, h, 0)), way);
        for (const t of triangles) if (ray.intersectTriangle(t.a, t.b, t.c, false, hit) && hit.distanceTo(ray.origin) < 1.1) throw new Error(`${p.key}: something stands in the door, ${h} m up and ${s} m to the side`);
      }
    }
    expect(doors).toBeGreaterThan(7);
  });

  test("clips move the exported machines", async () => {
    const machines = made.filter((p) => p.family === "Machines" || p.key.endsWith("gate"));
    expect(machines.length).toBeGreaterThan(11);
    for (const p of machines) {
      const { scene, clips } = await read(p.files[0].path);
      expect(clips.length).toBe(1);
      const mixer = new THREE.AnimationMixer(scene), before = positions(scene);
      mixer.clipAction(clips[0]).play(); mixer.setTime(clips[0].duration * 0.37);
      const after = positions(scene);
      expect(Math.max(...before.map((v, i) => v.distanceTo(after[i])))).toBeGreaterThan(0.02);
    }
  });

  test("wrecks say what is left on them, and a stripped one is lighter", () => {
    type Part = { id: string; mass: number; state: string; needs: string[] };
    const left = (key: string) => (made.find((p) => p.key === key)!.data as { parts: Part[] }).parts.filter((q) => q.state === "on").reduce((m, q) => m + q.mass, 0);
    expect(left("ironfrost-saloon-stripped")).toBeLessThan(left("dustbowl-saloon-parked") * 0.8);
    for (const p of made.filter((q) => q.family === "Wrecks")) { const { parts } = p.data as { parts: Part[] }; for (const q of parts) if (q.state === "taken") for (const n of q.needs) expect([p.key, n, parts.find((r) => r.id === n)?.state]).not.toEqual([p.key, n, "on"]); }
  });
});

function positions(scene: THREE.Object3D) { const out: THREE.Vector3[] = []; scene.updateMatrixWorld(true); scene.traverse((o) => { out.push(new THREE.Vector3(1, 0.5, 0.25).applyMatrix4(o.matrixWorld)); }); return out; }
function solid(c: Collision): THREE.Triangle[] {
  if (c === "none" || !("mesh" in c)) return [];
  const v = c.mesh.vertices.map((p) => new THREE.Vector3(...p));
  return c.mesh.triangles.map(([i, j, k]) => new THREE.Triangle(v[i], v[j], v[k]));
}
/** What covers the ground, the front and the side, on a grid of n by n. */
/** Share of the cells of `a` that `b` fills too, there or beside it. */
function near(a: Uint8Array, b: Uint8Array, n: number) {
  let all = 0, same = 0;
  a.forEach((v, i) => {
    if (!v) return;
    all++;
    const x = i % n, y = (i - x) / n;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (x + dx >= 0 && x + dx < n && y + dy >= 0 && y + dy < n && b[(y + dy) * n + x + dx]) { same++; return; }
  });
  return same / all;
}
function shadows(scene: THREE.Object3D, n: number, frame = scene) {
  const box = new THREE.Box3().setFromObject(frame), size = box.getSize(new THREE.Vector3()), cell = Math.max(size.x, size.y, size.z) / n * 1.0001, out = [[0, 1], [0, 2], [1, 2]].map(() => new Uint8Array(n * n)), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), p = new THREE.Vector3();
  const step = cell / 1.5;
  scene.updateMatrixWorld(true);
  scene.traverse((o) => {
    const m = o as THREE.Mesh; if (!m.isMesh) return;
    const { position } = m.geometry.attributes, index = m.geometry.index!;
    for (let i = 0; i < index.count; i += 3) {
      a.fromBufferAttribute(position, index.getX(i)).applyMatrix4(m.matrixWorld); b.fromBufferAttribute(position, index.getX(i + 1)).applyMatrix4(m.matrixWorld); c.fromBufferAttribute(position, index.getX(i + 2)).applyMatrix4(m.matrixWorld);
      const k = Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / step) || 1;
      for (let u = 0; u <= k; u++) for (let v = 0; v <= k - u; v++) {
        p.copy(a).multiplyScalar(1 - (u + v) / k).addScaledVector(b, u / k).addScaledVector(c, v / k).sub(box.min);
        const q = p.toArray().map((t) => Math.min(n - 1, Math.max(0, Math.floor(t / cell))));
        out[0][q[0] + q[1] * n] = 1; out[1][q[0] + q[2] * n] = 1; out[2][q[1] + q[2] * n] = 1;
      }
    }
  });
  return out;
}
