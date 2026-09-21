# Infinite Film

A tactile, editorial Lightroom preset generator concept built around controlled film DNA, photography-first interaction, and real XMP export.

## What is included

- Barba.js page transitions between the landing experience and preset lab
- GSAP intro, shutter, scroll, preset, and contact-sheet motion
- Controlled film-look families with nearby “More like this” mutations
- Parameter locks, custom controls, original-image hold, and darkroom/light modes
- Six-frame contact sheet selection
- Client-side Lightroom-compatible XMP export
- Responsive layouts and reduced-motion support

## Run locally

```bash
npm install
npm run dev
```

Build the production bundle with:

```bash
npm run build
```

## Deploy to Cloudflare Pages

This is a Vite project, so Cloudflare Pages must publish the generated
`dist` directory instead of the repository root.

Use these build settings in **Workers & Pages → filmn → Settings → Builds**:

- Framework preset: `Vite`
- Build command: `npm run build`
- Build output directory: `dist`
- Root directory: leave empty
- Node.js version: `20.19` or newer

The included `wrangler.toml` also declares `dist` as the Pages output directory.
After changing the settings, retry the latest deployment or push a new commit.

## Stack

Vite, vanilla JavaScript, GSAP + ScrollTrigger, Barba.js, Instrument Sans, and IBM Plex Mono.

The demo photograph was generated specifically for this project and is stored locally in `public/assets`.
