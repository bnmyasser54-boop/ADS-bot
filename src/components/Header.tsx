import { useEffect, useState } from "react";
import { Activity, Check, Loader2, MonitorDown, MonitorUp, MousePointer2, Plug, Rocket, Sparkles, Unplug } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";

import { CommandButton } from "@/components/CommandButton";
import { OasisLogo } from "@/components/OasisLogo";
import { StatusDot, type DotTone } from "@/components/StatusDot";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useNow } from "@/hooks/use-now";
import type { BotCommand, ConnectionState, HubStatus } from "@/lib/bridge/types";
import { getAvailability } from "@/lib/commands";
import { formatDuration } from "@/lib/format";
import { findPage, type View } from "@/lib/pages";
import { cn } from "@/lib/utils";

const CONNECTION: Record<ConnectionState, { label: string; tone: DotTone }> = {
  connected: { label: "Connected", tone: "live" },
  connecting: { label: "Connecting", tone: "waiting" },
  disconnected: { label: "Disconnected", tone: "off" },
};

export interface GameHeaderControls {
  handle: string | null;
  embedded: boolean;
  /** The game window is there and can be embedded right now. */
  ready: boolean;
  diagnostics: string | null;
  onFocus: () => void;
  onNativeStatus: () => void;
  /** Puts the game in the page, or takes it back out as a normal window. */
  onToggleEmbed: () => void;
}

interface HeaderProps {
  view: View;
  connection: ConnectionState;
  status: HubStatus | null;
  pending: BotCommand[];
  /** When the last setting reached the bot. */
  savedAt: number | null;
  onRun: (command: BotCommand) => void;
  onManageConnection: () => void;
  /** Present when the account's bot program can be opened from here. */
  onLaunch?: () => void;
  launching?: boolean;
  gameControls?: GameHeaderControls;
  /** Opens the assistant palette. */
  onOpenAssistant?: () => void;
  /** The keys that open it, shown on the button. */
  assistantHotkey?: string;
  nativeStatusOpen?: boolean;
  onNativeStatusOpenChange?: (open: boolean) => void;
}

export function Header({
  view,
  connection,
  status,
  pending,
  savedAt,
  onRun,
  onManageConnection,
  onLaunch,
  launching = false,
  gameControls,
  onOpenAssistant,
  assistantHotkey,
  nativeStatusOpen = false,
  onNativeStatusOpenChange,
}: HeaderProps) {
  const { label, tone } = CONNECTION[connection];
  const PlugIcon = connection === "disconnected" ? Unplug : Plug;
  // Those two have start and stop buttons of their own.
  const showRunControl = view !== "dashboard" && view !== "actions";
  const showGameControls = view === "actions" && gameControls !== undefined;
  const compactConnection = showRunControl || showGameControls;

  return (
    <header className="flex h-14 shrink-0 items-center gap-3 max-md:px-3">
      {/* On phones the page title needs that space next to the start button. */}
      <OasisLogo
        className={cn("size-8 shrink-0 md:hidden", showRunControl && "max-sm:hidden")}
      />
      <h1 className="type-display truncate text-xl font-semibold">{findPage(view).label}</h1>
      <SavedNote at={savedAt} />

      <div className="ml-auto flex shrink-0 items-center gap-1 lg:gap-2">
        {onLaunch && (
          <Button
            variant="secondary"
            onClick={onLaunch}
            disabled={launching}
            aria-label="Open the OasisBot program for this account"
            title="Open this account's bot. The hub connects to its bridge by itself."
            className="gap-2 max-sm:px-3"
          >
            {launching ? <Loader2 className="animate-spin" /> : <Rocket />}
            <span className="max-sm:hidden">{launching ? "Opening…" : "Open bot"}</span>
          </Button>
        )}
        {showRunControl && (
          <RunControl connection={connection} status={status} pending={pending} onRun={onRun} />
        )}
        {showGameControls && gameControls && (
          <>
            <Button
              variant={gameControls.embedded ? "outline" : "default"}
              size="sm"
              onClick={gameControls.onToggleEmbed}
              disabled={!gameControls.embedded && !gameControls.ready}
              aria-label={gameControls.embedded ? "Detach game" : "Embed game"}
              title={
                gameControls.embedded
                  ? "Take the game out of the hub and leave it as a normal window."
                  : "Show the game inside this page."
              }
              className="gap-2 max-sm:px-2"
            >
              {gameControls.embedded ? <MonitorUp /> : <MonitorDown />}
              <span className="max-xl:hidden">
                {gameControls.embedded ? "Detach game" : "Embed game"}
              </span>
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={gameControls.onNativeStatus}
              disabled={!gameControls.handle}
              aria-label="Native status"
              title="Inspect the embedded native window"
              className="gap-2 max-sm:px-2"
            >
              <Activity />
              <span className="max-xl:hidden">Native status</span>
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={gameControls.onFocus}
              disabled={!gameControls.embedded}
              aria-label="Focus game"
              className="gap-2 max-sm:px-2"
            >
              <MousePointer2 />
              <span className="max-xl:hidden">Focus game</span>
            </Button>
          </>
        )}
        {onOpenAssistant && (
          <Button
            variant="ghost"
            size="sm"
            onClick={onOpenAssistant}
            aria-label="Open the assistant"
            title={`Open the assistant (${assistantHotkey ?? "Ctrl + K"})`}
            className="gap-2 max-sm:px-2"
          >
            <Sparkles />
            <span className="max-lg:hidden">Assistant</span>
            {assistantHotkey && (
              <kbd className="hidden rounded border px-1 text-[10px] text-muted-foreground xl:inline">
                {assistantHotkey}
              </kbd>
            )}
          </Button>
        )}
        <Button
          variant="ghost"
          onClick={onManageConnection}
          aria-label={`${label}. Manage bridge connection`}
          className="gap-2.5 px-3 text-foreground max-sm:px-2"
        >
          <StatusDot tone={tone} />
          {compactConnection && <PlugIcon className="sm:hidden" />}
          <span className={cn(compactConnection && "max-sm:hidden")}>{label}</span>
        </Button>
        <ThemeToggle />
      </div>

      {gameControls && onNativeStatusOpenChange && (
        <Dialog open={nativeStatusOpen} onOpenChange={onNativeStatusOpenChange}>
          <DialogContent className="sm:max-w-2xl">
            <DialogHeader>
              <DialogTitle>Native status</DialogTitle>
              <DialogDescription>
                Native window geometry and DPI details for the embedded game.
              </DialogDescription>
            </DialogHeader>
            <pre className="max-h-[60dvh] overflow-auto whitespace-pre-wrap break-all rounded-md border bg-background p-3 font-mono text-xs">
              {gameControls.diagnostics ?? "Reading native window…"}
            </pre>
          </DialogContent>
        </Dialog>
      )}
    </header>
  );
}

/** The bot has a Save button. The hub doesn't need one, but should say so. */
function SavedNote({ at }: { at: number | null }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (at === null) return;
    setVisible(true);
    const timer = setTimeout(() => setVisible(false), 1800);
    return () => clearTimeout(timer);
  }, [at]);

  return (
    <span role="status" className="text-[13px] text-muted-foreground max-sm:sr-only">
      <AnimatePresence>
        {visible && (
          <motion.span
            className="flex items-center gap-1.5"
            initial={{ opacity: 0, x: -6 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
          >
            <Check aria-hidden="true" className="size-3.5 text-primary" />
            Saved
          </motion.span>
        )}
      </AnimatePresence>
    </span>
  );
}

function RunControl({
  connection,
  status,
  pending,
  onRun,
}: Pick<HeaderProps, "connection" | "status" | "pending" | "onRun">) {
  const running = status?.running ?? false;
  const command = running ? "stop" : "start";
  const now = useNow(running);

  return (
    <div className="flex items-center gap-3">
      {running && status?.startedAt != null && (
        <span className="text-muted-foreground tabular-nums max-lg:hidden">
          Running {formatDuration(now - status.startedAt)}
        </span>
      )}
      <CommandButton
        command={command}
        availability={getAvailability(command, connection, status)}
        pending={pending.includes(command)}
        onRun={onRun}
        variant={running ? "destructive" : "default"}
        className="min-w-28"
      />
    </div>
  );
}
