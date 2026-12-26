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
    { img: "portrait", family: 0, look: "Aster 400" },
    { img: "lake", family: 8, look: "Prism 50" },
    { img: "city", family: 5, look: "Neon 800" },
    { img: "beach", family: 3, look: "Mint 400" },
    { img: "studio", family: 9, look: "Grit 400" },
    { img: "road", family: 2, look: "Amber 200" },
    { img: "friends", family: 12, look: "Snap 800" },
    { img: "food", family: 7, look: "Carmine 64" },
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

  /** Sets --p from 0, as a section enters at the bottom, to 1 at the top. */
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
      const p = reduced ? 1 : Math.min(1, Math.max(0, 1 - r.top / vh));
      node.style.setProperty("--p", p.toFixed(4));
    }
  }
  const onscroll = () => {
    frame ||= requestAnimationFrame(update);
  };

  // Share one decoder across the landing page. In particular, never start both
  // examples together when they enter the iPad viewport side by side.
  let playing = $state<HTMLVideoElement>();
  function release(video: HTMLVideoElement) {
    if (playing === video) playing = undefined;
    if (!video.hasAttribute("src")) return;
    video.pause();
    video.removeAttribute("src");
    video.load();
  }
  function playDemo(video: HTMLVideoElement) {
    if (playing) release(playing);
    playing = video;
    video.muted = true;
    video.src = video.dataset.src!;
    video.play().catch(() => {
      if (playing === video) release(video);
    });
  }
  function demo(video: HTMLVideoElement, background = false) {
    let visible = false;
    function updateDemo() {
      if (!visible || document.hidden) release(video);
      else if (background && !reduced && !playing) playDemo(video);
    }
    const io = new IntersectionObserver(
      ([e]) => {
        if (!video.isConnected) return;
        visible = e.intersectionRatio >= 0.25;
        updateDemo();
      },
      { threshold: 0.25 },
    );
    io.observe(video);
    document.addEventListener("visibilitychange", updateDemo);
    return {
      destroy() {
        io.disconnect();
        document.removeEventListener("visibilitychange", updateDemo);
        release(video);
      },
    };
  }
  function toggleDemo(button: HTMLButtonElement) {
    const video = button.querySelector("video");
    if (!video) return;
    if (playing === video) release(video);
    else playDemo(video);
  }
  /**
   * The examples play on their own while their section is on screen, one after
   * the other: when one clip ends the next one starts. Still one decoder.
   */
  function showreel(node: HTMLElement) {
    const clips = [...node.querySelectorAll("video")];
    let visible = false,
      timer: ReturnType<typeof setTimeout> | undefined;
    function start(video: HTMLVideoElement) {
      playDemo(video);
      // A clip that stalls or cannot play here still hands over in time.
      clearTimeout(timer);
      timer = setTimeout(() => advance(video), 12000);
    }
    function advance(video: HTMLVideoElement) {
      clearTimeout(timer);
      if (!visible || document.hidden || playing !== video) return;
      start(clips[(clips.indexOf(video) + 1) % clips.length]);
    }
    const next = (e: Event) => advance(e.currentTarget as HTMLVideoElement);
    clips.forEach((v) => v.addEventListener("ended", next));
    function sync() {
      const mine = playing && clips.includes(playing);
      if (!visible || document.hidden) {
        clearTimeout(timer);
        if (mine) release(playing!);
      } else if (!reduced && !mine) start(clips[0]);
    }
    const io = new IntersectionObserver(
      ([e]) => {
        visible = e.intersectionRatio >= 0.5;
        sync();
      },
      { threshold: [0, 0.5] },
    );
    io.observe(node);
    document.addEventListener("visibilitychange", sync);
    return {
      destroy() {
        io.disconnect();
        clearTimeout(timer);
        document.removeEventListener("visibilitychange", sync);
        clips.forEach((v) => v.removeEventListener("ended", next));
      },
    };
  }

  let flipped = $state<Record<string, boolean>>({});

  /** Full-screen viewer: fit to screen, or the photo at 100%. */
  let viewer = $state<HTMLDialogElement>(),
    viewing = $state<{ img: string; look: string }>(),
    actual = $state(false),
    original = $state(false);
  function openViewer(img: string, look: string) {
    viewing = { img, look };
    actual = false;
    original = false;
    viewer?.showModal();
  }

  /** Before/after split: percent of the frame showing film, from the left. */
  let split = $state(100);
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
  /** On first view, sweep from all film to a half split so the change is obvious. */
  function intro(node: HTMLElement) {
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        io.disconnect();
        split = 100;
        setTimeout(() => animateSplit(0, 900), 400);
        setTimeout(() => animateSplit(50, 900), 1500);
      },
      { threshold: 0.55 },
    );
    io.observe(node);
    return { destroy: () => io.disconnect() };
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
    if (dragging_) at(e);
  }
  function dragEnd() {
    dragging_ = false;
  }

  /** The same print in every border the app offers, made by the app itself. */
  const borders = [
    { img: "road-after", label: "None", note: "Edge to edge" },
    { img: "road-35mm", label: "35 mm", note: "Sprocket holes and edge print" },
    { img: "road-120", label: "120 film", note: "A thin black negative edge" },
    { img: "road-instant", label: "Instant", note: "A wide chin to write on" },
  ];

  /** Formats: one photo, a crop frame that morphs between shapes. */
  const shapes = [
    { ratio: "4:5", label: "Feed", aspect: 4 / 5 },
    { ratio: "1:1", label: "Square", aspect: 1 },
    { ratio: "9:16", label: "Stories", aspect: 9 / 16 },
    { ratio: "2.39:1", label: "Cinema", aspect: 2.39 },
  ];
  let shape = $state(0),
    shapeTouched = false,
    stageW = $state(0),
    stageH = $state(0);
  const crop = $derived.by(() => {
    const a = shapes[shape].aspect;
    const w = Math.min(stageW * 0.9, stageH * 0.9 * a);
    const h = w / a;
    return { w, h, x: (stageW - w) / 2, y: (stageH - h) / 2 };
  });
  function cycleShapes(node: HTMLElement) {
    if (reduced) return;
    let visible = false;
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting), {
      threshold: 0.5,
    });
    io.observe(node);
    const timer = setInterval(() => {
      if (visible && !shapeTouched && !document.hidden)
        shape = (shape + 1) % shapes.length;
    }, 2400);
    return {
      destroy() {
        clearInterval(timer);
        io.disconnect();
      },
    };
  }
  let cards: HTMLUListElement;
  function slide(dir: number) {
    const card = cards.querySelector("li");
    const step = (card?.getBoundingClientRect().width ?? 300) + 20;
    cards.scrollBy({ left: dir * step, behavior: reduced ? "auto" : "smooth" });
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
  const open = () => !!document.querySelector(".landing dialog[open]");
  function wheel(e: WheelEvent) {
    if (open() || e.ctrlKey || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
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
    if (e.touches.length !== 1 || open()) {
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
    if (open() || el.closest("input, textarea, button, a, video")) return;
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
  onresize={() => {
    update();
    realign();
  }}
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

<div class="landing" class:dragging bind:this={page} {onscroll}>
  <nav class:lp-solid={nav}>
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
    <a class="lp-link" href="#films">Films</a>
    <a class="lp-link" href="#frames">Borders</a>
    <a class="lp-link" href="#video">Video</a>
    <a class="lp-link" href="#formats">Formats</a>
    <button class="lp-pill lp-small" onclick={() => onstart()}>Start</button>
  </nav>

  <header class="lp-hero">
    <video
      class="lp-hero-video"
      use:demo={true}
      data-src="{S}balloons.mp4"
      poster="{S}balloons.webp"
      muted
      loop
      playsinline
      preload="none"
      aria-hidden="true"
    ></video>
    <div class="lp-hero-shade"></div>
    <div class="lp-hero-copy">
      <h1 class="lp-rise" style:--d="80ms">
        Every tap.<br /><span class="lp-quiet">A new film.</span>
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

  <section id="compare" class="lp-compare">
    <div class="lp-compare-copy" use:reveal>
      <h2>Digital in.<br /><span class="lp-quiet">Film out.</span></h2>
      <p>Drag across the photo. Same picture, one tap in Infinite Film.</p>
    </div>
    <!-- svelte-ignore a11y_no_static_element_interactions (the range input inside is the accessible control) -->
    <div
      class="lp-wipe"
      style:--split="{split}%"
      use:intro
      onpointerdown={dragStart}
      onpointermove={dragMove}
      onpointerup={dragEnd}
      onpointercancel={dragEnd}
    >
      <img
        src="{S}lake-before.webp"
        alt="A mountain lake, straight from the camera"
        draggable="false"
      />
      <img
        class="lp-after"
        src="{S}lake-golden.webp"
        alt="The same lake developed as Amber 200, inspired by Kodak Gold"
        draggable="false"
      />
      <span class="lp-divider" aria-hidden="true">
        <span class="lp-knob"></span>
      </span>
      <span class="lp-tag lp-left">Amber 200 · Film</span>
      <span class="lp-tag lp-right">Digital original</span>
      <input
        class="lp-range"
        type="range"
        min="0"
        max="100"
        step="0.5"
        bind:value={split}
        aria-label="Compare film and original"
        aria-valuetext="{Math.round(split)}% film"
      />
    </div>
    <div class="lp-switch" role="group" aria-label="Show">
      <button aria-pressed={split > 99} onclick={() => animateSplit(100)}>
        Film
      </button>
      <button
        aria-pressed={split > 1 && split <= 99}
        onclick={() => animateSplit(50)}
      >
        Split
      </button>
      <button aria-pressed={split <= 1} onclick={() => animateSplit(0)}>
        Original
      </button>
    </div>
  </section>

  <section id="films" class="lp-films">
    <div class="lp-head" use:reveal>
      <h2>{families.length} films. Endless rolls.</h2>
      <p>
        Colour inspired by classic Kodak, Fujifilm, Ilford and Polaroid stocks.
        Every roll varies a little, like real film. Tap a photo to see the
        original.
      </p>
    </div>
    <div class="lp-carousel">
      <ul class="lp-cards" bind:this={cards} use:reveal>
        {#each gallery as g, i (g.img)}
          <li style:--d="{i * 70}ms" class="lp-card-item">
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
            <button
              class="lp-expand"
              aria-label="View {g.look} full screen"
              onclick={() => openViewer(g.img, g.look)}
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2.2"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7" />
              </svg>
            </button>
            <div class="lp-card-copy">
              <p class="lp-kind">{families[g.family].kind}</p>
              <p class="lp-inspired">
                Inspired by {families[g.family].inspired}
              </p>
              <strong>{g.look}</strong>
              <span>{families[g.family].text}</span>
            </div>
          </li>
        {/each}
      </ul>
      <div class="lp-arrows">
        <button aria-label="Previous films" onclick={() => slide(-1)}>‹</button>
        <button aria-label="More films" onclick={() => slide(1)}>›</button>
      </div>
    </div>
  </section>

  <section id="frames" class="lp-frames">
    <div class="lp-head" use:reveal>
      <h2>Print it like film.</h2>
      <p>
        Add a 35 mm strip, a 120 negative edge or an instant print border, with
        the film's own name on the edge.
      </p>
    </div>
    <ul class="lp-borders" use:reveal>
      {#each borders as f, i (f.img)}
        <li style:--d="{i * 70}ms">
          <img
            src="{S}{f.img}.webp"
            alt="A desert road, {f.label}"
            loading="lazy"
          />
          <strong>{f.label}</strong>
          <span>{f.note}</span>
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
        <h2>Real film. <br />Not a filter.</h2>
        <ul>
          <li>
            <strong>Real grain</strong>, sized like film and rendered at your
            full resolution. Crisp at 100%, never a blurry overlay.
          </li>
          <li>
            <strong>Film colour</strong> from per-channel curves, dye crosstalk and
            hue-by-hue rendering, inspired by Kodak, Fujifilm and Ilford.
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
    <div class="lp-clips" use:showreel>
      {#snippet clip(name: string)}
        {@const active = playing?.dataset.src === S + name + ".mp4"}
        <button
          class="lp-demo"
          aria-label={(active ? "Stop" : "Play") + " " + name + " demo"}
          onclick={(event) => toggleDemo(event.currentTarget)}
        >
          <video
            use:demo
            data-src="{S}{name}.mp4"
            poster="{S}{name}.webp"
            playsinline
            muted
            preload="none"
            aria-hidden="true"
          ></video>
          {#if !active}
            <svg viewBox="0 0 48 48" width="48" height="48" aria-hidden="true">
              <circle cx="24" cy="24" r="24" fill="#0009" />
              <path d="M19 14 35 24 19 34Z" fill="white" />
            </svg>
          {/if}
        </button>
      {/snippet}
      <figure class="lp-clip lp-tall" use:reveal>
        {@render clip("dancer")}
        <figcaption>9:16 for Stories, with moving grain</figcaption>
      </figure>
      <figure class="lp-clip lp-wide" use:reveal style:--d="120ms">
        {@render clip("waves")}
        <figcaption>Original format, 24 fps grain and flicker</figcaption>
      </figure>
    </div>
  </section>

  <section id="formats" class="lp-formats">
    <div class="lp-head" use:reveal>
      <h2>Every shape you post.</h2>
      <p>Crop to your feed, your Stories or a cinema frame in one tap.</p>
    </div>
    <div
      class="lp-crop-stage"
      bind:clientWidth={stageW}
      bind:clientHeight={stageH}
      use:cycleShapes
    >
      <img
        class="lp-crop-bg"
        src="{S}friends-after.webp"
        alt=""
        loading="lazy"
      />
      <div
        class="lp-crop-window"
        style:width="{crop.w}px"
        style:height="{crop.h}px"
        style:left="{crop.x}px"
        style:top="{crop.y}px"
      >
        <img
          src="{S}friends-after.webp"
          alt="Friends on a pier, cropped to {shapes[shape].ratio}"
          loading="lazy"
          style:width="{stageW}px"
          style:height="{stageH}px"
          style:left="{-crop.x}px"
          style:top="{-crop.y}px"
        />
        <span class="lp-crop-label">
          <strong>{shapes[shape].ratio}</strong>
          {shapes[shape].label}
        </span>
      </div>
    </div>
    <div
      class="lp-switch lp-shape-switch"
      role="radiogroup"
      aria-label="Format"
    >
      {#each shapes as f, i (f.ratio)}
        <button
          role="radio"
          aria-checked={shape === i}
          onclick={() => {
            shape = i;
            shapeTouched = true;
          }}
        >
          {f.ratio}<span class="lp-shape-name"> {f.label}</span>
        </button>
      {/each}
    </div>
  </section>

  <section class="lp-final">
    <div use:reveal>
      <h2>Your next roll<br /><span class="lp-quiet">is ready.</span></h2>
      <div class="lp-ctas">
        <button class="lp-pill" onclick={() => onstart()}>Start filming</button>
        <button class="lp-pill lp-ghost" onclick={() => picker.click()}>
          Choose a photo or video
        </button>
      </div>
      <p class="lp-note">Free. Works offline once loaded.</p>
    </div>
    <div class="lp-features">
      <ul>
        {#each [["Private", "Photos and videos never leave your device. No account, no upload."], ["Billions of looks", "Each one has a name and a code, so you can make it again."], ["Saved looks", "Heart a look and use it on your next photo or clip."], ["Straight to Instagram", "On your phone, Save opens the share sheet."]] as [title, text], i (title)}
          <li use:reveal style:--d="{i * 70}ms">
            <strong>{title}</strong><span>{text}</span>
          </li>
        {/each}
      </ul>
    </div>
  </section>

  <dialog
    class="lp-viewer"
    bind:this={viewer}
    onclose={() => (viewing = undefined)}
    aria-label="Photo viewer"
  >
    {#if viewing}
      <div class="lp-viewer-bar">
        <span>{viewing.look}</span>
        <div class="lp-switch" role="group" aria-label="Show">
          <button aria-pressed={!original} onclick={() => (original = false)}>
            Film
          </button>
          <button aria-pressed={original} onclick={() => (original = true)}>
            Original
          </button>
        </div>
        <button
          class="lp-pill lp-ghost lp-small"
          onclick={() => (actual = !actual)}
        >
          {actual ? "Fit" : "100%"}
        </button>
        <button
          class="lp-close"
          aria-label="Close"
          onclick={() => viewer?.close()}
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2.4"
            stroke-linecap="round"
            aria-hidden="true"
          >
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </div>
      <div class="lp-viewer-body" class:lp-actual={actual}>
        <button
          class="lp-viewer-img"
          onclick={() => (actual = !actual)}
          aria-label={actual ? "Fit to screen" : "View at 100%"}
        >
          <img
            src="{S}{viewing.img}-{original ? 'before' : 'after'}.webp"
            alt="{viewing.look}, {original ? 'original' : 'developed'}"
            draggable="false"
          />
        </button>
      </div>
    {/if}
  </dialog>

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
  .lp-quiet {
    color: var(--dim);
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
    font-size: clamp(28px, 4vw, 48px);
  }
  /* One screen per section; the page settles on each one like a slide. */
  :global(html:has(.landing)),
  :global(html:has(.landing) body) {
    overflow: hidden;
    overscroll-behavior: none;
  }
  .lp-hero,
  .lp-compare,
  .lp-films,
  .lp-frames,
  .lp-grain,
  .lp-video,
  .lp-formats,
  .lp-final {
    box-sizing: border-box;
    min-height: 100%;
    display: flex;
    flex-direction: column;
    justify-content: center;
  }
  .lp-head {
    max-width: 760px;
    margin: 0 auto 24px;
    padding: 0 24px;
    text-align: center;
  }
  .lp-head p,
  .lp-compare-copy p {
    margin: 14px auto 0;
    max-width: 46ch;
    color: var(--dim);
    font-size: clamp(15px, 1.4vw, 18px);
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
    min-height: 100%;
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
      opacity: 0.4;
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
  h1 {
    font-size: clamp(40px, 7vw, 84px);
  }
  .lp-lede {
    margin: 20px auto 0;
    max-width: 40ch;
    font-size: clamp(16px, 1.6vw, 20px);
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

  /* Before and after: drag the split */
  .lp-compare {
    padding: 64px 20px 32px;
    align-items: center;
    gap: 20px;
  }
  .lp-compare-copy {
    text-align: center;
  }
  .lp-wipe {
    position: relative;
    width: min(960px, 100%, max(300px, calc((100svh - 330px) * 1.5)));
    min-width: min(100%, 320px);
    aspect-ratio: 1400 / 934;
    border-radius: 16px;
    overflow: hidden;
    box-shadow: 0 30px 80px rgb(0 0 0 / 0.6);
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
  }
  .lp-divider {
    position: absolute;
    top: 0;
    bottom: 0;
    left: var(--split);
    width: 2px;
    margin-left: -1px;
    background: #fff;
    box-shadow: 0 0 12px rgb(0 0 0 / 0.5);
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
    background: rgb(255 255 255 / 0.92);
    box-shadow: 0 4px 16px rgb(0 0 0 / 0.4);
  }
  .lp-knob::before,
  .lp-knob::after {
    content: "";
    position: absolute;
    top: 50%;
    width: 0;
    height: 0;
    margin-top: -6px;
    border: 6px solid transparent;
  }
  .lp-knob::before {
    left: 7px;
    border-right-color: #1d1d1f;
  }
  .lp-knob::after {
    right: 7px;
    border-left-color: #1d1d1f;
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
  .lp-wipe:has(.lp-range:focus-visible) {
    outline: 3px solid #2997ff;
    outline-offset: 4px;
  }
  .lp-tag {
    position: absolute;
    top: 16px;
    padding: 6px 12px;
    border-radius: 999px;
    background: rgb(0 0 0 / 0.55);
    backdrop-filter: blur(10px);
    -webkit-backdrop-filter: blur(10px);
    font-size: 13px;
    font-weight: 600;
    pointer-events: none;
    transition: opacity 200ms;
  }
  .lp-tag.lp-left {
    left: 16px;
  }
  .lp-tag.lp-right {
    right: 16px;
  }
  .lp-switch {
    display: flex;
    gap: 2px;
    padding: 3px;
    border-radius: 999px;
    background: rgb(255 255 255 / 0.1);
  }
  .lp-switch button {
    min-height: 32px;
    padding: 0 16px;
    border: 0;
    border-radius: 999px;
    background: none;
    color: var(--dim);
    font: inherit;
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
  }
  .lp-switch button[aria-pressed="true"],
  .lp-switch button[aria-checked="true"] {
    background: #fff;
    color: #000;
  }

  /* Full-screen viewer */
  .lp-card-item {
    position: relative;
  }
  .lp-expand {
    position: absolute;
    top: 12px;
    right: 12px;
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    border: 0;
    border-radius: 50%;
    background: rgb(0 0 0 / 0.5);
    backdrop-filter: blur(10px);
    -webkit-backdrop-filter: blur(10px);
    color: #fff;
    cursor: pointer;
  }
  .lp-expand:hover {
    background: rgb(0 0 0 / 0.7);
  }
  .lp-viewer {
    width: 100vw;
    max-width: none;
    height: 100svh;
    max-height: none;
    margin: 0;
    padding: 0;
    border: 0;
    background: #000;
    color: var(--fg);
  }
  .lp-viewer::backdrop {
    background: #000;
  }
  .lp-viewer[open] {
    display: flex;
    flex-direction: column;
  }
  .lp-viewer-bar {
    flex-shrink: 0;
    display: flex;
    align-items: center;
    gap: 12px;
    padding: calc(10px + env(safe-area-inset-top)) 16px 10px;
    font-size: 15px;
    font-weight: 600;
  }
  .lp-viewer-bar > span {
    margin-right: auto;
  }
  .lp-close {
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    border: 0;
    border-radius: 50%;
    background: rgb(255 255 255 / 0.12);
    color: var(--fg);
    font-size: 16px;
    cursor: pointer;
  }
  .lp-viewer-body {
    flex: 1;
    min-height: 0;
    overflow: auto;
    display: grid;
    place-items: center;
    -webkit-overflow-scrolling: touch;
  }
  .lp-viewer-img {
    display: block;
    padding: 0;
    border: 0;
    background: none;
    cursor: zoom-in;
  }
  .lp-viewer-body img {
    display: block;
    max-width: 100vw;
    max-height: calc(100svh - 64px);
    object-fit: contain;
  }
  .lp-viewer-body.lp-actual {
    place-items: start;
  }
  .lp-viewer-body.lp-actual .lp-viewer-img {
    cursor: zoom-out;
  }
  .lp-viewer-body.lp-actual img {
    max-width: none;
    max-height: none;
  }

  /* Film families */
  .lp-films,
  .lp-frames,
  .lp-video,
  .lp-formats {
    padding: 64px 0 32px;
  }
  .lp-carousel {
    position: relative;
  }
  .lp-cards {
    list-style: none;
    margin: 0;
    padding: 0 max(24px, calc((100vw - 1200px) / 2)) 8px;
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: min(64vw, 280px, calc((100svh - 330px) * 0.8));
    gap: 16px;
    overflow-x: auto;
    scroll-snap-type: x mandatory;
    scroll-padding: 0 max(24px, calc((100vw - 1200px) / 2));
    scrollbar-width: none;
    overscroll-behavior-x: contain;
  }
  .lp-cards::-webkit-scrollbar {
    display: none;
  }
  .lp-cards li {
    scroll-snap-align: start;
    scroll-snap-stop: always;
    opacity: 0;
    transform: translateY(40px);
    transition:
      opacity 1s var(--d, 0ms) cubic-bezier(0.16, 1, 0.3, 1),
      transform 1s var(--d, 0ms) cubic-bezier(0.16, 1, 0.3, 1);
  }
  :global(.lp-cards.lp-in li) {
    opacity: 1;
    transform: none;
  }
  .lp-arrows {
    display: flex;
    justify-content: flex-end;
    gap: 10px;
    max-width: 1200px;
    margin: 12px auto 0;
    padding: 0 24px;
  }
  .lp-arrows button {
    width: 40px;
    height: 40px;
    border: 0;
    border-radius: 50%;
    background: rgb(255 255 255 / 0.12);
    color: var(--fg);
    font-size: 24px;
    line-height: 1;
    cursor: pointer;
    transition: background-color 200ms;
  }
  .lp-arrows button:hover {
    background: rgb(255 255 255 / 0.22);
  }
  .lp-card {
    position: relative;
    display: block;
    width: 100%;
    aspect-ratio: 4 / 5;
    padding: 0;
    border: 0;
    border-radius: 16px;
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
    gap: 2px;
    padding: 12px 4px 0;
  }
  .lp-kind {
    margin: 0;
    font-size: 12px;
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: #2997ff;
  }
  .lp-inspired {
    margin: 0;
    color: var(--dim);
    font-size: 12px;
  }
  .lp-card-copy strong {
    font-size: 18px;
    letter-spacing: -0.02em;
  }
  .lp-card-copy span {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
    color: var(--dim);
    font-size: 14px;
    line-height: 1.4;
  }

  /* Grain zoom */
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
  .lp-grain .lp-sticky {
    position: static;
    height: auto;
    width: 100%;
    box-sizing: border-box;
    flex-direction: row;
    gap: clamp(24px, 5vw, 72px);
    max-width: 1200px;
    margin: 0 auto;
  }
  .lp-zoom {
    flex: 1.2;
    aspect-ratio: 4 / 3;
    max-height: 60svh;
    border-radius: 16px;
    overflow: hidden;
  }
  .lp-zoom img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    transform: scale(calc(1 + var(--p, 0) * 0.9));
    transform-origin: 55% 35%;
  }
  .lp-grain-copy {
    flex: 1;
    opacity: clamp(0, calc(var(--p, 0) * 2.5 - 1), 1);
    transform: translateY(
      calc((1 - clamp(0, var(--p, 0) * 2.5 - 1, 1)) * 30px)
    );
  }
  .lp-grain-copy ul {
    list-style: none;
    margin: 20px 0 0;
    padding: 0;
    display: grid;
    gap: 12px;
  }
  .lp-grain-copy li {
    color: var(--dim);
    font-size: 15px;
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
      max-height: 38svh;
    }
    .lp-grain .lp-sticky {
      gap: 20px;
    }
    .lp-grain-copy h2 br {
      display: none;
    }
  }

  /* Borders: the same print four ways */
  .lp-borders {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    align-items: end;
    gap: clamp(12px, 2vw, 24px);
    max-width: min(1000px, calc((100svh - 300px) * 2.6));
    margin: 0 auto;
    padding: 0 24px;
    list-style: none;
  }
  .lp-borders li {
    display: grid;
    gap: 4px;
    text-align: center;
  }
  .lp-borders img {
    display: block;
    width: 100%;
    margin-bottom: 10px;
    border-radius: 4px;
    box-shadow: 0 18px 40px rgb(0 0 0 / 0.45);
  }
  .lp-borders strong {
    font-size: 17px;
  }
  .lp-borders span {
    color: var(--dim);
    font-size: 13px;
  }
  @media (max-width: 760px) {
    .lp-borders {
      grid: auto / auto-flow min(48vw, calc((100svh - 330px) * 0.62));
      width: 100%;
      max-width: none;
      box-sizing: border-box;
      overflow-x: auto;
      scroll-snap-type: x mandatory;
      scroll-padding: 0 24px;
      overscroll-behavior-x: contain;
      scrollbar-width: none;
    }
    .lp-borders::-webkit-scrollbar {
      display: none;
    }
    .lp-borders li {
      scroll-snap-align: start;
      scroll-snap-stop: always;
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
  .lp-demo {
    display: grid;
    place-items: center;
    width: 100%;
    padding: 0;
    border-radius: 20px;
    position: relative;
  }
  .lp-demo svg {
    position: absolute;
    pointer-events: none;
  }
  .lp-clip video {
    display: block;
    width: 100%;
    max-height: 58svh;
    object-fit: cover;
    border-radius: 16px;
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
      flex-direction: row;
      align-items: flex-end;
      gap: 12px;
    }
    .lp-clip.lp-tall {
      width: 36%;
    }
    .lp-clip.lp-wide {
      width: auto;
    }
    .lp-clip.lp-wide video {
      aspect-ratio: 3 / 4;
    }
  }

  /* Formats: one photo, a morphing crop frame */
  .lp-formats {
    display: flex;
    flex-direction: column;
    align-items: center;
  }
  .lp-crop-stage {
    position: relative;
    width: min(960px, calc(100% - 32px));
    aspect-ratio: 16 / 10;
    max-height: 52svh;
    border-radius: 16px;
    overflow: hidden;
    background: #0b0b0c;
  }
  @media (max-width: 900px) and (orientation: portrait) {
    .lp-crop-stage {
      aspect-ratio: 4 / 5;
      max-height: 52svh;
    }
  }
  .lp-crop-bg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    opacity: 0.22;
    filter: grayscale(0.4) blur(1px);
  }
  .lp-crop-window {
    position: absolute;
    overflow: hidden;
    border-radius: 12px;
    box-shadow:
      0 0 0 2px #fff,
      0 24px 60px rgb(0 0 0 / 0.6);
    transition:
      width 800ms cubic-bezier(0.65, 0, 0.35, 1),
      height 800ms cubic-bezier(0.65, 0, 0.35, 1),
      left 800ms cubic-bezier(0.65, 0, 0.35, 1),
      top 800ms cubic-bezier(0.65, 0, 0.35, 1);
  }
  .lp-crop-window img {
    position: absolute;
    max-width: none;
    object-fit: cover;
    transition:
      left 800ms cubic-bezier(0.65, 0, 0.35, 1),
      top 800ms cubic-bezier(0.65, 0, 0.35, 1);
  }
  .lp-crop-label {
    position: absolute;
    left: 50%;
    bottom: 12px;
    transform: translateX(-50%);
    padding: 6px 12px;
    border-radius: 999px;
    background: rgb(0 0 0 / 0.6);
    backdrop-filter: blur(10px);
    -webkit-backdrop-filter: blur(10px);
    font-size: 13px;
    white-space: nowrap;
  }
  .lp-shape-switch {
    margin-top: 20px;
  }
  @media (max-width: 420px) {
    .lp-shape-name {
      display: none;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .lp-crop-window,
    .lp-crop-window img {
      transition: none;
    }
  }

  /* Features */
  .lp-features ul {
    list-style: none;
    margin: 40px auto 0;
    padding: 0;
    text-align: left;
    max-width: 1100px;
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 16px;
  }
  .lp-features li {
    display: grid;
    gap: 6px;
    padding: 20px;
    border-radius: 16px;
    background: #161617;
  }
  .lp-features strong {
    font-size: 17px;
  }
  .lp-features span {
    color: var(--dim);
    font-size: 14px;
    line-height: 1.45;
  }

  @media (max-width: 1000px) {
    .lp-features ul {
      grid-template-columns: repeat(2, 1fr);
    }
  }
  @media (max-width: 520px) {
    .lp-features ul {
      gap: 10px;
    }
    .lp-features li {
      padding: 14px;
    }
  }

  /* Final call */
  .lp-final {
    padding: 64px 24px 32px;
    text-align: center;
  }
  .lp-final h2 {
    font-size: clamp(34px, 5.5vw, 64px);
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
  .lp-compare-copy,
  .lp-clip,
  .lp-features li,
  .lp-final > div:first-child {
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
  /* Phones held sideways and other short screens. */
  @media (orientation: landscape) and (max-height: 520px) {
    h1 {
      font-size: clamp(32px, 11svh, 56px);
    }
    h2 {
      font-size: clamp(26px, 8svh, 40px);
    }
    .lp-hero-copy {
      padding: 56px 24px 24px;
    }
    .lp-lede {
      margin-top: 10px;
      font-size: 15px;
    }
    .lp-ctas {
      margin-top: 16px;
    }
    .lp-scroll-cue {
      display: none;
    }
    .lp-compare {
      display: grid;
      grid-template-columns:
        minmax(180px, 0.6fr)
        min(calc(100vw - 260px), calc((100svh - 110px) * 1.5));
      grid-template-areas:
        "copy wipe"
        "switch wipe";
      align-items: center;
      justify-content: center;
      column-gap: 28px;
      row-gap: 14px;
      padding: 64px 24px;
    }
    .lp-compare-copy {
      grid-area: copy;
      align-self: end;
      text-align: left;
    }
    .lp-compare-copy p {
      margin-left: 0;
    }
    .lp-wipe {
      grid-area: wipe;
      width: 100%;
      min-width: 0;
    }
    .lp-switch {
      grid-area: switch;
      align-self: start;
      justify-self: start;
    }
    .lp-films,
    .lp-video,
    .lp-formats {
      padding: 64px 0;
    }
    .lp-head {
      margin-bottom: 20px;
    }
    .lp-cards {
      grid-auto-columns: min(46svh, 300px);
    }
    .lp-card-copy span {
      display: none;
    }
    .lp-grain .lp-sticky {
      gap: 24px;
      padding: 56px 24px 16px;
    }
    .lp-zoom {
      max-height: 76svh;
    }
    .lp-grain-copy ul {
      margin-top: 12px;
      gap: 8px;
    }
    .lp-grain-copy li {
      font-size: 14px;
    }
    .lp-clip video {
      max-height: 72svh;
      width: auto;
      max-width: 100%;
      margin: 0 auto;
    }
    .lp-clip.lp-tall {
      width: auto;
    }
    .lp-crop-stage {
      max-height: 70svh;
    }
    .lp-final {
      padding: 80px 24px;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .lp-rise,
    .lp-hero-video,
    .lp-scroll-cue::after {
      animation: none;
    }
    .lp-head,
    .lp-compare-copy,
    .lp-cards li,
    .lp-clip,
    .lp-features li,
    .lp-final > div:first-child {
      opacity: 1;
      transform: none;
      transition: none;
    }
  }
</style>
