# Setting up the relay

GitHub Pages only hands out files, so it can't connect two players. The relay does that: a small program on Cloudflare that passes "build here" and "sell that" between friends. It stores nothing after a match and never sees more than the name you type.

**Cost:** Cloudflare's free plan is enough. It allows 100,000 requests and 13,000 GB-seconds a day, which is about 28 hours of matches a day by our estimate. Over the limit, online play stops until midnight UTC; nothing is charged. ([Pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/), checked 2026-12-25)

## Steps (Anthony, once)

1. Make a free account at https://dash.cloudflare.com/sign-up. No card is needed for the free plan.
2. Open **Workers & Pages**, then **Create application**, then **Get started** next to **Import a repository**.
3. Connect GitHub and allow access to **only** `tower-defense-together`. Choose that repository.
4. Fill in:
   - **Project name:** `tower-defense-relay` (it has to match exactly)
   - **Build command:** leave empty
   - **Deploy command:** `npx wrangler deploy`
   - **Root directory** (may be under advanced settings): `relay`
5. **Save and Deploy**. After a minute you get an address like `tower-defense-relay.YOUR-NAME.workers.dev`. Open it: it should say "The relay is running."
6. Send Claude that address. It goes into `src/config/online.ts`, and the **Play with a friend** button appears.

From then on, every push updates the relay too. A relay update ends matches that are being played at that moment.

## Limits to know
- The match lives in the relay's memory. If both players lose their connection at once, it can be gone.
- Both players need the same version of the game. After an update, reload the page.

## Trying it on your own computer
Run `npm run relay` and `npm run dev`, then open `http://localhost:5173/?relay=local` in two windows.
