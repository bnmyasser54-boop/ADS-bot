using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Json.Nodes;
using RSBot.Core;
using RSBot.Core.Config.PlayerConfigProfile;
using RSBot.Core.GlobalConfigProfile;
using RSBot.Core.Objects;
using RSBot.Core.Objects.Party;
using RSBot.Core.PlayerConfigProfile;
using RSBot.WebBridge.Interop;
using RSBot.WebBridge.Protocol;

namespace RSBot.WebBridge.Services;

/// <summary>
///     The bot's settings the way the hub edits them: sections of camelCase keys,
///     see src/lib/bridge/config.ts. Every setting is declared once with how it is
///     read and written, so the two can't drift apart.
/// </summary>
internal sealed class BotSettings
{
    /// <summary>The bot numbers attack skills in this order.</summary>
    private static readonly (string Name, MonsterRarity[] Rarities)[] MonsterTypes =
    [
        ("general", [MonsterRarity.General]),
        ("champion", [MonsterRarity.Champion]),
        ("giant", [MonsterRarity.Giant]),
        ("generalParty", [MonsterRarity.GeneralParty]),
        ("championParty", [MonsterRarity.ChampionParty]),
        ("giantParty", [MonsterRarity.GiantParty]),
        ("elite", [MonsterRarity.Elite]),
        ("strong", [MonsterRarity.EliteStrong]),
        // The bot keeps both kinds of unique as one combined value.
        ("unique", [MonsterRarity.Unique | MonsterRarity.Unique2, MonsterRarity.Unique, MonsterRarity.Unique2]),
        ("event", [MonsterRarity.Event]),
    ];

    /// <summary>Hub name of each alarm, and what its properties are called in AlarmConfig.</summary>
    private static readonly (string Name, string Play, string Path)[] Alarms =
    [
        ("general", nameof(AlarmConfig.PlayGeneral), nameof(AlarmConfig.AlarmPathGeneral)),
        ("uniqueInRange", nameof(AlarmConfig.PlayAlarmUniqueInRange), nameof(AlarmConfig.AlarmPathUniqueInRange)),
        ("tigerGirl", nameof(AlarmConfig.PlayTigerGirl), nameof(AlarmConfig.AlarmPathTigerGirl)),
        ("cerberus", nameof(AlarmConfig.PlayCerberus), nameof(AlarmConfig.AlarmPathCerberus)),
        ("captainIvy", nameof(AlarmConfig.PlayCaptainIvy), nameof(AlarmConfig.AlarmPathCaptainIvy)),
        ("uruchi", nameof(AlarmConfig.PlayUruchi), nameof(AlarmConfig.AlarmPathUruchi)),
        ("isyutaru", nameof(AlarmConfig.PlayIsyutaru), nameof(AlarmConfig.AlarmPathIsyutaru)),
        ("lordYarkan", nameof(AlarmConfig.PlayLordYarkan), nameof(AlarmConfig.AlarmPathLordYarkan)),
        ("demonShaitan", nameof(AlarmConfig.PlayDemonShaitan), nameof(AlarmConfig.AlarmPathDemonShaitan)),
    ];

    private readonly List<Setting> _settings = new();
    private readonly HashSet<string> _reported = new();
    private readonly object _lock = new();
    private readonly Action<string> _warn;

    public BotSettings(Action<string> warn)
    {
        _warn = warn;
        DeclareGeneral();
        DeclareAlarms();
        DeclareTraining();
        DeclareSkills();
        DeclareProtection();
        DeclareParty();
        DeclareItems();
        DeclareMapAndStatistics();
    }

    private sealed record Setting(string Section, string Key, Func<object> Read, Action<JsonNode> Write)
    {
        public string Path => $"{Section}.{Key}";

        /// <summary>The rest belong to the character that is in the game.</summary>
        public bool IsGlobal => Section is "general" or "log";
    }

    /// <summary>Until a character is loaded, the bot only has empty settings for one.</summary>
    public static bool HasCharacter => Game.Player != null;

    /// <summary>All settings there are. Character settings are left out while there is no character.</summary>
    public JsonObject Read()
    {
        lock (_lock)
        {
            var json = new JsonObject();
            foreach (var setting in _settings.Where(setting => setting.IsGlobal || HasCharacter))
            {
                var section = json[setting.Section] as JsonObject;
                if (section == null)
                    json[setting.Section] = section = new JsonObject();
                try
                {
                    section[setting.Key] = Json.Of(setting.Read());
                }
                catch (Exception ex)
                {
                    // Left out, so the hub locks this page and the others still work.
                    if (_reported.Add(setting.Path))
                        _warn($"Couldn't read {setting.Path}: {ex.Message}");
                }
            }
            return json;
        }
    }

    /// <summary>Applies all of the changes and saves them, or none of them.</summary>
    public Reply Update(JsonObject change)
    {
        lock (_lock)
        {
            var before = new List<(Setting Setting, JsonNode Value)>();
            var current = string.Empty;
            try
            {
                foreach (var (setting, value) in Resolve(change))
                {
                    current = setting.Path;
                    before.Add((setting, Json.Of(setting.Read())));
                    setting.Write(value);
                }
            }
            catch (Exception ex)
            {
                before.Reverse();
                foreach (var (setting, value) in before)
                    setting.Write(value);
                return Reply.Failed(ex is BridgeException ? ex.Message : $"{current}: {ex.Message}");
            }

            var changed = before.Select(entry => entry.Setting).ToList();
            if (changed.Any(setting => !setting.IsGlobal))
                PlayerConfig.Save();
            if (changed.Any(setting => setting.IsGlobal || setting.Section == "map"))
                GlobalConfig.Save();

            SettingsSync.Apply(changed.Select(setting => setting.Path).ToHashSet(), _warn);
            return Reply.Done(
                changed.Any(setting => setting.Path == "general.silkroadExecutable")
                    ? "Restart OasisBot to use the new client."
                    : ""
            );
        }
    }

    /// <summary>In the order they are declared, whatever order they were sent in.</summary>
    private IEnumerable<(Setting, JsonNode)> Resolve(JsonObject change)
    {
        var wanted = new Dictionary<string, JsonNode>();
        foreach (var (section, fields) in change)
        foreach (var (key, value) in Json.Object(fields))
            wanted[$"{section}.{key}"] = value;

        var found = _settings.Where(setting => wanted.ContainsKey(setting.Path)).ToList();
        var unknown = wanted.Keys.Except(found.Select(setting => setting.Path)).FirstOrDefault();
        if (unknown != null)
            throw new BridgeException($"This version of the WebBridge plugin doesn't know the setting {unknown}.");
        if (!HasCharacter && found.Any(setting => !setting.IsGlobal))
            throw new BridgeException("No character is in game. The bot keeps this setting per character.");
        return found.Select(setting => (setting, wanted[setting.Path])).ToList();
    }

    /* -------------------------------------------------------- declarations */

    private void Add(string section, string key, Func<object> read, Action<JsonNode> write) =>
        _settings.Add(new Setting(section, key, read, write));

    /// <summary>
    ///     Properties of a config class that need no translation. The hub's name is
    ///     the camelCase one, or whatever follows a colon.
    /// </summary>
    private void Map<T>(string section, Func<T> owner, params string[] properties)
    {
        foreach (var entry in properties)
        {
            var parts = entry.Split(':');
            var property =
                typeof(T).GetProperty(parts[0]) ?? throw new MissingMemberException(typeof(T).Name, parts[0]);
            object empty = property.PropertyType == typeof(List<string>) ? Array.Empty<string>() : string.Empty;
            Add(
                section,
                parts.Length > 1 ? parts[1] : char.ToLowerInvariant(entry[0]) + entry[1..],
                () => property.GetValue(owner()) ?? empty,
                value => property.SetValue(owner(), Json.To(value, property.PropertyType))
            );
        }
    }

    /// <summary>
    ///     Numbers that turned nullable in one OasisBot version or another. Naming
    ///     such a property in the code ties the plugin to the version it was built
    ///     with, and every other bot then answers "method not found".
    /// </summary>
    private void MapNumbers<T>(string section, Func<T> owner, object empty, params string[] properties)
    {
        foreach (var name in properties)
        {
            var property = typeof(T).GetProperty(name) ?? throw new MissingMemberException(typeof(T).Name, name);
            var number = Nullable.GetUnderlyingType(property.PropertyType) ?? property.PropertyType;
            Add(
                section,
                char.ToLowerInvariant(name[0]) + name[1..],
                () => property.GetValue(owner()) ?? empty,
                value => property.SetValue(owner(), Json.To(value, number))
            );
        }
    }

    private static BotConfig Bot => GlobalConfig.Profile.Bot;

    private void DeclareGeneral()
    {
        Add(
            "general",
            "silkroadExecutable",
            () =>
                Path.Combine(
                    GlobalConfig.Profile.SilkroadDirectory ?? "",
                    GlobalConfig.Profile.SilkroadExecutable ?? ""
                ),
            value =>
            {
                var path = Json.Text(value).Trim().Trim('"');
                GlobalConfig.Profile.SilkroadDirectory = Path.GetDirectoryName(path) ?? "";
                GlobalConfig.Profile.SilkroadExecutable = Path.GetFileName(path);
            }
        );
        Add(
            "general",
            "clientType",
            () => Bot.ClientType.ToString(),
            value =>
            {
                var type = (GameClientType)Json.To(value, typeof(GameClientType));
                if (type != Bot.ClientType && HasCharacter)
                    throw new BridgeException("The client type can't change while a character is in game.");
                Bot.ClientType = type;
                Game.ClientType = type;
            }
        );
        Map(
            "general",
            () => Bot,
            nameof(BotConfig.StayConnected),
            nameof(BotConfig.EnableAutomatedLogin),
            nameof(BotConfig.AutoLoginAccountUsername)
        );
        // The bot's window goes by the first of these, while its own checkbox only sets the second.
        Add(
            "general",
            "trayWhenMinimize",
            () => GlobalConfig.Profile.TrayWhenMinimize,
            value =>
            {
                GlobalConfig.Profile.TrayWhenMinimize = Json.Bool(value);
                Bot.TrayWhenMinimize = GlobalConfig.Profile.TrayWhenMinimize;
            }
        );
        // The bot keeps the character with the account it belongs to.
        Add(
            "general",
            "autoLoginCharacter",
            () => GameAccounts.SelectedCharacter(Bot.AutoLoginAccountUsername),
            value => GameAccounts.SelectCharacter(Bot.AutoLoginAccountUsername, Json.Text(value))
        );
        Map(
            "general",
            () => Bot,
            nameof(BotConfig.EnableStaticCaptcha),
            nameof(BotConfig.StaticCaptcha),
            nameof(BotConfig.EnableLoginDelay),
            nameof(BotConfig.LoginDelay),
            nameof(BotConfig.EnableWaitAfterDC) + ":enableWaitAfterDc",
            nameof(BotConfig.WaitAfterDC) + ":waitAfterDc",
            nameof(BotConfig.StartBot),
            nameof(BotConfig.UseReturnScroll),
            nameof(BotConfig.CharacterAutoSelect)
        );
        Add(
            "general",
            "characterAutoSelectHigher",
            () => Bot.CharacterAutoSelectHigher,
            value =>
            {
                Bot.CharacterAutoSelectHigher = Json.Bool(value);
                Bot.CharacterAutoSelectFirst = !Bot.CharacterAutoSelectHigher;
            }
        );
        Map(
            "general",
            () => Bot,
            nameof(BotConfig.HideOnStartClient),
            nameof(BotConfig.AutoHidePendingWindow),
            nameof(BotConfig.PendingEnableQueueLogs),
            nameof(BotConfig.EnableQueueNotification),
            nameof(BotConfig.QueueLeft)
        );
        Map("log", () => Bot, nameof(BotConfig.EnableLog));
    }

    private void DeclareAlarms()
    {
        static AlarmConfig Owner() => PlayerConfig.Profile.Alarms;
        static object Get(string property) => typeof(AlarmConfig).GetProperty(property)!.GetValue(Owner());
        static void Set(string property, object value) =>
            typeof(AlarmConfig).GetProperty(property)!.SetValue(Owner(), value);

        Map("alarms", Owner, nameof(AlarmConfig.RegexGeneral));
        Add(
            "alarms",
            "sounds",
            () => Alarms.ToDictionary(alarm => alarm.Name, alarm => new { Play = Get(alarm.Play), Path = Get(alarm.Path) ?? "" }),
            value =>
            {
                var sounds = Json.Object(value);
                foreach (var (name, play, path) in Alarms.Where(alarm => sounds.ContainsKey(alarm.Name)))
                {
                    Set(play, Json.Bool(sounds[name]["play"]));
                    Set(path, Json.Text(sounds[name]["path"]));
                }
            }
        );
    }

    private void DeclareTraining()
    {
        static TrainingConfig Owner() => PlayerConfig.Profile.Training;

        Add("training", "areas", TrainingAreas.Read, TrainingAreas.Write);
        Add("training", "activeArea", () => TrainingAreas.ActiveId, value => TrainingAreas.Activate(Json.Text(value)));
        // Two settings in the bot, and always each other's opposite.
        Add(
            "training",
            "walkAround",
            () => Owner().WalkAround,
            value =>
            {
                Owner().WalkAround = Json.Bool(value);
                Owner().ReturnToCenter = !Owner().WalkAround;
            }
        );
        Add("training", "behavior", ReadBehavior, WriteBehavior);
        Map(
            "training",
            Owner,
            nameof(TrainingConfig.WalkbackFile),
            nameof(TrainingConfig.UseMount),
            nameof(TrainingConfig.CastBuffs),
            nameof(TrainingConfig.UseSpeedDrug),
            nameof(TrainingConfig.UseReverseScroll),
            nameof(TrainingConfig.BerserkWhenFull),
            nameof(TrainingConfig.BerserkOnMonsterAmount),
            nameof(TrainingConfig.MinBerserkMonsterAmount),
            nameof(TrainingConfig.BerserkAvoidance),
            nameof(TrainingConfig.BerserkOnMonsterRarity),
            nameof(TrainingConfig.IgnoreDimensionPillar),
            nameof(TrainingConfig.AttackWeakerFirst),
            nameof(TrainingConfig.DontFollowMobs)
        );
    }

    private static object ReadBehavior()
    {
        var avoidance = PlayerConfig.Profile.Avoidance;
        return MonsterTypes.ToDictionary(type => type.Name, type => Behavior(type.Rarities));

        string Behavior(MonsterRarity[] rarities) =>
            (avoidance.AvoidMonsters ?? []).Any(rarities.Contains) ? "avoid"
            : (avoidance.PreferMonsters ?? []).Any(rarities.Contains) ? "prefer"
            : (avoidance.BerserkMonsters ?? []).Any(rarities.Contains) ? "berserk"
            : "none";
    }

    private static void WriteBehavior(JsonNode value)
    {
        var avoidance = PlayerConfig.Profile.Avoidance;
        var lists = new Dictionary<string, List<MonsterRarity>>
        {
            ["avoid"] = (avoidance.AvoidMonsters ?? []).ToList(),
            ["prefer"] = (avoidance.PreferMonsters ?? []).ToList(),
            ["berserk"] = (avoidance.BerserkMonsters ?? []).ToList(),
        };

        var behaviors = Json.Object(value);
        foreach (var (name, rarities) in MonsterTypes.Where(type => behaviors.ContainsKey(type.Name)))
        {
            var behavior = Json.Text(behaviors[name]);
            if (behavior != "none" && !lists.ContainsKey(behavior))
                throw new FormatException($"\"{behavior}\" isn't one of the choices");
            foreach (var list in lists.Values)
                list.RemoveAll(rarities.Contains);
            if (behavior != "none")
                lists[behavior].Add(rarities[0]);
        }

        avoidance.AvoidMonsters = lists["avoid"];
        avoidance.PreferMonsters = lists["prefer"];
        avoidance.BerserkMonsters = lists["berserk"];
    }

    private void DeclareSkills()
    {
        static SkillConfig Owner() => PlayerConfig.Profile.Skills;

        Add(
            "skills",
            "attackSkills",
            () =>
                MonsterTypes
                    .Select((type, index) => (type.Name, Ids: Owner().AttackSkillsByRarity?.GetValueOrDefault(index)))
                    .ToDictionary(type => type.Name, type => type.Ids ?? []),
            value =>
            {
                var skills = Json.Object(value);
                Owner().AttackSkillsByRarity ??= new Dictionary<int, List<uint>>();
                for (var index = 0; index < MonsterTypes.Length; index++)
                    if (skills.ContainsKey(MonsterTypes[index].Name))
                        Owner().AttackSkillsByRarity[index] = Json.Ids(skills[MonsterTypes[index].Name]);
            }
        );
        Add("skills", "buffSkills", () => Owner().BuffSkills ?? [], value => Owner().BuffSkills = Json.Ids(value));
        Map(
            "skills",
            Owner,
            nameof(SkillConfig.ImbueSkillId),
            nameof(SkillConfig.DoNotAttack),
            nameof(SkillConfig.UseSkillsInOrder),
            nameof(SkillConfig.AcceptResurrection),
            nameof(SkillConfig.ResurrectPartyMembers)
        );
        Add(
            "skills",
            "resurrectionSkillId",
            () => Owner().ResurrectionSkillId,
            value =>
            {
                var id = Json.Id(value);
                // The bot leaves these out of its own list and would clear the setting again.
                if (id != Owner().ResurrectionSkillId && Game.Player.Skills.GetSkillInfoById(id)?.IsLowLevel() == true)
                    throw new BridgeException("The bot doesn't resurrect with a skill that is this far below its mastery.");
                Owner().ResurrectionSkillId = id;
            }
        );
        // What the bot uses for characters saved without these two.
        MapNumbers("skills", Owner, 120, nameof(SkillConfig.ResDelaySeconds));
        MapNumbers("skills", Owner, 100, nameof(SkillConfig.ResRadius));
        Map(
            "skills",
            Owner,
            nameof(SkillConfig.CastBuffsInTowns),
            nameof(SkillConfig.CastBuffsDuringWalkBack),
            nameof(SkillConfig.CastBuffsBetweenAttacks),
            nameof(SkillConfig.AutoLearnMastery),
            nameof(SkillConfig.SelectedMastery),
            nameof(SkillConfig.MasteryGap),
            nameof(SkillConfig.LearnMasteryWhenBotStopped),
            nameof(SkillConfig.WarlockMode),
            nameof(SkillConfig.UseDefaultAttack),
            nameof(SkillConfig.UseTeleportSkill),
            nameof(SkillConfig.TeleportSkillId),
            nameof(SkillConfig.ShowAttacks),
            nameof(SkillConfig.ShowBuffs),
            nameof(SkillConfig.HideLowerLevelSkills)
        );
    }

    private void DeclareProtection()
    {
        static ProtectionConfig Owner() => PlayerConfig.Profile.Protection;

        MapNumbers(
            "protection",
            Owner,
            0,
            nameof(ProtectionConfig.HpSkillId),
            nameof(ProtectionConfig.MpSkillId),
            nameof(ProtectionConfig.BadStatusSkillId)
        );
        Map(
            "protection",
            Owner,
            nameof(ProtectionConfig.UseHpPotions),
            nameof(ProtectionConfig.MinHpPotionPercent),
            nameof(ProtectionConfig.UseMpPotions),
            nameof(ProtectionConfig.MinMpPotionPercent),
            nameof(ProtectionConfig.UseVigorHp),
            nameof(ProtectionConfig.MinPlayerHpVigorPercent),
            nameof(ProtectionConfig.UseVigorMp),
            nameof(ProtectionConfig.MinPlayerMpVigorPercent),
            nameof(ProtectionConfig.UseSkillHp),
            nameof(ProtectionConfig.MinSkillHpPercent),
            nameof(ProtectionConfig.UseSkillMp),
            nameof(ProtectionConfig.MinSkillMpPercent),
            nameof(ProtectionConfig.UseUniversalPills),
            nameof(ProtectionConfig.UseBadStatusSkill),
            nameof(ProtectionConfig.UsePetHp),
            nameof(ProtectionConfig.MinPetHpPercent),
            nameof(ProtectionConfig.UsePetHgp),
            nameof(ProtectionConfig.MinPetHgpPercent),
            nameof(ProtectionConfig.UseAbnormalStatePotion),
            nameof(ProtectionConfig.AutoReviveAttackPet),
            nameof(ProtectionConfig.AutoSummonAttackPet),
            nameof(ProtectionConfig.CheckDead),
            nameof(ProtectionConfig.DeadTimeoutSeconds),
            nameof(ProtectionConfig.StopBotOnReturnToTown),
            nameof(ProtectionConfig.CheckNoArrows),
            nameof(ProtectionConfig.CheckInventoryFull),
            nameof(ProtectionConfig.ReturnOnFullPetInventory),
            nameof(ProtectionConfig.CheckNoHpPotions),
            nameof(ProtectionConfig.MinHpPotionsLeft),
            nameof(ProtectionConfig.CheckNoMpPotions),
            nameof(ProtectionConfig.MinMpPotionsLeft),
            nameof(ProtectionConfig.CheckDurability),
            nameof(ProtectionConfig.CheckLevelUp),
            nameof(ProtectionConfig.CheckShardFatigue),
            nameof(ProtectionConfig.ShardFatigueMinToDc),
            nameof(ProtectionConfig.AutoIncreaseInt),
            nameof(ProtectionConfig.AutoIncreaseStr),
            nameof(ProtectionConfig.IncreaseWhenBotStopped)
        );
        // A level gives 3 points, so more for one leaves less for the other.
        Add(
            "protection",
            "pointsToInt",
            () => Owner().PointsToInt,
            value =>
            {
                Owner().PointsToInt = Math.Clamp(Json.Int(value), 0, 3);
                Owner().PointsToStr = Math.Min(Owner().PointsToStr, 3 - Owner().PointsToInt);
            }
        );
        Add(
            "protection",
            "pointsToStr",
            () => Owner().PointsToStr,
            value =>
            {
                Owner().PointsToStr = Math.Clamp(Json.Int(value), 0, 3);
                Owner().PointsToInt = Math.Min(Owner().PointsToInt, 3 - Owner().PointsToStr);
            }
        );
    }

    private void DeclareParty()
    {
        static PartyConfig Owner() => PlayerConfig.Profile.Party;

        Map(
            "party",
            Owner,
            nameof(PartyConfig.ExpAutoShare),
            nameof(PartyConfig.ItemAutoShare),
            nameof(PartyConfig.AllowInvitations),
            nameof(PartyConfig.AcceptAll),
            nameof(PartyConfig.AcceptFromListOnly),
            nameof(PartyConfig.InviteAll),
            nameof(PartyConfig.InviteFromListOnly),
            nameof(PartyConfig.AcceptOnlyAtTrainingPlace),
            nameof(PartyConfig.AcceptIfBotStopped),
            nameof(PartyConfig.AutoPartyList),
            nameof(PartyConfig.AlwaysFollowPartyMaster),
            nameof(PartyConfig.LeaveIfMasterNotPresent),
            nameof(PartyConfig.MasterCharacterName),
            nameof(PartyConfig.ListenCommandsFromMaster),
            nameof(PartyConfig.ListenCommandsOnlyFromList),
            nameof(PartyConfig.CommandAllowedPlayers),
            nameof(PartyConfig.AutoJoinByName),
            nameof(PartyConfig.AutoJoinTargetName),
            nameof(PartyConfig.AutoJoinByTitle),
            nameof(PartyConfig.AutoJoinTargetTitle)
        );
        Add(
            "party",
            "matching",
            () =>
                new
                {
                    Purpose = Owner().Matching.Purpose.ToString(),
                    Title = Owner().Matching.Title ?? "",
                    Owner().Matching.LevelFrom,
                    Owner().Matching.LevelTo,
                    Owner().Matching.AutoReform,
                    Owner().Matching.AutoAccept,
                },
            value =>
            {
                var matching = Json.Object(value);
                var from = (byte)Json.To(matching["levelFrom"], typeof(byte));
                var to = (byte)Json.To(matching["levelTo"], typeof(byte));
                Owner().Matching.Purpose = (PartyPurpose)Json.To(matching["purpose"], typeof(PartyPurpose));
                Owner().Matching.Title = Json.Text(matching["title"]);
                Owner().Matching.LevelFrom = Math.Min(from, to);
                Owner().Matching.LevelTo = Math.Max(from, to);
                Owner().Matching.AutoReform = Json.Bool(matching["autoReform"]);
                Owner().Matching.AutoAccept = Json.Bool(matching["autoAccept"]);
            }
        );
        Add("party", "buffGroups", ReadBuffGroups, WriteBuffGroups);
        Map("party", () => Owner().Buffing, nameof(PartyBuffingConfig.HideLowerSkills));
    }

    /// <summary>The bot keeps all members of all groups in one line of text.</summary>
    private static List<BuffingPartyMember> BuffedMembers() =>
        (PlayerConfig.Profile.Party.Buffing.Members ?? "")
            .Split(';', StringSplitOptions.RemoveEmptyEntries)
            .Where(row => row.Split(':').Length == 3)
            .Select(row => new BuffingPartyMember(row))
            .ToList();

    private static object ReadBuffGroups()
    {
        var members = BuffedMembers();
        var groups = PlayerConfig.Profile.Party.Buffing.Groups;
        return (groups is { Count: > 0 } ? groups : ["Default"])
            .Select(group => new
            {
                Name = group,
                Members = members
                    .Where(member => member.Group == group)
                    .Select(member => new
                    {
                        member.Name,
                        // Only known while they are in the party. 0 when they aren't.
                        Level = Game.Party?.GetMemberByName(member.Name)?.Level ?? 0,
                        member.Buffs,
                    }),
            })
            .ToList();
    }

    private static void WriteBuffGroups(JsonNode value)
    {
        // ":" and ";" separate the parts of the bot's own format.
        static string Name(JsonNode node)
        {
            var name = Json.Text(node).Trim();
            return name.Length > 0 && name.IndexOfAny([':', ';']) < 0
                ? name
                : throw new FormatException($"\"{name}\" can't be used as a name");
        }

        var groups = Json.Items(value).Select(Json.Object).ToList();
        var names = groups.Select(group => Name(group["name"])).Distinct().ToList();
        if (names.Count == 0)
            names.Add("Default");
        var members = groups.SelectMany(group =>
            Json.Items(group["members"])
                .Select(Json.Object)
                .Select(member =>
                    new BuffingPartyMember
                    {
                        Name = Name(member["name"]),
                        Group = Name(group["name"]),
                        Buffs = Json.Ids(member["buffs"]),
                    }.Serialize()
                )
        );

        var buffing = PlayerConfig.Profile.Party.Buffing;
        buffing.Members = string.Concat(members);
        buffing.Groups = names;
        if (!names.Contains(buffing.SelectedGroup))
            buffing.SelectedGroup = names[0];
    }

    private void DeclareItems()
    {
        Map(
            "inventory",
            () => PlayerConfig.Profile.Inventory,
            nameof(InventoryConfig.AutoSort),
            nameof(InventoryConfig.ItemsAtTrainplace),
            nameof(InventoryConfig.AutoUseAccordingToPurpose)
        );

        static TownConfig Town() => PlayerConfig.Profile.Shopping;
        Map(
            "shopping",
            Town,
            nameof(TownConfig.Enabled),
            nameof(TownConfig.RepairGear),
            nameof(TownConfig.SellPetItems),
            nameof(TownConfig.StorePetItems),
            nameof(TownConfig.SellList),
            nameof(TownConfig.StoreList)
        );
        Add("shopping", "lists", ShoppingLists.Read, ShoppingLists.Write);
        // One list in the bot, where each row also says whether the pet leaves it alone.
        Add("shopping", "pickupList", () => PickupRules.Codes(false), PickupRules.WriteCodes);
        Add("shopping", "pickupOnlyCharacter", () => PickupRules.Codes(true), PickupRules.WriteOnlyCharacter);

        static PickupConfig Pickup() => PlayerConfig.Profile.Pickup;
        Map(
            "pickup",
            Pickup,
            nameof(PickupConfig.UseAbilityPet),
            nameof(PickupConfig.JustPickMyItems),
            nameof(PickupConfig.PickupInBerzerk)
        );
        Add(
            "pickup",
            "pickupWhileBotting",
            () => Pickup().PickupWhileBotting,
            value =>
            {
                Pickup().PickupWhileBotting = Json.Bool(value);
                Pickup().PickupWhileAttacking = Pickup().PickupWhileBotting;
            }
        );
        Map(
            "pickup",
            Pickup,
            nameof(PickupConfig.PickupGold),
            nameof(PickupConfig.PickupBlueItems),
            nameof(PickupConfig.PickupQuestItems),
            nameof(PickupConfig.PickupRareItems),
            nameof(PickupConfig.PickupAnyEquips),
            nameof(PickupConfig.PickupEverything)
        );
    }

    private void DeclareMapAndStatistics()
    {
        Map("map", () => GlobalConfig.Profile, nameof(GlobalConfig.GlobalConfigProfile.EnableCollisionDetection));
        Map("map", () => PlayerConfig.Profile, nameof(PlayerConfig.PlayerConfigProfile.AutoSelectUniqueOnMap));
        Map(
            "statistics",
            () => PlayerConfig.Profile.Statistics,
            nameof(StatisticsConfig.EXPPerHour) + ":expPerHour",
            nameof(StatisticsConfig.GoldPerHour),
            nameof(StatisticsConfig.KillsPerHour),
            nameof(StatisticsConfig.ItemsPerHour),
            nameof(StatisticsConfig.SPPerHour) + ":spPerHour",
            nameof(StatisticsConfig.BottingTime),
            nameof(StatisticsConfig.Deaths),
            nameof(StatisticsConfig.EXPGained) + ":expGained",
            nameof(StatisticsConfig.GoldGained),
            nameof(StatisticsConfig.Kills),
            nameof(StatisticsConfig.LevelUps),
            nameof(StatisticsConfig.ItemsPicked),
            nameof(StatisticsConfig.SPGained) + ":spGained"
        );
    }
}
