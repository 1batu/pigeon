import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { SITE } from "./app/src/site";

export default defineConfig({
  root: "app",
  // Göreli yollar: aynı derleme alt klasörde, kökte ve masaüstü uygulamasında açılır.
  base: "./",
  plugins: [react(), { name: "site", transformIndexHtml: (html) => html.replaceAll("%SITE%", SITE) }],
  build: { outDir: "../dist", emptyOutDir: true },
  server: { port: 5173, strictPort: true },
  clearScreen: false,
});
