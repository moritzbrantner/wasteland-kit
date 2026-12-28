// What people build: a hut, a watchtower, a stretch of wall, a gate that opens, and a house of two containers. Each is
// made by a crew from one pile, stands on its own posts, and comes out different with every seed and in every style.
import * as THREE from "three";
import { type Building, Crew, type Face, type Plot, type Rail, turnOf, V } from "./crew.ts";
import { type Bar, bar, BOX, container, oldTyre, plank, sign, stone, tarp } from "./scrap.ts";
import { type P2, rect } from "./sheet.ts";
import type { Yard } from "./yard.ts";

export type HutPlan = Plot & { width?: number; depth?: number; window?: boolean };
const DOOR = 1.0, CLEAR = 1.98;

export function hut(yard: Yard, plan: HutPlan = {}): Building {
  const crew = new Crew(yard, "hut", plan), { rnd, style, ground } = crew, { pitch, floor, awning, posts } = style.build, W = plan.width ?? rnd.range(3.0, 4.2), D = plan.depth ?? rnd.range(2.3, 2.9), fall = Math.tan(pitch * Math.PI / 180);
  const F = floor ? floor + Math.max(ground(-W / 2, D / 2), ground(W / 2, D / 2), ground(0, -D / 2)) : Math.max(ground(0, D / 2), ground(0, D / 2 + 0.6)) + 0.005;
  const kind = posts, beamKind: Bar[] = style.id === "ironfrost" ? ["beam", "timber"] : ["pole", "timber", "pipe"], rp = 0.062, front = D / 2, back = -D / 2;
  const at = rnd.pick([-1, 0, 1]), room = W - DOOR - rp * 2, left = -W / 2 + (at < 0 ? 0 : at > 0 ? room : Math.max(0.6, room * 0.5)), xs = [...new Set([-W / 2, left, left + DOOR + rp * 2, W / 2].map((x) => Math.round(x * 1e4) / 1e4))];
  // One kind of beam for all walls, so that the cladding lies flat.
  const rail = crew.any(beamKind) ?? "pole", rb = 0.05, high = F + Math.max(CLEAR + 0.2, 1.72 + D * fall) + rb, zf = front + rp + rb, zb = back - rp - rb, y = (z: number) => high - (zf - z) * fall;
  const post = (x: number, z: number) => { const g = ground(x, z), i = crew.bar(kind, V(x, g - 0.55, z), V(x, y(z - rp) + rb / Math.cos(pitch * Math.PI / 180) - 0.01, z), "post", rp); crew.dig(i); return i; };
  const fronts = xs.map((x) => post(x, front)), sides = [-W / 2, W / 2], mids = sides.map((x) => post(x, 0)), backs = (W > 3.3 ? [-W / 2, 0, W / 2] : sides).map((x) => post(x, back));
  const beam = (z: number, on: number[]) => { const over = 0.18, i = crew.stick(rail, V(-W / 2 - rp - rb * 2 - over, y(z), z), V(W / 2 + rp + rb * 2 + over, y(z), z), "beam", rb); for (const p of on) crew.meet(i, p); return i; };
  const eave = beam(zf, fronts), ridge = beam(rp + rb, mids), low = beam(zb, backs), { under } = crew.roof([low, ridge, eave], -W / 2 - 0.28, W / 2 + 0.28, { over: [0.22, 0.38] });

  // Rails along the walls, bay by bay.
  const bays = (on: number[], place: (p: THREE.Vector3) => THREE.Vector3, along: (p: THREE.Vector3) => number, levels: number[], skip = -1): Rail[] => levels.flatMap((v) => on.slice(1).flatMap((b, i): Rail[] => {
    if (i === skip) return [];
    const p = place(crew.parts[on[i]].at).setY(F + v), q = place(crew.parts[b].at).setY(F + v), way = q.clone().sub(p).normalize(), first = i === 0 || i === skip + 1, last = i === on.length - 2 || i === skip - 1;
    p.addScaledVector(way, first ? -rp : 0.012); q.addScaledVector(way, last ? rp : -0.012);
    const part = crew.stick(rail, p, q, "rail", rb);
    crew.meet(part, on[i]); crew.meet(part, b);
    return [{ part, v: F + v, from: Math.min(along(p), along(q)), to: Math.max(along(p), along(q)) }];
  }));
  const levels = [0.32, 1.16], Y = V(0, 1, 0), foot = F ? F + 0.02 : 0.02, bay = xs.indexOf(xs.find((x) => Math.abs(x - left) < 1e-3)!);
  const face = (origin: THREE.Vector3, u: THREE.Vector3): Face => ({ origin, u, v: Y, out: u.clone().cross(Y) });
  // Front, on both sides of the door.
  const rf = bays(fronts, (p) => p.clone().setZ(zf), (p) => p.x, levels, bay), top = (part: number, z: number): Rail => ({ part, v: y(z), from: -W / 2 - rp - rb * 2, to: W / 2 + rp + rb * 2 }), f1 = face(V(0, 0, zf + rb), V(1, 0, 0)), edge = W / 2 + rp + rb * 2 + 0.03;
  for (const [a, b] of [[-edge, xs[bay] - 0.02], [xs[bay + 1] + 0.02, edge]] as const) if (b - a > 0.2) crew.clad(f1, rect(a, ground(0, front) * (floor ? 0 : 1) + foot, b, y(zf) + rb * 0.7), [...rf, top(eave, zf)], { patches: 0.5, window: undefined });
  // Back.
  const rbk = bays([...backs].reverse(), (p) => p.clone().setZ(zb), (p) => -p.x, levels), f2 = face(V(0, 0, zb - rb), V(-1, 0, 0));
  crew.clad(f2, rect(-edge, foot, edge, y(zb) + rb * 0.7), [...rbk, top(low, zb)], { patches: 0.3 });
  // Sides, cut to the slope of the roof. One has a window.
  const glazed = plan.window === false ? 0 : rnd() > 0.5 ? 1 : -1;
  for (const s of [-1, 1]) {
    const chain = s > 0 ? [fronts.at(-1)!, mids[1], backs.at(-1)!] : [backs[0], mids[0], fronts[0]], x = s * (W / 2 + rp + rb), f = face(V(x + s * rb, 0, 0), V(0, 0, -s)), end = front + rp - 0.01;
    const up: Rail = (() => { const p = V(x, under(-front) - rb - 0.012, -front - 0.02), q = V(x, under(front) - rb - 0.012, front + 0.02), i = crew.stick(rail, p, q, "rail", rb); for (const c of chain) crew.meet(i, c); return { part: i, v: (p.y + q.y) / 2, climb: -s * (q.y - p.y) / (q.z - p.z), from: -front, to: front }; })();
    const rails = [...bays(chain, (p) => p.clone().setX(x), (p) => -s * p.z, levels), up], cut = (u: number) => under(-s * u) - 0.02, room_ = cut(s > 0 ? front * 0.5 : front * 0.5) - F;
    crew.clad(f, [[-end, foot], [end, foot], [end, cut(end)], [-end, cut(-end)]], rails, { patches: 0.45, window: s === glazed && room_ > 1.95 ? [-s * 0.55, F + 1.5] : undefined });
  }
  // A floor on legs, with boards that end before the posts.
  if (floor) {
    const g = [front - rp - 0.045, 0.0 - rp - 0.045, back + rp + 0.045].map((z, i) => { const b = crew.stick(rail, V(-W / 2 - 0.1, F - 0.034 - 0.045, z), V(W / 2 + 0.1, F - 0.034 - 0.045, z), "bearer", 0.045); for (const p of [fronts, mids, backs][i]) crew.meet(b, p); return b; });
    crew.deck(g, -W / 2 + rp + 0.01, W / 2 - rp - 0.01, back + rp + 0.01, front - rp - 0.01);
    if (floor > 1) for (const [a, b, z] of [[fronts[0], fronts.at(-1)!, front - rp - rb], [backs.at(-1)!, backs[0], back + rp + rb]] as const) { const A = crew.parts[a].at.x, B = crew.parts[b].at.x, i = crew.stick(rail, V(A, ground(A, z) + 0.3, z), V(B, F - 0.35, z), "brace", rb); crew.meet(i, a); crew.meet(i, b); }
    const sill = crew.stick(rail, V(xs[bay] - rp, F - 0.05, zf), V(xs[bay + 1] + rp, F - 0.05, zf), "sill", rb); crew.meet(sill, fronts[bay]); crew.meet(sill, fronts[bay + 1]);
    stairs(crew, xs[bay] + rp + DOOR / 2, F, zf + rb + 0.005, sill);
  }
  crew.doors.push({ at: V(left + rp + DOOR / 2, F, front), way: V(0, 0, 1), width: DOOR, height: y(zf) - rb - F });
  leaf(crew, fronts[bay], V(xs[bay] - rp * 0.2, F + 0.06, zf - rb + 0.03), DOOR + 0.06, CLEAR - 0.08, 1.75);
  // Shade in front.
  if (awning) {
    const reach = 1.1 + awning, x0 = -W / 2 + 0.1, x1 = W / 2 - 0.1, drop = 0.16, hy = y(zf) - 0.02, poles = [x0 - 0.1, x1 + 0.1].map((x) => { const z = zf + reach, g = ground(x, z), i = crew.bar(["pole", "pipe"], V(x, g - 0.4, z - 0.1), V(x, hy - drop + 0.1, z), "awning post", 0.042); crew.dig(i); return i; });
    const zp = zf + reach - 0.05, corners = [V(x0, hy, zf + rb + 0.01), V(x1, hy, zf + rb + 0.01), V(x1 + 0.04, hy - drop, zp), V(x0 - 0.04, hy - drop, zp)] as const, mid = corners.reduce((s, c) => s.add(c), V(0, 0, 0)).multiplyScalar(0.25);
    if (crew.take("tarp")) {
      const i = crew.put(tarp(yard, corners.map((c) => c.clone().sub(mid)) as [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3], { sag: 0.10, tint: rnd.pick(style.cloths), seed: crew.next() }), mid, new THREE.Quaternion(), "awning");
      for (const [c, b] of [[0, eave], [1, eave], [2, poles[1]], [3, poles[0]]] as const) crew.joint(i, b, "tie", corners[c]);
      for (const c of [2, 3]) { const a = corners[c], top_ = crew.parts[poles[3 - c]].line!.to; crew.dress(i, yard.pipe([a, a.clone().lerp(V(top_.x, hy - drop, top_.z), 0.6), V(top_.x, hy - drop + 0.02, top_.z + 0.03)], 0.006, "rope", undefined, { sides: 4, smooth: 1 })); }
      // Guy ropes to pegs.
      for (const p of poles) { const l = crew.parts[p].line!, s = Math.sign(l.to.x), x = l.to.x + s * 0.7, z = l.to.z + 0.9, peg = V(x, ground(x, z), z); crew.dress(p, yard.pipe([V(l.to.x, l.to.y - 0.07, l.to.z), V((l.to.x + x) / 2, (l.to.y + peg.y) / 2 - 0.05, (l.to.z + z) / 2), peg.clone().add(V(0, 0.1, 0))], 0.0055, "rope", undefined, { sides: 4, smooth: 3 }), yard.rod(peg.clone().add(V(0.04 * s, -0.2, 0.05)), peg.clone().add(V(-0.03 * s, 0.16, -0.03)), 0.014, "steel", undefined, 6)); }
    }
  }
  // Stove pipe up the back wall.
  if (rnd() > 0.25) {
    const x = rnd.range(-W / 2 + 0.4, W / 2 - 0.4), r = 0.07, z = zb - rb - 0.06 - r, topY = y(zf) + 0.45, i = crew.stick("pipe", V(x, F + 0.7, z), V(x, topY, z), "stove pipe", r);
    crew.dress(i, yard.at(yard.turned([[0, 0.12], [r * 1.9, 0.02], [r * 1.9, 0], [r * 0.3, 0.05]].reverse() as [number, number][], "zinc", undefined, 14), x, topY + 0.05, z), yard.rod(V(x, topY, z), V(x, topY + 0.1, z), 0.012, "steel", undefined, 5));
    for (const b of [rbk.find((q) => q.v > F + 1 && x >= -q.to - 0.02 && x <= -q.from + 0.02)?.part, low]) if (b !== undefined) { const v = crew.parts[b].at.y; crew.joint(i, b, "bolt", V(x, v, zb - rb - 0.03)); crew.dress(i, yard.box(0.05, 0.05, 0.13, "steel", [x, v, zb - rb - 0.05])); }
  }
  crew.lamps.push({ at: V(xs[bay] - 0.05, y(zf) - 0.02, zf + rb + 0.12), way: V(0, -1, 0.4) });
  return crew.finish();
}

/** Boards on two ledges, hung on a post by two hinges and standing ajar. It swings about its left edge, outwards. */
function leaf(crew: Crew, post: number, at: THREE.Vector3, w: number, h: number, open: number) {
  const { yard, rnd } = crew, g = new THREE.Group(), n = Math.round(w / 0.19), b = w / n;
  for (let i = 0; i < n; i++) { const p = plank(yard, h - rnd.range(0, 0.06), b - 0.012, crew.next(), 0.026).object; p.position.set(b * (i + 0.5), h / 2 - rnd.range(0, 0.03), 0); g.add(p); }
  for (const y of [0.28, h - 0.3]) g.add(yard.box(w - 0.06, 0.13, 0.026, "timber", [w / 2, y, -0.027]));
  const brace = yard.box(Math.hypot(w - 0.2, h - 0.85), 0.11, 0.024, "timber", [w / 2, h / 2, -0.027]); brace.rotation.z = Math.atan2(h - 0.85, w - 0.2); g.add(brace);
  for (const y of [0.28, h - 0.3]) g.add(yard.box(0.42, 0.045, 0.008, "steel", [0.17, y, 0.018]), yard.rod(V(-0.02, y - 0.05, 0.02), V(-0.02, y + 0.05, 0.02), 0.014, "steel", undefined, 8), yard.bolts([0.06, 0.2, 0.34].map((x) => ({ at: V(x, y, 0.022), facing: V(0, 0, 1) })), 0.008));
  g.add(yard.pipe([V(w - 0.1, h * 0.5 - 0.1, 0.014), V(w - 0.1, h * 0.5 - 0.09, 0.06), V(w - 0.1, h * 0.5 + 0.09, 0.06), V(w - 0.1, h * 0.5 + 0.1, 0.014)], 0.009, "steel"));
  for (const o of g.children) o.position.add(V(-w / 2, -h / 2, 0));
  crew.take("plank");
  const turn = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), -open), middle = V(w / 2, h / 2, 0).applyQuaternion(turn).add(at), i = crew.put({ kind: "plank", mass: 21, size: [w, h, 0.06], object: g }, middle, turn, "door", "leaf");
  for (const y of [0.28, h - 0.3]) crew.joint(i, post, "hinge", at.clone().add(V(0, y, 0)));
  return i;
}

/** Two stringers with treads, from the ground to a sill. */
function stairs(crew: Crew, x: number, top: number, z: number, sill: number) {
  const { yard } = crew, w = 0.86, run = top * 0.72 + 0.1, g0 = crew.ground(x, z + run), h = top - g0, g = new THREE.Group(), n = Math.max(2, Math.round(h / 0.24));
  for (const s of [-1, 1]) { const a = V(s * w / 2, -0.06, run), b = V(s * w / 2, h - 0.06, 0.03), side = yard.box(0.045, a.distanceTo(b) + 0.1, 0.16, "timber", [0, 0, 0]); side.position.copy(a).lerp(b, 0.5); side.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize()); g.add(side); }
  for (let i = 1; i <= n; i++) { const t = i / (n + 0.35); g.add(yard.box(w - 0.02, 0.034, 0.24, "timber", [0, h * t, run * (1 - t)])); }
  const mid = V(0, h / 2, run / 2);
  for (const o of g.children) o.position.sub(mid);
  const i = crew.put({ kind: "plank", mass: 34, size: [w + 0.05, h, run], object: g }, V(x, g0, z).add(mid), new THREE.Quaternion(), "stairs", "stairs");
  for (const s of [-1, 1]) { crew.rest(i, -1, V(x + s * w / 2, g0, z + run)); crew.joint(i, sill, "bolt", V(x + s * w / 2, top - 0.07, z - 0.01)); }
}

export type TowerPlan = Plot & { height?: number };
export function tower(yard: Yard, plan: TowerPlan = {}): Building {
  const crew = new Crew(yard, "tower", plan), { rnd, style, ground } = crew, P = (plan.height ?? rnd.range(3.8, 5.2)) + style.build.floor * 0.5, base = 1.35 + P * 0.05, head = 0.98, rp = 0.085, rb = 0.052, pitch = style.build.pitch, fall = Math.tan(pitch * Math.PI / 180), H = P + 2.15 + head * fall;
  const rail: Bar = style.id === "ironfrost" ? "beam" : style.id === "saltpan" ? "pipe" : "pole", half = (y: number) => base + (head - base) * y / P, stock: Bar[] = style.id === "ironfrost" ? ["beam", "pole"] : ["pole", "beam"];
  // Four long legs lean in towards the top.
  const leg = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => { const g = ground(x * base, z * base), y1 = H - (z < 0 ? 2 * (half(H) + rp + rb) * fall : 0) - 0.05, i = crew.bar(stock, V(x * half(g - 0.8), g - 0.8, z * half(g - 0.8)), V(x * half(y1), y1, z * half(y1)), "leg", rp); crew.dig(i); return i; });
  const off = rp + rb, faces: [number, number, THREE.Vector3][] = [[0, 1, V(0, 0, -1)], [1, 2, V(1, 0, 0)], [2, 3, V(0, 0, 1)], [3, 0, V(-1, 0, 0)]];
  const across = (f: number, y0: number, y1: number, name: string, over = 0.16, r = rb) => {
    const [a, b, out] = faces[f], A = crew.parts[leg[a]].line!, B = crew.parts[leg[b]].line!, on = (l: typeof A, y: number) => l.from.clone().lerp(l.to, (y - l.from.y) / (l.to.y - l.from.y)), p = on(A, y0).addScaledVector(out, rp + r), q = on(B, y1).addScaledVector(out, rp + r), way = q.clone().sub(p).normalize();
    p.addScaledVector(way, -over); q.addScaledVector(way, over);
    const i = crew.stick(rail, p, q, name, r);
    crew.meet(i, leg[a]); crew.meet(i, leg[b]);
    return i;
  };
  const steps = Math.max(1, Math.round((P - 0.8) / 1.7));
  for (let s = 0; s < steps; s++) for (let f = 0; f < 4; f++) {
    const y0 = 0.45 + (P - 0.75) * s / steps + (f % 2 ? rb * 2 + 0.01 : 0), y1 = 0.45 + (P - 0.75) * (s + 1) / steps - 0.12, up = (s + f) % 2;
    across(f, y0, y0, "ring");
    if (f !== 2 || s > 0) across(f, up ? y0 + 0.22 : y1, up ? y1 : y0 + 0.22, "brace", 0.05);
  }
  // Platform: bearers front and back, boards across them.
  const front = across(2, P - rb, P - rb, "bearer", 0.34), back = across(0, P - rb, P - rb, "bearer", 0.34), zf = crew.parts[front].at.z, t = half(P);
  const boards = crew.deck([back, front], -t + rp + 0.015, t - rp - 0.015, -zf - 0.28, zf + 0.42, "platform");
  // Rails and a wall of sheet on three sides. The ladder comes up in front.
  const rails = [0, 1, 3].map((f) => [0.32, 0.98].map((y) => across(f, P + y + (f % 2 ? rb * 2 + 0.01 : 0), P + y + (f % 2 ? rb * 2 + 0.01 : 0), "rail")));
  [0, 1, 3].forEach((f, k) => {
    const [, , out] = faces[f], u = V(0, 1, 0).cross(out), at = crew.parts[rails[k][0]].at, w = t + rp + (f === 0 ? rb * 2 : -0.02), hi = crew.parts[rails[k][1]].at, tilt = Math.atan2(at.clone().sub(hi).dot(out), hi.y - at.y), v = V(0, Math.cos(tilt), 0).addScaledVector(out, -Math.sin(tilt)), o = out.clone().multiplyScalar(Math.cos(tilt)).add(V(0, Math.sin(tilt), 0)), f0: Face = { origin: at.clone().addScaledVector(o, rb), u, v, out: o };
    crew.clad(f0, rect(-w, -0.24, w, 0.92), rails[k].map((part, i) => ({ part, v: i * 0.66 / Math.cos(tilt), from: -w, to: w })), { patches: 0.5, planks: 0.3, ragged: 0.2 });
  });
  // Roof.
  const yf = H, beams = [[2, yf], [0, yf - 2 * (half(H) + off) * fall]].map(([f, y]) => across(f, y - rb - 0.04, y - rb - 0.04, "roof beam", 0.42));
  crew.roof([beams[1], beams[0]], -t - 0.42, t + 0.42, { over: [0.25, 0.4], patches: 0 });
  ladder(crew, 0, P, boards);
  // A lamp on the front corner, and a rag on a pole.
  crew.lamps.push({ at: V(t * 0.7, P + 1.35, zf + 0.2), way: V(0.25, -0.35, 1) });
  const top = crew.parts[leg[0]].line!.to, mast = crew.stick("pipe", V(top.x - rp - 0.026, top.y - 0.9, top.z), V(top.x - rp - 0.026, top.y + 1.7, top.z), "mast", 0.022);
  crew.meet(mast, leg[0], "tie"); crew.joint(mast, leg[0], "tie", V(top.x - rp, top.y - 0.75, top.z)); crew.dress(mast, flag(crew, V(top.x - rp - 0.026, top.y + 1.62, top.z)));
  crew.doors.push({ at: V(0, P, zf), way: V(0, 0, 1), width: 0.9, height: yf - rb * 2 - 0.1 - P });
  return crew.finish();
}
function ladder(crew: Crew, x: number, top: number, boards: number[]) {
  const { yard } = crew, lean = 0.2, long = top + 0.95, w = 0.46, on = [-1, 1].map((s) => boards.reduce((a, b) => Math.abs(crew.parts[b].at.x - x - s * w / 2) < Math.abs(crew.parts[a].at.x - x - s * w / 2) ? b : a)), rim = Math.max(...on.map((b) => crew.parts[b].at.z + crew.parts[b].half[1])), z = rim + 0.03, zg = z + lean * top, g0 = crew.ground(x, zg), g = new THREE.Group(), a = V(0, g0, zg), b = V(0, long, z - lean * 0.95), way = b.clone().sub(a), L = way.length(), turn = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), way.normalize());
  for (const s of [-1, 1]) g.add(yard.rod(V(s * w / 2, -L / 2, 0), V(s * w / 2, L / 2, 0), 0.024, crew.style.id === "drowned" || crew.style.id === "dustbowl" ? "timber" : "steel", undefined, 8));
  for (let i = 1; i * 0.29 < L - 0.1; i++) g.add(yard.rod(V(-w / 2 - 0.03, -L / 2 + i * 0.29, 0.012), V(w / 2 + 0.03, -L / 2 + i * 0.29, 0.012), 0.015, "steel", undefined, 7));
  crew.take("pipe");
  const i = crew.put({ kind: "pipe", mass: 16, size: [w + 0.06, L, 0.05], object: g }, a.clone().lerp(b, 0.5).setX(x), turn, "ladder", "stairs");
  // It leans on the edge of the platform and is tied to the boards there.
  [-1, 1].forEach((s, k) => {
    const q = x + s * w / 2, y = top + 0.017, edge = crew.parts[on[k]].at.z + crew.parts[on[k]].half[1];
    crew.rest(i, -1, V(q, g0, zg)); crew.joint(i, on[k], "tie", V(q, y, (rim + edge) / 2 + 0.01));
    crew.dress(i, yard.pipe([V(q - 0.03, y - 0.03, rim - 0.12), V(q - 0.03, y + 0.03, rim - 0.1), V(q, y + 0.05, rim + 0.05), V(q + 0.03, y, rim + 0.065), V(q + 0.03, y - 0.03, rim - 0.1)], 0.008, "rope", undefined, { sides: 5, smooth: 2, closed: true }));
  });
}
function flag(crew: Crew, at: THREE.Vector3) {
  const { yard, rnd } = crew, w = 0.95, h = 0.5, seed = crew.next(), c = [V(0, 0, 0), V(-w, -0.12, 0.1), V(-w * 0.94, -h - 0.02, 0.14), V(0, -h, 0)] as [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3];
  const o = tarp(yard, c, { sag: 0.03, tint: rnd.pick(crew.style.cloths), seed }).object;
  o.traverse((m) => { const g = (m as THREE.Mesh).geometry; if (!g) return; const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + Math.sin(p.getX(i) * 9 + p.getY(i) * 3) * 0.07 * Math.min(1, -p.getX(i) * 2)); g.computeVertexNormals(); });
  o.position.copy(at);
  return o;
}

export type WallPlan = Plot & { length?: number; height?: number };
/** A stretch of wall that runs along X and looks along +Z. Struts hold it from behind. */
export function wall(yard: Yard, plan: WallPlan = {}): Building {
  const crew = new Crew(yard, "wall", plan), { rnd, style, ground } = crew, L = plan.length ?? 6, H = plan.height ?? rnd.range(2.5, 3.1), rp = 0.075, rb = 0.05, n = Math.max(2, Math.round(L / 2) + 1), rail: Bar = style.id === "ironfrost" ? "beam" : style.id === "saltpan" ? "pipe" : "pole";
  const posts = Array.from({ length: n }, (_, i) => { const x = -L / 2 + 0.12 + (L - 0.24) * i / (n - 1), g = ground(x, 0), k = crew.bar(style.build.posts, V(x, g - 0.8, 0), V(x, g + H - rnd.range(0, 0.35), 0), "post", rp); crew.dig(k); return k; });
  const g0 = Math.min(...posts.map((p) => { const { x } = crew.parts[p].at; return ground(x, 0); })), rails = [0.45, 1.3, 2.1].map((v): Rail => {
    const y = g0 + v, i = crew.stick(rail, V(-L / 2, y, rp + rb), V(L / 2, y, rp + rb), "rail", rb); for (const p of posts) crew.meet(i, p); return { part: i, v: y, from: -L / 2, to: L / 2 };
  });
  posts.forEach((p, i) => { if (i % 2 === 0 || i === n - 1) { const { x } = crew.parts[p].at, top = V(x + rp + 0.045, g0 + 1.75, 0.05), z = -1.5, foot = V(x + rp + 0.045, ground(x, z) - 0.3, z - 0.24), s = crew.bar(["pole", "timber", "pipe"], foot, top, "strut", 0.045); crew.dig(s); crew.meet(s, p); } });
  const face: Face = { origin: V(0, 0, rp + rb * 2), u: V(1, 0, 0), v: V(0, 1, 0), out: V(0, 0, 1) };
  crew.clad(face, rect(-L / 2, g0 + 0.02, L / 2, g0 + H - 0.1), rails, { patches: 0.42, planks: 0.18, ragged: 0.45, painted: 0.45 });
  // Rods along the top, and tyres and stones at the foot.
  for (let i = 0; i < L * 1.6; i++) { const x = rnd.range(-L / 2 + 0.1, L / 2 - 0.1), z = rp + rb - rb - 0.014, y = g0 + 2.1, lean = rnd.range(-0.16, 0.16), high = g0 + H + rnd.range(0.15, 0.5), s = crew.stick("pipe", V(x - lean * 0.5, y - 0.5, z - 0.02), V(x + lean * (high - y), high, z - 0.02), "spike", 0.012), a = crew.parts[rails[2].part].at; for (const [p, q] of [[0, 0.03], [0.01, -0.03], [-0.01, -0.03]]) crew.joint(s, rails[2].part, "weld", V(x + p, a.y + q, a.z - rb)); }
  for (let i = 0; i < L * 0.7; i++) {
    const x = rnd.range(-L / 2 + 0.4, L / 2 - 0.4), z = rp + rb * 2 + rnd.range(0.42, 0.6), heavy = rnd() > 0.45 && crew.take("tyre") ? oldTyre(yard, rnd.range(0.3, 0.36)) : crew.take("stone") ? stone(yard, rnd.range(0.3, 0.55), crew.next()) : undefined;
    if (!heavy || crew.parts.some((p) => (p.kind === "tyre" || p.kind === "stone") && Math.abs(p.at.x - x) < p.half[0] + heavy.size[0] / 2 + 0.02)) continue;
    const g = ground(x, z), k = crew.put(heavy, V(x, g + heavy.size[1] / 2 - (heavy.kind === "stone" ? 0.06 : 0), z), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), rnd() * 6), heavy.kind), r = heavy.size[0] * 0.3;
    for (const [a, b] of [[r, r], [-r, r], [r, -r], [-r, -r]]) crew.rest(k, -1, V(x + a, g, z + b));
  }
  return crew.finish();
}

export type GatePlan = Plot & { width?: number; open?: number };
/** Two leaves on heavy posts. `open` turns them inwards, 0 shut to 1 wide open. The leaves are the nodes `leaf-left` and `leaf-right`. */
export function gate(yard: Yard, plan: GatePlan = {}): Building & { swing(open: number): void; leaves: THREE.Group[] } {
  const crew = new Crew(yard, "gate", plan), { rnd, style, ground } = crew, W = plan.width ?? 4.2, H = 3.0, rp = 0.13, X = W / 2 + rp, g0 = Math.max(ground(-X, 0), ground(X, 0), ground(0, 0)), stock: Bar[] = style.id === "ironfrost" ? ["beam", "pole"] : ["pole", "beam"];
  const posts = [-1, 1].map((s) => { const i = crew.bar(stock, V(s * X, ground(s * X, 0) - 1.1, 0), V(s * X, g0 + 4.35, 0), "gate post", rp); crew.dig(i); const st = crew.bar(["pole", "timber"], V(s * (X + 1.45), ground(s * (X + 1.4), 0) - 0.35, 0), V(s * (X + rp * 0.3), g0 + 2.7, 0).add(V(s * 0.06, 0, 0)), "strut", 0.06); crew.dig(st); crew.meet(st, i); return i; });
  const head = [4.05, 3.72].map((y, k) => { const r = 0.06, i = crew.stick(style.id === "ironfrost" ? "beam" : "pole", V(-X - 0.5 + k * 0.2, g0 + y, rp + r), V(X + 0.5 - k * 0.2, g0 + y, rp + r), "header", r); for (const p of posts) crew.meet(i, p); return i; });
  crew.clad({ origin: V(0, 0, rp + 0.12), u: V(1, 0, 0), v: V(0, 1, 0), out: V(0, 0, 1) }, rect(-1.1, g0 + 3.5, 1.1, g0 + 4.35), head.map((part, k) => ({ part, v: g0 + [4.05, 3.72][k], from: -X, to: X })), { patches: 0.9, planks: 0, ragged: 0.05, painted: 1, name: "board" });
  const leaves = [-1, 1].map((s) => {
    const w = W / 2 - 0.05, sub = new Crew(yard, `leaf${s}`, { ...plan, seed: (plan.seed ?? 1) * 7 + s, ground: undefined }), r = 0.045, h = H, x = (t: number) => -s * t;
    const up = [r, w - r].map((t) => sub.stick("pipe", V(x(t), 0.12, 0), V(x(t), h, 0), "stile", r)), bars = [0.35, 1.25, 2.15, 2.8].map((y) => { const i = sub.stick("pipe", V(x(0), y, r * 2), V(x(w), y, r * 2), "bar", r); for (const u of up) sub.meet(i, u); return i; });
    const d = sub.stick("pipe", V(x(0.1), 0.5, -r - 0.03), V(x(w - 0.1), 2.6, -r - 0.03), "brace", 0.03); sub.meet(d, up[0]); sub.meet(d, up[1]);
    sub.clad({ origin: V(0, 0, r * 3), u: V(1, 0, 0), v: V(0, 1, 0), out: V(0, 0, 1) }, rect(Math.min(x(0), x(w)) + 0.02, 0.14, Math.max(x(0), x(w)) - 0.02, h - 0.02), bars.map((part, k) => ({ part, v: [0.35, 1.25, 2.15, 2.8][k], from: Math.min(x(0), x(w)), to: Math.max(x(0), x(w)) })), { patches: 0.62, planks: 0.1, ragged: 0.12, painted: 0.6 });
    // A wheel carries the free end.
    const wheel = oldTyre(yard, 0.2, 0.09).object; wheel.rotation.set(Math.PI / 2, 0, 0); wheel.rotation.set(0, 0, Math.PI / 2); wheel.position.set(x(w - 0.32), 0.2, -0.12); sub.object.add(wheel, yard.rod(V(x(w - 0.45), 0.2, -0.12), V(x(w - 0.03), 0.2, -0.12), 0.014, "steel"), yard.box(0.03, 0.34, 0.15, "steel", [x(w - 0.03), 0.3, -0.065]));
    for (const p of sub.parts) for (const k of [p.kind] as const) if (k !== "leaf" && k !== "stairs" && k !== "gear") crew.used[k] = (crew.used[k] ?? 0) + 1;
    const mass = sub.parts.reduce((m, p) => m + p.mass, 12), pivot = V(s * (W / 2 - 0.03), g0, 0), holder = new THREE.Group(), middle = V(x(w / 2), h / 2, 0);
    sub.object.position.copy(middle).negate(); holder.add(sub.object);
    const i = crew.put({ kind: "sheet", mass, size: [w, h, 0.2], object: holder }, pivot.clone().add(middle), new THREE.Quaternion(), "leaf", "leaf");
    for (const y of [0.5, 2.5]) { const p = V(s * (W / 2 - 0.0), g0 + y, 0); crew.joint(i, posts[s < 0 ? 0 : 1], "hinge", p); crew.dress(posts[s < 0 ? 0 : 1], yard.box(0.16, 0.05, 0.03, "steel", [p.x + s * 0.02, p.y - 0.07, 0]), yard.rod(V(pivot.x, p.y - 0.12, 0), V(pivot.x, p.y + 0.03, 0), 0.026, "iron", undefined, 10)); }
    crew.rest(i, -1, V(pivot.x + x(w - 0.32), g0, -0.12));
    return { i, pivot, middle, s };
  });
  crew.doors.push({ at: V(0, g0, 0), way: V(0, 0, 1), width: W - 0.3, height: 3.4 });
  crew.lamps.push({ at: V(-X, g0 + 3.4, rp + 0.2), way: V(0.2, -1, 0.5) }, { at: V(X, g0 + 3.4, rp + 0.2), way: V(-0.2, -1, 0.5) });
  void rnd;
  const built = crew.finish(), nodes = leaves.map(({ i, s }) => { const n = crew.parts[i].node; n.name = s < 0 ? "leaf-left" : "leaf-right"; return n; });
  const swing = (open: number) => leaves.forEach(({ i, pivot, middle, s }) => { const part = crew.parts[i]; part.turn.setFromAxisAngle(V(0, 1, 0), -s * open * 1.75 * -1); part.at.copy(middle).applyQuaternion(part.turn).add(pivot); part.node.position.copy(part.at); part.node.quaternion.copy(part.turn); });
  if (plan.open) swing(plan.open);
  return Object.assign(built, { swing, leaves: nodes });
}

/** Two containers, one across the other, with a door, windows, stairs and a roof to sit on. */
export function house(yard: Yard, plan: Plot = {}): Building {
  const crew = new Crew(yard, "house", plan), { rnd, style, ground } = crew, { long: L, wide: W, high: H } = BOX, g = Math.max(...[-1, 1].flatMap((x) => [-1, 1].map((z) => ground(x * L / 2, z * W / 2)))) + (style.build.floor ? style.build.floor + 0.12 : 0.22), way = rnd() > 0.5 ? 1 : -1;
  // Feet: stones where it is dry, posts where it is not.
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => V(x * (L / 2 - 0.15), g, z * (W / 2 - 0.12)));
  const feet = corners.map((c) => { const y = ground(c.x, c.z), h = c.y - y; if (h > 0.6) { const i = crew.bar(["beam", "pole"], V(c.x, y - 0.9, c.z), V(c.x, c.y, c.z), "leg", 0.11); crew.dig(i); return i; } crew.take("stone"); const o = new THREE.Group(); o.add(yard.box(0.42, h + 0.12, 0.42, "concrete", [0, 0, 0], undefined, 0.02)); const i = crew.put({ kind: "stone", mass: 60, size: [0.42, h + 0.12, 0.42], object: o }, V(c.x, y + h / 2 - 0.06, c.z), new THREE.Quaternion(), "foot"); for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) crew.rest(i, -1, V(c.x + a * 0.19, y - 0.1, c.z + b * 0.19)); return i; });
  crew.take("container"); crew.take("container");
  const dx = way * -1.55, wx = way * 1.0, low = crew.put(container(yard, crew.tint(), { seed: crew.next(), front: [{ x: dx, y: -0.12, w: 0.95, h: 2.02 }, { x: wx, y: 0.28, w: 1.2, h: 0.8 }], doors: 0 }), V(0, g + H / 2, 0), new THREE.Quaternion(), "container");
  corners.forEach((c, i) => { for (const s of [-0.06, 0.06]) crew.rest(low, feet[i], c.clone().add(V(s, 0, s))); });
  const y1 = g + H, ux = way * 1.55, uz = 0.85, turn = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), -Math.PI / 2), high = crew.put(container(yard, crew.tint(), { seed: crew.next(), doors: 0.72, back: [{ x: 0.2, y: 0.25, w: 1.1, h: 0.75 }], front: [{ x: 0.2, y: 0.25, w: 1.1, h: 0.75 }] }), V(ux, y1 + H / 2, uz), turn, "container");
  for (const z of [-1, 1]) for (const x of [-1, 1]) crew.rest(high, low, V(ux + x * (W / 2 - 0.04), y1, z * (W / 2 - 0.04)));
  // Two props hold up the end that hangs over.
  const zf = uz + L / 2 - 0.2, props = [-1, 1].map((s) => { const x = ux + s * (W / 2 - 0.12), i = crew.bar(["beam", "pole"], V(x, ground(x, zf) - 0.7, zf), V(x, y1, zf), "prop", 0.075); crew.dig(i); for (const q of [-0.05, 0.05]) crew.rest(high, i, V(x + q, y1, zf + q)); return i; });
  const tie = crew.stick("pipe", V(ux - W / 2 - 0.05, y1 - 0.42, zf - 0.075 - 0.038), V(ux + W / 2 + 0.05, y1 - 0.42, zf - 0.075 - 0.038), "tie", 0.038); for (const p of props) crew.meet(tie, p, "weld");
  // Awning from the overhang over the door, on the other side of the lower roof a terrace with a rail.
  const x0 = -way * (L / 2 - 0.1), x1 = ux - way * (W / 2 + 0.12), [a, b] = x0 < x1 ? [x0, x1] : [x1, x0], posts = [a, (a + b) / 2, b].flatMap((x) => [-1, 1].map((s) => { const z = s * (W / 2 - 0.05), i = crew.stick("pipe", V(x, y1 - 0.02, z), V(x, y1 + 1.05, z), "rail post", 0.026); for (const [p, q] of [[0.025, 0], [-0.015, 0.02], [-0.015, -0.02]]) crew.joint(i, low, "weld", V(x + p, y1, z + q)); crew.dress(i, bead4(crew, V(x, y1 + 0.005, z))); return { i, x, s }; }));
  for (const s of [-1, 1]) for (const h of [0.5, 1.0]) { const k = crew.stick("pipe", V(a - 0.05, y1 + h, s * (W / 2 - 0.05) + 0.05 * s), V(b + 0.05, y1 + h, s * (W / 2 - 0.05) + 0.05 * s), "rail", 0.022); for (const p of posts) if (p.s === s) crew.meet(k, p.i, "weld"); }
  // Shade over the terrace: a tarpaulin from the upper container to two poles.
  if (crew.take("tarp")) {
    const far = x0 + way * 0.1, near = ux - way * (W / 2 + 0.02), hy = y1 + 2.35, poles = [-1, 1].map((s) => { const z = s * (W / 2 - 0.05), i = crew.stick("pole", V(far, y1 - 0.0, z), V(far, y1 + 2.05, z), "shade pole", 0.035); for (const [p, q] of [[0.03, 0], [-0.02, 0.025], [-0.02, -0.025]]) crew.joint(i, low, "weld", V(far + p, y1, z + q)); return i; });
    const c = [V(near, hy, -W / 2 + 0.05), V(near, hy, W / 2 - 0.05), V(far, y1 + 2.0, W / 2 - 0.05), V(far, y1 + 2.0, -W / 2 + 0.05)], m = c.reduce((s, v) => s.add(v), V(0, 0, 0)).multiplyScalar(0.25), order = way > 0 ? c : [c[1], c[0], c[3], c[2]];
    const i = crew.put(tarp(yard, order.map((v) => v.clone().sub(m)) as [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3], { sag: 0.14, tint: rnd.pick(style.cloths), seed: crew.next() }), m, new THREE.Quaternion(), "shade");
    crew.joint(i, high, "tie", c[0]); crew.joint(i, high, "tie", c[1]); crew.joint(i, poles[1], "tie", c[2]); crew.joint(i, poles[0], "tie", c[3]);
  }
  // Steps to the door, and a door that stands open.
  if (g - ground(dx, W / 2 + 0.6) > 0.5) stairs(crew, dx, g + 0.17, W / 2 + 0.02, low);
  else { const h = g + 0.17 - ground(dx, W / 2 + 0.4), o = new THREE.Group(); o.add(yard.box(1.1, h * 0.55, 0.45, "concrete", [0, 0, 0], undefined, 0.02)); crew.take("stone"); const y = ground(dx, W / 2 + 0.4), i = crew.put({ kind: "stone", mass: 90, size: [1.1, h * 0.55, 0.45], object: o }, V(dx, y + h * 0.275, W / 2 + 0.36), new THREE.Quaternion(), "step"); for (const [p, q] of [[-0.5, -0.2], [0.5, -0.2], [0.5, 0.2], [-0.5, 0.2]]) crew.rest(i, -1, V(dx + p, y, W / 2 + 0.36 + q)); }
  crew.dress(low, ...frame(crew, V(dx, g + H / 2 - 0.12, W / 2 - 0.045), 0.95, 2.02), ...frame(crew, V(wx, g + H / 2 + 0.28, W / 2 - 0.045), 1.2, 0.8, true));
  crew.doors.push({ at: V(dx, g + 0.17, W / 2 - 0.05), way: V(0, 0, 1), width: 0.95, height: 1.96 });
  leaf(crew, low, V(dx - 0.475, g + 0.19, W / 2 + 0.02), 0.95, 1.92, 1.95);
  crew.lamps.push({ at: V(dx + 0.75, g + 2.2, W / 2 + 0.12), way: V(0, -1, 0.4) });
  // A sign and a stove pipe.
  const s = sign(yard, 7), k = crew.put(s, V(ux + way * 0.3, y1 + 0.2, uz + L / 2 + 0.05).setX(wx + way * 0.0).setY(g + 0.55).setZ(W / 2 + 0.03), new THREE.Quaternion(), "sign"); for (const [q, r] of [[-0.2, 0.08], [0.2, 0.08], [0, -0.12]]) crew.bolt(k, low, crew.parts[k].at.clone().add(V(q, r, -0.02)), V(0, 0, 1), 0.03);
  return crew.finish();
}
/** Angle iron round an opening, with bars in a window. */
function frame(crew: Crew, at: THREE.Vector3, w: number, h: number, bars = false): THREE.Object3D[] {
  const { yard } = crew, o: THREE.Object3D[] = [];
  for (const s of [-1, 1]) o.push(yard.box(0.05, h + 0.1, 0.075, "steel", [at.x + s * w / 2, at.y, at.z]), yard.box(w + 0.1, 0.05, 0.075, "steel", [at.x, at.y + s * h / 2, at.z]));
  if (bars) for (let i = 1; i < 6; i++) o.push(yard.rod(V(at.x - w / 2 + w * i / 6, at.y - h / 2, at.z), V(at.x - w / 2 + w * i / 6, at.y + h / 2, at.z), 0.009, "steel", undefined, 6));
  return o;
}
const bead4 = (crew: Crew, at: THREE.Vector3) => crew.yard.pipe(Array.from({ length: 6 }, (_, i) => V(at.x + Math.cos(i / 6 * Math.PI * 2) * 0.032, at.y, at.z + Math.sin(i / 6 * Math.PI * 2) * 0.032)), 0.008, "iron", undefined, { sides: 5, smooth: 1, closed: true });

export const buildings = { hut, tower, wall, gate, house };
export type BuildingKind = keyof typeof buildings;
void bar; void turnOf; export type { P2 };
