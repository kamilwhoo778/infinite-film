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
  /** Browsers that link animation to scrolling in CSS need no script for it. */
  const timeline =
    typeof CSS !== "undefined" && CSS.supports("animation-timeline: view()");
  /** Scroll-linked pictures move only once the page is up and motion is welcome. */
  let live = $state(false);
  /** The film sweeps across the first photo once, until someone takes the handle. */
  let intro = $state(true);

  /*
   * Where CSS scroll timelines are missing (Firefox, older Safari), the script
   * gives each tracked section `--p`: 0 as its top enters at the bottom of the
   * screen, 1 as its bottom leaves at the top. Only sections on screen are read.
   */
  // Read by the scroll handler only; nothing on the page renders from it.
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  const tracked = new Set<HTMLElement>();
  let frame = 0;
  function measure() {
    frame = 0;
    const vh = innerHeight;
    for (const n of tracked) {
      const r = n.getBoundingClientRect();
      const p = Math.min(1, Math.max(0, (vh - r.top) / (vh + r.height)));
      n.style.setProperty("--p", p.toFixed(4));
    }
  }
  const schedule = () => (frame ||= requestAnimationFrame(measure));
  function scrub(node: HTMLElement) {
    if (reduced || timeline || !("IntersectionObserver" in window)) return;
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) tracked.add(node);
      else tracked.delete(node);
      schedule();
    });
    io.observe(node);
    return {
      destroy() {
        io.disconnect();
        tracked.delete(node);
      },
    };
  }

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

  /**
   * Adds `in` as the element scrolls into view and drops it once it is fully
   * out, so it plays again in either direction.
   */
  /*
   * Splits a heading into its rendered lines, each in its own mask, so the
   * lines rise one after another (--l is the line's place). It measures the
   * words where the browser broke them, and again when the width changes or
   * the web font arrives. The copies keep Svelte's scoped class names.
   */
  function lines(node: HTMLElement) {
    const mask = node.querySelector<HTMLElement>(".lp-mask");
    const inner = mask?.firstElementChild as HTMLElement | null;
    if (!mask || !inner) return;
    const words = (inner.textContent ?? "").trim().split(/\s+/);
    const born = performance.now();
    let width = -1;
    function build(force = false) {
      if (!mask || !inner) return;
      const w = node.clientWidth;
      if (!force && w === width) return;
      width = w;
      const probe = inner.cloneNode(false) as HTMLElement;
      const spans = words.map((word) => {
        const s = document.createElement("span");
        s.textContent = word + " ";
        return s;
      });
      probe.append(...spans);
      const m = mask.cloneNode(false) as HTMLElement;
      m.append(probe);
      node.replaceChildren(m);
      const rows: string[][] = [];
      let row: string[] = [];
      let top = spans[0]?.offsetTop;
      for (const [i, s] of spans.entries()) {
        if (s.offsetTop !== top && row.length) {
          rows.push(row);
          row = [];
        }
        top = s.offsetTop;
        row.push(words[i]);
      }
      if (row.length) rows.push(row);
      // A rebuild after the first rise must not play the hero's entrance again.
      const still = performance.now() - born > 1000;
      node.replaceChildren(
        ...rows.map((row, i) => {
          const box = mask.cloneNode(false) as HTMLElement;
          const line = inner.cloneNode(false) as HTMLElement;
          line.textContent = row.join(" ");
          line.style.setProperty("--l", String(i));
          if (still) line.style.animation = "none";
          box.append(line);
          return box;
        }),
      );
    }
    build();
    document.fonts?.ready.then(() => build(true));
    const watch = new ResizeObserver(() => build());
    watch.observe(node);
    return { destroy: () => watch.disconnect() };
  }
  function reveal(node: HTMLElement) {
    if (reduced || !("IntersectionObserver" in window)) {
      node.classList.add("lp-in");
      return;
    }
    const io = new IntersectionObserver(
      ([e]) => node.classList.toggle("lp-in", e.intersectionRatio >= 0.1),
      { threshold: [0, 0.18], rootMargin: "0px 0px -6% 0px" },
    );
    io.observe(node);
    return { destroy: () => io.disconnect() };
  }

  /** The clip downloads and plays only when someone asks for it. */
  let clip: HTMLVideoElement,
    playing = $state(false);
  /** Someone paused it: it stays paused until they play it again. */
  let held = false;
  function playClip() {
    if (!clip.src) clip.src = S + "waves.mp4";
    clip.play().catch(() => (playing = false));
  }
  function toggleClip() {
    if (!clip.paused) {
      held = true;
      clip.pause();
      return;
    }
    held = false;
    playClip();
  }
  /**
   * Half in view, the clip plays by itself to show the grain moving, unless
   * motion is reduced or the connection asks to save data. Out of sight, it rests.
   */
  function rest(node: HTMLElement) {
    const saveData = (
      navigator as Navigator & { connection?: { saveData?: boolean } }
    ).connection?.saveData;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.intersectionRatio < 0.5) clip.pause();
        else if (!reduced && !saveData && !held) playClip();
      },
      { threshold: [0, 0.5] },
    );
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
    intro = false;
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
  /** The section under the middle of the screen, for the dot rail. */
  let here = $state(0);
  let page: HTMLDivElement;
  /*
   * Mandatory CSS snapping moves the page one section per wheel notch or
   * swipe. Arrow keys, Page Up/Down and Space move one section at a time here.
   * With reduced motion the wheel does the same, but jumps without the glide.
   */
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
  /*
   * Reduced motion only: native snapping glides, so the wheel jumps instead.
   * One gesture (a notch, or a whole trackpad swipe with its momentum) moves
   * one step; the next step waits until the wheel has been quiet for 180 ms.
   */
  let wheelQuiet = 0;
  let wheelBusy = false;
  function wheel(e: WheelEvent) {
    if (e.ctrlKey || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
    e.preventDefault();
    clearTimeout(wheelQuiet);
    wheelQuiet = window.setTimeout(() => (wheelBusy = false), 180);
    if (wheelBusy) return;
    wheelBusy = true;
    go(e.deltaY > 0 ? 1 : -1);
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
  onMount(() => {
    const top = () => (nav = page.scrollTop > 40);
    top();
    live = !reduced && (timeline || "IntersectionObserver" in window);
    page.addEventListener("scroll", top, { passive: true });
    page.addEventListener("scroll", schedule, { passive: true });
    addEventListener("resize", schedule);
    addEventListener("keydown", keys);
    if (reduced) page.addEventListener("wheel", wheel, { passive: false });
    const parts = [
      ...page.querySelectorAll<HTMLElement>(
        ":scope > header, :scope > section",
      ),
    ];
    const mid =
      "IntersectionObserver" in window
        ? new IntersectionObserver(
            (all) => {
              for (const e of all)
                if (e.isIntersecting)
                  here = parts.indexOf(e.target as HTMLElement);
            },
            { root: page, rootMargin: "-50% 0px -50% 0px" },
          )
        : null;
    for (const n of parts) mid?.observe(n);
    return () => {
      mid?.disconnect();
      cancelAnimationFrame(frame);
      page.removeEventListener("scroll", top);
      page.removeEventListener("scroll", schedule);
      removeEventListener("resize", schedule);
      removeEventListener("keydown", keys);
      page.removeEventListener("wheel", wheel);
      clearTimeout(wheelQuiet);
    };
  });
</script>

<svelte:window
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
    Open Editor
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h15M13 6l6 6-6 6" /></svg>
  </a>
{/snippet}

<div class="landing" class:dragging class:lp-live={live} bind:this={page}>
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
    <a class="lp-link" href="#looks">Looks</a>
    <a class="lp-link" href="#grain">Grain and video</a>
    <a class="lp-link" href="#borders">Borders</a>
    <a class="lp-link" href="#export">Export</a>
    {@render openEditor("lp-small")}
  </nav>

  <nav class="lp-rail" aria-label="Sections">
    {#each [["top", "Infinite Film"], ["looks", "Looks"], ["grain", "Grain and video"], ["borders", "Borders"], ["export", "Export"]] as [id, name], i (id)}
      <a href="#{id}" class:lp-on={here === i} aria-current={here === i ? "true" : undefined}>
        <span>{name}</span><i aria-hidden="true"></i>
      </a>
    {/each}
  </nav>

  <header id="top" class="lp-hero lp-scrub" use:scrub>
    <div class="lp-hero-copy">
      <p class="lp-eye"><b>01</b><i aria-hidden="true"></i>Infinite Film</p>
      <h1 use:lines>
        <span class="lp-mask"><span>Give your photos a film look.</span></span>
      </h1>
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
          Try a Sample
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
          class:lp-intro={intro}
          style:--split="{split}%"
          onanimationend={(e) => {
            if (e.target === e.currentTarget) intro = false;
          }}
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
            oninput={() => (intro = false)}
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
                intro = false;
                chosen = i;
                if (split < 5) animateSplit(50);
              }}
            >
              {l.label}
            </button>
          {/each}
        </div>
      </div>
    </div>
  </header>

  <!-- The same frame on each film, developed one by one as the roll passes. -->
  <section id="looks" class="lp-sheet lp-scrub" use:scrub>
    <div class="lp-pin">
      <div class="lp-side" use:reveal>
        <p class="lp-eye"><b>02</b><i aria-hidden="true"></i>Looks</p>
        <h2 use:lines>
          <span class="lp-mask"><span>One photo. Every film.</span></span>
        </h2>
        <p>
          Each look is its own film, with its own color, grain and light. Save
          the one you like and it comes back exactly the same.
        </p>
      </div>
      <div class="lp-track">
        <ol class="lp-roll">
          {#each [{ id: "original", label: "Straight from the camera", film: "Original" }, ...looks] as l, i (l.id)}
            <li class="lp-frame" style:--i={i}>
              <p class="lp-edge" aria-hidden="true">
                <span>{l.film}</span><span>{i * 2 + 12}</span><span>
                  {i * 2 + 12}A
                </span>
              </p>
              <div class="lp-shot">
                <img
                  src="{S}plaza-original-900.webp"
                  srcset={files("plaza-original")}
                  sizes="(max-width: 860px) 78vw, 40vw"
                  width="1536"
                  height="1024"
                  alt={i ? "" : "The square straight from the camera"}
                  loading="lazy"
                  draggable="false"
                />
                {#if i}
                  <img
                    class="lp-dev"
                    src="{S}plaza-{l.id}-900.webp"
                    srcset={files("plaza-" + l.id)}
                    sizes="(max-width: 860px) 78vw, 40vw"
                    width="1536"
                    height="1024"
                    alt="The same square on {l.film}"
                    loading="lazy"
                    draggable="false"
                  />
                  <span class="lp-front" aria-hidden="true"></span>
                {/if}
              </div>
              <p class="lp-cap"><strong>{l.film}</strong> {l.label}</p>
            </li>
          {/each}
        </ol>
      </div>
    </div>
  </section>

  <section id="grain" class="lp-grain lp-scrub" use:scrub>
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
      <p class="lp-eye"><b>03</b><i aria-hidden="true"></i>Grain and video</p>
      <h2 use:lines>
        <span class="lp-mask"><span>Grain you can zoom into.</span></span>
      </h2>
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

  <section id="borders" class="lp-borders lp-scrub" use:scrub>
    <div class="lp-side" use:reveal>
      <p class="lp-eye"><b>04</b><i aria-hidden="true"></i>Borders</p>
      <h2 use:lines>
        <span class="lp-mask"><span>Print it with its border.</span></span>
      </h2>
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
      <p class="lp-eye"><b>05</b><i aria-hidden="true"></i>Export</p>
      <h2 use:lines>
        <span class="lp-mask"><span>Your photo stays yours.</span></span>
      </h2>
      <!-- Each fact plays once as a short scene when the tiles come into view. -->
      <dl>
        <div class="lp-tile">
          <dt>On your device</dt>
          <dd class="lp-viz lp-viz-device" aria-hidden="true">
            <img
              src="{S}plaza-original-900.webp"
              width="900"
              height="600"
              alt=""
              loading="lazy"
            />
            <img
              class="lp-dev"
              src="{S}plaza-warm-900.webp"
              width="900"
              height="600"
              alt=""
              loading="lazy"
            />
            <span class="lp-scan"></span>
            <span class="lp-chip lp-chip-a">Developing on this device</span>
            <span class="lp-chip lp-chip-b">Nothing uploaded</span>
          </dd>
          <dd>No account and no upload. It works offline once it’s loaded.</dd>
        </div>
        <div class="lp-tile">
          <dt>Full size</dt>
          <dd class="lp-viz lp-viz-crop" aria-hidden="true">
            <img
              src="{S}plaza-mono-900.webp"
              width="900"
              height="600"
              alt=""
              loading="lazy"
            />
            {#each ["4:5", "1:1", "9:16", "Cinema"] as c, i (c)}
              <span class="lp-crop lp-crop-{i}" style:--i={i}>
                <span>{c}</span>
              </span>
            {/each}
          </dd>
          <dd>
            Photos keep their resolution and camera data, videos their sound.
            Crop to 4:5, 1:1, 9:16 or Cinema.
          </dd>
        </div>
        <div class="lp-tile">
          <dt>The same look again</dt>
          <dd class="lp-viz lp-viz-saved" aria-hidden="true">
            <span class="lp-pair">
              <img
                src="{S}plaza-night-900.webp"
                width="900"
                height="600"
                alt=""
                loading="lazy"
              />
              <span>Photo</span>
            </span>
            <span class="lp-pair lp-next">
              <img
                src="{S}waves.webp"
                width="1280"
                height="720"
                alt=""
                loading="lazy"
              />
              <span>Next clip</span>
            </span>
            <span class="lp-chip lp-chip-saved">Saved look</span>
          </dd>
          <dd>Save a look you like and use it on the next photo or clip.</dd>
        </div>
      </dl>
      <div class="lp-ctas">
        {@render openEditor("")}
        <button class="lp-text-link" onclick={() => picker.click()}>
          Choose a Photo or Video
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
    /* Warm paper ground, near-black ink, one amber accent (calm catalogue style). */
    --bg: #f4ede3;
    --film: #050403;
    --fg: #15120f;
    --dim: #5b534b;
    --line: rgb(21 18 15 / 0.12);
    --amber: #a4500c;
    /* On film and photos: the old light text and the bright amber. */
    --on: #f6f0e7;
    --on-dim: #b8aea1;
    --glow: #f5b55f;
    --ink: #17150f;
    --out: cubic-bezier(0.2, 0.7, 0.2, 1);
    --edge: clamp(20px, 5.6vw, 94px);
    background: var(--bg);
    color: var(--fg);
    font-family: "Inter Tight", "Inter", system-ui, sans-serif;
    letter-spacing: 0;
    /*
     * The page scrolls inside this box. Mandatory snapping with
     * scroll-snap-stop: always makes one wheel notch, swipe or key press land
     * on the next section's top (owner, 2026-12-31). The document itself stays
     * still, so Safari's toolbar does not resize the screens halfway through.
     */
    position: fixed;
    inset: 0;
    overflow-x: clip;
    overflow-y: auto;
    overscroll-behavior: none;
    scroll-snap-type: y mandatory;
  }
  /*
   * Every section snaps at its top and cannot be skipped. A section taller
   * than the window (the pinned Looks roll, or any section on a short window)
   * is a snap area larger than the screen, so the browser lets it scroll and
   * scrub freely inside, then hands on to the next section's top.
   */
  .landing > :global(header),
  .landing > :global(section) {
    scroll-snap-align: start;
    scroll-snap-stop: always;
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
    color: var(--on);
    font-size: 22px;
    font-weight: 600;
  }
  :global(html:has(.landing)),
  :global(html:has(.landing) body) {
    overflow: hidden;
    overscroll-behavior: none;
    background: #f4ede3;
  }
  /* Display type: heavy, upper case, set tight, with air between the words. */
  h1,
  h2 {
    margin: 0;
    font-weight: 900;
    letter-spacing: 0.005em;
    word-spacing: 0.06em;
    line-height: 0.92;
    text-transform: uppercase;
    text-wrap: balance;
  }
  h2 {
    font-size: clamp(34px, 4.4vw, 76px);
  }
  /* Section number, a short rule, then the section's name. */
  .lp-eye,
  .lp-side .lp-eye {
    max-width: none;
    margin-top: 0;
    color: inherit;
    display: flex;
    align-items: center;
    gap: 14px;
    margin-bottom: clamp(14px, 2.4vh, 24px);
    font-size: clamp(12px, 0.86vw, 14px);
    line-height: 1.2;
    font-weight: 600;
    letter-spacing: 0.16em;
    text-transform: uppercase;
    white-space: nowrap;
  }
  .lp-eye b {
    color: var(--amber);
    font-weight: 700;
    letter-spacing: 0.1em;
  }
  .lp-eye i {
    width: 34px;
    height: 1.5px;
    background: currentColor;
    opacity: 0.4;
  }
  /* Headings rise out of their own line as they arrive. */
  .lp-mask {
    display: block;
    overflow: hidden;
    padding-bottom: 0.06em;
  }
  .lp-mask > span {
    display: block;
  }
  @media (prefers-reduced-motion: no-preference) {
    .lp-mask > span {
      translate: 0 110%;
      transition: translate 650ms cubic-bezier(0.22, 0.61, 0.36, 1)
        calc(80ms + var(--l, 0) * 90ms);
    }
    :global(.lp-in) .lp-mask > span,
    .lp-hero .lp-mask > span {
      translate: none;
    }
    .lp-hero .lp-mask > span {
      animation: lp-rise 650ms cubic-bezier(0.22, 0.61, 0.36, 1)
        calc(120ms + var(--l, 0) * 90ms) both;
    }
  }
  @keyframes lp-rise {
    from {
      translate: 0 110%;
    }
  }
  p {
    margin: 0;
  }

  /* Film-black scenes keep light words, like the dark pages of a catalogue. */
  .lp-grain,
  .lp-roll,
  .lp-tile {
    --fg: var(--on);
    --dim: var(--on-dim);
    --amber: var(--glow);
    color: var(--fg);
  }

  /* Dot rail: where you are, and a way to jump. Names show on hover. */
  /* Undoes the top bar's nav rules: only the dots take the pointer. */
  nav.lp-rail {
    position: fixed;
    inset: 50% max(clamp(14px, 1.6vw, 28px), env(safe-area-inset-right)) auto
      auto;
    z-index: 15;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 2px;
    height: auto;
    padding: 0;
    background: none;
    pointer-events: none;
    translate: 0 -50%;
    /* Dark on the paper, light over the film-black scenes. */
    color: #fff;
    mix-blend-mode: difference;
  }
  .lp-rail a {
    position: relative;
    pointer-events: auto;
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 10px;
    min-width: 24px;
    min-height: 28px;
    color: inherit;
    font-size: 12px;
    font-weight: 600;
    letter-spacing: 0.16em;
    text-decoration: none;
    text-transform: uppercase;
    white-space: nowrap;
  }
  .lp-rail span {
    position: absolute;
    right: 22px;
    pointer-events: none;
    opacity: 0;
    translate: 6px 0;
    transition:
      opacity 400ms var(--out),
      translate 400ms var(--out);
  }
  .lp-rail a:hover span,
  .lp-rail a:focus-visible span {
    opacity: 1;
    translate: none;
  }
  .lp-rail i {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: currentColor;
    opacity: 0.3;
    transition:
      opacity 400ms,
      scale 400ms var(--out);
  }
  .lp-rail a.lp-on i {
    opacity: 1;
    scale: 1.5;
  }
  @media (max-width: 860px) {
    nav.lp-rail {
      display: none;
    }
  }

  /*
   * Hero exit, tied to scroll both ways: the words drift up and fade while
   * the frame sinks a little slower, a gentle depth with transform only.
   */
  .lp-live .lp-hero-copy {
    --x: clamp(0, calc((var(--p) - 0.5) * 2.4), 1);
    transform: translate3d(0, calc(var(--x) * -14vh), 0);
    opacity: calc(1 - var(--x) * 1.1);
  }
  .lp-live .lp-compare {
    --x: clamp(0, calc((var(--p) - 0.5) * 2.4), 1);
    transform: translate3d(0, calc(var(--x) * -5vh), 0)
      scale(calc(1 - var(--x) * 0.04));
  }

  /* Navigation */
  nav {
    position: fixed;
    inset: 0 0 auto;
    z-index: 20;
    display: flex;
    align-items: center;
    gap: clamp(8px, 2vw, 20px);
    height: calc(64px + env(safe-area-inset-top));
    padding: env(safe-area-inset-top)
      max(var(--edge), env(safe-area-inset-right)) 0
      max(var(--edge), env(safe-area-inset-left));
    transition: background-color 300ms;
  }
  nav.lp-solid {
    background: rgb(244 237 227 / 0.8);
    backdrop-filter: saturate(160%) blur(20px);
    -webkit-backdrop-filter: saturate(160%) blur(20px);
  }
  .lp-brand {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-right: auto;
    font-weight: 900;
    font-size: 19px;
    letter-spacing: 0;
  }
  .lp-link {
    display: grid;
    place-items: center;
    min-height: 44px;
    padding: 0 8px;
    color: var(--dim);
    font-size: 15px;
    font-weight: 500;
    text-decoration: none;
    transition: color 300ms;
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
  /* Black pill with an arrow: lifts a little on hover, the arrow leans on. */
  .lp-pill {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 18px;
    min-height: clamp(54px, 7vh, 64px);
    padding: 0 clamp(24px, 2.2vw, 36px);
    border-radius: 999px;
    background: var(--ink);
    color: #fff;
    font-size: clamp(17px, 1.3vw, 20px);
    font-weight: 600;
    text-decoration: none;
    white-space: nowrap;
    transition:
      background-color 300ms,
      transform 400ms var(--out);
  }
  .lp-pill svg {
    width: 22px;
    height: 22px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    transition: transform 400ms var(--out);
  }
  /* Hover lift only where hover exists; touch screens get the press cue. */
  @media (hover: hover) {
    .lp-pill:hover {
      background: #000;
      transform: translateY(-2px);
    }
    .lp-pill:hover svg {
      transform: translateX(4px);
    }
  }
  /* Press: confirms the tap landed. */
  .lp-pill:active {
    transform: scale(0.97);
    transition-duration: 150ms;
  }
  /* Slim to look at, 44 px to touch. */
  .lp-pill.lp-small {
    position: relative;
    gap: 10px;
    min-height: 38px;
    padding: 0 16px;
    font-size: 15px;
  }
  @media (pointer: coarse) {
    .lp-pill.lp-small {
      min-height: 44px;
    }
  }
  .lp-pill.lp-small svg {
    width: 16px;
    height: 16px;
  }
  .lp-pill.lp-small::after {
    content: "";
    position: absolute;
    inset: -4px 0;
  }
  /* The second way in: the same pill, drawn as a line. */
  .lp-text-link {
    display: inline-grid;
    place-items: center;
    min-height: clamp(54px, 7vh, 64px);
    padding: 0 clamp(22px, 2vw, 32px);
    border: 1.5px solid var(--line);
    border-radius: 999px;
    background: rgb(255 255 255 / 0.5);
    color: var(--fg);
    font-size: clamp(17px, 1.3vw, 20px);
    font-weight: 600;
    text-decoration: none;
    transition:
      background-color 300ms,
      border-color 300ms;
  }
  @media (hover: hover) {
    .lp-text-link:hover {
      border-color: var(--fg);
      background: #fff;
    }
  }
  .landing :focus-visible {
    outline: 2px solid var(--fg);
    outline-offset: 3px;
  }
  .lp-ctas {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;
    margin-top: clamp(28px, 4vh, 44px);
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
    font-size: clamp(44px, 5.6vw, 100px);
    line-height: 0.88;
  }
  .lp-lede,
  .lp-side p {
    margin-top: 20px;
    max-width: 38ch;
    color: var(--dim);
    font-size: clamp(17px, 1.4vw, 23px);
    font-weight: 500;
    line-height: 1.38;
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
    color: var(--glow);
    font-size: 12px;
    font-weight: 600;
    line-height: 26px;
    letter-spacing: 0.06em;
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
  /*
   * First load: the film sweeps over the plain photo from the left edge to the
   * middle while the frame settles from slightly close (M3 emphasized
   * decelerate). The handle and its labels arrive after. One pass only.
   */
  @media (prefers-reduced-motion: no-preference) {
    .lp-wipe.lp-intro {
      animation: lp-develop 1700ms cubic-bezier(0.2, 0, 0, 1) 450ms backwards;
    }
    .lp-wipe.lp-intro img {
      animation: lp-settle 2200ms cubic-bezier(0.05, 0.7, 0.1, 1) backwards;
    }
    .lp-wipe.lp-intro .lp-tag,
    .lp-wipe.lp-intro .lp-divider {
      animation: lp-arrive 350ms cubic-bezier(0.05, 0.7, 0.1, 1) 1900ms
        backwards;
    }
  }
  @keyframes lp-develop {
    from {
      --split: 0%;
    }
    to {
      --split: 50%;
    }
  }
  @keyframes lp-settle {
    from {
      transform: scale(1.07);
    }
  }
  @keyframes lp-arrive {
    from {
      opacity: 0;
    }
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
    background: var(--on);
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
    background: var(--on);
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
    color: var(--on);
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
  /* Look chips: line-bordered pills; the chosen one is filled and ringed. */
  .lp-looks {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .lp-looks button {
    min-height: 44px;
    padding: 0 18px;
    border: 1.5px solid var(--line);
    border-radius: 999px;
    background: rgb(255 255 255 / 0.5);
    color: var(--fg);
    font-size: 15px;
    font-weight: 600;
    white-space: nowrap;
    transition:
      background-color 300ms,
      border-color 300ms,
      box-shadow 300ms;
  }
  @media (hover: hover) {
    .lp-looks button:hover {
      background: #fff;
    }
  }
  .lp-looks button[aria-checked="true"] {
    border-color: var(--fg);
    background: #fff;
    box-shadow: inset 0 0 0 1px var(--fg);
  }
  /*
   * Scroll-linked scenes. `--p` runs 0 -> 1 while a section crosses the screen:
   * a CSS view timeline drives it where browsers have one, the script elsewhere.
   * Everything driven by it lives under `.lp-live`, so reduced motion and a
   * page without its script show the finished, still version.
   */
  @property --p {
    syntax: "<number>";
    inherits: true;
    initial-value: 0;
  }
  @property --split {
    syntax: "<percentage>";
    inherits: true;
    initial-value: 50%;
  }
  .landing.lp-live .lp-scrub {
    --p: 0;
  }
  @supports (animation-timeline: view()) {
    .landing.lp-live .lp-scrub {
      animation: lp-scrub linear both;
      animation-timeline: view();
    }
  }
  @keyframes lp-scrub {
    from {
      --p: 0;
    }
    to {
      --p: 1;
    }
  }

  /* Looks: a roll of the same frame on each film, a sticky scene. */
  .lp-sheet {
    --fw: min(44vw, max(240px, calc((100svh - 540px) * 1.5)));
    background: var(--bg);
  }
  .lp-pin {
    box-sizing: border-box;
    display: grid;
    align-content: center;
    gap: clamp(24px, 5svh, 48px);
    min-height: 100svh;
    padding: 88px 0 48px;
  }
  .lp-sheet .lp-side {
    padding: 0 max(var(--edge), env(safe-area-inset-left));
  }
  .lp-track {
    container-type: inline-size;
    overflow-x: auto;
    scroll-snap-type: x mandatory;
    scrollbar-width: none;
  }
  .lp-roll {
    display: flex;
    gap: 14px;
    width: max-content;
    margin: 0;
    padding: 0 max(var(--edge), env(safe-area-inset-right)) 0
      max(var(--edge), env(safe-area-inset-left));
    list-style: none;
    background: var(--film);
    background-clip: content-box;
  }
  .lp-frame {
    width: var(--fw);
    scroll-snap-align: center;
    background: var(--film);
  }
  .lp-frame:first-child {
    padding-left: 14px;
    margin-left: -14px;
  }
  .lp-frame:last-child {
    padding-right: 14px;
    margin-right: -14px;
  }
  .lp-frame .lp-edge {
    padding: 0 6%;
  }
  .lp-frame::before {
    content: "";
    display: block;
    height: 22px;
    background: repeating-linear-gradient(
        90deg,
        transparent 0 9px,
        var(--bg) 9px 19px,
        transparent 19px 28px
      )
      0 100% / 100% 11px no-repeat;
  }
  .lp-shot {
    position: relative;
    container-type: inline-size;
    aspect-ratio: 3 / 2;
    overflow: hidden;
  }
  .lp-shot img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .lp-front {
    display: none;
  }
  .lp-cap {
    padding: 10px 6% 14px;
    color: var(--dim);
    font-size: 15px;
    line-height: 1.3;
  }
  .lp-cap strong {
    display: block;
    color: var(--fg);
    font-size: 17px;
    font-weight: 600;
  }
  .lp-frame:first-child .lp-cap strong {
    color: var(--dim);
  }
  /*
   * Live: the section is tall and the roll is pinned. Scrolling pulls the roll
   * sideways (`--q`) and each film develops over the plain frame in turn
   * (`--d`), its leading edge a thin line, as in the editor's compare view.
   * Frames waiting their turn sit back a little and come forward as they develop.
   */
  .lp-live .lp-sheet {
    --q: clamp(0, calc((var(--p) - 0.3) / 0.4), 1);
    height: 240svh;
  }
  .lp-live .lp-pin {
    position: sticky;
    top: 0;
    height: 100svh;
    overflow: hidden;
  }
  .lp-live .lp-track {
    overflow: visible;
  }
  .lp-live .lp-roll {
    transform: translate3d(calc((100cqw - 100%) * var(--q)), 0, 0);
    will-change: transform;
  }
  .lp-live .lp-frame {
    --d: clamp(0, calc((var(--q) - 0.06 - (var(--i) - 1) * 0.3) / 0.26), 1);
  }
  .lp-live .lp-frame:not(:first-child) .lp-shot {
    transform: scale(calc(0.9 + var(--d) * 0.1));
    opacity: calc(0.55 + var(--d) * 0.45);
  }
  .lp-live .lp-dev {
    clip-path: inset(0 calc(100% - var(--d) * 100%) 0 0);
  }
  .lp-live .lp-front {
    display: block;
    position: absolute;
    inset: 0 auto 0 -1px;
    width: 2px;
    background: var(--on);
    transform: translate3d(calc(var(--d) * 100cqw), 0, 0);
    opacity: clamp(0, calc(min(var(--d), calc(1 - var(--d))) * 14), 1);
  }
  .lp-live .lp-frame:not(:first-child) .lp-cap {
    opacity: calc(0.35 + var(--d) * 0.65);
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
  .lp-close {
    overflow: hidden;
  }
  /* Scrolling moves the lens in: the grain holds up close, as it does at full size. */
  .lp-live .lp-close img {
    transform: scale(
      calc(1 + clamp(0, calc((var(--p) - 0.12) * 1.7), 1) * 0.85)
    );
    transform-origin: 60% 38%;
    will-change: transform;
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
    background: var(--glow);
    color: #20170d;
  }
  .lp-play.lp-playing {
    background: rgb(5 4 3 / 0.6);
    color: var(--on);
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
  /*
   * The three prints arrive as one stack and are dealt out to either side as
   * the section scrolls up, so each border is seen on its own.
   */
  .lp-live .lp-borders {
    --f: clamp(0, calc((var(--p) - 0.1) * 3.2), 1);
  }
  .lp-live .lp-print-120 {
    transform: translate3d(calc((1 - var(--f)) * 62%), calc(4% * var(--f)), 0)
      rotate(calc(-5deg * var(--f)));
  }
  .lp-live .lp-print-35mm {
    transform: translate3d(calc((var(--f) - 1) * 62%), calc(-3% * var(--f)), 0)
      rotate(calc(4deg * var(--f)));
  }
  .lp-live .lp-print-instant {
    transform: scale(calc(1.06 - 0.06 * var(--f))) rotate(-1deg);
  }

  /* What happens to the photo, and the way in */
  .lp-final {
    display: flex;
    flex-direction: column;
    padding: 88px max(var(--edge), env(safe-area-inset-right)) 0
      max(var(--edge), env(safe-area-inset-left));
    background: var(--bg);
  }
  .lp-final > div {
    margin: auto 0;
  }
  dl {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: clamp(12px, 1.4vw, 20px);
    margin: clamp(28px, 5vh, 56px) 0 0;
  }
  dt {
    font-size: 20px;
    font-weight: 600;
    letter-spacing: 0;
  }
  dd {
    margin: 8px 0 0;
    max-width: 34ch;
    color: var(--dim);
    font-size: 17px;
    line-height: 1.45;
  }

  /* Each fact as a tile: a short scene on top, the words under it. */
  .lp-tile {
    display: flex;
    flex-direction: column;
    padding-bottom: 24px;
    border-radius: 22px;
    background: #14110f;
    overflow: hidden;
  }
  .lp-tile dt,
  .lp-tile dd {
    padding: 0 24px;
  }
  .lp-tile dt {
    order: 2;
  }
  .lp-tile dd {
    order: 3;
  }
  .lp-tile .lp-viz {
    order: 1;
    position: relative;
    container-type: inline-size;
    aspect-ratio: 3 / 2;
    max-width: none;
    margin: 0 0 20px;
    padding: 0;
    overflow: hidden;
    background: var(--film);
  }
  .lp-viz img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .lp-chip {
    position: absolute;
    left: 14px;
    bottom: 14px;
    display: inline-flex;
    align-items: center;
    gap: 7px;
    padding: 6px 12px;
    border-radius: 999px;
    background: rgb(5 4 3 / 0.74);
    color: var(--on);
    font-size: 13px;
    font-weight: 600;
    white-space: nowrap;
  }
  .lp-chip::before {
    content: "";
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--glow);
  }
  /* Still version: each scene's last frame. */
  .lp-scan,
  .lp-chip-a {
    opacity: 0;
  }
  .lp-scan {
    position: absolute;
    inset: 0;
    border-top: 2px solid var(--on);
  }
  .lp-crop {
    position: absolute;
    inset: 0;
    margin: auto;
    border: 2px solid var(--on);
    border-radius: 3px;
    box-shadow: 0 0 0 100vmax rgb(5 4 3 / 0.62);
    opacity: 0;
  }
  .lp-crop span {
    position: absolute;
    top: 8px;
    left: 8px;
    padding: 3px 8px;
    border-radius: 999px;
    background: var(--on);
    color: #20170d;
    font-size: 12px;
    font-weight: 700;
  }
  .lp-crop-0 {
    width: 45.9%;
    height: 86%;
  }
  .lp-crop-1 {
    width: 57.3%;
    height: 86%;
  }
  .lp-crop-2 {
    width: 32.3%;
    height: 86%;
  }
  .lp-crop-3 {
    width: 86%;
    height: 54%;
    opacity: 1;
  }
  .lp-pair {
    position: absolute;
    top: 18%;
    left: 5%;
    width: 42%;
  }
  .lp-pair.lp-next {
    left: auto;
    right: 5%;
  }
  .lp-pair img {
    position: static;
    display: block;
    height: auto;
    aspect-ratio: 3 / 2;
    border-radius: 6px;
  }
  .lp-pair > span {
    display: block;
    margin-top: 8px;
    color: var(--dim);
    font-size: 13px;
    font-weight: 600;
    text-align: center;
  }
  /* Sits under a picture's label; the two pictures' centres are 48% apart. */
  .lp-chip-saved {
    left: 26%;
    bottom: 16%;
    background: var(--on);
    color: #20170d;
    transform: translate3d(calc(-50% + 48cqw), 0, 0);
  }
  /*
   * Scenes play once, 4-5 s, when the tiles arrive, then rest on their last
   * frame. M3 emphasized easing; opacity, transform and clip only.
   */
  @media (prefers-reduced-motion: no-preference) {
    :global(.lp-in) .lp-tile {
      --t: calc(var(--n, 0) * 180ms + 350ms);
    }
    :global(.lp-in) .lp-viz-device .lp-dev {
      animation: lp-develop-down 4600ms linear var(--t) both;
    }
    :global(.lp-in) .lp-scan {
      animation: lp-scan 4600ms linear var(--t) both;
    }
    :global(.lp-in) .lp-chip-a {
      animation: lp-chip-a 4600ms linear var(--t) both;
    }
    :global(.lp-in) .lp-chip-b {
      animation: lp-chip-b 4600ms linear var(--t) both;
    }
    :global(.lp-in) .lp-crop {
      animation: lp-crop 1200ms cubic-bezier(0.2, 0, 0, 1)
        calc(var(--t) + var(--i) * 1100ms) both;
    }
    :global(.lp-in) .lp-crop-3 {
      animation-name: lp-crop-last;
    }
    :global(.lp-in) .lp-chip-saved {
      animation: lp-carry 4000ms cubic-bezier(0.2, 0, 0, 1) var(--t) both;
    }
    :global(.lp-in) .lp-next img {
      animation: lp-take 4000ms linear var(--t) both;
    }
  }
  .lp-tile:nth-child(2) {
    --n: 1;
  }
  .lp-tile:nth-child(3) {
    --n: 2;
  }
  @keyframes lp-develop-down {
    0%,
    18% {
      clip-path: inset(0 0 100% 0);
    }
    62%,
    100% {
      clip-path: inset(0);
    }
  }
  @keyframes lp-scan {
    0%,
    18% {
      opacity: 0;
      transform: translate3d(0, 0, 0);
    }
    24%,
    56% {
      opacity: 1;
    }
    62%,
    100% {
      opacity: 0;
      transform: translate3d(0, 100%, 0);
    }
  }
  @keyframes lp-chip-a {
    0%,
    10% {
      opacity: 0;
      transform: translate3d(0, 8px, 0);
    }
    20%,
    60% {
      opacity: 1;
      transform: none;
    }
    68%,
    100% {
      opacity: 0;
    }
  }
  @keyframes lp-chip-b {
    0%,
    66% {
      opacity: 0;
      transform: translate3d(0, 8px, 0);
    }
    76%,
    100% {
      opacity: 1;
      transform: none;
    }
  }
  @keyframes lp-crop {
    0% {
      opacity: 0;
      transform: scale(1.06);
    }
    25%,
    78% {
      opacity: 1;
      transform: none;
    }
    100% {
      opacity: 0;
    }
  }
  @keyframes lp-crop-last {
    0% {
      opacity: 0;
      transform: scale(1.06);
    }
    25%,
    100% {
      opacity: 1;
      transform: none;
    }
  }
  @keyframes lp-carry {
    0% {
      opacity: 0;
      transform: translate3d(-50%, 0, 0) scale(0.85);
    }
    14%,
    38% {
      opacity: 1;
      transform: translate3d(-50%, 0, 0);
    }
    70%,
    100% {
      opacity: 1;
      transform: translate3d(calc(-50% + 48cqw), 0, 0);
    }
  }
  @keyframes lp-take {
    0%,
    58% {
      opacity: 0.2;
    }
    78%,
    100% {
      opacity: 1;
    }
  }
  .lp-final .lp-ctas {
    margin-top: clamp(32px, 7vh, 72px);
  }
  /* Short desktop windows: the last section must fit one screen so its heading is never under the nav. */
  @media (min-width: 861px) and (max-height: 899px) {
    .lp-final {
      padding-top: 72px;
    }
    .lp-final dl {
      margin-top: 12px;
    }
    .lp-final .lp-viz {
      margin-bottom: 10px;
    }
    .lp-final .lp-ctas {
      margin-top: 16px;
    }
    footer {
      padding-top: 12px;
    }
  }
  footer {
    padding: 24px 0 max(24px, env(safe-area-inset-bottom));
  }
  footer p {
    max-width: 78ch;
    color: var(--dim);
    font-size: 13px;
    line-height: 1.5;
  }

  .lp-side,
  .lp-prints,
  .lp-final > div {
    opacity: 0;
    transform: translateY(22px);
    transition:
      opacity 800ms ease,
      transform 900ms var(--out);
  }
  /* Reveal: content arrives as it scrolls in, fast enough to read at once. */
  .landing :global(.lp-in) {
    opacity: 1;
    transform: none;
  }
  @media (prefers-reduced-motion: reduce) {
    .lp-side,
    .lp-prints,
    .lp-final > div {
      transform: none;
    }
    .lp-pill:active {
      transform: none;
    }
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
      gap: 14px;
    }
    dd {
      margin-top: 4px;
      max-width: 48ch;
    }
    .lp-sheet {
      --fw: 78vw;
    }
    .lp-pin {
      padding: 72px 0 32px;
    }
    .lp-live .lp-sheet {
      height: 300svh;
    }
    .lp-live .lp-sheet {
      --q: clamp(0, calc((var(--p) - 0.25) / 0.5), 1);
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
    .lp-looks button {
      font-size: 13px;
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
    .lp-sheet {
      --fw: calc((100svh - 120px) * 1.1);
    }
    .lp-sheet .lp-side p,
    .lp-cap {
      display: none;
    }
    .lp-pin {
      gap: 14px;
      padding: 52px 0 12px;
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
