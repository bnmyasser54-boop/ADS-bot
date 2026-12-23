using System;
using System.Collections.Generic;
using System.Linq;
using System.Windows.Forms;
using RSBot.Core;
using RSBot.Core.Config.PlayerConfigProfile;
using RSBot.Core.PlayerConfigProfile;
using RSBot.WebBridge.Interop;

namespace RSBot.WebBridge.Services;

/// <summary>
///     Saving a setting isn't enough. Some parts of the bot work from their own
///     copy, and its windows write everything they show back the next time one of
///     their switches is touched. This brings both up to date after a change.
/// </summary>
internal static class SettingsSync
{
    public static void Apply(HashSet<string> paths, Action<string> warn)
    {
        bool Changed(string prefix) => paths.Any(path => path.StartsWith(prefix, StringComparison.Ordinal));

        void Step(bool needed, string what, Action action)
        {
            if (!needed)
                return;
            try
            {
                action();
            }
            catch (Exception ex)
            {
                // The setting itself is saved, so this isn't a failed change.
                warn($"Saved, but couldn't refresh {what} in the bot: {ex.Message}");
            }
        }

        Step(Changed("alarms."), "the alarms", () => Game.Player.NotificationSounds.LoadPlayerSettings());
        Step(
            Changed("training.areas") || Changed("training.activeArea"),
            "the training area",
            () => BotUi.Announce("OnSetTrainingArea")
        );
        Step(Changed("skills."), "the skills", () => ApplySkills(paths));
        Step(Changed("party."), "the party settings", () => Upstream.PartyRefresh.Call());
        Step(Changed("party.buffGroups"), "the party buffs", () => BotUi.Announce("OnPartyBuffSettingsChanged"));
        Step(Changed("shopping."), "the shopping lists", ShoppingLists.Apply);
        Step(Changed("shopping.pickup"), "the pickup list", PickupRules.Apply);

        Step(Changed("general."), "the General tab", () => BotUi.Run(() => ShowGeneral(Changed("general.autoLogin"))));
        Step(Changed("log."), "the Log tab", () => BotUi.Run(ShowLog));
        Step(Changed("training."), "the Training tab", () => BotUi.Run(() => ShowTraining(Changed("training.walkbackFile"))));
        Step(Changed("skills."), "the Skills tab", () => BotUi.Run(ShowSkills));
        Step(
            Changed("protection."),
            "the Protection tab",
            () => BotUi.Run(() => Upstream.ProtectionReload.Call(Upstream.ProtectionView.Get()))
        );
        Step(Changed("party."), "the Party tab", () => BotUi.Run(() => ShowParty(Changed("party.buffGroups"))));
        Step(Changed("inventory."), "the Inventory tab", () => BotUi.Run(ShowInventory));
        Step(Changed("shopping.") || Changed("pickup."), "the Items tab", () => BotUi.Run(ShowItems));
        Step(Changed("map."), "the Map tab", () => BotUi.Run(ShowMap));
        Step(Changed("statistics."), "the Statistics tab", () => BotUi.Run(ShowStatistics));
    }

    private static void ApplySkills(HashSet<string> paths)
    {
        var config = PlayerConfig.Profile.Skills;
        var skills = Game.Player.Skills;
        if (paths.Contains("skills.attackSkills"))
            Upstream.ApplyAttackSkills.Call();
        if (paths.Contains("skills.buffSkills"))
            Upstream.ApplyBuffSkills.Call();
        if (paths.Contains("skills.imbueSkillId"))
            Upstream.SetImbueSkill.Call(null, skills.GetSkillInfoById(config.ImbueSkillId));
        if (paths.Contains("skills.resurrectionSkillId"))
            Upstream.SetResurrectionSkill.Call(null, skills.GetSkillInfoById(config.ResurrectionSkillId));
        if (paths.Contains("skills.teleportSkillId"))
            Upstream.SetTeleportSkill.Call(null, config.TeleportSkillId);
    }

    private static void ShowGeneral(bool accounts)
    {
        var view = Upstream.GeneralView.Get();
        var bot = GlobalConfig.Profile.Bot;
        foreach (
            var (control, value) in new (Member, object)[]
            {
                (Upstream.GeneralPath, System.IO.Path.Combine(GlobalConfig.Profile.SilkroadDirectory ?? "", GlobalConfig.Profile.SilkroadExecutable ?? "")),
                (Upstream.GeneralClientType, (int)bot.ClientType),
                (Upstream.GeneralStaticCaptcha, bot.EnableStaticCaptcha),
                (Upstream.GeneralCaptchaText, bot.StaticCaptcha ?? ""),
                (Upstream.GeneralAutoLogin, bot.EnableAutomatedLogin),
                (Upstream.GeneralStartBot, bot.StartBot),
                (Upstream.GeneralReturnScroll, bot.UseReturnScroll),
                (Upstream.GeneralStayConnected, bot.StayConnected),
                (Upstream.GeneralTray, bot.TrayWhenMinimize),
                (Upstream.GeneralLoginDelay, bot.EnableLoginDelay),
                (Upstream.GeneralLoginDelaySeconds, bot.LoginDelay),
                (Upstream.GeneralWaitAfterDc, bot.EnableWaitAfterDC),
                (Upstream.GeneralWaitAfterDcMinutes, bot.WaitAfterDC),
                (Upstream.GeneralHideClient, bot.HideOnStartClient),
                (Upstream.GeneralAutoSelect, bot.CharacterAutoSelect),
                (Upstream.GeneralSelectFirst, bot.CharacterAutoSelectFirst),
                (Upstream.GeneralSelectHigher, bot.CharacterAutoSelectHigher),
                (Upstream.GeneralHidePending, bot.AutoHidePendingWindow),
                (Upstream.GeneralQueueLogs, bot.PendingEnableQueueLogs),
                (Upstream.GeneralQueueNotification, bot.EnableQueueNotification),
                (Upstream.GeneralQueueLeft, bot.QueueLeft),
            }
        )
            BotUi.Show(view, control, value);
        if (accounts)
            Upstream.GeneralLoadAccounts.Call(view);
    }

    private static void ShowLog() =>
        BotUi.Show(Upstream.LogView.Get(), Upstream.LogEnabled, GlobalConfig.Profile.Bot.EnableLog);

    private static void ShowTraining(bool script)
    {
        var view = Upstream.TrainingView.Get();
        // Loading only moves types into a group, so start with all of them out.
        if (Upstream.TrainingAvoidance.Get(view) is ListView avoidance)
            foreach (ListViewItem item in avoidance.Items)
                item.Group = avoidance.Groups["grpNone"];
        Reload(view, Upstream.TrainingLoaded, Upstream.TrainingLoadSettings);
        // This also writes the radius it shows back, so only when there is something new to show.
        if (script)
            Upstream.TrainingShowTexts.Call(view);
    }

    private static void ShowSkills()
    {
        var view = Upstream.SkillsView.Get();
        Reload(view, Upstream.SkillsLoaded, Upstream.SkillsLoadSettings);
        Upstream.SkillsLoadSkills.Call(view);
    }

    /// <summary>While the flag is off, the window doesn't write what it's being told.</summary>
    private static void Reload(object view, Member loaded, Member load)
    {
        loaded.Set(view, false);
        try
        {
            load.Call(view);
        }
        finally
        {
            loaded.Set(view, true);
        }
    }

    private static void ShowParty(bool groups)
    {
        var view = Upstream.PartyView.Get();
        // Loading adds to these lists without emptying them.
        (Upstream.PartyPlayers.Get(view) as ListView)?.Items.Clear();
        (Upstream.PartyCommanders.Get(view) as ListView)?.Items.Clear();
        Upstream.PartyLoadSettings.Call(view);
        if (groups)
            Upstream.PartyLoadGroups.Call(view);
    }

    private static void ShowInventory() =>
        BotUi.Show(Upstream.InventoryView.Get(), Upstream.InventoryAutoSort, PlayerConfig.Profile.Inventory.AutoSort);

    private static void ShowItems()
    {
        var view = Upstream.ItemsView.Get();
        var town = PlayerConfig.Profile.Shopping;
        var pickup = PlayerConfig.Profile.Pickup;
        Upstream.ItemsLoading.Set(view, true);
        try
        {
            BotUi.Show(view, Upstream.ItemsEnabled, town.Enabled);
            BotUi.Show(view, Upstream.ItemsRepair, town.RepairGear);
            BotUi.Show(view, Upstream.ItemsSellPet, town.SellPetItems);
            BotUi.Show(view, Upstream.ItemsStorePet, town.StorePetItems);
            BotUi.Show(view, Upstream.ItemsGold, pickup.PickupGold);
            BotUi.Show(view, Upstream.ItemsRare, pickup.PickupRareItems);
            BotUi.Show(view, Upstream.ItemsBlue, pickup.PickupBlueItems);
            BotUi.Show(view, Upstream.ItemsPet, pickup.UseAbilityPet);
            BotUi.Show(view, Upstream.ItemsNotInBerserk, !pickup.PickupInBerzerk);
            BotUi.Show(view, Upstream.ItemsOnlyMine, pickup.JustPickMyItems);
            BotUi.Show(view, Upstream.ItemsNotWhileBotting, !pickup.PickupWhileBotting);
            BotUi.Show(view, Upstream.ItemsQuest, pickup.PickupQuestItems);
            BotUi.Show(view, Upstream.ItemsEquips, pickup.PickupAnyEquips);
            BotUi.Show(view, Upstream.ItemsEverything, pickup.PickupEverything);
            Upstream.ItemsLoadList.Call(view);
        }
        finally
        {
            Upstream.ItemsLoading.Set(view, false);
        }
    }

    private static void ShowMap()
    {
        var view = Upstream.MapView.Get();
        BotUi.Show(view, Upstream.MapCollisions, GlobalConfig.Profile.EnableCollisionDetection);
        BotUi.Show(view, Upstream.MapSelectUniques, PlayerConfig.Profile.AutoSelectUniqueOnMap);
    }

    /// <summary>
    ///     Its switches are named after the settings. Each one that changes makes the
    ///     tab save all of them, so the wanted values are taken down first and put
    ///     back at the end.
    /// </summary>
    private static void ShowStatistics()
    {
        var view = Upstream.StatisticsView.Get();
        var config = PlayerConfig.Profile.Statistics;
        var wanted = typeof(StatisticsConfig)
            .GetProperties()
            .Where(property => property.PropertyType == typeof(bool))
            .ToDictionary(property => property.Name, property => (Property: property, Value: property.GetValue(config)));

        foreach (var panel in new[] { Upstream.StatisticsLive, Upstream.StatisticsTotals })
        foreach (var check in ((Control)panel.Get(view)).Controls.OfType<CheckBox>())
            if (wanted.TryGetValue(check.Name, out var setting))
                check.Checked = (bool)setting.Value;

        foreach (var (property, value) in wanted.Values)
            property.SetValue(config, value);
        PlayerConfig.Save();
    }
}
