import type { ReactNode } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Copy, Minus, Square, X } from "lucide-react";

import { OasisLogo } from "@/components/OasisLogo";
import { cn } from "@/lib/utils";

/** Replaces the native title bar. Tauri handles dragging and double-click to maximize. */
export function TitleBar({ maximized }: { maximized: boolean }) {
  const appWindow = getCurrentWindow();

  return (
    // Above dialogs, and clickable while one is open, so the window can always be moved.
    <div
      data-tauri-drag-region
      className="pointer-events-auto relative z-[60] flex h-9 shrink-0 items-center justify-between border-b bg-background/60 select-none"
    >
      <div className="pointer-events-none flex items-center gap-2 pl-3 text-[13px] text-muted-foreground">
        <OasisLogo className="size-4" />
        OasisBot Hub
      </div>
      <div className="flex h-full">
        <WindowButton label="Minimize" onClick={() => void appWindow.minimize()}>
          <Minus className="size-4" />
        </WindowButton>
        <WindowButton
          label={maximized ? "Restore" : "Maximize"}
          onClick={() => void appWindow.toggleMaximize()}
        >
          {maximized ? <Copy className="size-3.5 -scale-x-100" /> : <Square className="size-3.5" />}
        </WindowButton>
        <WindowButton
          label="Close to tray"
          onClick={() => void appWindow.close()}
          className="hover:bg-destructive hover:text-white"
        >
          <X className="size-4" />
        </WindowButton>
      </div>
    </div>
  );
}

interface WindowButtonProps {
  label: string;
  onClick: () => void;
  className?: string;
  children: ReactNode;
}

function WindowButton({ label, onClick, className, children }: WindowButtonProps) {
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cn(
        "grid h-full w-11 place-items-center text-muted-foreground transition-colors hover:bg-accent hover:text-foreground",
        className,
      )}
    >
      {children}
    </button>
  );
}
