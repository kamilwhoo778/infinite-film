<script lang="ts">
  import { onMount } from "svelte";
  let {
    title,
    message,
    actions,
    onclose,
  }: {
    title: string;
    message: string;
    /** The first one is the suggestion. Each closes the alert before it runs. */
    actions: { label: string; run?: () => void }[];
    onclose: () => void;
  } = $props();
  let dialog: HTMLDialogElement;
  onMount(() => {
    dialog.showModal();
    dialog.focus();
    return () => dialog.close();
  });
</script>

<dialog
  class="alert"
  role="alertdialog"
  bind:this={dialog}
  tabindex="-1"
  aria-labelledby="alert-title"
  aria-describedby="alert-text"
  oncancel={(e) => {
    e.preventDefault();
    onclose();
  }}
>
  <h2 id="alert-title">{title}</h2>
  <p id="alert-text">{message}</p>
  <div class="stack">
    {#each actions as { label, run }, i (label)}
      <button
        class={i ? "tinted" : "filled"}
        onclick={() => {
          onclose();
          run?.();
        }}
      >
        {label}
      </button>
    {/each}
  </div>
</dialog>
