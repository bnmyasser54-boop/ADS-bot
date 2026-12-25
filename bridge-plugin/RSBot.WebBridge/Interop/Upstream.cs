namespace RSBot.WebBridge.Interop;

/// <summary>
///     Everything the bridge uses inside OasisBot's own plugins. RSBot.Core is
///     referenced normally; these are not, so a renamed member would only show at
///     run time. The "Check the plugin" step in the workflow resolves them all.
/// </summary>
internal static class Upstream
{
    /* ------------------------------------------------------------- general */

    public static readonly Member GeneralPlugin = new("RSBot.General.GeneralPlugin", "Instance");
    public static readonly Member GeneralManager = new("RSBot.General.GeneralPlugin", "Manager");
    // The hub uses this to put the right client's window inside its Actions page.
    public static readonly Member ClientProcess = new("RSBot.Core.Components.ClientManager", "_process");
    public static readonly Member StartClient = new("RSBot.General.GeneralManager", "StartClientAsync", 0);
    public static readonly Member StartClientless = new("RSBot.General.GeneralManager", "StartClientlessAsync", 0);
    public static readonly Member GoClientless = new("RSBot.General.GeneralManager", "GoClientless", 0);
    public static readonly Member ChangeSilkroadPath = new("RSBot.General.GeneralManager", "ChangeSilkroadPath", 1);
    public static readonly Member QueuePending = new("RSBot.General.Components.AutoLogin", "Pending");
    public static readonly Member JoiningServer = new("RSBot.General.Components.Serverlist", "Joining");
    public static readonly Member ServerName = new("RSBot.General.Models.Server", "Name");
    public static readonly Member SavedAccounts = new("RSBot.General.Components.Accounts", "SavedAccounts");
    public static readonly Member SaveAccounts = new("RSBot.General.Components.Accounts", "Save", 0);
    public static readonly Member NewAccount = new("RSBot.General.Models.Account", ".ctor", 0);
    public static readonly Member AccountUsername = new("RSBot.General.Models.Account", "Username");
    public static readonly Member AccountPassword = new("RSBot.General.Models.Account", "Password");
    public static readonly Member AccountSecondary = new("RSBot.General.Models.Account", "SecondaryPassword");
    public static readonly Member AccountChannel = new("RSBot.General.Models.Account", "Channel");
    public static readonly Member AccountServer = new("RSBot.General.Models.Account", "Servername");
    public static readonly Member AccountCharacter = new("RSBot.General.Models.Account", "SelectedCharacter");
    public static readonly Member AccountCharacters = new("RSBot.General.Models.Account", "Characters");

    public static readonly Member GeneralView = new("RSBot.General.Views.View", "Instance");
    public static readonly Member PendingWindow = new("RSBot.General.Views.View", "PendingWindow");
    public static readonly Member ShowPendingWindow = new("RSBot.General.Views.PendingWindow", "ShowAtTop", 1);
    public static readonly Member GeneralLoadAccounts = new("RSBot.General.Views.Main", "LoadAccounts", 0);
    public static readonly Member GeneralClientVisible = new("RSBot.General.Views.Main", "_clientVisible");
    public static readonly Member GeneralHideButton = GeneralControl("btnClientHideShow");
    public static readonly Member GeneralPath = GeneralControl("txtSilkroadPath");
    public static readonly Member GeneralClientType = GeneralControl("comboBoxClientType");
    public static readonly Member GeneralStaticCaptcha = GeneralControl("checkEnableStaticCaptcha");
    public static readonly Member GeneralCaptchaText = GeneralControl("txtStaticCaptcha");
    public static readonly Member GeneralAutoLogin = GeneralControl("checkEnableAutoLogin");
    public static readonly Member GeneralStartBot = GeneralControl("checkStartBot");
    public static readonly Member GeneralReturnScroll = GeneralControl("checkUseReturnScroll");
    public static readonly Member GeneralStayConnected = GeneralControl("checkStayConnected");
    public static readonly Member GeneralTray = GeneralControl("checkBoxBotTrayMinimized");
    public static readonly Member GeneralLoginDelay = GeneralControl("checkEnableLoginDelay");
    public static readonly Member GeneralLoginDelaySeconds = GeneralControl("numLoginDelay");
    public static readonly Member GeneralWaitAfterDc = GeneralControl("checkWaitAfterDC");
    public static readonly Member GeneralWaitAfterDcMinutes = GeneralControl("numWaitAfterDC");
    public static readonly Member GeneralHideClient = GeneralControl("checkHideClient");
    public static readonly Member GeneralAutoSelect = GeneralControl("checkCharAutoSelect");
    public static readonly Member GeneralSelectFirst = GeneralControl("radioAutoSelectFirst");
    public static readonly Member GeneralSelectHigher = GeneralControl("radioAutoSelectHigher");
    public static readonly Member GeneralHidePending = GeneralControl("checkAutoHidePendingWindow");
    public static readonly Member GeneralQueueLogs = GeneralControl("checkEnableQueueLogs");
    public static readonly Member GeneralQueueNotification = GeneralControl("checkEnableQueueNotification");
    public static readonly Member GeneralQueueLeft = GeneralControl("numQueueLeft");

    private static Member GeneralControl(string name) => new("RSBot.General.Views.Main", name);

    /* ---------------------------------------------------- training, skills */

    public static readonly Member TrainingView = new("RSBot.Training.Views.View", "Instance");
    public static readonly Member TrainingLoaded = new("RSBot.Training.Views.Main", "_settingsLoaded");
    public static readonly Member TrainingLoadSettings = new("RSBot.Training.Views.Main", "LoadSettings", 0);
    public static readonly Member TrainingShowTexts = new("RSBot.Training.Views.Main", "OnLoadCharacter", 0);
    public static readonly Member TrainingAvoidance = new("RSBot.Training.Views.Main", "lvAvoidance");
    public static readonly Member FetchNavLinks = new("RSBot.Training.Bot.NavigationManager", "FetchRemoteLinkageData", 0);

    public static readonly Member ApplyAttackSkills = new("RSBot.Skills.SkillsManager", "ApplyAttackSkills", 0);
    public static readonly Member ApplyBuffSkills = new("RSBot.Skills.SkillsManager", "ApplyBuffSkills", 0);
    public static readonly Member SetImbueSkill = new("RSBot.Skills.SkillsManager", "SetImbueSkill", 1);
    public static readonly Member SetResurrectionSkill = new("RSBot.Skills.SkillsManager", "SetResurrectionSkill", 1);
    public static readonly Member SetTeleportSkill = new("RSBot.Skills.SkillsManager", "SetTeleportSkill", 1);
    public static readonly Member SkillsView = new("RSBot.Skills.Views.View", "Instance");
    public static readonly Member SkillsLoaded = new("RSBot.Skills.Views.Main", "_settingsLoaded");
    public static readonly Member SkillsLoadSettings = new("RSBot.Skills.Views.Main", "LoadSettings", 0);
    public static readonly Member SkillsLoadSkills = new("RSBot.Skills.Views.Main", "LoadSkills", 0);

    /* ---------------------------------------------------------- protection */

    public static readonly Member ProtectionView = new("RSBot.Protection.Views.View", "Instance");
    public static readonly Member ProtectionReload = new("RSBot.Protection.Views.Main", "OnLoadCharacter", 0);
    public static readonly Member StatPointsCancelled =
        new("RSBot.Protection.Components.Player.StatPointsHandler", "CancellationRequested");
    public static readonly Member IncreaseStatPoints =
        new("RSBot.Protection.Components.Player.StatPointsHandler", "IncreaseStatPoints", 1);

    /* --------------------------------------------------------------- party */

    public static readonly Member PartyRefresh = new("RSBot.Party.Bundle.Container", "Refresh", 0);
    public static readonly Member PartyMatching = new("RSBot.Party.Bundle.Container", "PartyMatching");
    public static readonly Member MatchingId = Matching("Id");
    public static readonly Member MatchingSettings = Matching("GetEntrySettings", 1);
    public static readonly Member MatchingCreate = Matching("Create", 0);
    public static readonly Member MatchingChange = Matching("Change", 0);
    public static readonly Member MatchingDelete = Matching("Delete", 0);
    public static readonly Member MatchingJoin = Matching("Join", 1);
    public static readonly Member MatchingList = Matching("RequestPartyList", 3);
    public static readonly Member ListPage = new("RSBot.Party.Bundle.PartyMatching.Objects.PartyList", "Page");
    public static readonly Member ListPages = new("RSBot.Party.Bundle.PartyMatching.Objects.PartyList", "PageCount");
    public static readonly Member ListParties = new("RSBot.Party.Bundle.PartyMatching.Objects.PartyList", "Parties");
    public static readonly Member EntryId = Entry("Id");
    public static readonly Member EntryRace = Entry("Race");
    public static readonly Member EntryLeader = Entry("Leader");
    public static readonly Member EntryTitle = Entry("Title");
    public static readonly Member EntryPurpose = Entry("Purpose");
    public static readonly Member EntryMembers = Entry("MemberCount");
    public static readonly Member EntrySettings = Entry("Settings");
    public static readonly Member EntryMinLevel = Entry("MinLevel");
    public static readonly Member EntryMaxLevel = Entry("MaxLevel");
    public static readonly Member PartyView = new("RSBot.Party.Views.View", "Instance");
    public static readonly Member PartyLoadSettings = new("RSBot.Party.Views.Main", "LoadSettings", 0);
    public static readonly Member PartyLoadGroups = new("RSBot.Party.Views.Main", "OnLoadCharacter", 0);
    public static readonly Member PartyPlayers = new("RSBot.Party.Views.Main", "listAutoParty");
    public static readonly Member PartyCommanders = new("RSBot.Party.Views.Main", "listCommandPlayers");

    private static Member Matching(string name, int arguments = -1) =>
        new("RSBot.Party.Bundle.PartyMatching.PartyMatchingBundle", name, arguments);

    private static Member Entry(string name) => new("RSBot.Party.Bundle.PartyMatching.Objects.PartyEntry", name);

    /* --------------------------------------- inventory, items, map and log */

    public static readonly Member InventoryView = new("RSBot.Inventory.Views.View", "Instance");
    public static readonly Member InventoryAutoSort = new("RSBot.Inventory.Views.Main", "checkAutoSort");

    public static readonly Member ItemsView = new("RSBot.Items.Views.View", "Instance");
    public static readonly Member ItemsLoading = new("RSBot.Items.Views.Main", "_loadingSettings");
    public static readonly Member ItemsLoadList = new("RSBot.Items.Views.Main", "LoadShoppingList", 0);
    public static readonly Member ItemsEnabled = ItemsControl("checkEnable");
    public static readonly Member ItemsRepair = ItemsControl("checkRepairGear");
    public static readonly Member ItemsSellPet = ItemsControl("checkSellItemsFromPet");
    public static readonly Member ItemsStorePet = ItemsControl("checkStoreItemsFromPet");
    public static readonly Member ItemsGold = ItemsControl("checkPickupGold");
    public static readonly Member ItemsRare = ItemsControl("checkPickupRare");
    public static readonly Member ItemsBlue = ItemsControl("checkPickupBlue");
    public static readonly Member ItemsPet = ItemsControl("checkEnableAbilityPet");
    public static readonly Member ItemsNotInBerserk = ItemsControl("checkDontPickupInBerzerk");
    public static readonly Member ItemsOnlyMine = ItemsControl("cbJustpickmyitems");
    public static readonly Member ItemsNotWhileBotting = ItemsControl("cbDontPickupWhileBotting");
    public static readonly Member ItemsQuest = ItemsControl("checkQuestItems");
    public static readonly Member ItemsEquips = ItemsControl("checkAllEquips");
    public static readonly Member ItemsEverything = ItemsControl("checkEverything");

    private static Member ItemsControl(string name) => new("RSBot.Items.Views.Main", name);

    public static readonly Member MapView = new("RSBot.Map.Views.View", "Instance");
    public static readonly Member MapCollisions = new("RSBot.Map.Views.Main", "checkEnableCollisions");
    public static readonly Member MapSelectUniques = new("RSBot.Map.Views.Main", "checkBoxAutoSelectUniques");

    public static readonly Member LogView = new("RSBot.Log.Views.View", "Instance");
    public static readonly Member LogEnabled = new("RSBot.Log.Views.Main", "checkEnabled");

    /* ---------------------------------------------------------- statistics */

    public static readonly Member StatisticsView = new("RSBot.Statistics.Views.View", "Instance");
    public static readonly Member StatisticsLive = new("RSBot.Statistics.Views.Main", "panelLiveFilters");
    public static readonly Member StatisticsTotals = new("RSBot.Statistics.Views.Main", "panelStaticFilters");
    public static readonly Member Calculators = new("RSBot.Statistics.Stats.CalculatorRegistry", "Calculators");
    public static readonly Member ResetCalculator = new("RSBot.Statistics.Stats.IStatisticCalculator", "Reset", 0);

    /* -------------------------------------------------------- chat, python */

    public static readonly Member SendChat = new("RSBot.Chat.ChatManager", "Send", 3);

    public static readonly Member PythonPlugin = new("RSBot.Python.PythonPlugin", "Instance");
    public static readonly Member PythonManager = new("RSBot.Python.PythonPlugin", "Manager");
    public static readonly Member PythonPlugins = new("RSBot.Python.PythonManager", "FoundPlugins");
    public static readonly Member PythonSetEnabled = new("RSBot.Python.PythonManager", "SetEnabledAsync", 3);
    public static readonly Member PythonReload = new("RSBot.Python.PythonManager", "ReloadAsync", 0);
    public static readonly Member PythonLog = new("RSBot.Python.PythonManager", "LogAdded");
    public static readonly Member PythonFolder = new("RSBot.Python.Runtime.PythonPaths", "PluginsRoot");
    public static readonly Member PythonFileName = PythonInfo("FileName");
    public static readonly Member PythonName = PythonInfo("Name");
    public static readonly Member PythonDescription = PythonInfo("Description");
    public static readonly Member PythonAuthor = PythonInfo("Author");
    public static readonly Member PythonVersion = PythonInfo("Version");
    public static readonly Member PythonEnabled = PythonInfo("IsEnabled");

    private static Member PythonInfo(string name) => new("RSBot.Python.Models.PythonPluginInfo", name);
}
