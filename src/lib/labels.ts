import type { MonsterType, PartyPurpose } from "./bridge/config";

/** Names used by more than one menu, worded like the bot does. */

export const MONSTER_LABELS: Record<MonsterType, string> = {
  general: "General",
  champion: "Champion",
  giant: "Giant",
  generalParty: "General (party)",
  championParty: "Champion (party)",
  giantParty: "Giant (party)",
  elite: "Elite",
  strong: "Strong",
  unique: "Unique",
  event: "Event",
};

export const PURPOSE_LABELS: Record<PartyPurpose, string> = {
  Hunting: "Hunting",
  Quest: "Quest",
  Trade: "Trade union",
  Thief: "Thief union",
};
