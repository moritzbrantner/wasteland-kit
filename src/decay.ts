// What age looks like. One set of sums gives rust, stains, faded paint, scoured metal, soot, and what the wind or the
// water has laid down, for any material and any mesh. The causes come from `field.ts`, `edges.ts` and the surface's own
// slope. `scripts/bake.ts` draws the same shader into the pictures of the published files.
import * as THREE from "three";
import { type Field, fieldTexture } from "./field.ts";
import { type Bare, bare, type FinishBook, type Response, type Role, responses, roles, span, type Style } from "./styles.ts";

export type Age = {
  /** 0 is new, 1 has stood there for a lifetime. */
  age: number;
  /** How much the wind or the water has laid on it, 0..1. */
  grain: number;
  /** How far it burnt, 0..1. */
  burnt: number;
  /** Direction the wind blows towards in degrees, in the object's own frame. */
  wind: number;
  /** Height of the ground or water line in the object's own frame. */
  ground: number;
  /** Paint the causes instead of the effect: 1 iron in the water, 2 standing water, 3 sun, 4 open sky, 5 bare edges. */
  show: number;
};
export const usual: Age = { age: 0.6, grain: 0.5, burnt: 0, wind: 20, ground: 0, show: 0 };

const vertexHead = /* glsl */ `
  attribute vec3 edge;
  uniform mat4 uRest;
  varying vec3 vRest, vRestNormal, vEdge;
  varying mat3 vToView;`;
const vertexBody = /* glsl */ `
  {
    vec4 wasteAt = vec4( transformed, 1.0 );
    mat3 wasteTurn = mat3( 1.0 );
    #ifdef USE_INSTANCING
      wasteAt = instanceMatrix * wasteAt;
      wasteTurn = mat3( instanceMatrix ) / length( instanceMatrix[ 0 ].xyz );
    #endif
    vRest = ( uRest * wasteAt ).xyz;
    vRestNormal = mat3( uRest ) * wasteTurn * normal;
    vToView = normalMatrix * transpose( mat3( uRest ) );
    vEdge = edge;
  }`;
/** The finish the wind brings, the rust, and the numbers behind them. */
const fragmentHead = /* glsl */ `
  uniform sampler3D uField;
  uniform vec3 uFieldMin, uFieldSize, uStainTone, uGrainTone;
  uniform float uCell;
  uniform sampler2D uRust, uRustNormal, uGrain, uGrainNormal;
  uniform vec4 uAge;        // age, grain, burnt, ground
  uniform vec4 uAnswer;     // rusts, bleaches, stains, thin
  uniform vec4 uBring;      // lies, grows, low, blast
  uniform vec4 uClimate;    // rust, bleach, young, frost
  uniform vec4 uWind;       // direction in plan, water depth, repose as cosine
  uniform vec2 uSpans;      // rust, grain
  uniform float uShow;
  varying vec3 vRest, vRestNormal, vEdge;
  varying mat3 vToView;
  vec3 wasteNormal = vec3( 0.0 );
  float wasteRough = 0.0, wasteMetal = 0.0, wasteSky = 1.0, wasteCover = 0.0, wasteFlat = 0.0;

  float wasteHash( vec2 p ) { p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); }
  float wasteNoise( vec2 p ) {
    vec2 i = floor( p ), f = fract( p );
    f = f * f * ( 3.0 - 2.0 * f );
    return mix( mix( wasteHash( i ), wasteHash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( wasteHash( i + vec2( 0.0, 1.0 ) ), wasteHash( i + 1.0 ), f.x ), f.y );
  }
  float wasteCloud( vec2 p ) { return wasteNoise( p ) * 0.5 + wasteNoise( p * 2.17 + 3.1 ) * 0.27 + wasteNoise( p * 4.7 + 7.7 ) * 0.15 + wasteNoise( p * 10.3 + 1.7 ) * 0.08; }
  float wasteGrey( vec3 c ) { return dot( c, vec3( 0.3, 0.55, 0.15 ) ); }`;

const fragmentColor = /* glsl */ `
  {
    float age = uAge.x, burnt = uAge.z, height = vRest.y - uAge.w;
    vec3 N = normalize( vRestNormal );
    #ifdef DOUBLE_SIDED
      if ( ! gl_FrontFacing ) N = - N;
    #endif
    vec3 aw = abs( N );
    vec4 field = texture( uField, ( vRest + N * uCell * 1.1 - uFieldMin ) / uFieldSize );
    float stain = field.r, stand = field.g, sun = field.b, sky = field.a;
    // The plane of the photographs: the one that the surface faces most.
    vec2 lay; vec3 U, V;
    if ( aw.y > max( aw.x, aw.z ) ) { lay = vRest.xz; U = vec3( 1.0, 0.0, 0.0 ); V = vec3( 0.0, 0.0, 1.0 ); }
    else if ( aw.x > aw.z ) { lay = vRest.zy; U = vec3( 0.0, 0.0, 1.0 ); V = vec3( 0.0, 1.0, 0.0 ); }
    else { lay = vRest.xy; U = vec3( 1.0, 0.0, 0.0 ); V = vec3( 0.0, 1.0, 0.0 ); }
    float across = aw.x > aw.z ? vRest.z : vRest.x, wall = 1.0 - smoothstep( 0.45, 0.8, aw.y );
    float rim = min( vEdge.x, min( vEdge.y, vEdge.z ) );
    float blot = wasteCloud( lay * 5.3 ), fine = wasteCloud( lay * 31.0 + 9.0 ), broad = wasteCloud( lay * 0.9 + 4.0 );
    float crumbs = blot * 0.6 + fine * 0.4;
    // Water falls in threads, narrow across and long down.
    float thread = wasteNoise( vec2( across * 34.0, vRest.y * 0.7 ) ) * 0.55 + wasteNoise( vec2( across * 95.0, vRest.y * 1.6 + 5.0 ) ) * 0.45;
    float runs = mix( stain, stain * smoothstep( 0.18, 0.72, thread + stain * 0.35 ), wall );

    vec3 color = diffuseColor.rgb, n = vec3( 0.0 );
    float base = wasteGrey( color );
    vec3 rustPhoto = texture2D( uRust, lay / uSpans.x ).rgb, rustDent = texture2D( uRustNormal, lay / uSpans.x ).xyz * 2.0 - 1.0;
    float metal = metalnessFactor, rough = roughnessFactor;

    // Sun: pigment goes first where the day is longest.
    float fade = clamp( sun * age * uClimate.y * uAnswer.y * ( 0.75 + 0.5 * broad ), 0.0, 1.0 );
    float chalk = wasteGrey( color );
    color = mix( color, mix( vec3( chalk ), color, 0.55 ) * 0.78 + 0.13 * vec3( 1.0, 0.96, 0.9 ), fade * 0.85 );
    rough = mix( rough, 0.92, fade * 0.7 );

    // Flying grain scours what faces the wind, most within a metre of the ground.
    float windward = clamp( dot( N.xz, - uWind.xy ), 0.0, 1.0 ) * sky;
    float scour = uBring.w * age * uAnswer.x * windward * exp( - max( height, 0.0 ) / 0.8 ) * 1.35;
    float bare = smoothstep( 0.0, 0.10, scour - crumbs * 0.9 );
    color = mix( color, vec3( 0.33, 0.31, 0.29 ) * ( 0.7 + 0.6 * fine ), bare );
    metal = mix( metal, 0.85, bare );
    rough = mix( rough, 0.46, bare );

    // Rust starts at edges and wherever water stays or brings iron.
    float edgeNear = exp( - rim / ( 0.003 + 0.028 * age ) );
    float attack = 0.52 * edgeNear + 0.62 * stain + 0.6 * stand + 0.16 * ( 1.0 - sun ) * sky + 0.22 * smoothstep( 0.5, 0.0, height );
    float cover = age * uClimate.x * uAnswer.x * ( 0.44 + 1.25 * attack ) * ( 1.0 - 0.75 * bare );
    float meets = 0.22 + 0.72 * ( crumbs * 0.62 + broad * 0.38 );
    float rust = smoothstep( meets - 0.035, meets + 0.045, cover );
    // Paint lifts in a pale rim before it goes.
    float lift = smoothstep( meets - 0.10, meets - 0.035, cover ) * ( 1.0 - rust );
    color = mix( color, color * 0.55 + vec3( 0.10, 0.06, 0.04 ), lift * 0.75 );
    // What the water leaves on the paint below.
    float wash = clamp( runs * age * uAnswer.z * uClimate.x * 1.55, 0.0, 1.0 );
    color = mix( color, color * uStainTone * 1.7 + uStainTone * 0.045, wash * 0.9 );
    float dirt = clamp( ( 1.0 - sky ) * 0.75 + stand * 0.5 + ( 1.0 - smoothstep( 0.2, 0.75, thread ) ) * wall * 0.35, 0.0, 1.0 ) * age * 0.55;
    color *= mix( vec3( 1.0 ), vec3( 0.52, 0.47, 0.41 ), dirt );

    float young = clamp( uClimate.z + ( blot - 0.5 ) * 1.1 + ( cover - meets ) * -0.5, 0.0, 1.0 );
    vec3 rusty = rustPhoto * mix( vec3( 0.52, 0.46, 0.50 ), vec3( 1.75, 1.35, 1.05 ), young );
    color = mix( color, rusty, rust );
    metal = mix( metal, 0.0, max( rust, max( lift, wash * 0.5 ) ) );
    rough = mix( rough, 0.90, max( rust, wash * 0.6 ) );
    n += ( rustDent.x * U - rustDent.y * V ) * rust * 0.9;
    // The step from paint down to rust.
    float stepX = dFdx( rust ), stepY = dFdy( rust );

    // Fire: paint turns to ash and scale, soot stays where the draught was poor.
    if ( burnt > 0.0 ) {
      float scale_ = smoothstep( 0.30, 0.62, blot * 0.55 + broad * 0.45 + ( sky - 0.5 ) * 0.2 );
      vec3 ash = mix( vec3( 0.30, 0.27, 0.25 ) * ( 0.7 + 0.6 * fine ), rustPhoto * vec3( 1.55, 1.05, 0.8 ), scale_ );
      float soot = clamp( 1.15 - sky * 1.05 + ( broad - 0.5 ) * 0.9, 0.0, 1.0 );
      ash = mix( ash, vec3( 0.018, 0.017, 0.016 ), soot * 0.85 );
      float took = smoothstep( 0.0, 0.25, burnt * 1.3 - broad * 0.45 - fine * 0.15 );
      color = mix( color, ash, took );
      metal = mix( metal, 0.0, took );
      rough = mix( rough, 0.95, took );
      n += ( rustDent.x * U - rustDent.y * V ) * took * 0.7;
    }

    // Holes, where thin sheet has rusted from both sides.
    #ifdef WASTE_HOLES
      float gone = ( cover - meets ) * uAnswer.w - 0.30 - 0.5 * ( 1.0 - fine );
      if ( gone > 0.0 ) discard;
    #endif

    // Sand, snow, salt or moss. It lies on what is level, clings low down, and grows where it is wet.
    vec3 grain = texture2D( uGrain, lay / uSpans.y ).rgb; grain = mix( vec3( wasteGrey( grain ) ), grain, 0.8 ) * uGrainTone;
    vec3 grainDent = texture2D( uGrainNormal, lay / uSpans.y ).xyz * 2.0 - 1.0;
    float level = smoothstep( uWind.w - 0.16, uWind.w + 0.14, N.y );
    float shelter = 1.0 - 0.45 * windward;
    float lies = uBring.x * level * smoothstep( 0.05, 0.6, sky ) * ( 0.65 + 0.5 * stand ) * shelter;
    float low = uBring.z * exp( - max( height, 0.0 ) / ( uWind.z > 0.0 ? 0.55 : 0.32 ) ) * ( 0.55 + 0.45 * windward );
    float grows = uBring.y * clamp( stain * 0.45 + stand * 0.6 + ( 1.0 - sun ) * 0.32 - 0.12 + 0.25 * smoothstep( 0.2, 0.9, N.y ), 0.0, 1.0 ) * smoothstep( 0.0, 0.25, sky );
    float laid = uAge.y * max( lies * 1.25, max( low, grows ) );
    float heap = smoothstep( 0.0, 0.28, laid - 0.62 * ( crumbs * 0.55 + broad * 0.45 ) );
    float film = clamp( laid * 0.55, 0.0, 0.5 ) * ( 0.5 + 0.5 * crumbs );
    float over = max( heap, film );
    vec3 grainColor = grain;
    // Drowned things are dark and slimy up to the line, with a pale scum at its top.
    if ( uWind.z > 0.0 ) {
      float line = height + ( wasteNoise( vec2( across * 1.7, 2.0 ) ) - 0.5 ) * 0.12;
      float slime = smoothstep( 0.42, 0.05, line );
      color *= mix( 1.0, 0.45, slime );
      over = max( over, slime * smoothstep( 0.25, 0.6, crumbs ) * uAge.y * 1.4 );
      rough = mix( rough, 0.35, slime );
      float scum = smoothstep( 0.05, 0.0, abs( line - 0.44 ) ) * wall * 0.4 * uAge.y;
      color = mix( color, vec3( 0.42, 0.40, 0.32 ), scum );
    }
    over = clamp( over, 0.0, 1.0 );
    color = mix( color, grainColor, over );
    metal = mix( metal, 0.0, over );
    rough = mix( rough, 0.94, over );
    n = mix( n, ( grainDent.x * U - grainDent.y * V ) * 0.7, over );
    // Rime: every edge grows a white fur, more on the windward side.
    float rime = uClimate.w * uAge.y * smoothstep( 0.35, 0.8, edgeNear * 0.55 + windward * 0.45 + fine * 0.45 - 0.1 );
    color = mix( color, vec3( 0.78, 0.84, 0.90 ), rime * 0.75 );
    metal = mix( metal, 0.0, rime );
    rough = mix( rough, 0.8, rime );

    if ( uShow > 0.5 ) {
      float cause = uShow < 1.5 ? stain : uShow < 2.5 ? stand : uShow < 3.5 ? sun : uShow < 4.5 ? sky : exp( - rim / 0.02 );
      vec3 warm = uShow < 1.5 ? vec3( 0.85, 0.22, 0.04 ) : uShow < 2.5 ? vec3( 0.05, 0.35, 0.8 ) : uShow < 3.5 ? vec3( 1.0, 0.72, 0.2 ) : uShow < 4.5 ? vec3( 0.55, 0.75, 0.95 ) : vec3( 0.9, 0.2, 0.35 );
      color = mix( vec3( 0.16, 0.155, 0.15 ), warm, clamp( cause, 0.0, 1.0 ) ); metal = 0.0; rough = 0.9; heap = 0.0; n = vec3( 0.0 );
    }
    diffuseColor.rgb = max( color, vec3( 0.004 ) );
    wasteNormal = vToView * n;
    wasteCover = heap * 0.85;
    wasteRough = clamp( rough, 0.06, 1.0 );
    wasteMetal = metal;
    wasteSky = mix( 0.32, 1.0, sky );
  }`;

export type LookOptions = { style: Style; book?: FinishBook; field?: Field; age?: Partial<Age>; /** Rust eats holes through thin sheet. */ holes?: boolean };
type Skin = { material: THREE.MeshStandardMaterial; uniforms: Record<string, THREE.IUniform>; role?: Role };

/** All materials of one object that weathers as a whole. */
export class Look {
  readonly style: Style;
  readonly state: Age;
  private readonly skins = new Map<string, Skin>();
  private readonly shared: Record<string, THREE.IUniform>;
  private readonly book?: FinishBook;
  private readonly holes: boolean;
  private field?: THREE.Data3DTexture;

  constructor(options: LookOptions) {
    const { style, book } = options, blank = pixel();
    this.style = style;
    this.book = book;
    this.holes = options.holes ?? true;
    this.state = { ...usual, ...options.age };
    const rust = book?.get("rust"), grain = book?.get(style.grain.finish), { weather: w, grain: g } = style;
    this.shared = {
      uField: { value: null }, uFieldMin: { value: new THREE.Vector3() }, uFieldSize: { value: new THREE.Vector3(1, 1, 1) }, uCell: { value: 0.05 },
      uRust: { value: rust?.map ?? blank }, uRustNormal: { value: rust?.normalMap ?? blank }, uGrain: { value: grain?.map ?? blank }, uGrainNormal: { value: grain?.normalMap ?? blank },
      uAge: { value: new THREE.Vector4() }, uWind: { value: new THREE.Vector4() }, uStainTone: { value: new THREE.Vector3(...w.stain) },
      uBring: { value: new THREE.Vector4(g.lies, g.grows, g.low, w.blast) }, uClimate: { value: new THREE.Vector4(w.rust, w.bleach, w.young, w.frost) }, uSpans: { value: new THREE.Vector2(span.rust, span.grain) }, uShow: { value: 0 }, uGrainTone: { value: new THREE.Color(g.tone).multiplyScalar(g.bright) },
    };
    this.weather(options.field ?? calm());
    this.set({});
  }
  set(change: Partial<Age>) {
    Object.assign(this.state, change);
    const { age, grain, burnt, wind, ground, show } = this.state, a = wind * Math.PI / 180;
    this.shared.uShow.value = show;
    this.shared.uAge.value.set(age, grain, burnt, ground);
    this.shared.uWind.value.set(Math.cos(a), Math.sin(a), this.style.weather.water, Math.cos(this.style.grain.repose * Math.PI / 180));
  }
  /** Take what the weather did to the object. */
  weather(field: Field) {
    this.field?.dispose();
    this.shared.uField.value = this.field = fieldTexture(field);
    this.shared.uFieldMin.value.copy(field.min);
    this.shared.uFieldSize.value.copy(field.size);
    this.shared.uCell.value = field.cell;
  }
  /** The material for a role. `rest` is where the part's own frame lies in the object while nothing moves. */
  finish(role: Role, rest?: THREE.Matrix4): THREE.MeshStandardMaterial {
    const key = `${role}/${rest ? rest.elements.map((v) => v.toFixed(4)).join() : ""}`, known = this.skins.get(key);
    if (known) return known.material;
    const plain = () => new THREE.MeshStandardMaterial({ color: roles[role], roughness: 0.7, metalness: role === "zinc" || role === "steel" || role === "iron" || role === "chrome" ? 0.7 : 0 });
    let base: THREE.MeshStandardMaterial;
    if (role === "glass") base = new THREE.MeshPhysicalMaterial({ color: "#1d2b2c", roughness: 0.12, metalness: 0, transparent: true, opacity: 0.55, side: THREE.DoubleSide });
    else if (role === "ice") base = new THREE.MeshPhysicalMaterial({ color: "#cfe4ee", roughness: 0.12, metalness: 0, transparent: true, opacity: 0.72 });
    else if (role === "lamp") base = new THREE.MeshStandardMaterial({ color: "#fff3df", roughness: 0.3, emissive: this.style.lamp, emissiveIntensity: 5 });
    else if (role === "ember") base = new THREE.MeshStandardMaterial({ color: "#1c0d08", roughness: 0.95, emissive: "#ff5210", emissiveIntensity: 1.5 });
    else base = (this.book?.get(this.style.use[role as Exclude<Role, Bare>]) ?? plain()).clone();
    base.name = `${this.style.id} ${role}`;
    base.vertexColors = true;
    if (bare.has(role)) { this.skins.set(key, { material: base, uniforms: {}, role }); return base; }
    if (role === "cloth") base.side = THREE.DoubleSide;
    // The photographs show old hand-painted plate. On pressed sheet that much relief looks like leather.
    if (role === "paint") base.normalScale.multiplyScalar(0.3);
    if (role === "concrete") base.normalScale.multiplyScalar(0.45);
    return this.wear(base, responses[role], key, rest, role);
  }
  /** Weather a material from anywhere else. It keeps its own pictures. */
  skin(material: THREE.MeshStandardMaterial, answer: Response = responses.paint, rest?: THREE.Matrix4): THREE.MeshStandardMaterial {
    const key = `${material.uuid}/${rest ? rest.elements.map((v) => v.toFixed(4)).join() : ""}`, known = this.skins.get(key);
    if (known) return known.material;
    const copy = material.clone();
    return this.wear(copy, answer, key, rest);
  }
  private wear(material: THREE.MeshStandardMaterial, answer: Response, key: string, rest?: THREE.Matrix4, role?: Role) {
    const uniforms = { ...this.shared, uAnswer: { value: new THREE.Vector4(answer.rusts, answer.bleaches, answer.stains, answer.thin) }, uRest: { value: rest?.clone() ?? new THREE.Matrix4() } };
    material.userData.rusts = answer.rusts;
    const holes = this.holes && answer.thin > 0;
    if (holes) material.defines = { ...material.defines, WASTE_HOLES: "" };
    material.customProgramCacheKey = () => `waste ${holes}`;
    material.onBeforeCompile = (shader) => weathered(shader, uniforms);
    this.skins.set(key, { material, uniforms, role });
    return material;
  }
  dispose() {
    this.field?.dispose();
    for (const { material } of this.skins.values()) material.dispose();
    this.skins.clear();
  }
}

/** Put the sums into three's own shader. */
export function weathered(shader: THREE.WebGLProgramParametersWithUniforms, uniforms: Record<string, THREE.IUniform>) {
  Object.assign(shader.uniforms, uniforms);
  shader.vertexShader = shader.vertexShader.replace("#include <common>", `#include <common>\n${vertexHead}`).replace("#include <worldpos_vertex>", `#include <worldpos_vertex>\n${vertexBody}`);
  // Colour depends on roughness and metal and changes both, so it comes after them.
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", `precision highp sampler3D;\n#include <common>\n${fragmentHead}`)
    .replace("#include <metalnessmap_fragment>", `#include <metalnessmap_fragment>\n${fragmentColor}\nroughnessFactor = wasteRough; metalnessFactor = wasteMetal;`)
    .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>\nnormal = normalize( mix( normal, nonPerturbedNormal, wasteCover ) + wasteNormal * faceDirection );`)
    .replace("#include <aomap_fragment>", `#include <aomap_fragment>
      reflectedLight.indirectDiffuse *= wasteSky;
      reflectedLight.indirectSpecular *= wasteSky * wasteSky;`);
}

function pixel() {
  const t = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1);
  t.needsUpdate = true;
  return t;
}
/** Open air on all sides and no water: what a part has before it was weathered. */
export function calm(): Field {
  const data = new Uint8Array(4 * 8);
  for (let i = 0; i < 8; i++) data.set([0, 0, 150, 220], i * 4);
  return { cell: 0.05, n: [2, 2, 2], min: new THREE.Vector3(-500, -500, -500), size: new THREE.Vector3(1000, 1000, 1000), data, solid: new Uint8Array(8), water: { fell: 0, left: 0, stood: 0 }, read: () => ({ stain: 0, stand: 0, sun: 0.6, sky: 0.86 }) };
}
