using System;
using System.Collections.Generic;
using System.IO;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text;

namespace RSBot.WebBridge.Configuration;

/// <summary>
///     Loads and saves the per-instance config under <c>User/WebBridge/</c>.
///     A generated token is never logged, never returned by the API, and never
///     passed past the bind layer.
/// </summary>
public static class WebBridgeConfigStore
{
    // Env overrides keep provisioning out of the plugin's settings UI and out of the file.
    public const string EnvInstanceId = "OASIS_BRIDGE_INSTANCE_ID";
    public const string EnvToken = "OASIS_BRIDGE_TOKEN";
    public const string EnvPort = "OASIS_BRIDGE_PORT";
    public const string EnvBind = "OASIS_BRIDGE_BIND";
    public const string EnvOrigins = "OASIS_BRIDGE_ORIGINS";
    public const string EnvTelemetry = "OASIS_BRIDGE_TELEMETRY_MS";
    public const string EnvCommands = "OASIS_BRIDGE_ENABLED_COMMANDS";

    public static string ConfigDirectory(string kernelBasePath) =>
        Path.Combine(kernelBasePath, "User", "WebBridge");

    public static string ConfigPath(string kernelBasePath, string instanceId) =>
        Path.Combine(ConfigDirectory(kernelBasePath), $"{Sanitize(instanceId)}.json");

    public static WebBridgeConfig Load(string kernelBasePath)
    {
        var instanceId = Environment.GetEnvironmentVariable(EnvInstanceId);
        if (string.IsNullOrWhiteSpace(instanceId))
            instanceId = "account-1";

        var config = new WebBridgeConfig { InstanceId = instanceId };

        var path = ConfigPath(kernelBasePath, instanceId);
        if (File.Exists(path))
        {
            try
            {
                var json = File.ReadAllText(path);
                var stored = JsonSerializer.Deserialize<WebBridgeConfig>(json, SerializerOptions);
                if (stored != null)
                    config = Merge(config, stored);
            }
            catch (Exception ex)
            {
                // Never log file contents — they can hold the token.
                System.Diagnostics.Trace.TraceError($"WebBridge: could not read {Path.GetFileName(path)}: {ex.Message}");
            }
        }

        // Environment overrides win, because the orchestrator passes them per process.
        ApplyEnv(config);

        if (string.IsNullOrWhiteSpace(config.Token))
        {
            config.Token = GenerateToken();
            Save(kernelBasePath, config, logFileOnly: true);
        }

        // Never return a config that will allow a non-loopback bind.
        if (!IsLoopback(config.Bind))
            config.Bind = "127.0.0.1";

        return config;
    }

    public static void Save(string kernelBasePath, WebBridgeConfig config, bool logFileOnly = false)
    {
        try
        {
            var dir = ConfigDirectory(kernelBasePath);
            Directory.CreateDirectory(dir);
            var path = ConfigPath(kernelBasePath, config.InstanceId);
            var tmp = path + ".tmp";
            // Sets are written by hand; the token must never make it into logs or responses.
            var json = JsonSerializer.Serialize(config, SerializerOptions);
            File.WriteAllText(tmp, json, Encoding.UTF8);
            File.Move(tmp, path, overwrite: true);
        }
        catch (Exception ex)
        {
            System.Diagnostics.Trace.TraceError($"WebBridge: could not write config: {ex.Message}");
        }
    }

    public static void ApplyEnv(WebBridgeConfig config)
    {
        var instanceId = Environment.GetEnvironmentVariable(EnvInstanceId);
        if (!string.IsNullOrWhiteSpace(instanceId)) config.InstanceId = instanceId;

        var token = Environment.GetEnvironmentVariable(EnvToken);
        if (!string.IsNullOrWhiteSpace(token)) config.Token = token;

        var port = Environment.GetEnvironmentVariable(EnvPort);
        if (int.TryParse(port, out var p)) config.Port = Math.Clamp(p, 1, 65535);

        var bind = Environment.GetEnvironmentVariable(EnvBind);
        if (!string.IsNullOrWhiteSpace(bind)) config.Bind = bind;

        var origins = Environment.GetEnvironmentVariable(EnvOrigins);
        if (!string.IsNullOrWhiteSpace(origins))
            config.AllowedOrigins = Split(origins);

        var telemetry = Environment.GetEnvironmentVariable(EnvTelemetry);
        if (int.TryParse(telemetry, out var t) && t >= 200) config.TelemetryIntervalMs = t;

        var commands = Environment.GetEnvironmentVariable(EnvCommands);
        if (!string.IsNullOrWhiteSpace(commands)) config.EnabledCommands = Split(commands);
    }

    public static string GenerateToken()
    {
        var bytes = RandomNumberGenerator.GetBytes(32);
        return Base64UrlEncode(bytes);
    }

    public static bool IsLoopback(string bind)
    {
        if (string.IsNullOrWhiteSpace(bind)) return false;
        if (bind.Equals("127.0.0.1", StringComparison.OrdinalIgnoreCase) ||
            bind.Equals("::1", StringComparison.OrdinalIgnoreCase) ||
            bind.Equals("localhost", StringComparison.OrdinalIgnoreCase)) return true;
        // The loopback block 127.0.0.0/8.
        var parts = bind.Split('.');
        return parts.Length == 4 &&
               parts[0] == "127" &&
               int.TryParse(parts[1], out var b) && b >= 0 && b <= 255 &&
               int.TryParse(parts[2], out var c) && c >= 0 && c <= 255 &&
               int.TryParse(parts[3], out var d) && d >= 0 && d <= 255;
    }

    private static WebBridgeConfig Merge(WebBridgeConfig baseConfig, WebBridgeConfig stored)
    {
        return new WebBridgeConfig
        {
            InstanceId = stored.InstanceId ?? baseConfig.InstanceId,
            Bind = stored.Bind ?? baseConfig.Bind,
            Port = stored.Port > 0 ? stored.Port : baseConfig.Port,
            // Token must come from the environment or from a persisted file.
            Token = stored.Token ?? baseConfig.Token,
            TelemetryIntervalMs = stored.TelemetryIntervalMs > 0 ? stored.TelemetryIntervalMs : baseConfig.TelemetryIntervalMs,
            LogLevel = stored.LogLevel,
            AutoStart = stored.AutoStart,
            EnabledCommands = stored.EnabledCommands?.Length > 0 ? stored.EnabledCommands : baseConfig.EnabledCommands,
            AllowedOrigins = stored.AllowedOrigins ?? baseConfig.AllowedOrigins,
        };
    }

    private static string[] Split(string raw) =>
        raw.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);

    private static string Sanitize(string instanceId) =>
        string.IsNullOrWhiteSpace(instanceId)
            ? "account-1"
            : instanceId.Replace('\\', '-').Replace('/', '-').Replace(':', '-').Replace('*', '-').Replace('?', '-');

    private static readonly JsonSerializerOptions SerializerOptions = new()
    {
        WriteIndented = true,
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull
    };

    private static string Base64UrlEncode(byte[] bytes) =>
        Convert.ToBase64String(bytes).Replace('+', '-').Replace('/', '_').TrimEnd('=');
}
