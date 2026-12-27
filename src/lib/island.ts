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
  "free",
] as const;
export type IslandPosition = (typeof ISLAND_POSITIONS)[number];

export const ISLAND_POSITION_LABELS: Record<IslandPosition, string> = {
  "top-center": "Top centre",
  "top-left": "Top left",
  "top-right": "Top right",
  "bottom-center": "Bottom centre",
  "bottom-left": "Bottom left",
  "bottom-right": "Bottom right",
  free: "Free: drag it anywhere",
};

export const ISLAND_SURFACES = ["hub", "desktop"] as const;
export type IslandSurface = (typeof ISLAND_SURFACES)[number];

export const ISLAND_SCOPES = ["all", "actions"] as const;
export type IslandScope = (typeof ISLAND_SCOPES)[number];

export const INSIGHT_KINDS = [
  "progress",
  "performance",
  "loot",
  "combat",
  "warning",
  "chat",
  "system",
] as const;

/** Kinds added after the first release, on by default for settings saved before them. */
const NEW_KINDS: InsightKind[] = ["chat"];
export type InsightKind = (typeof INSIGHT_KINDS)[number];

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
  /** Where the free island sits, as a fraction of the window. */
  freeX: number;
  freeY: number;
  /** Inside the Hub window, or in its own window over the desktop. */
  surface: IslandSurface;
  /** Time to the next level. */
  eta: boolean;
  /** Minutes without a kill while the bot runs. Zero turns it off. */
  stuckMinutes: number;
  /** A chat line that names the character. */
  mentions: boolean;
  /** The EXP-per-hour line in the open island. */
  sparkline: boolean;
  /** Start, stop and here buttons. */
  actions: boolean;
  /** The level the character is working towards. Zero turns it off. */
  goalLevel: number;
}

export const STUCK_MINUTES = { min: 1, max: 60, normal: 5 };
export const GOAL_LEVEL = { min: 0, max: 140 };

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
    freeX: 0.5,
    freeY: 0.03,
    surface: "hub",
    eta: true,
    stuckMinutes: STUCK_MINUTES.normal,
    mentions: true,
    sparkline: true,
    actions: true,
    goalLevel: 0,
  };
}

export function normaliseIslandSettings(value: unknown): IslandSettings {
  const base = defaultIslandSettings();
  if (typeof value !== "object" || value === null) return base;
  const stored = value as Partial<IslandSettings>;
  const kinds = Array.isArray(stored.kinds)
    ? INSIGHT_KINDS.filter(
        (kind) => (stored.kinds as unknown[]).includes(kind) || NEW_KINDS.includes(kind),
      )
    : base.kinds;
  const fraction = (value: unknown, fallback: number) =>
    typeof value === "number" && Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : fallback;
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
    freeX: fraction(stored.freeX, base.freeX),
    freeY: fraction(stored.freeY, base.freeY),
    surface: ISLAND_SURFACES.includes(stored.surface as IslandSurface)
      ? (stored.surface as IslandSurface)
      : base.surface,
    eta: typeof stored.eta === "boolean" ? stored.eta : base.eta,
    stuckMinutes:
      typeof stored.stuckMinutes === "number" && Number.isFinite(stored.stuckMinutes)
        ? Math.min(STUCK_MINUTES.max, Math.max(STUCK_MINUTES.min, Math.round(stored.stuckMinutes)))
        : base.stuckMinutes,
    mentions: typeof stored.mentions === "boolean" ? stored.mentions : base.mentions,
    sparkline: typeof stored.sparkline === "boolean" ? stored.sparkline : base.sparkline,
    actions: typeof stored.actions === "boolean" ? stored.actions : base.actions,
    goalLevel:
      typeof stored.goalLevel === "number" && Number.isFinite(stored.goalLevel)
        ? Math.min(GOAL_LEVEL.max, Math.max(GOAL_LEVEL.min, Math.round(stored.goalLevel)))
        : base.goalLevel,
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
  /** EXP per hour at each trend point, oldest first. */
  expTrend: number[];
}
