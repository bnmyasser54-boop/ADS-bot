using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Text.Json.Nodes;
using RSBot.Core;
using RSBot.Core.Client.ReferenceObjects;
using RSBot.Core.Components;
using RSBot.Core.PlayerConfigProfile;
using RSBot.WebBridge.Protocol;

namespace RSBot.WebBridge.Services;

/// <summary>What the bot buys in each store. Saved as "PACKAGE_CODE|amount".</summary>
internal static class ShoppingLists
{
    private static readonly (string Name, Func<TownConfig, List<string>> Read, Action<TownConfig, List<string>> Write)[] Stores =
    [
        ("potion", town => town.PotionGroup, (town, rows) => town.PotionGroup = rows),
        ("stable", town => town.StableGroup, (town, rows) => town.StableGroup = rows),
        ("protector", town => town.ProtectorGroup, (town, rows) => town.ProtectorGroup = rows),
        ("weapon", town => town.WeaponGroup, (town, rows) => town.WeaponGroup = rows),
        ("accessory", town => town.AccessoryGroup, (town, rows) => town.AccessoryGroup = rows),
    ];

    private static IEnumerable<(string Code, int Amount)> Parse(IEnumerable<string> rows) =>
        (rows ?? [])
            .Select(row => row.Split('|'))
            .Where(parts => parts.Length == 2 && int.TryParse(parts[1], out _))
            .Select(parts => (parts[0], int.Parse(parts[1], CultureInfo.InvariantCulture)));

    public static object Read() =>
        Stores.ToDictionary(
            store => store.Name,
            store => Parse(store.Read(PlayerConfig.Profile.Shopping)).Select(row => new { row.Code, row.Amount }).ToList()
        );

    public static void Write(JsonNode value)
    {
        var lists = Json.Object(value);
        var next = Stores
            .Where(store => lists.ContainsKey(store.Name))
            .Select(store =>
                (
                    store.Write,
                    Rows: Json.Items(lists[store.Name])
                        .Select(Json.Object)
                        .Select(row => $"{Json.Text(row["code"])}|{Math.Clamp(Json.Int(row["amount"]), 1, 10_000)}")
                        .ToList()
                )
            )
            .ToList();
        foreach (var (write, rows) in next)
            write(PlayerConfig.Profile.Shopping, rows);
    }

    /// <summary>Hands the saved lists and switches to the running bot, which works from its own copies.</summary>
    public static void Apply()
    {
        var town = PlayerConfig.Profile.Shopping;
        ShoppingManager.Enabled = town.Enabled;
        ShoppingManager.RepairGear = town.RepairGear;
        ShoppingManager.SellPetItems = town.SellPetItems;
        ShoppingManager.StorePetItems = town.StorePetItems;
        ShoppingManager.SellFilter = new List<string>(town.SellList ?? []);
        ShoppingManager.StoreFilter = new List<string>(town.StoreList ?? []);

        var goods = new Dictionary<RefShopGood, int>();
        foreach (var (code, amount) in Stores.SelectMany(store => Parse(store.Read(town))))
            if (Game.ReferenceManager?.GetRefShopGood(code) is { } good)
                goods[good] = amount;
        ShoppingManager.ShoppingList = goods;
    }
}

/// <summary>What the bot picks up. Saved as "ITEM_CODE|True" when the pet should leave it to the character.</summary>
internal static class PickupRules
{
    private static List<(string Code, bool OnlyCharacter)> Rows =>
        (PlayerConfig.Profile.Shopping.PickupList ?? [])
            .Select(row => row.Split('|'))
            .Where(parts => parts.Length == 2 && bool.TryParse(parts[1], out _))
            .Select(parts => (parts[0], bool.Parse(parts[1])))
            .ToList();

    public static List<string> Codes(bool onlyCharacter) =>
        Rows.Where(row => !onlyCharacter || row.OnlyCharacter).Select(row => row.Code).ToList();

    public static void WriteCodes(JsonNode value)
    {
        var alone = Codes(true).ToHashSet();
        Save(Json.Texts(value).Select(code => (code, alone.Contains(code))));
    }

    public static void WriteOnlyCharacter(JsonNode value)
    {
        var alone = Json.Texts(value).ToHashSet();
        Save(Rows.Select(row => (row.Code, alone.Contains(row.Code))));
    }

    private static void Save(IEnumerable<(string Code, bool OnlyCharacter)> rows) =>
        PlayerConfig.Profile.Shopping.PickupList = rows.Select(row => $"{row.Code}|{row.OnlyCharacter}").ToList();

    /// <summary>The running bot reads its own copy of the list, changed in place because it can't be replaced.</summary>
    public static void Apply()
    {
        var wanted = Rows.ToHashSet();
        PickupManager.PickupFilter.RemoveAll(row => !wanted.Contains(row));
        PickupManager.PickupFilter.AddRange(wanted.Except(PickupManager.PickupFilter).ToList());
    }
}
