import { hydrate, mount } from "svelte";
import Root from "./Root.svelte";
import { watchForUpdates } from "./update";
import "./style.css";
const target = document.getElementById("app")!;
const editor = location.pathname.startsWith("/app");
// The landing page arrives rendered. An address inside the app starts clean.
if (editor) target.replaceChildren();
(editor || !target.firstElementChild ? mount : hydrate)(Root, { target });
watchForUpdates();
