import { type Collision, defineKit } from "@moritzbrantner/asset-kit-core";
import { parts, pieces } from "./kit.sources.ts";

type About = { title: string; family: string; tags: string[]; collision: Collision; data?: Record<string, unknown>; files: { level: string; distance?: number }[] };
export default defineKit({
  name: "wasteland-kit",
  title: "Wasteland",
  sources: [parts, pieces],
  budget: { triangles: 55_000, materials: 4, megabytes: 300 },
  grounds: [],
  /** `scripts/bake.ts` has drawn every level of each piece. They pass through as they are. */
  async *pieces(context) {
    for (const key of context.keys("pieces")) {
      const { title, family, tags, collision, data, files } = context.describe("pieces", key) as unknown as About, [{ scene, clips }, ...coarse] = await Promise.all(files.map((f) => context.load("pieces", key, f.level)));
      yield { key, title, family, tags, model: scene, clips, collision, data, levels: coarse.map((c, i) => ({ model: c.scene, distance: files[i + 1].distance! })), credit: "Moritz Brantner, finishes from ambientCG and Poly Haven photographs (CC0)" };
    }
  },
});
