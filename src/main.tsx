import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";

import "./fonts.css";
import "./index.css";
import App from "./App";
import { NotesWindow } from "./notes-window";
import { DesktopFrame } from "./desktop/DesktopFrame";
import { WebFrame } from "./desktop/WebFrame";

const desktop = isTauri();
document.documentElement.toggleAttribute("data-desktop", desktop);

const Frame = desktop ? DesktopFrame : WebFrame;

// The assistant's notes are this same page in a window labelled "notes".
if (desktop && getCurrentWebviewWindow().label === "notes") {
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <NotesWindow />
    </StrictMode>,
  );
} else {
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <Frame>
        <App />
      </Frame>
    </StrictMode>,
  );
}
