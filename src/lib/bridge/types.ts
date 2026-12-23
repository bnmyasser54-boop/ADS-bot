import type { BotConfig, ConfigChange } from "./config";
import type { BotAction, BotData, ItemFilter, ItemPage } from "./data";

/**
 * The contract between the hub and the OasisBot bridge plugin.
 *
 * Everything the UI renders comes through `BridgeClient`. Swap the mock for the
 * real client in `./index.ts` and no component has to change.
 */

/** Command names as registered by OasisBot's Command Center plugin. */
export const BOT_COMMANDS = ["start", "stop", "here", "area", "buff", "show"] as const;
export type BotCommand = (typeof BOT_COMMANDS)[number];

export const BOT_BASES = ["Training", "Trade", "Lure", "Alchemy"] as const;
export type BotBase = (typeof BOT_BASES)[number];

export type ConnectionState = "connecting" | "connected" | "disconnected";

/** Matches the filters in the bot's own Log tab. "notify" is shown as "Normal". */
export const LOG_LEVELS = ["notify", "debug", "warning", "error"] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

/** World coordinates, the same X/Y the game shows under the minimap. */
export interface Position {
  x: number;
  y: number;
}

export interface TrainingArea extends Position {
  radius: number;
}

export interface Character {
  name: string;
  level: number;
  region: string;
  position: Position;
}

export interface ServerInfo {
  name: string;
  online: boolean;
}

export interface HubStatus {
  profile: string;
  botBase: BotBase;
  running: boolean;
  /** Epoch milliseconds. Null while the bot is stopped. */
  startedAt: number | null;
  /** The text OasisBot writes to its status bar, e.g. "Attacking". */
  activity: string;
  server: ServerInfo;
  /** Null when no character is in game. */
  character: Character | null;
  /** Null until a training area has been saved. */
  trainingArea: TrainingArea | null;
}

export interface LogEntry {
  id: string;
  /** Epoch milliseconds. */
  time: number;
  level: LogLevel;
  message: string;
}

export interface CommandResult {
  ok: boolean;
  /** Extra detail for the toast, or the reason a command failed. */
  message?: string;
  /** What the bot answered with, such as the path picked while browsing. */
  value?: string;
}

export type BridgeEvent =
  | { type: "connection"; state: ConnectionState; error?: string }
  | { type: "status"; status: HubStatus }
  | { type: "log"; entries: LogEntry[] }
  /** Complete after connecting, then only what changed. */
  | { type: "config"; config: BotConfig | ConfigChange }
  | { type: "data"; data: Partial<BotData> };

export type BridgeListener = (event: BridgeEvent) => void;

/** Lets the mock be put into states that are awkward to reach by hand. */
export interface DemoControls {
  setInGame(inGame: boolean): void;
  setBotBase(botBase: BotBase): void;
  setServerOnline(online: boolean): void;
}

export interface BridgeClient {
  connect(): void;
  disconnect(): void;
  execute(command: BotCommand): Promise<CommandResult>;
  /** Applies settings right away and saves them, like the bot's own menus do. */
  updateConfig(change: ConfigChange): Promise<CommandResult>;
  act(action: BotAction): Promise<CommandResult>;
  searchItems(filter: ItemFilter): Promise<ItemPage>;
  /** Returns an unsubscribe function. */
  subscribe(listener: BridgeListener): () => void;
  /** Only present on the mock. */
  demo?: DemoControls;
}
