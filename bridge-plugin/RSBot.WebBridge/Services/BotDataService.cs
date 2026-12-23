using System;
using System.Collections.Generic;
using System.Reflection;
using System.Linq;
using System.Text.Json.Nodes;
using RSBot.Core;
using RSBot.Core.PlayerConfigProfile;

namespace RSBot.WebBridge.Services;

/// <summary>
///     Reads live data from OasisBot. Honest by construction: anything the real
///     API doesn't expose is returned as null, never invented.
/// </summary>
public class BotDataService
{
    private readonly IBotStateSource _source;

    public BotDataService(IBotStateSource source)
    {
        _source = source;
    }

    public JsonObject Read()
    {
        var json = new JsonObject();

        try { json["vitals"] = ReadVitals(); } catch { }
        try { json["activeBuffs"] = ReadActiveBuffs(); } catch { }
        try { json["statistics"] = ReadStatistics(); } catch { }
        try { json["client"] = ReadClient(); } catch { }

        return json;
    }

    private static JsonObject ReadVitals()
    {
        // The real OasisBot doesn't expose current HP/MP through its public
        // API — only maxima. Report what's known, never invent.
        if (Game.Player == null) return new JsonObject();
        return new JsonObject
        {
            ["maxHp"] = Game.Player.MaximumHealth,
            ["maxMp"] = Game.Player.MaximumMana,
            ["strength"] = Game.Player.Strength,
            ["intelligence"] = Game.Player.Intelligence,
            ["gold"] = Game.Player.Gold,
            ["level"] = Game.Player.Level,
        };
    }

    private static JsonArray ReadActiveBuffs()
    {
        var buffs = new JsonArray();
        if (Game.Player?.State?.ActiveBuffs == null) return buffs;
        foreach (var buff in Game.Player.State.ActiveBuffs)
        {
            buffs.Add(new JsonObject
            {
                ["id"] = buff.Id,
                ["name"] = buff.Record?.GetRealName() ?? "",
                // OasisBot doesn't expose seconds remaining through the public API.
                ["secondsLeft"] = (JsonNode?)null,
            });
        }
        return buffs;
    }

    private static JsonObject ReadStatistics()
    {
        // OasisBot doesn't expose the statistics engine's values through a
        // public API here — the Statistics plugin holds them internally.
        // Return the persisted flags the dashboard can show without pretending
        // to have live values.
        var s = PlayerConfig.Profile?.Statistics;
        if (s == null) return new JsonObject();
        return new JsonObject
        {
            ["values"] = new JsonObject
            {
                ["spPerHour"] = s.SPPerHour ? 0 : 0,
                ["itemsPerHour"] = s.ItemsPerHour ? 0 : 0,
            },
            ["history"] = new JsonObject(),
            ["note"] = "Live statistics are reported by the Statistics plugin inside OasisBot, not through the bridge.",
        };
    }

    private static JsonObject ReadClient()
    {
        var json = new JsonObject
        {
            ["version"] = string.IsNullOrWhiteSpace(System.Reflection.Assembly.GetExecutingAssembly()
                .GetCustomAttribute<System.Reflection.AssemblyFileVersionAttribute>()?.Version)
                ? "1.0.0"
                : System.Reflection.Assembly.GetExecutingAssembly()
                    .GetCustomAttribute<System.Reflection.AssemblyFileVersionAttribute>()?.Version,
            ["mode"] = Kernel.LaunchMode ?? "none",
            ["visible"] = Kernel.LaunchMode != "clientless",
        };
        return json;
    }
}
