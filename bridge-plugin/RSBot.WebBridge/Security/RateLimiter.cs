using System;
using System.Collections.Generic;

namespace RSBot.WebBridge.Security;

/// <summary>
///     A fixed-window rate limiter keyed by string. Thread-safe.
///     Buckets older than the window are discarded so memory stays bounded.
/// </summary>
public class RateLimiter
{
    private sealed class Bucket
    {
        public int Count;
        public long WindowStart;
    }

    private readonly Dictionary<string, Bucket> _buckets = new();
    private readonly object _lock = new();
    private readonly int _limit;
    private readonly TimeSpan _window;
    private readonly long _nowUnixSeconds;

    public RateLimiter(int limitPerWindow, TimeSpan window)
    {
        _limit = limitPerWindow;
        _window = window;
        _nowUnixSeconds = 0; // computed per call
    }

    /// <summary>
    ///     Returns true when the request passes, false when it was rate limited.
    /// </summary>
    public bool TryConsume(string key)
    {
        var now = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
        lock (_lock)
        {
            Prune(now);
            if (!_buckets.TryGetValue(key, out var bucket))
            {
                _buckets[key] = new Bucket { Count = 1, WindowStart = now };
                return true;
            }

            if (now - bucket.WindowStart >= _window.TotalSeconds)
            {
                bucket.Count = 1;
                bucket.WindowStart = now;
                return true;
            }

            if (bucket.Count >= _limit)
                return false;

            bucket.Count++;
            return true;
        }
    }

    /// <summary>
    ///     Removes stale buckets so memory stays bounded.
    /// </summary>
    private void Prune(long now)
    {
        if (_buckets.Count < 128) return;
        var stale = new List<string>();
        foreach (var (k, b) in _buckets)
            if (now - b.WindowStart >= _window.TotalSeconds * 2)
                stale.Add(k);
        foreach (var k in stale) _buckets.Remove(k);
    }
}
