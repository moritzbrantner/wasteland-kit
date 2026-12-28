import { number, type ShowScene, text } from "@moritzbrantner/asset-kit-core/stage";
import * as THREE from "three";
import { bodyPlan } from "../src/body.ts";
import { hut, wall } from "../src/build.ts";
import { icicles } from "../src/ice.ts";
import { turbine } from "../src/machines.ts";
import { drum, oldTyre } from "../src/scrap.ts";
import { style } from "../src/styles.ts";
import { buildWreck } from "../src/wreck.ts";
import { age, styleChoice, within, yardOf } from "./look.ts";
import { surround } from "./surround.ts";

const LOOP = 24, WIND = 300, SUN = 205;
const causes = [["0", "Nothing, show the result"], ["1", "Iron that water carried"], ["2", "Water that stands"], ["3", "Hours of sun"], ["4", "Open sky"], ["5", "Bare edges"]];
export const places: ShowScene = {
  id: "places", title: "Four ends of the world", group: "See it work", mood: "overcast", ground: "none", haze: 0.007, duration: LOOP, start: 3, turnSky: 45,
  text: "The same yard in four wastelands. What falls from the sky and what the wind brings decide how people build and how things decay. Let the causes be painted instead of the result to see where the rust comes from.",
  controls: [{ ...styleChoice, value: "drowned" } as typeof styleChoice, { key: "cause", label: "Paint the cause", type: "choice", value: "0", options: causes.map(([value, label]) => ({ value, label })), live: true }, { key: "age", label: "Age", type: "range", min: 0, max: 1, step: 0.02, value: 0.7, live: true }, { key: "grain", label: "What the weather brings", type: "range", min: 0, max: 1, step: 0.02, value: 0.6, live: true }, { key: "seed", label: "Seed", type: "seed", value: 4 }],
  camera: { position: [7.6, 2.7, 9.2], target: [0.2, 1.75, -0.6], fov: 42 },
  async build(stage, values) {
    const s = style(text(values, "style")), yard = yardOf(s), seed = number(values, "seed"), root = new THREE.Group(), wet = s.weather.water > 0, looks: { set(v: object): void; dispose(): void }[] = [], jobs: Promise<unknown>[] = [], stands: THREE.Object3D[] = [], hard = (x: number, z: number) => (wet ? 0.06 : 0.16) * Math.sin(x * 0.31 + 1) * Math.cos(z * 0.27) + (wet ? 0 : 0.03 * z);
    const add = (o: THREE.Object3D, x: number, z: number, turn: number, more: { cell?: number; moving?: string[]; age?: number } = {}, y = hard(x, z)) => {
      const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = turn; g.add(o); root.add(g); stands.push(g); const extra = more.age ?? 0;
      jobs.push(age(stage, s, o, { age: number(values, "age") + extra, grain: number(values, "grain"), wind: within(WIND, turn) }, { cell: more.cell ?? 0.06, moving: more.moving, sun: { toward: within(SUN, turn), height: 52 } }).then(({ look }) => looks.push({ set: (v) => look.set(v), dispose: () => look.dispose() })));
      return g;
    };
    const slope = (x: number, z: number, turn: number) => { const y = hard(x, z), c = Math.cos(turn), n = Math.sin(turn); return (a: number, b: number) => hard(x + c * a + n * b, z - n * a + c * b) - y; };
    const home = hut(yard, { seed, ground: slope(-1.4, -1.6, 0.25) }), fence = wall(yard, { seed, length: 5.2, ground: slope(5.4, -4.6, -0.35) }), mill = turbine(yard, { seed, kind: "drums", height: 3.8 });
    if (s.weather.frost) { icicles(yard, home, seed); }
    mill.set({ speed: 6, toward: WIND });
    add(home.object, -1.4, -1.6, 0.25); add(fence.object, 5.4, -4.6, -0.35); add(mill.object, 2.6, -5.2, 0, { moving: mill.moving });
    const car = buildWreck(yard, bodyPlan(s.id === "saltpan" ? "van" : s.id === "ironfrost" ? "pickup" : "saloon"), { seed: seed + 2, strip: 0.2, dents: 6, paint: s.paints[(seed + 1) % s.paints.length] }), parked = add(car.object, 3.9, 0.7, 2.35, { cell: 0.05, age: 0.05 }, hard(3.9, 0.7) - (wet ? 0.05 : 0.12)); parked.rotation.z = wet ? 0.07 : 0.03;
    const heap = new THREE.Group(); for (const [i, [x, z]] of [[-4.6, 1.5], [-4.0, 1.9], [-4.1, 1.1]].entries()) { const o = drum(yard, s.paints[i % s.paints.length]).object, g = new THREE.Group(); g.add(o); if (i === 1 && !wet) { o.rotation.z = Math.PI / 2; g.position.set(x + 0.3, hard(x, z) + 0.26, z + 0.4); } else g.position.set(x, wet ? s.weather.water + 0.12 : hard(x, z) + 0.4, z); if (wet) o.rotation.set(0.12 * i, i, 0.1); heap.add(g); } const old = oldTyre(yard).object; old.position.set(-3.3, hard(-3.3, 1.2) + 0.1, 1.2); heap.add(old); add(heap, 0, 0, 0, {}, 0);
    if (wet) { const raft = new THREE.Group(); for (let i = 0; i < 9; i++) { const b = yard.box(0.18, 0.035, 2.15 + 0.3 * Math.sin(i * 2.3), "timber", [i * 0.205 - 0.82, 0.36, 0.05 * Math.sin(i * 5)]); b.rotation.y = 0.02 * Math.sin(i * 3.1); raft.add(b); }; for (const z of [-0.8, 0.8]) { raft.add(yard.box(1.9, 0.08, 0.09, "timber", [0, 0.3, z])); for (const x of [-0.5, 0.5]) { const d = drum(yard, s.paints[(z > 0 ? 1 : 0) + (x > 0 ? 2 : 0)]).object; d.rotation.z = Math.PI / 2; d.position.set(x, 0, z); raft.add(d); } } add(raft, 1.0, 2.7, 0.5, {}, s.weather.water + 0.02); }
    await Promise.all(jobs);
    const around = await surround(stage, s, { hard, wind: WIND, time: 1, bed: s.weather.frost ? 0.22 : 0.1, stands, level: s.weather.water || undefined, seconds: LOOP, haze: 0.007, speed: 5, power: { dustbowl: 3, ironfrost: 1.9, saltpan: 2.6, drowned: 1.5 }[s.id] }); root.add(around.object);
    const set = (v: typeof values) => { for (const l of looks) l.set({ age: number(v, "age"), grain: number(v, "grain"), show: Number(text(v, "cause")) }); };
    set(values);
    return { object: root, set, sample: (t) => { mill.sample(t); around.sample(t); }, facts: () => ({ Wasteland: s.about }), dispose: () => { around.dispose(); for (const l of looks) l.dispose(); } };
  },
};

/** A wreck and a wall in the wind, and where the sand goes. */
export const buried: ShowScene = {
  id: "drift", title: "Where the sand goes", group: "See it work", mood: "dusk", ground: "none", haze: 0.006, turnSky: 0, duration: 12, start: 2,
  text: "The wind carries grain over the ground and drops it where the air is stopped: in front of a wall, and in the lee behind it. What lies too steep slides. Turn the wind and the banks move to the other side. Nothing is lost on the way, the sums below say so.",
  controls: [styleChoice, { key: "wind", label: "Wind blows towards", type: "range", min: 0, max: 360, step: 10, value: 250 }, { key: "time", label: "Seasons", type: "range", min: 0, max: 4, step: 0.2, value: 1.6 }, { key: "age", label: "Age", type: "range", min: 0, max: 1, step: 0.02, value: 0.7, live: true }],
  camera: { position: [7.6, 4.3, 8.6], target: [-0.3, 0.7, 0], fov: 40 },
  async build(stage, values) {
    const s = style(text(values, "style")), yard = yardOf(s), wind = number(values, "wind"), root = new THREE.Group(), looks: { set(v: object): void; dispose(): void }[] = [], stands: THREE.Object3D[] = [];
    const add = async (o: THREE.Object3D, x: number, z: number, turn: number) => { const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = turn; g.add(o); root.add(g); stands.push(g); const { look } = await age(stage, s, o, { age: number(values, "age"), grain: Math.min(1, 0.25 + number(values, "time") * 0.25), wind: within(wind, turn) }, { cell: 0.06 }); looks.push(look); };
    await Promise.all([add(buildWreck(yard, bodyPlan("saloon"), { seed: 12, strip: 0.3, dents: 7 }).object, 1.9, 1.6, 0.5), add(wall(yard, { seed: 6, length: 6 }).object, -1.6, -2.6, 0.12), add(buildWreck(yard, bodyPlan("van"), { seed: 5, burnt: true, strip: 0.3 }).object, -4.6, 1.8, 1.9)]);
    const around = await surround(stage, s, { size: [40, 38], centre: [-3, -4], cell: 0.2, wind, time: number(values, "time"), bed: 0.14, stands, seed: 8, seconds: 12, haze: 0.006, speed: 6, dustiness: 0.35 }), l = around.ground, total = l.drift.sand.reduce((a, b) => a + b, 0), cube = (v: number) => Math.round(v * l.drift.cell ** 2 * 10) / 10, { before, in: came, out } = l.drift.budget;
    root.add(around.object);
    return { object: root, sample: (t) => around.sample(t), set: (v) => { for (const q of looks) q.set({ age: number(v, "age") }); }, dispose: () => { around.dispose(); for (const q of looks) q.dispose(); }, facts: () => ({ "Lay there, cubic metres": cube(before), "Blew in": cube(came), "Blew out": cube(out), "Lies there now": cube(total), "Deepest, metres": Math.round(Math.max(...l.drift.sand) * 100) / 100 }) };
  },
};
