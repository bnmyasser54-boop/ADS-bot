import { createHttpBridge } from "./http-bridge";
import { createMockBridge } from "./mock-bridge";
import type { BridgeClient } from "./types";

export interface BridgeOptions {
  /** "demo" runs entirely in the browser, "live" talks to the bot's bridge. */
  source: "demo" | "live";
  bridgeUrl: string;
  autoReconnect: boolean;
  /** Bridge credentials of the account. Only used for "live". */
  instanceId?: string;
  token?: string;
}

export function createBridge({ source, bridgeUrl, autoReconnect, instanceId, token }: BridgeOptions): BridgeClient {
  return source === "live"
    ? createHttpBridge({ url: bridgeUrl, autoReconnect, instanceId, token })
    : createMockBridge();
}
