// Turn the systems' pieces into files. Each piece is built, joined, thinned to its budget, weathered and unwrapped here,
// then a browser draws the decay shader into its atlas (`bake-page.ts`). The result is one plain material a piece.
//   bun scripts/bake.ts              all pieces that are missing in .kit/levels or were made by older code
//   bun scripts/bake.ts --missing    only those that are missing
//   bun scripts/bake.ts wall pump    only pieces whose key contains one of the words
//   bun scripts/bake.ts --shapes hut only collision and data of these, the pictures stay
//   bun scripts/bake.ts --pack       put what is there into .kit/wasteland-pieces.tar
// One process and one browser, one piece after the other: a piece needs a gigabyte or more while it is drawn. Each is
// written when it is done, so a run that was stopped goes on where it was.
// Run it only when a system or the list of pieces changes. The archive is pinned in `kit.sources.ts`.
import { existsSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { defineKit, fuse, type MadePiece, measure, readGlb, reduce, writeGlb } from "@moritzbrantner/asset-kit-core";
import { buildKit } from "@moritzbrantner/asset-kit-core/build";
import sharp from "sharp";
import * as THREE from "three";
import * as atlas from "watlas";
import { parts } from "../kit.sources.ts";
import { withEdges } from "../src/edges.ts";
import { weather } from "../src/field.ts";
import { bare, type Role } from "../src/styles.ts";
import { type Entry, entries } from "./pieces.ts";
import { thin } from "./thin.ts";

const out = resolve(".kit/levels"), words = process.argv.slice(2).filter((a) => !a.startsWith("--"));
sharp.cache(false);
await mkdir(out, { recursive: true });
// `asset-kit build` has fetched the finishes before.
const sources = join(resolve(".kit/sources"), `parts-${parts.sha256.slice(0, 12)}`), finishes = await Bun.file(join(sources, "kit.json")).json() as { pieces: { key: string; files: { path: string }[] }[] };

/** Coarser levels: the distance in metres from which each serves, and what it may be off by there, about a pixel. The bars of a
 * pylon and the wires are thinner than that and would all go, so they lose less. A small thing is off by at most a fiftieth of its size. */
const levelsOf = (e: Entry) => (e.family === "Skyline" ? [{ distance: 220, error: e.key.includes("highrise") ? 0.15 : e.key.includes("pylon") ? 0.03 : 0.012 }] : [{ distance: 14, error: 0.01 }, { distance: 40, error: 0.03 }]);
type Prepared = { entry: Entry; tree: THREE.Object3D; size: number; meshes: { mesh: THREE.Mesh; role: Role; flat: THREE.BufferGeometry; count: number; use: Uint32Array; uv: Float32Array }[]; bin: ArrayBuffer; job: object; density: number };
/** Build a piece and join what moves together. */
async function start(entry: Entry) {
  const made = await entry.make();
  made.object.updateMatrixWorld(true);
  const whole = fuse(made.object, made.moving ?? []), size = new THREE.Box3().setFromObject(whole).getSize(new THREE.Vector3()).length();
  // First what cannot be seen anyway. Then what the budget asks for.
  let tree = await reduce(whole, 0.02, Math.min(0.0012 / size, 0.0006));
  const slim = measure(tree).triangles;
  if (slim > entry.triangles) tree = await reduce(tree, entry.triangles / slim, 0.012 / size);
  const levels = [tree];
  for (const { error } of levelsOf(entry)) {
    // The bars of the far city are thinned one by one. Joined first, many of them would be dropped as loose bits.
    const less = await thin(entry.family === "Skyline" ? made.object : whole, Math.min(error, size * 0.02));
    levels.push(entry.family === "Skyline" ? fuse(less) : less);
  }
  return { made, levels, field: weather(tree, { wind: entry.age.wind ?? 20, cell: entry.cell }) };
}
/** Unwrap one level and gather what its drawing needs. */
async function prepare(entry: Entry, tree: THREE.Object3D, field: ReturnType<typeof weather>, edge: number): Promise<Prepared> {
  const meshes: Prepared["meshes"] = [], home = tree.matrixWorld.clone().invert();
  tree.updateMatrixWorld(true);
  tree.traverse((o) => { const mesh = o as THREE.Mesh; if (!mesh.isMesh) return; const role = (mesh.material as THREE.Material).userData.role as Role; if (bare.has(role)) return; meshes.push({ mesh, role, flat: withEdges(mesh.geometry), count: 0, use: new Uint32Array(), uv: new Float32Array() }); });
  await atlas.Initialize();
  const a = new (atlas.Atlas as unknown as { new(): atlas.Atlas })();
  for (const { flat } of meshes) a.addMesh({ vertexPositionData: flat.attributes.position.array as Float32Array, vertexCount: flat.attributes.position.count, vertexPositionStride: 12, vertexNormalData: flat.attributes.normal.array as Float32Array, vertexNormalStride: 12 });
  a.computeCharts({ maxCost: 5, normalDeviationWeight: 1.2, normalSeamWeight: 2, straightnessWeight: 3, roundnessWeight: 0.02, maxIterations: 1 });
  let area = 0;
  const p = new THREE.Vector3(), q = new THREE.Vector3(), r = new THREE.Vector3();
  for (const { flat } of meshes) { const { position } = flat.attributes; for (let i = 0; i < position.count; i += 3) area += q.fromBufferAttribute(position, i + 1).sub(p.fromBufferAttribute(position, i)).cross(r.fromBufferAttribute(position, i + 2).sub(p)).length() / 2; }
  let density = Math.sqrt(edge ** 2 * 0.62 / area);
  for (let turn = 0; ; turn++) {
    a.packCharts({ resolution: edge, texelsPerUnit: density, padding: 2, bilinear: true, rotateCharts: true, rotateChartsToAxis: true });
    if (a.atlasCount <= 1 && a.width <= edge && a.height <= edge) break;
    if (turn > 40) throw new Error(`${entry.key} does not fit its atlas`);
    density *= 0.965;
  }
  meshes.forEach((m, i) => {
    const u = a.getMesh(i), index = new Uint32Array(u.indexCount);
    u.getIndexArray(index);
    m.count = index.length; m.use = new Uint32Array(index.length); m.uv = new Float32Array(index.length * 2);
    index.forEach((v, k) => { const { uv, xref } = u.getVertex(v); m.use[k] = xref; m.uv[k * 2] = uv[0] / edge; m.uv[k * 2 + 1] = uv[1] / edge; });
  });
  a.delete();
  const cells = Math.ceil(field.data.length / 4) * 4, bin = new ArrayBuffer(cells + meshes.reduce((n, m) => n + m.count * 16 * 4, 0));
  new Uint8Array(bin).set(field.data);
  let at = cells;
  for (const m of meshes) {
    const own = new THREE.Matrix4().multiplyMatrices(home, m.mesh.matrixWorld), turn = new THREE.Matrix3().getNormalMatrix(own);
    for (const [name, size] of [["position", 3], ["normal", 3], ["uv", 2], ["color", 3], ["edge", 3]] as const) {
      const to = new Float32Array(bin, at, m.count * size), from = m.flat.attributes[name];
      m.use.forEach((v, k) => { if (size === 3) { p.fromBufferAttribute(from as THREE.BufferAttribute, v); if (name === "position") p.applyMatrix4(own); else if (name === "normal") p.applyMatrix3(turn).normalize(); p.toArray(to, k * 3); } else { to[k * 2] = from.getX(v); to[k * 2 + 1] = from.getY(v); } });
      at += m.count * size * 4;
    }
    new Float32Array(bin, at, m.count * 2).set(m.uv); at += m.count * 8;
  }
  return { entry, tree, size: edge, meshes, bin, density, job: { style: entry.style.id, finishes: `/source/${finishes.pieces.find((q) => q.key === `finishes-${entry.style.id}`)!.files[0].path}`, age: entry.age, size: edge, field: { cell: field.cell, n: field.n, min: field.min.toArray(), size: field.size.toArray() }, meshes: meshes.map(({ role, count }) => ({ role, count })) } };
}

/** Fill the gaps between the charts with the mean colour, which packs best, and make a JPG. */
async function picture(raw: Uint8Array, size: number, kind: number) {
  const data = Buffer.allocUnsafe(size * size * 3), sum = [0, 0, 0], { length } = raw;
  let n = 0;
  for (let i = 0; i < length; i += 64) if (raw[i + 3]) { sum[0] += raw[i]; sum[1] += raw[i + 1]; sum[2] += raw[i + 2]; n++; }
  const [r, g, b] = kind === 1 ? [128, 128, 255] : sum.map((v) => v / Math.max(1, n));
  for (let i = 0, o = 0; i < length; i += 4, o += 3) if (raw[i + 3]) { data[o] = raw[i]; data[o + 1] = raw[i + 1]; data[o + 2] = raw[i + 2]; } else { data[o] = r; data[o + 1] = g; data[o + 2] = b; }
  const image = sharp(data, { raw: { width: size, height: size, channels: 3 } });
  // Occlusion, roughness and metal are soft. Half the size does.
  if (kind === 2 && size > 256) image.resize(size / 2, size / 2);
  return new Uint8Array(await image.jpeg({ mozjpeg: kind !== 1, quality: kind === 0 ? 65 : kind === 1 ? 76 : 55, chromaSubsampling: kind === 1 ? "4:4:4" : "4:2:0" }).toBuffer());
}

async function bakeAll(list: Entry[], mark: string) {
  if (!list.length) return;
  const page_ = await Bun.build({ entrypoints: [join(import.meta.dir, "bake-page.ts")], target: "browser" });
  if (!page_.success) throw new AggregateError(page_.logs, "The page did not bundle");
  const script = await page_.outputs[0].text();
  const wrong: string[] = [], jobs = new Map<string, Prepared>(), drawn = new Map<string, Uint8Array[]>();
  const server = Bun.serve({ port: 0, hostname: "127.0.0.1", maxRequestBodySize: 1 << 28, async fetch(request) {
    const [, what, name, more] = new URL(request.url).pathname.split("/");
    if (!what) return new Response("<!doctype html><script type=module src=/page.js></script>", { headers: { "content-type": "text/html" } });
    if (what === "page.js") return new Response(script, { headers: { "content-type": "text/javascript" } });
    if (what === "source") return new Response(Bun.file(join(sources, new URL(request.url).pathname.slice(8))));
    if (what === "job") { const [key, kind] = [name.slice(0, name.lastIndexOf(".")), name.slice(name.lastIndexOf(".") + 1)], j = jobs.get(key)!; return kind === "json" ? Response.json(j.job) : new Response(j.bin); }
    if (what === "out") { const l = drawn.get(name) ?? []; l[Number(more)] = new Uint8Array(await request.arrayBuffer()); drawn.set(name, l); return new Response("ok"); }
    return new Response("Not found", { status: 404 });
  } });
  const { chromium } = await import("playwright"), browser = await chromium.launch(process.env.CPU ? { args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] } : { args: ["--use-gl=angle", "--use-angle=gl-egl", "--ignore-gpu-blocklist"], env: { ...process.env as Record<string, string>, ...(existsSync("/usr/lib/wsl/lib") ? { GALLIUM_DRIVER: "d3d12", MESA_LOADER_DRIVER_OVERRIDE: "d3d12", LD_LIBRARY_PATH: "/usr/lib/wsl/lib" } : {}) } }), page = await browser.newPage();
  page.on("console", (m) => { if (m.type() === "error") wrong.push(m.text().slice(0, 1500)); }); page.on("pageerror", (e) => wrong.push(e.message));
  await page.goto(`${server.url}`); await page.waitForFunction(() => (window as unknown as { ready?: boolean }).ready);
  /** Draw one level and make it one mesh for each part that moves. */
  async function draw(j: Prepared, name: string, moving: string[]) {
    jobs.set(name, j);
    const filled = await page.evaluate((key) => (window as unknown as { bake(key: string): Promise<number> }).bake(key), name);
    if (wrong.length) throw new Error(`${name}: ${wrong.slice(0, 3).join("\n")}`);
    if (filled < 0.12) throw new Error(`${name}: only ${Math.round(filled * 100)} percent of the atlas was drawn`);
    const pictures = await Promise.all(drawn.get(name)!.map((raw, i) => picture(raw, j.size, i)));
    drawn.delete(name); jobs.delete(name);
    const map = (i: number, what: string) => { const t = new THREE.Texture(); t.name = `${name}-${what}`; t.flipY = false; if (!i) t.colorSpace = THREE.SRGBColorSpace; t.userData.image = { bytes: pictures[i], mimeType: "image/jpeg" }; return t; };
    const orm = map(2, "orm"), material = new THREE.MeshStandardMaterial({ name: j.entry.key, map: map(0, "color"), normalMap: map(1, "normal"), roughnessMap: orm, metalnessMap: orm, aoMap: orm, roughness: 1, metalness: 1, side: j.meshes.some((m) => m.role === "cloth") ? THREE.DoubleSide : THREE.FrontSide });
    for (const m of j.meshes) {
      const g = new THREE.BufferGeometry();
      for (const name of ["position", "normal"] as const) { const from = m.flat.attributes[name], to = new Float32Array(m.count * 3); m.use.forEach((v, k) => { to[k * 3] = from.getX(v); to[k * 3 + 1] = from.getY(v); to[k * 3 + 2] = from.getZ(v); }); g.setAttribute(name, new THREE.BufferAttribute(to, 3)); }
      g.setAttribute("uv", new THREE.BufferAttribute(m.uv, 2));
      m.mesh.geometry = g; m.mesh.material = material;
    }
    // Glass, ice and lamps are plain materials beside the baked one.
    j.tree.traverse((o) => { const mesh = o as THREE.Mesh, role = mesh.isMesh && ((mesh.material as THREE.Material).userData.role as Role); if (!role) return; mesh.geometry = mesh.geometry.clone(); for (const name of ["color", "edge"]) mesh.geometry.deleteAttribute(name); mesh.material = plain(role, j.entry); });
    return { model: fuse(j.tree, moving), kilobytes: pictures.map((q) => Math.round(q.length / 1000)) };
  }
  for (const entry of list) {
    const began = performance.now(), { made, levels, field } = await start(entry), told: string[] = [];
    let density = 0;
    for (const [i, tree] of levels.entries()) {
      const j = await prepare(entry, tree, field, Math.max(256, entry.size >> i)), { model, kilobytes } = await draw(j, `${entry.key}-${i}`, made.moving ?? []);
      if (!i) density = j.density;
      await writeFile(join(out, `${entry.key}.${i}.glb`), await writeGlb(model, { clips: made.clips }));
      told.push(`${measure(model).triangles} triangles ${Math.round(j.density)} px/m ${kilobytes.join("+")} kB`);
    }
    await writeFile(join(out, `${entry.key}.json`), JSON.stringify({ mark, title: entry.title, family: entry.family, tags: [entry.style.id], collision: made.collision, data: { ...made.data, pixelsPerMetre: Math.round(density), wear: { age: 0.6, grain: 0.5, burnt: 0, wind: 20, ...entry.age } }, moving: made.moving ?? [] }));
    console.log(`${entry.key}: ${told.join(" | ")}, ${Math.round((performance.now() - began) / 1000)} s, ${Math.round(process.memoryUsage().rss / 1e6)} MB`);
    Bun.gc(true);
  }
  await browser.close(); await server.stop(true);
}
const plains = new Map<string, THREE.MeshStandardMaterial>();
function plain(role: Role, entry: Entry) {
  const key = `${role}/${entry.style.id}`;
  let m = plains.get(key);
  if (!m) plains.set(key, m = role === "glass" ? new THREE.MeshStandardMaterial({ name: "glass", color: "#1d2b2c", roughness: 0.18, transparent: true, opacity: 0.6, side: THREE.DoubleSide }) : role === "ice" ? new THREE.MeshStandardMaterial({ name: "ice", color: "#cfe4ee", roughness: 0.12, transparent: true, opacity: 0.72 }) : role === "ember" ? new THREE.MeshStandardMaterial({ name: "ember", color: "#1c0d08", roughness: 0.95, emissive: "#ff5210", emissiveIntensity: 1.5 }) : new THREE.MeshStandardMaterial({ name: "lamp", color: "#fff3df", roughness: 0.3, emissive: entry.style.lamp, emissiveIntensity: 5 }));
  return m;
}

async function pack() {
  const pieces: MadePiece[] = [];
  const some = process.argv.includes("--some");
  for (const { key } of entries) {
    if (some && !existsSync(join(out, `${key}.json`))) continue;
    const { moving, mark: _mark, ...about } = await Bun.file(join(out, `${key}.json`)).json(), entry = entries.find((e) => e.key === key)!, read = async (i: number) => readGlb(new Uint8Array(await Bun.file(join(out, `${key}.${i}.glb`)).arrayBuffer())), { scene, clips } = await read(0);
    pieces.push({ key, ...about, model: scene, clips, keep: moving, separate: true, levels: await Promise.all(levelsOf(entry).map(async ({ distance }, i) => ({ model: (await read(i + 1)).scene, distance }))) });
  }
  const root = resolve(".kit/pieces"), file = resolve(".kit/wasteland-pieces.tar");
  await rm(root, { recursive: true, force: true }); await mkdir(root, { recursive: true });
  await buildKit(defineKit({ name: "wasteland-pieces", title: "Wasteland pieces", budget: { triangles: 60_000, materials: 4, megabytes: 300 }, pieces: async () => pieces }), root);
  const tar = Bun.spawnSync(["tar", "--sort=name", "--mtime=2026-01-01", "--owner=0", "--group=0", "-cf", file, "-C", join(root, "dist/kit"), "."]);
  if (tar.exitCode) throw new Error(tar.stderr.toString());
  console.log(`${pieces.length} pieces`, new Bun.CryptoHasher("sha256").update(await Bun.file(file).arrayBuffer()).digest("hex"));
}

if (process.argv.includes("--pack")) await pack();
else if (process.argv.includes("--shapes")) for (const e of entries) {
  if (words.length && !words.some((w) => e.key.includes(w))) continue;
  const file = join(out, `${e.key}.json`), about = await Bun.file(file).json(), { collision, data } = await e.make();
  await writeFile(file, JSON.stringify({ ...about, collision, data: { ...about.data, ...data } }));
  console.log(e.key, Math.round(JSON.stringify(collision).length / 1000), "kB");
}
else {
  // What a piece depends on. A change anywhere in the systems makes it old.
  const hash = new Bun.CryptoHasher("sha256").update(parts.sha256), root = resolve(import.meta.dir, "..");
  for (const file of [...new Bun.Glob("{src,scripts}/*.ts").scanSync(root)].sort()) if (!file.endsWith("parts.ts") && !file.endsWith("props.ts")) hash.update(await Bun.file(join(root, file)).bytes());
  const mark = hash.digest("hex").slice(0, 16), wanted: Entry[] = [];
  for (const e of entries) {
    if (words.length && !words.some((w) => e.key.includes(w))) continue;
    const about = Bun.file(join(out, `${e.key}.json`)), there = await about.exists();
    if (there && (process.argv.includes("--missing") || (await about.json()).mark === mark)) continue;
    wanted.push(e);
  }
  console.log(`${wanted.length} pieces to make`);
  // Memory that a run took does not come back to the system. A few pieces at a time keep it low.
  if (process.argv.includes("--few")) await bakeAll(wanted.slice(0, 12), mark);
  else for (let left = wanted.length; left > 0; left -= 12) { const run = Bun.spawn([process.execPath, import.meta.path, ...process.argv.slice(2), "--few"], { stdout: "inherit", stderr: "inherit" }); if (await run.exited) process.exit(1); }
}
