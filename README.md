# Tower Defense Together *(working title)*

A co-op tower defense in the browser, in the spirit of the Warcraft III custom maps. Defend a river, or take the open field and raise your own maze from cheap walls. Play alone or with a friend.

**Play:** https://ahui88.github.io/tower-defense-together/ (also on [Cloudflare](https://tdt.semperninjai.workers.dev))

**Now:** Milestone 1. Three maps, ten waves, and two players online through a [relay](docs/relay-setup.md). See the [Game Design Document](docs/game-design-document.md) for the plan.

## Controls

| Do this | With |
|---|---|
| Pick a tower | `1` `2` `3`, and `4` for walls on the open field |
| Place it, or drag for a whole wall | Left mouse |
| Put it away | Right mouse or `Esc` |
| Upgrade or sell the tower you clicked | `U` / `X` |
| Choose: a Mage's element at level 2, a Bolt's arrows at level 4 | `Q` / `E` / `R` |
| Turn the wall you clicked into a Bolt, Cannon or Mage | `Q` / `E` / `R` |
| Send your hero to guard another spot | Click them, then the ground, with the left mouse |
| Deselect your hero or a tower | Right mouse or `Esc` |
| Train him | `T` |
| Call the next wave | `Space` |
| Your hero's power: press, then pick the spot | `C` |
| Choose a relic after waves 2, 5 and 8 | `1` `2` `3`, or `Esc` to put it off |
| Send your hero to a tower a saboteur has silenced | Click the red sign, or `H` |
| Speed (1×, 2×, 3×), pause | `F`, `P` |
| Look around, zoom | `W` `A` `S` `D`, wheel |

On a phone: pick a tower, tap a spot, tap again to build. Tap your hero, then a spot, to move them. For their power, tap its button, a spot, and the spot again.

## Work on it

Needs [Node.js](https://nodejs.org) 22 or newer.

| Command | What it does |
|---|---|
| `npm install` | First time only |
| `npm run dev` | Runs the game with live reload |
| `npm test` | Tests the rules; also runs before every deploy |
| `npm run balance` | Scripted players play whole matches and print how far they get |
| `npm run relay` | Runs the relay on your own computer; then open `/?relay=local` in two windows |
| `npm run build` | Builds what GitHub Pages serves, into `dist/` |
| `npm run deploy:cloudflare` | Publishes the same build to [Cloudflare, the optional second address](docs/cloudflare-hosting.md) |

**`main` is the live site.** Every push to it is tested and then published within a few minutes. So work on a branch and open a pull request:

```
git checkout -b my-change
git push -u origin my-change
```

**Change a number:** everything is in `src/config/gameData.ts`. Then run `npm run balance` to see what it did.

| Folder | What's inside |
|---|---|
| `src/sim/` | The rules, without a picture. Must give the same result on every computer |
| `src/bots/` | Scripted players |
| `src/net/`, `relay/` | Playing together: turns, reconnecting, and the server that connects friends |
| `art/` | Python scripts that model the towers, people and enemies in Blender (`pip install bpy`) and write them to `public/models/`. `art/ground/` holds texture recipes for [Patina](https://github.com/Kim2091/patina-toolset) |
| `src/view/` | Camera, models and drawing |
| `src/ui/` | Buttons, numbers and placing towers |

How we work: [`CLAUDE.md`](CLAUDE.md).
