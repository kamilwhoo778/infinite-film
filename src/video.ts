/** Longest edge of the live video preview. Matches the worker's preview size. */
export const PREVIEW_EDGE = 960;
/** Longest edge of exported videos. Keeps real-time export smooth. */
export const EXPORT_EDGE = 1280;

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

export async function openVideo(file: File) {
  const video = document.createElement("video") as FrameVideo;
  video.muted = true;
  video.loop = true;
  video.playsInline = true;
  video.preload = "auto";
  video.src = URL.createObjectURL(file);
  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadeddata = () => resolve();
      video.onerror = () => reject(Error("Unsupported video"));
    });
    if (!video.videoWidth || !video.videoHeight) throw Error("No picture");
  } catch (e) {
    closeVideo(video);
    throw e;
  }
  return video;
}

export function closeVideo(video: HTMLVideoElement) {
  video.pause();
  URL.revokeObjectURL(video.src);
  video.removeAttribute("src");
  video.load();
}

/** Scales a video to fit a longest edge, keeping even dimensions for encoders. */
export function scaled(video: HTMLVideoElement, edge: number, even = false) {
  const { videoWidth: w, videoHeight: h } = video;
  const scale = Math.min(1, edge / Math.max(w, h));
  const round = (n: number) =>
    even ? Math.max(2, Math.round(n / 2) * 2) : Math.max(1, Math.round(n));
  return { width: round(w * scale), height: round(h * scale) };
}

export function grab(video: HTMLVideoElement, edge: number, even = false) {
  const { width, height } = scaled(video, edge, even);
  return createImageBitmap(video, {
    resizeWidth: width,
    resizeHeight: height,
    resizeQuality: "high",
  });
}

/** Calls `tick` once per decoded video frame, or once per display frame as a fallback. */
export function everyFrame(video: FrameVideo, tick: () => void) {
  let id = 0,
    stopped = false;
  const next = () => {
    if (stopped) return;
    tick();
    id = video.requestVideoFrameCallback
      ? video.requestVideoFrameCallback(next)
      : requestAnimationFrame(next);
  };
  id = video.requestVideoFrameCallback
    ? video.requestVideoFrameCallback(next)
    : requestAnimationFrame(next);
  return () => {
    stopped = true;
    if (video.cancelVideoFrameCallback) video.cancelVideoFrameCallback(id);
    else cancelAnimationFrame(id);
  };
}

/** Streams small frames to the worker, never more than one in flight. */
export function preview(
  video: FrameVideo,
  send: (bitmap: ImageBitmap) => void,
) {
  let busy = false,
    stopped = false;
  video.play().catch(() => {});
  const stop = everyFrame(video, () => {
    if (busy || stopped) return;
    busy = true;
    grab(video, PREVIEW_EDGE)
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
  render: (bitmap: ImageBitmap) => Promise<ImageData>,
  progress: (fraction: number) => void,
) {
  const { width, height } = scaled(video, EXPORT_EDGE, true);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { alpha: false })!;
  const draw = async () => {
    const image = await render(await grab(video, EXPORT_EDGE, true));
    ctx.putImageData(image, 0, 0);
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
  }
  progress(1);
  const type = mimeType.split(";")[0];
  return {
    blob: new Blob(chunks, { type }),
    extension: type === "video/mp4" ? "mp4" : "webm",
  };
}
