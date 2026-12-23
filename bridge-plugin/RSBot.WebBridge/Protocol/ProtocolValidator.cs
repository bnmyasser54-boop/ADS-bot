using System;
using System.Text.Json;

namespace RSBot.WebBridge.Protocol;

/// <summary>
///     Validates incoming WebSocket envelopes. The rules are strict in shape
///     and loose in everything else: unknown optional fields are ignored.
/// </summary>
public static class ProtocolValidator
{
    public const int MaxEnvelopeBytes = 64 * 1024;
    public const int MaxIdLength = 80;
    public const int MaxTimestampSkewSeconds = 24 * 60 * 60;

    /// <summary>
    ///     Returns null when the envelope is valid, otherwise a structured error code.
    /// </summary>
    public static string Validate(string raw, string expectedType, out BridgeEnvelope envelope)
    {
        envelope = null;
        if (string.IsNullOrWhiteSpace(raw))
            return "empty_message";

        if (System.Text.Encoding.UTF8.GetByteCount(raw) > MaxEnvelopeBytes)
            return "payload_too_large";

        try
        {
            envelope = JsonSerializer.Deserialize<BridgeEnvelope>(raw, Options);
        }
        catch (Exception ex)
        {
            return "malformed_json";
        }

        if (envelope == null)
            return "malformed_envelope";

        if (envelope.V != 1)
            return "unsupported_version";

        if (string.IsNullOrWhiteSpace(envelope.Type))
            return "missing_type";

        if (expectedType != null && envelope.Type != expectedType)
            return "unexpected_type";

        if (envelope.Id != null && envelope.Id.Length > MaxIdLength)
            return "id_too_long";

        var age = Math.Abs(DateTimeOffset.UtcNow.ToUnixTimeSeconds() - envelope.Ts);
        if (envelope.Ts > 0 && age > MaxTimestampSkewSeconds)
            return "timestamp_out_of_range";

        if (envelope.Type == MessageType.CommandRequest)
        {
            if (envelope.Payload.ValueKind != JsonValueKind.Object)
                return "payload_must_be_object";
        }

        return null;
    }

    public static bool IsClientMessage(string type) => MessageType.IsClient(type);

    private static readonly JsonSerializerOptions Options = new()
    {
        ReadCommentHandling = JsonCommentHandling.Skip,
        AllowTrailingCommas = true,
    };
}
