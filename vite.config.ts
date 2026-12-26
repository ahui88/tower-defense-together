import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { defineConfig, type Plugin } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

/**
 * A fingerprint of everything that decides how a match plays out. Two friends need the same one;
 * a change to the looks alone doesn't lock anybody out.
 */
function rulesVersion(): string {
  const hash = createHash("sha256");
  for (const folder of ["src/config", "src/sim", "src/net"]) {
    for (const file of readdirSync(folder).sort()) {
      if (/^(?!.*\.test\.).*\.ts$/.test(file) && file !== "online.ts") hash.update(readFileSync(`${folder}/${file}`));
    }
  }
  return hash.digest("hex").slice(0, 16);
}

/** Puts the models into the page itself, for the build that is a single file. */
function packModels(): Plugin {
  return {
    name: "pack-models",
    transformIndexHtml: () => [{
      tag: "meta",
      injectTo: "head",
      attrs: { name: "claude:search", content: "A playable preview of a fantasy tower defense game. Build stone keeps with archers, gun bastions and mages of fire, ice or lightning beside a winding river, or raise your own stone maze, train the knight who guards the crystal, and stop ten waves of masked raiders, hounds, trolls, carrion birds and their Warlord. Four kinds of light, from bright day to night." },
    }, {
      tag: "script",
      injectTo: "head-prepend",
      children: `window.PACKED_MODELS=${JSON.stringify(Object.fromEntries(readdirSync("public/models").map((name) =>
        [name, readFileSync(`public/models/${name}`).toString("base64")])))}`,
    }],
  };
}

// `npm run build`        -> normal build in dist/ (for GitHub Pages)
// `npm run build:single` -> one self-contained index.html in dist-single/
export default defineConfig(({ mode }) => {
  const single = mode === "single";
  return {
    base: "./",
    define: { __VERSION__: JSON.stringify(rulesVersion()) },
    publicDir: single ? false : "public",
    plugins: single ? [viteSingleFile(), packModels()] : [],
    build: { outDir: single ? "dist-single" : "dist", chunkSizeWarningLimit: 8000 },
  };
});
