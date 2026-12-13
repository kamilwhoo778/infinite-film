<script lang="ts">
  import { onMount, tick } from "svelte";
  import type { AuthClient } from "@supabase/auth-js";
  let client: InstanceType<typeof AuthClient> | undefined;
  let enabled = $state(false),
    account = $state(""),
    email = $state(""),
    code = $state(""),
    verifying = $state(false),
    pending = $state(false),
    message = $state("");
  let dialog = $state<HTMLDialogElement>()!;
  let field = $state<HTMLInputElement>()!;
  onMount(() => {
    let dispose = () => {};
    async function connect() {
      const config = await fetch("/auth.json").then((r) => r.json());
      const url = import.meta.env.VITE_SUPABASE_URL || config.url;
      const key =
        import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || config.publishableKey;
      if (
        !/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(url) ||
        !key?.startsWith("sb_publishable_")
      )
        return;
      const { AuthClient } = await import("@supabase/auth-js");
      client = new AuthClient({
        url: url.replace(/\/$/, "") + "/auth/v1",
        headers: { apikey: key },
        storageKey: "infinite-film-auth",
        detectSessionInUrl: false,
        persistSession: true,
        autoRefreshToken: true,
      });
      const { data } = client.onAuthStateChange((_event, session) => {
        account = session?.user.email ?? "";
      });
      dispose = () => data.subscription.unsubscribe();
      enabled = true;
    }
    connect().catch(() => {
      enabled = false;
    });
    return () => dispose();
  });
  async function submit(e: SubmitEvent) {
    e.preventDefault();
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
        dialog.close();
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

{#if enabled}
  <button
    class="account"
    onclick={() => {
      message = "";
      dialog.showModal();
    }}
  >
    {account ? "Account" : "Sign in"}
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
    <form onsubmit={submit}>
      <h2 id="account-title">
        {account
          ? "Signed in"
          : verifying
            ? "Check your email"
            : "Sign in by email"}
      </h2>
      {#if account}
        <div>{account}</div>
      {:else if verifying}
        <div>Enter the code sent to {email}.</div>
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
        <div>
          We’ll send you a one-time code. Your photos stay on this device.
        </div>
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
      {#if message}<div role="alert">{message}</div>{/if}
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
  form {
    display: grid;
    gap: 16px;
  }
  h2 {
    margin: 0;
    letter-spacing: -0.7px;
    font-size: 24px;
  }
  div {
    overflow-wrap: anywhere;
    color: var(--muted);
    font-size: 15px;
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
