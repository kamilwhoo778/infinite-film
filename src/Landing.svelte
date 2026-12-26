<script lang="ts">
  import { onMount } from "svelte";
  import { families } from "./engine";

  let { onstart }: { onstart: (file?: File) => void } = $props();
  let picker: HTMLInputElement;
  let dragging = $state(false);
  const reduced =
    typeof matchMedia !== "undefined" &&
    matchMedia("(prefers-reduced-motion: reduce)").matches;

  const S = "/showcase/";
  /** One real photo per film family, each developed by the app itself. */
  const gallery = [
    { img: "portrait", family: 0, look: "Alba 800" },
    { img: "lake", family: 1, look: "Nival 400" },
    { img: "city", family: 2, look: "Talis 800" },
    { img: "beach", family: 3, look: "Oriel 400" },
    { img: "studio", family: 4, look: "Slate 800" },
    { img: "road", family: 5, look: "Vireo 200" },
  ];
  const strip = [
    "road",
    "friends",
    "lake",
    "portrait",
    "food",
    "city",
    "beach",
    "studio",
  ];

  /** Adds `in` once the element scrolls into view. */
  function reveal(node: HTMLElement) {
    if (reduced || !("IntersectionObserver" in window)) {
      node.classList.add("lp-in");
      return;
    }
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          node.classList.add("lp-in");
          io.disconnect();
        }
      },
      { threshold: 0.18, rootMargin: "0px 0px -6% 0px" },
    );
    io.observe(node);
    return { destroy: () => io.disconnect() };
  }

  /** Sets --p from 0 to 1 while a tall section scrolls past its sticky child. */
  // Plain set on purpose: nothing renders from it.
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  const tracked = new Set<HTMLElement>();
  function progress(node: HTMLElement) {
    tracked.add(node);
    update();
    return { destroy: () => tracked.delete(node) };
  }
  let frame = 0;
  function update() {
    frame = 0;
    const vh = innerHeight;
    for (const node of tracked) {
      const r = node.getBoundingClientRect();
      const span = Math.max(1, r.height - vh);
      const p = reduced ? 1 : Math.min(1, Math.max(0, -r.top / span));
      node.style.setProperty("--p", p.toFixed(4));
    }
  }
  const onscroll = () => {
    frame ||= requestAnimationFrame(update);
  };

  /** Plays muted showcase videos only while they are on screen. */
  function autoplay(video: HTMLVideoElement) {
    video.muted = true;
    if (reduced) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) video.play().catch(() => {});
        else video.pause();
      },
      { threshold: 0.25 },
    );
    io.observe(video);
    return { destroy: () => io.disconnect() };
  }

  let flipped = $state<Record<string, boolean>>({});
  let nav = $state(false);
  onMount(() => {
    const top = () => (nav = scrollY > 40);
    top();
    addEventListener("scroll", top, { passive: true });
    return () => removeEventListener("scroll", top);
  });
</script>

<svelte:window
  {onscroll}
  onresize={update}
  onpaste={(e) => {
    const f = e.clipboardData?.files[0];
    if (f) onstart(f);
  }}
  ondragover={(e) => {
    e.preventDefault();
    dragging = true;
  }}
  ondragleave={(e) => {
    if (!e.relatedTarget) dragging = false;
  }}
  ondrop={(e) => {
    e.preventDefault();
    dragging = false;
    const f = e.dataTransfer?.files[0];
    if (f) onstart(f);
  }}
/>

<input
  type="file"
  hidden
  accept="image/*,video/*,.heic,.heif"
  bind:this={picker}
  onchange={() => {
    const f = picker.files?.[0];
    picker.value = "";
    if (f) onstart(f);
  }}
/>

<div class="landing" class:dragging>
  <nav class:lp-solid={nav}>
    <span class="lp-brand">
      <svg aria-hidden="true" width="28" height="18" viewBox="0 0 42 26">
        <defs>
          <linearGradient id="nav-loop" x1="0" x2="1">
            <stop offset="0" stop-color="#ff9f0a" />
            <stop offset=".5" stop-color="#ff375f" />
            <stop offset="1" stop-color="#bf5af2" />
          </linearGradient>
        </defs>
        <path
          d="M21 13C-3 -21 -3 47 21 13S45 47 21 13"
          fill="none"
          stroke="url(#nav-loop)"
          stroke-width="4.3"
        />
      </svg>
      Infinite Film
    </span>
    <a class="lp-link" href="#films">Films</a>
    <a class="lp-link" href="#video">Video</a>
    <a class="lp-link" href="#formats">Formats</a>
    <button class="lp-pill lp-small" onclick={() => onstart()}>Start</button>
  </nav>

  <header class="lp-hero">
    <video
      class="lp-hero-video"
      src="{S}balloons.mp4"
      poster="{S}balloons.webp"
      autoplay={!reduced}
      muted
      loop
      playsinline
      preload="auto"
      aria-hidden="true"
    ></video>
    <div class="lp-hero-shade"></div>
    <div class="lp-hero-copy">
      <p class="lp-eyebrow lp-rise">Infinite Film</p>
      <h1 class="lp-rise" style:--d="80ms">
        Every tap.<br /><span class="lp-grad">A new film.</span>
      </h1>
      <p class="lp-lede lp-rise" style:--d="160ms">
        Real grain, glowing highlights and light leaks for your photos and
        videos. Billions of film looks, made on your device.
      </p>
      <div class="lp-ctas lp-rise" style:--d="240ms">
        <button class="lp-pill" onclick={() => onstart()}>Start filming</button>
        <a class="lp-text-link" href="#compare">See it work ›</a>
      </div>
    </div>
    <span class="lp-scroll-cue" aria-hidden="true"></span>
  </header>

  <section class="lp-marquee" aria-label="Photos developed with Infinite Film">
    <div class="lp-track" class:lp-still={reduced}>
      {#each [...strip, ...strip] as name, i (i)}
        <img src="{S}{name}-after.webp" alt="" loading="lazy" />
      {/each}
    </div>
  </section>

  <section id="compare" class="lp-compare" use:progress>
    <div class="lp-sticky">
      <div class="lp-compare-copy">
        <h2>Digital in.<br /><span class="lp-grad">Film out.</span></h2>
        <p>Scroll to develop. Same photo, one tap.</p>
      </div>
      <div class="lp-wipe">
        <img
          src="{S}lake-before.webp"
          alt="A mountain lake, straight from the camera"
        />
        <img
          class="lp-after"
          src="{S}lake-after.webp"
          alt="The same lake developed as Nival 400 slide film"
        />
        <span class="lp-divider" aria-hidden="true"></span>
        <span class="lp-tag lp-left">Digital</span>
        <span class="lp-tag lp-right">Nival 400 · Slide film</span>
      </div>
    </div>
  </section>

  <section id="films" class="lp-films">
    <div class="lp-head" use:reveal>
      <h2>Six films. Endless rolls.</h2>
      <p>
        Every tap picks a family, then varies grain, colour, glow and damage.
        Hover or tap a photo to see the original.
      </p>
    </div>
    <ul class="lp-cards">
      {#each gallery as g, i (g.img)}
        <li use:reveal style:--d="{i * 70}ms">
          <button
            class="lp-card"
            onclick={() => (flipped[g.img] = !flipped[g.img])}
            aria-pressed={!!flipped[g.img]}
            aria-label="{g.look}: show the original"
          >
            <img src="{S}{g.img}-after.webp" alt="" loading="lazy" />
            <img
              class="lp-before"
              class:lp-on={flipped[g.img]}
              src="{S}{g.img}-before.webp"
              alt=""
              loading="lazy"
            />
          </button>
          <div class="lp-card-copy">
            <p class="lp-kind">{families[g.family].kind}</p>
            <strong>{g.look}</strong>
            <span>{families[g.family].text}</span>
          </div>
        </li>
      {/each}
    </ul>
  </section>

  <section class="lp-grain" use:progress>
    <div class="lp-sticky">
      <div class="lp-zoom">
        <img
          src="{S}grain.webp"
          alt="Close-up of film grain on a black and white portrait"
          loading="lazy"
        />
      </div>
      <div class="lp-grain-copy">
        <h2>Real film.<br />Not a filter.</h2>
        <ul>
          <li>
            <strong>Silver grain</strong> that clumps at three sizes and lives in
            the shadows.
          </li>
          <li>
            <strong>Halation</strong>: the red glow film makes around bright
            light.
          </li>
          <li>
            <strong>Dust, scratches and leaks</strong>, with your own Grain and
            Damage sliders.
          </li>
        </ul>
      </div>
    </div>
  </section>

  <section id="video" class="lp-video">
    <div class="lp-head" use:reveal>
      <h2>Moving pictures, too.</h2>
      <p>
        Grain, flicker and gate weave change every frame. Export frame by frame
        with the sound, at 24 fps in Cinema.
      </p>
    </div>
    <div class="lp-clips">
      <figure class="lp-clip lp-tall" use:reveal>
        <!-- svelte-ignore a11y_media_has_caption (silent clip, described below) -->
        <video
          use:autoplay
          src="{S}dancer.mp4"
          poster="{S}dancer.webp"
          loop
          playsinline
          preload="metadata"
        ></video>
        <figcaption>Talis 200 · Cinema stock · 9:16 Stories</figcaption>
      </figure>
      <figure class="lp-clip lp-wide" use:reveal style:--d="120ms">
        <!-- svelte-ignore a11y_media_has_caption (silent clip, described below) -->
        <video
          use:autoplay
          src="{S}waves.mp4"
          poster="{S}waves.webp"
          loop
          playsinline
          preload="metadata"
        ></video>
        <figcaption>Glace 800 · Slide film</figcaption>
      </figure>
    </div>
  </section>

  <section id="formats" class="lp-formats">
    <div class="lp-head" use:reveal>
      <h2>Every shape you post.</h2>
      <p>Crop to your feed, your Stories or a cinema frame in one tap.</p>
    </div>
    <div class="lp-shapes">
      {#each [["4:5", "Feed"], ["1:1", "Square"], ["9:16", "Stories"], ["2.39:1", "Cinema"]] as [ratio, label], i (ratio)}
        <figure use:reveal style:--d="{i * 90}ms">
          <div class="lp-shape" style:aspect-ratio={ratio.replace(":", "/")}>
            <img src="{S}friends-after.webp" alt="" loading="lazy" />
          </div>
          <figcaption><strong>{ratio}</strong> {label}</figcaption>
        </figure>
      {/each}
    </div>
  </section>

  <section class="lp-features">
    <ul>
      {#each [["Private", "Photos and videos never leave your device. No account, no upload."], ["Billions of looks", "Each one has a name and a code, so you can make it again."], ["Saved looks", "Heart a look and use it on your next photo or clip."], ["Straight to Instagram", "On your phone, Save opens the share sheet."]] as [title, text], i (title)}
        <li use:reveal style:--d="{i * 70}ms">
          <strong>{title}</strong><span>{text}</span>
        </li>
      {/each}
    </ul>
  </section>

  <section class="lp-final">
    <div use:reveal>
      <h2>Your next roll<br /><span class="lp-grad">is ready.</span></h2>
      <div class="lp-ctas">
        <button class="lp-pill" onclick={() => onstart()}>Start filming</button>
        <button class="lp-pill lp-ghost" onclick={() => picker.click()}>
          Choose a photo or video
        </button>
      </div>
      <p class="lp-note">Free. Works offline once loaded.</p>
    </div>
  </section>

  <footer>
    <p>
      Film-inspired looks, not official film emulations. Showcase photos from
      Unsplash and videos from Pexels, used under their free licences.
    </p>
  </footer>
</div>

<style>
  .landing {
    --bg: #000;
    --fg: #f5f5f7;
    --dim: #a1a1a6;
    --line: rgb(255 255 255 / 0.12);
    background: var(--bg);
    color: var(--fg);
    min-height: 100svh;
    overflow-x: clip;
  }
  .landing.dragging::after {
    content: "Drop to start";
    position: fixed;
    inset: 12px;
    z-index: 50;
    display: grid;
    place-items: center;
    border: 2px dashed #2997ff;
    border-radius: 24px;
    background: rgb(0 0 0 / 0.6);
    font-size: 22px;
    font-weight: 600;
  }
  .lp-grad {
    background: linear-gradient(90deg, #ff9f0a, #ff375f, #bf5af2);
    -webkit-background-clip: text;
    background-clip: text;
    color: transparent;
  }
  h1,
  h2 {
    margin: 0;
    font-weight: 700;
    letter-spacing: -0.04em;
    line-height: 1.04;
    text-wrap: balance;
  }
  h2 {
    font-size: clamp(32px, 5vw, 60px);
  }
  .lp-head {
    max-width: 760px;
    margin: 0 auto 40px;
    padding: 0 24px;
    text-align: center;
  }
  .lp-head p,
  .lp-compare-copy p {
    margin: 14px auto 0;
    max-width: 46ch;
    color: var(--dim);
    font-size: clamp(16px, 1.6vw, 20px);
    line-height: 1.4;
    text-wrap: balance;
  }

  /* Navigation */
  nav {
    position: fixed;
    inset: 0 0 auto;
    z-index: 20;
    display: flex;
    align-items: center;
    gap: clamp(12px, 3vw, 32px);
    height: calc(48px + env(safe-area-inset-top));
    padding: env(safe-area-inset-top) clamp(16px, 4vw, 48px) 0;
    transition:
      background-color 300ms,
      border-color 300ms;
    border-bottom: 1px solid transparent;
  }
  nav.lp-solid {
    background: rgb(22 22 23 / 0.72);
    backdrop-filter: saturate(180%) blur(20px);
    -webkit-backdrop-filter: saturate(180%) blur(20px);
    border-color: var(--line);
  }
  .lp-brand {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-right: auto;
    font-weight: 600;
    font-size: 15px;
  }
  .lp-link {
    color: var(--dim);
    font-size: 13px;
    text-decoration: none;
  }
  .lp-link:hover {
    color: var(--fg);
  }
  @media (max-width: 560px) {
    .lp-link {
      display: none;
    }
  }

  /* Buttons */
  .lp-pill {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-height: 44px;
    padding: 0 22px;
    border: 0;
    border-radius: 999px;
    background: #0071e3;
    color: #fff;
    font: inherit;
    font-size: 16px;
    font-weight: 500;
    cursor: pointer;
    transition:
      background-color 200ms,
      transform 300ms cubic-bezier(0.34, 1.56, 0.64, 1);
  }
  .lp-pill:hover {
    background: #0077ed;
  }
  .lp-pill:active {
    transform: scale(0.95);
  }
  .lp-pill.lp-small {
    min-height: 28px;
    padding: 0 14px;
    font-size: 12px;
  }
  .lp-pill.lp-ghost {
    background: rgb(255 255 255 / 0.1);
  }
  .lp-pill.lp-ghost:hover {
    background: rgb(255 255 255 / 0.18);
  }
  .lp-pill:focus-visible,
  .lp-card:focus-visible {
    outline: 3px solid #2997ff;
    outline-offset: 3px;
  }
  .lp-text-link {
    color: #2997ff;
    font-size: 16px;
    text-decoration: none;
  }
  .lp-text-link:hover {
    text-decoration: underline;
  }
  .lp-ctas {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 12px 24px;
    margin-top: 28px;
  }

  /* Hero */
  .lp-hero {
    position: relative;
    display: grid;
    place-items: center;
    min-height: 100svh;
    overflow: hidden;
    text-align: center;
  }
  .lp-hero-video {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    animation: settle 2.4s cubic-bezier(0.16, 1, 0.3, 1) both;
  }
  @keyframes settle {
    from {
      transform: scale(1.12);
      filter: brightness(0.4);
    }
  }
  .lp-hero-shade {
    position: absolute;
    inset: 0;
    background:
      radial-gradient(ellipse at center, rgb(0 0 0 / 0.25), rgb(0 0 0 / 0.7)),
      linear-gradient(to bottom, rgb(0 0 0 / 0.2), transparent 30%, #000);
  }
  .lp-hero-copy {
    position: relative;
    padding: 80px 24px 40px;
    max-width: 900px;
  }
  .lp-eyebrow {
    margin: 0 0 10px;
    font-size: 17px;
    font-weight: 600;
    color: var(--dim);
  }
  h1 {
    font-size: clamp(44px, 8.5vw, 104px);
  }
  .lp-lede {
    margin: 20px auto 0;
    max-width: 40ch;
    font-size: clamp(17px, 1.9vw, 22px);
    line-height: 1.4;
    color: #d2d2d7;
    text-wrap: balance;
  }
  .lp-rise {
    animation: rise 1s var(--d, 0ms) cubic-bezier(0.16, 1, 0.3, 1) both;
  }
  @keyframes rise {
    from {
      opacity: 0;
      transform: translateY(24px);
      filter: blur(8px);
    }
  }
  .lp-scroll-cue {
    position: absolute;
    bottom: calc(24px + env(safe-area-inset-bottom));
    left: 50%;
    width: 22px;
    height: 36px;
    margin-left: -11px;
    border: 2px solid rgb(255 255 255 / 0.5);
    border-radius: 12px;
  }
  .lp-scroll-cue::after {
    content: "";
    position: absolute;
    top: 7px;
    left: 50%;
    width: 4px;
    height: 8px;
    margin-left: -2px;
    border-radius: 2px;
    background: #fff;
    animation: cue 1.8s ease-in-out infinite;
  }
  @keyframes cue {
    60% {
      transform: translateY(10px);
      opacity: 0;
    }
  }

  /* Endless strip */
  .lp-marquee {
    padding: 24px 0 8px;
    overflow: hidden;
    mask: linear-gradient(90deg, transparent, #000 8%, #000 92%, transparent);
  }
  .lp-track {
    display: flex;
    gap: 12px;
    width: max-content;
    animation: drift 60s linear infinite;
  }
  .lp-track.lp-still {
    animation: none;
  }
  .lp-track img {
    height: clamp(140px, 22vw, 240px);
    border-radius: 14px;
  }
  @keyframes drift {
    to {
      transform: translateX(-50%);
    }
  }

  /* Before and after on scroll */
  .lp-compare {
    height: 260svh;
  }
  .lp-sticky {
    position: sticky;
    top: 0;
    height: 100svh;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 28px;
    padding: 64px 20px 24px;
  }
  .lp-compare-copy {
    text-align: center;
  }
  .lp-wipe {
    position: relative;
    width: min(1100px, 100%, calc((100svh - 300px) * 1.5));
    aspect-ratio: 1400 / 934;
    border-radius: 20px;
    overflow: hidden;
    box-shadow: 0 30px 80px rgb(0 0 0 / 0.6);
    transform: scale(calc(0.9 + 0.1 * min(1, var(--p, 0) * 3)));
  }
  .lp-wipe img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .lp-wipe {
    --wipe: clamp(0, calc((var(--p, 0) - 0.15) / 0.65), 1);
  }
  .lp-wipe .lp-after {
    clip-path: inset(0 calc((1 - var(--wipe)) * 100%) 0 0);
  }
  .lp-divider {
    position: absolute;
    top: 0;
    bottom: 0;
    left: calc(var(--wipe) * 100%);
    width: 2px;
    background: #fff;
    box-shadow: 0 0 20px rgb(255 255 255 / 0.8);
    opacity: calc(1 - var(--wipe) * var(--wipe) * var(--wipe));
  }
  .lp-tag {
    position: absolute;
    bottom: 16px;
    padding: 6px 12px;
    border-radius: 999px;
    background: rgb(0 0 0 / 0.55);
    backdrop-filter: blur(10px);
    -webkit-backdrop-filter: blur(10px);
    font-size: 13px;
    font-weight: 600;
  }
  .lp-tag.lp-left {
    right: 16px;
    opacity: calc(1 - var(--wipe));
  }
  .lp-tag.lp-right {
    left: 16px;
    opacity: var(--wipe);
  }

  /* Film families */
  .lp-films,
  .lp-video,
  .lp-formats {
    padding: clamp(80px, 14svh, 160px) 0;
  }
  .lp-cards {
    list-style: none;
    margin: 0;
    padding: 0 max(24px, calc((100vw - 1200px) / 2));
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 20px;
  }
  @media (max-width: 900px) {
    .lp-cards {
      grid-auto-flow: column;
      grid-template-columns: none;
      grid-auto-columns: min(78vw, 340px);
      overflow-x: auto;
      scroll-snap-type: x mandatory;
      scrollbar-width: none;
      padding-bottom: 8px;
    }
    .lp-cards li {
      scroll-snap-align: center;
    }
  }
  .lp-card {
    position: relative;
    display: block;
    width: 100%;
    aspect-ratio: 4 / 5;
    padding: 0;
    border: 0;
    border-radius: 20px;
    overflow: hidden;
    background: #111;
    cursor: pointer;
  }
  .lp-card img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    transition:
      transform 1.2s cubic-bezier(0.16, 1, 0.3, 1),
      opacity 500ms;
  }
  .lp-card:hover img {
    transform: scale(1.04);
  }
  .lp-card .lp-before {
    opacity: 0;
  }
  .lp-card .lp-before.lp-on {
    opacity: 1;
  }
  @media (hover: hover) {
    .lp-card:hover .lp-before {
      opacity: 1;
    }
  }
  .lp-card-copy {
    display: grid;
    gap: 4px;
    padding: 16px 4px 0;
  }
  .lp-kind {
    margin: 0;
    font-size: 12px;
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: #2997ff;
  }
  .lp-card-copy strong {
    font-size: 21px;
    letter-spacing: -0.02em;
  }
  .lp-card-copy span {
    color: var(--dim);
    font-size: 15px;
    line-height: 1.4;
  }

  /* Grain zoom */
  .lp-grain {
    height: 220svh;
  }
  .lp-grain .lp-sticky {
    flex-direction: row;
    gap: clamp(24px, 5vw, 72px);
    max-width: 1200px;
    margin: 0 auto;
  }
  .lp-zoom {
    flex: 1.2;
    aspect-ratio: 4 / 3;
    max-height: 70svh;
    border-radius: 20px;
    overflow: hidden;
  }
  .lp-zoom img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    transform: scale(calc(1 + var(--p, 0) * 1.1));
    transform-origin: 55% 35%;
  }
  .lp-grain-copy {
    flex: 1;
    opacity: clamp(0, calc(var(--p, 0) * 4), 1);
    transform: translateY(calc((1 - clamp(0, var(--p, 0) * 4, 1)) * 30px));
  }
  .lp-grain-copy ul {
    list-style: none;
    margin: 28px 0 0;
    padding: 0;
    display: grid;
    gap: 18px;
  }
  .lp-grain-copy li {
    color: var(--dim);
    font-size: 17px;
    line-height: 1.45;
  }
  .lp-grain-copy strong {
    color: var(--fg);
  }
  @media (max-width: 800px) {
    .lp-grain .lp-sticky {
      flex-direction: column;
    }
    .lp-zoom {
      width: 100%;
      flex: none;
      max-height: 44svh;
    }
    .lp-grain-copy h2 br {
      display: none;
    }
  }

  /* Video */
  .lp-clips {
    display: flex;
    justify-content: center;
    align-items: flex-end;
    gap: 20px;
    padding: 0 24px;
    max-width: 1200px;
    margin: 0 auto;
  }
  .lp-clip {
    margin: 0;
  }
  .lp-clip video {
    display: block;
    width: 100%;
    border-radius: 20px;
    background: #111;
  }
  .lp-clip.lp-tall {
    width: min(30%, 320px);
  }
  .lp-clip.lp-wide {
    flex: 1;
  }
  figcaption {
    margin-top: 12px;
    color: var(--dim);
    font-size: 13px;
    text-align: center;
  }
  @media (max-width: 700px) {
    .lp-clips {
      flex-direction: column;
      align-items: center;
    }
    .lp-clip.lp-tall {
      width: 62%;
    }
    .lp-clip.lp-wide {
      width: 100%;
    }
  }

  /* Formats */
  .lp-shapes {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    align-items: flex-end;
    gap: 20px;
    padding: 0 24px;
  }
  .lp-shapes figure {
    margin: 0;
  }
  .lp-shape {
    height: clamp(160px, 26vw, 300px);
    border-radius: 14px;
    overflow: hidden;
    box-shadow: 0 20px 50px rgb(0 0 0 / 0.5);
  }
  .lp-shape img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .lp-shapes figure:last-child .lp-shape {
    height: auto;
    width: min(88vw, clamp(300px, 46vw, 560px));
  }
  .lp-shapes strong {
    color: var(--fg);
  }

  /* Features */
  .lp-features ul {
    list-style: none;
    margin: 0 auto;
    padding: 0 24px;
    max-width: 1100px;
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(230px, 1fr));
    gap: 16px;
  }
  .lp-features li {
    display: grid;
    gap: 8px;
    padding: 28px 24px;
    border-radius: 20px;
    background: #161617;
  }
  .lp-features strong {
    font-size: 19px;
  }
  .lp-features span {
    color: var(--dim);
    font-size: 15px;
    line-height: 1.45;
  }

  /* Final call */
  .lp-final {
    padding: clamp(100px, 18svh, 200px) 24px;
    text-align: center;
  }
  .lp-final h2 {
    font-size: clamp(40px, 7vw, 88px);
  }
  .lp-note {
    margin-top: 16px;
    color: var(--dim);
    font-size: 13px;
  }
  footer {
    padding: 24px;
    border-top: 1px solid var(--line);
    text-align: center;
  }
  footer p {
    margin: 0 auto;
    max-width: 70ch;
    color: #6e6e73;
    font-size: 12px;
    line-height: 1.5;
  }

  /* Scroll reveal */
  .lp-head,
  .lp-cards li,
  .lp-clip,
  .lp-shapes figure,
  .lp-features li,
  .lp-final > div {
    opacity: 0;
    transform: translateY(40px);
    transition:
      opacity 1s var(--d, 0ms) cubic-bezier(0.16, 1, 0.3, 1),
      transform 1s var(--d, 0ms) cubic-bezier(0.16, 1, 0.3, 1);
  }
  :global(.landing .lp-in) {
    opacity: 1 !important;
    transform: none !important;
  }
  @media (prefers-reduced-motion: reduce) {
    .lp-rise,
    .lp-hero-video,
    .lp-scroll-cue::after {
      animation: none;
    }
    .lp-head,
    .lp-cards li,
    .lp-clip,
    .lp-shapes figure,
    .lp-features li,
    .lp-final > div {
      opacity: 1;
      transform: none;
      transition: none;
    }
  }
</style>
