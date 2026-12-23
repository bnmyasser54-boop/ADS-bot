import {
  MONSTER_TYPES,
  STORES,
  type BotConfig,
  type MonsterType,
  type SavedArea,
  type Stat,
} from "./config";
import type {
  BotData,
  CatalogItem,
  Container,
  InventoryItem,
  ItemFilter,
  ItemPage,
  NavMesh,
  Product,
  Skill,
} from "./data";
import type { Position } from "./types";

/**
 * Demo content for the mock bridge. Settings start at the bot's own defaults
 * except where a list would otherwise be empty. Skills, monsters and weapons are
 * from the game, the people are made up.
 */

const SECTOR = 192;

/** The game packs a sector's X and Y into one region number. */
export const regionOf = ({ x, y }: Position) =>
  ((92 + Math.floor(y / SECTOR)) << 8) | (135 + Math.floor(x / SECTOR));

const perType = <T>(create: () => T) =>
  Object.fromEntries(MONSTER_TYPES.map((type) => [type, create()])) as Record<MonsterType, T>;

const area = (id: string, name: string, x: number, y: number, radius: number): SavedArea => ({
  id,
  name,
  x,
  y,
  radius,
  region: regionOf({ x, y }),
});

/* ------------------------------------------------------------------ skills */

type SkillRow = [id: number, name: string, level: number, kind: Skill["kind"], outdated?: true];

const learn = (mastery: string, rows: SkillRow[]): Skill[] =>
  rows.map(([id, name, level, kind, outdated = false]) => ({
    id,
    name,
    level,
    kind,
    mastery,
    outdated,
  }));

const SKILLS = [
  ...learn("Heuksal", [
    [101, "Dancing demon spear", 9, "attack", true],
    [102, "Jade breaking spear", 9, "attack", true],
    [103, "Spirit crash spear", 6, "attack"],
    [104, "Soul spear-Move", 9, "attack", true],
    [105, "Soul spear-Truth", 9, "attack", true],
    [106, "Soul spear-Soul", 5, "attack"],
    [107, "Ghost spear-Petal", 9, "attack", true],
    [108, "Ghost spear-Prince", 9, "attack", true],
    [109, "Ghost spear-Mars", 3, "attack"],
    [110, "Chain spear-Pluto", 7, "attack"],
    [111, "Flying dragon-Flow", 9, "attack", true],
    [112, "Flying dragon-Fly", 6, "attack"],
  ]),
  ...learn("Fire", [
    [201, "Extreme fire force", 9, "imbue", true],
    [202, "Poison fire force", 9, "imbue", true],
    [203, "Soul fire force", 3, "imbue"],
    [204, "Flame body-Power", 9, "buff", true],
    [205, "Flame body-Extreme", 7, "buff"],
    [206, "Fire shield-King", 8, "buff"],
    [207, "Hard fire protection", 4, "buff"],
  ]),
  ...learn("Lightning", [
    [301, "Speed-Piercing force", 9, "buff", true],
    [302, "Force-Piercing force", 2, "buff"],
    [303, "Grass walk-Flow", 9, "buff", true],
    [304, "Grass walk-Speed", 7, "buff"],
    [305, "Ghost walk-phantom", 9, "teleport"],
    [306, "Concentration-4th", 2, "buff"],
  ]),
];

/* ---------------------------------------------------------------- settings */

export function createConfig(): BotConfig {
  const everyStat = (stats: Stat[]) =>
    Object.fromEntries(stats.map((stat) => [stat, true])) as Record<Stat, boolean>;
  const silent = { play: false, path: "" };

  return {
    general: {
      silkroadExecutable: "C:\\Games\\Silkroad\\sro_client.exe",
      clientType: "Global",
      stayConnected: false,
      trayWhenMinimize: false,
      enableAutomatedLogin: false,
      autoLoginAccountUsername: "kervan72",
      autoLoginCharacter: "Kervan",
      enableStaticCaptcha: false,
      staticCaptcha: "",
      enableLoginDelay: false,
      loginDelay: 3,
      enableWaitAfterDc: false,
      waitAfterDc: 3,
      startBot: false,
      useReturnScroll: false,
      characterAutoSelect: false,
      characterAutoSelectHigher: false,
      hideOnStartClient: false,
      autoHidePendingWindow: false,
      pendingEnableQueueLogs: false,
      enableQueueNotification: false,
      queueLeft: 30,
    },
    alarms: {
      regexGeneral: "^.*$",
      sounds: {
        general: silent,
        uniqueInRange: silent,
        tigerGirl: silent,
        cerberus: silent,
        captainIvy: silent,
        uruchi: silent,
        isyutaru: silent,
        lordYarkan: { play: true, path: "C:\\Windows\\Media\\Alarm04.wav" },
        demonShaitan: silent,
      },
    },
    training: {
      areas: [
        area("east", "East of the ruins", 172, 1429, 50),
        area("ruins", "Niya ruins", 96, 1551, 70),
        area("road", "Hotan road", -61, 1307, 60),
      ],
      activeArea: "east",
      walkAround: true,
      behavior: { ...perType(() => "none" as const), giant: "berserk", giantParty: "avoid", unique: "avoid" },
      walkbackFile: "C:\\OasisBot\\Data\\Scripts\\hotan-taklamakan.rbs",
      useMount: true,
      castBuffs: true,
      useSpeedDrug: false,
      useReverseScroll: false,
      berserkWhenFull: false,
      berserkOnMonsterAmount: false,
      minBerserkMonsterAmount: 5,
      berserkAvoidance: false,
      berserkOnMonsterRarity: false,
      ignoreDimensionPillar: false,
      attackWeakerFirst: false,
      dontFollowMobs: false,
    },
    skills: {
      attackSkills: {
        ...perType<number[]>(() => []),
        general: [109, 106, 112, 103],
        champion: [106, 112, 110],
        giant: [106, 110, 103, 112],
      },
      buffSkills: [205, 302, 304, 207],
      imbueSkillId: 203,
      doNotAttack: false,
      useSkillsInOrder: false,
      resurrectionSkillId: 0,
      acceptResurrection: true,
      resurrectPartyMembers: false,
      resDelaySeconds: 120,
      resRadius: 100,
      castBuffsInTowns: false,
      castBuffsDuringWalkBack: false,
      castBuffsBetweenAttacks: true,
      autoLearnMastery: false,
      selectedMastery: "Heuksal",
      masteryGap: 0,
      learnMasteryWhenBotStopped: false,
      warlockMode: false,
      useDefaultAttack: true,
      useTeleportSkill: false,
      teleportSkillId: 0,
      showAttacks: true,
      showBuffs: true,
      hideLowerLevelSkills: false,
    },
    protection: {
      useHpPotions: true,
      minHpPotionPercent: 75,
      useMpPotions: true,
      minMpPotionPercent: 75,
      useVigorHp: false,
      minPlayerHpVigorPercent: 50,
      useVigorMp: false,
      minPlayerMpVigorPercent: 50,
      useSkillHp: false,
      minSkillHpPercent: 50,
      hpSkillId: 0,
      useSkillMp: false,
      minSkillMpPercent: 50,
      mpSkillId: 0,
      useUniversalPills: true,
      useBadStatusSkill: false,
      badStatusSkillId: 0,
      usePetHp: false,
      minPetHpPercent: 80,
      usePetHgp: false,
      minPetHgpPercent: 90,
      useAbnormalStatePotion: true,
      autoReviveAttackPet: false,
      autoSummonAttackPet: false,
      checkDead: false,
      deadTimeoutSeconds: 30,
      stopBotOnReturnToTown: false,
      checkNoArrows: false,
      checkInventoryFull: false,
      returnOnFullPetInventory: false,
      checkNoHpPotions: false,
      minHpPotionsLeft: 15,
      checkNoMpPotions: false,
      minMpPotionsLeft: 15,
      checkDurability: false,
      checkLevelUp: false,
      checkShardFatigue: false,
      shardFatigueMinToDc: 15,
      autoIncreaseInt: false,
      pointsToInt: 0,
      autoIncreaseStr: false,
      pointsToStr: 0,
      increaseWhenBotStopped: false,
    },
    party: {
      expAutoShare: true,
      itemAutoShare: true,
      allowInvitations: true,
      acceptAll: false,
      acceptFromListOnly: false,
      inviteAll: false,
      inviteFromListOnly: false,
      acceptOnlyAtTrainingPlace: false,
      acceptIfBotStopped: false,
      autoPartyList: ["Nihal", "Zeyrek", "Suvari"],
      alwaysFollowPartyMaster: false,
      leaveIfMasterNotPresent: false,
      masterCharacterName: "",
      listenCommandsFromMaster: false,
      listenCommandsOnlyFromList: false,
      commandAllowedPlayers: ["Zeyrek"],
      autoJoinByName: false,
      autoJoinTargetName: "",
      autoJoinByTitle: false,
      autoJoinTargetTitle: "",
      matching: {
        purpose: "Hunting",
        title: "For opening hunting on the silkroad!",
        levelFrom: 1,
        levelTo: 140,
        autoReform: false,
        autoAccept: true,
      },
      buffGroups: [
        {
          name: "Default",
          members: [
            { name: "Zeyrek", level: 73, buffs: [901, 903] },
            { name: "Suvari", level: 71, buffs: [901] },
          ],
        },
        { name: "Unique hunt", members: [] },
      ],
      hideLowerSkills: true,
    },
    inventory: {
      autoSort: true,
      itemsAtTrainplace: ["ITEM_ETC_ARCHEMY_POTION_SPEED_02"],
      autoUseAccordingToPurpose: [],
    },
    shopping: {
      enabled: true,
      repairGear: true,
      sellPetItems: true,
      storePetItems: true,
      lists: {
        ...(Object.fromEntries(STORES.map((store) => [store, []])) as unknown as BotConfig["shopping"]["lists"]),
        potion: [
          { code: "ITEM_ETC_HP_POTION_04", amount: 500 },
          { code: "ITEM_ETC_MP_POTION_03", amount: 400 },
          { code: "ITEM_ETC_CURE_ALL_02", amount: 100 },
        ],
        accessory: [{ code: "ITEM_ETC_SCROLL_RETURN_01", amount: 10 }],
      },
      sellList: CATALOG.filter(({ kind, degree, rare }) => kind !== "other" && degree === 6 && !rare).map(({ code }) => code),
      storeList: CATALOG.filter(({ rare, kind }) => rare || kind === "alchemy").map(({ code }) => code),
      pickupList: CATALOG.filter(({ rare, kind }) => rare || kind === "alchemy").map(({ code }) => code),
      pickupOnlyCharacter: [],
    },
    pickup: {
      useAbilityPet: true,
      justPickMyItems: false,
      pickupInBerzerk: false,
      pickupWhileBotting: true,
      pickupGold: true,
      pickupBlueItems: true,
      pickupQuestItems: true,
      pickupRareItems: true,
      pickupAnyEquips: true,
      pickupEverything: false,
    },
    map: { enableCollisionDetection: false, autoSelectUniqueOnMap: false },
    statistics: everyStat([
      "expPerHour",
      "goldPerHour",
      "killsPerHour",
      "itemsPerHour",
      "spPerHour",
      "bottingTime",
      "deaths",
      "expGained",
      "goldGained",
      "kills",
      "levelUps",
      "itemsPicked",
      "spGained",
    ]),
    log: { enableLog: true },
  };
}

/* ------------------------------------------------------------------- items */

interface TaggedItem extends CatalogItem {
  degree: number;
  race: "chinese" | "european" | null;
  rare: boolean;
  /** Kind of armor, only set for clothes. */
  armor?: string;
  slot?: string;
  kind: string;
}

const LEVELS: Record<number, number> = { 6: 42, 7: 52, 8: 64 };

const CHINESE_WEAPONS: Record<string, Record<number, string>> = {
  sword: { 6: "Gem Sword", 7: "Guard Sword", 8: "Devils Sword" },
  blade: { 6: "Freezing Blade", 7: "Cornu Blade", 8: "Blaze Blade" },
  spear: { 6: "Python's Spear", 7: "Horn Spear", 8: "Irangjingun Pike" },
  glaive: { 6: "Moon Glavie", 7: "Muhwang's Glavie", 8: "Polearm" },
  bow: { 6: "Horn Bow", 7: "Snake Bow", 8: "Moon Bow" },
  shield: { 6: "Guard Shield", 7: "Jecheonseong's Shield", 8: "Taegeuk Shield" },
};
const EUROPEAN_WEAPONS: Record<string, string> = {
  sword1h: "One-handed sword",
  sword2h: "Two-handed sword",
  axe: "Dual axe",
  dagger: "Dagger",
  crossbow: "Crossbow",
  staff: "Staff",
  clericRod: "Cleric rod",
  warlockRod: "Warlock rod",
  harp: "Harp",
};
const ARMOR = { clothes: "Garment", light: "Protector", heavy: "Armor" };
const ARMOR_SLOTS = ["head", "shoulder", "chest", "legs", "hand", "boots"];

function createCatalog(): TaggedItem[] {
  const items: TaggedItem[] = [];
  const add = (item: Partial<TaggedItem> & Pick<TaggedItem, "code" | "name" | "kind">) =>
    items.push({ level: 1, gender: null, degree: 0, race: null, rare: false, ...item });

  for (const [kind, names] of Object.entries(CHINESE_WEAPONS)) {
    for (const [key, name] of Object.entries(names)) {
      const degree = Number(key);
      const code = `ITEM_CH_${kind.toUpperCase()}_0${degree}_A`;
      const base = { kind, degree, level: LEVELS[degree], race: "chinese" as const };
      add({ ...base, code, name });
      if (degree === 8) add({ ...base, code: `${code}_RARE`, name: `${name} (Seal of Star)`, rare: true });
    }
  }
  for (const [kind, name] of Object.entries(EUROPEAN_WEAPONS)) {
    add({ kind, degree: 8, level: 64, race: "european", code: `ITEM_EU_${kind.toUpperCase()}_08_A`, name: `${name}, 8th degree` });
  }
  for (const [armor, label] of Object.entries(ARMOR)) {
    for (const slot of ARMOR_SLOTS) {
      for (const gender of ["Male", "Female"] as const) {
        add({
          code: `ITEM_CH_${gender[0]}_${armor.toUpperCase()}_08_${slot.toUpperCase()}_A`,
          name: `${label} ${slot}, 8th degree`,
          kind: "armor",
          level: 64,
          degree: 8,
          race: "chinese",
          gender,
          armor,
          slot,
        });
      }
    }
  }
  for (const kind of ["ring", "necklace", "earring"]) {
    for (const degree of [7, 8]) {
      add({
        code: `ITEM_CH_${kind.toUpperCase()}_0${degree}_A`,
        name: `${kind[0].toUpperCase()}${kind.slice(1)}, ${degree}th degree`,
        kind,
        degree,
        level: LEVELS[degree],
        race: "chinese",
      });
    }
  }
  const loose: [kind: string, code: string, name: string][] = [
    ["alchemy", "ITEM_ETC_ARCHEMY_REINFORCE_RECIPE_WEAPON_B", "Intensifying Elixir (Weapon)"],
    ["alchemy", "ITEM_ETC_ARCHEMY_REINFORCE_RECIPE_ARMOR_B", "Intensifying Elixir (Protector)"],
    ["alchemy", "ITEM_ETC_ARCHEMY_REINFORCE_RECIPE_SHIELD_B", "Intensifying Elixir (Shield)"],
    ["alchemy", "ITEM_ETC_ARCHEMY_REINFORCE_PROB_UP_A_08", "Lucky Powder (8th degree)"],
    ["alchemy", "ITEM_ETC_ARCHEMY_MAGICSTONE_STR_08", "Magic Stone of Strength (Lvl.8)"],
    ["alchemy", "ITEM_ETC_ARCHEMY_MAGICSTONE_LUCK_08", "Magic Stone of Luck (Lvl.8)"],
    ["ammo", "ITEM_ETC_AMMO_ARROW_01", "Arrow"],
    ["ammo", "ITEM_ETC_AMMO_BOLT_01", "Bolt"],
    ["coin", "ITEM_ETC_SD_TOKEN_02", "Silver Coin"],
    ["coin", "ITEM_ETC_SD_TOKEN_03", "Gold Coin"],
    ["quest", "ITEM_QNO_SAMPLE_01", "Quest item"],
    ["other", "ITEM_ETC_HP_POTION_04", "HP Recovery Potion (X-Large)"],
    ["other", "ITEM_ETC_MP_POTION_03", "MP Recovery Potion (Large)"],
    ["other", "ITEM_ETC_SCROLL_RETURN_01", "Return Scroll"],
  ];
  for (const [kind, code, name] of loose) add({ kind, code, name });
  return items;
}

const CATALOG = createCatalog();

/** What the bot's own item filter does, on the demo catalog. */
export function searchCatalog(filter: ItemFilter): ItemPage {
  const name = filter.name.trim().toLowerCase();
  const wants = (list: string[], value: string | null | undefined) =>
    !list.length || (value != null && list.includes(value));
  const byArmor = filter.armor.length > 0 || filter.slots.length > 0;

  const items = CATALOG.filter((item) => {
    if (name && !item.name.toLowerCase().includes(name)) return false;
    if (filter.rareOnly && !item.rare) return false;
    if (item.gender && !wants(filter.gender, item.gender.toLowerCase())) return false;
    if (item.race && !wants(filter.race, item.race)) return false;
    if (filter.degreeFrom && item.degree < filter.degreeFrom) return false;
    if (filter.degreeTo && item.degree > filter.degreeTo) return false;
    if (!byArmor && !filter.kinds.length) return true;
    if (item.kind !== "armor") return filter.kinds.includes(item.kind);
    return byArmor && wants(filter.armor, item.armor) && wants(filter.slots, item.slot);
  });
  return { items: items.map(({ code, name, level, gender }) => ({ code, name, level, gender })), total: items.length };
}

type ItemRow = [kind: InventoryItem["kind"], code: string, name: string, amount: number, rarity?: string];

const pack = (capacity: number, rows: ItemRow[]): Container => ({
  capacity,
  items: rows.map(([kind, code, name, amount, rarity = "Normal"], slot) => ({
    slot,
    kind,
    code,
    name,
    amount,
    rarity,
    usable: ["potion", "pill", "scroll"].includes(kind),
  })),
});

const products = (rows: [code: string, name: string][], equipment = false): Product[] =>
  rows.map(([code, name]) => ({ code, name, equipment }));

const stock = (kinds: string[]) =>
  products(
    CATALOG.filter(({ kind, rare, race }) => kinds.includes(kind) && !rare && race === "chinese").map(
      ({ code, name }) => [code, name],
    ),
    true,
  );

/* ------------------------------------------------------------------- world */

/** One sector, split into smaller and smaller cells like the game's own mesh. */
function createNavMesh(center: Position): NavMesh {
  const left = Math.floor(center.x / SECTOR) * SECTOR;
  const bottom = Math.floor(center.y / SECTOR) * SECTOR;
  const cells: NavMesh["cells"] = [];
  let seed = 41;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  const split = (x: number, y: number, width: number, height: number, depth: number) => {
    if (depth === 0 || (depth < 3 && random() < 0.35)) {
      cells.push({ x, y, width, height, blocked: random() < 0.15 });
      return;
    }
    const share = 0.35 + random() * 0.3;
    if (width >= height) {
      split(x, y, width * share, height, depth - 1);
      split(x + width * share, y, width * (1 - share), height, depth - 1);
    } else {
      split(x, y, width, height * share, depth - 1);
      split(x, y + height * share, width, height * (1 - share), depth - 1);
    }
  };
  split(left, bottom, SECTOR, SECTOR, 6);
  return { sector: `${135 + left / SECTOR}x${92 + bottom / SECTOR}`, cells };
}

export function createData(now: number, position: Position): BotData {
  const minutesAgo = (minutes: number) => now - minutes * 60_000;

  return {
    client: { mode: "client", visible: true, version: "1.622" },
    vitals: {
      hp: 11_260,
      maxHp: 12_403,
      mp: 3_180,
      maxMp: 3_713,
      exp: 41.27,
      strength: 304,
      intelligence: 91,
      statPoints: 3,
      skillPoints: 4_210,
      gold: 18_420_913,
    },
    accounts: [
      { username: "kervan72", server: "iSRO", channel: "Joymax", characters: ["Kervan", "Baharat"] },
      { username: "ipekyolu", server: "iSRO", channel: "Joymax", characters: ["Tarçın"] },
    ],
    queue: null,
    skills: SKILLS,
    masteries: [
      { name: "Heuksal", level: 72 },
      { name: "Fire", level: 72 },
      { name: "Lightning", level: 69 },
    ],
    activeBuffs: [],
    party: {
      leader: "Zeyrek",
      expAutoShare: true,
      itemAutoShare: true,
      allowInvitations: true,
      members: [
        { name: "Zeyrek", level: 73, guild: "Ipekyolu", masteries: "Warrior / Cleric", location: "Taklamakan" },
        { name: "Kervan", level: 72, guild: "Ipekyolu", masteries: "Heuksal / Fire", location: "Taklamakan" },
        { name: "Suvari", level: 71, guild: "Ipekyolu", masteries: "Pacheon / Cold", location: "Taklamakan" },
        { name: "Nihal", level: 70, guild: "No guild", masteries: "Cleric / Bard", location: "Hotan" },
      ],
    },
    partyMatching: {
      own: null,
      page: 1,
      pages: 1,
      entries: [
        { id: 4182, race: "European", leader: "Osterling", title: "71+ Taklamakan, need cleric", purpose: "Hunting", members: 6, maxMembers: 8, minLevel: 70, maxLevel: 80 },
        { id: 4175, race: "Chinese", leader: "MoonRabbit", title: "Niya grind, all welcome", purpose: "Hunting", members: 3, maxMembers: 8, minLevel: 65, maxLevel: 78 },
        { id: 4169, race: "Chinese", leader: "Caravanserai", title: "Hotan to Jangan, 5 star", purpose: "Trade", members: 4, maxMembers: 4, minLevel: 60, maxLevel: 140 },
        { id: 4160, race: "European", leader: "Vagabond_", title: "Lord Yarkan quest", purpose: "Quest", members: 2, maxMembers: 8, minLevel: 75, maxLevel: 90 },
        { id: 4151, race: "Chinese", leader: "SandViper", title: "Night raid", purpose: "Thief", members: 5, maxMembers: 8, minLevel: 68, maxLevel: 140 },
      ],
    },
    partyBuffs: [
      { id: 901, name: "Moving March", limit: 0, outdated: true },
      { id: 902, name: "Swing March", limit: 0, outdated: false },
      { id: 903, name: "Holy Spell", limit: 2, outdated: false },
      { id: 904, name: "God's Spell", limit: 1, outdated: false },
    ],
    containers: {
      inventory: pack(77, [
        ["potion", "ITEM_ETC_HP_POTION_04", "HP Recovery Potion (X-Large)", 412],
        ["potion", "ITEM_ETC_MP_POTION_03", "MP Recovery Potion (Large)", 286],
        ["pill", "ITEM_ETC_CURE_ALL_02", "Universal Pill (Medium)", 94],
        ["scroll", "ITEM_ETC_SCROLL_RETURN_01", "Return Scroll", 8],
        ["scroll", "ITEM_ETC_SCROLL_REVERSE_RETURN_01", "Reverse Return Scroll", 3],
        ["potion", "ITEM_ETC_ARCHEMY_POTION_SPEED_02", "Drug of Typhoon", 5],
        ["alchemy", "ITEM_ETC_ARCHEMY_REINFORCE_RECIPE_WEAPON_B", "Intensifying Elixir (Weapon)", 14],
        ["alchemy", "ITEM_ETC_ARCHEMY_REINFORCE_RECIPE_ARMOR_B", "Intensifying Elixir (Protector)", 9],
        ["alchemy", "ITEM_ETC_ARCHEMY_REINFORCE_PROB_UP_A_08", "Lucky Powder (8th degree)", 60],
        ["weapon", "ITEM_CH_SWORD_08_A", "Devils Sword", 1],
        ["armor", "ITEM_CH_SHIELD_08_A_RARE", "Taegeuk Shield", 1, "Seal of Star"],
        ["accessory", "ITEM_CH_RING_07_A", "Ring, 7th degree", 1],
        ["other", "ITEM_COS_P_REVIVAL", "Grass of Life", 12],
      ]),
      equipment: pack(13, [
        ["weapon", "ITEM_CH_GLAIVE_08_A_RARE", "Polearm (+5)", 1, "Seal of Star"],
        ["armor", "ITEM_CH_M_HEAVY_08_HEAD_A", "Armor head, 8th degree", 1],
        ["armor", "ITEM_CH_M_HEAVY_08_SHOULDER_A", "Armor shoulder, 8th degree", 1],
        ["armor", "ITEM_CH_M_HEAVY_08_CHEST_A", "Armor chest, 8th degree (+3)", 1],
        ["armor", "ITEM_CH_M_HEAVY_08_LEGS_A", "Armor legs, 8th degree", 1],
        ["armor", "ITEM_CH_M_HEAVY_08_BOOTS_A", "Armor boots, 8th degree", 1],
        ["accessory", "ITEM_CH_NECKLACE_08_A", "Necklace, 8th degree", 1],
        ["accessory", "ITEM_CH_RING_08_A", "Ring, 8th degree", 2],
      ]),
      jobEquipment: pack(9, []),
      avatars: pack(5, []),
      grabPet: pack(84, [
        ["weapon", "ITEM_CH_BLADE_07_A", "Cornu Blade", 1],
        ["armor", "ITEM_CH_F_LIGHT_08_LEGS_A", "Protector legs, 8th degree", 1],
        ["alchemy", "ITEM_ETC_ARCHEMY_MAGICSTONE_STR_08", "Magic Stone of Strength (Lvl.8)", 2],
      ]),
      fellowPet: null,
      jobTransport: null,
      specialty: null,
      storage: pack(150, [
        ["weapon", "ITEM_CH_BOW_08_A_RARE", "Moon Bow", 1, "Seal of Star"],
        ["alchemy", "ITEM_ETC_ARCHEMY_MAGICSTONE_LUCK_08", "Magic Stone of Luck (Lvl.8)", 6],
        ["potion", "ITEM_ETC_HP_POTION_04", "HP Recovery Potion (X-Large)", 1000],
      ]),
      guildStorage: null,
    },
    reversePlaces: ["Hotan", "Donwhang", "Jangan", "Karakoram", "Taklamakan"],
    shops: {
      potion: products([
        ["ITEM_ETC_HP_POTION_01", "HP Recovery Potion (Small)"],
        ["ITEM_ETC_HP_POTION_02", "HP Recovery Potion (Medium)"],
        ["ITEM_ETC_HP_POTION_03", "HP Recovery Potion (Large)"],
        ["ITEM_ETC_HP_POTION_04", "HP Recovery Potion (X-Large)"],
        ["ITEM_ETC_MP_POTION_01", "MP Recovery Potion (Small)"],
        ["ITEM_ETC_MP_POTION_02", "MP Recovery Potion (Medium)"],
        ["ITEM_ETC_MP_POTION_03", "MP Recovery Potion (Large)"],
        ["ITEM_ETC_MP_POTION_04", "MP Recovery Potion (X-Large)"],
        ["ITEM_ETC_ALL_POTION_02", "Vigor Recovery Potion (Medium)"],
        ["ITEM_ETC_CURE_ALL_01", "Universal Pill (Small)"],
        ["ITEM_ETC_CURE_ALL_02", "Universal Pill (Medium)"],
        ["ITEM_ETC_CURE_RANDOM_02", "Purification Pill (Medium)"],
      ]),
      stable: products([
        ["ITEM_ETC_COS_HP_POTION_02", "Recovery Kit (Medium)"],
        ["ITEM_ETC_COS_HP_POTION_03", "Recovery Kit (Large)"],
        ["ITEM_COS_P_HGP_POTION_01", "HGP Recovery Potion"],
        ["ITEM_COS_P_CURE_ALL_01", "Abnormal State Recovery Potion"],
        ["ITEM_COS_P_REVIVAL", "Grass of Life"],
      ]),
      protector: stock(["armor"]),
      weapon: [
        ...products([
          ["ITEM_ETC_AMMO_ARROW_01", "Arrow"],
          ["ITEM_ETC_AMMO_BOLT_01", "Bolt"],
        ]),
        ...stock(["sword", "blade", "spear", "glaive", "bow", "shield"]),
      ],
      accessory: [
        ...products([
          ["ITEM_ETC_SCROLL_RETURN_01", "Return Scroll"],
          ["ITEM_ETC_ARCHEMY_POTION_SPEED_01", "Drug of Wind"],
          ["ITEM_ETC_ARCHEMY_POTION_SPEED_02", "Drug of Typhoon"],
        ]),
        ...stock(["ring", "necklace", "earring"]),
      ],
    },
    entities: [],
    walkScript: [],
    navMesh: createNavMesh(position),
    statistics: {
      values: {
        bottingTime: 15_153,
        deaths: 1,
        levelUps: 1,
        expGained: 38.41,
        goldGained: 1_482_300,
        kills: 1_204,
        itemsPicked: 318,
        spGained: 962,
        expPerHour: 9.13,
        goldPerHour: 352_160,
        killsPerHour: 286,
        itemsPerHour: 76,
        spPerHour: 229,
      },
      history: {
        expPerHour: wave(9.1, 0.9, 1),
        goldPerHour: wave(352_000, 42_000, 2),
        killsPerHour: wave(286, 22, 3),
        itemsPerHour: wave(76, 11, 4),
        spPerHour: wave(229, 24, 5),
      },
    },
    chat: [
      { id: "c1", time: minutesAgo(18), channel: "global", sender: "Caravanserai", text: "5 star Hotan to Jangan in ten minutes, two hunter spots left" },
      { id: "c2", time: minutesAgo(14), channel: "party", sender: "Zeyrek", text: "moving a bit east, spawn is better there" },
      { id: "c3", time: minutesAgo(13), channel: "party", sender: "Suvari", text: "ok, right behind you" },
      { id: "c4", time: minutesAgo(9), channel: "guild", sender: "Nihal", text: "anyone selling 8th degree lucky powder?" },
      { id: "c5", time: minutesAgo(6), channel: "unique", sender: "Notice", text: "Lord Yarkan has appeared." },
      { id: "c6", time: minutesAgo(4), channel: "private", sender: "MoonRabbit", text: "is your party full?" },
      { id: "c7", time: minutesAgo(2), channel: "all", sender: "Osterling", text: "nice glaive" },
    ],
    plugins: [
      { fileName: "exp_logger.py", name: "Experience logger", description: "Writes experience per hour to a CSV file every five minutes.", author: "Demo", version: "1.2.0", enabled: true },
      { fileName: "unique_ping.py", name: "Unique ping", description: "Sends a Discord message when a unique appears.", author: "Demo", version: "0.4.1", enabled: false },
      { fileName: "auto_reply.py", name: "Auto reply", description: "Answers whispers while the bot is running.", author: "Demo", version: "1.0.0", enabled: false },
    ],
    pluginLog: ["Found 3 plugins", "Experience logger 1.2.0 loaded"],
  };
}

/** A believable history for the small charts. */
function wave(middle: number, swing: number, seed: number) {
  return Array.from(
    { length: 40 },
    (_, i) =>
      middle + swing * (0.6 * Math.sin(i * 0.31 + seed * 2) + 0.4 * Math.sin(i * 0.83 + seed * 5)),
  );
}
