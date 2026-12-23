using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Text.Json.Nodes;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using RSBot.Core;
using RSBot.Core.Components;
using RSBot.Core.Event;
using RSBot.Core.Objects;
using RSBot.WebBridge.Interop;
using RSBot.WebBridge.Protocol;

namespace RSBot.WebBridge.Services;

/// <summary>
///     The hub's commands (start, stop, here, area, buff, show) and everything its
///     pages can ask for besides changing a setting, see BotAction in
///     src/lib/bridge/data.ts.
/// </summary>
internal sealed class BotActions
{
    /// <summary>The Training tab's own id for the script recorder, so it takes the recording over.</summary>
    private const int TrainingRecorder = 2000;

    private readonly Dictionary<string, Func<Reply>> _commands;
    private readonly Dictionary<string, Func<JsonObject, Task<Reply>>> _actions = new();
    private readonly HashSet<string> _needsCharacter = new();
    private readonly SemaphoreSlim _commandGate = new(1, 1);
    private readonly Feeds _feeds;

    public BotActions(Feeds feeds, PartyMatching matching, GameClient client)
    {
        _feeds = feeds;
        _commands = new Dictionary<string, Func<Reply>>
        {
            ["start"] = Start,
            ["stop"] = Stop,
            ["area"] = SetArea,
            ["here"] = () => SetArea() is { Ok: false } failed ? failed : Start(),
            ["buff"] = CastBuffs,
            ["show"] = ShowWindow,
        };

        void Always(string name, Func<JsonObject, Task<Reply>> action) => _actions[name] = action;
        void InGame(string name, Func<JsonObject, Reply> action)
        {
            _actions[name] = input => Task.FromResult(action(input));
            _needsCharacter.Add(name);
        }

        Always("start-client", _ => client.StartAsync());
        Always("start-clientless", _ => client.StartClientlessAsync());
        Always("go-clientless", _ => Task.FromResult(client.GoClientless()));
        Always("toggle-client", _ => Task.FromResult(client.Toggle()));
        Always("toggle-pending-window", _ => Task.FromResult(client.TogglePendingWindow()));
        Always("cancel-queue", _ => Task.FromResult(client.LeaveQueue()));
        Always("browse", input => Task.FromResult(Browse(Json.Text(input["target"]))));
        Always("save-account", input => Task.FromResult(GameAccounts.Save(Json.Object(input["account"]))));
        Always("remove-account", input => Task.FromResult(GameAccounts.Remove(Json.Text(input["username"]))));
        Always("set-plugin-enabled", SetPluginEnabled);
        Always("reload-plugins", _ => ReloadPlugins());
        Always("open-plugin-folder", _ => Task.FromResult(OpenPluginFolder()));
        Always("update-navlink", _ => UpdateNavLinks());

        InGame("move-area", _ => TrainingAreas.MoveHere());
        InGame("create-area", input => TrainingAreas.CreateHere(Json.Text(input["name"]), Json.Int(input["radius"])));
        InGame("record-walkscript", _ => RecordScript());
        InGame("cast-skill", CastSkill);
        InGame("run-stat-points", _ => SpendStatPoints());
        InGame("leave-party", _ => LeaveParty());
        InGame("banish-member", input => Banish(Json.Text(input["name"])));
        InGame("search-parties", input => matching.Search(Json.Object(input["filter"])));
        InGame("join-party", input => matching.Join(Json.Id(input["id"])));
        InGame("auto-match-party", _ => matching.AutoMatch());
        InGame("form-party", _ => matching.Publish());
        InGame("delete-party-entry", _ => matching.Delete());
        InGame("use-item", GameItems.Use);
        InGame("drop-item", GameItems.Drop);
        InGame("move-item", GameItems.Move);
        InGame("reverse-return", GameItems.ReverseReturn);
        InGame("sort-items", GameItems.Sort);
        InGame("walk-to", WalkTo);
        InGame("reset-statistics", _ => ResetStatistics());
        InGame("send-chat", SendChat);
    }

    /// <summary>Every action there is, for the check in the build.</summary>
    public IEnumerable<string> Names => _actions.Keys;

    private static bool InGameNow => Game.Ready && Game.Player != null;

    public async Task<Reply> RunCommandAsync(string name)
    {
        if (!_commands.TryGetValue(name, out var command))
            return Reply.Failed($"This version of the WebBridge plugin doesn't know the command {name}.");
        // One at a time, so "here" can't start the bot while something else stops it.
        await _commandGate.WaitAsync();
        try
        {
            return name == "show" || InGameNow ? command() : Reply.Failed("No character is in game.");
        }
        catch (Exception ex)
        {
            return Reply.Failed(ex.Message);
        }
        finally
        {
            _commandGate.Release();
        }
    }

    public async Task<Reply> RunActionAsync(string name, JsonObject input)
    {
        if (!_actions.TryGetValue(name, out var action))
            return Reply.Failed($"This version of the WebBridge plugin doesn't know the action {name}.");
        if (_needsCharacter.Contains(name) && !InGameNow)
            return Reply.Failed("No character is in game.");
        try
        {
            return await action(input);
        }
        catch (Exception ex)
        {
            return Reply.Failed(ex is BridgeException ? ex.Message : $"{name} failed: {ex.Message}");
        }
    }

    /* ------------------------------------------------------------ commands */

    private static Reply Start()
    {
        if (Kernel.Bot.Running)
            return Reply.Done("The bot is already running");
        if (Kernel.Bot.Botbase == null)
            return Reply.Failed("OasisBot is still loading.");
        if (BotStatus.BotBase == "Training" && TrainingAreas.Active == null)
            return Reply.Failed("Set a training area first.");
        Kernel.Bot.Start();
        return Kernel.Bot.Running
            ? Reply.Done(BotStatus.BotBase)
            : Reply.Failed("The bot is still finishing its last run. Try again in a moment.");
    }

    private static Reply Stop()
    {
        if (!Kernel.Bot.Running)
            return Reply.Done("The bot is already stopped");
        Kernel.Bot.Stop();
        return Reply.Done();
    }

    private static Reply SetArea()
    {
        TrainingAreas.MoveHere();
        var area = TrainingAreas.Active;
        var center = TrainingAreas.PositionOf(area);
        return Reply.Done(FormattableString.Invariant($"X {center.X:0.0}, Y {center.Y:0.0}, radius {area.Radius}"));
    }

    private static Reply CastBuffs()
    {
        var player = Game.Player;
        var buffs = SkillManager.Buffs.FindAll(buff => !player.State.HasActiveBuff(buff, out _) && buff.CanBeCasted);
        if (buffs.Count == 0)
            return Reply.Done(SkillManager.Buffs.Count == 0 ? "No buffs are set up" : "Every buff is already active");
        // Each cast waits for the game, so all of them take longer than the hub does.
        _ = Task.Run(() =>
        {
            Log.Status("Buffing");
            foreach (var buff in buffs)
            {
                if (player.State.LifeState != LifeState.Alive || player.HasActiveVehicle || player.Untouchable)
                    break;
                buff.Cast(buff: true);
            }
            Log.Status("Ready");
        });
        return Reply.Done(buffs.Count == 1 ? "1 buff" : $"{buffs.Count} buffs");
    }

    private static Reply ShowWindow()
    {
        var shown = BotUi.Run(() =>
        {
            // It is hidden while it sits in the system tray.
            Application.OpenForms.Cast<Form>().First(form => form.GetType().Name == "Main").Show();
            EventManager.FireEvent("OnShowBotWindow");
        });
        return shown ? Reply.Done() : Reply.Failed("This bot runs without windows.");
    }

    /* ----------------------------------------------- training and character */

    private static Reply RecordScript() =>
        BotUi.Run(() => EventManager.FireEvent("OnShowScriptRecorder", TrainingRecorder, true))
            ? Reply.Done()
            : Reply.Failed("This bot runs without windows, and the recorder is one.");

    private static async Task<Reply> UpdateNavLinks()
    {
        var download = (Task<bool>)Upstream.FetchNavLinks.Call();
        var reply = await GameClient.Finish(download, "Still downloading. The log says when it's done.");
        return download.IsCompletedSuccessfully && !download.Result
            ? Reply.Failed("The download didn't work. The log says why.")
            : reply;
    }

    private static Reply WalkTo(JsonObject input)
    {
        if (Kernel.Bot.Running)
            throw new BridgeException("Stop the bot first.");
        var target = Json.Object(input["position"]);
        var here = Game.Player.Movement.Source;
        var position = new Position((float)Json.Number(target["x"]), (float)Json.Number(target["y"]), here.Region);
        if (here.DistanceTo(position) > 150)
            throw new BridgeException("That's too far. The game only walks up to 150 at a time.");
        return Game.Player.MoveTo(position, false) ? Reply.Done() : Reply.Failed("The character can't get there.");
    }

    private static Reply CastSkill(JsonObject input)
    {
        var id = Json.Id(input["skill"]);
        var target = Json.Text(input["target"]);
        var skill =
            BotData.UsableSkills(Game.Player).Select(entry => entry.Skill).FirstOrDefault(skill => skill.Id == id)
            ?? throw new BridgeException("The character doesn't have that skill any more.");
        if (skill.IsAttack || skill.Record.TargetGroup_Enemy_M)
            throw new BridgeException("Attacks need a target. The bot only uses them on monsters by itself.");

        if (target.Length == 0)
        {
            skill.Cast(buff: true);
            return Reply.Done();
        }
        var member =
            Game.Party?.GetMemberByName(target)?.Player ?? throw new BridgeException($"{target} isn't close enough.");
        skill.Cast(member.UniqueId, true);
        return Reply.Done();
    }

    private static Reply SpendStatPoints()
    {
        var config = PlayerConfig.Profile.Protection;
        var perLevel =
            (config.AutoIncreaseInt ? config.PointsToInt : 0) + (config.AutoIncreaseStr ? config.PointsToStr : 0);
        if (perLevel == 0)
            throw new BridgeException("Turn on INT or STR and choose how many points each gets.");
        var rounds = Game.Player.StatPoints / perLevel;
        if (rounds == 0)
            throw new BridgeException($"That needs {perLevel} free points.");
        // Half a second per point.
        Upstream.StatPointsCancelled.Set(null, false);
        _ = Task.Run(() => Upstream.IncreaseStatPoints.Call(null, rounds));
        return Reply.Done($"Spending {rounds * perLevel} points");
    }

    private Reply ResetStatistics()
    {
        _feeds.Statistics.Reset();
        // The bot's Statistics tab counts for itself.
        if (Upstream.Calculators.Exists && Upstream.Calculators.Get() is IEnumerable calculators)
            foreach (var calculator in calculators)
                Upstream.ResetCalculator.Call(calculator);
        return Reply.Done();
    }

    /* ------------------------------------------------------- party and chat */

    private static Reply LeaveParty()
    {
        if (Game.Party?.IsInParty != true)
            throw new BridgeException("The character isn't in a party.");
        Game.Party.Leave();
        return Reply.Done();
    }

    private static Reply Banish(string name)
    {
        if (Game.Party?.IsInParty != true || !Game.Party.IsLeader)
            throw new BridgeException("Only the party's leader can do that.");
        var member = Game.Party.GetMemberByName(name) ?? throw new BridgeException($"{name} isn't in the party.");
        member.Banish();
        return Reply.Done();
    }

    private Reply SendChat(JsonObject input)
    {
        var channel = Json.Text(input["channel"]);
        var text = Json.Text(input["text"]).Trim();
        var receiver = Json.Text(input["to"]).Trim();
        var type = channel switch
        {
            "all" => ChatType.All,
            "private" => ChatType.Private,
            "party" => ChatType.Party,
            "guild" => ChatType.Guild,
            "union" => ChatType.Union,
            "academy" => ChatType.Academy,
            "global" => ChatType.Global,
            _ => throw new BridgeException("Nobody can write in that channel."),
        };
        if (text.Length == 0)
            throw new BridgeException("Write a message first.");
        if (type == ChatType.Private && receiver.Length == 0)
            throw new BridgeException("Say who the message is for.");
        if (type == ChatType.Global && Game.Player.Inventory.GetItem(new TypeIdFilter(3, 3, 3, 5)) == null)
            throw new BridgeException("That needs a Global chatting item in the inventory.");

        Upstream.SendChat.Call(null, type, text, type == ChatType.Private ? receiver : null);
        // The server sends everything back except this.
        if (type == ChatType.Private)
            _feeds.Say("private", Game.Player.Name, text, receiver);
        return Reply.Done();
    }

    /* ---------------------------------------------------- files and plugins */

    private static Reply Browse(string target)
    {
        var (title, filter) = target switch
        {
            "client" => ("Choose the Silkroad client", "Silkroad client (*.exe)|*.exe"),
            "walkscript" => ("Choose a walkback script", "Walk scripts (*.rbs)|*.rbs"),
            "sound" => ("Choose a sound", "Sounds (*.wav)|*.wav"),
            _ => throw new BridgeException($"Nothing to choose for {target}."),
        };
        return Reply.Done(value: BotUi.PickFile(title, filter));
    }

    private async Task<Reply> SetPluginEnabled(JsonObject input)
    {
        var fileName = Json.Text(input["fileName"]);
        var enabled = Json.Bool(input["enabled"]);
        var plugin =
            PythonPlugins.All(_feeds.Python).FirstOrDefault(plugin => Upstream.PythonFileName.Get<string>(plugin) == fileName)
            ?? throw new BridgeException("That plugin isn't in the folder any more.");
        var change = (Task)Upstream.PythonSetEnabled.Call(PythonPlugins.Manager(_feeds.Python), plugin, enabled, true);
        var reply = await GameClient.Finish(change, "Still working on it.");
        return change.IsCompleted && Upstream.PythonEnabled.Get<bool>(plugin) != enabled
            ? Reply.Failed(_feeds.Python.Lines.LastOrDefault() ?? "The plugin didn't change.")
            : reply;
    }

    private async Task<Reply> ReloadPlugins() =>
        await GameClient.Finish(
            (Task)Upstream.PythonReload.Call(PythonPlugins.Manager(_feeds.Python)),
            "Still loading the plugins."
        );

    private static Reply OpenPluginFolder()
    {
        var folder = Upstream.PythonFolder.Get<string>();
        Directory.CreateDirectory(folder);
        Process.Start(new ProcessStartInfo(folder) { UseShellExecute = true });
        return Reply.Done();
    }
}
