<script lang="ts">
  import { saved, toggle } from "./favorites.svelte";
  import { code as shortCode, type Favorite } from "./favorites";
  import { dragged, ROW_SLOP, rowRelease } from "./swipe";
  let {
    current,
    onuse,
    prints,
    onopen,
  }: {
    current?: number;
    onuse: (favorite: Favorite) => void;
    /** Small prints of the saved looks on the open photo, by seed. */
    prints?: Map<number, ImageData>;
    onopen?: () => void;
  } = $props();
  function print(canvas: HTMLCanvasElement, image?: ImageData) {
    const draw = (image?: ImageData) => {
      if (!image) return;
      canvas.width = image.width;
      canvas.height = image.height;
      canvas.getContext("2d")?.putImageData(image, 0, 0);
    };
    draw(image);
    return { update: draw };
  }
  /** Where the last press on a row started: a drag there is not a click. */
  let pressed: { x: number; y: number } | undefined;
  let dialog = $state<HTMLDialogElement>()!;
  let editing = $state(false);
  function use(favorite: Favorite) {
    dialog.close();
    onuse(favorite);
  }
  const detail = (f: Favorite) =>
    [
      shortCode(f.seed),
      f.opacity + "%",
      f.frame && "Border",
      f.format && f.format !== "original" && f.format.replace(/^c/, "C"),
    ]
      .filter(Boolean)
      .join(" · ");
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  /**
   * Swipe a row left to show Delete, as in iOS lists. Touch only: a mouse
   * and the keyboard use Edit. The row follows the finger, then settles open
   * (past 40 px) or closed.
   */
  let swiped = $state<number>(),
    from = $state<{ x: number; y: number; seed: number }>(),
    shift = $state(0);
  function rowDown(e: PointerEvent, seed: number) {
    pressed = { x: e.clientX, y: e.clientY };
    if (editing || e.pointerType === "mouse") return;
    from = { x: e.clientX, y: e.clientY, seed };
    shift = 0;
  }
  function rowMove(e: PointerEvent) {
    if (!from) return;
    const dx = e.clientX - from.x;
    if (Math.abs(e.clientY - from.y) > Math.abs(dx)) return;
    // Once it is a drag, keep the finger's events even outside the row. Not
    // on pointerdown: a captured tap would no longer click the row's buttons.
    const row = e.currentTarget as Element;
    if (Math.abs(dx) >= ROW_SLOP && !row.hasPointerCapture(e.pointerId))
      row.setPointerCapture(e.pointerId);
    const base = swiped === from.seed ? -80 : 0;
    shift = Math.max(-96, Math.min(0, base + dx));
  }
  function rowUp(e: PointerEvent) {
    if (!from) return;
    const dx = e.clientX - from.x;
    swiped = rowRelease(dx, shift, from.seed, swiped);
    from = undefined;
    shift = 0;
  }
  /**
   * The count settles from 0.9 to full size in 200 ms so a hearted look is
   * seen landing here. Reduced motion: the number just changes.
   */
  // Svelte passes the element; the scale needs none of it.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  function settle(_node: Element) {
    return {
      duration: motion.matches ? 0 : 200,
      css: (t: number) => `transform: scale(${0.9 + 0.1 * t})`,
    };
  }
</script>

{#if saved.list.length}
  <button
    class="bar-button trailing"
    aria-haspopup="dialog"
    aria-label="Saved looks, {saved.list.length}"
    onclick={() => {
      editing = false;
      swiped = undefined;
      dialog.showModal();
      onopen?.();
    }}
  >
    <svg class="icon" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="currentColor"
        d="M12 20.5 4.2 12.9a4.9 4.9 0 0 1 7-6.9l.8.8.8-.8a4.9 4.9 0 0 1 7 6.9Z"
      />
    </svg>
    <span class="label">Saved</span>
    {#key saved.list.length}
      <span class="count" in:settle>{saved.list.length}</span>
    {/key}
  </button>
  <dialog
    class="sheet"
    bind:this={dialog}
    aria-labelledby="saved-title"
    onclick={(e) => {
      if (e.target === dialog) dialog.close();
    }}
  >
    <div class="sheet-body">
      <header>
        <button class="plain" onclick={() => (editing = !editing)}>
          {editing ? "Done" : "Edit"}
        </button>
        <h2 id="saved-title">Saved Looks</h2>
        <button
          class="plain strong"
          style:visibility={editing ? "hidden" : undefined}
          onclick={() => dialog.close()}
        >
          Done
        </button>
      </header>
      <ul class="list">
        {#each saved.list as favorite (favorite.seed)}
          <li
            class="row-swipe"
            onpointerdown={(e) => rowDown(e, favorite.seed)}
            onpointermove={rowMove}
            onpointerup={rowUp}
            onpointercancel={() => {
              from = undefined;
              shift = 0;
            }}
          >
            {#if swiped === favorite.seed || (from?.seed === favorite.seed && shift < 0)}
              <button
                class="swipe-delete"
                aria-label="Delete {favorite.name}"
                onclick={() => {
                  swiped = undefined;
                  toggle(favorite);
                }}
              >
                Delete
              </button>
            {/if}
            {#if editing}
              <button
                class="remove"
                aria-label="Remove {favorite.name}"
                onclick={() => toggle(favorite)}
              >
                <svg
                  width="22"
                  height="22"
                  viewBox="0 0 22 22"
                  aria-hidden="true"
                >
                  <circle cx="11" cy="11" r="11" fill="var(--red)" />
                  <path
                    d="M6 11h10"
                    stroke="#fff"
                    stroke-width="2"
                    stroke-linecap="round"
                  />
                </svg>
              </button>
            {/if}
            <button
              class="use"
              class:dragging={from?.seed === favorite.seed}
              style:clip-path={from?.seed === favorite.seed && shift
                ? `inset(0 ${-shift}px 0 0)`
                : swiped === favorite.seed
                  ? "inset(0 80px 0 0)"
                  : undefined}
              disabled={editing}
              aria-current={favorite.seed === current}
              onclick={(e) => {
                const at = pressed;
                pressed = undefined;
                // A mouse drag ends in a click here; it must not use the look.
                if (
                  e.detail &&
                  at &&
                  dragged(e.clientX - at.x, e.clientY - at.y)
                )
                  return;
                if (swiped !== undefined) swiped = undefined;
                else use(favorite);
              }}
            >
              <canvas
                class="thumb"
                aria-hidden="true"
                use:print={prints?.get(favorite.seed)}
              ></canvas>
              <span class="names">
                <span>{favorite.name}</span>
                <small>{detail(favorite)}</small>
              </span>
              {#if favorite.seed === current}
                <svg class="icon" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M5 12.5 10 17.5 19.5 7" />
                </svg>
              {/if}
            </button>
          </li>
        {/each}
      </ul>
      <p class="footnote">
        {saved.error || "Saved looks stay on this device."}
      </p>
    </div>
  </dialog>
{/if}

<style>
  .row-swipe {
    position: relative;
    overflow: hidden;
    touch-action: pan-y;
  }
  .row-swipe .use {
    position: relative;
    z-index: 1;
    background: var(--surface);
    /*
     * Delete is uncovered from the right, so the look's name stays readable.
     * Settles open or closed after the finger lifts: shows the row's state.
     */
    clip-path: inset(0 0 0 0);
    transition: clip-path 200ms cubic-bezier(0.2, 0.9, 0.3, 1);
  }
  .thumb {
    flex: none;
    width: 44px;
    height: 44px;
    margin-right: 12px;
    border-radius: 8px;
    object-fit: cover;
    background: var(--gray2);
  }
  .use .names {
    flex: 1;
    min-width: 0;
  }
  .row-swipe .use.dragging {
    transition: none;
  }
  .swipe-delete {
    position: absolute;
    inset: 0 0 0 auto;
    width: 80px;
    background: var(--red);
    color: #fff;
    font-size: 17px;
    font-weight: 600;
  }
  @media (prefers-reduced-motion: reduce) {
    .row-swipe .use {
      transition: none;
    }
  }
  .count {
    display: inline-block;
    min-width: 1ch;
    font-variant-numeric: tabular-nums;
  }
</style>
