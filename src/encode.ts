import { surface } from "./canvas";
import {
  ALL_FORMATS,
  BlobSource,
  Conversion,
  Input,
  Mp4OutputFormat,
  Output,
  StreamTarget,
  Quality,
  WebMOutputFormat,
  canEncodeVideo,
} from "mediabunny";
import { scratch } from "./scratch";
import { bitrate, steady } from "./rate";
import { ENCODE_EDGE, framing, put, type Frame } from "./video";

/**
 * Frame-exact export: decodes every frame of the file, runs it through the
 * film look and encodes it, faster than real time where the device allows.
 * Keeps the sound. Cinema exports at 24 fps.
 *
 * Memory stays flat however long the clip is: one canvas is reused for every
 * frame, and the finished file is written out piece by piece.
 */
export async function encode(
  file: File,
  render: (bitmap: ImageBitmap) => Promise<Frame>,
  progress: (fraction: number) => void,
  aspect: number,
  fps?: number,
  signal?: { cancel?: () => void },
) {
  const input = new Input({
    source: new BlobSource(file),
    formats: ALL_FORMATS,
  });
  const file_ = await scratch();
  let canvas: ReturnType<typeof surface> | undefined;
  let done = false;
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) throw Error("No video track");
    const { crop, width, height } = framing(
      track.displayWidth,
      track.displayHeight,
      aspect,
      ENCODE_EDGE,
      true,
    );
    // Without a frame rate the encoder overshoots its bitrate many times over.
    const { averagePacketRate } = await track.computePacketStats(120);
    const rate = fps ?? steady(averagePacketRate);
    const mp4 = await canEncodeVideo("avc", { width, height });
    if (!mp4 && !(await canEncodeVideo("vp9", { width, height })))
      throw Error("No encoder");
    const output = new Output({
      format: mp4
        ? new Mp4OutputFormat({ fastStart: false })
        : new WebMOutputFormat(),
      target: new StreamTarget(file_.writable, {
        chunked: true,
        chunkSize: 4 * 1024 * 1024,
      }),
    });
    canvas = surface(width, height);
    const ctx = canvas.getContext("2d", {
      alpha: false,
    }) as CanvasRenderingContext2D;
    const sheet = canvas;
    const conversion = await Conversion.init({
      input,
      output,
      // iPhone clips carry extra spatial-audio and metadata tracks.
      tracks: "primary",
      showWarnings: false,
      video: {
        crop: {
          left: crop.x,
          top: crop.y,
          width: crop.width,
          height: crop.height,
        },
        width,
        height,
        fit: "fill",
        frameRate: rate,
        codec: mp4 ? "avc" : "vp9",
        quality: new Quality({ bitrate: bitrate(width, height, rate) }),
        forceTranscode: true,
        allowTransformationMetadata: false,
        processedWidth: width,
        processedHeight: height,
        process: async (sample) => {
          const bitmap = await createImageBitmap(sample.toCanvasImageSource());
          put(ctx, await render(bitmap));
          // The encoder copies the canvas before it asks for the next frame.
          return sheet;
        },
      },
    });
    if (!conversion.isValid) throw Error("Can't convert this file");
    conversion.onProgress = (p) => progress(p);
    if (signal) signal.cancel = () => void conversion.cancel();
    await conversion.execute();
    const blob = await file_.finish(mp4 ? "video/mp4" : "video/webm");
    if (!blob.size) throw Error("Empty file");
    done = true;
    progress(1);
    return {
      blob,
      extension: mp4 ? "mp4" : "webm",
    };
  } finally {
    // Safari keeps a canvas's memory until it is shrunk.
    if (canvas) canvas.width = canvas.height = 1;
    if (!done) await file_.discard();
    input.dispose?.();
  }
}
