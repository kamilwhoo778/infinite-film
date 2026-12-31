// Rests the landing at each section (and halfway through any section taller than the window)
// with wheel scrolling, waits for snapping and reveals to settle, then fails if any visible
// heading or label is cut by the window top (or hidden under the fixed nav) or the window bottom.
// Also fails on console errors, page errors and failed requests.
// Env: ORIGIN, OUT_DIR, MOTION ("reduce" or "no-preference"), WIDTH, HEIGHT, SHOTS ("1" saves one
// screenshot per section rest).
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const origin = process.env.ORIGIN || "http://127.0.0.1:4173";
const out = path.resolve(process.env.OUT_DIR || "rest");
const motion = process.env.MOTION || "no-preference";
const width = Number(process.env.WIDTH || 1440);
const height = Number(process.env.HEIGHT || 900);
const shots = process.env.SHOTS === "1";
fs.mkdirSync(out, { recursive: true });

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: motion, deviceScaleFactor: 1 });
const tab = await ctx.newPage();
const errors = [];
tab.on("console", (m) => m.type() === "error" && errors.push(`console: ${m.text()}`));
tab.on("pageerror", (e) => errors.push(`page: ${e.message}`));
tab.on("requestfailed", (r) => errors.push(`request: ${r.url()} ${r.failure()?.errorText}`));

await tab.goto(origin + "/", { waitUntil: "networkidle", timeout: 30000 });
await tab.waitForTimeout(1200);
const box = ".landing";
const scrollTop = () => tab.$eval(box, (el) => el.scrollTop);

// Rest points: each section's top, plus the middle of any section taller than the window.
const stops = await tab.$eval(box, (el) => {
  const max = el.scrollHeight - el.clientHeight;
  const list = [];
  for (const s of el.querySelectorAll(":scope > header, :scope > section")) {
    list.push({ name: s.id || s.tagName.toLowerCase(), at: Math.min(s.offsetTop, max), shot: true });
    if (s.offsetHeight > el.clientHeight * 1.2) {
      list.push({ name: `${s.id}-mid`, at: Math.min(Math.round(s.offsetTop + (s.offsetHeight - el.clientHeight) / 2), max), shot: false });
    }
  }
  list.push({ name: "end", at: max, shot: false });
  return list;
});

const check = () =>
  tab.$eval(box, (el) => {
    const vh = el.clientHeight;
    const vw = el.clientWidth;
    const nav = el.querySelector(":scope > nav");
    const navBottom = nav ? nav.getBoundingClientRect().bottom : 0;
    const bad = [];
    const sel = "h1, h2, h3, .lp-eye, .lp-cap, .lp-edge, .lp-lede, dt, button, .lp-cta, a";
    for (const n of el.querySelectorAll(sel)) {
      if (n.closest("nav, .lp-rail")) continue;
      if (!n.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      const r = n.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) continue;
      if (r.right <= 0 || r.left >= vw || r.bottom <= 0 || r.top >= vh) continue;
      const cut = [];
      if (r.top < navBottom - 1) cut.push(`top ${Math.round(r.top)} < nav ${Math.round(navBottom)}`);
      if (r.bottom > vh + 1) cut.push(`bottom ${Math.round(r.bottom)} > ${vh}`);
      if (cut.length) bad.push(`${n.tagName.toLowerCase()}.${n.className || ""} "${(n.textContent || "").trim().slice(0, 40)}" ${cut.join(", ")}`);
    }
    return bad;
  });

await tab.mouse.move(width / 2, height / 2);
const tag = `${motion} ${width}x${height}`;
for (const stop of stops) {
  const dir = (await scrollTop()) < stop.at ? 1 : -1;
  for (let n = 0; n < 400; n++) {
    const now = await scrollTop();
    if (dir > 0 ? now >= stop.at - 4 : now <= stop.at + 4) break;
    await tab.mouse.wheel(0, 120 * dir);
    await tab.waitForTimeout(16);
  }
  // Let any snap and the reveal transitions settle, then measure where the page rests.
  await tab.waitForTimeout(1500);
  const rest = await scrollTop();
  const bad = await check();
  console.log(`${tag} ${stop.name}: rest ${rest}px (aimed ${stop.at}), ${bad.length} cut`);
  for (const b of bad) errors.push(`${tag} ${stop.name} @${rest}px: ${b}`);
  if (shots && stop.shot) await tab.screenshot({ path: path.join(out, `${stop.name}.png`) });
}
await browser.close();
for (const e of errors) console.log(`::error::${e}`);
if (errors.length) process.exit(1);
