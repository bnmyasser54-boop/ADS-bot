using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json.Nodes;
using System.Threading.Tasks;

namespace RSBot.WebBridge.Server;

internal sealed record Route(string Method, string[] Path, Func<RouteRequest, Task<JsonNode>> Handler);

/// <summary>Which code answers which address. A part of the path that starts with ":" matches anything.</summary>
internal sealed class RouteRegistry
{
    private readonly List<Route> _routes = new();

    public void Register(string method, string path, Func<RouteRequest, Task<JsonNode>> handler) =>
        _routes.Add(new Route(method, Parts(path), handler));

    public void Register(string method, string path, Func<RouteRequest, JsonNode> handler) =>
        Register(method, path, request => Task.FromResult(handler(request)));

    /// <summary>The route for a request and what its ":" part was. Null when there is none.</summary>
    public (Route Route, string Param)? Match(string method, string path)
    {
        var parts = Parts(path);
        foreach (var route in _routes)
        {
            if (
                !route.Method.Equals(method, StringComparison.OrdinalIgnoreCase)
                || route.Path.Length != parts.Length
                || !route.Path.Zip(parts).All(pair => IsParam(pair.First) || Same(pair.First, pair.Second))
            )
                continue;
            var at = Array.FindIndex(route.Path, IsParam);
            return (route, at < 0 ? "" : parts[at]);
        }
        return null;
    }

    private static string[] Parts(string path) => path.Split('/', StringSplitOptions.RemoveEmptyEntries);

    private static bool IsParam(string part) => part.StartsWith(':');

    private static bool Same(string left, string right) => left.Equals(right, StringComparison.OrdinalIgnoreCase);
}
