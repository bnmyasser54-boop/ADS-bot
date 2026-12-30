/**
 * The assistant: a command palette with the numbers that matter, quick
 * actions and the pages, plus a short note whenever something is worth
 * noticing — a level, a drop, a unique, a death, a spot that pays better.
 */

export const ASSISTANT_HOTKEYS = ["ctrl+k", "ctrl+space", "ctrl+shift+a"] as const;
export type AssistantHotkey = (typeof ASSISTANT_HOTKEYS)[number];

export const ASSISTANT_HOTKEY_LABELS: Record<AssistantHotkey, string> = {
  "ctrl+k": "Ctrl + K",
  "ctrl+space": "Ctrl + Space",
  "ctrl+shift+a": "Ctrl + Shift + A",
};

export const INSIGHT_KINDS = [
  "progress",
  "performance",
  "loot",
  "combat",
  "warning",
  "chat",
  "system",
] as const;
export type InsightKind = (typeof INSIGHT_KINDS)[number];

/** Kinds added after the first release, on by default for settings saved before them. */
const NEW_KINDS: InsightKind[] = ["chat"];

export const INSIGHT_KIND_LABELS: Record<InsightKind, string> = {
  progress: "Progress",
  performance: "Performance",
  loot: "Loot",
  combat: "Combat",
  warning: "Warnings",
  chat: "Chat mentions",
  system: "Bot and connection",
};

export const INSIGHT_KIND_HINTS: Record<InsightKind, string> = {
  progress: "Levels, skills and masteries going up.",
  performance: "EXP and kill rates rising or falling.",
  loot: "Gold and items dropped or picked up.",
  combat: "Uniques nearby, items to use.",
  warning: "Low HP or MP, deaths, a full inventory, buffs ending.",
  chat: "A chat line that names your character.",
  system: "The bot, the server queue and the connection.",
};

export interface AssistantSettings {
  enabled: boolean;
  /** The keyboard shortcut that opens the assistant. */
  hotkey: AssistantHotkey;
  /** A small notification for each new note. */
  announce: boolean;
  /** The groups of notes that are on. */
  kinds: InsightKind[];
  /** Minutes without a kill while the bot runs. Zero turns it off. */
  stuckMinutes: number;
  /** A chat line that names the character. */
  mentions: boolean;
  /** The level the character is working towards. Zero turns it off. */
  goalLevel: number;
  /** Time to the next level. */
  eta: boolean;
  /** The EXP-per-hour line in the assistant. */
  sparkline: boolean;
  /** EXP/hr and the rest of the session numbers. */
  showRates: boolean;
}

export const STUCK_MINUTES = { min: 1, max: 60, normal: 5 };
export const GOAL_LEVEL = { min: 0, max: 140 };

export function defaultAssistantSettings(): AssistantSettings {
  return {
    enabled: true,
    hotkey: "ctrl+k",
    announce: true,
    kinds: [...INSIGHT_KINDS],
    stuckMinutes: STUCK_MINUTES.normal,
    mentions: true,
    goalLevel: 0,
    eta: true,
    sparkline: true,
    showRates: true,
  };
}

export function normaliseAssistantSettings(value: unknown): AssistantSettings {
  const base = defaultAssistantSettings();
  if (typeof value !== "object" || value === null) return base;
  const stored = value as Partial<AssistantSettings>;
  const kinds = Array.isArray(stored.kinds)
    ? INSIGHT_KINDS.filter(
        (kind) => (stored.kinds as unknown[]).includes(kind) || NEW_KINDS.includes(kind),
      )
    : base.kinds;
  return {
    enabled: typeof stored.enabled === "boolean" ? stored.enabled : base.enabled,
    hotkey: ASSISTANT_HOTKEYS.includes(stored.hotkey as AssistantHotkey)
      ? (stored.hotkey as AssistantHotkey)
      : base.hotkey,
    announce: typeof stored.announce === "boolean" ? stored.announce : base.announce,
    kinds,
    stuckMinutes:
      typeof stored.stuckMinutes === "number" && Number.isFinite(stored.stuckMinutes)
        ? Math.min(STUCK_MINUTES.max, Math.max(STUCK_MINUTES.min, Math.round(stored.stuckMinutes)))
        : base.stuckMinutes,
    mentions: typeof stored.mentions === "boolean" ? stored.mentions : base.mentions,
    goalLevel:
      typeof stored.goalLevel === "number" && Number.isFinite(stored.goalLevel)
        ? Math.min(GOAL_LEVEL.max, Math.max(GOAL_LEVEL.min, Math.round(stored.goalLevel)))
        : base.goalLevel,
    eta: typeof stored.eta === "boolean" ? stored.eta : base.eta,
    sparkline: typeof stored.sparkline === "boolean" ? stored.sparkline : base.sparkline,
    showRates: typeof stored.showRates === "boolean" ? stored.showRates : base.showRates,
  };
}

export interface Insight {
  /** Unique for one happening, so the same news is never shown twice. */
  id: string;
  kind: InsightKind;
  tone: "info" | "success" | "warning" | "danger";
  title: string;
  detail?: string;
  /** A page that shows more about it. */
  view?: import("./pages").View;
  /** Epoch milliseconds. */
  at: number;
}

/** What the assistant shows at the top. */
export interface AssistantSnapshot {
  character: string | null;
  level: number;
  hpRatio: number;
  mpRatio: number;
  expPercent: number;
  activity: string;
  running: boolean;
  expPerHour: number;
  goldPerHour: number;
  killsPerHour: number;
  deaths: number;
  sessionSeconds: number;
  /** EXP per hour at each trend point, oldest first. */
  expTrend: number[];
}
