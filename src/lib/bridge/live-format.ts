/**
 * Turns what the bot's WebBridge plugin sends into the shapes the hub renders.
 *
 * The plugin is deliberately honest: it leaves out anything it cannot read. The
 * hub's menus were written against a complete model, so missing topics are
 * filled with empty lists (never sample data) and each value the plugin does
 * send is kept as it is.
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
import { createConfig, createData } from "./mock-data";
import {
  BOT_BASES,
  LOG_LEVELS,
  type HubStatus,
  type LogEntry,
  type LogLevel,
  type Position,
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
        }
      : null,
    trainingArea: area ? { x: num(area.x), y: num(area.y), radius: num(area.radius) } : null,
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

/** .NET serialises TimeSpan as "hh:mm:ss"; the hub edits those as minutes. */
function durationToMinutes(value: string): number | null {
  const match = /^(\d+):(\d{2}):(\d{2})(?:\.\d+)?$/.exec(value.trim());
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]) + Number(match[3]) / 60;
}

export function formatConfig(raw: unknown): BotConfig | null {
  if (!isRecord(raw)) return null;
  const config = merge(createConfig(), raw) as BotConfig;
  const general = config.general as unknown as Json;
  for (const key of ["loginDelay", "waitAfterDc", "queueLeft"]) {
    const value = general[key];
    if (typeof value === "string") {
      const minutes = durationToMinutes(value);
      if (minutes !== null) general[key] = Math.round(minutes * 100) / 100;
    }
  }
  return config;
}

function formatVitals(raw: unknown): Vitals | null {
  if (!isRecord(raw)) return null;
  const known = Object.keys(raw).filter((key) => raw[key] !== null && raw[key] !== undefined);
  if (!known.length) return null;
  return {
    hp: num(raw.hp),
    maxHp: num(raw.maxHp),
    mp: num(raw.mp),
    maxMp: num(raw.maxMp),
    exp: num(raw.exp),
    strength: num(raw.strength),
    intelligence: num(raw.intelligence),
    statPoints: num(raw.statPoints),
    skillPoints: num(raw.skillPoints),
    gold: num(raw.gold),
  };
}

export function formatData(raw: unknown, status: HubStatus | null): BotData | null {
  if (!isRecord(raw)) return null;

  const at: Position = status?.character?.position ?? { x: 0, y: 0 };
  // `createData` supplies the empty skeleton; every topic is then replaced by
  // whatever the plugin sent, so no sample character or item ever leaks in.
  const skeleton = createData(Date.now(), at);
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

  const statistics = isRecord(live.statistics) ? live.statistics : {};
  const client = merge(skeleton.client, isRecord(live.client) ? live.client : {});

  return {
    client,
    vitals: formatVitals(live.vitals),
    accounts: list(live.accounts),
    queue: isRecord(live.queue) ? (live.queue as BotData["queue"]) : null,
    skills: list(live.skills),
    masteries: list(live.masteries),
    activeBuffs: list(live.activeBuffs)
      .map((buff) => (typeof buff === "number" ? buff : num(isRecord(buff) ? buff.id : 0, NaN)))
      .filter((id) => Number.isFinite(id)),
    party: isRecord(live.party) ? (live.party as BotData["party"]) : null,
    partyMatching: merge(skeleton.partyMatching, isRecord(live.partyMatching) ? live.partyMatching : {}),
    partyBuffs: list(live.partyBuffs),
    containers,
    reversePlaces: list(live.reversePlaces),
    shops,
    entities: list(live.entities),
    walkScript: list(live.walkScript),
    navMesh: isRecord(live.navMesh) ? (live.navMesh as BotData["navMesh"]) : null,
    statistics: {
      values: isRecord(statistics.values) ? statistics.values : ({} as BotData["statistics"]["values"]),
      history: isRecord(statistics.history) ? statistics.history : ({} as BotData["statistics"]["history"]),
    },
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
