# Infinite Film

Pick Photo or Video on the start screen. Drop a file or choose Try a sample, then tap the print or New film to roll again, adjust Strength and save. Each look shows its film family, a short description and tags for grain, glow, light leaks and edge burns. Space or Enter rolls a new look. S saves. Drop or paste another photo to replace the current one. The included WebP sample comes from the original project and works offline. Choose My photo to replace it. On touch devices you can also reload to return to the file picker. Photo processing and Save work locally, including offline. Reloading clears the photo.

## Run and deploy

Use Node 22.12+ or 24. Run `npm ci` and `npm run dev`. Use `npm test` for generator tests, `npm run lint` for ESLint and `npm run build` for strict Svelte/TypeScript checks and the static build. Serve the result with `npx vite preview`.

Cloudflare Pages uses the project root, build command `npm run build` and output directory `dist`. Alternatively upload the contents of dist directly. Test offline on HTTPS or localhost after the service worker finishes installing. Use a current browser with WebGL2 and worker OffscreenCanvas. File format support depends on native decoding.

## Video

Choose Video, or drop or paste any video file. The film look plays live on the clip, with grain that moves from frame to frame. Export plays the clip once in real time, runs every frame through the look at up to 1280 px on the long edge and records it with the original sound. Chrome and Safari save MP4 where supported, other browsers save WebM. Video skips the film border. Export needs MediaRecorder and canvas capture; without them the preview still works and Export is disabled.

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
