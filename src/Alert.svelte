<script lang="ts">
  import { onMount } from "svelte";
  let {
    title,
    message,
    action = "OK",
    onclose,
  }: {
    title: string;
    message: string;
    action?: string;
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
  <button class="filled" onclick={onclose}>{action}</button>
</dialog>
