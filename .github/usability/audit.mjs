// Usability audit of the Infinite Film editor (USABILITY.md). Drives BASE, by default `vite preview`.
import { chromium } from "playwright-core";
import fs from "node:fs";

const BASE = process.env.BASE ?? "http://localhost:4173";
const OUT = process.env.OUT ?? "usability-out/shots/";
const DATA = process.env.DATA ?? "usability-out/";
const PHOTO = process.env.PHOTO ?? ".github/usability/test.jpg";
const VIDEO = process.env.VIDEO ?? ".github/usability/test.mp4";
/** Screenshots at one size only (owner, 2026-12-31): the rest are measured. */
const SHOTS = (process.env.SHOTS ?? "d1440").split(",");
fs.mkdirSync(DATA, { recursive: true });
fs.mkdirSync(OUT, { recursive: true });
const only = process.argv[2];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const IPAD = "Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";

const CONFIGS = [
  { id: "d1440", touch: false, opts: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 } },
  { id: "d1920", touch: false, opts: { viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 } },
  { id: "t768", touch: true, opts: { viewport: { width: 768, height: 1024 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: IPAD } },
  { id: "t1024", touch: true, opts: { viewport: { width: 1024, height: 1366 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, userAgent: IPAD } },
  { id: "p390", touch: true, safe: { top: 47, bottom: 34, left: 0, right: 0 }, opts: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: IPHONE } },
  { id: "p360", touch: true, opts: { viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: ANDROID } },
];

// Runs in the page. Measures every visible control in the current state.
function measure() {
  const vw = innerWidth, vh = innerHeight;
  const SEL = "button, a[href], input:not([type=hidden]), select, textarea, [role=radio], [role=tab], [role=button], [role=slider], summary";
  const vis = (e) => {
    if (e.hidden || e.closest("[hidden]")) return false;
    const r = e.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    if (e.checkVisibility && !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
    const d = e.closest("dialog"); if (d && !d.open) return false;
    // inert / pointer-events none
    if (getComputedStyle(e).pointerEvents === "none") return false;
    return true;
  };
  const name = (e) => (e.getAttribute("aria-label") || e.textContent || e.value || e.title || e.className || e.tagName).toString().replace(/\s+/g, " ").trim().slice(0, 40);
  const R = (r) => ({ x: Math.round(r.left * 10) / 10, y: Math.round(r.top * 10) / 10, w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10 });
  const els = [...document.querySelectorAll(SEL)].filter(vis);
  const scroller = (el) => { for (let a = el.parentElement; a; a = a.parentElement) { const s = getComputedStyle(a); if (/(auto|scroll)/.test(s.overflowX + s.overflowY)) return a; } return null; };
  const out = els.map((e, i) => {
    const r = e.getBoundingClientRect();
    const cs = getComputedStyle(e);
    const o = { i, tag: e.tagName.toLowerCase(), type: e.type || "", cls: (e.className?.baseVal ?? e.className ?? "").toString().slice(0, 40), name: name(e), box: R(r), disabled: !!e.disabled, issues: [] };
    // hit test at centre
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    if (cx >= 0 && cy >= 0 && cx < vw && cy < vh) {
      const top = document.elementFromPoint(cx, cy);
      if (top && !e.contains(top) && !top.contains(e) && !(e.labels && [...e.labels].some((l) => l.contains(top)))) o.issues.push({ k: "covered", by: (top.className?.baseVal ?? top.className ?? top.tagName).toString().slice(0, 40) + " " + (top.getAttribute("aria-label") || top.textContent || "").trim().slice(0, 30) });
    }
    // viewport
    const sc = scroller(e);
    const off = r.left < -1 || r.top < -1 || r.right > vw + 1 || r.bottom > vh + 1;
    if (off) o.issues.push({ k: sc ? "offscreen-in-scroller" : "offscreen", px: { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right - vw), b: Math.round(r.bottom - vh) } });
    // own overflow (text clipped by the control itself)
    if (e.scrollWidth > e.clientWidth + 1 && /(hidden|clip)/.test(cs.overflowX)) o.issues.push({ k: "clip-x", sw: e.scrollWidth, cw: e.clientWidth });
    if (e.scrollHeight > e.clientHeight + 1 && /(hidden|clip)/.test(cs.overflowY)) o.issues.push({ k: "clip-y", sh: e.scrollHeight, ch: e.clientHeight });
    if (cs.textOverflow === "ellipsis" && e.scrollWidth > e.clientWidth + 1) o.issues.push({ k: "ellipsis" });
    // text and icons inside: do they stay in the control box, and in clipping ancestors
    const parts = [];
    const tw = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
    for (let n; (n = tw.nextNode());) if (n.textContent.trim()) { const rg = document.createRange(); rg.selectNodeContents(n); const b = rg.getBoundingClientRect(); if (b.width) parts.push({ what: "text:" + n.textContent.trim().slice(0, 20), b, el: n.parentElement }); }
    e.querySelectorAll("svg, img, canvas, i, output").forEach((s) => { const b = s.getBoundingClientRect(); if (b.width) parts.push({ what: s.tagName.toLowerCase() + (s.className?.baseVal ? "." + s.className.baseVal : ""), b, el: s }); });
    for (const p of parts) {
      const b = p.b; const d = Math.max(r.left - b.left, b.right - r.right, r.top - b.top, b.bottom - r.bottom);
      if (d > 1) o.issues.push({ k: "content-outside", what: p.what, px: Math.round(d * 10) / 10 });
      // inner clipping ancestors between part and control
      for (let a = p.el; a && a !== e.parentElement; a = a.parentElement) {
        const s = getComputedStyle(a);
        if (a !== p.el && /(hidden|clip)/.test(s.overflowX + s.overflowY)) {
          const ar = a.getBoundingClientRect(); const dd = Math.max(ar.left - b.left, b.right - ar.right, ar.top - b.top, b.bottom - ar.bottom);
          if (dd > 1) { o.issues.push({ k: "content-clipped", what: p.what, by: a.tagName.toLowerCase() + "." + a.className, px: Math.round(dd * 10) / 10 }); break; }
        }
        if (a === e) break;
      }
    }
    // clipped by an ancestor that is not a scroller
    for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) {
      const s = getComputedStyle(a);
      if (/(hidden|clip)/.test(s.overflowX + s.overflowY) && !/(auto|scroll)/.test(s.overflowX + s.overflowY)) {
        const ar = a.getBoundingClientRect(); const dd = Math.max(ar.left - r.left, r.right - ar.right, ar.top - r.top, r.bottom - ar.bottom);
        if (dd > 1) { o.issues.push({ k: "clipped-by-parent", by: a.tagName.toLowerCase() + "." + (a.className?.baseVal ?? a.className), px: Math.round(dd * 10) / 10 }); break; }
      }
    }
    if (sc && sc !== document.scrollingElement) { const sr = sc.getBoundingClientRect(); o.scroller = (sc.className || sc.tagName).toString().slice(0, 30); o.inScrollerView = r.left >= sr.left - 1 && r.right <= sr.right + 1 && r.top >= sr.top - 1 && r.bottom <= sr.bottom + 1; }
    o.font = cs.fontSize;
    return o;
  });
  // neighbour gaps (skip nested pairs and the photo hit area)
  const big = (o) => o.cls.includes("target") || o.box.w * o.box.h > vw * vh * 0.25;
  for (const a of out) {
    let best = null;
    for (const b of out) {
      if (a === b || big(a) || big(b)) continue;
      const ea = els[a.i], eb = els[b.i];
      if (ea.contains(eb) || eb.contains(ea)) continue;
      if (ea.labels && [...ea.labels].some((l) => l.contains(eb))) continue;
      const A = a.box, B = b.box;
      const dx = Math.max(0, Math.max(A.x, B.x) - Math.min(A.x + A.w, B.x + B.w));
      const dy = Math.max(0, Math.max(A.y, B.y) - Math.min(A.y + A.h, B.y + B.h));
      const g = dx && dy ? Math.hypot(dx, dy) : dx || dy;
      const ox = Math.min(A.x + A.w, B.x + B.w) - Math.max(A.x, B.x), oy = Math.min(A.y + A.h, B.y + B.h) - Math.max(A.y, B.y);
      const overlap = ox > 1 && oy > 1;
      const v = overlap ? -Math.min(ox, oy) : g;
      if (!best || v < best.v) best = { v: Math.round(v * 10) / 10, to: b.name, toCls: b.cls };
    }
    a.nearest = best;
  }
  const de = document.documentElement;
  const page = { vw, vh, docScrollW: de.scrollWidth, docClientW: de.clientWidth, docScrollH: de.scrollHeight, bodyScrollW: document.body.scrollWidth, title: document.querySelector("header h1")?.innerText.replace(/\n/g, " / "), touchClass: !!document.querySelector(".editor.touch") };
  // safe area: where do the bottom toolbar and the top bar sit
  const tools = document.querySelector(".tools"), bar = document.querySelector("header.bar");
  if (tools) page.toolsBox = R(tools.getBoundingClientRect());
  if (bar) page.barBox = R(bar.getBoundingClientRect());
  const btns = [...document.querySelectorAll(".tools button, header.bar button")].filter(vis).map((e) => R(e.getBoundingClientRect()));
  page.lowestControlBottom = btns.length ? Math.max(...btns.map((b) => b.y + b.h)) : null;
  page.highestControlTop = btns.length ? Math.min(...btns.map((b) => b.y)) : null;
  // slider rows: label/output text clipping
  page.sliderRows = [...document.querySelectorAll(".slider")].filter((e) => e.getBoundingClientRect().width > 0).map((e) => ({ w: e.getBoundingClientRect().width, sw: e.scrollWidth, cw: e.clientWidth, txt: e.innerText.replace(/\s+/g, " ").slice(0, 30) }));
  // any non-control element whose text overflows its box with overflow hidden
  page.textClips = [...document.querySelectorAll("h1, h2, h3, p, span, small, output, label, li")].filter((e) => { const r = e.getBoundingClientRect(); if (!r.width || !vis2(e)) return false; const s = getComputedStyle(e); return (e.scrollWidth > e.clientWidth + 1 && /(hidden|clip)/.test(s.overflowX)) || (s.textOverflow === "ellipsis" && e.scrollWidth > e.clientWidth); }).map((e) => ({ el: e.tagName.toLowerCase() + "." + e.className, txt: e.textContent.trim().slice(0, 40), sw: e.scrollWidth, cw: e.clientWidth }));
  function vis2(e) { return e.checkVisibility ? e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) : true; }
  return { page, controls: out };
}

async function run(cfg, browser) {
  const ctx = await browser.newContext({ ...cfg.opts, acceptDownloads: true, colorScheme: "dark" });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  const cdp = await ctx.newCDPSession(page);
  const res = { cfg: cfg.id, states: [], log: [] };
  const L = (...a) => { const s = a.join(" "); res.log.push(s); console.log(cfg.id, s); };
  page.on("pageerror", (e) => L("PAGEERROR", e.message));
  page.on("console", (m) => { if (m.type() === "error") L("CONSOLE", m.text().slice(0, 200)); });
  if (cfg.safe) {
    try { await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: cfg.safe }); L("safe-area override ok", JSON.stringify(cfg.safe)); }
    catch (e) { L("safe-area override FAILED", e.message.split("\n")[0]); }
  }
  let n = 0;
  const snap = async (state) => {
    n++; const file = `${OUT}${cfg.id}-${String(n).padStart(2, "0")}-${state}.png`;
    try { if (SHOTS.includes(cfg.id)) await page.screenshot({ path: file }); } catch (e) { L("shotfail", state, e.message.split("\n")[0]); }
    try { const m = await page.evaluate(measure); res.states.push({ state, shot: file, ...m }); } catch (e) { L("measurefail", state, e.message.split("\n")[0]); }
  };
  const step = async (label, fn) => { try { await fn(); } catch (e) { L("SKIP", label, e.message.split("\n")[0]); } };
  const title = async () => (await page.locator("header h1").innerText().catch(() => "")).replace(/\n/g, " / ");
  const swipe = async (x0, y0, x1, y1, steps = 12, ms = 260) => {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: x0, y: y0 }] });
    for (let i = 1; i <= steps; i++) { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x0 + ((x1 - x0) * i) / steps, y: y0 + ((y1 - y0) * i) / steps }] }); await wait(ms / steps); }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  };
  const mdrag = async (x0, y0, x1, y1) => { await page.mouse.move(x0, y0); await page.mouse.down(); for (let i = 1; i <= 12; i++) { await page.mouse.move(x0 + ((x1 - x0) * i) / 12, y0 + ((y1 - y0) * i) / 12); await wait(20); } await page.mouse.up(); };
  const tapEl = async (loc) => { if (cfg.touch) await loc.tap(); else await loc.click(); };
  const next = async (dir = 1) => {
    if (cfg.touch) { const b = await page.locator(".stage").boundingBox(); const cy = b.y + b.height * 0.45; await swipe(b.x + b.width * (dir > 0 ? 0.8 : 0.2), cy, b.x + b.width * (dir > 0 ? 0.2 : 0.8), cy); }
    else { await page.locator(".stage .target").focus().catch(() => {}); await page.evaluate(() => document.activeElement?.blur()); await page.keyboard.press(dir > 0 ? "ArrowRight" : "ArrowLeft"); }
    await wait(1600);
  };
  const pane = async (label) => { const seg = page.locator(cfg.touch ? ".mob .segmented button" : ".desk .segmented button").filter({ hasText: label }).first(); if (!(await seg.isVisible().catch(() => false))) { const any = page.locator(".segmented button:visible").filter({ hasText: label }).first(); await tapEl(any); } else await tapEl(seg); await wait(700); };

  // ---- Photo
  await page.goto(BASE + "/app", { waitUntil: "networkidle" }); await wait(1200);
  L("safe-area env top/bottom", await page.evaluate(() => { const d = document.createElement("div"); d.style.cssText = "position:fixed;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)"; document.body.append(d); const s = getComputedStyle(d); const v = s.paddingTop + "/" + s.paddingBottom; d.remove(); return v; }));
  await snap("empty");
  await step("open photo", async () => {
    const fc = page.waitForEvent("filechooser"); await tapEl(page.getByRole("button", { name: "Choose Photo" })); (await fc).setFiles(PHOTO);
    await page.waitForSelector(".stage:not(.empty)", { timeout: 30000 }); await wait(3500);
  });
  L("title after open", await title());
  await snap("photo-film");
  await step("pick look from strip", async () => { const s = page.locator(".sheet-strip .shot:visible"); L("strip looks", await s.count()); await tapEl(s.nth(2)); await wait(1500); L("title after pick", await title()); });
  await snap("look-picked");
  await step("swipe next/prev", async () => { const t0 = await title(); await next(1); const t1 = await title(); await next(-1); const t2 = await title(); L("next:", t0, "->", t1, "prev ->", t2); });
  await snap("after-swipe");
  // Adjust
  await step("adjust pane", async () => { await pane("Adjust"); });
  await snap("adjust");
  await step("sliders", async () => {
    if (cfg.touch) {
      const dials = page.locator(".dials button:visible"); const k = await dials.count(); L("dials", k);
      for (let i = 0; i < k; i++) {
        await dials.nth(i).tap(); await wait(300);
        const r = page.locator(".slider.inline input[type=range]"); const b = await r.boundingBox();
        await swipe(b.x + b.width * 0.5, b.y + b.height / 2, b.x + b.width * 0.8, b.y + b.height / 2, 8, 200); await wait(500);
        L("dial", i, (await dials.nth(i).innerText()).replace(/\n/g, " "), "value", await r.inputValue());
        if (i === 0) await snap("slider-moved");
      }
      // double tap reset
      const r = page.locator(".slider.inline input[type=range]"); const b = await r.boundingBox();
      await r.dblclick({ position: { x: b.width / 2, y: b.height / 2 } }).catch(() => {}); await wait(300); L("after dblclick value", await r.inputValue());
    } else {
      const rs = page.locator("aside .card input[type=range]:visible"); const k = await rs.count(); L("ranges", k);
      for (let i = 0; i < k; i++) { const b = await rs.nth(i).boundingBox(); await mdrag(b.x + b.width / 2, b.y + b.height / 2, b.x + b.width * 0.8, b.y + b.height / 2); await wait(400); L("range", i, await rs.nth(i).getAttribute("aria-valuetext")); }
      await snap("sliders-moved");
      await rs.nth(0).dblclick(); await wait(300); L("after dblclick strength", await rs.nth(0).getAttribute("aria-valuetext"));
      await rs.nth(1).focus(); await page.keyboard.press("ArrowRight"); L("arrow key on exposure", await rs.nth(1).getAttribute("aria-valuetext"));
    }
  });
  // Border / shape
  await step("border pane", async () => { await pane("Border"); });
  await snap("border");
  await step("borders", async () => { const s = page.locator(".film-choices button:visible"); const k = await s.count(); L("borders", k); for (let i = 0; i < k; i++) { await tapEl(s.nth(i)); await wait(900); } await snap("border-instant"); await tapEl(s.nth(0)); await wait(600); });
  for (const lab of ["4:5", "1:1", "9:16", "Cinema"]) {
    await step("shape " + lab, async () => { await tapEl(page.locator(".shape-choices button:visible").filter({ hasText: lab }).first()); await wait(1200); await snap("shape-" + lab.replace(":", "x")); });
  }
  await step("position crop", async () => {
    const b = page.getByRole("button", { name: /Position Crop/ }).filter({ visible: true }).first(); await tapEl(b); await wait(1200); await snap("position-crop");
    const done = page.getByRole("button", { name: /^(Done|Apply|Crop)$/ }).filter({ visible: true }).first();
    if (await done.isVisible().catch(() => false)) { await tapEl(done); } else { await page.keyboard.press("Escape"); }
    await wait(800);
  });
  await step("shape original", async () => { await tapEl(page.locator(".shape-choices button:visible").filter({ hasText: "Original" }).first()); await wait(800); });
  // Before, zoom
  await step("before", async () => {
    const b = await page.locator("button.compare").boundingBox();
    if (cfg.touch) { await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: b.x + b.width / 2, y: b.y + b.height / 2 }] }); await wait(700); await snap("before-held"); await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); }
    else { await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await wait(700); await snap("before-held"); await page.mouse.up(); }
    await wait(500);
  });
  await step("zoom", async () => { await tapEl(page.locator("button.zoom-btn")); await wait(2000); await snap("zoom"); await tapEl(page.locator("button.loupe-done")); await wait(800); });
  await step("fold", async () => { if (!(await page.locator("button.fold").isVisible())) { L("fold hidden here"); return; } await tapEl(page.locator("button.fold")); await wait(700); await snap("folded"); await tapEl(page.locator("button.fold")); await wait(700); });
  // Save looks
  await step("heart x3", async () => { await pane("Film"); for (let i = 0; i < 3; i++) { await tapEl(page.locator("button.like")); await wait(500); await next(1); } L("saved button", await page.locator('button[aria-label^="Saved looks"]').getAttribute("aria-label")); });
  await snap("hearted");
  await step("saved", async () => {
    await tapEl(page.locator('button[aria-label^="Saved looks"]')); await wait(900); await snap("saved");
    const row = page.locator("dialog.sheet .row-swipe").first(); const rb = await row.boundingBox();
    if (cfg.touch) { await swipe(rb.x + rb.width * 0.85, rb.y + rb.height / 2, rb.x + rb.width * 0.35, rb.y + rb.height / 2, 10, 250); await wait(700); await snap("saved-swiped"); }
    else { await tapEl(page.locator("dialog.sheet header button").filter({ hasText: "Edit" })); await wait(600); await snap("saved-edit-desk"); await tapEl(page.locator("dialog.sheet .remove").first()); await wait(600); L("after Edit remove", await page.locator('button[aria-label^="Saved looks"]').getAttribute("aria-label")); await tapEl(page.locator("dialog.sheet header button").filter({ hasText: "Done" }).first()); await wait(400); }
    const del = page.locator("dialog.sheet .swipe-delete");
    if (await del.isVisible().catch(() => false)) { await tapEl(del); await wait(700); L("after delete", await page.locator('button[aria-label^="Saved looks"]').getAttribute("aria-label")); } else L("no swipe-delete button after swipe");
    await tapEl(page.locator("dialog.sheet header button").filter({ hasText: "Edit" })); await wait(600); await snap("saved-edit");
    await tapEl(page.locator("dialog.sheet header button").filter({ hasText: "Done" }).first()); await wait(400);
    await tapEl(page.locator("dialog.sheet .use").first()); await wait(1500); L("title after use saved", await title(), "dialog open", await page.locator("dialog.sheet").evaluate((d) => d.open));
    if (await page.locator("dialog.sheet").evaluate((d) => d.open)) await page.keyboard.press("Escape");
    await wait(500);
  });
  // Export
  await step("export photo", async () => {
    const dl = page.waitForEvent("download", { timeout: 20000 }).catch(() => null);
    await tapEl(page.locator("button.save")); await wait(2500); await snap("export-sheet");
    const save = page.locator(".export button.filled"); if (await save.isVisible().catch(() => false)) { await tapEl(save); await wait(1500); }
    const d = await dl; L("download", d ? d.suggestedFilename() : "none");
    await tapEl(page.locator(".export button.plain").filter({ hasText: "Done" })).catch(() => {}); await wait(600);
  });
  // Desktop shortcuts
  if (!cfg.touch) {
    await step("shortcuts", async () => {
      await page.evaluate(() => document.activeElement?.blur());
      const t = async (k, label) => { const a = await title(); await page.keyboard.press(k); await wait(1500); const b = await title(); L("key", label, JSON.stringify(a), "->", JSON.stringify(b)); };
      await t("ArrowRight", "ArrowRight"); await t("ArrowLeft", "ArrowLeft"); await t("Space", "Space"); await t("r", "R"); await t("Control+z", "Ctrl+Z");
      const s0 = await page.locator('button[aria-label^="Saved looks"]').getAttribute("aria-label").catch(() => "none"); await page.keyboard.press("l"); await wait(500); L("key L saved", s0, "->", await page.locator('button[aria-label^="Saved looks"]').getAttribute("aria-label").catch(() => "none"));
      await page.keyboard.down("b"); await wait(600); L("key B holding class", await page.locator("button.compare").getAttribute("class")); await page.keyboard.up("b");
      await page.keyboard.press("z"); await wait(1500); L("key Z loupe", await page.locator(".loupe").isVisible()); await page.keyboard.press("Escape"); await wait(600); L("Esc loupe", await page.locator(".loupe").isVisible());
      await page.keyboard.press("s"); await wait(2500); L("key S export sheet", await page.locator(".export").isVisible()); await snap("key-s");
      await page.locator(".export button.plain").filter({ hasText: "Done" }).click().catch(() => {}); await wait(500);
      const fc = page.waitForEvent("filechooser", { timeout: 3000 }).then(() => true).catch(() => false); await page.keyboard.press("Control+o"); L("Ctrl+O chooser", await fc);
      // a slider focused: do arrows move the slider rather than the look?
      await pane("Adjust"); const r = page.locator("aside .card input[type=range]:visible").first(); await r.focus(); const a = await title(); await page.keyboard.press("ArrowRight"); await wait(800); L("ArrowRight with slider focus: title same?", a === (await title()));
      // focus ring visible on a button
      await page.evaluate(() => document.activeElement?.blur()); await page.keyboard.press("Tab"); await page.keyboard.press("Tab"); await snap("focus-tab2");
      L("focused", await page.evaluate(() => { const e = document.activeElement; const s = getComputedStyle(e); return (e.getAttribute("aria-label") || e.textContent.trim()).slice(0, 30) + " outline=" + s.outlineStyle + " " + s.outlineWidth + " shadow=" + s.boxShadow.slice(0, 40); }));
    });
  }
  // ---- Video
  await step("open video", async () => {
    await page.goto(BASE + "/app", { waitUntil: "networkidle" }); await wait(1000);
    const fc = page.waitForEvent("filechooser"); await tapEl(page.getByRole("button", { name: "Choose Video" })); (await fc).setFiles(VIDEO);
    await page.waitForSelector(".stage:not(.empty)", { timeout: 30000 }); await wait(4000);
  });
  L("video title", await title());
  await snap("video-film");
  await step("video next", async () => { await next(1); });
  await step("video border", async () => { await pane("Border"); await snap("video-border"); await tapEl(page.locator(".shape-choices button:visible").filter({ hasText: "9:16" }).first()); await wait(1200); await snap("video-9x16"); });
  await step("video adjust", async () => { await pane("Adjust"); await snap("video-adjust"); });
  await step("video export", async () => {
    const b = page.locator("button.save"); L("export disabled", await b.isDisabled());
    await tapEl(b); await wait(2500); await snap("video-export");
    const c = page.locator(".export button.tinted"); if (await c.isVisible().catch(() => false)) { await tapEl(c); await wait(1500); L("cancelled export"); }
    await page.locator(".export button.plain").filter({ hasText: "Done" }).click({ timeout: 15000 }).catch(() => {});
  });
  await ctx.close();
  fs.writeFileSync(`${DATA}results-${cfg.id}.json`, JSON.stringify(res, null, 1));
}

const browser = await chromium.launch({
  executablePath: process.env.CHROME ?? "/usr/bin/google-chrome",
  headless: true,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--disable-dev-shm-usage", "--js-flags=--max-old-space-size=256"],
});
try {
  for (const c of CONFIGS) { if (only && !only.split(",").includes(c.id)) continue; try { await run(c, browser); } catch (e) { console.log(c.id, "RUNFAIL", e.message.split("\n")[0]); } }
} finally { await browser.close(); }
