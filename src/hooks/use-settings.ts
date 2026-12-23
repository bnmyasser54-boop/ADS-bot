import { useCallback, useEffect, useState } from "react";

import type { BridgeOptions } from "@/lib/bridge";

export interface HubSettings extends BridgeOptions {
  /** Ask before stopping the bot. */
  confirmStop: boolean;
  /** Toast when a command succeeds. Failures always toast. */
  successToasts: boolean;
  /** Wind, ripples and easing on the training map. */
  animateMap: boolean;
}

export type UpdateSettings = (change: Partial<HubSettings>) => void;

const STORAGE_KEY = "oasisbot-hub:settings";

const DEFAULTS: HubSettings = {
  source: "demo",
  bridgeUrl: "http://127.0.0.1:7700",
  autoReconnect: true,
  confirmStop: false,
  successToasts: true,
  animateMap: true,
};

function load(): HubSettings {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") };
  } catch {
    return DEFAULTS;
  }
}

export function useSettings() {
  const [settings, setSettings] = useState(load);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Storage can be blocked. The settings still apply until the window closes.
    }
  }, [settings]);

  const update = useCallback<UpdateSettings>(
    (change) => setSettings((current) => ({ ...current, ...change })),
    [],
  );

  return { settings, update };
}
