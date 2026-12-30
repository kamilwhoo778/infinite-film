export type CropPoint = { x: number; y: number };
export const center = (): CropPoint => ({ x: 0.5, y: 0.5 });

/**
 * Where the crop editor starts: the current position when the shape is already
 * chosen, otherwise the centre. Tapping a new shape applies this start at once.
 */
export const cropStart = (current: string, id: string, point: CropPoint) =>
  current === id ? point : center();

// Fractions of the available travel keep the crop independent of screen size.
export function cropEditor(
  file: File,
  aspect: number,
  start: CropPoint,
  apply: (point: CropPoint) => void,
) {
  const panel = document.createElement("dialog");
  panel.className = "crop-editor";
  panel.setAttribute("aria-label", "Position crop");
  panel.innerHTML = `<header><button class="plain">Cancel</button><h2>Crop</h2><button class="plain strong">Done</button></header>
    <div class="crop-stage"><img draggable="false" alt=""><div class="crop-window"></div></div>
    <footer><button class="plain">Reset</button></footer>`;
  const stage = panel.querySelector<HTMLElement>(".crop-stage")!;
  const frame = panel.querySelector<HTMLElement>(".crop-window")!;
  const picture = panel.querySelector("img")!;
  const [cancel, done, reset] = panel.querySelectorAll("button");
  let point = { ...start };
  const clamp = (n: number) => Math.min(1, Math.max(0, n));
  function draw() {
    const w = Math.min(stage.clientWidth, stage.clientHeight * aspect);
    const h = w / aspect;
    Object.assign(frame.style, {
      width: w + "px",
      height: h + "px",
      left: (stage.clientWidth - w) * point.x + "px",
      top: (stage.clientHeight - h) * point.y + "px",
    });
  }
  /** Where the drag began: the finger and the crop at that moment. */
  let from: { x: number; y: number; point: CropPoint } | undefined;
  function move(event: PointerEvent) {
    if (!from) return;
    const dx = stage.clientWidth - frame.offsetWidth,
      dy = stage.clientHeight - frame.offsetHeight;
    point = {
      x: dx > 1 ? clamp(from.point.x + (event.clientX - from.x) / dx) : 0.5,
      y: dy > 1 ? clamp(from.point.y + (event.clientY - from.y) / dy) : 0.5,
    };
    draw();
  }
  stage.onpointerdown = (event) => {
    stage.setPointerCapture(event.pointerId);
    from = { x: event.clientX, y: event.clientY, point };
  };
  stage.onpointermove = move;
  stage.onpointerup = stage.onpointercancel = () => (from = undefined);
  const observer = new ResizeObserver(draw);
  const url = URL.createObjectURL(file);
  cancel.onclick = () => panel.close();
  done.onclick = () => {
    panel.close();
    apply(point);
  };
  reset.onclick = () => {
    point = center();
    draw();
  };
  done.disabled = true;
  picture.onload = () => {
    done.disabled = false;
    draw();
  };
  picture.onerror = () => panel.close();
  panel.onclose = () => {
    observer.disconnect();
    URL.revokeObjectURL(url);
    panel.remove();
  };
  document.body.append(panel);
  panel.showModal();
  observer.observe(stage);
  picture.src = url;
}
