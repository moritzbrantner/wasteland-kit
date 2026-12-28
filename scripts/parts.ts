// Pack the kit's raw material into one archive that `kit.config.ts` pins: the photographed finishes, one piece per
// style, and the sourced finds. Run it only when one of them changes.
//   python3 scripts/finishes.py .kit/finishes && bun scripts/props.ts && bun scripts/parts.ts .kit/wasteland-parts.tar
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { defineKit, fuse, measure, readGlb, reduce, type MadePiece } from "@moritzbrantner/asset-kit-core";
import { buildKit } from "@moritzbrantner/asset-kit-core/build";
import sharp from "sharp";
import * as THREE from "three";
import { styles } from "../src/styles.ts";
import { props } from "./props.ts";

const out = resolve(process.argv[2] ?? ".kit/wasteland-parts.tar"), finishes = resolve(".kit/finishes"), index = await Bun.file(join(finishes, "finishes.json")).json() as { name: string; photograph: string; from: string }[];
/** A picture of the kit, at most `edge` pixels wide. A normal map keeps its full colour, because its colour is a direction. */
const jpg = async (from: string | Uint8Array, normal: boolean, edge = 1024) => new Uint8Array(await sharp(from).resize(edge, edge, { fit: "inside", withoutEnlargement: true }).jpeg({ mozjpeg: !normal, quality: 72, chromaSubsampling: normal ? "4:4:4" : "4:2:0" }).toBuffer());
const texture = async (slug: string, kind: string) => {
  const map = new THREE.Texture();
  map.name = `${slug}-${kind}`; map.wrapS = map.wrapT = THREE.RepeatWrapping;
  if (kind === "color") map.colorSpace = THREE.SRGBColorSpace;
  map.userData.image = { bytes: await jpg(join(finishes, `${slug}-${kind}.jpg`), kind === "normal", kind === "orm" ? 512 : 1024), mimeType: "image/jpeg" };
  return map;
};
const made = new Map<string, Promise<THREE.MeshStandardMaterial>>();
const finish = (name: string) => {
  let m = made.get(name);
  if (!m) made.set(name, m = (async () => { const [map, normalMap, orm] = await Promise.all(["color", "normal", "orm"].map((k) => texture(name, k))); return new THREE.MeshStandardMaterial({ name, map, normalMap, roughnessMap: orm, metalnessMap: orm, aoMap: orm, metalness: 1, roughness: 1 }); })());
  return m;
};
const pieces: MadePiece[] = [];
for (const style of styles) {
  const book = new THREE.Group(), names = [...new Set([...Object.values(style.use), "rust", style.grain.finish, style.bed, ...(style.id === "dustbowl" ? ["ripples", "gravel"] : [])])];
  book.name = `finishes-${style.id}`;
  for (const [i, name] of names.entries()) { const swatch = new THREE.Mesh(new THREE.SphereGeometry(0.4, 24, 14), await finish(name)); swatch.name = name; swatch.position.set((i % 6) - 2.5, 0.45 + Math.floor(i / 6), 0); book.add(swatch); }
  const photographs = Object.fromEntries(index.filter((f) => names.includes(f.name)).map((f) => [f.name, `${f.from}: ${f.photograph}`]));
  pieces.push({ key: book.name, title: `${style.title} finishes`, family: "Finishes", model: book, separate: true, collision: "none", license: "CC0-1.0", credit: "Photographs by ambientCG and Poly Haven", data: { use: style.use, photographs } });
}
/** Models that come in two states side by side: keep the old one. */
const only: Record<string, RegExp> = { exterior_aircon_unit: /rusted/, metal_trash_can: /rust/ };
for (const { id, key, title } of props) {
  const { scene } = await readGlb(new Uint8Array(await Bun.file(`.kit/props/${id}.glb`).arrayBuffer())), { authors } = await Bun.file(`.kit/props/${id}.json`).json() as { authors: string[] };
  const pick = only[id];
  if (pick) { const drop: THREE.Object3D[] = []; scene.traverse((o) => { if ((o as THREE.Mesh).isMesh && !pick.test(o.name) && !pick.test(o.parent?.name ?? "")) drop.push(o); }); for (const o of drop) o.removeFromParent(); }
  // What stands lower than a table gets half the pixels. That is still finer than the wrecks beside it.
  const edge = Math.max(...new THREE.Box3().setFromObject(scene).getSize(new THREE.Vector3()).toArray()) < 1.25 ? 512 : 1024;
  const shrunk = new Map<THREE.Texture, THREE.Texture>();
  const meshes: THREE.Mesh[] = [];
  scene.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
  for (const mesh of meshes) {
    const m = mesh.material as THREE.MeshStandardMaterial;
    for (const slot of ["map", "normalMap", "roughnessMap", "metalnessMap", "aoMap", "emissiveMap"] as const) {
      const t = m[slot];
      if (!t || (t.userData.packed)) continue;
      let next = shrunk.get(t);
      if (!next) { const image = t.userData.image as { bytes: Uint8Array; mimeType: string }; next = t; next.userData.image = { bytes: await jpg(image.bytes, slot === "normalMap", edge), mimeType: "image/jpeg" }; next.userData.packed = true; shrunk.set(t, next); }
      m[slot] = next;
    }
    m.name ||= key;
    for (const name of Object.keys(mesh.geometry.attributes)) if (!["position", "normal", "uv"].includes(name)) mesh.geometry.deleteAttribute(name);
  }
  let model: THREE.Object3D = fuse(scene);
  const { triangles } = measure(model);
  if (triangles > 10_000) model = await reduce(model, 10_000 / triangles, 0.004);
  const { min, max } = measure(model).bounds, whole = new THREE.Group();
  model.position.set(-(min[0] + max[0]) / 2, -min[1], -(min[2] + max[2]) / 2);
  whole.add(model);
  const size = max.map((v, i) => v - min[i]), box = { min: [-size[0] / 2, 0, -size[2] / 2], max: [size[0] / 2, size[1], size[2] / 2] };
  pieces.push({ key: `find-${key}`, title, family: "Finds", model: whole, collision: { boxes: [box] }, reduce: [{ share: 0.35, distance: 12 }, { share: 0.1, distance: 40 }], license: "CC0-1.0", credit: `${authors.join(" and ")}, Poly Haven`, data: { page: `https://polyhaven.com/a/${id}` } });
  console.log(key, triangles, measure(model).triangles, size.map((v) => v.toFixed(2)).join(" x "));
}
const root = resolve(".kit/parts");
await rm(root, { recursive: true, force: true });
await mkdir(root, { recursive: true });
await buildKit(defineKit({ name: "wasteland-parts", title: "Wasteland parts", budget: { triangles: 100_000, materials: 30, megabytes: 120 }, pieces: async () => pieces }), root);
await writeFile(out, Bun.spawnSync(["tar", "--sort=name", "--mtime=2026-01-01", "--owner=0", "--group=0", "-cf", "-", "-C", join(root, "dist/kit"), "."]).stdout);
console.log(`${pieces.length} pieces`, new Bun.CryptoHasher("sha256").update(await Bun.file(out).arrayBuffer()).digest("hex"));
