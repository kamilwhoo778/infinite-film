<script lang="ts">
  import { onMount } from "svelte";
  let {
    kind,
    progress,
    file,
    shares,
    oncancel,
    onsave,
    ondone,
  }: {
    kind: "Video" | "Photo";
    /** 0–1 while exporting; undefined once the file is ready. */
    progress?: number;
    file?: File;
    /** True when saving goes through the system share sheet. */
    shares: boolean;
    oncancel: () => void;
    onsave: () => void;
    ondone: () => void;
  } = $props();
  let dialog: HTMLDialogElement;
  let cancelling = $state(false),
    left = $state("");
  const started = performance.now();
  let shown = 0;
  $effect(() => {
    const now = performance.now(),
      passed = (now - started) / 1000,
      p = progress ?? 0;
    // Wait for a steady rate, then update once a second so it reads calmly.
    if (p < 0.04 || passed < 2 || now - shown < 1000) return;
    shown = now;
    const s = Math.max(1, Math.round((passed / p) * (1 - p)));
    left =
      s < 60
        ? `About ${s < 10 ? s : Math.ceil(s / 5) * 5} sec left`
        : `About ${Math.round(s / 60)} min left`;
  });
  const size = $derived(
    file
      ? file.size >= 1e6
        ? (file.size / 1e6).toFixed(1) + " MB"
        : Math.max(1, Math.round(file.size / 1e3)) + " KB"
      : "",
  );
  const R = 25,
    C = 2 * Math.PI * R;
  onMount(() => {
    dialog.showModal();
    dialog.focus();
    return () => dialog.close();
  });
  function cancel() {
    cancelling = true;
    oncancel();
  }
</script>

<dialog
  class="export"
  bind:this={dialog}
  tabindex="-1"
  aria-labelledby="export-title"
  oncancel={(e) => {
    e.preventDefault();
    if (file) ondone();
    else cancel();
  }}
>
  {#if file}
    <svg
      class="ring"
      width="60"
      height="60"
      viewBox="0 0 60 60"
      aria-hidden="true"
    >
      <circle cx="30" cy="30" r="28" fill="var(--green)" />
      <path
        class="tick"
        d="M19 31l8 8 15-17"
        fill="none"
        stroke="#fff"
        stroke-width="4.5"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    </svg>
    <h2 id="export-title">{kind} Ready</h2>
    <p>{size}</p>
    <div class="stack">
      <button class="filled" onclick={onsave}>
        {shares ? `Save ${kind}` : "Download"}
      </button>
      <button class="plain" onclick={ondone}>Done</button>
    </div>
  {:else}
    <svg
      class="ring"
      width="60"
      height="60"
      viewBox="0 0 60 60"
      role="progressbar"
      aria-label="Export progress"
      aria-valuemin="0"
      aria-valuemax="100"
      aria-valuenow={Math.round((progress ?? 0) * 100)}
    >
      <circle
        cx="30"
        cy="30"
        r={R}
        fill="none"
        stroke="var(--gray)"
        stroke-width="5"
      />
      <circle
        class="arc"
        cx="30"
        cy="30"
        r={R}
        fill="none"
        stroke="var(--accent)"
        stroke-width="5"
        stroke-linecap="round"
        stroke-dasharray={C}
        stroke-dashoffset={C * (1 - Math.max(0.005, progress ?? 0))}
        transform="rotate(-90 30 30)"
      />
      <text x="30" y="35" text-anchor="middle">
        {Math.round((progress ?? 0) * 100)}%
      </text>
    </svg>
    <h2 id="export-title">Exporting {kind}</h2>
    <p>{left || "Preparing…"}<br />Keep this page open.</p>
    <div class="stack">
      <button class="tinted" disabled={cancelling} onclick={cancel}>
        {cancelling ? "Cancelling…" : "Cancel"}
      </button>
    </div>
  {/if}
</dialog>
