import { mount } from "svelte";
import Root from "./Root.svelte";
import { watchForUpdates } from "./update";
import "./style.css";
mount(Root, { target: document.getElementById("app")! });
watchForUpdates();
