import { number, type ShowScene, text } from "@moritzbrantner/asset-kit-core/stage";
import * as THREE from "three";
import { type BuildingKind, buildings } from "../src/build.ts";
import type { Fall } from "../src/hold.ts";
import { style } from "../src/styles.ts";
import { age, styleChoice, yardOf } from "./look.ts";
import { surround } from "./surround.ts";

const LOOP = 6, START = 1, WIND = 300;
/** What comes away, by the beginning of a part's name. */
const taken: [string, string, RegExp][] = [["none", "Nothing", /^$/], ["post", "A post", /^(post|leg|prop|gate post)-/], ["beam", "A beam", /^(beam|bearer|header|roof beam|tie)-/], ["rail", "A rail", /^rail-/], ["posts", "Every post on one side", /^(post|leg|prop|gate post)-/]];
const views: Record<BuildingKind, [number, number, number]> = { hut: [7.4, 2.7, 0.6], tower: [10.5, 3.6, 0.2], wall: [9, 2.2, 0], gate: [9.5, 2.4, 0], house: [13, 3.6, 0.3] }, middle: Record<BuildingKind, number> = { hut: 1.35, tower: 3.5, wall: 1.3, gate: 1.9, house: 2.5 };

export const crew: ShowScene = {
  id: "build", title: "Built from a pile", group: "See it work", mood: "day", ground: "none", haze: 0.0055, duration: LOOP, start: 0, turnSky: 20,
  text: "Every lashing, weld and bolt you see is a joint in the sums that hold the building up. Take a part away, or click on one, and what it held comes down. A small pile makes a building with holes.",
  controls: [{ key: "kind", label: "Building", type: "choice", value: "hut", options: [["hut", "Hut"], ["tower", "Watchtower"], ["wall", "Wall"], ["gate", "Gate"], ["house", "Container house"]].map(([value, label]) => ({ value, label })) }, styleChoice,
    { key: "without", label: "Take away", type: "choice", value: "none", options: taken.map(([value, label]) => ({ value, label })) }, { key: "pile", label: "Sheets in the pile", type: "range", min: 0, max: 40, step: 1, value: 40 }, { key: "age", label: "Age", type: "range", min: 0, max: 1, step: 0.02, value: 0.6, live: true }, { key: "seed", label: "Seed", type: "seed", value: 3 }],
  camera: { position: [5.2, 2.7, 6.2], target: [0, 1.35, 0], fov: 38 },
  async build(stage, values) {
    const s = style(text(values, "style")), kind = text(values, "kind") as BuildingKind, root = new THREE.Group(), seed = number(values, "seed"), sheets = number(values, "pile"), hard = (x: number, z: number) => 0.10 * Math.sin(x * 0.5 + 1) * Math.cos(z * 0.42);
    const b = buildings[kind](yardOf(s), { seed, ground: hard, ...(sheets < 40 ? { pile: { sheet: sheets, plank: Math.round(sheets * 1.5), door: Math.round(sheets / 8), bonnet: Math.round(sheets / 8), sign: Math.round(sheets / 6), plate: Math.round(sheets / 6) } } : {}) }), names = b.parts.map((p) => p.name);
    b.parts.forEach((p, i) => { p.node.name = names[i]; });
    const around = await surround(stage, s, { hard, wind: WIND, time: 0.6, stands: [b.object], level: s.weather.water || undefined, seconds: LOOP, haze: 0.0055 });
    const { look } = await age(stage, s, b.object, { age: number(values, "age"), grain: 0.5, wind: WIND }, { cell: 0.06, moving: names }); root.add(b.object, around.object);
    const held = b.hold(), pattern = taken.find(([v]) => v === text(values, "without"))![2], hits = b.parts.flatMap((p, i) => pattern.test(p.name) ? [i] : []);
    let gone = text(values, "without") === "posts" ? hits.filter((i) => b.parts[i].at.x > 0.3) : hits.slice(0, 1), fall: Fall | undefined, from = START, now = 0;
    const pull = () => { fall = gone.length ? b.without(gone, LOOP - from) : undefined; }, at = new THREE.Vector3(), turn = new THREE.Quaternion();
    pull();
    const sample = (time: number) => {
      now = time; around.sample(time);
      b.parts.forEach((p, i) => { if (fall && time > from) fall.pose(i, time - from, at, turn); else { at.copy(p.at); turn.copy(p.turn); } p.node.position.copy(at); p.node.quaternion.copy(turn); p.node.visible = !(gone.includes(i) && time >= from); });
    };
    const reach = Math.max(...b.joints.map((_, i) => held.load[i])), [far, high, side] = views[kind];
    return {
      object: root, sample, set: (v) => look.set({ age: number(v, "age") }), dispose: () => { look.dispose(); around.dispose(); },
      camera: { position: [far * 0.68 + side, high, far * 0.86], target: [0, middle[kind], 0], fov: 38 },
      pick: (hit) => { let o: THREE.Object3D | null = hit.object; while (o && !names.includes(o.name)) o = o.parent; if (!o) return false; gone = [names.indexOf(o.name)]; from = Math.min(now, LOOP - 2); pull(); return true; },
      facts: () => { const down = fall ? b.parts.filter((p, i) => { if (gone.includes(i)) return false; fall!.pose(i, LOOP - from, at, turn); return at.distanceTo(p.at) > 0.15; }).length : 0; return { Parts: b.parts.length, Joints: b.joints.length, "Weight on the ground": `${Math.round(held.ground / 9.81)} kg`, "Hardest worked joint": `${Math.round(reach)} N`, ...(gone.length ? { "Taken away": gone.map((i) => names[i]).join(", ").slice(0, 60), "Came down with it": down } : {}) }; },
    };
  },
};
