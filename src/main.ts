import { mount } from "svelte";
import App from "./App.svelte";
import { watchForUpdates } from "./update";
import "./style.css";
mount(App, { target: document.getElementById("app")! });
watchForUpdates();
