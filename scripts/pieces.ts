// The list of pieces that become files: which body, which building, which machine, in which wasteland, and how worn.
// `bake.ts` draws each one. Everything here is made by the systems in `src/`.
import { reduce } from "@moritzbrantner/asset-kit-core";
import type { Collision } from "@moritzbrantner/asset-kit-core";
import * as THREE from "three";
import { type BodyPlan, bodies, bodyPlan } from "../src/body.ts";
import { type BuildingKind, buildings, gate } from "../src/build.ts";
import type { Building } from "../src/crew.ts";
import type { Age } from "../src/decay.ts";
import { sweep } from "../src/field.ts";
import { icicles } from "../src/ice.ts";
import { type Machine, pump, record, still, turbine, wagon } from "../src/machines.ts";
import { carPanel, container, corrugated, drum, oldTyre, pallet, plate, type Scrap, sign } from "../src/scrap.ts";
import { rect } from "../src/sheet.ts";
import { highrise, poles, pylon } from "../src/skyline.ts";
import { type Style, styles } from "../src/styles.ts";
import { buildWreck, partsList, type WreckState } from "../src/wreck.ts";
import { plainYard } from "../src/yard.ts";

export type Made = { object: THREE.Object3D; moving?: string[]; clips?: THREE.AnimationClip[]; collision: Collision; data?: Record<string, unknown> };
export type Entry = { key: string; title: string; family: string; style: Style; /** Edge of the pictures in pixels. */ size: number; /** Most triangles of the finest level. */ triangles: number; age: Partial<Age>; cell: number; make(): Made | Promise<Made> };

const round = (v: number, n = 3) => Math.round(v * 10 ** n) / 10 ** n, list = (v: THREE.Vector3) => v.toArray().map((x) => round(x));
/** Boxes along one axis, each as high and wide as what is there. */
export function slices(object: THREE.Object3D, count: number, axis: 0 | 1 | 2 = 0): Collision {
  const all = new THREE.Box3().setFromObject(object), low = all.min.getComponent(axis), long = (all.max.getComponent(axis) - low) / count, boxes = Array.from({ length: count }, () => new THREE.Box3()), p = new THREE.Vector3();
  object.updateMatrixWorld(true);
  sweep(object, Math.min(long * 0.5, 0.06), (x, y, z) => { p.set(x, y, z); boxes[Math.min(count - 1, Math.max(0, Math.floor((p.getComponent(axis) - low) / long)))].expandByPoint(p); });
  return { boxes: boxes.filter((b) => !b.isEmpty()).map((b) => { b.min.setComponent(axis, Math.max(b.min.getComponent(axis), low)); return { min: list(b.min), max: list(b.max) }; }) };
}
const whole = (object: THREE.Object3D): Collision => { const b = new THREE.Box3().setFromObject(object); return { boxes: [{ min: list(b.min), max: list(b.max) }] }; };
/** Every part of a building as the box it is. Containers and stairs, which one walks into and up, keep their shape. */
async function partsMesh(b: Building): Promise<Collision> {
  const vertices: number[][] = [], triangles: number[][] = [], corners = [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]], faces = [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [3, 7, 6], [3, 6, 2], [0, 4, 7], [0, 7, 3], [1, 2, 6], [1, 6, 5]];
  b.object.updateMatrixWorld(true);
  for (const p of b.parts) {
    if (p.kind === "container" || p.kind === "stairs") {
      const less = await reduce(p.node, 0.12, 0.012), v = new THREE.Vector3();
      less.updateMatrixWorld(true);
      // The copy has lost its parent, so it is placed like the part.
      const place = p.node.matrixWorld.clone().multiply(less.matrixWorld.clone().invert());
      less.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; const first = vertices.length, { position } = m.geometry.attributes, index = m.geometry.index!; for (let i = 0; i < position.count; i++) vertices.push(list(v.fromBufferAttribute(position, i).applyMatrix4(m.matrixWorld).applyMatrix4(place))); for (let i = 0; i < index.count; i += 3) triangles.push([0, 1, 2].map((k) => first + index.getX(i + k))); });
      continue;
    }
    const first = vertices.length;
    for (const c of corners) vertices.push(list(new THREE.Vector3(...c.map((s, i) => s * p.half[i]) as [number, number, number]).applyQuaternion(p.turn).add(p.at)));
    for (const f of faces) triangles.push(f.map((i) => first + i));
  }
  return { mesh: { vertices, triangles } };
}

const entries: Entry[] = [], [dustbowl, ironfrost, drowned, saltpan] = styles;
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

// ---- wrecks ----
const wreck = (s: Style, plan: BodyPlan, state: string, change: Partial<WreckState>, age: Partial<Age> = {}) => entries.push({
  key: `${s.id}-${plan.id}-${state}`, title: `${s.title}: ${plan.title.toLowerCase()}, ${state}`, family: "Wrecks", style: s, size: plan.id === "coach" ? 2048 : 2048, triangles: plan.id === "coach" ? 40_000 : 30_000, cell: 0.05, age: { age: 0.66, grain: 0.5, ...age },
  make() {
    const w = buildWreck(plainYard(s), plan, change);
    return { object: w.object, collision: slices(w.object, 8), data: { forward: [1, 0, 0], height: round(w.height), ...partsList(w) } };
  },
});
styles.forEach((s, i) => bodies.forEach((plan, k) => { if ((i + k) % 2 === 0) wreck(s, plan, "parked", { seed: 11 + i * 4 + k, paint: s.paints[(i + k * 2) % s.paints.length], strip: 0.06 * k, dents: 4 + i }); }));
wreck(ironfrost, bodyPlan("saloon"), "stripped", { seed: 31, strip: 0.6, open: 0.4, paint: ironfrost.paints[2] }); wreck(saltpan, bodyPlan("pickup"), "stripped", { seed: 32, strip: 0.55, paint: saltpan.paints[0] }); wreck(dustbowl, bodyPlan("coach"), "stripped", { seed: 33, strip: 0.5, dents: 9, paint: dustbowl.paints[2] });
for (const [i, id] of ["saloon", "van", "pickup"].entries()) wreck(dustbowl, bodyPlan(id), "burnt", { seed: 41 + i, burnt: true, strip: 0.3, dents: 6 }, { burnt: 1, grain: 0.4 });
wreck(drowned, bodyPlan("saloon"), "crushed", { seed: 51, crush: 1, strip: 0.4, paint: drowned.paints[1] }); wreck(dustbowl, bodyPlan("van"), "crushed", { seed: 52, crush: 0.85, strip: 0.4, paint: dustbowl.paints[0] });

// ---- parts that came off ----
for (const [id, title] of [["door-front-right", "Car door"], ["bonnet", "Bonnet"], ["boot-lid", "Boot lid"], ["wheel-front-left", "Wheel"], ["seat-1-left", "Car seat"], ["engine", "Engine"], ["battery", "Battery"], ["radiator", "Radiator"], ["bumper-front", "Bumper"]] as const) entries.push({
  key: `loot-${id.replace(/-(right|left)$/, "").replace("-1", "")}`, title, family: "Loot", style: dustbowl, size: 512, triangles: 6000, cell: 0.03, age: { age: 0.55, grain: 0.3 },
  make() { const w = buildWreck(plainYard(dustbowl), bodyPlan("saloon"), { seed: 8, strip: 1, paint: dustbowl.paints[2] }), object = w.loot.get(id)!, part = w.parts.find((p) => p.id === id)!; return { object, collision: whole(object), data: { mass: part.mass, kind: part.kind, needs: part.needs } }; },
});

// ---- buildings ----
const building = (s: Style, kind: BuildingKind, seed: number, name: string = kind) => entries.push({
  key: `${s.id}-${name}`, title: `${s.title}: ${{ hut: "hut", tower: "watchtower", wall: "wall", gate: "gate", house: "container house" }[kind]}${name === kind ? "" : ` ${name.split("-")[1]}`}`, family: "Buildings", style: s, size: 2048, triangles: kind === "hut" || kind === "tower" ? 45_000 : 32_000, cell: 0.06, age: { age: 0.62, grain: 0.5 },
  async make() {
    const yard = plainYard(s), b: Building = kind === "gate" ? gate(yard, { seed }) : buildings[kind](yard, { seed });
    if (s.weather.frost && kind !== "wall" && kind !== "gate") icicles(yard, b, seed);
    const swings = kind === "gate" ? b as ReturnType<typeof gate> : undefined, held = b.hold();
    if (swings) swings.swing(0);
    const collision = await partsMesh(b), clips = swings ? [record({ object: b.object, moving: ["leaf-left", "leaf-right"], sample: (t) => swings.swing(t / 2.5), period: 2.5, data: {} }, "open")] : undefined;
    return { object: b.object, moving: swings ? ["leaf-left", "leaf-right"] : undefined, clips, collision, data: { doors: b.doors.map((d) => ({ at: list(d.at), way: list(d.way), width: round(d.width), height: round(d.height) })), lamps: b.lamps.map((l) => ({ at: list(l.at), way: list(l.way) })), mass: Math.round(b.parts.reduce((m, p) => m + p.mass, 0)), hardestJointNewtons: Math.round(Math.max(...held.load)), builtFrom: Object.fromEntries(Object.entries(b.used).filter(([, n]) => n)), parts: b.parts.map((p) => ({ name: p.name, kind: p.kind, mass: round(p.mass, 1), at: list(p.at) })) } };
  },
});
styles.forEach((s, i) => { for (const kind of ["hut", "tower", "gate", "house"] as const) building(s, kind, i + 2); building(s, "wall", 2 + i * 3, "wall-a"); building(s, "wall", 3 + i * 3, "wall-b"); });

// ---- machines ----
const machine = (s: Style, name: string, title: string, seconds: number | undefined, make: () => Machine, static_: number) => entries.push({
  key: `${s.id}-${name}`, title: `${s.title}: ${title}`, family: "Machines", style: s, size: 2048, triangles: 24_000, cell: 0.05, age: { age: 0.5, grain: 0.35 },
  make() { const m = make(); m.sample(0); return { object: m.object, moving: m.moving, clips: [record(m, "run", seconds)], collision: slices(m.object, static_, name.startsWith("rotor") ? 1 : 0), data: m.data }; },
});
for (const s of [dustbowl, ironfrost]) machine(s, "pump", "oil pump", undefined, () => pump(plainYard(s), { seed: 2, pace: 10 }), 8);
for (const s of [dustbowl, saltpan]) machine(s, "rotor-blades", "wind turbine", undefined, () => turbine(plainYard(s), { seed: 3, kind: "blades" }), 5);
for (const s of [ironfrost, drowned]) machine(s, "rotor-drums", "drum rotor", undefined, () => turbine(plainYard(s), { seed: 2, kind: "drums" }), 5);
for (const s of [dustbowl, saltpan]) { machine(s, "still", "water still", undefined, () => still(plainYard(s), { seed: 2 }), 5); machine(s, "sail-wagon", "sail wagon", undefined, () => wagon(plainYard(s), { seed: 2 }), 5); }

// ---- the pile ----
const scrap = (s: Style, name: string, title: string, make: () => Scrap, size = 512) => entries.push({
  key: `${s.id}-${name}`, title: `${s.title}: ${title}`, family: "Scrap", style: s, size, triangles: name === "container" ? 16_000 : 5000, cell: name === "container" ? 0.06 : 0.03, age: { age: 0.62, grain: 0.35 },
  async make() { const p = make(), o = new THREE.Group(); o.add(p.object); const b = new THREE.Box3().setFromObject(o); p.object.position.y -= b.min.y; o.updateMatrixWorld(true); const collision: Collision = name === "container" ? await shape(o) : whole(o); return { object: o, collision, data: { mass: round(p.mass, 1) } }; },
});
async function shape(o: THREE.Object3D): Promise<Collision> { const less = await reduce(o, 0.1, 0.01), vertices: number[][] = [], triangles: number[][] = [], v = new THREE.Vector3(); less.updateMatrixWorld(true); less.traverse((q) => { const m = q as THREE.Mesh; if (!m.isMesh) return; const first = vertices.length, { position } = m.geometry.attributes, index = m.geometry.index!; for (let i = 0; i < position.count; i++) vertices.push(list(v.fromBufferAttribute(position, i).applyMatrix4(m.matrixWorld))); for (let i = 0; i < index.count; i += 3) triangles.push([0, 1, 2].map((k) => first + index.getX(i + k))); }); return { mesh: { vertices, triangles } }; }
styles.forEach((s, i) => {
  const y = plainYard(s), box = (w: number, h: number) => rect(-w / 2, -h / 2, w / 2, h / 2);
  scrap(s, "sheet-zinc", "corrugated sheet", () => corrugated(y, box(0.86, 2.1), { seed: 4 + i, torn: 0.35, role: "zinc" })); scrap(s, "sheet-painted", "painted sheet", () => corrugated(y, box(0.9, 1.8), { seed: 9 + i, torn: 0.5, tint: s.paints[i % s.paints.length] }));
  scrap(s, "sign", "road sign", () => sign(y, 3 + i)); scrap(s, "drum", "oil drum", () => drum(y, s.paints[(i * 2 + 1) % s.paints.length])); scrap(s, "container", "shipping container", () => container(y, s.paints[(i + 2) % s.paints.length], { seed: i + 1, doors: 0.7 }), 2048);
});
for (const [s, n] of [[dustbowl, 1], [ironfrost, 2]] as const) { const y = plainYard(s); scrap(s, "pallet", "pallet", () => pallet(y, n)); scrap(s, "plate", "steel plate", () => plate(y, 1.1, 0.8, { seed: n, tint: s.paints[n] })); scrap(s, "door", "car door, patched", () => carPanel(y, "door", s.paints[n + 2], n)); }
scrap(dustbowl, "tyre", "tyre", () => oldTyre(plainYard(dustbowl)));

// ---- the city, for the distance ----
const far = (key: string, title: string, make: () => THREE.Object3D, size = 1024) => entries.push({ key: `far-${key}`, title, family: "Skyline", style: dustbowl, size, triangles: 30_000, cell: 0.7, age: { age: 0.6, grain: 0.4 }, make() { const object = make(); return { object, collision: whole(object) }; } });
far("highrise-a", "Ruined high-rise, twelve floors", () => highrise(plainYard(dustbowl), { seed: 4, floors: 12 })); far("highrise-b", "Ruined high-rise, seven floors", () => highrise(plainYard(dustbowl), { seed: 7, floors: 7, bays: [6, 3], ruin: 0.7 })); far("pylon", "Pylon", () => pylon(plainYard(dustbowl), { seed: 1 })); far("pylon-fallen", "Pylon, bent over", () => pylon(plainYard(dustbowl), { seed: 2, down: 0.7 })); far("poles", "Telegraph line", () => poles(plainYard(dustbowl), [[-30, 0], [-15, 0.6], [0, 0], [15, -0.4], [30, 0.5]], { seed: 2 }));
void cap;
export { entries };
