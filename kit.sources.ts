import type { Source } from "@moritzbrantner/asset-kit-core";

const releases = "https://github.com/moritzbrantner/wasteland-kit/releases/download";
/** The raw material: photographed finishes and sourced finds, packed by `scripts/parts.ts`. */
export const parts: Source = { name: "parts", url: `${releases}/parts-v1/wasteland-parts.tar`, sha256: "1c19a9299404b32d2f959f87a61549608e61dc5ca39cfe00d5d5cc59b4ecdd7c", license: "CC0-1.0", credit: "Photographs from ambientCG and Poly Haven, models from Poly Haven", publish: "*", family: { "finishes-": "Finishes", "find-": "Finds" } };
