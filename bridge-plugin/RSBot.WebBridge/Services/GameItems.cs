using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json.Nodes;
using System.Threading.Tasks;
using RSBot.Core;
using RSBot.Core.Client.ReferenceObjects;
using RSBot.Core.Network;
using RSBot.Core.Objects;
using RSBot.Core.Objects.Inventory;
using RSBot.WebBridge.Interop;
using RSBot.WebBridge.Protocol;

namespace RSBot.WebBridge.Services;

/// <summary>What the bot's Inventory tab can do with an item.</summary>
internal static class GameItems
{
    private const byte Full = 0xFF;

    public static bool IsReverseScroll(InventoryItem item) =>
        item.Record is { TypeID1: 3, TypeID2: 3, TypeID3: 3, TypeID4: 3 };

    private static InventoryItem Find(JsonObject input)
    {
        var container = Json.Text(input["container"]);
        var slot = (byte)Json.To(input["slot"], typeof(byte));
        var item = container switch
        {
            "" or "inventory" => Game.Player.Inventory.GetItemAt(slot),
            "grabPet" => Game.Player.AbilityPet?.Inventory?.GetItemAt(slot),
            _ => throw new BridgeException("The bot can only do that with the inventory and the pet."),
        };
        return item ?? throw new BridgeException("That item isn't there any more.");
    }

    private static bool InPet(JsonObject input) => Json.Text(input["container"]) == "grabPet";

    public static Reply Use(JsonObject input)
    {
        var item = Find(input);
        if (InPet(input))
            throw new BridgeException("Move it to the character first.");
        if (item.Record.CanUse == ObjectUseType.No)
            throw new BridgeException("That item can't be used.");
        return item.Use() ? Reply.Done() : Reply.Failed("The game didn't confirm it.");
    }

    public static Reply Drop(JsonObject input)
    {
        var inPet = InPet(input);
        return Find(input).Drop(inPet, inPet ? Game.Player.AbilityPet.UniqueId : null)
            ? Reply.Done()
            : Reply.Failed("That item can't be dropped.");
    }

    public static Reply Move(JsonObject input)
    {
        var item = Find(input);
        var pet = Game.Player.AbilityPet ?? throw new BridgeException("No pet is out.");

        if (Json.Text(input["to"]) == "inventory")
        {
            if (!InPet(input))
                throw new BridgeException("That item is already with the character.");
            return pet.MoveItemToPlayer(item.Slot) != Full
                ? Reply.Done()
                : Reply.Failed("The inventory is full, or the game didn't confirm it.");
        }

        if (InPet(input))
            throw new BridgeException("That item is already with the pet.");
        var free = pet.Inventory.GetFreeSlot();
        if (pet.Inventory.Full || free == Full)
            throw new BridgeException("The pet is full.");

        var packet = new Packet(0x7034);
        packet.WriteByte(InventoryOperation.SP_MOVE_ITEM_PC_PET);
        packet.WriteUInt(pet.UniqueId);
        packet.WriteByte(item.Slot);
        packet.WriteByte(free);
        PacketManager.SendPacket(packet, PacketDestination.Server);
        return Reply.Done();
    }

    /// <summary>A reverse return scroll goes to the last recall, the last death, or a place on the map.</summary>
    public static Reply ReverseReturn(JsonObject input)
    {
        var item = Find(input);
        if (!IsReverseScroll(item))
            throw new BridgeException("That isn't a reverse return scroll.");

        bool used;
        if (input["to"] is JsonObject target)
        {
            var name = Json.Text(target["place"]);
            var place = BotData.ReversePlaces().FirstOrDefault(place => place.Name == name);
            if (place.Name == null)
                throw new BridgeException("That place isn't on the list any more.");
            used = item.UseTo(7, place.Id);
        }
        else
            used = Json.Text(input["to"]) switch
            {
                "recall" => item.UseTo(2),
                "death" => item.UseTo(3),
                _ => throw new FormatException("expected recall, death or a place"),
            };
        return used ? Reply.Done() : Reply.Failed("The game didn't confirm it.");
    }

    public static Reply Sort(JsonObject input)
    {
        if (Json.Text(input["container"]) != "inventory")
            throw new BridgeException("The bot can only sort the character's inventory.");
        if (Game.Player.Inventory.IsSorting)
            throw new BridgeException("The inventory is being sorted already.");
        // Moves one item after another, which can take a while.
        _ = Task.Run(() => Game.Player?.Inventory?.Sort());
        return Reply.Done();
    }

    /* -------------------------------------------------------------- search */

    private const int MaxResults = 200;

    /// <summary>The fourth type id of each weapon. The first three are 3, 1, 6.</summary>
    private static readonly Dictionary<string, byte> Weapons = new()
    {
        ["sword"] = 2,
        ["blade"] = 3,
        ["spear"] = 4,
        ["glaive"] = 5,
        ["bow"] = 6,
        ["sword1h"] = 7,
        ["sword2h"] = 8,
        ["axe"] = 9,
        ["warlockRod"] = 10,
        ["staff"] = 11,
        ["crossbow"] = 12,
        ["dagger"] = 13,
        ["harp"] = 14,
        ["clericRod"] = 15,
    };

    private static readonly string[] Slots = ["head", "shoulder", "chest", "legs", "hand", "boots"];

    /// <summary>The bot's own item search, with the filter from the hub's Items page.</summary>
    public static object Search(Func<string, string> query)
    {
        var reference = Game.ReferenceManager;
        if (reference == null || reference.ItemData.Count == 0)
            throw new BridgeException("The bot hasn't loaded the game's files yet.");

        string[] List(string name) => query(name).Split(',', StringSplitOptions.RemoveEmptyEntries);
        byte Degree(string name) => byte.TryParse(query(name), out var degree) ? degree : (byte)0;

        var gender = List("gender");
        var results = reference
            .GetFilteredItems(
                Filters(List("race"), List("armor"), List("slots"), List("kinds")),
                Degree("degreeFrom"),
                Degree("degreeTo"),
                gender is ["male"] ? ObjectGender.Male
                    : gender is ["female"] ? ObjectGender.Female
                    : ObjectGender.Neutral,
                query("rareOnly") == "true",
                query("name").Trim()
            )
            .DistinctBy(item => item.CodeName)
            .ToList();

        return new
        {
            Items = results
                .Take(MaxResults)
                .Select(item => new
                {
                    Code = item.CodeName,
                    Name = item.GetRealName(true),
                    Icon = Pictures.Icon(item.AssocFileIcon),
                    Level = item.ReqLevel1,
                    Gender = item.IsEquip && item.ReqGender < 2 ? ((ObjectGender)item.ReqGender).ToString() : null,
                }),
            Total = results.Count,
        };
    }

    private static List<TypeIdFilter> Filters(string[] race, string[] armor, string[] slots, string[] kinds)
    {
        var filters = new List<TypeIdFilter>();
        // Choosing neither race means both.
        var chinese = race.Contains("chinese") || !race.Contains("european");
        var european = race.Contains("european") || !race.Contains("chinese");

        void Equipment(byte type, int slot) => filters.Add(new TypeIdFilter(3, 1, type, (byte)slot));

        foreach (var kind in kinds)
            if (Weapons.TryGetValue(kind, out var weapon))
                Equipment(6, weapon);

        var types = new List<byte>();
        foreach (var (name, china, europe) in new (string, byte, byte)[] { ("clothes", 1, 9), ("light", 2, 10), ("heavy", 3, 11) })
        {
            // A body part without a kind of clothes means any kind.
            if (armor.Length > 0 ? !armor.Contains(name) : slots.Length == 0)
                continue;
            if (chinese)
                types.Add(china);
            if (european)
                types.Add(europe);
        }
        foreach (var type in types)
            for (var slot = 0; slot < Slots.Length; slot++)
                if (slots.Length == 0 || slots.Contains(Slots[slot]))
                    Equipment(type, slot + 1);

        foreach (var (name, slot) in new[] { ("earring", 1), ("necklace", 2), ("ring", 3) })
        {
            if (!kinds.Contains(name))
                continue;
            if (chinese)
                Equipment(5, slot);
            if (european)
                Equipment(12, slot);
        }
        if (kinds.Contains("shield"))
        {
            if (chinese)
                Equipment(4, 1);
            if (european)
                Equipment(4, 2);
        }

        if (kinds.Contains("alchemy"))
        {
            for (byte type = 1; type <= 3; type++)
                filters.Add(new TypeIdFilter(3, 3, 10, type));
            for (byte type = 1; type <= 10; type++)
                filters.Add(new TypeIdFilter(3, 3, 11, type));
        }
        if (kinds.Contains("quest"))
            filters.Add(new TypeIdFilter(item => item is RefObjItem { IsQuest: true }));
        if (kinds.Contains("ammo"))
        {
            filters.Add(new TypeIdFilter(3, 3, 4, 1));
            filters.Add(new TypeIdFilter(3, 3, 4, 2));
        }
        if (kinds.Contains("coin"))
            filters.Add(new TypeIdFilter(3, 3, 5, 1));
        if (kinds.Contains("other"))
            filters.Add(new TypeIdFilter { CompareByTypeID2 = true, TypeID2 = 3 });

        if (filters.Count == 0)
            filters.Add(new TypeIdFilter { CompareByTypeID1 = true, TypeID1 = 3 });
        return filters;
    }
}
