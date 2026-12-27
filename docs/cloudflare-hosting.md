# Hosting the game on Cloudflare too

GitHub Pages stays the main address: https://ahui88.github.io/tower-defense-together/. Cloudflare is an optional second address, in Jon's account, that serves the same build. Neither depends on the other.

This is only the game's files. The server that connects two players is separate; see [`relay-setup.md`](relay-setup.md).

## Publish by hand

From the project folder, signed in to the Cloudflare account that should host it:

```
npm install
npm run deploy:cloudflare
```

The first time, `npx wrangler@4 login` opens the browser to sign in. The command prints the address, like `https://tower-defense-together.YOUR-NAME.workers.dev`.

## Publish by itself on every push to `main`

`.github/workflows/deploy-cloudflare.yml` does this once two secrets exist. Until then it skips itself and nothing fails.

1. In Cloudflare, open **Account API tokens**, choose **Create Token**, and pick the **Edit Cloudflare Workers** permissions. Limit it to the one account.
2. In this repository on GitHub, open **Settings → Secrets and variables → Actions** and add:
   - `CLOUDFLARE_API_TOKEN`: the token
   - `CLOUDFLARE_ACCOUNT_ID`: the account's ID, from the Cloudflare dashboard
3. Merge something to `main`, or run **Deploy to Cloudflare** from the **Actions** tab.

Never put the token in a file or a chat.

## When the relay goes online

The relay only answers websites it knows. Add the Cloudflare address to `ALLOWED_ORIGINS` in `relay/wrangler.jsonc`, without a slash at the end, or **Play with a friend** won't connect from there.

## Turning it off

Delete the `tower-defense-together` Worker in Cloudflare and the two secrets on GitHub. GitHub Pages is not affected.
