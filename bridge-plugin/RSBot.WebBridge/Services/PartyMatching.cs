using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.Linq;
using System.Text.Json.Nodes;
using System.Threading.Tasks;
using RSBot.Core;
using RSBot.Core.Client.ReferenceObjects;
using RSBot.Core.Objects.Party;
using RSBot.WebBridge.Interop;
using RSBot.WebBridge.Protocol;

namespace RSBot.WebBridge.Services;

internal sealed record PartyEntry(
    uint Id,
    string Race,
    string Leader,
    string Title,
    string Purpose,
    int Members,
    int MaxMembers,
    int MinLevel,
    int MaxLevel
);

/// <summary>The game's list of parties that look for members.</summary>
internal sealed class PartyMatching
{
    /// <summary>The hub waits 15 seconds for an answer, and one page takes about half of one.</summary>
    private static readonly TimeSpan SearchTime = TimeSpan.FromSeconds(9);

    private readonly object _lock = new();
    private List<PartyEntry> _entries = new();
    private int _page = 1;
    private int _pages = 1;
    private Task _autoMatch = Task.CompletedTask;

    private static object Matching =>
        Upstream.PartyMatching.Get() ?? throw new BridgeException("No character is in game.");

    private static uint OwnId => Upstream.PartyMatching.Get() is { } matching ? Upstream.MatchingId.Get<uint>(matching) : 0;

    public object Read()
    {
        lock (_lock)
            return new { Entries = _entries, Own = Own(), Page = _page, Pages = _pages };
    }

    /// <summary>What this character has listed, if anything.</summary>
    private static PartyEntry Own()
    {
        var id = OwnId;
        if (id == 0)
            return null;
        var config = PlayerConfig.Profile.Party.Matching;
        var settings = (PartySettings)Upstream.MatchingSettings.Call(Matching, Game.Party);
        return new PartyEntry(
            id,
            Race(Game.Player.Race),
            Game.Player.Name,
            config.Title ?? "",
            config.Purpose.ToString(),
            Math.Max(1, Game.Party?.Members?.Count ?? 0),
            settings.MaxMember,
            config.LevelFrom,
            config.LevelTo
        );
    }

    private static string Race(ObjectCountry country) => country == ObjectCountry.Europe ? "European" : "Chinese";

    /// <summary>One page of the list, counted from 0 like the game does. Null when the server refused.</summary>
    private static (List<PartyEntry> Entries, int Page, int Pages)? Request(int page)
    {
        var list = Upstream.MatchingList.Call(Matching, (byte)Math.Clamp(page, 0, 255), true, false);
        if (list == null)
            return null;
        var entries = ((IEnumerable)Upstream.ListParties.Get(list) ?? Array.Empty<object>())
            .Cast<object>()
            .Select(entry => new PartyEntry(
                Upstream.EntryId.Get<uint>(entry),
                Race(Upstream.EntryRace.Get<ObjectCountry>(entry)),
                Upstream.EntryLeader.Get<string>(entry) ?? "",
                Upstream.EntryTitle.Get<string>(entry) ?? "",
                Upstream.EntryPurpose.Get<PartyPurpose>(entry).ToString(),
                Upstream.EntryMembers.Get<byte>(entry),
                Upstream.EntrySettings.Get<PartySettings>(entry).MaxMember,
                Upstream.EntryMinLevel.Get<byte>(entry),
                Upstream.EntryMaxLevel.Get<byte>(entry)
            ))
            .DistinctBy(entry => entry.Id)
            .ToList();
        return (entries, Upstream.ListPage.Get<byte>(list), Math.Max(1, (int)Upstream.ListPages.Get<byte>(list)));
    }

    /// <summary>
    ///     The server only knows pages. Without a filter the hub gets the page it
    ///     asked for, with one all pages are searched and the matches come as one.
    /// </summary>
    public Reply Search(JsonObject filter)
    {
        var name = Json.Text(filter["name"]).Trim();
        var purpose = Json.Text(filter["purpose"]);
        var from = Json.Int(filter["levelFrom"]);
        var to = Json.Int(filter["levelTo"]);
        var everything = name.Length == 0 && purpose is "All" or "" && from <= 1 && to >= 140;

        bool Matches(PartyEntry entry) =>
            entry.Leader.Contains(name, StringComparison.OrdinalIgnoreCase)
            && (purpose is "All" or "" || entry.Purpose == purpose)
            && entry.MinLevel <= to
            && entry.MaxLevel >= from;

        if (everything)
        {
            var page = Request(Json.Int(filter["page"]) - 1) ?? throw new BridgeException("The server didn't send the list.");
            lock (_lock)
                (_entries, _page, _pages) = (page.Entries, page.Page + 1, page.Pages);
            return Reply.Done();
        }

        var found = new List<PartyEntry>();
        var clock = Stopwatch.StartNew();
        var searched = 0;
        var pages = 1;
        while (searched < pages && clock.Elapsed < SearchTime)
        {
            if (Request(searched) is not { } page)
                break;
            pages = page.Pages;
            found.AddRange(page.Entries.Where(Matches));
            searched++;
        }
        if (searched == 0)
            throw new BridgeException("The server didn't send the list.");
        lock (_lock)
            (_entries, _page, _pages) = (found.DistinctBy(entry => entry.Id).ToList(), 1, 1);
        return Reply.Done(searched < pages ? $"Searched the first {searched} of {pages} pages." : "");
    }

    public Reply Join(uint id)
    {
        if (Game.Party?.IsInParty == true)
            throw new BridgeException("The character is already in a party.");
        // Waits for the leader's answer, up to 10 seconds.
        return (bool)Upstream.MatchingJoin.Call(Matching, id)
            ? Reply.Done()
            : Reply.Failed("The leader said no, or didn't answer.");
    }

    /// <summary>Asks one party after another. Each leader has 10 seconds, so the result comes in the log.</summary>
    public Reply AutoMatch()
    {
        if (Game.Party?.IsInParty == true)
            throw new BridgeException("The character is already in a party.");
        if (!_autoMatch.IsCompleted)
            throw new BridgeException("Already looking for a party.");

        _autoMatch = Task.Run(() =>
        {
            try
            {
                var level = Game.Player.Level;
                var purpose = PlayerConfig.Profile.Party.Matching.Purpose.ToString();
                var asked = 0;
                for (var number = 0; number < 5 && Request(number) is { } page && number < page.Pages; number++)
                    foreach (
                        var entry in page.Entries.Where(entry =>
                            entry.Purpose == purpose
                            && entry.Members < entry.MaxMembers
                            && entry.MinLevel <= level
                            && entry.MaxLevel >= level
                            && entry.Id != OwnId
                        )
                    )
                    {
                        if (Game.Party.IsInParty || asked == 5)
                            break;
                        asked++;
                        if ((bool)Upstream.MatchingJoin.Call(Matching, entry.Id))
                        {
                            Log.Notify($"[Party] Joined {entry.Leader}'s party.");
                            return;
                        }
                    }
                Log.Notify(
                    asked == 0
                        ? "[Party] No listed party fits this character."
                        : $"[Party] Asked {asked} parties, none of them let the character in."
                );
            }
            catch (Exception ex)
            {
                Log.Error($"[Party] Looking for a party failed: {ex.Message}");
            }
        });
        return Reply.Done("The log says how it goes.");
    }

    /// <summary>Lists the party, or changes what is already listed, with the saved matching settings.</summary>
    public Reply Publish()
    {
        var change = OwnId != 0;
        var done = (bool)(change ? Upstream.MatchingChange : Upstream.MatchingCreate).Call(Matching);
        return done ? Reply.Done(change ? "Entry changed" : "") : Reply.Failed("The server didn't accept the entry.");
    }

    public Reply Delete()
    {
        if (OwnId == 0)
            throw new BridgeException("This character has nothing listed.");
        Upstream.MatchingDelete.Call(Matching);
        return Reply.Done();
    }
}
