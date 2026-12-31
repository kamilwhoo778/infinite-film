// One scroll gesture moves one section. Checks, at one window size and motion setting, that a
// single wheel notch, a trackpad-like swipe (many small wheel events), PageDown, PageUp, Space,
// ArrowDown and ArrowUp each land exactly on the next (or previous) section's top, and that a
// section taller than the window (the pinned Looks roll) scrolls through inside, then hands on.
// Env: ORIGIN, MOTION ("reduce" or "no-preference"), WIDTH, HEIGHT.
import { chromium } from "playwright";

const origin = process.env.ORIGIN || "http://127.0.0.1:4173";
const motion = process.env.MOTION || "no-preference";
const width = Number(process.env.WIDTH || 1440);
const height = Number(process.env.HEIGHT || 900);
const tag = `${motion} ${width}x${height}`;

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: motion, deviceScaleFactor: 1 });
const tab = await ctx.newPage();
const errors = [];
tab.on("console", (m) => m.type() === "error" && errors.push(`console: ${m.text()}`));
tab.on("pageerror", (e) => errors.push(`page: ${e.message}`));

await tab.goto(origin + "/", { waitUntil: "networkidle", timeout: 30000 });
await tab.waitForTimeout(1200);
const box = ".landing";
const y = () => tab.$eval(box, (el) => Math.round(el.scrollTop));
const parts = await tab.$eval(box, (el) =>
  [...el.querySelectorAll(":scope > header, :scope > section")].map((s) => ({
    id: s.id,
    top: s.offsetTop,
    end: Math.max(s.offsetTop, s.offsetTop + s.offsetHeight - el.clientHeight),
  })),
);
const max = await tab.$eval(box, (el) => el.scrollHeight - el.clientHeight);
const at = (id) => parts.find((p) => p.id === id);
console.log(`${tag} sections ${parts.map((p) => `${p.id}@${p.top}${p.end > p.top ? `-${p.end}` : ""}`).join(" ")}, max ${max}`);

const settle = () => tab.waitForTimeout(motion === "reduce" ? 500 : 1400);
const jump = async (top) => {
  await tab.$eval(box, (el, t) => el.scrollTo({ top: t, behavior: "instant" }), top);
  await settle();
};
await tab.mouse.move(width / 2, height / 2);
const notch = async (dir) => {
  await tab.mouse.wheel(0, 100 * dir);
  await settle();
};
const swipe = async (dir) => {
  // A trackpad swipe: a burst of small deltas that tails off, like momentum.
  for (const d of [4, 10, 18, 24, 24, 20, 16, 12, 9, 7, 5, 4, 3, 2, 2, 1, 1]) {
    await tab.mouse.wheel(0, d * dir);
    await tab.waitForTimeout(16);
  }
  await settle();
};
const key = async (k) => {
  await tab.keyboard.press(k);
  await settle();
};
const expect = async (what, from, want) => {
  await jump(from);
  const start = await y();
  await what.run();
  const got = await y();
  const ok = Math.abs(got - want) <= 2;
  console.log(`${tag} ${what.name} from ${start}: ${got} (want ${want}) ${ok ? "ok" : "FAIL"}`);
  if (!ok) errors.push(`${tag} ${what.name} from ${start} rested at ${got}, want ${want}`);
};
const ops = {
  notchDown: { name: "wheel notch down", run: () => notch(1) },
  notchUp: { name: "wheel notch up", run: () => notch(-1) },
  swipeDown: { name: "swipe down", run: () => swipe(1) },
  swipeUp: { name: "swipe up", run: () => swipe(-1) },
  pgDown: { name: "PageDown", run: () => key("PageDown") },
  pgUp: { name: "PageUp", run: () => key("PageUp") },
  space: { name: "Space", run: () => key("Space") },
  down: { name: "ArrowDown", run: () => key("ArrowDown") },
  up: { name: "ArrowUp", run: () => key("ArrowUp") },
};

// Section to section, both ways, for every input. The Looks roll is entered at its top and
// left from its end (where the pinned scene has finished).
const pairs = [];
for (let i = 0; i + 1 < parts.length; i++) {
  pairs.push({ downFrom: parts[i].end, downTo: parts[i + 1].top, upFrom: parts[i + 1].top, upTo: parts[i].end });
}
for (const p of pairs) {
  for (const op of [ops.notchDown, ops.swipeDown, ops.pgDown, ops.space, ops.down]) await expect(op, p.downFrom, Math.min(p.downTo, max));
  for (const op of [ops.notchUp, ops.swipeUp, ops.pgUp, ops.up]) await expect(op, Math.min(p.upFrom, max), p.upTo);
}

// Inside a section taller than the window: wheel notches move through it (the scene scrubs) and
// never rest past its end short of the next section, then the page hands on to the next top.
for (let i = 0; i < parts.length; i++) {
  const p = parts[i];
  if (p.end <= p.top + 2) continue;
  const next = parts[i + 1]?.top ?? max;
  await jump(p.top);
  let last = await y();
  let steps = 0;
  for (; steps < 80 && last < next - 2; steps++) {
    await notch(1);
    const now = await y();
    if (now <= last) errors.push(`${tag} inside ${p.id}: notch did not move (${last} -> ${now})`);
    if (now > p.end + 2 && Math.abs(now - next) > 2) errors.push(`${tag} inside ${p.id}: rested at ${now}, between its end ${p.end} and the next top ${next}`);
    if (now <= last) break;
    last = now;
  }
  console.log(`${tag} through ${p.id}: ${steps} notches, ended at ${last} (next top ${next})`);
  if (Math.abs(last - next) > 2) errors.push(`${tag} through ${p.id}: ended at ${last}, want ${next}`);
}

await browser.close();
for (const e of errors) console.log(`::error::${e}`);
if (errors.length) process.exit(1);
