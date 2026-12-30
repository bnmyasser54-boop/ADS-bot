import type { BridgeOptions } from "@/lib/bridge";
import type { AssistantSettings } from "@/lib/assistant";
import type { SoundAlertSettings } from "@/lib/sound-alerts";

/** Limits for `mapRate`. The bot itself moves everyone about sixty times a second. */
export const MAP_RATE = { min: 1, max: 30, normal: 10 };

/** Embedded frame dimensions in Hub CSS pixels for the optional native-size view. */
export const GAME_VIEW = {
  min: 320,
  max: 7680,
  defaultWidth: 1280,
  defaultHeight: 768,
};

/** The hub's own preferences. Each account keeps its own copy, see use-accounts.ts. */
export interface HubSettings extends BridgeOptions {
  /** Ask before stopping the bot. */
  confirmStop: boolean;
  /** Toast when a command succeeds. Failures always toast. */
  successToasts: boolean;
  /** Wind, ripples and easing on the training map. */
  animateMap: boolean;
  /** How many times a second the maps on the Dashboard and Map pages get new positions. */
  mapRate: number;
  /** Resize the Hub around the entered game size, using scrolling if it cannot fit. */
  nativeGameView: boolean;
  /** Embedded frame width in Hub CSS pixels. This is view fit, not a game resolution API. */
  gameViewWidth: number;
  /** Embedded frame height in Hub CSS pixels. This is view fit, not a game resolution API. */
  gameViewHeight: number;
  /** Hub-side sound events, stored separately from the bot's own alarms. */
  soundAlerts: SoundAlertSettings;
  /** The assistant: its shortcut, its notes and what it shows. */
  assistant: AssistantSettings;
}

export type UpdateSettings = (change: Partial<HubSettings>) => void;
