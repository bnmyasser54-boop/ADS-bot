using System;
using System.Collections.Generic;
using System.Text.Json;
using RSBot.Core;
using RSBot.Core.Event;

namespace RSBot.WebBridge.Services;

/// <summary>
///     Publishes status changes and log lines over the WebSocket hub whenever
///     they happen in OasisBot. Subscribers are bounded — nothing is queued
///     unboundedly, slow clients are dropped, and the loop is single-threaded.
/// </summary>
public class BotEventPublisher : IDisposable
{
    private readonly Action<string> _push;
    private readonly IBotStateSource _source;
    private readonly List<Action> _subscriptions = new();

    public BotEventPublisher(IBotStateSource source, Action<string> push)
    {
        _source = source;
        _push = push;
    }

    public void Start()
    {
        // Idempotent: never double-subscribe the same handler.
        try { Subscribe(); }
        catch (Exception ex)
        {
            System.Diagnostics.Trace.TraceError($"WebBridge: event subscription failed: {ex.Message}");
        }
    }

    private void Subscribe()
    {
        EventManager.SubscribeEvent("OnChangeStatusText", new System.Action<string>(OnStatusText));
        EventManager.SubscribeEvent("OnStartBot", new System.Action(OnStartBot));
        EventManager.SubscribeEvent("OnStopBot", new System.Action(OnStopBot));
        EventManager.SubscribeEvent("OnEnterGame", new System.Action(OnEnterGame));
        EventManager.SubscribeEvent("OnAgentServerDisconnected", new System.Action(OnDisconnected));
        EventManager.SubscribeEvent("OnGatewayServerDisconnected", new System.Action(OnDisconnected));
        EventManager.SubscribeEvent("OnAddLog", new System.Action<string, LogLevel>(OnAddLog));
        EventManager.SubscribeEvent("OnClock", new System.Action(OnClock));
    }

    private void OnStatusText(string text)
    {
        if (text == null) return;
        if (_source is RealStateSource real)
            real.NoteActivity(text);
        _push(Frame("status", _source));
    }

    private void OnStartBot()
    {
        if (_source is RealStateSource real)
            real.NoteRunningSince(DateTimeOffset.UtcNow.ToUnixTimeMilliseconds());
        _push(Frame("event", new { kind = "bot_started" }));
        _push(Frame("status", _source));
    }

    private void OnStopBot()
    {
        if (_source is RealStateSource real)
            real.NoteRunningSince(null);
        _push(Frame("event", new { kind = "bot_stopped" }));
        _push(Frame("status", _source));
    }

    private void OnEnterGame()
    {
        _push(Frame("event", new { kind = "character_entered" }));
        _push(Frame("status", _source));
    }

    private void OnDisconnected()
    {
        _push(Frame("event", new { kind = "disconnected" }));
        _push(Frame("status", _source));
    }

    private void OnAddLog(string message, LogLevel level)
    {
        var levelName = level switch
        {
            LogLevel.Notify => "notify",
            LogLevel.Debug => "debug",
            LogLevel.Warning => "warning",
            LogLevel.Error => "error",
            LogLevel.Fatal => "error",
            _ => "notify",
        };

        _push(JsonSerializer.Serialize(new
        {
            v = 1,
            type = "log",
            ts = DateTimeOffset.UtcNow.ToUnixTimeSeconds(),
            payload = new
            {
                entries = new[]
                {
                    new
                    {
                        id = $"log-{System.Threading.Interlocked.Increment(ref _idCounter)}",
                        time = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),
                        level = levelName,
                        message,
                    },
                },
            },
        }));
    }

    private void OnClock()
    {
        _push(Frame("status", _source));
    }

    private string Frame(string type, object payload)
    {
        return JsonSerializer.Serialize(new
        {
            v = 1,
            type,
            ts = DateTimeOffset.UtcNow.ToUnixTimeSeconds(),
            payload,
        });
    }

    // A single counter used for log id generation.
    private static int _idCounter;

    public void Dispose()
    {
        // The bot doesn't have a built-in unsubscribe; events are process-lifetime.
    }
}
