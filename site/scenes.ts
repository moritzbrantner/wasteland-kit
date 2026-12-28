import type { ShowScene, View } from "@moritzbrantner/asset-kit-core/stage";
import { crew } from "./buildings.ts";
import { machines, sailing } from "./machines.ts";
import { outpost } from "./outpost.ts";
import { buried, places } from "./places.ts";
import { wrecks } from "./wrecks.ts";

/** A view can be given in the address, as in `&eye=x,y,z,x,y,z,angle`. */
const eye = (): View | undefined => { const n = new URLSearchParams(location.hash.split("?")[1]).get("eye")?.split(",").map(Number); return n && n.length >= 6 && n.every(Number.isFinite) ? { position: [n[0], n[1], n[2]], target: [n[3], n[4], n[5]], fov: n[6] ?? 40 } : undefined; };
export const scenes: ShowScene[] = [outpost, places, crew, wrecks, buried, machines, sailing].map((s) => ({ ...s, build: async (stage, values) => { const view = eye(), built = await s.build(stage, values); return view ? { ...built, camera: view } : built; } }));
