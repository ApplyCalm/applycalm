import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  root: "src/renderer",
  // The app serves the page from applycalm://app/, so every asset path stays relative.
  base: "./",
  plugins: [react(), tailwindcss()],
  build: {
    outDir: "../../dist/app/renderer",
    emptyOutDir: true,
    // Electron's Chromium runs the page, and main.tsx awaits at its top level.
    target: "esnext",
    // The page's policy loads fonts and images from the app's own files only, never data: URIs.
    assetsInlineLimit: 0,
  },
});
