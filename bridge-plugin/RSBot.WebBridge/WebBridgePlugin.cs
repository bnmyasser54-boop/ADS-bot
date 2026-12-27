using System;
using System.Linq;
using System.Text.Json.Nodes;
using RSBot.Core;
using RSBot.Core.Network;
using RSBot.Core.Plugins;
using RSBot.WebBridge.Configuration;
using RSBot.WebBridge.Interop;
using RSBot.WebBridge.Protocol;
using RSBot.WebBridge.Server;
using RSBot.WebBridge.Services;

namespace RSBot.WebBridge;

/// <summary>
///     The bot's side of the OasisBot Hub: a small web server on this computer
///     that says how the bot is doing and passes on what the hub asks for. One
///     bot process has one bridge, with its own port and token.
/// </summary>
public class WebBridgePlugin : IPlugin
{
    private BridgeHttpServer _server;

    public string InternalName => "RSBot.WebBridge";

    public static WebBridgePlugin Instance { get; private set; }

    /// <summary>Shown in the bot's Web Bridge tab.</summary>
    public string State { get; private set; } = "Not started.";

    public void Initialize()
    {
        if (Instance != null)
            return;
        Instance = this;

        try
        {
            var config = WebBridgeConfigStore.Load(Kernel.BasePath);
            var feeds = new Feeds();
            PacketManager.RegisterHandler(new ChatPackets(feeds));
            _server = new BridgeHttpServer(config, feeds.Warn);
            Route(_server.Routes, config, feeds);
            if (!config.AutoStart)
            {
                State = "Turned off in its settings file.";
                return;
            }

            _server.Start();
            State = $"Listening on http://{config.Bind}:{config.Port}/ as {config.InstanceId}.";
            Log.Notify($"[WebBridge] {State}");
        }
        catch (Exception ex)
        {
            State = $"Couldn't start: {ex.Message}";
            Log.Error($"[WebBridge] {State} Another program may be using its port.");
        }
    }

    public void OnLoadCharacter() { }

    private static void Route(RouteRegistry routes, WebBridgeConfig config, Feeds feeds)
    {
        var client = new GameClient();
        var matching = new PartyMatching();
        var settings = new BotSettings(feeds.Warn);
        var data = new BotData(feeds, matching, client);
        var surroundings = new Surroundings(feeds);
        var actions = new BotActions(feeds, matching, client);

        // The only one that works without a token, so it says nothing about the bot.
        routes.Register("GET", "/health", _ => Json.Of(new { Ok = true }));
        routes.Register("GET", "/status", _ => Json.Of(BotStatus.Read(feeds, surroundings)));
        routes.Register(
            "GET",
            "/logs",
            request => Json.Of(feeds.Log(int.TryParse(request.Query("limit"), out var limit) ? Math.Clamp(limit, 1, 500) : 200))
        );
        routes.Register("GET", "/data", _ => data.Read());
        routes.Register("GET", "/items", request => Json.Of(GameItems.Search(request.Query)));
        routes.Register(
            "POST",
            "/pictures",
            async request => Pictures.Read(Json.Object(await request.ReadJsonAsync()))
        );
        routes.Register("GET", "/config", _ => settings.Read());
        routes.Register(
            "PATCH",
            "/config",
            async request => Json.Of(settings.Update(Json.Object(await request.ReadJsonAsync())))
        );
        routes.Register(
            "POST",
            "/commands/:command",
            async request =>
                Json.Of(
                    config.EnabledCommands.Contains(request.Param, StringComparer.OrdinalIgnoreCase)
                        ? await actions.RunCommandAsync(request.Param.ToLowerInvariant())
                        : Reply.Failed($"The command {request.Param} is turned off for this bot.")
                )
        );
        routes.Register(
            "POST",
            "/actions/:type",
            async request =>
                Json.Of(
                    await actions.RunActionAsync(
                        request.Param.ToLowerInvariant(),
                        await request.ReadJsonAsync() as JsonObject ?? new JsonObject()
                    )
                )
        );
    }
}
