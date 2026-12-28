// The page that `bake.ts` opens. It draws the kit's own decay shader into the atlas of a piece: colour, relief, and
// occlusion with roughness and metal. What is seen in the showcase is what ends up in the files.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { type Age, Look } from "../src/decay.ts";
import type { Field } from "../src/field.ts";
import { type FinishBook, readFinishes, type Role, style } from "../src/styles.ts";

type Job = { style: string; finishes: string; age: Partial<Age>; size: number; field: Pick<Field, "cell" | "n"> & { min: number[]; size: number[] }; meshes: { role: Role; count: number }[] };
const renderer = new THREE.WebGLRenderer({ antialias: false }), books = new Map<string, Promise<FinishBook>>(), camera = new THREE.Camera();
const bookOf = (id: string, url: string) => { let b = books.get(id); if (!b) books.set(id, b = new GLTFLoader().loadAsync(url).then(({ scene }) => { const book = readFinishes(scene); for (const m of book.values()) for (const t of [m.map, m.normalMap, m.roughnessMap]) if (t) t.anisotropy = 8; return book; })); return b; };
const front = (text: string) => text.replaceAll("gl_FrontFacing", "true");

/** A pass over the whole picture. */
const sheet = (body: string) => { const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: { from: { value: null } }, depthTest: false, depthWrite: false, blending: THREE.NoBlending, vertexShader: "void main() { gl_Position = vec4( position.xy, 0.0, 1.0 ); }", fragmentShader: `uniform sampler2D from; out vec4 result; void main() { ivec2 at = ivec2( gl_FragCoord.xy ), size = textureSize( from, 0 ); vec4 sum = vec4( 0.0 ); ${body} }` }), mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m), scene = new THREE.Scene(); mesh.frustumCulled = false; scene.add(mesh); return { scene, from: m.uniforms.from }; };
/** Halve a drawing. Points that nothing was drawn on do not count. */
const halve = sheet("for ( int i = 0; i < 4; i ++ ) { vec4 c = texelFetch( from, at * 2 + ivec2( i & 1, i >> 1 ), 0 ); if ( c.a > 0.5 ) sum += vec4( c.rgb, 1.0 ); } result = sum.a > 0.0 ? vec4( sum.rgb / sum.a, 1.0 ) : vec4( 0.0 );");
/** Spread the colour one point over the seams, so that no filter reaches the gaps. */
const spread = sheet("result = texelFetch( from, at, 0 ); if ( result.a < 0.5 ) { for ( int i = 0; i < 4; i ++ ) { ivec2 q = at + ( i < 2 ? ivec2( i * 2 - 1, 0 ) : ivec2( 0, i * 2 - 5 ) ); if ( any( lessThan( q, ivec2( 0 ) ) ) || any( greaterThanEqual( q, size ) ) ) continue; vec4 c = texelFetch( from, q, 0 ); if ( c.a > 0.5 ) sum += vec4( c.rgb, 1.0 ); } if ( sum.a > 0.0 ) result = vec4( sum.rgb / sum.a, 1.0 ); }");

async function bake(key: string) {
  const job = await (await fetch(`/job/${key}.json`)).json() as Job, bytes = await (await fetch(`/job/${key}.bin`)).arrayBuffer(), scene = new THREE.Scene(), pass = { value: 0 }, field: Field = { ...job.field, min: new THREE.Vector3(...job.field.min), size: new THREE.Vector3(...job.field.size), data: new Uint8Array(0), solid: new Uint8Array(1), water: { fell: 0, left: 0, stood: 0 }, read: () => ({ stain: 0, stand: 0, sun: 0, sky: 0 }) };
  const drawn = new Map<Role, THREE.MeshStandardMaterial>();
  let at = 0;
  const cells = job.field.n[0] * job.field.n[1] * job.field.n[2] * 4;
  field.data = new Uint8Array(bytes, at, cells); at += Math.ceil(cells / 4) * 4;
  const look = new Look({ style: style(job.style), book: await bookOf(job.style, job.finishes), field, age: job.age, holes: false });
  for (const { role, count } of job.meshes) {
    const g = new THREE.BufferGeometry();
    for (const [name, size] of [["position", 3], ["normal", 3], ["uv", 2], ["color", 3], ["edge", 3], ["atlas", 2]] as const) { g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(bytes, at, count * size), size)); at += count * size * 4; }
    const known = drawn.get(role), material = known ?? look.finish(role), weathered = material.onBeforeCompile;
    // Parts that move apart share the material of their role. It is changed once.
    drawn.set(role, material);
    material.side = THREE.DoubleSide; material.toneMapped = false; material.fog = false;
    material.customProgramCacheKey = () => "waste atlas";
    if (!known) material.onBeforeCompile = (shader, r) => {
      weathered.call(material, shader, r);
      shader.uniforms.uPass = pass;
      const end = (text: string, more: string) => { const i = text.lastIndexOf("}"); return `${text.slice(0, i)}${more}\n}`; };
      shader.vertexShader = end(shader.vertexShader, "gl_Position = vec4( atlas * 2.0 - 1.0, 0.0, 1.0 );").replace("#include <common>", "attribute vec2 atlas;\n#include <common>");
      shader.fragmentShader = end(front(shader.fragmentShader.replace("#include <normal_fragment_begin>", THREE.ShaderChunk.normal_fragment_begin)), /* glsl */ `
        vec3 N = normalize( vNormal ), alongX = dFdx( - vViewPosition ), alongY = dFdy( - vViewPosition );
        vec3 T = normalize( alongX - N * dot( N, alongX ) ), B = - normalize( alongY - N * dot( N, alongY ) );
        if ( uPass < 0.5 ) gl_FragColor = sRGBTransferOETF( vec4( diffuseColor.rgb, 1.0 ) );
        else if ( uPass < 1.5 ) gl_FragColor = vec4( normalize( vec3( dot( normal, T ), dot( normal, B ), max( 0.15, dot( normal, N ) ) ) ) * 0.5 + 0.5, 1.0 );
        else gl_FragColor = vec4( wasteSky, roughnessFactor, metalnessFactor, 1.0 );`).replace("#include <common>", "uniform float uPass;\n#include <common>");
    };
    const mesh = new THREE.Mesh(g, material); mesh.frustumCulled = false; scene.add(mesh);
  }
  scene.add(new THREE.DirectionalLight());
  const make = (wide: number) => new THREE.WebGLRenderTarget(wide, wide, { depthBuffer: false, generateMipmaps: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), target = make(job.size * 2), pixels = new Uint8Array(job.size ** 2 * 4);
  let near = make(job.size), next = make(job.size), filled = 0;
  renderer.setClearColor(0, 0);
  for (const i of [0, 1, 2]) {
    pass.value = i;
    renderer.setRenderTarget(target); renderer.clear(); renderer.render(scene, camera);
    const run = (what: typeof halve, from: THREE.WebGLRenderTarget, to: THREE.WebGLRenderTarget) => { what.from.value = from.texture; renderer.setRenderTarget(to); renderer.clear(); renderer.render(what.scene, camera); };
    run(halve, target, near);
    if (!i) { renderer.readRenderTargetPixels(near, 0, 0, job.size, job.size, pixels); for (let k = 3; k < pixels.length; k += 4) if (pixels[k]) filled++; }
    for (let ring = 0; ring < 12; ring++) { run(spread, near, next); [near, next] = [next, near]; }
    renderer.readRenderTargetPixels(near, 0, 0, job.size, job.size, pixels);
    const answer = await fetch(`/out/${key}/${i}`, { method: "POST", body: pixels });
    if (!answer.ok) throw new Error(await answer.text());
  }
  target.dispose(); near.dispose(); next.dispose(); look.dispose(); renderer.setRenderTarget(null);
  for (const o of scene.children) (o as THREE.Mesh).geometry?.dispose();
  scene.clear();
  return filled / job.size ** 2;
}
Object.assign(window, { bake, ready: true });
