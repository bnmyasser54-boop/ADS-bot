import { memo, useMemo, useState } from "react";
import { Copy, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { LEVEL_LABELS, LogLine } from "@/components/LogLine";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { LOG_LEVELS, type LogEntry, type LogLevel } from "@/lib/bridge/types";
import { formatClock } from "@/lib/format";

interface LogsViewProps {
  /** Newest first. */
  logs: LogEntry[];
  /** Whether the bot writes a log at all. Null if the bridge doesn't say. */
  recording: boolean | null;
  onRecordingChange: (recording: boolean) => void;
  onClear: () => void;
  onRestore: (entries: LogEntry[]) => void;
}

const lines = (count: number) => `${count} ${count === 1 ? "line" : "lines"}`;

export const LogsView = memo(function LogsView({
  logs,
  recording,
  onRecordingChange,
  onClear,
  onRestore,
}: LogsViewProps) {
  const [query, setQuery] = useState("");
  const [levels, setLevels] = useState<LogLevel[]>([...LOG_LEVELS]);
  const term = query.trim();

  const counts = useMemo(() => {
    const totals: Record<LogLevel, number> = { notify: 0, debug: 0, warning: 0, error: 0 };
    for (const entry of logs) totals[entry.level]++;
    return totals;
  }, [logs]);

  const entries = useMemo(() => {
    const needle = term.toLowerCase();
    return logs.filter(
      ({ level, message }) => levels.includes(level) && message.toLowerCase().includes(needle),
    );
  }, [logs, levels, term]);

  async function copy() {
    // Oldest first reads better once it's pasted somewhere.
    const text = [...entries]
      .reverse()
      .map(({ time, level, message }) => `${formatClock(time)} [${LEVEL_LABELS[level]}] ${message}`)
      .join("\n");
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`Copied ${lines(entries.length)}`);
    } catch {
      toast.error("Couldn't copy the log", {
        description: "This window isn't allowed to use the clipboard.",
      });
    }
  }

  function clear() {
    const cleared = logs;
    onClear();
    toast(`Cleared ${lines(cleared.length)}`, {
      action: { label: "Undo", onClick: () => onRestore(cleared) },
    });
  }

  function resetFilters() {
    setQuery("");
    setLevels([...LOG_LEVELS]);
  }

  return (
    <Card className="dunes:veiled h-full min-h-96 gap-0 overflow-hidden py-0">
      <div className="flex shrink-0 flex-wrap items-center gap-2.5 border-b p-3 lg:px-4">
        <div className="relative min-w-44 flex-1 lg:max-w-80">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            aria-label="Search logs"
            placeholder="Search logs"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="pl-9"
          />
        </div>

        <ToggleGroup
          type="multiple"
          variant="outline"
          spacing={1.5}
          aria-label="Levels to show"
          value={levels}
          onValueChange={(next) => setLevels(next as LogLevel[])}
          className="max-sm:order-last max-sm:w-full max-sm:flex-wrap"
        >
          {LOG_LEVELS.map((level) => (
            <ToggleGroupItem
              key={level}
              value={level}
              className="cursor-pointer gap-1.5 text-muted-foreground max-sm:h-8 max-sm:flex-1 max-sm:gap-1 max-sm:px-1.5 max-sm:text-[13px]"
            >
              {LEVEL_LABELS[level]}
              <span className="text-xs text-muted-foreground tabular-nums">{counts[level]}</span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>

        <div className="ml-auto flex items-center gap-1">
          {recording !== null && (
            <label className="mr-2 flex cursor-pointer items-center gap-2.5">
              Enabled
              <Switch checked={recording} onCheckedChange={onRecordingChange} />
            </label>
          )}
          <Button variant="ghost" onClick={copy} disabled={!entries.length} className="px-3">
            <Copy />
            <span className="max-lg:sr-only">Copy</span>
          </Button>
          <Button variant="ghost" onClick={clear} disabled={!logs.length} className="px-3">
            <Trash2 />
            <span className="max-lg:sr-only">Clear</span>
          </Button>
        </div>
      </div>

      {entries.length ? (
        <ul
          role="log"
          aria-live="off"
          aria-label="Bot log, newest first"
          tabIndex={0}
          className="min-h-0 flex-1 overflow-y-auto px-4 py-2.5 outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset lg:px-5"
        >
          {entries.map((entry) => (
            <LogLine key={entry.id} entry={entry} query={term} showLevel />
          ))}
        </ul>
      ) : (
        <div className="grid flex-1 place-content-center justify-items-center gap-3 p-8 text-center text-muted-foreground">
          {logs.length ? (
            <>
              <p>None of the {lines(logs.length)} match these filters.</p>
              <Button variant="outline" onClick={resetFilters}>
                Reset filters
              </Button>
            </>
          ) : (
            <p>
              {recording === false
                ? "The log is turned off."
                : "The log is empty. New lines appear as the bot works."}
            </p>
          )}
        </div>
      )}
    </Card>
  );
});
