using System;
using System.Reflection;
using RSBot.Core;
using RSBot.Core.Components;

namespace RSBot.WebBridge.Services;

/// <summary>
///     Everything the state reader needs, taken from a source that the plugin
///     wires to the real OasisBot APIs. Tests inject a fake.
/// </summary>
public interface IBotStateSource
{
    bool GameReady { get; }
    bool HasPlayer { get; }
    string Profile { get; }
    string Account { get; }
    string Character { get; }
    string BotBase { get; }
    bool Running { get; }
    long? RunningSince { get; }
    string Activity { get; }
    string ServerName { get; }
    bool ServerOnline { get; }
    string CharacterName { get; }
    int CharacterLevel { get; }
    string Region { get; }
    double PlayerX { get; }
    double PlayerY { get; }
    (double X, double Y, int Radius)? TrainingArea { get; }
    string PluginVersion { get; }
    string InstanceId { get; }
    int ProcessId { get; }
    void NoteRunningSince(long? unixMs);
    void NoteInstanceId(string instanceId);
    string BindIp { get; }
    bool ProxyEnabled { get; }
    string ProxyHost { get; }
    int ProxyPort { get; }
    int ProxyVersion { get; }
}

/// <summary>
///     Reads real OasisBot state. Every method is safe to call at any time —
///     it returns nulls rather than throwing when the game isn't ready.
/// </summary>
public class RealStateSource : IBotStateSource
{
    public bool GameReady => Game.Ready;

    public bool HasPlayer => Game.Player != null;

    public string Profile => ProfileManager.SelectedProfile;

    public string Account => ProfileManager.SelectedAccount ?? string.Empty;

    public string Character => ProfileManager.SelectedCharacter ?? string.Empty;

    public string BotBase
    {
        get
        {
            try
            {
                var view = Kernel.Bot?.BotbaseView;
                return view?.DisplayName ?? "Training";
            }
            catch { return "Training"; }
        }
    }

    public bool Running => Kernel.Bot?.Running == true;

    public long? RunningSince => _runningSince;

    public string Activity => _activity;

    public string ServerName => Game.JoinedServer ?? string.Empty;

    public bool ServerOnline => Game.Ready && Game.Player != null;

    public string CharacterName => Game.Player?.Name ?? ProfileManager.SelectedCharacter ?? string.Empty;

    public int CharacterLevel => Game.Player?.Level ?? 0;

    public string Region
    {
        get
        {
            try
            {
                if (Game.Player == null) return string.Empty;
                var position = Game.Player.Movement.Source;
                var region = position.Region;
                return region.IsDungeon ? "Dungeon" : $"Region {region.Id}";
            }
            catch { return string.Empty; }
        }
    }

    public double PlayerX
    {
        get
        {
            try
            {
                if (Game.Player == null) return 0;
                var position = Game.Player.Movement.Source;
                return position.XOffset == 0 ? 0 : position.X;
            }
            catch { return 0; }
        }
    }

    public double PlayerY
    {
        get
        {
            try
            {
                if (Game.Player == null) return 0;
                var position = Game.Player.Movement.Source;
                return position.YOffset == 0 ? 0 : position.Y;
            }
            catch { return 0; }
        }
    }

    public (double X, double Y, int Radius)? TrainingArea
    {
        get
        {
            try
            {
                var active = PlayerConfig.Profile?.Training?.Areas?.Find(a => a.IsActive);
                if (active == null) return null;
                return ((double)active.X, (double)active.Y, active.Radius);
            }
            catch { return null; }
        }
    }

    public string PluginVersion
    {
        get
        {
            try
            {
                var version = System.Reflection.Assembly.GetExecutingAssembly()
                    .GetCustomAttribute<System.Reflection.AssemblyFileVersionAttribute>()?.Version;
                return string.IsNullOrEmpty(version) ? "1.0.0" : version;
            }
            catch { return "1.0.0"; }
        }
    }

    public string InstanceId => _instanceId ?? string.Empty;

    public int ProcessId => Environment.ProcessId;

    public string BindIp
    {
        get
        {
            try { return GlobalConfig.Profile?.Bot?.BindIp ?? string.Empty; }
            catch { return string.Empty; }
        }
    }

    public bool ProxyEnabled
    {
        get
        {
            try { return GlobalConfig.Profile?.Bot?.Proxy?.IsActive == true; }
            catch { return false; }
        }
    }

    public string ProxyHost
    {
        get
        {
            try { return GlobalConfig.Profile?.Bot?.Proxy?.Ip ?? string.Empty; }
            catch { return string.Empty; }
        }
    }

    public int ProxyPort
    {
        get
        {
            try { return (int)(GlobalConfig.Profile?.Bot?.Proxy?.Port ?? 0); }
            catch { return 0; }
        }
    }

    public int ProxyVersion
    {
        get
        {
            try { return (int)(GlobalConfig.Profile?.Bot?.Proxy?.Version ?? 0); }
            catch { return 0; }
        }
    }

    // The plugin sets these when start/stop and status events fire.
    public long? _runningSince = null;
    public string _activity = string.Empty;
    public string _instanceId = string.Empty;

    public void NoteRunningSince(long? unixMs)
    {
        _runningSince = unixMs;
    }

    public void NoteActivity(string text)
    {
        _activity = text ?? string.Empty;
    }

    public void NoteInstanceId(string instanceId)
    {
        _instanceId = instanceId ?? string.Empty;
    }
}

/// <summary>
///     Turns a source into the wire payload the dashboard expects.
/// </summary>
public class BotStateReader
{
    private readonly IBotStateSource _source;

    public BotStateReader(IBotStateSource source)
    {
        _source = source;
    }

    public Protocol.BridgeIdentity ReadIdentity() => new()
    {
        InstanceId = _source.InstanceId,
        Profile = _source.Profile,
        Account = _source.Account,
        Character = _source.Character,
        ProcessId = _source.ProcessId,
        PluginVersion = _source.PluginVersion,
        ProtocolVersion = 1,
    };

    public Protocol.StatusPayload ReadStatus()
    {
        var s = _source;
        return new Protocol.StatusPayload
        {
            InstanceId = s.InstanceId,
            Profile = s.Profile,
            Account = s.Account,
            ProcessId = s.ProcessId,
            BotBase = s.BotBase,
            Running = s.Running,
            StartedAt = s.RunningSince,
            Activity = s.Activity,
            Server = new Protocol.ServerInfoPayload
            {
                Name = s.ServerName,
                Online = s.ServerOnline,
            },
            Character = s.HasPlayer ? new Protocol.CharacterPayload
            {
                Name = s.CharacterName,
                Level = s.CharacterLevel,
                Region = s.Region,
                Position = new Protocol.PositionPayload
                {
                    X = s.PlayerX,
                    Y = s.PlayerY,
                },
            } : null,
            TrainingArea = s.TrainingArea is var (x, y, radius) && radius > 0
                ? new Protocol.TrainingAreaPayload { X = x, Y = y, Radius = radius }
                : null,
            Network = new Protocol.NetworkInfoPayload
            {
                ProxyEnabled = s.ProxyEnabled,
                ProxyHost = s.ProxyHost,
                ProxyPort = s.ProxyPort,
                ProxyVersion = s.ProxyVersion,
                BindIp = s.BindIp,
                // Never fabricate; the orchestrator does the exit-IP test.
                ObservedExitIp = string.Empty,
                LastProxyTestAt = string.Empty,
            },
        };
    }
}
