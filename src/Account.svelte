<script lang="ts">
  import { onMount, tick } from "svelte";
  import { authClient, connect, session } from "./session.svelte";
  import { saved, toggle } from "./favorites.svelte";
  import { code as shortCode, type Favorite } from "./favorites";
  let {
    current,
    onuse,
  }: { current?: number; onuse: (favorite: Favorite) => void } = $props();
  let email = $state(""),
    code = $state(""),
    verifying = $state(false),
    pending = $state(false),
    message = $state("");
  let dialog = $state<HTMLDialogElement>()!;
  let field = $state<HTMLInputElement>()!;
  const account = $derived(session.email);
  onMount(() => {
    connect();
  });
  function use(favorite: Favorite) {
    dialog.close();
    onuse(favorite);
  }
  async function submit(e: SubmitEvent) {
    e.preventDefault();
    const client = authClient();
    if (!client || pending) return;
    if (!navigator.onLine) {
      message = "Connect to the internet to use your account.";
      return;
    }
    pending = true;
    message = "";
    try {
      if (account) {
        const result = await client.signOut({ scope: "local" });
        if (result.error) throw result.error;
        email = "";
        code = "";
        verifying = false;
        dialog.close();
      } else if (!verifying) {
        email = email.trim();
        const result = await client.signInWithOtp({ email });
        if (result.error) throw result.error;
        verifying = true;
        code = "";
      } else {
        const result = await client.verifyOtp({
          email,
          token: code.trim(),
          type: "email",
        });
        if (result.error || !result.data.session) throw result.error;
        code = "";
        verifying = false;
      }
    } catch (err) {
      message =
        err && typeof err === "object" && "status" in err && err.status === 429
          ? "Too many attempts. Wait a minute before trying again."
          : account
            ? "Couldn’t sign out. Please try again."
            : verifying
              ? "Check the code or request a new one."
              : "Couldn’t send the code. Check your email and try again.";
    } finally {
      pending = false;
      await tick();
      if (dialog.open && !account) field?.focus();
    }
  }
</script>

{#if session.enabled || saved.list.length}
  <button
    class="account"
    aria-haspopup="dialog"
    onclick={() => {
      message = "";
      dialog.showModal();
    }}
  >
    {#if saved.list.length}<svg
        class="heart"
        width="16"
        height="16"
        viewBox="0 0 24 24"
        aria-hidden="true"
      >
        <path
          d="M12 20.5 4.2 12.9a4.9 4.9 0 0 1 7-6.9l.8.8.8-.8a4.9 4.9 0 0 1 7 6.9Z"
        />
      </svg><span class="count" aria-label="{saved.list.length} saved looks,">
        {saved.list.length}
      </span>{/if}
    {account ? "Profile" : session.enabled ? "Sign in" : "Saved"}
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
    <h2 id="account-title">{account ? "Your profile" : "Saved looks"}</h2>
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
    </section>
    {#if session.enabled}
      <form onsubmit={submit}>
        <h3>
          {account
            ? "Signed in"
            : verifying
              ? "Check your email"
              : "Keep looks on every device"}
        </h3>
        {#if account}
          <p class="note">{account}</p>
        {:else if verifying}
          <p class="note">Enter the code sent to {email}.</p>
          <input
            bind:this={field}
            type="text"
            inputmode="numeric"
            pattern={"[0-9]{6,10}"}
            autocomplete="one-time-code"
            placeholder="Email code"
            aria-label="Email code"
            bind:value={code}
            required
            disabled={pending}
          />
        {:else}
          <p class="note">
            Sign in with a one-time email code to sync your saved looks. Your
            photos stay on this device.
          </p>
          <input
            bind:this={field}
            type="email"
            placeholder="Email address"
            aria-label="Email address"
            autocomplete="email"
            bind:value={email}
            required
            disabled={pending}
          />
        {/if}
        {#if message}<p class="note" role="alert">{message}</p>{/if}
        <button class="save" type="submit" disabled={pending}>
          {pending
            ? "Please wait…"
            : account
              ? "Sign out"
              : verifying
                ? "Verify code"
                : "Send code"}
        </button>
        {#if verifying && !account}<button
            class="again"
            type="button"
            disabled={pending}
            onclick={() => {
              verifying = false;
              message = "";
              code = "";
            }}
          >
            Change email or request a new code
          </button>{/if}
      </form>
    {/if}
  </dialog>
{/if}

<style>
  .account,
  .dismiss,
  .again {
    min-height: 44px;
    min-width: 44px;
    font-size: 14px;
    font-weight: 600;
  }
  .account,
  .dismiss {
    position: absolute;
    right: clamp(16px, 4vw, 48px);
  }
  .account:hover,
  .again:hover {
    text-decoration: underline;
    text-underline-offset: 4px;
  }
  dialog {
    position: fixed;
    inset: 0;
    margin: auto;
    background: var(--paper);
    color: var(--ink);
    border: 0;
    border-radius: 20px;
    padding: 32px;
    width: min(400px, 92vw);
    max-height: 92svh;
    overflow-y: auto;
    text-align: left;
  }
  dialog::backdrop {
    background: #12100e70;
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
    fill: var(--accent);
  }
  .count {
    margin-right: 4px;
    font-variant-numeric: tabular-nums;
  }
  form,
  section {
    display: grid;
    gap: 16px;
  }
  form {
    margin-top: 24px;
    padding-top: 24px;
    border-top: 1px solid var(--rule);
  }
  h2,
  h3 {
    margin: 0;
    letter-spacing: -0.7px;
  }
  h2 {
    font-size: 24px;
    margin: 0 40px 16px 0;
  }
  h3 {
    font-size: 18px;
    letter-spacing: -0.4px;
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
    border: 1px solid var(--rule);
    border-radius: 12px;
  }
  li.active {
    border-color: var(--accent);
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
  input {
    width: 100%;
    height: 48px;
    cursor: text;
    border: 1px solid var(--muted);
    border-radius: 12px;
    padding: 0 12px;
    font: inherit;
    color: inherit;
    background: transparent;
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
