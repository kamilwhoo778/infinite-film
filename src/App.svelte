<script lang="ts">
  import { fit, paper } from "./layout";
  import type { Look } from "./engine";
  import Account from "./Account.svelte";
  import { isSaved, toggle } from "./favorites.svelte";
  import type { Favorite } from "./favorites";
  import { onMount } from "svelte";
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
  /** A saved look waiting for the next photo. */
  let queued: Favorite | undefined;
  const hearted = $derived(isSaved(current));
  let sample = $state(false),
    loadingSample = false;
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
      error = "Sample unavailable. Choose a photo from this device.";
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
            if (d.type === "ready") {
              if (d.first) sample = loadingSample;
              stock = d.name;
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
            if (d.type === "download") {
              const a = document.createElement("a");
              a.download = d.filename;
              a.href = URL.createObjectURL(d.blob);
              a.click();
              setTimeout(() => URL.revokeObjectURL(a.href), 60000);
            }
          };
          worker.postMessage({ type: "init", canvas: offscreen }, [offscreen]);
          resize();
          observer.observe(area);
          if (pending) {
            send("load", { file: pending, seed: queued?.seed });
            queued = undefined;
            pending = undefined;
          }
        } catch {
          fail();
        }
      }),
    );
    window.addEventListener("deviceorientation", orient);
    motion.addEventListener("change", resize);
    lowPower.addEventListener("change", resize);
    return () => {
      cancelAnimationFrame(start);
      observer.disconnect();
      worker?.terminate();
      window.removeEventListener("deviceorientation", orient);
      motion.removeEventListener("change", resize);
      lowPower.removeEventListener("change", resize);
      battery?.removeEventListener("levelchange", power);
      battery?.removeEventListener("chargingchange", power);
    };
  });
  function load(file?: File, demo = false) {
    if (!file || busy || fatal || document.querySelector("dialog[open]"))
      return;
    if (file.type === "image/svg+xml") {
      error = "Use a JPEG, PNG or WebP photo.";
      return;
    }
    error = "";
    loadingSample = demo;
    busy = "Loading…";
    if (worker) {
      send("load", { file, seed: queued?.seed });
      queued = undefined;
    } else pending = file;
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
    toggle({
      seed: current,
      name: stock,
      opacity: amount,
      frame: frameEnabled,
    });
  }
  function roll() {
    if (busy || fatal) return;
    error = "";
    if (stock) send("roll");
    else picker.click();
  }
  function save() {
    if (busy || !stock || fatal) return;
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
  onvisibilitychange={() => send("visible", { value: !document.hidden })}
/>
<main class:loaded={!!stock} class:dragging>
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
  <header>
    {#if !stock}
      <h1>
        <svg aria-hidden="true" width="38" height="24" viewBox="0 0 42 26">
          <path
            d="M21 13C-3 -21 -3 47 21 13S45 47 21 13"
            fill="none"
            stroke="currentColor"
            stroke-width="4.3"
          />
        </svg>Infinite Film
      </h1>
    {:else}
      {#if sample}
        <button
          class="replace"
          disabled={fatal || !!busy}
          onclick={() => picker.click()}
          aria-label="Choose your own photo"
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            aria-hidden="true"
          >
            <path d="M12 4v16M4 12h16" />
          </svg> My photo
        </button>
      {/if}
      <h1 aria-live="polite">{stock}</h1>
    {/if}
    <Account {current} onuse={use} />
  </header>
  <div class="studio">
    <div class="stage" bind:this={area}>
      <canvas bind:this={canvas} aria-hidden="true"></canvas>
      <button
        class="target"
        aria-label={stock ? "Roll a new film look" : "Choose a photo"}
        disabled={fatal || !!busy}
        style:width={stock ? frameWidth + "px" : "100%"}
        style:height={stock ? frameHeight + "px" : "100%"}
        onclick={roll}
        onpointermove={tilt}
        onpointerleave={() => send("tilt", { x: 0, y: 0 })}
      ></button>
    </div>
    {#if !stock}
      <section class="intro" aria-labelledby="intro-title">
        <h2 id="intro-title">A new film look with every tap.</h2>
        <p>
          Try warm colour, faded prints or grainy black and white. Save a
          full-resolution JPEG with or without the frame.
        </p>
        <div class="actions">
          <button class="prompt" onclick={roll} disabled={fatal || !!busy}>
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              aria-hidden="true"
            >
              <path d="M12 4v16M4 12h16" />
            </svg>
            {dragging ? "Drop here" : busy || "Choose photo"}
          </button>
          <button class="sample" onclick={trySample} disabled={fatal || !!busy}>
            <img src="/sample.webp" alt="" width="42" height="28" />Try a sample
          </button>
        </div>
        <small>
          <span>Drop a photo anywhere. </span>Your photo stays on this device.
        </small>
      </section>
    {/if}
  </div>
  {#if stock}
    <div class="tools">
      <label>
        <span>Opacity</span><input
          type="range"
          aria-label="Opacity"
          min="0"
          max="100"
          step="1"
          value={amount}
          aria-valuetext={amount + " percent"}
          oninput={(e) => {
            amount = e.currentTarget.valueAsNumber;
            hitArea();
            send("opacity", { value: amount });
          }}
          disabled={!!busy || fatal}
        /><output>{amount}%</output>
      </label>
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
        disabled={!!busy || fatal}
        onclick={save}
        aria-keyshortcuts="S"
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
        </svg>{busy || "Save"}
      </button>
    </div>
  {/if}
  {#if error}<p role="alert">{error}</p>{/if}
  <footer>Film-inspired looks, not official film emulations.</footer>
</main>
