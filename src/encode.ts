import { surface } from "./canvas";
import {
  ALL_FORMATS,
  BlobSource,
  BufferTarget,
  Conversion,
  Input,
  Mp4OutputFormat,
  Output,
  QUALITY_VERY_HIGH,
  WebMOutputFormat,
  canEncodeVideo,
} from "mediabunny";
import { ENCODE_EDGE, framing } from "./video";

/**
 * Frame-exact export: decodes every frame of the file, runs it through the
 * film look and encodes it, faster than real time where the device allows.
 * Keeps the sound. Cinema exports at 24 fps.
 */
export async function encode(
  file: File,
  render: (bitmap: ImageBitmap) => Promise<ImageData>,
  progress: (fraction: number) => void,
  aspect: number,
  fps?: number,
  signal?: { cancel?: () => void },
) {
  const input = new Input({
    source: new BlobSource(file),
    formats: ALL_FORMATS,
  });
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
    const mp4 = await canEncodeVideo("avc", { width, height });
    if (!mp4 && !(await canEncodeVideo("vp9", { width, height })))
      throw Error("No encoder");
    const output = new Output({
      format: mp4
        ? new Mp4OutputFormat({ fastStart: "in-memory" })
        : new WebMOutputFormat(),
      target: new BufferTarget(),
    });
    const conversion = await Conversion.init({
      input,
      output,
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
        frameRate: fps,
        codec: mp4 ? "avc" : "vp9",
        quality: QUALITY_VERY_HIGH,
        forceTranscode: true,
        allowTransformationMetadata: false,
        processedWidth: width,
        processedHeight: height,
        process: async (sample) => {
          const bitmap = await createImageBitmap(sample.toCanvasImageSource());
          const image = await render(bitmap);
          const canvas = surface(width, height);
          canvas.getContext("2d")!.putImageData(image, 0, 0);
          return canvas;
        },
      },
    });
    if (!conversion.isValid) throw Error("Can't convert this file");
    conversion.onProgress = (p) => progress(p);
    if (signal) signal.cancel = () => void conversion.cancel();
    await conversion.execute();
    const buffer = (output.target as BufferTarget).buffer!;
    progress(1);
    return {
      blob: new Blob([buffer], { type: mp4 ? "video/mp4" : "video/webm" }),
      extension: mp4 ? "mp4" : "webm",
    };
  } finally {
    input.dispose?.();
  }
}
