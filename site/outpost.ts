import type { ShowScene, Stage } from "@moritzbrantner/asset-kit-core/stage";
import { flag, number } from "@moritzbrantner/asset-kit-core/stage";
import * as THREE from "three";
import { bodyPlan } from "../src/body.ts";
import { type BuildingKind, gate, hut, house, tower, wall } from "../src/build.ts";
import type { Building } from "../src/crew.ts";
import { land } from "../src/land.ts";
import { pump, turbine } from "../src/machines.ts";
import { clamp } from "../src/noise.ts";
import { highrise, pylon } from "../src/skyline.ts";
import { style } from "../src/styles.ts";
import { buildWreck } from "../src/wreck.ts";
import { belt, dust, smoke, tint } from "./air.ts";
import { age, bookOf, found, within, yardOf } from "./look.ts";

const FOG = "#a4836a", LOOP = 24, WIND = 288, SUN = 17;
const hard = (x: number, z: number) => 0.55 * Math.exp(-(((x + 7) / 9) ** 2 + ((z + 10) / 7) ** 2)) + 0.35 * Math.exp(-(((x - 11) / 8) ** 2 + ((z + 6) / 8) ** 2)) - 0.012 * Math.max(0, z);

export const outpost: ShowScene = {
  id: "outpost", title: "The outpost", mood: "dusk", ground: "none", haze: 0.0055, duration: LOOP, start: 5, bloom: 0.12, turnSky: 14,
  text: "A gate, a tower and a few roofs, built from one heap of scrap. Sand has blown against whatever stood in its way. Open the gate, or let it blow for a year more.",
  controls: [{ key: "gate", label: "Gate", type: "range", min: 0, max: 1, step: 0.02, value: 0.62, live: true }, { key: "age", label: "Age", type: "range", min: 0, max: 1, step: 0.02, value: 0.66, live: true }, { key: "blown", label: "Sand blown in", type: "range", min: 0, max: 2, step: 0.1, value: 1 }, { key: "lamps", label: "Lamps", type: "toggle", value: true, live: true }],
  camera: { position: [-3.6, 1.95, 15.5], target: [0.9, 2.75, 0], fov: 45 },
  build: (stage, values) => settle(stage, number(values, "blown"), { age: number(values, "age"), gate: number(values, "gate"), lamps: flag(values, "lamps") }),
};
type Live = { age: number; gate: number; lamps: boolean };
async function settle(stage: Stage, blown: number, live: Live) {
  const s = style("dustbowl"), yard = yardOf(s), root = new THREE.Group(), looks: { set(state: object): void; dispose(): void }[] = [], lamps: THREE.PointLight[] = [], bulbs: THREE.Mesh[] = [], stands: THREE.Object3D[] = [], jobs: Promise<unknown>[] = [];
  const place = (o: THREE.Object3D, x: number, z: number, turn = 0, y = hard(x, z)) => { const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = turn; g.add(o); root.add(g); stands.push(g); return g; };
  const wear = (o: THREE.Object3D, turn: number, more: { cell?: number; moving?: string[]; age?: number; burnt?: number; grain?: number } = {}) => {
    const { cell = 0.08, moving, burnt = 0, grain = 0.5 } = more, extra = more.age ?? 0;
    jobs.push(age(stage, s, o, { age: clamp(live.age + extra), grain, burnt, wind: within(WIND, turn) }, { cell, moving, sun: { toward: within(SUN, turn), height: 52 } }).then(({ look }) => looks.push({ set: (v) => look.set({ age: clamp((v as Live).age + extra) }), dispose: () => look.dispose() })));
  };
  const raise = (kind: BuildingKind, make: (ground: (x: number, z: number) => number) => Building, x: number, z: number, turn: number, moving: string[] = []) => {
    const y = hard(x, z), cos = Math.cos(turn), sin = Math.sin(turn), b = make((a, c) => hard(x + cos * a + sin * c, z - sin * a + cos * c) - y), g = place(b.object, x, z, turn, y);
    void kind;
    for (const l of b.lamps) {
      const bulb = yard.sphere(l.at, 0.045, "lamp"), cage = yard.turned([[0.02, 0.1], [0.12, 0.03], [0.125, 0.03], [0.03, 0.115], [0, 0.115]], "zinc", undefined, 14); cage.position.copy(l.at); bulb.userData.guide = true; bulb.material = new THREE.MeshStandardMaterial({ color: "#fff1d8", emissive: s.lamp, emissiveIntensity: 9 });
      b.object.add(cage, bulb); bulbs.push(bulb);
      const light = new THREE.PointLight(s.lamp, 9, 9, 1.7); light.position.copy(l.at).add(l.way.clone().multiplyScalar(0.14)); g.add(light); lamps.push(light);
    }
    wear(b.object, turn, { moving });
    return b;
  };
  const door = gate(yard, { seed: 3, open: 0 }), gateBuilt = raise("gate", () => door, 0, 0, 0, ["leaf-left", "leaf-right"]);
  void gateBuilt;
  raise("wall", (ground) => wall(yard, { seed: 2, length: 6.4, ground }), 5.75, -0.75, -0.10);
  raise("wall", (ground) => wall(yard, { seed: 5, length: 6.0, ground }), 11.7, -2.0, -0.32);
  raise("wall", (ground) => wall(yard, { seed: 9, length: 5.2, ground }), -5.2, -0.6, 0.08);
  raise("tower", (ground) => tower(yard, { seed: 4, height: 4.6, ground }), 6.2, -4.6, -0.35);
  raise("house", (ground) => house(yard, { seed: 2, ground }), -6.4, -9.2, 0.42);
  raise("hut", (ground) => hut(yard, { seed: 3, ground }), 1.5, -11.5, -0.12);
  raise("hut", (ground) => hut(yard, { seed: 11, ground }), 10.8, -10.5, -0.5);
  // The coach closes the wall on the left.
  const coach = buildWreck(yard, bodyPlan("coach"), { seed: 4, strip: 0.3, paint: s.paints[2], dents: 9 }); place(coach.object, -12.6, 0.4, 0.14); wear(coach.object, 0.14, { cell: 0.09, age: 0.12 });
  const car = buildWreck(yard, bodyPlan("saloon"), { seed: 8, strip: 0.22, paint: s.paints[0], dents: 7, open: 0.4 }), carAt = place(car.object, -6.6, 6.6, 0.62, hard(-6.6, 6.6) - 0.16); carAt.rotation.z = 0.05; wear(car.object, 0.62, { cell: 0.05, age: 0.1, grain: 0.75 });
  const burnt = buildWreck(yard, bodyPlan("van"), { seed: 2, strip: 0.35, burnt: true, dents: 6 }); place(burnt.object, 9.4, 4.6, 2.5, hard(9.4, 4.6) - 0.12); wear(burnt.object, 2.5, { cell: 0.06, burnt: 1 });
  const truck = buildWreck(yard, bodyPlan("pickup"), { seed: 6, paint: s.paints[1], dents: 3, flat: false }); place(truck.object, 2.7, -4.6, 1.1); wear(truck.object, 1.1, { cell: 0.06, age: -0.2, grain: 0.3 });
  const mill = turbine(yard, { seed: 3, height: 7.6, blades: 5, radius: 1.75 }), oil = pump(yard, { seed: 2, pace: 60 / LOOP * 3 }); mill.set({ speed: 6.4, toward: WIND }); place(mill.object, -1.9, -8.2, 0); wear(mill.object, 0, { moving: mill.moving, cell: 0.07 }); place(oil.object, 15.5, -9, 0.5); wear(oil.object, 0.5, { moving: oil.moving });
  for (const [key, x, z, turn, answer] of [["oil-drum", 3.1, 1.25, 0.4], ["oil-drum-blue", 3.75, 1.0, 1.4], ["tyre", -2.95, 1.5, 0.4], ["road-barrier", 3.4, 3.1, 0.5], ["road-barrier", -3.6, 3.6, -0.35], ["generator", 4.2, -3.2, 0.3], ["jerrycan", -3.35, 1.05, 0.8], ["drum-stove", -1.1, -5.8, 0], ["dustbins", 7.9, 0.7, 0.2], ["crate", 0.2, -8.9, 0.5], ["tool-chest", 3.9, -9.0, -0.3], ["gas-bottle", 4.8, 0.55, 0], ["plastic-chair", -0.2, -6.2, 2.4], ["rack", -9.4, -4.8, 0.5]] as [string, number, number, number, object?][]) jobs.push(found(stage, s, key, { age: live.age * 0.7, grain: 0.45, wind: within(WIND, turn) }, answer ?? {}, { sun: { toward: within(SUN, turn), height: 52 } }).then(({ object, look }) => { place(object, x, z, turn, hard(x, z) + 0.02); looks.push({ set: (v) => look.set({ age: (v as Live).age * 0.7 }), dispose: () => look.dispose() }); }));
  await Promise.all(jobs);
  // The gate stands open while the wind works, so that sand blows in there.
  door.swing(live.gate);
  const book = await bookOf(stage, s), ground = land(s, book, { size: [46, 34], centre: [1, 0], cell: 0.25, hard, wind: WIND, time: blown, bed: 0.12, objects: stands, seed: 4, dunes: 2.6, tracks: [{ line: [[-8, 60], [-3.5, 22], [-1.0, 10], [0, 3], [0.1, -3], [1.6, -8]] }, { line: [[14, 40], [5, 15], [0.8, 5], [0.2, -2]] }] });
  root.add(ground.object);
  // The city.
  const far: [THREE.Object3D, number, number, number, number][] = [[highrise(yard, { seed: 4, floors: 13, bays: [5, 3], ruin: 0.55 }), -46, -118, 0.5, -1.5], [highrise(yard, { seed: 7, floors: 9, bays: [6, 3], ruin: 0.7 }), -84, -104, 0.2, -2], [highrise(yard, { seed: 12, floors: 17, bays: [4, 3], ruin: 0.4 }), -14, -168, -0.3, -2], [highrise(yard, { seed: 15, floors: 7, bays: [7, 3], ruin: 0.8 }), 28, -150, 0.1, -2.5], [highrise(yard, { seed: 21, floors: 12, bays: [4, 4], ruin: 0.6 }), 74, -140, 0.6, -2], [pylon(yard, { seed: 1, height: 26 }), 33, -66, 0.4, -0.5], [pylon(yard, { seed: 2, height: 26, down: 0.7 }), 70, -88, 0.5, -0.5]];
  const skyline = new THREE.Group(); for (const [o, x, z, turn, down] of far) { o.position.set(x, ground.far(x, z) + down, z); o.rotation.y = turn; skyline.add(o); }
  const { look } = await age(stage, s, skyline, { age: 0.6, grain: 0.5, wind: WIND, ground: 0 }, { cell: 1.2, edges: false, holes: false }); looks.push(look); skyline.traverse((o) => { o.userData.guide = true; }); root.add(skyline);
  const blow = dust({ wind: WIND, speed: 6, area: [44, 30], centre: [0, 2], color: "#e0b184", ground: ground.height, seconds: LOOP, strength: 0.42 }), fumes = smoke(new THREE.Vector3(1.6, 4.2, -13.2), WIND, { seconds: LOOP, strength: 0.4 });
  root.add(blow.object, fumes.object, belt(FOG), tint({ fog: FOG, sun: "#ffb070", power: 1.25, sky: 0.95 }));
  const set = (v: Live) => { door.swing(v.gate); for (const l of looks) l.set(v); for (const l of lamps) l.visible = v.lamps; for (const b of bulbs) (b.material as THREE.MeshStandardMaterial).emissiveIntensity = v.lamps ? 9 : 0; };
  set(live);
  return { object: root, sample: (t: number) => { mill.sample(t); oil.sample(t); blow.sample(t); fumes.sample(t); }, set: (v: Record<string, unknown>) => set({ age: v.age as number, gate: v.gate as number, lamps: v.lamps as boolean }), dispose: () => { for (const l of looks) l.dispose(); } };
}
