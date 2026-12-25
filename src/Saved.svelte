<script lang="ts">
  import { saved, toggle } from "./favorites.svelte";
  import { code as shortCode, type Favorite } from "./favorites";
  let {
    current,
    onuse,
  }: { current?: number; onuse: (favorite: Favorite) => void } = $props();
  let dialog = $state<HTMLDialogElement>()!;
  function use(favorite: Favorite) {
    dialog.close();
    onuse(favorite);
  }
</script>

{#if saved.list.length}
  <button
    class="account"
    aria-haspopup="dialog"
    aria-label="{saved.list.length} saved looks"
    onclick={() => dialog.showModal()}
  >
    <svg
      class="heart"
      width="16"
      height="16"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path
        d="M12 20.5 4.2 12.9a4.9 4.9 0 0 1 7-6.9l.8.8.8-.8a4.9 4.9 0 0 1 7 6.9Z"
      />
    </svg>
    <span class="count">{saved.list.length}</span>
    Saved
  </button>
  <dialog bind:this={dialog} aria-labelledby="account-title">
    <button class="dismiss" aria-label="Close" onclick={() => dialog.close()}>
      <svg
        width="20"
        height="20"
        viewBox="0 0 20 20"
        fill="none"
        stroke="currentColor"
        stroke-width="1.8"
        aria-hidden="true"
      >
        <path d="M4 4L16 16M16 4L4 16" />
      </svg>
    </button>
    <h2 id="account-title">Saved looks</h2>
    <section aria-label="Saved looks">
      {#if saved.list.length}
        <ul>
          {#each saved.list as favorite (favorite.seed)}
            <li class:active={favorite.seed === current}>
              <button class="use" onclick={() => use(favorite)}>
                <span class="name">{favorite.name}</span>
                <span class="meta">
                  {shortCode(favorite.seed)} · {favorite.opacity}%{favorite.frame
                    ? " · frame"
                    : ""}
                </span>
                <span class="apply">
                  {favorite.seed === current ? "On photo" : "Use"}
                </span>
              </button>
              <button
                class="forget"
                aria-label="Remove {favorite.name} from saved looks"
                onclick={() => toggle(favorite)}
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 20 20"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.8"
                  aria-hidden="true"
                >
                  <path d="M5 5L15 15M15 5L5 15" />
                </svg>
              </button>
            </li>
          {/each}
        </ul>
      {:else}
        <p class="note">
          Tap the heart under a print to save a look you like. Use it again on
          any photo.
        </p>
      {/if}
      {#if saved.error}<p class="note" role="alert">{saved.error}</p>{/if}
      <p class="note small">Saved looks stay in this browser.</p>
    </section>
  </dialog>
{/if}

<style>
  .account,
  .dismiss {
    min-height: 44px;
    min-width: 44px;
    font-size: 14px;
    font-weight: 600;
  }
  .account,
  .dismiss {
    position: absolute;
    right: clamp(8px, 3vw, 40px);
  }
  .account {
    bottom: 4px;
    padding: 0 8px;
    color: var(--accent);
    font-size: 15px;
    font-weight: 500;
  }
  .account:hover {
    opacity: 0.7;
  }
  dialog {
    position: fixed;
    inset: 0;
    margin: auto;
    background: var(--card);
    color: var(--ink);
    border: 0;
    border-radius: 28px;
    box-shadow: var(--shadow);
    padding: 28px 24px 24px;
    width: min(400px, 92vw);
    max-height: 92svh;
    overflow-y: auto;
    text-align: left;
  }
  dialog::backdrop {
    background: rgb(0 0 0 / 0.4);
    backdrop-filter: blur(8px);
    -webkit-backdrop-filter: blur(8px);
  }
  .dismiss {
    top: 8px;
    right: 8px;
    display: grid;
    place-items: center;
  }
  .account {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .heart {
    fill: var(--heart);
  }
  .count {
    margin-right: 4px;
    font-variant-numeric: tabular-nums;
  }
  section {
    display: grid;
    gap: 16px;
  }
  h2 {
    letter-spacing: -0.7px;
  }
  h2 {
    font-size: 28px;
    font-weight: 700;
    margin: 0 40px 12px 0;
  }
  .small {
    font-size: 13px;
  }
  .note {
    margin: 0;
    padding: 0;
    max-width: none;
    text-align: left;
    overflow-wrap: anywhere;
    color: var(--muted);
    font-size: 15px;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 6px;
    max-height: min(44svh, 360px);
    overflow-y: auto;
  }
  li {
    display: flex;
    align-items: stretch;
    background: var(--chip);
    border-radius: 14px;
    box-shadow: inset 0 0 0 2px transparent;
  }
  li.active {
    box-shadow: inset 0 0 0 2px var(--accent);
  }
  .use {
    flex: 1;
    min-width: 0;
    min-height: 52px;
    display: grid;
    grid-template-columns: 1fr auto;
    grid-template-rows: auto auto;
    column-gap: 12px;
    align-items: center;
    padding: 8px 4px 8px 14px;
    text-align: left;
  }
  .name {
    font-weight: 650;
    font-size: 15px;
  }
  .meta {
    grid-row: 2;
    color: var(--muted);
    font-size: 13px;
    font-variant-numeric: tabular-nums;
  }
  .apply {
    grid-row: 1 / 3;
    grid-column: 2;
    font-size: 14px;
    font-weight: 600;
    color: var(--accent);
  }
  .use:hover .apply {
    text-decoration: underline;
    text-underline-offset: 4px;
  }
  .forget {
    min-width: 44px;
    display: grid;
    place-items: center;
    color: var(--muted);
  }
  .forget:hover {
    color: var(--ink);
  }
  @media (max-width: 440px) {
    :global(main:not(.loaded)) .account {
      right: 12px;
      font-size: 13px;
    }
    :global(main:not(.loaded) header:has(.account)) {
      justify-items: start;
      padding-left: 16px;
    }
  }
</style>
