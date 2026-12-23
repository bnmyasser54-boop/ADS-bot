using System;
using System.Collections.Generic;
using System.Security.Cryptography;
using System.Text;

namespace RSBot.WebBridge.Server.Authentication;

/// <summary>
///     Issues short-lived one-time tickets for the WebSocket handshake.
///     Browsers cannot set custom headers on a WebSocket connection, so the
///     dashboard exchanges the long-lived bearer token for a one-time ticket
///     right before connecting. Tickets expire in seconds and are invalidated
///     the moment one is used.
/// </summary>
public class WebSocketTicketService
{
    private class Ticket
    {
        public string InstanceId;
        public long ExpiresAt; // unix seconds
    }

    private readonly Dictionary<string, Ticket> _issued = new();
    private readonly object _lock = new();
    private readonly TimeSpan _ttl;

    public WebSocketTicketService(TimeSpan? ttl = null)
    {
        _ttl = ttl ?? TimeSpan.FromSeconds(15);
    }

    public string Issue(string instanceId)
    {
        var raw = RandomNumberGenerator.GetBytes(32);
        var ticket = Convert.ToBase64String(raw).Replace('+', '-').Replace('/', '_').TrimEnd('=');

        lock (_lock)
        {
            PruneExpired();
            _issued[ticket] = new Ticket
            {
                InstanceId = instanceId,
                ExpiresAt = DateTimeOffset.UtcNow.Add(_ttl).ToUnixTimeSeconds(),
            };
        }
        return ticket;
    }

    /// <summary>
    ///     Validates and immediately invalidates the ticket. Returns false for
    ///     unknown, expired, or instance-mismatched tickets.
    /// </summary>
    public bool UseOnce(string ticket, string expectedInstanceId)
    {
        if (string.IsNullOrWhiteSpace(ticket)) return false;

        lock (_lock)
        {
            PruneExpired();
            if (!_issued.TryGetValue(ticket, out var record))
                return false;

            _issued.Remove(ticket);
            return string.Equals(record.InstanceId, expectedInstanceId, StringComparison.Ordinal);
        }
    }

    private void PruneExpired()
    {
        var now = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
        var expired = new List<string>();
        foreach (var (key, value) in _issued)
            if (value.ExpiresAt <= now) expired.Add(key);
        foreach (var key in expired) _issued.Remove(key);
    }
}
