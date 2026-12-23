using System.Windows.Forms;
using RSBot.Core.Plugins;
using RSBot.Core;

namespace RSBot.WebBridge;

/// <summary>
///     Minimal settings view so the plugin is visible as a tab in the bot's UI.
///     The actual configuration is provisioned by the dashboard/Tauri orchestrator,
///     not by this tab.
/// </summary>
public class WebBridgeView : IPluginView
{
    public string InternalName => "RSBot.WebBridge";
    public string DisplayName => "Web Bridge";
    public bool DisplayAsTab => true;
    public int Index => 100;
    public bool RequireIngame => false;

    public Control View => _view ??= Build();

    private Control _view;

    private Control Build()
    {
        var panel = new Panel
        {
            Dock = DockStyle.Fill,
            Padding = new System.Windows.Forms.Padding(24),
        };
        var title = new Label
        {
            Text = "Web Bridge",
            Dock = DockStyle.Top,
            AutoSize = false,
            Font = new System.Drawing.Font("Segoe UI", 14f, System.Drawing.FontStyle.Bold),
            Padding = new System.Windows.Forms.Padding(0, 0, 0, 8),
        };
        var body = new Label
        {
            Text = "The local bridge for the OasisBot Hub dashboard.\r\n\r\n"
                 + "Configure it from the dashboard's account dialog.\r\n"
                 + "Config file: User/WebBridge/<instance id>.json\r\n\r\n"
                 + "API: GET /status  GET /logs  GET /config  PATCH /config\r\n"
                 + "       GET /data  GET /items  POST /commands/{command}\r\n"
                 + "       GET /identity  POST /auth/ticket  GET /health\r\n"
                 + "       WS /events (short-lived ticket required)",
            Dock = DockStyle.Fill,
            AutoSize = false,
            ForeColor = System.Drawing.Color.LightGray,
            Font = new System.Drawing.Font("Segoe UI", 10f),
            TextAlign = System.Drawing.ContentAlignment.TopLeft,
        };
        panel.Controls.Add(body);
        panel.Controls.Add(title);
        return panel;
    }

    public void Translate()
    {
        // Static strings; nothing to translate yet.
    }
}
