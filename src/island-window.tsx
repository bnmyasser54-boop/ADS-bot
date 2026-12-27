import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { emit, listen } from "@tauri-apps/api/event";

import { DynamicIsland } from "@/components/DynamicIsland";
import { useAccounts } from "@/hooks/use-accounts";
import { useBridge } from "@/hooks/use-bridge";
import {
  defaultIslandSettings,
  type IslandPosition,
  type IslandSettings,
} from "@/lib/island";
import {
  moveIslandWindow,
  saveIslandWindowPosition,
  savedIslandWindowPosition,
} from "@/lib/island-window";
import type { View } from "@/lib/pages";

interface HubRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

const EDGE = 8;

/** Where the island sits over the Hub window for each anchor. */
function hubTarget(
  position: IslandPosition,
  hub: HubRect,
  size: { width: number; height: number },
  freeX: number,
  freeY: number,
): { x: number; y: number } {
  const w = size.width;
  const h = size.height;
  switch (position) {
    case "top-left":
      return { x: hub.x + EDGE, y: hub.y + EDGE };
    case "top-right":
      return { x: hub.x + hub.width - w - EDGE, y: hub.y + EDGE };
    case "bottom-left":
      return { x: hub.x + EDGE, y: hub.y + hub.height - h - EDGE };
    case "bottom-right":
      return { x: hub.x + hub.width - w - EDGE, y: hub.y + hub.height - h - EDGE };
    case "bottom-center":
      return { x: hub.x + (hub.width - w) / 2, y: hub.y + hub.height - h - EDGE };
    case "free":
      return { x: hub.x + freeX * hub.width, y: hub.y + freeY * hub.height };
    default:
      return { x: hub.x + (hub.width - w) / 2, y: hub.y + EDGE };
  }
}

/**
 * The island's own window: always on top, so it stays over the embedded game
 * too. It reads the same account list as the Hub and talks to the active
 * account's bridge by itself.
 */
export function IslandWindow() {
  const { active } = useAccounts();
  const bridge = useBridge({
    bridgeUrl: active.bridgeUrl,
    autoReconnect: active.autoReconnect,
    instanceId: active.instanceId,
    token: active.token,
  });
  const [live, setLive] = useState<IslandSettings | null>(null);
  const settings = live ?? active.island ?? defaultIslandSettings();

  const rootRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 360, height: 96 });
  const [hub, setHub] = useState<HubRect | null>(null);
  const [dragged, setDragged] = useState<{ x: number; y: number } | null>(null);
  const lastSent = useRef<{ x: number; y: number } | null>(null);
  const drag = useRef<{
    pointerX: number;
    pointerY: number;
    startX: number;
    startY: number;
  } | null>(null);

  // The window is exactly as big as the island: follow what it draws, with a
  // short delay so an animation resizes the window once, not sixty times.
  useEffect(() => {
    const element = rootRef.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    let frame: number | null = null;
    const push = () => {
      frame = null;
      const bounds = element.getBoundingClientRect();
      // scrollWidth/scrollHeight see the content even when the window is still
      // too small for it, so the window can grow to fit what the island draws.
      const next = {
        width: Math.ceil(Math.max(bounds.width, element.scrollWidth)),
        height: Math.ceil(Math.max(bounds.height, element.scrollHeight)),
      };
      setSize(next);
      void invoke("resize_island_window", next).catch(() => undefined);
    };
    // Once per animation frame, so the window grows with the animation.
    const observer = new ResizeObserver(() => {
      if (frame === null) frame = requestAnimationFrame(push);
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
      if (frame !== null) cancelAnimationFrame(frame);
    };
  }, []);

  // Settings changed in the Hub while the island is open.
  useEffect(() => {
    let stop: (() => void) | undefined;
    void listen<IslandSettings>("island-settings", (event) => setLive(event.payload))
      .then((unlisten) => {
        stop = unlisten;
      })
      .catch(() => undefined);
    return () => stop?.();
  }, []);

  // Over the Hub window: ask where it is, and follow it while it moves.
  useEffect(() => {
    if (settings.surface !== "hub") {
      setHub(null);
      return;
    }
    let alive = true;
    const read = () => {
      void invoke<HubRect>("hub_window_rect")
        .then((rect) => {
          if (alive) setHub(rect);
        })
        .catch(() => undefined);
    };
    read();
    const timer = window.setInterval(read, 250);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [settings.surface]);

  // On the desktop: open where it was left the last time.
  useEffect(() => {
    if (settings.surface !== "desktop") return;
    const saved = savedIslandWindowPosition();
    if (!saved) return;
    lastSent.current = saved;
    void moveIslandWindow(saved.x, saved.y);
  }, [settings.surface]);

  // Over the Hub: put the window on its anchor, and keep it there.
  useEffect(() => {
    if (dragged || settings.surface !== "hub" || !hub) return;
    const target = hubTarget(settings.position, hub, size, settings.freeX, settings.freeY);
    const last = lastSent.current;
    if (last && Math.abs(last.x - target.x) < 0.5 && Math.abs(last.y - target.y) < 0.5) return;
    lastSent.current = target;
    void moveIslandWindow(target.x, target.y);
  }, [dragged, hub, settings.freeX, settings.freeY, settings.position, settings.surface, size]);

  const onPointerDown = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest("[data-no-drag]")) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      pointerX: event.screenX,
      pointerY: event.screenY,
      startX: window.screenX,
      startY: window.screenY,
    };
  }, []);

  const onPointerMove = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    const state = drag.current;
    if (!state) return;
    const x = state.startX + (event.screenX - state.pointerX);
    const y = state.startY + (event.screenY - state.pointerY);
    setDragged({ x, y });
    lastSent.current = { x, y };
    void moveIslandWindow(x, y);
  }, []);

  const onPointerUp = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (!drag.current) return;
      drag.current = null;
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
      const spot = dragged;
      if (!spot) return;
      if (settings.surface === "desktop") {
        saveIslandWindowPosition(spot.x, spot.y);
      } else if (hub) {
        const x = Math.min(1, Math.max(0, (spot.x - hub.x) / hub.width));
        const y = Math.min(1, Math.max(0, (spot.y - hub.y) / hub.height));
        // The Hub owns the setting: it stores the new spot and sets it free.
        void emit("island-moved", { x, y });
      }
    },
    [dragged, hub, settings.surface],
  );

  return (
    <div
      ref={rootRef}
      className="w-fit cursor-grab bg-transparent p-1 select-none active:cursor-grabbing"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      <DynamicIsland
        settings={settings}
        connection={bridge.connection}
        status={bridge.status}
        data={bridge.data}
        logs={bridge.logs}
        onNavigate={(view: View) => void emit("island-navigate", view)}
        onCommand={(command) => void bridge.run(command)}
      />
    </div>
  );
}
