import { defineKit } from "@moritzbrantner/asset-kit-core";
import { parts } from "./kit.sources.ts";

export default defineKit({ name: "wasteland-kit", title: "Wasteland", sources: [parts], budget: { triangles: 130_000, materials: 8, megabytes: 300 } });
