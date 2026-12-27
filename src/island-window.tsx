import { useEffect, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";

import { DynamicIsland } from "@/components/DynamicIsland";
import { useAccounts } from "@/hooks/use-accounts";
import { useBridge } from "@/hooks/use-bridge";
import { defaultIslandSettings } from "@/lib/island";
import { saveIslandWindowPosition, savedIslandWindowPosition } from "@/lib/island-window";

/**
 * The island in its own window over the desktop: always on top, no frame. It
 * reads the same account list as the Hub (same storage) and talks to the
 * active account's bridge by itself.
 */
export function IslandWindow() {
  const { active } = useAccounts();
  const bridge = useBridge({
    bridgeUrl: active.bridgeUrl,
    autoReconnect: active.autoReconnect,
    instanceId: active.instanceId,
    token: active.token,
  });
  const settings = active.island ?? defaultIslandSettings();
  const rootRef = useRef<HTMLDivElement>(null);

  // The window is exactly as big as the island: follow what it draws.
  useEffect(() => {
    const element = rootRef.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      const bounds = element.getBoundingClientRect();
      void invoke("resize_island_window", {
        width: Math.ceil(bounds.width),
        height: Math.ceil(bounds.height),
      }).catch(() => undefined);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // Open where it was left, and remember where it is dragged to.
  useEffect(() => {
    const saved = savedIslandWindowPosition();
    if (saved) {
      void invoke("move_island_window", saved).catch(() => undefined);
    }
    let last = { x: window.screenX, y: window.screenY };
    const timer = window.setInterval(() => {
      if (window.screenX !== last.x || window.screenY !== last.y) {
        last = { x: window.screenX, y: window.screenY };
        saveIslandWindowPosition(last.x, last.y);
      }
    }, 400);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <div ref={rootRef} className="w-fit bg-transparent p-1">
      <DynamicIsland
        settings={{ ...settings, position: "free" }}
        connection={bridge.connection}
        status={bridge.status}
        data={bridge.data}
        logs={bridge.logs}
        view="actions"
        onNavigate={() => undefined}
        desktopWindow
        onCommand={(command) => void bridge.run(command)}
      />
    </div>
  );
}
