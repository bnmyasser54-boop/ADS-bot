using System;

namespace RSBot.WebBridge.Protocol;

/// <summary>
///     The message envelope the dashboard and the plugin speak.
///     Every frame has a protocol version, so a mismatched client is
///     told so instead of crashing halfway through a request.
/// </summary>
public class BridgeEnvelope
{
    /// <summary>Protocol version. Always 1.</summary>
    public int V { get; set; } = 1;

    /// <summary>
    ///     Message type. See <see cref="MessageType"/> for the full list.
    /// </summary>
    public string Type { get; set; } = string.Empty;

    /// <summary>Optional request id echoed from the client.</summary>
    public string Id { get; set; } = string.Empty;

    /// <summary>Unix seconds when the frame was sent, for sanity checks.</summary>
    public long Ts { get; set; }

    /// <summary>
    ///     Whatever the message was about. Serialized with a raw JsonElement so
    ///     the plugin does not need to know every shape up front.
    /// </summary>
    public System.Text.Json.JsonElement Payload { get; set; }

    public static BridgeEnvelope Create(string type, object payload, string id = "", long? ts = null)
    {
        var envelope = new BridgeEnvelope
        {
            V = 1,
            Type = type,
            Id = id,
            Ts = ts ?? DateTimeOffset.UtcNow.ToUnixTimeSeconds(),
        };
        envelope.Payload = System.Text.Json.JsonSerializer.SerializeToElement(payload, PayloadJson);
        return envelope;
    }

    private static readonly System.Text.Json.JsonSerializerOptions PayloadJson = new()
    {
        DefaultIgnoreCondition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull
    };
}

/// <summary>
///     Message types, split by direction. The plugin switches on exactly these
///     and ignores unknown fields. Anything else is rejected by the validator.
/// </summary>
public static class MessageType
{
    // Client → server
    public const string Hello = "hello";
    public const string Subscribe = "subscribe";
    public const string CommandRequest = "command_request";
    public const string Ping = "ping";

    // Server → client
    public const string HelloFromServer = "hello";
    public const string AuthResult = "auth_result";
    public const string Status = "status";
    public const string Log = "log";
    public const string Config = "config";
    public const string Data = "data";
    public const string Event = "event";
    public const string CommandResult = "command_result";
    public const string Pong = "pong";
    public const string Error = "error";

    public static readonly string[] Client = [Hello, Subscribe, CommandRequest, Ping];

    public static readonly string[] Server = [HelloFromServer, AuthResult, Status, Log, Config, Data, Event, CommandResult, Pong, Error];

    public static bool IsClient(string type) => System.Array.Exists(Client, t => t == type);

    public static bool IsServer(string type) => System.Array.Exists(Server, t => t == type);
}
