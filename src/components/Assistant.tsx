import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  Bot,
  ChevronRight,
  Coins,
  MapPin,
  MessageCircle,
  Play,
  Search,
  Sparkles,
  Square,
  Swords,
  TrendingUp,
  TriangleAlert,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { emit } from "@tauri-apps/api/event";
import { toast } from "sonner";

import type { BotData } from "@/lib/bridge/data";
import type { BotCommand, ConnectionState, HubStatus, LogEntry } from "@/lib/bridge/types";
import { useAssistantInsights } from "@/hooks/use-assistant";
import { formatDuration, formatNumber } from "@/lib/format";
import {
  ASSISTANT_HOTKEY_LABELS,
  type AssistantSettings,
  type AssistantSnapshot,
  type Insight,
  type InsightKind,
} from "@/lib/assistant";
import { PAGE_GROUPS, type View } from "@/lib/pages";
import { cn } from "@/lib/utils";

interface AssistantProps {
  settings: AssistantSettings;
  connection: ConnectionState;
  status: HubStatus | null;
  data: BotData | null;
  logs: LogEntry[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onNavigate: (view: View) => void;
  onRun: (command: BotCommand) => void;
  /** The notes window is open, so notes go there instead of a toast. */
  notesWindow?: boolean;
}

const KIND_ICON: Record<InsightKind, LucideIcon> = {
  progress: Sparkles,
  performance: TrendingUp,
  loot: Coins,
  combat: Swords,
  warning: TriangleAlert,
  chat: MessageCircle,
  system: Bot,
};

const TONE_CLASS: Record<Insight["tone"], string> = {
  info: "text-muted-foreground",
  success: "text-primary",
  warning: "text-warning",
  danger: "text-destructive-text",
};

interface Item {
  id: string;
  group: "Note" | "Action" | "Page";
  title: string;
  detail?: string;
  icon: LucideIcon;
  tone?: Insight["tone"];
  /** Extra words the search matches on. */
  keywords?: string;
  run: () => void;
}

/** Does this key press match the assistant's shortcut? */
function matchesHotkey(event: KeyboardEvent, hotkey: AssistantSettings["hotkey"]): boolean {
  if (hotkey === "ctrl+k") return event.ctrlKey && !event.shiftKey && event.key.toLowerCase() === "k";
  if (hotkey === "ctrl+space") return event.ctrlKey && event.code === "Space";
  return event.ctrlKey && event.shiftKey && event.key.toLowerCase() === "a";
}

function etaText(percent: number, perHour: number): string | null {
  if (perHour <= 0 || percent >= 100) return null;
  const minutes = ((100 - percent) / perHour) * 60;
  if (!Number.isFinite(minutes) || minutes <= 0) return null;
  if (minutes < 1) return "under a minute to the next level";
  if (minutes < 90) return `~${Math.round(minutes)} min to the next level`;
  return `~${(minutes / 60).toFixed(1)} h to the next level`;
}

/**
 * The assistant: one shortcut opens a palette with the numbers that matter,
 * quick actions, every page, and the notes it noticed — a level, a drop, a
 * unique, a death, a spot that pays better than the last one.
 */
export function Assistant({
  settings,
  connection,
  status,
  data,
  logs,
  open,
  onOpenChange,
  onNavigate,
  onRun,
  notesWindow = false,
}: AssistantProps) {
  const { insights, snapshot } = useAssistantInsights({ connection, status, data, logs, settings });
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const announcedAt = useRef(0);

  // The shortcut opens and closes the palette from anywhere in the Hub.
  useEffect(() => {
    if (!settings.enabled) return;
    const onKey = (event: KeyboardEvent) => {
      if (!matchesHotkey(event, settings.hotkey)) return;
      event.preventDefault();
      onOpenChange(!open);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onOpenChange, open, settings.enabled, settings.hotkey]);

  // A new note can also drop in as a small notification.
  useEffect(() => {
    const newest = insights[0];
    if (!newest || newest.at <= announcedAt.current) return;
    announcedAt.current = newest.at;
    if (!settings.announce) return;
    if (notesWindow) {
      // Its own window: visible over the embedded game too.
      void emit("assistant-note", newest);
      return;
    }
    const options = { description: newest.detail };
    if (newest.tone === "success") toast.success(newest.title, options);
    else if (newest.tone === "warning") toast.warning(newest.title, options);
    else if (newest.tone === "danger") toast.error(newest.title, options);
    else toast(newest.title, options);
  }, [insights, notesWindow, settings.announce]);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setIndex(0);
    const timer = window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => window.clearTimeout(timer);
  }, [open]);

  const items = useMemo<Item[]>(() => {
    const list: Item[] = [];
    for (const insight of insights.slice(0, 6)) {
      list.push({
        id: `note-${insight.id}`,
        group: "Note",
        title: insight.title,
        detail: insight.detail,
        icon: KIND_ICON[insight.kind],
        tone: insight.tone,
        keywords: "note insight",
        run: () => {
          if (insight.view) onNavigate(insight.view);
          onOpenChange(false);
        },
      });
    }
    const run = (command: BotCommand) => () => {
      onRun(command);
      onOpenChange(false);
    };
    list.push(
      { id: "action-start", group: "Action", title: "Start bot", detail: "Run the bot base", icon: Play, keywords: "play run", run: run("start") },
      { id: "action-stop", group: "Action", title: "Stop bot", detail: "Stop the bot base", icon: Square, keywords: "halt", run: run("stop") },
      { id: "action-here", group: "Action", title: "Train here", detail: "Set the training area to where the character stands", icon: MapPin, keywords: "area position", run: run("here") },
      { id: "action-buff", group: "Action", title: "Cast buffs", detail: "Ask the bot to cast its buffs", icon: Zap, keywords: "buff skill", run: run("buff") },
      { id: "action-show", group: "Action", title: "Show character", detail: "Ask the bot to show the character window", icon: Bot, keywords: "window", run: run("show") },
    );
    for (const page of PAGE_GROUPS.flat()) {
      list.push({
        id: `page-${page.view}`,
        group: "Page",
        title: page.label,
        detail: "Open this page",
        icon: page.icon,
        keywords: "go to page",
        run: () => {
          onNavigate(page.view);
          onOpenChange(false);
        },
      });
    }
    return list;
  }, [insights, onNavigate, onOpenChange, onRun]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return items;
    return items.filter((item) =>
      `${item.title} ${item.detail ?? ""} ${item.group} ${item.keywords ?? ""}`
        .toLowerCase()
        .includes(needle),
    );
  }, [items, query]);

  const active = Math.min(index, Math.max(0, filtered.length - 1));

  useEffect(() => {
    if (!open) return;
    const element = listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`);
    element?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  if (!open) return null;

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setIndex((current) => (filtered.length ? (current + 1) % filtered.length : 0));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setIndex((current) => (filtered.length ? (current - 1 + filtered.length) % filtered.length : 0));
    } else if (event.key === "Enter") {
      event.preventDefault();
      filtered[active]?.run();
    } else if (event.key === "Escape") {
      event.preventDefault();
      onOpenChange(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[65] flex justify-center bg-[oklch(0.12_0.02_210/0.45)] px-3 pt-[10vh] backdrop-blur-[2px]"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onOpenChange(false);
      }}
    >
      <div className="flex h-fit max-h-[78dvh] w-[min(94vw,42rem)] flex-col overflow-hidden rounded-2xl border bg-popover text-popover-foreground shadow-2xl">
        <div className="flex items-center gap-2 border-b px-4">
          <Search aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setIndex(0);
            }}
            onKeyDown={onKeyDown}
            placeholder="Ask, search or run a command…"
            aria-label="Search the assistant"
            className="h-12 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
          <kbd className="shrink-0 rounded border px-1.5 py-0.5 text-[11px] text-muted-foreground">
            {ASSISTANT_HOTKEY_LABELS[settings.hotkey]}
          </kbd>
        </div>

        <Snapshot snapshot={snapshot} settings={settings} connection={connection} />

        <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
          {filtered.length === 0 ? (
            <p className="px-2 py-6 text-center text-sm text-muted-foreground">
              Nothing matches “{query}”.
            </p>
          ) : (
            <ul className="grid gap-0.5">
              {filtered.map((item, position) => (
                <li key={item.id}>
                  <button
                    type="button"
                    data-index={position}
                    onPointerEnter={() => setIndex(position)}
                    onClick={item.run}
                    className={cn(
                      "flex w-full items-start gap-3 rounded-lg px-2.5 py-2 text-left outline-none transition-colors",
                      position === active ? "bg-accent" : "hover:bg-accent/60",
                    )}
                  >
                    <item.icon
                      aria-hidden="true"
                      className={cn(
                        "mt-0.5 size-4 shrink-0",
                        item.tone ? TONE_CLASS[item.tone] : "text-muted-foreground",
                      )}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-medium">{item.title}</span>
                      {item.detail && (
                        <span className="block truncate text-xs text-muted-foreground">
                          {item.detail}
                        </span>
                      )}
                    </span>
                    <span className="shrink-0 text-[11px] text-muted-foreground">{item.group}</span>
                    <ChevronRight aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex items-center gap-3 border-t px-4 py-2 text-[11px] text-muted-foreground">
          <span className="flex items-center gap-1">
            <ArrowDown className="size-3" /> choose
          </span>
          <span>Enter to run</span>
          <span>Esc to close</span>
        </div>
      </div>
    </div>
  );
}

function Snapshot({
  snapshot,
  settings,
  connection,
}: {
  snapshot: AssistantSnapshot;
  settings: AssistantSettings;
  connection: ConnectionState;
}) {
  const eta = settings.eta ? etaText(snapshot.expPercent, snapshot.expPerHour) : null;
  const goalLeft = settings.goalLevel > snapshot.level ? settings.goalLevel - snapshot.level : 0;
  if (!snapshot.character) {
    return (
      <div className="border-b px-4 py-3 text-[13px] text-muted-foreground">
        {connection === "connected" ? "Waiting for a character in game." : "Not connected to the bot."}
      </div>
    );
  }
  return (
    <div className="grid gap-2 border-b px-4 py-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-sm font-semibold">{snapshot.character}</span>
        <span className="text-xs text-muted-foreground tabular-nums">
          Level {snapshot.level} · {snapshot.expPercent.toFixed(1)}% to the next
        </span>
        <span
          className={cn(
            "rounded-full border px-2 py-0.5 text-[11px] font-medium",
            snapshot.running ? "border-primary/40 text-primary" : "border-border text-muted-foreground",
          )}
        >
          {snapshot.running ? "Running" : "Stopped"}
        </span>
        {snapshot.activity && (
          <span className="truncate text-xs text-muted-foreground">{snapshot.activity}</span>
        )}
      </div>

      <div className="flex items-center gap-2">
        <VitalLine label="HP" ratio={snapshot.hpRatio} className="bg-hp" />
        <VitalLine label="MP" ratio={snapshot.mpRatio} className="bg-mp" />
      </div>

      {settings.showRates && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
          <span>
            <span className="text-muted-foreground">EXP / hour </span>
            <span className="font-medium tabular-nums">{snapshot.expPerHour.toFixed(1)}%</span>
          </span>
          <span>
            <span className="text-muted-foreground">Gold / hour </span>
            <span className="font-medium tabular-nums">
              {formatNumber(Math.round(snapshot.goldPerHour))}
            </span>
          </span>
          <span>
            <span className="text-muted-foreground">Kills / hour </span>
            <span className="font-medium tabular-nums">
              {formatNumber(Math.round(snapshot.killsPerHour))}
            </span>
          </span>
          <span>
            <span className="text-muted-foreground">Session </span>
            <span className="font-medium tabular-nums">
              {formatDuration(snapshot.sessionSeconds * 1000)}
            </span>
          </span>
          {goalLeft > 0 && (
            <span>
              <span className="text-muted-foreground">Goal </span>
              <span className="font-medium">Lv {settings.goalLevel} · {goalLeft} to go</span>
            </span>
          )}
        </div>
      )}

      <div className="flex items-center gap-3">
        {eta && <span className="text-xs text-primary">{eta}</span>}
        {settings.sparkline && <Sparkline points={snapshot.expTrend} />}
      </div>
    </div>
  );
}

function Sparkline({ points }: { points: number[] }) {
  const recent = points.slice(-24);
  if (recent.length < 2) return null;
  const max = Math.max(...recent, 1);
  const min = Math.min(...recent, 0);
  const span = Math.max(1e-6, max - min);
  const coords = recent
    .map((value, index) => {
      const x = (index / (recent.length - 1)) * 100;
      const y = 18 - ((value - min) / span) * 16;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  return (
    <svg
      viewBox="0 0 100 20"
      preserveAspectRatio="none"
      className="h-4 min-w-24 flex-1 text-primary"
      aria-label="EXP per hour over the last few minutes"
    >
      <polyline
        points={coords}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

function VitalLine({
  label,
  ratio,
  className,
}: {
  label: string;
  ratio: number;
  className: string;
}) {
  const percent = Math.max(0, Math.min(1, ratio)) * 100;
  return (
    <span className="flex flex-1 items-center gap-2">
      <span className="w-6 text-[11px] text-muted-foreground">{label}</span>
      <span className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-secondary">
        <span
          className={cn("absolute inset-y-0 left-0 rounded-full", className)}
          style={{ width: `${percent}%` }}
        />
      </span>
      <span className="w-9 text-right text-[11px] text-muted-foreground tabular-nums">
        {Math.round(percent)}%
      </span>
    </span>
  );
}
