import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, normalizePath, type Plugin } from "vite";

// heic-to/csp embeds a blob worker. The desktop policy allows scripts from the
// app only, so bundle the package's worker with its CSP decoder as a local file.
function photoWorker(): Plugin {
  const entry = createRequire(import.meta.url).resolve("heic-to/csp");
  const source = resolve(dirname(entry), "../../src");
  const index = normalizePath(resolve(source, "index.js"));
  const worker = normalizePath(resolve(source, "worker.js"));
  return {
    name: "local-photo-worker",
    enforce: "pre",
    resolveId(id) {
      return id === "heic-to/csp" ? index : undefined;
    },
    load(id) {
      if (id === worker) {
        return readFileSync(worker, "utf8").replace(
          "LIB_HEIF_PATH",
          '"./lib/libheif-without-unsafe-eval.js"',
        );
      }
      if (id !== index) return undefined;
      const original = readFileSync(index, "utf8");
      const local = original.replace(
        /const workerFileContent = WORKER_FILE_CONTENT[\s\S]*?new Worker\(URL\.createObjectURL\(workerBlob\)\)/u,
        "worker = new PhotoWorker()",
      );
      if (local === original) throw new Error("Unknown heic-to worker entry");
      return 'import PhotoWorker from "./worker.js?worker";\n' + local;
    },
  };
}

export default defineConfig({
  root: "src/renderer",
  // The app serves the page from applycalm://app/, so every asset path stays relative.
  base: "./",
  plugins: [react(), tailwindcss(), photoWorker()],
  worker: { plugins: () => [photoWorker()] },
  optimizeDeps: { exclude: ["heic-to/csp"] },
  build: {
    outDir: "../../dist/app/renderer",
    emptyOutDir: true,
    // Electron's Chromium runs the page, and main.tsx awaits at its top level.
    target: "esnext",
    // The page's policy loads fonts and images from the app's own files only, never data: URIs.
    assetsInlineLimit: 0,
  },
});
