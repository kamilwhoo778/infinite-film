<script lang="ts">
  import { center, cropEditor, cropStart, type CropPoint } from "./controls";
  import "./editor.css";
  import Alert from "./Alert.svelte";
  import ContactSheet from "./ContactSheet.svelte";
  import { alike, newRoll } from "./roll";
  import { SvelteMap } from "svelte/reactivity";
  import ExportSheet from "./ExportSheet.svelte";
  import Segmented from "./Segmented.svelte";
  import Spinner from "./Spinner.svelte";
  import { sweep } from "./scratch";
  import type { Bridge } from "./local";
  import { apple, grab, PREVIEW_EDGE, type Frame } from "./video";
  let photoFile: File | undefined,
    point = center();
  import { fit, paper } from "./layout";
  import type { Look } from "./engine";
  import {
    canRecord,
    closeVideo,
    isVideo,
    openVideo,
    preview,
    record,
    canEncode,
    reload,
    unload,
  } from "./video";
  import { aspectOf, formats, type Format } from "./crop";
  import { rubberBand, swipeStep } from "./swipe";
  import { baseName, videoName, withSource } from "./names";
  import { endsBefore, keyAction } from "./keys";
  import { parseLook } from "./look";
  import Saved from "./Saved.svelte";
  import Shortcuts from "./Shortcuts.svelte";
  import { History } from "./history";
  import { isSaved, saved, toggle } from "./favorites.svelte";
  import type { Favorite } from "./favorites";
  import { onMount, tick } from "svelte";
  import type { Reason } from "./renderer";
  import { fly, fade } from "svelte/transition";
  import { cubicOut } from "svelte/easing";
  let canvas = $state.raw<HTMLCanvasElement>()!,
    picker: HTMLInputElement;
  let worker: Worker | Bridge | undefined;
  let stock = $state(""),
    amount = $state(100),
    frameEnabled = $state(false),
    busy = $state(""),
    problem = $state<{
      title: string;
      message: string;
      actions: { label: string; run?: () => void }[];
    }>(),
    dragging = $state(false),
    /** Set when there are no graphics to draw with, and why. */
    fatal = $state<"" | "unsupported" | "stopped">(""),
    current = $state<number>();
  let { initial, onhome }: { initial?: File; onhome?: () => void } = $props();
  /** A file waiting for the worker: the one picked on the landing page, if any. */
  // svelte-ignore state_referenced_locally
  let pending = $state.raw<File | undefined>(initial);
  let about = $state<{
    kind: string;
    inspired: string;
    text: string;
    tags: string[];
  }>();
  let code = "";
  /** The open video, its live preview and the export progress (0–1). */
  let clip = $state<HTMLVideoElement>();
  let live: ReturnType<typeof preview> | undefined;
  let progress = $state<number>();
  /** Export frames waiting for the worker, by id. */
  // Plain map on purpose: nothing renders from it.
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  const waiting = new Map<
    number,
    { resolve: (i: Frame) => void; reject: (e: unknown) => void }
  >();
  let frameId = 0;
  const renderFrame = (bitmap: ImageBitmap) =>
    new Promise<Frame>((resolve, reject) => {
      const id = ++frameId;
      waiting.set(id, { resolve, reject });
      worker?.postMessage({ type: "exportFrame", bitmap, id }, [bitmap]);
    });
  const recordable = canRecord();
  const encodable = canEncode();
  /** The video file itself, for frame-exact export. */
  let clipFile: File | undefined;
  let cancelExport: (() => void) | undefined;
  /** Which adjustment the toolbar slider controls. */
  let tool = $state<Slider["id"]>("strength");
  /** What the controls show. */
  let pane = $state<"film" | "adjust" | "border">("film");
  /** iPad held upright: the controls folded away under the photo. */
  let folded = $state(false);
  let grain = $state(100),
    damage = $state(100),
    exposure = $state(100),
    warmth = $state(100),
    format = $state<Format>("original");
  const stream = (video: HTMLVideoElement) =>
    preview(
      video,
      (bitmap) => worker?.postMessage({ type: "videoFrame", bitmap }, [bitmap]),
      () => aspectOf(format),
    );
  /** Looks seen so far, for undo and swiping back. */
  let past: number[] = [],
    undoing = false;
  /**
   * Every edit to the picture, for Undo and Redo as in Lightroom and Canva:
   * the look, the sliders, the border and the shape.
   */
  type Edit = {
    seed: number;
    amount: number;
    grain: number;
    damage: number;
    exposure: number;
    warmth: number;
    frameEnabled: boolean;
    style: Look["frame"] | undefined;
    format: Format;
    point: CropPoint;
  };
  const edits = new History<Edit>();
  /** A slider drag in progress: it becomes one step when it ends. */
  let sliding = false;
  let canUndo = $state(false),
    canRedo = $state(false);
  /** The border style last sent to the renderer; none keeps the look's own. */
  let frameStyle: Look["frame"] | undefined;
  function sendFrame(enabled: boolean, style?: Look["frame"]) {
    frameStyle = style;
    send("frame", { enabled, style });
  }
  /** A saved look waiting for the next photo. `/app?look=<code>` starts with one. */
  const shared = parseLook(new URLSearchParams(location.search).get("look"));
  let queued: Pick<Favorite, "seed"> | undefined =
    shared === undefined ? undefined : { seed: shared };
  const hearted = $derived(isSaved(current));
  const sliders = [
    { id: "strength", label: "Strength", max: 100 },
    { id: "exposure", label: "Exposure", max: 200, middle: true },
    { id: "warmth", label: "Warmth", max: 200, middle: true },
    { id: "grain", label: "Grain", max: 200 },
    { id: "damage", label: "Damage", max: 200 },
  ] as const;
  type Slider = (typeof sliders)[number];
  const panes = [
    { id: "film", label: "Film" },
    { id: "adjust", label: "Adjust" },
    { id: "border", label: "Crop & Border" },
  ] as const;
  const valueOf = (id: Slider["id"]) =>
    ({ strength: amount, exposure, warmth, grain, damage })[id];
  const signed = (n: number, digits: number) =>
    (n > 0 ? "+" : n < 0 ? "−" : "") + Math.abs(n).toFixed(digits);
  /** Exposure reads in stops, like on a camera. */
  const reading = (id: Slider["id"]) =>
    id === "exposure"
      ? signed((exposure - 100) / 50, 1)
      : id === "warmth"
        ? signed(warmth - 100, 0)
        : valueOf(id) + "%";
  /** The blue part of a track: from the left, or from the middle. */
  const track = (s: Slider) => {
    const at = (valueOf(s.id) / s.max) * 100,
      from = "middle" in s ? 50 : 0;
    return `--a: ${Math.min(at, from)}%; --b: ${Math.max(at, from)}%`;
  };
  /** The contact sheet: twelve looks and their small prints, by seed. */
  let roll = $state<number[]>([]);
  const prints = new SvelteMap<number, ImageData>();
  let sheetId = 0,
    printed = "";
  /** Has every look on the sheet printed on the picture that is open now. */
  function printSheet() {
    prints.clear();
    send("sheet", { id: ++sheetId, seeds: $state.snapshot(roll), edge: 200 });
  }
  /** Prints for the Saved sheet too, on the open picture, as preset previews. */
  function printSaved() {
    if (!stock) return;
    const seeds = [...roll, ...saved.list.slice(0, 30).map((f) => f.seed)];
    const missing = [...new Set(seeds)].filter((s) => !prints.has(s));
    if (missing.length)
      send("sheet", { id: ++sheetId, seeds: missing, edge: 200 });
  }
  /** The shortcut list is only in the page while it is open. */
  let keysOpen = $state(false);
  function fill(seeds: number[]) {
    roll = seeds;
    printSheet();
  }
  function pick(seed: number) {
    if (busy || fatal || seed === current) return;
    checkpoint();
    tap();
    send("apply", { seed });
    compareTip();
  }
  function loadRoll() {
    if (busy || fatal) return;
    if (!stock) {
      browse();
      return;
    }
    const seeds = newRoll();
    fill(seeds);
    pick(seeds[0]);
  }
  function moreLikeThis() {
    if (busy || fatal || current === undefined) return;
    tap();
    fill(alike(current));
  }
  /** The next or previous frame; past the last one a new roll starts. */
  function step(by: 1 | -1) {
    const i = roll.indexOf(current ?? -1) + by;
    if (i >= roll.length) loadRoll();
    else if (i >= 0) pick(roll[i]);
    else previousLook();
  }
  function leave(e: MouseEvent) {
    if (!onhome) return;
    e.preventDefault();
    onhome();
  }
  let sample = $state(false),
    loadingSample = false;
  /** The look the visitor was comparing on the landing page, if any. */
  const asked = new URLSearchParams(location.search).get("sample");
  async function trySample() {
    if (busy || fatal) return;
    if (Number(asked)) {
      // The same picture as on the landing page, so without a border too.
      queued = { seed: Number(asked) };
      sendFrame(false);
    }
    busy = "Loading…";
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
      queued = undefined;
      problem = {
        title: "The sample didn’t load",
        message: "Check your connection, or open a photo of your own.",
        actions: [{ label: "Choose Photo", run: browse }, { label: "Cancel" }],
      };
    }
  }
  /** Opens the file picker for a photo or a video. */
  function browse() {
    picker.accept = "image/*,video/*,.heic,.heif";
    picker.click();
  }
  let negative = $state.raw<{
    width: number;
    height: number;
    frame: Look["frame"];
  }>();
  const borders = [
    { id: "clean", label: "None" },
    { id: "35mm", label: "35 mm" },
    { id: "120", label: "120" },
    { id: "instant", label: "Instant" },
  ] as const;
  const borderId = $derived(
    frameEnabled && negative ? negative.frame : "clean",
  );
  /** Height of the sheet for each unit of width, so a phone gives it no more. */
  const tall = $derived.by(() => {
    if (!negative) return 1;
    const { width, height, frame } = negative;
    return (
      1 / paper(width, height, frame, frameEnabled ? 1 : 0).aspect
    ).toFixed(4);
  });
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
  /** Set after the GPU dropped the context once; remembered on this device. */
  const SLOW_KEY = "infinite-film-slow-gpu";
  let batteryLow = false,
    slowGPU = (() => {
      try {
        return localStorage.getItem(SLOW_KEY) === "1";
      } catch {
        return false;
      }
    })(),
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
  function fail(kind: "unsupported" | "stopped" = "stopped") {
    fatal = kind;
    busy = "";
    problem = undefined;
    // The film looks are drawn on the GPU. Without it, show no stale picture.
    pending ??= photoFile ?? clipFile;
    stopVideo();
    worker?.terminate();
    worker = undefined;
    stock = "";
  }
  /** A canvas belongs to one context for life, so a new start needs a new one. */
  let canvasKey = $state(0),
    closed = false;
  async function restart(file?: File, onPage = false) {
    if (file) pending = file;
    worker?.terminate();
    worker = undefined;
    fatal = "";
    busy = "";
    canvasKey++;
    await tick();
    await boot(onPage);
  }
  const failureText = (e: Reason, w = 0, h = 0) =>
    e === "size"
      ? `${w ? `${w} × ${h} px is` : "It is"} more than this device can hold in memory. Choose a smaller one.`
      : "The file may be damaged, too large for this device or in a format the browser can’t read. JPEG, HEIC, PNG and WebP work best.";
  /** A photo that has a size but can't be unpacked is too large; one without is broken. */
  async function explain(file: File) {
    const image = new Image(),
      url = URL.createObjectURL(file);
    const [w, h] = await new Promise<[number, number]>((done) => {
      image.onload = () => done([image.naturalWidth, image.naturalHeight]);
      image.onerror = () => done([0, 0]);
      image.src = url;
    });
    URL.revokeObjectURL(url);
    const large = w * h > 50e6 || Math.max(w, h) > 16384;
    problem = {
      title: large ? "This photo is too large" : "Couldn’t open this photo",
      message: failureText(large ? "size" : "decode", w, h),
      actions: [{ label: "Choose Another", run: browse }, { label: "Cancel" }],
    };
  }
  /** Turns a failed request to the renderer into words and a way out. */
  function report(action: string, reason: Reason) {
    const file = opening_;
    if (action === "load" && loadingSample)
      problem = {
        title: "The sample couldn’t be drawn",
        message: "Your own photos and videos may still open.",
        actions: [{ label: "Choose Photo", run: browse }, { label: "Cancel" }],
      };
    else if (action === "load" && reason === "decode" && file) explain(file);
    else if (action === "load")
      problem = {
        title: "Couldn’t draw this photo",
        message:
          "The file opened, but the graphics stopped before the film look was ready.",
        actions: [
          { label: "Try Again", run: () => restart(file) },
          { label: "Choose Another", run: browse },
        ],
      };
    else if (action === "save")
      problem = {
        title: "Couldn’t save the photo",
        message:
          "There wasn’t enough memory for the full size. Close other tabs and try again, or crop the photo first.",
        actions: [{ label: "OK" }],
      };
    else if (action === "format")
      problem = {
        title: "Couldn’t crop the photo",
        message: "The previous crop is still here. Try the shape again.",
        actions: [{ label: "OK" }],
      };
    // Sliders, resizing and the like repeat on their own; no dialog for those.
    else console.warn("Renderer:", action, reason);
  }
  let tried = false;
  /** Starts the renderer: in a worker where that works, on the page otherwise. */
  async function boot(onPage = false) {
    if (closed) return;
    try {
      let target: HTMLCanvasElement | OffscreenCanvas = canvas;
      if (
        !onPage &&
        !apple &&
        typeof Worker !== "undefined" &&
        typeof OffscreenCanvas !== "undefined" &&
        canvas.transferControlToOffscreen
      ) {
        try {
          const test = new OffscreenCanvas(1, 1).getContext("webgl2");
          if (test) {
            test.getExtension("WEBGL_lose_context")?.loseContext();
            worker = new Worker(new URL("./photo.worker.ts", import.meta.url), {
              type: "module",
            });
            target = canvas.transferControlToOffscreen();
          }
        } catch {
          worker?.terminate();
          worker = undefined;
        }
      }
      if (!worker) {
        const { localRenderer } = await import("./local");
        if (closed) return;
        worker = localRenderer();
      }
      const engine = worker,
        threaded = engine instanceof Worker;
      // Some browsers have graphics on the page but not in a worker.
      const giveUp = (kind: "unsupported" | "stopped") =>
        threaded && !drawn ? restart(opening_, true) : fail(kind);
      let drawn = false;
      engine.onerror = () => giveUp("stopped");
      engine.onmessage = ({ data: d }) => {
        if (worker !== engine) return;
        if (d.type === "fatal") {
          giveUp(d.unsupported ? "unsupported" : "stopped");
          return;
        }
        if (d.type === "slow") {
          slowGPU = true;
          resize();
          return;
        }
        if (d.type === "restored") {
          // The GPU came back after a loss; stay light on this device.
          try {
            localStorage.setItem(SLOW_KEY, "1");
          } catch {
            /* private mode */
          }
          busy = "";
          printSheet();
          return;
        }
        if (["ready", "download", "error"].includes(d.type)) busy = "";
        if (d.type === "frameDone") {
          live?.done();
          return;
        }
        if (d.type === "zoomed") {
          if (!d.failed) showZoom(d);
          return;
        }
        if (d.type === "print") {
          if (d.id === sheetId) prints.set(d.seed, d.image);
          return;
        }
        if (d.type === "exported") {
          const job = waiting.get(d.id);
          waiting.delete(d.id);
          if (d.failed) job?.reject(Error("Frame failed"));
          else job?.resolve(d.image);
          return;
        }
        if (d.type === "ready") {
          drawn = true;
          if (d.first) {
            opening_ = queued = undefined;
            sourceName = openingName;
          }
          if (d.first) {
            sample = loadingSample;
            if (clip && !live) live = stream(clip);
          }
          if (d.first) past = [];
          else if (!undoing && current !== undefined && current !== d.seed)
            past = [...past.slice(-49), current];
          undoing = false;
          // A new picture starts a new history.
          if (d.first) {
            edits.clear();
            syncHistory();
          }
          stock = d.name;
          about = d.about;
          code = d.code;
          current = d.seed;
          negative = d;
          // A saved look or a step back may not be on this sheet.
          const missing = !roll.includes(d.seed);
          if (missing) roll = [d.seed, ...roll.slice(0, -1)];
          const size = d.width + "x" + d.height;
          if (d.first || missing || size !== printed) printSheet();
          printed = size;
          frameEnabled = d.frameEnabled;
          resize();
          if (zoom) requestZoom();
        }
        if (d.type === "error" && d.action === "init") {
          giveUp("unsupported");
          return;
        }
        if (d.type === "error") report(d.action, d.reason);
        if (d.type === "download") deliver(d.blob, d.filename);
      };
      worker.postMessage(
        { type: "init", canvas: target },
        target === canvas ? [] : [target],
      );
      resize();
      if (pending) {
        const file = pending;
        pending = undefined;
        busy = "";
        load(file, loadingSample);
      } else if (asked !== null && !tried) {
        tried = true;
        trySample();
      }
    } catch (e) {
      console.warn("Renderer didn’t start.", e);
      fail("unsupported");
    }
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
      requestAnimationFrame(() => boot().then(() => observer.observe(area))),
    );
    sweep();
    motion.addEventListener("change", resize);
    lowPower.addEventListener("change", resize);
    return () => {
      closed = true;
      cancelAnimationFrame(start);
      observer.disconnect();
      cancelExport?.();
      worker?.terminate();
      stopVideo();
      motion.removeEventListener("change", resize);
      lowPower.removeEventListener("change", resize);
      battery?.removeEventListener("levelchange", power);
      battery?.removeEventListener("chargingchange", power);
    };
  });
  /** The user's file name without extension, kept on exports. */
  let sourceName = "",
    openingName = "";
  /** iPads report a mouse when a trackpad is attached, so ask Safari too. */
  const touchDevice =
    (apple && navigator.maxTouchPoints > 1) ||
    matchMedia("(pointer: coarse)").matches;
  /** A finished file waiting for a tap. */
  let ready = $state.raw<File>();
  const shares = (file: File) =>
    touchDevice && !!navigator.canShare?.({ files: [file] });
  /**
   * Hands a finished file to the user. Phones and iPads get the share sheet, so
   * it goes straight to Photos, Instagram or Messages. Everything else downloads.
   * Safari only opens the share sheet right after a tap, so a video, which takes
   * longer than that, asks for one first.
   */
  async function deliver(blob: Blob, name: string) {
    const filename = withSource(sourceName, name);
    const file = new File([blob], filename, { type: blob.type });
    if (touchDevice && clip) ready = file;
    else await hand(file);
  }
  async function hand(file: File) {
    if (shares(file)) {
      try {
        await navigator.share({ files: [file] });
        ready = undefined;
        notify("Done");
      } catch (e) {
        // Closing the share sheet keeps a video, so nothing has to be redone.
        if ((e as DOMException).name !== "AbortError") ready = file;
      }
      return;
    }
    const a = document.createElement("a");
    a.download = file.name;
    a.href = URL.createObjectURL(file);
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    ready = undefined;
    notify("Saved to Downloads");
  }
  function load(file?: File, demo = false) {
    if (!file || busy || document.querySelector("dialog[open]")) return;
    if (!demo && location.search) history.replaceState({}, "", "/app");
    openingName = demo ? "" : baseName(file.name);
    if (file.type === "image/svg+xml") {
      problem = {
        title: "SVG drawings don’t work here",
        message: "Film looks need a photo: JPEG, HEIC, PNG or WebP.",
        actions: [
          { label: "Choose Another", run: browse },
          { label: "Cancel" },
        ],
      };
      return;
    }
    loadingSample = demo;
    // Choosing a file is also how you try again after the graphics stopped.
    if (fatal) {
      restart(file);
      return;
    }
    opening_ = file;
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
    photoFile = file;
    clipFile = undefined;
    point = center();
    send("load", { file, seed: opening() });
  }
  /** The file being opened, until it is on screen. */
  let opening_: File | undefined;
  /** A new picture gets a new roll; its first frame is what you see first. */
  function opening() {
    roll = newRoll();
    if (queued) roll[0] = queued.seed;
    return roll[0];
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
      const first = await grab(video, PREVIEW_EDGE);
      photoFile = undefined;
      point = center();
      stopVideo();
      clip = video;
      clipFile = file;
      // Film borders are for prints; videos keep their own edges.
      frameEnabled = false;
      sendFrame(false);
      worker?.postMessage({ type: "load", bitmap: first, seed: opening() }, [
        first,
      ]);
    } catch {
      busy = "";
      problem = {
        title: "Couldn’t open this video",
        message:
          "This browser can’t play the file. MP4, MOV and WebM work best.",
        actions: [
          { label: "Choose Another", run: browse },
          { label: "Cancel" },
        ],
      };
    }
  }
  function choose(kind: "photo" | "video") {
    picker.accept = kind === "video" ? "video/*" : "image/*,.heic,.heif";
    picker.click();
  }
  /** Keeps the screen on, because iPadOS stops the export when it locks. */
  async function stayAwake() {
    try {
      const lock = await navigator.wakeLock.request("screen");
      return () => void lock.release().catch(() => {});
    } catch {
      return () => {};
    }
  }
  async function exportVideo() {
    if (!clip || busy || cancelExport || !(encodable || recordable)) return;
    const video = clip,
      file = clipFile;
    let cancelled = false,
      left = false;
    cancelExport = () => (cancelled = true);
    live?.stop();
    live = undefined;
    video.pause();
    busy = "Exporting…";
    progress = 0;
    send("exportStart");
    const aspect = aspectOf(format);
    const hidden = () => (left ||= document.hidden);
    document.addEventListener("visibilitychange", hidden);
    const release = await stayAwake();
    try {
      let result: { blob: Blob; extension: string } | undefined;
      if (encodable && file) {
        const signal: { cancel?: () => void } = {};
        cancelExport = () => {
          cancelled = true;
          signal.cancel?.();
        };
        // The export decodes the file itself; two decoders are too much for iPad.
        unload(video);
        try {
          const { encode } = await import("./encode");
          if (cancelled) throw Error("Cancelled");
          result = await encode(
            file,
            renderFrame,
            (f) => (progress = f),
            aspect,
            format === "cinema" ? 24 : undefined,
            signal,
          );
        } catch (e) {
          if (cancelled || left || !recordable) throw e;
          console.warn("Frame-exact export failed; recording instead.", e);
          await reload(video);
        }
      }
      if (!result && !cancelled) {
        cancelExport = () => {
          cancelled = true;
          video.pause();
          video.dispatchEvent(new Event("ended"));
        };
        progress = 0;
        result = await record(
          video,
          renderFrame,
          (f) => (progress = f),
          aspect,
        );
      }
      if (result && !cancelled)
        await deliver(result.blob, videoName(stock, code, result.extension));
    } catch (e) {
      if (!cancelled) {
        console.warn("Export failed.", e);
        problem = {
          title: "Export stopped",
          message: left
            ? "Exporting stops when you leave the page. Keep it open and try again."
            : "This video couldn’t be exported. Try a shorter clip.",
          actions: [{ label: "OK" }],
        };
      }
    } finally {
      document.removeEventListener("visibilitychange", hidden);
      release();
      cancelExport = undefined;
      waiting.forEach((job) => job.reject(Error("Stopped")));
      waiting.clear();
      send("exportEnd");
      busy = "";
      progress = undefined;
      if (clip === video) {
        await reload(video).catch(() => {});
        if (clip === video && !live) live = stream(video);
      }
    }
  }
  function applyFormat(id: Format, position: CropPoint) {
    checkpoint();
    point = position;
    format = id;
    tap();
    busy = "Cropping…";
    send("format", { aspect: aspectOf(id), point });
  }
  /** A shape tap crops at once from the same start the crop editor uses. */
  function setFormat(id: Format) {
    if (busy || fatal || format === id) return;
    applyFormat(id, cropStart(format, id, point));
  }
  function positionCrop() {
    if (busy || fatal || clip || !photoFile || !aspectOf(format)) return;
    const id = format;
    cropEditor(photoFile, aspectOf(id), cropStart(format, id, point), (p) =>
      applyFormat(id, p),
    );
  }
  let zoomTimer: ReturnType<typeof setTimeout> | undefined;
  /** Re-renders the 100% view shortly after a slider settles. */
  function refreshZoom() {
    if (!zoom) return;
    clearTimeout(zoomTimer);
    zoomTimer = setTimeout(requestZoom, 120);
  }
  let sheetTimer: ReturnType<typeof setTimeout> | undefined;
  function setValue(id: string, v: number) {
    refreshZoom();
    if (id === "strength") {
      amount = v;
      hitArea();
      send("opacity", { value: amount });
      return;
    }
    // Sliders with a middle click into it.
    if (id === "exposure") exposure = Math.abs(v - 100) < 5 ? 100 : v;
    else if (id === "warmth") warmth = Math.abs(v - 100) < 5 ? 100 : v;
    else if (id === "grain") grain = v;
    else damage = v;
    tune();
    clearTimeout(sheetTimer);
    sheetTimer = setTimeout(printSheet, 350);
  }
  /** A slider moves: the whole drag, until it lets go, is one undo step. */
  function slide(id: Slider["id"], v: number) {
    if (!sliding) {
      checkpoint();
      sliding = true;
    }
    setValue(id, v);
  }
  /** Double-click (or double-tap) puts one slider back at its start. */
  function resetSlider(id: Slider["id"]) {
    sliding = false;
    if (valueOf(id) === 100) return;
    checkpoint();
    setValue(id, 100);
  }
  /** Draws a print from the contact sheet into a small canvas. */
  function paint(canvas: HTMLCanvasElement, image?: ImageData) {
    const draw = (image?: ImageData) => {
      if (!image) return;
      canvas.width = image.width;
      canvas.height = image.height;
      canvas.getContext("2d")?.putImageData(image, 0, 0);
    };
    draw(image);
    return { update: draw };
  }
  function chooseFrame(style: Look["frame"]) {
    if (!negative || clip || busy || fatal) return;
    if (style !== borderId) checkpoint();
    frameEnabled = style !== "clean";
    negative = { ...negative, frame: style };
    hitArea();
    sendFrame(frameEnabled, frameEnabled ? style : undefined);
    tap();
  }
  function tune() {
    send("tune", {
      grain: grain / 100,
      damage: damage / 100,
      exposure: (exposure - 100) / 50,
      warmth: (warmth - 100) / 100,
    });
  }
  /** Swiping back past the first frame: the look seen before this one. */
  function previousLook() {
    if (busy || fatal || !past.length) return;
    const seed = past[past.length - 1];
    past = past.slice(0, -1);
    undoing = true;
    checkpoint();
    tap();
    send("apply", { seed });
  }
  function snapshot(): Edit | undefined {
    if (current === undefined || !stock) return;
    return {
      seed: current,
      amount,
      grain,
      damage,
      exposure,
      warmth,
      frameEnabled,
      style: frameStyle,
      format,
      point,
    };
  }
  function syncHistory() {
    canUndo = edits.canUndo;
    canRedo = edits.canRedo;
  }
  /** Remembers the picture as it is, just before an edit changes it. */
  function checkpoint() {
    sliding = false;
    const now = snapshot();
    if (!now) return;
    edits.record(now);
    syncHistory();
  }
  /** Puts an earlier (or undone) state back, through the same messages the controls send. */
  function restore(s: Edit) {
    sliding = false;
    amount = s.amount;
    grain = s.grain;
    damage = s.damage;
    exposure = s.exposure;
    warmth = s.warmth;
    send("opacity", { value: comparing ? 0 : amount });
    tune();
    if (!clip) {
      frameEnabled = s.frameEnabled;
      if (negative && s.frameEnabled && s.style)
        negative = { ...negative, frame: s.style };
      sendFrame(s.frameEnabled, s.style);
    }
    hitArea();
    if (s.format !== format || s.point !== point) {
      format = s.format;
      point = s.point;
      busy = "Cropping…";
      send("format", { aspect: aspectOf(format), point, seed: s.seed });
    } else if (s.seed !== current) send("apply", { seed: s.seed });
    clearTimeout(sheetTimer);
    sheetTimer = setTimeout(printSheet, 350);
    refreshZoom();
  }
  function undo() {
    const now = snapshot();
    if (busy || fatal || !now) return;
    const s = edits.undo(now);
    syncHistory();
    if (!s) return;
    tap();
    restore(s);
  }
  function redo() {
    const now = snapshot();
    if (busy || fatal || !now) return;
    const s = edits.redo(now);
    syncHistory();
    if (!s) return;
    tap();
    restore(s);
  }
  /** Back to the look as it was developed: every slider at its start. */
  const adjusted = $derived(
    amount !== 100 ||
      grain !== 100 ||
      damage !== 100 ||
      exposure !== 100 ||
      warmth !== 100,
  );
  function resetAdjustments() {
    if (busy || fatal || !adjusted) return;
    checkpoint();
    amount = grain = damage = exposure = warmth = 100;
    send("opacity", { value: comparing ? 0 : amount });
    tune();
    hitArea();
    clearTimeout(sheetTimer);
    sheetTimer = setTimeout(printSheet, 350);
    refreshZoom();
    tap();
  }
  /**
   * Swipe through the sheet like through Photos: left for the next frame, right
   * for the one before. Double-tap or pinch to zoom to 100%.
   */
  let drag = $state<number>(),
    start_: { x: number; y: number; id: number; t: number } | undefined,
    lastTap = 0;
  // Plain map on purpose: nothing renders from it.
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  const pointers = new Map<number, { x: number; y: number }>();
  let pinchFrom = 0;
  function cardDown(e: PointerEvent) {
    if (!stock || busy || fatal || zoom) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinchFrom = Math.hypot(a.x - b.x, a.y - b.y);
      start_ = undefined;
      drag = undefined;
      return;
    }
    start_ = { x: e.clientX, y: e.clientY, id: e.pointerId, t: e.timeStamp };
  }
  function cardMove(e: PointerEvent) {
    if (pointers.has(e.pointerId))
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2 && pinchFrom) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (d / pinchFrom > 1.35) {
        pinchFrom = 0;
        zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2);
      }
      return;
    }
    if (!start_ || start_.id !== e.pointerId) return;
    const dx = e.clientX - start_.x,
      dy = e.clientY - start_.y;
    if (drag !== undefined || Math.hypot(dx, dy) > 8) drag = dx;
  }
  function cardUp(e: PointerEvent) {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinchFrom = 0;
    if (!start_ || start_.id !== e.pointerId) return;
    const s0 = start_;
    start_ = undefined;
    const dx = e.clientX - s0.x,
      dy = e.clientY - s0.y;
    if (drag === undefined) {
      // A tap. Two quick taps zoom to 100% at that point.
      const now = performance.now();
      if (e.pointerType !== "mouse" && now - lastTap < 320) {
        lastTap = 0;
        zoomAt(e.clientX, e.clientY);
      } else lastTap = now;
      return;
    }
    drag = undefined;
    // Past 60 px or a flick commits; anything else springs back.
    const direction = swipeStep(dx, dy, e.timeStamp - s0.t);
    if (direction) step(direction);
  }
  function cardCancel(e: PointerEvent) {
    pointers.delete(e.pointerId);
    start_ = undefined;
    drag = undefined;
  }
  /**
   * The photo follows the finger 1:1 (rubber band past 120 px) so the swipe
   * feels attached; on release it springs back in 250 ms. Reduced motion: no
   * movement at all, the renderer's crossfade still says the look changed.
   */
  const cardStyle = $derived(
    motion.matches
      ? ""
      : drag === undefined
        ? "transition: transform 250ms cubic-bezier(0.2, 0.9, 0.3, 1), opacity 200ms"
        : `transform: translateX(${rubberBand(drag)}px); transition: opacity 200ms`,
  );

  /** 100% zoom: a full-resolution crop rendered exactly like Save. */
  let zoom = $state<{ cx: number; cy: number }>(),
    loupe = $state<HTMLCanvasElement>(),
    pan = $state({ x: 0, y: 0 }),
    zoomId = 0,
    panFrom: { x: number; y: number; id: number } | undefined;
  /** Where the photo (without border) sits on screen, in CSS pixels. */
  function imageRect() {
    if (!negative || !area) return;
    const W = area.clientWidth,
      H = area.clientHeight;
    const sheet = paper(
      negative.width,
      negative.height,
      negative.frame,
      frameEnabled ? 1 : 0,
    );
    const size = fit(W, H, sheet.aspect);
    const sx = (W - size.width) / 2,
      sy = (H - size.height) / 2;
    const [left, bottom, w, h] = sheet.inset;
    return {
      x: sx + left * size.width,
      y: sy + (1 - bottom - h) * size.height,
      w: w * size.width,
      h: h * size.height,
    };
  }
  function zoomAt(clientX: number, clientY: number) {
    const r = imageRect();
    if (!r || !negative || clip) return;
    const box = area.getBoundingClientRect();
    const u = Math.max(0, Math.min(1, (clientX - box.left - r.x) / r.w)),
      v = Math.max(0, Math.min(1, (clientY - box.top - r.y) / r.h));
    zoom = { cx: u * negative.width, cy: v * negative.height };
    tap();
    requestZoom();
  }
  function zoomCentre() {
    const r = imageRect();
    const box = area.getBoundingClientRect();
    if (r) zoomAt(box.left + r.x + r.w / 2, box.top + r.y + r.h / 2);
  }
  function requestZoom() {
    if (!zoom || !worker) return;
    const dpr = Math.min(2, devicePixelRatio || 1);
    worker.postMessage({
      type: "zoom",
      id: ++zoomId,
      x: zoom.cx,
      y: zoom.cy,
      w: area.clientWidth * dpr,
      h: area.clientHeight * dpr,
    });
  }
  function showZoom(d: { id: number; image: ImageData; x: number; y: number }) {
    if (!zoom || d.id !== zoomId || !loupe) return;
    loupe.width = d.image.width;
    loupe.height = d.image.height;
    loupe.getContext("2d")!.putImageData(d.image, 0, 0);
    const dpr = Math.min(2, devicePixelRatio || 1);
    loupe.style.width = d.image.width / dpr + "px";
    loupe.style.height = d.image.height / dpr + "px";
    // Keep the centre the worker actually used (it clamps at the edges).
    zoom = { cx: d.x + d.image.width / 2, cy: d.y + d.image.height / 2 };
    pan = { x: 0, y: 0 };
  }
  function closeZoom() {
    zoom = undefined;
    pan = { x: 0, y: 0 };
  }
  function loupeDown(e: PointerEvent) {
    if ((e.target as HTMLElement).closest("button")) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const now = performance.now();
    if (e.pointerType !== "mouse" && now - lastTap < 320) {
      lastTap = 0;
      closeZoom();
      return;
    }
    lastTap = now;
    panFrom = { x: e.clientX - pan.x, y: e.clientY - pan.y, id: e.pointerId };
  }
  function loupeMove(e: PointerEvent) {
    if (!panFrom || panFrom.id !== e.pointerId) return;
    pan = { x: e.clientX - panFrom.x, y: e.clientY - panFrom.y };
  }
  function loupeUp() {
    if (!panFrom || !zoom) return;
    panFrom = undefined;
    if (Math.hypot(pan.x, pan.y) < 3) return;
    const dpr = Math.min(2, devicePixelRatio || 1);
    zoom = { cx: zoom.cx - pan.x * dpr, cy: zoom.cy - pan.y * dpr };
    requestZoom();
  }
  let hinted = false;
  /** One-time tip about hold-to-compare after the first manual roll. */
  function compareTip() {
    if (hinted || sample) return;
    hinted = true;
    try {
      if (localStorage.getItem("infinite-film-compare-tip")) return;
      localStorage.setItem("infinite-film-compare-tip", "1");
    } catch {
      return;
    }
    setTimeout(() => notify("Hold Before to see the original"), 1400);
  }
  /** Puts a saved look's settings in place, then replays it on the photo. */
  function use(favorite: Favorite) {
    if (fatal) return;
    if (stock && !busy) checkpoint();
    amount = favorite.opacity;
    frameEnabled = favorite.frame;
    grain = favorite.grain ?? 100;
    damage = favorite.damage ?? 100;
    exposure = favorite.exposure ?? 100;
    warmth = favorite.warmth ?? 100;
    send("opacity", { value: amount });
    sendFrame(frameEnabled, favorite.border as Look["frame"] | undefined);
    tune();
    if (favorite.format && favorite.format !== format) {
      format = favorite.format as Format;
      point = center();
      send("format", { aspect: aspectOf(format), seed: favorite.seed, point });
      if (stock) return;
    }
    if (stock && !busy) {
      send("apply", { seed: favorite.seed });
      return;
    }
    // No photo yet: apply the look to the next one the user picks.
    queued = favorite;
    if (!busy) browse();
  }
  function heart() {
    if (current === undefined || !stock) return;
    tap();
    toggle({
      seed: current,
      name: stock,
      opacity: amount,
      frame: frameEnabled,
      border: frameEnabled ? negative?.frame : undefined,
      grain,
      damage,
      exposure,
      warmth,
      format,
    });
    // Screen readers hear the result; cleared first so a repeat is read again.
    const note = isSaved(current) ? "Saved" : "Removed";
    savedNote = "";
    tick().then(() => (savedNote = note));
  }
  /** Read out by screen readers after the heart: "Saved" or "Removed". */
  let savedNote = $state("");
  let comparing = $state(false);
  /** While held, shows the untouched photo for a before and after. */
  function compare(on: boolean) {
    if (comparing === on || !stock) return;
    comparing = on;
    if (on) tap();
    send("opacity", { value: on ? 0 : amount });
  }
  function save() {
    if (busy || !stock || fatal) return;
    if (clip) {
      exportVideo();
      return;
    }
    busy = "Saving…";
    send("save");
  }
  /** The modifier shown in shortcut hints: ⌘ on Apple devices, Ctrl elsewhere. */
  const mod = /Mac|iPhone|iPad/.test(navigator.userAgent) ? "⌘" : "Ctrl+";
  function keyboard(e: KeyboardEvent) {
    if (document.querySelector("dialog[open]")) {
      // Keep ⌘S / ⌘O from opening the browser's own dialogs over a sheet.
      const key = e.key.toLowerCase();
      if (
        (e.metaKey || e.ctrlKey) &&
        !e.altKey &&
        !e.shiftKey &&
        (key === "s" || key === "o")
      )
        e.preventDefault();
      return;
    }
    const action = keyAction(e, {
      ready: !!stock,
      zoomed: !!zoom,
      focus:
        e.target instanceof HTMLInputElement
          ? e.target.type === "range"
            ? "range"
            : "input"
          : e.target instanceof HTMLButtonElement
            ? "button"
            : "other",
    });
    if (!action) return;
    e.preventDefault();
    if (action === "open") {
      if (!busy && !fatal) browse();
    } else if (action === "undo") undo();
    else if (action === "redo") redo();
    else if (action === "help") keysOpen = true;
    else if (action === "next") step(1);
    else if (action === "previous") step(-1);
    else if (action === "newRoll") loadRoll();
    else if (action === "save") save();
    else if (action === "heart") heart();
    else if (action === "before") {
      if (!busy && !fatal) compare(true);
    } else if (action === "zoom") zoomCentre();
    else if (action === "fit") closeZoom();
  }
  /** Releasing B, or leaving the window while holding it, ends Before. */
  function keyRelease(e: KeyboardEvent) {
    if (comparing && endsBefore(e)) compare(false);
  }
</script>

{#snippet sheet()}
  <ContactSheet
    seeds={roll}
    {prints}
    {current}
    saved={isSaved}
    disabled={!!busy || !!fatal}
    onpick={pick}
  />
{/snippet}
{#snippet rolls()}
  <div class="rolls">
    <button
      class="tinted"
      disabled={!!busy || !!fatal || current === undefined}
      onclick={moreLikeThis}
    >
      More Like This
    </button>
    <button
      class="tinted"
      disabled={!!busy || !!fatal}
      onclick={loadRoll}
      aria-keyshortcuts="R"
    >
      New Roll
    </button>
  </div>
{/snippet}
{#snippet adjustments()}
  <section class="card" aria-label="Adjust">
    <div class="card-head">
      <h3>Adjustments</h3>
      {@render resetButton()}
    </div>
    {#each sliders as s (s.id)}
      {@const { id, label, max } = s}
      {@const value = valueOf(id)}
      <label class="slider">
        <span class="row">
          <span>{label}</span><output>{reading(id)}</output>
        </span>
        <input
          type="range"
          min="0"
          {max}
          step="1"
          {value}
          style={track(s)}
          aria-valuetext={reading(id)}
          disabled={!!busy || !!fatal}
          oninput={(e) => slide(id, e.currentTarget.valueAsNumber)}
          onchange={() => (sliding = false)}
          ondblclick={() => resetSlider(id)}
        />
      </label>
    {/each}
  </section>
{/snippet}
{#snippet resetButton()}
  <button
    type="button"
    class="plain reset"
    disabled={!!busy || !!fatal || !adjusted}
    onclick={resetAdjustments}
    title="Put every slider back (double-click one slider to reset just it)"
  >
    Reset
  </button>
{/snippet}
{#snippet framing()}
  <section class="group">
    <h3>Shape</h3>
    <div class="shape-choices" role="radiogroup" aria-label="Shape">
      {#each formats as f (f.id)}
        {@const a =
          f.aspect || (negative ? negative.width / negative.height : 1.5)}
        <button
          type="button"
          role="radio"
          aria-checked={f.id === format}
          disabled={!!busy || !!fatal}
          onclick={() => setFormat(f.id)}
        >
          <i
            aria-hidden="true"
            style:width="{a >= 1 ? 28 : 28 * a}px"
            style:height="{a >= 1 ? 28 / a : 28}px"
          ></i>
          {f.label}
        </button>
      {/each}
    </div>
    {#if !clip && aspectOf(format)}
      <button
        type="button"
        class="plain position-crop"
        disabled={!!busy || !!fatal}
        onclick={positionCrop}
      >
        Position Crop…
      </button>
    {/if}
  </section>
  {#if !clip}
    <section class="group">
      <h3>Border</h3>
      {@render borderChoices()}
    </section>
  {/if}
  {#if clip}
    <p class="hint">Borders are for photos. Videos keep their own edges.</p>
  {/if}
{/snippet}

{#snippet borderChoices()}
  {@const image = current === undefined ? undefined : prints.get(current)}
  <div class="film-choices" role="radiogroup" aria-label="Film border">
    {#each borders as border (border.id)}
      {@const g = paper(
        negative?.width ?? 3,
        negative?.height ?? 2,
        border.id,
        border.id === "clean" ? 0 : 1,
      )}
      <button
        type="button"
        role="radio"
        aria-checked={border.id === borderId}
        disabled={!!busy || !!fatal || !negative}
        onclick={() => chooseFrame(border.id)}
      >
        <span
          class={"mini film-" + border.id}
          aria-hidden="true"
          style:--a={g.aspect}
        >
          <canvas
            use:paint={image}
            style:left="{(g.left / g.width) * 100}%"
            style:top="{(g.top / g.height) * 100}%"
            style:width="{(1 - (2 * g.left) / g.width) * 100}%"
            style:height="{(1 - (g.top + g.bottom) / g.height) * 100}%"
          ></canvas>
        </span>
        {border.label}
      </button>
    {/each}
  </div>
{/snippet}

<svelte:window
  onkeydown={keyboard}
  onkeyup={keyRelease}
  onblur={() => comparing && compare(false)}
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
<main
  class="editor"
  class:touch={touchDevice}
  class:loaded={!!stock && !sample}
  class:dragging
  class:exporting={progress !== undefined}
  class:pane-border={pane === "border"}
  style:--tall={tall}
>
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
    <div class="leading">
      {#if stock}
        <button
          class="bar-button"
          class:open-cta={sample}
          disabled={!!fatal || !!busy}
          onclick={() => {
            browse();
          }}
          aria-label={sample
            ? "Choose your own photo or video"
            : "Open another photo or video"}
          title="Open a photo or video ({mod}O)"
          aria-keyshortcuts="Meta+O Control+O"
        >
          <svg class="icon" viewBox="0 0 24 24" aria-hidden="true">
            <rect x="3.5" y="5" width="17" height="14" rx="3" />
            <path
              d="m3.5 16 4.6-4.6a1.5 1.5 0 0 1 2.1 0L15 16m-1.5-1.5 1.6-1.6a1.5 1.5 0 0 1 2.1 0l3.3 3.3"
            />
          </svg>{#if sample}<span class="wide-only">
              Choose
            </span>Photo{:else}Open{/if}
        </button>
      {/if}
      {#if canUndo || canRedo}
        <button
          class="bar-button round"
          disabled={!!busy || !!fatal || !canUndo}
          onclick={undo}
          aria-label="Undo"
          title="Undo ({mod}Z)"
          aria-keyshortcuts="Meta+Z Control+Z"
        >
          <svg class="icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M8.5 13.5 4 9l4.5-4.5M4 9h10.5a5.5 5.5 0 0 1 0 11H9" />
          </svg>
        </button>
        <button
          class="bar-button round"
          disabled={!!busy || !!fatal || !canRedo}
          onclick={redo}
          aria-label="Redo"
          title="Redo ({mod === '⌘' ? '⇧⌘Z' : 'Ctrl+Shift+Z'})"
          aria-keyshortcuts="Shift+Meta+Z Shift+Control+Z Control+Y"
        >
          <svg class="icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M15.5 13.5 20 9l-4.5-4.5M20 9H9.5a5.5 5.5 0 0 0 0 11H15" />
          </svg>
        </button>
      {/if}
    </div>
    <h1 class="brand">
      <a
        href="/"
        class="home"
        onclick={leave}
        aria-label={stock ? "Infinite Film home" : undefined}
        title={stock ? "Infinite Film home" : undefined}
      >
        <svg aria-hidden="true" width="30" height="19" viewBox="0 0 42 26">
          <path
            d="M21 13C-3 -21 -3 47 21 13S45 47 21 13"
            fill="none"
            stroke="currentColor"
            stroke-width="4.3"
          />
        </svg>{#if !stock}Infinite Film{/if}
      </a>
      <!-- Toolbar title: the look on screen, as a Mac window title names its document. -->
      {#if stock}
        <span class="title">
          <span>{stock}</span>{#if about}<small>{about.kind}</small>{/if}
        </span>
      {/if}
    </h1>
    <Saved {current} onuse={use} {prints} onopen={printSaved} />
  </header>
  <div class="studio">
    {#if fatal}
      <section class="hero" aria-labelledby="intro-title" role="alert">
        <h2 id="intro-title">
          {fatal === "unsupported"
            ? "This browser can’t draw film looks"
            : "The graphics stopped"}
        </h2>
        <p>
          {fatal === "unsupported"
            ? "They need WebGL 2. Turn on graphics acceleration in the browser settings, or open this page in another browser."
            : "The device ran out of graphics memory. Close other tabs that use a lot of it, then try again."}
        </p>
        <div class="start">
          <button class="filled" onclick={() => restart()}>
            {pending ? "Try Again With This File" : "Try Again"}
          </button>
          <button class="tinted" onclick={browse}>Choose Another File</button>
        </div>
        <a class="plain" href="/" onclick={leave}>Back to Start</a>
      </section>
    {:else if !stock}
      <section class="hero" aria-labelledby="intro-title">
        <h2 id="intro-title">Open a photo or a video</h2>
        <p>It’s developed right here on your device. Nothing is uploaded.</p>
        <div class="start">
          <button
            class="filled"
            onclick={() => choose("photo")}
            disabled={!!busy}
          >
            {dragging ? "Drop Here" : "Choose Photo"}
          </button>
          <button
            class="tinted"
            onclick={() => choose("video")}
            disabled={!!busy}
          >
            Choose Video
          </button>
        </div>
        <button class="plain" onclick={trySample} disabled={!!busy}>
          Try a Sample
        </button>
      </section>
    {/if}
    <div class="stage" class:empty={!stock} bind:this={area}>
      {#key canvasKey}
        <canvas
          bind:this={canvas}
          aria-hidden="true"
          style={cardStyle}
          class:dragging-card={drag !== undefined}
        ></canvas>
      {/key}
      {#if stock}
        <button
          class="target"
          aria-label="Photo. Swipe left for the next film, right for the one before. Double-tap to zoom."
          disabled={!!fatal || !!busy}
          style:width="{frameWidth}px"
          style:height="{frameHeight}px"
          ondblclick={(e) => zoomAt(e.clientX, e.clientY)}
          onpointerdown={cardDown}
          onpointermove={cardMove}
          onpointerup={cardUp}
          onpointercancel={cardCancel}
        ></button>
      {/if}
      {#if stock && !clip && !zoom}
        <button
          class="zoom-btn"
          style:--fw="{frameWidth}px"
          style:--fh="{frameHeight}px"
          onclick={zoomCentre}
          aria-label="Zoom to 100%"
          title="Zoom to 100% (Z, or double-tap the photo)"
          aria-keyshortcuts="Z"
        >
          <svg class="icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M14 4h6v6M10 20H4v-6M20 4l-6.5 6.5M4 20l6.5-6.5" />
          </svg>
        </button>
      {/if}
      {#if zoom}
        <div
          class="loupe"
          role="img"
          aria-label="Photo at 100%. Drag to look around, double-tap to fit."
          onpointerdown={loupeDown}
          onpointermove={loupeMove}
          onpointerup={loupeUp}
          onpointercancel={loupeUp}
          ondblclick={closeZoom}
        >
          <canvas
            bind:this={loupe}
            style:transform="translate({pan.x}px, {pan.y}px)"
          ></canvas>
          <button class="loupe-done" onclick={closeZoom}>Done</button>
          <span class="zoom-label">Actual Size</span>
        </div>
      {/if}
      {#if busy && progress === undefined}
        <div
          class="hud"
          role="status"
          in:fade={{ duration: ms(150), delay: 250 }}
        >
          <Spinner size={32} />{busy}
        </div>
      {/if}
    </div>
  </div>
  {#if stock}
    <aside
      class="panel"
      class:folded
      aria-label="Controls"
      in:fade={{ duration: ms(300) }}
    >
      <div class="content">
        <div class="desk">
          <Segmented
            items={panes}
            value={pane}
            label="Controls"
            onselect={(id) => (pane = id)}
          />
          {#if pane === "film"}
            {@render sheet()}
            {@render rolls()}
          {:else if pane === "adjust"}
            {@render adjustments()}
          {:else}
            {@render framing()}
          {/if}
        </div>
        {#if about}
          <section class="about" aria-live="polite">
            {#key current}
              <div in:fade={{ duration: ms(220) }}>
                <h2>{stock}</h2>
                <p class="kind">{about.kind}</p>
                <p class="text">{about.text}</p>
                <p class="facts">
                  {about.inspired}<br />{about.tags.join(" · ")}
                </p>
              </div>
            {/key}
          </section>
        {/if}
        {#if !touchDevice}
          <button
            type="button"
            class="plain shortcuts-link"
            onclick={() => (keysOpen = true)}
            aria-keyshortcuts="?"
          >
            Keyboard Shortcuts
          </button>
        {/if}
        <div class="mob">
          <Segmented
            items={panes}
            value={pane}
            label="Controls"
            onselect={(id) => {
              pane = id;
              tap();
            }}
          />
          <div class="control">
            {#if pane === "film"}
              {@render sheet()}
            {:else if pane === "adjust"}
              {@const s = sliders.find((s) => s.id === tool) ?? sliders[0]}
              {@const value = valueOf(s.id)}
              <div class="dials" role="radiogroup" aria-label="Adjustment">
                {#each sliders as { id, label } (id)}
                  <button
                    type="button"
                    role="radio"
                    aria-checked={id === tool}
                    onclick={() => {
                      tool = id;
                      tap();
                    }}
                  >
                    <output>{reading(id)}</output>{label}
                  </button>
                {/each}
              </div>
              {@render adjustments()}
              <div class="slider inline">
                <input
                  type="range"
                  aria-label={s.label}
                  min="0"
                  max={s.max}
                  step="1"
                  {value}
                  style={track(s)}
                  aria-valuetext={reading(s.id)}
                  oninput={(e) => slide(s.id, e.currentTarget.valueAsNumber)}
                  onchange={() => (sliding = false)}
                  ondblclick={() => resetSlider(s.id)}
                  disabled={!!busy || !!fatal}
                />
                {@render resetButton()}
              </div>
            {:else}
              {@render framing()}
            {/if}
          </div>
        </div>
      </div>
      <div class="tools">
        <button
          class="gray fold"
          aria-expanded={!folded}
          aria-label={folded ? "Show controls" : "Hide controls"}
          title={folded ? "Show controls" : "Hide controls"}
          onclick={() => (folded = !folded)}
        >
          <svg class="icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d={folded ? "m6 15 6-6 6 6" : "m6 9 6 6 6-6"} />
          </svg>
        </button>
        <button
          class="gray roll mob"
          onclick={loadRoll}
          disabled={!!busy || !!fatal}
        >
          New Roll
        </button>
        <button
          class="gray alike mob"
          onclick={moreLikeThis}
          disabled={!!busy || !!fatal || current === undefined}
          aria-label="More like this"
        >
          <svg class="icon" viewBox="0 0 24 24" aria-hidden="true">
            <rect x="8" y="8" width="12" height="12" rx="2.5" />
            <path
              d="M16 5.5A1.5 1.5 0 0 0 14.5 4h-9A1.5 1.5 0 0 0 4 5.5v9A1.5 1.5 0 0 0 5.5 16M14 11.5v5M11.5 14h5"
            />
          </svg>
        </button>
        <button
          class="gray compare"
          class:holding={comparing}
          aria-label="Hold to see the original"
          title="Hold to see the original (or hold B)"
          aria-keyshortcuts="B"
          disabled={!!busy || !!fatal}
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
          <svg class="icon" viewBox="0 0 24 24" aria-hidden="true">
            <rect x="3.5" y="5" width="17" height="14" rx="3" />
            <path
              d="M12 5h5.5a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H12Z"
              fill="currentColor"
            />
          </svg><span class="label">Before</span>
        </button>
        <button
          type="button"
          class="gray like"
          aria-pressed={hearted}
          aria-label={hearted ? "Remove from saved looks" : "Save this look"}
          title={hearted ? "Remove from saved looks" : "Save this look"}
          aria-keyshortcuts="L"
          disabled={!!busy || !!fatal || current === undefined}
          onclick={heart}
        >
          <svg class="icon" viewBox="0 0 24 24" aria-hidden="true">
            <path
              d="M12 20.5 4.2 12.9a4.9 4.9 0 0 1 7-6.9l.8.8.8-.8a4.9 4.9 0 0 1 7 6.9Z"
            />
          </svg>
        </button>
        <button
          class="filled save"
          disabled={!!busy || !!fatal || (!!clip && !recordable && !encodable)}
          onclick={save}
          aria-keyshortcuts="S Meta+S Control+S"
        >
          <svg class="icon" viewBox="0 0 24 24" aria-hidden="true">
            <path
              d="M12 3.5V15m-4-4 4 4 4-4M8 8H6.5A1.5 1.5 0 0 0 5 9.5v9A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5v-9A1.5 1.5 0 0 0 17.5 8H16"
            />
          </svg>{clip ? "Export" : "Save"}
        </button>
      </div>
    </aside>
  {/if}
  {#if problem}
    <Alert
      title={problem.title}
      message={problem.message}
      actions={problem.actions}
      onclose={() => (problem = undefined)}
    />
  {/if}
  {#if progress !== undefined || ready}
    <ExportSheet
      kind={ready && !clip ? "Photo" : "Video"}
      {progress}
      file={progress === undefined ? ready : undefined}
      shares={!!ready && shares(ready)}
      oncancel={() => cancelExport?.()}
      onsave={() => ready && hand(ready)}
      ondone={() => (ready = undefined)}
    />
  {/if}
  {#if toast}
    <div
      class="toast"
      role="status"
      in:fly={{ y: -16, duration: ms(300), easing: cubicOut }}
      out:fade={{ duration: ms(200) }}
    >
      {toast}
    </div>
  {/if}
  <p class="sr-only" aria-live="polite">{savedNote}</p>
  {#if keysOpen}
    <Shortcuts {mod} onclose={() => (keysOpen = false)} />
  {/if}
</main>
