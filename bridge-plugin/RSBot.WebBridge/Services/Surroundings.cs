using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using RSBot.Core;
using RSBot.Core.Client;
using RSBot.Core.Components;
using RSBot.Core.Objects;
using RSBot.Core.Objects.Spawn;
using RSBot.NavMeshApi.Dungeon;
using RSBot.WebBridge.Interop;
using RSBot.WebBridge.Protocol;

namespace RSBot.WebBridge.Services;

/// <summary>What is around the character, and which pictures of the game's map show it.</summary>
internal sealed class Surroundings
{
    private const int SightRange = 150;

    private readonly Feeds _feeds;
    private readonly HashSet<string> _reported = new();

    private readonly object _floorLock = new();
    private string _floor;
    private ushort _floorRegion;
    private bool _lookingForFloor;

    public Surroundings(Feeds feeds) => _feeds = feeds;

    /// <summary>The status has to arrive even when something here can't be read.</summary>
    private T Try<T>(string what, Func<T> read, T otherwise)
    {
        try
        {
            return read();
        }
        catch (Exception ex)
        {
            lock (_reported)
                if (_reported.Add(what))
                    _feeds.Warn($"Couldn't read {what}: {ex.Message}");
            return otherwise;
        }
    }

    /* ----------------------------------------------------------------- map */

    /// <summary>
    ///     How the tiles of the map the character is on are called, and the tile
    ///     that starts at 0, 0. Null while that isn't known.
    /// </summary>
    public object Map(Player player) =>
        Try(
            "the map",
            () =>
            {
                var position = player.Movement.Source;
                if (!position.Region.IsDungeon)
                    return new { Tiles = @"minimap\{x}x{y}.ddj", OriginX = 135, OriginY = 92 };
                var floor = Floor(position);
                return floor == null ? null : new { Tiles = floor + "_{x}x{y}.ddj", OriginX = 128, OriginY = 128 };
            },
            null
        );

    /// <summary>
    ///     A dungeon has a map per floor, and only its navigation mesh knows which
    ///     floor a place is on. That may have to be loaded, which the bot's windows
    ///     do on their own thread, so this answers with what the last look found.
    /// </summary>
    private string Floor(Position position)
    {
        lock (_floorLock)
        {
            if (!_lookingForFloor)
            {
                _lookingForFloor = true;
                _ = Task.Run(() =>
                {
                    var floor = Try("the dungeon's map", () => FindFloor(position), null);
                    lock (_floorLock)
                    {
                        _floor = floor;
                        _floorRegion = position.Region.Id;
                        _lookingForFloor = false;
                    }
                });
            }
            return _floorRegion == position.Region.Id ? _floor : null;
        }
    }

    private static string FindFloor(Position position)
    {
        string floor = null;
        void Look()
        {
            if (
                position.TryGetNavMeshTransform(out var transform)
                && transform.Instance is NavMeshInstBlock { Parent: NavMeshDungeon dungeon } block
                && dungeon.FloorStringIDs.TryGetValue(block.FloorIndex, out var name)
                && RegionInfoManager.GetDungeonName(position.Region) is { Length: > 0 } folder
                && !string.IsNullOrWhiteSpace(name)
            )
                floor = $@"minimap_d\{folder}\{name}";
        }
        if (!BotUi.Run(Look))
            Look();
        return floor;
    }

    /* ------------------------------------------------------------ entities */

    public object Entities(Player player) => Try("what is nearby", () => Find(player), new List<object>());

    private static List<object> Find(Player player)
    {
        var here = player.Movement.Source;
        var members = BotData.Members();
        var found = new List<object>();

        void Add(
            string type,
            long id,
            string name,
            int level,
            Position position,
            bool unique = false,
            bool selected = false,
            int? health = null
        )
        {
            if (position.DistanceTo(here) <= SightRange)
                found.Add(
                    new
                    {
                        Id = id,
                        Type = type,
                        Name = string.IsNullOrWhiteSpace(name) ? "Unknown" : name,
                        Level = level,
                        Position = new { X = Json.Coordinate(position.X), Y = Json.Coordinate(position.Y) },
                        Unique = unique,
                        Selected = selected,
                        Health = health,
                    }
                );
        }

        var target = Game.SelectedEntity?.UniqueId;
        foreach (var monster in Nearby<SpawnedMonster>())
            Add(
                "monster",
                monster.UniqueId,
                monster.Record?.GetRealName(),
                monster.Record?.Level ?? 0,
                monster.Movement.Source,
                monster.Rarity is MonsterRarity.Unique or MonsterRarity.Unique2,
                monster.UniqueId == target,
                Health(monster)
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

    /* ------------------------------------------------------------- drops */

    /// <summary>A thing lying on the ground, and when it was first seen.</summary>
    private sealed class GroundDrop
    {
        public uint Id;
        public string Name;
        public bool Gold;
        public long Amount;
        public string Rarity;
        public double X;
        public double Y;
        public long At;
    }

    /// <summary>How long a drop stays in the answer after it first appeared.</summary>
    private const long DropLifetimeMs = 20_000;

    private readonly object _dropLock = new();
    private readonly Dictionary<uint, GroundDrop> _drops = new();

    /// <summary>
    ///     Drops that appeared on the ground since the last read, and for a few
    ///     seconds after they are gone: the bot picks things up quickly, so a drop
    ///     can be gone again before the hub reads the status.
    /// </summary>
    public object Drops(Player player) => Try("what dropped", () => ReadDrops(player), new List<object>());

    private List<object> ReadDrops(Player player)
    {
        var now = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        var here = player.Movement.Source;
        lock (_dropLock)
        {
            foreach (var item in Nearby<SpawnedItem>())
            {
                var position = item.Movement.Source;
                if (position.DistanceTo(here) > SightRange)
                    continue;
                if (!_drops.TryGetValue(item.UniqueId, out var drop))
                {
                    var record = item.Record;
                    drop = new GroundDrop
                    {
                        Id = item.UniqueId,
                        Name = record?.GetRealName(true) ?? "",
                        Gold = record?.IsGold == true,
                        Amount = item.Amount,
                        Rarity = item.Rarity.ToString(),
                        At = now,
                    };
                    _drops[item.UniqueId] = drop;
                }
                drop.X = Json.Coordinate(position.X);
                drop.Y = Json.Coordinate(position.Y);
            }

            foreach (
                var gone in _drops
                    .Where(pair => now - pair.Value.At > DropLifetimeMs)
                    .Select(pair => pair.Key)
                    .ToList()
            )
                _drops.Remove(gone);

            // A long session can pile up entries; the newest are the ones that matter.
            while (_drops.Count > 60)
                _drops.Remove(_drops.OrderBy(pair => pair.Value.At).First().Key);

            return _drops
                .Values.OrderBy(drop => drop.At)
                .Select(drop => (object)new
                {
                    drop.Id,
                    drop.Name,
                    drop.Gold,
                    drop.Amount,
                    drop.Rarity,
                    Position = new { X = drop.X, Y = drop.Y },
                    drop.At,
                })
                .ToList();
        }
    }

    private static T[] Nearby<T>()
        where T : SpawnedEntity => SpawnManager.TryGetEntities<T>(out var entities) ? entities.ToArray() : [];

    /// <summary>A monster's HP in percent. Null when the game's files don't say how much it can have.</summary>
    private static int? Health(SpawnedMonster monster)
    {
        if (monster.State.LifeState == LifeState.Dead)
            return 0;
        var normal = monster.Record?.MaxHealth ?? 0;
        if (normal <= 0)
            return null;
        // The game only says how much is left once somebody touches the monster. Until
        // then the bot has the plain kind's HP, which is a fraction of what a giant has.
        if (monster.Health == normal || monster.Health >= monster.MaxHealth)
            return 100;
        return Math.Clamp((int)Math.Ceiling(100.0 * monster.Health / monster.MaxHealth), 0, 100);
    }
}
