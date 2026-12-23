using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Text;
using System.Text.Json.Nodes;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using RSBot.Core;
using RSBot.Core.Client.ReferenceObjects;
using RSBot.Core.Components;
using RSBot.Core.Event;
using RSBot.Core.Objects;
using RSBot.Core.Objects.Party;
using RSBot.Core.Objects.Skill;
using RSBot.Core.Objects.Spawn;
using RSBot.Core.PlayerConfigProfile;
using RSBot.FileSystem;
using RSBot.WebBridge.Interop;
using Action = System.Action;
using Region = RSBot.Core.Objects.Region;

namespace RSBot.WebBridge.Tests;

/// <summary>The bridge finds the bot's main window by this name.</summary>
internal sealed class Main : Form { }

internal static class Program
{
    private const string Token = "test-token";
    private const string Instance = "test-instance";
    private const int Port = 7799;
    private const BindingFlags Any =
        BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Instance | BindingFlags.Static;

    private static readonly HttpClient Http = new() { BaseAddress = new Uri($"http://127.0.0.1:{Port}/") };
    private static int _failures;
    private static int _checks;
    private static Form _window;

    [STAThread]
    private static int Main(string[] args)
    {
        var output = Path.GetFullPath(args.FirstOrDefault() ?? "bridge-replies");
        Directory.CreateDirectory(output);
        Checks.WindowBugs = args.Skip(1).ToArray();

        // The same start as the bot's own Program.cs.
        CultureInfo.CurrentCulture = new CultureInfo("en-US");
        Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);
        Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException);
        Application.ThreadException += (_, e) => Console.WriteLine($"[window] {e.Exception}");
        Environment.SetEnvironmentVariable("OASIS_BRIDGE_PORT", Port.ToString());
        Environment.SetEnvironmentVariable("OASIS_BRIDGE_TOKEN", Token);
        Environment.SetEnvironmentVariable("OASIS_BRIDGE_INSTANCE_ID", Instance);

        var user = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "User");
        if (Directory.Exists(user))
            Directory.Delete(user, true);
        Directory.CreateDirectory(Path.Combine(user, "Logs"));

        EventManager.SubscribeEvent(
            "OnAddLog",
            new Action<string, LogLevel>(
                (message, level) =>
                {
                    if (level >= LogLevel.Warning)
                        Console.WriteLine($"[{level}] {message}");
                }
            )
        );

        GlobalConfig.Load();
        Kernel.Initialize();
        Game.Initialize();
        Kernel.PluginManager.LoadAssemblies();
        Kernel.BotbaseManager.LoadAssemblies();

        _window = new Main { ShowInTaskbar = false, Width = 1000, Height = 800 };
        foreach (var plugin in Kernel.PluginManager.Extensions.Values)
            Attempt($"Starting {plugin.InternalName}", plugin.Initialize);
        foreach (var view in Kernel.PluginManager.ExtensionsViews.Values)
            Attempt($"Opening the {view.InternalName} tab", () => _window.Controls.Add(view.View));
        var training = Kernel.BotbaseManager.Bots.Values.First(bot => bot.Name == "RSBot.Training");
        Attempt("Starting the training botbase", () => Kernel.Bot.SetBotbase(training));
        foreach (var view in Kernel.BotbaseManager.BotsViews.Values.Where(view => view.Name == training.Name))
            Attempt("Opening the training tab", () => _window.Controls.Add(view.View));

        _window.Shown += (_, _) =>
        {
            EventManager.FireEvent("OnInitialized");
            Task.Run(async () =>
            {
                try
                {
                    await Checks.RunAsync(output);
                }
                catch (Exception ex)
                {
                    Check("The checks ran to the end", false, ex.ToString());
                }
                _window.BeginInvoke(() => Application.Exit());
            });
        };
        Application.Run(_window);

        Console.WriteLine($"{_checks - _failures} of {_checks} checks passed.");
        Environment.Exit(_failures == 0 ? 0 : 1);
        return 0;
    }

    private static void Attempt(string what, Action action)
    {
        try
        {
            action();
        }
        catch (Exception ex)
        {
            Console.WriteLine($"[note] {what}: {ex.Message}");
        }
    }

    public static void Check(string what, bool passed, string detail = "")
    {
        _checks++;
        if (passed)
            return;
        _failures++;
        Console.WriteLine($"::error title=Plugin check::{what}. {detail.Replace("\r", "").Replace("\n", "%0A")}");
    }

    /// <summary>Runs on the thread of the bot's windows, like a click in one of them.</summary>
    public static void OnWindow(Action action) => _window.Invoke(action);

    public static async Task<(int Status, JsonNode Body)> Send(string method, string path, JsonNode body = null, string token = Token)
    {
        using var request = new HttpRequestMessage(new HttpMethod(method), path);
        request.Headers.Add("X-Oasis-Instance-Id", Instance);
        // The hub opens a new connection each time too.
        request.Headers.ConnectionClose = true;
        if (token != null)
            request.Headers.Add("Authorization", $"Bearer {token}");
        if (body != null)
            request.Content = new StringContent(body.ToJsonString(), Encoding.UTF8, "application/json");
        using var response = await Http.SendAsync(request);
        return ((int)response.StatusCode, JsonNode.Parse(await response.Content.ReadAsStringAsync()));
    }

    public static async Task<JsonNode> Get(string path) => (await Send("GET", path)).Body;

    public static void SetGame(string property, object value) =>
        typeof(Game).GetProperty(property, Any)!.SetValue(null, value);

    public static object CallPrivate(object target, string method, params object[] arguments) =>
        target.GetType().GetMethod(method, Any)!.Invoke(target, arguments);
}

internal static class Checks
{
    private const uint Attack = 1001;
    private const uint Imbue = 1002;
    private const uint Resurrection = 1003;
    private const uint Teleport = 1004;
    private const uint Buff = 1005;

    /// <summary>Settings that the window of the OasisBot under test gets wrong by itself.</summary>
    public static string[] WindowBugs = [];

    public static async Task RunAsync(string output)
    {
        // The list fills itself when the class is first used.
        RuntimeHelpers.RunClassConstructor(typeof(Upstream).TypeHandle);
        foreach (var member in Member.All.Where(member => !member.Exists))
            Program.Check($"OasisBot has {member}", false);
        Program.Check("The list of OasisBot members isn't empty", Member.All.Count > 100, $"It has {Member.All.Count}");

        Program.OnWindow(Tab);
        await Server();
        await WithoutCharacter();
        Login();
        await Areas();
        await Settings();
        await Account();
        await Feeds();
        await Items();
        await Around();
        await Pictures(output);

        void Save(string name, JsonNode reply) => File.WriteAllText(Path.Combine(output, name), reply.ToJsonString());
        Save("config.json", await Program.Get("config"));
        Save("data.json", await Program.Get("data"));
        Save("status.json", await Program.Get("status"));
        Save("logs.json", await Program.Get("logs"));
        Save("items.json", await Program.Get("items?name=&degreeFrom=0&degreeTo=0&rareOnly=false"));
        var actions = new Services.BotActions(new Services.Feeds(), new Services.PartyMatching(), new Services.GameClient());
        Save("actions.json", new JsonArray(actions.Names.Select(name => (JsonNode)name).ToArray()));
    }

    /// <summary>Draws the bridge's tab the way the bot shows it, and looks for text that stands out.</summary>
    private static void Tab()
    {
        using var window = new Form { ShowInTaskbar = false, Width = 960, Height = 640 };
        var tabs = new SDUI.Controls.WindowPageControl { Dock = DockStyle.Fill };
        window.Controls.Add(tabs);
        var tab = new WebBridgeView().View;
        tabs.Controls.Add(new Panel());
        tabs.Controls.Add(tab);
        window.BackColor = Color.FromArgb(16, 16, 16);
        window.Show();
        tabs.SelectedIndex = 1;
        Readable("dark");

        window.BackColor = Color.White;
        Readable("light, changed while the tab is open");

        void Readable(string theme)
        {
            using var picture = new Bitmap(tab.Width, tab.Height);
            tab.DrawToBitmap(picture, new Rectangle(Point.Empty, tab.Size));
            var back = picture.GetPixel(2, 2).GetBrightness();
            var standsOut = 0;
            for (var y = 0; y < picture.Height; y++)
            for (var x = 0; x < picture.Width; x++)
                if (Math.Abs(picture.GetPixel(x, y).GetBrightness() - back) > 0.5)
                    standsOut++;
            Program.Check(
                $"The bridge's tab can be read ({theme})",
                Math.Abs(back - window.BackColor.GetBrightness()) < 0.1 && standsOut > 500,
                $"Background {back}, {standsOut} dots of text, {tab.Width}x{tab.Height}"
            );
        }

        var text = tab.Controls.OfType<Label>().Single().Text;
        Program.Check("The bridge's tab shows its address", text.Contains("Listening on http://127.0.0.1:7799/"), text);
        Program.Check("The bridge's tab says the hub opened it", text.Contains("The hub opened this bot"), text);
    }

    private static async Task Server()
    {
        Program.Check("Health needs no token", (await Program.Send("GET", "health", token: null)).Status == 200);
        Program.Check("Status needs a token", (await Program.Send("GET", "status", token: null)).Status == 401);
        Program.Check("A wrong token is refused", (await Program.Send("GET", "status", token: "x")).Status == 401);
        Program.Check("An unknown address is a 404", (await Program.Send("GET", "nothing")).Status == 404);
        Program.Check("Status answers", (await Program.Send("GET", "status")).Status == 200);
    }

    private static async Task WithoutCharacter()
    {
        var config = (await Program.Get("config")).AsObject();
        Program.Check(
            "Without a character only the bot's own settings are sent",
            config.Select(section => section.Key).Order().SequenceEqual(["general", "log"]),
            config.ToJsonString()
        );
        await Change("general", "clientType", "Turkey");
        await Change("general", "clientType", "Vietnam");
        var refused = await Patch("protection", "useHpPotions", false);
        Program.Check("Character settings are refused without one", !(bool)refused["ok"]);
    }

    /// <summary>A made up character, put in the way the bot's network code does.</summary>
    private static void Login()
    {
        var reference = Game.ReferenceManager;
        const int attackMarker = 6386804;
        void Skill(uint id, byte activity, int first, int third = 0, bool dead = false)
        {
            var skill = new RefSkill
            {
                ID = id,
                Service = 1,
                GroupID = (int)id,
                Basic_Code = $"SKILL_TEST_{id}",
                Basic_Group = $"SKILL_TEST_{id}",
                Basic_Name = $"Skill {id}",
                UI_SkillName = $"Skill {id}",
                UI_IconFile = $@"skill\test_{id}.ddj",
                Basic_Level = 1,
                Basic_Activity = activity,
                ReqCommon_Mastery1 = 1,
                ReqCommon_MasteryLevel1 = 40,
                Action_ActionDuration = third == 500 ? 0 : 100,
                TargetEtc_SelectDeadBody = dead,
            };
            skill.Params.Clear();
            skill.Params.AddRange(new[] { first, 0, third, 0, 0, 0 });
            reference.SkillData[id] = skill;
        }
        Skill(Attack, 2, attackMarker);
        Skill(Imbue, 1, attackMarker);
        Skill(Resurrection, 2, 0, dead: true);
        Skill(Teleport, 2, 0, 500);
        Skill(Buff, 2, 0);
        reference.SkillMasteryData[1] = new RefSkillMastery { ID = 1, NameCode = "MASTERY_TEST" };
        reference.LevelData[50] = new RefLevel { Exp_C = 1000 };
        reference.ItemData[1] = new RefObjItem { ID = 1, CodeName = "ITEM_TEST_SWORD", NameStrID = "Test sword", AssocFileIcon = @"item\test_sword.ddj", TypeID1 = 3, TypeID2 = 1, TypeID3 = 6, TypeID4 = 2, ItemClass = 1, ReqGender = 2 };
        reference.ItemData[2] = new RefObjItem { ID = 2, CodeName = "ITEM_TEST_POTION", NameStrID = "Test potion", AssocFileIcon = @"item\test_potion.ddj", TypeID1 = 3, TypeID2 = 3, TypeID3 = 1, TypeID4 = 1, ItemClass = 1, ReqGender = 2 };

        var inventory = (CharacterInventory)RuntimeHelpers.GetUninitializedObject(typeof(CharacterInventory));
        typeof(CharacterInventory)
            .BaseType!.GetField("_collection", BindingFlags.NonPublic | BindingFlags.Instance)!
            .SetValue(inventory, new List<InventoryItem>(46));
        inventory.Add(new InventoryItem { ItemId = 2, Slot = 20, Amount = 50 });

        var player = new Player(1)
        {
            Name = "Tester",
            Level = 50,
            Experience = 250,
            Gold = 1000,
            MaximumHealth = 500,
            MaximumMana = 400,
            Health = 300,
            Mana = 200,
            Inventory = inventory,
            Avatars = new InventoryItemCollection(5),
            Skills = new Skills
            {
                Masteries = [new MasteryInfo { Id = 1, Level = 40 }],
                KnownSkills = new[] { Attack, Imbue, Resurrection, Teleport, Buff }.Select(id => new SkillInfo(id, true)).ToList(),
            },
        };
        player.Movement.Source = new Position(new Region(168, 98), 960, 500, 10);
        Game.JoinedServer = "TestServer";
        PlayerConfig.Load("Tester");
        Program.SetGame("Player", player);
        Program.SetGame("Ready", true);
        Program.OnWindow(() => EventManager.FireEvent("OnEnterGame"));
        Program.OnWindow(() => EventManager.FireEvent("OnLoadCharacter"));
    }

    /* ----------------------------------------------------------- settings */

    private static async Task<JsonNode> Patch(string section, string key, JsonNode value) =>
        (await Program.Send("PATCH", "config", new JsonObject { [section] = new JsonObject { [key] = value } })).Body;

    private static bool Same(JsonNode left, JsonNode right) => JsonNode.DeepEquals(left, right);

    /// <summary>Changes one setting and expects exactly that one to be different afterwards.</summary>
    private static async Task Change(string section, string key, JsonNode value, params string[] alsoChanges)
    {
        var path = $"{section}.{key}";
        var before = (await Program.Get("config")).AsObject();
        var reply = await Patch(section, key, value.DeepClone());
        Program.Check($"{path} can be changed", (bool)reply["ok"], $"{reply["message"]}");
        var after = (await Program.Get("config")).AsObject();
        Program.Check(
            $"{path} is what it was set to",
            Same(after[section]?[key], value),
            $"Sent {value.ToJsonString()}, got {after[section]?[key]?.ToJsonString()}"
        );
        foreach (var (otherSection, fields) in before)
        foreach (var (otherKey, old) in fields!.AsObject())
            if ($"{otherSection}.{otherKey}" != path && !alsoChanges.Contains($"{otherSection}.{otherKey}"))
                Program.Check(
                    $"{path} leaves {otherSection}.{otherKey} alone",
                    Same(after[otherSection]?[otherKey], old),
                    $"Was {old?.ToJsonString()}, is {after[otherSection]?[otherKey]?.ToJsonString()}"
                );
    }

    private static async Task Settings()
    {
        // Characters saved by an older OasisBot have nothing in the settings that came
        // later. The hub still needs a number there, or it can't show the page.
        var skills = PlayerConfig.Profile.Skills;
        foreach (var name in new[] { nameof(SkillConfig.ResRadius), nameof(SkillConfig.ResDelaySeconds) })
        {
            var property = typeof(SkillConfig).GetProperty(name)!;
            var value = property.GetValue(skills);
            // Not every OasisBot can leave them empty.
            if (Nullable.GetUnderlyingType(property.PropertyType) != null)
                property.SetValue(skills, null);
            var sent = (await Program.Get("config"))["skills"]?[Json(name)];
            Program.Check($"A character without {name} gets what the bot uses then", (int?)sent == (name == nameof(SkillConfig.ResRadius) ? 100 : 120), sent?.ToJsonString() ?? "Not sent");
            property.SetValue(skills, value);
        }
        static string Json(string name) => char.ToLowerInvariant(name[0]) + name[1..];

        var original = (await Program.Get("config")).AsObject();
        Program.Check("All sections are sent", original.Count == 12, string.Join(", ", original.Select(section => section.Key)));

        static JsonObject Attacks(uint id) =>
            new() { ["general"] = new JsonArray(id), ["champion"] = new JsonArray(id), ["giant"] = new JsonArray(), ["generalParty"] = new JsonArray(id), ["championParty"] = new JsonArray(), ["giantParty"] = new JsonArray(), ["elite"] = new JsonArray(), ["strong"] = new JsonArray(id), ["unique"] = new JsonArray(id), ["event"] = new JsonArray() };
        var special = new Dictionary<string, JsonNode>
        {
            ["general.silkroadExecutable"] = @"C:\Games\Silkroad\sro_client.exe",
            ["general.staticCaptcha"] = "b",
            ["alarms.regexGeneral"] = "Tiger.*",
            ["training.behavior"] = new JsonObject { ["general"] = "none", ["champion"] = "avoid", ["giant"] = "prefer", ["generalParty"] = "berserk", ["championParty"] = "none", ["giantParty"] = "avoid", ["elite"] = "prefer", ["strong"] = "berserk", ["unique"] = "avoid", ["event"] = "none" },
            ["training.walkbackFile"] = @"C:\Scripts\walk.rbs",
            ["skills.attackSkills"] = Attacks(Attack),
            ["skills.buffSkills"] = new JsonArray(Buff),
            ["skills.imbueSkillId"] = Imbue,
            ["skills.resurrectionSkillId"] = Resurrection,
            ["skills.teleportSkillId"] = Teleport,
            ["skills.selectedMastery"] = "MASTERY_TEST",
            ["skills.resRadius"] = 60,
            ["protection.hpSkillId"] = Buff,
            ["protection.mpSkillId"] = Buff,
            ["protection.badStatusSkillId"] = Buff,
            ["protection.pointsToInt"] = 1,
            ["protection.pointsToStr"] = 2,
            ["party.autoPartyList"] = new JsonArray("Alice", "Bob"),
            ["party.masterCharacterName"] = "Alice",
            ["party.commandAllowedPlayers"] = new JsonArray("Bob"),
            ["party.autoJoinTargetName"] = "Alice",
            ["party.autoJoinTargetTitle"] = "farm",
            ["party.matching"] = new JsonObject { ["purpose"] = "Quest", ["title"] = "Test party", ["levelFrom"] = 40, ["levelTo"] = 60, ["autoReform"] = true, ["autoAccept"] = false },
            ["party.buffGroups"] = new JsonArray(
                new JsonObject { ["name"] = "Default", ["members"] = new JsonArray() },
                new JsonObject { ["name"] = "Mages", ["members"] = new JsonArray(new JsonObject { ["name"] = "Alice", ["level"] = 0, ["buffs"] = new JsonArray(Buff) }) }
            ),
            ["inventory.itemsAtTrainplace"] = new JsonArray("ITEM_TEST_POTION"),
            ["inventory.autoUseAccordingToPurpose"] = new JsonArray("ITEM_TEST_POTION"),
            ["shopping.lists"] = new JsonObject { ["potion"] = new JsonArray(new JsonObject { ["code"] = "PACKAGE_TEST", ["amount"] = 250 }), ["stable"] = new JsonArray(), ["protector"] = new JsonArray(), ["weapon"] = new JsonArray(), ["accessory"] = new JsonArray() },
            ["shopping.sellList"] = new JsonArray("ITEM_TEST_SWORD"),
            ["shopping.storeList"] = new JsonArray("ITEM_TEST_POTION"),
            ["shopping.pickupList"] = new JsonArray("ITEM_TEST_POTION", "ITEM_TEST_SWORD"),
            ["shopping.pickupOnlyCharacter"] = new JsonArray("ITEM_TEST_SWORD"),
        };
        var sounds = original["alarms"]!["sounds"]!.DeepClone().AsObject();
        foreach (var (name, sound) in sounds)
        {
            sound!["play"] = true;
            sound["path"] = $@"C:\Sounds\{name}.wav";
        }
        special["alarms.sounds"] = sounds;
        // Checked on their own.
        string[] elsewhere = ["general.clientType", "general.autoLoginAccountUsername", "general.autoLoginCharacter", "training.areas", "training.activeArea"];

        foreach (var (section, fields) in original)
        foreach (var (key, value) in fields!.AsObject().ToList())
        {
            var path = $"{section}.{key}";
            if (elsewhere.Contains(path))
                continue;
            if (!special.TryGetValue(path, out var next))
                next = value!.GetValueKind() switch
                {
                    System.Text.Json.JsonValueKind.True => false,
                    System.Text.Json.JsonValueKind.False => true,
                    System.Text.Json.JsonValueKind.Number => value.GetValue<double>() + 1,
                    _ => throw new InvalidOperationException($"{path} needs a value in this check"),
                };
            // 4.0 and 4 are the same number, but not to DeepEquals.
            if (next.GetValueKind() == System.Text.Json.JsonValueKind.Number)
                next = JsonNode.Parse(next.ToJsonString().Replace(".0", ""));
            await Change(section, key, next);
        }

        // The bot's windows write everything they show when one of their switches is touched.
        var changed = await Program.Get("config");
        Program.OnWindow(() =>
        {
            Program.CallPrivate(Upstream.ProtectionView.Get(), "ApplySettings");
            Program.CallPrivate(Upstream.SkillsView.Get(), "ApplySettings");
            Program.CallPrivate(Upstream.TrainingView.Get(), "ApplySettings");
            Program.CallPrivate(Upstream.TrainingView.Get(), "SaveAvoidance");
            Program.CallPrivate(Upstream.StatisticsView.Get(), "SaveSettings");
            Program.CallPrivate(Upstream.ItemsView.Get(), "checkShoppingSetting_CheckedChanged", null, EventArgs.Empty);
            Program.CallPrivate(Upstream.ItemsView.Get(), "checkPickupSettings_CheckedChanged", null, EventArgs.Empty);
        });
        var written = (await Program.Get("config")).AsObject();
        foreach (var (section, fields) in changed.AsObject())
        foreach (var (key, value) in fields!.AsObject())
        {
            if (WindowBugs.Contains($"{section}.{key}"))
                continue;
            Program.Check(
                $"The bot's own window keeps {section}.{key}",
                Same(written[section]?[key], value),
                $"The hub set {value?.ToJsonString()}, the window wrote {written[section]?[key]?.ToJsonString()}"
            );
        }

        // The running bot has its own copies of these.
        Program.Check("The bot sells what's on the list", RSBot.Core.Components.ShoppingManager.SellFilter.SequenceEqual(["ITEM_TEST_SWORD"]));
        Program.Check("The bot stores what's on the list", RSBot.Core.Components.ShoppingManager.StoreFilter.SequenceEqual(["ITEM_TEST_POTION"]));
        Program.Check(
            "The bot picks up what's on the list",
            RSBot.Core.Components.PickupManager.PickupFilter.ToHashSet().SetEquals([("ITEM_TEST_POTION", false), ("ITEM_TEST_SWORD", true)])
        );
        Program.Check("The bot uses the chosen imbue", RSBot.Core.Components.SkillManager.ImbueSkill?.Id == Imbue);
        Program.Check("The bot uses the chosen attacks", RSBot.Core.Components.SkillManager.Skills[MonsterRarity.EliteStrong].Any(skill => skill.Id == Attack));

        // Several settings at once, and all of them back to how they were.
        foreach (var path in elsewhere)
            original[path.Split('.')[0]]!.AsObject().Remove(path.Split('.')[1]);
        var restored = (await Program.Send("PATCH", "config", original.DeepClone())).Body;
        Program.Check("Everything can change at once", (bool)restored["ok"], $"{restored["message"]}");
        var end = (await Program.Get("config")).AsObject();
        foreach (var (section, fields) in original)
        foreach (var (key, value) in fields!.AsObject())
            Program.Check($"{section}.{key} is back", Same(end[section]?[key], value), $"Was {value?.ToJsonString()}, is {end[section]?[key]?.ToJsonString()}");

        var unknown = await Patch("protection", "nothing", true);
        Program.Check("An unknown setting is refused", !(bool)unknown["ok"]);
        var wrong = await Patch("protection", "useHpPotions", "maybe");
        Program.Check("A wrong value is refused", !(bool)wrong["ok"]);
    }

    private static async Task<JsonNode> Act(string name, JsonNode input = null) =>
        (await Program.Send("POST", $"actions/{name}", input ?? new JsonObject())).Body;

    private static async Task Areas()
    {
        async Task Expect(string what, double x, double y, int radius)
        {
            var training = (await Program.Get("config"))["training"];
            var area = training!["areas"]!.AsArray().FirstOrDefault(row => (string)row!["id"] == (string)training["activeArea"]);
            var status = (await Program.Get("status"))["trainingArea"];
            foreach (var (where, found) in new[] { ("in the settings", area), ("on the map", status) })
                Program.Check(
                    $"{what} {where}",
                    found != null && Math.Abs((double)found["x"] - x) < 0.15 && Math.Abs((double)found["y"] - y) < 0.15 && (int)found["radius"] == radius,
                    $"Expected {x}, {y}, {radius}, got {found?.ToJsonString()}"
                );
            var bot = Kernel.Bot.Botbase.Area;
            Program.Check(
                $"{what} in the running bot",
                Math.Abs(bot.Position.X - x) < 0.15 && Math.Abs(bot.Position.Y - y) < 0.15 && bot.Radius == radius,
                $"Expected {x}, {y}, {radius}, got {bot.Position.X}, {bot.Position.Y}, {bot.Radius}"
            );
        }

        // The bot's window adds an empty area for a new character.
        PlayerConfig.Profile.Training.Areas.Clear();
        Program.Check("No area is on the map until there is one", (await Program.Get("status"))["trainingArea"] == null);
        var refused = (await Program.Send("POST", "commands/start")).Body;
        Program.Check("The bot doesn't start without an area", !(bool)refused["ok"] && !Kernel.Bot.Running, $"{refused["message"]}");

        // Region 168 × 98 starts at (168 - 135) * 192 and (98 - 92) * 192, and offsets count tenths.
        const double x = 33 * 192 + 96;
        const double y = 6 * 192 + 50;
        var created = await Act("create-area", new JsonObject { ["name"] = "Near", ["radius"] = 40 });
        Program.Check("An area can be created", (bool)created["ok"], $"{created["message"]}");
        await Expect("A new area is where the character stands", x, y, 40);

        Game.Player.Movement.Source = new Position(new Region(169, 97), 100, 1900, 5);
        var moved = await Act("move-area");
        Program.Check("An area can be moved", (bool)moved["ok"], $"{moved["message"]}");
        await Expect("A moved area is where the character stands", 34 * 192 + 10, 5 * 192 + 190, 40);

        await Act("create-area", new JsonObject { ["name"] = "Near", ["radius"] = 30 });
        var training = (await Program.Get("config"))["training"]!.AsObject();
        var areas = training["areas"]!.DeepClone().AsArray();
        Program.Check("Two areas can have the same name", areas.Count == 2 && (string)areas[0]!["id"] != (string)areas[1]!["id"]);
        areas[1]!["x"] = 6400.5;
        areas[1]!["y"] = 1100;
        areas[1]!["radius"] = 60;
        var reply = await Patch("training", "areas", areas.DeepClone());
        Program.Check("An area can be edited", (bool)reply["ok"], $"{reply["message"]}");
        await Expect("An edited area is where it was typed", 6400.5, 1100, 60);
        Program.Check(
            "The other area stays",
            Same((await Program.Get("config"))["training"]!["areas"]![0], areas[0]),
            (await Program.Get("config"))["training"]!["areas"]!.ToJsonString()
        );

        var kept = new JsonArray(areas[0]!.DeepClone());
        reply = (await Program.Send("PATCH", "config", new JsonObject { ["training"] = new JsonObject { ["areas"] = kept, ["activeArea"] = (string)areas[0]!["id"] } })).Body;
        Program.Check("An area can be removed", (bool)reply["ok"], $"{reply["message"]}");
        await Expect("The remaining area takes over", 34 * 192 + 10, 5 * 192 + 190, 40);

        var here = (await Program.Send("POST", "commands/area")).Body;
        Program.Check("The area command works", (bool)here["ok"], $"{here["message"]}");
        Program.Check("The area command keeps the radius", PlayerConfig.Profile.Training.Areas.Single().Radius == 40);
    }

    private static async Task Account()
    {
        var account = new JsonObject { ["username"] = "tester", ["server"] = "TestServer", ["channel"] = "JCPlanet", ["password"] = "s3cret-pw", ["secondaryPassword"] = "s3cret-2" };
        var saved = await Act("save-account", new JsonObject { ["account"] = account });
        Program.Check("An account can be saved", (bool)saved["ok"], $"{saved["message"]}");
        await Change("general", "autoLoginAccountUsername", "tester");
        Program.Check("A character the bot hasn't seen is refused", !(bool)(await Patch("general", "autoLoginCharacter", "Tester"))["ok"]);
        var stored = Upstream.SavedAccounts.Get<System.Collections.IList>()[0];
        Upstream.AccountCharacters.Set(stored, new List<string> { "Tester" });
        await Change("general", "autoLoginCharacter", "Tester");

        var data = await Program.Get("data");
        var row = data["accounts"]?.AsArray().SingleOrDefault();
        Program.Check(
            "The account is listed",
            (string)row?["username"] == "tester" && (string)row["server"] == "TestServer" && (string)row["channel"] == "JCPlanet",
            data["accounts"]?.ToJsonString() ?? "Not sent"
        );
        var everything = data.ToJsonString() + (await Program.Get("config")).ToJsonString() + (await Program.Get("logs")).ToJsonString();
        Program.Check("No reply has a password in it", !everything.Contains("s3cret") && !everything.Contains("test-token"));

        // The bot's General tab saves whatever account it shows.
        Program.OnWindow(() => Program.CallPrivate(Upstream.GeneralView.Get(), "LoadAccounts"));
        var general = (await Program.Get("config"))["general"];
        Program.Check(
            "The bot's own window keeps the account",
            (string)general!["autoLoginAccountUsername"] == "tester" && (string)general["autoLoginCharacter"] == "Tester",
            $"{general["autoLoginAccountUsername"]}, {general["autoLoginCharacter"]}"
        );
        var removed = await Act("remove-account", new JsonObject { ["username"] = "tester" });
        Program.Check("An account can be removed", (bool)removed["ok"], $"{removed["message"]}");
        Program.Check("A removed account isn't used", (string)(await Program.Get("config"))["general"]!["autoLoginAccountUsername"] == "");
    }

    private static async Task Feeds()
    {
        EventManager.FireEvent("OnMessageReceived", "hello", "Alice", ChatType.Party);
        Log.Notify("A line from the bot");
        await Task.Delay(1500);

        var data = await Program.Get("data");
        var message = data["chat"]?.AsArray().LastOrDefault();
        Program.Check("Chat arrives", (string)message?["text"] == "hello" && (string)message["channel"] == "party" && (string)message["sender"] == "Alice", data["chat"]?.ToJsonString() ?? "");
        var logs = (await Program.Get("logs")).AsArray();
        Program.Check("The bot's log arrives", logs.Any(line => (string)line!["message"] == "A line from the bot"));
        Program.Check("Log ids are unique", logs.Select(line => (string)line!["id"]).Distinct().Count() == logs.Count);

        var vitals = data["vitals"];
        Program.Check(
            "HP, MP and EXP are the character's",
            vitals != null && (int)vitals["hp"] == 300 && (int)vitals["maxHp"] == 500 && (int)vitals["mp"] == 200 && (double)vitals["exp"] == 25,
            vitals?.ToJsonString() ?? "Not sent"
        );
        var kinds = data["skills"]!.AsArray().ToDictionary(skill => (uint)skill!["id"], skill => (string)skill["kind"]);
        Program.Check(
            "Skills are told apart",
            kinds.GetValueOrDefault(Attack) == "attack" && kinds.GetValueOrDefault(Imbue) == "imbue" && kinds.GetValueOrDefault(Resurrection) == "resurrection" && kinds.GetValueOrDefault(Teleport) == "teleport" && kinds.GetValueOrDefault(Buff) == "buff",
            data["skills"]!.ToJsonString()
        );

        var before = (double)data["statistics"]!["values"]!["goldGained"];
        Game.Player.Gold += 500;
        EventManager.FireEvent("OnKillEnemy");
        await Task.Delay(2500);
        var values = (await Program.Get("data"))["statistics"]!["values"];
        Program.Check("Statistics count", (double)values!["goldGained"] - before == 500 && (double)values["kills"] >= 1 && (double)values["goldPerHour"] > 0, values.ToJsonString());
        await Act("reset-statistics");
        values = (await Program.Get("data"))["statistics"]!["values"];
        Program.Check("Statistics reset", (double)values!["kills"] == 0 && (double)values["goldGained"] == 0, values.ToJsonString());
    }

    private static async Task Items()
    {
        var data = await Program.Get("data");
        var item = data["containers"]?["inventory"]?["items"]?.AsArray().SingleOrDefault();
        Program.Check("The inventory is listed", (string)item?["code"] == "ITEM_TEST_POTION" && (int)item["amount"] == 50, data["containers"]?.ToJsonString() ?? "Not sent");

        var swords = await Program.Get("items?kinds=sword&degreeFrom=0&degreeTo=0");
        Program.Check("Item search finds by kind", (int)swords["total"] == 1 && (string)swords["items"]![0]!["code"] == "ITEM_TEST_SWORD", swords.ToJsonString());
        var potions = await Program.Get("items?name=POTION");
        Program.Check("Item search finds by name", (int)potions["total"] == 1, potions.ToJsonString());

        var gone = await Act("use-item", new JsonObject { ["container"] = "inventory", ["slot"] = 21 });
        Program.Check("An item that's gone can't be used", !(bool)gone["ok"]);
        var unknown = await Act("nothing");
        Program.Check("An unknown action is refused", !(bool)unknown["ok"]);
    }

    /// <summary>Puts monsters and a party around the character and looks at the status.</summary>
    private static async Task Around()
    {
        // Nobody is near and no party is there.
        var alone = await Program.Get("status");
        Program.Check("Nobody is nearby", alone["entities"] is JsonArray { Count: 0 }, alone["entities"]?.ToJsonString() ?? "Not sent");

        const uint tiger = 10;
        Game.ReferenceManager.CharacterData[tiger] = new RefObjChar { ID = tiger, CodeName = "MOB_TEST_TIGER", NameStrID = "Test tiger", Level = 20, MaxHealth = 100, TypeID1 = 1, TypeID2 = 2, TypeID3 = 1 };
        var here = Game.Player.Movement.Source;
        var spawned = (List<SpawnedEntity>)typeof(SpawnManager).GetField("_entities", BindingFlags.NonPublic | BindingFlags.Static)!.GetValue(null);
        SpawnedMonster Monster(uint uniqueId, MonsterRarity rarity, float away, int? health = null, uint kind = tiger)
        {
            var monster = new SpawnedMonster(kind) { UniqueId = uniqueId, Rarity = rarity };
            if (health != null)
                monster.Health = health.Value;
            monster.Movement.Source = new Position(here.Region, here.XOffset + away * 10, here.YOffset, here.ZOffset);
            return monster;
        }
        var fought = Monster(102, MonsterRarity.Giant, 10, 1500);
        var dead = Monster(105, MonsterRarity.General, 5, 0);
        dead.State.LifeState = LifeState.Dead;
        Program.OnWindow(() =>
        {
            spawned.AddRange(
                [
                    Monster(101, MonsterRarity.Giant, 20),
                    fought,
                    Monster(103, MonsterRarity.Unique, 30, 1),
                    Monster(104, MonsterRarity.General, 40, kind: 999),
                    dead,
                    Monster(106, MonsterRarity.General, 400),
                ]
            );
            Game.SelectedEntity = fought;
            Game.Party.Members =
            [
                new PartyMember { MemberId = 1, Name = "Tester", Level = 50, Position = here },
                new PartyMember { MemberId = 2, Name = "Alice", Level = 60, Position = new Position(here.Region, here.XOffset, here.YOffset + 100, here.ZOffset) },
            ];
        });

        var status = await Program.Get("status");
        var found = status["entities"]!.AsArray().ToDictionary(entity => $"{entity!["type"]} {(long)entity["id"] % (1L << 32)}");
        void Is(string who, string what, string expected) =>
            Program.Check($"{what} of {who}", found.GetValueOrDefault(who)?[what]?.ToJsonString() == expected, $"Expected {expected}, got {status["entities"].ToJsonString()}");
        Program.Check(
            "Only what is close is sent, and the character isn't its own neighbor",
            found.Keys.Order().SequenceEqual(["monster 101", "monster 102", "monster 103", "monster 104", "monster 105", "party 2"]),
            string.Join(", ", found.Keys)
        );
        // The bot has a giant's HP as that of its plain kind until somebody touches it.
        Is("monster 101", "health", "100");
        Is("monster 101", "name", "\"Test tiger\"");
        Is("monster 101", "level", "20");
        Is("monster 101", "selected", "false");
        // 1500 of the 2000 that a giant has here.
        Is("monster 102", "health", "75");
        Is("monster 102", "selected", "true");
        Is("monster 103", "health", "1");
        Is("monster 103", "unique", "true");
        Is("monster 105", "health", "0");
        Is("party 2", "name", "\"Alice\"");
        Program.Check("The HP of an unknown monster isn't made up", found["monster 104"]!.AsObject().ContainsKey("health") && found["monster 104"]["health"] == null);

        // The hub can be set to ask thirty times a second while it shows a map.
        const int Rounds = 60;
        var clock = Stopwatch.StartNew();
        for (var round = 0; round < Rounds; round++)
            await Program.Get("status");
        var each = clock.Elapsed.TotalMilliseconds / Rounds;
        Console.WriteLine($"::notice title=Status for the map::{each:0.0} ms each");
        Program.Check("A status is quick enough for the map", each < 1000.0 / 30, $"{each:0.0} ms each");

        var map = status["character"]?["map"];
        var position = status["character"]?["position"];
        Program.Check("The game's map is named", (string)map?["tiles"] == @"minimap\{x}x{y}.ddj", map?.ToJsonString() ?? "Not sent");
        // The way src/lib/map-tiles.ts finds the picture under a place.
        int Tile(string axis, string origin) => (int)Math.Floor((double)position![axis] / 192) + (int)map![origin];
        Program.Check("The character stands on the picture of its sector", Tile("x", "originX") == here.Region.X && Tile("y", "originY") == here.Region.Y, $"{map?.ToJsonString()} at {position?.ToJsonString()}, sector {here.Region.X}x{here.Region.Y}");

        // A dungeon without its files, like right after entering one.
        Game.Player.Movement.Source = new Position(new Region(0x8001), 100, 100, 0);
        var dungeon = await Program.Send("GET", "status");
        await Task.Delay(500);
        dungeon = await Program.Send("GET", "status");
        Program.Check("The status arrives in an unknown dungeon", dungeon.Status == 200 && dungeon.Body["character"] != null && dungeon.Body["character"]["map"] == null, dungeon.Body.ToJsonString());
        Game.Player.Movement.Source = here;
    }

    /// <summary>Made up game files, read the way the hub asks for them.</summary>
    private static async Task Pictures(string output)
    {
        static JsonObject Names(params string[] names) => new() { ["names"] = new JsonArray(names.Select(name => (JsonNode)name).ToArray()) };
        const string icon = @"icon\item\test_potion.ddj";
        var sector = Game.Player.Movement.Source.Region;
        var tile = $@"minimap\{sector.X}x{sector.Y}.ddj";

        var data = await Program.Get("data");
        var potion = data["containers"]?["inventory"]?["items"]?[0];
        Program.Check("Items come with their icon", (string)potion?["icon"] == icon, potion?.ToJsonString() ?? "Not sent");
        var skill = data["skills"]?.AsArray().FirstOrDefault(entry => (uint)entry!["id"] == Attack);
        Program.Check("Skills come with their icon", (string)skill?["icon"] == $@"icon\skill\test_{Attack}.ddj", skill?.ToJsonString() ?? "Not sent");
        var search = await Program.Get("items?name=POTION");
        Program.Check("Found items come with their icon", (string)search["items"]?[0]?["icon"] == icon, search.ToJsonString());

        var files = Game.MediaPk2;
        Program.SetGame("MediaPk2", null);
        Program.Check("Pictures have to wait for the game's files", (await Program.Send("POST", "pictures", Names(icon))).Status == 409);

        var folder = Path.Combine(output, "media");
        void Write(string name, byte[] content)
        {
            var path = Path.Combine(folder, name);
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            File.WriteAllBytes(path, content);
        }
        Write(icon, Ddj(32, 32, Color.FromArgb(128, 200, 100, 50)));
        Write(tile, Ddj(256, 256, Color.FromArgb(255, 20, 60, 10)));
        Write(@"icon\broken.ddj", [1, 2, 3]);
        Write(@"server_dep\secret.ddj", Ddj(4, 4, Color.Red));
        Write(@"icon\notes.txt", Ddj(4, 4, Color.Red));
        // OasisBot's own constructor for this fails.
        var media = RuntimeHelpers.GetUninitializedObject(typeof(LocalFileSystem));
        typeof(LocalFileSystem).GetField("<BasePath>k__BackingField", BindingFlags.NonPublic | BindingFlags.Instance)!.SetValue(media, folder);
        Program.SetGame("MediaPk2", media);

        var reply = await Program.Send(
            "POST",
            "pictures",
            Names(icon, tile, @"icon\missing.ddj", @"icon\broken.ddj", @"server_dep\secret.ddj", @"icon\..\server_dep\secret.ddj", @"icon\notes.txt")
        );
        Program.Check("Pictures are sent", reply.Status == 200, $"{reply.Status} {reply.Body.ToJsonString()[..Math.Min(300, reply.Body.ToJsonString().Length)]}");
        void Looks(string name, int size, Color expected)
        {
            using var stream = new MemoryStream(Convert.FromBase64String((string)reply.Body[name] ?? ""));
            using var picture = new Bitmap(stream);
            var pixel = picture.GetPixel(size - 1, 0);
            Program.Check($"{name} is the game's picture", picture.Width == size && picture.Height == size && pixel.ToArgb() == expected.ToArgb(), $"{picture.Width}x{picture.Height}, {pixel}");
        }
        Looks(icon, 32, Color.FromArgb(128, 200, 100, 50));
        Looks(tile, 256, Color.FromArgb(255, 20, 60, 10));
        var nothing = reply.Body.AsObject().Where(entry => entry.Value == null).Select(entry => entry.Key).ToArray();
        Program.Check("Anything that isn't a picture is null", reply.Body.AsObject().Count == 7 && nothing.Length == 5, string.Join(", ", nothing));

        var many = await Program.Send("POST", "pictures", Names(Enumerable.Range(0, 17).Select(index => $@"icon\{index}.ddj").ToArray()));
        Program.Check("More than 16 pictures at once are refused", many.Status == 400, $"{many.Status}");
        Program.Check("Pictures need a list of names", (await Program.Send("POST", "pictures", new JsonObject())).Status == 400);
        Program.Check("Pictures need a token", (await Program.Send("POST", "pictures", Names(icon), token: null)).Status == 401);

        File.WriteAllText(Path.Combine(output, "pictures.json"), reply.Body.ToJsonString());
        Program.SetGame("MediaPk2", files);
    }

    /// <summary>A picture in the game's format: Joymax' own header, then an uncompressed DDS.</summary>
    private static byte[] Ddj(int width, int height, Color color)
    {
        var file = new byte[20 + 128 + width * height * 4];
        void Number(int at, int value) => BitConverter.GetBytes(value).CopyTo(file, 20 + at);
        Encoding.ASCII.GetBytes("JMXVDDJ 1000").CopyTo(file, 0);
        Encoding.ASCII.GetBytes("DDS ").CopyTo(file, 20);
        Number(4, 124);
        Number(12, height);
        Number(16, width);
        Number(28, 1);
        Number(76, 32);
        // RGB with alpha, 32 bits, and which bits are which color.
        Number(80, 0x41);
        Number(88, 32);
        Number(92, 0x00FF0000);
        Number(96, 0x0000FF00);
        Number(100, 0x000000FF);
        Number(104, unchecked((int)0xFF000000));
        for (var pixel = 0; pixel < width * height; pixel++)
            Number(128 + pixel * 4, color.ToArgb());
        return file;
    }
}
