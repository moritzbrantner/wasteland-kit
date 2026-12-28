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
  const wide = job.size * 2, target = new THREE.WebGLRenderTarget(wide, wide, { depthBuffer: false, generateMipmaps: false }), pixels = new Uint8Array(wide * wide * 4);
  renderer.setClearColor(0, 0);
  for (const i of [0, 1, 2]) {
    pass.value = i;
    renderer.setRenderTarget(target); renderer.clear(); renderer.render(scene, camera);
    renderer.readRenderTargetPixels(target, 0, 0, wide, wide, pixels);
    const answer = await fetch(`/out/${key}/${i}`, { method: "POST", body: pixels });
    if (!answer.ok) throw new Error(await answer.text());
  }
  target.dispose(); look.dispose();
  for (const o of scene.children) (o as THREE.Mesh).geometry?.dispose();
}
Object.assign(window, { bake, ready: true });
