import { useCallback, useEffect, useState } from "react";

import { GAME_VIEW, MAP_RATE, type HubSettings } from "@/hooks/use-settings";
import { defaultAssistantSettings, normaliseAssistantSettings } from "@/lib/assistant";
import { defaultSoundAlertSettings, normaliseSoundAlertSettings } from "@/lib/sound-alerts";

/**
 * One bot account. The bridge settings are the account's own: the hub hands
 * them to the bot when it opens it, so two accounts never share a port or token.
 */
export interface Account extends HubSettings {
  id: string;
  name: string;
  /** The WebBridge instance id. */
  instanceId: string;
  /** The WebBridge bearer token. */
  token: string;
  /** The bot's program, for example C:\OasisBot\OasisBot.exe. */
  botPath: string;
  /** Extra command line arguments for the bot, as one line. */
  botArgs: string;
}

export type AccountChange = Partial<Omit<Account, "id">>;

const STORAGE_KEY = "oasisbot-hub:accounts:v1";
const LEGACY_KEY = "oasisbot-hub:settings";
const FIRST_BOT_PORT = 7710;
const LAST_BOT_PORT = 7799;

export function generateToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function newId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function portOf(address: string): number | null {
  try {
    const url = new URL(address);
    if (url.port) return Number(url.port);
    return url.protocol === "https:" ? 443 : 80;
  } catch {
    return null;
  }
}

export function hostOf(address: string): string {
  try {
    return new URL(address).hostname;
  } catch {
    return "";
  }
}

/** Rewrites only the port, keeping whatever host and scheme the account uses. */
export function withPort(address: string, port: number): string {
  try {
    const url = new URL(address);
    url.port = String(port);
    return url.toString().replace(/\/$/, "");
  } catch {
    return `http://127.0.0.1:${port}`;
  }
}

/** First port in the hub's range that no account is pointing at. */
export function nextPort(accounts: Account[]): number {
  const used = new Set(accounts.map((account) => portOf(account.bridgeUrl)).filter((port): port is number => port !== null));
  for (let port = FIRST_BOT_PORT; port <= LAST_BOT_PORT; port += 1) {
    if (!used.has(port)) return port;
  }
  return LAST_BOT_PORT + 1 + accounts.length;
}

/** A new account with its own bridge credentials. */
export function freshAccount(accounts: Account[], name?: string): Account {
  const id = newId();
  const port = nextPort(accounts);
  return {
    id,
    name: name ?? `Account ${accounts.length + 1}`,
    bridgeUrl: `http://127.0.0.1:${port}`,
    autoReconnect: true,
    instanceId: `oasis-${id.replace(/[^a-z0-9]/gi, "").slice(0, 10)}`,
    token: generateToken(),
    confirmStop: false,
    successToasts: true,
    animateMap: true,
    mapRate: MAP_RATE.normal,
    nativeGameView: true,
    gameViewWidth: GAME_VIEW.defaultWidth,
    gameViewHeight: GAME_VIEW.defaultHeight,
    soundAlerts: defaultSoundAlertSettings(),
    assistant: defaultAssistantSettings(),
    botPath: "",
    botArgs: "",
  };
}

function dimension(value: unknown, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(GAME_VIEW.max, Math.max(GAME_VIEW.min, Math.round(value)));
}

function normalise(value: unknown): Account | null {
  if (typeof value !== "object" || value === null) return null;
  const stored = value as Partial<Account>;
  if (typeof stored.id !== "string" || !stored.id) return null;

  // Copied key by key, so settings an older hub stored and this one doesn't have are dropped.
  const text = (kept: unknown, fallback = "") => (typeof kept === "string" ? kept : fallback);
  const flag = (kept: unknown, fallback: boolean) => (typeof kept === "boolean" ? kept : fallback);
  const base = freshAccount([], "Account");
  return {
    id: stored.id,
    name: text(stored.name).trim() || base.name,
    bridgeUrl: text(stored.bridgeUrl) || base.bridgeUrl,
    autoReconnect: flag(stored.autoReconnect, base.autoReconnect),
    instanceId: text(stored.instanceId) || base.instanceId,
    token: text(stored.token) || base.token,
    confirmStop: flag(stored.confirmStop, base.confirmStop),
    successToasts: flag(stored.successToasts, base.successToasts),
    animateMap: flag(stored.animateMap, base.animateMap),
    mapRate:
      typeof stored.mapRate === "number" && stored.mapRate >= MAP_RATE.min && stored.mapRate <= MAP_RATE.max
        ? stored.mapRate
        : base.mapRate,
    nativeGameView: flag(stored.nativeGameView, base.nativeGameView),
    gameViewWidth: dimension(stored.gameViewWidth, base.gameViewWidth),
    gameViewHeight: dimension(stored.gameViewHeight, base.gameViewHeight),
    soundAlerts: normaliseSoundAlertSettings(stored.soundAlerts),
    assistant: normaliseAssistantSettings(stored.assistant),
    botPath: text(stored.botPath),
    botArgs: text(stored.botArgs),
  };
}

interface StoredAccounts {
  accounts: Account[];
  activeId: string;
}

function load(): StoredAccounts {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as Partial<StoredAccounts> | null;
    if (stored && Array.isArray(stored.accounts) && stored.accounts.length) {
      const accounts = stored.accounts.map(normalise).filter((account): account is Account => account !== null);
      if (accounts.length) {
        const activeId = accounts.some((account) => account.id === stored.activeId) ? (stored.activeId as string) : accounts[0].id;
        return { accounts, activeId };
      }
    }
  } catch {
    // A broken entry starts over below. The bots are untouched.
  }

  // First run, or the single-account hub from before. The account keeps the
  // user's preferences; its bridge settings start fresh, because the old hub
  // never had working credentials to keep.
  const first = freshAccount([], "Account 1");
  try {
    const legacy = JSON.parse(localStorage.getItem(LEGACY_KEY) ?? "null") as Partial<HubSettings> | null;
    if (legacy && typeof legacy === "object") {
      for (const key of ["confirmStop", "successToasts", "animateMap", "autoReconnect"] as const) {
        if (typeof legacy[key] === "boolean") {
          (first as unknown as Record<string, boolean>)[key] = legacy[key] as boolean;
        }
      }
    }
  } catch {
    // No usable preferences; the defaults stand.
  }
  return { accounts: [first], activeId: first.id };
}

export interface AccountStore {
  accounts: Account[];
  active: Account;
  activeId: string;
  setActive: (id: string) => void;
  update: (id: string, change: AccountChange) => void;
  add: (account: Account) => void;
  remove: (id: string) => void;
}

/** The accounts, persisted in the app's own storage. There is always at least one. */
export function useAccounts(): AccountStore {
  const [state, setState] = useState<StoredAccounts>(load);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Storage can be unavailable; the accounts still work until the window closes.
    }
  }, [state]);

  const setActive = useCallback((id: string) => {
    setState((current) => (current.accounts.some((account) => account.id === id) ? { ...current, activeId: id } : current));
  }, []);

  const update = useCallback((id: string, change: AccountChange) => {
    setState((current) => ({
      ...current,
      accounts: current.accounts.map((account) => (account.id === id ? { ...account, ...change, id: account.id } : account)),
    }));
  }, []);

  const add = useCallback((account: Account) => {
    setState((current) => ({ accounts: [...current.accounts, account], activeId: account.id }));
  }, []);

  const remove = useCallback((id: string) => {
    setState((current) => {
      if (current.accounts.length <= 1) return current;
      const accounts = current.accounts.filter((account) => account.id !== id);
      let activeId = current.activeId;
      if (!accounts.some((account) => account.id === activeId)) {
        const at = current.accounts.findIndex((account) => account.id === id);
        activeId = (accounts[Math.min(at, accounts.length - 1)] ?? accounts[0]).id;
      }
      return { accounts, activeId };
    });
  }, []);

  const active = state.accounts.find((account) => account.id === state.activeId) ?? state.accounts[0];

  return { accounts: state.accounts, active, activeId: active.id, setActive, update, add, remove };
}
