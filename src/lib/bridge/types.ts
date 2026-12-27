import type { BotConfig, ConfigChange } from "./config";
import type { BotAction, BotData, Entity, ItemFilter, ItemPage } from "./data";
import type { Pictures } from "./pictures";

/**
 * The contract between the hub and the OasisBot bridge plugin.
 *
 * Everything the UI renders comes through `BridgeClient`, see http-bridge.ts.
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

/** How the pictures of the game's own map are called. See map-tiles.ts. */
export interface GameMap {
  /** With {x} and {y} where the numbers of the tile go. */
  tiles: string;
  /** The numbers of the tile whose south-west corner is 0, 0. */
  originX: number;
  originY: number;
}

export interface Character {
  name: string;
  level: number;
  region: string;
  position: Position;
  /** Null while the bot doesn't know which map this is. */
  map: GameMap | null;
}

export interface ServerInfo {
  name: string;
  online: boolean;
}

/** Something the game put on the ground near the character. */
export interface GroundDrop {
  id: number;
  name: string;
  /** A gold pile: `amount` is the gold in it. */
  gold: boolean;
  amount: number;
  rarity: string;
  position: Position;
  /** Epoch milliseconds of when it first appeared. */
  at: number;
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
  /** Everyone and everything the game shows around the character. */
  entities: Entity[];
  /** Drops that appeared on the ground in the last few seconds. */
  drops: GroundDrop[];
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
  /** The bot's settings, and the sections it left out. */
  | { type: "config"; config: BotConfig; missing: (keyof BotConfig)[] }
  | { type: "data"; data: Partial<BotData> };

export type BridgeListener = (event: BridgeEvent) => void;

export interface BridgeClient {
  connect(): void;
  disconnect(): void;
  execute(command: BotCommand): Promise<CommandResult>;
  /** Applies settings right away and saves them, like the bot's own menus do. */
  updateConfig(change: ConfigChange): Promise<CommandResult>;
  act(action: BotAction): Promise<CommandResult>;
  searchItems(filter: ItemFilter): Promise<ItemPage>;
  pictures: Pictures;
  /** How many times a second to ask where everything is. */
  setRate(perSecond: number): void;
  /** Returns an unsubscribe function. */
  subscribe(listener: BridgeListener): () => void;
}
