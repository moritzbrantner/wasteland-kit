import { showcase } from "@moritzbrantner/asset-kit-core/stage";
import { scenes } from "./scenes.ts";

await showcase({
  title: "Wasteland",
  tagline: "What was left, put to use: it rusts where water runs, stands where it is held, and works.",
  repository: "https://github.com/moritzbrantner/wasteland-kit",
  theme: { accent: "#d98a4a", paper: "#1c1815", ink: "#efe4d4" },
  scenes,
});
