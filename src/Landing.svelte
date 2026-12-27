<script lang="ts">
  import { onMount } from "svelte";

  let {
    onstart,
    onsample,
  }: { onstart: (file?: File) => void; onsample: (seed: number) => void } =
    $props();
  let picker: HTMLInputElement;
  let dragging = $state(false);
  const reduced =
    typeof matchMedia !== "undefined" &&
    matchMedia("(prefers-reduced-motion: reduce)").matches;

  const S = "/showcase/";
  const sizes = [900, 1536];
  const files = (name: string) =>
    sizes.map((w) => `${S}${name}-${w}.webp ${w}w`).join(", ");
  /** The same photo on three films. Each was developed by the app from its seed. */
  const looks = [
    { id: "warm", label: "Warm color", film: "Amber 400", seed: 1168 },
    { id: "night", label: "Night", film: "Neon 800", seed: 1770 },
    { id: "mono", label: "Black & white", film: "Grit 400", seed: 3695 },
  ];
  let chosen = $state(0);
  const look = $derived(looks[chosen]);
  /** The other looks load when someone is about to compare, not before. */
  let warmed = $state(false);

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

  /** The clip downloads and plays only when someone asks for it. */
  let clip: HTMLVideoElement,
    playing = $state(false);
  function toggleClip() {
    if (!clip.paused) {
      clip.pause();
      return;
    }
    if (!clip.src) clip.src = S + "waves.mp4";
    clip.play().catch(() => (playing = false));
  }
  /** Out of sight, the clip rests. */
  function rest(node: HTMLElement) {
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) clip.pause();
    });
    io.observe(node);
    return { destroy: () => io.disconnect() };
  }

  /** Before/after split: percent of the frame showing film, from the left. */
  let split = $state(50);
  let dragging_ = false,
    raf = 0;
  function animateSplit(to: number, ms = 700) {
    cancelAnimationFrame(raf);
    if (reduced) {
      split = to;
      return;
    }
    const from = split,
      t0 = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / ms);
      const e = 1 - (1 - t) ** 3;
      split = from + (to - from) * e;
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  }
  function at(e: PointerEvent) {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    split = Math.max(0, Math.min(100, ((e.clientX - r.left) / r.width) * 100));
  }
  function dragStart(e: PointerEvent) {
    if (
      (e.target as HTMLElement).tagName === "INPUT" &&
      e.pointerType !== "mouse"
    )
      return;
    cancelAnimationFrame(raf);
    dragging_ = true;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    at(e);
  }
  function dragMove(e: PointerEvent) {
    warmed = true;
    if (dragging_) at(e);
  }
  function dragEnd() {
    dragging_ = false;
  }

  let nav = $state(false);
  let page: HTMLDivElement;
  /*
   * One swipe, wheel flick or key press moves exactly one screen, like the
   * product pages on apple.com. The page follows the finger and then settles
   * on the next or previous section. A section taller than the screen (a phone
   * on its side) is paged through first. Sideways swipes stay native, so the
   * carousels and the before/after slider work as before.
   */
  let moving = 0;
  function stops() {
    return [
      ...page.querySelectorAll<HTMLElement>(
        ":scope > header, :scope > section, :scope > footer",
      ),
    ].map((el) => ({
      top: el.offsetTop,
      bottom: el.offsetTop + el.offsetHeight,
    }));
  }
  function settle(top: number) {
    top = Math.max(0, Math.min(page.scrollHeight - page.clientHeight, top));
    moving = performance.now() + (reduced ? 150 : 900);
    page.scrollTo({ top, behavior: reduced ? "auto" : "smooth" });
  }
  /** Where one step up or down from `y` lands. */
  function step(dir: 1 | -1, y = page.scrollTop) {
    const vh = page.clientHeight,
      all = stops();
    const here = all.findLast((s) => s.top <= y + 4) ?? all[0];
    if (dir > 0) {
      if (here.bottom > y + vh + 4) return Math.min(here.bottom - vh, y + vh);
      return all.find((s) => s.top > y + 4)?.top ?? y;
    }
    if (here.top < y - 4) return Math.max(here.top, y - vh);
    const prev = all.findLast((s) => s.top < y - 4);
    if (!prev) return 0;
    return Math.max(prev.top, prev.bottom - vh);
  }
  const go = (dir: 1 | -1) => settle(step(dir));
  function wheel(e: WheelEvent) {
    if (e.ctrlKey || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
    e.preventDefault();
    // Trackpads keep sending momentum after a flick; that is still one page.
    if (moving > performance.now()) {
      moving = Math.max(moving, performance.now() + 250);
      return;
    }
    if (Math.abs(e.deltaY) >= 4) go(e.deltaY > 0 ? 1 : -1);
  }
  let finger:
    | { x: number; y: number; t: number; from: number; axis?: "x" | "y" }
    | undefined;
  function touchstart(e: TouchEvent) {
    if (e.touches.length !== 1) {
      finger = undefined;
      return;
    }
    const t = e.touches[0];
    // Grabbing the page mid-glide continues from the screen it was heading to.
    const all = stops(),
      y = page.scrollTop;
    const from = all.reduce(
      (best, s) => (Math.abs(s.top - y) < Math.abs(best - y) ? s.top : best),
      0,
    );
    finger = {
      x: t.clientX,
      y: t.clientY,
      t: performance.now(),
      from: moving > performance.now() ? from : y,
    };
  }
  function touchmove(e: TouchEvent) {
    if (!finger || e.touches.length !== 1) return;
    const t = e.touches[0],
      dx = t.clientX - finger.x,
      dy = t.clientY - finger.y;
    if (!finger.axis && Math.abs(dx) + Math.abs(dy) > 6)
      finger.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
    if (finger.axis !== "y") return;
    e.preventDefault();
    moving = 0;
    page.scrollTo({ top: finger.from - dy, behavior: "instant" });
  }
  function touchend(e: TouchEvent) {
    const f = finger;
    finger = undefined;
    if (!f || f.axis !== "y") return;
    const dy = e.changedTouches[0].clientY - f.y,
      speed = Math.abs(dy) / Math.max(1, performance.now() - f.t);
    const far = Math.abs(dy) > page.clientHeight * 0.15,
      flick = speed > 0.3 && Math.abs(dy) > 16;
    settle(far || flick ? step(dy < 0 ? 1 : -1, f.from) : f.from);
  }
  function keys(e: KeyboardEvent) {
    const el = e.target as HTMLElement;
    if (el.closest("input, button, a")) return;
    const dir = (
      {
        ArrowDown: 1,
        PageDown: 1,
        " ": e.shiftKey ? -1 : 1,
        ArrowUp: -1,
        PageUp: -1,
      } as Record<string, 1 | -1>
    )[e.key];
    if (!dir) return;
    e.preventDefault();
    go(dir);
  }
  /** After a rotation, sit squarely on the section that was showing. */
  function realign() {
    const y = page.scrollTop;
    const near = stops().reduce(
      (best, s) => (Math.abs(s.top - y) < Math.abs(best - y) ? s.top : best),
      0,
    );
    page.scrollTo({ top: near, behavior: "instant" });
  }
  onMount(() => {
    const top = () => (nav = page.scrollTop > 40);
    top();
    const opts = { passive: false } as const;
    page.addEventListener("scroll", top, { passive: true });
    page.addEventListener("wheel", wheel, opts);
    page.addEventListener("touchstart", touchstart, { passive: true });
    page.addEventListener("touchmove", touchmove, opts);
    page.addEventListener("touchend", touchend);
    page.addEventListener("touchcancel", touchend);
    addEventListener("keydown", keys);
    addEventListener("orientationchange", realign);
    return () => {
      page.removeEventListener("scroll", top);
      page.removeEventListener("wheel", wheel);
      page.removeEventListener("touchstart", touchstart);
      page.removeEventListener("touchmove", touchmove);
      page.removeEventListener("touchend", touchend);
      page.removeEventListener("touchcancel", touchend);
      removeEventListener("keydown", keys);
      removeEventListener("orientationchange", realign);
    };
  });
</script>

<svelte:window
  onresize={realign}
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

{#snippet openEditor(kind: string)}
  <a
    class="lp-pill {kind}"
    href="/app"
    onclick={(e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      onstart();
    }}
  >
    Open editor
  </a>
{/snippet}

<div class="landing" class:dragging bind:this={page}>
  <nav class:lp-solid={nav} aria-label="Main">
    <span class="lp-brand">
      <svg aria-hidden="true" width="28" height="18" viewBox="0 0 42 26">
        <path
          d="M21 13C-3 -21 -3 47 21 13S45 47 21 13"
          fill="none"
          stroke="currentColor"
          stroke-width="4.3"
        />
      </svg>
      Infinite Film
    </span>
    <a class="lp-link" href="#grain">Grain and video</a>
    <a class="lp-link" href="#borders">Borders</a>
    <a class="lp-link" href="#export">Export</a>
    {@render openEditor("lp-small")}
  </nav>

  <header class="lp-hero">
    <div class="lp-hero-copy">
      <h1>Give your photos a film look.</h1>
      <p class="lp-lede">
        Film grain, warm highlights and light leaks for photos and videos.
        Developed on your device, never uploaded.
      </p>
      <div class="lp-ctas">
        {@render openEditor("")}
        <a
          class="lp-text-link"
          href="/app?sample={look.seed}"
          onclick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey) return;
            e.preventDefault();
            onsample(look.seed);
          }}
        >
          Try a sample
        </a>
      </div>
    </div>
    <div class="lp-compare">
      <div class="lp-strip">
        <p class="lp-edge" aria-hidden="true">
          <span>{look.film}</span><span>11</span><span>{look.film}</span><span>
            11A
          </span>
        </p>
        <!-- svelte-ignore a11y_no_static_element_interactions (the range input inside is the accessible control) -->
        <div
          class="lp-wipe"
          style:--split="{split}%"
          onpointerenter={() => (warmed = true)}
          onpointerdown={dragStart}
          onpointermove={dragMove}
          onpointerup={dragEnd}
          onpointercancel={dragEnd}
        >
          <img
            src="{S}plaza-original-1536.webp"
            srcset={files("plaza-original")}
            sizes="(max-width: 860px) 100vw, 62vw"
            width="1536"
            height="1024"
            alt="A woman in a black coat crosses a sunlit square, straight from the camera"
            fetchpriority="high"
            draggable="false"
          />
          {#each looks as l, i (l.id)}
            {#if i === chosen || i === 0 || warmed}
              <img
                class="lp-after"
                class:lp-on={i === chosen}
                src="{S}plaza-{l.id}-1536.webp"
                srcset={files("plaza-" + l.id)}
                sizes="(max-width: 860px) 100vw, 62vw"
                width="1536"
                height="1024"
                alt={i === chosen ? "The same photo on " + l.film : ""}
                fetchpriority={i ? "auto" : "high"}
                draggable="false"
              />
            {/if}
          {/each}
          <span class="lp-divider" aria-hidden="true">
            <span class="lp-knob"></span>
          </span>
          <span class="lp-tag lp-left" class:lp-off={split < 18}>Film</span>
          <span class="lp-tag lp-right" class:lp-off={split > 82}>
            Original
          </span>
          <input
            class="lp-range"
            type="range"
            min="0"
            max="100"
            step="1"
            bind:value={split}
            aria-label="Compare film and original"
            aria-valuetext="{Math.round(split)}% film, {look.film}"
          />
        </div>
        <span class="lp-holes" aria-hidden="true"></span>
      </div>
      <div class="lp-controls">
        <div class="lp-looks" role="radiogroup" aria-label="Film look">
          {#each looks as l, i (l.id)}
            <button
              role="radio"
              aria-checked={i === chosen}
              onclick={() => {
                warmed = true;
                chosen = i;
                if (split < 5) animateSplit(50);
              }}
            >
              {l.label}
            </button>
          {/each}
        </div>
        <div class="lp-switch" role="group" aria-label="Show">
          <button aria-pressed={split < 1} onclick={() => animateSplit(0)}>
            Original
          </button>
          <button
            aria-pressed={split >= 1 && split <= 99}
            onclick={() => animateSplit(50)}
          >
            Split
          </button>
          <button aria-pressed={split > 99} onclick={() => animateSplit(100)}>
            Film
          </button>
        </div>
      </div>
    </div>
  </header>

  <section id="grain" class="lp-grain">
    <figure class="lp-close">
      <img
        src="{S}grain.webp"
        srcset="{S}grain-700.webp 700w, {S}grain.webp 1400w"
        sizes="(max-width: 860px) 100vw, 46vw"
        width="1400"
        height="1051"
        alt="Close-up of film grain on a black and white portrait"
        loading="lazy"
      />
    </figure>
    <div class="lp-side" use:reveal>
      <h2>Grain you can zoom into.</h2>
      <p>
        It’s drawn at the full size of your photo, sized like the film it comes
        from, and it moves in every frame of a video.
      </p>
      <div class="lp-clip" use:rest>
        <video
          bind:this={clip}
          poster="{S}waves.webp"
          width="1280"
          height="720"
          playsinline
          muted
          loop
          preload="none"
          aria-label="Waves on rocks, filmed look with moving grain"
          onplay={() => (playing = true)}
          onpause={() => (playing = false)}
        ></video>
        <button
          class="lp-play"
          class:lp-playing={playing}
          onclick={toggleClip}
          aria-label={playing ? "Pause the video" : "Play the video"}
        >
          <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
            <path
              d={playing
                ? "M7 5h3.6v14H7zM13.4 5H17v14h-3.6z"
                : "M8 5v14l11-7z"}
              fill="currentColor"
            />
          </svg>
        </button>
      </div>
    </div>
  </section>

  <section id="borders" class="lp-borders">
    <div class="lp-side" use:reveal>
      <h2>Print it with its border.</h2>
      <p>
        35 mm with the sprocket holes, 120 with a thin black edge, or an instant
        print. The name of the film is on the edge, like on a real negative.
      </p>
    </div>
    <div class="lp-prints" use:reveal>
      {#each [["120", 1013, 1586, "120"], ["35mm", 975, 1544, "35 mm"], ["instant", 1013, 1586, "Instant"]] as [id, w, h, name] (id)}
        <img
          class="lp-print-{id}"
          src="{S}road-{id}.webp"
          srcset="{S}road-{id}-700.webp 700w, {S}road-{id}.webp 1000w"
          sizes="(max-width: 860px) 46vw, 24vw"
          width={w}
          height={h}
          alt="A desert road with the {name} border"
          loading="lazy"
        />
      {/each}
    </div>
  </section>

  <section id="export" class="lp-final">
    <div use:reveal>
      <h2>Your photo stays yours.</h2>
      <dl>
        <div>
          <dt>On your device</dt>
          <dd>No account and no upload. It works offline once it’s loaded.</dd>
        </div>
        <div>
          <dt>Full size</dt>
          <dd>
            Photos keep their resolution and camera data, videos their sound.
            Crop to 4:5, 1:1, 9:16 or Cinema.
          </dd>
        </div>
        <div>
          <dt>The same look again</dt>
          <dd>Save a look you like and use it on the next photo or clip.</dd>
        </div>
      </dl>
      <div class="lp-ctas">
        {@render openEditor("")}
        <button class="lp-text-link" onclick={() => picker.click()}>
          Choose a photo or video
        </button>
      </div>
    </div>
    <footer>
      <p>
        The looks are inspired by film, they aren’t official emulations. Photos
        from Unsplash and videos from Pexels, used under their free licences.
      </p>
    </footer>
  </section>
</div>

<style>
  .landing {
    --bg: #171412;
    --film: #050403;
    --fg: #f6f0e7;
    --dim: #b8aea1;
    --line: rgb(246 240 231 / 0.14);
    --amber: #f5b55f;
    --edge: clamp(20px, 4vw, 64px);
    background: var(--bg);
    color: var(--fg);
    /*
     * The page scrolls inside this box, one full screen at a time, like a
     * product page on apple.com. The document itself stays still, so Safari's
     * toolbar does not resize the screens halfway through a swipe.
     */
    position: fixed;
    inset: 0;
    overflow-x: clip;
    overflow-y: auto;
    overscroll-behavior: none;
  }
  .landing.dragging::after {
    content: "Drop to open";
    position: fixed;
    inset: 12px;
    z-index: 50;
    display: grid;
    place-items: center;
    border: 2px solid var(--amber);
    border-radius: 24px;
    background: rgb(23 20 18 / 0.82);
    font-size: 22px;
    font-weight: 600;
  }
  :global(html:has(.landing)),
  :global(html:has(.landing) body) {
    overflow: hidden;
    overscroll-behavior: none;
    background: #171412;
  }
  h1,
  h2 {
    margin: 0;
    font-weight: 700;
    letter-spacing: -0.038em;
    line-height: 1.02;
    text-wrap: balance;
  }
  h2 {
    font-size: clamp(33px, 5vw, 60px);
  }
  p {
    margin: 0;
  }

  /* Navigation */
  nav {
    position: fixed;
    inset: 0 0 auto;
    z-index: 20;
    display: flex;
    align-items: center;
    gap: clamp(8px, 2vw, 20px);
    height: calc(56px + env(safe-area-inset-top));
    padding: env(safe-area-inset-top)
      max(var(--edge), env(safe-area-inset-right)) 0
      max(var(--edge), env(safe-area-inset-left));
    transition: background-color 300ms;
  }
  nav.lp-solid {
    background: rgb(23 20 18 / 0.78);
    backdrop-filter: saturate(160%) blur(20px);
    -webkit-backdrop-filter: saturate(160%) blur(20px);
  }
  .lp-brand {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-right: auto;
    font-weight: 600;
    font-size: 16px;
  }
  .lp-link {
    display: grid;
    place-items: center;
    min-height: 44px;
    padding: 0 8px;
    color: var(--dim);
    font-size: 15px;
    text-decoration: none;
    transition: color 200ms;
  }
  .lp-link:hover {
    color: var(--fg);
  }
  @media (max-width: 720px) {
    .lp-link {
      display: none;
    }
  }

  /* Buttons */
  .lp-pill {
    display: inline-grid;
    place-items: center;
    min-height: 50px;
    padding: 0 26px;
    border-radius: 999px;
    background: var(--amber);
    color: #20170d;
    font-size: 17px;
    font-weight: 600;
    text-decoration: none;
    white-space: nowrap;
    transition:
      background-color 200ms,
      transform 300ms cubic-bezier(0.34, 1.56, 0.64, 1);
  }
  .lp-pill:hover {
    background: #ffc77c;
  }
  .lp-pill:active {
    transform: scale(0.96);
  }
  /* Slim to look at, 44 px to touch. */
  .lp-pill.lp-small {
    position: relative;
    min-height: 36px;
    padding: 0 16px;
    font-size: 15px;
  }
  .lp-pill.lp-small::after {
    content: "";
    position: absolute;
    inset: -4px 0;
  }
  .lp-text-link {
    display: inline-grid;
    place-items: center;
    min-height: 44px;
    padding: 0 4px;
    color: var(--amber);
    font-size: 17px;
    font-weight: 600;
    text-decoration: none;
  }
  .lp-text-link:hover {
    text-decoration: underline;
    text-underline-offset: 4px;
  }
  .landing :focus-visible {
    outline: 3px solid var(--amber);
    outline-offset: 3px;
  }
  .lp-ctas {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 24px;
    margin-top: 32px;
  }

  /* The first screen: one frame of film beside the words. */
  .lp-hero,
  .lp-grain,
  .lp-borders,
  .lp-final {
    box-sizing: border-box;
    min-height: 100%;
  }
  .lp-hero {
    display: grid;
    grid-template-columns: minmax(0, 0.62fr) minmax(0, 1fr);
    align-items: center;
    gap: clamp(28px, 4vw, 72px);
    padding: calc(72px + env(safe-area-inset-top)) 0 24px
      max(var(--edge), env(safe-area-inset-left));
  }
  h1 {
    font-size: clamp(38px, 5.4vw, 88px);
  }
  .lp-lede,
  .lp-side p {
    margin-top: 20px;
    max-width: 38ch;
    color: var(--dim);
    font-size: clamp(17px, 1.4vw, 20px);
    line-height: 1.45;
    text-wrap: pretty;
  }
  .lp-compare {
    /* As wide as the picture can be and still leave room for its controls. */
    width: min(100%, calc((100svh - 230px) * 1.5));
    justify-self: end;
  }
  .lp-strip {
    background: var(--film);
    border-radius: 6px 0 0 6px;
    overflow: hidden;
  }
  .lp-edge {
    display: flex;
    justify-content: space-between;
    padding: 0 5%;
    color: var(--amber);
    font-size: 12px;
    font-weight: 600;
    line-height: 26px;
    letter-spacing: 0.04em;
    font-variant-numeric: tabular-nums;
  }
  .lp-holes {
    display: block;
    height: 26px;
    background: repeating-linear-gradient(
        90deg,
        var(--film) 0 1.6%,
        var(--bg) 1.6% 3.4%,
        var(--film) 3.4% 5%
      )
      0 50% / 100% 13px no-repeat;
  }
  .lp-wipe {
    position: relative;
    aspect-ratio: 3 / 2;
    overflow: hidden;
    cursor: ew-resize;
    touch-action: pan-y;
    user-select: none;
    -webkit-user-select: none;
  }
  .lp-wipe img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    pointer-events: none;
  }
  .lp-wipe .lp-after {
    clip-path: inset(0 calc(100% - var(--split)) 0 0);
    opacity: 0;
    transition: opacity 260ms ease-out;
  }
  .lp-wipe .lp-after.lp-on {
    opacity: 1;
  }
  .lp-divider {
    position: absolute;
    top: 0;
    bottom: 0;
    left: var(--split);
    width: 2px;
    margin-left: -1px;
    background: var(--fg);
    pointer-events: none;
  }
  .lp-knob {
    position: absolute;
    top: 50%;
    left: 50%;
    width: 44px;
    height: 44px;
    margin: -22px 0 0 -22px;
    border-radius: 50%;
    background: var(--fg);
    box-shadow: 0 2px 14px rgb(0 0 0 / 0.35);
  }
  .lp-knob::before,
  .lp-knob::after {
    content: "";
    position: absolute;
    top: 50%;
    margin-top: -6px;
    border: 6px solid transparent;
  }
  .lp-knob::before {
    left: 6px;
    border-right-color: #20170d;
  }
  .lp-knob::after {
    right: 6px;
    border-left-color: #20170d;
  }
  .lp-range {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    margin: 0;
    opacity: 0;
    cursor: ew-resize;
  }
  .lp-wipe:has(.lp-range:focus-visible) .lp-knob {
    outline: 3px solid var(--amber);
    outline-offset: 3px;
  }
  .lp-tag {
    position: absolute;
    bottom: 14px;
    padding: 5px 11px;
    border-radius: 999px;
    background: rgb(5 4 3 / 0.68);
    font-size: 14px;
    font-weight: 600;
    pointer-events: none;
    transition: opacity 200ms;
  }
  .lp-tag.lp-off {
    opacity: 0;
  }
  .lp-tag.lp-left {
    left: 14px;
  }
  .lp-tag.lp-right {
    right: 14px;
  }
  .lp-controls {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 4px 16px;
    padding: 12px max(var(--edge), env(safe-area-inset-right)) 0 0;
  }
  .lp-looks {
    display: flex;
    gap: clamp(16px, 2vw, 28px);
  }
  .lp-looks button {
    position: relative;
    min-height: 44px;
    color: var(--dim);
    font-size: 16px;
    font-weight: 600;
    white-space: nowrap;
  }
  .lp-looks button:hover {
    color: var(--fg);
  }
  .lp-looks button[aria-checked="true"] {
    color: var(--amber);
  }
  .lp-looks button::after {
    content: "";
    position: absolute;
    inset: auto 0 6px;
    height: 2px;
    border-radius: 1px;
    background: var(--amber);
    transform: scaleX(0);
    transition: transform 260ms cubic-bezier(0.2, 0.9, 0.3, 1);
  }
  .lp-looks button[aria-checked="true"]::after {
    transform: none;
  }
  .lp-switch {
    display: flex;
    border-radius: 999px;
    background: rgb(246 240 231 / 0.1);
  }
  .lp-switch button {
    min-height: 44px;
    padding: 0 16px;
    border: 4px solid transparent;
    border-radius: 999px;
    background-clip: padding-box;
    color: var(--dim);
    font-size: 15px;
    font-weight: 600;
  }
  .lp-switch button[aria-pressed="true"] {
    background-color: var(--fg);
    color: #20170d;
  }

  /* Grain: the close-up fills its half of the screen. */
  .lp-grain {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    background: var(--film);
  }
  .lp-close {
    position: relative;
    margin: 0;
    min-height: 40svh;
  }
  .lp-close img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: 60% 40%;
  }
  .lp-side {
    align-self: center;
  }
  .lp-grain .lp-side {
    padding: 80px var(--edge) 40px;
  }
  .lp-clip {
    position: relative;
    max-width: 560px;
    margin-top: 36px;
  }
  .lp-clip video {
    display: block;
    width: 100%;
    height: auto;
    border-radius: 6px;
    background: #171412;
  }
  .lp-play {
    position: absolute;
    left: 14px;
    bottom: 14px;
    display: grid;
    place-items: center;
    width: 56px;
    height: 56px;
    border-radius: 50%;
    background: var(--amber);
    color: #20170d;
  }
  .lp-play.lp-playing {
    background: rgb(5 4 3 / 0.6);
    color: var(--fg);
  }

  /* Borders: three prints on one table. */
  .lp-borders {
    display: grid;
    grid-template-columns: minmax(0, 0.7fr) minmax(0, 1fr);
    align-items: center;
    gap: clamp(28px, 5vw, 80px);
    padding: 88px max(var(--edge), env(safe-area-inset-right)) 48px
      max(var(--edge), env(safe-area-inset-left));
    overflow: hidden;
  }
  .lp-prints {
    display: grid;
    grid-template-columns: repeat(12, minmax(0, 1fr));
    align-items: center;
    width: min(100%, calc((100svh - 130px) * 1.2));
    margin: auto;
  }
  .lp-prints img {
    grid-row: 1;
    width: 100%;
    height: auto;
    box-shadow: 0 24px 48px rgb(0 0 0 / 0.45);
  }
  .lp-print-120 {
    grid-column: 1 / span 5;
    transform: rotate(-5deg) translateY(4%);
  }
  .lp-print-35mm {
    grid-column: 8 / span 5;
    transform: rotate(4deg) translateY(-3%);
  }
  .lp-print-instant {
    grid-column: 4 / span 6;
    z-index: 1;
    transform: rotate(-1deg);
  }

  /* What happens to the photo, and the way in */
  .lp-final {
    display: flex;
    flex-direction: column;
    padding: 88px max(var(--edge), env(safe-area-inset-right)) 0
      max(var(--edge), env(safe-area-inset-left));
    background: var(--film);
  }
  .lp-final > div {
    margin: auto 0;
  }
  dl {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: clamp(24px, 4vw, 64px);
    margin: clamp(32px, 6vh, 64px) 0 0;
  }
  dt {
    font-size: 20px;
    font-weight: 600;
    letter-spacing: -0.02em;
  }
  dd {
    margin: 8px 0 0;
    max-width: 34ch;
    color: var(--dim);
    font-size: 17px;
    line-height: 1.45;
  }
  .lp-final .lp-ctas {
    margin-top: clamp(32px, 7vh, 72px);
  }
  footer {
    padding: 24px 0 max(24px, env(safe-area-inset-bottom));
  }
  footer p {
    max-width: 78ch;
    color: #9a9083;
    font-size: 13px;
    line-height: 1.5;
  }

  .lp-side,
  .lp-prints,
  .lp-final > div {
    opacity: 0;
    transition: opacity 700ms ease-out;
  }
  .landing :global(.lp-in) {
    opacity: 1;
  }

  /* Phones and iPads held upright: words, button, picture. */
  @media (max-width: 860px) and (orientation: portrait), (max-width: 620px) {
    .lp-hero {
      grid-template-columns: minmax(0, 1fr);
      align-content: center;
      gap: 28px;
      padding: calc(80px + env(safe-area-inset-top)) 0 20px;
    }
    .lp-hero-copy {
      padding: 0 var(--edge);
    }
    h1 {
      font-size: clamp(38px, 10.4vw, 76px);
    }
    .lp-lede {
      margin-top: 14px;
    }
    .lp-ctas {
      margin-top: 22px;
    }
    .lp-compare {
      width: 100%;
    }
    .lp-strip {
      border-radius: 0;
    }
    .lp-wipe {
      aspect-ratio: auto;
      height: min(66.67vw, max(240px, 100svh - 566px));
    }
    .lp-controls {
      padding: 8px var(--edge) 0;
    }
    .lp-looks {
      flex: 1 1 auto;
      justify-content: space-between;
    }
    .lp-switch {
      flex: 1 1 auto;
    }
    .lp-switch button {
      flex: 1;
    }
    .lp-grain {
      grid-template-columns: minmax(0, 1fr);
      grid-template-rows: minmax(34svh, 1fr) auto;
    }
    .lp-grain .lp-side {
      padding: 32px var(--edge) max(32px, env(safe-area-inset-bottom));
    }
    .lp-clip {
      max-width: none;
      margin-top: 24px;
    }
    .lp-borders {
      grid-template-columns: minmax(0, 1fr);
      align-content: center;
      gap: 48px;
    }
    .lp-side p {
      margin-top: 14px;
    }
    dl {
      grid-template-columns: minmax(0, 1fr);
      gap: 22px;
    }
    dd {
      margin-top: 4px;
      max-width: 48ch;
    }
  }
  /* Phones held sideways and other short windows. */
  @media (orientation: landscape) and (max-height: 520px) and (min-width: 621px) {
    nav {
      height: calc(48px + env(safe-area-inset-top));
    }
    .lp-hero {
      padding-top: calc(52px + env(safe-area-inset-top));
      padding-bottom: 8px;
      gap: 28px;
    }
    h1 {
      font-size: clamp(28px, 9svh, 40px);
    }
    h2 {
      font-size: clamp(26px, 8svh, 38px);
    }
    .lp-lede,
    .lp-side p {
      margin-top: 10px;
      font-size: 16px;
    }
    .lp-ctas {
      margin-top: 14px;
      gap: 4px 18px;
    }
    .lp-pill:not(.lp-small) {
      min-height: 44px;
      padding: 0 20px;
    }
    .lp-compare {
      width: min(100%, calc((100svh - 122px) * 1.5));
    }
    .lp-edge {
      line-height: 18px;
      font-size: 11px;
    }
    .lp-holes {
      display: none;
    }
    .lp-controls {
      padding-top: 2px;
      flex-wrap: nowrap;
      gap: 10px;
    }
    .lp-looks {
      gap: 12px;
    }
    .lp-looks button,
    .lp-switch button {
      font-size: 13px;
    }
    .lp-switch button {
      padding: 0 4px;
    }
    .lp-grain .lp-side {
      padding: 56px var(--edge) 20px;
    }
    .lp-clip {
      max-width: 300px;
      margin-top: 14px;
    }
    .lp-borders,
    .lp-final {
      padding-top: 60px;
      padding-bottom: 16px;
    }
    dd {
      font-size: 15px;
    }
    dl {
      margin-top: 18px;
      gap: 24px;
    }
    .lp-final .lp-ctas {
      margin-top: 18px;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .lp-side,
    .lp-prints,
    .lp-final > div {
      opacity: 1;
      transition: none;
    }
  }
</style>
