import type { BridgeOptions } from "@/lib/bridge";

/** The hub's own preferences. Each account keeps its own copy, see use-accounts.ts. */
export interface HubSettings extends BridgeOptions {
  /** Ask before stopping the bot. */
  confirmStop: boolean;
  /** Toast when a command succeeds. Failures always toast. */
  successToasts: boolean;
  /** Wind, ripples and easing on the training map. */
  animateMap: boolean;
}

export type UpdateSettings = (change: Partial<HubSettings>) => void;
