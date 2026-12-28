// The ground that things stand on. Hard ground carries loose grain, the wind moves it with `drift.ts`, and what stands
// there gets buried as deep as it stops the wind. Further out the same grain lies in dunes. One mesh, one material.
import * as THREE from "three";
import { drift, type Drift } from "./drift.ts";
import { sweep } from "./field.ts";
import { clamp, fbm, noise, step } from "./noise.ts";
import { type FinishBook, span, type Style } from "./styles.ts";

export type LandOptions = {
  size: [number, number]; centre?: [number, number]; cell?: number;
  /** Hard ground close by. */
  hard?: (x: number, z: number) => number;
  /** Direction of the wind in degrees, 0 = +X, 90 = +Z, and how long it blew. */
  wind: number; time?: number; bed?: number;
  /** What stops the wind. They must already stand where they belong. */
  objects?: THREE.Object3D[];
  /** Middle lines of what drove here. Each wheel leaves its own rut. */
  tracks?: { line: [number, number][]; gauge?: number; wide?: number }[];
  /** Height of the dunes outside in metres, and how far the mesh goes. */
  dunes?: number; reach?: number;
  seed?: number;
};
export type Land = { object: THREE.Group; drift: Drift; height(x: number, z: number): number; hard(x: number, z: number): number; depth(x: number, z: number): number; far(x: number, z: number): number };

/** Height of what stands on each cell without a gap below it, taken from the objects' own shape. */
export function obstacles(objects: THREE.Object3D[], hard: (x: number, z: number) => number, cell: number): (x: number, z: number) => number | undefined {
  const step_ = 0.2, layers = 14, filled = new Map<string, number>();
  for (const o of objects) {
    o.updateWorldMatrix(true, true);
    const m = o.matrixWorld, p = new THREE.Vector3();
    sweep(o, cell * 0.6, (x, y, z) => {
      p.set(x, y, z).applyMatrix4(m);
      const l = Math.floor((p.y - hard(p.x, p.z)) / step_);
      if (l < 0 || l >= layers) return;
      const key = `${Math.floor(p.x / cell)},${Math.floor(p.z / cell)}`;
      filled.set(key, (filled.get(key) ?? 0) | (1 << l));
    });
  }
  const tops = new Map<string, number>();
  for (const [key, bits] of filled) { let n = 0; while (bits & (1 << n)) n++; if (n > 1) tops.set(key, n * step_); }
  // Sand does not get into what is closed all round.
  if (tops.size) {
    const all = [...tops.keys()].map((k) => k.split(",").map(Number)), x0 = Math.min(...all.map((c) => c[0])) - 1, x1 = Math.max(...all.map((c) => c[0])) + 1, z0 = Math.min(...all.map((c) => c[1])) - 1, z1 = Math.max(...all.map((c) => c[1])) + 1, seen = new Set<string>([`${x0},${z0}`]), todo: [number, number][] = [[x0, z0]];
    for (let c = todo.pop(); c; c = todo.pop()) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const x = c[0] + a, z = c[1] + b, key = `${x},${z}`; if (x < x0 || x > x1 || z < z0 || z > z1 || seen.has(key) || tops.has(key)) continue; seen.add(key); todo.push([x, z]); }
    for (let z = z0; z <= z1; z++) for (let x = x0, last = 0.6; x <= x1; x++) { const key = `${x},${z}`, t = tops.get(key); if (t !== undefined) last = t; else if (!seen.has(key)) tops.set(key, last); }
  }
  return (x, z) => { const t = tops.get(`${Math.floor(x / cell)},${Math.floor(z / cell)}`); return t === undefined ? undefined : hard(x, z) + t; };
}

export function land(style: Style, book: FinishBook | undefined, options: LandOptions): Land {
  const { size, centre = [0, 0], cell = 0.25, wind, time = 1, bed = 0.10, objects = [], tracks = [], dunes = 2.2, reach = 380, seed = 1 } = options, own = options.hard ?? (() => 0), a = wind * Math.PI / 180, wx = Math.cos(a), wz = Math.sin(a), hx = size[0] / 2, hz = size[1] / 2;
  const hard = (x: number, z: number) => own(x, z) + 0.07 * fbm(x * 0.12, z * 0.12, 1, seed, 3);
  // Dunes lie across the wind: a long slope up, a short one down.
  const dune = (x: number, z: number) => {
    const along = x * wx + z * wz, side = -x * wz + z * wx, bend = noise(side * 0.018, along * 0.006, 3, seed) * 16, t = (((along + bend) / 34) % 1 + 1) % 1, crest = t < 0.74 ? 0.5 - 0.5 * Math.cos(t / 0.74 * Math.PI) : 0.5 + 0.5 * Math.cos((t - 0.74) / 0.26 * Math.PI), grow = clamp(0.35 + 0.9 * noise(along * 0.013, side * 0.02, 9, seed));
    return dunes * crest * grow;
  };
  const out = (x: number, z: number) => Math.max(Math.abs(x - centre[0]) - hx, Math.abs(z - centre[1]) - hz), far = (x: number, z: number) => hard(x, z) + bed + dune(x, z) * step(0, 34, out(x, z)) + 5 * step(70, 340, out(x, z)) * Math.max(0, fbm(x * 0.006, z * 0.006, 5, seed, 4) + 0.12) * 2;
  const wall = obstacles(objects, hard, cell), d = drift({ size, centre, cell, ground: hard, wall, bed: (x, z) => bed * clamp(0.55 + 1.6 * fbm(x * 0.16, z * 0.16, 2, seed, 3), 0, 2.2), wind, time, repose: style.grain.repose, rough: (x, z) => noise(x * 0.5, z * 0.5, 4, seed) });
  const worn = (x: number, z: number) => { let w = 0; for (const { line, gauge = 0.78, wide = 0.13 } of tracks) for (let i = 1; i < line.length; i++) { const [ax, az] = line[i - 1], [bx, bz] = line[i], dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz), t = ((x - ax) * dx + (z - az) * dz) / (l * l); if (t < 0 || t > 1) continue; const off = Math.abs(((x - ax) * dz - (z - az) * dx) / l), k = Math.exp(-(((off - gauge) / wide) ** 2)); if (k > w) w = k; } return w; };
  const inner = (x: number, z: number) => clamp(-out(x, z) / 3);
  const depth = (x: number, z: number) => Math.max(0, d.depth(x, z) * inner(x, z) + bed * (1 - inner(x, z)));
  const height = (x: number, z: number) => { const o = out(x, z); if (o >= 0) return far(x, z); const w = worn(x, z); return hard(x, z) + depth(x, z) * (1 - 0.72 * w) - 0.015 * w; };

  const position: number[] = [], loose: number[] = [], index: number[] = [];
  const patch = (nx: number, nz: number, at: (i: number, k: number) => [number, number, number, number], keep = (_i: number, _k: number) => true) => {
    const first = position.length / 3;
    for (let k = 0; k <= nz; k++) for (let i = 0; i <= nx; i++) { const [x, y, z, s] = at(i, k); position.push(x, y, z); loose.push(s, worn(x, z)); }
    for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) if (keep(i, k)) { const c = first + i + k * (nx + 1), e = c + nx + 1; index.push(c, e, c + 1, c + 1, e, e + 1); }
  };
  // Near: the drift itself. Far: rings whose cells grow with distance, with the middle left out.
  const nx = Math.round(size[0] / cell), nz = Math.round(size[1] / cell);
  patch(nx, nz, (i, k) => { const x = centre[0] - hx + size[0] * i / nx, z = centre[1] - hz + size[1] * k / nz; return [x, height(x, z), z, depth(x, z)]; });
  const turns = 220, rings = 72;
  patch(turns, rings, (i, k) => {
    const t = i / turns * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), edge = 1 / Math.max(Math.abs(c) / hx, Math.abs(s) / hz), r = edge * 0.985 + (reach - edge) * (k / rings) ** 2.3, x = centre[0] + c * r, z = centre[1] + s * r;
    return [x, far(x, z) - (k === 0 ? 0.03 : 0), z, bed + dune(x, z) * 0.2 + 0.02];
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute("loose", new THREE.Float32BufferAttribute(loose, 2));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(position.flatMap((v, i) => (i % 3 === 1 ? [] : [v])), 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  // The outer rings run round the other way.
  const mesh = new THREE.Mesh(geometry, soil(style, book, wind)), object = new THREE.Group();
  mesh.name = "land"; mesh.receiveShadow = true; mesh.userData.guide = true; object.name = "land"; object.add(mesh);
  return { object, drift: d, height, hard, depth, far };
}

/** Bare ground and loose grain in one material. The grain shows where it lies deep enough. */
export function soil(style: Style, book: FinishBook | undefined, wind: number): THREE.MeshStandardMaterial {
  const bed = book?.get(style.bed), grain = book?.get(style.grain.finish), ripples = book?.get("ripples") ?? grain, material = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.95, side: THREE.DoubleSide, ...(bed ? {} : { color: "#9a7452" }) });
  material.name = `${style.id} land`;
  if (!bed || !grain || !ripples) return material;
  material.map = bed.map; material.normalMap = bed.normalMap;
  const a = wind * Math.PI / 180, uniforms = { uGrain: { value: grain.map }, uGrainNormal: { value: grain.normalMap }, uRipple: { value: ripples.map }, uRippleNormal: { value: ripples.normalMap }, uTurn: { value: new THREE.Vector2(Math.cos(a), Math.sin(a)) }, uTone: { value: new THREE.Color(style.grain.tone).multiplyScalar(style.grain.bright) }, uSpan: { value: new THREE.Vector3(span.bed, span.ground, style.id === "dustbowl" || style.id === "saltpan" ? 1 : 0) } };
  material.customProgramCacheKey = () => "waste land";
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nattribute vec2 loose; varying vec2 vLoose; varying vec3 vPlace, vUp;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvLoose = loose; vPlace = position; vUp = normal;");
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", /* glsl */ `#include <common>
      uniform sampler2D uGrain, uGrainNormal, uRipple, uRippleNormal; uniform vec2 uTurn; uniform vec3 uSpan, uTone; varying vec2 vLoose; varying vec3 vPlace, vUp;
      vec3 landNormal; float landRough;
      float landHash( vec2 p ) { p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); }
      float landNoise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( landHash( i ), landHash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( landHash( i + vec2( 0.0, 1.0 ) ), landHash( i + 1.0 ), f.x ), f.y ); }
      // Two layings of one photograph, turned and shifted, so that its repeat cannot be seen.
      vec4 landTwice( sampler2D t, vec2 uv, float k ) { return mix( texture2D( t, uv ), texture2D( t, mat2( 0.8, 0.6, -0.6, 0.8 ) * uv * 0.83 + 0.37 ), k ); }
      // Tilt along the ground. Green points up in the photograph, against its second coordinate.
      vec2 landDent( sampler2D t, vec2 uv, float k ) { mat2 turn = mat2( 0.8, 0.6, -0.6, 0.8 ); vec2 a = texture2D( t, uv ).xy * 2.0 - 1.0, b = texture2D( t, turn * uv * 0.83 + 0.37 ).xy * 2.0 - 1.0; a.y = - a.y; b.y = - b.y; return mix( a, b * turn, k ); }`)
      .replace("#include <map_fragment>", /* glsl */ `{
        vec2 p = vPlace.xz, turned = vec2( dot( p, uTurn ), dot( p, vec2( -uTurn.y, uTurn.x ) ) );
        float broad = landNoise( p * 0.09 ) * 0.6 + landNoise( p * 0.31 + 5.0 ) * 0.4, k = smoothstep( 0.35, 0.65, landNoise( p * 0.23 + 9.0 ) ), away = length( vViewPosition );
        vec4 hardTone = landTwice( map, p / uSpan.x, k ), looseTone = landTwice( uGrain, p / uSpan.y, k );
        vec2 hardDent = landDent( normalMap, p / uSpan.x, k ), looseDent = landDent( uGrainNormal, p / uSpan.y, k );
        // Ripples stand across the wind where the grain is deep and lies open.
        float rip = uSpan.z * smoothstep( 0.10, 0.22, vLoose.x ) * smoothstep( 0.35, 0.6, broad ) * smoothstep( 0.75, 0.93, vUp.y ) * ( 1.0 - vLoose.y );
        vec3 ripDent = texture2D( uRippleNormal, turned / 1.9 ).xyz * 2.0 - 1.0;
        looseTone.rgb = mix( looseTone.rgb, looseTone.rgb * ( 0.72 + 0.5 * dot( texture2D( uRipple, turned / 1.9 ).rgb, vec3( 0.6 ) ) ), rip * 0.8 );
        looseDent = mix( looseDent, uTurn * ripDent.x + vec2( uTurn.y, -uTurn.x ) * ripDent.y, rip );
        float rise = dot( hardTone.rgb, vec3( 0.5 ) ), lies = smoothstep( 0.012, 0.075, vLoose.x - 0.045 * rise - 0.03 * ( broad - 0.5 ) );
        looseTone.rgb = mix( vec3( dot( looseTone.rgb, vec3( 0.3, 0.55, 0.15 ) ) ), looseTone.rgb, 0.8 ) * uTone;
        vec3 tone = mix( hardTone.rgb, looseTone.rgb, lies );
        tone *= 0.80 + 0.36 * broad;
        // Wheels press the grain flat and dark.
        tone = mix( tone, tone * 0.70, vLoose.y * 0.75 );
        diffuseColor.rgb *= tone;
        float calmer = 1.0 / ( 1.0 + away * away * 0.0006 );
        landNormal = vec3( mix( hardDent, looseDent * mix( 0.6, 1.25, rip ), lies ) * ( 1.0 - 0.6 * vLoose.y ) * calmer, 0.0 );
        landRough = mix( 0.86, 0.96, lies );
      }`)
      .replace("#include <normal_fragment_maps>", "normal = normalize( normal + ( viewMatrix * vec4( landNormal.x, 0.0, landNormal.y, 0.0 ) ).xyz * faceDirection * 0.9 );")
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = landRough;");
  };
  return material;
}
