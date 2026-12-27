using System;
using System.Collections.Generic;
using System.Linq;
using RSBot.Core;
using RSBot.Core.Event;
using RSBot.Core.Components;
using RSBot.Core.Extensions;
using RSBot.Core.Network;
using RSBot.Core.Objects;
using RSBot.Core.Objects.Spawn;
using RSBot.WebBridge.Interop;
using Action = System.Action;

namespace RSBot.WebBridge.Services;

/// <summary>The last entries of something, oldest first, with ids that stay unique when the bot restarts.</summary>
internal sealed class History<T>
{
    // The hub skips ids it already has, and it outlives the bot.
    private static readonly string Session = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds().ToString("x");

    private readonly LinkedList<T> _entries = new();
    private readonly int _capacity;
    private int _lastId;

    public History(int capacity) => _capacity = capacity;

    public void Add(Func<string, T> create)
    {
        lock (_entries)
        {
            _entries.AddLast(create($"{Session}-{++_lastId}"));
            if (_entries.Count > _capacity)
                _entries.RemoveFirst();
        }
    }

    public List<T> Last(int count)
    {
        lock (_entries)
            return _entries.Skip(Math.Max(0, _entries.Count - count)).ToList();
    }
}

internal sealed record LogLine(string Id, long Time, string Level, string Message);

internal sealed record ChatLine(string Id, long Time, string Channel, string Sender, string Text, string To);

/// <summary>Listens to the bot for everything it only says once.</summary>
internal sealed class Feeds
{
    private readonly History<LogLine> _log = new(500);
    private readonly History<ChatLine> _chat = new(300);

    public Feeds()
    {
        EventManager.SubscribeEvent("OnAddLog", new Action<string, LogLevel>(OnAddLog));
        EventManager.SubscribeEvent("OnChangeStatusText", new Action<string>(text => Activity = text ?? ""));
        EventManager.SubscribeEvent("OnStartBot", new Action(() => RunningSince = Now));
        EventManager.SubscribeEvent("OnStopBot", new Action(() => RunningSince = null));
        EventManager.SubscribeEvent("OnMessageReceived", new Action<string, string, ChatType>(OnMessage));
        UniqueNotices.Received += text => Say("unique", "", text);
    }

    public static long Now => DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();

    /// <summary>The text in the bot's status bar.</summary>
    public string Activity { get; private set; } = "";

    /// <summary>Null while the bot is stopped.</summary>
    public long? RunningSince { get; private set; }

    public Statistics Statistics { get; } = new();

    public PythonLog Python { get; } = new();

    public IReadOnlyList<LogLine> Log(int count) => _log.Last(count);

    public IReadOnlyList<ChatLine> Chat => _chat.Last(300);

    /// <summary>Something the bridge itself has to say.</summary>
    public void Warn(string message) => _log.Add(id => new LogLine(id, Now, "warning", $"[WebBridge] {message}"));

    /// <summary>The hub's name for a chat channel.</summary>
    public static string ChannelName(ChatType type) =>
        type switch
        {
            ChatType.Private => "private",
            ChatType.Party => "party",
            ChatType.Guild => "guild",
            ChatType.Union => "union",
            ChatType.Academy => "academy",
            ChatType.Global or ChatType.Notice => "global",
            ChatType.Stall => "stall",
            _ => "all",
        };

    private readonly Dictionary<string, long> _said = new();

    public void Say(string channel, string sender, string text, string to = null)
    {
        if (string.IsNullOrWhiteSpace(text))
            return;
        var now = Now;
        var key = $"{channel}\n{sender}\n{to}\n{text}";
        lock (_said)
        {
            // The bot's own chat event and the chat packet both arrive for the
            // same line, so a line that was just added is not added again.
            if (_said.TryGetValue(key, out var at) && now - at < 2000)
                return;
            _said[key] = now;
            if (_said.Count > 400)
            {
                foreach (var old in _said.Where(pair => now - pair.Value > 10_000).Select(pair => pair.Key).ToList())
                    _said.Remove(old);
            }
        }
        _chat.Add(id => new ChatLine(id, now, channel, sender, text, to));
    }

    private void OnAddLog(string message, LogLevel level)
    {
        // The same switch that turns off the bot's own Log tab.
        if (string.IsNullOrWhiteSpace(message) || !GlobalConfig.Profile.Bot.EnableLog)
            return;
        var name = level switch
        {
            LogLevel.Debug => "debug",
            LogLevel.Warning => "warning",
            LogLevel.Error or LogLevel.Fatal => "error",
            _ => "notify",
        };
        _log.Add(id => new LogLine(id, Now, name, message));
    }

    private void OnMessage(string message, string sender, ChatType type) => Say(ChannelName(type), sender, message);
}

/// <summary>
///     Reads the game's chat packets directly. The bot's own chat handler drops
///     the "All" lines of players it cannot see on the map, and those are most
///     of the chat, so the hub would show an almost empty channel.
/// </summary>
internal sealed class ChatPackets : IPacketHandler
{
    private readonly Feeds _feeds;

    public ChatPackets(Feeds feeds) => _feeds = feeds;

    public ushort Opcode => 0x3026;

    public PacketDestination Destination => PacketDestination.Client;

    public void Invoke(Packet packet)
    {
        try
        {
            var type = (ChatType)packet.ReadByte();
            switch (type)
            {
                case ChatType.All:
                case ChatType.AllGM:
                    var senderId = packet.ReadUInt();
                    _feeds.Say("all", SenderName(senderId), packet.ReadConditonalString());
                    break;
                case ChatType.Notice:
                    _feeds.Say("global", "Notice", packet.ReadConditonalString());
                    break;
                case ChatType.Npc:
                    break;
                default:
                    var sender = packet.ReadString();
                    _feeds.Say(Feeds.ChannelName(type), sender, packet.ReadConditonalString());
                    break;
            }
        }
        catch
        {
            // A packet this plugin can't read is the bot's business, not the hub's.
        }
    }

    private static string SenderName(uint id)
    {
        var player = Game.Player;
        if (player != null && player.UniqueId == id)
            return player.Name;
        return SpawnManager.TryGetEntity<SpawnedPlayer>(id, out var sender) ? sender.Name : "";
    }
}

/// <summary>What the bot's Statistics tab shows. That tab only counts while it is open, so this keeps its own.</summary>
internal sealed class Statistics
{
    private const int WindowSeconds = 60;
    private const int TrendEvery = 10;
    private const int TrendPoints = 60;

    private static readonly string[] Rates = ["exp", "gold", "kills", "items", "sp"];

    private readonly object _lock = new();
    private readonly Dictionary<string, Queue<double>> _samples = new();
    private readonly Dictionary<string, List<double>> _trends = new();
    private Dictionary<string, double> _totals;
    private Dictionary<string, double> _lastTotals;
    private string _character;
    private int _level;
    private double _experience;
    private double _gold;
    private double _skillPoints;
    private long _lastTick;
    private int _ticks;

    public Statistics()
    {
        Clear();
        EventManager.SubscribeEvent("OnClock", new Action(Sample));
        EventManager.SubscribeEvent("OnKillEnemy", new Action(() => Count("kills")));
        EventManager.SubscribeEvent("OnPickupItem", new Action<InventoryItem>(_ => Count("items")));
        EventManager.SubscribeEvent("OnPartyPickItem", new Action<InventoryItem>(_ => Count("items")));
        EventManager.SubscribeEvent(
            "OnPlayerDied",
            new Action(() =>
            {
                if (Kernel.Bot.Running)
                    Count("deaths");
            })
        );
    }

    /// <summary>How far into its level the character is, in percent.</summary>
    public static double ExperiencePercent
    {
        get
        {
            var needed = Game.ReferenceManager?.GetRefLevel(Game.Player.Level)?.Exp_C ?? 0;
            return needed > 0 ? Game.Player.Experience / (double)needed * 100 : 0;
        }
    }

    public void Reset()
    {
        lock (_lock)
            Clear();
    }

    public object Read()
    {
        lock (_lock)
        {
            double Rate(string name) => _samples[name].Sum() / WindowSeconds * 3600;
            return new
            {
                Values = new
                {
                    ExpPerHour = Math.Round(Rate("exp"), 2),
                    GoldPerHour = Math.Round(Rate("gold")),
                    KillsPerHour = Math.Round(Rate("kills")),
                    ItemsPerHour = Math.Round(Rate("items")),
                    SpPerHour = Math.Round(Rate("sp")),
                    BottingTime = Math.Round(_totals["seconds"]),
                    Deaths = _totals["deaths"],
                    ExpGained = Math.Round(_totals["exp"], 2),
                    GoldGained = _totals["gold"],
                    Kills = _totals["kills"],
                    LevelUps = _totals["levels"],
                    ItemsPicked = _totals["items"],
                    SpGained = _totals["sp"],
                },
                History = Rates.ToDictionary(name => name + "PerHour", name => _trends[name].ToList()),
            };
        }
    }

    private void Clear()
    {
        _totals = new[] { "exp", "gold", "kills", "items", "sp", "deaths", "levels", "seconds" }.ToDictionary(
            name => name,
            _ => 0d
        );
        _lastTotals = new Dictionary<string, double>(_totals);
        foreach (var name in Rates)
        {
            _samples[name] = new Queue<double>();
            _trends[name] = new List<double>();
        }
        _ticks = 0;
    }

    private void Count(string name)
    {
        lock (_lock)
            _totals[name]++;
    }

    /// <summary>Once a second. Skipped while the game is loading, so a teleport doesn't look like a loss.</summary>
    private void Sample()
    {
        lock (_lock)
        {
            var now = Environment.TickCount64;
            var elapsed = _lastTick == 0 ? 0 : (now - _lastTick) / 1000d;
            _lastTick = now;
            var player = Game.Player;
            if (!Game.Ready || player == null)
                return;

            if (player.Name != _character)
            {
                // Another character starts its own count.
                Clear();
                _character = player.Name;
            }
            else
            {
                var experience = ExperiencePercent;
                var levels = player.Level - _level;
                _totals["exp"] += experience - _experience + levels * 100;
                _totals["levels"] += levels;
                _totals["gold"] += player.Gold - _gold;
                _totals["sp"] += player.SkillPoints - _skillPoints;
                if (Kernel.Bot.Running)
                    _totals["seconds"] += elapsed;
            }
            _level = player.Level;
            _experience = ExperiencePercent;
            _gold = player.Gold;
            _skillPoints = player.SkillPoints;

            _ticks++;
            foreach (var name in Rates)
            {
                var samples = _samples[name];
                samples.Enqueue(_totals[name] - _lastTotals[name]);
                if (samples.Count > WindowSeconds)
                    samples.Dequeue();
                if (_ticks % TrendEvery != 0)
                    continue;
                _trends[name].Add(Math.Round(samples.Sum() / WindowSeconds * 3600, 2));
                if (_trends[name].Count > TrendPoints)
                    _trends[name].RemoveAt(0);
            }
            _lastTotals = new Dictionary<string, double>(_totals);
        }
    }
}

/// <summary>What the Python plugins print.</summary>
internal sealed class PythonLog
{
    private readonly History<string> _lines = new(200);
    private object _manager;

    public IReadOnlyList<string> Lines => _lines.Last(200);

    /// <summary>The bot loads that plugin after this one, so this waits until it's there.</summary>
    public object Manager
    {
        get
        {
            if (_manager != null)
                return _manager;
            var plugin = Upstream.PythonPlugin.Exists ? Upstream.PythonPlugin.Get() : null;
            _manager = plugin == null ? null : Upstream.PythonManager.Get(plugin);
            if (_manager != null)
                Upstream.PythonLog.Listen(_manager, new Action<string>(line => _lines.Add(_ => line)));
            return _manager;
        }
    }
}

/// <summary>Unique monsters that appear or die. The bot writes these straight into its Chat tab.</summary>
public sealed class UniqueNotices : IPacketHandler
{
    internal static event Action<string> Received;

    public ushort Opcode => 0x300C;

    public PacketDestination Destination => PacketDestination.Client;

    public void Invoke(Packet packet)
    {
        var type = packet.ReadByte();
        if (type != 5 && type != 6)
            return;
        if (Game.ClientType > GameClientType.Thailand)
            packet.ReadByte();
        var name = Game.ReferenceManager.GetRefObjChar(packet.ReadUInt())?.GetRealName();
        if (name == null)
            return;

        var killer = type == 6 ? packet.ReadString() : null;
        Received?.Invoke(
            killer == null ? $"{name} has appeared."
            : killer == "???" ? $"{name} has disappeared."
            : $"{killer} has killed {name}."
        );
    }
}

/// <summary>The line in front of a full server, as the gateway reports it.</summary>
internal static class ServerQueue
{
    private static readonly object Lock = new();
    private static int _waiting;
    private static int _averageMs;
    private static long _since;

    internal static void Start(int waiting, int averageMs)
    {
        lock (Lock)
            (_waiting, _averageMs, _since) = (waiting, averageMs, Feeds.Now);
    }

    internal static void Move(int waiting, int averageMs)
    {
        lock (Lock)
            (_waiting, _averageMs) = (waiting, averageMs);
    }

    /// <summary>Null when the bot isn't waiting in one.</summary>
    public static object Read()
    {
        if (!Upstream.QueuePending.Get<bool>())
            return null;
        var server = Upstream.JoiningServer.Get();
        lock (Lock)
            return new
            {
                Server = server == null ? "" : Upstream.ServerName.Get<string>(server) ?? "",
                Waiting = _waiting,
                SecondsWaited = _since == 0 ? 0 : (Feeds.Now - _since) / 1000,
                AverageSeconds = _averageMs / 1000,
            };
    }
}

public sealed class QueueStartHandler : IPacketHandler
{
    private const byte Queued = 26;

    public ushort Opcode => 0xA102;

    public PacketDestination Destination => PacketDestination.Client;

    public void Invoke(Packet packet)
    {
        if (packet.ReadByte() != 1 && packet.ReadByte() == Queued)
            ServerQueue.Start(packet.ReadUShort(), packet.ReadInt());
    }
}

public sealed class QueueUpdateHandler : IPacketHandler
{
    public ushort Opcode => 0x210E;

    public PacketDestination Destination => PacketDestination.Client;

    public void Invoke(Packet packet)
    {
        if (packet.ReadByte() != 1)
            return;
        packet.ReadUShort(); // Where the line ends.
        var averageMs = packet.ReadInt();
        ServerQueue.Move(packet.ReadUShort(), averageMs);
    }
}
