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

## Second pass: as if Apple or Adobe shipped it

### App designer (Apple Photos, Lightroom)

- **Fixed, the biggest problem:** the preview didn't show the photo. It added live grain, flicker, dust specks, a running scratch, gate weave, mouse tilt and a light sweep, none of which were in the saved file. Photos and Lightroom treat the preview as the truth. The preview is now static and matches the export pixel for pixel at screen size, and new looks crossfade in.
- **Fixed:** a look's name now says where it comes from ("Inspired by Kodak Portra 400"), the way Lightroom profiles are named.
- **Open:** no zoom to 100% in the editor, so grain can only be judged after export.
- **Open:** no side-by-side of two looks, and no way to sort or browse looks by stock.

### App developer (Adobe colour pipeline)

- **Fixed:** colour was adjusted in display space with additive tints. It's now developed in linear light: exposure, a 3×3 dye crosstalk matrix, then a per-channel S-curve on stops around mid grey (film's toe, shoulder and colour crossover), then hue-selective rendering of greens, skin and skies, then saturation by tone.
- **Fixed:** grain was a smooth overlay whose size was tied to the preview, so it looked blurry when exported at full size. Grain is now defined as grains across the frame's short side for each stock and ISO, and drawn at the output resolution. It's crisp at 100% on a 24 MP file and averages out on smaller views the way a scan does. Colour stocks have partly coloured dye-cloud grain; black and white is neutral.
- **Fixed:** whites printed as dull grey. The curve is normalised so scene white reaches paper white.
- **Open:** rendering is 8-bit per channel. A 16-bit (half-float) pipeline and TIFF export would remove the risk of banding in smooth skies after strong curves.

### Photographer

- **Fixed:** there are now 12 stocks inspired by Kodak Portra 400, Ektar 100, Gold 200, Vision3 500T, Kodachrome 64, Tri-X 400 and T-Max 100, Fujifilm Pro 400H, Superia 400 and Velvia 50, CineStill 800T and Ilford HP5 Plus. Each roll still varies slightly.
- **Note:** these are inspired looks, not official emulations. Brand names are used only to describe the inspiration.

## Third pass: tester and film photographer

- **Fixed: crushed blacks and clipped whites.** Colour negative has very wide latitude: 2 to 3 stops under and several stops over, and scanned highlights effectively never clip ([PetaPixel](https://petapixel.com/2016/03/29/exposure-affects-film-photos/), [Kubus Photo on Portra 400](https://www.kubusphoto.com/blog/kodak-portra-400-review)). Lab scans also keep shadow detail; Noritsu scans especially are described as flatter, with more highlight and shadow detail ([Kubus Photo](https://www.kubusphoto.com/blog/noritsu-vs-frontier-scans)). The tone curve is now a filmic toe and shoulder with scene white at about 96%. Measured on the landing photos: 0% clipped highlights, and the darkest 0.5% sit at 2–120 out of 255 instead of 0. Sources are paraphrased.
- **Fixed: looks changed on their own** in the editor. Autoplay is gone.
- **Fixed: switching looks.** Swiping works like a card: left or up for next, right to like and keep, down to go back. A tap does nothing, so looks no longer change by accident.
- **Fixed: no zoom.** The editor has a real 100% view rendered at full resolution, and the landing photos open full screen with Fit/100% and Film/Original.
- **Fixed: portrait iPad editing.** The photo now gets the full width, with the controls in a two-column card directly under it.
