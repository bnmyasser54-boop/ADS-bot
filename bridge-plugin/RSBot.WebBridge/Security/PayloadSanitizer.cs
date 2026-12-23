using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace RSBot.WebBridge.Security;

/// <summary>
///     Removes credential-bearing values from any payload before it crosses
///     the wire. This is a second line of defence after the service-level
///     mapping — the service never selects a sensitive field, but a defence in
///     depth means even a mistake in the mapping can't leak a secret.
/// </summary>
public static class PayloadSanitizer
{
    private static readonly HashSet<string> SensitiveNames = new(StringComparer.OrdinalIgnoreCase)
    {
        "token", "authtoken", "bearertoken", "bridgetoken", "ticket",
        "password", "passwords", "passwordkey",
        "username", "login", "loginpassword", "secondarypassword",
        "staticcaptcha", "captcha", "staticcaptchavalue",
        "pk2key", "pk2", "autologin", "autologindata",
        "proxyuser", "proxyuserpassword", "proxypassword", "proxycredential", "proxycredentials",
        "authorization", "x-oasis-token", "x-oasis-instance",
        "secret", "apikey", "apikeyvalue", "sessionid", "tokenowner", "refreshtoken",
        "accesstoken", "emailsignintoken", "sessionkey",
    };

    /// <summary>
    ///     Removes every sensitive field from a JSON payload. Unknown fields
    ///     pass through untouched. Returns a new JsonNode; never mutates input.
    /// </summary>
    public static JsonNode Sanitize(JsonNode node, string propertyPath = "")
    {
        switch (node)
        {
            case JsonObject obj:
                var keys = new List<string>();
                foreach (var pair in obj) keys.Add(pair.Key);
                foreach (var key in keys)
                {
                    var value = obj[key];
                    if (IsSensitiveName(key))
                    {
                        obj.Remove(key);
                        continue;
                    }
                    obj[key] = Sanitize(value, propertyPath + "." + key);
                }
                return obj;

            case JsonArray arr:
                for (var i = 0; i < arr.Count; i++)
                    arr[i] = Sanitize(arr[i], propertyPath + "[]");
                return arr;

            default:
                return node;
        }
    }

    private static bool IsSensitiveName(string key)
    {
        if (string.IsNullOrWhiteSpace(key)) return false;
        return SensitiveNames.Contains(key) ||
               key.EndsWith("Token", StringComparison.OrdinalIgnoreCase) ||
               key.EndsWith("Password", StringComparison.OrdinalIgnoreCase) ||
               key.EndsWith("Secret", StringComparison.OrdinalIgnoreCase) ||
               key.EndsWith("Captcha", StringComparison.OrdinalIgnoreCase);
    }
}
