/** Ready-made Hub sound events. Patterns stay internal; the UI only shows presets. */
export const SOUND_PRESET_IDS = [
  "goldDropped",
  "goldDrop",
  "itemDropped",
  "itemDrop",
  "partyPickup",
  "uniqueAppeared",
  "uniqueKilled",
  "lowHp",
  "lowMp",
  "died",
  "levelUp",
  "buffExpired",
  "playerLeft",
  "botStopped",
  "queue",
  "disconnect",
] as const;

export type SoundPresetId = (typeof SOUND_PRESET_IDS)[number];
export type SoundRulePreset = SoundPresetId | "custom";
export type SoundSource =
  | "log"
  | "gold"
  | "chat"
  | "items"
  | "hp"
  | "mp"
  | "deaths"
  | "drops"
  | "queue"
  | "connection";

/** The tones the Hub makes itself, so every event has a sound without a file. */
export const BUILTIN_SOUNDS = [
  { id: "chime", name: "Chime", description: "Two rising notes" },
  { id: "ping", name: "Ping", description: "One short high note" },
  { id: "coin", name: "Coin", description: "Two bright notes" },
  { id: "bell", name: "Bell", description: "A ringing bell" },
  { id: "alert", name: "Alert", description: "Three quick beeps" },
  { id: "alarm", name: "Alarm", description: "A rising and falling siren" },
  { id: "thud", name: "Thud", description: "A low thump" },
  { id: "success", name: "Success", description: "A rising arpeggio" },
] as const;

export type BuiltinSoundId = (typeof BUILTIN_SOUNDS)[number]["id"];

export const SOUND_GROUPS = ["Loot", "Combat", "Character", "Connection"] as const;
export type SoundGroup = (typeof SOUND_GROUPS)[number];

export interface SoundPresetDefinition {
  id: SoundPresetId;
  name: string;
  description: string;
  group: SoundGroup;
  /** The primary feed for this preset, also used by older saved rules. */
  source: SoundSource;
  channel?: string;
  /** Internal log matching. These are never presented as editable code. */
  logPatterns?: readonly string[];
  /** Internal chat matching, normally restricted by `channel`. */
  chatPatterns?: readonly string[];
  defaultCooldown?: number;
  /** The built-in tone a new row starts with. */
  defaultSound: BuiltinSoundId;
}

export const SOUND_PRESETS: readonly SoundPresetDefinition[] = [
  {
    id: "goldDropped",
    name: "Gold on the ground",
    description: "Plays the moment gold drops from a monster, before it is picked up.",
    group: "Loot",
    source: "drops",
    defaultCooldown: 1,
    defaultSound: "coin",
  },
  {
    id: "goldDrop",
    name: "Gold picked up",
    description: "Plays when gold is picked up.",
    group: "Loot",
    source: "gold",
    // OasisBot writes this line when the floor-to-inventory packet contains gold.
    logPatterns: ["Picked up [*] gold", "Gold dropped: *"],
    defaultCooldown: 1.8,
    defaultSound: "coin",
  },
  {
    id: "itemDropped",
    name: "Item on the ground",
    description: "Plays the moment an item drops from a monster, before it is picked up.",
    group: "Loot",
    source: "drops",
    defaultCooldown: 1,
    defaultSound: "ping",
  },
  {
    id: "itemDrop",
    name: "Item picked up",
    description: "Plays when an item is picked up.",
    group: "Loot",
    source: "log",
    logPatterns: ["Picked up item [*]"],
    defaultCooldown: 1,
    defaultSound: "ping",
  },
  {
    id: "partyPickup",
    name: "Party member picked up",
    description: "Plays when another party member picks an item up.",
    group: "Loot",
    source: "log",
    logPatterns: ["Item [*] is picked up by [*]"],
    defaultCooldown: 2,
    defaultSound: "chime",
  },
  {
    id: "uniqueAppeared",
    name: "Unique appeared",
    description: "Plays when a unique appears.",
    group: "Combat",
    source: "chat",
    channel: "unique",
    chatPatterns: ["* has appeared"],
    defaultCooldown: 2,
    defaultSound: "alarm",
  },
  {
    id: "uniqueKilled",
    name: "Unique defeated",
    description: "Plays when a unique is killed or disappears.",
    group: "Combat",
    source: "chat",
    channel: "unique",
    chatPatterns: ["* has killed *", "* has disappeared"],
    defaultCooldown: 2,
    defaultSound: "success",
  },
  {
    id: "lowHp",
    name: "Low HP",
    description: "Plays when HP crosses below 30%.",
    group: "Combat",
    source: "hp",
    defaultCooldown: 5,
    defaultSound: "alarm",
  },
  {
    id: "lowMp",
    name: "Low MP",
    description: "Plays when MP crosses below 30%.",
    group: "Combat",
    source: "mp",
    defaultCooldown: 5,
    defaultSound: "thud",
  },
  {
    id: "died",
    name: "Character died",
    description: "Plays when the bot counts a new death.",
    group: "Character",
    source: "deaths",
    defaultCooldown: 5,
    defaultSound: "thud",
  },
  {
    id: "levelUp",
    name: "Level up",
    description: "Plays when the character gains a level.",
    group: "Character",
    source: "log",
    logPatterns: ["Congratulations, your level has increased to lv.*"],
    defaultCooldown: 3,
    defaultSound: "success",
  },
  {
    id: "buffExpired",
    name: "Buff expired",
    description: "Plays when one of the character's buffs runs out.",
    group: "Character",
    source: "log",
    logPatterns: ["The buff [*] expired"],
    defaultCooldown: 3,
    defaultSound: "bell",
  },
  {
    id: "playerLeft",
    name: "Left the game",
    description: "Plays when the character is logged out or disconnected by the server.",
    group: "Character",
    source: "log",
    logPatterns: ["The player has left the game!"],
    defaultCooldown: 5,
    defaultSound: "alarm",
  },
  {
    id: "botStopped",
    name: "Bot stopped",
    description: "Plays when OasisBot's bot stops running.",
    group: "Connection",
    source: "log",
    logPatterns: ["Bot stopped"],
    defaultCooldown: 5,
    defaultSound: "thud",
  },
  {
    id: "queue",
    name: "Server queue",
    description: "Plays when the server queue starts.",
    group: "Connection",
    source: "queue",
    defaultCooldown: 5,
    defaultSound: "chime",
  },
  {
    id: "disconnect",
    name: "Disconnected",
    description: "Plays when the Hub loses the bot connection.",
    group: "Connection",
    source: "connection",
    defaultCooldown: 5,
    defaultSound: "alarm",
  },
];

export const DEFAULT_SOUND_PRESETS = [
  "goldDropped",
  "goldDrop",
  "itemDropped",
  "itemDrop",
  "uniqueAppeared",
  "uniqueKilled",
  "lowHp",
] as const;

/** One press sets a whole page up: what is on, what is off. */
export interface SoundPagePreset {
  id: string;
  name: string;
  description: string;
  /** The events it turns on. "all" turns every event on. */
  presets: readonly SoundPresetId[] | "all";
  /** Whether the events it doesn't list are turned off. */
  solo: boolean;
}

export const SOUND_PAGE_PRESETS: readonly SoundPagePreset[] = [
  {
    id: "loot",
    name: "Loot",
    description: "Gold and items: on the ground and picked up.",
    presets: ["goldDropped", "itemDropped", "goldDrop", "itemDrop"],
    solo: true,
  },
  {
    id: "combat",
    name: "Combat",
    description: "Uniques, low HP and low MP.",
    presets: ["uniqueAppeared", "uniqueKilled", "lowHp", "lowMp"],
    solo: true,
  },
  {
    id: "character",
    name: "Character",
    description: "Deaths, levels and buffs.",
    presets: ["died", "levelUp", "buffExpired", "playerLeft"],
    solo: true,
  },
  {
    id: "everything",
    name: "Everything",
    description: "Every event on, each with its own sound.",
    presets: "all",
    solo: false,
  },
  {
    id: "quiet",
    name: "Quiet",
    description: "Every event off.",
    presets: [],
    solo: true,
  },
];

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
  /** A built-in tone, used when no local file is chosen. */
  builtin?: BuiltinSoundId | null;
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

export function isBuiltinSound(id: unknown): id is BuiltinSoundId {
  return typeof id === "string" && BUILTIN_SOUNDS.some((sound) => sound.id === id);
}

export function builtinSoundName(id: BuiltinSoundId | null | undefined): string {
  return BUILTIN_SOUNDS.find((sound) => sound.id === id)?.name ?? "";
}

/** What a row shows under its name: the chosen file, the built-in tone, or nothing. */
export function soundLabel(rule: SoundAlertRule): string {
  if (rule.audioId || rule.audioData) return rule.audioName || "Local sound";
  return rule.builtin ? `${builtinSoundName(rule.builtin)} (built in)` : "";
}

export function hasSound(rule: SoundAlertRule): boolean {
  return Boolean(rule.audioId || rule.audioData || rule.builtin);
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
    builtin: preset.defaultSound,
  };
  if (preset.channel) rule.channel = preset.channel;
  return rule;
}

export function defaultSoundAlertSettings(): SoundAlertSettings {
  return { rules: DEFAULT_SOUND_PRESETS.map(createPresetRule) };
}

/** Turns the events of one page preset on and the others off, adding missing rows. */
export function applySoundPagePreset(settings: SoundAlertSettings, id: string): SoundAlertSettings {
  const preset = SOUND_PAGE_PRESETS.find((candidate) => candidate.id === id);
  if (!preset) return settings;
  const wanted = preset.presets === "all" ? SOUND_PRESET_IDS : preset.presets;
  const rules = [...settings.rules];
  for (const wantedId of wanted) {
    if (!rules.some((rule) => rule.preset === wantedId)) rules.push(createPresetRule(wantedId));
  }
  return {
    rules: rules.map((rule) => {
      if (rule.preset === "custom") return rule;
      const on = wanted.includes(rule.preset as SoundPresetId);
      if (on) return { ...rule, enabled: true };
      return preset.solo ? { ...rule, enabled: false } : rule;
    }),
  };
}

function numberInRange(value: unknown, fallback: number, min: number, max: number): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.min(max, Math.max(min, value))
    : fallback;
}

const SOURCES: readonly SoundSource[] = [
  "log",
  "gold",
  "chat",
  "items",
  "hp",
  "mp",
  "deaths",
  "drops",
  "queue",
  "connection",
];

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
  if (source === "mp") return "lowMp";
  if (source === "deaths") return "died";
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
    if (/level has increased/i.test(message)) return "levelUp";
    if (/buff \[.*\] expired/i.test(message)) return "buffExpired";
    if (/has left the game/i.test(message)) return "playerLeft";
    if (/^bot stopped/i.test(message)) return "botStopped";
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
    builtin: null,
  };
  const normalisedChannel = definition?.channel ?? channel;
  if (normalisedChannel) normalised.channel = normalisedChannel;
  if (audioData) normalised.audioData = audioData;

  // A row with its own file keeps it; anything else gets the event's built-in tone,
  // so every event that is switched on has a sound.
  if (audioId || audioData) normalised.builtin = null;
  else if (isBuiltinSound(rule.builtin)) normalised.builtin = rule.builtin;
  else if (definition) normalised.builtin = definition.defaultSound;
  else normalised.builtin = null;

  return normalised;
}

/**
 * Migrate the first sound-page version without asking the user to understand
 * patterns. The useful defaults are present even for older accounts.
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

/* --------------------------------------------------------- built-in tones */

const SAMPLE_RATE = 22_050;

interface Note {
  /** Seconds from the start of the sound. */
  at: number;
  length: number;
  frequency: number;
  volume?: number;
  wave?: "sine" | "square" | "triangle";
}

const BUILTIN_NOTES: Record<BuiltinSoundId, Note[]> = {
  chime: [
    { at: 0, length: 0.2, frequency: 880 },
    { at: 0.16, length: 0.32, frequency: 1318.5 },
  ],
  ping: [{ at: 0, length: 0.24, frequency: 1568 }],
  coin: [
    { at: 0, length: 0.09, frequency: 1975.5 },
    { at: 0.08, length: 0.24, frequency: 2637 },
  ],
  bell: [
    { at: 0, length: 0.7, frequency: 880 },
    { at: 0, length: 0.7, frequency: 1320, volume: 0.32 },
    { at: 0, length: 0.7, frequency: 2640, volume: 0.16 },
  ],
  alert: [
    { at: 0, length: 0.1, frequency: 1200, wave: "square" },
    { at: 0.16, length: 0.1, frequency: 1200, wave: "square" },
    { at: 0.32, length: 0.1, frequency: 1200, wave: "square" },
  ],
  alarm: [
    { at: 0, length: 0.24, frequency: 660 },
    { at: 0.2, length: 0.24, frequency: 880 },
    { at: 0.4, length: 0.24, frequency: 660 },
    { at: 0.6, length: 0.24, frequency: 880 },
  ],
  thud: [{ at: 0, length: 0.3, frequency: 110 }],
  success: [
    { at: 0, length: 0.14, frequency: 523.25 },
    { at: 0.12, length: 0.14, frequency: 659.25 },
    { at: 0.24, length: 0.34, frequency: 783.99 },
  ],
};

function wavBlob(samples: Float32Array): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const write = (offset: number, text: string) => {
    for (let index = 0; index < text.length; index += 1) view.setUint8(offset + index, text.charCodeAt(index));
  };
  write(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  write(8, "WAVE");
  write(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, SAMPLE_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  write(36, "data");
  view.setUint32(40, samples.length * 2, true);
  let offset = 44;
  for (let index = 0; index < samples.length; index += 1) {
    const value = Math.max(-1, Math.min(1, samples[index]));
    view.setInt16(offset, value < 0 ? value * 0x8000 : value * 0x7fff, true);
    offset += 2;
  }
  return new Blob([view], { type: "audio/wav" });
}

function synth(notes: Note[]): Blob {
  const total = Math.max(...notes.map((note) => note.at + note.length));
  const samples = new Float32Array(Math.ceil(total * SAMPLE_RATE));
  for (const note of notes) {
    const start = Math.floor(note.at * SAMPLE_RATE);
    const count = Math.floor(note.length * SAMPLE_RATE);
    const volume = note.volume ?? 0.5;
    const wave = note.wave ?? "sine";
    for (let index = 0; index < count && start + index < samples.length; index += 1) {
      const progress = index / count;
      const attack = Math.min(1, progress * 14);
      const decay = Math.min(1, (1 - progress) * 4);
      const phase = (2 * Math.PI * note.frequency * index) / SAMPLE_RATE;
      const value =
        wave === "square"
          ? Math.sign(Math.sin(phase)) * 0.55
          : wave === "triangle"
            ? (2 / Math.PI) * Math.asin(Math.sin(phase))
            : Math.sin(phase);
      samples[start + index] += value * attack * decay * volume;
    }
  }
  return wavBlob(samples);
}

const builtinCache = new Map<BuiltinSoundId, Blob>();

/** The bytes of a built-in tone, made once and kept for the session. */
export function builtinSoundBlob(id: string): Blob | null {
  if (!isBuiltinSound(id)) return null;
  let blob = builtinCache.get(id);
  if (!blob) {
    blob = synth(BUILTIN_NOTES[id]);
    builtinCache.set(id, blob);
  }
  return blob;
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
