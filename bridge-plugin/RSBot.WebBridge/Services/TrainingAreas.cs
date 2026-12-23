using System;
using System.Collections.Generic;
using System.Linq;
using System.Runtime.CompilerServices;
using System.Text.Json.Nodes;
using RSBot.Core;
using RSBot.Core.Objects;
using RSBot.Core.PlayerConfigProfile;
using RSBot.WebBridge.Interop;
using RSBot.WebBridge.Protocol;

namespace RSBot.WebBridge.Services;

/// <summary>
///     The saved training areas. The bot stores a region and an offset inside it,
///     while the game and the hub show world coordinates, so every value is
///     converted here and nowhere else.
/// </summary>
internal static class TrainingAreas
{
    private const int MinRadius = 5;
    private const int MaxRadius = 100;

    // Two areas can have the same name, so each one gets an id for as long as the bot runs.
    private static readonly ConditionalWeakTable<TrainingAreaConfig, string> Ids = new();
    private static int _lastId;

    /// <summary>The list before the last change, so that change can be taken back.</summary>
    private static Dictionary<string, TrainingAreaConfig> _previous = new();

    private static List<TrainingAreaConfig> All => PlayerConfig.Profile.Training.Areas ??= [];

    public static TrainingAreaConfig Active => All.Find(area => area.IsActive);

    /// <summary>The bot starts a new character with an empty area that isn't anywhere yet.</summary>
    public static TrainingAreaConfig Placed => Active is { Region: not 0 } area ? area : null;

    public static string ActiveId => Active == null ? null : IdOf(Active);

    private static string IdOf(TrainingAreaConfig area) => Ids.GetValue(area, _ => $"area-{++_lastId}");

    public static Position PositionOf(TrainingAreaConfig area) => new(area.Region, area.X, area.Y, area.Z);

    public static object Read() =>
        All.Select(area =>
            {
                var position = PositionOf(area);
                return new
                {
                    Id = IdOf(area),
                    Name = string.IsNullOrWhiteSpace(area.Name) ? "Unnamed" : area.Name,
                    area.Region,
                    X = Json.Coordinate(position.X),
                    Y = Json.Coordinate(position.Y),
                    area.Radius,
                };
            })
            .ToList();

    /// <summary>Replaces the list. Areas that are only listed again keep everything the hub doesn't show.</summary>
    public static void Write(JsonNode value)
    {
        var known = All.ToDictionary(IdOf);
        var before = new Dictionary<string, TrainingAreaConfig>(known);
        var areas = new List<TrainingAreaConfig>();
        foreach (var row in Json.Items(value).Select(Json.Object))
        {
            var id = Json.Text(row["id"]);
            if (!known.Remove(id, out var area) && !_previous.TryGetValue(id, out area))
                throw new BridgeException("The training areas changed in the bot. Try that again.");

            var name = Json.Text(row["name"]).Trim();
            var region = (ushort)Json.To(row["region"], typeof(ushort));
            var x = Json.Number(row["x"]);
            var y = Json.Number(row["y"]);
            var position = PositionOf(area);
            var moved =
                region != area.Region
                || Math.Abs(x - Json.Coordinate(position.X)) > 0.05
                || Math.Abs(y - Json.Coordinate(position.Y)) > 0.05;

            // A copy, so nothing has changed yet if a later row turns out to be wrong.
            var next = new TrainingAreaConfig
            {
                Name = name.Length > 0 && name != "Unnamed" ? name : area.Name,
                Region = area.Region,
                X = area.X,
                Y = area.Y,
                Z = area.Z,
                Radius = Math.Clamp(Json.Int(row["radius"]), MinRadius, MaxRadius),
                IsActive = area.IsActive,
            };
            if (moved)
                Place(next, new Position((float)x, (float)y, region));
            Ids.Add(next, id);
            areas.Add(next);
        }

        _previous = before;
        PlayerConfig.Profile.Training.Areas = areas;
        KeepIndex();
    }

    public static void Activate(string id)
    {
        if (string.IsNullOrEmpty(id))
        {
            // Nothing to pick from. The bot can't train without an area, so it keeps one while there are any.
            if (All.Count > 0 && Active == null)
                All[0].IsActive = true;
            KeepIndex();
            return;
        }

        var chosen =
            All.Find(area => IdOf(area) == id) ?? throw new BridgeException("That training area isn't there any more.");
        foreach (var area in All)
            area.IsActive = area == chosen;
        KeepIndex();
    }

    /// <summary>Moves the active area to where the character stands, or adds the first one there.</summary>
    public static Reply MoveHere()
    {
        var area = Active;
        if (area == null)
            return CreateHere("Training area", new TrainingAreaConfig().Radius);

        Place(area, Game.Player.Movement.Source);
        return Save();
    }

    /// <summary>Adds an area where the character stands and makes it the active one.</summary>
    public static Reply CreateHere(string name, int radius)
    {
        if (string.IsNullOrWhiteSpace(name))
            throw new BridgeException("Give the area a name.");

        foreach (var other in All)
            other.IsActive = false;
        var area = new TrainingAreaConfig
        {
            Name = name.Trim(),
            Radius = Math.Clamp(radius, MinRadius, MaxRadius),
            IsActive = true,
        };
        Place(area, Game.Player.Movement.Source);
        All.Add(area);
        KeepIndex();
        return Save();
    }

    private static void Place(TrainingAreaConfig area, Position position)
    {
        area.Region = position.Region.Id;
        area.X = position.XOffset;
        area.Y = position.YOffset;
        area.Z = position.ZOffset;
    }

    private static void KeepIndex() =>
        PlayerConfig.Profile.Training.Index = Math.Max(0, All.FindIndex(area => area.IsActive));

    private static Reply Save()
    {
        PlayerConfig.Save();
        BotUi.Announce("OnSetTrainingArea");
        return Reply.Done();
    }
}
