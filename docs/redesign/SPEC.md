# Infinite Film: native macOS / iOS redesign spec

Status: revision 2, after `docs/redesign/REVIEW.md`. The answers to every review point are in [section 7](#7-review-answers). Base: `main` at `934cdbd` (PR #19).

Owner's brief: both the landing page and the editor must look and feel like native macOS apps on desktop and like native iOS apps on phones. Every animation and every button needs a clear purpose. The design should bring people back.

**There is no XMP or Lightroom export.** The repository description says "XMP export", but `src/` contains no XMP, Lightroom or `crs:` code. The app renders the look itself and exports a full-size JPEG with the camera's EXIF kept (`src/renderer.ts`, `src/exif.ts`), or an MP4/WebM video (`src/encode.ts`, `src/video.ts`). The redesign must protect that pipeline and seed replay: `develop(seed)` in `src/engine.ts`, and the base-36 seed code at the end of every export file name. The repository description should be corrected by the owner; this spec does not invent an XMP export.

Screenshots: `docs/redesign/shots/` on the owner's machine (19 MB, not committed; PR 5's `scripts/shoot.mjs` makes them again), taken with headless Chrome (SwiftShader WebGL) against `npm run dev`. `desktop-*` = 1440×900 at 1×. `phone-*` = 390×844 at 2×, touch, iPhone user agent. Headless Chrome on Windows renders Segoe UI where a Mac shows SF Pro, and reports a light colour scheme. `desktop-06-editor-film.png` caught the contact sheet mid "develop" animation (Carmine, Ash and Porch not finished); use `desktop-13-save.png` for the settled sheet.

## How the skills were used

- `web-animation-design`: every animation was classified (enter/exit, on-screen move, hover, constant), checked for frequency, and kept under 300 ms unless it is a rare moment. Opacity fades are kept under reduced motion; only movement is removed.
- `bencium-innovative-ux-designer`: the owner chose the system (Apple macOS and iOS conventions), so its A–J concept rounds were skipped, as its own rules allow. Its fixed boundaries apply: accessibility and recoverability first, and no visual direction is locked without the owner. That is why the landing scroll and the light-mode landing are listed as owner decisions, not built.

## Owner decisions needed before the landing step

| # | Decision | Why it is the owner's | Recommendation |
|---|---|---|---|
| D1 | Keep or drop one-swipe-one-screen landing paging | The owner asked for it in PR #17 and #18 | Drop it. Mac trackpads and iPhones expect normal inertial scroll; apple.com product pages scroll normally. Use `scroll-snap-type: y proximity` on the landing's scroll element instead. |
| D2 | Light landing in light mode, or keep the warm dark landing always | It changes the brand's look | Keep the landing dark always. Make the editor's dark mode match it, so the switch from landing to editor is smooth in dark mode. |
| D3 | Target look: iOS 26 / macOS 26 (Liquid Glass) or the older flat bars | It changes radii, bars and materials | iOS 26 / macOS 26 structure (grouped toolbar capsules, floating bars, larger radii), with blur used only on bars. |

Until D1–D3 are answered, the build plan does the editor first and leaves the landing alone.

---

## 1. Current state

### Shared

- One token set (`src/style.css`) with Apple-like colours and the system font stack. Good base.
- The landing page is always dark and warm. The editor follows the system scheme and is light by default. See `desktop-01-landing-hero.png` vs `desktop-05-editor-empty.png`.
- Root font size is 15 px everywhere. macOS body text is 13 pt; iOS body is 17 pt.
- Haptics use `navigator.vibrate(8)`. iOS Safari has no `vibrate`, so iPhone users get none.
- `app.html` and `index.html` already set `viewport-fit=cover`, so `env(safe-area-inset-*)` works.

### Landing (`src/Landing.svelte`)

| Screen | Shots | What feels non-native |
|---|---|---|
| Hero | `desktop-01-landing-hero.png`, `phone-01-landing-hero.png` | A web header with text links. "Open editor" twice on one screen. The look picker is underlined text tabs; the Original/Split/Film switch is a second, different segmented style. |
| Grain + video | `*-02-landing-grain.png` | The section fades in over 700 ms after the page already snapped there, so the text is invisible for most of a second. Video plays on tap. |
| Borders | `*-03-landing-borders.png` | Same 700 ms fade. |
| Export / privacy | `*-04-landing-export.png` | A definition list, then a second "Open editor" and "Choose a photo or video". |
| Scrolling | all | Wheel, trackpad and touch are taken over: one gesture moves one screen (`wheel`/`touchmove` with `preventDefault`, ~900 ms lock). Asked for by the owner (D1). |

### Editor (`src/App.svelte`, `src/editor.css`)

| Screen | Shots | What feels non-native |
|---|---|---|
| Empty | `*-05-editor-empty.png` | A centred web hero with three buttons (Choose Photo, Choose Video, Try a Sample). `browse()` already accepts both photos and videos, so Choose Video is redundant. |
| Film (desktop) | `desktop-06-editor-film.png`, `desktop-13-save.png` | A web top bar: filled amber "Choose Photo" pill at top-left, centred brand. The Saved control (`Saved.svelte`, heart icon plus "Saved" label) appears only once a look is saved; it is absent in `desktop-06` and present in `desktop-13`. The inspector is `clamp(280px, 30vw, 360px)` wide (360 px at 1440) and holds both the 3×4 contact sheet and the look description. |
| Film (phone) | `phone-06-editor-film.png` | Brand logo in the bar, amber "Photo" pill. Bottom row has five pills (New Roll, More-like-this icon, Before icon, Heart, Save). Third-row labels are hidden behind the bottom bar. |
| Adjust | `*-07-editor-adjust.png` | Five sliders in a card on desktop. iOS-size 24 px thumbs on desktop. Exposure and Warmth have no centre mark. Phone keeps a one-slider-plus-chooser pattern (`.dials`) in CSS. |
| Border / Shape | `*-08-editor-border.png` | Shape tiles open a full crop dialog on tap (`*-09-crop-sheet.png`): choosing 4:5 is a selection, not a modal task. |
| Heart toast | `*-10-toast-heart.png` | "Look saved" toast from the top, while the heart also fills and pops. |
| Saved sheet | `*-11-saved-sheet.png` | Phone: bottom sheet at 76 dvh, one row, no grabber, no drag-to-dismiss. Each row already shows the seed code (`shortCode(f.seed)`). |
| 100% zoom | `*-12-zoom-100.png` | "Done" and "Actual Size" pills over the photo. Works. |
| Save | `*-13-save.png` | Desktop downloads straight away and shows "Saved to Downloads". The export sheet for video and phones is iOS-like and good. |

### Behaviour in the code the spec must respect

- **Swipes**: `cardUp` reads only horizontal swipes: left = next, right = previous. README's "swipe right to like" and "down to go back" are stale.
- **Keyboard** (`keyboard()` in `App.svelte`): ←/→ = previous/next, Space or Enter (not on a button) = next, R = New Roll, S = Save, L = heart, Esc = leave 100 %, ⌘Z / Ctrl+Z = previous look. All are ignored while any `<dialog>` is open.
- **Dead tilt work**: three paths post `tilt` messages the renderer ignores (`still = true` in `renderer.ts`): `tilt()` on pointer move, `orient()` on `deviceorientation`, and `onpointerleave` on the photo. The renderer's `rx` still feeds the `drift` uniform, but the shader multiplies that light by `shine`, which is 0 when still, so nothing shows. It is pure wasted work.
- **Rolls**: `roll.ts` opens every roll with a flattering film (`OPENERS`) and `roll.test.ts` requires twelve different films per roll.
- Two segmented controls with the same items (`.desk` and `.mob`), toggled by CSS.

---

## 2. Target

Rule: **the photo is the only thing with character. Everything else is system chrome.** Amber stays as the one tint colour; film edges and grain stay on the photo.

### 2.0 Which layout a device gets

Width alone is not enough: an iPad in landscape (1180 or 1366 px) or a touch laptop would get mouse-sized controls.

| Layout | Condition |
|---|---|
| Mac-like | `(min-width: 1024px) and (pointer: fine) and (hover: hover)`, and not `touchDevice` (the existing iPad-with-trackpad check in `App.svelte`) |
| Tablet | ≥ 560 px and not Mac-like (today's two-column layout, touch sizes) |
| Phone | < 560 px |

All new desktop tokens are scoped to `.editor`, so the prerendered landing page is not affected.

### 2.1 Mac-like (desktop, fine pointer)

It is still a browser tab under Safari's or Chrome's own toolbar. So: Mac-like chrome, a 48 px toolbar, no fake traffic lights, no window title imitation.

```
┌ toolbar 48 px ─────────────────────────────────────────────────────────────┐
│ [sidebar] [‹ Previous Look]   Taxi 25 · Out-of-date slide   [Before][♡ 3][⤢][Save] │
├ sidebar 220 (opt.) ┬──────────── canvas ────────────────┬ inspector 300–360 ┤
│ This Roll       12 │                                     │ [Film|Adjust|Border]│
│ Saved            3 │            photo                    │  3×4 contact sheet │
│  Amber 400         │                                     │  More Like This    │
│  Snap 800          │                                     │  New Roll          │
│                    │                                     │  About this film   │
└────────────────────┴─────────────────────────────────────┴────────────────────┘
```

- **Contact sheet stays a 3×4 grid in the inspector.** Seeing the whole roll at once is the product idea, and a filmstrip would cost photo height and hide part of the roll (review 2.2). The Film / Adjust / Border segmented control stays.
- **Sidebar is optional** and holds the Saved list (always visible, no modal). Closed by default below 1280 px wide; toggled from the toolbar. It opens as an overlay that slides with `transform`, and the grid column changes once at the end, so the canvas resizes once, not every frame.
- **Toolbar**: title = look name, subtitle = kind. Leading: sidebar toggle, Previous Look. Trailing, grouped: Before (hold), Heart with Saved count, 100 % zoom, Save (the only filled button). Icon buttons are 28×28 (a fine pointer needs no 44 px target) with a 6 px radius hover background.
- **More Like This / New Roll**: regular macOS bordered buttons, 28 px tall, not small ones.
- **Sliders**: 4 px track, 16 px knob, centre tick for Exposure and Warmth, tabular value on the right, double-click resets (exists), and a "Reset" text button in the Adjust header whenever any value is not 100.
- **Type** (inside `.editor` only): body 13 px, secondary 11 px, headings 13 px semibold, toolbar title 13 px semibold + 11 px subtitle.
- **Save feedback**: keep `notify("Saved to Downloads")` after a download; without it nothing seems to happen.
- **Empty canvas**: icon, "Drop a photo or video", an "Open…" button (⌘O) and a "Try a Sample" link.

**Keyboard map (Mac-like and tablet with keyboard):**

| Key | Action | Change |
|---|---|---|
| ← / → | Previous / next look | keep |
| Space, Enter | Next look (not on a focused button) | keep |
| R | New Roll | keep |
| S | Save | keep |
| L | Heart | keep |
| B (hold) | Before | new; Space stays "next" |
| Z | 100 % at the centre | new; replaces the idea of ⌘1 |
| Esc, 0 | Back to fit | 0 is new |
| ⌘O / Ctrl+O | Open | new, `preventDefault` |
| ⌘S / Ctrl+S | Save | new, `preventDefault` (plain S stays) |
| ⌘Z / Ctrl+Z | Previous Look | keep, labelled "Previous Look" everywhere; it does not undo slider moves |

Not taken: ⌘1–⌘9 (browser tabs), ⌘0 / ⌘+ / ⌘− (browser zoom, an accessibility tool).

### 2.2 Tablet

Today's two-column layout with touch sizes; Saved opens as a popover-style sheet from the toolbar heart. iPad portrait keeps the folding panel.

### 2.3 Phone (< 560 px): iOS

**No tab bar.** There is one task, developing a photo. Photos, VSCO and Darkroom hide tab bars while editing, and in Safari a web tab bar would stack on Safari's own bottom toolbar.

- **Navigation bar** (44 pt): inline title = look name (17 pt semibold) with kind below (13 pt). Leading: Previous Look (arrow back) when available, otherwise a `…` menu with "About Infinite Film" and "Home" (the way back to the landing page). Trailing: Saved (heart with count) and Open (photo-plus icon, label "Open Photo or Video").
- **Develop screen**: photo, the contact sheet as one scrolling row of 64 pt frames, then a bottom toolbar with **four** controls: Edit (sliders icon), Before (hold), Heart, Save (filled). Three 44 pt icon buttons and one filled Save. New Roll and More Like This become the last two cells of the frame row, where the user runs out of looks.
- **Edit sheet**: medium detent (~45 %) so the photo stays visible, large detent on drag, 36×5 pt grabber, drag down to close. Inside: segmented Adjust / Border (32 pt tall). Adjust keeps today's **one adjustment at a time** pattern: a chooser row (Strength, Exposure, Warmth, Grain, Damage with values) and one slider (28 pt thumb), plus Reset.
- **Saved sheet**: from the nav bar heart. Inset grouped list, 60 pt rows, swipe left to delete. Thumbnails of each look on the current photo are drawn lazily through the same worker path as the contact sheet `prints`, at contact-sheet size, at most 12 on screen. When a look is hearted, the count on the nav bar heart animates (P5); the toast goes.
- **Shape**: tapping 4:5 applies a centred crop at once; a "Position Crop…" row opens the existing crop editor.
- **Sizes**: every target ≥ 44×44 pt; segmented 32 pt; slider thumb 28 pt; grabber 36×5 pt; nav bar 44 pt. Type: title 17 semibold, body 17, subhead 15, footnote 13, caption 12. Root 17 px inside `.editor` on phones.
- **Safe areas**: nav bar pads top, toolbar pads bottom.

### 2.4 Landing (after D1–D3)

- If D1 = drop: delete the wheel/touch paging; put `scroll-snap-type: y proximity` on the `.landing` scroll element and `scroll-snap-align: start` on each `header`, `section` and `footer`. Keyboard Page Down keeps `go()`.
- One look picker: the shared `Segmented` component. Remove the Original/Split/Film switch; the range input and the drag handle cover it. No double-click cycle (it has no signifier and double-tap is page zoom on iOS).
- Reveals 250 ms; button press without overshoot; title-case labels ("Open Editor", "Try a Sample").

---

## 3. Every button

**K** keep, **C** change, **R** remove.

### Landing

| Button | What it does | Why it exists | Verdict |
|---|---|---|---|
| Brand (nav) | Nothing (span) | Identity | K |
| Grain and video / Borders / Export | Jump to section | Shortcut on long page | K (hidden on phones already) |
| Open editor (nav) | Opens `/app` | Always-reachable start | K, "Open Editor" |
| Open editor (hero) | Opens `/app` | Main call to action | K |
| Try a sample | Editor with sample + chosen look | Try without a photo | K, "Try a Sample" |
| Compare handle + range | Moves split | Shows the effect | K |
| Warm color / Night / Black & white | Switches look | Shows variety | C: shared `Segmented` |
| Original / Split / Film | Animates split to 0/50/100 | Quick compare | R: the handle and range do it |
| Play / Pause video | Loads and plays clip | Shows moving grain | K |
| Open editor (final) | Opens `/app` | End-of-page call to action | K |
| Choose a photo or video | Picker, then editor | Skip a step | K |
| Drag & drop / paste | Editor with file | Power users | K |

### Editor

| Button | What it does | Why it exists | Verdict |
|---|---|---|---|
| Choose Photo / Open (bar) | File picker | Load own file | C: Mac toolbar "Open…" (⌘O); phone trailing nav icon |
| Previous look | Back one look | Recover from a swipe too far | K, label "Previous Look", ⌘Z |
| Brand link (bar) | Back to landing | Way out | C: Mac sidebar footer; phone `…` menu "Home" |
| Saved (bar) | Opens Saved sheet | Reuse looks | C: Mac sidebar; phone nav bar heart with count |
| Choose Photo (empty) | Picker | Start | C: one "Open…" for both |
| Choose Video (empty) | Picker | Start | R: same picker |
| Try a Sample (empty) | Loads sample | Try without a file | K |
| Try Again / Choose Another File / Back to Start | Recovery | WebGL failure | K |
| Photo target | Swipe, double-tap zoom, pinch | Main gesture | K |
| Zoom 100 % (on photo) | Opens loupe | Judge grain | C: Mac toolbar + Z; phone keeps corner button |
| Loupe Done | Leave zoom | Exit | K; Esc / 0 on Mac |
| Segmented Film / Adjust / Border | Switch pane | Group controls | K on Mac and tablet; phone: Adjust / Border in the Edit sheet |
| Contact sheet frame ×12 | Apply look | Browse | K (grid on Mac/tablet, row on phone) |
| More Like This | Variants of the current look | Steer the randomness | K; 28 px bordered on Mac; last cell on phone |
| New Roll | 12 fresh looks | Explore | K once; R the phone-bar duplicate |
| More-like-this icon (phone bar) | Same as above | — | R: duplicate, unreadable icon |
| Sliders ×5 | Adjust | Tune | K, restyle |
| Dials (phone) | Choose which slider | One adjustment at a time | K, inside the Edit sheet |
| Slider Reset | All adjustments to 100 | Visible reset, also for touch | new |
| Border ×4 | Choose border | Print look | K |
| Shape ×5 | Crop ratio | Feed formats | C: apply at once; "Position Crop…" separate |
| Fold (iPad portrait) | Hide panel | More photo | K |
| Edit (phone toolbar) | Opens Edit sheet | Room for the photo | new |
| Before (hold) | Shows original | Compare | K; B held on Mac |
| Heart | Save / unsave look | Feeds the return loop | K; toast removed once the count cue exists |
| Save / Export | Full-size file | The outcome | K, the only filled button |
| Saved: Edit / Done / remove | Delete looks | Housekeeping | C: swipe to delete on phone; context menu + ⌫ on Mac |
| Saved: row | Apply look | Reuse | K |
| Export: Cancel / Save Photo / Download / Done | Video export and hand-off | Control | K |
| Crop: Cancel / Done / Reset | Crop editor | Position crop | K |
| `…` menu: About, Home (phone) | Info, way back | Phone has no brand link | new |
| Update: "New version ready · Reload" | Reload | Stay current without losing the photo | K |

---

## 4. Every animation

Reduced motion today: `style.css` removes all transitions, `editor.css` removes all animations except the spinner, `Landing.svelte` shows reveals at once, `ms()` zeroes Svelte transitions. Opacity fades are safe under reduced motion; movement is what goes.

### Current

| # | Where | Trigger | Purpose | Duration / easing | Reduced motion | Verdict |
|---|---|---|---|---|---|---|
| 1 | Editor buttons | press | Press landed | opacity 0.5, 0 ms in, 180 ms out | instant | K |
| 2 | Global buttons | hover/state | Smooth state change | 220 ms `(.25,.1,.25,1)` | none | K |
| 3 | Photo card | drag | Follows finger | `translateX(dx*0.4)` | live | C: P1 |
| 4 | Photo card | release | Snaps back | 320 ms `(.2,.9,.3,1)` | none | C: P1 |
| 5 | Renderer | new look | Crossfade old → new, says the look changed | 200 ms | kept | K, 150–200 ms, also under reduced motion |
| 6 | Contact sheet | prints arrive | Frames "develop" from the negative | 900 ms + 45 ms × index | none | C: 500 ms, 30 ms stagger, first roll of a session only; later rolls 150 ms fade |
| 7 | Segmented thumb | select | Shows the pane | 260 ms `(.3,.8,.3,1)` | none | K, 250 ms |
| 8 | Heart icon | like | Confirms | 360 ms pop 1.25 | fill only | C: 300 ms, 1.15 |
| 9 | Toast | heart, tips, save | Words for an action | fly y −16 300 ms, fade 200 ms | fade only | C: no heart toast once P5 exists; tips and "Saved to Downloads" stay |
| 10 | Busy HUD | wait > 250 ms | Work is happening, no flash on quick jobs | fade 150 ms, delay 250 ms | delay kept | K |
| 11 | Panel | first photo | Panel appears | fade 300 ms | none | R |
| 12 | About text | look change | Text changes with look | fade 220 ms | fade | C: 150 ms |
| 13 | Loupe | zoom in | Opens 100 % | scale .96→1, 220 ms | fade | C: from the tap point, 250 ms ease-out |
| 14 | Dialogs | open | Arrive | 220 ms + dim 220 ms | none | K |
| 15 | Phone sheet | open | Slides up | 380 ms | none | C: 350 ms + drag (P3) |
| 16 | Saved remove button | Edit mode | Delete control | 200 ms | none | R with Edit mode |
| 17 | Export ring | progress | Progress | 300 ms linear | none | K |
| 18 | Export tick | done | File ready | 380 ms, delay 80 ms | none | K |
| 19 | Spinner | busy | Activity | 800 ms `steps(8)` | kept | K |
| 20 | Crop editor | open | Arrives | 220 ms | none | K |
| 21 | Drag-over outline | file over window | Drop is possible | instant | same | K |
| 22 | Landing nav | scroll > 40 px | Bar gets material | 300 ms | none | K, 200 ms |
| 23 | Landing links | hover | Hover cue | 200 ms | none | K, `(hover: hover)` only |
| 24 | Landing pill | press | Press cue | scale .96, 300 ms overshoot | none | C: 150 ms ease-out, no overshoot |
| 25 | Landing after-image | look change | Crossfade | 260 ms | kept | K |
| 26 | Landing tags | split near edge | Hide tag under the hand | 200 ms | none | K |
| 27 | Landing underline | select | Selection | scaleX 260 ms | none | R with `Segmented` |
| 28 | Landing sections | into view | Reveal | 700 ms | visible | C: 250 ms, 8 px rise |
| 29 | Landing split | Original/Split/Film | Moves divider | 700 ms | jump | R with the switch |
| 30 | Landing paging | wheel/swipe | One screen per gesture | ~900 ms | 150 ms | D1 |
| 31 | Tilt (3 paths) | mouse, orientation, leave | none | — | — | R |

### Proposed

| # | Trigger | Purpose | Duration / easing | Reduced motion |
|---|---|---|---|---|
| P1 | Swipe on photo | Photo follows the finger 1:1 (rubber band past 120 px). Commit past 60 px or a flick > 0.3 px/ms. There is one live canvas, so on commit a **snapshot** (a 2D copy of the current print) slides off 220 ms ease-out while the live canvas stays put and crossfades to the new look (#5). Cancel: spring back 250 ms `(.2,.9,.3,1)`. | as left | No slide; crossfade kept |
| P2 | Frame selection | Ring moves to the chosen frame | 200 ms ease-in-out; phone row scrolls it to centre | Ring jumps, scroll `auto` |
| P3 | Sheet drag (phone) | Follows finger, snaps to medium / large / closed. The canvas is not resized while dragging; the sheet overlays it. | snap 300 ms `(.2,.9,.3,1)` | snap instant |
| P4 | Sidebar toggle (Mac) | Overlay slides with `transform`; the grid column changes once at the end, so the worker gets one resize | 250 ms ease-in-out | instant |
| P5 | Saved count | Shows where a hearted look went (Mac toolbar and phone nav bar) | 200 ms scale .9→1 on the number | text change only |
| P7 | Before (hold) | Original replaces the look | 0 ms in, 120 ms out | instant |

Rule: anything done many times a session (swipe, frame pick, Before) gets at most 220 ms and never blocks the next input. Every canvas size change goes through the existing `ResizeObserver` once per settle, never per frame (lost graphics on iPad, PR #15).

---

## 5. Engagement: the return loop

The reward is real: every roll is new, and the user's own photos keep getting new looks. No streaks, badges, nagging notifications, fake scarcity, confetti or auto-advancing looks.

1. **Trigger**: the user has a new photo. Internal trigger: "what would this look like on film?"
2. **Action**: open a photo. Drop, paste or pick already work. Installing to the home screen keeps it one tap away.
3. **Variable reward**: a fresh roll of 12 looks, starting with a flattering opener (`roll.ts` `OPENERS`). Rolls stay exactly as they are; More Like This lets the user steer.
4. **Investment**: saved looks, stored locally, with their seed code (already shown in each Saved row). New: `/app?look=<code>` opens a shared code, so a look can be passed on as text. The code is user input in a URL: only 1–7 base-36 characters within the 32-bit seed range are accepted.

Dropped from revision 1:

- "First frame of a new roll is your latest saved look": it breaks the twelve-different-films rule in `roll.test.ts` and hides the novelty.
- "Rolls" history tab: session-only history is not an investment. It can return later if history persists (seeds only, IndexedDB).
- **Share target is not the main return driver.** Safari on iOS has no Web Share Target, so it does nothing for iPhone users. On Android it needs an installed PWA and a POST handler; `vite.config.ts` uses VitePWA `generateSW`, which cannot handle that, so it would need `injectManifest` and a custom service worker. It is left out of this plan; it can be a separate pull request if the owner wants it for Android.

---

## 6. Build plan: eight pull requests

One topic per pull request, as in #15–#19. Each one passes `npm test`, `npm run lint` and `npm run build`, and ships on its own. Tests that protect export and replay come first, before any code moves.

| PR | Topic | Files | Tests |
|---|---|---|---|
| 1 | **Safety net for export and replay** (this PR). Export file names move into `src/names.ts` (no behaviour change). New tests pin the seed recipe, the landing's three seeds, file names, EXIF and saved-look storage. Commits this spec and the review. | `src/names.ts`, `src/App.svelte`, `src/renderer.ts`, `src/names.test.ts`, `src/replay.test.ts`, `src/__snapshots__/replay.test.ts.snap`, `src/exif.test.ts`, `src/favorites.test.ts`, `docs/redesign/*` | new unit tests; build |
| 2 | **Dead work and keyboard**. Remove the three tilt paths and the `deviceorientation` listener, and the renderer's `tilt` case. Keys: B hold = Before, Z = 100 %, 0 = fit, ⌘O, ⌘S; "Previous Look" labels. Fix README swipe and key text. | `src/App.svelte`, `src/renderer.ts`, `README.md` | extract `keyAction(event)` into `src/keys.ts` + `src/keys.test.ts` (no ⌘1/⌘0/⌘+ taken, Space = next, ignored in inputs) |
| 3 | **Swipe feel**. `src/swipe.ts` decides commit/cancel from distance, direction and speed; snapshot slide-off (P1). | `src/swipe.ts`, `src/swipe.test.ts`, `src/App.svelte`, `src/editor.css` | `swipe.test.ts`; manual touch check |
| 4 | **Shape without the modal**. Tapping a shape applies `center()`; "Position Crop…" opens `cropEditor`. | `src/App.svelte`, `src/controls.ts`, `src/crop.ts` | test that the immediate crop uses `center()`, the same start as the crop editor, so "4:5" equals "open crop, press Done" |
| 5 | **Tokens and screenshot script**. Platform tokens scoped to `.editor`; the layout condition in 2.0; iOS sizes (segmented 32, thumb 28, grabber 36×5, nav 44). Move the screenshot script into `scripts/shoot.mjs` (`playwright-core` dev dependency, uses the installed Chrome) with a 44 pt target check on phone. | `src/style.css`, `src/editor.css`, `scripts/shoot.mjs`, `package.json` | build; screenshots light and dark; prerendered landing unchanged |
| 6 | **Mac-like shell**. Toolbar, optional sidebar with the Saved list (`Saved.svelte` split into a list and a sheet wrapper), Reset in Adjust, 28 px push buttons, Saved count cue (P5). The sidebar is not a `<dialog>`, so keys keep working there by design. | `src/App.svelte`, `src/Saved.svelte`, new `src/SavedList.svelte`, `src/Sidebar.svelte`, `src/editor.css` | build; 1440 screenshots; keyboard walk-through; check one worker resize per sidebar toggle |
| 7 | **Phone shell**. Nav bar (Previous Look or `…` menu, Saved heart with count, Open), four-control toolbar, Edit sheet with detents and the one-slider chooser, swipe-to-delete Saved sheet with lazy capped thumbnails, phone duplicates removed, heart toast removed. The Edit and Saved sheets stay `<dialog>` elements so the `dialog[open]` guards in `keyboard()` and `load()` keep working. | `src/App.svelte`, new `src/EditSheet.svelte`, `src/Saved.svelte`, `src/ContactSheet.svelte`, `src/editor.css` | build; 390 screenshots; real iPhone Safari (not installed) check of the bottom bars |
| 8 | **Landing**, only after D1–D3. Scroll, shared `Segmented`, switch removed, 250 ms reveals, labels. Also `/app?look=<code>` with a parser test (rejects anything but 1–7 base-36 characters). | `src/Landing.svelte`, `src/App.svelte`, new `src/look.ts` + `src/look.test.ts` | build; prerender check; Mac trackpad scroll check |

Optional, not planned: Android share target (needs `injectManifest` and a custom service worker).

---

## 7. Review answers

### Must fix

| # | Review point | Answer |
|---|---|---|
| M1 | Owner decides landing paging and light-mode landing | **Changed.** Added "Owner decisions needed" (D1, D2). The landing is the last PR and waits for them. |
| M2 | Drop the iOS tab bar | **Changed.** No tab bar (2.3). Develop is the only screen; Saved is a sheet from the nav bar; Rolls dropped. |
| M3 | Gate Mac density on pointer, scope tokens to `.editor` | **Changed.** Layout table in 2.0 uses `(pointer: fine) and (hover: hover)` plus `touchDevice`; tokens are scoped to `.editor` (PR 5). |
| M4 | Fix the keyboard map | **Changed.** Full map in 2.1, including R, Space and Enter. ⌘1–⌘9, ⌘0, ⌘+ are not taken. Space stays "next"; Before is B held. ⌘Z stays "Previous Look" and is labelled so; it does not claim to undo sliders. |
| M5 | Remove "first frame = saved look" | **Changed.** Removed (section 5). `roll.ts` and `roll.test.ts` untouched; PR 1 runs `roll.test.ts` green. |
| M6 | Snapshot slide-off, sidebar without per-frame resizes | **Changed.** P1 slides a snapshot while the live canvas stays; P4 slides an overlay and resizes the grid once; P3 overlays the canvas. |
| M7 | Split into 6–8 PRs, tests first | **Changed.** Eight PRs in section 6; PR 1 is the export/replay safety net. The crop `center()` test is in PR 4 and the `?look=` parser test in PR 8, where that code is written; a test for code that does not exist yet would test nothing. |
| M8 | Share target is Android-only and needs a custom service worker | **Changed.** Section 5 says so; it is no longer the main driver and is not in the plan. |
| M9 | Remove all three tilt paths | **Changed.** All three listed in section 1; PR 2 removes them plus the orientation listener and the renderer case. |

### Should fix

| # | Review point | Answer |
|---|---|---|
| S1 | Name the target OS version | **Changed.** D3 asks the owner; recommendation is iOS 26 / macOS 26 structure with blur only on bars. |
| S2 | One adjustment at a time on phone | **Changed.** Kept the chooser plus one slider in the Edit sheet. |
| S3 | Open in the trailing nav slot as an icon | **Changed.** 2.3. The leading slot is Previous Look or the `…` menu. |
| S4 | Keep the crossfade under reduced motion | **Changed.** #5 and P1. |
| S5 | Sidebar closed below 1280 px; keep the grid or measure | **Changed.** The 3×4 grid stays in the inspector; the filmstrip idea is dropped on desktop. Sidebar defaults closed below 1280 px. |
| S6 | Visible Reset, Home/About on phone, Saved count cue on phone | **Changed.** Reset in Adjust; `…` menu with About and Home; count on the nav bar heart (P5). |
| S7 | Drop the landing handle double-click | **Changed.** Removed (2.4, #29). |
| S8 | 28 px desktop push buttons | **Changed.** 2.1. |
| S9 | iOS control sizes, `viewport-fit=cover` | **Changed.** Sizes in 2.3. `viewport-fit=cover` is already set in `app.html` and `index.html`; no change needed. |
| S10 | Factual slips 1.2 and 1.3; re-shoot desktop-06 | **Changed.** Section 1 now says the Saved control is a heart with a "Saved" label that appears only once a look is saved, and that rows already show the code. **Not re-shot**: `desktop-13-save.png`, from the same run, already shows the settled sheet; section 1 points to it. |
| S11 | Screenshot script into the repo; real iPhone and Mac checks | **Changed.** PR 5 adds `scripts/shoot.mjs`; PR 7 and PR 8 name the real-device checks. |
| S12 | Lazy, capped Saved thumbnails via `prints` | **Changed.** 2.3, PR 7. |

### Review claims checked against the code

- 1.1 No XMP: confirmed, nothing in `src/` mentions XMP, Lightroom or `crs:`.
- 1.4 Keyboard: confirmed (`keyboard()`): R, Space and Enter exist.
- 1.5 Tilt: confirmed, three senders, `still = true` in the renderer. `rx` still reaches the `drift` uniform, but `shine` is 0 when still, so it has no visible effect.
- 1.7 Inspector width: confirmed `clamp(280px, 30vw, 360px)`.
- 2.3 `viewport-fit=cover`: already present.
- 4.2 Rolls: confirmed `OPENERS` and the twelve-films test.

---

## Appendix: screenshots

Taken with `E:\tools\shoot\shoot.mjs` (`playwright-core` with the installed Chrome). PR 5 moves it into the repo as `scripts/shoot.mjs`. It visits `/`, scrolls to `#grain`, `#borders`, `#export`, then `/app`, clicks Try a Sample, Adjust, Border, a Shape, Heart, Saved, Zoom and Save, at 1440×900 and 390×844.
