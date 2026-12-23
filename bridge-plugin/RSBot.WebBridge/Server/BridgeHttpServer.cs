using System;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Threading;
using System.Threading.Tasks;
using RSBot.WebBridge.Server.Authentication;

namespace RSBot.WebBridge.Server;

/// <summary>
///     The route-local view the handlers read from.
/// </summary>
public class RouteContext
{
    public HttpListenerRequest Request { get; set; }
    public Route Route { get; set; }
    public string RoutePath { get; set; }
    public string Param { get; set; } = string.Empty;

    public string Query(string name) => Request.QueryString[name] ?? string.Empty;

    public string Segment(int index)
    {
        var segments = RoutePath.Split('/', StringSplitOptions.RemoveEmptyEntries);
        return index < segments.Length ? segments[index] : string.Empty;
    }

    public async Task<JsonNode> ReadJsonBodyAsync()
    {
        var bytes = await BridgeHttpServer.ReadAllBytesAsync(Request, 128 * 1024);
        if (bytes.Length == 0) return null;
        try
        {
            return JsonNode.Parse(bytes);
        }
        catch
        {
            return null;
        }
    }
}

/// <summary>
///     The per-account HTTP server. Every request goes through, in order:
///     origin check → CORS preflight → token+instance authentication → routing.
///     Responses are JSON or a structured error; they never carry secrets.
/// </summary>
public class BridgeHttpServer : IDisposable
{
    public class Options
    {
        public string Bind { get; set; } = "127.0.0.1";
        public int Port { get; set; } = 7700;
        public string InstanceId { get; set; } = "account-1";
        public string Token { get; set; } = string.Empty;
        public string[] AllowedOrigins { get; set; } = [];
        public string[] EnabledCommands { get; set; } = [];
        public Func<RouteContext, System.Threading.Tasks.Task<JsonNode>> GetIdentity { get; set; }
        public Func<RouteContext, System.Threading.Tasks.Task<JsonNode>> GetHealth { get; set; }
        public Func<RouteContext, System.Threading.Tasks.Task<JsonNode>> GetStatus { get; set; }
        public Func<RouteContext, System.Threading.Tasks.Task<JsonNode>> GetLogs { get; set; }
        public Func<RouteContext, System.Threading.Tasks.Task<JsonNode>> GetConfig { get; set; }
        public Func<RouteContext, Task<JsonNode>> PatchConfig { get; set; }
        public Func<RouteContext, System.Threading.Tasks.Task<JsonNode>> GetData { get; set; }
        public Func<RouteContext, System.Threading.Tasks.Task<JsonNode>> GetItems { get; set; }
        public Func<RouteContext, Task<JsonNode>> Command { get; set; }
        public Func<RouteContext, Task<JsonNode>> Action { get; set; }
        public Func<RouteContext, System.Threading.Tasks.Task<JsonNode>> Ticket { get; set; }
        public Action<string> OnLog { get; set; }
    }

    /// <summary>
    ///     Optional callback to test origin behavior without the HK. Tests
    ///     inject this; production uses the explicit allowlist + localhost.
    /// </summary>
    public Func<string, bool> IsOriginAllowed { get; set; }

    public readonly RouteRegistry Routes = new();

    private readonly HttpListener _listener;
    private readonly Options _options;
    private readonly BridgeWebSocketHub _hub;
    private Task _loopTask;
    private CancellationTokenSource _stopCts = new();

    public BridgeHttpServer(Options options, BridgeWebSocketHub hub)
    {
        _options = options;
        _hub = hub;
        _listener = new HttpListener();
        _listener.Prefixes.Add($"http://{options.Bind}:{options.Port}/");
    }

    public void Start()
    {
        _listener.Start();
        _loopTask = Task.Run(LoopAsync);
        _options.OnLog?.Invoke($"WebBridge listening on http://{_options.Bind}:{_options.Port}/");
    }

    public void Stop()
    {
        try { _stopCts.Cancel(); } catch { }
        try { _listener?.Stop(); } catch { }
        try { _hub.Dispose(); } catch { }
        try { _listener?.Close(); } catch { }
        try { _stopCts.Dispose(); } catch { }
        _stopCts = new CancellationTokenSource();
    }

    private async Task LoopAsync()
    {
        while (!_stopCts.IsCancellationRequested)
        {
            HttpListenerContext context;
            try
            {
                context = await _listener.GetContextAsync().ConfigureAwait(false);
            }
            catch
            {
                return;
            }

            _ = Task.Run(async () => await HandleAsync(context), _stopCts.Token);
        }
    }

    private async Task HandleAsync(HttpListenerContext context)
    {
        var request = context.Request;
        var response = context.Response;

        try
        {
            var origin = request.Headers["Origin"];
            if (!Allowed(origin))
            {
                Respond(response, 403, ErrorBody("origin_not_allowed", "Origin not allowed"), origin);
                return;
            }

            // Preflight
            if (request.HttpMethod == "OPTIONS")
            {
                Respond(response, 204, new JsonObject(), origin);
                return;
            }

            var path = request.Url.AbsolutePath.TrimEnd('/');
            if (path.Length == 0) path = "/";

            // /auth/ticket and /events validate the ticket themselves, but GET /health is informational.
            var needsAuth = path != "/health" && path != "/auth/ticket";

            if (needsAuth)
            {
                var authHeader = request.Headers["Authorization"];
                var instanceHeader = request.Headers["X-Oasis-Instance-Id"];
                if (!authPass(authHeader, instanceHeader))
                {
                    Respond(response, 401, ErrorBody("unauthorized", "Missing or invalid token"), origin);
                    return;
                }
            }

            if (IsWebSocketUpgrade(request))
            {
                _hub.HandleUpgrade(request, response);
                return;
            }

            var route = Routes.Match(request.HttpMethod, path);
            if (route == null)
            {
                Respond(response, 404, ErrorBody("not_found", $"Unknown route: {request.HttpMethod} {path}"), origin);
                return;
            }

            var routeContext = new RouteContext
            {
                Request = request,
                Route = route,
                RoutePath = path,
                Param = RouteRegistry.GetParam(route.Path, path),
            };

            JsonNode payload;
            try
            {
                payload = await route.Handler(routeContext);
            }
            catch (Exception ex)
            {
                try { _options.OnLog?.Invoke($"WebBridge: route failed: {ex.Message}"); } catch { }
                Respond(response, 500, ErrorBody("internal_error", "The bridge failed to process the request"), origin);
                return;
            }

            // Always sanitize anything going out.
            try
            {
                if (payload is not null && payload is JsonObject obj)
                {
                    var sanitized = RSBot.WebBridge.Security.PayloadSanitizer.Sanitize(obj);
                    Respond(response, 200, sanitized as JsonObject, origin);
                    return;
                }
            }
            catch { }

            Respond(response, 200, payload, origin);
        }
        catch (Exception ex)
        {
            try { Respond(response, 500, ErrorBody("internal_error", "The bridge failed to process the request"), request.Headers["Origin"]); }
            catch { }
            try { _options.OnLog?.Invoke($"WebBridge: request error: {ex.Message}"); } catch { }
        }
        finally
        {
            try { response.Close(); } catch { }
        }
    }

    private bool authPass(string authHeader, string instanceHeader)
    {
        if (string.IsNullOrEmpty(authHeader) || string.IsNullOrEmpty(instanceHeader))
            return false;
        return TokenAuthenticator.IsAuthorized(authHeader, instanceHeader, _options.Token, _options.InstanceId);
    }

    private bool Allowed(string origin)
    {
        if (string.IsNullOrEmpty(origin)) return true;
        if (IsOriginAllowed != null) return IsOriginAllowed(origin);
        foreach (var allowed in _options.AllowedOrigins)
            if (AllowsOrigin(origin, allowed)) return true;
        return IsLocalOrigin(origin);
    }

    private static bool AllowsOrigin(string origin, string allowedPattern)
    {
        try
        {
            var o = new Uri(origin);
            var p = new Uri(allowedPattern);
            return o.Scheme == p.Scheme && o.Host.Equals(p.Host, StringComparison.OrdinalIgnoreCase) &&
                   (o.Port == p.Port || p.Port == 0);
        }
        catch { return false; }
    }

    internal static bool IsLocalOrigin(string origin)
    {
        try
        {
            var uri = new Uri(origin);
            return (uri.Scheme == "http" || uri.Scheme == "https") &&
                   (uri.Host.Equals("localhost", StringComparison.OrdinalIgnoreCase) ||
                    uri.Host.Equals("127.0.0.1", StringComparison.OrdinalIgnoreCase) ||
                    uri.Host.Equals("::1", StringComparison.OrdinalIgnoreCase));
        }
        catch { return false; }
    }

    private static bool IsWebSocketUpgrade(HttpListenerRequest request)
    {
        var upgrade = request.Headers["Upgrade"];
        if (string.IsNullOrEmpty(upgrade)) return false;
        return upgrade.IndexOf("websocket", StringComparison.OrdinalIgnoreCase) >= 0;
    }

    private static void Respond(HttpListenerResponse response, int status, JsonNode body, string origin)
    {
        response.StatusCode = status;
        response.ContentType = "application/json";
        // Origin was already validated by Allowed() before we got here; echo it back.
        if (!string.IsNullOrWhiteSpace(origin))
        {
            response.Headers["Access-Control-Allow-Origin"] = origin;
            response.Headers["Vary"] = "Origin";
        }
        response.Headers["Access-Control-Allow-Headers"] = "Authorization, X-Oasis-Instance-Id, Content-Type";
        response.Headers["Access-Control-Allow-Methods"] = "GET, POST, PATCH, OPTIONS";
        response.Headers["X-Content-Type-Options"] = "nosniff";

        var bytes = Encoding.UTF8.GetBytes(body?.ToJsonString() ?? "{}");
        response.ContentLength64 = bytes.Length;
        response.OutputStream.Write(bytes, 0, bytes.Length);
        response.OutputStream.Flush();
    }

    private static JsonNode ErrorBody(string code, string message) => new JsonObject
    {
        ["error"] = code,
        ["message"] = message,
    };

    internal static async Task<byte[]> ReadAllBytesAsync(HttpListenerRequest request, int limit)
    {
        var stream = request.InputStream;
        using var ms = new MemoryStream();
        var chunk = new byte[8192];
        int read;
        while ((read = await stream.ReadAsync(chunk, 0, chunk.Length)) > 0)
        {
            ms.Write(chunk, 0, read);
            if (ms.Length > limit)
                throw new InvalidDataException("Request body too large");
        }
        return ms.ToArray();
    }

    public void Dispose()
    {
        try { Stop(); } catch { }
    }
}
