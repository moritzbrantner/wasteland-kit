// Turn the systems' pieces into files. Each piece is built, joined, thinned to its budget, weathered and unwrapped here,
// then a browser draws the decay shader into its atlas (`bake-page.ts`). The result is one plain material a piece.
//   bun scripts/bake.ts              all pieces that are missing in .kit/baked, several at once
//   bun scripts/bake.ts wall pump    only pieces whose key contains one of the words, made again
//   bun scripts/bake.ts --pack       put what is there into .kit/wasteland-pieces.tar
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
import type { Role } from "../src/styles.ts";
import { type Entry, entries, type Made } from "./pieces.ts";

const out = resolve(".kit/baked"), words = process.argv.slice(2).filter((a) => !a.startsWith("--")), share = process.argv.find((a) => a.startsWith("--share="))?.slice(8).split("/").map(Number);
const bare = new Set<Role>(["glass", "lamp", "ice"]);
await mkdir(out, { recursive: true });
// `asset-kit build` has fetched the finishes before.
const sources = join(resolve(".kit/sources"), `parts-${parts.sha256.slice(0, 12)}`), finishes = await Bun.file(join(sources, "kit.json")).json() as { pieces: { key: string; files: { path: string }[] }[] };

type Prepared = { entry: Entry; made: Made; tree: THREE.Group; meshes: { mesh: THREE.Mesh; role: Role; flat: THREE.BufferGeometry; count: number; use: Uint32Array; uv: Float32Array }[]; bin: ArrayBuffer; job: object; filled: number };
/** Everything up to the drawing. */
async function prepare(entry: Entry): Promise<Prepared> {
  const made = await entry.make(), moving = made.moving ?? [];
  made.object.updateMatrixWorld(true);
  let tree = fuse(made.object, moving);
  const { triangles } = measure(tree), size = new THREE.Box3().setFromObject(tree).getSize(new THREE.Vector3()).length();
  // First what cannot be seen anyway, half a millimetre a metre. Then what the budget asks for.
  tree = await reduce(tree, 0.02, Math.min(0.0012 / size, 0.0006)) as THREE.Group;
  const slim = measure(tree).triangles;
  if (slim > entry.triangles) tree = await reduce(tree, entry.triangles / slim, 0.012 / size) as THREE.Group;
  const field = weather(tree, { wind: entry.age.wind ?? 20, cell: entry.cell }), meshes: Prepared["meshes"] = [], home = tree.matrixWorld.clone().invert();
  tree.updateMatrixWorld(true);
  tree.traverse((o) => { const mesh = o as THREE.Mesh; if (!mesh.isMesh) return; const role = (mesh.material as THREE.Material).userData.role as Role; if (bare.has(role)) return; meshes.push({ mesh, role, flat: withEdges(mesh.geometry), count: 0, use: new Uint32Array(), uv: new Float32Array() }); });
  await atlas.Initialize();
  const a = new (atlas.Atlas as unknown as { new(): atlas.Atlas })();
  for (const { flat } of meshes) a.addMesh({ vertexPositionData: flat.attributes.position.array as Float32Array, vertexCount: flat.attributes.position.count, vertexPositionStride: 12, vertexNormalData: flat.attributes.normal.array as Float32Array, vertexNormalStride: 12 });
  a.computeCharts({ maxCost: 5, normalDeviationWeight: 1.2, normalSeamWeight: 2, straightnessWeight: 3, roundnessWeight: 0.02, maxIterations: 1 });
  let area = 0;
  const p = new THREE.Vector3(), q = new THREE.Vector3(), r = new THREE.Vector3();
  for (const { flat } of meshes) { const { position } = flat.attributes; for (let i = 0; i < position.count; i += 3) area += q.fromBufferAttribute(position, i + 1).sub(p.fromBufferAttribute(position, i)).cross(r.fromBufferAttribute(position, i + 2).sub(p)).length() / 2; }
  let density = Math.sqrt(entry.size ** 2 * 0.86 / area);
  for (let turn = 0; ; turn++) {
    a.packCharts({ resolution: entry.size, texelsPerUnit: density, padding: 2, bilinear: true, rotateCharts: true, rotateChartsToAxis: true });
    if (a.atlasCount <= 1 && a.width <= entry.size && a.height <= entry.size) break;
    if (turn > 40) throw new Error(`${entry.key} does not fit its atlas`);
    density *= 0.965;
  }
  meshes.forEach((m, i) => {
    const u = a.getMesh(i), index = new Uint32Array(u.indexCount);
    u.getIndexArray(index);
    m.count = index.length; m.use = new Uint32Array(index.length); m.uv = new Float32Array(index.length * 2);
    index.forEach((v, k) => { const { uv, xref } = u.getVertex(v); m.use[k] = xref; m.uv[k * 2] = uv[0] / entry.size; m.uv[k * 2 + 1] = uv[1] / entry.size; });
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
  console.log(`${entry.key}: ${triangles} triangles, ${measure(tree).triangles} kept, ${Math.round(density)} pixels a metre`);
  return { entry, made, tree, meshes, bin, filled: density, job: { style: entry.style.id, finishes: `/source/${finishes.pieces.find((q) => q.key === `finishes-${entry.style.id}`)!.files[0].path}`, age: entry.age, size: entry.size, field: { cell: field.cell, n: field.n, min: field.min.toArray(), size: field.size.toArray() }, meshes: meshes.map(({ role, count }) => ({ role, count })) } };
}

/** Halve a drawing, spread colour over the seams so that no filter reaches the gaps, and pack it. */
async function picture(raw: Uint8Array, size: number, kind: number) {
  const wide = size * 2, data = new Uint8Array(size * size * 3), full = new Uint8Array(size * size), sum = [0, 0, 0];
  let n = 0;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let r = 0, g = 0, b = 0, w = 0;
    for (const o of [0, 1, wide, wide + 1]) { const i = (y * 2 * wide + x * 2 + o) * 4; if (raw[i + 3]) { r += raw[i]; g += raw[i + 1]; b += raw[i + 2]; w++; } }
    if (!w) continue;
    const i = y * size + x;
    data[i * 3] = r / w; data[i * 3 + 1] = g / w; data[i * 3 + 2] = b / w; full[i] = 1;
    sum[0] += r / w; sum[1] += g / w; sum[2] += b / w; n++;
  }
  const filled = n / (size * size), rest = kind === 1 ? [128, 128, 255] : sum.map((v) => v / Math.max(1, n));
  let edge: number[] = [];
  for (let i = 0; i < full.length; i++) if (!full[i]) { const x = i % size; if ((x && full[i - 1]) || (x + 1 < size && full[i + 1]) || full[i - size] || full[i + size]) edge.push(i); }
  for (let ring = 0; ring < 12 && edge.length; ring++) {
    const next: number[] = [];
    for (const i of edge) {
      let r = 0, g = 0, b = 0, w = 0; const x = i % size;
      for (const [j, inside] of [[i - 1, x > 0], [i + 1, x + 1 < size], [i - size, i >= size], [i + size, i + size < full.length]] as const) if (inside && full[j] === 1) { r += data[j * 3]; g += data[j * 3 + 1]; b += data[j * 3 + 2]; w++; }
      if (w) { data[i * 3] = r / w; data[i * 3 + 1] = g / w; data[i * 3 + 2] = b / w; }
    }
    for (const i of edge) full[i] = 1;
    for (const i of edge) { const x = i % size; for (const [j, inside] of [[i - 1, x > 0], [i + 1, x + 1 < size], [i - size, i >= size], [i + size, i + size < full.length]] as const) if (inside && !full[j]) { full[j] = 2; next.push(j); } }
    for (const i of next) full[i] = 0;
    edge = next;
  }
  for (let i = 0; i < full.length; i++) if (!full[i]) data.set(rest, i * 3);
  const image = sharp(data, { raw: { width: size, height: size, channels: 3 } });
  // Occlusion, roughness and metal are soft. Half the size does.
  if (kind === 2 && size > 512) image.resize(size / 2, size / 2);
  return { filled, bytes: new Uint8Array(await image.jpeg({ quality: kind === 0 ? 82 : kind === 1 ? 80 : 78, chromaSubsampling: kind === 0 ? "4:2:0" : "4:4:4", mozjpeg: true }).toBuffer()) };
}

async function bakeAll(list: Entry[]) {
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
  for (const entry of list) {
    const j = await prepare(entry); jobs.set(entry.key, j);
    await page.evaluate((key) => (window as unknown as { bake(key: string): Promise<void> }).bake(key), entry.key);
    if (wrong.length) throw new Error(`${entry.key}: ${wrong.slice(0, 3).join("\n")}`);
    const pictures = await Promise.all(drawn.get(entry.key)!.map((raw, i) => picture(raw, entry.size, i)));
    if (pictures[0].filled < 0.2) throw new Error(`${entry.key}: only ${Math.round(pictures[0].filled * 100)} percent of the atlas was drawn`);
    drawn.delete(entry.key); jobs.delete(entry.key);
    const map = (i: number, name: string) => { const t = new THREE.Texture(); t.name = `${entry.key}-${name}`; t.flipY = false; if (!i) t.colorSpace = THREE.SRGBColorSpace; t.userData.image = { bytes: pictures[i].bytes, mimeType: "image/jpeg" }; return t; };
    const orm = map(2, "orm"), material = new THREE.MeshStandardMaterial({ name: entry.key, map: map(0, "color"), normalMap: map(1, "normal"), roughnessMap: orm, metalnessMap: orm, aoMap: orm, roughness: 1, metalness: 1, side: j.meshes.some((m) => m.role === "cloth") ? THREE.DoubleSide : THREE.FrontSide });
    for (const m of j.meshes) {
      const g = new THREE.BufferGeometry();
      for (const name of ["position", "normal"] as const) { const from = m.flat.attributes[name], to = new Float32Array(m.count * 3); m.use.forEach((v, k) => { to[k * 3] = from.getX(v); to[k * 3 + 1] = from.getY(v); to[k * 3 + 2] = from.getZ(v); }); g.setAttribute(name, new THREE.BufferAttribute(to, 3)); }
      g.setAttribute("uv", new THREE.BufferAttribute(m.uv, 2));
      m.mesh.geometry = g; m.mesh.material = material;
    }
    // Glass, ice and lamps are plain materials beside the baked one.
    j.tree.traverse((o) => { const mesh = o as THREE.Mesh, role = mesh.isMesh && ((mesh.material as THREE.Material).userData.role as Role); if (!role) return; for (const name of ["color", "edge"]) mesh.geometry.deleteAttribute(name); mesh.material = plain(role, entry); });
    const model = fuse(j.tree, j.made.moving ?? []);
    await writeFile(join(out, `${entry.key}.glb`), await writeGlb(model, { clips: j.made.clips }));
    await writeFile(join(out, `${entry.key}.json`), JSON.stringify({ title: entry.title, family: entry.family, tags: [entry.style.id], collision: j.made.collision, data: { ...j.made.data, pixelsPerMetre: Math.round(j.filled), wear: { age: 0.6, grain: 0.5, burnt: 0, wind: 20, ...entry.age } }, moving: j.made.moving ?? [] }));
    console.log(`${entry.key}: ${measure(model).triangles} triangles, ${Math.round(pictures[0].filled * 100)} percent of the atlas, pictures ${pictures.map((q) => Math.round(q.bytes.length / 1000)).join(" + ")} kB`);
  }
  await browser.close(); await server.stop(true);
}
const plains = new Map<string, THREE.MeshStandardMaterial>();
function plain(role: Role, entry: Entry) {
  const key = `${role}/${entry.style.id}`;
  let m = plains.get(key);
  if (!m) plains.set(key, m = role === "glass" ? new THREE.MeshStandardMaterial({ name: "glass", color: "#1d2b2c", roughness: 0.18, transparent: true, opacity: 0.6, side: THREE.DoubleSide }) : role === "ice" ? new THREE.MeshStandardMaterial({ name: "ice", color: "#cfe4ee", roughness: 0.12, transparent: true, opacity: 0.72 }) : new THREE.MeshStandardMaterial({ name: "lamp", color: "#fff3df", roughness: 0.3, emissive: entry.style.lamp, emissiveIntensity: 5 }));
  return m;
}

async function pack() {
  const pieces: MadePiece[] = [];
  const some = process.argv.includes("--some");
  for (const { key } of entries) {
    if (some && !existsSync(join(out, `${key}.json`))) continue;
    const { scene, clips } = await readGlb(new Uint8Array(await Bun.file(join(out, `${key}.glb`)).arrayBuffer())), { moving, ...about } = await Bun.file(join(out, `${key}.json`)).json();
    // The reader puts the root of the file into a scene of its own.
    pieces.push({ key, ...about, model: scene, clips, keep: moving, separate: true });
  }
  const root = resolve(".kit/pieces"), file = resolve(".kit/wasteland-pieces.tar");
  await rm(root, { recursive: true, force: true }); await mkdir(root, { recursive: true });
  await buildKit(defineKit({ name: "wasteland-pieces", title: "Wasteland pieces", budget: { triangles: 60_000, materials: 4, megabytes: 300 }, pieces: async () => pieces }), root);
  const tar = Bun.spawnSync(["tar", "--sort=name", "--mtime=2026-01-01", "--owner=0", "--group=0", "-cf", file, "-C", join(root, "dist/kit"), "."]);
  if (tar.exitCode) throw new Error(tar.stderr.toString());
  console.log(`${pieces.length} pieces`, new Bun.CryptoHasher("sha256").update(await Bun.file(file).arrayBuffer()).digest("hex"));
}

if (process.argv.includes("--pack")) await pack();
else {
  const wanted = entries.filter((e) => words.length ? words.some((w) => e.key.includes(w)) : !existsSync(join(out, `${e.key}.json`)));
  const crew = Math.min(4, wanted.length);
  if (!share && crew > 1) {
    const runs = Array.from({ length: crew }, (_, i) => Bun.spawn([process.execPath, import.meta.path, ...process.argv.slice(2), `--share=${i}/${crew}`], { stdout: "inherit", stderr: "inherit" }));
    const codes = await Promise.all(runs.map((r) => r.exited));
    process.exit(Math.max(...codes));
  }
  await bakeAll(share ? wanted.filter((_, i) => i % share[1] === share[0]) : wanted);
}
