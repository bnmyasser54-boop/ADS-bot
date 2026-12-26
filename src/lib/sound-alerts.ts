/** Hub-side sound rules. These are deliberately separate from the bot's alarms. */
export interface SoundAlertRule {
  id: string;
  name: string;
  /** What makes this rule fire: log text, chat, or the character's Gold total. */
  source: "log" | "gold" | "chat";
  /** Optional chat channel restriction, such as unique or party. */
  channel?: string;
  /** Case-insensitive log or chat text. An asterisk matches changing details. */
  pattern: string;
  enabled: boolean;
  /** Seconds between two plays of this rule. Zero disables the cooldown. */
  cooldown: number;
  /** Rule volume, multiplied by the master volume. */
  volume: number;
  /** Key of the locally stored audio file. */
  audioId: string | null;
  audioName: string;
  /** Used only when IndexedDB is unavailable in the current WebView. */
  audioData?: string;
}

export interface SoundAlertSettings {
  enabled: boolean;
  /** Master volume, from 0 to 100. */
  volume: number;
  rules: SoundAlertRule[];
}

export const SOUND_COOLDOWN_MAX = 3_600;

export function makeSoundId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function defaultSoundAlertSettings(): SoundAlertSettings {
  return { enabled: true, volume: 70, rules: [] };
}

function numberInRange(value: unknown, fallback: number, min: number, max: number): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.min(max, Math.max(min, value))
    : fallback;
}

/** Keep old accounts working when the sound page is first added. */
export function normaliseSoundAlertSettings(value: unknown): SoundAlertSettings {
  const fallback = defaultSoundAlertSettings();
  if (typeof value !== "object" || value === null) return fallback;
  const stored = value as Partial<SoundAlertSettings>;
  const rules = Array.isArray(stored.rules)
    ? stored.rules.map((candidate, index): SoundAlertRule => {
        const rule: Partial<SoundAlertRule> =
          typeof candidate === "object" && candidate !== null ? candidate : {};
        const pattern = typeof rule.pattern === "string" ? rule.pattern : "";
        const name = typeof rule.name === "string" && rule.name.trim() ? rule.name : pattern || `Sound event ${index + 1}`;
        const audioId = typeof rule.audioId === "string" && rule.audioId ? rule.audioId : null;
        const audioData = typeof rule.audioData === "string" && rule.audioData ? rule.audioData : undefined;
        return {
          id: typeof rule.id === "string" && rule.id ? rule.id : makeSoundId(),
          name,
          source: rule.source === "gold" || rule.source === "chat" ? rule.source : "log",
          channel: typeof rule.channel === "string" && rule.channel ? rule.channel : undefined,
          pattern,
          enabled: typeof rule.enabled === "boolean" ? rule.enabled : true,
          cooldown: numberInRange(rule.cooldown, 1, 0, SOUND_COOLDOWN_MAX),
          volume: numberInRange(rule.volume, 100, 0, 100),
          audioId,
          audioName: typeof rule.audioName === "string" ? rule.audioName : "",
          audioData,
        };
      })
    : [];

  return {
    enabled: typeof stored.enabled === "boolean" ? stored.enabled : fallback.enabled,
    volume: numberInRange(stored.volume, fallback.volume, 0, 100),
    rules,
  };
}

/**
 * Turn a right-clicked log line into a useful rule. Numbers are replaced with
 * wildcards so a new gold amount still matches the same event.
 */
export function patternFromMessage(message: string): string {
  const clean = message.trim().replace(/\s+/g, " ");
  if (!clean) return "";
  const generalised = clean.replace(/\d[\d,.]*/g, "*");
  return (generalised || clean).slice(0, 240);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Match a rule without allowing a user-entered pattern to become a regex. */
export function matchesSoundPattern(pattern: string, message: string): boolean {
  const needle = pattern.trim();
  if (!needle) return false;
  const source = needle
    .split("*")
    .map(escapeRegExp)
    .join(".*");
  try {
    return new RegExp(source, "i").test(message);
  } catch {
    return false;
  }
}

const DATABASE_NAME = "oasisbot-hub-sound-alerts";
const STORE_NAME = "audio";
let database: Promise<IDBDatabase> | null = null;

interface StoredAudio {
  id: string;
  blob: Blob;
}

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(new Error("IndexedDB is not available"));
  }
  if (!database) {
    database = new Promise((resolve, reject) => {
      const request = indexedDB.open(DATABASE_NAME, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME, { keyPath: "id" });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => {
        database = null;
        reject(request.error ?? new Error("Could not open sound storage"));
      };
      request.onblocked = () => {
        database = null;
        reject(new Error("Sound storage is blocked"));
      };
    });
  }
  return database;
}

async function withStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDatabase();
  return new Promise<T>((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, mode);
    const request = run(transaction.objectStore(STORE_NAME));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Sound storage failed"));
    transaction.onabort = () => reject(transaction.error ?? new Error("Sound storage was interrupted"));
  });
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
    reader.onerror = () => reject(reader.error ?? new Error("Could not read the sound file"));
    reader.readAsDataURL(file);
  });
}

/**
 * Copy the chosen file into the Hub's local storage. The data-URL fallback is
 * useful in restricted WebViews; normal browsers and Tauri use IndexedDB.
 */
export async function saveSoundAudio(id: string, file: File): Promise<{ dataUrl?: string }> {
  try {
    await withStore("readwrite", (store) => store.put({ id, blob: file } satisfies StoredAudio));
    return {};
  } catch {
    const dataUrl = await fileToDataUrl(file);
    return dataUrl ? { dataUrl } : {};
  }
}

export async function loadSoundAudio(id: string): Promise<Blob | null> {
  try {
    const record = await withStore<StoredAudio | undefined>("readonly", (store) => store.get(id) as IDBRequest<StoredAudio | undefined>);
    return record?.blob ?? null;
  } catch {
    return null;
  }
}

export async function deleteSoundAudio(id: string): Promise<void> {
  try {
    await withStore("readwrite", (store) => store.delete(id));
  } catch {
    // A data-URL fallback needs no cleanup, and storage may be unavailable.
  }
}
