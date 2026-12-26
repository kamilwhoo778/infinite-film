import { surface, jpeg } from "./canvas";
import { paper } from "./layout";
import {
  DataTexture,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  ShaderMaterial,
  Texture,
  LinearFilter,
  WebGLRenderer,
  WebGLRenderTarget,
} from "three";
import { edge, dust } from "./textures";
import { blur, film, gather, vertex } from "./shaders";
import { expose, type Look } from "./engine";

function texture(bitmap: ImageBitmap) {
  const t = new Texture(bitmap);
  t.flipY = false;
  t.generateMipmaps = false;
  t.minFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}
const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 2);
camera.position.z = 1;
const material = new ShaderMaterial({
  vertexShader: vertex,
  fragmentShader: film,
});
const pass = (fragmentShader: string) =>
  new ShaderMaterial({
    vertexShader: vertex,
    fragmentShader,
    uniforms: { photo: { value: null }, texel: { value: [0, 0] } },
  });
const gathering = pass(gather),
  blurring = pass(blur);
const quad = new Mesh(new PlaneGeometry(2, 2), material);
const blank = new DataTexture(new Uint8Array(4), 1, 1);
blank.needsUpdate = true;
function target(w: number, h: number) {
  return new WebGLRenderTarget(w, h, {
    depthBuffer: false,
    stencilBuffer: false,
  });
}
/**
 * How light spreads in the lens and the film: two small blurred copies of the
 * whole picture, about 1% and 6% wide. Alpha holds the highlights on their own.
 */
class Glow {
  near = [target(1, 1), target(1, 1)];
  far = [target(1, 1), target(1, 1)];
  update(renderer: WebGLRenderer, photo: Texture) {
    const { width, height } = photo.image as ImageBitmap;
    const size = (edge: number) => {
      const s = edge / Math.min(width, height);
      return [
        Math.max(2, Math.round(width * s)),
        Math.max(2, Math.round(height * s)),
      ] as const;
    };
    const run = (
      material: ShaderMaterial,
      from: Texture,
      to: WebGLRenderTarget,
      x: number,
      y: number,
    ) => {
      material.uniforms.photo.value = from;
      material.uniforms.texel.value = [x, y];
      quad.material = material;
      renderer.setRenderTarget(to);
      renderer.render(quad, camera);
    };
    const [w, h] = size(256),
      [fw, fh] = size(64);
    this.near.forEach((t) => t.setSize(w, h));
    this.far.forEach((t) => t.setSize(fw, fh));
    const [a, b] = this.near,
      [c, d] = this.far;
    run(gathering, photo, a, 1 / w, 1 / h);
    run(blurring, a.texture, b, 1 / w, 0);
    run(blurring, b.texture, a, 0, 1 / h);
    run(blurring, a.texture, c, 1 / fw, 0);
    run(blurring, c.texture, d, 0, 1 / fh);
    run(blurring, d.texture, c, 1.6 / fw, 0);
    run(blurring, c.texture, d, 0, 1.6 / fh);
    renderer.setRenderTarget(null);
    quad.material = material;
  }
  get inputs() {
    return { near: this.near[0].texture, far: this.far[1].texture };
  }
  dispose() {
    [...this.near, ...this.far].forEach((t) => t.dispose());
  }
}
/** The user's hand on the recipe. Exposure in stops, warmth from -1 to 1. */
export type Tuning = {
  grain: number;
  damage: number;
  exposure: number;
  warmth: number;
};
export class Developer {
  private glow = new Glow();
  /** The picture the glow was made from; a new frame or photo makes a new one. */
  private lit?: Texture | ImageBitmap;
  private light(renderer: WebGLRenderer, photo: Texture) {
    if (this.lit === photo.image) return;
    this.lit = photo.image;
    this.glow.update(renderer, photo);
  }
  source: ImageBitmap;
  preview: Texture;
  layers: WebGLRenderTarget[];
  border?: Texture;
  paperTexture?: Texture;
  lastPaper?: Texture;
  frame: Look["frame"] = "clean";
  frameEnabled = true;
  layout() {
    return paper(
      this.source.width,
      this.source.height,
      this.frame,
      this.frameEnabled ? 1 : 0,
    );
  }
  aspect: number;
  private constructor(original: ImageBitmap, small: ImageBitmap) {
    this.source = original;
    this.preview = texture(small);
    this.aspect = original.width / original.height;
    this.layers = [
      target(small.width, small.height),
      target(small.width, small.height),
    ];
  }
  /** Shader inputs for the current look, reused for every video frame. */
  params: Record<string, unknown> = {};
  exportTarget?: WebGLRenderTarget;
  static async load(file: File | ImageBitmap, max: number) {
    const original = await createImageBitmap(file, {
      imageOrientation: "from-image",
    });
    const scale = Math.min(1, max / Math.max(original.width, original.height));
    const small = await createImageBitmap(original, {
      resizeWidth: Math.max(1, Math.round(original.width * scale)),
      resizeHeight: Math.max(1, Math.round(original.height * scale)),
      resizeQuality: "high",
    });
    return new Developer(original, small);
  }
  dispose() {
    this.source.close();
    this.preview.image.close();
    this.preview.dispose();
    this.paperTexture?.dispose();
    this.lastPaper?.dispose();
    this.border?.dispose();
    this.endExport();
    this.glow.dispose();
    this.zoomTarget?.dispose();
    this.thumbTarget?.dispose();
    this.layers.forEach((layer) => layer.dispose());
  }
  /** Swaps in the next video frame and re-bakes the current look on it. */
  update(renderer: WebGLRenderer, frame: ImageBitmap, jitter: number) {
    const previous = this.preview.image as ImageBitmap;
    if (previous.width !== frame.width || previous.height !== frame.height) {
      // GPU textures have a fixed size. After a format change the frames have a
      // new one, and uploading them into the old texture fails silently.
      this.preview.dispose();
      this.layers.forEach((layer) => layer.setSize(frame.width, frame.height));
      this.params = { ...this.params, res: [frame.width, frame.height] };
    }
    this.preview.image = frame;
    this.preview.needsUpdate = true;
    previous.close();
    this.light(renderer, this.preview);
    this.expose(renderer, this.layers[0], this.preview, {
      ...this.params,
      jitter,
    });
  }
  /** Renders one full-size video frame for export, top row first. */
  async renderFrame(
    renderer: WebGLRenderer,
    frame: ImageBitmap,
    strength: number,
    jitter: number,
  ) {
    const { width: w, height: h } = frame;
    this.exportTarget ??= target(w, h);
    this.exportTarget.setSize(w, h);
    const t = texture(frame);
    try {
      this.light(renderer, t);
      this.expose(renderer, this.exportTarget, t, {
        ...this.params,
        res: [w, h],
        jitter,
        strength,
        offset: [0, 1],
        span: [1, -1],
      });
      const pixels = new Uint8ClampedArray(w * h * 4);
      await renderer.readRenderTargetPixelsAsync(
        this.exportTarget,
        0,
        0,
        w,
        h,
        pixels,
      );
      return new ImageData(pixels, w, h);
    } finally {
      t.dispose();
      frame.close();
    }
  }
  exportTexture?: Texture;
  /**
   * Draws one export frame straight onto the renderer's own canvas. Nothing is
   * read back from the GPU and one texture is reused for the whole clip.
   */
  paintFrame(
    renderer: WebGLRenderer,
    frame: ImageBitmap,
    strength: number,
    jitter: number,
  ) {
    const { width: w, height: h } = frame;
    const canvas = renderer.domElement;
    if (canvas.width !== w || canvas.height !== h)
      renderer.setSize(w, h, false);
    try {
      if (!this.exportTexture) this.exportTexture = texture(frame);
      this.exportTexture.image = frame;
      this.exportTexture.needsUpdate = true;
      this.light(renderer, this.exportTexture);
      this.expose(renderer, null, this.exportTexture, {
        ...this.params,
        res: [w, h],
        jitter,
        strength,
      });
    } finally {
      frame.close();
    }
    return canvas;
  }
  /** Frees what an export needed. */
  endExport() {
    this.exportTexture?.dispose();
    this.exportTarget?.dispose();
    this.exportTexture = this.exportTarget = undefined;
  }
  private expose(
    renderer: WebGLRenderer,
    destination: WebGLRenderTarget | null,
    photo: Texture,
    params: Record<string, unknown>,
  ) {
    for (const [key, value] of Object.entries({
      ...params,
      ...this.glow.inputs,
      photo,
    })) {
      material.uniforms[key] = { value };
    }
    material.uniformsNeedUpdate = true;
    renderer.setRenderTarget(destination);
    renderer.render(quad, camera);
    renderer.setRenderTarget(null);
  }
  roll(renderer: WebGLRenderer, l: Look) {
    this.border?.dispose();
    this.border = dust(l, this.aspect);
    this.lastPaper?.dispose();
    this.lastPaper = this.paperTexture;
    this.setBorder(l);
    this.layers.reverse();
    this.look = l;
    this.params = this.recipe(l);
    this.light(renderer, this.preview);
    this.expose(renderer, this.layers[0], this.preview, this.params);
  }
  private thumbTarget?: WebGLRenderTarget;
  /** A small print of another look, for the contact sheet. No dust, same light. */
  async thumb(renderer: WebGLRenderer, l: Look, edge: number) {
    const scale = edge / Math.min(this.source.width, this.source.height);
    const w = Math.max(1, Math.round(this.source.width * scale)),
      h = Math.max(1, Math.round(this.source.height * scale));
    this.thumbTarget ??= target(w, h);
    this.thumbTarget.setSize(w, h);
    this.light(renderer, this.preview);
    this.expose(renderer, this.thumbTarget, this.preview, {
      ...this.recipe(l),
      border: blank,
      res: [w, h],
      // Coarser than life, or it would vanish at this size.
      grainDensity: Math.min(l.grainDensity, edge * 1.1),
      soft: l.soft * 0.5,
      scratch: 0,
      offset: [0, 1],
      span: [1, -1],
    });
    const pixels = new Uint8ClampedArray(w * h * 4);
    await renderer.readRenderTargetPixelsAsync(
      this.thumbTarget,
      0,
      0,
      w,
      h,
      pixels,
    );
    return new ImageData(pixels, w, h);
  }
  setBorder(l: Look) {
    this.frame =
      l.frame === "clean"
        ? (["35mm", "instant", "120"] as const)[l.seed % 3]
        : l.frame;
    this.paperTexture = edge(
      { ...l, frame: this.frame },
      this.source.width,
      this.source.height,
    );
  }
  /** User multipliers on top of the recipe: grain and damage (dust, scratches, leaks). */
  tuning: Tuning = { grain: 1, damage: 1, exposure: 0, warmth: 0 };
  look?: Look;
  /** Re-bakes the current look with new grain and damage amounts. */
  tune(renderer: WebGLRenderer, tuning: Tuning) {
    this.tuning = tuning;
    if (!this.look) return;
    this.params = this.recipe(this.look);
    this.light(renderer, this.preview);
    this.expose(renderer, this.layers[0], this.preview, this.params);
  }
  private recipe(l: Look): Record<string, unknown> {
    const { grain, damage, warmth } = this.tuning;
    const exposed = expose(l, this.tuning.exposure);
    return {
      ...l,
      ...exposed,
      warmth,
      grain: exposed.grain * grain,
      leak: l.leak * damage,
      burn: l.burn * damage,
      scratch: l.scratch * Math.min(1, damage),
      damage,
      border: this.border,
      // Output size in pixels, so grain is drawn at the right scale.
      res: [this.preview.image.width, this.preview.image.height],
      ratio: [Math.max(1, this.aspect), Math.max(1, 1 / this.aspect)],
      salt: (l.seed % 65536) / 107,
      strength: 1,
      offset: [0, 0],
      span: [1, 1],
      cropStart: [0, 0],
      cropSize: [1, 1],
      jitter: 0,
    };
  }
  /**
   * Renders one rectangle of the full-resolution photo, exactly as Save would.
   * Used for export tiles and for 100% zoom.
   */
  private async tileAt(
    renderer: WebGLRenderer,
    tile: WebGLRenderTarget,
    strength: number,
    x: number,
    y: number,
    tw: number,
    th: number,
  ) {
    const { width: w, height: h } = this.source;
    // Include the whole softening disc on all sides of the tile.
    const pad = Math.ceil(0.012 * Math.min(w, h)) + 2;
    const left = Math.max(x - pad, 0),
      top = Math.max(y - pad, 0);
    const cw = Math.min(w, x + tw + pad) - left,
      ch = Math.min(h, y + th + pad) - top;
    // Flatten EXIF orientation before cropping. Bitmap crop rectangles can
    // otherwise be interpreted in the encoded sensor coordinate system.
    const region = surface(cw, ch);
    const ctx = region.getContext("2d")!;
    ctx.drawImage(this.source, -left, -top);
    const part =
      "transferToImageBitmap" in region
        ? region.transferToImageBitmap()
        : await createImageBitmap(region);
    region.width = 1;
    region.height = 1;
    const t = texture(part);
    try {
      tile.setSize(tw, th);
      this.light(renderer, this.preview);
      this.expose(renderer, tile, t, {
        ...this.params,
        strength,
        res: [w, h],
        cropStart: [left / w, top / h],
        cropSize: [cw / w, ch / h],
        offset: [x / w, 1 - y / h],
        span: [tw / w, -th / h],
      });
      const pixels = new Uint8ClampedArray(tw * th * 4);
      await renderer.readRenderTargetPixelsAsync(tile, 0, 0, tw, th, pixels);
      return new ImageData(pixels, tw, th);
    } finally {
      t.dispose();
      part.close();
    }
  }
  /** A full-resolution crop for 100% zoom, clamped to the photo. */
  async region(
    renderer: WebGLRenderer,
    strength: number,
    cx: number,
    cy: number,
    rw: number,
    rh: number,
  ) {
    const { width: w, height: h } = this.source;
    const tw = Math.max(1, Math.min(w, Math.round(rw), 2048)),
      th = Math.max(1, Math.min(h, Math.round(rh), 2048));
    const x = Math.round(Math.max(0, Math.min(w - tw, cx - tw / 2))),
      y = Math.round(Math.max(0, Math.min(h - th, cy - th / 2)));
    this.zoomTarget ??= target(tw, th);
    const image = await this.tileAt(
      renderer,
      this.zoomTarget,
      strength,
      x,
      y,
      tw,
      th,
    );
    return { image, x, y };
  }
  zoomTarget?: WebGLRenderTarget;
  /** Renders the full photo in square tiles; smaller tiles mean shorter draws. */
  async save(renderer: WebGLRenderer, strength: number, side = 1536) {
    const { width: w, height: h } = this.source;
    const sheet = this.layout();
    const output = surface(sheet.width, sheet.height);
    const c = output.getContext("2d", { alpha: false });
    if (!c) throw Error("Insufficient memory");
    if (this.paperTexture && sheet.height > h)
      c.drawImage(this.paperTexture.image, 0, 0, sheet.width, sheet.height);
    const tile = target(Math.min(w, side), Math.min(h, side));
    try {
      for (let y = 0; y < h; y += side)
        for (let x = 0; x < w; x += side) {
          const tw = Math.min(side, w - x),
            th = Math.min(side, h - y);
          const image = await this.tileAt(
            renderer,
            tile,
            strength,
            x,
            y,
            tw,
            th,
          );
          c.putImageData(image, x + sheet.left, y + sheet.top);
        }
      return await jpeg(output);
    } finally {
      tile.dispose();
      output.width = output.height = 1;
    }
  }
}
