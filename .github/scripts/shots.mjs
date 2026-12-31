// Serves the built site and takes screenshots at 1440x900, light and dark.
// Env: SITE_ROOT (folder to serve), PAGES (comma list of paths), OUT_DIR, FULL_PAGE ("true" for full height).
// SERVE_ONLY=true with PORT=<n> only serves the folder (used by usability.yml).
// Run by .github/workflows/shots.yml; needs the `playwright` package and its Chromium.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const root = path.resolve(process.env.SITE_ROOT || "dist");
const out = path.resolve(process.env.OUT_DIR || "shots");
const pages = (process.env.PAGES || "/,/app").split(",").map((s) => s.trim()).filter(Boolean);
const fullPage = process.env.FULL_PAGE === "true";
const sizes = [[1440, 900]];
const schemes = ["light", "dark"];
const types = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css",
  ".json": "application/json", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml",
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".avif": "image/avif",
  ".gif": "image/gif", ".ico": "image/x-icon", ".woff": "font/woff", ".woff2": "font/woff2", ".ttf": "font/ttf",
  ".mp4": "video/mp4", ".webm": "video/webm", ".wasm": "application/wasm", ".txt": "text/plain", ".md": "text/plain",
};

// Like Cloudflare Pages: exact file, then name.html, then folder/index.html, then /first-segment as an SPA (/app/x -> app.html).
function fileFor(urlPath) {
  const p = decodeURIComponent(urlPath.split("?")[0].split("#")[0]);
  const base = path.join(root, path.normalize(p));
  if (base !== root && !base.startsWith(root + path.sep)) return null;
  const isFile = (f) => fs.existsSync(f) && fs.statSync(f).isFile();
  for (const c of [base, base + ".html", path.join(base, "index.html")]) if (isFile(c)) return c;
  const seg = p.split("/").filter(Boolean)[0];
  if (seg && isFile(path.join(root, seg + ".html"))) return path.join(root, seg + ".html");
  return null;
}

const server = http.createServer((req, res) => {
  const f = fileFor(req.url || "/");
  if (!f) { res.writeHead(404); res.end("not found"); return; }
  res.writeHead(200, { "content-type": types[path.extname(f).toLowerCase()] || "application/octet-stream" });
  fs.createReadStream(f).pipe(res);
});
await new Promise((r) => server.listen(Number(process.env.PORT) || 0, "127.0.0.1", r));
const origin = `http://127.0.0.1:${server.address().port}`;
if (process.env.SERVE_ONLY === "true") { console.log("serving", root, "at", origin); await new Promise(() => {}); }
fs.mkdirSync(out, { recursive: true });

const browser = await chromium.launch();
let failed = 0;
for (const page of pages) {
  const slug = page.replace(/^\/+|\/+$/g, "").replace(/[^a-z0-9]+/gi, "-") || "landing";
  for (const [width, height] of sizes) for (const colorScheme of schemes) {
    const name = `${slug}-${width}x${height}-${colorScheme}.png`;
    const ctx = await browser.newContext({ viewport: { width, height }, colorScheme, deviceScaleFactor: 1 });
    const tab = await ctx.newPage();
    try {
      await tab.goto(origin + page, { waitUntil: "networkidle", timeout: 30000 });
      await tab.waitForTimeout(1500); // let entrance motion settle
      await tab.screenshot({ path: path.join(out, name), fullPage });
      console.log("ok", name);
    } catch (e) {
      failed++;
      console.log(`::error::${name}: ${e.message.split("\n")[0]}`);
    }
    await ctx.close();
  }
}
await browser.close();
server.close();
process.exit(failed ? 1 : 0);
