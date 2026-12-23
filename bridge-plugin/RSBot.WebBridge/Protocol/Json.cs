using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace RSBot.WebBridge.Protocol;

/// <summary>What a command or action answers with.</summary>
internal sealed record Reply(bool Ok, string Message = "", string Value = null)
{
    public static Reply Done(string message = "", string value = null) => new(true, message, value);

    public static Reply Failed(string message) => new(false, message);
}

/// <summary>Conversions between the bot's values and the hub's JSON. Bad input throws, it never becomes a zero.</summary>
internal static class Json
{
    private static readonly JsonSerializerOptions Options = new() { PropertyNamingPolicy = JsonNamingPolicy.CamelCase };

    /// <summary>Works with anonymous types, lists and dictionaries.</summary>
    public static JsonNode Of(object value) => JsonSerializer.SerializeToNode<object>(value, Options);

    /// <summary>World coordinates the way the game shows them.</summary>
    public static double Coordinate(float value) => float.IsFinite(value) ? Math.Round(value, 1) : 0;

    public static bool Bool(JsonNode node) =>
        node is JsonValue value && value.TryGetValue(out bool result)
            ? result
            : throw new FormatException("expected true or false");

    public static double Number(JsonNode node) =>
        node is JsonValue value && value.TryGetValue(out double result) && double.IsFinite(result)
            ? result
            : throw new FormatException("expected a number");

    public static int Int(JsonNode node) => Convert.ToInt32(Number(node));

    public static uint Id(JsonNode node) => Convert.ToUInt32(Number(node));

    public static string Text(JsonNode node) =>
        node == null ? string.Empty
        : node is JsonValue value && value.TryGetValue(out string result) ? result ?? string.Empty
        : throw new FormatException("expected text");

    public static List<string> Texts(JsonNode node) =>
        Items(node).Select(Text).Where(text => !string.IsNullOrWhiteSpace(text)).Distinct().ToList();

    public static List<uint> Ids(JsonNode node) => Items(node).Select(Id).Where(id => id != 0).Distinct().ToList();

    public static JsonArray Items(JsonNode node) => node as JsonArray ?? throw new FormatException("expected a list");

    public static JsonObject Object(JsonNode node) =>
        node as JsonObject ?? throw new FormatException("expected an object");

    /// <summary>Reads a value for a setting of the given type.</summary>
    public static object To(JsonNode node, Type type)
    {
        if (type == typeof(bool))
            return Bool(node);
        if (type == typeof(string))
            return Text(node);
        if (type == typeof(List<string>))
            return Texts(node);
        if (type.IsEnum)
            return Enum.TryParse(type, Text(node), true, out var parsed)
                ? parsed
                : throw new FormatException($"\"{Text(node)}\" isn't one of the choices");

        var number = Nullable.GetUnderlyingType(type) ?? type;
        return node == null && number != type
            ? null
            : Convert.ChangeType(Number(node), number, CultureInfo.InvariantCulture);
    }
}
