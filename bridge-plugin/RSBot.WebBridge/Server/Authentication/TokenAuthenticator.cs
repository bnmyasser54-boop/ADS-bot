using System;
using System.Text;

namespace RSBot.WebBridge.Server.Authentication;

/// <summary>
///     Validates the two things every bridge request must carry:
///       1. Authorization: Bearer &lt;token&gt;
///       2. X-Oasis-Instance-Id: &lt;instanceId&gt;
///     The token is compared in constant time; the instance id is compared
///     against ours exactly — the dashboard keys every request to the right bridge.
/// </summary>
internal static class TokenAuthenticator
{
    public static bool IsAuthorized(
        string authorizationHeader,
        string instanceIdHeader,
        string expectedToken,
        string expectedInstanceId)
    {
        if (string.IsNullOrWhiteSpace(authorizationHeader) ||
            string.IsNullOrWhiteSpace(instanceIdHeader))
            return false;

        if (!authorizationHeader.StartsWith("Bearer ", StringComparison.Ordinal))
            return false;

        var provided = authorizationHeader.Substring("Bearer ".Length).Trim();
        if (string.IsNullOrEmpty(provided) || string.IsNullOrEmpty(expectedToken))
            return false;

        var tokenMatch = ConstantTimeEquals(provided, expectedToken);
        var instanceMatch = string.Equals(instanceIdHeader.Trim(), expectedInstanceId, StringComparison.Ordinal);

        return tokenMatch && instanceMatch;
    }

    /// <summary>
    ///     Constant-time comparison so the timing of the response doesn't
    ///     leak how much of the token matched.
    /// </summary>
    public static bool ConstantTimeEquals(string a, string b)
    {
        var aBytes = Encoding.UTF8.GetBytes(a);
        var bBytes = Encoding.UTF8.GetBytes(b);
        var max = Math.Max(aBytes.Length, bBytes.Length);
        var diff = aBytes.Length ^ bBytes.Length;
        for (var i = 0; i < max; i++)
            diff |= (i < aBytes.Length ? aBytes[i] : (byte)0) ^ (i < bBytes.Length ? bBytes[i] : (byte)0);
        return diff == 0;
    }
}
