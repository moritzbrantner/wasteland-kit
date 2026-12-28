import type { Source } from "@moritzbrantner/asset-kit-core";

const releases = "https://github.com/moritzbrantner/wasteland-kit/releases/download";
/** The raw material: photographed finishes and sourced finds, packed by `scripts/parts.ts`. */
export const parts: Source = { name: "parts", url: `${releases}/parts-v2/wasteland-parts.tar`, sha256: "a87f1831874a38674d12b23b84ecc657213e19324c48d938f787f0594d1ff374", license: "CC0-1.0", credit: "Photographs from ambientCG and Poly Haven, models from Poly Haven", publish: "*", family: { "finishes-": "Finishes", "find-": "Finds" } };
/** What `scripts/bake.ts` drew from the systems in `src/`. */
export const pieces: Source = { name: "pieces", url: `${releases}/pieces-v1/wasteland-pieces.tar`, sha256: "79f2a31f1ebcceb23766f254e98e197aedfecdc2d9c13443ef21011b12cde2bc", license: "MIT", credit: "Moritz Brantner, finishes from ambientCG and Poly Haven photographs (CC0)" };
