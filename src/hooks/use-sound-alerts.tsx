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
import { invoke, isTauri } from "@tauri-apps/api/core";
import { toast } from "sonner";

import type { ChatMessage, ServerQueue, Vitals } from "@/lib/bridge/data";
import type { ConnectionState, GroundDrop, LogEntry } from "@/lib/bridge/types";
import {
  applySoundPagePreset,
  builtinSoundBlob,
  deleteSoundAudio,
  hasSound,
  goldAmountFromMessage,
  isGoldSoundRule,
  loadSoundAudio,
  makeSoundId,
  registeredSoundAudio,
  registeredSoundAudioBlob,
  ruleMatchesChat,
  ruleMatchesLog,
  soundAudioBase64,
  soundAudioBlobFromDataUrl,
  soundAudioPlaybackUrl,
  type SoundAlertRule,
  type SoundAlertSettings,
  type SoundPresetId,
  type SoundSource,
} from "@/lib/sound-alerts";

export interface SoundEditorRequest {
  rule?: SoundAlertRule;
  preset?: SoundPresetId;
  source?: SoundSource;
  channel?: string;
  /** Internal only: created from a right-clicked activity, never edited as code. */
  pattern?: string;
  name?: string;
}

export interface SoundContextTarget {
  message: string;
  label?: string;
  source?: SoundSource;
  channel?: string;
  x: number;
  y: number;
}

interface SoundAlertContextValue {
  settings: SoundAlertSettings;
  editor: SoundEditorRequest | null;
  contextTarget: SoundContextTarget | null;
  saveRule: (rule: SoundAlertRule) => void;
  patchRule: (id: string, patch: Partial<SoundAlertRule>) => void;
  removeRule: (id: string) => void;
  /** One press of a page preset: which events are on and which are off. */
  applyPreset: (id: string) => void;
  playTest: (rule: SoundAlertRule) => Promise<boolean>;
  openEditor: (request: SoundEditorRequest) => void;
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
  vitals: Vitals | null;
  queue: ServerQueue | null;
  characterName: string | null;
  /** Things lying on the ground right now, and ones that appeared a moment ago. */
  drops: GroundDrop[];
  /** The bot's running totals, such as deaths and kills. */
  statistics: Record<string, number> | null;
  settings: SoundAlertSettings;
  onChange: (settings: SoundAlertSettings) => void;
  children: ReactNode;
}

interface GoldSignal {
  at: number;
  amount: number | null;
  source: "log" | "vitals";
}

const LOW_HP_RATIO = 0.3;

// A tiny, silent PCM WAV used only to unlock media playback on the click that
// opened the Test button. It has no audible output and is never used as an
// alert sound itself.
const SILENT_WAV =
  "data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQIAAAAAAA==";

function isPlayableSoundRule(rule: SoundAlertRule): boolean {
  return rule.enabled && hasSound(rule);
}

function errorMessage(cause: unknown): string {
  if (cause instanceof Error) return cause.message;
  if (typeof cause === "object" && cause !== null && "message" in cause) {
    const message = (cause as { message?: unknown }).message;
    if (typeof message === "string") return message;
  }
  return String(cause);
}

/** Only an unavailable native backend should use the HTML audio fallback. */
function nativeAudioUnavailable(cause: unknown): boolean {
  const message = errorMessage(cause);
  return (
    message.includes("Native Hub audio is only available on Windows") ||
    (message.includes("play_hub_sound") && /not found|no such command/i.test(message))
  );
}

/**
 * Owns Hub sounds independently of the bot's per-character alarms. The first
 * feed snapshot is marked as seen instead of playing a burst of old alerts.
 */
export function SoundAlertProvider({
  connection,
  logs,
  chat,
  vitals,
  queue,
  characterName,
  drops,
  statistics,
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
  const dataAudioUrls = useRef(new Map<string, string>());
  // The element and its rule id let a row switch off its own playing sound.
  const activeAudio = useRef(new Map<HTMLAudioElement, string>());
  // Native Windows playback ids are tracked separately from HTML elements.
  const nativeActive = useRef(new Map<string, string>());
  const lastPlayed = useRef(new Map<string, number>());
  const knownLogs = useRef(new Set<string>());
  const logsPrimed = useRef(false);
  const latestLogTime = useRef(0);
  const knownChat = useRef(new Set<string>());
  const chatPrimed = useRef(false);
  const latestChatTime = useRef(0);
  const previousVitals = useRef<{
    character: string;
    gold: number;
    hp: number;
    maxHp: number;
    mp: number;
    maxMp: number;
  } | null>(null);
  const recentGoldSignals = useRef<GoldSignal[]>([]);
  const queuePrimed = useRef(false);
  const queueActive = useRef(false);
  const knownDrops = useRef(new Set<number>());
  const dropsPrimed = useRef(false);
  const previousDeaths = useRef<{ character: string; deaths: number } | null>(null);
  const previousConnection = useRef(connection);
  const playbackWarningShown = useRef(false);
  const audioUnlock = useRef<HTMLAudioElement | null>(null);

  const updateSettings = useCallback((next: SoundAlertSettings) => {
    settingsRef.current = next;
    onChangeRef.current(next);
  }, []);

  const saveRule = useCallback(
    (rule: SoundAlertRule) => {
      const current = settingsRef.current;
      // A preset has one row. Re-saving it replaces that row rather than
      // creating a second sound for the same event.
      const previous =
        current.rules.find((candidate) => candidate.id === rule.id) ??
        (rule.preset !== "custom" ? current.rules.find((candidate) => candidate.preset === rule.preset) : undefined);
      const rules = previous
        ? current.rules.map((candidate) => (candidate.id === previous.id ? { ...rule, id: previous.id } : candidate))
        : [...current.rules, rule];
      updateSettings({ rules });
      lastPlayed.current.delete(previous?.id ?? rule.id);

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
        rules: current.rules.map((rule) => (rule.id === id ? { ...rule, ...patch } : rule)),
      });
    },
    [updateSettings],
  );

  const applyPreset = useCallback(
    (id: string) => {
      updateSettings(applySoundPagePreset(settingsRef.current, id));
    },
    [updateSettings],
  );

  const removeRule = useCallback(
    (id: string) => {
      const current = settingsRef.current;
      const removed = current.rules.find((rule) => rule.id === id);
      const rules = current.rules.filter((rule) => rule.id !== id);
      lastPlayed.current.delete(id);
      updateSettings({ rules });
      if (removed?.audioId && !rules.some((rule) => rule.audioId === removed.audioId)) {
        void deleteSoundAudio(removed.audioId);
      }
    },
    [updateSettings],
  );

  // This lookup is deliberately synchronous. In particular, Test must be able
  // to call HTMLAudioElement.play() in the same user gesture when the file is
  // already available; an await before play() can lose browser activation.
  const getCachedAudioUrl = useCallback((rule: SoundAlertRule): string | undefined => {
    const session = rule.audioId ? registeredSoundAudio(rule.audioId) : undefined;
    if (session) return session;
    if (rule.audioData) {
      const key = rule.audioId ?? rule.audioData;
      const cached = dataAudioUrls.current.get(key);
      if (cached) return cached;
      const url = soundAudioPlaybackUrl(rule.audioData);
      if (url.startsWith("blob:")) dataAudioUrls.current.set(key, url);
      return url;
    }
    if (rule.audioId) return audioUrls.current.get(rule.audioId);
    if (rule.builtin) {
      const key = `builtin:${rule.builtin}`;
      const cached = dataAudioUrls.current.get(key);
      if (cached) return cached;
      const blob = builtinSoundBlob(rule.builtin);
      if (!blob) return undefined;
      const url = URL.createObjectURL(blob);
      dataAudioUrls.current.set(key, url);
      return url;
    }
    return undefined;
  }, []);

  const unlockAudio = useCallback(() => {
    if (typeof Audio === "undefined") return;
    if (!audioUnlock.current) {
      const element = new Audio(SILENT_WAV);
      element.volume = 0;
      element.preload = "auto";
      audioUnlock.current = element;
    }
    const element = audioUnlock.current;
    if (element.paused) void element.play().catch(() => undefined);
  }, []);

  const getAudioUrl = useCallback(
    async (rule: SoundAlertRule): Promise<string> => {
      const cached = getCachedAudioUrl(rule);
      if (cached) return cached;
      if (!rule.audioId) throw new Error("Choose a local sound file first");
      const blob = await loadSoundAudio(rule.audioId);
      if (!blob) throw new Error(`The local sound “${rule.audioName || "file"}” could not be loaded`);
      const url = URL.createObjectURL(blob);
      audioUrls.current.set(rule.audioId, url);
      return url;
    },
    [getCachedAudioUrl],
  );

  const getAudioBlob = useCallback(async (rule: SoundAlertRule): Promise<Blob> => {
    const session = rule.audioId ? registeredSoundAudioBlob(rule.audioId) : undefined;
    if (session) return session;
    if (rule.audioData) {
      const blob = soundAudioBlobFromDataUrl(rule.audioData);
      if (blob) return blob;
      // Older saved rules may contain an object URL rather than a data URL.
      try {
        const response = await fetch(rule.audioData);
        if (response.ok) return await response.blob();
      } catch {
        // Fall through to IndexedDB below.
      }
    }
    if (!rule.audioId) throw new Error("Choose a local sound file first");
    const blob = await loadSoundAudio(rule.audioId);
    if (!blob) throw new Error(`The local sound “${rule.audioName || "file"}” could not be loaded`);
    return blob;
  }, []);

  const playNative = useCallback(
    async (rule: SoundAlertRule): Promise<string> => {
      const blob = await getAudioBlob(rule);
      const playbackId = makeSoundId();
      const audioData = await soundAudioBase64(blob);
      await invoke("play_hub_sound", {
        audioData,
        fileName: rule.audioName || "hub-sound",
        mimeType: blob.type || "",
        volume: Math.round(rule.volume),
        playbackId,
      });
      return playbackId;
    },
    [getAudioBlob],
  );

  const stopNative = useCallback(async (playbackId: string) => {
    nativeActive.current.delete(playbackId);
    if (!isTauri()) return;
    try {
      await invoke("stop_hub_sound", { playbackId });
    } catch {
      // The native sound may already have ended.
    }
  }, []);

  const playRule = useCallback(
    async (rule: SoundAlertRule, test = false): Promise<boolean> => {
      if (!test && !rule.enabled) return false;
      if (!hasSound(rule)) {
        if (test) toast.error("Choose a sound first");
        return false;
      }
      if (test && rule.volume <= 0) {
        toast.error("This event's volume is 0%", {
          description: "Raise its volume bar, then press Test again.",
        });
        return false;
      }
      if (rule.volume <= 0) return false;

      if (isTauri()) {
        try {
          const playbackId = await playNative(rule);
          // The row may have been switched off while the file was loading.
          if (!test && !rule.enabled) {
            await stopNative(playbackId);
            return false;
          }
          nativeActive.current.set(playbackId, rule.id);
          playbackWarningShown.current = false;
          return true;
        } catch (cause) {
          if (!nativeAudioUnavailable(cause)) {
            // A native device/decode failure must not look like a successful
            // play and then silently fall through to WebView2 audio.
            const message = errorMessage(cause);
            if (test) {
              toast.error("The sound couldn't play", { description: message });
            } else if (!playbackWarningShown.current) {
              playbackWarningShown.current = true;
              toast.error("The native sound couldn't play", { description: message });
            }
            return false;
          }
          // Non-Windows Tauri builds and older desktop builds can still use
          // the existing HTML audio path.
        }
      }

      let audio: HTMLAudioElement | null = null;
      try {
        const cachedUrl = getCachedAudioUrl(rule);
        // If the file still needs storage I/O, unlock playback before the
        // first await. A cached file goes straight to play() in this click.
        if (test && !cachedUrl) unlockAudio();
        const url = cachedUrl ?? (await getAudioUrl(rule));
        // The row may have been switched off while the file was loading.
        if (!test && !rule.enabled) return false;
        const element = new Audio(url);
        audio = element;
        element.preload = "auto";
        // Each row owns its volume; there is no collective-only volume.
        element.volume = Math.min(1, Math.max(0, rule.volume / 100));
        activeAudio.current.set(element, rule.id);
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
              ? "Open Sound events and press Test on one event once to allow audio in this browser."
              : cause instanceof Error
                ? cause.message
                : String(cause),
          });
        }
        return false;
      }
    },
    [getAudioUrl, getCachedAudioUrl, playNative, stopNative, unlockAudio],
  );

  const triggerRule = useCallback(
    (rule: SoundAlertRule) => {
      if (!rule.enabled || !hasSound(rule)) return;
      const now = Date.now();
      const previous = lastPlayed.current.get(rule.id) ?? 0;
      if (now - previous < rule.cooldown * 1000) return;
      // Reserve the slot before the asynchronous file load, so a batch of
      // identical lines cannot start several sounds at once.
      lastPlayed.current.set(rule.id, now);
      void playRule(rule).then((played) => {
        // A missing file or a temporary autoplay rejection must not lock the
        // event out for its whole cooldown after the problem is fixed.
        if (!played) lastPlayed.current.delete(rule.id);
      });
    },
    [playRule],
  );

  /**
   * Gold can arrive as a log line and as a vitals update in the same polling
   * round. Remember the signal briefly so those two views play only once.
   */
  const markGoldSignal = useCallback((amount: number | null, source: GoldSignal["source"]): boolean => {
    const now = Date.now();
    recentGoldSignals.current = recentGoldSignals.current.filter((signal) => now - signal.at < 10_000);
    const duplicate = recentGoldSignals.current.some((signal) => {
      // Two events from the same feed are two events; only merge the log and
      // vitals views of one drop. The rule's own cooldown handles repetition.
      if (signal.source === source) return false;
      const elapsed = now - signal.at;
      if (elapsed >= 6_000) return false;
      if (elapsed < 1_500) return true;
      if (signal.amount !== null && amount !== null) return signal.amount === amount;
      // If an older/server-specific line has no parseable amount, use a
      // slightly wider window rather than playing the same drop twice.
      return elapsed < 4_000;
    });
    if (!duplicate) recentGoldSignals.current.push({ at: now, amount, source });
    return !duplicate;
  }, []);

  const openEditor = useCallback((request: SoundEditorRequest) => {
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

  // Turning off a row stops its own currently playing sound, without touching
  // any other event or the bot's separate per-character sound system.
  useEffect(() => {
    activeAudio.current.forEach((ruleId, audio) => {
      const rule = settings.rules.find((candidate) => candidate.id === ruleId);
      if (!rule?.enabled) audio.pause();
      else audio.volume = Math.min(1, Math.max(0, rule.volume / 100));
    });
    nativeActive.current.forEach((ruleId, playbackId) => {
      const rule = settings.rules.find((candidate) => candidate.id === ruleId);
      if (!rule?.enabled) {
        void stopNative(playbackId);
      } else if (isTauri()) {
        void invoke("set_hub_sound_volume", {
          playbackId,
          volume: Math.round(rule.volume),
        }).catch(() => undefined);
      }
    });
  }, [settings.rules, stopNative]);

  // Warm local files before a Test click or a live event, so IndexedDB latency
  // does not consume the browser's user-activation window.
  useEffect(() => {
    settings.rules.forEach((rule) => {
      if (!rule.audioId && !rule.audioData) return;
      if (getCachedAudioUrl(rule)) return;
      void getAudioUrl(rule).catch(() => undefined);
    });
  }, [getAudioUrl, getCachedAudioUrl, settings.rules]);

  // A disconnected bridge can replay its history when it comes back. Re-arm
  // the history guards on that transition, without clearing IDs already seen.
  useEffect(() => {
    if (connection === "disconnected") {
      logsPrimed.current = false;
      chatPrimed.current = false;
      queuePrimed.current = false;
      dropsPrimed.current = false;
      previousVitals.current = null;
      previousDeaths.current = null;
    }
  }, [connection]);

  // Only new log IDs can make a sound. Gold presets also listen to the actual
  // OasisBot gold-pickup line; custom log rules keep their legacy matching.
  useEffect(() => {
    const entries = [...logs].sort((left, right) => left.time - right.time);
    if (connection !== "connected") {
      entries.forEach((entry) => knownLogs.current.add(entry.id));
      return;
    }
    if (!logsPrimed.current) {
      entries.forEach((entry) => knownLogs.current.add(entry.id));
      logsPrimed.current = true;
      latestLogTime.current = entries.length ? Math.max(...entries.map((entry) => entry.time)) : 0;
      return;
    }

    const fresh = entries.filter(
      (entry) => !knownLogs.current.has(entry.id) && entry.time >= latestLogTime.current,
    );
    entries.forEach((entry) => knownLogs.current.add(entry.id));
    if (entries.length) latestLogTime.current = Math.max(latestLogTime.current, ...entries.map((entry) => entry.time));
    if (!fresh.length) return;

    for (const entry of fresh) {
      const rules = settingsRef.current.rules;
      const goldRules = rules.filter(
        (rule) => isGoldSoundRule(rule) && isPlayableSoundRule(rule) && ruleMatchesLog(rule, entry.message),
      );
      if (goldRules.length && markGoldSignal(goldAmountFromMessage(entry.message), "log")) {
        goldRules.forEach(triggerRule);
      }
      for (const rule of rules) {
        // Gold is handled above so its log and vitals signals share one
        // duplicate guard. Other matching log rules play independently.
        if (!isGoldSoundRule(rule) && ruleMatchesLog(rule, entry.message)) triggerRule(rule);
      }
    }
  }, [connection, logs, markGoldSignal, triggerRule]);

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
      latestChatTime.current = entries.length ? Math.max(...entries.map((entry) => entry.time)) : 0;
      return;
    }

    const fresh = entries.filter(
      (entry) => !knownChat.current.has(entry.id) && entry.time >= latestChatTime.current,
    );
    entries.forEach((entry) => knownChat.current.add(entry.id));
    if (entries.length) latestChatTime.current = Math.max(latestChatTime.current, ...entries.map((entry) => entry.time));
    if (!fresh.length) return;

    for (const entry of fresh) {
      for (const rule of settingsRef.current.rules) {
        if (
          !ruleMatchesChat(rule, entry.text, entry.channel) &&
          !ruleMatchesChat(rule, `${entry.sender}: ${entry.text}`, entry.channel)
        ) {
          continue;
        }
        triggerRule(rule);
      }
    }
  }, [chat, connection, triggerRule]);

  // Vitals are a fallback for Gold and the low-HP preset. A character change or
  // the first snapshot establishes a baseline instead of playing old history.
  useEffect(() => {
    if (connection !== "connected") {
      previousVitals.current = null;
      return;
    }
    // A single incomplete data response must not erase the last valid baseline;
    // otherwise the next real Gold increase can be mistaken for a new baseline.
    if (!characterName || !vitals) return;
    const currentVitals = {
      character: characterName,
      gold: vitals.gold,
      hp: vitals.hp,
      maxHp: vitals.maxHp,
      mp: vitals.mp,
      maxMp: vitals.maxMp,
    };
    const previous = previousVitals.current;
    previousVitals.current = currentVitals;
    if (!previous || previous.character !== characterName) return;

    if (vitals.gold > previous.gold) {
      const goldRules = settingsRef.current.rules.filter(
        (rule) => isGoldSoundRule(rule) && isPlayableSoundRule(rule),
      );
      if (goldRules.length && markGoldSignal(vitals.gold - previous.gold, "vitals")) goldRules.forEach(triggerRule);
    }

    const previousRatio = previous.maxHp > 0 ? previous.hp / previous.maxHp : 1;
    const currentRatio = vitals.maxHp > 0 ? vitals.hp / vitals.maxHp : 1;
    if (previousRatio >= LOW_HP_RATIO && currentRatio < LOW_HP_RATIO) {
      settingsRef.current.rules.forEach((rule) => {
        if (rule.preset === "lowHp" || rule.source === "hp") triggerRule(rule);
      });
    }

    const previousMpRatio = previous.maxMp > 0 ? previous.mp / previous.maxMp : 1;
    const currentMpRatio = vitals.maxMp > 0 ? vitals.mp / vitals.maxMp : 1;
    if (previousMpRatio >= LOW_HP_RATIO && currentMpRatio < LOW_HP_RATIO) {
      settingsRef.current.rules.forEach((rule) => {
        if (rule.preset === "lowMp" || rule.source === "mp") triggerRule(rule);
      });
    }
  }, [characterName, connection, markGoldSignal, triggerRule, vitals]);

  // A drop is a thing that just appeared on the ground. The plugin remembers
  // each one for a few seconds, so a drop the bot already picked up still counts.
  useEffect(() => {
    if (connection !== "connected") {
      drops.forEach((drop) => knownDrops.current.add(drop.id));
      return;
    }
    if (!dropsPrimed.current) {
      drops.forEach((drop) => knownDrops.current.add(drop.id));
      dropsPrimed.current = true;
      return;
    }
    for (const drop of drops) {
      if (knownDrops.current.has(drop.id)) continue;
      knownDrops.current.add(drop.id);
      settingsRef.current.rules.forEach((rule) => {
        if (drop.gold && rule.preset === "goldDropped") triggerRule(rule);
        if (!drop.gold && rule.preset === "itemDropped") triggerRule(rule);
      });
    }
  }, [connection, drops, triggerRule]);

  // The bot counts deaths for the character. A new count is a new death.
  useEffect(() => {
    if (connection !== "connected" || !characterName || !statistics) {
      if (connection !== "connected") previousDeaths.current = null;
      return;
    }
    const deaths = Number(statistics.deaths ?? 0);
    if (!Number.isFinite(deaths)) return;
    const previous = previousDeaths.current;
    previousDeaths.current = { character: characterName, deaths };
    if (!previous || previous.character !== characterName) return;
    if (deaths > previous.deaths) {
      settingsRef.current.rules.forEach((rule) => {
        if (rule.preset === "died" || rule.source === "deaths") triggerRule(rule);
      });
    }
  }, [characterName, connection, statistics, triggerRule]);

  // Queue sounds are for the transition into a queue, not every poll while
  // the queue remains active.
  useEffect(() => {
    const active = queue !== null;
    if (connection !== "connected") {
      queueActive.current = active;
      return;
    }
    if (!queuePrimed.current) {
      queuePrimed.current = true;
      queueActive.current = active;
      return;
    }
    const started = active && !queueActive.current;
    queueActive.current = active;
    if (!started) return;
    settingsRef.current.rules.forEach((rule) => {
      if (rule.preset === "queue" || rule.source === "queue") triggerRule(rule);
    });
  }, [connection, queue, triggerRule]);

  // Do not play a disconnect sound on the initial disconnected screen.
  useEffect(() => {
    const previous = previousConnection.current;
    previousConnection.current = connection;
    if (previous !== "connected" || connection !== "disconnected") return;
    settingsRef.current.rules.forEach((rule) => {
      if (rule.preset === "disconnect" || rule.source === "connection") triggerRule(rule);
    });
  }, [connection, triggerRule]);

  useEffect(
    () => () => {
      activeAudio.current.forEach((_, audio) => audio.pause());
      activeAudio.current.clear();
      nativeActive.current.forEach((_, playbackId) => {
        if (isTauri()) void invoke("stop_hub_sound", { playbackId }).catch(() => undefined);
      });
      nativeActive.current.clear();
      audioUnlock.current?.pause();
      audioUnlock.current = null;
      audioUrls.current.forEach((url) => URL.revokeObjectURL(url));
      audioUrls.current.clear();
      dataAudioUrls.current.forEach((url) => URL.revokeObjectURL(url));
      dataAudioUrls.current.clear();
    },
    [],
  );

  const value = useMemo<SoundAlertContextValue>(
    () => ({
      settings,
      editor,
      contextTarget,
      saveRule,
      patchRule,
      removeRule,
      applyPreset,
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
      saveRule,
      patchRule,
      removeRule,
      applyPreset,
      playRule,
      openEditor,
      closeEditor,
      openContextMenu,
      closeContextMenu,
    ],
  );

  return <SoundAlertContext.Provider value={value}>{children}</SoundAlertContext.Provider>;
}
