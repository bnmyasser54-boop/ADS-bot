using System;
using System.Collections;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json.Nodes;
using RSBot.Core;
using RSBot.WebBridge.Interop;
using RSBot.WebBridge.Protocol;

namespace RSBot.WebBridge.Services;

/// <summary>The logins saved in the bot's General tab. Passwords go in and never come back out.</summary>
internal static class GameAccounts
{
    private static readonly string[] Channels = ["Joymax", "JCPlanet"];

    /// <summary>Null until the bot has loaded them.</summary>
    private static IList Saved => Upstream.SavedAccounts.Get<IList>();

    private static object Find(string username) =>
        string.IsNullOrEmpty(username)
            ? null
            : Saved?.Cast<object>().FirstOrDefault(account => Upstream.AccountUsername.Get<string>(account) == username);

    public static object Read() =>
        (Saved?.Cast<object>() ?? [])
            .Select(account => new
            {
                Username = Upstream.AccountUsername.Get<string>(account) ?? "",
                Server = Upstream.AccountServer.Get<string>(account) ?? "",
                Channel = Upstream.AccountChannel.Get<byte>(account) == 2 ? Channels[1] : Channels[0],
                Characters = Characters(account),
            })
            .ToList();

    public static string SelectedCharacter(string username)
    {
        var account = Find(username);
        return account == null ? "" : Upstream.AccountCharacter.Get<string>(account) ?? "";
    }

    public static void SelectCharacter(string username, string character)
    {
        var account = Find(username);
        if (account == null)
        {
            if (character.Length > 0)
                throw new BridgeException("Choose an account first.");
            return;
        }
        // The bot's window drops a name it hasn't seen on the account.
        if (character.Length > 0 && !Characters(account).Contains(character))
            throw new BridgeException("The bot hasn't seen that character on this account yet.");
        Upstream.AccountCharacter.Set(account, character);
        Upstream.SaveAccounts.Call();
    }

    private static List<string> Characters(object account) =>
        (Upstream.AccountCharacters.Get<List<string>>(account) ?? []).Where(name => !string.IsNullOrEmpty(name)).ToList();

    public static Reply Save(JsonObject input)
    {
        var accounts = Saved ?? throw new BridgeException("The bot is still loading. Try again in a moment.");
        var username = Json.Text(input["username"]).Trim();
        if (username.Length == 0)
            throw new BridgeException("Enter a username.");
        var password = Json.Text(input["password"]);
        var secondary = Json.Text(input["secondaryPassword"]);

        var account = Find(username);
        var isNew = account == null;
        if (isNew)
        {
            if (password.Length == 0)
                throw new BridgeException("A new account needs a password.");
            account = Upstream.NewAccount.Call();
            Upstream.AccountUsername.Set(account, username);
            Upstream.AccountCharacters.Set(account, new List<string>());
            Upstream.AccountCharacter.Set(account, "");
            Upstream.AccountSecondary.Set(account, "");
        }

        Upstream.AccountServer.Set(account, Json.Text(input["server"]).Trim());
        Upstream.AccountChannel.Set(account, (byte)(Json.Text(input["channel"]) == Channels[1] ? 2 : 1));
        if (password.Length > 0)
            Upstream.AccountPassword.Set(account, password);
        if (secondary.Length > 0)
            Upstream.AccountSecondary.Set(account, secondary);
        if (isNew)
            accounts.Add(account);
        return Store();
    }

    public static Reply Remove(string username)
    {
        var account = Find(username) ?? throw new BridgeException("That account isn't saved in the bot.");
        Saved.Remove(account);
        if (GlobalConfig.Profile.Bot.AutoLoginAccountUsername == username)
        {
            GlobalConfig.Profile.Bot.AutoLoginAccountUsername = "";
            GlobalConfig.Save();
        }
        return Store();
    }

    private static Reply Store()
    {
        Upstream.SaveAccounts.Call();
        ShowInBot();
        return Reply.Done();
    }

    /// <summary>Fills the account list in the bot's General tab again.</summary>
    public static void ShowInBot() =>
        BotUi.Run(() => Upstream.GeneralLoadAccounts.Call(Upstream.GeneralView.Get()));
}
