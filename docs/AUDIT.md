# Audit: six points of view

Each section lists what works, what doesn't, and what was changed in this pass. "Open" items are not built yet.

## Photographer

- Works: film families are distinct; highlight shoulder, halation and ISO-scaled grain read as film, not a filter. The saved JPEG is full resolution with the look baked in.
- Problem: exports were named only after the look, so a shoot of 40 frames turned into 40 unrelated files. **Fixed:** exports now start with the original file name (`DSC_0042_sorrel-400_1xecjc.jpg`).
- Problem: grain at ISO 3200 hides fine detail on small prints. That's the intended look, and Strength scales the whole treatment back.
- **Fixed:** JPEG exports keep EXIF (camera, lens, date) with orientation reset and the thumbnail removed. **Fixed:** separate Grain and Damage sliders, 0–200%, saved with each look.

## Influencer

- Works: the live demo shows what the app does in under 3 seconds, and look names make good captions.
- Problem: on a phone, Save dropped the file into Downloads, three taps away from Instagram. **Fixed:** on touch devices Save and Export open the share sheet (Photos, Instagram, Messages). If sharing isn't available, the file downloads.
- Problem: a shared link showed no preview card. **Fixed:** added Open Graph and Twitter card tags.
- **Fixed:** Format offers 4:5, 1:1 and 9:16 crops, for photos and videos. **Fixed:** the preview card is now an absolute 1200×630 JPEG made with the app.

## Cinematographer

- Works: video gets per-frame moving grain, exposure flicker and changing scratches in both preview and export. The on-screen preview adds gate weave and projector flicker.
- **Fixed:** frame-exact WebCodecs export, usually faster than real time, at up to 1920 px (2560 px on fast machines). **Fixed:** a 2.39:1 Cinema format that exports at 24 fps. Gate weave and flicker are baked into exported frames.

## Web designer

- Works: system type, glass bars, one accent colour and generous spacing.
- Problem: on desktop the headline pushed the print down to about a third of the screen. **Fixed:** at 1024 px and wider, the headline sits on the left and the print fills the right.
- Problem: nothing said that tapping the photo rolls a new film. **Fixed:** a hint under the description while the demo is showing.

## App designer

- Works: one primary action per screen, spring motion, haptics on Android, hold-to-compare, toasts and reduced-motion support.
- **Fixed:** the compare button is labelled Before on larger screens, and a one-time tip explains it. **Fixed:** swipe left or right between looks, Previous look, ←/→ keys and ⌘/Ctrl+Z, with a 50-look history.
- **Fixed:** controls were too big. Every control, heading and the toolbar were scaled down, with the slider kept wide.

## App developer

- Works: a single WebGL2 context in a worker, deterministic seeds, tiled full-resolution export, an offline service worker, and strict TypeScript plus Svelte checks.
- Problem: nothing ran the checks on pull requests. **Fixed:** added a GitHub Actions workflow running test, lint and build.
- Problem: the look descriptions had no tests. **Fixed:** added a test covering family, ISO and tag consistency.
- **Fixed:** video export uses WebCodecs, falling back to MediaRecorder. The encoder loads only on first export, so the app's first load stays at about 76 kB of JavaScript.
