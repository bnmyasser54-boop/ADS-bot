import { memo, useState, type MouseEvent } from "react";

import { useOptionalSoundAlerts } from "@/hooks/use-sound-alerts";
import type { LogEntry, LogLevel } from "@/lib/bridge/types";
import { formatClock } from "@/lib/format";
import { cn } from "@/lib/utils";

/** The names the bot's own Log tab uses. */
export const LEVEL_LABELS: Record<LogLevel, string> = {
  notify: "Normal",
  debug: "Debug",
  warning: "Warning",
  error: "Error",
};

const LEVEL_TONES: Record<LogLevel, string> = {
  notify: "",
  debug: "text-muted-foreground",
  warning: "text-warning",
  error: "text-destructive-text",
};

/** Lines younger than this animate in. History just appears. */
const NEW_FOR_MS = 1500;

interface LogLineProps {
  entry: LogEntry;
  showLevel?: boolean;
  /** Matching text is highlighted. */
  query?: string;
}

export const LogLine = memo(function LogLine({ entry, showLevel, query }: LogLineProps) {
  const { time, level, message } = entry;
  const [isNew] = useState(() => Date.now() - time < NEW_FOR_MS);
  const sound = useOptionalSoundAlerts();
  const onContextMenu = sound
    ? (event: MouseEvent<HTMLLIElement>) => {
        event.preventDefault();
        sound.openContextMenu({ message, label: message }, event.clientX, event.clientY);
      }
    : undefined;

  return (
    <li
      className={cn("grid", isNew && "animate-log-line")}
      onContextMenu={onContextMenu}
      title={sound ? "Right-click to choose a sound for this event" : undefined}
    >
      <div className="overflow-hidden">
        <div className="flex gap-3 py-[5px] text-[13px] leading-snug">
          <time
            dateTime={new Date(time).toISOString()}
            className="shrink-0 text-muted-foreground tabular-nums"
          >
            {formatClock(time)}
          </time>
          {showLevel && (
            <span className={cn("w-16 shrink-0 max-sm:sr-only", LEVEL_TONES[level])}>
              {LEVEL_LABELS[level]}
            </span>
          )}
          <span className={cn("min-w-0 flex-1 wrap-anywhere", LEVEL_TONES[level])}>
            {!showLevel && level !== "notify" && (
              <span className="sr-only">{LEVEL_LABELS[level]}: </span>
            )}
            {query ? highlight(message, query) : message}
          </span>
        </div>
      </div>
    </li>
  );
});

function highlight(message: string, query: string) {
  const start = message.toLowerCase().indexOf(query.toLowerCase());
  if (start < 0) return message;
  const end = start + query.length;
  return (
    <>
      {message.slice(0, start)}
      <mark className="rounded-[3px] bg-sand/30 text-inherit">{message.slice(start, end)}</mark>
      {message.slice(end)}
    </>
  );
}
