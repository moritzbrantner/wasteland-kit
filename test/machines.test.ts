import { describe, expect, test } from "bun:test";
import * as THREE from "three";
import { beltLength, drive, pump, record, rotorSpeed, sail, still, turbine, wagon } from "../src/machines.ts";
import { styles } from "../src/styles.ts";
import { plainYard } from "../src/yard.ts";

const yard = plainYard(styles[0]), V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const where = (o: THREE.Object3D, name: string, p = V()) => { o.updateMatrixWorld(true); return o.getObjectByName(name)!.localToWorld(p.clone()); };

describe("pump", () => {
  const m = pump(yard), d = m.data as { rod: number; tail: number; head: number; pivot: [number, number]; gear: number; belt: number; stroke: number };
  test("rods keep their length and stay on their pins", () => {
    for (let t = 0; t < m.period; t += m.period / 47) {
      m.sample(t);
      const pin = where(m.object, "crank", V(0.4)), foot = where(m.object, "rods"), top = where(m.object, "rods", V(0, d.rod)), tail = where(m.object, "beam", V(-d.tail));
      expect(foot.distanceTo(pin)).toBeLessThan(1e-6);
      expect(top.distanceTo(tail)).toBeLessThan(1e-6);
    }
  });
  test("the rod in the well goes straight up and down as fast as the cable rolls off the head", () => {
    m.sample(0);
    const a0 = m.object.getObjectByName("beam")!.rotation.z, y0 = where(m.object, "rod").y;
    for (let t = 0; t < m.period; t += 0.31) {
      m.sample(t);
      const rod = where(m.object, "rod"), turned = m.object.getObjectByName("beam")!.rotation.z - a0;
      expect(rod.x).toBeCloseTo(d.pivot[0] + d.head + 0.008, 6);
      expect(rod.y - y0).toBeCloseTo(turned * d.head, 6);
      // The cable reaches from the head to the rod.
      expect(where(m.object, "cable", V(0, -1)).y).toBeCloseTo(rod.y, 6);
    }
    expect(d.stroke).toBeGreaterThan(0.5); expect(d.stroke).toBeLessThan(1.3);
  });
  test("motor, wheel and crank turn at the ratio of belt and gears", () => {
    m.sample(1);
    const [crank, fly, motor] = ["crank", "flywheel", "motor"].map((n) => m.object.getObjectByName(n)!.rotation.z);
    expect(fly / crank).toBeCloseTo(d.gear, 6);
    expect(motor / fly).toBeCloseTo(d.belt, 6);
  });
  test("a clip repeats without a jump", () => {
    const clip = record(m, "pump", m.period, 20);
    for (const t of clip.tracks) { const n = t.getValueSize(), a = [...t.values.slice(0, n)], b = [...t.values.slice(-n)], same = a.every((v, i) => Math.abs(v - b[i]) < 1e-3) || a.every((v, i) => Math.abs(v + b[i]) < 1e-3); if (!/motor|flywheel/.test(t.name)) expect(`${t.name} ${same}`).toBe(`${t.name} true`); }
  });
});

describe("rotor", () => {
  test("tips run ahead of the wind by their ratio, from the first breeze to the brake", () => {
    for (const plan of [{ blades: 3 }, { blades: 5 }, { kind: "drums" as const }]) {
      const m = turbine(yard, plan), d = m.data as { radius: number; tipSpeedRatio: number; belt: number };
      m.set({ speed: 8, toward: 0 });
      const axis = plan.kind ? "y" : "x", turn = () => m.object.getObjectByName("rotor")!.rotation[axis], other = () => m.object.getObjectByName("alternator")!.rotation[axis];
      m.sample(0); const a = turn(), b = other(); m.sample(0.01);
      expect(Math.abs(turn() - a) / 0.01 * d.radius / 8).toBeCloseTo(d.tipSpeedRatio, 4);
      expect((other() - b) / (turn() - a)).toBeCloseTo(d.belt, 4);
      expect(rotorSpeed(2, d.tipSpeedRatio, d.radius)).toBe(0);
      expect(rotorSpeed(30, d.tipSpeedRatio, d.radius)).toBe(rotorSpeed(14, d.tipSpeedRatio, d.radius));
      expect(m.watts(10) / m.watts(5)).toBeCloseTo(8, 6);
    }
  });
  test("the tail keeps the rotor in the wind", () => {
    const m = turbine(yard);
    for (const toward of [0, 75, 200]) {
      m.set({ speed: 7, toward });
      for (let t = 0; t < 20; t += 1.7) { m.sample(t); const front = where(m.object, "yaw", V(1)).sub(where(m.object, "yaw")), wind = V(Math.cos(toward * Math.PI / 180), 0, Math.sin(toward * Math.PI / 180)); expect(front.dot(wind)).toBeLessThan(-0.98); }
    }
  });
  test("a belt has one length, whichever way it is counted", () => {
    expect(beltLength(1, 0.2, 0.2)).toBeCloseTo(2 + Math.PI * 0.4, 6);
    expect(beltLength(1, 0.3, 0.1)).toBeGreaterThan(2 + Math.PI * 0.4);
  });
});

describe("still", () => {
  test("water that leaves the keg hangs in the air or stands in the jar", () => {
    const m = still(yard), litres = (m.data as { litresAnHour: number }).litresAnHour;
    for (const t of [0, 3, 600, 3600]) { const s = m.state(t); expect(s.boiler + s.jar + s.air).toBeCloseTo(18, 6); }
    expect(18 - m.state(3600).boiler).toBeCloseTo(litres, 2);
    // Latent heat: 2.6 kW at 55 % is about two litres an hour.
    expect(litres).toBeGreaterThan(1.8); expect(litres).toBeLessThan(2.8);
    m.set(5200); expect(18 - m.state(3600).boiler).toBeCloseTo(litres * 2, 2);
  });
  test("drops fall freely and end at the water", () => {
    const m = still(yard), y = (t: number) => { m.sample(t); return where(m.object, "drop-0").y; };
    expect(y(0) - y(0.1)).toBeCloseTo(0.5 * 9.81 * 0.01, 4);
    expect(y(0) - y(0.2)).toBeCloseTo(0.5 * 9.81 * 0.04, 4);
    m.sample(900); const level = 0.472 + m.object.getObjectByName("water")!.scale.y;
    for (let t = 900; t < 901; t += 0.03) { m.sample(t); for (const i of [0, 1, 2]) expect(where(m.object, `drop-${i}`).y).toBeGreaterThan(level - 0.01); }
  });
});

describe("sail wagon", () => {
  const oval = (u: number): [number, number] => [Math.cos(u * Math.PI * 2) * 9, Math.sin(u * Math.PI * 2) * 26], wind = { speed: 9, toward: 0 };
  test("no sail pushes straight into the wind, and a side wind pushes best", () => {
    expect(drive(9, 0, Math.PI, 0).push).toBeLessThan(0);
    expect(drive(9, 0, Math.PI / 2, 0).push).toBeGreaterThan(150);
    expect(drive(9, 0, 0, 0).push).toBeGreaterThan(0);
    expect(drive(9, 0, Math.PI / 2, 0).push).toBeGreaterThan(drive(9, 0, 0, 5).push);
  });
  test("wheels roll without slipping and stand on the ground", () => {
    const m = wagon(yard), course = sail(oval, wind), ground = (x: number, z: number) => 0.3 * Math.sin(x * 0.15) + 0.2 * Math.cos(z * 0.11), go = m.ride(course, ground), names = ["wheel-front", "wheel-left", "wheel-right"], n = 1500;
    expect(course.seconds).toBeGreaterThan(5); expect(course.seconds).toBeLessThan(90);
    let last = names.map(() => V()), turned = names.map(() => 0);
    const way = [0, 0, 0], roll = [0, 0, 0];
    for (let i = 0; i <= n / 2; i++) {
      go(i / n * course.seconds);
      names.forEach((name, k) => {
        const p = where(m.object, name), r = m.object.getObjectByName(name)!.rotation.z;
        if (i) { way[k] += Math.hypot(p.x - last[k].x, p.z - last[k].z); roll[k] += turned[k] - r; }
        last[k] = p; turned[k] = r;
        expect(Math.abs(p.y - 0.32 - ground(p.x, p.z))).toBeLessThan(0.02);
      });
    }
    names.forEach((_, k) => expect(roll[k] * 0.32 / way[k]).toBeCloseTo(1, 2));
    // In a bend the outer wheel goes further.
    expect(Math.abs(way[1] - way[2])).toBeGreaterThan(1);
  });
  test("the sail stands on the lee side", () => {
    const m = wagon(yard), course = sail(oval, wind), go = m.ride(course);
    for (let i = 0; i < 40; i++) {
      const t = i / 40 * course.seconds, c = course.at(t); go(t);
      if (Math.abs(c.from) < 0.3 || Math.abs(c.from) > 2.8) continue;
      const mast = where(m.object, "sail"), end = where(m.object, "sail", V(-2)).sub(mast);
      // Lee is where the wind goes that the crew feels.
      const felt = V(9 - Math.cos(c.heading) * c.speed, 0, -Math.sin(c.heading) * c.speed).normalize();
      expect(end.dot(felt)).toBeGreaterThan(0.2);
    }
  });
});

test("every point of every machine is a number, and the sail is as large as the sums say", () => {
  const area = (o: THREE.Object3D) => { let sum = 0; const a = V(), b = V(), c = V(); o.updateMatrixWorld(true); o.traverse((q) => { const m = q as THREE.Mesh; if (!m.isMesh) return; const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry, p = g.attributes.position; for (let i = 0; i < p.count; i += 3) sum += b.fromBufferAttribute(p, i + 1).sub(a.fromBufferAttribute(p, i)).cross(c.fromBufferAttribute(p, i + 2).sub(a)).length() / 2; }); return sum; };
  for (const m of [pump(yard), turbine(yard, { kind: "blades" }), turbine(yard, { kind: "drums" }), still(yard), wagon(yard)]) {
    expect(Number.isFinite(area(m.object))).toBe(true);
    // A mesh carries the name of its role. A node with the same name would be taken for it.
    for (const name of m.moving) { let n = 0; m.object.traverse((o) => { if (o.name === name) n++; }); expect([name, n]).toEqual([name, 1]); }
  }
  const w = wagon(yard), cloth = w.object.getObjectByName("sailcloth")!;
  expect(area(cloth)).toBeGreaterThan((w.data as { sail: number }).sail * 0.85);
});
