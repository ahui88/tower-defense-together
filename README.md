# Tower Defense Together *(working title)*

A co-op tower defense in the browser, in the spirit of the Warcraft III custom maps. Defend a fixed maze, or take the open field where your towers are the maze. Play alone or with a friend.

**Play:** https://ahui88.github.io/tower-defense-together/ (also on [Cloudflare](https://tower-defense-together.semperninjai.workers.dev))

**Now:** Milestone 1. Three maps, ten waves, plain shapes, and two players online once the [relay is set up](docs/relay-setup.md). See the [Game Design Document](docs/game-design-document.md) for the plan.

## Controls

| Do this | With |
|---|---|
| Pick a tower | `1` `2` `3` |
| Place it, or drag for a whole wall | Left mouse |
| Put it away | Right mouse or `Esc` |
| Upgrade or sell the tower you clicked | `U` / `X` |
| Call the next wave | `Space` |
| Double speed, pause | `F`, `P` |
| Look around, zoom | `W` `A` `S` `D`, wheel |

On a phone: pick a tower, tap a spot, tap again to build.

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

**Change a number:** everything is in `src/config/gameData.ts`. Then run `npm run balance` to see what it did.

| Folder | What's inside |
|---|---|
| `src/sim/` | The rules, without a picture. Must give the same result on every computer |
| `src/bots/` | Scripted players |
| `src/net/`, `relay/` | Playing together: turns, reconnecting, and the server that connects friends |
| `src/view/` | Camera, models and drawing |
| `src/ui/` | Buttons, numbers and placing towers |

How we work: [`CLAUDE.md`](CLAUDE.md).
