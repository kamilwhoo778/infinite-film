import { fit } from "./layout";
import {
  DirectionalLight,
  HemisphereLight,
  Mesh,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  WebGLRenderer,
  Group,
} from "three";
import { decodePhoto } from "./canvas";
import { Developer, type Tuning } from "./developer";
import { describe, develop, type Look } from "./engine";
import { vertex, surface } from "./shaders";
import { cropRect } from "./crop";
import { readExif, withExif } from "./exif";

/** Why something failed, so the editor can say what to do about it. */
export type Reason = "decode" | "size" | "render";
const because = (reason: Reason, cause?: unknown) =>
  Object.assign(Error(reason, { cause }), { reason });

export function createRenderer(
  post: (data: unknown, options?: StructuredSerializeOptions) => void,
) {
  let disposed = false,
    point = { x: 0.5, y: 0.5 },
    style: Look["frame"] | undefined;
  let renderer: WebGLRenderer;
  const scene = new Scene();
  const camera = new PerspectiveCamera(25, 1, 0.1, 80);
  camera.position.z = 14;
  const height = 28 * Math.tan((25 * Math.PI) / 360);
  let width = height;
  const windowLight = new DirectionalLight(0xfff8ea, 2.38);
  windowLight.position.set(-4, 6, 5);
  const kicker = new DirectionalLight(0xfff9f3, 3.8);
  kicker.position.set(3, 3, -4);
  const fill = new DirectionalLight(0xffffff, 0.82);
  fill.position.set(4, 1, 3);

  const unit = new PlaneGeometry(1, 1);
  const shade = new Mesh(
    unit,
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: vertex,
      uniforms: { kind: { value: 0 }, opacity: { value: 1 } },
      fragmentShader: `
varying vec2 v;
uniform float kind,opacity;
void main(){
 vec2 d=v-.5;
 float a=exp(-dot(d,d)*19.)*.19+exp(-dot(d,d)*70.)*.125;
 if(kind>.5){
   vec2 rim=max(abs(d)-.399,0.);
   a=exp(-dot(rim,rim)*810.)*.19;
 }
 gl_FragColor=vec4(.074,.042,.022,a*opacity);
}`,
    }),
  );
  shade.position.z = -2;
  const strip = new Group();
  function frame() {
    const mesh = new Mesh(
      unit,
      new ShaderMaterial({
        vertexShader: vertex,
        fragmentShader: surface,
        uniforms: Object.fromEntries(
          [
            "photo",
            "current",
            "previous",
            "strength",
            "blend",
            "blur",
            "shine",
            "flash",
            "density",
            "strip",
            "drift",
            "gate",
            "inset",
            "paperMap",
            "travel",
            "time",
            "alive",
          ].map((k) => [k, { value: 0 }]),
        ),
      }),
    );
    strip.add(mesh);
    return mesh;
  }
  const print = frame(),
    old = frame();
  scene.add(
    strip,
    shade,
    windowLight,
    kicker,
    fill,
    new HemisphereLight(0xfffaf3, 0xe9ddd2, 1.15),
  );
  let film: Developer | undefined, look: Look;
  let flat = false,
    running = false,
    paused = false,
    locked = false;
  let slowGPU = false,
    frameCount = 0,
    frameTime = 0;
  /** The GPU took the context away; wait for it to come back and rebuild. */
  let lost = false,
    losses = 0,
    lostTimer: ReturnType<typeof setTimeout> | undefined;
  let motion = "idle",
    start = 0,
    tx = 0,
    ty = 0,
    rx = 0,
    ry = 0,
    amount = 1,
    opacity = 1,
    last = 0;
  const clamp = (n: number) => Math.max(0, Math.min(1, n));
  const out = (t: number) => 1 - (1 - clamp(t)) ** 3;
  const smooth = (t: number) => clamp(t) ** 2 * (3 - 2 * clamp(t));
  let seed = crypto.getRandomValues(new Uint32Array(1))[0];
  let framePreference: boolean | undefined;
  /** The full, upright photo or first video frame. Formats are cut from it. */
  let master: ImageBitmap | undefined,
    exif: Uint8Array | undefined,
    isVideo = false,
    aspect = 0,
    tuning: Tuning = { grain: 1, damage: 1, exposure: 0, warmth: 0 };
  /** Builds the developer for the current format from the master image. */
  async function develop_(seed?: number, first = false) {
    if (!master) return;
    const r = cropRect(master.width, master.height, aspect, point);
    const part =
      r.width === master.width && r.height === master.height
        ? master
        : await createImageBitmap(master, r.x, r.y, r.width, r.height);
    try {
      const next = await Developer.load(
        part,
        isVideo
          ? 960
          : flat
            ? 1120
            : Math.min(
                2048,
                Math.max(
                  1200,
                  renderer.domElement.width,
                  renderer.domElement.height,
                ),
              ),
      );
      if (disposed) {
        next.dispose();
        return;
      }
      next.tuning = { ...tuning };
      film?.dispose();
      film = next;
      advance(first, seed);
    } finally {
      if (part !== master) part.close();
    }
  }
  /** Grain offset that moves with every video frame, so the grain dances. */
  let view: { w: number; h: number } | undefined;
  let sheet = 0;
  let jitter = 0,
    exporting = false,
    queue: Promise<void> = Promise.resolve();
  function advance(first = false, fixed?: number) {
    if (!film) return;
    const prev = look;
    if (fixed !== undefined) {
      // Replay a saved look exactly; later rolls continue from its seed.
      seed = fixed >>> 0;
      look = develop(seed);
    } else
      do {
        seed = (seed + 0x9e3779b9) >>> 0;
        look = develop(seed);
      } while (prev && prev.family === look.family);
    film.roll(renderer, style ? { ...look, frame: style } : look);
    film.frameEnabled = framePreference ?? look.frame !== "clean";
    start = performance.now();
    motion = first ? "load" : "advance";
    post({
      type: "ready",
      first,
      name: look.name + " " + look.iso,
      about: describe(look),
      code: look.code,
      seed: look.seed,
      width: film.source.width,
      height: film.source.height,
      frame: film.frame,
      frameEnabled: film.frameEnabled,
    });
    request();
  }
  function request() {
    if (
      disposed ||
      lost ||
      running ||
      paused ||
      exporting ||
      !renderer ||
      !film
    )
      return;
    running = true;
    if (typeof requestAnimationFrame === "function")
      requestAnimationFrame(draw);
    else setTimeout(() => draw(performance.now()), 16);
  }
  function draw(now: number) {
    running = false;
    if (disposed || lost || paused || exporting) return;
    const dt = Math.max(1, Math.min(80, now - last));
    last = now;
    // Measure sustained presentation cost instead of fingerprinting the GPU.
    if (!flat && !locked && motion === "idle" && now > 1400) {
      frameTime += dt;
      if (++frameCount === 40) {
        if (frameTime / frameCount > 40) {
          slowGPU = flat = true;
          post({ type: "slow" });
        }
        frameTime = frameCount = 0;
      }
    }
    const time = now / 1000,
      elapsed = Math.max(0, now - start);
    // The preview shows exactly what Save produces: no tilt, light sweep, moving
    // grain or film-strip effects. New looks crossfade in.
    const still = true;
    const t = clamp(elapsed / (still ? 200 : motion === "save" ? 550 : 600));
    const loading = motion === "load",
      rolling = motion === "advance",
      saving = motion === "save";
    const lift = saving ? Math.sin(Math.PI * t) ** 2 : 0;
    const ease = 1 - Math.exp(-dt / 52);
    rx += (tx - rx) * ease;
    ry += (ty - ry) * ease;
    opacity += (amount - opacity) * (1 - Math.exp(-dt / 35));
    if (Math.abs(amount - opacity) < 0.001) opacity = amount;
    const sway = still ? 0 : Math.sin(time * 0.43);
    windowLight.position.x = -4 + sway * 0.68;
    const k = Math.min(1.09, width / 6.92);
    strip.visible = !!film;
    if (!film) {
      shade.scale.set(5.45 * k, 0.78 * k, 1);
      shade.position.set(-0.42 * k, -2.62 * k, -2);
      shade.material.uniforms.kind.value = 0;
      shade.material.uniforms.opacity.value = 0;
    } else {
      const layout = film.layout();
      const { width: w, height: h } = fit(width, height, layout.aspect);
      const u = rolling
        ? smooth(elapsed / 240)
        : loading
          ? smooth(elapsed / 450)
          : 1;
      const speed = rolling ? Math.sin(u * Math.PI) : 0;
      const unfold = still || !loading ? 1 : 0.45 + 0.55 * u;
      strip.scale.set(w * unfold, h * unfold, 1);
      strip.rotation.set(
        still ? 0 : -ry * 0.069,
        still ? 0 : rx * 0.069,
        still ? 0 : lift * 0.025,
      );
      strip.position.set(0, still ? 0 : lift * 0.13, still ? 0 : lift * 0.67);
      // Check the projected corners at the current tilt and print lift.
      // The camera is centred on the Z axis. Fit before perspective division.
      strip.updateMatrix();
      const m = strip.matrix.elements;
      let scale = 1;
      for (const i of [-0.5, 0.5])
        for (const j of [-0.5, 0.5]) {
          const z = (m[2] * i + m[6] * j) / camera.position.z;
          const x = Math.abs(m[0] * i + m[4] * j);
          const y = Math.abs(m[1] * i + m[5] * j);
          scale = Math.min(
            scale,
            (1 - m[14] / camera.position.z) /
              Math.max(
                0.001,
                z + x / (width * 0.49),
                z + y / (height * 0.49 - Math.abs(m[13])),
              ),
          );
        }
      strip.scale.multiplyScalar(scale);
      shade.material.uniforms.kind.value = 1;
      shade.material.uniforms.opacity.value = still
        ? 0
        : loading
          ? u
          : 1 - lift * 0.38;
      shade.position.set(0, -0.073 - lift * 0.18, -1.7);
      shade.scale.set(w * (1.322 + 0.1 * lift), h * (1.322 + 0.1 * lift), 1);
      const shift = still ? 0 : (1 - u) * (loading ? 0.5 : 1.018);
      old.visible = !still && rolling && u < 1;
      for (const mesh of [print, old]) {
        if (!mesh.visible) continue;
        const fresh = mesh === print;
        mesh.position.x = shift - (fresh ? 0 : 1.018);
        const values = {
          gate: still || saving || motion === "idle" ? 0 : 1,
          time,
          alive: 0,
          travel: mesh.position.x,
          inset: layout.inset,
          paperMap: fresh ? film.paperTexture : film.lastPaper,
          photo: film.preview,
          current: film.layers[fresh ? 0 : 1].texture,
          previous: film.layers[1].texture,
          strength: opacity * (still && loading ? t : 1),
          blend: still && rolling ? t : 1,
          blur: still ? 0 : 0.012 * speed,
          strip: still
            ? 0
            : Math.max(speed, loading ? 1 - smooth((u - 0.35) / 0.65) : 0),
          shine: still ? 0 : 0.015 + Math.abs(rx) * 0.04,
          drift: 0.79 + rx * 0.77 + ry * 0.25 + 0.28 * Math.sin(time * 0.21),
          flash:
            still || !fresh || saving || motion === "idle"
              ? 0
              : 0.24 * Math.exp(-(((elapsed - 208) / 48) ** 2)),
          density:
            !still && fresh && (loading || rolling)
              ? out((elapsed - 200) / 400)
              : 1,
        };
        for (const [key, val] of Object.entries(values))
          mesh.material.uniforms[key].value = val;
      }
    }
    renderer.render(scene, camera);
    if (t >= 1) motion = "idle";
    if (motion !== "idle" || Math.abs(opacity - amount) > 0.001) request();
  }

  async function save() {
    if (!film || !look || locked) return;
    locked = true;
    motion = "save";
    start = performance.now();
    request();
    const filename =
      look.name.toLowerCase() + "-" + look.iso + "_" + look.code + ".jpg";
    try {
      let blob = await film.save(renderer, amount, flat ? 1024 : 1536);
      if (exif)
        blob = new Blob([withExif(await blob.arrayBuffer(), exif)], {
          type: "image/jpeg",
        });
      post({ type: "download", blob, filename });
    } finally {
      locked = false;
      request();
    }
  }

  /**
   * Safari drops the WebGL context under memory pressure or when one draw takes
   * too long. The browser gives it back if asked, so wait for that, unless the
   * page is hidden, where Safari holds it back until the tab is visible again.
   */
  function arm() {
    clearTimeout(lostTimer);
    if (!lost || paused) return;
    lostTimer = setTimeout(() => {
      if (lost && !disposed) post({ type: "fatal" });
    }, 6000);
  }
  function onLost(event: Event) {
    event.preventDefault();
    if (disposed) return;
    lost = true;
    sheet = -1;
    if (++losses > 3) {
      post({ type: "fatal" });
      return;
    }
    arm();
  }
  async function onRestored() {
    if (disposed || !lost) return;
    clearTimeout(lostTimer);
    lost = false;
    // Everything on the GPU is gone. Rebuild it at the lighter tier, which
    // needs less memory and shorter draws, so the loss does not repeat.
    slowGPU = flat = true;
    post({ type: "slow" });
    queue = Promise.resolve();
    while (locked && !disposed) await new Promise((r) => setTimeout(r, 50));
    if (disposed || lost) return;
    if (master) {
      locked = true;
      try {
        await develop_(look?.seed);
      } finally {
        locked = false;
      }
    }
    post({ type: "restored" });
    request();
  }

  const receive = async ({ data: d }: MessageEvent) => {
    // Without a context there is nothing to draw on. The editor already knows.
    if (!renderer && d.type !== "init") return;
    try {
      switch (d.type) {
        case "init": {
          const context = d.canvas.getContext("webgl2", {
            alpha: true,
            antialias: typeof document === "undefined",
            premultipliedAlpha: true,
            preserveDrawingBuffer: typeof document !== "undefined",
          });
          if (!context) {
            post({ type: "fatal", unsupported: true });
            return;
          }
          renderer = new WebGLRenderer({
            canvas: d.canvas,
            context,
            alpha: true,
            antialias: typeof document === "undefined",
          });
          renderer.setClearColor(0, 0);
          d.canvas.addEventListener("webglcontextlost", onLost);
          d.canvas.addEventListener("webglcontextrestored", () => {
            onRestored().catch(() => post({ type: "fatal" }));
          });
          break;
        }
        case "resize":
          flat = slowGPU || d.flat;
          width = (height * d.w) / d.h;
          camera.aspect = d.w / d.h;
          camera.updateProjectionMatrix();
          view = { w: d.w, h: d.h };
          // An export borrows the canvas at the video's size.
          if (exporting) break;
          if (
            renderer.domElement.width !== d.w ||
            renderer.domElement.height !== d.h
          )
            renderer.setSize(d.w, d.h, false);
          request();
          break;
        case "visible":
          paused = !d.value;
          arm();
          request();
          break;
        case "tilt":
          if (!flat) {
            tx = d.x;
            ty = d.y;
            request();
          }
          break;
        case "frame":
          framePreference = Boolean(d.enabled);
          style = d.style;
          if (film && style) {
            film.paperTexture?.dispose();
            film.setBorder({ ...look, frame: style });
          }
          if (film) film.frameEnabled = framePreference;
          request();
          break;
        case "opacity":
          amount = d.value / 100;
          request();
          break;
        case "load": {
          if (locked || exporting) {
            d.bitmap?.close();
            return;
          }
          locked = true;
          try {
            const file: File | undefined = d.file;
            const image: ImageBitmap = d.bitmap
              ? d.bitmap
              : await decodePhoto(file!).catch((e) => {
                  throw because("decode", e);
                });
            if (disposed) {
              image.close();
              return;
            }
            let data: Uint8Array | undefined;
            if (file && /jpe?g/i.test(file.type))
              data = readExif(
                await file.arrayBuffer().catch(() => new ArrayBuffer(0)),
              );
            const before = { master, point, exif, isVideo };
            master = image;
            point = { x: 0.5, y: 0.5 };
            exif = data;
            isVideo = !!d.bitmap;
            try {
              await develop_(
                typeof d.seed === "number" ? d.seed : undefined,
                true,
              );
            } catch (e) {
              // The picture that was open stays open.
              image.close();
              ({ master, point, exif, isVideo } = before);
              throw because("render", e);
            }
            before.master?.close();
          } finally {
            locked = false;
            request();
          }
          break;
        }
        case "format": {
          point = d.point ?? { x: 0.5, y: 0.5 };
          aspect = Number(d.aspect) || 0;
          if (!master || locked) break;
          locked = true;
          try {
            await develop_(d.seed ?? look?.seed);
          } finally {
            locked = false;
            request();
          }
          break;
        }
        case "tune":
          tuning = {
            grain: Math.max(0, Math.min(2, Number(d.grain))),
            damage: Math.max(0, Math.min(2, Number(d.damage))),
            exposure: Math.max(-2, Math.min(2, Number(d.exposure) || 0)),
            warmth: Math.max(-1, Math.min(1, Number(d.warmth) || 0)),
          };
          if (film && !locked) {
            film.tune(renderer, { ...tuning });
            request();
          }
          break;
        case "videoFrame":
          // Live video preview: bake the current look on the newest frame.
          try {
            if (film && !locked && isVideo) {
              jitter = (jitter + 37.13) % 997;
              film.update(renderer, d.bitmap, jitter);
              request();
            } else d.bitmap.close();
          } finally {
            post({ type: "frameDone" });
          }
          break;
        case "exportStart":
          exporting = locked = true;
          break;
        case "exportEnd":
          exporting = locked = false;
          film?.endExport();
          if (view) renderer.setSize(view.w, view.h, false);
          request();
          break;
        case "exportFrame": {
          // Frames arrive faster than they render; finish them strictly in order.
          const id = d.id;
          queue = queue.then(async () => {
            if (!film || !exporting) {
              d.bitmap.close();
              post({ type: "exported", id, failed: true });
              return;
            }
            try {
              jitter = (jitter + 37.13) % 997;
              if (typeof document !== "undefined") {
                post({
                  type: "exported",
                  id,
                  image: film.paintFrame(renderer, d.bitmap, amount, jitter),
                });
                return;
              }
              const image = await film.renderFrame(
                renderer,
                d.bitmap,
                amount,
                jitter,
              );
              post(
                { type: "exported", id, image },
                { transfer: [image.data.buffer] },
              );
            } catch {
              post({ type: "exported", id, failed: true });
            }
          });
          break;
        }
        case "zoom": {
          // 100% view: render the requested rectangle at full resolution.
          const id = d.id;
          queue = queue.then(async () => {
            if (!film || exporting) {
              post({ type: "zoomed", id, failed: true });
              return;
            }
            try {
              const { image, x, y } = await film.region(
                renderer,
                amount,
                d.x,
                d.y,
                d.w,
                d.h,
              );
              post(
                { type: "zoomed", id, image, x, y },
                { transfer: [image.data.buffer] },
              );
            } catch {
              post({ type: "zoomed", id, failed: true });
            }
          });
          break;
        }
        case "sheet": {
          // Small prints of every look on the contact sheet, one by one.
          sheet = d.id;
          const next = [...d.seeds] as number[];
          const work = async () => {
            const seed = next.shift();
            if (seed === undefined || sheet !== d.id || exporting || !film)
              return;
            const image = await film.thumb(renderer, develop(seed), d.edge);
            if (sheet !== d.id) return;
            post(
              { type: "print", id: d.id, seed, image },
              { transfer: [image.data.buffer] },
            );
            // Let zoom and the live picture in between.
            queue = queue.then(work).catch(() => {});
          };
          queue = queue.then(work).catch(() => {});
          break;
        }
        case "roll":
          if (!locked) advance();
          break;
        case "apply":
          if (!locked && typeof d.seed === "number") advance(false, d.seed);
          break;
        case "save":
          await save();
      }
    } catch (e) {
      post({
        type: "error",
        action: d.type,
        reason: (e as { reason?: Reason }).reason ?? "render",
        detail: String(e),
      });
    }
  };

  return {
    receive,
    dispose() {
      disposed = true;
      clearTimeout(lostTimer);
      master?.close();
      film?.dispose();
      renderer?.dispose();
      renderer?.forceContextLoss();
    },
  };
}
