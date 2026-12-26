import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { toast } from "sonner";

import type { ChatMessage } from "@/lib/bridge/data";
import type { ConnectionState, LogEntry } from "@/lib/bridge/types";
import {
  deleteSoundAudio,
  loadSoundAudio,
  matchesSoundPattern,
  type SoundAlertRule,
  type SoundAlertSettings,
} from "@/lib/sound-alerts";

export interface SoundEditorRequest {
  rule?: SoundAlertRule;
  source?: SoundAlertRule["source"];
  channel?: string;
  pattern?: string;
  name?: string;
}

export interface SoundContextTarget {
  message: string;
  label?: string;
  source?: SoundAlertRule["source"];
  channel?: string;
  x: number;
  y: number;
}

interface SoundAlertContextValue {
  settings: SoundAlertSettings;
  editor: SoundEditorRequest | null;
  contextTarget: SoundContextTarget | null;
  updateSettings: (settings: SoundAlertSettings) => void;
  saveRule: (rule: SoundAlertRule) => void;
  patchRule: (id: string, patch: Partial<SoundAlertRule>) => void;
  removeRule: (id: string) => void;
  playTest: (rule: SoundAlertRule) => Promise<boolean>;
  openEditor: (request?: SoundEditorRequest) => void;
  closeEditor: () => void;
  openContextMenu: (target: Omit<SoundContextTarget, "x" | "y">, x: number, y: number) => void;
  closeContextMenu: () => void;
}

const SoundAlertContext = createContext<SoundAlertContextValue | null>(null);

export function useSoundAlerts(): SoundAlertContextValue {
  const value = useContext(SoundAlertContext);
  if (!value) throw new Error("useSoundAlerts must be used inside SoundAlertProvider");
  return value;
}

/** Log lines can also be rendered in a small isolated test or preview. */
export function useOptionalSoundAlerts(): SoundAlertContextValue | null {
  return useContext(SoundAlertContext);
}

interface SoundAlertProviderProps {
  connection: ConnectionState;
  logs: LogEntry[];
  chat: ChatMessage[];
  gold: number | null;
  characterName: string | null;
  settings: SoundAlertSettings;
  onChange: (settings: SoundAlertSettings) => void;
  children: ReactNode;
}

/**
 * Owns Hub sounds independently of the bridge's log history. In particular,
 * the first log snapshot is marked as seen instead of playing a burst of old
 * alerts after a reconnect.
 */
export function SoundAlertProvider({
  connection,
  logs,
  chat,
  gold,
  characterName,
  settings,
  onChange,
  children,
}: SoundAlertProviderProps) {
  const [editor, setEditor] = useState<SoundEditorRequest | null>(null);
  const [contextTarget, setContextTarget] = useState<SoundContextTarget | null>(null);
  const settingsRef = useRef(settings);
  const onChangeRef = useRef(onChange);
  settingsRef.current = settings;
  onChangeRef.current = onChange;

  const audioUrls = useRef(new Map<string, string>());
  const activeAudio = useRef(new Set<HTMLAudioElement>());
  const lastPlayed = useRef(new Map<string, number>());
  const knownLogs = useRef(new Set<string>());
  const logsPrimed = useRef(false);
  const latestLogTime = useRef(0);
  const knownChat = useRef(new Set<string>());
  const chatPrimed = useRef(false);
  const latestChatTime = useRef(0);
  const previousGold = useRef<number | null>(null);
  const goldCharacter = useRef<string | null>(null);
  const playbackWarningShown = useRef(false);

  const updateSettings = useCallback((next: SoundAlertSettings) => {
    settingsRef.current = next;
    onChangeRef.current(next);
  }, []);

  const saveRule = useCallback(
    (rule: SoundAlertRule) => {
      const current = settingsRef.current;
      const previous = current.rules.find((candidate) => candidate.id === rule.id);
      const rules = previous
        ? current.rules.map((candidate) => (candidate.id === rule.id ? rule : candidate))
        : [...current.rules, rule];
      updateSettings({ ...current, rules });

      const oldAudio = previous?.audioId;
      if (oldAudio && oldAudio !== rule.audioId && !rules.some((candidate) => candidate.audioId === oldAudio)) {
        void deleteSoundAudio(oldAudio);
      }
    },
    [updateSettings],
  );

  const patchRule = useCallback(
    (id: string, patch: Partial<SoundAlertRule>) => {
      const current = settingsRef.current;
      updateSettings({
        ...current,
        rules: current.rules.map((rule) => (rule.id === id ? { ...rule, ...patch } : rule)),
      });
    },
    [updateSettings],
  );

  const removeRule = useCallback(
    (id: string) => {
      const current = settingsRef.current;
      const removed = current.rules.find((rule) => rule.id === id);
      const rules = current.rules.filter((rule) => rule.id !== id);
      lastPlayed.current.delete(id);
      updateSettings({ ...current, rules });
      if (removed?.audioId && !rules.some((rule) => rule.audioId === removed.audioId)) {
        void deleteSoundAudio(removed.audioId);
      }
    },
    [updateSettings],
  );

  const getAudioUrl = useCallback(async (rule: SoundAlertRule): Promise<string> => {
    if (rule.audioData) return rule.audioData;
    if (!rule.audioId) throw new Error("Choose a local sound file first");
    const cached = audioUrls.current.get(rule.audioId);
    if (cached) return cached;
    const blob = await loadSoundAudio(rule.audioId);
    if (!blob) throw new Error(`The local sound “${rule.audioName || "file"}” could not be loaded`);
    const url = URL.createObjectURL(blob);
    audioUrls.current.set(rule.audioId, url);
    return url;
  }, []);

  const playRule = useCallback(
    async (rule: SoundAlertRule, test = false): Promise<boolean> => {
      const current = settingsRef.current;
      if (!test && (!current.enabled || !rule.enabled)) return false;
      if (!rule.audioId && !rule.audioData) {
        if (test) toast.error("Choose a local sound first");
        return false;
      }

      let audio: HTMLAudioElement | null = null;
      try {
        const url = await getAudioUrl(rule);
        const element = new Audio(url);
        audio = element;
        element.volume = Math.min(1, Math.max(0, (current.volume * rule.volume) / 10_000));
        activeAudio.current.add(element);
        const release = () => activeAudio.current.delete(element);
        element.addEventListener("ended", release, { once: true });
        element.addEventListener("error", release, { once: true });
        await element.play();
        playbackWarningShown.current = false;
        return true;
      } catch (cause) {
        if (audio) {
          audio.pause();
          activeAudio.current.delete(audio);
        }
        const blocked = cause instanceof Error && cause.name === "NotAllowedError";
        if (test) {
          toast.error("The sound couldn't play", {
            description: cause instanceof Error ? cause.message : String(cause),
          });
        } else if (!playbackWarningShown.current) {
          playbackWarningShown.current = true;
          toast.error(blocked ? "The Hub blocked automatic sound" : "The sound couldn't play", {
            description: blocked
              ? "Open Sound alerts and press Test once to allow audio in this browser."
              : cause instanceof Error
                ? cause.message
                : String(cause),
          });
        }
        return false;
      }
    },
    [getAudioUrl],
  );

  const triggerRule = useCallback(
    (rule: SoundAlertRule) => {
      if (!rule.enabled || (!rule.audioId && !rule.audioData)) return;
      const now = Date.now();
      const previous = lastPlayed.current.get(rule.id) ?? 0;
      if (now - previous < rule.cooldown * 1000) return;
      // Reserve the slot before the asynchronous file load, so a batch of
      // identical lines cannot start several sounds at once.
      lastPlayed.current.set(rule.id, now);
      void playRule(rule);
    },
    [playRule],
  );

  const openEditor = useCallback((request: SoundEditorRequest = {}) => {
    setContextTarget(null);
    setEditor(request);
  }, []);
  const closeEditor = useCallback(() => setEditor(null), []);
  const openContextMenu = useCallback(
    (target: Omit<SoundContextTarget, "x" | "y">, x: number, y: number) => {
      setEditor(null);
      setContextTarget({ ...target, x, y });
    },
    [],
  );
  const closeContextMenu = useCallback(() => setContextTarget(null), []);

  useEffect(() => {
    if (!settings.enabled) activeAudio.current.forEach((audio) => audio.pause());
  }, [settings.enabled]);

  // Warm the local files before a Test click or a live event, so IndexedDB
  // latency does not consume the browser's user-activation window.
  useEffect(() => {
    settings.rules.forEach((rule) => {
      if (rule.audioId && !rule.audioData && !audioUrls.current.has(rule.audioId)) {
        void getAudioUrl(rule).catch(() => undefined);
      }
    });
  }, [getAudioUrl, settings.rules]);

  // A disconnected bridge can replay its history when it comes back. Re-arm
  // the history guard on that transition, without clearing IDs already seen.
  useEffect(() => {
    if (connection === "disconnected") {
      logsPrimed.current = false;
      chatPrimed.current = false;
    }
  }, [connection]);

  // Only new log IDs can make a sound. This also prevents reconnect history
  // from replaying alerts while the user is on another page.
  useEffect(() => {
    const entries = [...logs].sort((left, right) => left.time - right.time);
    if (connection !== "connected") {
      entries.forEach((entry) => knownLogs.current.add(entry.id));
      return;
    }
    if (!logsPrimed.current) {
      // The first connected snapshot may be old history, even when it arrived
      // after a period with no logs at all.
      entries.forEach((entry) => knownLogs.current.add(entry.id));
      logsPrimed.current = true;
      latestLogTime.current = Math.max(Date.now(), ...entries.map((entry) => entry.time));
      return;
    }

    const fresh = entries.filter(
      (entry) => !knownLogs.current.has(entry.id) && entry.time >= latestLogTime.current,
    );
    entries.forEach((entry) => knownLogs.current.add(entry.id));
    if (entries.length) {
      latestLogTime.current = Math.max(latestLogTime.current, ...entries.map((entry) => entry.time));
    }
    if (!fresh.length) return;
    const current = settingsRef.current;
    if (!current.enabled) return;

    for (const entry of fresh) {
      for (const rule of current.rules) {
        if (rule.source !== "log") continue;
        if (!matchesSoundPattern(rule.pattern, entry.message)) continue;
        triggerRule(rule);
      }
    }
  }, [connection, logs, triggerRule]);

  // Chat has its own feed (the unique notices use the unique channel), so it
  // needs the same history guard as the log rather than replaying old messages.
  useEffect(() => {
    const entries = [...chat].sort((left, right) => left.time - right.time);
    if (connection !== "connected") {
      entries.forEach((entry) => knownChat.current.add(entry.id));
      return;
    }
    if (!chatPrimed.current) {
      entries.forEach((entry) => knownChat.current.add(entry.id));
      chatPrimed.current = true;
      latestChatTime.current = Math.max(Date.now(), ...entries.map((entry) => entry.time));
      return;
    }

    const fresh = entries.filter(
      (entry) => !knownChat.current.has(entry.id) && entry.time >= latestChatTime.current,
    );
    entries.forEach((entry) => knownChat.current.add(entry.id));
    if (entries.length) {
      latestChatTime.current = Math.max(latestChatTime.current, ...entries.map((entry) => entry.time));
    }
    if (!fresh.length) return;
    const current = settingsRef.current;
    if (!current.enabled) return;

    for (const entry of fresh) {
      for (const rule of current.rules) {
        if (rule.source !== "chat") continue;
        if (rule.channel && rule.channel !== entry.channel) continue;
        if (
          !matchesSoundPattern(rule.pattern, entry.text) &&
          !matchesSoundPattern(rule.pattern, `${entry.sender}: ${entry.text}`)
        ) {
          continue;
        }
        triggerRule(rule);
      }
    }
  }, [chat, connection, triggerRule]);

  // Right-clicking Gold uses the actual vitals feed, rather than relying on a
  // particular log wording. Spending gold (a decrease) never makes a sound.
  useEffect(() => {
    if (!characterName || gold === null) {
      goldCharacter.current = characterName;
      previousGold.current = null;
      return;
    }
    if (goldCharacter.current !== characterName) {
      goldCharacter.current = characterName;
      previousGold.current = gold;
      return;
    }
    const previous = previousGold.current;
    previousGold.current = gold;
    if (previous === null || gold <= previous) return;
    const current = settingsRef.current;
    if (!current.enabled) return;
    current.rules.forEach((rule) => {
      if (rule.source === "gold") triggerRule(rule);
    });
  }, [characterName, gold, triggerRule]);

  useEffect(
    () => () => {
      activeAudio.current.forEach((audio) => audio.pause());
      activeAudio.current.clear();
      audioUrls.current.forEach((url) => URL.revokeObjectURL(url));
      audioUrls.current.clear();
    },
    [],
  );

  const value = useMemo<SoundAlertContextValue>(
    () => ({
      settings,
      editor,
      contextTarget,
      updateSettings,
      saveRule,
      patchRule,
      removeRule,
      playTest: (rule) => playRule(rule, true),
      openEditor,
      closeEditor,
      openContextMenu,
      closeContextMenu,
    }),
    [
      settings,
      editor,
      contextTarget,
      updateSettings,
      saveRule,
      patchRule,
      removeRule,
      playRule,
      openEditor,
      closeEditor,
      openContextMenu,
      closeContextMenu,
    ],
  );

  return <SoundAlertContext.Provider value={value}>{children}</SoundAlertContext.Provider>;
}
