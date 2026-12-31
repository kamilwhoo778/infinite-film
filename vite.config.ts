import { defineConfig } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { VitePWA } from "vite-plugin-pwa";
import { prerender } from "./prerender";
export default defineConfig({
  build: {
    // The landing page and the editor each have their own page.
    rollupOptions: { input: ["index.html", "app.html"] },
  },
  plugins: [
    svelte(),
    prerender(),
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
        theme_color: "#f7f2ea",
        background_color: "#f7f2ea",
        icons: [
          { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
        ],
      },
      workbox: {
        maximumFileSizeToCacheInBytes: 4000000,
        globPatterns: ["**/*.{js,css,html,png,webp,svg,json}"],
        // Showcase media is large and only needed online; the app works without it.
        // The editor's page answers for a sample's address too.
        ignoreURLParametersMatching: [/^utm_/, /^fbclid$/, /^sample$/],
        globIgnores: ["**/showcase/**", "**/og.jpg"],
      },
    }),
  ],
});
