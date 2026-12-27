using System;
using RSBot.Core;
using RSBot.Core.Components;
using RSBot.Core.Objects;
using RSBot.WebBridge.Protocol;

namespace RSBot.WebBridge.Services;

/// <summary>What the hub asks for the most, up to thirty times a second while it shows a map.</summary>
internal static class BotStatus
{
    /// <summary>The name of a region in the game's own language.</summary>
    public static string RegionName(Region region)
    {
        var name = Game.ReferenceManager?.GetTranslation(region.ToString());
        return string.IsNullOrEmpty(name) || name == region.ToString() ? $"Region {region.Id}" : name;
    }

    /// <summary>The tab the bot is set to, without the "RSBot." in front.</summary>
    public static string BotBase => (Kernel.Bot?.Botbase?.Name ?? "RSBot.Training").Replace("RSBot.", "");

    public static object Read(Feeds feeds, Surroundings surroundings)
    {
        var player = Game.Player;
        var position = player?.Movement.Source ?? default;
        var area = BotSettings.HasCharacter ? TrainingAreas.Placed : null;
        var center = area == null ? default : TrainingAreas.PositionOf(area);
        var running = Kernel.Bot?.Running == true;

        return new
        {
            Profile = ProfileManager.SelectedProfile,
            BotBase,
            Running = running,
            StartedAt = running ? feeds.RunningSince : null,
            feeds.Activity,
            Server = new { Name = Game.JoinedServer ?? "", Online = Kernel.Proxy?.IsConnectedToAgentserver == true },
            Character = player == null
                ? null
                : new
                {
                    player.Name,
                    player.Level,
                    Region = RegionName(position.Region),
                    Position = new { X = Json.Coordinate(position.X), Y = Json.Coordinate(position.Y) },
                    Map = surroundings.Map(player),
                },
            Entities = player == null ? Array.Empty<object>() : surroundings.Entities(player),
            Drops = player == null ? Array.Empty<object>() : surroundings.Drops(player),
            TrainingArea = area == null
                ? null
                : new
                {
                    X = Json.Coordinate(center.X),
                    Y = Json.Coordinate(center.Y),
                    // The bot never uses more or less than this.
                    Radius = Math.Clamp(area.Radius, 5, 100),
                },
        };
    }
}
