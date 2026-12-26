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
        theme_color: "#fbfbfd",
        icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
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
