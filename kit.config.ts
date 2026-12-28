import { type Box, type Collision, defineKit } from "@moritzbrantner/asset-kit-core";
import { parts, pieces } from "./kit.sources.ts";

type About = { title: string; family: string; tags: string[]; collision: Collision; data?: Record<string, unknown> };
export type { Box };
export default defineKit({
  name: "wasteland-kit",
  title: "Wasteland",
  sources: [parts, pieces],
  budget: { triangles: 50_000, materials: 4, megabytes: 300 },
  /** `scripts/bake.ts` has drawn the finest level of each piece. The coarser ones are made here. */
  async *pieces(context) {
    for (const key of context.keys("pieces")) {
      const { scene, clips } = await context.load("pieces", key), { title, family, tags, collision, data } = context.describe("pieces", key) as unknown as About, large = family === "Skyline", small = family === "Loot" || family === "Scrap";
      yield { key, title, family, tags, model: scene, clips, collision, data, reduce: large ? [{ share: 0.35, distance: 150 }] : small ? [{ share: 0.3, distance: 10 }, { share: 0.08, distance: 30 }] : [{ share: 0.35, distance: 18 }, { share: 0.1, distance: 50 }], credit: "Moritz Brantner, finishes from ambientCG and Poly Haven photographs (CC0)" };
    }
  },
});
