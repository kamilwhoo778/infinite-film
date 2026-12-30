# Landing redesign handoff (item it_16433093)

Stopped 16:00 on 2026-12-30 because the PC was turned off. No code changed yet.
Branch: `redesign-10-landing-motion` (from main 0f2c4e1). Nothing merged.

## What is true now

- `src/Landing.svelte` already has a hero before/after wipe with three looks, a grain
  section with a tap-to-play clip, a borders section and a final text-only section.
- The owner's screenshot is the final section (`#export`): headline, three text columns,
  two buttons, credit. That is the part that looks empty.
- Assets in `public/showcase/`: plaza original/warm/night/mono (900, 1536), grain, road
  120/35mm/instant, waves.mp4 + poster. Seeds for the plaza looks are pinned in
  `src/replay.test.ts`; do not change them.
- Crop shapes (`src/crop.ts`): 4:5, 1:1, 9:16, Cinema = 2.39.

## Plan (next steps, in order)

1. Hero: on load the divider sweeps from all original (split 0) to 50 over ~1.2 s,
   ease-in-out, so the photo visibly turns into film. Reduced motion: start at 50.
2. New section `#looks` after the hero, nav link "Looks": a contact-sheet film strip of
   Original, Amber 400, Neon 800, Grit 400 (sprocket holes, film name on the edge).
   One passive scroll listener + rAF sets `--p` (0-1) on sections in view; each film
   frame reveals over the original with `clip-path`, staggered; the strip drifts with
   `translateX`. Reduced motion or no JS: static, all films shown.
3. Grain: the close-up scales 1 -> 1.5 with `--p` ("zoom into" the grain). Optionally
   autoplay the muted clip when half in view (not under reduced motion or Save-Data).
4. Borders: the three prints start stacked and fan out to their rotations with `--p`.
5. Final section: same headline and dt/dd copy, each fact gets a tile with a motion
   graphic: device tile (photo develops in place, "Nothing uploaded"), full-size tile
   (crop frames 4:5, 1:1, 9:16, Cinema crossfading by opacity), saved-look tile (a
   "Saved look" chip moves from a photo to the next clip). Then the same two CTAs and
   the footer line unchanged.
6. Only transform/opacity/clip-path; lazy images; no new SVG; no glow/gradients.
7. Keep: "Open Editor" -> `onstart()`, "Choose a Photo or Video" -> file picker,
   paste/drop, keys (arrows, Page Up/Down, Space), routes `/app`, `/app?sample=`.
8. Shots at 1440x900 and 390x844 into `docs/redesign/shots/landing/`.
9. `npm test`, `npm run lint`, `npm run build` (take `E:\build.lock`), then PR and merge.
