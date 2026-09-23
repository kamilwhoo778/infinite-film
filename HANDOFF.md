# Infinite Film — Handoff

Repo: `barba-js-plugin-barba-js-claude` (Vite + vanilla JS + Barba.js SPA transitions + GSAP).
Two pages sharing one `src/main.js` module: `index.html` (landing) and `lab.html` (the Preset Lab editor).

**⚠️ Nothing in this session is committed.** All changes below are uncommitted working-tree
edits. Run `git status` / `git diff` first to see the full diff before doing anything else.

## Run it

```bash
npm run dev          # vite dev server
npm run build         # production build — must pass with zero errors
npm run test:ui       # Playwright, 17 tests — must stay green
```

There is no separate lint step. Treat `npm run build` + `npm run test:ui` both passing as the
baseline gate before/after any change.

## Key files

- `lab.html` — the editor: command rail, adjustments panel (tabs, sliders, footer), Export /
  Inspect / Roll / Contact-sheet dialogs.
- `index.html` — landing page.
- `src/main.js` — **everything is in one file**: Barba routing (`initHome`/`initLab`), the film
  presets (`looks` array), the processing pipeline (`buildFilmStyle`, `buildToneCurve`,
  `applyToneCurveAndGrain`, `renderPhotoBlob` for export), all DOM wiring/event handlers.
- `src/styles.css` — one big stylesheet with several historical "passes" stacked in cascade
  order (older rules get overridden by later ones — see gotcha below).
- `src/apple-tokens.css` — design tokens: colors (`--label`, `--accent`, `--bg*`, `--fill*`),
  spacing (`--space-*`), radii (`--radius-*`), motion (`--ease-out`, `--duration-*`), and the
  new type scale (`--ui-2xs` … `--ui-xl`).
- `tests/lab.spec.js`, `tests/home.spec.js` — Playwright coverage, run against the dev server.

## What changed this session (chronological, all uncommitted)

1. **Command rail redesign** — from boxed/pill buttons to a quiet typographic command system
   (later revised again, see #9).
2. **Adjustments panel redesign** — Basic/Film tabs (`role="tab"`, arrow-key switching), sticky
   header/footer, graphite surface, slider/label typography.
3. **Modal redesign** — Export/Inspect/Roll/Contact-sheet brought into the same dark/graphite
   language (Export panel used to be a light card — that was the biggest inconsistency).
4. **Processing pipeline overhaul** (the biggest structural change) — replaced CSS `contrast()`
   + a screen-space gradient overlay with a shared **tone-curve LUT** (`buildToneCurve`):
   - Real photographic S-curve (smooth shoulder/toe, no hard clipping).
   - True luminance-based split-toning (shadow/highlight tint keyed to actual pixel tone, not
     screen position).
   - Grain rebuilt on fractal SVG turbulence (shared between live preview and export), applied
     as a luminance-only multiplicative factor (no RGB color noise), size derived from actual
     image resolution (not viewport), amplitude weighted down in deep shadows/highlights.
   - Skin-tone/vibrance protection pass in the export pixel loop.
   - Preview (SVG `feComponentTransfer`) and export (canvas LUT) share the exact same curve math
     for parity — verified numerically via a throwaway Playwright script (avg luminance/sat
     matched within ~1 unit / 0.003 between the two).
5. **Grading pushed punchier** twice (first "Fuji X Weekly" direction, then further toward a
   presets.io "Flash" reference) — steeper `contrastPower`, deeper black floor, stronger
   split-tone strength, bumped per-preset `contrast`/`saturation` baselines. See the `looks`
   array and the `curve` block inside `buildFilmStyle`.
6. **Landing page** — replaced the old "Film DNA" section (three *fictional* preset names, zero
   images) with a real 4-tile showcase rendered through the actual pipeline (`dna-grid`,
   built in `initHome`). Removed the camera-mechanics detail sub-section (pure decoration, not
   related to showing filters). De-pilled the hero CTA to match the app's text+underline
   language.
7. **Fixed `scroll-behavior: smooth`** — it was set globally on `html` and was fighting with
   ~10 GSAP ScrollTrigger `scrub` parallax animations on the landing page (documented GSAP
   gotcha). Removed; the one intentional smooth-scroll (upload CTA) uses the JS
   `scrollIntoView({behavior:'smooth'})` API directly, unaffected.
8. **"Apple-like" button material pass** — rail/tab/footer/modal buttons got a real rounded-rect
   hover/press fill (`--fill-3`/`--fill-2`) instead of flat text-only; Reroll / active Controls /
   Save develop / primary Export option got a translucent vermilion tint (~12% alpha) — a real
   button, not a solid filled pill and not bare text.
9. **Zoom/pan on the main canvas** (previously missing entirely) — scroll/pinch to zoom toward
   cursor (1×–4×), drag to pan, double-click/tap to zoom-in-or-reset. Implementation: a new
   `.lab-photo-zoom` wrapper div (`data-photo-zoom` in `lab.html`) holds photo + bloom +
   halation + grain + vignette + original-compare layers as one transformed unit; viewfinder
   corner brackets and HUD text stay outside it (fixed). Zoom-percent readout badge
   (`[data-zoom-readout]`).
10. **Typography token scale** — `--ui-2xs..--ui-xl` in `apple-tokens.css`, applied to ~23
    previously-arbitrary font-size declarations across the editor chrome only (rail, panel,
    modals). Landing page's editorial `clamp()` display headings deliberately left alone — those
    are intentionally fluid per-section, not app chrome.
11. **Bug found and fixed via the button-material change**: `.lab-toolbar` used
    `align-items: stretch`, which silently stretched every rail button to the full row height
    (144px on mobile) — invisible until buttons got a real background fill and it showed up as a
    giant vermilion pillar. Changed to `align-items: center`. Re-verified all breakpoints + full
    suite after.

## Known, disclosed gaps (not done — don't assume otherwise)

- No true zoom/pan on the *Inspect modal* image (it has its own separate 50/100/200% zoom
  buttons, unrelated to the new main-canvas zoom).
- Landing-page nav/CTAs intentionally still use an underline pattern, not the app's rounded-fill
  button material — different context (editorial marketing vs. working tool), not an oversight.
- No touch pinch-to-zoom gesture math on the main canvas (wheel/trackpad zoom works; single-finger
  drag-to-pan works via Pointer Events; true two-finger pinch is not implemented).
- Typography token pass covered the editor only, not a full site-wide audit.

## Environment/tooling gotchas (not app bugs)

- Grain sizing/scaling logic (`computeGrainPixelSize`, `applyGrainSize`) intentionally reads the
  **wrap's** `clientWidth`, not the photo's own `getBoundingClientRect()` — the photo can be
  scaled by the new zoom transform, and grain must stay tied to the frame's real display size.
  If you touch zoom or grain sizing, keep this distinction.
- `buildFilmStyle`/`buildToneCurve` are called from three places that must stay in sync: live
  preview `render()`, `renderPhotoBlob()` (JPG export), and the landing page's `dna-grid`
  builder in `initHome`. If you change the curve/grain math, all three consume the same
  functions — you shouldn't need to touch each site individually, but re-verify each still
  calls `buildToneCurve` before using `.curve.lut8`/`.svgTables`.
- `sessionStorage` (`if-develop-session`) persists editor state (look, locks, history) across
  reloads — expected behavior, not a bug, if values look "already modified" on a fresh load
  during testing.
- CSS has several stacked "cascading passes" from before and during this session (search for
  comments like "Quiet professional lab", "Docked develop workspace", "Modal dialogs"). Later
  rules win via source order for equal-specificity selectors. When adding new overrides, either
  match/exceed the specificity of what you're overriding, or append your rule after it in file
  order — don't assume the last-written selector in the file always wins without checking
  specificity first.

## Suggested next steps

- Full accessibility pass (focus trap edge cases, screen-reader labels on the new zoom controls).
- Touch pinch-to-zoom on the main canvas.
- Decide whether to commit — nothing from this session is in git yet.
