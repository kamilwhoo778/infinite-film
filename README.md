# Infinite Film

The site opens on a landing page at `/`: one photo split between the original and three film looks, a grain close-up with a video that plays on request, the borders, and what happens to your files. The build renders it into `index.html` (`prerender.ts`), so it reads without scripts. The three looks were developed by this app from their seeds (1168, 1770, 3695). The originals are from Unsplash and Pexels, used under their free licences.

Open editor goes to `/app`, which has its own page (`app.html`) and starts empty, ready for a photo or a video. `/app?sample=<seed>` opens the sample photo in that look. Dropping or pasting a file anywhere works too.

The looks need WebGL 2. The editor tries a worker first, then the page itself. Without WebGL 2 it says so and offers another try, another file or the way back. The renderer reports why something failed (`decode`, `render`), and the editor turns that into words and the next step.

In the editor, the photo works like a card. Swipe left for the next film and right for the one before. Double-tap, pinch, double-click or the 100% button opens a full-resolution view rendered exactly like Save. Drag to look around, and double-tap, Fit or Esc to return. Looks never change on their own.

On tablets and desktops (760 px and wider) every control sits in a panel beside the photo, with New film, Before, the heart and Save always visible. Phones keep the controls under the photo, within thumb reach. Hold Before to see the original. Film, Adjust and Border group the controls. On an iPad held upright the panel folds away. Double-click a slider to reset it. Format crops to 4:5 or 1:1 for feeds, 9:16 for Stories or 2.39:1 Cinema.

Keys (⌘ on a Mac, Ctrl elsewhere; ignored while a dialog is open or a slider has focus):

| Key | Action |
|---|---|
| → , Space, Enter | Next look (Space and Enter not on a focused button) |
| ← | Look before |
| ⌘Z | Previous Look (it does not undo slider moves) |
| R | New roll |
| L | Heart: save or remove the look |
| S, ⌘S | Save the photo |
| ⌘O | Open a photo or video |
| B (hold) | Before: show the original |
| Z | 100% at the centre |
| Esc, 0 | Back to fit |

Browser keys stay free: ⌘1–⌘9, ⌘0, ⌘+ and ⌘− are not taken.

On phones, Save and Export open the share sheet. Exports keep the original file name, and JPEG exports keep the camera's EXIF data (orientation reset, thumbnail removed).

## Run and deploy

Use Node 22.12+ or 24. Run `npm ci` and `npm run dev`. Use `npm test` for generator tests, `npm run lint` for ESLint and `npm run build` for strict Svelte/TypeScript checks and the static build. Serve the result with `npx vite preview`.

Cloudflare Pages uses the project root, build command `npm run build` and output directory `dist`. Alternatively upload the contents of dist directly. Test offline on HTTPS or localhost after the service worker finishes installing. Use a current browser with WebGL2 and worker OffscreenCanvas. File format support depends on native decoding.

## Video

Choose Use my video, or drop or paste any video file. The film look plays live on the clip, with grain, flicker, scratches and gate weave changing every frame.

Export decodes and encodes every frame with WebCodecs (Mediabunny), so it is frame-exact and usually faster than real time. Output is H.264 MP4 where supported, otherwise VP9 WebM, at up to 1920 px on the long edge (2560 px on machines with 8 or more cores), with the original sound. Cinema exports at 24 fps; other formats keep the source frame rate. Tap Export again to stop. Browsers without WebCodecs fall back to a real-time recording at up to 1280 px. WebCodecs needs HTTPS or localhost. Video skips the film border.

## Saved looks

Tap the heart under the print (or press L) to save the current look. The saved look keeps its recipe seed, opacity and Frame setting. Open Saved in the top right and choose Use to replay that exact look on the current photo. With no photo loaded, Use opens the file picker and applies the look to the photo you choose. Rolling afterwards continues with new looks as usual.

Saved looks live in this browser's local storage, with no account and no server. They stay until the browser's site data is cleared, and each browser or device keeps its own list. Only seeds, look names and settings are stored, never photos.

## Rendering

Svelte handles input. A worker loads Three.js and owns the only WebGL2 context. The preview is the photo itself: no tilt, light sweep or moving overlays, so what you see is what Save produces.

Each look is one of 12 stocks in `src/engine.ts`, inspired by Kodak, Fujifilm, CineStill and Ilford films. The shader develops colour in linear light, in this order:

1. Exposure and a 3×3 dye crosstalk matrix.
2. Per-channel contrast around mid grey (colour crossover), then a filmic curve with a soft toe and a shoulder that never clips. Scene white prints just under paper white (about 96%), and blacks stay lifted on negative stocks, as on a lab scan.
3. Lift and paper-white colours.
4. Hue-selective rendering of greens, skin and skies, then saturation by tone.

Grain is defined per stock and ISO as grains across the short side of the frame and drawn at the output resolution. It is crisp at 100% on full-size exports and averages out on smaller previews, like a scan. Halation, vignette, leaks, burns, dust and scratches follow.

Full-resolution JPEG export renders in overlapping 1536 px tiles at quality 0.95 and keeps the original EXIF. The filename ends with the base-36 seed. Call `develop(parseInt(code, 36))` from `src/engine.ts` to replay a recipe. Looks saved before the colour rewrite replay as the new stocks.

## 30-second demo

- **0–5 s** Let the canister turn. Choose Try a sample or drop a photo with bright highlights and deep shadows.
- **5–10 s** Watch the leader pull through. Move the pointer across the print to catch the light.
- **10–20 s** Click three times, pausing between exposures. Point out the changing grain, edge detail and stock names.
- **20–25 s** Sweep Opacity down to zero, then back to about 80%.
- **25–30 s** Press S. Watch the print lift and open the downloaded JPEG to show the flat result.
