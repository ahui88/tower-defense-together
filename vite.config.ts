import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

// `npm run build`        -> normal build in dist/ (for GitHub Pages)
// `npm run build:single` -> one self-contained index.html in dist-single/
export default defineConfig(({ mode }) => {
  const single = mode === "single";
  return {
    base: "./",
    plugins: single ? [viteSingleFile()] : [],
    build: { outDir: single ? "dist-single" : "dist", chunkSizeWarningLimit: 8000 },
  };
});
