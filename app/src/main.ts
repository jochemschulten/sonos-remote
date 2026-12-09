import { mount } from "svelte";

// macOS-venster heeft een overlay-titelbalk (tauri.macos.conf.json): maak ruimte voor de knoppen linksboven.
// maxTouchPoints sluit de iPad uit, die zich ook als Macintosh meldt.
if (
  "__TAURI_INTERNALS__" in window &&
  /Macintosh/.test(navigator.userAgent) &&
  navigator.maxTouchPoints === 0
)
  document.documentElement.classList.add("mac-titlebar");
import App from "./App.svelte";
mount(App, { target: document.getElementById("app")! });
import "./lib/tokens.css";
import "@fontsource-variable/inter";
