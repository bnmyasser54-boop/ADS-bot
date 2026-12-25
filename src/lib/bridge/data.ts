import type { LiveStat, PartyPurpose, Stat, Store } from "./config";
import type { Position } from "./types";

/** What the menus show that isn't a setting. Sent once, then topic by topic as it changes. */
export interface BotData {
  client: ClientState;
  /** Null when no character is in game, like everything else about the character. */
  vitals: Vitals | null;
  accounts: Account[];
  queue: ServerQueue | null;
  skills: Skill[];
  /** `code` is what the bot stores, `name` what it shows. */
  masteries: { code: string; name: string; level: number }[];
  /** Buffs on the character, whoever cast them. */
  activeBuffs: { id: number; name: string; icon: string | null }[];
  party: Party | null;
  partyMatching: PartyMatching;
  /** Buffs that can be cast on others. A limit of 0 means no limit. */
  partyBuffs: { id: number; name: string; icon: string | null; limit: number; outdated: boolean }[];
  /** Null for storage that hasn't been opened, or a pet that isn't out. */
  containers: Record<ContainerId, Container | null>;
  /** Places the character can go with a reverse return scroll. */
  reversePlaces: string[];
  shops: Record<Store, Product[]>;
  /** What's left of the walk script the bot is running. */
  walkScript: Position[];
  navMesh: NavMesh | null;
  statistics: { values: Record<Stat, number>; history: Record<LiveStat, number[]> };
  /** Oldest first. */
  chat: ChatMessage[];
  plugins: PythonPlugin[];
  pluginLog: string[];
}

export interface ClientState {
  mode: "none" | "client" | "clientless";
  visible: boolean;
  version: string;
  /** The native game window, as a decimal HWND string. Null while it has no window yet. */
  window: string | null;
  /** The process that owns `window`; zero when there is no client process. */
  processId: number;
}

export interface Vitals {
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  /** Percent of the current level. */
  exp: number;
  strength: number;
  intelligence: number;
  statPoints: number;
  skillPoints: number;
  gold: number;
}

/** Passwords only ever travel toward the bot. */
export interface Account {
  username: string;
  server: string;
  channel: "Joymax" | "JCPlanet";
  characters: string[];
}

export interface AccountInput extends Omit<Account, "characters"> {
  /** Left out when it hasn't changed. */
  password?: string;
  secondaryPassword?: string;
}

export interface ServerQueue {
  server: string;
  waiting: number;
  secondsWaited: number;
  averageSeconds: number;
}

export interface Skill {
  id: number;
  name: string;
  /** The game's picture for it, see pictures.ts. */
  icon: string | null;
  level: number;
  /** "Ability" for skills that come from an item. */
  mastery: string;
  kind: "attack" | "buff" | "imbue" | "resurrection" | "teleport";
  /** Works on the character itself. */
  self: boolean;
  /** A higher rank of the same skill is known. */
  outdated: boolean;
}

export interface PartyMember {
  name: string;
  level: number;
  guild: string;
  masteries: string;
  location: string;
}

export interface Party {
  leader: string;
  members: PartyMember[];
  expAutoShare: boolean;
  itemAutoShare: boolean;
  allowInvitations: boolean;
}

export interface PartyEntry {
  id: number;
  race: "Chinese" | "European";
  leader: string;
  title: string;
  purpose: PartyPurpose;
  members: number;
  maxMembers: number;
  minLevel: number;
  maxLevel: number;
}

export interface PartyMatching {
  entries: PartyEntry[];
  /** The entry this character has listed, if any. */
  own: PartyEntry | null;
  page: number;
  pages: number;
}

export interface PartyFilter {
  name: string;
  purpose: PartyPurpose | "All";
  levelFrom: number;
  levelTo: number;
  page: number;
}

export const CONTAINERS = [
  "inventory",
  "equipment",
  "jobEquipment",
  "avatars",
  "grabPet",
  "fellowPet",
  "jobTransport",
  "specialty",
  "storage",
  "guildStorage",
] as const;
export type ContainerId = (typeof CONTAINERS)[number];

export interface InventoryItem {
  slot: number;
  code: string;
  name: string;
  icon: string | null;
  amount: number;
  rarity: string;
  kind: "potion" | "pill" | "scroll" | "weapon" | "armor" | "accessory" | "ammo" | "alchemy" | "other";
  usable: boolean;
  droppable: boolean;
  /** A reverse return scroll, which asks where to go. */
  reverse: boolean;
}

export interface Container {
  capacity: number;
  items: InventoryItem[];
}

export interface Product {
  code: string;
  name: string;
  icon: string | null;
  equipment: boolean;
}

export const ENTITY_TYPES = ["monster", "player", "party", "npc", "cos", "portal"] as const;
export type EntityType = (typeof ENTITY_TYPES)[number];

export interface Entity {
  id: number;
  type: EntityType;
  name: string;
  /** 0 when the game doesn't say. */
  level: number;
  position: Position;
  /** Unique monsters stand out on the map. */
  unique: boolean;
  /** What the character is fighting right now. */
  selected: boolean;
  /** Percent, for monsters. Null when the game doesn't say. */
  health: number | null;
}

/** Axis-aligned cells of one sector, in world coordinates. */
export interface NavMesh {
  sector: string;
  cells: { x: number; y: number; width: number; height: number; blocked: boolean }[];
}

export const CHAT_CHANNELS = [
  "all",
  "private",
  "party",
  "guild",
  "union",
  "academy",
  "global",
  "stall",
  "unique",
] as const;
export type ChatChannel = (typeof CHAT_CHANNELS)[number];

export interface ChatMessage {
  id: string;
  /** Epoch milliseconds. */
  time: number;
  channel: ChatChannel;
  sender: string;
  text: string;
  /** Set on private messages this character sent. */
  to?: string;
}

export interface PythonPlugin {
  fileName: string;
  name: string;
  description: string;
  author: string;
  version: string;
  enabled: boolean;
}

/** Empty lists and zeros mean "don't care". */
export interface ItemFilter {
  name: string;
  gender: string[];
  race: string[];
  rareOnly: boolean;
  degreeFrom: number;
  degreeTo: number;
  armor: string[];
  slots: string[];
  kinds: string[];
}

export interface CatalogItem {
  code: string;
  name: string;
  icon: string | null;
  level: number;
  gender: "Male" | "Female" | null;
}

export interface ItemPage {
  items: CatalogItem[];
  /** How many matched, which can be more than were sent. */
  total: number;
}

/** Everything the menus can ask the bot to do besides changing a setting. */
export type BotAction =
  | { type: "start-client" | "start-clientless" | "go-clientless" | "toggle-client" }
  | { type: "browse"; target: "client" | "walkscript" | "sound" }
  | { type: "save-account"; account: AccountInput }
  | { type: "remove-account"; username: string }
  | { type: "toggle-pending-window" | "cancel-queue" }
  /** Moves the active area to the character, or adds one there. */
  | { type: "move-area" }
  | { type: "create-area"; name: string; radius: number }
  | { type: "record-walkscript" | "update-navlink" }
  | { type: "cast-skill"; skill: number; target?: string }
  | { type: "run-stat-points" }
  | { type: "leave-party" }
  | { type: "banish-member"; name: string }
  | { type: "search-parties"; filter: PartyFilter }
  | { type: "join-party"; id: number }
  | { type: "auto-match-party" }
  /** Lists the party, or updates its entry, using `party.matching`. */
  | { type: "form-party" }
  | { type: "delete-party-entry" }
  | { type: "use-item" | "drop-item"; container: ContainerId; slot: number }
  | { type: "move-item"; container: ContainerId; slot: number; to: "inventory" | "grabPet" }
  | { type: "reverse-return"; slot: number; to: "recall" | "death" | { place: string } }
  | { type: "sort-items"; container: ContainerId }
  | { type: "walk-to"; position: Position }
  | { type: "reset-statistics" }
  | { type: "send-chat"; channel: ChatChannel; text: string; to?: string }
  | { type: "set-plugin-enabled"; fileName: string; enabled: boolean }
  | { type: "reload-plugins" | "open-plugin-folder" };
