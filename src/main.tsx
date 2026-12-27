import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";

import "./fonts.css";
import "./index.css";
import App from "./App";
import { IslandWindow } from "./island-window";
import { DesktopFrame } from "./desktop/DesktopFrame";
import { WebFrame } from "./desktop/WebFrame";

const desktop = isTauri();
document.documentElement.toggleAttribute("data-desktop", desktop);

// The island is this same page in a window of its own, labelled "island".
const island = isTauri() && getCurrentWebviewWindow().label === "island";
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
