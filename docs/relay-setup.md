# Setting up the relay

GitHub Pages only hands out files, so it can't connect two players. The relay does that: a small program on Cloudflare that passes "build here" and "sell that" between friends. It stores nothing after a match and never sees more than the name you type.

**Cost:** Cloudflare's free plan is enough. It allows 100,000 requests and 13,000 GB-seconds a day, which is about 28 hours of matches a day by our estimate. Over the limit, online play stops until midnight UTC; nothing is charged. ([Pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/), checked 2026-12-25)

## Where it runs

In Jon's Cloudflare account, at `wss://tower-defense-relay.semperninjai.workers.dev`. Opened in a browser as https, it says "The relay is running." The game finds it through `src/config/online.ts`.

The **Deploy to Cloudflare** workflow updates it on a push to `main`, with the same two secrets as the second address (`docs/cloudflare-hosting.md`). A relay update ends the matches being played at that moment, so the workflow first compares the code with what the running relay reports at `/build`, and leaves it alone when nothing changed. The relay contains `src/config/` too, so changing a tower's price also updates it.

**Moving it to another account:** change the two secrets, push, and put the new address in `src/config/online.ts`.

## Limits to know
- The match lives in the relay's memory. If both players lose their connection at once, it can be gone.
- Both players need the same version of the game. After an update, reload the page.

## Trying it on your own computer
Run `npm run relay` and `npm run dev`, then open `http://localhost:5173/?relay=local` in two windows.
