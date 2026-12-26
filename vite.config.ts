import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { defineConfig } from "vite";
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

// `npm run build`        -> normal build in dist/ (for GitHub Pages)
// `npm run build:single` -> one self-contained index.html in dist-single/
export default defineConfig(({ mode }) => {
  const single = mode === "single";
  return {
    base: "./",
    define: { __VERSION__: JSON.stringify(rulesVersion()) },
    plugins: single ? [viteSingleFile()] : [],
    build: { outDir: single ? "dist-single" : "dist", chunkSizeWarningLimit: 8000 },
  };
});
