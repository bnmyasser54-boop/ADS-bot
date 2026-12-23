import { useCallback, useEffect, useMemo, useReducer, useRef } from "react";

import { createBridge, type BridgeOptions } from "@/lib/bridge";
import { mergeConfig, type BotConfig, type ConfigChange } from "@/lib/bridge/config";
import type { BotData } from "@/lib/bridge/data";
import type {
  BotCommand,
  BridgeEvent,
  CommandResult,
  ConnectionState,
  HubStatus,
  LogEntry,
} from "@/lib/bridge/types";

const MAX_LOG_ENTRIES = 500;

export interface CommandRun extends CommandResult {
  time: number;
}

interface BridgeState {
  connection: ConnectionState;
  /** Why the last connection attempt failed. */
  error?: string;
  status: HubStatus | null;
  /** Null until the bridge has sent the bot's settings. */
  config: BotConfig | null;
  /** Settings sections the bridge left out. Their pages stay locked. */
  missing: (keyof BotConfig)[];
  data: BotData | null;
  /** Setting changes on their way to the bot. Already part of `config`. */
  saves: ConfigChange[];
  savedAt: number | null;
  /** Newest first. */
  logs: LogEntry[];
  pending: BotCommand[];
  lastRuns: Partial<Record<BotCommand, CommandRun>>;
}

type Action =
  | BridgeEvent
  | { type: "reset" }
  | { type: "save-started"; change: ConfigChange }
  | { type: "save-finished"; change: ConfigChange; undo?: ConfigChange }
  | { type: "run-started"; command: BotCommand }
  | { type: "run-finished"; command: BotCommand; run: CommandRun }
  | { type: "logs-cleared" }
  | { type: "logs-restored"; entries: LogEntry[] };

const INITIAL: BridgeState = {
  connection: "connecting",
  status: null,
  config: null,
  missing: [],
  data: null,
  saves: [],
  savedAt: null,
  logs: [],
  pending: [],
  lastRuns: {},
};

function addLogs(logs: LogEntry[], entries: LogEntry[]) {
  // A reconnect replays recent history, so skip anything already listed.
  const known = new Set(logs.map((entry) => entry.id));
  const fresh = entries.filter((entry) => !known.has(entry.id)).reverse();
  return fresh.length ? [...fresh, ...logs].slice(0, MAX_LOG_ENTRIES) : logs;
}

/** The values `change` is about to replace. */
function previousValues(config: BotConfig, change: ConfigChange): ConfigChange {
  const sections = Object.entries(change).map(([section, values]) => {
    const current = config[section as keyof BotConfig] as unknown as Record<string, unknown>;
    return [section, Object.fromEntries(Object.keys(values).map((key) => [key, current[key]]))];
  });
  return Object.fromEntries(sections);
}

function reducer(state: BridgeState, action: Action): BridgeState {
  switch (action.type) {
    case "reset":
      return INITIAL;
    case "connection":
      return { ...state, connection: action.state, error: action.error };
    case "status":
      return { ...state, status: action.status };
    case "log":
      return { ...state, logs: addLogs(state.logs, action.entries) };
    case "data":
      return { ...state, data: { ...state.data, ...action.data } as BotData };
    case "config":
      // An older answer mustn't undo a change that's still being sent.
      return { ...state, config: state.saves.reduce(mergeConfig, action.config), missing: action.missing };
    case "save-started":
      if (!state.config) return state;
      return {
        ...state,
        config: mergeConfig(state.config, action.change),
        saves: [...state.saves, action.change],
      };
    case "save-finished": {
      const saves = state.saves.filter((change) => change !== action.change);
      if (!action.undo || !state.config) return { ...state, saves, savedAt: Date.now() };
      return { ...state, saves, config: saves.reduce(mergeConfig, mergeConfig(state.config, action.undo)) };
    }
    case "run-started":
      return { ...state, pending: [...state.pending, action.command] };
    case "run-finished":
      return {
        ...state,
        pending: state.pending.filter((command) => command !== action.command),
        lastRuns: { ...state.lastRuns, [action.command]: action.run },
      };
    case "logs-cleared":
      return { ...state, logs: [] };
    case "logs-restored":
      return { ...state, logs: [...state.logs, ...action.entries].slice(0, MAX_LOG_ENTRIES) };
  }
}

/** Owns the bridge connection. Components only ever see the state it returns. */
export function useBridge({ bridgeUrl, autoReconnect, instanceId, token }: BridgeOptions) {
  const client = useMemo(
    () => createBridge({ bridgeUrl, autoReconnect, instanceId, token }),
    [bridgeUrl, autoReconnect, instanceId, token],
  );
  const [state, dispatch] = useReducer(reducer, INITIAL);

  const configRef = useRef(state.config);
  useEffect(() => {
    configRef.current = state.config;
  }, [state.config]);

  useEffect(() => {
    dispatch({ type: "reset" });
    const unsubscribe = client.subscribe(dispatch);
    client.connect();
    return () => {
      unsubscribe();
      client.disconnect();
    };
  }, [client]);

  const run = useCallback(
    async (command: BotCommand) => {
      dispatch({ type: "run-started", command });
      const result = await client.execute(command);
      dispatch({ type: "run-finished", command, run: { ...result, time: Date.now() } });
      return result;
    },
    [client],
  );

  /** Shows the change at once and takes it back if the bot refuses it. */
  const updateConfig = useCallback(
    async (change: ConfigChange) => {
      const before = configRef.current;
      if (!before) return { ok: false };
      dispatch({ type: "save-started", change });
      const result = await client.updateConfig(change);
      const undo = result.ok ? undefined : previousValues(before, change);
      dispatch({ type: "save-finished", change, undo });
      return result;
    },
    [client],
  );

  const clearLogs = useCallback(() => dispatch({ type: "logs-cleared" }), []);
  const restoreLogs = useCallback(
    (entries: LogEntry[]) => dispatch({ type: "logs-restored", entries }),
    [],
  );

  return {
    ...state,
    run,
    updateConfig,
    act: client.act,
    searchItems: client.searchItems,
    pictures: client.pictures,
    setRate: client.setRate,
    clearLogs,
    restoreLogs,
    connect: client.connect,
    disconnect: client.disconnect,
  };
}
