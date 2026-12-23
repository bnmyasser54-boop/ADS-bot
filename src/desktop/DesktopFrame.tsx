import { useEffect, useState, type ReactNode } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";

import { TitleBar } from "./TitleBar";

/** The frameless Tauri window: rounded edge, title bar, and the hub underneath. */
export function DesktopFrame({ children }: { children: ReactNode }) {
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    const appWindow = getCurrentWindow();
    const sync = () => void appWindow.isMaximized().then(setMaximized);

    sync();
    // The window starts hidden, so nobody sees it before the first render.
    void appWindow.show();

    const unlisten = appWindow.onResized(sync);
    return () => void unlisten.then((stop) => stop());
  }, []);

  return (
    <div data-maximized={maximized || undefined} className="desktop-frame flex h-full flex-col">
      <TitleBar maximized={maximized} />
      <div className="min-h-0 flex-1">{children}</div>
    </div>
  );
}
