// Follow-up on phones: can scrolled content clear the floating toolbar, and does double-tap reset a slider.
import { chromium } from "playwright-core";
const OUT = process.env.OUT ?? "usability-out/shots/";
const SHOTS = (process.env.SHOTS ?? "d1440").split(",");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", headless: true, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-dev-shm-usage"] });
try {
  for (const [id, vp, ua, safe] of [["p360", { width: 360, height: 740 }, ANDROID, null], ["p390", { width: 390, height: 844 }, IPHONE, { top: 47, bottom: 34, left: 0, right: 0 }], ["t768", { width: 768, height: 1024 }, IPHONE.replace("iPhone", "iPad"), null]]) {
    const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: ua, colorScheme: "dark" });
    const page = await ctx.newPage(); page.setDefaultTimeout(8000);
    const cdp = await ctx.newCDPSession(page);
    if (safe) await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: safe }).catch(() => {});
    await page.goto("" + (process.env.BASE ?? "http://localhost:4173") + "/app", { waitUntil: "networkidle" }); await wait(800);
    const fc = page.waitForEvent("filechooser"); await page.getByRole("button", { name: "Choose Photo" }).tap(); (await fc).setFiles("" + (process.env.PHOTO ?? ".github/usability/test.jpg") + "");
    await page.waitForSelector(".stage:not(.empty)", { timeout: 30000 }); await wait(3000);
    const clear = async (label, sel) => {
      const r = await page.evaluate((sel) => {
        const t = document.querySelector(".tools").getBoundingClientRect();
        const els = [...document.querySelectorAll(sel)].filter((e) => e.getBoundingClientRect().width);
        if (!els.length) return "none";
        const last = els[els.length - 1];
        let s = last.parentElement; while (s && !/(auto|scroll)/.test(getComputedStyle(s).overflowY)) s = s.parentElement;
        if (s) s.scrollTop = s.scrollHeight;
        const b = last.getBoundingClientRect();
        const top = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
        return { scroller: s ? s.className.slice(0, 30) + " h=" + Math.round(s.clientHeight) + "/" + s.scrollHeight + " pb=" + getComputedStyle(s).paddingBottom : "none", lastBottom: Math.round(b.bottom), toolsTop: Math.round(t.top), hitOk: last.contains(top) };
      }, sel);
      await wait(400); if (SHOTS.includes(id)) await page.screenshot({ path: `${OUT}${id}-probe-${label}.png` });
      console.log(id, label, JSON.stringify(r));
    };
    await clear("film-scrolled", ".sheet-strip .shot");
    await page.locator(".mob .segmented button").filter({ hasText: "Adjust" }).tap(); await wait(600);
    await clear("adjust-scrolled", ".mob input[type=range]");
    // double-tap reset on the first range
    const r = page.locator(".mob input[type=range]").first(); await r.scrollIntoViewIfNeeded(); const b = await r.boundingBox();
    await page.touchscreen.tap(b.x + b.width * 0.3, b.y + b.height / 2); await wait(400); const v1 = await r.inputValue();
    await page.touchscreen.tap(b.x + b.width * 0.3, b.y + b.height / 2); await wait(80); await page.touchscreen.tap(b.x + b.width * 0.3, b.y + b.height / 2); await wait(500);
    console.log(id, "tap at 30% ->", v1, "then double-tap ->", await r.inputValue());
    await page.locator(".mob .segmented button").filter({ hasText: "Border" }).tap(); await wait(600);
    await page.locator(".shape-choices button:visible").filter({ hasText: "4:5" }).first().tap({ force: true }).catch((e) => console.log(id, "4:5 tap fail", e.message.split("\n")[0])); await wait(1200);
    await clear("border-scrolled", ".mob .shape-choices button, .mob button.plain");
    await ctx.close();
  }
} finally { await browser.close(); }
