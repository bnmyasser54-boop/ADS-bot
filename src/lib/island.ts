import type { View } from "./pages";

/**
 * The dynamic island: a small assistant that stays on screen, shows the numbers
 * that matter at a glance, and points out what is worth noticing — a level, a
 * drop, a unique, a death, a spot that pays better than the last one.
 */

export const ISLAND_MODES = ["dynamic", "notifications", "off"] as const;
export type IslandMode = (typeof ISLAND_MODES)[number];

export const ISLAND_POSITIONS = [
  "top-center",
  "top-left",
  "top-right",
  "bottom-center",
  "bottom-left",
  "bottom-right",
] as const;
export type IslandPosition = (typeof ISLAND_POSITIONS)[number];

export const ISLAND_POSITION_LABELS: Record<IslandPosition, string> = {
  "top-center": "Top centre",
  "top-left": "Top left",
  "top-right": "Top right",
  "bottom-center": "Bottom centre",
  "bottom-left": "Bottom left",
  "bottom-right": "Bottom right",
};

export const ISLAND_SCOPES = ["all", "actions"] as const;
export type IslandScope = (typeof ISLAND_SCOPES)[number];

export const INSIGHT_KINDS = [
  "progress",
  "performance",
  "loot",
  "combat",
  "warning",
  "system",
] as const;
export type InsightKind = (typeof INSIGHT_KINDS)[number];

export const INSIGHT_KIND_LABELS: Record<InsightKind, string> = {
  progress: "Progress",
  performance: "Performance",
  loot: "Loot",
  combat: "Combat",
  warning: "Warnings",
  system: "Bot and connection",
};

export const INSIGHT_KIND_HINTS: Record<InsightKind, string> = {
  progress: "Levels, skills and masteries going up.",
  performance: "EXP and kill rates rising or falling.",
  loot: "Gold and items dropped or picked up.",
  combat: "Uniques nearby, items to use.",
  warning: "Low HP or MP, deaths, a full inventory, buffs ending.",
  system: "The bot, the server queue and the connection.",
};

export interface IslandSettings {
  enabled: boolean;
  mode: IslandMode;
  position: IslandPosition;
  /** Every page, or only the game page. */
  scope: IslandScope;
  /** Seconds an insight stays open before the island folds again. */
  hold: number;
  /** The groups of insights that are on. */
  kinds: InsightKind[];
  /** Show EXP/hr and the rest in the folded island. */
  showRates: boolean;
}

export const ISLAND_HOLD = { min: 2, max: 60, normal: 8 };

export function defaultIslandSettings(): IslandSettings {
  return {
    enabled: true,
    mode: "dynamic",
    position: "top-center",
    scope: "all",
    hold: ISLAND_HOLD.normal,
    kinds: [...INSIGHT_KINDS],
    showRates: true,
  };
}

export function normaliseIslandSettings(value: unknown): IslandSettings {
  const base = defaultIslandSettings();
  if (typeof value !== "object" || value === null) return base;
  const stored = value as Partial<IslandSettings>;
  const kinds = Array.isArray(stored.kinds)
    ? INSIGHT_KINDS.filter((kind) => (stored.kinds as unknown[]).includes(kind))
    : base.kinds;
  return {
    enabled: typeof stored.enabled === "boolean" ? stored.enabled : base.enabled,
    mode: ISLAND_MODES.includes(stored.mode as IslandMode) ? (stored.mode as IslandMode) : base.mode,
    position: ISLAND_POSITIONS.includes(stored.position as IslandPosition)
      ? (stored.position as IslandPosition)
      : base.position,
    scope: ISLAND_SCOPES.includes(stored.scope as IslandScope)
      ? (stored.scope as IslandScope)
      : base.scope,
    hold:
      typeof stored.hold === "number" && Number.isFinite(stored.hold)
        ? Math.min(ISLAND_HOLD.max, Math.max(ISLAND_HOLD.min, Math.round(stored.hold)))
        : base.hold,
    kinds,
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
  view?: View;
  /** Epoch milliseconds. */
  at: number;
}

/** What the island shows while it is folded. */
export interface IslandSnapshot {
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
}
