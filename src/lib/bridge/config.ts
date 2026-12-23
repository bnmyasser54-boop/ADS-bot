/**
 * Every setting in OasisBot's own menus.
 *
 * Sections and keys follow the bot's config classes in camelCase, so
 * ProtectionConfig.UseHpPotions is `protection.useHpPotions`. A bridge can
 * serialise most of them as they are.
 */

/** In the order the bot numbers them for attack skills. */
export const MONSTER_TYPES = [
  "general",
  "champion",
  "giant",
  "generalParty",
  "championParty",
  "giantParty",
  "elite",
  "strong",
  "unique",
  "event",
] as const;
export type MonsterType = (typeof MONSTER_TYPES)[number];

export const BEHAVIORS = ["none", "avoid", "prefer", "berserk"] as const;
export type Behavior = (typeof BEHAVIORS)[number];

/** Values of the bot's GameClientType. */
export const CLIENT_TYPES = [
  "Global",
  "Rigid",
  "Vietnam",
  "Vietnam193",
  "Vietnam274",
  "VTC_Game",
  "Turkey",
  "Thailand",
  "Chinese",
  "Chinese_Old",
  "Taiwan",
  "Taiwan_Old",
  "Japanese",
  "Japanese_Old",
  "Korean",
  "RuSro",
] as const;
export type ClientType = (typeof CLIENT_TYPES)[number];

export const ALARMS = [
  "general",
  "uniqueInRange",
  "tigerGirl",
  "cerberus",
  "captainIvy",
  "uruchi",
  "isyutaru",
  "lordYarkan",
  "demonShaitan",
] as const;
export type AlarmId = (typeof ALARMS)[number];

export const PARTY_PURPOSES = ["Hunting", "Quest", "Trade", "Thief"] as const;
export type PartyPurpose = (typeof PARTY_PURPOSES)[number];

export const STORES = ["potion", "stable", "protector", "weapon", "accessory"] as const;
export type Store = (typeof STORES)[number];

/** Rates, listed under Prognosis in the bot. */
export const LIVE_STATS = [
  "expPerHour",
  "goldPerHour",
  "killsPerHour",
  "itemsPerHour",
  "spPerHour",
] as const;
export type LiveStat = (typeof LIVE_STATS)[number];

/** Totals, listed under Tracking in the bot. */
export const TRACKED_STATS = [
  "bottingTime",
  "deaths",
  "expGained",
  "goldGained",
  "kills",
  "levelUps",
  "itemsPicked",
  "spGained",
] as const;
export type TrackedStat = (typeof TRACKED_STATS)[number];
export type Stat = LiveStat | TrackedStat;

export interface GeneralConfig {
  silkroadExecutable: string;
  clientType: ClientType;
  stayConnected: boolean;
  trayWhenMinimize: boolean;
  enableAutomatedLogin: boolean;
  autoLoginAccountUsername: string;
  autoLoginCharacter: string;
  enableStaticCaptcha: boolean;
  staticCaptcha: string;
  enableLoginDelay: boolean;
  /** Seconds. */
  loginDelay: number;
  enableWaitAfterDc: boolean;
  /** Minutes. */
  waitAfterDc: number;
  startBot: boolean;
  useReturnScroll: boolean;
  characterAutoSelect: boolean;
  /** False picks the first character, true the highest level. */
  characterAutoSelectHigher: boolean;
  hideOnStartClient: boolean;
  autoHidePendingWindow: boolean;
  pendingEnableQueueLogs: boolean;
  enableQueueNotification: boolean;
  queueLeft: number;
}

export interface AlarmsConfig {
  /** Which uniques the "general" alarm reacts to. */
  regexGeneral: string;
  sounds: Record<AlarmId, { play: boolean; path: string }>;
}

export interface SavedArea {
  id: string;
  name: string;
  region: number;
  x: number;
  y: number;
  radius: number;
}

export interface TrainingConfig {
  areas: SavedArea[];
  activeArea: string | null;
  /** False goes back to the center when nothing is nearby. */
  walkAround: boolean;
  behavior: Record<MonsterType, Behavior>;
  walkbackFile: string;
  useMount: boolean;
  castBuffs: boolean;
  useSpeedDrug: boolean;
  useReverseScroll: boolean;
  berserkWhenFull: boolean;
  berserkOnMonsterAmount: boolean;
  minBerserkMonsterAmount: number;
  berserkAvoidance: boolean;
  berserkOnMonsterRarity: boolean;
  ignoreDimensionPillar: boolean;
  attackWeakerFirst: boolean;
  dontFollowMobs: boolean;
}

/** Skill ids are the game's own. 0 means none. */
export interface SkillsConfig {
  attackSkills: Record<MonsterType, number[]>;
  buffSkills: number[];
  imbueSkillId: number;
  doNotAttack: boolean;
  useSkillsInOrder: boolean;
  resurrectionSkillId: number;
  acceptResurrection: boolean;
  resurrectPartyMembers: boolean;
  resDelaySeconds: number;
  resRadius: number;
  castBuffsInTowns: boolean;
  castBuffsDuringWalkBack: boolean;
  castBuffsBetweenAttacks: boolean;
  autoLearnMastery: boolean;
  selectedMastery: string;
  masteryGap: number;
  learnMasteryWhenBotStopped: boolean;
  /** Change target after 2 DoTs. */
  warlockMode: boolean;
  useDefaultAttack: boolean;
  useTeleportSkill: boolean;
  teleportSkillId: number;
  showAttacks: boolean;
  showBuffs: boolean;
  hideLowerLevelSkills: boolean;
}

export interface ProtectionConfig {
  useHpPotions: boolean;
  minHpPotionPercent: number;
  useMpPotions: boolean;
  minMpPotionPercent: number;
  useVigorHp: boolean;
  minPlayerHpVigorPercent: number;
  useVigorMp: boolean;
  minPlayerMpVigorPercent: number;
  useSkillHp: boolean;
  minSkillHpPercent: number;
  hpSkillId: number;
  useSkillMp: boolean;
  minSkillMpPercent: number;
  mpSkillId: number;
  useUniversalPills: boolean;
  useBadStatusSkill: boolean;
  badStatusSkillId: number;
  usePetHp: boolean;
  minPetHpPercent: number;
  usePetHgp: boolean;
  minPetHgpPercent: number;
  useAbnormalStatePotion: boolean;
  autoReviveAttackPet: boolean;
  autoSummonAttackPet: boolean;
  checkDead: boolean;
  deadTimeoutSeconds: number;
  stopBotOnReturnToTown: boolean;
  checkNoArrows: boolean;
  checkInventoryFull: boolean;
  returnOnFullPetInventory: boolean;
  checkNoHpPotions: boolean;
  minHpPotionsLeft: number;
  checkNoMpPotions: boolean;
  minMpPotionsLeft: number;
  checkDurability: boolean;
  checkLevelUp: boolean;
  checkShardFatigue: boolean;
  /** Minutes. */
  shardFatigueMinToDc: number;
  autoIncreaseInt: boolean;
  pointsToInt: number;
  autoIncreaseStr: boolean;
  pointsToStr: number;
  increaseWhenBotStopped: boolean;
}

export interface BuffGroup {
  name: string;
  members: { name: string; level: number; buffs: number[] }[];
}

export interface PartyConfig {
  expAutoShare: boolean;
  itemAutoShare: boolean;
  allowInvitations: boolean;
  acceptAll: boolean;
  acceptFromListOnly: boolean;
  inviteAll: boolean;
  inviteFromListOnly: boolean;
  acceptOnlyAtTrainingPlace: boolean;
  acceptIfBotStopped: boolean;
  autoPartyList: string[];
  alwaysFollowPartyMaster: boolean;
  leaveIfMasterNotPresent: boolean;
  masterCharacterName: string;
  listenCommandsFromMaster: boolean;
  listenCommandsOnlyFromList: boolean;
  commandAllowedPlayers: string[];
  autoJoinByName: boolean;
  autoJoinTargetName: string;
  autoJoinByTitle: boolean;
  autoJoinTargetTitle: string;
  matching: {
    purpose: PartyPurpose;
    title: string;
    levelFrom: number;
    levelTo: number;
    autoReform: boolean;
    autoAccept: boolean;
  };
  buffGroups: BuffGroup[];
  hideLowerSkills: boolean;
}

/** Items are listed by their code name. */
export interface InventoryConfig {
  autoSort: boolean;
  itemsAtTrainplace: string[];
  autoUseAccordingToPurpose: string[];
}

export interface ShoppingConfig {
  enabled: boolean;
  repairGear: boolean;
  sellPetItems: boolean;
  storePetItems: boolean;
  lists: Record<Store, { code: string; amount: number }[]>;
  sellList: string[];
  storeList: string[];
  pickupList: string[];
  /** The part of `pickupList` the pet should leave to the character. */
  pickupOnlyCharacter: string[];
}

export interface PickupConfig {
  useAbilityPet: boolean;
  justPickMyItems: boolean;
  pickupInBerzerk: boolean;
  pickupWhileBotting: boolean;
  pickupGold: boolean;
  pickupBlueItems: boolean;
  pickupQuestItems: boolean;
  pickupRareItems: boolean;
  pickupAnyEquips: boolean;
  pickupEverything: boolean;
}

export interface BotConfig {
  general: GeneralConfig;
  alarms: AlarmsConfig;
  training: TrainingConfig;
  skills: SkillsConfig;
  protection: ProtectionConfig;
  party: PartyConfig;
  inventory: InventoryConfig;
  shopping: ShoppingConfig;
  pickup: PickupConfig;
  map: { enableCollisionDetection: boolean; autoSelectUniqueOnMap: boolean };
  /** Which statistics are shown. */
  statistics: Record<Stat, boolean>;
  log: { enableLog: boolean };
}

/** Only the keys that changed, by section. */
export type ConfigChange = { [S in keyof BotConfig]?: Partial<BotConfig[S]> };

type PathsOf<S extends keyof BotConfig, V> = {
  [K in keyof BotConfig[S] & string]: BotConfig[S][K] extends V ? `${S}.${K}` : never;
}[keyof BotConfig[S] & string];

/** "protection.useHpPotions" and friends, limited to settings of type V. */
export type SettingPath<V> = { [S in keyof BotConfig]: PathsOf<S, V> }[keyof BotConfig];

export function mergeConfig(config: BotConfig, change: ConfigChange): BotConfig {
  const next = { ...config } as Record<string, object>;
  for (const [section, values] of Object.entries(change)) {
    next[section] = { ...next[section], ...values };
  }
  return next as unknown as BotConfig;
}
