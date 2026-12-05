import { defineConfig } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  cacheDir: process.env.BINGO_VITE_CACHE ?? "node_modules/.vite",
  plugins: [tailwindcss(), tanstackStart({ spa: { enabled: true } }), react()],
  resolve: { alias: { "@": new URL("./src", import.meta.url).pathname } },
  server: {
    proxy: {
      "/api": { target: process.env.BINGO_API_URL ?? "http://127.0.0.1:8787", changeOrigin: true },
      "/socket": { target: process.env.BINGO_API_URL ?? "http://127.0.0.1:8787", ws: true },
    },
  },
});
