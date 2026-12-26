<script lang="ts" generics="T extends string">
  /** The iOS segmented control: equal segments and a thumb that slides. */
  let {
    items,
    value,
    label,
    disabled = false,
    onselect,
  }: {
    items: readonly { id: T; label: string }[];
    value: T;
    label: string;
    disabled?: boolean;
    onselect: (id: T) => void;
  } = $props();
  const index = $derived(items.findIndex((i) => i.id === value));
  let root: HTMLDivElement;
  function keys(e: KeyboardEvent) {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!step || disabled) return;
    e.preventDefault();
    e.stopPropagation();
    const next = (index + step + items.length) % items.length;
    onselect(items[next].id);
    root.querySelectorAll("button")[next].focus();
  }
</script>

<div
  class="segmented"
  role="radiogroup"
  tabindex="-1"
  aria-label={label}
  style:--n={items.length}
  style:--i={index}
  bind:this={root}
  onkeydown={keys}
>
  <i class="thumb" aria-hidden="true"></i>
  {#each items as item (item.id)}
    <button
      type="button"
      role="radio"
      aria-checked={item.id === value}
      tabindex={item.id === value ? 0 : -1}
      {disabled}
      onclick={() => onselect(item.id)}
    >
      {item.label}
    </button>
  {/each}
</div>
