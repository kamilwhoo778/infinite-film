# Infinite Film

The site opens on a scrolling landing page at `/`: a filmed video hero, a before/after that develops as you scroll, one real photo per film family, a grain close-up, filmed videos, the crop formats and a closing call to action. Start filming, or dropping or pasting a file anywhere, opens the editor at `/app`. The editor code loads only then (and is prefetched after a few seconds). The landing media lives in `public/showcase/`. Every "after" image and video was developed by this app. The originals are from Unsplash and Pexels, used under their free licences.

In the editor, the sample photo develops a new film look every few seconds until you touch anything. Choose Use my photo or Use my video, or drop or paste a file.

On tablets and desktops (760 px and wider) every control sits in a panel beside the photo, with New film, Before, the heart and Save always visible. Phones keep the controls under the photo, within thumb reach. Tap the print, swipe left or press → for a new film. Swipe right, press ← or ⌘/Ctrl+Z, or choose Previous look to go back. Hold Before to see the original. The chips above the toolbar switch the slider between Strength, Grain and Damage (dust, scratches, leaks and burns, 0–200%). Double-click a slider to reset it. Format crops to 4:5 or 1:1 for feeds, 9:16 for Stories or 2.39:1 Cinema. S saves, L saves the look.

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

Svelte handles input. After first paint, a worker loads Three.js and owns the only WebGL2 context. The canister, label, leader and frames are generated locally. A seeded shader bakes each look once per preview. A separate scene pass handles motion and opacity. Full-resolution JPEG export reuses the look shader in overlapping tiles at quality 0.92, with opacity and the film border baked in. Frames extend outside the original photo. The Frame switch overrides random frame selection until reload. Opacity controls the colour treatment independently. Framed JPEGs are larger than the source. Switch Frame off to preserve the original dimensions. No 3D presentation effects are saved. Maximum dimensions depend on browser canvas limits and device memory.

The filename ends with the base-36 seed. To replay a recipe in code, call `develop(parseInt(code, 36))` from `src/engine.ts`. Opacity is independent of the recipe. A 32-bit sequence supplies billions of variations and skips consecutive repeats of a film family. The six families are creative interpretations.

Reduced motion, low battery where detectable, limited hardware and sustained slow rendering switch to a static front view with crossfades. Browser support determines available power hints and device orientation events. No motion permission prompts are shown.

## 30-second demo

- **0–5 s** Let the canister turn. Choose Try a sample or drop a photo with bright highlights and deep shadows.
- **5–10 s** Watch the leader pull through. Move the pointer across the print to catch the light.
- **10–20 s** Click three times, pausing between exposures. Point out the changing grain, edge detail and stock names.
- **20–25 s** Sweep Opacity down to zero, then back to about 80%.
- **25–30 s** Press S. Watch the print lift and open the downloaded JPEG to show the flat result.
