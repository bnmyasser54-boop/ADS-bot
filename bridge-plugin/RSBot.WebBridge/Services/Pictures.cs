using System;
using System.Collections.Generic;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Text.Json.Nodes;
using RSBot.Core;
using RSBot.Core.Client;
using RSBot.WebBridge.Interop;
using RSBot.WebBridge.Protocol;

namespace RSBot.WebBridge.Services;

/// <summary>
///     The game's own pictures, out of its Media.pk2: icons and the tiles of the
///     minimap. The hub asks for each one once and keeps it.
/// </summary>
internal static class Pictures
{
    /// <summary>One map tile can take 350 KB in a reply, and the hub reads 8 MB at most.</summary>
    private const int MaxPerRequest = 16;

    /// <summary>What a DDJ file has in front of the DDS picture.</summary>
    private const int DdjHeader = 20;

    /// <summary>The only folders the hub gets anything from.</summary>
    private static readonly string[] Folders = [@"icon\", @"minimap\", @"minimap_d\"];

    /// <summary>Where the game keeps an icon it names in its item and skill lists. Null when it names none.</summary>
    public static string Icon(string file) =>
        file != null && file.EndsWith(".ddj", StringComparison.OrdinalIgnoreCase) ? $@"icon\{file}" : null;

    /// <summary>The wanted pictures as base64 PNG by name, and null for anything that isn't one.</summary>
    public static JsonObject Read(JsonObject request)
    {
        var names = Json.Texts(request["names"]);
        if (names.Count > MaxPerRequest)
            throw new FormatException($"at most {MaxPerRequest} pictures at once");
        if (Game.MediaPk2 == null)
            throw new BridgeException("The bot hasn't opened the game's files yet.");

        // The bot reads this archive through one shared stream, from its windows'
        // thread. Anywhere else, two readers could get each other's bytes.
        var files = new Dictionary<string, byte[]>();
        void Load()
        {
            foreach (var name in names)
                files[name] = IsPicture(name) && Game.MediaPk2.FileExists(name) ? Game.MediaPk2.GetFile(name).ReadAllBytes() : null;
        }
        if (!BotUi.Run(Load))
            Load();

        var pictures = new JsonObject();
        foreach (var name in names)
            pictures[name] = Png(files[name]);
        return pictures;
    }

    private static bool IsPicture(string name) =>
        name.EndsWith(".ddj", StringComparison.OrdinalIgnoreCase)
        && !name.Contains("..")
        && Folders.Any(folder => name.StartsWith(folder, StringComparison.OrdinalIgnoreCase));

    private static string Png(byte[] ddj)
    {
        if (ddj == null || ddj.Length <= DdjHeader)
            return null;
        try
        {
            using var picture = DDSImage.ToBitmap(ddj[DdjHeader..]);
            using var png = new MemoryStream();
            picture.Save(png, ImageFormat.Png);
            return Convert.ToBase64String(png.ToArray());
        }
        catch (Exception)
        {
            // A format the bot can't read either. It shows an empty picture then.
            return null;
        }
    }
}
