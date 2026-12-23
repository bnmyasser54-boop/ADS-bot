import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import type { BotConfig } from "@/lib/bridge/config";
import type { ConnectionState } from "@/lib/bridge/types";
import { needsCharacter, settingsOf, type View } from "@/lib/pages";
import { cn } from "@/lib/utils";

interface MenuFrameProps {
  view: View;
  connection: ConnectionState;
  inGame: boolean;
  /** Settings sections the bridge left out. */
  missing: (keyof BotConfig)[];
  onConnect: () => void;
  /** Null when the bridge hasn't sent any settings. */
  children: ReactNode;
}

/** These use the height of the window and scroll inside. */
const FILLS: View[] = ["chat", "map", "plugins"];

/** Wraps every bot menu. Says why it's locked, and locks it. */
export function MenuFrame({ view, connection, inGame, missing, onConnect, children }: MenuFrameProps) {
  const offline = connection !== "connected";
  const fills = FILLS.includes(view);

  const incomplete = settingsOf(view).some((section) => missing.includes(section));

  let notice: string | null = null;
  if (connection === "connecting") notice = "Connecting to the bridge…";
  else if (offline) notice = "Disconnected. Nothing here reaches the bot until the bridge is back.";
  else if (!children) notice = "The bot hasn't sent its settings. Its Log page may say why.";
  else if (needsCharacter(view) && !inGame) {
    notice = "No character is in game. The bot keeps this menu per character, so log one in to use it.";
  } else if (incomplete) {
    notice =
      "The bot didn't send this page's settings, so it's hidden instead of guessed. Check that RSBot.WebBridge.dll is as new as this hub.";
  }
  // Without the real settings there is nothing true to show here.
  const shown = !incomplete && !(needsCharacter(view) && !inGame);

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
      {children && shown && (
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
