// Fetch CC0 models from Poly Haven once, as GLB with pictures of 1024.   bun scripts/props.ts
import { mkdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";

export const props: { id: string; key: string; title: string; author?: string }[] = [
  ["Barrel_01", "oil-drum", "Oil drum"], ["barrel_03", "oil-drum-blue", "Blue oil drum"], ["barrel_stove", "drum-stove", "Drum stove"], ["concrete_road_barrier", "road-barrier", "Road barrier"], ["metal_jerrycan_green", "jerrycan", "Jerrycan"], ["old_tyre", "tyre", "Tyre"],
  ["portable_generator", "generator", "Generator"], ["old_military_compressor", "compressor", "Compressor"], ["utility_box_01", "switch-box", "Switch box"], ["wooden_military_crate", "crate", "Crate"], ["metal_trash_can", "dustbins", "Dustbins"], ["exterior_aircon_unit", "cooler-unit", "Cooler unit"],
  ["worn_metal_rack", "rack", "Rack"], ["ocean_buoy", "buoy", "Buoy"], ["rusted_wheel_rim_01", "bare-rim", "Bare rim"], ["metal_tool_chest", "tool-chest", "Tool chest"], ["old_bed_frame", "bed-frame", "Bed frame"], ["plastic_monobloc_chair_01", "plastic-chair", "Plastic chair"], ["portable_welding_cart", "welding-cart", "Welding cart"], ["Television_01", "television", "Television"], ["small_lpg_tank", "gas-bottle", "Gas bottle"],
].map(([id, key, title]) => ({ id, key, title }));

const agent = { headers: { "User-Agent": "asset-kit" } }, root = ".kit/props";
async function get(url: string, path: string) {
  if (!existsSync(path)) { await mkdir(join(path, ".."), { recursive: true }); const r = await fetch(url, agent); if (!r.ok) throw new Error(`${r.status} ${url}`); await writeFile(path, new Uint8Array(await r.arrayBuffer())); }
}
if (import.meta.main) {
  const one = async (id: string) => {
    if (existsSync(`${root}/${id}.glb`)) return;
    const files = await (await fetch(`https://api.polyhaven.com/files/${id}`, agent)).json() as any, { url, include } = files.gltf["1k"].gltf, dir = `${root}/${id}`;
    await get(url, `${dir}/model.gltf`);
    for (const [path, f] of Object.entries(include as Record<string, { url: string }>)) await get(f.url, `${dir}/${path}`);
    const io = new NodeIO().registerExtensions(ALL_EXTENSIONS), document = await io.read(`${dir}/model.gltf`), n = document.getRoot().listMeshes().flatMap((m) => m.listPrimitives()).reduce((s, p) => s + (p.getIndices()?.getCount() ?? 0) / 3, 0);
    await writeFile(`${root}/${id}.glb`, await io.writeBinary(document));
    const info = await (await fetch(`https://api.polyhaven.com/info/${id}`, agent)).json() as any;
    await writeFile(`${root}/${id}.json`, JSON.stringify({ authors: Object.keys(info.authors) }));
    console.log(id, n, "triangles,", document.getRoot().listNodes().map((m) => m.getName()).slice(0, 6).join(" "), Object.keys(info.authors).join());
  };
  // Four downloads at a time.
  const queue = props.map((p) => p.id);
  await Promise.all(Array.from({ length: 4 }, async () => { for (let id = queue.shift(); id; id = queue.shift()) await one(id); }));
}
