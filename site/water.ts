// Still water over drowned streets: a mirror with small waves, brown and green below. From steampunk-kit's water.ts (MIT).
import * as THREE from "three";
import { Reflector } from "three/addons/objects/Reflector.js";

const shader = {
  name: "flood",
  uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, time: { value: 0 }, deep: { value: new THREE.Color("#1a221c") }, fog: { value: new THREE.Color("#9fb0ab") }, haze: { value: 0.012 } },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix; varying vec4 mirror; varying vec3 at;
    void main() { mirror = textureMatrix * vec4(position, 1.); at = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
  fragmentShader: /* glsl */ `
    uniform vec3 color, deep, fog; uniform sampler2D tDiffuse; uniform float time, haze; varying vec4 mirror; varying vec3 at;
    float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float cloud(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + 1.), f.x), f.y); }
    vec2 wave(vec2 p, vec2 way, float size, float pace) { float a = dot(p, way) * size + time * pace; return way * cos(a) * size; }
    void main() {
      vec2 p = at.xz; p += .35 * vec2(sin(p.y * .7 + time * .2618), sin(p.x * .5 - time * .2618));
      float far = length(cameraPosition - at), fine = 1. / (1. + far * far * .012), finer = 1. / (1. + far * far * .05);
      vec2 slope = .0075 * wave(p, vec2(.8, .6), 1.3, .785) + .005 * wave(p, vec2(-.5, .87), 2.3, 1.047) + .003 * fine * wave(p + .2 * sin(p.yx * 1.3), vec2(.97, -.24), 5.1, 1.833) + .0018 * fine * wave(p + .16 * sin(p.yx * 2.1), vec2(-.35, -.94), 9.3, 2.618) + .0007 * finer * wave(p + .1 * sin(p.yx * 3.7), vec2(.6, -.8), 21., 4.189);
      vec3 normal = normalize(vec3(-slope.x, 1., -slope.y)), eye = normalize(cameraPosition - at);
      vec2 uv = mirror.xy / mirror.w + slope * vec2(.6, 1.5);
      vec3 seen = texture2D(tDiffuse, uv).rgb * .5 + .25 * texture2D(tDiffuse, uv + slope * 1.6 + .0015).rgb + .25 * texture2D(tDiffuse, uv - slope * 1.6 - .0015).rgb;
      float edge = pow(1. - max(dot(normal, eye), 0.), 3.);
      vec3 water = mix(deep, seen * color, clamp(.18 + .8 * edge, 0., 1.));
      // Duckweed and a skin of oil in quiet corners.
      vec2 q = at.xz + .35 * vec2(cloud(at.xz * 2.1), cloud(at.xz * 2.1 + 7.)), speck = at.xz * 38.;
      float weed = smoothstep(.60, .70, cloud(q * .33 + 3.) * .55 + cloud(q * 1.4) * .25 + cloud(q * 5.7) * .2), leaf = cloud(speck) * .6 + cloud(speck * 2.3 + 4.) * .4;
      weed *= mix(smoothstep(.30, .5, leaf + weed * .35), .8, clamp(far * .06, 0., 1.));
      water = mix(water, vec3(.060, .072, .026) * (.55 + .9 * leaf), weed * .9);
      gl_FragColor = vec4(mix(water, fog, 1. - exp(-haze * haze * far * far)), 1.);
    }`,
};
export function flood(size: number, level: number, fog: string, haze: number) {
  const water = new Reflector(new THREE.PlaneGeometry(size, size), { textureWidth: 1024, textureHeight: 1024, clipBias: 0.002, shader, color: 0xc2c6bf });
  water.rotation.x = -Math.PI / 2; water.position.y = level; water.name = "water"; water.userData.guide = true;
  const { uniforms } = water.material as THREE.ShaderMaterial; uniforms.fog.value = new THREE.Color(fog); uniforms.haze.value = haze;
  return { object: water, sample(time: number) { uniforms.time.value = time; } };
}
