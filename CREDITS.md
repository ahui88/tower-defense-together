# Credits and licenses

Every third-party asset gets a line here in the same commit that adds it. All shapes and textures are made by code, the ones in `public/models/` by our own Blender scripts in `art/`, except these:

| Asset | Where it comes from |
|---|---|
| The archer: `art/archer/`, `public/models/archer*` | The figure and its picture were generated on 2026-12-27 with [Tripo Studio](https://studio.tripo3d.ai) (an AI model maker) from Jon's own character sheet, on Jon's account. `original.glb` is the detailed figure as Tripo made it. The bow, the arrow, the long cape, the skeleton and the poses are ours, made in Blender |
| The mages: `art/mage/`, `public/models/robed*`, and the pictures `novice`, `pyro`, `cryo` and `stormer` | The figure and its picture were generated on 2026-12-27 with Tripo Studio from Jon's own character sheet, on Jon's account. `original.glb` is the detailed figure as Tripo made it. The staff, the skeleton, the poses and the four color versions are ours |
| The elf mage: `art/elf-mage/`, `public/models/elf-mage*` | The figure and its picture were generated on 2026-12-27 with Tripo Studio from Jon's own character sheet, on Jon's account. `original.glb` is the detailed figure as Tripo made it. The staff, the skeleton, the poses and the skin color are ours |
| The Warden: `art/warden/`, `public/models/knight*` | The figure and its picture were generated on 2026-12-28 with Tripo Studio from Jon's own character sheet, on Jon's account. `original.glb` is the detailed figure as Tripo made it. The greatsword, the cape, the skeleton and the poses are ours, made in Blender |
| Stand-ins for the Huntress, Runekeeper and Captain: `public/models/huntress*`, `runekeeper*`, `captain*` | Made on 2026-12-31 by `art/build_heroes.py` from the archer, the elf mage and the Warden listed here, with other colors, new steps and a banner of our own | Same as the figures they come from |
| The gunner: `art/gunner/`, `public/models/cannoneer*` | The figure and its picture were generated on 2026-12-28 with Tripo Studio from Jon's own character sheet, on Jon's account. `original.glb` is the detailed figure as Tripo made it. The lighting pole, the skeleton and the poses are ours, made in Blender |
| The Walker: `art/walker/`, `public/models/raider*` | The figure and its picture were generated on 2026-12-28 with Tripo Studio from Jon's own character sheet, on Jon's account. `original.glb` is the detailed figure as Tripo made it. The cleaver, the shield, the skeleton and the walk are ours, made in Blender |
| The Runner: `art/runner/`, `public/models/runner*` | The figure and its picture were generated on 2026-12-28 with Tripo Studio from Jon's own character sheet, on Jon's account. `original.glb` is the detailed figure as Tripo made it, with a smoother belly. The skeleton and the gallop are ours, made in Blender |
| The Treasure hound and the relic icons: `public/models/treasure.webp`, `src/ui/relicIcons.ts` | The hound is the Runner's figure, its picture recolored in gold by Claude on 2026-12-31. The icons are our own line drawings |
| The Saboteur, the army's gear and the weather icons: `public/models/saboteur.webp`, `src/view/gear.ts`, `src/ui/weatherIcons.ts` | The Saboteur is the Walker's figure, its picture recolored by Claude on 2026-12-31. Cloaks, shields and icons are our own, made in code |
| The scroll of the tower menu and its icons: `src/ui/scroll/`, `src/ui/towerIcons.ts` | Our own drawings, written as SVG by Claude on 2027-01-02. The look follows a picture Jon made with Gemini; nothing of the picture itself is in the game |
| The Brute: `art/brute/`, `public/models/brute*` | The figure and its picture were generated on 2026-12-28 with Tripo Studio from Jon's own character sheet, on Jon's account. `original.glb` is the detailed figure as Tripo made it. The club, the skeleton and the walk are ours, made in Blender |
| The Flyer: `art/flyer/`, `public/models/flyer*` | The figure and its picture were generated on 2026-12-28 with Tripo Studio from Jon's own character sheet, on Jon's account. `original.glb` is the detailed figure as Tripo made it. The skeleton and the flight are ours, made in Blender |
| The Warlord: `art/warlord/`, `public/models/warlord*` | The figure and its picture were generated on 2026-12-28 with Tripo Studio from Jon's own character sheet, on Jon's account. `original.glb` is the detailed figure as Tripo made it. The mace, the banners, the skeleton and the walk are ours, made in Blender |
| The splash logo: `art/splash/`, `src/ui/splash-logo.webp` | The head is from Jon's own character sheet, supplied on 2026-12-30, enlarged with [Real-ESRGAN](https://github.com/xinntao/Real-ESRGAN) (BSD-3-Clause). The cutout and the colored rings are ours. The letters are [Lilita One](https://fonts.google.com/specimen/Lilita+One) by Juan Montoreano (SIL Open Font License 1.1), as a picture; the font file isn't in the game |
| The rock of the riverbanks: `art/ground/`, `public/models/riverbank*` | Our own recipe, written on 2026-12-27 for [Patina](https://github.com/Kim2091/patina-toolset) (Apache-2.0), which makes textures from formulas, without photos or an image generator. What it makes belongs to whoever makes it, and nothing of Patina itself is in the game |

Libraries:

| Library | License |
|---|---|
| [Babylon.js](https://github.com/BabylonJS/Babylon.js) | Apache-2.0 |
| [Vite](https://vite.dev) | MIT |
| [vite-plugin-singlefile](https://github.com/richardtallent/vite-plugin-singlefile) | MIT |
