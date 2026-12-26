<script lang="ts">
  let { size = 28 }: { size?: number } = $props();
</script>

<svg
  class="spinner"
  width={size}
  height={size}
  viewBox="0 0 28 28"
  aria-hidden="true"
>
  {#each Array.from({ length: 8 }, (_, i) => i) as i (i)}
    <rect
      x="12.6"
      y="1.5"
      width="2.8"
      height="8"
      rx="1.4"
      fill="currentColor"
      opacity={0.18 + i * 0.11}
      transform="rotate({i * 45} 14 14)"
    />
  {/each}
</svg>
