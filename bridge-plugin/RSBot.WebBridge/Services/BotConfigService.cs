using System;
using System.Collections.Generic;
using System.Linq;
using System.Linq;
using System.Text.Json.Nodes;
using RSBot.Core;
using RSBot.Core.Components;
using RSBot.Core.GlobalConfigProfile;
using RSBot.Core.Objects;
using RSBot.Core.Objects.Party;
using RSBot.Core.PlayerConfigProfile;

namespace RSBot.WebBridge.Services;

/// <summary>
///     Reads the dashboard's BotConfig shape from the real OasisBot config
///     classes and writes changes back. Every write is a per-path writer;
///     unknown or unsupported fields are rejected with an error.
/// </summary>
public class BotConfigService
{
    public class WriteResult
    {
        public bool Ok => Errors.Count == 0;
        public List<string> Errors { get; set; } = new();
    }

    public JsonObject Read()
    {
        var json = new JsonObject();
        try
        {
            json["general"] = ReadGeneral();
            json["alarms"] = ReadAlarms();
            json["training"] = ReadTraining();
            json["skills"] = ReadSkills();
            json["protection"] = ReadProtection();
            json["party"] = ReadParty();
            json["inventory"] = ReadInventory();
            json["shopping"] = ReadShopping();
            json["pickup"] = ReadPickup();
            json["map"] = ReadMap();
            json["statistics"] = ReadStatistics();
            json["log"] = ReadLog();
        }
        catch (Exception ex)
        {
            json["error"] = ex.Message;
        }
        return json;
    }

    public WriteResult Update(JsonObject change)
    {
        var result = new WriteResult();
        foreach (var (section, sectionChange) in change)
        {
            if (sectionChange is not JsonObject fields)
            {
                result.Errors.Add($"{section}: expected an object");
                continue;
            }
            foreach (var (key, value) in fields)
            {
                var path = $"{section}.{key}";
                try
                {
                    if (!Writers.TryGetValue(path, out var writer))
                    {
                        result.Errors.Add($"Unsupported field: {path}");
                        continue;
                    }
                    writer(value);
                }
                catch (Exception ex)
                {
                    result.Errors.Add($"{path}: {ex.Message}");
                }
            }
        }

        if (result.Errors.Count == 0)
        {
            try
            {
                PlayerConfig.Save();
                GlobalConfig.Save();
            }
            catch (Exception ex)
            {
                result.Errors.Add($"save: {ex.Message}");
            }
        }
        return result;
    }

    // ---- Readers ---------------------------------------------------------

    private static JsonObject ReadGeneral()
    {
        var g = GlobalConfig.Profile;
        var b = g?.Bot;
        return new JsonObject
        {
            ["silkroadExecutable"] = g?.SilkroadExecutable ?? "",
            ["clientType"] = b?.ClientType.ToString() ?? "Vietnam",
            ["stayConnected"] = b?.StayConnected ?? false,
            ["trayWhenMinimize"] = b?.TrayWhenMinimize ?? false,
            ["enableAutomatedLogin"] = b?.EnableAutomatedLogin ?? false,
            ["autoLoginAccountUsername"] = b?.AutoLoginAccountUsername ?? "",
            ["autoLoginCharacter"] = ProfileManager.SelectedCharacter ?? "",
            // staticCaptcha is a secret: never read or return it.
            ["enableStaticCaptcha"] = b?.EnableStaticCaptcha ?? false,
            ["staticCaptcha"] = "",
            ["enableLoginDelay"] = b?.EnableLoginDelay ?? false,
            ["loginDelay"] = b?.LoginDelay ?? 3m,
            ["enableWaitAfterDc"] = b?.EnableWaitAfterDC ?? false,
            ["waitAfterDc"] = b?.WaitAfterDC ?? 3m,
            ["startBot"] = b?.StartBot ?? false,
            ["useReturnScroll"] = b?.UseReturnScroll ?? false,
            ["characterAutoSelect"] = b?.CharacterAutoSelect ?? false,
            ["characterAutoSelectHigher"] = b?.CharacterAutoSelectHigher ?? false,
            ["hideOnStartClient"] = b?.HideOnStartClient ?? false,
            ["autoHidePendingWindow"] = b?.AutoHidePendingWindow ?? false,
            ["pendingEnableQueueLogs"] = b?.PendingEnableQueueLogs ?? false,
            ["enableQueueNotification"] = b?.EnableQueueNotification ?? false,
            ["queueLeft"] = b?.QueueLeft ?? 30m,
        };
    }

    private static JsonObject ReadAlarms()
    {
        var a = PlayerConfig.Profile?.Alarms;
        var sounds = new JsonObject();
        if (a != null)
        {
            AddSound(sounds, "general", a.PlayGeneral, a.AlarmPathGeneral);
            AddSound(sounds, "uniqueInRange", a.PlayAlarmUniqueInRange, a.AlarmPathUniqueInRange);
            AddSound(sounds, "tigerGirl", a.PlayTigerGirl, a.AlarmPathTigerGirl);
            AddSound(sounds, "cerberus", a.PlayCerberus, a.AlarmPathCerberus);
            AddSound(sounds, "captainIvy", a.PlayCaptainIvy, a.AlarmPathCaptainIvy);
            AddSound(sounds, "uruchi", a.PlayUruchi, a.AlarmPathUruchi);
            AddSound(sounds, "isyutaru", a.PlayIsyutaru, a.AlarmPathIsyutaru);
            AddSound(sounds, "lordYarkan", a.PlayLordYarkan, a.AlarmPathLordYarkan);
            AddSound(sounds, "demonShaitan", a.PlayDemonShaitan, a.AlarmPathDemonShaitan);
        }
        return new JsonObject
        {
            ["regexGeneral"] = a?.RegexGeneral ?? "",
            ["sounds"] = sounds,
        };
    }

    private static void AddSound(JsonObject sounds, string id, bool play, string path)
    {
        sounds[id] = new JsonObject { ["play"] = play, ["path"] = path ?? "" };
    }

    private static JsonObject ReadTraining()
    {
        var t = PlayerConfig.Profile?.Training;
        var areas = new JsonArray();
        string activeAreaName = "";
        if (t?.Areas != null)
        {
            for (var i = 0; i < t.Areas.Count; i++)
            {
                var a = t.Areas[i];
                areas.Add(new JsonObject
                {
                    ["id"] = a.Name ?? i.ToString(),
                    ["name"] = a.Name ?? "",
                    ["region"] = a.Region,
                    ["x"] = a.X,
                    ["y"] = a.Y,
                    ["radius"] = a.Radius,
                });
                if (a.IsActive) activeAreaName = a.Name;
            }
        }

        var behavior = new JsonObject();
        var avoidance = PlayerConfig.Profile?.Avoidance;
        foreach (var type in MonsterTypes())
        {
            var rarity = MonsterTypeToRarity(type);
            behavior[type] = avoidance != null && avoidance.AvoidMonsters.Contains(rarity) ? "avoid"
                : avoidance != null && avoidance.PreferMonsters.Contains(rarity) ? "prefer"
                : avoidance != null && avoidance.BerserkMonsters.Contains(rarity) ? "berserk"
                : "none";
        }

        return new JsonObject
        {
            ["areas"] = areas,
            ["activeArea"] = activeAreaName,
            ["walkAround"] = t?.WalkAround ?? true,
            ["behavior"] = behavior,
            ["walkbackFile"] = t?.WalkbackFile ?? "",
            ["useMount"] = t?.UseMount ?? true,
            ["castBuffs"] = t?.CastBuffs ?? true,
            ["useSpeedDrug"] = t?.UseSpeedDrug ?? false,
            ["useReverseScroll"] = t?.UseReverseScroll ?? false,
            ["berserkWhenFull"] = t?.BerserkWhenFull ?? false,
            ["berserkOnMonsterAmount"] = t?.BerserkOnMonsterAmount ?? false,
            ["minBerserkMonsterAmount"] = t?.MinBerserkMonsterAmount ?? 5,
            ["berserkAvoidance"] = t?.BerserkAvoidance ?? false,
            ["berserkOnMonsterRarity"] = t?.BerserkOnMonsterRarity ?? false,
            ["ignoreDimensionPillar"] = t?.IgnoreDimensionPillar ?? false,
            ["attackWeakerFirst"] = t?.AttackWeakerFirst ?? false,
            ["dontFollowMobs"] = t?.DontFollowMobs ?? false,
        };
    }

    private static JsonObject ReadSkills()
    {
        var s = PlayerConfig.Profile?.Skills;
        var attackSkills = new JsonObject();
        if (s?.AttackSkillsByRarity != null)
        {
            foreach (var (key, value) in s.AttackSkillsByRarity)
            {
                var type = MonsterTypeFor((MonsterRarity)key);
                attackSkills[type] = new JsonArray(value.Select(id => (JsonNode)id).ToArray());
            }
        }

        var buffSkills = new JsonArray();
        if (s?.BuffSkills != null)
            foreach (var id in s.BuffSkills) buffSkills.Add((JsonNode)id);

        return new JsonObject
        {
            ["attackSkills"] = attackSkills,
            ["buffSkills"] = buffSkills,
            ["imbueSkillId"] = s?.ImbueSkillId ?? 0,
            ["doNotAttack"] = s?.DoNotAttack ?? false,
            ["useSkillsInOrder"] = s?.UseSkillsInOrder ?? false,
            ["resurrectionSkillId"] = s?.ResurrectionSkillId ?? 0,
            ["acceptResurrection"] = s?.AcceptResurrection ?? true,
            ["resurrectPartyMembers"] = s?.ResurrectPartyMembers ?? false,
            ["resDelaySeconds"] = s?.ResDelaySeconds ?? 120,
            ["resRadius"] = s?.ResRadius ?? 100,
            ["castBuffsInTowns"] = s?.CastBuffsInTowns ?? false,
            ["castBuffsDuringWalkBack"] = s?.CastBuffsDuringWalkBack ?? false,
            ["castBuffsBetweenAttacks"] = s?.CastBuffsBetweenAttacks ?? true,
            ["autoLearnMastery"] = s?.AutoLearnMastery ?? false,
            ["selectedMastery"] = s?.SelectedMastery ?? "",
            ["masteryGap"] = s?.MasteryGap ?? 0,
            ["learnMasteryWhenBotStopped"] = s?.LearnMasteryWhenBotStopped ?? false,
            ["warlockMode"] = s?.WarlockMode ?? false,
            ["useDefaultAttack"] = s?.UseDefaultAttack ?? true,
            ["useTeleportSkill"] = s?.UseTeleportSkill ?? false,
            ["teleportSkillId"] = s?.TeleportSkillId ?? 0,
            ["showAttacks"] = s?.ShowAttacks ?? true,
            ["showBuffs"] = s?.ShowBuffs ?? true,
            ["hideLowerLevelSkills"] = s?.HideLowerLevelSkills ?? false,
        };
    }

    private static JsonObject ReadProtection()
    {
        var p = PlayerConfig.Profile?.Protection;
        if (p == null) return new JsonObject();
        return new JsonObject
        {
            ["useHpPotions"] = p.UseHpPotions,
            ["minHpPotionPercent"] = p.MinHpPotionPercent,
            ["useMpPotions"] = p.UseMpPotions,
            ["minMpPotionPercent"] = p.MinMpPotionPercent,
            ["useVigorHp"] = p.UseVigorHp,
            ["minPlayerHpVigorPercent"] = p.MinPlayerHpVigorPercent,
            ["useVigorMp"] = p.UseVigorMp,
            ["minPlayerMpVigorPercent"] = p.MinPlayerMpVigorPercent,
            ["useUniversalPills"] = p.UseUniversalPills,
            ["useBadStatusSkill"] = p.UseBadStatusSkill,
            ["badStatusSkillId"] = p.BadStatusSkillId ?? 0,
            ["useSkillHp"] = p.UseSkillHp,
            ["minSkillHpPercent"] = p.MinSkillHpPercent,
            ["hpSkillId"] = p.HpSkillId ?? 0,
            ["useSkillMp"] = p.UseSkillMp,
            ["minSkillMpPercent"] = p.MinSkillMpPercent,
            ["mpSkillId"] = p.MpSkillId ?? 0,
            ["usePetHp"] = p.UsePetHp,
            ["minPetHpPercent"] = p.MinPetHpPercent,
            ["usePetHgp"] = p.UsePetHgp,
            ["minPetHgpPercent"] = p.MinPetHgpPercent,
            ["useAbnormalStatePotion"] = p.UseAbnormalStatePotion,
            ["autoReviveAttackPet"] = p.AutoReviveAttackPet,
            ["autoSummonAttackPet"] = p.AutoSummonAttackPet,
            ["checkDead"] = p.CheckDead,
            ["deadTimeoutSeconds"] = p.DeadTimeoutSeconds,
            ["stopBotOnReturnToTown"] = p.StopBotOnReturnToTown,
            ["checkNoArrows"] = p.CheckNoArrows,
            ["checkInventoryFull"] = p.CheckInventoryFull,
            ["returnOnFullPetInventory"] = p.ReturnOnFullPetInventory,
            ["checkNoHpPotions"] = p.CheckNoHpPotions,
            ["minHpPotionsLeft"] = p.MinHpPotionsLeft,
            ["checkNoMpPotions"] = p.CheckNoMpPotions,
            ["minMpPotionsLeft"] = p.MinMpPotionsLeft,
            ["checkDurability"] = p.CheckDurability,
            ["checkLevelUp"] = p.CheckLevelUp,
            ["checkShardFatigue"] = p.CheckShardFatigue,
            ["shardFatigueMinToDc"] = p.ShardFatigueMinToDc,
            ["autoIncreaseInt"] = p.AutoIncreaseInt,
            ["pointsToInt"] = p.PointsToInt,
            ["autoIncreaseStr"] = p.AutoIncreaseStr,
            ["pointsToStr"] = p.PointsToStr,
            ["increaseWhenBotStopped"] = p.IncreaseWhenBotStopped,
        };
    }

    private static JsonObject ReadParty()
    {
        var p = PlayerConfig.Profile?.Party;
        if (p == null) return new JsonObject();
        return new JsonObject
        {
            ["expAutoShare"] = p.ExpAutoShare,
            ["itemAutoShare"] = p.ItemAutoShare,
            ["allowInvitations"] = p.AllowInvitations,
            ["acceptAll"] = p.AcceptAll,
            ["acceptFromListOnly"] = p.AcceptFromListOnly,
            ["inviteAll"] = p.InviteAll,
            ["inviteFromListOnly"] = p.InviteFromListOnly,
            ["acceptOnlyAtTrainingPlace"] = p.AcceptOnlyAtTrainingPlace,
            ["acceptIfBotStopped"] = p.AcceptIfBotStopped,
            ["autoPartyList"] = new JsonArray(p.AutoPartyList?.Select(x => (JsonNode)x).ToArray() ?? []),
            ["alwaysFollowPartyMaster"] = p.AlwaysFollowPartyMaster,
            ["leaveIfMasterNotPresent"] = p.LeaveIfMasterNotPresent,
            ["masterCharacterName"] = p.MasterCharacterName ?? "",
            ["listenCommandsFromMaster"] = p.ListenCommandsFromMaster,
            ["listenCommandsOnlyFromList"] = p.ListenCommandsOnlyFromList,
            ["commandAllowedPlayers"] = new JsonArray(p.CommandAllowedPlayers?.Select(x => (JsonNode)x).ToArray() ?? []),
            ["autoJoinByName"] = p.AutoJoinByName,
            ["autoJoinTargetName"] = p.AutoJoinTargetName ?? "",
            ["autoJoinByTitle"] = p.AutoJoinByTitle,
            ["autoJoinTargetTitle"] = p.AutoJoinTargetTitle ?? "",
            ["matching"] = new JsonObject
            {
                ["purpose"] = p.Matching?.Purpose.ToString() ?? "Hunting",
                ["title"] = p.Matching?.Title ?? "",
                ["autoReform"] = p.Matching?.AutoReform ?? false,
                ["autoAccept"] = p.Matching?.AutoAccept ?? true,
                ["levelFrom"] = p.Matching?.LevelFrom ?? 1,
                ["levelTo"] = p.Matching?.LevelTo ?? 140,
            },
            // The bot keeps only group names here; member lists are live data
            // and are provided by the dashboard's own buffing screen.
            ["buffGroups"] = new JsonArray(p.Buffing?.Groups?.Select(name => (JsonNode)new JsonObject
            {
                ["name"] = name,
                ["members"] = new JsonArray(),
            }).ToArray() ?? []),
            ["hideLowerSkills"] = p.Buffing?.HideLowerSkills ?? true,
        };
    }

    private static JsonObject ReadInventory()
    {
        var i = PlayerConfig.Profile?.Inventory;
        return new JsonObject
        {
            ["autoSort"] = i?.AutoSort ?? true,
            ["itemsAtTrainplace"] = new JsonArray(i?.ItemsAtTrainplace?.Select(x => (JsonNode)x).ToArray() ?? []),
            ["autoUseAccordingToPurpose"] = new JsonArray(i?.AutoUseAccordingToPurpose?.Select(x => (JsonNode)x).ToArray() ?? []),
        };
    }

    private static JsonObject ReadShopping()
    {
        var s = PlayerConfig.Profile?.Shopping;
        // Templates. Amounts are a dashboard concept; live mode stores code-only groups.
        var codeOnly = new JsonArray();
        foreach (var code in s?.PickupList ?? []) codeOnly.Add((JsonNode)code);
        return new JsonObject
        {
            ["enabled"] = s?.Enabled ?? true,
            ["repairGear"] = s?.RepairGear ?? true,
            ["sellPetItems"] = s?.SellPetItems ?? true,
            ["storePetItems"] = s?.StorePetItems ?? true,
            ["lists"] = new JsonObject
            {
                ["potion"] = codeOnly,
                ["stable"] = codeOnly,
                ["protector"] = codeOnly,
                ["weapon"] = codeOnly,
                ["accessory"] = codeOnly,
            },
            ["pickupList"] = new JsonArray(s?.PickupList?.Select(x => (JsonNode)x).ToArray() ?? []),
            ["sellList"] = new JsonArray(s?.SellList?.Select(x => (JsonNode)x).ToArray() ?? []),
            ["storeList"] = new JsonArray(s?.StoreList?.Select(x => (JsonNode)x).ToArray() ?? []),
            ["pickupOnlyCharacter"] = new JsonArray(),
        };
    }

    private static JsonObject ReadPickup()
    {
        var p = PlayerConfig.Profile?.Pickup;
        return new JsonObject
        {
            ["useAbilityPet"] = p?.UseAbilityPet ?? true,
            ["justPickMyItems"] = p?.JustPickMyItems ?? false,
            ["pickupInBerzerk"] = p?.PickupInBerzerk ?? false,
            ["pickupWhileBotting"] = p?.PickupWhileBotting ?? false,
            ["pickupGold"] = p?.PickupGold ?? true,
            ["pickupBlueItems"] = p?.PickupBlueItems ?? true,
            ["pickupQuestItems"] = p?.PickupQuestItems ?? true,
            ["pickupRareItems"] = p?.PickupRareItems ?? true,
            ["pickupAnyEquips"] = p?.PickupAnyEquips ?? true,
            ["pickupEverything"] = p?.PickupEverything ?? false,
        };
    }

    private static JsonObject ReadMap()
    {
        return new JsonObject
        {
            ["enableCollisionDetection"] = GlobalConfig.Profile?.EnableCollisionDetection ?? false,
            ["autoSelectUniqueOnMap"] = PlayerConfig.Profile?.AutoSelectUniqueOnMap ?? false,
        };
    }

    private static JsonObject ReadStatistics()
    {
        var s = PlayerConfig.Profile?.Statistics;
        if (s == null) return new JsonObject();
        return new JsonObject
        {
            ["spPerHour"] = s.SPPerHour,
            ["itemsPerHour"] = s.ItemsPerHour,
            ["killsPerHour"] = s.KillsPerHour,
            ["goldPerHour"] = s.GoldPerHour,
            ["expPerHour"] = s.EXPPerHour,
            ["spGained"] = s.SPGained,
            ["itemsPicked"] = s.ItemsPicked,
            ["levelUps"] = s.LevelUps,
            ["kills"] = s.Kills,
            ["goldGained"] = s.GoldGained,
            ["expGained"] = s.EXPGained,
            ["deaths"] = s.Deaths,
            ["bottingTime"] = s.BottingTime,
        };
    }

    private static JsonObject ReadLog()
    {
        return new JsonObject
        {
            ["enableLog"] = GlobalConfig.Profile?.Bot?.EnableLog ?? true,
        };
    }

    // ---- Writers ---------------------------------------------------------

    static bool Bool(JsonNode n) => n is JsonValue v && v.TryGetValue<bool>(out var b) ? b : false;
    static int Num(JsonNode n) => n is JsonValue v && v.TryGetValue<int>(out var i) ? i : 0;
    static double NumF(JsonNode n) => n is JsonValue v && v.TryGetValue<double>(out var d) ? d : 0;
    static string Str(JsonNode n) => n is JsonValue v && v.TryGetValue<string>(out var s) ? s ?? "" : string.Empty;
    static List<string> StrList(JsonNode n)
    {
        if (n is JsonArray arr)
            return arr.Select(x => x?.ToString() ?? "").Where(s => !string.IsNullOrWhiteSpace(s)).ToList();
        return new List<string>();
    }
    static List<uint> SkillIds(JsonNode n)
    {
        if (n is JsonArray arr)
            return arr.Select(x => (uint)Num(x)).Where(i => i > 0).ToList();
        return new List<uint>();
    }

    private static List<string> MonsterTypes() =>
        ["general", "champion", "giant", "generalParty", "championParty", "giantParty", "elite", "strong", "unique", "event"];

    private static MonsterRarity MonsterTypeToRarity(string type) => type switch
    {
        "general" => MonsterRarity.General,
        "champion" => MonsterRarity.Champion,
        "giant" => MonsterRarity.Giant,
        "generalParty" => MonsterRarity.GeneralParty,
        "championParty" => MonsterRarity.ChampionParty,
        "giantParty" => MonsterRarity.GiantParty,
        "elite" => MonsterRarity.Elite,
        "strong" => MonsterRarity.EliteStrong,
        "unique" => MonsterRarity.Unique,
        "event" => MonsterRarity.Event,
        _ => MonsterRarity.General,
    };

    private static string MonsterTypeFor(MonsterRarity rarity) => rarity switch
    {
        MonsterRarity.General => "general",
        MonsterRarity.Champion => "champion",
        MonsterRarity.Giant => "giant",
        MonsterRarity.GeneralParty => "generalParty",
        MonsterRarity.ChampionParty => "championParty",
        MonsterRarity.GiantParty => "giantParty",
        MonsterRarity.Elite => "elite",
        MonsterRarity.EliteStrong => "strong",
        MonsterRarity.Unique => "unique",
        MonsterRarity.Event => "event",
        _ => "general",
    };

    private static Dictionary<string, Action<JsonNode>> BuildWriters()
    {
        var w = new Dictionary<string, Action<JsonNode>>();
        // General
        w["general.silkroadExecutable"] = v => GlobalConfig.Profile.SilkroadExecutable = Str(v);
        w["general.clientType"] = v =>
        {
            var name = Str(v);
            if (Enum.TryParse<GameClientType>(name, true, out var t)) GlobalConfig.Profile.Bot.ClientType = t;
        };
        w["general.stayConnected"] = v => GlobalConfig.Profile.Bot.StayConnected = Bool(v);
        w["general.trayWhenMinimize"] = v => GlobalConfig.Profile.Bot.TrayWhenMinimize = Bool(v);
        w["general.enableAutomatedLogin"] = v => GlobalConfig.Profile.Bot.EnableAutomatedLogin = Bool(v);
        w["general.autoLoginAccountUsername"] = v => GlobalConfig.Profile.Bot.AutoLoginAccountUsername = Str(v);
        w["general.enableStaticCaptcha"] = v => GlobalConfig.Profile.Bot.EnableStaticCaptcha = Bool(v);
        w["general.enableLoginDelay"] = v => GlobalConfig.Profile.Bot.EnableLoginDelay = Bool(v);
        w["general.loginDelay"] = v => GlobalConfig.Profile.Bot.LoginDelay = (decimal)NumF(v);
        w["general.enableWaitAfterDc"] = v => GlobalConfig.Profile.Bot.EnableWaitAfterDC = Bool(v);
        w["general.waitAfterDc"] = v => GlobalConfig.Profile.Bot.WaitAfterDC = (decimal)NumF(v);
        w["general.startBot"] = v => GlobalConfig.Profile.Bot.StartBot = Bool(v);
        w["general.useReturnScroll"] = v => GlobalConfig.Profile.Bot.UseReturnScroll = Bool(v);
        w["general.characterAutoSelect"] = v => GlobalConfig.Profile.Bot.CharacterAutoSelect = Bool(v);
        w["general.characterAutoSelectHigher"] = v => GlobalConfig.Profile.Bot.CharacterAutoSelectHigher = Bool(v);
        w["general.hideOnStartClient"] = v => GlobalConfig.Profile.Bot.HideOnStartClient = Bool(v);
        w["general.autoHidePendingWindow"] = v => GlobalConfig.Profile.Bot.AutoHidePendingWindow = Bool(v);
        w["general.pendingEnableQueueLogs"] = v => GlobalConfig.Profile.Bot.PendingEnableQueueLogs = Bool(v);
        w["general.enableQueueNotification"] = v => GlobalConfig.Profile.Bot.EnableQueueNotification = Bool(v);
        w["general.queueLeft"] = v => GlobalConfig.Profile.Bot.QueueLeft = (decimal)NumF(v);

        // Alarms (only paths the bridge supports — secrets stay on disk)
        w["alarms.regexGeneral"] = v => PlayerConfig.Profile.Alarms.RegexGeneral = Str(v);
        foreach (var pair in AlarmFieldPairs())
        {
            w[$"alarms.sounds.{pair.Id}.play"] = v => pair.SetPlay(Bool(v));
            w[$"alarms.sounds.{pair.Id}.path"] = v => pair.SetPath(Str(v));
        }

        // Training
        w["training.walkAround"] = v => PlayerConfig.Profile.Training.WalkAround = Bool(v);
        w["training.returnToCenter"] = v => PlayerConfig.Profile.Training.ReturnToCenter = Bool(v);
        w["training.walkbackFile"] = v => PlayerConfig.Profile.Training.WalkbackFile = Str(v);
        w["training.useMount"] = v => PlayerConfig.Profile.Training.UseMount = Bool(v);
        w["training.castBuffs"] = v => PlayerConfig.Profile.Training.CastBuffs = Bool(v);
        w["training.useSpeedDrug"] = v => PlayerConfig.Profile.Training.UseSpeedDrug = Bool(v);
        w["training.useReverseScroll"] = v => PlayerConfig.Profile.Training.UseReverseScroll = Bool(v);
        w["training.berserkWhenFull"] = v => PlayerConfig.Profile.Training.BerserkWhenFull = Bool(v);
        w["training.berserkOnMonsterRarity"] = v => PlayerConfig.Profile.Training.BerserkOnMonsterRarity = Bool(v);
        w["training.berserkOnMonsterAmount"] = v => PlayerConfig.Profile.Training.BerserkOnMonsterAmount = Bool(v);
        w["training.minBerserkMonsterAmount"] = v => PlayerConfig.Profile.Training.MinBerserkMonsterAmount = (byte)Num(v);
        w["training.berserkAvoidance"] = v => PlayerConfig.Profile.Training.BerserkAvoidance = Bool(v);
        w["training.ignoreDimensionPillar"] = v => PlayerConfig.Profile.Training.IgnoreDimensionPillar = Bool(v);
        w["training.attackWeakerFirst"] = v => PlayerConfig.Profile.Training.AttackWeakerFirst = Bool(v);
        w["training.dontFollowMobs"] = v => PlayerConfig.Profile.Training.DontFollowMobs = Bool(v);
        w["training.behavior"] = v => WriteBehavior(v);
        w["training.areas"] = v => WriteAreas(v);
        w["training.activeArea"] = v => WriteActiveArea(Str(v));

        // Skills
        w["skills.attackSkills"] = v => WriteAttackSkills(v);
        w["skills.buffSkills"] = v => PlayerConfig.Profile.Skills.BuffSkills = SkillIds(v);
        w["skills.imbueSkillId"] = v => PlayerConfig.Profile.Skills.ImbueSkillId = (uint)Num(v);
        w["skills.doNotAttack"] = v => PlayerConfig.Profile.Skills.DoNotAttack = Bool(v);
        w["skills.useSkillsInOrder"] = v => PlayerConfig.Profile.Skills.UseSkillsInOrder = Bool(v);
        w["skills.resurrectionSkillId"] = v => PlayerConfig.Profile.Skills.ResurrectionSkillId = (uint)Num(v);
        w["skills.acceptResurrection"] = v => PlayerConfig.Profile.Skills.AcceptResurrection = Bool(v);
        w["skills.resurrectPartyMembers"] = v => PlayerConfig.Profile.Skills.ResurrectPartyMembers = Bool(v);
        w["skills.resDelaySeconds"] = v => PlayerConfig.Profile.Skills.ResDelaySeconds = (ushort?)Num(v);
        w["skills.resRadius"] = v => PlayerConfig.Profile.Skills.ResRadius = (ushort?)Num(v);
        w["skills.castBuffsInTowns"] = v => PlayerConfig.Profile.Skills.CastBuffsInTowns = Bool(v);
        w["skills.castBuffsDuringWalkBack"] = v => PlayerConfig.Profile.Skills.CastBuffsDuringWalkBack = Bool(v);
        w["skills.castBuffsBetweenAttacks"] = v => PlayerConfig.Profile.Skills.CastBuffsBetweenAttacks = Bool(v);
        w["skills.autoLearnMastery"] = v => PlayerConfig.Profile.Skills.AutoLearnMastery = Bool(v);
        w["skills.selectedMastery"] = v => PlayerConfig.Profile.Skills.SelectedMastery = Str(v);
        w["skills.masteryGap"] = v => PlayerConfig.Profile.Skills.MasteryGap = Num(v);
        w["skills.learnMasteryWhenBotStopped"] = v => PlayerConfig.Profile.Skills.LearnMasteryWhenBotStopped = Bool(v);
        w["skills.warlockMode"] = v => PlayerConfig.Profile.Skills.WarlockMode = Bool(v);
        w["skills.useDefaultAttack"] = v => PlayerConfig.Profile.Skills.UseDefaultAttack = Bool(v);
        w["skills.useTeleportSkill"] = v => PlayerConfig.Profile.Skills.UseTeleportSkill = Bool(v);
        w["skills.teleportSkillId"] = v => PlayerConfig.Profile.Skills.TeleportSkillId = (uint)Num(v);
        w["skills.showAttacks"] = v => PlayerConfig.Profile.Skills.ShowAttacks = Bool(v);
        w["skills.showBuffs"] = v => PlayerConfig.Profile.Skills.ShowBuffs = Bool(v);
        w["skills.hideLowerLevelSkills"] = v => PlayerConfig.Profile.Skills.HideLowerLevelSkills = Bool(v);

        // Protection
        w["protection.useHpPotions"] = v => PlayerConfig.Profile.Protection.UseHpPotions = Bool(v);
        w["protection.minHpPotionPercent"] = v => PlayerConfig.Profile.Protection.MinHpPotionPercent = Num(v);
        w["protection.useMpPotions"] = v => PlayerConfig.Profile.Protection.UseMpPotions = Bool(v);
        w["protection.minMpPotionPercent"] = v => PlayerConfig.Profile.Protection.MinMpPotionPercent = Num(v);
        w["protection.useVigorHp"] = v => PlayerConfig.Profile.Protection.UseVigorHp = Bool(v);
        w["protection.minPlayerHpVigorPercent"] = v => PlayerConfig.Profile.Protection.MinPlayerHpVigorPercent = Num(v);
        w["protection.useVigorMp"] = v => PlayerConfig.Profile.Protection.UseVigorMp = Bool(v);
        w["protection.minPlayerMpVigorPercent"] = v => PlayerConfig.Profile.Protection.MinPlayerMpVigorPercent = Num(v);
        w["protection.useUniversalPills"] = v => PlayerConfig.Profile.Protection.UseUniversalPills = Bool(v);
        w["protection.useBadStatusSkill"] = v => PlayerConfig.Profile.Protection.UseBadStatusSkill = Bool(v);
        w["protection.badStatusSkillId"] = v => PlayerConfig.Profile.Protection.BadStatusSkillId = (uint?)Num(v);
        w["protection.useSkillHp"] = v => PlayerConfig.Profile.Protection.UseSkillHp = Bool(v);
        w["protection.minSkillHpPercent"] = v => PlayerConfig.Profile.Protection.MinSkillHpPercent = Num(v);
        w["protection.hpSkillId"] = v => PlayerConfig.Profile.Protection.HpSkillId = (uint?)Num(v);
        w["protection.useSkillMp"] = v => PlayerConfig.Profile.Protection.UseSkillMp = Bool(v);
        w["protection.minSkillMpPercent"] = v => PlayerConfig.Profile.Protection.MinSkillMpPercent = Num(v);
        w["protection.mpSkillId"] = v => PlayerConfig.Profile.Protection.MpSkillId = (uint?)Num(v);
        w["protection.usePetHp"] = v => PlayerConfig.Profile.Protection.UsePetHp = Bool(v);
        w["protection.minPetHpPercent"] = v => PlayerConfig.Profile.Protection.MinPetHpPercent = Num(v);
        w["protection.usePetHgp"] = v => PlayerConfig.Profile.Protection.UsePetHgp = Bool(v);
        w["protection.minPetHgpPercent"] = v => PlayerConfig.Profile.Protection.MinPetHgpPercent = Num(v);
        w["protection.useAbnormalStatePotion"] = v => PlayerConfig.Profile.Protection.UseAbnormalStatePotion = Bool(v);
        w["protection.autoReviveAttackPet"] = v => PlayerConfig.Profile.Protection.AutoReviveAttackPet = Bool(v);
        w["protection.autoSummonAttackPet"] = v => PlayerConfig.Profile.Protection.AutoSummonAttackPet = Bool(v);
        w["protection.checkDead"] = v => PlayerConfig.Profile.Protection.CheckDead = Bool(v);
        w["protection.deadTimeoutSeconds"] = v => PlayerConfig.Profile.Protection.DeadTimeoutSeconds = Num(v);
        w["protection.stopBotOnReturnToTown"] = v => PlayerConfig.Profile.Protection.StopBotOnReturnToTown = Bool(v);
        w["protection.checkNoArrows"] = v => PlayerConfig.Profile.Protection.CheckNoArrows = Bool(v);
        w["protection.checkInventoryFull"] = v => PlayerConfig.Profile.Protection.CheckInventoryFull = Bool(v);
        w["protection.returnOnFullPetInventory"] = v => PlayerConfig.Profile.Protection.ReturnOnFullPetInventory = Bool(v);
        w["protection.checkNoHpPotions"] = v => PlayerConfig.Profile.Protection.CheckNoHpPotions = Bool(v);
        w["protection.minHpPotionsLeft"] = v => PlayerConfig.Profile.Protection.MinHpPotionsLeft = Num(v);
        w["protection.checkNoMpPotions"] = v => PlayerConfig.Profile.Protection.CheckNoMpPotions = Bool(v);
        w["protection.minMpPotionsLeft"] = v => PlayerConfig.Profile.Protection.MinMpPotionsLeft = Num(v);
        w["protection.checkDurability"] = v => PlayerConfig.Profile.Protection.CheckDurability = Bool(v);
        w["protection.checkLevelUp"] = v => PlayerConfig.Profile.Protection.CheckLevelUp = Bool(v);
        w["protection.checkShardFatigue"] = v => PlayerConfig.Profile.Protection.CheckShardFatigue = Bool(v);
        w["protection.shardFatigueMinToDc"] = v => PlayerConfig.Profile.Protection.ShardFatigueMinToDc = Num(v);
        w["protection.autoIncreaseInt"] = v => PlayerConfig.Profile.Protection.AutoIncreaseInt = Bool(v);
        w["protection.pointsToInt"] = v => PlayerConfig.Profile.Protection.PointsToInt = Num(v);
        w["protection.autoIncreaseStr"] = v => PlayerConfig.Profile.Protection.AutoIncreaseStr = Bool(v);
        w["protection.pointsToStr"] = v => PlayerConfig.Profile.Protection.PointsToStr = Num(v);
        w["protection.increaseWhenBotStopped"] = v => PlayerConfig.Profile.Protection.IncreaseWhenBotStopped = Bool(v);

        // Party
        w["party.expAutoShare"] = v => PlayerConfig.Profile.Party.ExpAutoShare = Bool(v);
        w["party.itemAutoShare"] = v => PlayerConfig.Profile.Party.ItemAutoShare = Bool(v);
        w["party.allowInvitations"] = v => PlayerConfig.Profile.Party.AllowInvitations = Bool(v);
        w["party.acceptAll"] = v => PlayerConfig.Profile.Party.AcceptAll = Bool(v);
        w["party.acceptFromListOnly"] = v => PlayerConfig.Profile.Party.AcceptFromListOnly = Bool(v);
        w["party.inviteAll"] = v => PlayerConfig.Profile.Party.InviteAll = Bool(v);
        w["party.inviteFromListOnly"] = v => PlayerConfig.Profile.Party.InviteFromListOnly = Bool(v);
        w["party.acceptOnlyAtTrainingPlace"] = v => PlayerConfig.Profile.Party.AcceptOnlyAtTrainingPlace = Bool(v);
        w["party.acceptIfBotStopped"] = v => PlayerConfig.Profile.Party.AcceptIfBotStopped = Bool(v);
        w["party.alwaysFollowPartyMaster"] = v => PlayerConfig.Profile.Party.AlwaysFollowPartyMaster = Bool(v);
        w["party.leaveIfMasterNotPresent"] = v => PlayerConfig.Profile.Party.LeaveIfMasterNotPresent = Bool(v);
        w["party.masterCharacterName"] = v => PlayerConfig.Profile.Party.MasterCharacterName = Str(v);
        w["party.listenCommandsFromMaster"] = v => PlayerConfig.Profile.Party.ListenCommandsFromMaster = Bool(v);
        w["party.listenCommandsOnlyFromList"] = v => PlayerConfig.Profile.Party.ListenCommandsOnlyFromList = Bool(v);
        w["party.autoJoinByName"] = v => PlayerConfig.Profile.Party.AutoJoinByName = Bool(v);
        w["party.autoJoinTargetName"] = v => PlayerConfig.Profile.Party.AutoJoinTargetName = Str(v);
        w["party.autoJoinByTitle"] = v => PlayerConfig.Profile.Party.AutoJoinByTitle = Bool(v);
        w["party.autoJoinTargetTitle"] = v => PlayerConfig.Profile.Party.AutoJoinTargetTitle = Str(v);
        w["party.autoPartyList"] = v => PlayerConfig.Profile.Party.AutoPartyList = StrList(v);
        w["party.commandAllowedPlayers"] = v => PlayerConfig.Profile.Party.CommandAllowedPlayers = StrList(v);
        w["party.hideLowerSkills"] = v => PlayerConfig.Profile.Party.Buffing.HideLowerSkills = Bool(v);
        w["party.matching"] = v => WriteMatching(v);
        w["party.buffGroups"] = v => WriteBuffGroups(v);

        // Inventory
        w["inventory.autoSort"] = v => PlayerConfig.Profile.Inventory.AutoSort = Bool(v);
        w["inventory.itemsAtTrainplace"] = v => PlayerConfig.Profile.Inventory.ItemsAtTrainplace = StrList(v);
        w["inventory.autoUseAccordingToPurpose"] = v => PlayerConfig.Profile.Inventory.AutoUseAccordingToPurpose = StrList(v);

        // Shopping
        w["shopping.enabled"] = v => PlayerConfig.Profile.Shopping.Enabled = Bool(v);
        w["shopping.repairGear"] = v => PlayerConfig.Profile.Shopping.RepairGear = Bool(v);
        w["shopping.sellPetItems"] = v => PlayerConfig.Profile.Shopping.SellPetItems = Bool(v);
        w["shopping.storePetItems"] = v => PlayerConfig.Profile.Shopping.StorePetItems = Bool(v);
        w["shopping.pickupList"] = v => PlayerConfig.Profile.Shopping.PickupList = StrList(v);
        w["shopping.sellList"] = v => PlayerConfig.Profile.Shopping.SellList = StrList(v);
        w["shopping.storeList"] = v => PlayerConfig.Profile.Shopping.StoreList = StrList(v);

        // Pickup
        w["pickup.useAbilityPet"] = v => PlayerConfig.Profile.Pickup.UseAbilityPet = Bool(v);
        w["pickup.justPickMyItems"] = v => PlayerConfig.Profile.Pickup.JustPickMyItems = Bool(v);
        w["pickup.pickupInBerzerk"] = v => PlayerConfig.Profile.Pickup.PickupInBerzerk = Bool(v);
        w["pickup.pickupWhileBotting"] = v => PlayerConfig.Profile.Pickup.PickupWhileBotting = Bool(v);
        w["pickup.pickupGold"] = v => PlayerConfig.Profile.Pickup.PickupGold = Bool(v);
        w["pickup.pickupBlueItems"] = v => PlayerConfig.Profile.Pickup.PickupBlueItems = Bool(v);
        w["pickup.pickupQuestItems"] = v => PlayerConfig.Profile.Pickup.PickupQuestItems = Bool(v);
        w["pickup.pickupRareItems"] = v => PlayerConfig.Profile.Pickup.PickupRareItems = Bool(v);
        w["pickup.pickupAnyEquips"] = v => PlayerConfig.Profile.Pickup.PickupAnyEquips = Bool(v);
        w["pickup.pickupEverything"] = v => PlayerConfig.Profile.Pickup.PickupEverything = Bool(v);

        // Map
        w["map.enableCollisionDetection"] = v => GlobalConfig.Profile.EnableCollisionDetection = Bool(v);
        w["map.autoSelectUniqueOnMap"] = v => PlayerConfig.Profile.AutoSelectUniqueOnMap = Bool(v);

        // Statistics
        w["statistics.spPerHour"] = v => PlayerConfig.Profile.Statistics.SPPerHour = Bool(v);
        w["statistics.itemsPerHour"] = v => PlayerConfig.Profile.Statistics.ItemsPerHour = Bool(v);
        w["statistics.killsPerHour"] = v => PlayerConfig.Profile.Statistics.KillsPerHour = Bool(v);
        w["statistics.goldPerHour"] = v => PlayerConfig.Profile.Statistics.GoldPerHour = Bool(v);
        w["statistics.expPerHour"] = v => PlayerConfig.Profile.Statistics.EXPPerHour = Bool(v);
        w["statistics.spGained"] = v => PlayerConfig.Profile.Statistics.SPGained = Bool(v);
        w["statistics.itemsPicked"] = v => PlayerConfig.Profile.Statistics.ItemsPicked = Bool(v);
        w["statistics.levelUps"] = v => PlayerConfig.Profile.Statistics.LevelUps = Bool(v);
        w["statistics.kills"] = v => PlayerConfig.Profile.Statistics.Kills = Bool(v);
        w["statistics.goldGained"] = v => PlayerConfig.Profile.Statistics.GoldGained = Bool(v);
        w["statistics.expGained"] = v => PlayerConfig.Profile.Statistics.EXPGained = Bool(v);
        w["statistics.deaths"] = v => PlayerConfig.Profile.Statistics.Deaths = Bool(v);
        w["statistics.bottingTime"] = v => PlayerConfig.Profile.Statistics.BottingTime = Bool(v);

        // Log
        w["log.enableLog"] = v => GlobalConfig.Profile.Bot.EnableLog = Bool(v);

        return w;

        void WriteBehavior(JsonNode value)
        {
            if (value is not JsonObject behaviors) return;
            var avoidance = PlayerConfig.Profile.Avoidance;
            var avoid = new List<MonsterRarity>();
            var prefer = new List<MonsterRarity>();
            var berserk = new List<MonsterRarity>();
            foreach (var (type, behavior) in behaviors)
            {
                var rarity = MonsterTypeToRarity(type);
                var action = Str(behavior);
                if (action == "avoid") avoid.Add(rarity);
                else if (action == "prefer") prefer.Add(rarity);
                else if (action == "berserk") berserk.Add(rarity);
            }
            avoidance.AvoidMonsters = avoid;
            avoidance.PreferMonsters = prefer;
            avoidance.BerserkMonsters = berserk;
        }

        void WriteAreas(JsonNode value)
        {
            // Whole-list replacement from the dashboard.
            if (value is not JsonArray areas) return;
            var t = PlayerConfig.Profile.Training;
            var kept = t.Areas;
            t.Areas = new List<TrainingAreaConfig>();
            foreach (var node in areas)
            {
                if (node is not JsonObject a) continue;
                t.Areas.Add(new TrainingAreaConfig
                {
                    Name = (string)a["name"] ?? string.Empty,
                    Region = (ushort)(Num(a["region"])),
                    X = (float)NumF(a["x"]),
                    Y = (float)NumF(a["y"]),
                    Radius = (int)Num(a["radius"]),
                    IsActive = false,
                });
            }
        }

        void WriteActiveArea(string name)
        {
            if (string.IsNullOrEmpty(name)) return;
            var t = PlayerConfig.Profile.Training;
            for (var i = 0; i < t.Areas.Count; i++)
                t.Areas[i].IsActive = t.Areas[i].Name == name;
            t.Index = t.Areas.FindIndex(a => a.IsActive);
        }

        void WriteAttackSkills(JsonNode value)
        {
            if (value is not JsonObject skills) return;
            var s = PlayerConfig.Profile.Skills;
            var dict = new Dictionary<int, List<uint>>();
            foreach (var (type, list) in skills)
            {
                var rarity = MonsterTypeToRarity(type);
                dict[(int)rarity] = SkillIds(list);
            }
            s.AttackSkillsByRarity = dict;
        }

        void WriteMatching(JsonNode value)
        {
            if (value is not JsonObject m) return;
            var player = PlayerConfig.Profile.Party;
            player.Matching.Title = Str(m["title"]);
            player.Matching.AutoReform = Bool(m["autoReform"]);
            player.Matching.AutoAccept = Bool(m["autoAccept"]);
            player.Matching.LevelFrom = (byte)Num(m["levelFrom"]);
            player.Matching.LevelTo = (byte)Num(m["levelTo"]);
            var purpose = Str(m["purpose"]);
            if (Enum.TryParse<PartyPurpose>(purpose, true, out var p)) player.Matching.Purpose = p;
        }

        void WriteBuffGroups(JsonNode value)
        {
            if (value is not JsonArray groups) return;
            var names = groups.Select(g => g is JsonObject o ? Str(o["name"]) : "")
                               .Where(n => !string.IsNullOrWhiteSpace(n)).ToList();
            if (!names.Contains("Default")) names.Insert(0, "Default");
            PlayerConfig.Profile.Party.Buffing.Groups = names;
        }
    }

    private static readonly Dictionary<string, Action<JsonNode>> WritersDict = BuildWriters();

    private static readonly Dictionary<string, Action<JsonNode>> Writers = WritersDict;

    private static IEnumerable<AlarmField> AlarmFieldPairs()
    {
        // The pairs below are the shape the reader reads; they stay in sync by hand.
        return new AlarmField[]
        {
            new AlarmField("general", v => PlayerConfig.Profile.Alarms.PlayGeneral = v, p => PlayerConfig.Profile.Alarms.AlarmPathGeneral = p),
            new AlarmField("uniqueInRange", v => PlayerConfig.Profile.Alarms.PlayAlarmUniqueInRange = v, p => PlayerConfig.Profile.Alarms.AlarmPathUniqueInRange = p),
            new AlarmField("tigerGirl", v => PlayerConfig.Profile.Alarms.PlayTigerGirl = v, p => PlayerConfig.Profile.Alarms.AlarmPathTigerGirl = p),
            new AlarmField("cerberus", v => PlayerConfig.Profile.Alarms.PlayCerberus = v, p => PlayerConfig.Profile.Alarms.AlarmPathCerberus = p),
            new AlarmField("captainIvy", v => PlayerConfig.Profile.Alarms.PlayCaptainIvy = v, p => PlayerConfig.Profile.Alarms.AlarmPathCaptainIvy = p),
            new AlarmField("uruchi", v => PlayerConfig.Profile.Alarms.PlayUruchi = v, p => PlayerConfig.Profile.Alarms.AlarmPathUruchi = p),
            new AlarmField("isyutaru", v => PlayerConfig.Profile.Alarms.PlayIsyutaru = v, p => PlayerConfig.Profile.Alarms.AlarmPathIsyutaru = p),
            new AlarmField("lordYarkan", v => PlayerConfig.Profile.Alarms.PlayLordYarkan = v, p => PlayerConfig.Profile.Alarms.AlarmPathLordYarkan = p),
            new AlarmField("demonShaitan", v => PlayerConfig.Profile.Alarms.PlayDemonShaitan = v, p => PlayerConfig.Profile.Alarms.AlarmPathDemonShaitan = p),
        };
    }

    private class AlarmField
    {
        public string Id;
        public Action<bool> SetPlay;
        public Action<string> SetPath;

        public AlarmField(string id, Action<bool> setPlay, Action<string> setPath)
        {
            Id = id;
            SetPlay = setPlay;
            SetPath = setPath;
        }
    }

}
