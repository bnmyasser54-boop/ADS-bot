using System.Drawing;
using System.Windows.Forms;
using RSBot.Core.Plugins;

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
        panel.VisibleChanged += (_, _) =>
            text.Text =
                "Connects this bot to the OasisBot Hub.\r\n\r\n"
                + (WebBridgePlugin.Instance?.State ?? "Not started.")
                + "\r\n\r\nThe hub gives each bot its port and token when it opens it. For a bot you opened yourself, "
                + "they are in User\\WebBridge, in the bot's folder.";
        return panel;
    }
}
