# Audit: six points of view

Each section lists what works, what doesn't, and what was changed in this pass. "Open" items are not built yet.

## Photographer

- Works: film families are distinct; highlight shoulder, halation and ISO-scaled grain read as film, not a filter. The saved JPEG is full resolution with the look baked in.
- Problem: exports were named only after the look, so a shoot of 40 frames turned into 40 unrelated files. **Fixed:** exports now start with the original file name (`DSC_0042_sorrel-400_1xecjc.jpg`).
- Problem: grain at ISO 3200 hides fine detail on small prints. That's the intended look, and Strength scales the whole treatment back.
- Open: EXIF (camera, lens, date) is dropped on export. Open: there's no separate grain or leak control, only Strength.

## Influencer

- Works: the live demo shows what the app does in under 3 seconds, and look names make good captions.
- Problem: on a phone, Save dropped the file into Downloads, three taps away from Instagram. **Fixed:** on touch devices Save and Export open the share sheet (Photos, Instagram, Messages). If sharing isn't available, the file downloads.
- Problem: a shared link showed no preview card. **Fixed:** added Open Graph and Twitter card tags.
- Open: no 4:5 or 9:16 crop for feed and Stories. Open: the preview image is a relative WebP, and some platforms want an absolute JPEG URL.

## Cinematographer

- Works: video gets per-frame moving grain, exposure flicker and changing scratches in both preview and export. The on-screen preview adds gate weave and projector flicker.
- Problem: export is capped at 1280 px and recorded in real time at 30 fps, so a 24 fps cadence and 4K masters aren't possible.
- Open: an optional 2.39:1 letterbox, a 24 fps export, and higher export resolution on fast machines.

## Web designer

- Works: system type, glass bars, one accent colour and generous spacing.
- Problem: on desktop the headline pushed the print down to about a third of the screen. **Fixed:** at 1024 px and wider, the headline sits on the left and the print fills the right.
- Problem: nothing said that tapping the photo rolls a new film. **Fixed:** a hint under the description while the demo is showing.

## App designer

- Works: one primary action per screen, spring motion, haptics on Android, hold-to-compare, toasts and reduced-motion support.
- Problem: the compare button is icon-only. It has a tooltip and an accessible label; a first-run hint would help.
- Open: swipe between looks, undo to the previous look, and a short look history.

## App developer

- Works: a single WebGL2 context in a worker, deterministic seeds, tiled full-resolution export, an offline service worker, and strict TypeScript plus Svelte checks.
- Problem: nothing ran the checks on pull requests. **Fixed:** added a GitHub Actions workflow running test, lint and build.
- Problem: the look descriptions had no tests. **Fixed:** added a test covering family, ISO and tag consistency.
- Open: video export depends on MediaRecorder and real-time playback. A WebCodecs encoder would be frame-exact and faster than real time.
