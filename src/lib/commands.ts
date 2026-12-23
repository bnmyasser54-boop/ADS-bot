import {
  AppWindow,
  Coins,
  FlaskConical,
  LocateFixed,
  Magnet,
  Play,
  ShieldPlus,
  Square,
  Swords,
  type LucideIcon,
} from "lucide-react";

import type { BotBase, BotCommand, ConnectionState, HubStatus } from "@/lib/bridge/types";

export interface CommandMeta {
  label: string;
  pendingLabel: string;
  description: string;
  /** Typed into the in-game chat. */
  chat: string;
  /** Emotes that trigger it out of the box. */
  emotes: string[];
  /** "here" carries two because it is two commands in one. */
  icons: LucideIcon[];
  /** Toast titles. */
  done: string;
  failed: string;
}

/** Behaviour, chat commands and emote defaults come from RSBot.CommandCenter. */
export const COMMANDS: Record<BotCommand, CommandMeta> = {
  start: {
    label: "Start bot",
    pendingLabel: "Starting…",
    description: "Starts the current bot base using the training area that's already saved.",
    chat: "\\start",
    emotes: ["Yes"],
    icons: [Play],
    done: "Bot started",
    failed: "Couldn't start the bot",
  },
  stop: {
    label: "Stop bot",
    pendingLabel: "Stopping…",
    description: "Stops the bot where it stands. The character stays in game.",
    chat: "\\stop",
    emotes: ["No"],
    icons: [Square],
    done: "Bot stopped",
    failed: "Couldn't stop the bot",
  },
  here: {
    label: "Set area and start",
    pendingLabel: "Starting here…",
    description: "Moves the training area to where the character stands, then starts the bot.",
    chat: "\\here",
    emotes: [],
    icons: [LocateFixed, Play],
    done: "Training area set, bot started",
    failed: "Couldn't start here",
  },
  area: {
    label: "Set training area",
    pendingLabel: "Setting area…",
    description: "Moves the training area to where the character stands, with a radius of 50.",
    chat: "\\area",
    emotes: ["Rush", "Greeting"],
    icons: [LocateFixed],
    done: "Training area set",
    failed: "Couldn't set the training area",
  },
  buff: {
    label: "Cast all buffs",
    pendingLabel: "Casting…",
    description: "Casts every buff in your setup that isn't already active.",
    chat: "\\buff",
    emotes: [],
    icons: [ShieldPlus],
    done: "Buffs cast",
    failed: "Couldn't cast buffs",
  },
  show: {
    label: "Show bot window",
    pendingLabel: "Opening…",
    description: "Brings the OasisBot window to the front, even if it's minimized.",
    chat: "\\show",
    emotes: ["Smile"],
    icons: [AppWindow],
    done: "Bot window is in front",
    failed: "Couldn't show the bot window",
  },
};

export const BOT_BASE_ICONS: Record<BotBase, LucideIcon> = {
  Training: Swords,
  Trade: Coins,
  Lure: Magnet,
  Alchemy: FlaskConical,
};

export interface Availability {
  enabled: boolean;
  /** Why the command is off. Shown in a tooltip. */
  reason?: string;
}

const off = (reason: string): Availability => ({ enabled: false, reason });

export function getAvailability(
  command: BotCommand,
  connection: ConnectionState,
  status: HubStatus | null,
): Availability {
  if (connection !== "connected" || !status) return off("The bridge isn't connected");
  if (command === "show") return { enabled: true };
  if (command === "stop") return status.running ? { enabled: true } : off("The bot isn't running");
  if (!status.character) return off("No character is in game");
  if (status.running && command === "start") return off("The bot is already running");
  if (status.running && command === "here") {
    return off("The bot is already running. Use Set training area to move it.");
  }
  return { enabled: true };
}
