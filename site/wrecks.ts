import { flag, number, type ShowScene, text } from "@moritzbrantner/asset-kit-core/stage";
import * as THREE from "three";
import { bodies, bodyPlan } from "../src/body.ts";
import { style } from "../src/styles.ts";
import { buildWreck, layOut } from "../src/wreck.ts";
import { age, styleChoice, yardOf } from "./look.ts";
import { surround } from "./surround.ts";

export const wrecks: ShowScene = {
  id: "wreck", title: "Take it apart", group: "See it work", mood: "day", ground: "none", haze: 0.0055, duration: 12, start: 1, turnSky: 20,
  text: "Every part has a weight, a place and parts that must come off before it. Take the car apart, burn it out or put it in the press.",
  controls: [styleChoice, { key: "body", label: "Vehicle", type: "choice", value: "saloon", options: bodies.map((b) => ({ value: b.id, label: b.title })) },
    { key: "strip", label: "Taken apart", type: "range", min: 0, max: 1, step: 0.05, value: 0 }, { key: "crush", label: "In the press", type: "range", min: 0, max: 1, step: 0.05, value: 0 }, { key: "burnt", label: "Burnt out", type: "toggle", value: false }, { key: "age", label: "Age", type: "range", min: 0, max: 1, step: 0.02, value: 0.6, live: true }, { key: "grain", label: "Blown in", type: "range", min: 0, max: 1, step: 0.02, value: 0.5, live: true }, { key: "buried", label: "Sunk in", type: "range", min: 0, max: 1, step: 0.05, value: 0 }, { key: "seed", label: "Seed", type: "seed", value: 3 }],
  camera: { position: [5.2, 1.9, 4.6], target: [0, 0.6, 0.2], fov: 34 },
  async build(stage, values) {
    const s = style(text(values, "style")), root = new THREE.Group(), wreck = buildWreck(yardOf(s), bodyPlan(text(values, "body")), { seed: number(values, "seed"), strip: number(values, "strip"), crush: number(values, "crush"), burnt: flag(values, "burnt"), open: number(values, "strip") > 0.3 ? 0.6 : 0 });
    root.add(wreck.object, layOut(wreck));
    const { look } = await age(stage, s, root, { age: number(values, "age"), grain: number(values, "grain"), burnt: flag(values, "burnt") ? 1 : 0 }, { cell: 0.05 });
    root.position.y = -0.9 * number(values, "buried"); root.rotation.set(0.05 * number(values, "buried"), 0, 0.12 * number(values, "buried"));
    const all = new THREE.Group(), around = await surround(stage, s, { wind: 250, time: 0.35 + number(values, "buried") * 0.8, stands: [root], seconds: 12, haze: 0.0055 }); all.add(root, around.object);
    return { object: all, sample: (t) => around.sample(t), set: (v) => look.set({ age: number(v, "age"), grain: number(v, "grain") }), facts: () => ({ Parts: wreck.parts.length, Taken: wreck.loot.size }), dispose: () => { look.dispose(); around.dispose(); } };
  },
};
