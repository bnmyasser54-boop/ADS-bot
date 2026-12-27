import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { isTauri } from "@tauri-apps/api/core";

import "./fonts.css";
import "./index.css";
import App from "./App";
import { IslandWindow } from "./island-window";
import { DesktopFrame } from "./desktop/DesktopFrame";
import { WebFrame } from "./desktop/WebFrame";

const desktop = isTauri();
document.documentElement.toggleAttribute("data-desktop", desktop);

// The island's own window loads this same page with `?island=1`.
const island =
  new URLSearchParams(window.location.search).has("island") || window.location.hash === "#island";
document.documentElement.toggleAttribute("data-island", island);

if (island) {
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <IslandWindow />
    </StrictMode>,
  );
} else {
  const Frame = desktop ? DesktopFrame : WebFrame;
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <Frame>
        <App />
      </Frame>
    </StrictMode>,
  );
}
