using RSBot.Core;

namespace RSBot.WebBridge.Services;

/// <summary>
///     Reads non-sensitive network metadata from OasisBot's proxy settings.
///     The plugin never sees, logs, or returns the proxy password.
/// </summary>
public static class NetworkInfoService
{
    public static Protocol.NetworkInfoPayload Read()
    {
        try
        {
            var proxy = GlobalConfig.Profile?.Bot?.Proxy;
            return new Protocol.NetworkInfoPayload
            {
                ProxyEnabled = proxy?.IsActive == true,
                ProxyHost = proxy?.Ip ?? string.Empty,
                ProxyPort = (int)(proxy?.Port ?? 0),
                ProxyVersion = (int)(proxy?.Version ?? 0),
                BindIp = GlobalConfig.Profile?.Bot?.BindIp ?? string.Empty,
                ObservedExitIp = string.Empty,
                LastProxyTestAt = string.Empty,
            };
        }
        catch
        {
            return new Protocol.NetworkInfoPayload { ProxyEnabled = false };
        }
    }
}
