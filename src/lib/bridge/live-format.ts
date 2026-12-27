/**
 * Turns what the bot's WebBridge plugin sends into the shapes the hub renders.
 *
 * The plugin leaves out anything it cannot read. The menus need a complete
 * shape, so gaps are filled from empty.ts, and settings that were filled in are
 * reported by `missingSections` so their page stays locked.
 */
import { STORES, type BotConfig, type Store } from "./config";
import {
  CONTAINERS,
  type BotData,
  type Container,
  type ContainerId,
  type ItemPage,
  type Product,
  type Vitals,
} from "./data";
import { emptyConfig, emptyData } from "./empty";
import {
  BOT_BASES,
  LOG_LEVELS,
  type HubStatus,
  type LogEntry,
  type LogLevel,
} from "./types";

type Json = Record<string, any>;

const isRecord = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Objects merge, arrays are replaced, and empty values never erase a default. */
function merge<T>(base: T, live: unknown): T {
  if (Array.isArray(base)) return (Array.isArray(live) ? live : base) as T;
  if (isRecord(base)) {
    if (!isRecord(live)) return base;
    const out: Json = { ...base };
    for (const [key, value] of Object.entries(live)) {
      out[key] = key in (base as Json) ? merge((base as Json)[key], value) : value;
    }
    return out as T;
  }
  return (live === undefined || live === null ? base : live) as T;
}

const list = (value: unknown): any[] => (Array.isArray(value) ? value : []);

const num = (value: unknown, fallback = 0) => {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))) {
    return Number(value);
  }
  return fallback;
};

const text = (value: unknown) => (typeof value === "string" ? value : value == null ? "" : String(value));

export function formatStatus(raw: unknown): HubStatus {
  const source = isRecord(raw) ? raw : {};
  const server = isRecord(source.server) ? source.server : {};
  const character = isRecord(source.character) ? source.character : null;
  const position = character && isRecord(character.position) ? character.position : {};
  const map = character && isRecord(character.map) ? character.map : null;
  const area = isRecord(source.trainingArea) ? source.trainingArea : null;
  const startedAt = num(source.startedAt, NaN);

  return {
    profile: text(source.profile),
    botBase: (BOT_BASES as readonly string[]).includes(source.botBase)
      ? (source.botBase as HubStatus["botBase"])
      : "Training",
    running: source.running === true,
    startedAt: Number.isFinite(startedAt) && startedAt > 0 ? startedAt : null,
    activity: text(source.activity),
    server: { name: text(server.name), online: server.online === true },
    character: character
      ? {
          name: text(character.name),
          level: num(character.level),
          region: text(character.region),
          position: { x: num(position.x), y: num(position.y) },
          map:
            map && text(map.tiles)
              ? { tiles: text(map.tiles), originX: num(map.originX), originY: num(map.originY) }
              : null,
        }
      : null,
    trainingArea: area ? { x: num(area.x), y: num(area.y), radius: num(area.radius) } : null,
    entities: list(source.entities),
    drops: list(source.drops).map((drop) => {
      const row = isRecord(drop) ? drop : {};
      const at = isRecord(row.position) ? row.position : {};
      return {
        id: num(row.id),
        name: text(row.name),
        gold: row.gold === true,
        amount: num(row.amount),
        rarity: text(row.rarity),
        position: { x: num(at.x), y: num(at.y) },
        at: num(row.at, Date.now()),
      };
    }),
  };
}

export function formatLogs(raw: unknown): LogEntry[] {
  return list(raw)
    .map((entry, index) => {
      const row = isRecord(entry) ? entry : {};
      const level = text(row.level).toLowerCase();
      return {
        id: text(row.id ?? `${row.time ?? "log"}-${index}`),
        time: num(row.time, Date.now()),
        level: (LOG_LEVELS as readonly string[]).includes(level) ? (level as LogLevel) : "notify",
        message: text(row.message),
      };
    })
    .sort((left, right) => left.time - right.time);
}

/** Whether `live` has every key `shape` has. Lists can hold anything. */
function covers(shape: unknown, live: unknown): boolean {
  if (Array.isArray(shape)) return Array.isArray(live);
  if (isRecord(shape)) {
    return isRecord(live) && Object.keys(shape).every((key) => key in live && covers(shape[key], live[key]));
  }
  // "No active area" is a real answer, so null counts. Leaving a key out doesn't.
  return live !== undefined;
}

/** The sections the bot left out, in full or in part. */
export function missingSections(raw: unknown): (keyof BotConfig)[] {
  const live = isRecord(raw) ? raw : {};
  return (Object.entries(emptyConfig()) as [keyof BotConfig, unknown][])
    .filter(([section, shape]) => !covers(shape, live[section]))
    .map(([section]) => section);
}

export function formatConfig(raw: unknown): BotConfig | null {
  if (!isRecord(raw)) return null;
  return merge(emptyConfig(), raw);
}

const VITALS = [
  "hp",
  "maxHp",
  "mp",
  "maxMp",
  "exp",
  "strength",
  "intelligence",
  "statPoints",
  "skillPoints",
  "gold",
] as const satisfies readonly (keyof Vitals)[];

/** All or nothing: a gap would otherwise read as a real zero. */
function formatVitals(raw: unknown): Vitals | null {
  if (!isRecord(raw)) return null;
  const entries = VITALS.map((key) => [key, num(raw[key], NaN)] as const);
  return entries.every(([, value]) => Number.isFinite(value)) ? (Object.fromEntries(entries) as unknown as Vitals) : null;
}

export function formatData(raw: unknown): BotData | null {
  if (!isRecord(raw)) return null;

  const empty = emptyData();
  const live = raw;

  const containers = Object.fromEntries(
    CONTAINERS.map((id: ContainerId) => {
      const value = isRecord(live.containers) ? live.containers[id] : null;
      return [id, isRecord(value) ? (value as unknown as Container) : null];
    }),
  ) as Record<ContainerId, Container | null>;

  const shops = Object.fromEntries(
    STORES.map((store: Store) => [store, list(isRecord(live.shops) ? live.shops[store] : null) as Product[]]),
  ) as Record<Store, Product[]>;


  return {
    client: merge(empty.client, live.client),
    vitals: formatVitals(live.vitals),
    accounts: list(live.accounts),
    queue: isRecord(live.queue) ? (live.queue as BotData["queue"]) : null,
    skills: list(live.skills),
    masteries: list(live.masteries),
    activeBuffs: list(live.activeBuffs),
    party: isRecord(live.party) ? (live.party as BotData["party"]) : null,
    partyMatching: merge(empty.partyMatching, live.partyMatching),
    partyBuffs: list(live.partyBuffs),
    containers,
    reversePlaces: list(live.reversePlaces),
    shops,
    walkScript: list(live.walkScript),
    navMesh: isRecord(live.navMesh) ? (live.navMesh as BotData["navMesh"]) : null,
    statistics: merge(empty.statistics, live.statistics),
    chat: list(live.chat),
    plugins: list(live.plugins),
    pluginLog: list(live.pluginLog),
  } as BotData;
}

export function formatItems(raw: unknown): ItemPage {
  const source = isRecord(raw) ? raw : {};
  const items = list(source.items);
  return { items, total: num(source.total, items.length) };
}
