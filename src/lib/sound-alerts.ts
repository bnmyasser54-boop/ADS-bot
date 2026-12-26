/** Ready-made Hub sound events. Patterns stay internal; the UI only shows presets. */
export const SOUND_PRESET_IDS = [
  "goldDrop",
  "itemDrop",
  "uniqueAppeared",
  "uniqueKilled",
  "lowHp",
  "queue",
  "disconnect",
] as const;

export type SoundPresetId = (typeof SOUND_PRESET_IDS)[number];
export type SoundRulePreset = SoundPresetId | "custom";
export type SoundSource = "log" | "gold" | "chat" | "items" | "hp" | "queue" | "connection";

export interface SoundPresetDefinition {
  id: SoundPresetId;
  name: string;
  description: string;
  /** The primary feed for this preset, also used by older saved rules. */
  source: SoundSource;
  channel?: string;
  /** Internal log matching. These are never presented as editable code. */
  logPatterns?: readonly string[];
  /** Internal chat matching, normally restricted by `channel`. */
  chatPatterns?: readonly string[];
  defaultCooldown?: number;
}

export const SOUND_PRESETS: readonly SoundPresetDefinition[] = [
  {
    id: "goldDrop",
    name: "Gold drop",
    description: "Plays when gold is picked up.",
    source: "gold",
    // OasisBot writes this line when the floor-to-inventory packet contains gold.
    logPatterns: ["Picked up [*] gold", "Gold dropped: *"],
    defaultCooldown: 1.8,
  },
  {
    id: "itemDrop",
    name: "Item pickup",
    description: "Plays when an item is picked up.",
    source: "log",
    logPatterns: ["Picked up item [*]"],
    defaultCooldown: 1,
  },
  {
    id: "uniqueAppeared",
    name: "Unique appeared",
    description: "Plays when a unique appears.",
    source: "chat",
    channel: "unique",
    chatPatterns: ["* has appeared"],
    defaultCooldown: 2,
  },
  {
    id: "uniqueKilled",
    name: "Unique defeated",
    description: "Plays when a unique is killed or disappears.",
    source: "chat",
    channel: "unique",
    chatPatterns: ["* has killed *", "* has disappeared"],
    defaultCooldown: 2,
  },
  {
    id: "lowHp",
    name: "Low HP",
    description: "Plays when HP crosses below 30%.",
    source: "hp",
    defaultCooldown: 5,
  },
  {
    id: "queue",
    name: "Server queue",
    description: "Plays when the server queue starts.",
    source: "queue",
    defaultCooldown: 5,
  },
  {
    id: "disconnect",
    name: "Disconnected",
    description: "Plays when the Hub loses the bot connection.",
    source: "connection",
    defaultCooldown: 5,
  },
];

export const DEFAULT_SOUND_PRESETS = ["goldDrop", "itemDrop", "uniqueAppeared", "uniqueKilled"] as const;

export interface SoundAlertRule {
  id: string;
  /** A ready-made preset, or custom for a legacy/right-clicked activity rule. */
  preset: SoundRulePreset;
  name: string;
  /** Internal feed information, retained for backwards compatibility. */
  source: SoundSource;
  channel?: string;
  /** Internal matching text for custom rules and older saved rules. */
  pattern: string;
  enabled: boolean;
  /** Seconds between two plays of this rule. Zero disables the cooldown. */
  cooldown: number;
  /** This event's own volume, from 0 to 100. */
  volume: number;
  /** Key of the locally stored audio file. */
  audioId: string | null;
  audioName: string;
  /** Used only when IndexedDB is unavailable in the current WebView. */
  audioData?: string;
}

export interface SoundAlertSettings {
  rules: SoundAlertRule[];
}

export const SOUND_COOLDOWN_MAX = 3_600;

export function makeSoundId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function getSoundPreset(id: SoundRulePreset | undefined): SoundPresetDefinition | undefined {
  return id && id !== "custom" ? SOUND_PRESETS.find((preset) => preset.id === id) : undefined;
}

function firstPattern(preset: SoundPresetDefinition): string {
  return preset.logPatterns?.[0] ?? preset.chatPatterns?.[0] ?? "";
}

export function createPresetRule(id: SoundPresetId): SoundAlertRule {
  const preset = getSoundPreset(id)!;
  const rule: SoundAlertRule = {
    id: `preset-${id}`,
    preset: id,
    name: preset.name,
    source: preset.source,
    pattern: firstPattern(preset),
    enabled: false,
    cooldown: preset.defaultCooldown ?? 1,
    volume: 100,
    audioId: null,
    audioName: "",
  };
  if (preset.channel) rule.channel = preset.channel;
  return rule;
}

export function defaultSoundAlertSettings(): SoundAlertSettings {
  return { rules: DEFAULT_SOUND_PRESETS.map(createPresetRule) };
}

function numberInRange(value: unknown, fallback: number, min: number, max: number): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.min(max, Math.max(min, value))
    : fallback;
}

const SOURCES: readonly SoundSource[] = ["log", "gold", "chat", "items", "hp", "queue", "connection"];

function isSource(value: unknown): value is SoundSource {
  return typeof value === "string" && SOURCES.includes(value as SoundSource);
}

function isPreset(value: unknown): value is SoundRulePreset {
  return value === "custom" || (typeof value === "string" && SOUND_PRESET_IDS.includes(value as SoundPresetId));
}

/** Infer a preset for an old rule or a right-clicked activity item. */
export function inferSoundPreset(
  source: SoundSource,
  channel: string | undefined,
  message: string,
): SoundRulePreset {
  if (source === "gold") return "goldDrop";
  if (source === "items") return "itemDrop";
  if (source === "hp") return "lowHp";
  if (source === "queue") return "queue";
  if (source === "connection") return "disconnect";

  const text = message.toLowerCase();
  if (source === "chat" && channel === "unique") {
    if (text.includes("has killed") || text.includes("has disappeared")) return "uniqueKilled";
    if (text.includes("has appeared")) return "uniqueAppeared";
  }
  if (source === "log") {
    if (/picked up\s*\[.*\]\s*gold|gold dropped/i.test(message)) return "goldDrop";
    if (/picked up item/i.test(message)) return "itemDrop";
  }
  return "custom";
}

function normaliseRule(candidate: unknown, index: number): SoundAlertRule {
  const rule: Partial<SoundAlertRule> = typeof candidate === "object" && candidate !== null ? candidate : {};
  const source = isSource(rule.source) ? rule.source : "log";
  const channel = typeof rule.channel === "string" && rule.channel ? rule.channel : undefined;
  const pattern = typeof rule.pattern === "string" ? rule.pattern : "";
  const preset = isPreset(rule.preset)
    ? rule.preset
    : inferSoundPreset(source, channel, pattern);
  const definition = getSoundPreset(preset);
  const audioId = typeof rule.audioId === "string" && rule.audioId ? rule.audioId : null;
  const audioData = typeof rule.audioData === "string" && rule.audioData ? rule.audioData : undefined;

  const normalised: SoundAlertRule = {
    id: typeof rule.id === "string" && rule.id ? rule.id : definition ? `preset-${preset}` : makeSoundId(),
    preset,
    name: definition?.name ?? (typeof rule.name === "string" && rule.name.trim() ? rule.name : `Custom event ${index + 1}`),
    source: definition?.source ?? source,
    pattern: definition ? firstPattern(definition) : pattern,
    enabled: typeof rule.enabled === "boolean" ? rule.enabled : true,
    cooldown: numberInRange(rule.cooldown, definition?.defaultCooldown ?? 1, 0, SOUND_COOLDOWN_MAX),
    volume: numberInRange(rule.volume, 100, 0, 100),
    audioId,
    audioName: typeof rule.audioName === "string" ? rule.audioName : "",
  };
  const normalisedChannel = definition?.channel ?? channel;
  if (normalisedChannel) normalised.channel = normalisedChannel;
  if (audioData) normalised.audioData = audioData;
  return normalised;
}

/**
 * Migrate the first sound-page version without asking the user to understand
 * patterns. The four useful defaults are present even for older accounts.
 * Legacy master controls are folded into the individual rules once.
 */
export function normaliseSoundAlertSettings(value: unknown): SoundAlertSettings {
  if (typeof value !== "object" || value === null) return defaultSoundAlertSettings();
  const stored = value as { enabled?: unknown; volume?: unknown; rules?: unknown };
  const storedRules = Array.isArray(stored.rules) ? stored.rules : [];
  const legacyVolume = numberInRange(stored.volume, 100, 0, 100);
  const rules = storedRules.map((candidate, index) => {
    const rule = normaliseRule(candidate, index);
    // The old page multiplied master volume by rule volume. Preserve that
    // loudness once, then let each row control its own volume independently.
    if (typeof stored.volume === "number") rule.volume = numberInRange((rule.volume * legacyVolume) / 100, 100, 0, 100);
    if (stored.enabled === false) rule.enabled = false;
    return rule;
  });

  for (const id of DEFAULT_SOUND_PRESETS) {
    if (!rules.some((rule) => rule.preset === id)) rules.push(createPresetRule(id));
  }
  return { rules };
}

/** Turn a right-clicked activity into an internal custom rule, if no preset fits. */
export function patternFromMessage(message: string): string {
  const clean = message.trim().replace(/\s+/g, " ");
  if (!clean) return "";
  return clean.replace(/\d[\d,.]*/g, "*").slice(0, 240);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Match without allowing an activity's text to become a regular expression. */
export function matchesSoundPattern(pattern: string, message: string): boolean {
  const needle = pattern.trim();
  if (!needle) return false;
  const source = needle.split("*").map(escapeRegExp).join(".*");
  try {
    return new RegExp(source, "i").test(message);
  } catch {
    return false;
  }
}

export function isGoldSoundRule(rule: SoundAlertRule): boolean {
  return rule.preset === "goldDrop" || rule.source === "gold";
}

/** Match a log line against either a preset or a legacy custom rule. */
export function ruleMatchesLog(rule: SoundAlertRule, message: string): boolean {
  const preset = getSoundPreset(rule.preset);
  if (preset?.logPatterns) return preset.logPatterns.some((pattern) => matchesSoundPattern(pattern, message));
  return rule.source === "log" && matchesSoundPattern(rule.pattern, message);
}

/** Match a chat message against either a preset or a legacy custom rule. */
export function ruleMatchesChat(rule: SoundAlertRule, message: string, channel: string): boolean {
  const preset = getSoundPreset(rule.preset);
  if (preset?.chatPatterns) {
    if (preset.channel && preset.channel !== channel) return false;
    return preset.chatPatterns.some((pattern) => matchesSoundPattern(pattern, message));
  }
  return (
    rule.source === "chat" &&
    (!rule.channel || rule.channel === channel) && matchesSoundPattern(rule.pattern, message)
  );
}

/** Read the amount from OasisBot's actual gold-pickup log line. */
export function goldAmountFromMessage(message: string): number | null {
  const match = message.match(/picked up\s*\[([\d,]+)\]\s*gold/i);
  if (!match) return null;
  const amount = Number(match[1].replace(/,/g, ""));
  return Number.isFinite(amount) ? amount : null;
}

const DATABASE_NAME = "oasisbot-hub-sound-alerts";
const STORE_NAME = "audio";
let database: Promise<IDBDatabase> | null = null;

// A just-selected file is available immediately, without waiting for IndexedDB.
// This also makes the Test button reliable in browsers with autoplay rules.
const sessionAudio = new Map<string, { url: string; blob: Blob }>();

export function registerSoundAudio(id: string, file: Blob): string {
  const previous = sessionAudio.get(id);
  if (previous) URL.revokeObjectURL(previous.url);
  const url = URL.createObjectURL(file);
  sessionAudio.set(id, { url, blob: file });
  return url;
}

export function registeredSoundAudio(id: string): string | undefined {
  return sessionAudio.get(id)?.url;
}

export function registeredSoundAudioBlob(id: string): Blob | undefined {
  return sessionAudio.get(id)?.blob;
}

/** Decode a persisted data URL without involving a media element. */
export function soundAudioBlobFromDataUrl(dataUrl: string): Blob | null {
  if (!dataUrl.startsWith("data:")) return null;
  try {
    const comma = dataUrl.indexOf(",");
    if (comma < 0) return null;
    const metadata = dataUrl.slice(5, comma);
    const payload = dataUrl.slice(comma + 1);
    const isBase64 = /(?:^|;)base64$/i.test(metadata);
    const type = metadata.split(";")[0] || "application/octet-stream";
    let bytes: Uint8Array<ArrayBuffer>;
    if (isBase64) {
      const binary = atob(payload);
      bytes = new Uint8Array(binary.length);
      for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    } else {
      bytes = new TextEncoder().encode(decodeURIComponent(payload));
    }
    return new Blob([bytes], { type });
  } catch {
    return null;
  }
}

/**
 * Convert a persisted data URL to a Blob URL for media playback. Some
 * WebView2/CSP combinations reject data: media even though ordinary Blob URLs
 * work. Non-data URLs are returned unchanged.
 */
export function soundAudioPlaybackUrl(dataUrl: string): string {
  if (!dataUrl.startsWith("data:")) return dataUrl;
  try {
    const blob = soundAudioBlobFromDataUrl(dataUrl);
    return blob ? URL.createObjectURL(blob) : dataUrl;
  } catch {
    // Keep the original URL as a last resort; the player will report a useful
    // error if the browser cannot decode it either.
    return dataUrl;
  }
}

/** Serialise a selected file for the native Windows audio command. */
export async function soundAudioBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
}

function releaseRegisteredSoundAudio(id: string): void {
  const previous = sessionAudio.get(id);
  if (!previous) return;
  URL.revokeObjectURL(previous.url);
  sessionAudio.delete(id);
}

interface StoredAudio {
  id: string;
  blob: Blob;
}

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") return Promise.reject(new Error("IndexedDB is not available"));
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
    let result: T | undefined;
    let requestSucceeded = false;
    request.onsuccess = () => {
      result = request.result;
      requestSucceeded = true;
    };
    request.onerror = () => reject(request.error ?? new Error("Sound storage failed"));
    // A put/get request can succeed before its transaction commits. Wait for
    // oncomplete so a saved file is readable when the editor closes and Test
    // is pressed, rather than racing the storage write.
    transaction.oncomplete = () => {
      if (requestSucceeded) resolve(result as T);
      else reject(new Error("Sound storage did not return a result"));
    };
    transaction.onerror = () => reject(transaction.error ?? new Error("Sound storage failed"));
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

export async function saveSoundAudio(id: string, file: File): Promise<{ dataUrl?: string }> {
  try {
    await withStore("readwrite", (store) => store.put({ id, blob: file } satisfies StoredAudio));
    // Do not report a successful save just because the put request fired its
    // success event. Verify that a later load can actually retrieve the blob;
    // otherwise use the data-URL fallback below.
    const saved = await loadSoundAudio(id);
    if (!saved || saved.size === 0) throw new Error("The saved sound could not be read back");
    return {};
  } catch {
    const dataUrl = await fileToDataUrl(file);
    return dataUrl ? { dataUrl } : {};
  }
}

export async function loadSoundAudio(id: string): Promise<Blob | null> {
  try {
    const record = await withStore<StoredAudio | undefined>(
      "readonly",
      (store) => store.get(id) as IDBRequest<StoredAudio | undefined>,
    );
    return record?.blob ?? null;
  } catch {
    return null;
  }
}

export async function deleteSoundAudio(id: string): Promise<void> {
  releaseRegisteredSoundAudio(id);
  try {
    await withStore("readwrite", (store) => store.delete(id));
  } catch {
    // A data-URL fallback needs no cleanup, and storage may be unavailable.
  }
}
