<script lang="ts">
  import { saved, toggle } from "./favorites.svelte";
  import { code as shortCode, type Favorite } from "./favorites";
  let {
    current,
    onuse,
  }: { current?: number; onuse: (favorite: Favorite) => void } = $props();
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
      dialog.showModal();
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
          <li>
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
              disabled={editing}
              aria-current={favorite.seed === current}
              onclick={() => use(favorite)}
            >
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
  .count {
    display: inline-block;
    min-width: 1ch;
    font-variant-numeric: tabular-nums;
  }
</style>
