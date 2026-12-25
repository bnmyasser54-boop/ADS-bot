using System;
using System.Diagnostics;
using System.Globalization;
using System.Threading.Tasks;
using System.Windows.Forms;
using RSBot.Core;
using RSBot.Core.Components;
using RSBot.Core.Event;
using RSBot.Core.Network;
using RSBot.WebBridge.Interop;
using RSBot.WebBridge.Protocol;

namespace RSBot.WebBridge.Services;

/// <summary>Starts, hides and leaves the game client, like the buttons in the bot's General tab.</summary>
internal sealed class GameClient
{
    /// <summary>For a bot without windows. With them, the General tab knows.</summary>
    private bool _visible = true;

    public GameClient() =>
        EventManager.SubscribeEvent(
            "OnStartClient",
            new Action(() =>
            {
                _visible = !GlobalConfig.Profile.Bot.HideOnStartClient;
                // That tab says "visible" even after hiding the client itself.
                if (!_visible)
                    _ = Task.Delay(1000).ContinueWith(_ => BotUi.Run(() => Remember(false)));
            })
        );

    private static bool HasWindows => Kernel.PluginManager?.ExtensionsViews?.ContainsKey("RSBot.General") == true;

    private bool Visible => HasWindows ? Upstream.GeneralClientVisible.Get<bool>(Upstream.GeneralView.Get()) : _visible;

    public object Read()
    {
        var version = Game.ReferenceManager?.VersionInfo;
        var mode =
            Game.Clientless ? "clientless"
            : ClientManager.IsRunning ? "client"
            : "none";
        var process = ClientProcess();
        return new
        {
            Mode = mode,
            Visible = mode == "client" && Visible,
            Version = version == null
                ? ""
                : ((1000 + version.Version) / 1000m).ToString("0.000", CultureInfo.InvariantCulture),
            // A HWND is a pointer, so send it as text rather than a JSON number.
            ProcessId = ProcessId(process),
            Window = WindowHandle(process),
        };
    }

    /// <summary>ClientManager keeps its process private; the other versions we support have the same field.</summary>
    private static Process ClientProcess()
    {
        try
        {
            return Upstream.ClientProcess.Get<Process>();
        }
        catch
        {
            return null;
        }
    }

    private static int ProcessId(Process process)
    {
        try
        {
            return process == null || process.HasExited ? 0 : process.Id;
        }
        catch
        {
            return 0;
        }
    }

    private static string WindowHandle(Process process)
    {
        try
        {
            if (process == null || process.HasExited)
                return null;
            var handle = process.MainWindowHandle;
            return handle == IntPtr.Zero ? null : handle.ToString();
        }
        catch
        {
            // The client can exit or still be creating its window between reads.
            return null;
        }
    }

    public async Task<Reply> StartAsync()
    {
        if (Game.Clientless || ClientManager.IsRunning)
            throw new BridgeException("The game is already running.");
        var manager = Upstream.GeneralManager.Get(Upstream.GeneralPlugin.Get());
        return await Finish((Task)Upstream.StartClient.Call(manager), "The client is still starting.");
    }

    public async Task<Reply> StartClientlessAsync()
    {
        if (Game.Clientless || ClientManager.IsRunning)
            throw new BridgeException("The game is already running.");
        var bot = GlobalConfig.Profile.Bot;
        if (!bot.EnableAutomatedLogin || string.IsNullOrEmpty(bot.AutoLoginAccountUsername))
            throw new BridgeException("Turn on automated login and choose an account first.");
        return await Finish((Task)Upstream.StartClientless.Call(), "Still starting clientless.");
    }

    public Reply GoClientless()
    {
        if (Game.Clientless)
            throw new BridgeException("The bot already runs clientless.");
        if (!ClientManager.IsRunning || Game.Player == null)
            throw new BridgeException("Log a character in with the client first.");
        Upstream.GoClientless.Call();
        return Game.Clientless ? Reply.Done() : Reply.Failed("The bot couldn't switch. Its log says why.");
    }

    public Reply Toggle()
    {
        if (Game.Clientless || !ClientManager.IsRunning)
            throw new BridgeException("There is no client to show or hide.");
        var show = !Visible;
        ClientManager.SetVisible(show);
        _visible = show;
        BotUi.Run(() => Remember(show));
        return Reply.Done(show ? "Client shown" : "Client hidden");
    }

    private static void Remember(bool visible)
    {
        var view = Upstream.GeneralView.Get();
        Upstream.GeneralClientVisible.Set(view, visible);
        BotUi.Show(
            view,
            Upstream.GeneralHideButton,
            LanguageManager.GetLang(visible ? "Hide" : "Show") + " Client"
        );
    }

    /// <summary>The bot shows or hides its own window about the queue.</summary>
    public Reply TogglePendingWindow()
    {
        if (!Upstream.QueuePending.Get<bool>())
            throw new BridgeException("The bot isn't waiting for a server.");
        var shown = BotUi.Run(() =>
        {
            var window = (Form)Upstream.PendingWindow.Get();
            if (window.Visible)
                window.Hide();
            else
                Upstream.ShowPendingWindow.Call(window, Upstream.GeneralView.Get());
        });
        return shown ? Reply.Done() : Reply.Failed("This bot runs without windows.");
    }

    public Reply LeaveQueue()
    {
        if (!Upstream.QueuePending.Get<bool>())
            throw new BridgeException("The bot isn't waiting for a server.");
        PacketManager.SendPacket(new Packet(0x610F, false, false, [0x01]), PacketDestination.Server);
        return Reply.Done();
    }

    /// <summary>The hub gives up after 15 seconds, so anything slower goes on by itself.</summary>
    public static async Task<Reply> Finish(Task task, string unfinished)
    {
        if (await Task.WhenAny(task, Task.Delay(10_000)) != task)
        {
            _ = task.ContinueWith(
                late => Log.Error($"[WebBridge] {late.Exception?.GetBaseException().Message}"),
                TaskContinuationOptions.OnlyOnFaulted
            );
            return Reply.Done(unfinished);
        }
        await task;
        return Reply.Done();
    }
}
