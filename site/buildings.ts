import { number, type ShowScene, text } from "@moritzbrantner/asset-kit-core/stage";
import * as THREE from "three";
import { type BuildingKind, buildings } from "../src/build.ts";
import { style } from "../src/styles.ts";
import { age, styleChoice, yardOf } from "./look.ts";

export const crew: ShowScene = {
  id: "build", title: "Built from a pile", group: "See it work", mood: "day", ground: "dirt",
  text: "Posts are dug in, beams are lashed to them, sheet is bolted to the beams. Take a part away and see what it held.",
  controls: [styleChoice, { key: "kind", label: "Building", type: "choice", value: "hut", options: [["hut", "Hut"], ["tower", "Watchtower"], ["wall", "Wall"], ["gate", "Gate"], ["house", "Container house"]].map(([value, label]) => ({ value, label })) },
    { key: "age", label: "Age", type: "range", min: 0, max: 1, step: 0.02, value: 0.6, live: true }, { key: "seed", label: "Seed", type: "seed", value: 1 }],
  camera: { position: [6, 3, 8], target: [0, 1.4, 0], fov: 36 },
  async build(stage, values) {
    const s = style(text(values, "style")), root = new THREE.Group(), b = buildings[text(values, "kind") as BuildingKind](yardOf(s), { seed: number(values, "seed") });
    root.add(b.object);
    const { look } = await age(stage, s, root, { age: number(values, "age"), grain: 0.5 }, { cell: 0.06 });
    return { object: root, set: (v) => look.set({ age: number(v, "age") }), facts: () => ({ Parts: b.parts.length, Joints: b.joints.length }), dispose: () => look.dispose() };
  },
};
