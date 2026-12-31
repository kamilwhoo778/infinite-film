// Scrolls the landing down to the end and back up at 1440x900, fails on any console error or page error,
// and saves a screenshot at each stop. Serves dist/ with shots.mjs (SERVE_ONLY) started by the workflow.
// Env: ORIGIN (served site), OUT_DIR, MOTION ("reduce" or "no-preference").
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const origin = process.env.ORIGIN || "http://127.0.0.1:4173";
const out = path.resolve(process.env.OUT_DIR || "scroll");
const motion = process.env.MOTION || "no-preference";
fs.mkdirSync(out, { recursive: true });

const browser = await chromium.launch();
const ctx = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  reducedMotion: motion,
  deviceScaleFactor: 1,
});
const tab = await ctx.newPage();
const errors = [];
tab.on("console", (m) => m.type() === "error" && errors.push(`console: ${m.text()}`));
tab.on("pageerror", (e) => errors.push(`page: ${e.message}`));
tab.on("requestfailed", (r) => errors.push(`request: ${r.url()} ${r.failure()?.errorText}`));

await tab.goto(origin + "/", { waitUntil: "networkidle", timeout: 30000 });
await tab.waitForTimeout(1200);
const box = ".landing";
const height = await tab.$eval(box, (el) => el.scrollHeight - el.clientHeight);
const stops = 12;
let shot = 0;
const take = async (dir) => {
  await tab.waitForTimeout(450);
  await tab.screenshot({ path: path.join(out, `${motion}-${String(shot++).padStart(2, "0")}-${dir}.png`) });
};
let deepest = 0;
// Wheel notches, like a person scrolling, so scroll-linked scenes run as they would. With
// mandatory snapping each notch is one gesture, so the page is given time to settle after it.
const gap = 700;
await tab.mouse.move(720, 450);
for (let i = 1; i <= stops; i++) {
  const target = Math.round((height * i) / stops);
  // Capped: proximity snapping may hold the page a little short of a stop.
  for (let n = 0; n < 200 && (await tab.$eval(box, (el) => el.scrollTop)) < target - 4; n++) {
    await tab.mouse.wheel(0, 120);
    await tab.waitForTimeout(gap);
  }
  deepest = Math.max(deepest, await tab.$eval(box, (el) => el.scrollTop));
  await take("down");
}
for (let i = stops - 1; i >= 0; i--) {
  const target = Math.round((height * i) / stops);
  for (let n = 0; n < 200 && (await tab.$eval(box, (el) => el.scrollTop)) > target + 4; n++) {
    await tab.mouse.wheel(0, -120);
    await tab.waitForTimeout(gap);
  }
  await take("up");
}
const top = await tab.$eval(box, (el) => el.scrollTop);
await browser.close();

console.log(`reached ${deepest} of ${height}px, back to ${top}px, ${shot} shots, ${errors.length} errors`);
if (deepest < height - 8) errors.push(`wheel scrolling stopped at ${deepest}px of ${height}px`);
for (const e of errors) console.log(`::error::${e}`);
if (errors.length || top > 4) process.exit(1);
