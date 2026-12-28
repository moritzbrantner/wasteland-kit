// Vehicles that come apart. Every part has a weight, a place and the parts that have to come off before it. Stripping
// takes parts in that order. Fire takes what burns. A crushed car is pressed, not scaled. The parts list goes with it.
import * as THREE from "three";
import { random } from "@moritzbrantner/asset-kit-core";
import { type BodyPlan, circle, rect, type SegmentName, Shell } from "./body.ts";
import { clamp, noise, step } from "./noise.ts";
import { type Bend, bend, carry, dents, type P2, sheet } from "./sheet.ts";
import { type Role, span } from "./styles.ts";
import { rim, wheel } from "./wheel.ts";
import type { Tint, Yard } from "./yard.ts";

export type WreckState = {
  seed: number;
  paint?: Tint;
  /** Share of what can be taken that has been taken, 0..1. */
  strip: number;
  /** Burnt out: no glass, no rubber, no cloth. */
  burnt: boolean;
  /** 0 as built, 1 pressed down to the belt line. */
  crush: number;
  /** Tyres without air. */
  flat: boolean;
  /** Blows on the body. */
  dents: number;
  /** Doors ajar, 0..1. */
  open: number;
};
export const wreckState: WreckState = { seed: 1, strip: 0, burnt: false, crush: 0, flat: true, dents: 5, open: 0 };

export type LootKind = "glass" | "rubber" | "panel" | "engine" | "cloth" | "lamp" | "metal" | "frame";
export type VehiclePart = {
  id: string; title: string; kind: LootKind;
  /** Kilograms. */
  mass: number;
  /** Parts that have to be off first. */
  needs: string[];
  /** Metres of its box as it sits in the vehicle. */
  size: [number, number, number]; at: [number, number, number];
  state: "on" | "taken" | "burnt";
};
export type Wreck = {
  object: THREE.Group;
  parts: VehiclePart[];
  shell: Shell;
  /** Parts that were taken, each in a frame of its own with its lowest point at zero. */
  loot: Map<string, THREE.Object3D>;
  /** How far the body came down from where it stood on full tyres. */
  dropped: number;
  height: number;
};
type Draft = { id: string; title: string; kind: LootKind; weight: number; needs: string[]; group: THREE.Group; fixed?: boolean; stiff?: boolean };

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const hands = [["right", 1], ["left", -1]] as const;

export function buildWreck(yard: Yard, plan: BodyPlan, change: Partial<WreckState> = {}): Wreck {
  const state = { ...wreckState, ...change }, shell = new Shell(plan), rnd = random(`${plan.id}/${state.seed}`), tint = state.paint ?? rnd.fork("paint").pick(yard.style.paints), drafts: Draft[] = [];
  const { half, sill, belt, bed } = plan, tile = span.paint, paintTint = new THREE.Color(tint), dark = "#3b3a38", big = plan.id === "coach", cell = big ? 0.13 : plan.id === "van" ? 0.09 : 0.075;
  const add = (id: string, title: string, kind: LootKind, weight: number, needs: string[], more: Partial<Draft> = {}) => { const group = new THREE.Group(); group.name = id; drafts.push({ id, title, kind, weight, needs, group, ...more }); return group; };
  const segment = (name: SegmentName) => shell.segments.get(name);
  const skin = (outline: P2[], at: (u: number, v: number) => THREE.Vector3, o: Parameters<typeof sheet>[2] = {}, role: Role = "paint", color: Tint = paintTint) => yard.mesh(sheet(outline, at, { cell, tile, thick: 0.014, ...o }), role, color);
  // Strips run front to back, so their outside is where the line's own way out points.
  const strip = (from: number, to: number, w: number, o: Parameters<typeof sheet>[2] = {}, role: Role = "paint", color: Tint = paintTint) => skin(rect(from + 0.004, -w, to - 0.004, w), shell.across, { ...o, flip: outward(shell, (from + to) / 2) }, role, color);
  const wide = (s: number) => { const p = shell.on(s), w = shell.side(p.x, p.y); return half * (1 - 0.006 / w); };

  // Frame: sills, pillars, roof rails, floor. It stays to the end.
  const frame = add("frame", "Frame and floor", "frame", 26, [], { fixed: true }), low = sill + 0.02, roofSeg = segment("roof")!, screen = segment("screen")!, front = plan.wheels[0], rear = plan.wheels.at(-1)!;
  const inside = shell.on(screen.from).x, cabinRear = bed ? shell.on(segment("back")!.to).x + 0.03 : shell.on(roofSeg.to).x, section: P2[] = [[-0.03, -0.045], [0.03, -0.045], [0.03, 0.045], [-0.03, 0.045]];
  for (const [, hand] of hands) {
    frame.add(yard.box(front.x - rear.x - (front.radius + rear.radius) * 1.25, 0.12, 0.10, "paint", [(front.x + rear.x) / 2 + (front.radius - rear.radius) * 0.6, low + 0.07, hand * (half - 0.11)], tint));
    const rail: THREE.Vector3[] = [];
    for (let s = screen.from; s <= roofSeg.to + 1e-6; s += (roofSeg.to - screen.from) / 24) { const p = shell.on(s); rail.push(V(p.x - p.nx * 0.05, p.y - p.ny * 0.05, hand * (shell.side(p.x, p.y) - 0.035))); }
    frame.add(yard.mesh(carry(section, rail, V(0, 1, 0), tile), "paint", tint));
    const posts = plan.sides.filter((p) => p.kind !== "wing" && p.from > cabinRear - 0.2).map((p) => p.from).concat(bed ? [cabinRear] : []);
    for (const x of posts) {
      const top = roofAt(shell, x) - 0.05, path = Array.from({ length: 8 }, (_, i) => { const y = low + 0.1 + (top - low - 0.1) * i / 7; return V(x, y, hand * (shell.side(x, Math.min(y, top)) - 0.055)); });
      frame.add(yard.mesh(carry(section, path, V(1, 0, 0), tile), "paint", tint));
    }
  }
  for (const s of [roofSeg.from + 0.03, (roofSeg.from + roofSeg.to) / 2, roofSeg.to - 0.03]) { const p = shell.on(s), w = shell.side(p.x, p.y) - 0.05; frame.add(yard.box(0.07, 0.03, w * 2, "paint", [p.x - p.nx * 0.03, p.y - p.ny * 0.035, 0], tint)); }
  const tail = shell.rear + 0.14, nose = shell.front - 0.16, deckY = big ? 0.92 : low + 0.10;
  frame.add(yard.box(inside + 0.02 - tail, 0.03, half * 2 - 0.2, "iron", [(inside + tail) / 2, deckY, 0]), yard.box(0.03, belt - deckY + (big ? -0.35 : -0.03), half * 2 - 0.22, "iron", [inside - 0.06, (belt + deckY) / 2 - (big ? 0.2 : 0.03), 0]));
  if (!big) frame.add(yard.box(nose - inside, 0.05, 0.09, "iron", [(nose + inside) / 2, low + 0.16, half - 0.34]), yard.box(nose - inside, 0.05, 0.09, "iron", [(nose + inside) / 2, low + 0.16, -half + 0.34]), yard.box(0.06, 0.09, half * 2 - 0.3, "iron", [nose - 0.02, low + 0.2, 0]));
  for (const z of [-0.36, 0.36]) frame.add(yard.box(nose - tail - 0.1, 0.10, 0.055, "iron", [(nose + tail) / 2, low + 0.0 + (big ? 0.18 : 0), z * (big ? 1.4 : 1)]));
  for (const w of plan.wheels) {
    frame.add(yard.rod(V(w.x, w.radius, -half + w.width * 0.9), V(w.x, w.radius, half - w.width * 0.9), 0.04 * (w.radius / 0.32), "iron"));
    for (const [, hand] of hands) {
      const drum = yard.turned([[0, -0.05], [w.radius * 0.38, -0.05], [w.radius * 0.40, 0.03], [w.radius * 0.24, 0.05], [w.radius * 0.2, 0.10], [0, 0.10]], "iron", undefined, 18);
      drum.rotation.x = hand * Math.PI / 2; drum.position.set(w.x, w.radius, hand * (half - w.width * 0.95)); frame.add(drum);
      // Inner arch.
      const r = w.radius * 1.17, arc: P2[] = [[-Math.PI * 0.06, half - w.width * 1.75], [Math.PI * 1.06, half - w.width * 1.75], [Math.PI * 1.06, half - 0.045], [-Math.PI * 0.06, half - 0.045]];
      frame.add(yard.mesh(sheet(arc, (a, z) => V(w.x + Math.cos(a) * r, w.radius + Math.sin(a) * r, hand * z), { cell: 0.26, thick: 0.008, tile: 1, flip: hand < 0 }), "iron"));
      frame.add(yard.pipe([V(w.x - 0.45, w.radius + 0.1, hand * 0.5), V(w.x, w.radius - 0.03, hand * 0.5), V(w.x + 0.45, w.radius + 0.1, hand * 0.5)], 0.022, "iron"));
    }
  }
  frame.add(yard.sphere(V(rear.x, rear.radius, 0.05), 0.12, "iron"), yard.rod(V(rear.x, rear.radius, 0), V(front.x - 0.35, low + 0.05, 0), 0.032, "iron"));

  // Flanks.
  for (const [hand, sign] of hands) for (const p of plan.sides) {
    if (big && p.id === "door-front" && sign < 0) { /* the driver's side has a panel there */ }
    let outline = shell.part(p.from, p.to);
    if (bed && p.id === "bed-side") outline = shell.part(-9, bed.to + 0.04);
    const opening = p.window ? shell.window(Math.max(p.from, shell.rear + 0.1), Math.min(p.to, shell.front - 0.1), typeof p.window === "object" ? p.window.low : undefined) : undefined;
    const door = p.kind === "door", id = `${p.id}-${hand}`, group = add(id, `${p.title}, ${hand}`, "panel", door ? 2.4 : 1.7, door && plan.sides.some((q) => q.kind === "wing" && q.id === "wing-front") && p.id === "door-front" ? [] : []);
    const at = shell.flank(sign);
    group.add(skin(outline, at, { flip: sign < 0, holes: opening ? [opening] : [], thick: door ? 0.045 : 0.016 }));
    const [s0, s1] = shell.stretch(...(bed && p.id === "bed-side" ? [-9, bed.to + 0.036] : [p.from + 0.004, p.to - 0.004]) as [number, number]);
    // Along the line in cells of 7 cm, round the corner in quarters.
    const bow = shell.bow(sign, p.from < -8 || p.id === "wing-rear" ? undefined : p.from, p.to > 8 ? undefined : p.to), along = cell / 0.25;
    const corner = skin(rect(s0 / along, 0, s1 / along, 1), (u, t) => bow(u * along, t), { flip: sign > 0, cell: 0.25, thick: door ? 0.03 : 0.016 }), { uv } = corner.geometry.attributes;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * along, uv.getY(i) * plan.round * 1.57);
    group.add(corner);
    if (door) {
      const x = p.to - 0.14 < p.from ? p.from : p.from + 0.13, y = belt - 0.11, z = shell.side(x, y), hinge = p.to;
      group.add(yard.box(0.15, 0.022, 0.03, "chrome", [x, y, sign * (z + 0.026)]), yard.box(0.05, 0.03, 0.02, "iron", [x + 0.07, y, sign * (z + 0.012)]));
      if (p.id === "door-front" && !big) {
        const m = V(p.to - 0.16, belt + 0.10, sign * (shell.side(p.to - 0.2, belt) + 0.09)), glass = yard.box(0.05, 0.12, 0.18, "paint", [m.x, m.y, m.z], tint);
        group.add(glass, yard.rod(V(m.x, belt - 0.02, sign * (half - 0.07)), V(m.x, m.y - 0.04, m.z - sign * 0.03), 0.011, "chrome", undefined, 6), yard.box(0.006, 0.10, 0.155, "chrome", [m.x - 0.028, m.y, m.z]));
      }
      group.userData.hinge = { x: hinge, z: sign * (half - 0.05), sign };
    }
    if (p.kind !== "wing" || p.id === "wing-rear") {
      const z = (x: number) => shell.side(x, sill + (belt - sill) * 0.42) + 0.006, from = Math.max(p.from + 0.01, shell.rear + 0.1), to = Math.min(p.to - 0.01, 9), y = sill + (belt - sill) * 0.42, clear = (x: number) => plan.wheels.every((w) => Math.hypot(x - w.x, y - w.radius) > w.radius * 1.26), path: THREE.Vector3[] = [];
      for (let i = 0; i <= 10; i++) { const x = from + (Math.min(to, shell.front - 0.2) - from) * i / 10; if (clear(x)) path.push(V(x, y, sign * z(x))); }
      if (path.length > 3) group.add(yard.mesh(carry([[-0.006, -0.018], [0.006, -0.014], [0.006, 0.014], [-0.006, 0.018]], path, V(0, 1, 0), 1), plan.id === "saloon" ? "chrome" : "rubber"));
    }
    if (opening) {
      const pane = add(`${p.id}-glass-${hand}`, `${p.title} glass, ${hand}`, "glass", 0.35, []);
      pane.add(yard.mesh(sheet(opening, (x, y) => at(x, y).add(V(0, 0, -sign * 0.018)), { cell: cell * 3, thick: 0.004, flip: sign < 0 }), "glass"));
      drafts.find((d) => d.id === id)!.needs.push(pane.name);
      const seal = [...opening, opening[0]].map(([x, y]) => at(x, y).add(V(0, 0, sign * 0.002)));
      group.add(yard.mesh(carry([[-0.009, -0.009], [0.009, -0.009], [0.009, 0.009], [-0.009, 0.009]], seal, V(0, 0, 1), 1), "rubber"));
    }
  }

  // The strip across: nose, bonnet, screen, roof, back, tail.
  const noseSeg = segment("nose")!, lampAt = lineAt(shell, noseSeg, plan.lamps.y), { lamps, grille } = plan, g0 = lineAt(shell, noseSeg, grille.low), g1 = lineAt(shell, noseSeg, grille.high), noseHoles: P2[][] = [];
  const lampShape = (z: number, grow = 0): P2[] => lamps.round ? circle(lampAt, z, lamps.size + grow) : rect(lampAt - lamps.size * 0.85 - grow, z - lamps.size * 1.2 - grow, lampAt + lamps.size * 0.85 + grow, z + lamps.size * 1.2 + grow, 0.02);
  noseHoles.push(lampShape(lamps.z), lampShape(-lamps.z), rect(g0, -grille.half, g1, grille.half, 0.02));
  const noseGroup = add("nose", "Front panel", "panel", 0.9, ["bumper-front", "lamp-right", "lamp-left", "grille"]);
  noseGroup.add(skin(rect(noseSeg.from + 0.004, -wide(0.2), noseSeg.to - 0.004, wide(0.2)), shell.across, { flip: outward(shell, noseSeg.to / 2), holes: noseHoles, cell: 0.06 }));
  const at = (s: number, v: number, off = 0) => { const p = shell.across(s, v), q = shell.on(s); return p.add(V(q.nx * off, q.ny * off, 0)); };
  const grilleGroup = add("grille", "Grille", "metal", 0.15, []);
  for (let i = 0; i <= 7; i++) { const s = g0 + (g1 - g0) * (i + 0.5) / 8, path = Array.from({ length: 9 }, (_, k) => at(s, -grille.half + 0.01 + (grille.half * 2 - 0.02) * k / 8, -0.012)); grilleGroup.add(yard.mesh(carry([[-0.014, -0.004], [0.014, -0.004], [0.014, 0.004], [-0.014, 0.004]], path, V(0, 1, 0), 1), plan.id === "saloon" ? "chrome" : "iron")); }
  for (const v of [-0.5, 0, 0.5]) { const a = at(g0, v * grille.half * 1.3, -0.026), b = at(g1, v * grille.half * 1.3, -0.026); grilleGroup.add(yard.rod(a, b, 0.008, "iron", undefined, 6)); }
  for (const [hand, sign] of hands) {
    const lamp = add(`lamp-${hand}`, `Headlamp, ${hand}`, "lamp", 0.12, []), rimAt = [...lampShape(sign * lamps.z, 0.012), lampShape(sign * lamps.z, 0.012)[0]].map(([s, v]) => at(s, v, 0.006));
    lamp.add(yard.mesh(carry([[-0.012, -0.012], [0.012, -0.012], [0.012, 0.012], [-0.012, 0.012]], rimAt, V(1, 0, 0), 1), "chrome"));
    lamp.add(yard.mesh(sheet(lampShape(sign * lamps.z), (s, v) => { const d = Math.hypot(s - lampAt, v - sign * lamps.z) / (lamps.size * 1.3); return at(s, v, 0.018 * (1 - d * d)); }, { cell: 0.04, thick: 0.004, flip: outward(shell, lampAt) }), "glass"));
    lamp.add(yard.mesh(sheet(lampShape(sign * lamps.z), (s, v) => { const d = Math.hypot(s - lampAt, v - sign * lamps.z) / lamps.size; return at(s, v, -0.055 * (1 - Math.min(1, d * d))); }, { cell: 0.04, thick: 0.004, flip: outward(shell, lampAt) }), "chrome"));
  }
  const bonnet = segment("bonnet");
  if (bonnet) {
    const group = add("bonnet", "Bonnet", "panel", 1.6, []);
    group.add(strip(bonnet.from, bonnet.to, wide(bonnet.from + 0.4), { thick: 0.02 }));
    group.userData.lid = { s: bonnet.to };
    for (const v of [-0.3, 0.3]) group.add(yard.mesh(carry([[-0.012, 0], [0.012, 0], [0.006, 0.008], [-0.006, 0.008]], Array.from({ length: 10 }, (_, i) => at(bonnet.from + 0.12 + (bonnet.to - bonnet.from - 0.24) * i / 9, v * half * 1.5, 0.0)), V(0, 1, 0), 1), "paint", tint));
  }
  const pane = (name: SegmentName, id: string, title: string, weight: number) => {
    const s = segment(name);
    if (!s) return;
    const w = wide((s.from + s.to) / 2), b = 0.055, hole = rect(s.from + b, -w + 0.075, s.to - b * 0.6, w - 0.075, 0.05), surround = strip(s.from, s.to, w, { holes: [hole] });
    drafts[0].group.add(surround);
    const flip = outward(shell, (s.from + s.to) / 2), glass = add(id, title, "glass", weight, []);
    glass.add(yard.mesh(sheet(hole, (a, v) => at(a, v, -0.012), { cell: cell * 2.5, thick: 0.005, flip }), "glass"));
    drafts[0].group.add(yard.mesh(carry([[-0.01, -0.01], [0.01, -0.01], [0.01, 0.01], [-0.01, 0.01]], [...hole, hole[0]].map(([a, v]) => at(a, v, 0.002)), V(1, 0.01, 0), 1), "rubber"));
    return { s, w };
  };
  const wind = pane("screen", "windscreen", "Windscreen", 1.1);
  if (wind) {
    const wipers = add("wipers", "Wipers", "metal", 0.06, []);
    for (const v of [-0.32, 0.16]) { const a = at(wind.s.from + 0.03, v * half * 1.6, 0.02), b = at(wind.s.from + (wind.s.to - wind.s.from) * 0.55, (v + 0.32) * half * 1.6, 0.012); wipers.add(yard.rod(a, b, 0.006, "iron", undefined, 5), yard.rod(at(wind.s.from + 0.12, (v + 0.02) * half * 1.6, 0.012), at(wind.s.from + (wind.s.to - wind.s.from) * 0.8, (v + 0.40) * half * 1.6, 0.010), 0.005, "rubber", undefined, 5)); }
  }
  const roof = add("roof", "Roof panel", "panel", big ? 7 : 1.8, big ? [] : ["windscreen"]);
  roof.add(strip(roofSeg.from, roofSeg.to, wide((roofSeg.from + roofSeg.to) / 2), { thick: 0.02 }));
  if (plan.id !== "saloon") for (let i = 1; i < (big ? 9 : 5); i++) { const s = roofSeg.from + (roofSeg.to - roofSeg.from) * i / (big ? 9 : 5); roof.add(yard.mesh(carry([[-0.02, 0], [0.02, 0], [0.012, 0.01], [-0.012, 0.01]], Array.from({ length: 13 }, (_, k) => at(s, (k / 6 - 1) * half * 0.93, 0.0)), V(0, 1, 0), 1), "paint", tint)); }
  pane("back", "rear-window", "Rear window", 0.7);
  const deck = segment("deck");
  if (deck && !bed) { const lid = add("boot-lid", "Boot lid", "panel", 1.3, []); lid.add(strip(deck.from, deck.to, wide(deck.from + 0.2), { thick: 0.02 })); lid.userData.lid = { s: deck.from }; }
  const tailSeg = segment("tail")!, tailW = wide((tailSeg.from + tailSeg.to) / 2);
  const tailLamp = (z: number, y: number): P2[] => rect(lineAt(shell, tailSeg, y + 0.075), z - 0.06, lineAt(shell, tailSeg, y - 0.075), z + 0.06, 0.012), ty = plan.id === "saloon" ? 0.72 : big ? 1.0 : 0.86;
  if (plan.id === "van" || big) {
    for (const [hand, sign] of hands) {
      const door = add(`door-back-${hand}`, `Back door, ${hand}`, "panel", big ? 2 : 2.2, [`back-glass-${hand}`]), y1 = plan.line.tail![0][1] - 0.18, s0 = lineAt(shell, tailSeg, y1), s1 = lineAt(shell, tailSeg, belt + 0.1), hole = rect(s0, sign > 0 ? 0.09 : -tailW + 0.13, s1, sign > 0 ? tailW - 0.13 : -0.09, 0.04);
      door.add(skin(rect(tailSeg.from + 0.004, sign > 0 ? 0.004 : -tailW, tailSeg.to - 0.004, sign > 0 ? tailW : -0.004), shell.across, { flip: outward(shell, (tailSeg.from + tailSeg.to) / 2), holes: [hole, tailLamp(sign * (half - 0.14), ty)], thick: 0.03 }));
      const glass = add(`back-glass-${hand}`, `Back glass, ${hand}`, "glass", 0.4, []);
      glass.add(yard.mesh(sheet(hole, (a, v) => at(a, v, -0.012), { cell: 0.2, thick: 0.005, flip: outward(shell, s0) }), "glass"));
    }
  } else {
    const group = add("tail-panel", bed ? "Tailgate" : "Rear panel", "panel", 0.8, bed ? [] : ["bumper-rear"]);
    group.add(skin(rect(tailSeg.from + 0.004, -tailW, tailSeg.to - 0.004, tailW), shell.across, { flip: outward(shell, (tailSeg.from + tailSeg.to) / 2), holes: [tailLamp(half - 0.14, ty), tailLamp(-half + 0.14, ty)], thick: bed ? 0.04 : 0.016 }));
    const s = lineAt(shell, tailSeg, ty);
    group.add(yard.mesh(sheet(rect(s - 0.055, -0.26, s + 0.055, 0.26), (a, v) => at(a, v, 0.014), { cell: 0.2, thick: 0.004, flip: outward(shell, s) }), "plastic", "#cfcab2"));
  }
  for (const [hand, sign] of hands) { const lamp = add(`tail-lamp-${hand}`, `Tail lamp, ${hand}`, "lamp", 0.05, []); lamp.add(yard.mesh(sheet(tailLamp(sign * (half - 0.14), ty), (s, v) => at(s, v, 0.004), { cell: 0.05, thick: 0.03, flip: outward(shell, lineAt(shell, tailSeg, ty)) }), "plastic", "#7a1a12")); }
  if (bed) {
    const { from, to, floor, rim: top } = bed, w = half - 0.09, inner = add("bed", "Loading bed", "metal", 3.2, []), long = to - from, mid = (from + to) / 2;
    inner.add(yard.box(long, 0.03, w * 2, "paint", [mid, floor, 0], tint), yard.box(0.03, top - floor + 0.02, w * 2, "paint", [to - 0.005, (top + floor) / 2, 0], tint));
    for (let i = 0; i < 9; i++) inner.add(yard.box(long - 0.04, 0.014, 0.05, "paint", [mid, floor + 0.02, -w + (i + 0.5) * w * 2 / 9], tint));
    for (const [, sign] of hands) {
      inner.add(yard.box(long, top - floor - 0.03, 0.025, "paint", [mid, (top + floor) / 2 - 0.02, sign * w], tint));
      const rail = Array.from({ length: 12 }, (_, i) => { const x = from + 0.03 + (long + 0.0) * i / 11; return V(x, top + 0.012, sign * (half - 0.055)); });
      inner.add(yard.mesh(carry([[-0.05, -0.015], [0.05, -0.015], [0.05, 0.02], [-0.05, 0.02]], rail, V(0, 1, 0), tile), "paint", tint), yard.box(rear.radius * 2.3, rear.radius * 0.55, 0.2, "paint", [rear.x, floor + rear.radius * 0.27, sign * (w - 0.1)], tint));
    }
  }

  // Bumpers follow the plan of the body.
  for (const [id, title, seg, high, s0] of [["bumper-front", "Front bumper", noseSeg, sill + (big ? 0.22 : 0.17), 1], ["bumper-rear", "Rear bumper", tailSeg, sill + (big ? 0.24 : 0.18), -1]] as const) {
    const group = add(id, title, "metal", big ? 2.2 : 0.75, []), s = lineAt(shell, seg, high), path = Array.from({ length: 25 }, (_, i) => { const v = (i / 12 - 1) * half * 0.99, p = shell.across(s, v), end = Math.abs(v / half); return V(p.x + s0 * (0.075 - 0.10 * end ** 8), high, p.z * 1.015); });
    const chrome = plan.id === "saloon", c: P2[] = [[-0.018, -0.062], [0.018, -0.05], [0.026, -0.018], [0.020, 0], [0.026, 0.018], [0.018, 0.05], [-0.018, 0.062]];
    group.add(yard.mesh(carry(s0 > 0 ? c.map(([a, b]): P2 => [-a, b]) : c, path, V(0, 1, 0), 0.8), chrome ? "chrome" : big ? "paint" : "steel", big ? tint : undefined));
    for (const z of [-0.36, 0.36]) group.add(yard.box(0.13, 0.05, 0.05, "iron", [shell.across(s, z).x + s0 * 0.02, high, z]));
    if (chrome) for (const z of [-0.42, 0.42]) group.add(yard.box(0.045, 0.15, 0.05, "rubber", [shell.across(s, z).x + s0 * 0.105, high, z]));
  }

  // Inside.
  const seatWeight = big ? 0.8 : 0.9;
  plan.seats.forEach(({ x, y, bench }, row) => {
    const places: [number, number][] = big ? [[-0.72, 0.86], [0.72, 0.86]] : bench ? [[0, half * 2 - 0.42]] : [[-half * 0.44, 0.5], [half * 0.44, 0.5]];
    for (const [i, [z, w]] of places.entries()) {
      if (big && row === 0 && z > 0) continue;
      const group = add(`seat-${row + 1}${places.length > 1 ? ["-left", "-right"][i] : ""}`, `Seat, row ${row + 1}`, "cloth", seatWeight * w * 1.6, []), base = y + deckY - low - 0.10 > y ? y : y;
      if (state.burnt) {
        // Only the springs are left.
        for (let k = 0; k < 6; k++) { const q = z - w / 2 + (k + 0.5) * w / 6; group.add(yard.pipe([V(x + 0.24, base + 0.08, q), V(x - 0.2, base + 0.1, q), V(x - 0.26, base + 0.3, q), V(x - 0.36, base + 0.62, q)], 0.007, "steel", undefined, { sides: 5 })); }
        for (const [a, b] of [[0.24, 0.08], [0, 0.1], [-0.2, 0.1], [-0.27, 0.32], [-0.36, 0.62]]) group.add(yard.rod(V(x + a, base + b, z - w / 2), V(x + a, base + b, z + w / 2), 0.009, "steel", undefined, 6));
      } else {
        const cushion = yard.box(0.5, 0.16, w, "leather", [x + 0.02, base + 0.06, z], undefined, 0.045), back = yard.box(0.13, 0.56, w, "leather", [0, 0.28, 0], undefined, 0.045);
        const lean = new THREE.Group(); lean.add(back); lean.position.set(x - 0.22, base + 0.1, z); lean.rotation.z = 0.24;
        group.add(cushion, lean);
        if (!bench && !big) lean.add(yard.box(0.09, 0.16, w * 0.55, "leather", [-0.01, 0.66, 0], undefined, 0.03));
      }
      group.add(yard.box(0.4, Math.max(0.03, base - 0.02 - deckY), w * 0.8, "iron", [x, (base - 0.02 + deckY) / 2, z]));
    }
  });
  const dash = add("dashboard", "Dashboard", "cloth", 0.6, [], {}), dx = inside - 0.2;
  if (!state.burnt) dash.add(yard.box(0.26, 0.17, half * 2 - 0.36, "plastic", [dx, belt - 0.10, 0], dark, 0.03));
  else dash.add(yard.rod(V(dx, belt - 0.08, -half + 0.2), V(dx, belt - 0.08, half - 0.2), 0.022, "iron"));
  const wz = big ? -0.72 : -half * 0.44, hub = V(dx - 0.22, belt - 0.02, wz), ring = new THREE.TorusGeometry(big ? 0.24 : 0.185, 0.012, 7, 26).rotateY(Math.PI / 2).rotateZ(-0.4).translate(hub.x, hub.y, hub.z);
  dash.add(yard.mesh(ring, state.burnt ? "steel" : "plastic", dark), yard.rod(hub, V(dx + 0.06, belt - 0.16, wz), 0.018, "iron"), yard.rod(V(hub.x, hub.y, hub.z - 0.18), V(hub.x, hub.y, hub.z + 0.18), 0.01, state.burnt ? "steel" : "plastic", dark, 6));

  // Engine bay.
  const { engine: e } = plan, lid = bonnet ? ["bonnet"] : [], motor = add("engine", "Engine", "engine", 6.5, [...lid, "battery", "radiator"], { stiff: true }), k = big ? 1.7 : 1;
  motor.add(yard.box(0.52 * k, 0.24 * k, 0.34 * k, "iron", [e.x, e.y + 0.05, 0]), yard.box(0.46 * k, 0.10 * k, 0.24 * k, "steel", [e.x, e.y + 0.05 + 0.17 * k, 0]), yard.box(0.44 * k, 0.05 * k, 0.15 * k, "paint", [e.x, e.y + 0.05 + 0.24 * k, 0], "#7d2a1c"), yard.box(0.42 * k, 0.11 * k, 0.26 * k, "iron", [e.x, e.y - 0.1 * k, 0]));
  for (let i = 0; i < 4; i++) motor.add(yard.pipe([V(e.x - 0.17 * k + i * 0.115 * k, e.y + 0.2 * k, 0.11 * k), V(e.x - 0.17 * k + i * 0.115 * k, e.y + 0.18 * k, 0.24 * k), V(e.x - 0.14 * k + i * 0.08 * k, e.y - 0.02, 0.27 * k)], 0.019 * k, "steel"), yard.rod(V(e.x - 0.17 * k + i * 0.115 * k, e.y + 0.30 * k, -0.02), V(e.x - 0.17 * k + i * 0.115 * k, e.y + 0.34 * k, -0.02), 0.012, "rubber", undefined, 6));
  if (!big) motor.add(yard.at(yard.turned([[0, 0], [0.13, 0], [0.14, 0.02], [0.14, 0.055], [0.12, 0.07], [0.02, 0.075], [0, 0.08]], "iron"), e.x - 0.02, e.y + 0.27, -0.13));
  for (const [y, r] of [[0.16, 0.055], [-0.03, 0.075]] as const) { const pulley = yard.turned([[0, -0.015], [r, -0.015], [r * 0.85, 0], [r, 0.015], [0, 0.015]], "steel"); pulley.rotation.z = Math.PI / 2; pulley.position.set(e.x + 0.29 * k, e.y + y, 0); motor.add(pulley); }
  const cool = add("radiator", "Radiator", "metal", 0.5, lid);
  if (!big) { const x = Math.min(nose - 0.02, e.x + 0.56); cool.add(yard.box(0.05, 0.36, 0.62, "iron", [x, e.y + 0.12, 0])); for (let i = 0; i < 15; i++) cool.add(yard.box(0.056, 0.30, 0.008, "steel", [x, e.y + 0.12, -0.28 + i * 0.04])); cool.add(yard.pipe([V(x - 0.02, e.y + 0.25, 0.16), V(x - 0.12, e.y + 0.27, 0.13), V(e.x + 0.24, e.y + 0.18, 0.06)], 0.022, "rubber")); }
  else cool.add(yard.box(0.05, 0.5, 0.8, "iron", [shell.rear + 0.22, e.y + 0.2, 0]));
  const bx = big ? 1.4 : e.x + 0.28, bz = big ? half - 0.4 : -half + 0.3, by = big ? 0.62 : e.y + 0.1, battery = add("battery", "Battery", "engine", 0.75, big ? [] : lid);
  battery.add(yard.box(0.24, 0.18, 0.16, "plastic", [bx, by, bz], "#1c1c1c"), yard.rod(V(bx - 0.07, by + 0.08, bz), V(bx - 0.07, by + 0.115, bz), 0.012, "steel", undefined, 8), yard.rod(V(bx + 0.07, by + 0.08, bz), V(bx + 0.07, by + 0.115, bz), 0.012, "steel", undefined, 8), yard.pipe([V(bx + 0.07, by + 0.11, bz), V(bx + 0.02, by + 0.2, bz + 0.08), V(bx - 0.25, by + 0.08, bz + 0.16)], 0.008, "rubber", undefined, { sides: 5 }));
  frame.add(yard.box(0.28, 0.02, 0.2, "iron", [bx, by - 0.1, bz]));
  const exhaust = add("exhaust", "Exhaust", "metal", 0.6, []);
  const ey = low - 0.02, silencer = yard.turned([[0.02, -0.28], [0.075, -0.26], [0.08, 0.26], [0.02, 0.28]], "steel"); silencer.rotation.z = Math.PI / 2; silencer.position.set((inside + rear.x) / 2 - 0.1, ey, 0.42 * k);
  exhaust.add(silencer, yard.pipe([V(e.x - 0.2, e.y - 0.05, 0.27), V(e.x - 0.5, ey, 0.4 * k), V((inside + rear.x) / 2, ey, 0.42 * k)], 0.024, "steel"), yard.pipe([V((inside + rear.x) / 2 - 0.3, ey, 0.42 * k), V(rear.x + 0.2, rear.radius + 0.14, 0.4 * k), V(rear.x - 0.2, rear.radius + 0.1, 0.42 * k), V(shell.rear + 0.02, sill - 0.02, 0.46 * k)], 0.022, "steel"));

  // Wheels.
  for (const w of plan.wheels) for (const [hand, sign] of hands) {
    const group = add(`wheel-${w === front ? "front" : "rear"}-${hand}`, `${w === front ? "Front" : "Rear"} wheel, ${hand}`, "rubber", w.radius * w.radius * 7 * (w.twin ? 1.8 : 1), [], { stiff: true }), z = half - w.width * 0.55 - 0.02;
    for (const [i, off] of (w.twin ? [0, -w.width * 1.12] : [0]).entries()) {
      const one = state.burnt ? rim(yard, w.radius * 0.64, w.width) : wheel(yard, w.radius, w.width, { flat: state.flat ? w.radius * (0.13 + 0.06 * rnd()) : 0, cap: plan.id === "saloon" && i === 0 && rnd() > 0.35, ...(plan.id === "pickup" || big ? { tint: "#b7b1a2" } : {}) });
      one.position.set(w.x, w.radius, sign * (z + off));
      if (sign < 0) one.rotation.y = Math.PI;
      group.add(one);
    }
  }

  // Fire leaves no seal, hose or strip.
  if (state.burnt) for (const { group } of drafts) {
    const lost: THREE.Object3D[] = [];
    group.traverse((o) => { if (["rubber", "plastic", "leather", "cloth", "glass"].includes(((o as THREE.Mesh).material as THREE.Material | undefined)?.name ?? "")) lost.push(o); });
    for (const o of lost) o.removeFromParent();
  }

  // What has gone.
  const order = stripOrder(drafts.map(({ id, needs, fixed, kind, weight }) => ({ id, needs, fixed, kind, weight })), state.seed), gone = new Set(order.slice(0, Math.round(order.length * clamp(state.strip)))), burnt = new Set(state.burnt ? drafts.filter((d) => d.kind === "glass" || d.id.includes("lamp-")).map((d) => d.id) : []);
  const unit = plan.mass / drafts.reduce((n, d) => n + d.weight, 0), root = new THREE.Group(), body = new THREE.Group(), loot = new Map<string, THREE.Object3D>(), parts: VehiclePart[] = [], b = new THREE.Box3(), size = V(0, 0, 0), middle = V(0, 0, 0);
  root.name = plan.id; body.name = "body";
  const shape = damage(shell, state), wheelsOn = plan.wheels.map((w) => ({ w, off: hands.every(([hand]) => gone.has(`wheel-${w === front ? "front" : "rear"}-${hand}`)) }));
  for (const d of drafts) {
    b.setFromObject(d.group); b.getSize(size); b.getCenter(middle);
    const state_ = burnt.has(d.id) ? "burnt" : gone.has(d.id) ? "taken" : "on";
    parts.push({ id: d.id, title: d.title, kind: d.kind, mass: Math.round(d.weight * unit * 10) / 10, needs: d.needs, size: size.toArray().map((v) => Math.round(v * 1000) / 1000) as [number, number, number], at: middle.toArray().map((v) => Math.round(v * 1000) / 1000) as [number, number, number], state: state_ });
    if (state_ === "burnt") continue;
    if (state_ === "taken") { loot.set(d.id, d.group); continue; }
    if (d.group.userData.hinge && state.open > 0) swing(d.group, state.open * (0.35 + 0.75 * rnd()));
    if (d.group.userData.lid && state.open > 0.5 && !state.crush) lift(d.group, shell, state.open * 0.75 * (d.id === "bonnet" ? 1 : -1));
    if (!d.id.startsWith("wheel-") && (state.crush > 0 || (!d.stiff && state.dents > 0))) bend(d.group, shape);
    (d.id.startsWith("wheel-") ? root : body).add(d.group);
  }
  // The body comes down onto what is left below it: soft tyres, bare rims, or its own drums.
  const under = (w: BodyPlan["wheels"][number], off: boolean) => off ? w.radius * 0.60 : state.burnt ? w.radius * (1 - 0.64 * 1.03) : state.flat ? w.radius * 0.15 : 0;
  const drops = wheelsOn.map(({ w, off }) => under(w, off)), pitch = Math.atan2(drops[0] - drops.at(-1)!, front.x - rear.x), dropped = (drops[0] + drops.at(-1)!) / 2;
  body.rotation.z = -pitch;
  body.position.y = -(drops[0] - Math.tan(pitch) * front.x);
  for (const o of root.children) if (o.name.startsWith("wheel-") && state.burnt) o.position.y -= plan.wheels[o.name.includes("front") ? 0 : plan.wheels.length - 1].radius * (1 - 0.64 * 1.03);
  root.add(body);
  for (const [id, o] of loot) { if (!drafts.find((d) => d.id === id)!.stiff && state.dents) bend(o, shape); layDown(o); }
  return { object: root, parts, shell, loot, dropped, height: new THREE.Box3().setFromObject(root).max.y };
}

/** Which way a strip's own normal points, so that its front is the outside. */
function outward(shell: Shell, s: number) {
  const e = 0.01, n = shell.across(s + e, 0).sub(shell.across(s - e, 0)).cross(shell.across(s, e).sub(shell.across(s, -e))), p = shell.on(s);
  return n.x * p.nx + n.y * p.ny < 0;
}
/** Distance along a stretch of the line at which it reaches a height. */
function lineAt(shell: Shell, seg: { from: number; to: number }, y: number) {
  let best = seg.from, off = 1e9;
  for (let s = seg.from; s <= seg.to; s += 0.004) { const d = Math.abs(shell.on(s).y - y); if (d < off) { off = d; best = s; } }
  return best;
}
export function roofAt(shell: Shell, x: number) {
  let best = 0;
  for (const { p } of shell.line) if (Math.abs(p[0] - x) < 0.02) best = Math.max(best, p[1]);
  return best;
}

/** The order in which people take a car apart: what is easy and worth most for its weight first, and never a part before those it waits for. */
export function stripOrder(parts: { id: string; needs: string[]; fixed?: boolean; kind: LootKind; weight: number }[], seed: number): string[] {
  const rnd = random(`strip/${seed}`), wish: Record<LootKind, number> = { engine: 5, rubber: 4, lamp: 3.4, metal: 2.6, cloth: 2.4, glass: 2.2, panel: 1.4, frame: 0 }, want = new Map(parts.map((p) => [p.id, wish[p.kind] + rnd() * 1.6]));
  // A part that others wait for is as urgent as they are.
  for (let i = 0; i < 4; i++) for (const p of parts) for (const n of p.needs) want.set(n, Math.max(want.get(n) ?? 0, want.get(p.id)! + 0.01));
  const left = parts.filter((p) => !p.fixed), off = new Set<string>(), order: string[] = [];
  while (left.length) {
    const free = left.filter((p) => p.needs.every((n) => off.has(n) || !parts.some((q) => q.id === n)));
    if (!free.length) throw new Error("These parts wait for each other");
    const next = free.reduce((a, b) => want.get(b.id)! > want.get(a.id)! ? b : a);
    order.push(next.id); off.add(next.id); left.splice(left.indexOf(next), 1);
  }
  return order;
}

/** Dents, and the press. Heights below the sills stay, so the wheels keep their place. */
export function damage(shell: Shell, state: Pick<WreckState, "seed" | "crush" | "dents">): Bend {
  const { plan } = shell, rnd = random(`dents/${plan.id}/${state.seed}`), top = Math.max(...shell.line.map((l) => l.p[1])), foot = plan.sill + 0.12, press = state.crush;
  const blows = Array.from({ length: state.dents }, () => {
    const s = rnd(), hand = rnd() > 0.5 ? 1 : -1;
    if (s < 0.62) { const x = rnd.range(shell.rear + 0.3, shell.front - 0.3), y = rnd.range(plan.sill + 0.15, plan.belt - 0.08); return { at: V(x, y, hand * shell.side(x, y)), way: V(rnd.range(-0.2, 0.2), rnd.range(-0.2, 0.1), -hand), depth: rnd.range(0.025, 0.085), reach: rnd.range(0.14, 0.42) }; }
    const at = s < 0.8 ? 0.35 : shell.length * rnd.range(0.12, 0.75), p = shell.across(at, rnd.range(-0.7, 0.7) * plan.half), q = shell.on(at);
    return { at: p, way: V(-q.nx, -q.ny, 0), depth: rnd.range(0.03, 0.09), reach: rnd.range(0.2, 0.5) };
  });
  const knock = dents(blows), goal = plan.belt + 0.10 - 0.18 * press;
  return (p) => {
    const y0 = p.y;
    knock(p);
    if (press <= 0 || y0 <= foot) return p;
    // The jaws press the middle down furthest. Between the pillars the roof folds.
    const uneven = noise(p.x * 0.9, p.z * 0.9, 3.7, state.seed) + 0.6 * noise(p.x * 2.7, p.z * 2.3, 1.2, state.seed), share = 1 - press * (1 - (goal - foot) / (top - foot)) * clamp(1 + 0.42 * uneven, 0.55, 1.25), t = clamp((p.y - foot) / (top - foot));
    const fold = Math.sin(t * 9 + p.x * 2.1 + state.seed) * 0.085 + Math.sin(t * 17 - p.x * 5.3) * 0.03, out = Math.sin(Math.PI * Math.min(1, t * 1.1)) * press, side = step(0.2, 0.6, Math.abs(p.z) / plan.half) * Math.sign(p.z);
    p.y = foot + (p.y - foot) * share;
    p.z += side * out * (0.13 + fold);
    p.x += out * 0.05 * Math.sin(p.z * 3 + state.seed);
    return p;
  };
}
function swing(group: THREE.Group, angle: number) {
  const { x, z, sign } = group.userData.hinge as { x: number; z: number; sign: number }, turn = new THREE.Matrix4().makeTranslation(x, 0, z).multiply(new THREE.Matrix4().makeRotationY(sign * angle)).multiply(new THREE.Matrix4().makeTranslation(-x, 0, -z));
  for (const o of group.children) { o.updateMatrix(); o.applyMatrix4(turn); }
}
function lift(group: THREE.Group, shell: Shell, angle: number) {
  const p = shell.on((group.userData.lid as { s: number }).s), turn = new THREE.Matrix4().makeTranslation(p.x, p.y, 0).multiply(new THREE.Matrix4().makeRotationZ(angle)).multiply(new THREE.Matrix4().makeTranslation(-p.x, -p.y, 0));
  for (const o of group.children) { o.updateMatrix(); o.applyMatrix4(turn); }
}
/** Turn a part onto its broad side with its lowest point at zero, in the middle of its own frame. */
export function layDown(part: THREE.Object3D) {
  part.position.set(0, 0, 0); part.rotation.set(0, 0, 0);
  const box = new THREE.Box3().setFromObject(part), size = box.getSize(V(0, 0, 0));
  if (size.z < size.y && size.z <= size.x) part.rotation.x = Math.PI / 2;
  else if (size.x < size.y && size.x < size.z) part.rotation.z = Math.PI / 2;
  part.updateMatrixWorld(true);
  box.setFromObject(part);
  part.position.set(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2);
}
/** Set out loot in rows beside the wreck, none on top of another. */
export function layOut(wreck: Wreck, options: { gap?: number; width?: number } = {}): THREE.Group {
  const { gap = 0.22, width = wreck.shell.front - wreck.shell.rear + 1 } = options, out = new THREE.Group(), items = [...wreck.loot].map(([id, o]) => ({ id, o, size: new THREE.Box3().setFromObject(o).getSize(V(0, 0, 0)) })).sort((a, b) => b.size.z - a.size.z);
  let x = 0, z = wreck.shell.plan.half + 0.9, deep = 0;
  for (const { id, o, size } of items) {
    if (x > 0 && x + size.x > width) { x = 0; z += deep + gap; deep = 0; }
    const spot = new THREE.Group(); spot.name = `loot-${id}`; spot.add(o);
    spot.position.set(wreck.shell.front + 0.4 - x - size.x / 2, 0, z + size.z / 2);
    out.add(spot);
    x += size.x + gap; deep = Math.max(deep, size.z);
  }
  out.name = "loot";
  return out;
}
/** What a game reads: every part with its weight, its state and what it waits for. */
export const partsList = (wreck: Wreck) => ({ mass: wreck.shell.plan.mass, parts: wreck.parts });
