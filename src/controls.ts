import type { Look } from "./engine";
export type CropPoint = { x: number; y: number };
export const center = (): CropPoint => ({ x: 0.5, y: 0.5 });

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
  panel.innerHTML = `<header><button>Cancel</button><strong>Crop</strong><button>Done</button></header>
    <div class="crop-stage"><img draggable="false" alt=""><div class="crop-window"></div></div>
    <footer><span>Drag to position the crop</span><button>Center</button></footer>`;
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
  function move(event: PointerEvent) {
    const box = stage.getBoundingClientRect();
    const dx = box.width - frame.offsetWidth,
      dy = box.height - frame.offsetHeight;
    point.x =
      dx > 1
        ? clamp((event.clientX - box.left - frame.offsetWidth / 2) / dx)
        : 0.5;
    point.y =
      dy > 1
        ? clamp((event.clientY - box.top - frame.offsetHeight / 2) / dy)
        : 0.5;
    draw();
  }
  stage.onpointerdown = (event) => {
    stage.setPointerCapture(event.pointerId);
    move(event);
  };
  stage.onpointermove = (event) => {
    if (stage.hasPointerCapture(event.pointerId)) move(event);
  };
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
export function pickFrame(
  current: string,
  apply: (frame: Look["frame"]) => void,
) {
  const panel = document.createElement("dialog");
  panel.className = "crop-editor film-choices";
  panel.setAttribute("aria-label", "Film border");
  panel.innerHTML =
    "<header><strong>Film border</strong><button>Cancel</button></header><section></section>";
  panel.querySelector("button")!.onclick = () => panel.close();
  for (const [id, title] of [
    ["clean", "None"],
    ["35mm", "35 mm"],
    ["120", "120 film"],
    ["instant", "Instant"],
  ] as const) {
    const button = document.createElement("button");
    button.setAttribute("aria-pressed", String(current === id));
    button.innerHTML = '<i class="film-' + id + '"></i>' + title;
    button.onclick = () => {
      panel.close();
      apply(id);
    };
    panel.querySelector("section")!.append(button);
  }
  panel.onclose = () => panel.remove();
  document.body.append(panel);
  panel.showModal();
}
