import process from "node:process";
import react from "@vitejs/plugin-react";
import { viteStaticCopy } from "vite-plugin-static-copy";
import { defineConfig } from "vitest/config";

const host = process.env.TAURI_DEV_HOST;
const pdfjsAssets = ["cmaps", "standard_fonts", "wasm", "iccs"];

export default defineConfig({
  plugins: [
    react(),
    viteStaticCopy({
      targets: pdfjsAssets.map((dir) => ({
        src: `node_modules/pdfjs-dist/${dir}/*`,
        dest: `pdfjs/${dir}`,
      })),
    }),
  ],
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host ? { protocol: "ws", host, port: 1421 } : undefined,
    watch: { ignored: ["**/src-tauri/**"] },
  },
  envPrefix: ["VITE_", "TAURI_ENV_"],
  build: {
    target: ["es2022", "chrome110", "safari16"],
  },
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
  },
});
