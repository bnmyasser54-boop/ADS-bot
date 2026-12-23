import type { BotConfig } from "./config";
import type { ItemPage } from "./data";
import { formatConfig, formatData, formatItems, formatLogs, formatStatus } from "./live-format";
import { bridgeRequest } from "./transport";
import type { BridgeClient, BridgeEvent, BridgeListener, CommandResult } from "./types";

interface HttpBridgeOptions {
  /** Base address, e.g. http://127.0.0.1:7710 */
  url: string;
  autoReconnect: boolean;
  /** The account's bridge credentials, handed to the bot when the hub opens it. */
  instanceId?: string;
  token?: string;
}

const REQUEST_TIMEOUT_MS = 3_500;
const COMMAND_TIMEOUT_MS = 12_000;
const STATUS_EVERY_MS = 1_000;
const MAX_RETRY_DELAY_MS = 15_000;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const describe = (cause: unknown) =>
  cause instanceof Error ? cause.message : typeof cause === "string" ? cause : "The bridge didn't answer";

/**
 * Talks to the bot's WebBridge plugin over HTTP:
 *
 *   GET   /status              HubStatus
 *   GET   /logs?limit=200      LogEntry[]
 *   GET   /config              BotConfig
 *   GET   /data                BotData (partial; completed by live-format.ts)
 *   GET   /items?name=...      ItemPage
 *   PATCH /config              ConfigChange in, CommandResult out
 *   POST  /commands/{command}  CommandResult
 *   POST  /actions/{type}      the rest of the BotAction in, CommandResult out
 *
 * The plugin authenticates every call except /health with a bearer token and an
 * instance id. Its WebSocket needs a short-lived ticket, so this client polls
 * instead: status once a second, logs every other second, data every fourth.
 */
export function createHttpBridge({ url, autoReconnect, instanceId = "", token = "" }: HttpBridgeOptions): BridgeClient {
  const base = url.replace(/\/+$/, "");
  const listeners = new Set<BridgeListener>();
  let generation = 0;

  const emit = (event: BridgeEvent) => listeners.forEach((listener) => listener(event));

  async function call<T>(path: string, method = "GET", body?: unknown): Promise<T> {
    const reply = await bridgeRequest({
      url: base,
      instanceId,
      token,
      method,
      path,
      body: body === undefined ? undefined : JSON.stringify(body),
      timeoutMs: method === "GET" ? REQUEST_TIMEOUT_MS : COMMAND_TIMEOUT_MS,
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

  async function attempt<T>(work: () => Promise<T>, fallback: T): Promise<T> {
    try {
      return await work();
    } catch {
      return fallback;
    }
  }

  async function send(path: string, method: string, body?: unknown): Promise<CommandResult> {
    try {
      const result = await call<CommandResult>(path, method, body);
      if (!result || typeof result !== "object") return { ok: false, message: "The bridge sent an empty answer" };
      return result;
    } catch (cause) {
      return { ok: false, message: describe(cause) };
    }
  }

  /** One connection: first fill the menus, then keep status/logs/data fresh. */
  async function session(id: number) {
    let first = true;
    let attempts = 0;
    let ticks = 0;

    while (id === generation) {
      try {
        const status = formatStatus(await call("status"));
        if (id !== generation) return;

        if (first) {
          const [rawLogs, rawConfig, rawData] = await Promise.all([
            attempt(() => call("logs?limit=200"), null),
            attempt(() => call("config"), null),
            attempt(() => call("data"), null),
          ]);
          if (id !== generation) return;

          emit({ type: "status", status });
          emit({ type: "log", entries: formatLogs(rawLogs ?? []) });
          const config = formatConfig(rawConfig);
          if (config) emit({ type: "config", config: config as BotConfig });
          const data = formatData(rawData, status);
          if (data) emit({ type: "data", data });
          emit({ type: "connection", state: "connected" });

          first = false;
          ticks = 0;
          attempts = 0;
        } else {
          emit({ type: "status", status });

          if (ticks % 2 === 0) {
            const rawLogs = await attempt(() => call("logs?limit=200"), null);
            if (id !== generation) return;
            if (rawLogs !== null) emit({ type: "log", entries: formatLogs(rawLogs) });
          }
          if (ticks % 4 === 0) {
            const rawData = await attempt(() => call("data"), null);
            if (id !== generation) return;
            if (rawData !== null) {
              const data = formatData(rawData, status);
              if (data) emit({ type: "data", data });
            }
          }
          ticks += 1;
        }
      } catch (cause) {
        if (id !== generation) return;
        emit({ type: "connection", state: "disconnected", error: describe(cause) });
        if (!autoReconnect) return;

        // Stay quietly disconnected while retrying, so the header doesn't flicker.
        attempts = Math.min(attempts + 1, 4);
        first = true;
        await wait(Math.min(1_000 * 2 ** (attempts - 1), MAX_RETRY_DELAY_MS));
        continue;
      }

      await wait(STATUS_EVERY_MS);
    }
  }

  return {
    connect() {
      generation += 1;
      emit({ type: "connection", state: "connecting" });
      void session(generation);
    },

    disconnect() {
      generation += 1;
      emit({ type: "connection", state: "disconnected" });
    },

    execute: (command) => send(`/commands/${command}`, "POST"),
    updateConfig: (change) => send("/config", "PATCH", change),
    act: ({ type, ...details }) => send(`/actions/${type}`, "POST", details),
    async searchItems(filter) {
      const query = new URLSearchParams();
      for (const [key, value] of Object.entries(filter)) query.set(key, String(value));
      return formatItems(await call<ItemPage>(`/items?${query}`, "GET"));
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
