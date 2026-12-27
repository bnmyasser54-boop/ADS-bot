import { useEffect, useRef, useState } from "react";
import {
  Bot,
  ChevronRight,
  Coins,
  Sparkles,
  Swords,
  TrendingUp,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";

import type { BotData } from "@/lib/bridge/data";
import type { ConnectionState, HubStatus, LogEntry } from "@/lib/bridge/types";
import { useIslandInsights } from "@/hooks/use-island";
import { formatDuration, formatNumber } from "@/lib/format";
import {
  type Insight,
  type InsightKind,
  type IslandPosition,
  type IslandSettings,
  type IslandSnapshot,
} from "@/lib/island";
import type { View } from "@/lib/pages";
import { cn } from "@/lib/utils";

interface DynamicIslandProps {
  settings: IslandSettings;
  connection: ConnectionState;
  status: HubStatus | null;
  data: BotData | null;
  logs: LogEntry[];
  view: View;
  onNavigate: (view: View) => void;
}

const POSITION_CLASS: Record<IslandPosition, string> = {
  "top-center": "top-3 left-1/2 -translate-x-1/2 items-center",
  "top-left": "top-3 left-3 items-start",
  "top-right": "top-3 right-3 items-end",
  "bottom-center": "bottom-3 left-1/2 -translate-x-1/2 items-center",
  "bottom-left": "bottom-3 left-3 items-start",
  "bottom-right": "bottom-3 right-3 items-end",
};

const KIND_ICON: Record<InsightKind, LucideIcon> = {
  progress: Sparkles,
  performance: TrendingUp,
  loot: Coins,
  combat: Swords,
  warning: TriangleAlert,
  system: Bot,
};

const TONE_CLASS: Record<Insight["tone"], string> = {
  info: "text-muted-foreground",
  success: "text-primary",
  warning: "text-warning",
  danger: "text-destructive-text",
};

/**
 * The assistant that stays on screen: the numbers you always want, and a short
 * line whenever something is worth noticing. Dynamic mode folds into a small
 * pill and opens when something happens or when the mouse is on it;
 * notifications mode drops the lines in like a notification.
 */
export function DynamicIsland({
  settings,
  connection,
  status,
  data,
  logs,
  view,
  onNavigate,
}: DynamicIslandProps) {
  const { insights, snapshot } = useIslandInsights({ connection, status, data, logs, settings });
  const [hovering, setHovering] = useState(false);
  const [banner, setBanner] = useState<Insight | null>(null);
  const newestAt = useRef(0);
  const [now, setNow] = useState(() => Date.now());

  // The newest line opens the island for a moment.
  useEffect(() => {
    const newest = insights[0];
    if (!newest || newest.at <= newestAt.current) return;
    newestAt.current = newest.at;
    setBanner(newest);
  }, [insights]);

  useEffect(() => {
    if (!banner) return;
    const timer = window.setTimeout(() => setBanner(null), settings.hold * 1000);
    return () => window.clearTimeout(timer);
  }, [banner, settings.hold]);

  // Notification cards fall away on their own, so the page needs a clock.
  useEffect(() => {
    if (settings.mode !== "notifications") return;
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, [settings.mode]);

  if (!settings.enabled || settings.mode === "off") return null;
  if (settings.scope === "actions" && view !== "actions") return null;

  const open = hovering || banner !== null;
  const openView = (insight: Insight) => {
    if (!insight.view) return;
    onNavigate(insight.view);
    setBanner(null);
    setHovering(false);
  };

  if (settings.mode === "notifications") {
    const live = insights.filter((insight) => now - insight.at < settings.hold * 1000).slice(0, 3);
    if (!live.length) return null;
    return (
      <div
        className={cn(
          "pointer-events-none fixed z-40 flex w-[min(92vw,24rem)] flex-col gap-2",
          POSITION_CLASS[settings.position],
        )}
        aria-live="polite"
      >
        {live.map((insight) => (
          <InsightCard key={insight.id} insight={insight} onOpen={openView} />
        ))}
      </div>
    );
  }

  return (
    <div
      className={cn(
        "pointer-events-none fixed z-40 flex w-[min(92vw,28rem)] flex-col gap-2",
        POSITION_CLASS[settings.position],
      )}
    >
      <div
        className={cn(
          "pointer-events-auto max-w-full rounded-[1.375rem] border bg-popover/92 text-popover-foreground shadow-[0_18px_50px_-20px_var(--glass-shadow)] backdrop-blur-md",
          open ? "w-full" : "w-fit",
        )}
        onMouseEnter={() => setHovering(true)}
        onMouseLeave={() => setHovering(false)}
        onFocus={() => setHovering(true)}
        onBlur={() => setHovering(false)}
        aria-live="polite"
      >
        {open ? (
          <Expanded
            snapshot={snapshot}
            insights={insights}
            settings={settings}
            connection={connection}
            onOpen={openView}
          />
        ) : (
          <Pill snapshot={snapshot} settings={settings} connection={connection} />
        )}
      </div>
    </div>
  );
}

function Pill({
  snapshot,
  settings,
  connection,
}: {
  snapshot: IslandSnapshot;
  settings: IslandSettings;
  connection: ConnectionState;
}) {
  return (
    <button
      type="button"
      className="flex cursor-pointer items-center gap-2.5 rounded-[1.375rem] px-3.5 py-2 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
      aria-label="Open the assistant"
    >
      <span
        className={cn(
          "size-2 shrink-0 rounded-full",
          connection !== "connected"
            ? "bg-destructive"
            : snapshot.running
              ? "bg-primary"
              : "bg-muted-foreground",
        )}
      />
      <span className="max-w-40 truncate text-[13px] font-medium">
        {snapshot.character ?? "No character"}
      </span>
      {snapshot.character && (
        <span className="text-xs text-muted-foreground tabular-nums">Lv {snapshot.level}</span>
      )}
      {snapshot.character && (
        <span className="flex items-center gap-1">
          <MiniBar ratio={snapshot.hpRatio} className="bg-hp" />
          <MiniBar ratio={snapshot.mpRatio} className="bg-mp" />
        </span>
      )}
      {snapshot.activity && (
        <span className="max-w-28 truncate text-xs text-muted-foreground">{snapshot.activity}</span>
      )}
      {settings.showRates && snapshot.character && (
        <span className="text-xs text-muted-foreground tabular-nums">
          {snapshot.expPerHour.toFixed(1)}% / h
        </span>
      )}
    </button>
  );
}

function MiniBar({ ratio, className }: { ratio: number; className: string }) {
  const percent = Math.max(0, Math.min(1, ratio)) * 100;
  return (
    <span className="relative block h-1.5 w-8 overflow-hidden rounded-full bg-secondary">
      <span
        className={cn("absolute inset-y-0 left-0 rounded-full", className)}
        style={{ width: `${percent}%` }}
      />
    </span>
  );
}

function Expanded({
  snapshot,
  insights,
  settings,
  connection,
  onOpen,
}: {
  snapshot: IslandSnapshot;
  insights: Insight[];
  settings: IslandSettings;
  connection: ConnectionState;
  onOpen: (insight: Insight) => void;
}) {
  return (
    <div className="grid gap-3 p-3.5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">
            {snapshot.character ?? "No character in game"}
          </p>
          <p className="truncate text-xs text-muted-foreground">
            {snapshot.character
              ? `Level ${snapshot.level} · ${snapshot.expPercent.toFixed(1)}% to the next${
                  snapshot.activity ? ` · ${snapshot.activity}` : ""
                }`
              : connection === "connected"
                ? "Waiting for a character"
                : "Not connected to the bot"}
          </p>
        </div>
        <span
          className={cn(
            "shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium",
            snapshot.running
              ? "border-primary/40 text-primary"
              : "border-border text-muted-foreground",
          )}
        >
          {snapshot.running ? "Running" : "Stopped"}
        </span>
      </div>

      {snapshot.character && (
        <div className="grid gap-1.5">
          <VitalLine label="HP" ratio={snapshot.hpRatio} className="bg-hp" />
          <VitalLine label="MP" ratio={snapshot.mpRatio} className="bg-mp" />
        </div>
      )}

      {settings.showRates && snapshot.character && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Figure label="EXP / hour" value={`${snapshot.expPerHour.toFixed(1)}%`} />
          <Figure label="Gold / hour" value={formatNumber(Math.round(snapshot.goldPerHour))} />
          <Figure label="Kills / hour" value={formatNumber(Math.round(snapshot.killsPerHour))} />
          <Figure label="Session" value={formatDuration(snapshot.sessionSeconds * 1000)} />
        </div>
      )}

      {insights.length > 0 ? (
        <ul className="grid max-h-56 gap-1 overflow-y-auto pr-1">
          {insights.slice(0, 6).map((insight) => (
            <li key={insight.id}>
              <InsightRow insight={insight} onOpen={onOpen} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-muted-foreground">Nothing to report yet.</p>
      )}
    </div>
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
    <div className="flex items-center gap-2">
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
    </div>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-border/60 bg-secondary/40 px-2 py-1.5">
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className="text-[13px] font-medium tabular-nums">{value}</p>
    </div>
  );
}

function InsightRow({ insight, onOpen }: { insight: Insight; onOpen: (insight: Insight) => void }) {
  const Icon = KIND_ICON[insight.kind];
  const content = (
    <>
      <Icon aria-hidden="true" className={cn("mt-0.5 size-4 shrink-0", TONE_CLASS[insight.tone])} />
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] leading-snug font-medium">{insight.title}</span>
        {insight.detail && (
          <span className="block text-xs leading-snug text-muted-foreground">{insight.detail}</span>
        )}
      </span>
      {insight.view && (
        <ChevronRight aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      )}
    </>
  );

  if (!insight.view) {
    return <div className="flex items-start gap-2 rounded-lg px-2 py-1.5">{content}</div>;
  }
  return (
    <button
      type="button"
      onClick={() => onOpen(insight)}
      className="flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left outline-none transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      {content}
    </button>
  );
}

function InsightCard({
  insight,
  onOpen,
}: {
  insight: Insight;
  onOpen: (insight: Insight) => void;
}) {
  const Icon = KIND_ICON[insight.kind];
  const body = (
    <>
      <Icon aria-hidden="true" className={cn("mt-0.5 size-4 shrink-0", TONE_CLASS[insight.tone])} />
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] leading-snug font-medium">{insight.title}</span>
        {insight.detail && (
          <span className="block text-xs leading-snug text-muted-foreground">{insight.detail}</span>
        )}
      </span>
      {insight.view && (
        <ChevronRight aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      )}
    </>
  );

  const className =
    "pointer-events-auto flex w-full items-start gap-2 rounded-2xl border bg-popover/92 px-3.5 py-2.5 text-left text-popover-foreground shadow-[0_18px_50px_-20px_var(--glass-shadow)] backdrop-blur-md";

  if (!insight.view) return <div className={className}>{body}</div>;
  return (
    <button type="button" onClick={() => onOpen(insight)} className={cn(className, "transition-colors hover:bg-accent")}>
      {body}
    </button>
  );
}
