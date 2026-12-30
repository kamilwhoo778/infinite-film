# Review of `docs/redesign/SPEC.md`

Reviewer pass, report only. Base: `main` at `934cdbd`. I read the spec, all 26 shots, and the code it cites: `src/App.svelte`, `src/Landing.svelte`, `src/Saved.svelte`, `src/roll.ts`, `src/roll.test.ts`, `src/renderer.ts`, `src/editor.css`, `src/style.css`, `vite.config.ts`, `README.md`. Skills used: `web-animation-design` (durations, easing, frequency, reduced motion) and `bencium-innovative-ux-designer` (no direction is locked without the owner; accessibility and recoverability are fixed). Platform reference: Apple Human Interface Guidelines (tab bars, toolbars, sheets, sliders, keyboard shortcuts, layout).

Overall: the spec is careful and mostly right about the current app. Its weak points are the phone navigation model, a few shortcuts that cannot work in a browser, two animations that will fight the WebGL worker, an engagement idea that breaks the roll rules, and a build plan that is far too big for one pull request.

---

## 1. Wrong premises and claims the code or shots do not back

| # | Spec claim | What the code / shots show |
|---|---|---|
| 1.1 | Brief (not the spec) calls the app a "Lightroom preset generator" and asks about XMP export. | There is no XMP or Lightroom output. `grep -i "xmp\|lightroom\|crs:" src` finds nothing. The app renders the look itself and exports a tiled JPEG with EXIF kept, or an MP4/WebM. What must not break is the render/export pipeline and seed replay (`develop(seed)` in `src/engine.ts`, base-36 code in the filename). The spec correctly never mentions XMP; the owner should know the brief's premise is off. |
| 1.2 | Desktop bar has a "Saved" text link at right (`desktop-06`). | `src/Saved.svelte` renders a heart icon with a count, and only when `saved.list.length > 0`. `desktop-06-editor-film.png` shows no Saved control at all. |
| 1.3 | §5: "show the code in Saved so it can be shared". | Already done: `Saved.svelte` builds each row's detail from `shortCode(f.seed)`. Only `/app?look=` is new. |
| 1.4 | §2.1: "everything in the current `keyboard()` stays (←/→, ⌘Z, S, L, Esc)". | `keyboard()` also has **R** = New Roll and **Space / Enter** = next look (`App.svelte` ~1125–1170). The spec then makes Space-hold = Before, which collides with the existing Space = next. |
| 1.5 | Dead work: "`tilt()` posts on every mouse move". | True, and there is a second path the spec misses: `deviceorientation` → `orient()` → `send("tilt")` on phones and iPads (`App.svelte` 554, 1172), plus `onpointerleave` sends tilt. `renderer.ts:250` `still = true` ignores all of it. Remove all three, and drop the orientation listener. |
| 1.6 | Contact sheet judged from `desktop-06`. | That shot caught the sheet mid "develop" animation: Carmine is a flat brown tile, Ash and Porch are still orange. Visual judgements about the sheet rest on a transient frame. Re-shoot after the animation ends (~1.5 s). |
| 1.7 | Inspector "280 px" in the target, as if smaller than today. | Today it is `clamp(280px, 30vw, 360px)` (`editor.css:887`), so 360 px at 1440. Adding a 220 px sidebar on top of that is the real change; see 2.2. |
| 1.8 | Landing scroll paging is "the most non-native behaviour", so delete it. | Correct on platform grounds, but the owner asked for exactly this in PR #17 and #18 ("one swipe moves one screen"). The code comment says it copies apple.com product pages; those actually use normal scroll. This is an owner decision, not a reviewer or worker call. |
| 1.9 | §5 says Share → Infinite Film from Photos on **iOS** is "the single biggest return driver". | Step 9 of the same spec says iOS does not support share targets. That is right: Safari has no Web Share Target. The phone target audience is iOS, so the main return driver does nothing for them. |

Claims I checked and found correct: root size 15 px, `navigator.vibrate(8)`, horizontal-only swipe in `cardUp` (README is stale), `dx * 0.4` drag, 60 px commit, Shape opens `cropEditor` for photos, heart toast "Look saved", duplicate `.desk` / `.mob` Segmented, phone dials radio group, all animation durations in §4, landing reveal 700 ms, 900 ms paging lock, video plays only on tap, `browse()` already accepts photo and video so "Choose Video" can go.

---

## 2. Where the macOS / iOS target is not native

### 2.1 Target OS version is out of date

Today is December 2026. Current Apple platforms are iOS 26 and macOS 26 (Tahoe) with Liquid Glass: floating glass tab bar and toolbars, larger control radii, toolbar items grouped in glass capsules. The spec cites "macOS 14/15" and a classic edge-to-edge tab bar. Pick the target version on purpose. If the owner wants "feels like today's iPhone", the spec's bars, radii and materials need a second pass.

### 2.2 Desktop (≥ 1024 px)

- **Width alone is the wrong switch.** iPad landscape (1180, 1366 px) and touch Windows laptops pass `≥ 1024`. They would get 13 px type, 16 px slider knobs and 22 px push buttons, all below the 44 pt touch minimum. Gate the macOS density on `(pointer: fine) and (hover: hover)` as well as width; `touchDevice` in `App.svelte` already handles the iPad-with-trackpad case.
- **Three columns are too tight at small widths.** At 1024 px: 220 sidebar + 280 inspector leaves 524 px for the photo, before browser chrome. Photos and Lightroom collapse the sidebar on narrow windows. Default the sidebar closed below ~1280 px.
- **It is still a browser tab.** A "unified title bar" sits under Safari's or Chrome's own toolbar, so the user sees two bars. Call it Mac-like chrome, keep it 44–52 px, and do not imitate traffic lights or a window title.
- **Filmstrip costs photo height.** At 900 px tall, a 52 px toolbar plus a ~120 px strip shrinks the photo noticeably versus `desktop-06`. Twelve 88 px frames plus two buttons are ~1250 px, wider than the 940 px canvas, so the strip must scroll and hides part of the roll. The 3×4 sheet shows the whole roll at once, which is the product idea. Either keep a grid in the inspector on desktop, or show the strip at ~64 px with no labels and measure the photo size before and after.
- **Shortcuts that a browser will not give you.** ⌘1–⌘9 switch tabs in Safari and Chrome and cannot be reliably taken by a page. ⌘0 / ⌘+ are browser zoom; taking them breaks page zoom, an accessibility tool. Use plain keys inside the canvas (`Z` or `1` = actual size, `0` = fit, `Esc` = fit), as the app already does for S, L, R. ⌘S and ⌘O are fine with `preventDefault`.
- **Space hold = Before** conflicts with Space = next look (1.4) and with Space activating a focused button. Pick one meaning. Recommendation: keep Space = next (it is the current behaviour and the frequent action), use a held `B` or `\` for Before, and say it in the tooltip.
- **⌘Z means "previous look", not "undo".** After a slider drag, ⌘Z jumps to another film instead of undoing the slider. On a Mac that breaks the undo contract. Either make ⌘Z undo the last change of any kind, or label it "Previous Look" and drop ⌘Z.
- macOS sliders: fine. A centre tick for Exposure and Warmth is a good signifier. Keep the existing 5-unit snap to 100.

### 2.3 Phone (< 560 px)

- **A tab bar is the wrong pattern for this app.** HIG tab bars are for peer top-level sections. Here there is one task (develop a photo). "Rolls" is session-only and empty on every first visit. iOS Photos, VSCO and Darkroom hide tab bars while editing. In Safari (not installed as a PWA), a web tab bar also stacks on Safari's own bottom toolbar, giving two bars and a smaller photo. Recommendation: no tab bar. Develop is the only screen; Saved opens as a sheet from a nav bar button (heart with count); Rolls history waits until it persists across sessions.
- **"Photos" in the leading nav slot reads as Back.** On iOS the leading slot is the back button, and "Photos" there looks like "back to the Photos app". Put Open in the trailing slot as an icon (`photo.badge.plus`), with an accessible label.
- **Removing the dials is less native, not more.** iOS Photos edits one adjustment at a time with a scrubber so the photo stays visible. Five full sliders in a 45 % detent cover the photo and leave ~70 pt per row. Keep today's one-slider-plus-chooser pattern inside the sheet.
- **Bottom toolbar count is inconsistent.** The spec says "exactly three controls: Before, Heart, Save", then adds an Edit control (`slider.horizontal.3`) to the same toolbar. That is four. Say four, and size them: three 44 pt icon buttons and one filled Save.
- Sizes to fix in the tokens: iOS segmented control 32 pt tall, slider thumb 28 pt, sheet grabber 36×5 pt, nav bar 44 pt + large title 52 pt. The spec lists type sizes but not these.
- `env(safe-area-inset-*)` needs `viewport-fit=cover` in `app.html`; check it is set before relying on it.

### 2.4 Landing

- Light landing in light mode changes the brand's look (warm dark, amber). That is a visual direction change, and nothing is locked without the owner. Ask first.
- `scroll-snap-type: y proximity` must go on the `page` element (the landing scrolls a div, not the window), with `scroll-snap-align: start` on each section.

---

## 3. Buttons and animations

### 3.1 No real purpose, or wrong treatment

| Item | Problem | Recommendation |
|---|---|---|
| Renderer crossfade #5 "gate by reduced motion → cut" | Reduced motion is about movement, not fades. A 200 ms opacity crossfade is safe and tells the user the look changed. | Keep the fade under reduced motion; shorten to 150 ms if wanted. Same for P1's "crossfade 0 ms". |
| P4 sidebar slide via `grid-template-columns` | Animating columns resizes the canvas every frame, so the `ResizeObserver` sends a resize to the worker each frame: re-render storms and GPU memory pressure (see PR #15, lost graphics on iPad). | Resize once: slide the sidebar as an overlay with `transform`, then change the grid at the end. Or no animation. |
| P1 slide-off | There is one canvas. If it slides off while the worker draws the new look into it, the new look slides off too. | Slide a snapshot (the print thumbnail or a `drawImage` copy) and keep the live canvas still. Spell this out in the step. |
| Landing handle double-click cycles 0/50/100 | No signifier, no touch equivalent (double-tap is page zoom on iOS), not discoverable. | Removing Original/Split/Film is fine; then drop the cycle too. The range input already covers keyboard users. |
| Desktop push buttons 22 px "More Like This / New Roll" | The two buttons that drive exploration become the smallest targets on screen. | Regular macOS size (28 px), bordered. |

### 3.2 Missing

- **A way back to the landing on phone.** The brand leaves the bar and goes to an "About sheet", but no control opens that sheet. Name it (for example a `…` menu in the nav bar with About and Home).
- **A visible reset for sliders.** Double-click reset has no signifier and no touch path. Add a small "Reset" in the Adjust header when any value is off 100, as iOS Photos does.
- **A cue for where a hearted look went** once the toast is gone. Desktop gets the sidebar count (P5). Phone has no tab badge if the tab bar goes (2.3). Animate the count on the nav bar Saved button the same way.
- **Feedback after Save on desktop.** The spec keeps `notify("Saved to Downloads")` implicitly; say so. A download with no confirmation looks like nothing happened.

### 3.3 Fine as proposed

Press highlight, Before 0 ms in / 120 ms out, heart pop at 1.15, develop animation only on the first roll, 250 ms reveals, 200 ms ring move, no tab-switch animation, no overshoot on pill press. All are inside the skill's 100–250 ms band with ease-out for enter and ease-in-out for on-screen moves.

---

## 4. Engagement

The spec's line is honest: no streaks, badges, nags, fake scarcity or confetti. Agree. Three ideas will not work as written:

1. **Share target on iOS** does nothing (1.9). On Android it needs an installed PWA and a POST handler in the service worker. `vite.config.ts` uses VitePWA with a `workbox` block (generateSW), which cannot handle a POST share target; it needs `injectManifest` and a custom worker. That is its own pull request, and it helps Android users only.
2. **"First frame of a new roll is your most recent saved look"** breaks the roll rules. `roll.ts` opens every roll with a flattering film from `OPENERS`, and `roll.test.ts` requires twelve different films. A saved look's family can duplicate one of the eleven others, so the test fails or the roll silently changes. It also hides the novelty that the spec names as the reward. Recommendation: show saved looks in the Saved list, and keep rolls as they are.
3. **Saved thumbnails "of each look on the current photo"** means one extra render per saved look, on the single WebGL context in the worker. With 30 saved looks on an iPad that is the memory problem PR #15 had to recover from. Render them lazily, at contact-sheet size, through the same path as `prints`, and cap the count on screen.

Also: the Rolls tab is "this session", but §5 promises "that one from last week". Pick one. Session-only history is not an investment that brings anyone back.

---

## 5. Build-plan risks

- **One pull request is too big.** Ten steps, two new app shells, landing rewrite and a service worker change. Repo history is one topic per PR (#15–#19). Split, each PR shippable alone:
  1. Dead work and keyboard: remove tilt (all three paths), heart toast, phone duplicates; settle the Space / ⌘Z / zoom keys.
  2. `src/swipe.ts` + `src/swipe.test.ts`, then the swipe feel with the snapshot slide.
  3. Shape without modal.
  4. Tokens (scoped, see below).
  5. Desktop shell (toolbar, optional sidebar, Saved list split).
  6. Phone shell (nav bar, toolbar, edit sheet with detents).
  7. Landing scroll, only after the owner rules on 1.8.
  8. Share target (Android), only if still wanted.
- **Root font change leaks into the landing.** `style.css` is shared. Setting 13 px at ≥ 1024 also shrinks the prerendered landing. Scope desktop tokens to `.editor`.
- **No test protects the export.** Vitest cannot run WebGL, but these can and should be added before the shells move code around:
  - `develop(seed)` returns the same stock and parameters for a fixed list of seeds (snapshot), so seed replay and filenames stay valid.
  - favourites round-trip with `format`, `border`, `exposure`, `warmth` (`favorites.test.ts` exists; extend it).
  - `setFormat` without the modal uses `center()`, the same point `cropEditor` starts from, so an immediate 4:5 equals "open crop, press Done".
  - `?look=` parsing rejects anything that is not 1–7 base-36 characters (it is user input in a URL).
  - `roll.test.ts` unchanged and green (guards 4.2).
- **Moving `Saved.svelte` out of its `<dialog>`** changes `keyboard()`'s `document.querySelector("dialog[open]")` guard and `load()`'s same check. A sidebar list is not a dialog, so keys keep working there; a phone sheet built without `<dialog>` would not block them. Decide per surface.
- **Canvas size changes** (sidebar, sheet detents, strip) must go through the existing `ResizeObserver` once per settle, never per frame (3.1).
- **Visual checks are not reproducible.** The screenshot script lives in `E:\tools\shoot\`, outside the repo, and uses SwiftShader with Segoe UI. Move it into the repo (`scripts/shoot.mjs`), and add a real iPhone Safari check (not PWA) for the bottom bars, and a Mac check for trackpad scroll.

---

## 6. Must fix before the build

1. Owner decides the landing scroll paging (asked for in PR #17/#18) and the light-mode landing before any landing step is built.
2. Drop the iOS tab bar; Develop as one screen, Saved as a sheet from the nav bar, Rolls deferred.
3. Gate macOS density on `(pointer: fine) and (hover: hover)`, not width alone; scope desktop tokens to `.editor`.
4. Fix the keyboard map: list R, Space, Enter; do not take ⌘1/⌘0/⌘+; resolve Space = next vs Space = Before; decide what ⌘Z undoes.
5. Remove the "first frame = saved look" roll change; keep `roll.ts` rules and `roll.test.ts` intact.
6. Specify the swipe slide-off with a snapshot, and the sidebar toggle without per-frame canvas resizes.
7. Split the build into the 6–8 pull requests in §5, and add the export / replay / crop / `?look=` tests first.
8. Correct §5: share target is Android-only and needs a custom service worker; it is not the main return driver for iPhone users.
9. Remove all three tilt paths (mouse, `deviceorientation`, `pointerleave`), not just the mouse one.

## 7. Should fix

1. Name the target OS version (iOS 26 / macOS 26 Liquid Glass, or the older look) and adjust bars, radii and materials to it.
2. Keep one-adjustment-at-a-time on phone instead of five sliders in a 45 % sheet.
3. Move Open to the trailing nav bar slot as an icon on iOS.
4. Keep the reduced-motion crossfade (opacity is safe).
5. Default the desktop sidebar closed below ~1280 px; measure photo size with and without the filmstrip, or keep the grid.
6. Add a visible slider Reset, a Home/About entry on phone, and a Saved count cue on phone.
7. Drop the landing handle double-click; it has no signifier.
8. Regular-size (28 px) desktop push buttons for More Like This and New Roll.
9. List iOS control sizes (segmented 32 pt, thumb 28 pt, grabber, nav bar) in the tokens step; confirm `viewport-fit=cover`.
10. Fix the spec's two factual slips (1.2 Saved control, 1.3 code already shown) and re-shoot `desktop-06` after the develop animation ends.
11. Move the screenshot script into the repo; add real iPhone Safari and Mac trackpad checks.
12. Lazy, capped Saved thumbnails through the `prints` path.

Not checked: real-device behaviour (no iPhone or Mac here), `prerender.ts` hydration, and video export paths beyond reading `deliver()` / `hand()`.
