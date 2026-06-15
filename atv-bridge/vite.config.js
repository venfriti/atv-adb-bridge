import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

/**
 * Dev: Vite serves the UI on 5173 with HMR and proxies /api (REST) and /ws
 * (WebSocket) to the Express bridge on 3000 — so the same fetch/WS URLs work
 * in dev and prod without code changes.
 * Prod: `vite build` emits dist/, which Express serves directly (no Vite).
 */
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/api": "http://localhost:3000",
      "/ws": { target: "ws://localhost:3000", ws: true },
    },
  },
  build: { outDir: "dist" },
});
