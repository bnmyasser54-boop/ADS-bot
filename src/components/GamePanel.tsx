import { useEffect, useRef, useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Gamepad2, MousePointer2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { ClientState } from "@/lib/bridge/data";
import { gameWindowCall, hideGameWindow } from "@/lib/game-window";
import { cn } from "@/lib/utils";

interface GamePanelProps {
  client: ClientState | null;
  /** A dialog or another account is in front; don't leave a native window over it. */
  suspended: boolean;
  /** Resize the black frame to the requested game size instead of filling the viewport. */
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

/** The native game window, positioned over this element by the desktop app. */
export function GamePanel({ client, suspended, nativeView, nativeWidth, nativeHeight }: GamePanelProps) {
  const viewport = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const [windows, setWindows] = useState(false);
  const [embedded, setEmbedded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [diagnostics, setDiagnostics] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  const handle = client?.window ?? null;
  const processId = client?.processId ?? 0;
  const mode = client?.mode ?? "none";
  const canEmbed = windows && !suspended && mode === "client" && handle !== null && processId > 0;

  useEffect(() => {
    if (!isTauri()) return;
    let live = true;
    void gameWindowCall<boolean>("game_window_supported", {})
      .then((supported) => {
        if (live) setWindows(supported);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    const element = area.current;
    const viewportElement = viewport.current;
    let disposed = false;
    let embeddedHere = false;
    let starting: Promise<void> | null = null;
    let frame: number | null = null;
    const unlisten: (() => void)[] = [];
    setEmbedded(false);
    setError(null);
    setDiagnostics(null);

    if (!canEmbed || !element || !handle) {
      return () => {
        disposed = true;
        hideGameWindow(handle);
      };
    }

    const rect = (): Rect | null => {
      const bounds = element.getBoundingClientRect();
      if (bounds.width < 2 || bounds.height < 2) return null;
      return { x: bounds.left, y: bounds.top, width: bounds.width, height: bounds.height };
    };
    const viewportRect = (): Rect | null => {
      if (!viewportElement) return null;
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
      if (!embeddedHere) return embed();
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

    void embed();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
    observer?.observe(element);
    // A fixed-size native frame does not resize when its viewport moves or
    // recenters, so observe the viewport as well as the frame itself.
    if (viewportElement) {
      observer?.observe(viewportElement);
      viewportElement.addEventListener("scroll", schedule, { passive: true });
    }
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
      window.removeEventListener("resize", schedule);
      document.removeEventListener("scroll", schedule, true);
      viewportElement?.removeEventListener("scroll", schedule);
      unlisten.forEach((stop) => stop());
      hideGameWindow(handle);
    };
  }, [canEmbed, handle, processId, attempt, nativeView, nativeWidth, nativeHeight]);

  const focus = async () => {
    if (!handle) return;
    try {
      await gameWindowCall("focus_game_window", { window: handle });
    } catch (cause) {
      setError(message(cause));
    }
  };

  const showDiagnostics = async () => {
    if (!handle) return;
    try {
      setDiagnostics(await gameWindowCall<string>("game_window_diagnostics", { window: handle }));
    } catch (cause) {
      setDiagnostics(message(cause));
    }
  };

  const explanation = error ?? emptyMessage(windows, mode, canEmbed, suspended);

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 px-1">
        <div>
          <h2 className="text-[15px] font-semibold">Game</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Click the game to use its keyboard and mouse. Leaving Actions hides it here.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="ghost" size="sm" onClick={() => void showDiagnostics()} disabled={!handle}>
            Native status
          </Button>
          <Button variant="outline" size="sm" onClick={() => void focus()} disabled={!embedded}>
            <MousePointer2 /> Focus game
          </Button>
        </div>
      </div>

      {diagnostics && (
        <details className="shrink-0 rounded-md border border-border px-3 py-2 text-xs" open>
          <summary className="cursor-pointer select-none">Native window diagnostics</summary>
          <pre className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap break-all font-mono">
            {diagnostics}
          </pre>
        </details>
      )}

      <div
        ref={viewport}
        className={cn(
          "relative min-h-0 flex-1 rounded-xl border border-border",
          nativeView ? "overflow-auto bg-background" : "overflow-hidden bg-black",
        )}
      >
        <div
          className={cn("flex h-full w-full", nativeView && "items-center justify-center")}
          style={nativeView ? { minWidth: nativeWidth, minHeight: nativeHeight } : undefined}
        >
          <div
            ref={area}
            aria-label="Embedded game window"
            className={cn(
              "relative overflow-hidden rounded-xl border border-border bg-black",
              nativeView ? "shrink-0" : "h-full w-full",
            )}
            style={nativeView ? { width: nativeWidth, height: nativeHeight } : undefined}
          >
            {!embedded && (
              <div className="absolute inset-0 grid place-items-center p-6 text-center">
                <div className="max-w-md">
                  <Gamepad2 className="mx-auto mb-3 size-8 text-muted-foreground" aria-hidden="true" />
                  <p className="text-sm text-muted-foreground">{explanation}</p>
                  {error && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="mt-4"
                      onClick={() => setAttempt((value) => value + 1)}
                    >
                      Try again
                    </Button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function emptyMessage(windows: boolean, mode: ClientState["mode"] | "none", canEmbed: boolean, suspended: boolean) {
  if (suspended) return "The game is hidden while a dialog is open.";
  if (!windows) return "The embedded game window works in the Windows desktop app. The Commands tab still works here.";
  if (mode === "clientless") return "This account is in clientless mode, which has no game window. Choose a client in General.";
  if (mode === "none") return "Start the client from the General page to play here.";
  if (canEmbed) return "Opening the game window…";
  return "Waiting for the game window. If it stays here, update RSBot.WebBridge.dll.";
}
