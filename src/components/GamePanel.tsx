import { Gamepad2, MonitorDown } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { GameWindowController } from "@/hooks/use-game-window";
import { cn } from "@/lib/utils";

interface GamePanelProps {
  game: GameWindowController;
}

/** The native game window, positioned over this element by the desktop app. */
export function GamePanel({ game }: GamePanelProps) {
  const {
    viewport,
    area,
    nativeView,
    nativeWidth,
    nativeHeight,
    embedded,
    error,
    explanation,
    ready,
    fits,
    retry,
    requestEmbed,
  } = game;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div
        ref={viewport}
        className={cn(
          "relative min-h-0 flex-1 rounded-xl border border-border bg-black",
          nativeView && !fits ? "overflow-auto" : "overflow-hidden",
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
                  {ready && !error && (
                    <Button size="sm" className="mt-4 gap-2" onClick={requestEmbed}>
                      <MonitorDown />
                      Embed game
                    </Button>
                  )}
                  {error && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="mt-4"
                      onClick={retry}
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
