import { useCallback, useEffect, useRef, useState } from "react";

import type { BotData } from "@/lib/bridge/data";
import type { ConnectionState, HubStatus, LogEntry } from "@/lib/bridge/types";
import { formatNumber } from "@/lib/format";
import type { AssistantSettings, AssistantSnapshot, Insight } from "@/lib/assistant";

interface AssistantInput {
  connection: ConnectionState;
  status: HubStatus | null;
  data: BotData | null;
  logs: LogEntry[];
  settings: AssistantSettings;
}

interface Previous {
  character: string | null;
  level: number;
  deaths: number;
  hpRatio: number;
  mpRatio: number;
  skillLevels: Map<number, number>;
  masteryLevels: Map<string, number>;
  buffs: Set<string>;
  uniques: Set<number>;
  running: boolean;
  inventory: number;
  inventoryCapacity: number;
  queue: boolean;
  expTrend: number[];
}

const LOW_VITALS = 0.3;
const FULL_INVENTORY = 0.9;
const MAX_INSIGHTS = 16;
/** How long an insight stays in the list. */
const KEEP_MS = 10 * 60_000;

type Emit = (
  insight: Omit<Insight, "at" | "id"> & { key: string },
  cooldownMs?: number,
) => void;

/**
 * Turns the bot's feeds into a handful of short, useful lines: what changed
 * since the last look, and what is worth doing about it. A line with the same
 * key is not repeated before its cooldown runs out.
 */
export function useAssistantInsights({ connection, status, data, logs, settings }: AssistantInput) {
  const [insights, setInsights] = useState<Insight[]>([]);
  const previous = useRef<Previous | null>(null);
  const announced = useRef(new Map<string, number>());
  const seenLogs = useRef(new Set<string>());
  const logsPrimed = useRef(false);
  const knownDrops = useRef(new Set<number>());
  const dropsPrimed = useRef(false);
  const seenChat = useRef(new Set<string>());
  const chatPrimed = useRef(false);
  const lastKillAt = useRef(Date.now());
  const lastKills = useRef(0);
  const previousConnection = useRef(connection);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const emit = useCallback<Emit>((insight, cooldownMs = 60_000) => {
    const now = Date.now();
    const last = announced.current.get(insight.key) ?? 0;
    if (now - last < cooldownMs) return;
    announced.current.set(insight.key, now);
    const { key, ...rest } = insight;
    setInsights((current) =>
      [{ ...rest, id: `${key}-${now}`, at: now }, ...current]
        .filter((item) => now - item.at < KEEP_MS)
        .slice(0, MAX_INSIGHTS),
    );
  }, []);

  // ------------------------------------------------------------ connection
  useEffect(() => {
    const before = previousConnection.current;
    previousConnection.current = connection;
    if (before === "connected" && connection === "disconnected") {
      dropsPrimed.current = false;
      chatPrimed.current = false;
      emit(
        {
          key: "connection-lost",
          kind: "system",
          tone: "danger",
          title: "Lost the bot connection",
          detail: "The Hub can't reach this account's bridge.",
          view: "dashboard",
        },
        30_000,
      );
    } else if (before === "disconnected" && connection === "connected") {
      emit(
        {
          key: "connection-back",
          kind: "system",
          tone: "success",
          title: "Bot connected again",
          detail: "The bridge is answering.",
        },
        30_000,
      );
    }
  }, [connection, emit]);

  // ------------------------------------------------------- status and data
  useEffect(() => {
    if (!status) return;
    const character = status.character;
    const vitals = data?.vitals ?? null;
    const values = data?.statistics?.values ?? null;
    const skills = data?.skills ?? [];
    const masteries = data?.masteries ?? [];
    const buffs = data?.activeBuffs ?? [];
    const inventory = data?.containers?.inventory ?? null;

    const snapshot: Previous = {
      character: character?.name ?? null,
      level: character?.level ?? 0,
      deaths: values?.deaths ?? 0,
      hpRatio: vitals && vitals.maxHp > 0 ? vitals.hp / vitals.maxHp : 1,
      mpRatio: vitals && vitals.maxMp > 0 ? vitals.mp / vitals.maxMp : 1,
      skillLevels: new Map(skills.map((skill) => [skill.id, skill.level])),
      masteryLevels: new Map(masteries.map((mastery) => [mastery.code, mastery.level])),
      buffs: new Set(buffs.map((buff) => buff.name)),
      uniques: new Set(status.entities.filter((entity) => entity.unique).map((entity) => entity.id)),
      running: status.running,
      inventory: inventory?.items.length ?? 0,
      inventoryCapacity: inventory?.capacity ?? 0,
      queue: data?.queue != null,
      expTrend: data?.statistics?.history?.expPerHour ?? [],
    };

    const before = previous.current;
    previous.current = snapshot;
    // The first look at a character, or another character, is only a baseline.
    if (!before || before.character !== snapshot.character) return;

    if (snapshot.level > before.level) {
      emit({
        key: `level-${snapshot.level}`,
        kind: "progress",
        tone: "success",
        title: `Level ${snapshot.level}`,
        detail: vitals ? `${vitals.exp.toFixed(1)}% into the next level.` : "You gained a level.",
        view: "general",
      });
    }

    if (snapshot.deaths > before.deaths) {
      emit(
        {
          key: "died",
          kind: "warning",
          tone: "danger",
          title: "You died",
          detail: `${snapshot.deaths} death${snapshot.deaths === 1 ? "" : "s"} this session. Check potions and protection.`,
          view: "protection",
        },
        45_000,
      );
    }

    for (const [id, level] of snapshot.skillLevels) {
      const old = before.skillLevels.get(id);
      if (old === undefined || level <= old) continue;
      const skill = skills.find((item) => item.id === id);
      if (!skill) continue;
      emit(
        {
          key: `skill-${id}-${level}`,
          kind: "progress",
          tone: "success",
          title: `${skill.name} reached level ${level}`,
          detail: "Open Skills to put the stronger rank in your rotation.",
          view: "skills",
        },
        0,
      );
    }

    for (const [code, level] of snapshot.masteryLevels) {
      const old = before.masteryLevels.get(code);
      if (old === undefined || level <= old) continue;
      const mastery = masteries.find((item) => item.code === code);
      if (!mastery) continue;
      emit(
        {
          key: `mastery-${code}-${level}`,
          kind: "progress",
          tone: "success",
          title: `${mastery.name} mastery ${level}`,
          detail: "A new rank can unlock stronger skills.",
          view: "skills",
        },
        0,
      );
    }

    for (const name of before.buffs) {
      if (snapshot.buffs.has(name)) continue;
      emit(
        {
          key: `buff-${name}`,
          kind: "warning",
          tone: "warning",
          title: `Buff ended: ${name}`,
          detail: "Cast it again, or let the bot refresh it.",
          view: "skills",
        },
        120_000,
      );
    }

    for (const entity of status.entities) {
      if (!entity.unique || before.uniques.has(entity.id)) continue;
      emit(
        {
          key: `unique-${entity.id}`,
          kind: "combat",
          tone: "warning",
          title: `Unique nearby: ${entity.name}`,
          detail: entity.level ? `Level ${entity.level}` : "It just appeared on the map.",
          view: "map",
        },
        0,
      );
    }

    if (snapshot.hpRatio < LOW_VITALS && before.hpRatio >= LOW_VITALS) {
      emit(
        {
          key: "low-hp",
          kind: "warning",
          tone: "danger",
          title: "HP below 30%",
          detail: vitals ? `${formatNumber(vitals.hp)} / ${formatNumber(vitals.maxHp)}` : undefined,
          view: "protection",
        },
        60_000,
      );
    }

    if (snapshot.mpRatio < LOW_VITALS && before.mpRatio >= LOW_VITALS) {
      emit(
        {
          key: "low-mp",
          kind: "warning",
          tone: "warning",
          title: "MP below 30%",
          detail: vitals ? `${formatNumber(vitals.mp)} / ${formatNumber(vitals.maxMp)}` : undefined,
          view: "protection",
        },
        60_000,
      );
    }

    if (
      snapshot.inventoryCapacity > 0 &&
      snapshot.inventory / snapshot.inventoryCapacity >= FULL_INVENTORY
    ) {
      emit(
        {
          key: "inventory-full",
          kind: "warning",
          tone: "warning",
          title: `Inventory ${Math.round((snapshot.inventory / snapshot.inventoryCapacity) * 100)}% full`,
          detail: `${snapshot.inventory} of ${snapshot.inventoryCapacity} slots used.`,
          view: "inventory",
        },
        300_000,
      );
    }

    if (data?.queue && !before.queue) {
      emit(
        {
          key: "queue",
          kind: "system",
          tone: "info",
          title: "In the server queue",
          detail: `${data.queue.server || "Server"} · ${data.queue.waiting} waiting · about ${Math.round(data.queue.averageSeconds / 60)} min`,
          view: "dashboard",
        },
        30_000,
      );
    }

    if (before.running && !snapshot.running) {
      emit(
        {
          key: "bot-stopped",
          kind: "system",
          tone: "warning",
          title: "Bot stopped",
          detail: "The training bot is not running.",
          view: "training",
        },
        30_000,
      );
    } else if (!before.running && snapshot.running) {
      lastKillAt.current = Date.now();
      emit(
        {
          key: "bot-started",
          kind: "system",
          tone: "success",
          title: "Bot started",
          detail: status.activity || undefined,
          view: "training",
        },
        30_000,
      );
    }

    // A better or a worse spot: the rate now against the ones before it.
    const trend = snapshot.expTrend;
    if (trend.length >= 4) {
      const latest = trend[trend.length - 1];
      const earlier = trend.slice(0, -1);
      const average = earlier.reduce((sum, value) => sum + value, 0) / earlier.length;
      if (average > 0 && latest > 0) {
        const change = (latest - average) / average;
        const lastRate = earlier[earlier.length - 1] ?? average;
        if (change >= 0.15) {
          emit(
            {
              key: "exp-up",
              kind: "performance",
              tone: "success",
              title: `EXP rate up ${Math.round(change * 100)}%`,
              detail: `${lastRate.toFixed(1)}% → ${latest.toFixed(1)}% of a level an hour. This spot is better than the last one.`,
            },
            180_000,
          );
        } else if (change <= -0.15) {
          emit(
            {
              key: "exp-down",
              kind: "performance",
              tone: "warning",
              title: `EXP rate down ${Math.round(-change * 100)}%`,
              detail: `${lastRate.toFixed(1)}% → ${latest.toFixed(1)}% of a level an hour. The last spot paid more.`,
            },
            180_000,
          );
        }
      }
    }
  }, [data, emit, status]);

  // ------------------------------------------------------------- ground drops
  useEffect(() => {
    if (!status) return;
    const drops = status.drops ?? [];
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
      emit(
        {
          key: `drop-${drop.id}`,
          kind: "loot",
          tone: drop.gold ? "success" : "info",
          title: drop.gold
            ? `Gold dropped: ${formatNumber(drop.amount)}`
            : `${drop.name || "An item"} dropped`,
          detail:
            !drop.gold && drop.rarity && drop.rarity !== "None" && drop.rarity !== "Normal"
              ? `Rarity: ${drop.rarity}`
              : undefined,
        },
        0,
      );
    }
  }, [connection, emit, status]);

  // ------------------------------------------------------------------ logs
  useEffect(() => {
    const entries = [...logs].sort((left, right) => left.time - right.time);
    if (connection !== "connected") {
      entries.forEach((entry) => seenLogs.current.add(entry.id));
      return;
    }
    if (!logsPrimed.current) {
      entries.forEach((entry) => seenLogs.current.add(entry.id));
      logsPrimed.current = true;
      return;
    }
    const fresh = entries.filter((entry) => !seenLogs.current.has(entry.id));
    entries.forEach((entry) => seenLogs.current.add(entry.id));
    if (seenLogs.current.size > 2000) {
      seenLogs.current = new Set([...seenLogs.current].slice(-800));
    }

    for (const entry of fresh) {
      const message = entry.message;
      const buff = message.match(/^The buff \[(.+)\] expired/i);
      if (buff) {
        emit(
          {
            key: `buff-log-${buff[1]}`,
            kind: "warning",
            tone: "warning",
            title: `Buff ended: ${buff[1]}`,
            detail: "Cast it again, or let the bot refresh it.",
            view: "skills",
          },
          120_000,
        );
      }
      const use = message.match(/^Use \[(.+)\] at training place/i);
      if (use) {
        emit(
          {
            key: `use-${use[1]}`,
            kind: "combat",
            tone: "info",
            title: `Use [${use[1]}] at the training place`,
            detail: "The bot asked for this item.",
            view: "training",
          },
          300_000,
        );
      }
      if (/has left the game/i.test(message)) {
        emit(
          {
            key: "left-game",
            kind: "system",
            tone: "danger",
            title: "The character left the game",
            detail: message,
          },
          30_000,
        );
      }
      if (/could not auto-equip ammunition/i.test(message)) {
        emit(
          {
            key: "no-ammo",
            kind: "warning",
            tone: "warning",
            title: "Out of ammunition",
            detail: "The bot couldn't equip ammunition for your weapon.",
            view: "inventory",
          },
          300_000,
        );
      }
      if (/the game server cap is/i.test(message)) {
        emit(
          {
            key: "server-cap",
            kind: "system",
            tone: "info",
            title: "Server capacity notice",
            detail: message,
          },
          300_000,
        );
      }
    }
  }, [connection, emit, logs]);

  // ------------------------------------------------------------- stuck watch
  useEffect(() => {
    const kills = data?.statistics?.values?.kills ?? 0;
    if (kills > lastKills.current) {
      lastKills.current = kills;
      lastKillAt.current = Date.now();
    }
  }, [data?.statistics?.values?.kills]);

  useEffect(() => {
    const minutes = settings.stuckMinutes;
    if (!minutes || !status?.running) return;
    const timer = window.setInterval(() => {
      if (Date.now() - lastKillAt.current < minutes * 60_000) return;
      emit(
        {
          key: "stuck",
          kind: "warning",
          tone: "warning",
          title: `No kills for ${minutes} min`,
          detail: "The bot is running but nothing is dying. Check the training area.",
          view: "training",
        },
        minutes * 60_000,
      );
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [emit, settings.stuckMinutes, status?.running]);

  // ---------------------------------------------------------- chat mentions
  useEffect(() => {
    const chat = data?.chat ?? [];
    if (connection !== "connected") {
      chat.forEach((message) => seenChat.current.add(message.id));
      return;
    }
    if (!chatPrimed.current) {
      chat.forEach((message) => seenChat.current.add(message.id));
      chatPrimed.current = true;
      return;
    }
    const name = status?.character?.name?.toLowerCase() ?? "";
    for (const message of chat) {
      if (seenChat.current.has(message.id)) continue;
      seenChat.current.add(message.id);
      if (!name || !settings.mentions) continue;
      if (message.channel === "unique" || message.channel === "stall") continue;
      if (message.sender && message.sender.toLowerCase() === name) continue;
      if (!message.text.toLowerCase().includes(name)) continue;
      emit(
        {
          key: `mention-${message.id}`,
          kind: "chat",
          tone: "info",
          title: `${message.sender || "Someone"} mentioned you`,
          detail: message.text.slice(0, 140),
          view: "chat",
        },
        0,
      );
    }
  }, [connection, data?.chat, emit, settings.mentions, status?.character?.name]);

  // ------------------------------------------------------------ the numbers
  const snapshot: AssistantSnapshot = {
    character: status?.character?.name ?? null,
    level: status?.character?.level ?? 0,
    hpRatio: data?.vitals && data.vitals.maxHp > 0 ? data.vitals.hp / data.vitals.maxHp : 0,
    mpRatio: data?.vitals && data.vitals.maxMp > 0 ? data.vitals.mp / data.vitals.maxMp : 0,
    expPercent: data?.vitals?.exp ?? 0,
    activity: status?.activity ?? "",
    running: status?.running ?? false,
    expPerHour: data?.statistics?.values?.expPerHour ?? 0,
    goldPerHour: data?.statistics?.values?.goldPerHour ?? 0,
    killsPerHour: data?.statistics?.values?.killsPerHour ?? 0,
    deaths: data?.statistics?.values?.deaths ?? 0,
    sessionSeconds: data?.statistics?.values?.bottingTime ?? 0,
    expTrend: data?.statistics?.history?.expPerHour ?? [],
  };

  const visible = insights.filter((insight) => settings.kinds.includes(insight.kind));

  return { insights: visible, snapshot };
}
