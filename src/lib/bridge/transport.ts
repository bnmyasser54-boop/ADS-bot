import { invoke, isTauri } from "@tauri-apps/api/core";

/** What came back from the bridge: always an answer, not necessarily a good one. */
export interface RawReply {
  status: number;
  body: string;
}

export interface BridgeRequest {
  url: string;
  instanceId?: string;
  token?: string;
  method?: string;
  /** Starts with a slash, for example `/status`. */
  path: string;
  /** Already serialised JSON. */
  body?: string;
  timeoutMs?: number;
}

export interface LaunchRequest {
  exePath: string;
  args: string[];
  workingDir: string;
  instanceId: string;
  token: string;
  /** The bridge port, passed to the bot as OASIS_BRIDGE_PORT. */
  port: number;
  /** Loopback host for OASIS_BRIDGE_BIND, or empty for the plugin's default. */
  bind: string;
}

function reason(cause: unknown, fallback: string): string {
  if (typeof cause === "string" && cause) return cause;
  if (cause instanceof Error && cause.message) return cause.message;
  return fallback;
}

/**
 * Talks to the bot's bridge.
 *
 * In the desktop app the request goes through Rust, which has no browser origin
 * and ignores CORS entirely. In the browser preview it is a plain fetch, which
 * only works when the plugin's allowed origins include this page.
 */
export async function bridgeRequest({
  url,
  instanceId = "",
  token = "",
  method = "GET",
  path,
  body,
  timeoutMs = 5_000,
}: BridgeRequest): Promise<RawReply> {
  if (isTauri()) {
    try {
      return await invoke<RawReply>("bridge_request", {
        url,
        instanceId,
        token,
        method,
        path,
        body: body ?? null,
        timeoutMs,
      });
    } catch (cause) {
      throw new Error(reason(cause, "The hub couldn't reach the bridge."));
    }
  }

  const base = url.replace(/\/+$/, "");
  // The bridge client may pass "status" or "/status"; this side adds the slash.
  const endpoint = path.startsWith("/") ? path : `/${path}`;
  let response: Response;
  try {
    response = await fetch(`${base}${endpoint}`, {
      method,
      headers: {
        Accept: "application/json",
        ...(instanceId ? { "X-Oasis-Instance-Id": instanceId } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body,
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === "TimeoutError") {
      throw new Error(`No answer from ${base} in time.`);
    }
    throw new Error(
      `No bridge answered at ${base}. Open the hub's desktop app to reach the bot without browser restrictions.`,
    );
  }
  return { status: response.status, body: await response.text() };
}

/** Opens a bot process with its own bridge settings. Desktop app only. */
export async function launchBotProcess(options: LaunchRequest): Promise<number> {
  if (!isTauri()) {
    throw new Error("Opening the bot works only in the desktop app.");
  }
  try {
    return await invoke<number>("launch_bot", {
      exePath: options.exePath,
      args: options.args,
      workingDir: options.workingDir,
      instanceId: options.instanceId,
      token: options.token,
      port: options.port,
      bind: options.bind,
    });
  } catch (cause) {
    throw new Error(reason(cause, "The bot couldn't be opened."));
  }
}
