using System;

namespace RSBot.WebBridge.Configuration;

/// <summary>
///     Configuration for one bridge instance. One OasisBot process owns one
///     instance, one profile, one profile's settings, and this file.
/// </summary>
internal sealed class WebBridgeConfig
{
    /// <summary>
    ///     Address to bind to. Never 0.0.0.0 — the bridge is meant to be reached
    ///     only by the dashboard on the same machine.
    /// </summary>
    public string Bind { get; set; } = "127.0.0.1";

    /// <summary>
    ///     Local port. The orchestrator assigns a unique port per account.
    /// </summary>
    public int Port { get; set; } = 7700;

    /// <summary>
    ///     Instance id the dashboard uses to decide which bridge it talks to.
    ///     Unique per process; also the key prefix on every log line.
    /// </summary>
    public string InstanceId { get; set; } = "account-1";

    /// <summary>
    ///     Long-lived bearer token. Never logged, never serialized into responses.
    /// </summary>
    public string Token { get; set; } = string.Empty;

    /// <summary>
    ///     Whether the server starts automatically on plugin initialization.
    /// </summary>
    public bool AutoStart { get; set; } = true;

    /// <summary>
    ///     Command names allowed over the bridge. Anything not listed is rejected.
    /// </summary>
    public string[] EnabledCommands { get; set; } =
        [ "start", "stop", "here", "area", "buff", "show" ];

    /// <summary>
    ///     Origins allowed for browser cross-origin access. Empty means none.
    ///     Pages on this computer, on any port, are always allowed.
    /// </summary>
    public string[] AllowedOrigins { get; set; } = [];
}
