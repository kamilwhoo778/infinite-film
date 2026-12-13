import { registerSW } from "virtual:pwa-register";

const HOUR = 60 * 60 * 1000;

/**
 * Keeps the installed app current. A new version loads straight away when no
 * photo is open; otherwise a small button offers the reload, because reloading
 * clears the photo.
 */
export function watchForUpdates() {
  if (!("serviceWorker" in navigator)) return;
  let shown = false;
  const update = registerSW({
    immediate: true,
    onNeedRefresh() {
      if (!document.querySelector("main.loaded")) {
        update(true);
        return;
      }
      if (shown) return;
      shown = true;
      const button = document.createElement("button");
      button.className = "update";
      button.type = "button";
      button.textContent = "New version ready · Reload";
      button.onclick = () => {
        button.disabled = true;
        update(true);
      };
      document.body.append(button);
    },
    onRegisteredSW(_url, registration) {
      if (!registration) return;
      const check = () => {
        if (navigator.onLine && !document.hidden) registration.update();
      };
      setInterval(check, HOUR);
      document.addEventListener("visibilitychange", check);
    },
  });
}
