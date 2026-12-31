# Landing motion (item it_16433093)

Shipped in `src/Landing.svelte` on branch `redesign-10-landing-motion`.

| Scene | What moves | Shows |
|---|---|---|
| Hero | Film sweeps over the plain photo once on load, frame settles from 1.07 | What a look does |
| Looks (`#looks`, new) | Sticky roll of Original, Amber 400, Neon 800, Grit 400; scroll pulls it sideways and develops each frame | Every look is its own film |
| Grain | Close-up zooms in up to 1.85x with scroll; clip autoplays muted when half in view | Grain at full size, moving in video |
| Borders | Prints dealt out from one stack | 120, 35 mm, instant borders |
| Final | Three tiles play once: develops on device, crop frames 4:5/1:1/9:16/Cinema, saved look carried to the next clip | The three facts |

- Scroll progress `--p`: CSS `animation-timeline: view()` where supported, else a passive scroll + rAF script.
- Everything scroll-driven sits under `.lp-live`; reduced motion and no script show the still, finished version.
- Easing: M3 emphasized decelerate `cubic-bezier(0.05, 0.7, 0.1, 1)` and standard `cubic-bezier(0.2, 0, 0, 1)`.
- Shots: `docs/redesign/shots/landing/` (1440, 390, 1440-reduced).

## Follow-up

3D clip of the prints falling into a fan: `3d/prints.py` + `3d/encode.ps1` (follow-up PR, render only with more
than 3 GB free and under `E:\build.lock`).
