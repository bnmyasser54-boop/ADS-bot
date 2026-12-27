import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Bot,
  ChevronRight,
  Coins,
  MapPin,
  MessageCircle,
  Play,
  Sparkles,
  Square,
  Swords,
  TrendingUp,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";

import type { BotData } from "@/lib/bridge/data";
import type { BotCommand, ConnectionState, HubStatus, LogEntry } from "@/lib/bridge/types";
import { useIslandInsights } from "@/hooks/use-island";
import { formatDuration, formatNumber } from "@/lib/format";
import {
  type Insight,
  type InsightKind,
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
  onNavigate: (view: View) => void;
  /** Start, stop and here. */
  onCommand?: (command: BotCommand) => void;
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

const SPRING = { type: "spring", stiffness: 420, damping: 34, mass: 0.7 } as const;

/** 26rem: how wide the island is when it is open. */
const OPEN_WIDTH = 416;

/**
 * The assistant: the numbers you always want, and a short line whenever
 * something is worth noticing. Dynamic mode folds into a small pill and opens
 * when something happens or when the mouse is on it; notifications mode drops
 * the lines in like a notification.
 */
export function DynamicIsland({
  settings,
  connection,
  status,
  data,
  logs,
  onNavigate,
  onCommand,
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
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [settings.mode]);

  if (!settings.enabled || settings.mode === "off") return null;

  const open = hovering || banner !== null;
  const openView = (insight: Insight) => {
    if (!insight.view) return;
    onNavigate(insight.view);
    setBanner(null);
    setHovering(false);
  };

  if (settings.mode === "notifications") {
    const live = insights.filter((insight) => now - insight.at < settings.hold * 1000).slice(0, 3);
    return (
      <div className="flex w-[24rem] flex-col gap-2" aria-live="polite">
        <AnimatePresence initial={false}>
          {live.map((insight) => (
            <motion.div
              key={insight.id}
              layout
              initial={{ opacity: 0, y: -22, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, scale: 0.94, transition: { duration: 0.18 } }}
              transition={SPRING}
            >
              <InsightCard insight={insight} onOpen={openView} />
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    );
  }

  return (
    <div
      onMouseEnter={() => setHovering(true)}
      onMouseLeave={() => setHovering(false)}
      onFocus={() => setHovering(true)}
      onBlur={() => setHovering(false)}
    >
      <motion.div
        layout
        initial={{ opacity: 0, scale: 0.9, y: -8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={SPRING}
        className="overflow-hidden rounded-[1.375rem] border bg-popover/92 text-popover-foreground shadow-[0_18px_50px_-20px_var(--glass-shadow)] backdrop-blur-md"
        // A fixed width: the island lives in a window of its own, and the
        // window is resized to this. A vw width would shrink to the window and
        // the window would never grow.
        style={{ width: open ? OPEN_WIDTH : undefined }}
        aria-live="polite"
      >
        <AnimatePresence mode="wait" initial={false}>
          {open ? (
            <motion.div
              key="open"
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.18 }}
            >
              <Expanded
                snapshot={snapshot}
                insights={insights}
                settings={settings}
                connection={connection}
                onOpen={openView}
                onCommand={onCommand}
              />
            </motion.div>
          ) : (
            <motion.div
              key="pill"
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ duration: 0.14 }}
            >
              <Pill snapshot={snapshot} settings={settings} connection={connection} />
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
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
    <div className="flex cursor-pointer items-center gap-2.5 px-3.5 py-2 text-left" aria-label="Assistant">
      <motion.span
        className={cn(
          "size-2 shrink-0 rounded-full",
          connection !== "connected"
            ? "bg-destructive"
            : snapshot.running
              ? "bg-primary"
              : "bg-muted-foreground",
        )}
        animate={
          snapshot.running
            ? { scale: [1, 1.35, 1], opacity: [1, 0.75, 1] }
            : { scale: 1, opacity: 1 }
        }
        transition={snapshot.running ? { duration: 1.8, repeat: Infinity, ease: "easeInOut" } : undefined}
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
    </div>
  );
}

function MiniBar({ ratio, className }: { ratio: number; className: string }) {
  const percent = Math.max(0, Math.min(1, ratio)) * 100;
  return (
    <span className="relative block h-1.5 w-8 overflow-hidden rounded-full bg-secondary">
      <motion.span
        className={cn("absolute inset-y-0 left-0 rounded-full", className)}
        animate={{ width: `${percent}%` }}
        transition={{ duration: 0.25 }}
      />
    </span>
  );
}

/** How long until the next level, in a short form. */
function etaText(percent: number, perHour: number): string | null {
  if (perHour <= 0 || percent >= 100) return null;
  const minutes = ((100 - percent) / perHour) * 60;
  if (!Number.isFinite(minutes) || minutes <= 0) return null;
  if (minutes < 1) return "under a minute to the next level";
  if (minutes < 90) return `~${Math.round(minutes)} min to the next level`;
  return `~${(minutes / 60).toFixed(1)} h to the next level`;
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
      const y = 22 - ((value - min) / span) * 20;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  return (
    <div className="grid gap-1">
      <svg viewBox="0 0 100 24" preserveAspectRatio="none" className="h-6 w-full" aria-hidden="true">
        <motion.polyline
          points={coords}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          vectorEffect="non-scaling-stroke"
          className="text-primary"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 0.6 }}
        />
      </svg>
      <p className="text-[11px] text-muted-foreground">
        EXP per hour, last {recent.length} points ({Math.round((recent.length * 10) / 60)} min)
      </p>
    </div>
  );
}

function Expanded({
  snapshot,
  insights,
  settings,
  connection,
  onOpen,
  onCommand,
}: {
  snapshot: IslandSnapshot;
  insights: Insight[];
  settings: IslandSettings;
  connection: ConnectionState;
  onOpen: (insight: Insight) => void;
  onCommand?: (command: BotCommand) => void;
}) {
  const eta = settings.eta ? etaText(snapshot.expPercent, snapshot.expPerHour) : null;
  const goalLeft = settings.goalLevel > snapshot.level ? settings.goalLevel - snapshot.level : 0;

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
          {eta && <p className="text-xs text-primary">{eta}</p>}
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

      {goalLeft > 0 && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-border/60 bg-secondary/40 px-2.5 py-1.5 text-xs">
          <span className="text-muted-foreground">Goal</span>
          <span className="font-medium">
            Level {settings.goalLevel} · {goalLeft} to go
          </span>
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

      {settings.sparkline && snapshot.character && <Sparkline points={snapshot.expTrend} />}

      {settings.actions && onCommand && (
        <div className="flex flex-wrap gap-2" data-no-drag>
          {snapshot.running ? (
            <button
              type="button"
              onClick={() => onCommand("stop")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium transition-colors hover:bg-accent"
            >
              <Square className="size-3.5" />
              Stop bot
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onCommand("start")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium transition-colors hover:bg-accent"
            >
              <Play className="size-3.5" />
              Start bot
            </button>
          )}
          <button
            type="button"
            onClick={() => onCommand("here")}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium transition-colors hover:bg-accent"
            title="Set the training area to where the character stands"
          >
            <MapPin className="size-3.5" />
            Train here
          </button>
        </div>
      )}

      {insights.length > 0 ? (
        <ul className="grid max-h-56 gap-1 overflow-y-auto pr-1" data-no-drag>
          <AnimatePresence initial={false}>
            {insights.slice(0, 6).map((insight) => (
              <motion.li
                key={insight.id}
                layout
                initial={{ opacity: 0, x: -12 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 12, transition: { duration: 0.14 } }}
                transition={SPRING}
              >
                <InsightRow insight={insight} onOpen={onOpen} />
              </motion.li>
            ))}
          </AnimatePresence>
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
        <motion.span
          className={cn("absolute inset-y-0 left-0 rounded-full", className)}
          animate={{ width: `${percent}%` }}
          transition={{ duration: 0.25 }}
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
    "flex w-full items-start gap-2 rounded-2xl border bg-popover/92 px-3.5 py-2.5 text-left text-popover-foreground shadow-[0_18px_50px_-20px_var(--glass-shadow)] backdrop-blur-md";

  if (!insight.view) return <div className={className}>{body}</div>;
  return (
    <button
      type="button"
      onClick={() => onOpen(insight)}
      className={cn(className, "transition-colors hover:bg-accent")}
    >
      {body}
    </button>
  );
}
