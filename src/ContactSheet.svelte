<script lang="ts">
  import { develop } from "./engine";
  /** Twelve looks on the user's own picture, side by side. */
  let {
    seeds,
    prints,
    current,
    saved,
    disabled = false,
    onpick,
  }: {
    seeds: number[];
    prints: Map<number, ImageData>;
    current?: number;
    saved: (seed: number) => boolean;
    disabled?: boolean;
    onpick: (seed: number) => void;
  } = $props();
  let root: HTMLDivElement;
  function print(canvas: HTMLCanvasElement, image?: ImageData) {
    const draw = (image?: ImageData) => {
      if (!image) return;
      canvas.width = image.width;
      canvas.height = image.height;
      canvas.getContext("2d")!.putImageData(image, 0, 0);
    };
    draw(image);
    return { update: draw };
  }
  // Keep the chosen frame in view on the phone's strip.
  $effect(() => {
    const frame = root.querySelector<HTMLElement>(`[data-seed="${current}"]`);
    if (!frame || root.scrollWidth <= root.clientWidth) return;
    root.scrollTo({
      left: frame.offsetLeft - (root.clientWidth - frame.offsetWidth) / 2,
      behavior: "smooth",
    });
  });
</script>

<div
  class="sheet-strip"
  role="group"
  aria-label="Contact sheet"
  bind:this={root}
>
  {#each seeds as seed, i (seed)}
    {@const look = develop(seed)}
    {@const image = prints.get(seed)}
    <button
      type="button"
      class="shot"
      data-seed={seed}
      aria-pressed={seed === current}
      aria-label="{look.name} {look.iso}"
      disabled={disabled || !image}
      onclick={() => onpick(seed)}
    >
      <span class="print" class:developed={!!image} style:--n={i}>
        <canvas use:print={image}></canvas>
        {#if saved(seed)}
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path
              d="M12 20.5 4.2 12.9a4.9 4.9 0 0 1 7-6.9l.8.8.8-.8a4.9 4.9 0 0 1 7 6.9Z"
            />
          </svg>
        {/if}
      </span>
      <span class="film">{look.name}</span>
    </button>
  {/each}
</div>
