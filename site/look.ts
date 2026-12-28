// What every scene needs: the finishes of a style, and one way to age an object as a whole.
import type { Control, Stage } from "@moritzbrantner/asset-kit-core/stage";
import * as THREE from "three";
import { settle } from "@moritzbrantner/asset-kit-core";
import { type Age, Look } from "../src/decay.ts";
import { type FieldOptions, weather } from "../src/field.ts";
import { type FinishBook, readFinishes, type Response, type Style, styles } from "../src/styles.ts";
import { withEdges } from "../src/edges.ts";
import { dress, plainYard } from "../src/yard.ts";

export const styleChoice: Control = { key: "style", label: "Wasteland", type: "choice", value: styles[0].id, options: styles.map((s) => ({ value: s.id, label: s.title })) };
const books = new Map<string, Promise<FinishBook>>();
export function bookOf(stage: Stage, style: Style) {
  let book = books.get(style.id);
  if (!book) books.set(style.id, book = stage.load(`finishes-${style.id}`).then(({ scene }) => {
    const b = readFinishes(scene);
    for (const m of b.values()) for (const t of [m.map, m.normalMap, m.roughnessMap]) if (t) t.anisotropy = 8;
    return b;
  }));
  return book;
}
/** Join what stands still, let the weather at it, and give it the aged materials. `moving` names the nodes a scene moves. */
export async function age(stage: Stage, style: Style, object: THREE.Object3D, state: Partial<Age> = {}, options: FieldOptions & { moving?: string[]; holes?: boolean } = {}) {
  const book = await bookOf(stage, style), { moving = [], holes, ...rest } = options;
  settle(object, moving);
  const field = weather(object, { wind: state.wind ?? 20, ...rest });
  const look = new Look({ style, book, field, age: state, holes });
  dress(object, look);
  return { look, field };
}
export const yardOf = (style: Style) => plainYard(style);
/** A thing found somewhere, with the same weather on it. */
export async function found(stage: Stage, style: Style, key: string, state: Partial<Age> = {}, answer: Partial<Response> = {}, options: FieldOptions = {}) {
  const [{ scene }, book] = await Promise.all([stage.load(`find-${key}`), bookOf(stage, style)]), field = weather(scene, { wind: state.wind ?? 20, cell: 0.035, ...options }), look = new Look({ style, book, field, age: state, holes: false });
  scene.updateMatrixWorld(true);
  const home = scene.matrixWorld.clone().invert();
  scene.traverse((o) => { const mesh = o as THREE.Mesh; if (!mesh.isMesh) return; mesh.geometry = withEdges(mesh.geometry); mesh.material = look.skin(mesh.material as THREE.MeshStandardMaterial, { rusts: 0.7, bleaches: 0.6, stains: 0.8, thin: 0, ...answer }, new THREE.Matrix4().multiplyMatrices(home, mesh.matrixWorld)); });
  return { object: scene, look };
}
/** The way something points in a frame that was turned by `turn` radians about the vertical. */
export const within = (degrees: number, turn: number) => degrees + turn * 180 / Math.PI;
