// What holds what. A structure is a set of stiff parts and the places where they touch: a post in the ground, a beam that
// rests on it, a lashing, a weld, a hinge. From these alone the forces follow. A part that nothing holds falls, and a
// joint that is asked for more than it can bear lets go. The same solver answers both questions: "does it stand?" and
// "how does it come down?".
import * as THREE from "three";

export type Part = {
  /** Kilograms. */
  mass: number;
  /** Half the size of its box, in its own frame. */
  half: [number, number, number];
  /** Middle of the box and how it is turned. */
  at: THREE.Vector3;
  turn: THREE.Quaternion;
};
/** `rest` only pushes, with friction. The others hold in every direction up to their strength. */
export type JointKind = "ground" | "rest" | "tie" | "weld" | "bolt" | "hinge";
export type Joint = {
  a: number;
  /** The part below or beside, or -1 for the ground. */
  b: number;
  kind: JointKind;
  at: THREE.Vector3;
  /** For `rest`: the way that `a` is pushed. */
  up?: THREE.Vector3;
};
/** Newtons that a joint bears before it lets go. */
export const strength: Record<JointKind, number> = { ground: Infinity, rest: Infinity, tie: 5200, weld: 16000, bolt: 6500, hinge: 9000 };
const FRICTION = 0.62, G = 9.81;

type Body = { m: number; i: [number, number, number]; x: THREE.Vector3; q: THREE.Quaternion; v: THREE.Vector3; w: THREE.Vector3; inv: THREE.Matrix3 };
type Link = Joint & { ra: THREE.Vector3; rb: THREE.Vector3; world: THREE.Vector3; p: THREE.Vector3; mass: THREE.Matrix3; broken: boolean };

const body = (p: Part): Body => {
  const [x, y, z] = p.half.map((h) => Math.max(h, 0.02)), k = p.mass / 3;
  return { m: 1 / p.mass, i: [1 / (k * (y * y + z * z)), 1 / (k * (x * x + z * z)), 1 / (k * (x * x + y * y))], x: p.at.clone(), q: p.turn.clone(), v: new THREE.Vector3(), w: new THREE.Vector3(), inv: new THREE.Matrix3() };
};
const R = new THREE.Matrix3(), M4 = new THREE.Matrix4();
function inertia(b: Body) {
  R.setFromMatrix4(M4.makeRotationFromQuaternion(b.q));
  const r = R.elements, out = b.inv.elements;
  for (let a = 0; a < 3; a++) for (let c = 0; c < 3; c++) out[a + 3 * c] = r[a] * r[c] * b.i[0] + r[a + 3] * r[c + 3] * b.i[1] + r[a + 6] * r[c + 6] * b.i[2];
}
/** How a push at one point moves that point, for one body. Added to `k`. */
function yieldAt(k: number[], b: Body, r: THREE.Vector3) {
  const e = b.inv.elements, x = [0, -r.z, r.y, r.z, 0, -r.x, -r.y, r.x, 0];
  const ix: number[] = [];
  for (let c = 0; c < 3; c++) for (let a = 0; a < 3; a++) ix[a + 3 * c] = -(e[a] * x[3 * c] + e[a + 3] * x[1 + 3 * c] + e[a + 6] * x[2 + 3 * c]);
  for (let c = 0; c < 3; c++) for (let a = 0; a < 3; a++) k[a + 3 * c] += (a === c ? b.m : 0) + x[a] * ix[3 * c] + x[a + 3] * ix[1 + 3 * c] + x[a + 6] * ix[2 + 3 * c];
}
const speed = (b: Body, r: THREE.Vector3, out: THREE.Vector3) => out.crossVectors(b.w, r).add(b.v);
function push(b: Body, r: THREE.Vector3, p: THREE.Vector3, sign: number) {
  b.v.addScaledVector(p, sign * b.m);
  b.w.addScaledVector(T.crossVectors(r, p).applyMatrix3(b.inv), sign);
}
const T = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3(), D = new THREE.Vector3(), N = new THREE.Vector3();

function links(parts: Part[], joints: Joint[]): Link[] {
  return joints.map((j) => ({ ...j, world: j.at.clone(), ra: j.at.clone().sub(parts[j.a].at).applyQuaternion(parts[j.a].turn.clone().invert()), rb: j.b < 0 ? j.at.clone() : j.at.clone().sub(parts[j.b].at).applyQuaternion(parts[j.b].turn.clone().invert()), p: new THREE.Vector3(), mass: new THREE.Matrix3(), broken: false }));
}
type Arm = { a: THREE.Vector3; b: THREE.Vector3; gap: THREE.Vector3; up?: THREE.Vector3 };
function arms(list: Link[], bodies: Body[]): Arm[] {
  return list.map((l) => {
    const a = l.ra.clone().applyQuaternion(bodies[l.a].q), b = l.b < 0 ? new THREE.Vector3() : l.rb.clone().applyQuaternion(bodies[l.b].q), gap = a.clone().add(bodies[l.a].x).sub(l.b < 0 ? l.rb : b.clone().add(bodies[l.b].x)), k = Array(9).fill(0) as number[];
    yieldAt(k, bodies[l.a], a);
    if (l.b >= 0) yieldAt(k, bodies[l.b], b);
    for (const i of [0, 4, 8]) k[i] += 1e-7;
    l.mass.fromArray(k).invert();
    return { a, b, gap, up: l.up };
  });
}
/** One round over all joints. `pull` closes gaps that have opened. */
function round(list: Link[], arm: Arm[], bodies: Body[], pull: number) {
  for (let i = 0; i < list.length; i++) {
    const l = list[i];
    if (l.broken) continue;
    const { a, b, gap, up } = arm[i], one = bodies[l.a], two = l.b < 0 ? undefined : bodies[l.b];
    speed(one, a, A);
    if (two) A.sub(speed(two, b, B));
    A.addScaledVector(gap, pull);
    D.copy(A).negate().applyMatrix3(l.mass);
    if (l.kind === "rest") {
      N.copy(l.p).add(D);
      const n = Math.max(0, N.dot(up!)), side = B.copy(N).addScaledVector(up!, -N.dot(up!)), most = FRICTION * n, s = side.length();
      if (s > most) side.multiplyScalar(most / (s || 1));
      N.copy(up!).multiplyScalar(n).add(side);
      D.copy(N).sub(l.p);
    }
    l.p.add(D);
    push(one, a, D, 1);
    if (two) push(two, b, D, -1);
  }
}

export type Hold = {
  /** Parts that nothing holds. */
  falls: number[];
  /** Newtons in each joint, in the order given. */
  load: number[];
  /** Joints that are asked for more than they bear. */
  overloaded: number[];
  stands: boolean;
  /** Newtons that reach the ground. */
  ground: number;
};
/** Find the forces that keep every part where it is, if there are any. */
export function hold(parts: Part[], joints: Joint[], options: { rounds?: number; step?: number } = {}): Hold {
  const { rounds = 4000, step: dt = 1 / 60 } = options, bodies = parts.map(body), list = links(parts, joints);
  for (const b of bodies) { inertia(b); b.v.y = -G * dt; }
  const arm = arms(list, bodies);
  for (const x of arm) x.gap.set(0, 0, 0);
  // Go round until the forces stop changing.
  let last = Infinity;
  for (let r = 0; r < rounds; r++) {
    round(list, arm, bodies, 0);
    if (r % 100 !== 99) continue;
    const left = bodies.reduce((m, b) => m + b.v.length() + b.w.length(), 0);
    if (Math.abs(last - left) < 1e-6 * bodies.length * G * dt) break;
    last = left;
  }
  // Held parts have no speed left. A falling one has a good share of what gravity gave it.
  const falls = bodies.flatMap((b, i) => b.v.length() + b.w.length() * Math.max(...parts[i].half) > 0.12 * G * dt ? [i] : []), load = list.map((l) => l.p.length() / dt);
  return { falls, load, overloaded: load.flatMap((f, i) => f > strength[joints[i].kind] ? [i] : []), stands: falls.length === 0, ground: list.reduce((s, l) => s + (l.b < 0 ? l.p.y / dt : 0), 0) };
}

export type Fall = {
  /** Frames a second. */
  rate: number;
  seconds: number;
  /** Place and turn of every part, seven numbers each, frame after frame. */
  frames: Float32Array;
  /** When each joint let go, or Infinity. */
  broke: number[];
  pose(part: number, time: number, at: THREE.Vector3, turn: THREE.Quaternion): void;
};
/** Let time run. `without` are parts that have been taken away. Parts meet the ground and lie down on it. */
export function fall(parts: Part[], joints: Joint[], options: { without?: number[]; seconds?: number; ground?: (x: number, z: number) => number; rate?: number } = {}): Fall {
  const { without = [], seconds = 4, ground = () => 0, rate = 30 } = options, steps = 4, dt = 1 / (rate * steps), gone = new Set(without), bodies = parts.map(body), list = links(parts, joints), broke = joints.map(() => Infinity);
  list.forEach((l, i) => { if (gone.has(l.a) || gone.has(l.b)) { l.broken = true; broke[i] = 0; } });
  const count = Math.round(seconds * rate) + 1, frames = new Float32Array(count * parts.length * 7);
  const save = (f: number) => bodies.forEach((b, i) => { frames.set([b.x.x, b.x.y, b.x.z, b.q.x, b.q.y, b.q.z, b.q.w], (f * parts.length + i) * 7); });
  save(0);
  const corner = new THREE.Vector3(), spin = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  type Touch = { i: number; r: THREE.Vector3; deep: number; n: number; m: number; f: THREE.Vector3 };
  for (let f = 1; f < count; f++) {
    for (let s = 0; s < steps; s++) {
      const touches: Touch[] = [];
      bodies.forEach((b, i) => {
        if (gone.has(i)) return;
        inertia(b);
        b.v.y -= G * dt;
        const { half } = parts[i];
        if (b.x.y - Math.hypot(...half) > ground(b.x.x, b.x.z) + 0.3) return;
        for (let c = 0; c < 8; c++) {
          corner.set(c & 1 ? half[0] : -half[0], c & 2 ? half[1] : -half[1], c & 4 ? half[2] : -half[2]).applyQuaternion(b.q);
          const deep = ground(b.x.x + corner.x, b.x.z + corner.z) - (b.x.y + corner.y);
          // A post that stands in the ground is held there by its joint, not pushed out.
          if (deep > -0.02 && !(deep > 0.05 && list.some((l) => !l.broken && l.b < 0 && l.a === i && l.kind === "ground"))) { const r = corner.clone(), k = Array(9).fill(0) as number[]; yieldAt(k, b, r); touches.push({ i, r, deep, n: 0, m: 1 / k[4], f: new THREE.Vector3() }); }
        }
      });
      const arm = arms(list, bodies);
      for (const l of list) l.p.multiplyScalar(0.0);
      for (let r = 0; r < 24; r++) {
        round(list, arm, bodies, 0.15 / dt);
        for (const t of touches) {
          const b = bodies[t.i], v = speed(b, t.r, A), n = Math.max(0, t.n + (Math.min(1.2, Math.max(0, t.deep - 0.004) * 0.12 / dt) - v.y) * t.m), dn = n - t.n;
          t.n = n;
          push(b, t.r, D.copy(up).multiplyScalar(dn), 1);
          speed(b, t.r, A);
          N.set(t.f.x - A.x * t.m * 0.6, 0, t.f.z - A.z * t.m * 0.6);
          if (N.length() > FRICTION * t.n) N.setLength(FRICTION * t.n || 0);
          push(b, t.r, D.copy(N).sub(t.f), 1);
          t.f.copy(N);
        }
      }
      const now = (f - 1) / rate + s * dt;
      list.forEach((l, i) => {
        if (l.broken) return;
        // Something that rests lifts off, a tie tears once it is pulled too hard or too far.
        if (l.kind === "rest" ? arm[i].gap.length() > 0.12 : l.p.length() / dt > strength[l.kind] * 1.6 || arm[i].gap.length() > 0.10) { l.broken = true; broke[i] = now; }
      });
      bodies.forEach((b, i) => {
        if (gone.has(i)) return;
        b.v.multiplyScalar(1 - 0.25 * dt); b.w.multiplyScalar(1 - 0.9 * dt);
        if (b.w.length() > 14) b.w.setLength(14);
        b.x.addScaledVector(b.v, dt);
        const w = b.w.length();
        if (w > 1e-6) b.q.premultiply(spin.setFromAxisAngle(T.copy(b.w).divideScalar(w), w * dt)).normalize();
      });
    }
    save(f);
  }
  const one = new THREE.Quaternion();
  return {
    rate, seconds, frames, broke,
    pose(part, time, at, turn) {
      const x = Math.min(count - 1, Math.max(0, time * rate)), i = Math.min(count - 2, Math.floor(x)), t = x - i, p = (i * parts.length + part) * 7, q = p + parts.length * 7;
      at.set(frames[p] + (frames[q] - frames[p]) * t, frames[p + 1] + (frames[q + 1] - frames[p + 1]) * t, frames[p + 2] + (frames[q + 2] - frames[p + 2]) * t);
      turn.fromArray(frames, p + 3).slerp(one.fromArray(frames, q + 3), t);
    },
  };
}
