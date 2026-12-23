using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using System.Threading.Channels;
using RSBot.WebBridge.Protocol;

namespace RSBot.WebBridge.Server;

/// <summary>
///     The WebSocket hub. One reader loop and one writer loop per client,
///     connected through a bounded channel. The hub never blocks on a slow
///     client: a client whose queue is full is dropped, never awaited.
/// </summary>
public class BridgeWebSocketHub : IDisposable
{
    public class Options
    {
        /// <summary>Validates the one-time ticket from the handshake query string.</summary>
        public Func<string, bool> ValidateTicket { get; set; }
        public Func<string, bool> IsOriginAllowed { get; set; }
        public Func<string> BuildHello { get; set; }
        // (type, command name, request id) → raw JSON result frame
        public Func<string, string, string, Task<string>> DispatchCommand { get; set; }
        public Action<string> OnLog { get; set; }
    }

    public const int MaxFrameBytes = 64 * 1024;

    private readonly Options _options;
    private readonly List<Client> _clients = new();
    private readonly object _lock = new();
    private readonly System.Threading.Timer _heartbeat;
    private volatile bool _stop;

    public BridgeWebSocketHub(Options options)
    {
        _options = options;
        _heartbeat = new System.Threading.Timer(_ => PingAll(), null, TimeSpan.FromSeconds(15), TimeSpan.FromSeconds(15));
    }

    public override string ToString() => $"[BridgeWebSocketHub] {_clients.Count} clients";

    /// <summary>
    ///     Validates the handshake and spawns the connection loop. Returns
    ///     synchronously so the HTTP loop is never blocked.
    /// </summary>
    public void HandleUpgrade(HttpListenerRequest request, HttpListenerResponse response)
    {
        var origin = request.Headers["Origin"];
        if (_options.IsOriginAllowed != null && !_options.IsOriginAllowed(origin))
        {
            RespondForbidden(response);
            return;
        }

        var ticket = request.QueryString["ticket"];
        if (string.IsNullOrWhiteSpace(ticket) || !_options.ValidateTicket(ticket))
        {
            RespondForbidden(response);
            return;
        }

        if (request.Headers["Sec-WebSocket-Key"] is not { Length: > 0 } key ||
            request.Headers["Sec-WebSocket-Version"] != "13")
        {
            RespondForbidden(response);
            return;
        }

        try
        {
            response.StatusCode = 101;
            response.AppendHeader("Upgrade", "websocket");
            response.AppendHeader("Connection", "Upgrade");
            response.AppendHeader("Sec-WebSocket-Accept", ComputeAccept(key));
            response.ContentLength64 = 0;
            // HttpListener commits the response when the client stream is first read/written.
        }
        catch
        {
            return;
        }

        var client = new Client(request.InputStream, response.OutputStream, this);
        lock (_lock) _clients.Add(client);
        _ = client.RunAsync();
    }

    private class Client : IDisposable
    {
        private readonly BridgeWebSocketHub _hub;
        private readonly Stream _input;
        private readonly Stream _output;
        private readonly Channel<string> _outbound;
        private readonly CancellationTokenSource _cts = new();
        public bool Closed { get; private set; }
        public string InstanceId { get; set; } = string.Empty;

        public Client(Stream input, Stream output, BridgeWebSocketHub hub)
        {
            _hub = hub;
            _input = input;
            _output = output;
            _outbound = Channel.CreateBounded<string>(new BoundedChannelOptions(64)
            {
                FullMode = BoundedChannelFullMode.DropWrite,
                SingleReader = true,
                SingleWriter = false,
            });
        }

        public void Send(string message)
        {
            if (Closed || _cts.IsCancellationRequested) return;
            // DropWrite mode: never block the caller, never grow memory.
            _outbound.Writer.TryWrite(message);
        }

        public async Task RunAsync()
        {
            try
            {
                Send(_hub.OptionsBuildHello());
                var writerTask = Task.Run(WriterAsync);
                var readerTask = Task.Run(ReaderAsync);
                await Task.WhenAny(writerTask, readerTask);
            }
            catch { }
            finally
            {
                Closed = true;
                try { _input?.Dispose(); } catch { }
                try { _output?.Dispose(); } catch { }
            }
        }

        private async Task WriterAsync()
        {
            try
            {
                while (!_cts.IsCancellationRequested && !Closed)
                {
                    if (!await _outbound.Reader.WaitToReadAsync(_cts.Token)) break;
                    while (_outbound.Reader.TryRead(out var message))
                    {
                        var data = Encoding.UTF8.GetBytes(message);
                        var header = BuildHeader(data.Length, 0x1); // text frame
                        await _output.WriteAsync(header, 0, header.Length);
                        await _output.WriteAsync(data, 0, data.Length); // server→client frames are unmasked
                        await _output.FlushAsync();
                    }
                }
            }
            catch { }
        }

        private async Task ReaderAsync()
        {
            try
            {
                while (!_cts.IsCancellationRequested)
                {
                    var header = await ReadExactAsync(2);
                    if (header == null) return;
                    var fin = (header[0] & 0x80) != 0;
                    var opcode = header[0] & 0x0F;
                    var masked = (header[1] & 0x80) != 0;
                    var length = header[1] & 0x7F;

                    if (length == 126)
                    {
                        var ext = await ReadExactAsync(2);
                        if (ext == null) return;
                        length = (ext[0] << 8) | ext[1];
                    }
                    else if (length == 127)
                    {
                        var ext = await ReadExactAsync(8);
                        if (ext == null) return;
                        length = 0;
                        foreach (var b in ext) length = (length << 8) | b;
                    }

                    if (length > MaxFrameBytes)
                    {
                        Send(JsonSerializer.Serialize(new
                        {
                            v = 1,
                            type = MessageType.Error,
                            error = "payload_too_large",
                            message = "Message exceeds the frame limit",
                        }));
                        return;
                    }

                    var mask = masked ? await ReadExactAsync(4) : null;
                    if (masked && mask == null) return;

                    if (opcode == 0x8) return; // close
                    if (opcode == 0x9) // ping
                    {
                        var payload = await ReadExactAsync(length);
                        if (payload != null) await SendPongAsync(masked && mask != null ? mask : null, payload);
                        continue;
                    }
                    if (opcode == 0xA) // pong — liveness observer
                    {
                        await ReadExactAsync(length);
                        continue;
                    }

                    // Text (0x1) or binary (0x2) or continuation (0x0): treat the whole frame as a message.
                    var body = await ReadExactAsync(length);
                    if (body == null) return;

                    if (masked && mask != null)
                    {
                        for (var i = 0; i < body.Length; i++)
                            body[i] ^= mask[i % 4];
                    }

                    if (!fin)
                        Send(JsonSerializer.Serialize(new
                        {
                            v = 1,
                            type = MessageType.Error,
                            error = "fragmented_message",
                            message = "Fragmented messages are not supported",
                        }));

                    await HandleMessageAsync(Encoding.UTF8.GetString(body));
                }
            }
            catch { }
            finally { _cts.Cancel(); }
        }

        private async Task HandleMessageAsync(string raw)
        {
            var error = ProtocolValidator.Validate(raw, null, out var envelope);
            if (error != null)
            {
                Send(JsonSerializer.Serialize(new
                {
                    v = 1,
                    type = MessageType.Error,
                    error = error,
                    message = "Invalid message",
                }));
                return;
            }

            switch (envelope.Type)
            {
                case MessageType.Hello:
                    InstanceId = envelope.Payload.ValueKind == JsonValueKind.Object &&
                                 envelope.Payload.TryGetProperty("instanceId", out var id)
                        ? id.GetString() ?? ""
                        : "";
                    Send(JsonSerializer.Serialize(new
                    {
                        v = 1,
                        type = MessageType.AuthResult,
                        payload = new { ok = true, instanceId = InstanceId },
                    }));
                    break;

                case MessageType.Ping:
                    Send(JsonSerializer.Serialize(new
                    {
                        v = 1,
                        type = MessageType.Pong,
                        ts = DateTimeOffset.UtcNow.ToUnixTimeSeconds(),
                    }));
                    break;

                case MessageType.Subscribe:
                case MessageType.CommandRequest:
                    try
                    {
                        var command = envelope.Payload.ValueKind == JsonValueKind.Object &&
                                      envelope.Payload.TryGetProperty("command", out var c)
                            ? c.GetString()
                            : "";
                        var result = await _hub.DispatchCommandAsync(
                            envelope.Type, command, envelope.Id ?? "");
                        if (!string.IsNullOrEmpty(result)) Send(result);
                    }
                    catch (Exception ex)
                    {
                        Send(JsonSerializer.Serialize(new
                        {
                            v = 1,
                            type = MessageType.Error,
                            error = "command_failed",
                            message = ex.Message,
                            id = envelope.Id,
                        }));
                    }
                    break;
            }
        }

        private async Task<byte[]> ReadExactAsync(int count)
        {
            if (count == 0) return Array.Empty<byte>();
            var buffer = new byte[count];
            var offset = 0;
            while (offset < count)
            {
                var read = await _input.ReadAsync(buffer, offset, count - offset);
                if (read <= 0) return null;
                offset += read;
            }
            return buffer;
        }

        private async Task SendPongAsync(byte[] mask, byte[] payload)
        {
            try
            {
                if (mask != null)
                {
                    for (var i = 0; i < payload.Length; i++)
                        payload[i] ^= mask[i % 4];
                }
                var header = BuildHeader(payload.Length, 0xA);
                await _output.WriteAsync(header, 0, header.Length);
                await _output.WriteAsync(payload, 0, payload.Length);
                await _output.FlushAsync();
            }
            catch { }
        }

        private static byte[] BuildHeader(int length, byte opcode)
        {
            var header = new byte[14];
            var count = 0;
            header[count++] = (byte)(0x80 | (opcode & 0x0F)); // fin=1
            header[count++] = 0x00; // unmasked server→client
            if (length < 126)
            {
                header[count++] = (byte)length;
            }
            else if (length < 65536)
            {
                header[count++] = 126;
                header[count++] = (byte)(length >> 8);
                header[count++] = (byte)(length & 0xFF);
            }
            else
            {
                header[count++] = 127;
                for (var i = 7; i >= 0; i--)
                    header[count++] = (byte)((length >> (8 * i)) & 0xFF);
            }
            var result = new byte[count];
            Array.Copy(header, result, count);
            return result;
        }

        public void Dispose()
        {
            try { _input?.Dispose(); } catch { }
            try { _output?.Dispose(); } catch { }
            _cts.Cancel();
        }
    }

    /// <summary>
    ///     Dispatch the client's command through the hub's registered handler.
    /// </summary>
    internal async Task<string> DispatchCommandAsync(string type, string command, string id)
    {
        try
        {
            return await _options.DispatchCommand(type, command, id);
        }
        catch (Exception ex)
        {
            return JsonSerializer.Serialize(new
            {
                v = 1,
                type = MessageType.CommandResult,
                id,
                payload = new { ok = false, message = ex.Message },
            });
        }
    }

    private string OptionsBuildHello() => _options.BuildHello?.Invoke() ?? "";

    /// <summary>
    ///     Sends a frame to every live client. Slow clients are dropped by the channel bound.
    /// </summary>
    public void SendToAll(string payload)
    {
        if (_stop) return;
        List<Client> snapshot;
        lock (_lock) snapshot = _clients.Where(c => !c.Closed).ToList();
        foreach (var client in snapshot)
            client.Send(payload);
    }

    private void PingAll()
    {
        if (_stop) return;
        List<Client> snapshot;
        lock (_lock) snapshot = _clients.Where(c => !c.Closed).ToList();
        foreach (var client in snapshot)
            client.Send(JsonSerializer.Serialize(new
            {
                v = 1,
                type = MessageType.Ping,
                ts = DateTimeOffset.UtcNow.ToUnixTimeSeconds(),
            }));
        lock (_lock) _clients.RemoveAll(c => c.Closed);
    }

    private static string ComputeAccept(string key)
    {
        var combined = key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
        var hash = SHA1.HashData(Encoding.UTF8.GetBytes(combined));
        return Convert.ToBase64String(hash);
    }

    private void RespondForbidden(HttpListenerResponse response)
    {
        try
        {
            var body = Encoding.UTF8.GetBytes("{\"error\":\"forbidden\",\"message\":\"Unauthorized WebSocket handshake\"}");
            response.StatusCode = 403;
            response.ContentType = "application/json";
            response.ContentLength64 = body.Length;
            response.OutputStream.Write(body, 0, body.Length);
            response.Close();
        }
        catch { }
    }

    public void Dispose()
    {
        _stop = true;
        try { _heartbeat.Dispose(); } catch { }
        List<Client> snapshot;
        lock (_lock) snapshot = _clients.ToList();
        foreach (var client in snapshot)
            try { client.Dispose(); } catch { }
        _clients.Clear();
    }
}
