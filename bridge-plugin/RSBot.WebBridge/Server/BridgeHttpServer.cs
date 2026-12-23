using System;
using System.IO;
using System.Net;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Threading.Tasks;
using RSBot.WebBridge.Configuration;
using RSBot.WebBridge.Interop;
using RSBot.WebBridge.Server.Authentication;

namespace RSBot.WebBridge.Server;

/// <summary>What a route gets to see of its request.</summary>
internal sealed class RouteRequest
{
    private const int MaxBody = 4 * 1024 * 1024;

    private readonly HttpListenerRequest _request;

    public RouteRequest(HttpListenerRequest request, string param)
    {
        _request = request;
        Param = param;
    }

    /// <summary>The part of the path the route left open.</summary>
    public string Param { get; }

    public string Query(string name) => _request.QueryString[name] ?? string.Empty;

    /// <summary>Null when the request came without a body.</summary>
    public async Task<JsonNode> ReadJsonAsync()
    {
        using var body = new MemoryStream();
        var chunk = new byte[8192];
        int read;
        while ((read = await _request.InputStream.ReadAsync(chunk)) > 0)
        {
            body.Write(chunk, 0, read);
            if (body.Length > MaxBody)
                throw new FormatException("the request is too large");
        }
        return body.Length == 0 ? null : JsonNode.Parse(body.ToArray());
    }
}

/// <summary>
///     The web server the hub talks to. It only listens on this computer, and
///     everything except /health needs this bot's token and instance id.
/// </summary>
internal sealed class BridgeHttpServer
{
    private readonly HttpListener _listener = new();
    private readonly WebBridgeConfig _config;
    private readonly Action<string> _warn;

    public BridgeHttpServer(WebBridgeConfig config, Action<string> warn)
    {
        _config = config;
        _warn = warn;
        _listener.Prefixes.Add($"http://{config.Bind}:{config.Port}/");
    }

    public RouteRegistry Routes { get; } = new();

    public void Start()
    {
        _listener.Start();
        _ = Task.Run(ListenAsync);
    }

    private async Task ListenAsync()
    {
        while (_listener.IsListening)
        {
            HttpListenerContext context;
            try
            {
                context = await _listener.GetContextAsync();
            }
            catch (ObjectDisposedException)
            {
                return;
            }
            catch (HttpListenerException)
            {
                // A client that hung up. The next one is fine.
                continue;
            }
            _ = Task.Run(() => HandleAsync(context));
        }
    }

    private async Task HandleAsync(HttpListenerContext context)
    {
        var request = context.Request;
        try
        {
            var (status, body) = await AnswerAsync(request);
            Send(context.Response, status, body, request.Headers["Origin"]);
        }
        catch (Exception ex) when (ex is HttpListenerException or IOException or ObjectDisposedException)
        {
            // The hub stopped waiting.
        }
        catch (Exception ex)
        {
            _warn($"Couldn't answer {request.HttpMethod} {request.Url?.AbsolutePath}: {ex.Message}");
        }
        finally
        {
            context.Response.Close();
        }
    }

    private async Task<(int Status, JsonNode Body)> AnswerAsync(HttpListenerRequest request)
    {
        // A web page that isn't on this computer has no business here.
        if (!IsAllowed(request.Headers["Origin"]))
            return (403, Problem("origin_not_allowed", "This page isn't allowed to use the bridge."));
        if (request.HttpMethod == "OPTIONS")
            return (204, null);

        var path = request.Url?.AbsolutePath ?? "/";
        if (
            path.TrimEnd('/') != "/health"
            && !TokenAuthenticator.IsAuthorized(
                request.Headers["Authorization"],
                request.Headers["X-Oasis-Instance-Id"],
                _config.Token,
                _config.InstanceId
            )
        )
            return (401, Problem("unauthorized", "Missing or wrong token or instance id."));

        if (Routes.Match(request.HttpMethod, path) is not (var route, var param))
            return (404, Problem("not_found", $"This version of the WebBridge plugin has no {request.HttpMethod} {path}."));

        try
        {
            return (200, await route.Handler(new RouteRequest(request, param)));
        }
        catch (Exception ex) when (ex is FormatException or JsonException)
        {
            return (400, Problem("bad_request", ex.Message));
        }
        catch (BridgeException ex)
        {
            return (409, Problem("not_possible", ex.Message));
        }
        catch (Exception ex)
        {
            _warn($"{request.HttpMethod} {path} failed: {ex.Message}");
            return (500, Problem("internal_error", ex.Message));
        }
    }

    private bool IsAllowed(string origin)
    {
        if (string.IsNullOrEmpty(origin))
            return true;
        if (!Uri.TryCreate(origin, UriKind.Absolute, out var from))
            return false;
        if (from.Scheme is "http" or "https" && from.IsLoopback)
            return true;
        foreach (var entry in _config.AllowedOrigins)
            if (
                Uri.TryCreate(entry, UriKind.Absolute, out var allowed)
                && allowed.GetLeftPart(UriPartial.Authority) == from.GetLeftPart(UriPartial.Authority)
            )
                return true;
        return false;
    }

    private static JsonNode Problem(string error, string message) =>
        new JsonObject { ["error"] = error, ["message"] = message };

    private static void Send(HttpListenerResponse response, int status, JsonNode body, string origin)
    {
        response.StatusCode = status;
        response.Headers["Cache-Control"] = "no-store";
        response.Headers["X-Content-Type-Options"] = "nosniff";
        if (!string.IsNullOrEmpty(origin))
        {
            // Only reached with an origin that was allowed, or to say that it wasn't.
            response.Headers["Access-Control-Allow-Origin"] = origin;
            response.Headers["Vary"] = "Origin";
            response.Headers["Access-Control-Allow-Headers"] = "Authorization, X-Oasis-Instance-Id, Content-Type";
            response.Headers["Access-Control-Allow-Methods"] = "GET, POST, PATCH, OPTIONS";
        }
        if (status == 204)
            return;

        var bytes = Encoding.UTF8.GetBytes(body?.ToJsonString() ?? "null");
        response.ContentType = "application/json; charset=utf-8";
        response.ContentLength64 = bytes.Length;
        response.OutputStream.Write(bytes);
    }
}
