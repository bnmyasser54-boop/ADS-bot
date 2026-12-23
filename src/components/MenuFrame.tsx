import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import type { ConnectionState } from "@/lib/bridge/types";
import { needsCharacter, type View } from "@/lib/pages";
import { cn } from "@/lib/utils";

interface MenuFrameProps {
  view: View;
  connection: ConnectionState;
  inGame: boolean;
  onConnect: () => void;
  /** Null when the bridge hasn't sent any settings. */
  children: ReactNode;
}

/** These use the height of the window and scroll inside. */
const FILLS: View[] = ["chat", "map", "plugins"];

/** Wraps every bot menu. Says why it's locked, and locks it. */
export function MenuFrame({ view, connection, inGame, onConnect, children }: MenuFrameProps) {
  const offline = connection !== "connected";
  const fills = FILLS.includes(view);

  let notice: string | null = null;
  if (connection === "connecting") notice = "Connecting to the bridge…";
  else if (offline) notice = "Disconnected. Nothing here reaches the bot until the bridge is back.";
  else if (!children) notice = "This bridge doesn't send the bot's settings yet.";
  else if (needsCharacter(view) && !inGame) {
    notice = "No character is in game. The bot keeps this menu per character, so log one in to use it.";
  }

  return (
    <div className={cn("flex flex-col gap-3 lg:gap-4", fills && "@min-[43rem]/main:h-full")}>
      {notice && (
        <div className="glass dunes:veiled flex min-h-13 shrink-0 flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-2.5 lg:px-5">
          <p role="status">{notice}</p>
          {connection === "disconnected" && (
            <Button size="sm" onClick={onConnect}>
              Reconnect
            </Button>
          )}
        </div>
      )}
      {children && (
        <fieldset
          disabled={notice !== null}
          className={cn(
            "min-w-0",
            fills && "@min-[43rem]/main:min-h-0 @min-[43rem]/main:flex-1",
          )}
        >
          {children}
        </fieldset>
      )}
    </div>
  );
}
