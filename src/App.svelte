<script lang="ts">
  import { fit, paper } from "./layout";
  import type { Look } from "./engine";
  import {
    canRecord,
    closeVideo,
    isVideo,
    openVideo,
    preview,
    record,
  } from "./video";
  import Saved from "./Saved.svelte";
  import { isSaved, toggle } from "./favorites.svelte";
  import type { Favorite } from "./favorites";
  import { onMount } from "svelte";
  import { fly, fade, scale } from "svelte/transition";
  import { cubicOut, backOut } from "svelte/easing";
  let canvas: HTMLCanvasElement, picker: HTMLInputElement;
  let worker: Worker | undefined;
  let stock = $state(""),
    amount = $state(100),
    frameEnabled = $state(false),
    busy = $state(""),
    error = $state(""),
    dragging = $state(false),
    fatal = $state(false),
    current = $state<number>();
  let pending: File | undefined;
  let about = $state<{ kind: string; text: string; tags: string[] }>();
  let code = "";
  /** The open video, its live preview and the export progress (0–1). */
  let clip = $state<HTMLVideoElement>();
  let live: ReturnType<typeof preview> | undefined;
  let progress = $state<number>();
  let exported:
    | { resolve: (i: ImageData) => void; reject: (e: unknown) => void }
    | undefined;
  const recordable = canRecord();
  const stream = (video: HTMLVideoElement) =>
    preview(video, (bitmap) =>
      worker?.postMessage({ type: "frame", bitmap }, [bitmap]),
    );
  /** A saved look waiting for the next photo. */
  let queued: Favorite | undefined;
  const hearted = $derived(isSaved(current));
  let sample = $state(false),
    loadingSample = false,
    touched = false;
  async function trySample() {
    if (busy || fatal) return;
    busy = "Loading…";
    error = "";
    try {
      const response = await fetch("/sample.webp");
      if (!response.ok) throw Error();
      const photo = new File([await response.blob()], "sample.webp", {
        type: "image/webp",
      });
      busy = "";
      load(photo, true);
    } catch {
      busy = "";
      error = "";
    }
  }
  let negative:
    { width: number; height: number; frame: Look["frame"] } | undefined;
  let frameWidth = $state(0),
    frameHeight = $state(0);
  let area: HTMLDivElement;
  const send = (type: string, data: object = {}) =>
    worker?.postMessage({ type, ...data });
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  /** Transition length, or none when the user asks for reduced motion. */
  const ms = (n: number) => (motion.matches ? 0 : n);
  /** A light tap of haptic feedback where the device supports it. */
  const tap = () => navigator.vibrate?.(8);
  let toast = $state(""),
    toastTimer: ReturnType<typeof setTimeout> | undefined;
  function notify(message: string) {
    toast = message;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (toast = ""), 2200);
  }
  const lowPower = matchMedia("(update: slow)");
  const system = navigator as Navigator & {
    deviceMemory?: number;
    getBattery?: () => Promise<
      EventTarget & { level: number; charging: boolean }
    >;
  };
  let batteryLow = false,
    slowGPU = false,
    flat = false;
  function resize() {
    if (!area) return;
    const { width: w, height: h } = area.getBoundingClientRect();
    if (!w || !h) return;
    flat =
      slowGPU ||
      motion.matches ||
      lowPower.matches ||
      batteryLow ||
      navigator.hardwareConcurrency <= 2 ||
      (system.deviceMemory ?? 8) <= 2;
    const ratio = Math.min(
      window.devicePixelRatio,
      flat ? 1.25 : 2,
      Math.sqrt((flat ? 1000000 : 2200000) / (w * h)),
    );
    send("resize", {
      w: Math.max(1, Math.round(w * ratio)),
      h: Math.max(1, Math.round(h * ratio)),
      flat,
    });
    hitArea(w, h);
  }
  function hitArea(w = area.clientWidth, h = area.clientHeight) {
    if (!negative) return;
    const sheet = paper(
      negative.width,
      negative.height,
      negative.frame,
      frameEnabled ? 1 : 0,
    );
    const size = fit(w, h, sheet.aspect);
    frameWidth = Math.min(w, Math.max(48, size.width * 1.05));
    frameHeight = Math.min(h, Math.max(48, size.height * 1.05));
  }
  function fail() {
    fatal = true;
    busy = "";
    error =
      "This browser needs WebGL2 and OffscreenCanvas. Try a recent browser with graphics acceleration.";
  }
  onMount(() => {
    const observer = new ResizeObserver(resize);
    let battery:
      Awaited<ReturnType<NonNullable<typeof system.getBattery>>> | undefined;
    const power = () => {
      batteryLow = !!battery && !battery.charging && battery.level <= 0.2;
      resize();
    };
    system
      .getBattery?.()
      .then((b) => {
        battery = b;
        b.addEventListener("levelchange", power);
        b.addEventListener("chargingchange", power);
        power();
      })
      .catch(() => {});
    const start = requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        try {
          const offscreen = canvas.transferControlToOffscreen();
          worker = new Worker(new URL("./photo.worker.ts", import.meta.url), {
            type: "module",
          });
          worker.onerror = fail;
          worker.onmessage = ({ data: d }) => {
            if (d.type === "fatal") {
              fail();
              return;
            }
            if (d.type === "slow") {
              slowGPU = true;
              resize();
              return;
            }
            if (d.type !== "ready" || d.first) busy = "";
            if (d.type === "frameDone") {
              live?.done();
              return;
            }
            if (d.type === "exported") {
              exported?.resolve(d.image);
              exported = undefined;
              return;
            }
            if (d.type === "error" && d.action === "exportFrame") {
              exported?.reject(Error(d.reason));
              exported = undefined;
              return;
            }
            if (d.type === "ready") {
              if (d.first) {
                sample = loadingSample;
                if (clip && !live) live = stream(clip);
              }
              stock = d.name;
              about = d.about;
              code = d.code;
              current = d.seed;
              negative = d;
              frameEnabled = d.frameEnabled;
              resize();
            }
            if (d.type === "error" && d.action === "init") {
              fail();
              return;
            }
            if (d.type === "error")
              error =
                d.action === "load"
                  ? "Couldn’t open that photo. Try a JPEG, PNG or WebP."
                  : "Couldn’t process this photo. Try a smaller file.";
            if (d.type === "download") deliver(d.blob, d.filename);
          };
          worker.postMessage({ type: "init", canvas: offscreen }, [offscreen]);
          resize();
          observer.observe(area);
          if (pending) {
            const file = pending;
            pending = undefined;
            busy = "";
            load(file, loadingSample);
          } else trySample();
        } catch {
          fail();
        }
      }),
    );
    // The sample keeps developing new films until the visitor takes over.
    const autoplay = setInterval(() => {
      if (
        sample &&
        !touched &&
        !busy &&
        !motion.matches &&
        !document.hidden &&
        !document.querySelector("dialog[open]")
      )
        send("roll");
    }, 3200);
    const takeOver = () => (touched = true);
    window.addEventListener("pointerdown", takeOver, { once: true });
    window.addEventListener("keydown", takeOver, { once: true });
    window.addEventListener("deviceorientation", orient);
    motion.addEventListener("change", resize);
    lowPower.addEventListener("change", resize);
    return () => {
      cancelAnimationFrame(start);
      clearInterval(autoplay);
      window.removeEventListener("pointerdown", takeOver);
      window.removeEventListener("keydown", takeOver);
      observer.disconnect();
      worker?.terminate();
      stopVideo();
      window.removeEventListener("deviceorientation", orient);
      motion.removeEventListener("change", resize);
      lowPower.removeEventListener("change", resize);
      battery?.removeEventListener("levelchange", power);
      battery?.removeEventListener("chargingchange", power);
    };
  });
  /** The user's file name without extension, kept on exports. */
  let sourceName = "";
  const touchDevice = matchMedia("(pointer: coarse)");
  /**
   * Hands a finished file to the user. Phones get the share sheet, so it goes
   * straight to Photos, Instagram or Messages. Everything else downloads.
   */
  async function deliver(blob: Blob, name: string) {
    const filename = sourceName ? sourceName + "_" + name : name;
    const file = new File([blob], filename, { type: blob.type });
    if (touchDevice.matches && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file] });
        notify("Shared");
        return;
      } catch (e) {
        if ((e as DOMException).name === "AbortError") return;
      }
    }
    const a = document.createElement("a");
    a.download = filename;
    a.href = URL.createObjectURL(file);
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    notify("Saved to Downloads");
  }
  function load(file?: File, demo = false) {
    if (!file || busy || fatal || document.querySelector("dialog[open]"))
      return;
    sourceName = demo
      ? ""
      : file.name
          .replace(/\.[^.]+$/, "")
          .replace(/[^\p{L}\p{N}_-]+/gu, "-")
          .slice(0, 60);
    if (file.type === "image/svg+xml") {
      error = "Use a JPEG, PNG or WebP photo.";
      return;
    }
    error = "";
    loadingSample = demo;
    busy = "Loading…";
    if (!worker) {
      pending = file;
      return;
    }
    if (isVideo(file)) {
      loadVideo(file);
      return;
    }
    stopVideo();
    send("load", { file, seed: queued?.seed });
    queued = undefined;
  }
  function stopVideo() {
    live?.stop();
    live = undefined;
    if (clip) closeVideo(clip);
    clip = undefined;
  }
  async function loadVideo(file: File) {
    try {
      const video = await openVideo(file);
      const first = await createImageBitmap(video);
      stopVideo();
      clip = video;
      // Film borders are for prints; videos keep their own edges.
      frameEnabled = false;
      send("frame", { enabled: false });
      worker?.postMessage({ type: "load", bitmap: first, seed: queued?.seed }, [
        first,
      ]);
      queued = undefined;
    } catch {
      busy = "";
      error = "Couldn’t open that video. Try an MP4, MOV or WebM.";
    }
  }
  function choose(kind: "photo" | "video") {
    picker.accept = kind === "video" ? "video/*" : "image/*,.heic,.heif";
    picker.click();
  }
  async function exportVideo() {
    if (!clip || busy || !recordable) return;
    const video = clip;
    live?.stop();
    live = undefined;
    busy = "Exporting…";
    progress = 0;
    error = "";
    send("exportStart");
    try {
      const { blob, extension } = await record(
        video,
        (bitmap) =>
          new Promise<ImageData>((resolve, reject) => {
            exported = { resolve, reject };
            worker?.postMessage({ type: "exportFrame", bitmap }, [bitmap]);
          }),
        (f) => (progress = f),
      );
      await deliver(
        blob,
        stock.toLowerCase().replace(/\s+/g, "-") + "_" + code + "." + extension,
      );
    } catch {
      error = "Couldn’t export this video. Try a shorter clip.";
    } finally {
      send("exportEnd");
      busy = "";
      progress = undefined;
      if (clip === video) live = stream(video);
    }
  }
  /** Puts a saved look's settings in place, then replays it on the photo. */
  function use(favorite: Favorite) {
    if (fatal) return;
    error = "";
    amount = favorite.opacity;
    frameEnabled = favorite.frame;
    send("opacity", { value: amount });
    send("frame", { enabled: frameEnabled });
    if (stock && !busy) {
      send("apply", { seed: favorite.seed });
      return;
    }
    // No photo yet: apply the look to the next one the user picks.
    queued = favorite;
    if (!busy) picker.click();
  }
  function heart() {
    if (current === undefined || !stock) return;
    tap();
    notify(hearted ? "Removed from Saved" : "Look saved");
    toggle({
      seed: current,
      name: stock,
      opacity: amount,
      frame: frameEnabled,
    });
  }
  let comparing = $state(false);
  /** While held, shows the untouched photo for a before and after. */
  function compare(on: boolean) {
    if (comparing === on || !stock) return;
    comparing = on;
    if (on) tap();
    send("opacity", { value: on ? 0 : amount });
  }
  function roll() {
    if (busy || fatal) return;
    error = "";
    if (stock) {
      tap();
      send("roll");
    } else picker.click();
  }
  function save() {
    if (busy || !stock || fatal) return;
    if (clip) {
      exportVideo();
      return;
    }
    busy = "Saving…";
    error = "";
    send("save");
  }
  function keyboard(e: KeyboardEvent) {
    if (document.querySelector("dialog[open]")) return;
    if (e.altKey || e.ctrlKey || e.metaKey || e.repeat) return;
    if (e.key.toLowerCase() === "s" && stock) {
      e.preventDefault();
      save();
    }
    if (e.key.toLowerCase() === "l" && stock) {
      e.preventDefault();
      heart();
    }
    if (
      (e.key === " " || e.key === "Enter") &&
      !(e.target instanceof HTMLButtonElement)
    ) {
      e.preventDefault();
      roll();
    }
  }
  let neutral: number | undefined;
  function orient(e: DeviceOrientationEvent) {
    if (flat || !stock || e.gamma === null || e.beta === null) return;
    neutral ??= e.beta;
    const axis = (v: number) => Math.max(-1, Math.min(1, v / 30));
    send("tilt", { x: axis(e.gamma), y: axis(e.beta - neutral) });
  }
  function tilt(e: PointerEvent) {
    if (!stock || flat || e.pointerType !== "mouse") return;
    const r = area.getBoundingClientRect();
    const axis = (a: number) => Math.max(-1, Math.min(1, a));
    send("tilt", {
      x: axis(((e.clientX - r.left - r.width / 2) * 2) / frameWidth),
      y: axis(((e.clientY - r.top - r.height / 2) * 2) / frameHeight),
    });
  }
</script>

<svelte:window
  onkeydown={keyboard}
  onpaste={(e) => load(e.clipboardData?.files[0])}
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
    load(e.dataTransfer?.files[0]);
  }}
/>
<svelte:document
  onvisibilitychange={() => {
    send("visible", { value: !document.hidden });
    if (clip && live) {
      if (document.hidden) clip.pause();
      else clip.play().catch(() => {});
    }
  }}
/>
<main class:loaded={!!stock && !sample} class:dragging>
  <input
    type="file"
    hidden
    accept="image/*,.heic,.heif"
    bind:this={picker}
    onchange={() => {
      load(picker.files?.[0]);
      picker.value = "";
    }}
  />
  <header class="bar">
    {#if stock && !sample}
      <button
        class="back"
        disabled={fatal || !!busy}
        onclick={() => {
          picker.accept = "image/*,video/*,.heic,.heif";
          picker.click();
        }}
        aria-label="Open another photo or video"
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2.2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M15 5l-7 7 7 7" />
        </svg>
        <span>New</span>
      </button>
    {/if}
    <h1 class="brand">
      <svg aria-hidden="true" width="30" height="19" viewBox="0 0 42 26">
        <defs>
          <linearGradient id="loop" x1="0" x2="1">
            <stop offset="0" stop-color="#ff9f0a" />
            <stop offset=".5" stop-color="#ff375f" />
            <stop offset="1" stop-color="#bf5af2" />
          </linearGradient>
        </defs>
        <path
          d="M21 13C-3 -21 -3 47 21 13S45 47 21 13"
          fill="none"
          stroke="url(#loop)"
          stroke-width="4.3"
        />
      </svg>Infinite Film
    </h1>
    <Saved {current} onuse={use} />
  </header>
  <div class="studio">
    {#if !stock || sample}
      <section class="hero" aria-labelledby="intro-title">
        <h2 id="intro-title">A new film. Every tap.</h2>
        <p class="lede">
          Real grain, glow and light leaks on your photos and videos. Billions
          of looks, never the same twice.
        </p>
        <div class="actions">
          <button
            class="primary"
            onclick={() => choose("photo")}
            disabled={fatal || (!!busy && !sample)}
          >
            {dragging ? "Drop here" : "Use my photo"}
          </button>
          <button
            class="secondary"
            onclick={() => choose("video")}
            disabled={fatal || (!!busy && !sample)}
          >
            Use my video
          </button>
        </div>
      </section>
    {/if}
    <div class="stage" bind:this={area}>
      <canvas bind:this={canvas} aria-hidden="true"></canvas>
      <button
        class="target"
        aria-label={stock ? "Develop a new film look" : "Choose a photo"}
        disabled={fatal || !!busy}
        style:width={stock ? frameWidth + "px" : "100%"}
        style:height={stock ? frameHeight + "px" : "100%"}
        onclick={roll}
        onpointermove={tilt}
        onpointerleave={() => send("tilt", { x: 0, y: 0 })}
      ></button>
    </div>
    {#if stock && about}
      {#key current}
        <section class="about" aria-live="polite">
          <p
            class="name"
            in:fly={{ y: 10, duration: ms(420), easing: cubicOut }}
          >
            {stock}
          </p>
          <p
            class="kind"
            in:fly={{ y: 8, duration: ms(420), easing: cubicOut }}
          >
            {about.kind}
          </p>
          <p
            class="text"
            in:fly={{
              y: 8,
              duration: ms(420),
              delay: ms(50),
              easing: cubicOut,
            }}
          >
            {about.text}
          </p>
          <ul class="tags">
            {#each about.tags as tag, i (tag)}<li
                in:scale={{
                  start: 0.8,
                  duration: ms(380),
                  delay: ms(110 + i * 45),
                  easing: backOut,
                }}
              >
                {tag}
              </li>{/each}
          </ul>
        </section>
      {/key}
      {#if sample}
        <p class="hint">Tap the photo for the next film</p>
      {/if}
    {/if}
  </div>
  {#if stock}
    <div
      class="tools"
      in:fly={{ y: 48, duration: ms(620), delay: ms(250), easing: backOut }}
    >
      <button
        class="roll"
        onclick={roll}
        disabled={!!busy || fatal}
        aria-keyshortcuts="Space"
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2.2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" />
        </svg><span class="label">New film</span>
      </button>
      <button
        class="compare"
        class:holding={comparing}
        aria-label="Hold to see the original"
        title="Hold to see the original"
        disabled={!!busy || fatal}
        onpointerdown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          compare(true);
        }}
        onpointerup={() => compare(false)}
        onpointercancel={() => compare(false)}
        onkeydown={(e) => {
          if (e.key === " " || e.key === "Enter") {
            e.preventDefault();
            compare(true);
          }
        }}
        onkeyup={() => compare(false)}
        oncontextmenu={(e) => e.preventDefault()}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
          <rect
            x="3.5"
            y="4.5"
            width="17"
            height="15"
            rx="3"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
          />
          <path
            d="M12 4.5h5.5a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3H12Z"
            fill="currentColor"
          />
        </svg>
      </button>
      <label class="amount">
        <span>Strength</span><input
          type="range"
          aria-label="Strength"
          min="0"
          max="100"
          step="1"
          value={amount}
          style:--fill={amount + "%"}
          aria-valuetext={amount + " percent"}
          oninput={(e) => {
            amount = e.currentTarget.valueAsNumber;
            hitArea();
            send("opacity", { value: amount });
          }}
          disabled={!!busy || fatal}
        /><output>{amount}%</output>
      </label>
      {#if !clip}
        <button
          type="button"
          class="frame"
          role="switch"
          aria-checked={frameEnabled}
          disabled={!!busy || fatal}
          onclick={() => {
            frameEnabled = !frameEnabled;
            hitArea();
            send("frame", { enabled: frameEnabled });
          }}
        >
          Frame <span aria-hidden="true"></span>
        </button>
      {/if}
      <button
        type="button"
        class="like"
        aria-pressed={hearted}
        aria-label={hearted ? "Remove from saved looks" : "Save this look"}
        aria-keyshortcuts="L"
        disabled={!!busy || fatal || current === undefined}
        onclick={heart}
      >
        <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M12 20.5 4.2 12.9a4.9 4.9 0 0 1 7-6.9l.8.8.8-.8a4.9 4.9 0 0 1 7 6.9Z"
          />
        </svg>
      </button>
      <button
        class="save"
        class:exporting={progress !== undefined}
        disabled={!!busy || fatal || (!!clip && !recordable)}
        onclick={save}
        aria-keyshortcuts="S"
        style:--progress={progress === undefined
          ? undefined
          : Math.round(progress * 100) + "%"}
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5" />
        </svg>{progress !== undefined
          ? Math.round(progress * 100) + "%"
          : busy || (clip ? "Export" : "Save")}
      </button>
    </div>
  {/if}
  {#if error}<p class="alert" role="alert">{error}</p>{/if}
  {#if toast}
    <div
      class="toast"
      role="status"
      in:fly={{ y: -16, duration: ms(420), easing: backOut }}
      out:fade={{ duration: ms(200) }}
    >
      {toast}
    </div>
  {/if}
</main>
