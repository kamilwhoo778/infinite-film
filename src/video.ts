import { cropRect } from "./crop";

/** Longest edge of the live video preview. Matches the worker's preview size. */
export const apple =
  typeof navigator !== "undefined" &&
  navigator.vendor === "Apple Computer, Inc.";
export const PREVIEW_EDGE = apple ? 720 : 960;
const scratch = new WeakMap<HTMLVideoElement, HTMLCanvasElement>();
/** Longest edge for the real-time fallback recorder. */
export const EXPORT_EDGE = 1280;
/** Longest edge for frame-exact exports: 1440p on fast machines, 1080p elsewhere. */
export const ENCODE_EDGE = apple
  ? 1280
  : typeof navigator !== "undefined" && navigator.hardwareConcurrency >= 8
    ? 2560
    : 1920;

/** A rendered frame: pixels from the worker, or the canvas it was drawn on. */
export type Frame = ImageData | HTMLCanvasElement;
export function put(ctx: CanvasRenderingContext2D, frame: Frame) {
  if (frame instanceof ImageData) ctx.putImageData(frame, 0, 0);
  else ctx.drawImage(frame, 0, 0);
}

type FrameVideo = HTMLVideoElement & {
  requestVideoFrameCallback?: (cb: () => void) => number;
  cancelVideoFrameCallback?: (id: number) => void;
};

export function isVideo(file: File) {
  return (
    file.type.startsWith("video/") ||
    /\.(mp4|m4v|mov|webm|ogv)$/i.test(file.name)
  );
}

const urls = new WeakMap<HTMLVideoElement, string>();

const loaded = (video: HTMLVideoElement, url: string) =>
  new Promise<void>((resolve, reject) => {
    video.onloadeddata = () => resolve();
    video.onerror = () => reject(Error("Unsupported video"));
    video.src = url;
  });

export async function openVideo(file: File) {
  const video = document.createElement("video") as FrameVideo;
  video.muted = true;
  video.loop = true;
  video.playsInline = true;
  video.preload = "auto";
  const url = URL.createObjectURL(file);
  urls.set(video, url);
  try {
    // The first load can fail while the system decoder is still starting.
    await loaded(video, url).catch(() => loaded(video, url));
    if (!video.videoWidth || !video.videoHeight) throw Error("No picture");
  } catch (e) {
    closeVideo(video);
    throw e;
  }
  return video;
}

export function closeVideo(video: HTMLVideoElement) {
  video.pause();
  URL.revokeObjectURL(urls.get(video) ?? "");
  urls.delete(video);
  unload(video);
}

/** Frees the decoder and its frames but keeps the clip, so it can come back. */
export function unload(video: HTMLVideoElement) {
  video.pause();
  video.removeAttribute("src");
  video.load();
  const canvas = scratch.get(video);
  if (canvas) canvas.width = canvas.height = 1;
}
export async function reload(video: HTMLVideoElement) {
  const url = urls.get(video);
  if (!url || video.getAttribute("src")) return;
  await loaded(video, url);
}

/** The crop for a format, scaled to fit a longest edge (even sizes for encoders). */
export function framing(
  width: number,
  height: number,
  aspect: number,
  edge: number,
  even = false,
) {
  const crop = cropRect(width, height, aspect);
  const scale = Math.min(1, edge / Math.max(crop.width, crop.height));
  const round = (n: number) =>
    even ? Math.max(2, Math.round(n / 2) * 2) : Math.max(1, Math.round(n));
  return {
    crop,
    width: round(crop.width * scale),
    height: round(crop.height * scale),
  };
}

export async function grab(
  video: HTMLVideoElement,
  edge: number,
  aspect = 0,
  even = false,
) {
  const { crop, width, height } = framing(
    video.videoWidth,
    video.videoHeight,
    aspect,
    edge,
    even,
  );
  if (apple) {
    // Downsample before allocating a bitmap. Reuse one surface per clip.
    const canvas = scratch.get(video) ?? document.createElement("canvas");
    scratch.set(video, canvas);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    canvas
      .getContext("2d", { alpha: false })!
      .drawImage(
        video,
        crop.x,
        crop.y,
        crop.width,
        crop.height,
        0,
        0,
        width,
        height,
      );
    return createImageBitmap(canvas);
  }
  return createImageBitmap(video, crop.x, crop.y, crop.width, crop.height, {
    resizeWidth: width,
    resizeHeight: height,
    resizeQuality: "high",
  });
}

/** Calls `tick` once per decoded video frame, or once per display frame as a fallback. */
export function everyFrame(video: FrameVideo, tick: () => void) {
  // Detached videos may play without WebKit presenting a frame to the compositor.
  const native =
    !apple &&
    typeof video.requestVideoFrameCallback === "function" &&
    typeof video.cancelVideoFrameCallback === "function";
  let id = 0,
    stopped = false,
    last = -1;
  function schedule() {
    id = native
      ? video.requestVideoFrameCallback!(next)
      : requestAnimationFrame(next);
  }
  function next() {
    if (stopped) return;
    if (video.readyState >= 2 && (native || last !== video.currentTime)) {
      last = video.currentTime;
      tick();
    }
    if (!stopped) schedule();
  }
  schedule();
  return () => {
    stopped = true;
    if (native) video.cancelVideoFrameCallback!(id);
    else cancelAnimationFrame(id);
  };
}

/** Streams small frames to the worker, never more than one in flight. */
export function preview(
  video: FrameVideo,
  send: (bitmap: ImageBitmap) => void,
  aspect: () => number,
) {
  let busy = false,
    stopped = false;
  // Some WebKit versions allow play() but leave a detached muted clip at time zero.
  // Only step a stalled preview. Recording owns its own playback clock.
  let previousTime = video.currentTime;
  let lastProgress = performance.now();
  const watchdog = window.setInterval(() => {
    if (
      stopped ||
      busy ||
      document.hidden ||
      video.seeking ||
      !Number.isFinite(video.duration) ||
      !video.duration
    )
      return;
    if (video.currentTime !== previousTime) {
      previousTime = video.currentTime;
      lastProgress = performance.now();
    } else if (performance.now() - lastProgress > 800) {
      video.currentTime = (video.currentTime + 0.1) % video.duration;
      previousTime = video.currentTime;
    }
  }, 100);
  video.play().catch(() => {});
  const stop = everyFrame(video, () => {
    if (busy || stopped || document.hidden) return;
    busy = true;
    grab(video, PREVIEW_EDGE, aspect())
      .then((bitmap) => {
        if (stopped) {
          bitmap.close();
          busy = false;
        } else send(bitmap);
      })
      .catch(() => (busy = false));
  });
  return {
    done() {
      busy = false;
    },
    stop() {
      stopped = true;
      clearInterval(watchdog);
      stop();
    },
  };
}

const sources = new WeakMap<HTMLVideoElement, MediaElementAudioSourceNode>();
let audio: AudioContext | undefined;

function soundtrack(video: HTMLVideoElement) {
  try {
    audio ??= new AudioContext();
    let source = sources.get(video);
    if (!source) {
      source = audio.createMediaElementSource(video);
      sources.set(video, source);
    }
    const out = audio.createMediaStreamDestination();
    source.connect(out);
    audio.resume().catch(() => {});
    return {
      tracks: out.stream.getAudioTracks(),
      stop: () => source!.disconnect(out),
    };
  } catch {
    return { tracks: [], stop: () => {} };
  }
}

function container() {
  const types = [
    "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
    "video/mp4",
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm",
  ];
  return types.find((t) => MediaRecorder.isTypeSupported(t)) ?? "";
}

export function canRecord() {
  return (
    typeof MediaRecorder !== "undefined" &&
    "captureStream" in HTMLCanvasElement.prototype &&
    !!container()
  );
}

/**
 * Plays the video once in real time, runs every frame through the film look
 * and records the result with the original sound.
 */
export async function record(
  video: FrameVideo,
  render: (bitmap: ImageBitmap) => Promise<Frame>,
  progress: (fraction: number) => void,
  aspect = 0,
) {
  const { width, height } = framing(
    video.videoWidth,
    video.videoHeight,
    aspect,
    EXPORT_EDGE,
    true,
  );
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { alpha: false })!;
  const draw = async () => {
    put(ctx, await render(await grab(video, EXPORT_EDGE, aspect, true)));
  };
  video.pause();
  video.loop = false;
  video.currentTime = 0;
  await new Promise((r) => (video.onseeked = r));
  video.onseeked = null;
  await draw();

  const sound = soundtrack(video);
  const mimeType = container();
  const stream = canvas.captureStream(30);
  sound.tracks.forEach((t) => stream.addTrack(t));
  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond: 10_000_000,
  });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const finished = new Promise<void>((r) => (recorder.onstop = () => r()));

  let busy = false,
    failure: unknown;
  const stop = everyFrame(video, () => {
    progress(video.duration ? video.currentTime / video.duration : 0);
    if (busy) return;
    busy = true;
    draw()
      .catch((e) => (failure = e))
      .finally(() => (busy = false));
  });
  video.muted = false;
  recorder.start(1000);
  try {
    await video.play();
    await new Promise<void>((resolve, reject) => {
      video.onended = () => resolve();
      video.onerror = () => reject(Error("Playback failed"));
    });
    while (busy) await new Promise((r) => setTimeout(r, 16));
    if (failure) throw failure;
  } finally {
    stop();
    recorder.stop();
    sound.stop();
    stream.getTracks().forEach((t) => t.stop());
    video.onended = video.onerror = null;
    video.muted = true;
    video.loop = true;
    await finished;
    canvas.width = canvas.height = 1;
  }
  progress(1);
  const type = mimeType.split(";")[0];
  return {
    blob: new Blob(chunks, { type }),
    extension: type === "video/mp4" ? "mp4" : "webm",
  };
}

/** True when the browser can encode video frame by frame (WebCodecs). */
export const canEncode = () =>
  typeof VideoEncoder !== "undefined" && typeof VideoFrame !== "undefined";
