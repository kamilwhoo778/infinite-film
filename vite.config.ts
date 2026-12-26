import { defineConfig } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { VitePWA } from "vite-plugin-pwa";
export default defineConfig({
  plugins: [
    svelte(),
    VitePWA({
      registerType: "prompt",
      injectRegister: false,
      manifest: {
        name: "Infinite Film",
        short_name: "Film",
        id: "/",
        start_url: "/app",
        scope: "/",
        display: "standalone",
        theme_color: "#f2f2f7",
        background_color: "#f2f2f7",
        icons: [
          { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
        ],
      },
      workbox: {
        maximumFileSizeToCacheInBytes: 4000000,
        globPatterns: ["**/*.{js,css,html,png,webp,svg,json}"],
        // Showcase media is large and only needed online; the app works without it.
        globIgnores: ["**/showcase/**", "**/og.jpg"],
      },
    }),
  ],
});
