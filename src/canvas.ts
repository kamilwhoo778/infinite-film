/** Safari can expose OffscreenCanvas without a working worker WebGL context. */
export function surface(w: number, h: number) {
  if (typeof document === "undefined") return new OffscreenCanvas(w, h);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  return canvas;
}
export function jpeg(canvas: HTMLCanvasElement | OffscreenCanvas) {
  if ("convertToBlob" in canvas)
    return canvas.convertToBlob({ type: "image/jpeg", quality: 0.95 });
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(Error("JPEG encoding failed"))),
      "image/jpeg",
      0.95,
    ),
  );
}

/** Use Safari's image decoder for Files before passing them to WebGL. */
export async function decodePhoto(file: File) {
  if (typeof document === "undefined")
    return createImageBitmap(file, { imageOrientation: "from-image" });
  const image = new Image();
  const url = URL.createObjectURL(file);
  try {
    image.src = url;
    await image.decode();
    return await createImageBitmap(image);
  } finally {
    URL.revokeObjectURL(url);
  }
}
