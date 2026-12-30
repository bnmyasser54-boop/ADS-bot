import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { isTauri } from "@tauri-apps/api/core";

import "./fonts.css";
import "./index.css";
import App from "./App";
import { DesktopFrame } from "./desktop/DesktopFrame";
import { WebFrame } from "./desktop/WebFrame";

const desktop = isTauri();
document.documentElement.toggleAttribute("data-desktop", desktop);

const Frame = desktop ? DesktopFrame : WebFrame;

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Frame>
      <App />
    </Frame>
  </StrictMode>,
);
