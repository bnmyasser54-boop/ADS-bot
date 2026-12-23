using System;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using RSBot.Core.Event;

namespace RSBot.WebBridge.Interop;

/// <summary>
///     The bot's own windows. They write everything they show back into the
///     settings, so a change made from the hub has to reach them as well.
/// </summary>
internal static class BotUi
{
    private const int TimeoutMs = 5_000;

    /// <summary>The bot's main window. Null while it starts, and when it runs headless.</summary>
    private static Form MainWindow
    {
        get
        {
            try
            {
                return Application
                    .OpenForms.Cast<Form>()
                    .FirstOrDefault(form => form.GetType().Name == "Main" && form.IsHandleCreated && !form.IsDisposed);
            }
            catch (InvalidOperationException)
            {
                // A window opened or closed in the middle of this.
                return null;
            }
        }
    }

    /// <summary>
    ///     Runs something on the thread the bot's windows live on. Returns false
    ///     when there are no windows, in which case it didn't run.
    /// </summary>
    public static bool Run(Action action)
    {
        var window = MainWindow;
        if (window == null)
            return false;
        if (!window.InvokeRequired)
        {
            action();
            return true;
        }

        var done = new TaskCompletionSource();
        window.BeginInvoke(() =>
        {
            try
            {
                action();
                done.SetResult();
            }
            catch (Exception ex)
            {
                done.SetException(ex);
            }
        });
        if (!((IAsyncResult)done.Task).AsyncWaitHandle.WaitOne(TimeoutMs))
            throw new BridgeException("OasisBot's window didn't answer in time.");
        done.Task.GetAwaiter().GetResult();
        return true;
    }

    /// <summary>Fires one of the bot's events, on the windows' thread when there are any.</summary>
    public static void Announce(string name)
    {
        if (!Run(() => EventManager.FireEvent(name)))
            EventManager.FireEvent(name);
    }

    /// <summary>Sets a control in one of the bot's windows, if it isn't already like that.</summary>
    public static void Show(object view, Member control, object value)
    {
        var target = control.Get(view);
        var property = value switch
        {
            bool => "Checked",
            decimal => "Value",
            int => "SelectedIndex",
            _ => "Text",
        };
        var info = target.GetType().GetProperty(property);
        if (info != null && !Equals(info.GetValue(target), value))
            info.SetValue(target, value);
    }

    /// <summary>Opens a file window on top of everything. Null when it was cancelled.</summary>
    public static string PickFile(string title, string filter)
    {
        string path = null;
        Exception problem = null;
        var thread = new Thread(() =>
        {
            try
            {
                using var owner = new Form
                {
                    ShowInTaskbar = false,
                    FormBorderStyle = FormBorderStyle.None,
                    StartPosition = FormStartPosition.CenterScreen,
                    Opacity = 0,
                    TopMost = true,
                };
                owner.Show();
                owner.Activate();
                using var dialog = new OpenFileDialog { Title = title, Filter = filter };
                if (dialog.ShowDialog(owner) == DialogResult.OK)
                    path = dialog.FileName;
            }
            catch (Exception ex)
            {
                problem = ex;
            }
        })
        {
            IsBackground = true,
        };
        thread.SetApartmentState(ApartmentState.STA);
        thread.Start();
        thread.Join();
        return problem == null ? path : throw problem;
    }
}
