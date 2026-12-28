// Dust in the air. The stage sets the haze and its photograph of the sky; this warms both just before each picture is
// drawn, as village-kit's `air.ts` does, and lets sheets of dust and single grains run with the wind.
import * as THREE from "three";
import { random } from "@moritzbrantner/asset-kit-core";

// Dust lies low. The haze of every material thins out with height, so that a tower stands clear above it.
THREE.ShaderChunk.fog_vertex = "#ifdef USE_FOG\n\tvFogDepth = - mvPosition.z * exp( - max( dot( mvPosition.xyz, viewMatrix[ 1 ].xyz ) + cameraPosition.y, 0.0 ) * 0.022 );\n#endif";
export type Air = { fog: string; sun?: string; power?: number; sky?: number; light?: number };
/** Goes into the scene. three.js updates it first in each frame, before it reads the lights. */
export function tint(air: Air): THREE.Object3D {
  const o = new THREE.Object3D(), update = o.updateMatrixWorld.bind(o);
  let first: { power: number; light: number; sky: number } | undefined;
  o.updateMatrixWorld = (force) => {
    update(force);
    let top: THREE.Object3D = o;
    while (top.parent) top = top.parent;
    const s = top as THREE.Scene, sun = s.children.find((c) => (c as THREE.DirectionalLight).isDirectionalLight) as THREE.DirectionalLight | undefined;
    if (!sun) return;
    first ??= { power: sun.intensity, light: s.environmentIntensity, sky: s.backgroundIntensity };
    if (air.sun) sun.color.set(air.sun);
    sun.intensity = first.power * (air.power ?? 1); s.environmentIntensity = first.light * (air.light ?? 1); s.backgroundIntensity = first.sky * (air.sky ?? 1);
    if (s.fog) (s.fog as THREE.FogExp2).color.set(air.fog);
  };
  return o;
}
/** A belt of dust along the horizon, in the colour of the haze, so that hills and houses fade into the same air. */
export function belt(color: string, options: { high?: number; radius?: number; strength?: number; from?: string } = {}): THREE.Mesh {
  const { high = 0.42, radius = 420, strength = 1 } = options, material = new THREE.ShaderMaterial({
    uniforms: { color: { value: new THREE.Color(color) }, high: { value: high }, strength: { value: strength } }, side: THREE.BackSide, transparent: true, depthWrite: false,
    vertexShader: "varying vec3 way; void main() { way = position; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }",
    fragmentShader: "uniform vec3 color; uniform float high, strength; varying vec3 way; void main() { float y = normalize( way ).y / high; gl_FragColor = vec4( color, strength * ( y < 0.0 ? 1.0 : exp( - y * y * 3.2 - y * 1.1 ) ) ); }",
  }), mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 48, 24), material);
  mesh.userData.guide = true; mesh.renderOrder = -1; mesh.name = "belt"; mesh.frustumCulled = false;
  return mesh;
}
let puff: THREE.CanvasTexture | undefined;
function cloud() {
  if (puff) return puff;
  const canvas = document.createElement("canvas"), c = canvas.getContext("2d")!, rnd = random("dust");
  canvas.width = 256; canvas.height = 128;
  for (let i = 0; i < 90; i++) { const x = 128 + rnd.range(-86, 86), y = 78 + rnd.range(-26, 26) - Math.abs(x - 128) * 0.05, r = rnd.range(12, 38) * (1 - Math.abs(x - 128) / 150), g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, "rgba(255,255,255,0.075)"); g.addColorStop(1, "rgba(255,255,255,0)"); c.fillStyle = g; c.fillRect(0, 0, 256, 128); }
  return puff = new THREE.CanvasTexture(canvas);
}
export type DustOptions = { /** Direction in degrees and metres a second. */ wind: number; speed: number; area: [number, number]; centre?: [number, number]; sheets?: number; grains?: number; color: string; ground(x: number, z: number): number; strength?: number; seconds: number };
/** Sheets of dust near the ground and grains that flash in the sun. Everything repeats after `seconds`. */
export function dust(o: DustOptions) {
  const { wind, speed, area: [w, d], centre = [0, 0], sheets = 26, grains = 700, strength = 0.5, seconds } = o, rnd = random("sheets"), root = new THREE.Group(), a = wind * Math.PI / 180, dx = Math.cos(a), dz = Math.sin(a), long = Math.hypot(w, d);
  root.name = "dust";
  // Each covers a whole number of lengths in one loop, so that the loop closes.
  const runs = (v: number) => Math.max(1, Math.round(v * seconds / long));
  const list = Array.from({ length: sheets }, () => { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloud(), color: o.color, transparent: true, depthWrite: false, opacity: 0 })), size = rnd.range(5, 13); m.scale.set(size, size * rnd.range(0.22, 0.36), 1); root.add(m); return { m, along: rnd(), side: rnd.range(-0.5, 0.5) * long, turns: runs(speed * rnd.range(0.4, 0.8)), size, a: rnd.range(0.4, 1) }; });
  const position = new Float32Array(grains * 3), seeds = Array.from({ length: grains }, () => ({ along: rnd(), side: rnd.range(-0.5, 0.5) * long, up: 0.05 + rnd() ** 3 * 2.4, turns: runs(speed * rnd.range(0.8, 1.2)), wave: rnd() * 6.3 }));
  const geometry = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(position, 3)), points = new THREE.Points(geometry, new THREE.PointsMaterial({ color: o.color, size: 0.028, transparent: true, opacity: 0.75, depthWrite: false }));
  points.frustumCulled = false; root.add(points);
  root.traverse((q) => { q.userData.guide = true; });
  const at = (t: number, along: number, side: number): [number, number] => { const s = (((along + t) % 1 + 1) % 1 - 0.5) * long; return [centre[0] + dx * s - dz * side, centre[1] + dz * s + dx * side]; };
  return {
    object: root,
    sample(time: number) {
      const t = time / seconds;
      for (const s of list) { const [x, z] = at(t * s.turns, s.along, s.side), edge = (((s.along + t * s.turns) % 1) + 1) % 1; s.m.position.set(x, o.ground(x, z) + s.size * 0.09, z); s.m.material.opacity = strength * s.a * Math.min(1, edge * 6, (1 - edge) * 6); }
      seeds.forEach((s, i) => { const [x, z] = at(t * s.turns, s.along, s.side); position.set([x, o.ground(x, z) + s.up * (0.8 + 0.3 * Math.sin(s.wave + t * Math.PI * 2 * 3)), z], i * 3); });
      geometry.attributes.position.needsUpdate = true;
    },
  };
}
/** Smoke from a pipe: puffs that rise, spread and go with the wind. */
export function smoke(at: THREE.Vector3, wind: number, options: { color?: string; seconds: number; strength?: number; size?: number }) {
  const { color = "#8b8078", seconds, strength = 0.35, size = 1 } = options, root = new THREE.Group(), n = 14, a = wind * Math.PI / 180, turns = Math.max(1, Math.round(seconds / 6));
  const list = Array.from({ length: n }, (_, i) => { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloud(), color, transparent: true, depthWrite: false, rotation: i * 1.7 })); m.userData.guide = true; root.add(m); return m; });
  root.userData.guide = true;
  return { object: root, sample(time: number) { list.forEach((m, i) => { const t = ((i / n + time / seconds * turns) % 1 + 1) % 1, r = (0.25 + t * 1.9) * size, far = t ** 1.5 * 5 * size; m.position.set(at.x + Math.cos(a) * far, at.y + (1 - (1 - t) ** 1.6) * 2.2 * size, at.z + Math.sin(a) * far); m.scale.set(r * 1.4, r, 1); m.material.opacity = strength * Math.min(1, t * 8) * (1 - t) ** 1.2; }); } };
}
