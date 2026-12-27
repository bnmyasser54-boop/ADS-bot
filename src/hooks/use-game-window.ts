import { useCallback, useEffect, useRef, useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { PhysicalPosition, PhysicalSize } from "@tauri-apps/api/dpi";
import { currentMonitor, getCurrentWindow } from "@tauri-apps/api/window";

import type { ClientState } from "@/lib/bridge/data";
import { gameWindowCall, hideGameWindow, restoreGameWindow } from "@/lib/game-window";

interface GameWindowOptions {
  /** Whether the Actions page is currently mounted and visible. */
  active: boolean;
  client: ClientState | null;
  /** A dialog or another account is in front; don't leave a native window over it. */
  suspended: boolean;
  /** Resize the Hub around the requested game size instead of filling the viewport. */
  nativeView: boolean;
  nativeWidth: number;
  nativeHeight: number;
}

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

const message = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause));

/** The native game window, positioned over the elements returned by this hook. */
export function useGameWindow({
  active,
  client,
  suspended,
  nativeView,
  nativeWidth,
  nativeHeight,
}: GameWindowOptions) {
  // Callback refs publish the actual mounted nodes to state. An effect that
  // merely reads a ref once can run while AnimatePresence still has the old
  // page mounted (or before the new page has mounted), leaving Actions black.
  const [viewportNode, setViewportNode] = useState<HTMLDivElement | null>(null);
  const [areaNode, setAreaNode] = useState<HTMLDivElement | null>(null);
  const viewport = useCallback((node: HTMLDivElement | null) => {
    setViewportNode(node);
  }, []);
  const area = useCallback((node: HTMLDivElement | null) => {
    setAreaNode(node);
  }, []);
  const [windows, setWindows] = useState(false);
  const [embedded, setEmbedded] = useState(false);
  /** Only an explicit press puts the game in the hub; it is never automatic. */
  const [wantsEmbed, setWantsEmbed] = useState(false);
  /** Detach puts the game back on the desktop, so the cleanup must not hide it. */
  const detaching = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [diagnostics, setDiagnostics] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [fits, setFits] = useState(false);
  // A new fit request invalidates work left over from a previous page/settings
  // change. This matters in StrictMode, where effects are mounted twice.
  const fitRun = useRef(0);

  const handle = client?.window ?? null;
  const processId = client?.processId ?? 0;
  const mode = client?.mode ?? "none";
  /** The game window is there and could be put in this page. */
  const ready =
    active && windows && !suspended && mode === "client" && handle !== null && processId > 0;
  const canEmbed = ready && wantsEmbed;

  // A new game window (or a client that went away) starts out on its own again.
  useEffect(() => {
    detaching.current = false;
    setWantsEmbed(false);
  }, [handle, mode]);

  useEffect(() => {
    if (!isTauri()) {
      setWindows(false);
      return;
    }
    let live = true;
    void gameWindowCall<boolean>("game_window_supported", {})
      .then((supported) => {
        if (live) setWindows(supported);
      })
      .catch(() => {
        if (live) setWindows(false);
      });
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    setDiagnostics(null);
  }, [handle]);

  useEffect(() => {
    const element = areaNode;
    const viewportElement = viewportNode;
    let disposed = false;
    let embeddedHere = false;
    let starting: Promise<void> | null = null;
    let frame: number | null = null;
    const unlisten: (() => void)[] = [];
    setEmbedded(false);
    setError(null);

    if (!canEmbed || !element || !viewportElement || !handle) {
      return () => {
        disposed = true;
        // Leaving the page hides the embedded game but keeps it inside the hub;
        // it comes back when this page returns. A game that was never embedded
        // (or was detached) is left alone.
        if (wantsEmbed && !detaching.current) hideGameWindow(handle, processId);
      };
    }

    const rect = (): Rect | null => {
      const bounds = element.getBoundingClientRect();
      if (bounds.width < 2 || bounds.height < 2) return null;
      return { x: bounds.left, y: bounds.top, width: bounds.width, height: bounds.height };
    };
    const viewportRect = (): Rect | null => {
      const bounds = viewportElement.getBoundingClientRect();
      // clientWidth/clientHeight exclude scrollbars and borders. Native child
      // windows do not obey CSS overflow, so clip them to this content rect.
      const width = viewportElement.clientWidth;
      const height = viewportElement.clientHeight;
      if (width < 2 || height < 2) return null;
      return {
        x: bounds.left + viewportElement.clientLeft,
        y: bounds.top + viewportElement.clientTop,
        width,
        height,
      };
    };

    const embed = (): Promise<void> => {
      if (starting) return starting;
      starting = (async () => {
        const bounds = rect();
        const viewportBounds = viewportRect();
        if (!bounds || !viewportBounds || disposed) return;
        await gameWindowCall("embed_game_window", {
          window: handle,
          processId,
          ...bounds,
          viewportX: viewportBounds.x,
          viewportY: viewportBounds.y,
          viewportWidth: viewportBounds.width,
          viewportHeight: viewportBounds.height,
          nativeView,
          nativeWidth,
          nativeHeight,
        });
        if (!disposed) {
          embeddedHere = true;
          setEmbedded(true);
          setError(null);
        }
      })()
        .catch((cause) => {
          if (!disposed) setError(message(cause));
        })
        .finally(() => {
          starting = null;
        });
      return starting;
    };

    const move = async () => {
      if (!embeddedHere) {
        await embed();
        // The first embed may have used the pre-resize rectangle. Apply the
        // current rectangle once it has completed instead of dropping this move.
        if (disposed || !embeddedHere) return;
      }
      const bounds = rect();
      const viewportBounds = viewportRect();
      if (!bounds || !viewportBounds || disposed) return;
      await gameWindowCall("move_game_window", {
        window: handle,
        ...bounds,
        viewportX: viewportBounds.x,
        viewportY: viewportBounds.y,
        viewportWidth: viewportBounds.width,
        viewportHeight: viewportBounds.height,
        nativeView,
        nativeWidth,
        nativeHeight,
      });
    };

    const schedule = () => {
      if (frame !== null || disposed) return;
      frame = requestAnimationFrame(() => {
        frame = null;
        void move().catch((cause) => {
          if (!disposed) setError(message(cause));
        });
      });
    };

    const measureKey = () => {
      const bounds = rect();
      const viewportBounds = viewportRect();
      if (!bounds || !viewportBounds) return "";
      return [
        bounds.x,
        bounds.y,
        bounds.width,
        bounds.height,
        viewportBounds.x,
        viewportBounds.y,
        viewportBounds.width,
        viewportBounds.height,
      ].join(",");
    };

    // The frame can move without resizing (the page's entrance settling, a note
    // in the header, the sidebar). Watching the measured rectangles every frame
    // puts the game on its frame the first time, instead of only after a trip to
    // another page and back.
    let watchFrame: number | null = null;
    let measured = measureKey();
    const watch = () => {
      if (disposed) return;
      watchFrame = requestAnimationFrame(watch);
      const key = measureKey();
      if (key === measured) return;
      measured = key;
      schedule();
    };
    watchFrame = requestAnimationFrame(watch);

    void embed();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
    observer?.observe(element);
    // A fixed-size native frame does not resize when its viewport moves or
    // recenters, so observe the viewport as well as the frame itself.
    observer?.observe(viewportElement);
    viewportElement.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    document.addEventListener("scroll", schedule, true);

    if (isTauri()) {
      const appWindow = getCurrentWindow();
      void Promise.all([appWindow.onResized(schedule), appWindow.onMoved(schedule)])
        .then(([stopResize, stopMove]) => {
          if (disposed) {
            stopResize();
            stopMove();
          } else {
            unlisten.push(stopResize, stopMove);
          }
        })
        .catch(() => undefined);
    }

    return () => {
      disposed = true;
      embeddedHere = false;
      observer?.disconnect();
      if (frame !== null) cancelAnimationFrame(frame);
      if (watchFrame !== null) cancelAnimationFrame(watchFrame);
      window.removeEventListener("resize", schedule);
      document.removeEventListener("scroll", schedule, true);
      viewportElement.removeEventListener("scroll", schedule);
      unlisten.forEach((stop) => stop());
      if (detaching.current) void restoreGameWindow(handle, processId, true);
      else hideGameWindow(handle, processId);
    };
  }, [canEmbed, handle, processId, attempt, nativeView, nativeWidth, nativeHeight, areaNode, viewportNode]);

  // Measure overflow independently of embedding so the empty state and the
  // browser preview use the same no-scrollbar-when-it-fits behavior.
  useEffect(() => {
    const element = viewportNode;
    if (!active || !element) {
      setFits(false);
      return;
    }
    const sync = () => {
      if (!nativeView) {
        setFits(false);
        return;
      }
      setFits(
        element.clientWidth >= nativeWidth &&
          element.clientHeight >= nativeHeight &&
          element.scrollWidth <= element.clientWidth &&
          element.scrollHeight <= element.clientHeight,
      );
    };
    sync();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(sync);
    observer?.observe(element);
    window.addEventListener("resize", sync);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", sync);
    };
  }, [active, nativeView, nativeWidth, nativeHeight, viewportNode]);

  // Fit the outer Hub window around the native frame when the complete frame
  // can fit on the current monitor. If it cannot, keep GamePanel's scrollbars
  // instead of cropping the game, and only shrink an already oversized Hub.
  useEffect(() => {
    const run = ++fitRun.current;
    let cancelled = false;
    const valid = () => !cancelled && fitRun.current === run;

    if (!isTauri() || !active || !nativeView || !windows || !handle || suspended || !viewportNode) {
      return () => {
        cancelled = true;
      };
    }

    const fit = async () => {
      try {
        const appWindow = getCurrentWindow();
        if (!valid()) return;
        // A maximized Hub cannot be resized to the game with setSize. Restore
        // it first; otherwise the full-screen black letterbox remains forever.
        if (await appWindow.isMaximized()) {
          if (!valid()) return;
          await appWindow.unmaximize();
          await new Promise<void>((resolve) => window.setTimeout(resolve, 100));
        }
        if (!valid() || (await appWindow.isMaximized())) return;
        const monitor = await currentMonitor();
        if (!monitor || !valid()) return;
        const scale = await appWindow.scaleFactor();
        if (!Number.isFinite(scale) || scale <= 0 || !valid()) return;
        const workArea = monitor.workArea;
        if (workArea.size.width < 1 || workArea.size.height < 1) return;

        // A resize can change scrollbar presence and therefore the DOM measurements.
        // Re-measure a few times, but never keep fighting a manual window resize.
        for (let pass = 0; pass < 3; pass += 1) {
          if (!valid()) return;
          const viewportElement = viewportNode;
          if (!viewportElement) return;
          const bounds = viewportElement.getBoundingClientRect();
          // The viewport has a symmetric border and no padding. Its border-box
          // size minus those borders is the space it would have without a
          // scrollbar, so removing a scrollbar cannot make the fit overshoot.
          const availableWidth = bounds.width - viewportElement.clientLeft * 2;
          const availableHeight = bounds.height - viewportElement.clientTop * 2;
          if (availableWidth < 1 || availableHeight < 1) return;

          const inner = await appWindow.innerSize();
          if (!valid()) return;
          const targetWidth = Math.max(
            1,
            Math.round(inner.width + (nativeWidth - availableWidth) * scale),
          );
          const targetHeight = Math.max(
            1,
            Math.round(inner.height + (nativeHeight - availableHeight) * scale),
          );
          const outer = await appWindow.outerSize();
          if (!valid()) return;
          const outerDeltaWidth = outer.width - inner.width;
          const outerDeltaHeight = outer.height - inner.height;
          const targetOuterWidth = targetWidth + outerDeltaWidth;
          const targetOuterHeight = targetHeight + outerDeltaHeight;
          const maxInnerWidth = workArea.size.width - outerDeltaWidth;
          const maxInnerHeight = workArea.size.height - outerDeltaHeight;
          if (maxInnerWidth < 1 || maxInnerHeight < 1) return;

          // If the complete game cannot fit, retain scrolling but still keep
          // an already oversized Hub inside the work area. Never grow a
          // smaller Hub just to fill the screen in this fallback case.
          const targetFits =
            targetOuterWidth <= workArea.size.width &&
            targetOuterHeight <= workArea.size.height;
          const requestedWidth = targetFits
            ? targetWidth
            : Math.min(inner.width, maxInnerWidth);
          const requestedHeight = targetFits
            ? targetHeight
            : Math.min(inner.height, maxInnerHeight);
          const requestedOuterWidth = requestedWidth + outerDeltaWidth;
          const requestedOuterHeight = requestedHeight + outerDeltaHeight;
          if (
            requestedOuterWidth > workArea.size.width ||
            requestedOuterHeight > workArea.size.height
          ) {
            return;
          }

          const position = await appWindow.outerPosition();
          if (!valid()) return;
          const centerX = position.x + outer.width / 2;
          const centerY = position.y + outer.height / 2;
          const maxX = workArea.position.x + workArea.size.width - requestedOuterWidth;
          const maxY = workArea.position.y + workArea.size.height - requestedOuterHeight;
          const x = Math.round(
            Math.min(
              Math.max(centerX - requestedOuterWidth / 2, workArea.position.x),
              maxX,
            ),
          );
          const y = Math.round(
            Math.min(
              Math.max(centerY - requestedOuterHeight / 2, workArea.position.y),
              maxY,
            ),
          );
          const sizeChanged = requestedWidth !== inner.width || requestedHeight !== inner.height;
          if (!sizeChanged && x === position.x && y === position.y) return;

          if (sizeChanged) {
            await appWindow.setSize(new PhysicalSize(requestedWidth, requestedHeight));
            if (!valid()) return;
          }
          if (x !== position.x || y !== position.y) {
            await appWindow.setPosition(new PhysicalPosition(x, y));
          }
          if (!sizeChanged) return;
          await new Promise<void>((resolve) => window.setTimeout(resolve, 50));
          const after = await appWindow.innerSize();
          // If the OS clamped the request to its minimum size, don't retry the
          // same request forever. The viewport will retain scrolling instead.
          if (after.width === inner.width && after.height === inner.height) return;
        }
      } catch {
        // A denied/failed window operation leaves the current size and the
        // scroll fallback intact; it must not break embedding the game.
      }
    };

    void fit();
    return () => {
      cancelled = true;
      if (fitRun.current === run) fitRun.current += 1;
    };
  }, [active, nativeView, nativeWidth, nativeHeight, handle, windows, suspended, viewportNode]);

  const focus = useCallback(async () => {
    if (!handle) return;
    try {
      await gameWindowCall("focus_game_window", { window: handle });
    } catch (cause) {
      setError(message(cause));
    }
  }, [handle]);

  const showDiagnostics = useCallback(async () => {
    if (!handle) return;
    setDiagnostics(null);
    try {
      setDiagnostics(await gameWindowCall<string>("game_window_diagnostics", { window: handle }));
    } catch (cause) {
      setDiagnostics(message(cause));
    }
  }, [handle]);

  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  const requestEmbed = useCallback(() => {
    detaching.current = false;
    setWantsEmbed(true);
  }, []);
  /** Takes the game out of the hub and leaves it as a normal window again. */
  const detach = useCallback(() => {
    detaching.current = true;
    setWantsEmbed(false);
    void restoreGameWindow(handle, processId, true);
  }, [handle, processId]);
  const toggleEmbed = useCallback(() => {
    if (embedded) detach();
    else requestEmbed();
  }, [embedded, detach, requestEmbed]);
  const explanation = error ?? emptyMessage(windows, mode, ready, suspended, wantsEmbed);

  return {
    viewport,
    area,
    nativeView,
    nativeWidth,
    nativeHeight,
    embedded,
    error,
    explanation,
    fits,
    handle,
    diagnostics,
    retry,
    focus,
    showDiagnostics,
    /** The game can be embedded from this page right now. */
    ready,
    requestEmbed,
    detach,
    toggleEmbed,
  };
}

export type GameWindowController = ReturnType<typeof useGameWindow>;

function emptyMessage(
  windows: boolean,
  mode: ClientState["mode"] | "none",
  ready: boolean,
  suspended: boolean,
  wanted: boolean,
) {
  if (suspended) return "The game is hidden while a dialog is open.";
  if (!windows) return "The embedded game window works in the Windows desktop app.";
  if (mode === "clientless") return "This account is in clientless mode, which has no game window. Choose a client in General.";
  if (mode === "none") return "Start the client from the General page to play here.";
  if (!ready) return "Waiting for the game window. If it stays here, update RSBot.WebBridge.dll.";
  if (!wanted) return "The game is in its own window. Press Embed game to bring it into the hub.";
  return "Opening the game window…";
}
