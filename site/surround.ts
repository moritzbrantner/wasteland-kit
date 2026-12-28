// What stands behind a scene: half-buried wrecks, a line of poles, the city and the air in between. So that nothing is
// shown on an empty plain, and each wasteland looks like itself in every scene.
import type { Stage } from "@moritzbrantner/asset-kit-core/stage";
import * as THREE from "three";
import { bodyPlan } from "../src/body.ts";
import { wall } from "../src/build.ts";
import { land, type Land, type LandOptions } from "../src/land.ts";
import { step } from "../src/noise.ts";
import { highrise, poles, pylon } from "../src/skyline.ts";
import type { Style } from "../src/styles.ts";
import { buildWreck } from "../src/wreck.ts";
import { belt, dust, tint } from "./air.ts";
import { age, bookOf, within, yardOf } from "./look.ts";
import { flood } from "./water.ts";

export type Surround = { object: THREE.Group; ground: Land; sample(t: number): void; dispose(): void };
type Options = Omit<LandOptions, "size" | "objects"> & { size?: [number, number]; /** What the scene is about, already in place. */ stands: THREE.Object3D[]; /** Level of the water where there is any. Without one the yard is an island. */ level?: number; seconds: number; haze: number; near?: boolean; speed?: number; dustiness?: number; /** The sun of the mood times this. */ power?: number };

export async function surround(stage: Stage, s: Style, options: Options): Promise<Surround> {
  const { stands, level, seconds, haze, near = true, speed = 4.5, dustiness = 0.2, power = 1, ...rest } = options, wet = s.weather.water > 0, frost = s.weather.frost > 0, deep = level ?? -0.06, own = options.hard ?? (() => 0), root = new THREE.Group(), yard = yardOf(s), others: THREE.Object3D[] = [], looks: { dispose(): void }[] = [];
  const hard = (x: number, z: number) => own(x, z) - (wet && level === undefined ? 0.42 * step(4.6, 9, Math.hypot(x, z)) : 0);
  const put = async (o: THREE.Object3D, x: number, z: number, turn: number, down = 0, burnt = 0) => { const g = new THREE.Group(); g.position.set(x, hard(x, z) - down, z); g.rotation.set(0, turn, 0.04 * Math.sin(x)); g.add(o); root.add(g); others.push(g); looks.push((await age(stage, s, o, { age: 0.72, grain: 0.6, burnt, wind: within(options.wind, turn) }, { cell: 0.11 })).look); };
  if (near) await Promise.all([
    put(buildWreck(yard, bodyPlan("van"), { seed: 5, burnt: true, strip: 0.4 }).object, -10.6, -5.6, 0.9, 0.22, 1),
    put(buildWreck(yard, bodyPlan("saloon"), { seed: 9, strip: 0.35, dents: 8, paint: s.paints[2] }).object, -3.4, -12.8, 2.1, 0.3),
    put(buildWreck(yard, bodyPlan("pickup"), { seed: 4, strip: 0.5, dents: 6, paint: s.paints[0] }).object, 6.6, -13.8, 0.4, 0.15),
    put(wall(yard, { seed: 7, length: 6 }).object, -14.2, -11.6, 0.55),
  ]);
  const book = await bookOf(stage, s), ground = land(s, book, { size: near ? [40, 38] : [16, 16], centre: near ? [-3, -4] : [0, 0], cell: 0.25, bed: 0.08, dunes: wet ? 0 : frost ? 1.8 : 2.4, seed: 3, ...rest, ...(wet ? { bed: 0.02, time: 0 } : {}), hard, objects: wet ? [] : [...stands, ...others] });
  root.add(ground.object);
  const skyline = new THREE.Group(), stand = (o: THREE.Object3D, x: number, z: number, turn: number, down: number) => { o.position.set(x, (wet ? deep - 1 : ground.far(x, z)) - down, z); o.rotation.y = turn; skyline.add(o); };
  const salt = s.id === "saltpan";
  if (!salt) for (const [i, [x, z, floors, turn]] of [[-58, -92, 8, 0.75], [-150, -96, 15, 0.3], [-26, -178, 17, -0.35], [-92, -128, 10, 0.1], [30, -132, 6, 0.2], [-138, -18, 8, 1.2]].entries()) stand(highrise(yard, { seed: i * 3 + 4, floors, bays: [i % 2 ? 4 : 6, 3], ruin: 0.4 + 0.1 * (i % 4) }), x, z, turn, 2);
  for (const [i, [x, z, down]] of [[-40, -48, 0], [-74, -26, 0.7], [22, -70, 0]].entries()) stand(pylon(yard, { seed: i + 1, height: 24, down }), x, z, 0.75, 0.5);
  skyline.add(poles(yard, [[-44, 8], [-31, -5.5], [-19, -17], [-5, -27], [10, -35], [26, -41]], { seed: 2, ground: wet ? () => deep - 0.4 : ground.far }));
  looks.push((await age(stage, s, skyline, { age: 0.6, grain: 0.5 }, { cell: 1.2, edges: false, holes: false })).look);
  skyline.traverse((o) => { o.userData.guide = true; });
  root.add(skyline, tint({ fog: s.air.color, power }), belt(s.air.color, { high: 0.26 }));
  const water = wet ? flood(700, deep, s.air.color, haze) : undefined, blow = wet ? undefined : dust({ wind: options.wind, speed, area: near ? [40, 38] : [16, 16], centre: near ? [-3, -4] : [0, 0], color: frost ? "#eef3fa" : salt ? "#f4f0e6" : "#dcb48c", ground: ground.height, seconds, strength: dustiness, grains: frost ? 1500 : 500 });
  if (water) root.add(water.object); if (blow) root.add(blow.object);
  return { object: root, ground, sample: (t) => { water?.sample(t); blow?.sample(t); }, dispose: () => { for (const l of looks) l.dispose(); (water?.object as unknown as { dispose?: () => void } | undefined)?.dispose?.(); } };
}
