# Wasteland kit

A world after the collapse, built from what was left. Rust runs where the water ran, sand lies where the wind dropped it, and every shelter stands on its own posts.

![The outpost in low sun](docs/outpost.jpg)

**[Open the showcase](https://moritzbrantner.github.io/wasteland-kit/)**. Change the wind, the age and the style of everything below in the browser, and download any piece as GLB.

## What it does

| System | What you can rely on |
| --- | --- |
| **Decay by cause** (`field`, `edges`, `decay`) | Water runs down from iron, carries rust and stands in trays. Sun reaches the open side and fades it. Wind scours the foot of what faces it. All of it comes from the shape, the sun and the wind. One age control moves from new to ruined. The same sums age a model from elsewhere. |
| **Drifts** (`drift`, `land`) | Wind carries grain and drops it before walls and in their lee. No bank is steeper than the grain can hold. No grain is lost: what lies there is what lay there, plus what blew in, less what blew out. |
| **Buildings from a pile** (`scrap`, `crew`, `build`, `hold`) | Huts, towers, walls, gates and container houses use only what the pile holds. Each part touches what carries it, and each lashing, weld and bolt is a joint in the sums. Take a part away and what it held comes down. A person walks through every door. |
| **Wrecks** (`body`, `wreck`) | Four vehicles from outlines and numbers. Take them apart in an order that works, burn them, press them or bury them. Each part has a weight, a place and what must come off before it. |
| **Machines** (`machines`) | An oil pump, two wind rotors, a water still and a sail wagon. Rods keep their length, belts keep their ratio, wheels turn as far as they roll. Each is a function of time. |

## Four wastelands

![The same yard in four wastelands](docs/styles.jpg)

**Dustbowl** is dry wind and red sand. **Ironfrost** is a frozen works with steep roofs and ice at the eaves. In the **drowned quarter** all stands on legs or floats on drums. The **salt pan** is a sea that dried up, and the light takes all colour. A style is one entry in `src/styles.ts`. It says what things are made of, what the weather brings and how people build.

## Use the pieces

Download the archive of the [latest release](https://github.com/moritzbrantner/wasteland-kit/releases/latest). `kit.json` lists every piece with its levels of detail, bounds, collision, clips, licence and origin. Files are glTF 2.0 in metres with Y up. They need no extension. The textures are JPG files beside the models.

- Each made piece is one material with colour, normal and occlusion-roughness-metal pictures. Glass, ice, lamps and embers are plain materials beside it.
- Most pieces have three levels. The second serves from 14 metres and is off by at most 10 millimetres, the third from 40 metres and is off by at most 30. Each has its own smaller pictures. The skyline has two levels, the second from 220 metres. Collision shapes are off by at most four centimetres where they are a mesh.
- **Wrecks** list their parts in `data.parts` with weight, place, state and what must come off first. The `loot-` pieces are the parts themselves.
- **Buildings** list their doors, places for lamps and what they were built from. The collision of each is a mesh of its parts, so the inside can be walked. Gates carry the clip `open`.
- **Machines** carry the clip `run`, which repeats without a jump. `data` holds ratios, stroke and power.
- **`find-` pieces** are sourced models from Poly Haven. **`finishes-` pieces** hold the photographed materials of one style.

## Use the code

```sh
bun add "git+https://github.com/moritzbrantner/wasteland-kit.git#<commit>" three
```

```ts
import { hut } from "wasteland-kit/build";
import { Look } from "wasteland-kit/decay";
import { weather } from "wasteland-kit/field";
import { readFinishes, style } from "wasteland-kit/styles";
import { dress, plainYard } from "wasteland-kit/yard";

const here = style("dustbowl");
const home = hut(plainYard(here), { seed: 3 });
const field = weather(home.object, { wind: 20 });
const look = new Look({ style: here, book: readFinishes(finishes), field, age: { age: 0.6, grain: 0.5 } });
scene.add(dress(home.object, look));
look.set({ age: 0.9 });
```

`finishes` is the scene of a `finishes-dustbowl` piece. Without a book the parts wear plain colours. `home.hold()` returns the load on every joint, and `home.without([4])` shows what falls when part 4 is gone.

## Add to it

- **A style**: add an entry to `styles` in `src/styles.ts` and its photographs to `scripts/finishes.py`. All buildings, wrecks and machines take it from there.
- **A building**: write a function in `src/build.ts` that takes parts from the pile and lays them down with a `Crew`. The tests in `test/buildings.ts` run for every entry of `buildings`.
- **A piece as a file**: add it to `scripts/pieces.ts` and run `bun scripts/bake.ts <key>`.

```sh
bun install
bun run check          # types, the built kit, and all tests
bunx asset-kit all     # kit, page, pictures and archive in dist/
bunx asset-kit serve
```

## Limits

- The files are baked at one age and one wind. To change the age while a game runs, use the code. It needs WebGL 2 or an engine to which you port the shader.
- Baked pictures of buildings and wrecks have 85 to 200 pixels a metre. That is right for a player who walks past. It is too coarse for a door handle that fills the screen.
- Rust eats holes through sheet in the live shader only. In the files the sheet is whole.
- Parts are rigid. A sheet does not bend when its post falls.
- The pieces keep one shape for each seed in the list. For more variety call the systems with other seeds.

## The old release of the same name

asset-tooling has published a bundle that is also called `wasteland-kit`. It holds 112 pieces for the game Dustline, made to be seen from 15 to 150 metres, on one atlas. It stays where it is, asset-tooling owns it, and games go on pinning it there. This repository is a different kit with its own pieces and its own releases. No piece of the old one is in here.

## Credits

Code and made pieces are MIT. The finishes are made from [ambientCG](https://ambientcg.com) and [Poly Haven](https://polyhaven.com) photographs. The `find-` pieces are Poly Haven models, and each names its authors in `kit.json`. Both sites publish under CC0. The yard tools and the water began in [steampunk-kit](https://github.com/moritzbrantner/steampunk-kit), the haze in village-kit, both MIT. The page, export and checks come from [asset-kit-core](https://github.com/moritzbrantner/asset-kit-core).
