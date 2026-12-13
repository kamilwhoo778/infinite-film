# Infinite Film

Drop a photo, tap the print to roll again, adjust opacity and save. Space or Enter rolls a new look. S saves. Drop or paste another photo to replace the current one. On touch devices you can also reload to return to the file picker. Everything runs locally. Reloading clears the photo.

## Run and deploy

Use Node 22.12+ or 24. Run `npm ci` and `npm run dev`. Use `npm test` for generator tests, `npm run lint` for ESLint and `npm run build` for strict Svelte/TypeScript checks and the static build. Serve the result with `npx vite preview`.

Cloudflare Pages uses the project root, build command `npm run build` and output directory `dist`. Alternatively upload the contents of dist directly. Test offline on HTTPS or localhost after the service worker finishes installing. Use a current browser with WebGL2 and worker OffscreenCanvas. File format support depends on native decoding.

## Rendering

Svelte handles input. After first paint, a worker loads Three.js and owns the only WebGL2 context. The canister, label, leader and frames are generated locally. A seeded shader bakes each look once per preview. A separate scene pass handles motion and opacity. Full-resolution JPEG export reuses the look shader in overlapping tiles at quality 0.92, with opacity and the film border baked in. Frames extend outside the original photo and grow with opacity. Framed JPEGs are larger than the source. Clean rolls and zero opacity preserve the original dimensions. No 3D presentation effects are saved. Maximum dimensions depend on browser canvas limits and device memory.

The filename ends with the base-36 seed. To replay a recipe in code, call `develop(parseInt(code, 36))` from `src/engine.ts`. Opacity is independent of the recipe. A 32-bit sequence supplies billions of variations and skips consecutive repeats of a film family. The six families are creative interpretations.

Reduced motion, low battery where detectable, limited hardware and sustained slow rendering switch to a static front view with crossfades. Browser support determines available power hints and device orientation events. No motion permission prompts are shown.

## 30-second demo

- **0–5 s** Let the canister turn. Drop a photo with bright highlights and deep shadows.
- **5–10 s** Watch the leader pull through. Move the pointer across the print to catch the light.
- **10–20 s** Click three times, pausing between exposures. Point out the changing grain, edge detail and stock names.
- **20–25 s** Sweep Opacity down to zero, then back to about 80%.
- **25–30 s** Press S. Watch the print lift and open the downloaded JPEG to show the flat result.
