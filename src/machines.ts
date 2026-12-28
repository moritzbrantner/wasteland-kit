// Machines made from what lay about, and they work: an oil pump that nods, a rotor that turns to the wind, a still that
// drips, a wagon that sails. Each is a function of time. Rods keep their length, belts keep their ratio, wheels roll.
import * as THREE from "three";
import { random } from "@moritzbrantner/asset-kit-core";
import { bead, lashing, V } from "./crew.ts";
import { clamp } from "./noise.ts";
import { bar, carPanel, drum, girth, type Bar } from "./scrap.ts";
import { carry, type P2, rect, sheet } from "./sheet.ts";
import { type Role, span } from "./styles.ts";
import { rim, wheel } from "./wheel.ts";
import type { Tint, Yard } from "./yard.ts";

export type Machine = {
  object: THREE.Group;
  /** Names of the nodes that move. Everything else stands still. */
  moving: string[];
  sample(time: number): void;
  /** Seconds after which it repeats, for a clip. */
  period: number;
  data: Record<string, unknown>;
};
const TAU = Math.PI * 2, X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1);
const node = (name: string, parent: THREE.Object3D, x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.name = name; g.position.set(x, y, z); parent.add(g); return g; };
/** A long piece between two points, from the same stock as the buildings. */
function stick(yard: Yard, kind: Bar, a: THREE.Vector3, b: THREE.Vector3, seed: number, r = girth[kind]) {
  const o = bar(yard, kind, a.distanceTo(b), seed, r).object;
  o.position.copy(a).lerp(b, 0.5); o.quaternion.setFromUnitVectors(Y, b.clone().sub(a).normalize());
  return o;
}
/** A flat belt round two pulleys that lie in one XY plane. */
export function belt(yard: Yard, a: P2, ra: number, b: P2, rb: number, z: number, wide = 0.035): THREE.Mesh {
  const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy), way = Math.atan2(dy, dx), lean = Math.acos(clamp((ra - rb) / d, -1, 1)), pts: THREE.Vector3[] = [], out: THREE.Vector3[] = [];
  const arc = (c: P2, r: number, from: number, to: number) => { const n = Math.max(5, Math.ceil(Math.abs(to - from) / 0.2)); for (let i = 0; i <= n; i++) { const t = from + (to - from) * i / n; pts.push(V(c[0] + Math.cos(t) * (r + 0.004), c[1] + Math.sin(t) * (r + 0.004), z)); out.push(V(Math.cos(t), Math.sin(t), 0)); } };
  arc(a, ra, way + lean, way + TAU - lean); arc(b, rb, way - lean, way + lean);
  pts.push(pts[0].clone()); out.push(out[0]);
  return yard.mesh(carry([[-wide / 2, -0.004], [wide / 2, -0.004], [wide / 2, 0.004], [-wide / 2, 0.004]], pts, (i) => out[i], span.rubber, true), "rubber");
}
/** Length of the belt, which must not change. */
export const beltLength = (d: number, ra: number, rb: number) => { const lean = Math.acos((ra - rb) / d); return 2 * d * Math.sin(lean) + ra * (TAU - 2 * lean) + rb * 2 * lean; };

// ---- pump ----
export type PumpPlan = { seed?: number; /** Strokes a minute. */ pace?: number };
export function pump(yard: Yard, plan: PumpPlan = {}): Machine & { solve(crank: number): { beam: number; tail: P2; pin: P2; rod: number } } {
  const { seed = 1, pace = 9 } = plan, rnd = random(`pump/${seed}`), { style } = yard, root = new THREE.Group(), P: P2 = [0, 3.05], C: P2 = [-1.62, 1.12], R = 1.72, back = 1.55, crank = 0.4, reach = Math.hypot(P[0] - back - C[0], P[1] - C[1]), tint = rnd.pick(style.paints), second = rnd.pick(style.paints), gear = 14, rimR = 0.27, pulley = 0.055, motorAt: P2 = [-2.62, 0.62], shaft: P2 = [C[0], C[1]], put = (...o: THREE.Object3D[]) => root.add(...o);
  root.name = "pump";
  // Skid, A-frame and gearbox stand.
  for (const s of [-1, 1]) {
    put(stick(yard, "beam", V(-3.05, 0.09, s * 0.5), V(1.35, 0.09, s * 0.5), seed + s, 0.09));
    const top = V(0, P[1] - 0.12, s * 0.16);
    for (const x of [-0.95, 0.95]) put(stick(yard, "beam", V(x, 0.16, s * 0.5), top.clone().setX(x * 0.09), seed + x * 3 + s, 0.05), yard.plate(new THREE.Shape([[-0.12, -0.1], [0.12, -0.1], [0.05, 0.12], [-0.05, 0.12]].map(([a, b]) => new THREE.Vector2(a, b))), 0.012, "steel").translateX(x).translateY(0.27).translateZ(s * 0.56));
    for (const [x0, y0, x1, y1] of [[-0.62, 1.15, 0.62, 1.15], [-0.35, 2.0, 0.35, 2.0]]) { const t = (y0 - 0.16) / (P[1] - 0.28), z = s * (0.5 + (0.16 - 0.5) * t + 0.055); put(stick(yard, "pipe", V(x0, y0, z), V(x1, y1, z), seed + y0 * 7)); }
    put(stick(yard, "beam", V(C[0] - 0.3, 0.16, s * 0.24), V(C[0] - 0.22, C[1] - 0.27, s * 0.2), seed + 30 + s), stick(yard, "beam", V(C[0] + 0.3, 0.16, s * 0.24), V(C[0] + 0.22, C[1] - 0.27, s * 0.2), seed + 33 + s));
  }
  for (const x of [-2.9, -1.95, -1.3, -0.95, 0.95, 1.25]) put(stick(yard, "beam", V(x, 0.09, -0.42), V(x, 0.09, 0.42), seed + x, 0.06));
  for (const x of [-0.95, 0.95]) put(stick(yard, "timber", V(x, -0.03, -0.85), V(x, -0.03, 0.85), seed + x + 50, 0.08));
  put(stick(yard, "timber", V(-2.8, -0.03, -0.85), V(-2.8, -0.03, 0.85), seed + 61, 0.08));
  put(yard.box(0.62, 0.54, 0.34, "iron", [C[0], C[1], 0], undefined, 0.03), yard.box(0.7, 0.04, 0.4, "iron", [C[0], C[1] + 0.02, 0]), yard.box(0.74, 0.03, 0.5, "steel", [C[0], C[1] - 0.28, 0]));
  put(yard.bolts([-0.32, -0.16, 0, 0.16, 0.32].flatMap((x) => [-0.185, 0.185].map((z) => ({ at: V(C[0] + x, C[1] + 0.045, z), facing: Y }))), 0.014));
  put(yard.rod(V(C[0], C[1], -0.42), V(C[0], C[1], 0.42), 0.05, "steel"), yard.rod(V(0, P[1], -0.24), V(0, P[1], 0.24), 0.045, "steel"));
  for (const s of [-1, 1]) put(yard.box(0.2, 0.16, 0.09, "iron", [0, P[1] - 0.05, s * 0.16], undefined, 0.02));
  // Walking beam with the head that a cable lies on.
  const beam = node("beam", root, P[0], P[1], 0), up = 0.13;
  beam.add(stick(yard, "beam", V(-back - 0.12, up, 0), V(R * 0.86, up, 0), seed + 70, 0.085));
  const head: P2[] = [], a0 = -0.62, a1 = 0.46;
  for (let i = 0; i <= 22; i++) { const a = a0 + (a1 - a0) * i / 22; head.push([Math.cos(a) * R, Math.sin(a) * R]); }
  head.push([R * 0.72, 0.52], [R * 0.62, 0.22], [R * 0.62, 0.03], [R * 0.72, -0.38]);
  for (const s of [-1, 1]) beam.add(yard.mesh(sheet(head, (x, y) => V(x, y, s * 0.095), { cell: 0.14, thick: 0.008, tile: span.paint, flip: s < 0 }), "paint", tint));
  const arc = Array.from({ length: 19 }, (_, i) => { const a = a0 + (a1 - a0) * i / 18; return V(Math.cos(a) * (R - 0.006), Math.sin(a) * (R - 0.006), 0); });
  beam.add(yard.mesh(carry([[-0.11, -0.005], [0.11, -0.005], [0.11, 0.005], [-0.11, 0.005]], arc, (i) => V(arc[i].x, arc[i].y, 0).normalize(), span.steel), "steel"));
  for (const z of [-0.035, 0.035]) beam.add(yard.pipe(arc.filter((p) => p.y > -0.12).map((p) => p.clone().multiplyScalar((R + 0.008) / (R - 0.006)).setZ(z)), 0.009, "steel", undefined, { sides: 6, smooth: 1 }));
  beam.add(yard.bolts([[0.68, 0.2], [0.8, 0.2], [0.68, 0.06], [0.8, 0.06]].flatMap(([x, y]) => [-1, 1].map((s) => ({ at: V(R * x, y, s * 0.1), facing: V(0, 0, s) }))), 0.015), yard.box(0.24, 0.16, 0.13, "iron", [0, up / 2 - 0.01, 0], undefined, 0.02), yard.rod(V(-back, 0, -0.42), V(-back, 0, 0.42), 0.04, "steel"), yard.box(0.1, up, 0.14, "iron", [-back, up / 2, 0]));
  // Crank with weights cut from an engine, and the two rods that drive the beam.
  const turn = node("crank", root, C[0], C[1], 0);
  for (const s of [-1, 1]) {
    turn.add(yard.box(0.98, 0.15, 0.06, "paint", [-0.13, 0, s * 0.36], second, 0.012), yard.box(0.34, 0.42, 0.13, "iron", [-0.44, 0, s * 0.36], undefined, 0.035), yard.box(0.1, 0.52, 0.10, "iron", [-0.44, 0, s * 0.37], undefined, 0.02), yard.rod(V(crank, 0, s * 0.32), V(crank, 0, s * 0.5), 0.034, "steel"), yard.turned([[0, 0.42], [0.1, 0.42], [0.1, 0.30], [0, 0.30]].reverse() as [number, number][], "iron").rotateX(s * Math.PI / 2));
    turn.add(yard.bolts([-0.06, 0.06].map((y) => ({ at: V(-0.44, y, s * 0.43), facing: V(0, 0, s) })), 0.018));
  }
  const rods = node("rods", root);
  for (const s of [-1, 1]) { rods.add(yard.rod(V(0, 0, s * 0.46), V(0, reach, s * 0.46 - s * 0.06), 0.032, "steel"), yard.turned([[0, -0.03], [0.075, -0.03], [0.075, 0.03], [0, 0.03]], "iron").rotateX(Math.PI / 2).translateY(s * 0.46), yard.at(yard.turned([[0, -0.03], [0.07, -0.03], [0.07, 0.03], [0, 0.03]], "iron").rotateX(Math.PI / 2), 0, reach, s * 0.40)); }
  // Motor, belt and the rim of a lorry that it drives.
  const fly = node("flywheel", root, shaft[0], shaft[1], 0.66), hub = rim(yard, rimR, 0.12, "steel"), motor = node("motor", root, motorAt[0], motorAt[1], 0.66);
  fly.add(hub); put(yard.rod(V(shaft[0], shaft[1], 0.16), V(shaft[0], shaft[1], 0.7), 0.028, "steel"));
  motor.add(yard.turned([[0, -0.03], [pulley + 0.014, -0.03], [pulley, -0.022], [pulley, 0.022], [pulley + 0.014, 0.03], [0.02, 0.03], [0.02, 0.05], [0, 0.05]], "steel", undefined, 14).rotateX(Math.PI / 2));
  put(belt(yard, shaft, rimR * 1.02, motorAt, pulley, 0.66, 0.04), yard.turned([[0, -0.24], [0.15, -0.24], [0.17, -0.2], [0.17, 0.2], [0.15, 0.24], [0.06, 0.25], [0.05, 0.31], [0, 0.31]], "paint", second, 22).rotateX(Math.PI / 2).translateX(motorAt[0]).translateZ(-motorAt[1]).translateY(0.32), yard.box(0.42, 0.05, 0.5, "steel", [motorAt[0], motorAt[1] - 0.19, 0.32]), yard.box(0.12, 0.12, 0.1, "iron", [motorAt[0], motorAt[1] + 0.19, 0.3]));
  for (let i = 0; i < 14; i++) { const a = i / 14 * TAU; put(yard.box(0.01, 0.024, 0.34, "paint", [motorAt[0] + Math.cos(a) * 0.178, motorAt[1] + Math.sin(a) * 0.178, 0.32], second).rotateZ(a - Math.PI / 2)); }
  for (const s of [0.12, 0.5]) for (const x of [-0.16, 0.16]) put(stick(yard, "timber", V(motorAt[0] + x, 0.02, s), V(motorAt[0] + x, motorAt[1] - 0.21, s), seed + s * 9 + x, 0.045));
  // Well head, rod, and the pipe that carries the oil away.
  const well = V(R, 0, 0), low = 0.95, travel = R * 0.30, hang = 1.02;
  put(yard.turned([[0.13, -0.2], [0.13, 0.3], [0.2, 0.3], [0.2, 0.36], [0.09, 0.36], [0.09, 0.62], [0.15, 0.62], [0.15, 0.67], [0.075, 0.67], [0.075, low - 0.1], [0.11, low - 0.1], [0.11, low - 0.02], [0.05, low], [0, low]], "iron", undefined, 20).translateX(R));
  put(yard.bolts(Array.from({ length: 8 }, (_, i) => ({ at: V(R + Math.cos(i / 8 * TAU) * 0.165, 0.36, Math.sin(i / 8 * TAU) * 0.165), facing: Y })), 0.014), yard.pipe([V(R, 0.5, 0), V(R + 0.3, 0.5, 0), V(R + 0.42, 0.5, 0.1), V(R + 0.42, 0.42, 0.42), V(R + 0.42, 0.1, 0.55), V(R + 0.42, 0.08, 1.4)], 0.042, "steel"), yard.turned([[0, 0], [0.1, 0], [0.1, 0.014], [0, 0.014]], "paint", "#8a2a1c", 14).translateX(R + 0.24).translateY(0.7), yard.rod(V(R + 0.24, 0.5, 0), V(R + 0.24, 0.71, 0), 0.014, "steel"));
  const store = drum(yard, tint).object; store.position.set(R + 0.42, 0.44, 1.72); put(store);
  const rod = node("rod", root, well.x + 0.008, 0, 0), cable = node("cable", root, well.x + 0.008, P[1], 0);
  rod.add(yard.rod(V(0, -travel - 1.1, 0), V(0, 0.06, 0), 0.017, "chrome", undefined, 10), yard.box(0.09, 0.05, 0.16, "iron"), yard.turned([[0, 0.07], [0.034, 0.07], [0.034, 0.025], [0, 0.025]].reverse() as [number, number][], "steel", undefined, 8));
  for (const z of [-0.035, 0.035]) cable.add(yard.rod(V(0, 0, z), V(0, -1, z), 0.009, "steel", undefined, 6));
  void hang;

  const solve = (angle: number) => {
    const pin: P2 = [C[0] + Math.cos(angle) * crank, C[1] + Math.sin(angle) * crank], dx = pin[0] - P[0], dy = pin[1] - P[1], d = Math.hypot(dx, dy), at = (d * d + back * back - reach * reach) / (2 * d), high = Math.sqrt(Math.max(0, back * back - at * at)), mx = P[0] + dx / d * at, my = P[1] + dy / d * at;
    // Of the two places where the circles meet, the tail is the upper left one.
    const one: P2 = [mx - dy / d * high, my + dx / d * high], two: P2 = [mx + dy / d * high, my - dx / d * high], tail = one[0] < two[0] ? one : two, beam_ = Math.atan2(P[1] - tail[1], P[0] - tail[0]);
    return { beam: beam_, tail, pin, rod: low + 0.62 + R * beam_ };
  };
  const speed = pace / 60 * TAU, ratio = rimR * 1.02 / pulley;
  const sample = (time: number) => {
    const angle = time * speed, s = solve(angle);
    turn.rotation.z = angle; beam.rotation.z = s.beam;
    rods.position.set(s.pin[0], s.pin[1], 0); rods.rotation.z = Math.atan2(s.tail[1] - s.pin[1], s.tail[0] - s.pin[0]) - Math.PI / 2;
    fly.rotation.z = angle * gear; motor.rotation.z = angle * gear * ratio;
    rod.position.y = s.rod; cable.scale.y = P[1] - s.rod;
  };
  sample(0);
  const sweep = Array.from({ length: 360 }, (_, i) => solve(i / 360 * TAU).rod);
  return { object: root, moving: ["beam", "crank", "rods", "flywheel", "motor", "rod", "cable"], sample, solve, period: 60 / pace, data: { strokesPerMinute: pace, stroke: Math.max(...sweep) - Math.min(...sweep), gear, belt: ratio, crank, rod: reach, pivot: P, shaft: C, tail: back, head: R } };
}

// ---- wind ----
export type RotorPlan = { seed?: number; blades?: number; radius?: number; height?: number; kind?: "blades" | "drums" };
export type Wind = { /** Metres a second. */ speed: number; /** Degrees it blows towards, 0 = +X, 90 = +Z. */ toward: number };
/** Turns a second for a wind, from the ratio between the speed of the tips and that of the wind. It starts at 2.5 m/s and brakes above 14. */
export const rotorSpeed = (wind: number, ratio: number, radius: number) => (wind < 2.5 ? 0 : Math.min(wind, 14) * ratio / (TAU * radius));
export function turbine(yard: Yard, plan: RotorPlan = {}): Machine & { set(wind: Wind): void; watts(wind: number): number } {
  const { seed = 1, kind = "blades" } = plan, drums = kind === "drums", blades = plan.blades ?? 3, R = plan.radius ?? (drums ? 0.5 : 1.7), H = plan.height ?? (drums ? 3.4 : 6.2), rnd = random(`rotor/${seed}`), { style } = yard, root = new THREE.Group(), ratio = drums ? 0.9 : blades > 4 ? 2.2 : 4.6, tint = rnd.pick(style.paints), second = rnd.pick(style.paints);
  root.name = "turbine";
  // Three legs of pipe with rings and diagonals, welded.
  const legs = [0, 1, 2].map((i) => i / 3 * TAU + 0.5), foot = drums ? 0.75 : 0.95, top = drums ? 0.34 : 0.13, r = 0.034, half = (y: number) => foot + (top - foot) * y / H, on = (i: number, y: number) => V(Math.cos(legs[i % 3]) * half(y), y, Math.sin(legs[i % 3]) * half(y)), stages = drums ? 2 : 5;
  for (let i = 0; i < 3; i++) {
    root.add(yard.rod(on(i, -0.35), on(i, H), r, "zinc", undefined, 10), yard.box(0.34, 0.24, 0.34, "concrete", [on(i, 0).x, 0.0, on(i, 0).z], undefined, 0.02));
    for (let s = 0; s < stages; s++) {
      const y0 = 0.35 + (H - 0.5) * (1 - (1 - s / stages) ** 1.0), y1 = 0.35 + (H - 0.5) * (s + 1) / stages, a = on(i, y0), b = on(i + 1, y0), c = on(i + 1, y1);
      root.add(yard.rod(a, b, 0.018, "steel", undefined, 7), yard.rod(a, c, 0.014, "steel", undefined, 6));
      for (const p of [a, b]) root.add(bead(yard, p.clone().lerp(p === a ? b : a, 0.03), b.clone().sub(a).normalize(), Y.clone(), 0.02, seed + s * 7 + i));
    }
  }
  const stops = [on(0, H), on(1, H), on(2, H)];
  for (let i = 0; i < 3; i++) root.add(yard.rod(stops[i], stops[(i + 1) % 3], 0.022, "steel", undefined, 7));
  let wind: Wind = { speed: 7, toward: 20 };
  const area = drums ? 2 * R * 1.76 : Math.PI * R * R, watts = (v: number) => (v < 2.5 ? 0 : 0.5 * 1.22 * area * (drums ? 0.15 : 0.3) * Math.min(v, 14) ** 3);
  if (drums) {
    // Two oil drums cut in half and set across each other.
    const rotor = node("rotor", root, 0, H - 0.05, 0), d = 0.29, h = 0.86;
    root.add(yard.turned([[0, -0.12], [0.1, -0.12], [0.12, -0.04], [0.12, 0], [0.05, 0.02], [0, 0.02]], "iron", undefined, 16).translateY(H - 0.06), yard.rod(V(0, H - 0.9, 0), V(0, H, 0), 0.03, "steel"));
    rotor.add(yard.rod(V(0, 0, 0), V(0, 2 * h + 0.35, 0), 0.026, "steel"));
    for (let s = 0; s < 2; s++) for (const k of [-1, 1]) {
      const y = 0.14 + s * (h + 0.06), shell = yard.mesh(sheet(rect(0, 0, Math.PI, h), (a, v) => V(k * (R - d - 0.0) + Math.cos(a) * d, y + v + 0.012 * Math.exp(-(((v - h / 3) / 0.02) ** 2)), Math.sin(a) * d * k), { cell: 0.16, thick: 0.003, tile: span.paint, flip: k > 0 }), "paint", s ? tint : second), g = new THREE.Group();
      g.add(shell); g.rotation.y = s * Math.PI / 2; rotor.add(g);
    }
    for (const y of [0.1, 0.14 + h + 0.03, 0.14 + 2 * h + 0.09]) rotor.add(yard.turned([[0, y - 0.008], [R + 0.02, y - 0.008], [R + 0.02, y + 0.008], [0, y + 0.008]], "zinc", undefined, 28));
    // The alternator hangs below, driven by a belt from a rim on the shaft.
    const rimR = 0.24, small = 0.035, ay: P2 = [0, 0.42], low = node("wheel", root, 0, H - 0.72, 0), alt = node("alternator", root, 0, H - 0.72, 0.42), w = rim(yard, rimR, 0.09, "steel"); w.rotation.x = -Math.PI / 2; low.add(w);
    alt.add(yard.turned([[0, -0.02], [small, -0.02], [small, 0.02], [0, 0.02]], "steel", undefined, 12));
    const loop = belt(yard, [0, 0], rimR * 1.02, ay, small, 0, 0.03); loop.rotation.x = Math.PI / 2; loop.position.y = H - 0.72; root.add(loop, yard.turned([[0, -0.2], [0.075, -0.2], [0.085, -0.17], [0.085, -0.06], [0.06, -0.04], [0, -0.04]], "steel", undefined, 16).translateY(H - 0.72).translateZ(0.42), yard.box(0.05, 0.03, 0.5, "steel", [0, H - 0.94, 0.24]));
    const spin = (t: number) => { const a = rotorSpeed(wind.speed, ratio, R) * TAU * t; rotor.rotation.y = -a; low.rotation.y = -a; alt.rotation.y = -a * rimR * 1.02 / small; };
    return { object: root, moving: ["rotor", "wheel", "alternator"], sample: spin, period: 1 / rotorSpeed(7, ratio, R), set: (w_) => { wind = w_; }, watts, data: { radius: R, height: H + 2, tipSpeedRatio: ratio, belt: rimR * 1.02 / small, startsAt: 2.5, brakesAt: 14, wattsAt7: Math.round(watts(7)) } };
  }
  // Head: it turns freely, and a tail of car door keeps the rotor in the wind.
  const yaw = node("yaw", root, 0, H + 0.06, 0), rotor = node("rotor", yaw, 0.62, 0.2, 0), alt = node("alternator", yaw, 0.1, 0.52, 0), rimR = 0.2, small = 0.034;
  root.add(yard.turned([[0, -0.1], [0.09, -0.1], [0.11, -0.02], [0.11, 0.02], [0, 0.02]], "iron", undefined, 16).translateY(H + 0.02));
  yaw.add(stick(yard, "beam", V(-0.5, 0.1, 0), V(0.5, 0.1, 0), seed, 0.045), yard.box(0.16, 0.12, 0.14, "iron", [0.4, 0.2, 0], undefined, 0.02), yard.box(0.1, 0.12, 0.14, "iron", [0.02, 0.2, 0], undefined, 0.02), yard.rod(V(-0.08, 0.2, 0), V(0.66, 0.2, 0), 0.022, "steel"));
  const w = rim(yard, rimR, 0.09, "steel", undefined); w.rotation.y = Math.PI / 2; w.position.x = -0.1 - 0.52 - 0.0; rotor.add(w);
  alt.add(yard.turned([[0, -0.02], [small, -0.02], [small, 0.02], [0, 0.02]], "steel", undefined, 12).rotateZ(Math.PI / 2)); alt.position.set(0, 0.52, 0);
  const loop = belt(yard, [0, 0.2], rimR * 1.02, [0, 0.52], small, 0, 0.03); loop.rotation.y = Math.PI / 2; loop.position.x = 0; w.position.x = -0.62; yaw.add(loop, yard.turned([[0, 0.03], [0.05, 0.03], [0.08, 0.05], [0.085, 0.17], [0.07, 0.2], [0, 0.2]], "steel", undefined, 16).rotateZ(-Math.PI / 2).translateX(-0.52), yard.box(0.2, 0.03, 0.12, "steel", [0.12, 0.42, 0]), yard.box(0.025, 0.3, 0.06, "steel", [0.19, 0.27, 0]));
  // Blades: each place along them meets its own wind, so each has its own angle.
  const blade: P2[] = [[0.16, -0.05], [0.3, -0.10], [0.42, -0.125], [R, -0.05], [R, 0.03], [0.42, 0.07], [0.3, 0.07], [0.16, 0.05]], pitch = (q: number) => Math.atan2(2 / 3, ratio * q / R) - 0.06;
  for (let i = 0; i < blades; i++) {
    const g = new THREE.Group(), at = (q: number, c: number) => { const a = pitch(Math.max(q, 0.3)), camber = 0.018 * (1 - (c / 0.12) ** 2); return V(0.035 + camber * Math.cos(a) - c * Math.sin(a), q, c * Math.cos(a) + camber * Math.sin(a)); };
    g.add(yard.mesh(sheet(blade, at, { cell: 0.12, thick: 0.006, tile: span.paint }), "paint", i % 2 ? tint : second), yard.rod(V(0.02, 0.05, 0), V(0.02, 0.44, 0), 0.016, "steel", undefined, 8), yard.bolts([0.2, 0.28, 0.36].map((q) => ({ at: at(q, 0).add(V(0.006, 0, 0)), facing: X })), 0.012));
    g.rotation.x = i / blades * TAU; rotor.add(g);
  }
  rotor.add(yard.turned([[0, -0.04], [0.11, -0.04], [0.12, 0], [0.1, 0.05], [0.04, 0.11], [0, 0.12]], "chrome", undefined, 18).rotateZ(-Math.PI / 2));
  const boom = stick(yard, "pipe", V(-0.4, 0.14, 0), V(-2.0, 0.24, 0), seed + 5, 0.026), vane = carPanel(yard, "door", tint, seed * 2 + 1), vaneAt = new THREE.Group(); vane.object.rotation.y = 0; vaneAt.add(vane.object); vaneAt.scale.setScalar(0.72); vaneAt.position.set(-2.2, 0.3, 0.06); yaw.add(boom, vaneAt, yard.rod(V(-0.3, 0.5, 0), V(-1.7, 0.26, 0), 0.007, "steel", undefined, 5), yard.rod(V(-0.3, 0.12, 0), V(-0.3, 0.5, 0), 0.016, "steel", undefined, 7));
  // It swings into the wind and past it a little, as a vane does.
  const facing = (t: number) => -(wind.toward + 180 + 5 * Math.sin(t * 0.7) + 2.4 * Math.sin(t * 1.9 + 1)) * Math.PI / 180;
  const sample = (t: number) => { const a = rotorSpeed(wind.speed, ratio, R) * TAU * t; yaw.rotation.y = facing(t); rotor.rotation.x = a; alt.rotation.x = a * rimR * 1.02 / small; };
  sample(0);
  return { object: root, moving: ["yaw", "rotor", "alternator"], sample, period: 1 / rotorSpeed(7, ratio, R), set: (w_) => { wind = w_; }, watts, data: { radius: R, height: H, blades, tipSpeedRatio: ratio, belt: rimR * 1.02 / small, startsAt: 2.5, brakesAt: 14, wattsAt7: Math.round(watts(7)), bladeAngles: [0.3, 0.6, 1].map((q) => Math.round(pitch(q * R) * 1800 / Math.PI) / 10) } };
}

// ---- still ----
export type StillPlan = { seed?: number; /** Heat of the fire in watts. */ heat?: number };
const LATENT = 2.26e6, DROP = 6e-5; // joules a kilogram, kilograms in a drop
/** Dirty water over a fire, a long cooled pipe, clean drops into a jar. */
export function still(yard: Yard, plan: StillPlan = {}): Machine & { set(heat: number): void; state(time: number): { boiler: number; jar: number; air: number } } {
  const { seed = 1 } = plan, rnd = random(`still/${seed}`), { style } = yard, root = new THREE.Group(), tint = rnd.pick(style.paints), jarR = 0.085, jarH = 0.3, start = 18, full = jarR * jarR * Math.PI * jarH * 0.86 * 1000;
  let heat = plan.heat ?? 2600;
  root.name = "still";
  const stove = drum(yard, "#5d5650", { open: true }).object; stove.position.y = 0.44; root.add(stove);
  // The fire door, cut out and bent aside, with embers behind it.
  root.add(yard.mesh(sheet(rect(-0.14, 0.1, 0.14, 0.36), (a, y) => V(Math.sin(a / 0.3) * 0.302, y, Math.cos(a / 0.3) * 0.302), { cell: 0.08, thick: 0.004, tile: 1 }), "iron", "#4a4340"));
  // Coals lie deepest at the grate. A few higher ones are cold already.
  for (let i = 0; i < 46; i++) {
    const a = rnd.range(-0.41, 0.41), up = rnd() ** 1.7, coal = yard.box(rnd.range(0.03, 0.055), rnd.range(0.025, 0.04), 0.03, up > 0.62 && rnd() < 0.6 ? "iron" : "ember", [Math.sin(a) * 0.299, 0.115 + up * 0.15, Math.cos(a) * 0.299], undefined, 0.009);
    coal.rotation.set(rnd.range(-0.5, 0.5), a + rnd.range(-0.4, 0.4), rnd.range(-0.8, 0.8)); root.add(coal);
  }
  for (let i = -2; i <= 2; i++) root.add(yard.rod(V(Math.sin(i * 0.17) * 0.31, 0.09, Math.cos(i * 0.17) * 0.31), V(Math.sin(i * 0.17) * 0.31, 0.37, Math.cos(i * 0.17) * 0.31), 0.008, "steel", undefined, 6));
  root.add(yard.pipe([V(0, 0.7, -0.28), V(0, 0.75, -0.42), V(0, 1.0, -0.46), V(0, 2.1, -0.46)], 0.05, "steel"));
  // Keg, lid and the pipe that takes the steam.
  const keg = yard.turned([[0, 0.9], [0.2, 0.9], [0.25, 0.94], [0.262, 1.0], [0.25, 1.06], [0.25, 1.28], [0.262, 1.34], [0.25, 1.4], [0.2, 1.46], [0.08, 1.52], [0.06, 1.6], [0.045, 1.6], [0, 1.6]], "chrome", undefined, 28); root.add(keg);
  const a = V(0.42, 1.78, 0), b = V(1.72, 1.12, 0), way = b.clone().sub(a).normalize(), jacket = [a.clone().addScaledVector(way, 0.2), b.clone().addScaledVector(way, -0.2)];
  root.add(yard.pipe([V(0, 1.58, 0), V(0, 1.72, 0), V(0.05, 1.86, 0), V(0.2, 1.88, 0), a.clone(), a.clone().lerp(b, 0.5), b.clone(), V(1.85, 1.04, 0), V(1.86, 0.94, 0)], 0.017, "copper", undefined, { sides: 10, smooth: 5 }), yard.rod(jacket[0], jacket[1], 0.055, "zinc", undefined, 14), yard.rod(jacket[0].clone().addScaledVector(way, -0.02), jacket[0].clone().addScaledVector(way, 0.05), 0.063, "rubber", undefined, 14), yard.rod(jacket[1].clone().addScaledVector(way, -0.05), jacket[1].clone().addScaledVector(way, 0.02), 0.063, "rubber", undefined, 14));
  // Cooling water: it enters low and leaves high, from a can on a frame.
  const can = V(1.15, 2.05, -0.42);
  root.add(yard.box(0.36, 0.42, 0.22, "plastic", [can.x, can.y, can.z], "#cfd8d2", 0.03), yard.pipe([can.clone().add(V(0.1, -0.2, 0)), V(1.42, 1.55, -0.38), V(1.62, 1.12, -0.2), jacket[1].clone().addScaledVector(way, -0.1).add(V(0, -0.05, 0))], 0.013, "rubber", "#ffffff"), yard.pipe([jacket[0].clone().addScaledVector(way, 0.1).add(V(0, 0.05, 0)), V(0.75, 1.9, 0.16), V(0.95, 1.3, 0.34), V(1.0, 0.5, 0.36), V(1.02, 0.36, 0.34)], 0.013, "rubber", "#ffffff"));
  const tub = drum(yard, tint, { open: true }).object; tub.scale.set(0.8, 0.45, 0.8); tub.position.set(1.02, 0.2, 0.36); root.add(tub);
  for (const [x, z] of [[0.92, -0.56], [1.38, -0.56], [0.92, -0.28], [1.38, -0.28]]) root.add(stick(yard, "timber", V(x, -0.15, z), V(x, can.y - 0.24, z), seed + x * 9 + z, 0.024));
  root.add(yard.box(0.56, 0.03, 0.38, "timber", [can.x, can.y - 0.225, can.z]), yard.box(0.6, 0.05, 0.03, "timber", [can.x, 0.9, -0.255]), stick(yard, "pole", V(1.5, -0.2, 0.09), V(1.5, 1.42, 0.09), seed + 7, 0.03), lashing(yard, a.clone().lerp(b, 0.83).add(V(0, 0, 0.055)), way, 0.055, Y.clone(), 0.03, Z.clone().negate(), seed), stick(yard, "pole", V(0.62, -0.2, 0.09), V(0.62, 1.86, 0.09), seed + 8, 0.03), lashing(yard, a.clone().lerp(b, 0.155).add(V(0, 0, 0.055)), way, 0.055, Y.clone(), 0.03, Z.clone().negate(), seed + 1));
  // The jar on its stool.
  const table = 0.46, jx = 1.86; root.add(yard.box(0.4, 0.035, 0.36, "timber", [jx, table - 0.018, 0])); for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) root.add(yard.rod(V(jx + x * 0.17, 0, z * 0.15), V(jx + x * 0.14, table - 0.03, z * 0.12), 0.018, "timber", undefined, 7));
  const glass = yard.turned([[0, 0.004], [jarR, 0.004], [jarR + 0.004, 0.02], [jarR + 0.004, jarH - 0.05], [jarR * 0.7, jarH], [jarR * 0.74, jarH + 0.02], [jarR * 0.66, jarH + 0.02], [jarR * 0.62, jarH], [jarR - 0.002, jarH - 0.06], [jarR - 0.002, 0.012], [0, 0.012]], "glass", undefined, 24); glass.position.set(jx, table, 0); root.add(glass);
  const water = node("water", root, jx, table + 0.012, 0); water.add(yard.turned([[0, 0], [jarR - 0.006, 0], [jarR - 0.006, 1], [0, 1]], "ice", undefined, 20));
  const lip = 0.93, drops = [0, 1, 2].map((i) => { const d = node(`drop-${i}`, root, jx, lip, 0); d.add(yard.mesh(new THREE.SphereGeometry(0.0085, 8, 6).scale(1, 1.35, 1), "ice")); return d; });
  // Steam leaves by the lid when the fire is too hot for the pipe.
  const rate = () => heat * 0.55 / LATENT, every = () => DROP / Math.max(rate(), 1e-9);
  const state = (time: number) => { const made = rate() * time, dropping = Math.sqrt(2 * (lip - table - 0.02) / 9.81) / every() * DROP, air = Math.min(made, dropping), caught = Math.max(0, made - air), jar = caught % full; return { boiler: start - made, jar: caught, air, level: jar } as { boiler: number; jar: number; air: number; level: number }; };
  const sample = (time: number) => {
    const n = every(), s = state(time) as { level: number }, high = Math.max(0.002, s.level / 1000 / (Math.PI * jarR * jarR)), top = table + 0.012 + high;
    water.scale.y = high;
    drops.forEach((d, i) => { const age = ((time / n + i) % 3) * n, y = lip - 0.5 * 9.81 * age * age; d.position.y = Math.max(top, y); d.scale.setScalar(y > top ? 1 : 1e-3); });
  };
  sample(0);
  return { object: root, moving: ["water", "drop-0", "drop-1", "drop-2"], sample, state, set: (h) => { heat = h; }, period: 3 * every(), data: { litresAnHour: Math.round(rate() * 36e5) / 1000, dropsASecond: Math.round(100 / every()) / 100, boilerLitres: start, jarLitres: Math.round(full * 100) / 100 } };
}

// ---- sail ----
export type WagonPlan = { seed?: number };
const WHEEL = 0.32, SAIL = 7.2, MASS = 290;
/** The push of a sail along the way the wagon points. `heading` and `toward` in radians, 0 = +X, turning towards +Z. */
export function drive(wind: number, toward: number, heading: number, speed: number): { push: number; apparent: number; from: number } {
  const ax = Math.cos(toward) * wind - Math.cos(heading) * speed, az = Math.sin(toward) * wind - Math.sin(heading) * speed, apparent = Math.hypot(ax, az), along = ax * Math.cos(heading) + az * Math.sin(heading), side = -ax * Math.sin(heading) + az * Math.cos(heading), from = Math.atan2(side, -along), beta = Math.abs(from), q = 0.5 * 1.2 * apparent * apparent * SAIL;
  // Close to the wind the sail lifts, before it it only drags.
  const lift = 1.25 * Math.sin(Math.min(1, Math.max(0, beta - 0.38) / 0.5) * Math.PI / 2) * Math.max(0, 1 - Math.max(0, beta - 1.7) / 1.2), drag = 0.14 + 1.05 * clamp((beta - 1.4) / 1.4);
  return { push: q * (lift * Math.sin(beta) - drag * Math.cos(beta)) - MASS * 9.81 * 0.018 * (speed > 0.02 ? 1 : 0) - 0.5 * 1.2 * 0.9 * speed * speed, apparent, from };
}
export type Course = { seconds: number; at(time: number): { s: number; speed: number; x: number; z: number; heading: number; bend: number; from: number } };
/** Sail once round a closed track, with the wind as the only engine. */
export function sail(track: (u: number) => [number, number], wind: Wind, laps = 1): Course {
  const n = 1600, pts = Array.from({ length: n + 1 }, (_, i) => track(i / n)), s = [0]; for (let i = 1; i <= n; i++) s.push(s[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const long = s[n], toward = wind.toward * Math.PI / 180, spot = (d: number) => { const q = ((d % long) + long) % long; let a = 0, b = n; while (b - a > 1) { const m = (a + b) >> 1; if (s[m] <= q) a = m; else b = m; } const t = (q - s[a]) / (s[b] - s[a] || 1); return { x: pts[a][0] + (pts[b][0] - pts[a][0]) * t, z: pts[a][1] + (pts[b][1] - pts[a][1]) * t }; };
  const heading = (d: number) => { const a = spot(d - 0.4), b = spot(d + 0.4); return Math.atan2(b.z - a.z, b.x - a.x); }, dt = 1 / 60, log: { d: number; v: number }[] = [];
  let d = 0, v = 4;
  // Run in for a few laps, so that the end of the lap joins its beginning.
  for (let i = 0; d < long * 3 && i < 60 * 1200; i++) { v = Math.max(0, v + drive(wind.speed, toward, heading(d), v).push / MASS * dt); d += v * dt; if (v <= 0) break; }
  const from = d; for (let i = 0; i < 60 * 600 && v > 0; i++) { log.push({ d: d - from, v }); if (d - from >= long * laps) break; v = Math.max(0, v + drive(wind.speed, toward, heading(d), v).push / MASS * dt); d += v * dt; }
  if (v <= 0 || log.length < 2) return { seconds: 1, at: () => ({ s: 0, speed: 0, ...spot(from), heading: heading(from), bend: 0, from: drive(wind.speed, toward, heading(from), 0).from }) };
  const seconds = (log.length - 1) * dt;
  return { seconds, at(time) { const t = ((time % seconds) + seconds) % seconds / dt, i = Math.min(log.length - 2, Math.floor(t)), f = t - i, q = log[i].d + (log[i + 1].d - log[i].d) * f, speed = log[i].v + (log[i + 1].v - log[i].v) * f, h = heading(from + q), a = heading(from + q - 0.5), b = heading(from + q + 0.5), turn = Math.atan2(Math.sin(b - a), Math.cos(b - a)); return { s: from + q, speed, ...spot(from + q), heading: h, bend: turn, from: drive(wind.speed, toward, h, speed).from }; } };
}
/** Axles from a car, a frame of pipe, a seat, a mast and a patched sail. It points along +X. */
export function wagon(yard: Yard, plan: WagonPlan = {}): Machine & { ride(course: Course, ground?: (x: number, z: number) => number): (time: number) => void } {
  const { seed = 1 } = plan, rnd = random(`wagon/${seed}`), { style } = yard, root = new THREE.Group(), tint = rnd.pick(style.paints), base = 2.45, wide = 0.98, rear = -0.7, front = rear + base, y = WHEEL + 0.14;
  root.name = "wagon";
  const body = node("body", root), tube = (a: THREE.Vector3, b: THREE.Vector3, r = 0.034, role: Role = "paint", t: Tint | undefined = tint) => body.add(yard.rod(a, b, r, role, role === "paint" ? t : undefined, 10));
  tube(V(rear, y, -0.3), V(front - 0.35, y + 0.02, -0.12)); tube(V(rear, y, 0.3), V(front - 0.35, y + 0.02, 0.12)); tube(V(front - 0.38, y + 0.02, -0.16), V(front - 0.38, y + 0.02, 0.16)); tube(V(rear + 0.75, y, -0.25), V(rear + 0.75, y, 0.25)); tube(V(rear + 1.45, y, -0.2), V(rear + 1.45, y, 0.2)); tube(V(front - 0.38, y + 0.02, 0), V(front, y + 0.24, 0));
  body.add(yard.rod(V(rear, WHEEL, -wide), V(rear, WHEEL, wide), 0.045, "iron", undefined, 12)); for (const s of [-1, 1]) { body.add(yard.box(0.12, 0.16, 0.07, "steel", [rear, WHEEL + 0.07, s * 0.3]), yard.box(0.3, 0.03, 0.08, "steel", [rear, y + 0.03, s * 0.3])); tube(V(rear, WHEEL + 0.05, s * (wide - 0.16)), V(rear + 1.45, y, s * 0.2), 0.022, "steel"); }
  // Seat, foot rest, box and a spare can.
  body.add(yard.box(0.5, 0.13, 0.5, "leather", [rear + 0.42, y + 0.12, 0], undefined, 0.04), yard.box(0.13, 0.6, 0.48, "leather", [rear + 0.13, y + 0.44, 0], undefined, 0.04).rotateZ(0.24), yard.box(0.6, 0.015, 0.62, "zinc", [rear + 1.12, y + 0.04, 0]), yard.box(0.46, 0.3, 0.62, "timber", [rear - 0.32, y + 0.17, 0], undefined, 0.01));
  for (const x of [-0.16, 0.16]) body.add(yard.box(0.04, 0.315, 0.635, "steel", [rear - 0.32 + x, y + 0.17, 0], undefined, 0.003));
  body.add(yard.rod(V(rear - 0.32, y + 0.42, -0.24), V(rear - 0.32, y + 0.42, 0.24), 0.1, "cloth", style.cloths[1] ?? style.cloths[0], 12), yard.box(0.19, 0.03, 0.03, "leather", [rear - 0.32, y + 0.42, 0]));
  // Steering: a fork that turns with a bar.
  const fork = node("steering", body, front, 0, 0);
  for (const s of [-1, 1]) fork.add(yard.rod(V(0, WHEEL, s * 0.12), V(-0.05, y + 0.32, s * 0.09), 0.017, "steel", undefined, 8)); fork.add(yard.box(0.09, 0.03, 0.26, "steel", [-0.045, y + 0.31, 0]), yard.rod(V(-0.04, y + 0.18, 0), V(-0.08, y + 0.55, 0), 0.022, "steel"), yard.pipe([V(-0.95, y + 0.62, -0.32), V(-0.55, y + 0.6, -0.26), V(-0.08, y + 0.55, 0), V(-0.55, y + 0.6, 0.26), V(-0.95, y + 0.62, 0.32)], 0.014, "steel"));
  const wheels = [["wheel-front", fork, 0, 0], ["wheel-left", body, rear, -wide], ["wheel-right", body, rear, wide]].map(([name, parent, x, z]) => { const n = node(name as string, parent as THREE.Object3D, x as number, WHEEL, z as number), w = wheel(yard, WHEEL, name === "wheel-front" ? 0.13 : 0.19, { tint: name === "wheel-front" ? undefined : style.paints[1] }); if ((z as number) < 0) w.rotation.y = Math.PI; n.add(w); return n; });
  // Mast with stays, boom and sail.
  const mx = rear + 1.45, high = 4.9, foot = y + 0.05, m = V(mx, foot, 0), head = V(mx - 0.14, high, 0); body.add(yard.rod(m, head, 0.036, "zinc", undefined, 12, 0.026), yard.turned([[0, 0], [0.075, 0], [0.06, 0.16], [0.036, 0.18], [0, 0.18]], "iron", undefined, 14).translateX(mx).translateY(foot - 0.03));
  for (const [x, z] of [[front - 0.02, 0], [rear, -wide + 0.12], [rear, wide - 0.12]]) body.add(yard.rod(V(x, x > mx ? y + 0.3 : WHEEL + 0.05, z), V(mx - 0.13, high - 0.25, 0), 0.0045, "steel", undefined, 5));
  const swing = node("sail", body, mx, foot + 0.5, 0), long = 2.35, tall = high - foot - 0.75; swing.add(yard.rod(V(0, 0, 0), V(-long - 0.1, 0.06, 0), 0.026, "timber", undefined, 9));
  const cloth = node("sailcloth", swing), rake = 0.14 / (high - foot), at = (along: number, v: number) => { const u = clamp(along, 0, long), t = clamp(v / tall), w = long * (1 - t) ** 0.88 * (1 + 0.12 * Math.sin(Math.PI * t)), x = u / long * w; return V(-0.045 - rake * v - x, 0.1 + v, 0.34 * Math.sin(Math.PI * Math.min(1, (u / long) ** 0.75)) * (1 - 0.3 * t) * Math.sin(Math.PI * (0.18 + 0.72 * (1 - t)))); };
  const patch = (u0: number, v0: number, u1: number, v1: number, tint_: Tint, off = 0) => cloth.add(yard.mesh(sheet(rect(u0, v0, u1, v1), (u, v) => at(u, v).add(V(0, 0, off)), { cell: 0.16, thick: 0.002, front: true, tile: span.cloth }), "cloth", tint_));
  for (let i = 0; i < 5; i++) patch(0, tall * i / 5, long, tall * (i + 1) / 5 - (i === 4 ? 0.08 : 0), style.cloths[i % style.cloths.length]);
  for (let i = 0; i < 4; i++) { const u = rnd.range(0.3, long - 0.7), v = rnd.range(0.2, tall * 0.6), w = rnd.range(0.25, 0.5); patch(u, v, u + w, v + w * 0.8, rnd.pick(style.cloths), 0.006); patch(u, v, u + w, v + w * 0.8, rnd.pick(style.cloths), -0.006); }
  for (let i = 0; i <= 8; i++) { const p = at(0, tall * i / 8.4); swing.add(yard.pipe([0, 1, 2, 3, 4, 5].map((k) => V(p.x + 0.045 + Math.cos(k / 6 * TAU) * 0.045, p.y, Math.sin(k / 6 * TAU) * 0.045)), 0.005, "rope", undefined, { sides: 4, smooth: 1, closed: true })); }

  const pose = (s: number, bend: number, from: number) => {
    const steer = Math.atan2(bend * base, 1), out = clamp(Math.abs(from) - 0.42, 0.12, 1.45), side = Math.tanh(from * 6);
    fork.rotation.y = -clamp(steer, -0.6, 0.6);
    // Each rear wheel goes its own way round in a bend.
    wheels[0].rotation.z = -s / WHEEL * Math.hypot(1, bend * base); wheels[1].rotation.z = -s / WHEEL; wheels[2].rotation.z = -s / WHEEL;
    swing.rotation.y = -side * out; cloth.scale.z = Math.abs(side) < 0.05 ? 0.05 : side;
  };
  const ride = (course: Course, ground = (_x: number, _z: number) => 0) => {
    // Turns of each wheel over a lap, counted along its own track.
    const n = 800, turns = [[0], [0], [0]], places = [[base, 0], [0, -wide], [0, wide]], step = course.seconds / n; let last = places.map(() => [0, 0]);
    for (let i = 0; i <= n; i++) { const c = course.at(Math.min(i * step, course.seconds - 1e-6)), now = places.map(([a, b]) => [c.x + Math.cos(c.heading) * a - Math.sin(c.heading) * b, c.z + Math.sin(c.heading) * a + Math.cos(c.heading) * b]); if (i) now.forEach((p, k) => turns[k].push(turns[k][i - 1] + Math.hypot(p[0] - last[k][0], p[1] - last[k][1]) / WHEEL)); last = now; }
    const spot = V(0, 0, 0), turn = new THREE.Euler();
    return (time: number) => {
      const c = course.at(time), t = ((time % course.seconds) + course.seconds) % course.seconds / step, i = Math.min(n - 1, Math.floor(t)), f = t - i, cos = Math.cos(c.heading), sin = Math.sin(c.heading), h = (a: number, b: number) => ground(c.x + cos * a - sin * b, c.z + sin * a + cos * b);
      pose(c.s, c.bend, c.from);
      wheels.forEach((w, k) => { w.rotation.z = -(turns[k][i] + (turns[k][i + 1] - turns[k][i]) * f); });
      // The three wheels stand on the ground: set them down, see how far each is off, and set them down again.
      let l = h(0, -wide), r = h(0, wide), nose = h(base, 0);
      for (let pass = 0; pass < 3; pass++) {
        const mid = (l + r) / 2, up = Math.asin(clamp((nose - mid) / base, -0.9, 0.9)), over = Math.asin(clamp((l - r) / (2 * wide), -0.9, 0.9)), along = rear * Math.cos(up);
        root.quaternion.setFromEuler(turn.set(over, -c.heading, up, "YZX"));
        root.position.set(c.x - cos * along, mid - rear * Math.sin(up), c.z - sin * along);
        const off = wheels.map((_, k) => { const p = spot.set(k ? rear : front, WHEEL, k === 1 ? -wide : k === 2 ? wide : 0).applyQuaternion(root.quaternion).add(root.position); return p.y - WHEEL - ground(p.x, p.z); });
        nose -= off[0]; l -= off[1]; r -= off[2];
      }
    };
  };
  const pace = 5, sample = (time: number) => { pose(time * pace, 0, 1.3); wheels.forEach((w) => { w.rotation.z = -time * pace / WHEEL; }); };
  sample(0);
  return { object: root, moving: ["steering", "wheel-front", "wheel-left", "wheel-right", "sail", "sailcloth"], sample, ride, period: TAU * WHEEL / pace, data: { wheel: WHEEL, base, track: wide * 2, sail: SAIL, mass: MASS, metresASecond: pace } };
}
/** Tracks of a machine, for the file. One period, sampled. */
export function record(machine: Machine, name: string, seconds = machine.period, rate = 30): THREE.AnimationClip {
  const n = Math.max(2, Math.round(seconds * rate)), nodes = machine.moving.map((m) => machine.object.getObjectByName(m)!), times = Array.from({ length: n + 1 }, (_, i) => i / n * seconds), p = nodes.map((): number[] => []), q = nodes.map((): number[] => []), s = nodes.map((): number[] => []);
  for (const t of times) { machine.sample(t); nodes.forEach((o, i) => { p[i].push(...o.position.toArray()); q[i].push(o.quaternion.x, o.quaternion.y, o.quaternion.z, o.quaternion.w); s[i].push(...o.scale.toArray()); }); }
  machine.sample(0);
  const moves = (v: number[], size: number) => v.some((x, i) => i >= size && Math.abs(x - v[i % size]) > 1e-6);
  return new THREE.AnimationClip(name, seconds, nodes.flatMap((o, i) => [...(moves(p[i], 3) ? [new THREE.VectorKeyframeTrack(`${o.name}.position`, times, p[i])] : []), ...(moves(q[i], 4) ? [new THREE.QuaternionKeyframeTrack(`${o.name}.quaternion`, times, q[i])] : []), ...(moves(s[i], 3) ? [new THREE.VectorKeyframeTrack(`${o.name}.scale`, times, s[i])] : [])]));
}
