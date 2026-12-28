# Wasteland kit

- `src/` holds the systems. No system may import from `site/`. Everything is deterministic from its seed, and every motion is a function of time.
- A building part must be held. Add it through `Crew`, which makes the joint at the contact, and run `bun test test/build-dustbowl.test.ts`. The tests ask the solver whether the building stands, whether joints touch what they join, and whether a person walks through the door.
- Never paint decay by hand. Give a part a role (`paint`, `zinc`, `timber`...). `field.ts` finds where water runs and stands, where sun and open sky reach, and `decay.ts` turns that into looks. A new material needs a line in `responses`.
- A node that moves needs a name that no role has, because meshes are named by their role. List it in `moving`.
- Land, skyline, water and dust carry `userData.guide`. Without it the stage measures them and moves the camera away. Set it after `age`.
- Haze goes through the `haze` of a scene. The stage clears any fog that a scene sets itself.
- `bun run check`, then `bunx asset-kit all`. Look at the pictures in all four wastelands: `bunx asset-kit shots build --query style=drowned`.
- `scripts/finishes.py`, `scripts/props.ts` and `scripts/parts.ts` make the raw material (`parts-v<N>`). `scripts/bake.ts` turns the list in `scripts/pieces.ts` into files (`pieces-v<N>`). CI does not bake. After a change in a system, bake again, publish a new release and pin it in `kit.sources.ts`. Never replace a published archive.
- The bake draws one piece after the other with one browser and needs about 1.5 GB. Do not run several at once. It goes on where it was stopped. `--missing` keeps pieces that older code made.
- Coarse levels are thinned before they are unwrapped (`scripts/thin.ts`). The seams of a finished atlas would hold every corner in place.
- The old release `wasteland-kit` in asset-tooling is a different kit for a different game. Do not change it and do not copy from it.
