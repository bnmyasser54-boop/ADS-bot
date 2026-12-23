using System;
using System.Drawing;
using System.Windows.Forms;
using RSBot.Core.Plugins;
using RSBot.WebBridge.Configuration;

namespace RSBot.WebBridge;

/// <summary>A tab in the bot, so it's easy to see that the plugin loaded and where it listens.</summary>
public class WebBridgeView : IPluginView
{
    private Control _view;

    public string InternalName => "RSBot.WebBridge";
    public string DisplayName => "Web Bridge";
    public bool DisplayAsTab => true;
    public int Index => 100;
    public bool RequireIngame => false;

    public Control View => _view ??= Build();

    public void Translate() { }

    private static Control Build()
    {
        var text = new Label { Dock = DockStyle.Fill, Font = new Font("Segoe UI", 10f) };
        var panel = new Panel { Dock = DockStyle.Fill, Padding = new Padding(24) };
        panel.Controls.Add(text);
        panel.VisibleChanged += (_, _) => Refresh(panel, text);
        panel.ParentChanged += (_, _) =>
        {
            // The theme can be changed while this tab is open.
            if (panel.Parent is { } tabs)
                tabs.BackColorChanged += (_, _) => Refresh(panel, text);
        };
        return panel;
    }

    private static void Refresh(Control panel, Label text)
    {
        text.Text =
            "Connects this bot to the OasisBot Hub.\r\n\r\n"
            + (WebBridgePlugin.Instance?.State ?? "Not started.")
            + "\r\n\r\n"
            + (
                string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable(WebBridgeConfigStore.EnvToken))
                    ? "The hub didn't open this bot, so the hub can't find it by itself. Close this bot and use \"Open bot\" "
                        + "in the hub. To keep it open, copy its address, instance ID and token into the hub's Bridge "
                        + "connection. The token is in User\\WebBridge, in the bot's folder."
                    : "The hub opened this bot and connects to it by itself."
            );

        // The bot's theme only reaches its own controls. This picks black or white the way they do.
        var back = panel.Parent?.BackColor ?? panel.BackColor;
        var luminance = (0.299 * back.R + 0.587 * back.G + 0.114 * back.B) / 255;
        text.ForeColor = luminance > 0.5 ? Color.Black : Color.White;
        panel.Invalidate(true);
    }
}
