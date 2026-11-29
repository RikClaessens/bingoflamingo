import { defineConfig } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [tailwindcss(), tanstackStart({ spa: { enabled: true } }), react()],
  resolve: { alias: { "@": new URL("./src", import.meta.url).pathname } },
  server: process.env.BINGO_API_URL
    ? { proxy: { "/api": { target: process.env.BINGO_API_URL, changeOrigin: true } } }
    : undefined,
});
