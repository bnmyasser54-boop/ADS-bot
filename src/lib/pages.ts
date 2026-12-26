import {
  Backpack,
  ChartNoAxesColumn,
  Flame,
  Gamepad2,
  HeartPulse,
  LayoutDashboard,
  Map,
  MessageSquareText,
  MonitorCog,
  Puzzle,
  ScrollText,
  ShoppingBag,
  SlidersHorizontal,
  Swords,
  Users,
  Volume2,
  type LucideIcon,
} from "lucide-react";

import type { BotConfig } from "@/lib/bridge/config";

export const VIEWS = [
  "dashboard",
  "actions",
  "general",
  "training",
  "skills",
  "protection",
  "party",
  "inventory",
  "items",
  "map",
  "statistics",
  "sounds",
  "chat",
  "log",
  "plugins",
  "settings",
] as const;
export type View = (typeof VIEWS)[number];

export interface Page {
  view: View;
  label: string;
  icon: LucideIcon;
}

export const HUB_PAGES: Page[] = [
  { view: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { view: "actions", label: "Actions", icon: Gamepad2 },
];

/** The bot's own menus, in its order. */
export const BOT_MENUS: Page[] = [
  { view: "general", label: "General", icon: MonitorCog },
  { view: "training", label: "Training", icon: Swords },
  { view: "skills", label: "Skills", icon: Flame },
  { view: "protection", label: "Protection", icon: HeartPulse },
  { view: "party", label: "Party", icon: Users },
  { view: "inventory", label: "Inventory", icon: Backpack },
  { view: "items", label: "Items", icon: ShoppingBag },
  { view: "map", label: "Map", icon: Map },
  { view: "statistics", label: "Statistics", icon: ChartNoAxesColumn },
  { view: "sounds", label: "Sound alerts", icon: Volume2 },
  { view: "chat", label: "Chat", icon: MessageSquareText },
  { view: "log", label: "Log", icon: ScrollText },
  { view: "plugins", label: "PyPlugins", icon: Puzzle },
];

export const SETTINGS_PAGE: Page = {
  view: "settings",
  label: "Hub settings",
  icon: SlidersHorizontal,
};

export const PAGE_GROUPS = [HUB_PAGES, BOT_MENUS, [SETTINGS_PAGE]];
const PAGES = PAGE_GROUPS.flat();

export const findPage = (view: View) => PAGES.find((page) => page.view === view)!;

/** The bot keeps these for the whole program. The rest belong to a character. */
const WITHOUT_CHARACTER: View[] = ["general", "sounds", "log", "plugins"];
export const needsCharacter = (view: View) => !WITHOUT_CHARACTER.includes(view);

const SETTINGS: Partial<Record<View, (keyof BotConfig)[]>> = {
  general: ["general"],
  training: ["training"],
  skills: ["skills"],
  protection: ["protection"],
  party: ["party"],
  inventory: ["inventory"],
  items: ["shopping", "pickup"],
  map: ["map"],
  statistics: ["statistics"],
};

/** The parts of the bot's settings a page edits. */
export const settingsOf = (view: View): (keyof BotConfig)[] => SETTINGS[view] ?? [];
