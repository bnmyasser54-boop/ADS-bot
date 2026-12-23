using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Threading;
using System.Threading.Tasks;
using RSBot.Core;
using RSBot.Core.Components;
using RSBot.Core.Event;
using RSBot.Core.Objects;
using RSBot.Core.PlayerConfigProfile;
using RSBot.Core.Plugins;
using RSBot.WebBridge.Configuration;
using RSBot.WebBridge.Logging;
using RSBot.WebBridge.Protocol;
using RSBot.WebBridge.Security;
using RSBot.WebBridge.Server;
using RSBot.WebBridge.Server.Authentication;
using RSBot.WebBridge.Services;

namespace RSBot.WebBridge;

/// <summary>
///     Local bridge plugin. One OasisBot process per account per profile; one
///     bridge port per process; one bridge token per instance.
/// </summary>
public class WebBridgePlugin : IPlugin
{
    public string InternalName => "RSBot.WebBridge";

    private static WebBridgePlugin _instance;
    private static readonly object _instanceLock = new();

    private BridgeHttpServer _server;
    private BridgeWebSocketHub _hub;
    private BotStateReader _reader;
    private BotCommandService _commands;
    private BotConfigService _configs = new();
    private BotDataService _data;
    private BotEventPublisher _publisher;
    private BridgeLogger _logger;
    private WebSocketTicketService _tickets;
    private RateLimiter _rateLimiter;
    private RealStateSource _source;
    private WebBridgeConfig _config;
    private System.Threading.Timer _telemetry;
    private bool _initialized;

    public static WebBridgePlugin Instance
    {
        get
        {
            lock (_instanceLock)
                return _instance;
        }
    }

    public void Initialize()
    {
        lock (_instanceLock)
        {
            if (_initialized) return;
            _initialized = true;
            _instance = this;
        }

        try
        {
            _config = WebBridgeConfigStore.Load(Kernel.BasePath);
            _logger = new BridgeLogger(200);
            _tickets = new WebSocketTicketService();
            _source = new RealStateSource();
            _source.NoteInstanceId(_config.InstanceId);
            _reader = new BotStateReader(_source);
            _commands = new BotCommandService(_source, _config.EnabledCommands);
            _data = new BotDataService(_source);
            _rateLimiter = new RateLimiter(120, TimeSpan.FromMinutes(1));

            _source.NoteInstanceId(_config.InstanceId);

            _hub = new BridgeWebSocketHub(new BridgeWebSocketHub.Options
            {
                ValidateTicket = ticket => _tickets.UseOnce(ticket, _config.InstanceId),
                IsOriginAllowed = origin => IsOriginAllowed(origin),
                BuildHello = () =>
                {
                    var identity = _reader.ReadIdentity();
                    return JsonSerializer.Serialize(new
                    {
                        v = 1,
                        type = MessageType.HelloFromServer,
                        payload = identity,
                    });
                },
                DispatchCommand = DispatchAsync,
                OnLog = message => _logger.Add(message, "notify"),
            });

            _server = new BridgeHttpServer(new BridgeHttpServer.Options
            {
                Bind = _config.Bind,
                Port = _config.Port,
                InstanceId = _config.InstanceId,
                Token = _config.Token,
                AllowedOrigins = _config.AllowedOrigins,
                OnLog = message => _logger.Add(message, "notify"),
            }, _hub);

            WireRoutes();

            _server.IsOriginAllowed = origin => IsOriginAllowed(origin);

            _publisher = new BotEventPublisher(_source, _hub.SendToAll);
            _publisher.Start();

            if (_config.AutoStart)
                StartServer();

            _telemetry = new System.Threading.Timer(_ =>
            {
                try { _hub?.SendToAll(JsonSerializer.Serialize(new { v = 1, type = MessageType.Status, payload = _reader.ReadStatus() })); }
                catch { }
            }, null, TimeSpan.FromMilliseconds(_config.TelemetryIntervalMs), TimeSpan.FromMilliseconds(_config.TelemetryIntervalMs));

            WriteNotice("WebBridge: initialized for instance '{0}' on {1}:{2}", _config.InstanceId, _config.Bind, _config.Port);
        }
        catch (Exception ex)
        {
            WriteNotice($"WebBridge could not start: {ex.Message}");
            System.Diagnostics.Trace.TraceError($"WebBridge init failed: {ex}");
        }
    }

    private void WireRoutes()
    {
        _server.Routes.Register("GET", "/identity", async ctx =>
        {
            var identity = _reader.ReadIdentity();
            return JsonSerializer.SerializeToNode(identity);
        });

        _server.Routes.Register("POST", "/auth/ticket", async ctx =>
        {
            if (!_rateLimiter.TryConsume($"ticket:{ctx.Query("instanceId") ?? _config.InstanceId}"))
                throw new UnauthorizedAccessException("Too many ticket requests");

            var ticket = _tickets.Issue(_config.InstanceId);
            return JsonSerializer.SerializeToNode(new
            {
                ticket,
                expiresAt = DateTimeOffset.UtcNow.AddSeconds(15).ToUnixTimeMilliseconds(),
                instanceId = _config.InstanceId,
            });
        });

        _server.Routes.Register("GET", "/health", async _ => new JsonObject
        {
            ["ok"] = true,
            ["instanceId"] = _config.InstanceId,
            ["uptimeSeconds"] = (DateTimeOffset.UtcNow.ToUnixTimeSeconds() - _startedAt),
            ["startedAt"] = _startedAt,
        });

        _server.Routes.Register("GET", "/status", async _ => JsonSerializer.SerializeToNode(_reader.ReadStatus()));

        _server.Routes.Register("GET", "/logs", async ctx =>
        {
            var limit = int.TryParse(ctx.Query("limit"), out var n) ? n : 200;
            limit = Math.Clamp(limit, 1, 200);
            var entries = _logger.Recent(limit).Select(e => new
            {
                id = e.Id,
                time = e.Time,
                level = e.Level,
                message = e.Message,
            });
            return JsonSerializer.SerializeToNode(entries);
        });

        _server.Routes.Register("GET", "/config", async _ => (JsonNode)_configs.Read());

        _server.Routes.Register("PATCH", "/config", async ctx =>
        {
            var body = await ctx.ReadJsonBodyAsync();
            var change = body as JsonObject;
            if (change == null)
                return JsonSerializer.SerializeToNode(new { ok = false, message = "Invalid config body" });
            var result = _configs.Update(change);
            return JsonSerializer.SerializeToNode(new
            {
                ok = result.Ok,
                message = result.Ok ? "Saved" : string.Join("; ", result.Errors),
                value = (string)null,
            });
        });

        _server.Routes.Register("GET", "/data", async _ => (JsonNode)_data.Read());

        _server.Routes.Register("GET", "/items", async ctx => JsonSerializer.SerializeToNode(new
        {
            items = new object[0],
            total = 0,
            note = "Item search is not supported by this bridge yet. The dashboard works against the mock bridge meanwhile.",
        }));

        _server.Routes.Register("POST", "/commands/:command", async ctx =>
        {
            var command = ctx.Param?.ToLowerInvariant() ?? string.Empty;
            var result = await _commands.RunAsync(command);
            return JsonSerializer.SerializeToNode(result);
        });

        _server.Routes.Register("POST", "/actions/:type", async ctx =>
        {
            var type = ctx.Param?.ToLowerInvariant() ?? string.Empty;
            var result = await HandleActionAsync(type, ctx);
            return JsonSerializer.SerializeToNode(result);
        });
    }

    private async Task<object> HandleActionAsync(string type, RouteContext ctx)
    {
        // This bridge deliberately supports only a minimal, safe action set.
        // Anything else is rejected with the action name so a client knows why.
        var body = await ctx.ReadJsonBodyAsync();
        return type switch
        {
            "walk-to" => await WalkToAsync(body),
            "record-walkscript" => new CommandResultPayload { Ok = false, Message = "Not supported by this bridge" },
            "move-area" => await MoveAreaAsync(),
            "create-area" => await CreateAreaAsync(body),
            _ => new CommandResultPayload { Ok = false, Message = $"Unsupported action '{type}'" },
        };
    }

    private async Task<CommandResultPayload> WalkToAsync(JsonNode body)
    {
        if (body == null) return new CommandResultPayload { Ok = false, Message = "Missing body" };
        var position = body["position"] as JsonObject;
        if (position == null) return new CommandResultPayload { Ok = false, Message = "Missing position" };
        var x = position["x"]?.GetValue<double>() ?? 0;
        var y = position["y"]?.GetValue<double>() ?? 0;
        try
        {
            if (!Game.Ready || Game.Player == null) return new CommandResultPayload { Ok = false, Message = "No character in game" };
            var region = Game.Player.Movement.Source.Region;
            var target = new Position((float)x, (float)y, region);
            var moved = Game.Player.MoveTo(target, false);
            return new CommandResultPayload { Ok = moved, Message = moved ? "Moved" : "Could not reach the destination" };
        }
        catch (Exception ex)
        {
            return new CommandResultPayload { Ok = false, Message = ex.Message };
        }
    }

    private async Task<CommandResultPayload> MoveAreaAsync()
    {
        try
        {
            if (!Game.Ready || Game.Player == null) return new CommandResultPayload { Ok = false, Message = "No character in game" };
            var active = PlayerConfig.Profile.Training.Areas.Find(a => a.IsActive);
            if (active == null) return new CommandResultPayload { Ok = false, Message = "No active training area" };
            var pos = Game.Player.Movement.Source;
            active.X = pos.X; active.Y = pos.Y; active.Radius = 50;
            PlayerConfig.Save();
            return new CommandResultPayload { Ok = true, Message = "Area moved" };
        }
        catch (Exception ex)
        {
            return new CommandResultPayload { Ok = false, Message = ex.Message };
        }
    }

    private async Task<CommandResultPayload> CreateAreaAsync(JsonNode body)
    {
        try
        {
            if (!Game.Ready || Game.Player == null) return new CommandResultPayload { Ok = false, Message = "No character in game" };
            var name = body?["name"]?.GetValue<string>();
            var radius = (int)(body?["radius"]?.GetValue<double>() ?? 50);
            if (string.IsNullOrWhiteSpace(name)) return new CommandResultPayload { Ok = false, Message = "Missing name" };
            var pos = Game.Player.Movement.Source;
            var area = new TrainingAreaConfig
            {
                Name = name,
                X = pos.X,
                Y = pos.Y,
                Radius = radius,
                Region = pos.Region.Id,
                IsActive = false,
            };
            var t = PlayerConfig.Profile.Training;
            t.Areas.Add(area);
            foreach (var other in t.Areas) other.IsActive = other == area;
            t.Index = t.Areas.Count - 1;
            PlayerConfig.Save();
            return new CommandResultPayload { Ok = true, Message = "Area created" };
        }
        catch (Exception ex)
        {
            return new CommandResultPayload { Ok = false, Message = ex.Message };
        }
    }

    private async Task<string> DispatchAsync(string wsType, string command, string id)
    {
        if (wsType == MessageType.Subscribe)
        {
            return JsonSerializer.Serialize(new
            {
                v = 1, type = "subscribe_result", id, payload = new { subscribed = command, ok = true },
            });
        }

        if (wsType != MessageType.CommandRequest && wsType != MessageType.Subscribe)
            return null;

        var result = await _commands.RunAsync(command);
        return JsonSerializer.Serialize(new
        {
            v = 1,
            type = MessageType.CommandResult,
            id = id,
            payload = new { ok = result.Ok, message = result.Message, value = result.Value },
        });
    }

    private bool IsOriginAllowed(string origin)
    {
        if (string.IsNullOrWhiteSpace(origin)) return true;
        foreach (var allowed in _config.AllowedOrigins)
        {
            try
            {
                var o = new Uri(origin);
                var p = new Uri(allowed);
                if (o.Scheme == p.Scheme && o.Host.Equals(p.Host, StringComparison.OrdinalIgnoreCase) && (p.Port == 0 || o.Port == p.Port))
                    return true;
            }
            catch { }
        }
        return BridgeHttpServer.IsLocalOrigin(origin);
    }

    private void StartServer()
    {
        try
        {
            _server.Start();
        }
        catch (Exception ex)
        {
            WriteNotice($"WebBridge: could not start on {_config.Bind}:{_config.Port} — {ex.Message}");
            WriteNotice($"WebBridge: check that the port is free. Each account should use a unique port, e.g. 7700 + account index.");
        }
    }

    private void WriteNotice(string text)
    {
        try
        {
            RSBot.Core.Log.Notify($"[WebBridge] {text}");
            _logger?.Add($"[WebBridge] {text}", "notify");
        }
        catch { }
    }

    private void WriteNotice(string format, params object[] args)
    {
        WriteNotice(string.Format(format, args));
    }

    public void OnLoadCharacter()
    {
        // Character changes arrive through Game events; nothing to do here.
    }

    private static readonly long _startedAt = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
}
