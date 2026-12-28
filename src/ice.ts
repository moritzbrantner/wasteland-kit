// Icicles. They grow where water runs over an edge and freezes: along the low rim of a roof, longest where most of the
// roof drains, and never where nothing drips.
import * as THREE from "three";
import { random } from "@moritzbrantner/asset-kit-core";
import type { Building } from "./crew.ts";
import type { Yard } from "./yard.ts";

/** Hang ice from the low rim of every sheet of a roof. Returns how much each one drains. */
export function icicles(yard: Yard, building: Building, seed = 1): { at: THREE.Vector3; long: number }[] {
  const rnd = random(`ice/${seed}`), out: { at: THREE.Vector3; long: number }[] = [];
  for (const p of building.parts) {
    if (!p.name.startsWith("roof-")) continue;
    const [w, h] = p.half, slope = Math.abs(new THREE.Vector3(0, 1, 0).applyQuaternion(p.turn).y);
    for (let x = -w + 0.03; x < w; x += rnd.range(0.03, 0.11)) {
      // A steep roof sends its water over the rim, a flat one keeps it.
      const long = (0.06 + 0.5 * rnd() ** 3) * Math.min(1, 0.25 + slope * 2) * Math.min(1, h), at = new THREE.Vector3(x, -h, 0).applyQuaternion(p.turn).add(p.at), low = at.clone().add(new THREE.Vector3(rnd.range(-0.008, 0.008), -long, 0));
      const cone = yard.rod(at.clone().add(new THREE.Vector3(0, 0.012, 0)), low, 0.006 + long * 0.028, "ice", undefined, 6, 0.0012);
      cone.applyMatrix4(p.node.matrixWorld.clone().invert()); p.node.add(cone); out.push({ at, long });
    }
  }
  return out;
}
