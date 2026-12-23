import type { ItemPage } from "./data";
import { formatConfig, formatData, formatItems, formatLogs, formatStatus, missingSections } from "./live-format";
import { createPictures } from "./pictures";
import { bridgeRequest } from "./transport";
import type { BridgeClient, BridgeEvent, BridgeListener, CommandResult } from "./types";

export interface HttpBridgeOptions {
  /** Base address, e.g. http://127.0.0.1:7710 */
  bridgeUrl: string;
  autoReconnect: boolean;
  /** The account's bridge credentials, handed to the bot when the hub opens it. */
  instanceId?: string;
  token?: string;
}

const REQUEST_TIMEOUT_MS = 3_500;
const COMMAND_TIMEOUT_MS = 15_000;
/** The file window stays open for as long as the user needs. */
const BROWSE_TIMEOUT_MS = 600_000;
/** Status reads per second while no page shows where everything is. */
const IDLE_RATE = 1;
const LOGS_EVERY_MS = 2_000;
const DATA_EVERY_MS = 3_000;
/** The bot's own windows can change its settings too. */
const CONFIG_EVERY_MS = 10_000;
const MAX_RETRY_DELAY_MS = 15_000;

const describe = (cause: unknown) =>
  cause instanceof Error ? cause.message : typeof cause === "string" ? cause : "The bridge didn't answer";

/**
 * Talks to the bot's WebBridge plugin over HTTP:
 *
 *   GET   /status              HubStatus
 *   GET   /logs?limit=200      LogEntry[]
 *   GET   /config              BotConfig
 *   GET   /data                BotData
 *   GET   /items?name=...      ItemPage
 *   POST  /pictures            { names } in, base64 PNG by name out
 *   PATCH /config              ConfigChange in, CommandResult out
 *   POST  /commands/{command}  CommandResult
 *   POST  /actions/{type}      the rest of the BotAction in, CommandResult out
 *
 * Every call except /health needs the account's bearer token and instance id.
 * The hub polls: the status as often as `setRate` says, the rest every few
 * seconds and right after something it did itself.
 */
export function createHttpBridge({ bridgeUrl, autoReconnect, instanceId = "", token = "" }: HttpBridgeOptions): BridgeClient {
  const base = bridgeUrl.replace(/\/+$/, "");
  const listeners = new Set<BridgeListener>();
  let generation = 0;
  let wake: (() => void) | null = null;
  /** Counts setting changes and actions, so a reply that predates one is dropped. */
  let writes = 0;
  let stale = false;
  let rate = IDLE_RATE;

  const emit = (event: BridgeEvent) => listeners.forEach((listener) => listener(event));

  const wait = (ms: number) =>
    new Promise<void>((resolve) => {
      const done = () => {
        clearTimeout(timer);
        wake = null;
        resolve();
      };
      const timer = setTimeout(done, ms);
      wake = done;
    });

  async function call<T>(path: string, method = "GET", body?: unknown, timeoutMs?: number): Promise<T> {
    const reply = await bridgeRequest({
      url: base,
      instanceId,
      token,
      method,
      path,
      body: body === undefined ? undefined : JSON.stringify(body),
      timeoutMs: timeoutMs ?? (method === "GET" ? REQUEST_TIMEOUT_MS : COMMAND_TIMEOUT_MS),
    });

    let payload: any = null;
    try {
      payload = reply.body ? JSON.parse(reply.body) : null;
    } catch {
      payload = null;
    }

    if (reply.status < 200 || reply.status >= 300) {
      if (reply.status === 401 || reply.status === 403) {
        throw new Error(
          `The bridge rejected this account's token or instance ID (${reply.status}). Copy them again in Bridge connection.`,
        );
      }
      const said =
        typeof payload?.message === "string" && payload.message
          ? payload.message
          : typeof payload?.error === "string"
            ? payload.error
            : String(reply.status);
      throw new Error(`The bridge answered: ${said}`);
    }
    if (payload === null && reply.body) {
      throw new Error("The bridge sent a reply this hub couldn't read.");
    }
    return payload as T;
  }

  /** Null when the bridge has no answer to this one. The next round tries again. */
  async function attempt(path: string): Promise<unknown> {
    try {
      return await call<unknown>(path);
    } catch {
      return null;
    }
  }

  /** Something the bot was asked to do. Its settings and data are read again after. */
  async function send(path: string, method: string, body?: unknown, timeoutMs?: number): Promise<CommandResult> {
    writes += 1;
    let result: CommandResult;
    try {
      result = await call<CommandResult>(path, method, body, timeoutMs);
      if (!result || typeof result !== "object") result = { ok: false, message: "The bridge sent an empty answer" };
    } catch (cause) {
      result = { ok: false, message: describe(cause) };
    }
    writes += 1;
    stale = true;
    wake?.();
    return result;
  }

  /** One connection: first fill the menus, then keep them fresh. */
  async function session(id: number) {
    let first = true;
    let attempts = 0;
    let character: string | null = null;
    let sentConfig = "";
    let readAt = { logs: -Infinity, data: -Infinity, config: -Infinity };
    /** The menus' reads that are still on their way. */
    let reading = Promise.resolve();
    let busy = 0;

    const readConfig = async (changed: boolean) => {
      const before = writes;
      const raw = await attempt("/config");
      if (id !== generation) return;
      if (before !== writes) {
        stale = true;
        wake?.();
        return;
      }
      const config = formatConfig(raw);
      if (!config) return;
      const text = JSON.stringify(raw);
      if (!changed && text === sentConfig) return;
      sentConfig = text;
      emit({ type: "config", config, missing: missingSections(raw) });
    };
    const readData = async () => {
      const data = formatData(await attempt("/data"));
      if (data && id === generation) emit({ type: "data", data });
    };
    const readLogs = async () => {
      const raw = await attempt("/logs?limit=200");
      if (raw !== null && id === generation) emit({ type: "log", entries: formatLogs(raw) });
    };

    /** Fills the menus with whatever is due, or with everything that can have changed. */
    const refresh = async (changed: boolean) => {
      const now = performance.now();
      const due = (what: keyof typeof readAt, every: number) => {
        // A status can be a little early, and the next one may be a second away.
        if (now - readAt[what] < every - 100) return false;
        readAt[what] = now;
        return true;
      };
      if (changed) readAt = { ...readAt, data: -Infinity, config: -Infinity };
      busy += 1;
      await Promise.allSettled([
        due("logs", LOGS_EVERY_MS) && readLogs(),
        due("data", DATA_EVERY_MS) && readData(),
        due("config", CONFIG_EVERY_MS) && readConfig(changed),
      ]);
      busy -= 1;
    };

    while (id === generation) {
      const asked = performance.now();
      try {
        const status = formatStatus(await call("/status"));
        if (id !== generation) return;
        emit({ type: "status", status });

        const name = status.character?.name ?? null;
        const changed = first || stale || name !== character;
        stale = false;
        character = name;

        // One after the other, so an older answer never replaces a newer one. The
        // status doesn't wait for them, or everyone on the map would stand still.
        if (changed) reading = reading.then(() => refresh(true));
        else if (!busy) reading = refresh(false);

        if (first) {
          await reading;
          if (id !== generation) return;
          emit({ type: "connection", state: "connected" });
          first = false;
          attempts = 0;
        }
      } catch (cause) {
        if (id !== generation) return;
        emit({ type: "connection", state: "disconnected", error: describe(cause) });
        if (!autoReconnect) return;

        // Stay quietly disconnected while retrying, so the header doesn't flicker.
        attempts = Math.min(attempts + 1, 5);
        first = true;
        readAt = { logs: -Infinity, data: -Infinity, config: -Infinity };
        await wait(Math.min(1_000 * 2 ** (attempts - 1), MAX_RETRY_DELAY_MS));
        continue;
      }

      if (stale) continue;
      // Without a character nothing moves, and nobody sees the map of a hidden window.
      const every = 1_000 / (character === null || document.hidden ? IDLE_RATE : rate);
      // A bot that needs longer than that still gets a moment to itself.
      await wait(Math.max(every / 4, every - (performance.now() - asked)));
    }
  }

  return {
    connect() {
      generation += 1;
      wake?.();
      emit({ type: "connection", state: "connecting" });
      void session(generation);
    },

    disconnect() {
      generation += 1;
      wake?.();
      emit({ type: "connection", state: "disconnected" });
    },

    execute: (command) => send(`/commands/${command}`, "POST"),
    updateConfig: (change) => send("/config", "PATCH", change),
    act: ({ type, ...details }) =>
      send(`/actions/${type}`, "POST", details, type === "browse" ? BROWSE_TIMEOUT_MS : undefined),
    async searchItems(filter) {
      const query = new URLSearchParams();
      for (const [key, value] of Object.entries(filter)) query.set(key, String(value));
      return formatItems(await call<ItemPage>(`/items?${query}`, "GET"));
    },

    setRate(next) {
      const faster = next > rate;
      rate = next;
      if (faster) wake?.();
    },

    pictures: createPictures(`${base} ${instanceId}`, (names) => call("/pictures", "POST", { names })),

    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
