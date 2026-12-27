<script lang="ts">
  import { onMount, tick, type Component } from "svelte";
  import Landing from "./Landing.svelte";

  type AppProps = { initial?: File; onhome?: () => void };
  /** The build renders this page too, where there is no address yet. */
  const inApp = () =>
    typeof location !== "undefined" && location.pathname.startsWith("/app");
  let view = $state<"landing" | "app">(inApp() ? "app" : "landing");
  let file = $state<File>();
  let App = $state<Component<AppProps>>();

  /** The editor is only downloaded when someone starts using it. */
  async function loadApp() {
    App ??= (await import("./App.svelte")).default as Component<AppProps>;
  }
  async function open(address: string, chosen?: File) {
    file = chosen;
    try {
      await loadApp();
    } catch {
      // A new version went live and this page still asks for the old files.
      location.assign(address);
      return;
    }
    history.pushState({}, "", address);
    view = "app";
    scrollTo(0, 0);
    await tick();
    document.querySelector<HTMLElement>(".hero .filled")?.focus();
  }
  function home() {
    history.pushState({}, "", "/");
    file = undefined;
    view = "landing";
    scrollTo(0, 0);
  }
  onMount(() => {
    if (view === "app") loadApp();
    // Warm the editor in the background once the landing page has settled.
    else setTimeout(() => loadApp().catch(() => {}), 4000);
    const pop = () => {
      view = inApp() ? "app" : "landing";
      if (view === "app") loadApp();
    };
    addEventListener("popstate", pop);
    return () => removeEventListener("popstate", pop);
  });
</script>

{#if view === "app"}
  {#if App}<App initial={file} onhome={home} />{/if}
{:else}
  <Landing
    onstart={(chosen) => open("/app", chosen)}
    onsample={(seed) => open("/app?sample=" + seed)}
  />
{/if}
