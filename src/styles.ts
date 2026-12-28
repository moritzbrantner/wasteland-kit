// Four wastelands. A style says what things are made of, what the weather brings and where it comes from, and how people
// build there. One table dresses what the kit makes and what comes from elsewhere.
import * as THREE from "three";

/** Every role with the plain colour a caller without photographs sees. Parts tint `paint`, `cloth` and `plastic` themselves. */
export const roles = {
  paint: "#d8d8d8", zinc: "#a9acae", steel: "#8a857c", iron: "#3c3f41", chrome: "#c8c8c9", rubber: "#262524", timber: "#8a6a55", concrete: "#8e8c88",
  cloth: "#d5d2ca", plastic: "#e0e0e0", leather: "#55231a", copper: "#b5653f", rope: "#6b5a3c", glass: "#2b3a3c", lamp: "#ffd9a0", ice: "#cfe4ee", ember: "#ff5a14",
} as const;
export type Role = keyof typeof roles;
/** Roles that take no weather and need no photograph: what is clear and what glows. */
export type Bare = "glass" | "lamp" | "ice" | "ember";
export const bare: ReadonlySet<Role> = new Set<Bare>(["glass", "lamp", "ice", "ember"]);

/** How a material answers to the weather, each from 0 to 1. */
export type Response = {
  /** Iron below that rusts, and paint above it that lifts off. */
  rusts: number;
  /** Colour that the sun takes. */
  bleaches: number;
  /** Water stains show. */
  stains: number;
  /** Thin enough to rust through. */
  thin: number;
};
export const responses: Record<Role, Response> = {
  paint: { rusts: 1, bleaches: 1, stains: 1, thin: 1 }, zinc: { rusts: 0.85, bleaches: 0, stains: 1, thin: 1 }, steel: { rusts: 1.25, bleaches: 0, stains: 1, thin: 0 }, iron: { rusts: 0.9, bleaches: 0.2, stains: 0.8, thin: 0 },
  chrome: { rusts: 0.7, bleaches: 0, stains: 0.5, thin: 0 }, rubber: { rusts: 0, bleaches: 0.35, stains: 0.2, thin: 0 }, timber: { rusts: 0, bleaches: 0.7, stains: 0.7, thin: 0 }, concrete: { rusts: 0, bleaches: 0.15, stains: 0.9, thin: 0 },
  cloth: { rusts: 0, bleaches: 0.8, stains: 0.6, thin: 0 }, plastic: { rusts: 0, bleaches: 1, stains: 0.4, thin: 0 }, leather: { rusts: 0, bleaches: 0.8, stains: 0.3, thin: 0 }, copper: { rusts: 0, bleaches: 0, stains: 0.4, thin: 0 },
  rope: { rusts: 0, bleaches: 0.6, stains: 0.4, thin: 0 }, glass: { rusts: 0, bleaches: 0, stains: 0.3, thin: 0 }, lamp: { rusts: 0, bleaches: 0, stains: 0, thin: 0 }, ice: { rusts: 0, bleaches: 0, stains: 0, thin: 0 }, ember: { rusts: 0, bleaches: 0, stains: 0, thin: 0 },
};
/** Metres that one repeat of a finish covers. */
export const span: Record<Role | "rust" | "grain" | "ground" | "bed", number> = {
  paint: 1.6, zinc: 1.1, steel: 0.9, iron: 0.9, chrome: 0.8, rubber: 0.35, timber: 1.1, concrete: 1.6, cloth: 0.5, plastic: 0.9, leather: 0.6, copper: 0.7, rope: 0.12, glass: 1, lamp: 1, ice: 1, ember: 1,
  rust: 1.3, grain: 1.5, ground: 3.2, bed: 4.5,
};

export type Style = {
  id: string;
  title: string;
  about: string;
  /** Role to finish, as named in the `finishes` piece. */
  use: Record<Exclude<Role, Bare>, string>;
  /** Paint colours that still turn up here, most common first. */
  paints: string[];
  cloths: string[];
  lamp: string;
  /** What the wind or the water brings. */
  grain: { finish: string; /** its colour here, over that of the photograph */ tone: string; bright: number; /** steepest slope at which it stays, degrees */ repose: number; /** share that lies on level tops, grows where it is wet, clings low on walls */ lies: number; grows: number; low: number };
  /** Bare ground under it. */
  bed: string;
  weather: {
    /** How fast iron rusts here. */ rust: number;
    /** How far the sun fades paint. */ bleach: number;
    /** Paint that flying grain scours off near the ground. */ blast: number;
    /** Colour of what the rusty water leaves. */ stain: [number, number, number];
    /** Bright young rust or old dark rust, 0..1. */ young: number;
    /** Depth of standing water in metres. */ water: number;
    /** Rime, ice at the eaves. */ frost: number;
  };
  /** How people build: roof pitch in degrees, height of the floor, tarpaulin, and what the first posts are. */
  build: { pitch: number; floor: number; awning: number; posts: ("pole" | "pipe" | "beam")[]; weights: boolean };
  air: { haze: number; color: string; mood: "day" | "overcast" | "dusk" | "night" };
};

const common = { steel: "steel", iron: "iron", chrome: "chrome", rubber: "rubber", concrete: "concrete", cloth: "cloth", plastic: "plastic", leather: "leather", copper: "copper", rope: "rope", paint: "paint", zinc: "zinc" };
export const styles: Style[] = [
  { id: "dustbowl", title: "Dustbowl", about: "Dry wind and red sand. Paint burns out on the sunny side, sand scours the feet of everything and banks up behind it.",
    use: { ...common, timber: "timber" }, paints: ["#9c3a22", "#c08a2e", "#3f6f74", "#b9ad94", "#5d6b3c", "#7d8f94"], cloths: ["#a8683c", "#c9b48c", "#7a3d2a"], lamp: "#ffb060",
    grain: { finish: "sand", tone: "#ddd0c4", bright: 1.5, repose: 33, lies: 1, grows: 0, low: 0.8 }, bed: "hardpan",
    weather: { rust: 0.85, bleach: 1, blast: 0.8, stain: [0.40, 0.17, 0.07], young: 0.55, water: 0, frost: 0 },
    build: { pitch: 7, floor: 0, awning: 1, posts: ["pole", "pipe"], weights: true }, air: { haze: 0.012, color: "#a58d75", mood: "dusk" } },
  { id: "ironfrost", title: "Ironfrost", about: "A frozen works. Snow banks high and steep, roofs are pitched to shed it, and ice hangs from every eave.",
    use: { ...common, timber: "timber-dark" }, paints: ["#4a6274", "#8c9aa0", "#a5552f", "#3d4a44", "#c2b69a", "#5a5f66"], cloths: ["#5d6a6c", "#8d5a3a", "#3e4a52"], lamp: "#ffcf8a",
    grain: { finish: "snow", tone: "#dbe3ee", bright: 0.68, repose: 48, lies: 1.25, grows: 0, low: 0.55 }, bed: "snow",
    weather: { rust: 0.65, bleach: 0.2, blast: 0.1, stain: [0.26, 0.12, 0.06], young: 0.15, water: 0, frost: 1 },
    build: { pitch: 22, floor: 0.35, awning: 0, posts: ["beam", "pipe"], weights: false }, air: { haze: 0.014, color: "#959ea6", mood: "overcast" } },
  { id: "drowned", title: "Drowned quarter", about: "The streets are canals now. Everything stands on legs or floats on drums, runs with rust and turns green below.",
    use: { ...common, timber: "timber-grey" }, paints: ["#2f6a66", "#b99b46", "#7d8a88", "#8a3f2c", "#38536b", "#a9a48e"], cloths: ["#3f6a5e", "#8f8a6a", "#b0653a"], lamp: "#ffd08a",
    grain: { finish: "moss", tone: "#ffffff", bright: 1, repose: 60, lies: 0.35, grows: 1, low: 0.9 }, bed: "asphalt",
    weather: { rust: 1.25, bleach: 0.35, blast: 0, stain: [0.34, 0.13, 0.045], young: 0.8, water: 1.1, frost: 0 },
    build: { pitch: 15, floor: 1.9, awning: 0.6, posts: ["pole", "beam"], weights: true }, air: { haze: 0.016, color: "#848e8b", mood: "overcast" } },
  { id: "saltpan", title: "Salt pan", about: "A sea that dried up. White crust climbs every wall, the light takes all colour, and people live by wind.",
    use: { ...common, timber: "timber-grey" }, paints: ["#7fa3a8", "#d2cbb8", "#c77f5a", "#8ea08c", "#5c7f95", "#d9b56a"], cloths: ["#e2dccb", "#b9d0cf", "#d08a5a"], lamp: "#fff0d0",
    grain: { finish: "salt", tone: "#eee4d8", bright: 0.78, repose: 38, lies: 0.55, grows: 0.35, low: 1.2 }, bed: "saltpan",
    weather: { rust: 1, bleach: 1.35, blast: 0.35, stain: [0.42, 0.21, 0.10], young: 0.7, water: 0, frost: 0 },
    build: { pitch: 4, floor: 0.6, awning: 1.4, posts: ["pipe", "pole"], weights: true }, air: { haze: 0.006, color: "#b9bab6", mood: "day" } },
];
export const style = (id: string) => styles.find((s) => s.id === id) ?? styles[0];

/** One finish: colour, relief and occlusion-roughness-metal. */
export type Finish = THREE.MeshStandardMaterial;
export type FinishBook = Map<string, Finish>;
/** Read a `finishes` piece: one mesh per finish, named by its material. */
export function readFinishes(scene: THREE.Object3D): FinishBook {
  const book: FinishBook = new Map();
  scene.traverse((o) => { const mesh = o as THREE.Mesh; if (mesh.isMesh) for (const m of [mesh.material].flat()) book.set(m.name, m as Finish); });
  return book;
}
