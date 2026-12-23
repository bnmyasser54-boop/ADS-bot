import { distanceBetween } from "@/lib/format";
import { LIVE_STATS, mergeConfig, type ConfigChange, type SavedArea } from "./config";
import type { BotAction, BotData, ContainerId, Entity, PartyEntry, Vitals } from "./data";
import { createConfig, createData, regionOf, searchCatalog } from "./mock-data";
import type {
  BotCommand,
  BridgeClient,
  BridgeEvent,
  BridgeListener,
  CommandResult,
  ConnectionState,
  HubStatus,
  LogEntry,
  LogLevel,
  Position,
} from "./types";

/**
 * A stand-in for the bridge plugin. It keeps its own little world: a character
 * in the Taklamakan who fights inside the training area while the bot runs, and
 * who listens to the settings. Log lines use the wording OasisBot itself writes.
 */

const TICK_MS = 200;
const WORLD_TICKS = 5; // everything but walking moves once a second
const WALK_SPEED = 9; // world units per second
const AREA_RADIUS = 50; // the plugin always sets 50
const BUFF_LASTS_MS = 60_000;

const LATENCY_MS: Record<BotCommand, number> = {
  start: 450,
  stop: 300,
  here: 650,
  area: 350,
  buff: 200,
  show: 250,
};

const OFFLINE: CommandResult = { ok: false, message: "The bridge isn't connected" };
const NOT_IN_GAME: CommandResult = { ok: false, message: "No character is in game" };

const MONSTERS: [name: string, level: number][] = [
  ["Demon Eye", 68],
  ["Devil Eye", 70],
  ["Niya Soldier", 71],
];
const LOOT = [
  "Intensifying Elixir (Weapon)",
  "Magic Stone of Strength (Lvl.8)",
  "Lucky Powder (8th degree)",
  "Horn Spear",
];
const SMALL_TALK: [channel: "all" | "party" | "guild" | "global" | "private", sender: string, text: string][] = [
  ["party", "Suvari", "low on arrows, back in five"],
  ["global", "SandViper", "buying Devil Eye quest drops, whisper me"],
  ["guild", "Nihal", "fortress war sign-up closes tonight"],
  ["all", "Osterling", "is this spot taken?"],
  ["private", "MoonRabbit", "thanks, joined another one"],
  ["party", "Zeyrek", "giant on the north side"],
];

type Phase =
  | { kind: "idle" }
  | { kind: "walk"; target: Position; prey?: number }
  | { kind: "attack"; until: number; prey: number }
  | { kind: "loot"; until: number };

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const between = (low: number, high: number) => low + Math.random() * (high - low);
const pick = <T>(items: readonly T[]) => items[Math.floor(Math.random() * items.length)];

function pointWithin(center: Position, reach: number): Position {
  const angle = Math.random() * Math.PI * 2;
  const length = Math.sqrt(Math.random()) * reach;
  return { x: center.x + Math.cos(angle) * length, y: center.y + Math.sin(angle) * length };
}

const createStatus = (): HubStatus => ({
  profile: "Takla farm",
  botBase: "Training",
  running: false,
  startedAt: null,
  activity: "Ready",
  server: { name: "iSRO", online: true },
  character: {
    name: "Kervan",
    level: 72,
    region: "Taklamakan",
    position: { x: 226, y: 1398 },
  },
  trainingArea: { x: 172, y: 1429, radius: AREA_RADIUS },
});

const EARLIER: [secondsAgo: number, level: LogLevel, message: string][] = [
  [412, "notify", "Connecting to agentserver [203.0.113.24:15884]..."],
  [410, "debug", "Server connection established!"],
  [409, "notify", "Loaded profile Takla farm"],
  [408, "notify", "[Command Center] Plugin initialized!"],
  [408, "debug", "[CommandManager] Found and registered 6 commands"],
  [371, "notify", "Starting bot [Training]"],
  [371, "notify", "Bot started"],
  [348, "notify", "Picked up [1284] gold"],
  [305, "notify", "Picked up item [Horn Spear]"],
  [262, "debug", "Deselecting entity because it moved behind an obstacle!"],
  [214, "warning", "Selected entity could not found in the spawned list!"],
  [170, "notify", "Congratulations, your level has increased to lv.72"],
  [96, "notify", "Picked up item [Intensifying Elixir (Weapon)]"],
  [41, "notify", "Stopping bot [Training]"],
  [41, "notify", "Bot stopped"],
];

export function createMockBridge(): BridgeClient {
  const listeners = new Set<BridgeListener>();
  const createdAt = Date.now();

  let connection: ConnectionState = "disconnected";
  let status = createStatus();
  let config = createConfig();
  let data = createData(createdAt, status.character!.position);
  /** The character's side of the world while nobody is in game. */
  let away: { status: HubStatus; data: BotData } | null = null;

  let phase: Phase = { kind: "idle" };
  let buffing = false;
  let buffsUntil = 0;
  let connectTimer: ReturnType<typeof setTimeout> | undefined;
  let ticker: ReturnType<typeof setInterval> | undefined;
  let lastTick = 0;
  let ticks = 0;
  let nextTalk = createdAt + 20_000;
  let nextId = 1;

  const history: LogEntry[] = EARLIER.map(([secondsAgo, level, message]) => ({
    id: `mock-${nextId++}`,
    time: createdAt - secondsAgo * 1000,
    level,
    message,
  }));

  /* -------------------------------------------------------------- plumbing */

  const emit = (event: BridgeEvent) => listeners.forEach((listener) => listener(event));

  function setConnection(state: ConnectionState) {
    connection = state;
    emit({ type: "connection", state });
  }

  function patch(change: Partial<HubStatus>) {
    status = { ...status, ...change };
    if (connection === "connected") emit({ type: "status", status });
  }

  function patchData(change: Partial<BotData>) {
    data = { ...data, ...change };
    if (connection === "connected") emit({ type: "data", data: change });
  }

  function applyConfig(change: ConfigChange) {
    config = mergeConfig(config, change);
    if (connection === "connected") emit({ type: "config", config: change });
    if (change.training?.areas || change.training?.activeArea !== undefined) {
      const active = config.training.areas.find(({ id }) => id === config.training.activeArea);
      patch({
        trainingArea: active ? { x: active.x, y: active.y, radius: active.radius } : null,
      });
    }
  }

  function log(message: string, level: LogLevel = "notify") {
    if (!config.log.enableLog) return;
    const entry: LogEntry = { id: `mock-${nextId++}`, time: Date.now(), level, message };
    history.push(entry);
    if (history.length > 200) history.shift();
    if (connection === "connected") emit({ type: "log", entries: [entry] });
  }

  function say(message: Omit<BotData["chat"][number], "id" | "time">) {
    const entry = { ...message, id: `chat-${nextId++}`, time: Date.now() };
    patchData({ chat: [...data.chat, entry].slice(-200) });
  }

  const pluginLog = (line: string) => patchData({ pluginLog: [...data.pluginLog, line].slice(-200) });

  /* ----------------------------------------------------------------- world */

  function spawnMonster(center: Position): Entity {
    const [name, level] = pick(MONSTERS);
    return { id: nextId++, type: "monster", name, level, position: pointWithin(center, 68) };
  }

  function populate() {
    const { character, trainingArea } = status;
    if (!character) return;
    const center = trainingArea ?? character.position;
    const near = (reach: number) => pointWithin(character.position, reach);
    patchData({
      entities: [
        ...Array.from({ length: 13 }, () => spawnMonster(center)),
        { id: nextId++, type: "party", name: "Zeyrek", level: 73, position: near(30) },
        { id: nextId++, type: "party", name: "Suvari", level: 71, position: near(30) },
        { id: nextId++, type: "player", name: "Osterling", level: 0, position: near(80) },
        { id: nextId++, type: "cos", name: "Grab pet", level: 0, position: near(6) },
        { id: nextId++, type: "npc", name: "Wandering merchant", level: 0, position: near(90) },
        { id: nextId++, type: "portal", name: "Dimension hole", level: 0, position: near(95) },
      ],
    });
  }

  /** Drops a monster that died and brings in another. */
  function replaceMonster(id: number) {
    const center = status.trainingArea ?? status.character!.position;
    patchData({
      entities: data.entities.map((entity) => (entity.id === id ? spawnMonster(center) : entity)),
    });
  }

  function planNextMove() {
    const { character, trainingArea, botBase } = status;
    if (!character || !trainingArea) return;

    if (botBase === "Trade" || botBase === "Alchemy") {
      phase = { kind: "idle" };
      patch({ activity: botBase === "Trade" ? "Waiting for transport (8.4m)" : "Running" });
      return;
    }

    if (distanceBetween(character.position, trainingArea) > trainingArea.radius) {
      const target = pointWithin(trainingArea, 14);
      phase = { kind: "walk", target };
      patchData({ walkScript: pathTo(character.position, target) });
      patch({ activity: "Walking back to center..." });
      return;
    }
    if (data.walkScript.length) patchData({ walkScript: [] });

    const reach = trainingArea.radius * 0.95;
    const [prey] = data.entities
      .filter(({ type, position }) => type === "monster" && distanceBetween(position, trainingArea) < reach)
      .sort((a, b) => distanceBetween(a.position, character.position) - distanceBetween(b.position, character.position));

    if (prey && !config.skills.doNotAttack) {
      phase = { kind: "walk", target: prey.position, prey: prey.id };
      patch({ activity: "Attacking" });
    } else if (config.training.walkAround) {
      phase = { kind: "walk", target: pointWithin(trainingArea, reach) };
      patch({ activity: "Walking around" });
    } else {
      phase = { kind: "walk", target: pointWithin(trainingArea, 3) };
      patch({ activity: "Walking to center" });
    }
  }

  const pathTo = (from: Position, to: Position) =>
    Array.from({ length: 7 }, (_, i) => {
      const share = (i + 1) / 7;
      const sway = Math.sin(share * Math.PI) * 9;
      return {
        x: from.x + (to.x - from.x) * share + sway,
        y: from.y + (to.y - from.y) * share + sway,
      };
    });

  function walk(target: Position, seconds: number) {
    const { character } = status;
    if (!character) return true;
    const { position } = character;
    const remaining = distanceBetween(position, target);
    const step = Math.min(WALK_SPEED * seconds, remaining);
    if (remaining > 0) {
      const share = step / remaining;
      patch({
        character: {
          ...character,
          position: {
            x: position.x + (target.x - position.x) * share,
            y: position.y + (target.y - position.y) * share,
          },
        },
      });
    }
    return remaining - step < 0.5;
  }

  function collectLoot() {
    const { pickup } = config;
    if (Math.random() < 0.35) {
      log(`Picked up item [${pick(LOOT)}]`);
      count({ itemsPicked: 1 });
    } else if (pickup.pickupGold) {
      const gold = Math.round(between(420, 2900));
      log(`Picked up [${gold}] gold`);
      count({ goldGained: gold });
      if (data.vitals) patchData({ vitals: { ...data.vitals, gold: data.vitals.gold + gold } });
    }
  }

  function tick() {
    const now = Date.now();
    const seconds = Math.min((now - lastTick) / 1000, 1);
    lastTick = now;
    if (++ticks % WORLD_TICKS === 0) worldTick(now);
    if (!status.running || !status.character || buffing) return;

    switch (phase.kind) {
      case "idle":
        if (status.botBase === "Training" || status.botBase === "Lure") planNextMove();
        break;
      case "walk":
        if (!walk(phase.target, seconds)) break;
        if (phase.prey) {
          phase = { kind: "attack", until: now + between(1800, 3600), prey: phase.prey };
          log("Player has entered in action!", "debug");
        } else {
          planNextMove();
        }
        break;
      case "attack":
        if (now < phase.until) break;
        log("Player has exited in action!", "debug");
        replaceMonster(phase.prey);
        count({ kills: 1, expGained: between(0.02, 0.05), spGained: Math.round(between(1, 3)) });
        if (config.pickup.pickupWhileBotting) {
          phase = { kind: "loot", until: now + 700 };
          patch({ activity: "Picking up..." });
        } else {
          planNextMove();
        }
        break;
      case "loot":
        if (now < phase.until) break;
        collectLoot();
        planNextMove();
        break;
    }
  }

  /** The slower half of the simulation. */
  function worldTick(now: number) {
    if (data.queue) {
      const waiting = data.queue.waiting - Math.ceil(Math.random() * 3);
      const secondsWaited = data.queue.secondsWaited + 1;
      patchData({ queue: waiting > 0 ? { ...data.queue, waiting, secondsWaited } : null });
    }
    if (!status.character) return;
    const { position } = status.character;
    const change: Partial<BotData> = {
      entities: data.entities.map((entity) => {
        if (entity.type === "npc" || entity.type === "portal") return entity;
        if (entity.type === "monster" || entity.type === "player") {
          return { ...entity, position: pointWithin(entity.position, 2.2) };
        }
        // Party and pets drift after the character.
        const pull = distanceBetween(entity.position, position) > 16 ? 0.25 : 0;
        const next = pointWithin(entity.position, 1.6);
        return {
          ...entity,
          position: {
            x: next.x + (position.x - next.x) * pull,
            y: next.y + (position.y - next.y) * pull,
          },
        };
      }),
    };
    if (data.activeBuffs.length && now > buffsUntil) change.activeBuffs = [];
    if (data.vitals) change.vitals = nextVitals(data.vitals);
    if (status.running) change.statistics = nextStatistics();
    patchData(change);

    if (now > nextTalk) {
      nextTalk = now + between(25_000, 55_000);
      const [channel, sender, text] = pick(SMALL_TALK);
      say({ channel, sender, text });
    }
  }

  /** Fights cost health and mana, potions bring them back at the set limits. */
  function nextVitals(vitals: Vitals): Vitals {
    const { protection } = config;
    const fighting = status.running && phase.kind === "attack";
    let { hp, mp } = vitals;
    hp += vitals.maxHp * (fighting ? -between(0.02, 0.08) : 0.012);
    mp += vitals.maxMp * (fighting ? -between(0.02, 0.06) : 0.012);
    if (protection.useHpPotions && hp < (vitals.maxHp * protection.minHpPotionPercent) / 100) {
      hp += vitals.maxHp * 0.14;
      spend("ITEM_ETC_HP_POTION_04");
    }
    if (protection.useMpPotions && mp < (vitals.maxMp * protection.minMpPotionPercent) / 100) {
      mp += vitals.maxMp * 0.14;
      spend("ITEM_ETC_MP_POTION_03");
    }
    const within = (value: number, max: number) =>
      Math.round(Math.min(max, Math.max(max * 0.18, value)));
    return { ...vitals, hp: within(hp, vitals.maxHp), mp: within(mp, vitals.maxMp) };
  }

  function count(gains: Partial<BotData["statistics"]["values"]>) {
    const values = { ...data.statistics.values };
    for (const [stat, gain] of Object.entries(gains)) values[stat as keyof typeof values] += gain;
    patchData({ statistics: { ...data.statistics, values } });
  }

  function nextStatistics(): BotData["statistics"] {
    const values = { ...data.statistics.values, bottingTime: data.statistics.values.bottingTime + 1 };
    const hours = Math.max(values.bottingTime, 30) / 3600;
    const jitter = () => between(0.97, 1.03);
    values.expPerHour = (values.expGained / hours) * jitter();
    values.goldPerHour = (values.goldGained / hours) * jitter();
    values.killsPerHour = (values.kills / hours) * jitter();
    values.itemsPerHour = (values.itemsPicked / hours) * jitter();
    values.spPerHour = (values.spGained / hours) * jitter();

    if (values.bottingTime % 3) return { ...data.statistics, values };
    const history = { ...data.statistics.history };
    for (const stat of LIVE_STATS) history[stat] = [...history[stat], values[stat]].slice(-40);
    return { values, history };
  }

  /* ----------------------------------------------------------------- items */

  function patchContainer(id: ContainerId, items: BotData["containers"][ContainerId]) {
    patchData({ containers: { ...data.containers, [id]: items } });
  }

  function takeFrom(id: ContainerId, slot: number, amount: number) {
    const container = data.containers[id];
    const item = container?.items.find((candidate) => candidate.slot === slot);
    if (!container || !item) return null;
    const items =
      item.amount > amount
        ? container.items.map((other) =>
            other === item ? { ...item, amount: item.amount - amount } : other,
          )
        : container.items.filter((other) => other !== item);
    patchContainer(id, { ...container, items });
    return item;
  }

  function spend(code: string) {
    const item = data.containers.inventory?.items.find((candidate) => candidate.code === code);
    if (item) takeFrom("inventory", item.slot, 1);
  }

  /* -------------------------------------------------------------- commands */

  function setArea(radius: number): CommandResult {
    const { character } = status;
    if (!character) return NOT_IN_GAME;
    const x = Math.round(character.position.x);
    const y = Math.round(character.position.y);
    const moved = { x, y, radius, region: regionOf({ x, y }) };
    const { areas, activeArea } = config.training;
    const known = areas.some(({ id }) => id === activeArea);
    applyConfig({
      training: known
        ? { areas: areas.map((area) => (area.id === activeArea ? { ...area, ...moved } : area)) }
        : { areas: [...areas, { id: `area-${nextId}`, name: "New area", ...moved }], activeArea: `area-${nextId++}` },
    });
    log(`Setting training area to X=${x.toFixed(2)} Y=${y.toFixed(2)} R=${radius}`);
    return { ok: true, message: `X ${x}, Y ${y}, radius ${radius}` };
  }

  function createArea(name: string, radius: number): CommandResult {
    if (!status.character) return NOT_IN_GAME;
    const { x, y } = status.character.position;
    const area: SavedArea = {
      id: `area-${nextId++}`,
      name,
      radius,
      x: Math.round(x),
      y: Math.round(y),
      region: regionOf({ x, y }),
    };
    applyConfig({ training: { areas: [...config.training.areas, area], activeArea: area.id } });
    return { ok: true };
  }

  function start(): CommandResult {
    if (!status.character) {
      return { ok: false, message: "Your character has to be in the game to start the bot." };
    }
    if (!status.trainingArea) {
      log("No active training area found!", "error");
      return { ok: false, message: "No active training area found." };
    }
    if (!status.running) {
      log(`Starting bot [${status.botBase}]`);
      patch({ running: true, startedAt: Date.now(), activity: "Running" });
      log("Bot started");
      planNextMove();
    }
    return { ok: true, message: `${status.botBase} on ${status.profile}` };
  }

  function stop(): CommandResult {
    log(`Stopping bot [${status.botBase}]`);
    phase = { kind: "idle" };
    if (data.walkScript.length) patchData({ walkScript: [] });
    patch({ running: false, startedAt: null, activity: "Ready" });
    log("Bot stopped");
    return { ok: true };
  }

  async function castBuffs(ids: number[]): Promise<CommandResult> {
    if (!status.character) return NOT_IN_GAME;
    if (buffing) return { ok: false, message: "Already casting" };
    const missing = ids.filter((id) => !data.activeBuffs.includes(id));
    if (!missing.length) return { ok: true, message: "Every buff was already active" };

    buffing = true;
    patch({ activity: "Buffing" });
    for (const id of missing) {
      log(`[ActionMapper] Casting buff ${data.skills.find((skill) => skill.id === id)?.name}`, "debug");
      await wait(550);
      patchData({ activeBuffs: [...data.activeBuffs, id] });
    }
    buffing = false;
    buffsUntil = Date.now() + BUFF_LASTS_MS;
    if (status.running) planNextMove();
    else if (status.character) patch({ activity: "Ready" });
    return { ok: true, message: `${missing.length} ${missing.length === 1 ? "buff" : "buffs"} cast` };
  }

  function listParty(): CommandResult {
    const { purpose, title, levelFrom, levelTo } = config.party.matching;
    const entry: PartyEntry = {
      id: data.partyMatching.own?.id ?? 4190,
      race: "Chinese",
      leader: status.character?.name ?? "",
      title,
      purpose,
      members: data.party?.members.length ?? 1,
      maxMembers: data.party?.expAutoShare === false ? 4 : 8,
      minLevel: levelFrom,
      maxLevel: levelTo,
    };
    const others = data.partyMatching.entries.filter(({ id }) => id !== entry.id);
    patchData({
      partyMatching: { ...data.partyMatching, own: entry, entries: [entry, ...others] },
    });
    return { ok: true };
  }

  async function act(action: BotAction): Promise<CommandResult> {
    await wait(160);
    if (connection !== "connected") return OFFLINE;

    switch (action.type) {
      case "start-client":
        log("Client started");
        patchData({
          client: { ...data.client, mode: "client", visible: true },
          queue: { server: status.server.name, waiting: 64, secondsWaited: 0, averageSeconds: 45 },
        });
        return { ok: true };
      case "start-clientless":
      case "go-clientless":
        patchData({ client: { ...data.client, mode: "clientless", visible: false } });
        return { ok: true };
      case "toggle-client":
        patchData({ client: { ...data.client, visible: !data.client.visible } });
        return { ok: true };
      case "browse": {
        // The real bridge opens a file picker on this PC.
        const paths = {
          client: "C:\\Games\\Silkroad\\sro_client.exe",
          walkscript: "C:\\OasisBot\\Data\\Scripts\\hotan-taklamakan.rbs",
          sound: `C:\\Windows\\Media\\Alarm0${Math.ceil(Math.random() * 9)}.wav`,
        };
        return { ok: true, value: paths[action.target] };
      }

      case "save-account": {
        const { username, server, channel } = action.account;
        const known = data.accounts.find((account) => account.username === username);
        const saved = { username, server, channel, characters: known?.characters ?? [] };
        patchData({
          accounts: known
            ? data.accounts.map((account) => (account === known ? saved : account))
            : [...data.accounts, saved],
        });
        return { ok: true };
      }
      case "remove-account":
        patchData({ accounts: data.accounts.filter(({ username }) => username !== action.username) });
        if (config.general.autoLoginAccountUsername === action.username) {
          applyConfig({ general: { autoLoginAccountUsername: "", autoLoginCharacter: "" } });
        }
        return { ok: true };
      case "toggle-pending-window":
        return { ok: true };
      case "cancel-queue":
        patchData({ queue: null });
        return { ok: true };

      case "move-area": {
        const { areas, activeArea } = config.training;
        return setArea(areas.find(({ id }) => id === activeArea)?.radius ?? AREA_RADIUS);
      }
      case "create-area":
        return createArea(action.name, action.radius);
      case "record-walkscript":
        return { ok: true };
      case "update-navlink":
        log("Fetching navigation linkage data from GitHub...");
        await wait(1200);
        log("Successfully updated local navigation linkage data.");
        return { ok: true };

      case "cast-skill": {
        const skill = data.skills.find(({ id }) => id === action.skill);
        if (!skill || !status.character) return NOT_IN_GAME;
        log(`Casting skill (self-buff) [${skill.name}]`);
        if (skill.kind === "buff" && !data.activeBuffs.includes(skill.id)) {
          buffsUntil = Date.now() + BUFF_LASTS_MS;
          patchData({ activeBuffs: [...data.activeBuffs, skill.id] });
        }
        return { ok: true };
      }
      case "run-stat-points": {
        const { vitals } = data;
        const { autoIncreaseStr, pointsToStr, autoIncreaseInt, pointsToInt } = config.protection;
        const str = autoIncreaseStr ? pointsToStr : 0;
        const int = autoIncreaseInt ? pointsToInt : 0;
        if (!vitals) return NOT_IN_GAME;
        if (str + int === 0) return { ok: false, message: "Turn on INT or STR and give it points first" };
        if (vitals.statPoints < str + int) return { ok: false, message: "Not enough free stat points" };
        patchData({
          vitals: {
            ...vitals,
            strength: vitals.strength + str,
            intelligence: vitals.intelligence + int,
            statPoints: vitals.statPoints - str - int,
          },
        });
        if (int) log(`Auto. increasing stat INT to ${vitals.intelligence + int}`);
        if (str) log(`Auto. increasing stat STR to ${vitals.strength + str}`);
        return { ok: true };
      }

      case "leave-party":
        patchData({ party: null, partyMatching: { ...data.partyMatching, own: null } });
        return { ok: true };
      case "banish-member":
        if (data.party) {
          const members = data.party.members.filter(({ name }) => name !== action.name);
          patchData({ party: { ...data.party, members } });
        }
        return { ok: true };
      case "search-parties": {
        const { name, purpose, levelFrom, levelTo } = action.filter;
        const all = createData(createdAt, { x: 0, y: 0 }).partyMatching.entries;
        const entries = all.filter(
          (entry) =>
            entry.leader.toLowerCase().includes(name.trim().toLowerCase()) &&
            (purpose === "All" || entry.purpose === purpose) &&
            entry.maxLevel >= levelFrom &&
            entry.minLevel <= levelTo,
        );
        patchData({ partyMatching: { ...data.partyMatching, entries } });
        return { ok: true };
      }
      case "join-party":
      case "auto-match-party": {
        const open = data.partyMatching.entries.filter((entry) => entry.members < entry.maxMembers);
        const entry = action.type === "join-party" ? open.find(({ id }) => id === action.id) : open[0];
        if (!entry) return { ok: false, message: "That party is full" };
        const me = createData(createdAt, { x: 0, y: 0 }).party!.members[1];
        const leader = { name: entry.leader, level: entry.minLevel + 4, guild: "No guild", masteries: entry.race === "Chinese" ? "Bicheon / Cold" : "Wizard / Bard", location: "Taklamakan" };
        patchData({
          party: { leader: entry.leader, members: [leader, me], expAutoShare: true, itemAutoShare: true, allowInvitations: true },
        });
        return { ok: true, message: `Joined ${entry.leader}'s party` };
      }
      case "form-party":
        return listParty();
      case "delete-party-entry": {
        const { own, entries } = data.partyMatching;
        patchData({
          partyMatching: {
            ...data.partyMatching,
            own: null,
            entries: entries.filter(({ id }) => id !== own?.id),
          },
        });
        return { ok: true };
      }

      case "use-item": {
        const item = takeFrom(action.container, action.slot, 1);
        if (!item) return { ok: false, message: "That slot is empty" };
        log(`Potion [${item.name}] used`, "debug");
        return { ok: true };
      }
      case "drop-item":
        takeFrom(action.container, action.slot, Infinity);
        return { ok: true };
      case "move-item": {
        const target = data.containers[action.to];
        if (!target) return { ok: false, message: "That pet isn't out" };
        const item = takeFrom(action.container, action.slot, Infinity);
        if (!item) return { ok: false, message: "That slot is empty" };
        const used = new Set(target.items.map(({ slot }) => slot));
        let slot = 0;
        while (used.has(slot)) slot++;
        patchContainer(action.to, { ...target, items: [...target.items, { ...item, slot }] });
        return { ok: true };
      }
      case "reverse-return":
        takeFrom("inventory", action.slot, 1);
        return { ok: true };
      case "sort-items": {
        const container = data.containers[action.container];
        if (!container) return { ok: false, message: "Nothing to sort" };
        log("Sorting the character inventory...", "debug");
        const items = [...container.items]
          .sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name))
          .map((item, slot) => ({ ...item, slot }));
        patchContainer(action.container, { ...container, items });
        return { ok: true };
      }

      case "walk-to": {
        const { character } = status;
        if (!character) return NOT_IN_GAME;
        if (status.running) return { ok: false, message: "Stop the bot first" };
        patch({ character: { ...character, position: action.position } });
        return { ok: true };
      }
      case "reset-statistics": {
        const values = Object.fromEntries(
          Object.keys(data.statistics.values).map((stat) => [stat, 0]),
        ) as BotData["statistics"]["values"];
        const history = { ...data.statistics.history };
        for (const stat of LIVE_STATS) history[stat] = [];
        patchData({ statistics: { values, history } });
        return { ok: true };
      }
      case "send-chat":
        say({ channel: action.channel, sender: status.character?.name ?? "", text: action.text, to: action.to });
        return { ok: true };

      case "set-plugin-enabled": {
        const plugins = data.plugins.map((plugin) =>
          plugin.fileName === action.fileName ? { ...plugin, enabled: action.enabled } : plugin,
        );
        const plugin = plugins.find(({ fileName }) => fileName === action.fileName);
        patchData({ plugins });
        if (plugin) pluginLog(`${plugin.name} ${plugin.version} ${action.enabled ? "loaded" : "unloaded"}`);
        return { ok: true };
      }
      case "reload-plugins":
        await wait(500);
        pluginLog(`Found ${data.plugins.length} plugins`);
        for (const { name, version, enabled } of data.plugins) if (enabled) pluginLog(`${name} ${version} loaded`);
        return { ok: true };
      case "open-plugin-folder":
        return { ok: true };
    }
  }

  return {
    connect() {
      if (connection !== "disconnected") return;
      setConnection("connecting");
      connectTimer = setTimeout(() => {
        connection = "connected";
        if (!data.entities.length) populate();
        emit({ type: "status", status });
        emit({ type: "log", entries: [...history] });
        emit({ type: "config", config });
        emit({ type: "data", data });
        emit({ type: "connection", state: "connected" });
        lastTick = Date.now();
        ticker = setInterval(tick, TICK_MS);
      }, 450);
    },

    disconnect() {
      clearTimeout(connectTimer);
      clearInterval(ticker);
      setConnection("disconnected");
    },

    async execute(command) {
      await wait(LATENCY_MS[command]);
      if (connection !== "connected") return OFFLINE;

      switch (command) {
        case "area":
          return setArea(AREA_RADIUS);
        case "buff":
          log("Casting all buffs");
          return castBuffs(config.skills.buffSkills);
        case "show":
          log("Showing bot window");
          return { ok: true };
        case "start":
          return start();
        case "stop":
          return stop();
        case "here": {
          const area = setArea(AREA_RADIUS);
          if (!area.ok) return area;
          const started = start();
          return started.ok ? area : started;
        }
      }
    },

    async updateConfig(change) {
      await wait(80);
      if (connection !== "connected") return OFFLINE;
      applyConfig(change);
      return { ok: true };
    },

    act,

    async searchItems(filter) {
      await wait(60);
      return searchCatalog(filter);
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    demo: {
      setInGame(inGame) {
        if (inGame === (status.character !== null)) return;
        phase = { kind: "idle" };
        if (inGame && away) {
          patchData(away.data);
          patch({ character: away.status.character, activity: "Ready" });
          away = null;
          log("Game loaded!", "debug");
          return;
        }
        away = { status, data };
        const nothing = Object.fromEntries(Object.keys(data.containers).map((id) => [id, null]));
        patch({ running: false, startedAt: null, character: null, activity: "Not in game" });
        patchData({
          vitals: null,
          party: null,
          entities: [],
          walkScript: [],
          activeBuffs: [],
          containers: nothing as unknown as BotData["containers"],
          client: { ...data.client, mode: "none", visible: false },
        });
        log("The player has left the game!");
      },

      setBotBase(botBase) {
        // The bot refuses to switch while it's running.
        if (status.running || botBase === status.botBase) return;
        patch({ botBase });
        log(`Loaded botbase [${botBase}]`, "debug");
      },

      setServerOnline(online) {
        patch({ server: { ...status.server, online } });
        log(`Found server: ${status.server.name} (${online ? "Online" : "Offline"})`);
      },
    },
  };
}
