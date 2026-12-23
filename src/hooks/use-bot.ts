import { createContext, useCallback, useContext, useMemo } from "react";

import type { BotConfig, ConfigChange, SettingPath } from "@/lib/bridge/config";
import type { BotAction, BotData, ItemFilter, ItemPage, Skill } from "@/lib/bridge/data";
import type { Pictures } from "@/lib/bridge/pictures";
import type { CommandResult, HubStatus } from "@/lib/bridge/types";

/**
 * What the bot menus need. Split in three by how often it changes, so a page of
 * switches doesn't re-render because a monster moved.
 */
export interface Bot {
  config: BotConfig;
  running: boolean;
  /** Null when no character is in game. */
  characterName: string | null;
  /** Applies and saves right away. Failures show up as a toast. */
  update: (change: ConfigChange) => Promise<void>;
  /** `done` is the toast to show when it worked. */
  act: (action: BotAction, done?: string) => Promise<CommandResult>;
  searchItems: (filter: ItemFilter) => Promise<ItemPage>;
  /** The game's icons and map. Components use GameIcon and useTiles for them. */
  pictures: Pictures;
  /** From the hub's settings: how many times a second the map gets new positions. */
  mapRate: number;
}

export const BotContext = createContext<Bot | null>(null);
export const BotDataContext = createContext<BotData | null>(null);
export const BotStatusContext = createContext<HubStatus | null>(null);

function present<T>(value: T | null): T {
  if (value === null) throw new Error("Bot menus only render inside MenuFrame");
  return value;
}

export const useBot = () => present(useContext(BotContext));
export const useBotData = () => present(useContext(BotDataContext));
export const useBotStatus = () => present(useContext(BotStatusContext));

/** One setting by its path, for example "protection.useHpPotions". */
export function useSetting<V>(path: SettingPath<V>) {
  const { config, update } = useBot();
  const [section, key] = (path as string).split(".") as [keyof BotConfig, string];
  const value = (config[section] as unknown as Record<string, V>)[key];

  const setValue = useCallback(
    (next: V) => void update({ [section]: { [key]: next } } as ConfigChange),
    [section, key, update],
  );
  return [value, setValue] as const;
}

/**
 * Known skills as options for a select, with "None" first. "self" takes everything
 * that works on the character. The bot doesn't resurrect with outdated skills.
 */
export function useSkillOptions(wanted: Skill["kind"] | "self") {
  const { skills } = useBotData();

  return useMemo(
    () => [
      { value: 0, label: "None", icon: null },
      ...skills
        .filter(({ self, kind, outdated }) =>
          wanted === "self" ? self : kind === wanted && !(kind === "resurrection" && outdated),
        )
        .map(({ id, name, icon }) => ({ value: id, label: name, icon })),
    ],
    [skills, wanted],
  );
}
