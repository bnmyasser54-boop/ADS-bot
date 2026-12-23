using System;
using System.Text.Json.Serialization;

namespace RSBot.WebBridge.Protocol;

/// <summary>
///     Identity sent in the first frame the server sends after authentication.
///     The dashboard refuses to talk to a bridge whose instanceId doesn't match.
/// </summary>
public class BridgeIdentity
{
    [JsonPropertyName("instanceId")]
    public string InstanceId { get; set; } = string.Empty;

    [JsonPropertyName("profile")]
    public string Profile { get; set; } = string.Empty;

    [JsonPropertyName("account")]
    public string Account { get; set; } = string.Empty;

    [JsonPropertyName("character")]
    public string Character { get; set; } = string.Empty;

    [JsonPropertyName("processId")]
    public int ProcessId { get; set; }

    [JsonPropertyName("pluginVersion")]
    public string PluginVersion { get; set; } = "1.0.0";

    [JsonPropertyName("protocolVersion")]
    public int ProtocolVersion { get; set; } = 1;
}

/// <summary>
///     One status frame. Mirrors the dashboard's HubStatus shape, with a few
///     fields only the server knows: profile and network information.
///     Null character means "no character in game right now".
/// </summary>
public class StatusPayload
{
    [JsonPropertyName("instanceId")]
    public string InstanceId { get; set; } = string.Empty;

    [JsonPropertyName("profile")]
    public string Profile { get; set; } = string.Empty;

    [JsonPropertyName("account")]
    public string Account { get; set; } = string.Empty;

    [JsonPropertyName("processId")]
    public int ProcessId { get; set; }

    [JsonPropertyName("botBase")]
    public string BotBase { get; set; } = string.Empty;

    [JsonPropertyName("running")]
    public bool Running { get; set; }

    [JsonPropertyName("startedAt")]
    public long? StartedAt { get; set; }

    [JsonPropertyName("activity")]
    public string Activity { get; set; } = string.Empty;

    [JsonPropertyName("server")]
    public ServerInfoPayload Server { get; set; } = new();

    [JsonPropertyName("character")]
    public CharacterPayload Character { get; set; }

    [JsonPropertyName("trainingArea")]
    public TrainingAreaPayload TrainingArea { get; set; }

    [JsonPropertyName("network")]
    public NetworkInfoPayload Network { get; set; }
}

public class ServerInfoPayload
{
    [JsonPropertyName("name")]
    public string Name { get; set; } = string.Empty;

    [JsonPropertyName("online")]
    public bool Online { get; set; }
}

public class CharacterPayload
{
    [JsonPropertyName("name")]
    public string Name { get; set; } = string.Empty;

    [JsonPropertyName("level")]
    public int Level { get; set; }

    [JsonPropertyName("region")]
    public string Region { get; set; } = string.Empty;

    [JsonPropertyName("position")]
    public PositionPayload Position { get; set; } = new();
}

public class TrainingAreaPayload
{
    [JsonPropertyName("x")]
    public double X { get; set; }

    [JsonPropertyName("y")]
    public double Y { get; set; }

    [JsonPropertyName("radius")]
    public int Radius { get; set; }
}

public class PositionPayload
{
    [JsonPropertyName("x")]
    public double X { get; set; }

    [JsonPropertyName("y")]
    public double Y { get; set; }
}

public class NetworkInfoPayload
{
    [JsonPropertyName("proxyEnabled")]
    public bool ProxyEnabled { get; set; }

    [JsonPropertyName("proxyHost")]
    public string ProxyHost { get; set; } = string.Empty;

    [JsonPropertyName("proxyPort")]
    public int ProxyPort { get; set; }

    [JsonPropertyName("proxyVersion")]
    public int ProxyVersion { get; set; }

    [JsonPropertyName("bindIp")]
    public string BindIp { get; set; } = string.Empty;

    [JsonPropertyName("observedExitIp")]
    public string ObservedExitIp { get; set; } = string.Empty;

    [JsonPropertyName("lastProxyTestAt")]
    public string LastProxyTestAt { get; set; } = string.Empty;
}

public class CommandResultPayload
{
    [JsonPropertyName("ok")]
    public bool Ok { get; set; }

    [JsonPropertyName("message")]
    public string Message { get; set; } = string.Empty;

    [JsonPropertyName("value")]
    public string Value { get; set; } = string.Empty;
}

public class TicketPayload
{
    [JsonPropertyName("ticket")]
    public string Ticket { get; set; } = string.Empty;

    [JsonPropertyName("expiresAt")]
    public long ExpiresAt { get; set; }

    [JsonPropertyName("instanceId")]
    public string InstanceId { get; set; } = string.Empty;
}

public class HealthPayload
{
    [JsonPropertyName("ok")]
    public bool Ok { get; set; }

    [JsonPropertyName("instanceId")]
    public string InstanceId { get; set; } = string.Empty;

    [JsonPropertyName("uptimeSeconds")]
    public long UptimeSeconds { get; set; }

    [JsonPropertyName("startedAt")]
    public long StartedAt { get; set; }
}

public class ErrorPayload
{
    [JsonPropertyName("code")]
    public string Code { get; set; } = string.Empty;

    [JsonPropertyName("message")]
    public string Message { get; set; } = string.Empty;

    [JsonPropertyName("id")]
    public string Id { get; set; } = string.Empty;
}

[Serializable]
public class NotFoundPayload
{
    [JsonPropertyName("error")]
    public string Error { get; set; } = "not_found";
}
