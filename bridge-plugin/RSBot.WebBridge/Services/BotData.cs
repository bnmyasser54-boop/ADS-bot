using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json.Nodes;
using RSBot.Core;
using RSBot.Core.Client;
using RSBot.Core.Components;
using RSBot.Core.Objects;
using RSBot.Core.Objects.Party;
using RSBot.Core.Objects.Skill;
using RSBot.Core.Objects.Spawn;
using RSBot.NavMeshApi.Terrain;
using RSBot.WebBridge.Interop;
using RSBot.WebBridge.Protocol;

namespace RSBot.WebBridge.Services;

/// <summary>
///     Everything the hub's pages show that isn't a setting, see
///     src/lib/bridge/data.ts. A topic that can't be read is left out and noted
///     in the log once.
/// </summary>
internal sealed class BotData
{
    private readonly Feeds _feeds;
    private readonly PartyMatching _matching;
    private readonly GameClient _client;
    private readonly HashSet<string> _reported = new();

    // These come from the game's files, so they only change with the client.
    private ReferenceManager _reference;
    private JsonNode _shops;
    private JsonNode _navMesh;
    private object _navMeshTerrain;

    public BotData(Feeds feeds, PartyMatching matching, GameClient client)
    {
        _feeds = feeds;
        _matching = matching;
        _client = client;
    }

    public JsonObject Read()
    {
        var json = new JsonObject();

        void Topic(string name, Func<object> read)
        {
            try
            {
                var value = read();
                json[name] = value as JsonNode ?? Json.Of(value);
            }
            catch (Exception ex)
            {
                lock (_reported)
                    if (_reported.Add(name))
                        _feeds.Warn($"Couldn't read {name}: {ex.Message}");
            }
        }

        Topic("client", _client.Read);
        Topic("accounts", GameAccounts.Read);
        Topic("queue", ServerQueue.Read);
        Topic("plugins", () => PythonPlugins.Read(_feeds.Python));
        Topic("pluginLog", () => _feeds.Python.Lines);
        Topic("chat", () => _feeds.Chat);
        Topic("statistics", _feeds.Statistics.Read);

        var player = Game.Player;
        if (player == null || Game.ReferenceManager == null)
            return json;

        Topic("vitals", () => Vitals(player));
        Topic("skills", () => Skills(player));
        Topic("masteries", () => Masteries(player));
        Topic("activeBuffs", () => ActiveBuffs(player));
        Topic("party", Party);
        Topic("partyMatching", _matching.Read);
        Topic("partyBuffs", () => PartyBuffs(player));
        Topic("containers", () => Containers(player));
        Topic("reversePlaces", () => ReversePlaces().Select(place => place.Name).ToList());
        Topic("shops", Shops);
        Topic("entities", () => Entities(player));
        Topic("walkScript", WalkScript);
        Topic("navMesh", () => NavMesh(player));
        return json;
    }

    private static object Place(Position position) =>
        new { X = Json.Coordinate(position.X), Y = Json.Coordinate(position.Y) };

    private static object Vitals(Player player) =>
        new
        {
            Hp = player.Health,
            MaxHp = player.MaximumHealth,
            Mp = player.Mana,
            MaxMp = player.MaximumMana,
            Exp = Math.Round(Statistics.ExperiencePercent, 2),
            player.Strength,
            player.Intelligence,
            player.StatPoints,
            player.SkillPoints,
            player.Gold,
        };

    /* -------------------------------------------------------------- skills */

    /// <summary>Skills the character can use, with the ones its items add.</summary>
    public static IEnumerable<(SkillInfo Skill, bool FromItem)> UsableSkills(Player player)
    {
        var own = player.Skills.KnownSkills.ToArray().Where(skill =>
            skill.Enabled && skill.Record != null && skill.Record.ReqCommon_Mastery1 != 1000
        );
        player.TryGetAbilitySkills(out var fromItems);
        return own.Select(skill => (skill, false))
            .Concat((fromItems ?? []).Where(skill => skill.Record != null).Select(skill => (skill, true)))
            .Where(entry => !entry.Item1.IsPassive);
    }

    private static object Skills(Player player) =>
        UsableSkills(player)
            .GroupBy(entry => entry.Skill.Id)
            .Select(group => group.First())
            .Select(entry =>
            {
                var record = entry.Skill.Record;
                return new
                {
                    entry.Skill.Id,
                    Name = record.GetRealName(),
                    Level = record.Basic_Level,
                    Mastery = entry.FromItem
                        ? "Ability"
                        : Game.ReferenceManager.GetRefSkillMastery((uint)record.ReqCommon_Mastery1)?.Name ?? "",
                    Kind = Kind(entry.Skill),
                    // The bot only accepts these for its healing and curing skills.
                    Self = !record.Target_Required || record.TargetGroup_Self,
                    Outdated = entry.Skill.IsLowLevel(),
                };
            })
            .ToList();

    /// <summary>The same tests the bot uses to fill its own lists.</summary>
    private static string Kind(SkillInfo skill)
    {
        var record = skill.Record;
        if (skill.IsImbue)
            return "imbue";
        if (skill.IsAttack)
            return "attack";
        if (record.GroupID == 659 || (record.TargetEtc_SelectDeadBody && !record.TargetGroup_Enemy_M))
            return "resurrection";
        if (record.Action_ActionDuration == 0 && record.Params.Count > 2 && record.Params[2] == 500)
            return "teleport";
        // Debuffs go with the attacks, which is where the bot lets them be used.
        return record.TargetGroup_Enemy_M ? "attack" : "buff";
    }

    private static object Masteries(Player player) =>
        player
            .Skills.Masteries.ToArray()
            .Where(mastery => mastery.Record != null)
            .Select(mastery => new
            {
                Code = mastery.Record.NameCode,
                mastery.Record.Name,
                mastery.Level,
            })
            .ToList();

    private static object ActiveBuffs(Player player) =>
        player
            .State.ActiveBuffs.ToArray()
            .Select(buff => new { buff.Id, Name = buff.Record?.GetRealName() })
            .Concat(
                player.State.ActiveItemPerks.Values.ToArray().Select(perk => new { Id = perk.ItemId, Name = perk.Item?.GetRealName() })
            )
            .Where(buff => !string.IsNullOrEmpty(buff.Name))
            .GroupBy(buff => buff.Id)
            .Select(group => group.First())
            .ToList();

    private static readonly string[] BuffsForOthers =
    [
        "SKILL_EU_BARD_SPEEDUPA_MSPEED_A", // Moving March
        "SKILL_EU_BARD_SPEEDUPA_MSPEED_B", // Swing March
        "SKILL_EU_CLERIC_SAINTA_ABNORMAL_B", // Holy Spell
        "SKILL_EU_CLERIC_SAINTA_ABNORMAL_B_1", // God's Spell
    ];

    private static object PartyBuffs(Player player) =>
        player
            .Skills.KnownSkills.ToArray()
            .Where(skill =>
                skill.Enabled
                && skill.Record != null
                && !skill.IsPassive
                && (
                    (skill.Record.TargetGroup_Party && !skill.Record.TargetEtc_SelectDeadBody)
                    || BuffsForOthers.Contains(skill.Record.Basic_Group)
                )
            )
            .Select(skill =>
            {
                // The game keeps how many people can have it three values after this marker.
                var marker = skill.Record.Params.FindIndex(value => value == 1819175795);
                return new
                {
                    skill.Id,
                    Name = skill.Record.GetRealName(),
                    Limit = marker >= 0 && marker + 3 < skill.Record.Params.Count ? skill.Record.Params[marker + 3] : 0,
                    Outdated = skill.IsLowLevel(),
                };
            })
            .ToList();

    /* --------------------------------------------------------------- party */

    private static PartyMember[] Members()
    {
        var members = Game.Party?.Members;
        if (members == null)
            return [];
        lock (members)
            return members.ToArray();
    }

    private static object Party()
    {
        var members = Members();
        if (members.Length == 0)
            return null;
        var settings = Game.Party.Settings ?? new PartySettings();
        return new
        {
            Leader = Game.Party.Leader?.Name ?? "",
            Members = members.Select(member => new
            {
                member.Name,
                member.Level,
                Guild = member.Guild ?? "",
                Masteries = string.Join(
                    ", ",
                    new[] { member.MasteryId1, member.MasteryId2 }
                        .Select(id => Game.ReferenceManager.GetRefSkillMastery(id)?.Name)
                        .Where(name => !string.IsNullOrEmpty(name))
                ),
                Location = BotStatus.RegionName(member.Position.Region),
            }),
            ExpAutoShare = settings.ExperienceAutoShare,
            settings.ItemAutoShare,
            AllowInvitations = settings.AllowInvitation,
        };
    }

    /* --------------------------------------------------------------- items */

    private static readonly GameClientType[] WithRelics =
    [
        GameClientType.Global,
        GameClientType.Korean,
        GameClientType.VTC_Game,
        GameClientType.RuSro,
        GameClientType.Turkey,
        GameClientType.Taiwan,
        GameClientType.Japanese,
    ];

    private static object Containers(Player player) =>
        new
        {
            Inventory = Container(player.Inventory?.GetNormalPartItems(), player.Inventory?.NormalPartSize),
            Equipment = Container(
                player.Inventory?.GetEquippedPartItems(),
                WithRelics.Contains(Game.ClientType) ? 17 : 13
            ),
            JobEquipment = Container(player.Job2, player.Job2?.Capacity),
            Avatars = Container(player.Avatars, player.Avatars?.Capacity),
            GrabPet = Container(player.AbilityPet?.Inventory, player.AbilityPet?.Inventory?.Capacity),
            FellowPet = Container(player.Fellow?.Inventory, player.Fellow?.Inventory?.Capacity),
            JobTransport = Container(player.JobTransport?.Inventory, player.JobTransport?.Inventory?.Capacity),
            Specialty = Container(player.Job2SpecialtyBag, player.Job2SpecialtyBag?.Capacity),
            Storage = Container(player.Storage, player.Storage?.Capacity),
            GuildStorage = Container(player.GuildStorage, player.GuildStorage?.Capacity),
        };

    private static object Container(IEnumerable<InventoryItem> items, int? capacity) =>
        items == null || capacity == null
            ? null
            : new
            {
                Capacity = capacity.Value,
                Items = items
                    .ToArray()
                    .Where(item => item?.Record != null)
                    .OrderBy(item => item.Slot)
                    .Select(item => new
                    {
                        item.Slot,
                        Code = item.Record.CodeName,
                        Name = item.Record.GetRealName() + (item.OptLevel > 0 ? $" (+{item.OptLevel})" : ""),
                        item.Amount,
                        Rarity = item.Record.IsEquip && item.Record.GetRarityName() is { Length: > 0 } rarity
                            ? rarity
                            : "Normal",
                        Kind = Kind(item),
                        Usable = item.Record.CanUse != 0,
                        Droppable = item.Record.CanDrop != 0,
                        Reverse = GameItems.IsReverseScroll(item),
                    })
                    .ToList(),
            };

    private static string Kind(InventoryItem item)
    {
        var record = item.Record;
        if (record.IsEquip)
            return record.IsWeapon || record.IsShield ? "weapon"
                : record.IsAccessory ? "accessory"
                : "armor";
        if (!record.IsStackable)
            return "other";
        return record.TypeID3 switch
        {
            1 => "potion",
            2 => "pill",
            3 => "scroll",
            4 => "ammo",
            10 or 11 => "alchemy",
            _ => "other",
        };
    }

    /// <summary>Where a reverse return scroll can go.</summary>
    public static IEnumerable<(string Name, int Id)> ReversePlaces() =>
        Game.ReferenceManager.OptionalTeleports.Values.Select(place => (BotStatus.RegionName(place.Region), place.ID))
            .DistinctBy(place => place.Item1);

    private static readonly (string Name, string Code)[] Stores =
    [
        ("potion", "POTION"),
        ("stable", "STABLE"),
        ("protector", "ARMOR"),
        ("weapon", "SMITH"),
        ("accessory", "ACCESSORY"),
    ];

    private JsonNode Shops()
    {
        var reference = Game.ReferenceManager;
        if (_shops == null || _reference != reference || reference.ShopGroups.Count == 0)
        {
            _reference = reference;
            _shops = Json.Of(Stores.ToDictionary(store => store.Name, store => Products(reference, store.Code)));
        }
        return _shops.DeepClone();
    }

    private static object Products(ReferenceManager reference, string store) =>
        reference
            .ShopGroups.Values.Where(group => group.CodeName.Contains(store) && !group.CodeName.Contains("MALL_"))
            .SelectMany(group => reference.GetRefShopGoods(group) ?? [])
            .Select(good => (Code: good.RefPackageItemCodeName, Package: reference.GetRefPackageItem(good.RefPackageItemCodeName)))
            .Where(good => good.Package != null && !good.Package.RefItemCodeName.Contains("_MALL_"))
            .Select(good => (good.Code, Item: reference.GetRefItem(good.Package.RefItemCodeName)))
            .Where(good => good.Item != null)
            // Every town sells the same things.
            .DistinctBy(good => good.Item.CodeName)
            .Select(good => new { good.Code, Name = good.Item.GetRealName(), Equipment = good.Item.IsEquip })
            .ToList();

    /* ----------------------------------------------------------------- map */

    private const int SightRange = 150;

    private static object Entities(Player player)
    {
        var here = player.Movement.Source;
        var members = Members();
        var found = new List<object>();

        void Add(string type, long id, string name, int level, Position position, bool unique = false)
        {
            if (position.DistanceTo(here) <= SightRange)
                found.Add(new { Id = id, Type = type, Name = string.IsNullOrWhiteSpace(name) ? "Unknown" : name, Level = level, Position = Place(position), Unique = unique });
        }

        foreach (var monster in Nearby<SpawnedMonster>())
            Add(
                "monster",
                monster.UniqueId,
                monster.Record?.GetRealName(),
                monster.Record?.Level ?? 0,
                monster.Movement.Source,
                monster.Rarity is MonsterRarity.Unique or MonsterRarity.Unique2
            );
        foreach (var other in Nearby<SpawnedPlayer>())
            if (members.All(member => member.Name != other.Name))
                Add("player", other.UniqueId, other.Name, 0, other.Movement.Source);
        // The server only counts members within the party, so their ids could be someone else's here.
        foreach (var member in members)
            if (member.Name != player.Name)
                Add("party", (1L << 32) + member.MemberId, member.Name, member.Level, member.Position);
        foreach (var npc in Nearby<SpawnedNpcNpc>())
            Add("npc", npc.UniqueId, npc.Record?.GetRealName(), npc.Record?.Level ?? 0, npc.Movement.Source);
        foreach (var cos in Nearby<SpawnedCos>())
            if (cos.UniqueId != player.Vehicle?.UniqueId)
                Add(
                    "cos",
                    cos.UniqueId,
                    string.IsNullOrWhiteSpace(cos.Name) ? cos.Record?.GetRealName() : cos.Name,
                    cos.Record?.Level ?? 0,
                    cos.Movement.Source
                );
        foreach (var portal in Nearby<SpawnedPortal>())
            Add("portal", portal.UniqueId, portal.Record?.GetRealName(), 0, portal.Movement.Source);
        return found;
    }

    private static T[] Nearby<T>()
        where T : SpawnedEntity => SpawnManager.TryGetEntities<T>(out var entities) ? entities.ToArray() : [];

    /// <summary>From the step the script is at to its end.</summary>
    private static object WalkScript()
    {
        if (!ScriptManager.Running || ScriptManager.Commands == null)
            return Array.Empty<object>();
        var done = ScriptManager
            .Commands.Take(Math.Max(0, ScriptManager.CurrentLineIndex))
            .Count(command => command.Trim().StartsWith("move"));
        return ScriptManager.GetWalkScript().Skip(done).Select(Place).ToList();
    }

    /// <summary>The walkable cells of the sector the character is in. Only outside, dungeons have another kind.</summary>
    private JsonNode NavMesh(Player player)
    {
        var position = player.Movement.Source;
        if (
            position.Region.IsDungeon
            || !position.TryGetNavMeshTransform(out var transform)
            || transform.NavMesh is not NavMeshTerrain terrain
        )
            return null;

        if (_navMesh == null || !ReferenceEquals(_navMeshTerrain, terrain))
        {
            var left = (position.Region.X - 135) * 192;
            var bottom = (position.Region.Y - 92) * 192;
            _navMesh = Json.Of(
                new
                {
                    Sector = $"{position.Region.X} × {position.Region.Y}",
                    Cells = terrain.Cells.Select(cell => new
                    {
                        X = left + Math.Round(cell.RectangleF.X / 10, 1),
                        Y = bottom + Math.Round(cell.RectangleF.Y / 10, 1),
                        Width = Math.Round(cell.RectangleF.Width / 10, 1),
                        Height = Math.Round(cell.RectangleF.Height / 10, 1),
                        Blocked = cell.IsBlocked,
                    }),
                }
            );
            _navMeshTerrain = terrain;
        }
        return _navMesh.DeepClone();
    }
}

/// <summary>The Python plugins the bot found in its folder.</summary>
internal static class PythonPlugins
{
    public static object Read(PythonLog log)
    {
        if (log.Manager == null)
            return Array.Empty<object>();
        return All(log)
            .Select(plugin => new
            {
                FileName = Upstream.PythonFileName.Get<string>(plugin) ?? "",
                Name = Upstream.PythonName.Get<string>(plugin) ?? "",
                Description = Upstream.PythonDescription.Get<string>(plugin) ?? "",
                Author = Upstream.PythonAuthor.Get<string>(plugin) ?? "",
                Version = Upstream.PythonVersion.Get<string>(plugin) ?? "",
                Enabled = Upstream.PythonEnabled.Get<bool>(plugin),
            })
            .ToList();
    }

    public static IEnumerable<object> All(PythonLog log) =>
        ((System.Collections.IEnumerable)Upstream.PythonPlugins.Get(Manager(log))).Cast<object>();

    public static object Manager(PythonLog log) =>
        log.Manager ?? throw new BridgeException("This OasisBot has no Python plugin support.");
}
