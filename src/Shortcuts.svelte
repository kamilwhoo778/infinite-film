<script lang="ts">
  /** The keyboard shortcuts in one place, opened with "?" (Lightroom: Ctrl+/). */
  let { mod, onclose }: { mod: string; onclose: () => void } = $props();
  let dialog = $state<HTMLDialogElement>();
  const open = (node: HTMLDialogElement) => node.showModal();
  const apple = $derived(mod === "⌘");
  const keys = $derived([
    ["Next look", "→ or Space"],
    ["Previous look", "←"],
    ["New roll", "R"],
    ["Undo", apple ? "⌘Z" : "Ctrl+Z"],
    ["Redo", apple ? "⇧⌘Z" : "Ctrl+Shift+Z or Ctrl+Y"],
    ["Save this look", "L"],
    ["See the original", "Hold B"],
    ["Zoom to 100%", "Z"],
    ["Back to fit", "Esc or 0"],
    ["Save or export", apple ? "S or ⌘S" : "S or Ctrl+S"],
    ["Open a file", apple ? "⌘O" : "Ctrl+O"],
    ["This list", "?"],
  ]);
</script>

<dialog
  class="sheet shortcuts"
  bind:this={dialog}
  use:open
  {onclose}
  aria-labelledby="shortcuts-title"
  onclick={(e) => {
    if (e.target === dialog) dialog?.close();
  }}
>
  <div class="sheet-body">
    <header>
      <span></span>
      <h2 id="shortcuts-title">Keyboard Shortcuts</h2>
      <button class="plain strong" onclick={() => dialog?.close()}>
        Done
      </button>
    </header>
    <dl class="list">
      {#each keys as [what, key] (what)}
        <div>
          <dt>{what}</dt>
          <dd><kbd>{key}</kbd></dd>
        </div>
      {/each}
    </dl>
    <p class="footnote">Double-click a slider to put it back.</p>
  </div>
</dialog>

<style>
  dl {
    margin-bottom: 0;
  }
  dl > div {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    min-height: 44px;
    padding: 0 16px;
  }
  dl > div + div {
    border-top: 0.5px solid var(--sep);
  }
  dd {
    margin: 0;
  }
  kbd {
    font: inherit;
    color: var(--label2);
    font-variant-numeric: tabular-nums;
  }
</style>
