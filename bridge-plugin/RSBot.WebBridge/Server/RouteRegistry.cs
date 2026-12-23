using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace RSBot.WebBridge.Server;

/// <summary>
///     A route record. Method + path template, e.g. GET /status.
/// </summary>
public class Route
{
    public string Method { get; set; } = "GET";
    public string Path { get; set; } = "/";
    public Func<RouteContext, System.Threading.Tasks.Task<JsonNode>> Handler { get; set; }
}

/// <summary>
///     The single registration point for HTTP routes. Keeping dispatch off the
///     request path keeps the server easy to audit.
/// </summary>
public class RouteRegistry
{
    private readonly List<Route> _routes = new();

    public void Register(string method, string path, Func<RouteContext, System.Threading.Tasks.Task<JsonNode>> handler)
    {
        _routes.Add(new Route { Method = method.ToUpperInvariant(), Path = path, Handler = handler });
    }

    /// <summary>
    ///     Finds the route for the request or returns null when the path is unknown.
    /// </summary>
    public Route Match(string method, string path)
    {
        method = method.ToUpperInvariant();
        path = path.TrimEnd('/');
        if (path.Length == 0) path = "/";

        foreach (var route in _routes)
        {
            if (route.Method != method) continue;
            if (Matches(route.Path, path)) return route;
        }
        return null;
    }

    private static bool Matches(string routePath, string path)
    {
        routePath = routePath.TrimEnd('/');
        if (routePath == "/") return path == "/";

        var routeSegments = routePath.Split('/').Where(s => s.Length > 0).ToArray();
        var pathSegments = path.Split('/').Where(s => s.Length > 0).ToArray();
        if (routeSegments.Length != pathSegments.Length) return false;

        for (var i = 0; i < routeSegments.Length; i++)
        {
            var segment = routeSegments[i];
            if (segment.StartsWith(":"))
            {
                if (pathSegments[i].Length == 0) return false;
                continue;
            }
            if (!string.Equals(segment, pathSegments[i], StringComparison.OrdinalIgnoreCase))
                return false;
        }
        return true;
    }

    /// <summary>
    ///     Used for the :param segment.
    /// </summary>
    public static string GetParam(string routePath, string path)
    {
        var routeSegments = routePath.Split('/').Where(s => s.Length > 0).ToArray();
        var pathSegments = path.Split('/').Where(s => s.Length > 0).ToArray();
        for (var i = 0; i < routeSegments.Length; i++)
        {
            var segment = routeSegments[i];
            if (segment.StartsWith(":"))
                return pathSegments[i];
        }
        return string.Empty;
    }
}
