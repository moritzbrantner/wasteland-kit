// What is left of the city, for the distance: concrete frames that lost their walls and some of their floors, and
// pylons that still carry a wire or lie where they fell. Made to be seen from fifty metres and more.
import * as THREE from "three";
import { random } from "@moritzbrantner/asset-kit-core";
import { V } from "./crew.ts";
import { clamp, noise } from "./noise.ts";
import { type P2, sheet } from "./sheet.ts";
import type { Yard } from "./yard.ts";

/** A frame of columns and floors. `ruin` from 0 to 1 says how much of it has come down. */
export function highrise(yard: Yard, options: { seed?: number; bays?: [number, number]; floors?: number; ruin?: number } = {}): THREE.Group {
  const { seed = 1, bays = [5, 3], floors = 12, ruin = 0.45 } = options, rnd = random(`high/${seed}`), root = new THREE.Group(), bay = 5.4, story = 3.5, [nx, nz] = bays, w = nx * bay, d = nz * bay, side = rnd() > 0.5 ? 1 : -1;
  // Each corner of the plan stands up to some floor. Around a blow, less is left.
  const top = (x: number, z: number) => floors * clamp(1.12 - ruin * (0.9 * clamp(0.5 + side * x / w) + 0.75 * noise(x * 0.11, z * 0.13, 1, seed) + 0.18 * noise(x * 0.5, z * 0.5, 2, seed)), 0.12, 1);
  for (let f = 1; f <= floors; f++) {
    const cells: [number, number][] = [];
    for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) if (top((i + 0.5) * bay - w / 2, (k + 0.5) * bay - d / 2) >= f) cells.push([i, k]);
    for (const [i, k] of cells) {
      const x = i * bay - w / 2, z = k * bay - d / 2, open = !cells.some(([a, b]) => a === i + side && b === k), bite = (v: number) => (open ? 0.5 + 0.9 * noise(v * 0.9, f * 3.1, i, seed) : 0), y = f * story, o: P2[] = [[x, z], [x + bay, z], [x + bay, z + bay], [x, z + bay]].map(([a, b]): P2 => [a, b]);
      const cut: P2[] = open && side > 0 ? [o[0], [x + bay - bite(z), z], [x + bay - bite(z + 2) * 1.5, z + bay * 0.4], [x + bay - bite(z + 4), z + bay * 0.7], [x + bay - bite(z + 5), z + bay], o[3]] : open ? [[x + bite(z), z], o[1], o[2], [x + bite(z + 5), z + bay], [x + bite(z + 3) * 1.6, z + bay * 0.5]] : o;
      root.add(yard.mesh(sheet(cut, (a, b) => V(a, y, b), { cell: 3, thick: 0.32, flip: true, tile: 1.6 }), "concrete", "#b5a896"));
      if (open && rnd() > 0.3) for (let q = 0; q < 3; q++) { const b = z + rnd() * bay, a = side > 0 ? x + bay - 0.7 : x + 0.7; root.add(yard.rod(V(a, y - 0.15, b), V(a + side * rnd.range(0.8, 1.9), y - rnd.range(0.3, 1.3), b + rnd.range(-0.3, 0.3)), 0.025, "steel", undefined, 4)); }
      // A wall is left here and there.
      if (rnd() > 0.72 && (k === 0 || k === nz - 1)) { const h = rnd.range(0.9, 2.8); root.add(yard.box(bay - 0.6, h, 0.16, "concrete", [x + bay / 2, y - story + h / 2, k === 0 ? z + 0.1 : z + bay - 0.1], "#a08f7c", 0.01)); }
    }
  }
  for (let i = 0; i <= nx; i++) for (let k = 0; k <= nz; k++) { const x = i * bay - w / 2, z = k * bay - d / 2, h = Math.max(...[-1, 1].flatMap((a) => [-1, 1].map((b) => top(clamp(x + a * bay / 2, -w / 2 + 1, w / 2 - 1), clamp(z + b * bay / 2, -d / 2 + 1, d / 2 - 1))))), y = Math.floor(h) * story + (rnd() > 0.5 ? rnd.range(0.4, 2) : 0); root.add(yard.box(0.5, y + 2, 0.5, "concrete", [clamp(x, -w / 2 + 0.25, w / 2 - 0.25), y / 2 - 1, clamp(z, -d / 2 + 0.25, d / 2 - 0.25)], "#a99b88", 0.02)); }
  const core = Math.max(3, Math.floor(top(-side * w * 0.3, 0))) * story + 2; root.add(yard.box(bay * 0.9, core, bay * 0.9, "concrete", [-side * bay * (nx / 2 - 1.5), core / 2 - 1, 0], "#9d9180", 0.02));
  // What fell lies at the foot.
  for (let i = 0; i < 26; i++) { const o = yard.box(rnd.range(0.8, 4), rnd.range(0.25, 0.6), rnd.range(0.8, 3), "concrete", [side * (w / 2 + rnd.range(-3, 6)), rnd.range(-0.2, 1.2), rnd.range(-d / 2 - 2, d / 2 + 2)], "#a99b88", 0.03); o.rotation.set(rnd.range(-0.6, 0.6), rnd() * 6, rnd.range(-0.6, 0.6)); root.add(o); }
  root.name = "highrise";
  return root;
}

/** A lattice mast. `down` bends it over at the waist. */
export function pylon(yard: Yard, options: { seed?: number; height?: number; down?: number } = {}): THREE.Group {
  const { seed = 1, height: H = 24, down = 0 } = options, root = new THREE.Group(), half = (y: number) => (y < H * 0.62 ? 2.3 - 1.75 * y / (H * 0.62) : 0.55 - 0.3 * (y - H * 0.62) / (H * 0.38)), n = 11, lean = (p: THREE.Vector3) => { const over = Math.max(0, p.y - H * 0.42); if (!down || !over) return p; const a = down * 1.9 * Math.min(1, over / (H * 0.2)); return V(p.x + Math.sin(a) * over, H * 0.42 + Math.cos(a) * over, p.z); };
  const bar = (a: THREE.Vector3, b: THREE.Vector3, r: number) => root.add(yard.rod(lean(a), lean(b), r, "steel", undefined, 4));
  const at = (i: number, y: number) => V([-1, 1, 1, -1][i] * half(y), y, [-1, -1, 1, 1][i] * half(y)), level = (k: number) => H * (1 - (1 - k / n) ** 1.25);
  for (let k = 0; k < n; k++) for (let i = 0; i < 4; i++) { const j = (i + 1) % 4, y0 = level(k), y1 = level(k + 1); bar(at(i, y0), at(i, y1), 0.07); bar(at(i, y0), at(j, y1), 0.035); bar(at(j, y0), at(i, y1), 0.035); if (k) bar(at(i, y0), at(j, y0), 0.035); }
  for (const [y, l] of [[H * 0.66, 5.2], [H * 0.8, 4.2], [H * 0.93, 3.2]]) for (const s of [-1, 1]) { const tip = V(0, y + 0.3, s * l); for (const x of [-1, 1]) { bar(V(x * half(y), y, s * half(y)), tip, 0.045); bar(V(x * half(y), y + 1.3, s * half(y)), tip, 0.04); } if ((seed + y + s) % 3 > 0.8) root.add(yard.rod(lean(tip), lean(tip).add(V(0, -1.5, 0)), 0.09, "iron", undefined, 5)); }
  root.name = "pylon";
  return root;
}
