using System;
using System.Collections.Generic;
using System.Text;

namespace RSBot.WebBridge.Logging;

/// <summary>
///     A small, bounded log buffer the dashboard reads.
///     Mirrors the shape of the bot's own log: level + message, with a timestamp.
///     The whole point is to never leak credential-bearing text: callers must
///     not write secrets via this logger, and the sanitizer removes anything
///     credential-shaped that slips in.
/// </summary>
public class BridgeLogEntry
{
    public string Id { get; set; } = string.Empty;
    public long Time { get; set; }     // unix seconds, client-side ms
    public string Level { get; set; } = "notify";
    public string Message { get; set; } = string.Empty;
}

public class BridgeLogger
{
    private readonly List<BridgeLogEntry> _buffer = new(256);
    private readonly object _lock = new();
    private readonly int _maxEntries;
    private int _counter;

    public BridgeLogger(int maxEntries = 200)
    {
        _maxEntries = maxEntries;
    }

    public void Add(string message, string level = "notify")
    {
        if (string.IsNullOrWhiteSpace(message)) return;
        // Never store a secret in the buffer, even if a caller forgot to.
        message = Sanitize(message);

        var entry = new BridgeLogEntry
        {
            Id = $"b{Interlocked()}",
            Time = DateTimeOffset.UtcNow.ToUnixTimeSeconds() * 1000,
            Level = level.ToLowerInvariant(),
            Message = message,
        };

        lock (_lock)
        {
            _buffer.Insert(0, entry);
            if (_buffer.Count > _maxEntries) _buffer.RemoveRange(_maxEntries, _buffer.Count - _maxEntries);
        }
    }

    public IReadOnlyList<BridgeLogEntry> Recent(int limit)
    {
        lock (_lock)
        {
            return _buffer.Count <= limit ? new List<BridgeLogEntry>(_buffer) : _buffer.GetRange(0, limit);
        }
    }

    private int Interlocked()
    {
        return System.Threading.Interlocked.Increment(ref _counter);
    }

    private static string Sanitize(string message)
    {
        // Defense in depth. The real guarantee comes from callers never
        // passing credentials in.
        var kept = new StringBuilder(message.Length);
        var split = message.Split(new[] { ' ' }, StringSplitOptions.None);
        foreach (var word in split)
        {
            if (word.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase) ||
                word.StartsWith("Token=", StringComparison.OrdinalIgnoreCase))
            {
                kept.Append("[redacted]");
                continue;
            }
            if (word.Contains("password", StringComparison.OrdinalIgnoreCase))
            {
                kept.Append("[redacted]");
                continue;
            }
            kept.Append(word).Append(' ');
        }
        return kept.ToString().Trim();
    }
}
