import { createServer, type Plugin } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { render } from "svelte/server";

/** Puts the finished landing page into index.html, so it reads without scripts. */
export function prerender(): Plugin {
  return {
    name: "prerender-landing",
    apply: "build",
    transformIndexHtml: {
      order: "post",
      async handler(html, { path }) {
        if (path !== "/index.html") return html;
        const server = await createServer({
          configFile: false,
          plugins: [svelte()],
          server: { middlewareMode: true, hmr: false, ws: false },
          appType: "custom",
          logLevel: "error",
          optimizeDeps: { noDiscovery: true, include: [] },
        });
        try {
          const root = await server.ssrLoadModule("/src/Root.svelte");
          const { body } = render(root.default);
          return html.replace(
            '<div id="app"></div>',
            () => `<div id="app">${body}</div>`,
          );
        } finally {
          await server.close();
        }
      },
    },
  };
}
