import { memo, useMemo } from "react";

import { LogLine } from "@/components/LogLine";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import type { LogEntry } from "@/lib/bridge/types";
import { cn } from "@/lib/utils";

const VISIBLE_ENTRIES = 40;

interface RecentActivityProps {
  logs: LogEntry[];
  onOpenLogs: () => void;
  className?: string;
}

/** The latest log lines, newest first, without the debug noise. */
export const RecentActivity = memo(function RecentActivity({
  logs,
  onOpenLogs,
  className,
}: RecentActivityProps) {
  const entries = useMemo(
    () => logs.filter((entry) => entry.level !== "debug").slice(0, VISIBLE_ENTRIES),
    [logs],
  );

  return (
    <Card className={cn("gap-0 overflow-hidden py-0", className)}>
      <div className="flex shrink-0 items-center justify-between gap-3 border-b py-2.5 pr-1 pl-4 lg:pr-2 lg:pl-5">
        <CardTitle>Recent activity</CardTitle>
        <Button variant="ghost" size="sm" onClick={onOpenLogs}>
          Open log
        </Button>
      </div>
      {entries.length ? (
        <ul
          role="log"
          aria-live="off"
          aria-label="Recent activity"
          tabIndex={0}
          className="min-h-0 flex-1 overflow-y-auto mask-b-from-[calc(100%-2.5rem)] px-4 pt-2 pb-9 outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset @max-[43rem]/main:max-h-80 lg:px-5"
        >
          {entries.map((entry) => (
            <LogLine key={entry.id} entry={entry} />
          ))}
        </ul>
      ) : (
        <p className="px-4 py-6 text-muted-foreground lg:px-5">
          Nothing yet. What the bot does shows up here.
        </p>
      )}
    </Card>
  );
});
