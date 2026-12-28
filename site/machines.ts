import { type Control, number, type ShowScene, text } from "@moritzbrantner/asset-kit-core/stage";
import * as THREE from "three";
import { pump, rotorSpeed, sail, still, turbine, wagon } from "../src/machines.ts";
import { style } from "../src/styles.ts";
import { smoke } from "./air.ts";
import { age, styleChoice, yardOf } from "./look.ts";
import { surround } from "./surround.ts";

const WIND = 205;
const views: Record<string, { position: [number, number, number]; target: [number, number, number]; fov: number }> = {
  pump: { position: [4.6, 2.3, 6.4], target: [-0.35, 1.7, 0], fov: 38 }, blades: { position: [5.6, 4.4, 7.4], target: [-0.2, 4.6, 0], fov: 46 }, drums: { position: [3.4, 3.4, 5], target: [0, 3.1, 0], fov: 42 }, still: { position: [2.4, 1.75, 2.9], target: [0.95, 1.02, 0], fov: 40 },
};
export const machines: ShowScene = {
  id: "machines", title: "Made to work", group: "See it work", mood: "day", ground: "none", haze: 0.0055, duration: 24, start: 1.3, turnSky: 30,
  text: "An oil pump whose rod goes straight because the head is an arc, rotors that keep their ratio to the wind, and a still that turns heat into litres. Turn the wind up, or the fire.",
  controls: [{ key: "machine", label: "Machine", type: "choice", value: "pump", options: [["pump", "Oil pump"], ["blades", "Wind turbine"], ["drums", "Drum rotor"], ["still", "Water still"]].map(([value, label]) => ({ value, label })) }, styleChoice,
    { key: "wind", label: "Wind, m/s", type: "range", min: 0, max: 20, step: 0.5, value: 7, live: true }, { key: "toward", label: "Wind blows towards", type: "range", min: 0, max: 360, step: 5, value: WIND, live: true }, { key: "heat", label: "Fire, watts", type: "range", min: 500, max: 8000, step: 100, value: 3500, live: true }, { key: "age", label: "Age", type: "range", min: 0, max: 1, step: 0.02, value: 0.5, live: true }, { key: "seed", label: "Seed", type: "seed", value: 1 }],
  camera: views.pump,
  async build(stage, values) {
    const s = style(text(values, "style")), kind = text(values, "machine"), seed = number(values, "seed"), yard = yardOf(s), root = new THREE.Group(), turbine_ = kind === "blades" || kind === "drums" ? turbine(yard, { seed, kind: kind as "blades", ...(kind === "blades" ? { height: 5.2 } : {}) }) : undefined, boil = kind === "still" ? still(yard, { seed, heat: number(values, "heat") }) : undefined, m = turbine_ ?? boil ?? pump(yard, { seed, pace: 7.5 });
    const { look } = await age(stage, s, m.object, { age: number(values, "age"), grain: 0.4, wind: WIND }, { cell: kind === "still" ? 0.03 : 0.055, moving: m.moving }), around = await surround(stage, s, { wind: WIND, time: 0.6, stands: [m.object], seconds: 24, haze: 0.0055 });
    root.add(m.object, around.object);
    const fumes = boil ? smoke(new THREE.Vector3(0, 2.1, -0.46), WIND, { seconds: 24, size: 0.45, strength: 0.4 }) : undefined; if (fumes) root.add(fumes.object);
    let now = values;
    const set = (v: typeof values) => { now = v; look.set({ age: number(v, "age") }); turbine_?.set({ speed: number(v, "wind"), toward: number(v, "toward") }); boil?.set(number(v, "heat")); };
    set(values);
    return {
      object: root, camera: views[kind], sample: (t) => { m.sample(boil ? t + 400 : t); fumes?.sample(t); around.sample(t); }, set, dispose: () => { look.dispose(); around.dispose(); },
      facts: (): Record<string, string | number> => {
        const d = m.data as Record<string, number>, round = (v: number, n = 1) => Math.round(v * 10 ** n) / 10 ** n;
        if (turbine_) { const turns = rotorSpeed(number(now, "wind"), d.tipSpeedRatio, d.radius); return { "Turns a minute": round(turns * 60), "Alternator, turns a minute": Math.round(turns * 60 * d.belt), "Tips against wind": d.tipSpeedRatio, Watts: Math.round(turbine_.watts(number(now, "wind"))) }; }
        if (boil) { const q = boil.state(3600); return { "Litres an hour": round(18 - q.boiler, 2), "Fire, watts": number(now, "heat") }; }
        return { "Strokes a minute": d.strokesPerMinute, "Stroke, metres": round(d.stroke, 2), "Motor, turns a minute": Math.round(d.strokesPerMinute * d.gear * d.belt) };
      },
    };
  },
};

const oval = (u: number): [number, number] => { const a = u * Math.PI * 2; return [Math.cos(a) * 11, Math.sin(a) * 30 - 6 + Math.sin(a * 2) * 2]; };
export const sailing: ShowScene = {
  id: "sail", title: "Across the salt pan", group: "See it work", mood: "day", ground: "none", haze: 0.005, duration: 24, start: 2, turnSky: 60,
  text: "Car axles, a seat and a patched sail. The wind is the only engine: the wagon slows where it points too close to it and runs where the wind comes from the side. Each wheel turns as far as it rolls.",
  controls: [{ ...styleChoice, value: "saltpan" } as Control, { key: "wind", label: "Wind, m/s", type: "range", min: 5, max: 14, step: 0.5, value: 9 }, { key: "toward", label: "Wind blows towards", type: "range", min: 0, max: 360, step: 10, value: 180 }, { key: "seed", label: "Seed", type: "seed", value: 2 }],
  camera: { position: [5.6, 1.9, 4.6], target: [0, 1.75, 0], fov: 46 },
  async build(stage, values) {
    const s = style(text(values, "style")), wind = { speed: number(values, "wind"), toward: number(values, "toward") }, m = wagon(yardOf(s), { seed: number(values, "seed") }), root = new THREE.Group(), course = sail(oval, wind);
    const line = Array.from({ length: 161 }, (_, i) => oval(i / 160)), hard = (x: number, z: number) => 0.18 * Math.sin(x * 0.11 + 0.5) * Math.cos(z * 0.09);
    m.sample(0);
    const { look } = await age(stage, s, m.object, { age: 0.45, grain: 0.35 }, { cell: 0.05, moving: m.moving }), around = await surround(stage, s, { size: [44, 84], centre: [0, -6], cell: 0.35, hard, wind: wind.toward, time: s.weather.water ? 0 : 0.15, bed: 0.05, seed: 6, dunes: s.weather.water ? 0 : 1.2, tracks: [{ line, gauge: 0.98, wide: 0.16 }, { line, gauge: 0, wide: 0.12 }], stands: [], near: false, level: -0.5, seconds: 24, haze: 0.005, speed: wind.speed * 0.8 }), go = m.ride(course, around.ground.height), pace = course.seconds / 24;
    // The world goes past and the wagon stays, so that the visitor's camera rides along.
    const world = new THREE.Group(); world.add(m.object, around.object); root.add(world);
    const rides = m.object.position;
    return { object: root, sample: (t) => { go(t * Math.max(1, Math.round(1 / pace)) * pace); around.sample(t); world.position.set(-rides.x, -rides.y, -rides.z); }, facts: () => ({ "Seconds a lap": Math.round(course.seconds * 10) / 10, "Fastest, km/h": Math.round(Math.max(...Array.from({ length: 200 }, (_, i) => course.at(i / 200 * course.seconds).speed)) * 36) / 10, "Slowest, km/h": Math.round(Math.min(...Array.from({ length: 200 }, (_, i) => course.at(i / 200 * course.seconds).speed)) * 36) / 10 }), dispose: () => { look.dispose(); around.dispose(); } };
  },
};
