import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { AnimatePresence, motion, MotionConfig } from "motion/react";
import { toast } from "sonner";

import { AccountDialog, RemoveAccountDialog } from "@/components/AccountDialog";
import { AccountTabs, type AccountSignal } from "@/components/AccountTabs";
import { ActionsView } from "@/components/ActionsView";
import { ConnectionDialog } from "@/components/ConnectionDialog";
import { DynamicIsland } from "@/components/DynamicIsland";
import { Header } from "@/components/Header";
import { HubDashboard } from "@/components/HubDashboard";
import { LogsView } from "@/components/LogsView";
import { MenuFrame } from "@/components/MenuFrame";
import { ChatMenu } from "@/components/menus/ChatMenu";
import { GeneralMenu } from "@/components/menus/GeneralMenu";
import { InventoryMenu } from "@/components/menus/InventoryMenu";
import { ItemsMenu } from "@/components/menus/ItemsMenu";
import { MapMenu } from "@/components/menus/MapMenu";
import { PartyMenu } from "@/components/menus/PartyMenu";
import { PluginsMenu } from "@/components/menus/PluginsMenu";
import { ProtectionMenu } from "@/components/menus/ProtectionMenu";
import { SkillsMenu } from "@/components/menus/SkillsMenu";
import { StatisticsMenu } from "@/components/menus/StatisticsMenu";
import { TrainingMenu } from "@/components/menus/TrainingMenu";
import { SandBackdrop } from "@/components/SandBackdrop";
import { SettingsView } from "@/components/SettingsView";
import { SoundAlertOverlays, SoundAlertsView } from "@/components/SoundAlerts";
import { BottomNav, Sidebar } from "@/components/Sidebar";
import { StopDialog } from "@/components/StopDialog";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { BotContext, BotDataContext, BotStatusContext, type Bot } from "@/hooks/use-bot";
import { useAccounts, hostOf, portOf, type Account, type AccountChange } from "@/hooks/use-accounts";
import { useBridge } from "@/hooks/use-bridge";
import { useGameWindow } from "@/hooks/use-game-window";
import { SoundAlertProvider } from "@/hooks/use-sound-alerts";
import { useView } from "@/hooks/use-view";
import { bridgeRequest, launchBotProcess } from "@/lib/bridge/transport";
import type { BotCommand, GroundDrop } from "@/lib/bridge/types";
import { COMMANDS } from "@/lib/commands";
import { emit, listen } from "@tauri-apps/api/event";

import { defaultIslandSettings } from "@/lib/island";
import { setIslandWindow } from "@/lib/island-window";
import type { View } from "@/lib/pages";
import { defaultSoundAlertSettings, type SoundAlertSettings } from "@/lib/sound-alerts";
import { cn } from "@/lib/utils";

/** The log is missing here because it also works without the bot's settings. */
const MENUS: Partial<Record<View, ComponentType>> = {
  general: GeneralMenu,
  training: TrainingMenu,
  skills: SkillsMenu,
  protection: ProtectionMenu,
  party: PartyMenu,
  inventory: InventoryMenu,
  items: ItemsMenu,
  map: MapMenu,
  statistics: StatisticsMenu,
  chat: ChatMenu,
  plugins: PluginsMenu,
};

type DialogState = { mode: "add" } | { mode: "edit"; accountId: string };

/** One empty list for the times there is no status yet, so effects don't re-run. */
const NO_DROPS: GroundDrop[] = [];

/**
 * The multi-account hub: one tab per account, one bot per tab. Only the active
 * account is mounted in full; the others are watched with a status poll so
 * their tab can still show whether their bot is running.
 */
export default function App() {
  const { accounts, active, activeId, setActive, update, add, remove } = useAccounts();
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [removing, setRemoving] = useState<Account | null>(null);
  const [activeSignal, setActiveSignal] = useState<AccountSignal | null>(null);
  const [signals, setSignals] = useState<Record<string, AccountSignal>>({});
  const reportActive = useCallback((signal: AccountSignal) => setActiveSignal(signal), []);

  useEffect(() => {
    setActiveSignal(null);
  }, [activeId]);

  // Background bots: just enough to paint each tab's dot correctly.
  useEffect(() => {
    let cancelled = false;
    const watched = accounts.filter((account) => account.id !== activeId);
    if (!watched.length) return;

    const probe = async (account: Account): Promise<readonly [string, AccountSignal]> => {
      try {
        const reply = await bridgeRequest({
          url: account.bridgeUrl,
          instanceId: account.instanceId,
          token: account.token,
          path: "/status",
          timeoutMs: 2_000,
        });
        if (reply.status === 200) {
          const body = JSON.parse(reply.body) as { running?: unknown };
          return [account.id, { connection: "connected", running: body?.running === true }];
        }
      } catch {
        // Not answering: the bot is closed, or its bridge hasn't started yet.
      }
      return [account.id, { connection: "disconnected", running: false }];
    };

    const poll = async () => {
      const results = await Promise.all(watched.map(probe));
      if (cancelled) return;
      setSignals((current) => {
        const next = { ...current };
        for (const [id, signal] of results) next[id] = signal;
        return next;
      });
    };

    void poll();
    const timer = setInterval(() => void poll(), 3_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [accounts, activeId]);

  const tabSignals: Record<string, AccountSignal> = {};
  for (const account of accounts) {
    tabSignals[account.id] =
      account.id === activeId && activeSignal
        ? activeSignal
        : (signals[account.id] ?? { connection: "disconnected", running: false });
  }

  const editing = dialog?.mode === "edit" ? (accounts.find((account) => account.id === dialog.accountId) ?? null) : null;

  const saveAccount = (account: Account, isNew: boolean) => {
    if (isNew) add(account);
    else update(account.id, account);
    setActive(account.id);
  };

  return (
    <div className="relative flex h-full min-h-0 flex-col">
      <AccountTabs
        accounts={accounts}
        activeId={activeId}
        signals={tabSignals}
        onSelect={setActive}
        onAdd={() => setDialog({ mode: "add" })}
        onEdit={() => setDialog({ mode: "edit", accountId: activeId })}
        onRemove={() => setRemoving(active)}
      />

      <div className="min-h-0 flex-1">
        <AccountApp
          key={active.id}
          account={active}
          onUpdate={(change) => update(active.id, change)}
          onSummary={reportActive}
          suspendGame={dialog !== null || removing !== null}
        />
      </div>

      {dialog && (dialog.mode === "add" || editing) && (
        <AccountDialog
          key={dialog.mode === "add" ? "new-account" : dialog.accountId}
          open
          onOpenChange={(open) => {
            if (!open) setDialog(null);
          }}
          mode={dialog.mode}
          account={editing}
          accounts={accounts}
          onSave={saveAccount}
        />
      )}

      {removing && (
        <RemoveAccountDialog
          open
          onOpenChange={(open) => {
            if (!open) setRemoving(null);
          }}
          account={removing}
          onConfirm={() => remove(removing.id)}
        />
      )}
    </div>
  );
}

interface AccountAppProps {
  account: Account;
  onUpdate: (change: AccountChange) => void;
  onSummary: (signal: AccountSignal) => void;
  suspendGame: boolean;
}

/** One account's full hub. Remounted when its tab becomes active. */
function AccountApp({ account, onUpdate, onSummary, suspendGame }: AccountAppProps) {
  const bridge = useBridge(account);
  const [view, navigate] = useView();
  const [connectionOpen, setConnectionOpen] = useState(false);
  const [stopOpen, setStopOpen] = useState(false);
  const [nativeStatusOpen, setNativeStatusOpen] = useState(false);
  const [launching, setLaunching] = useState(false);
  const mainRef = useRef<HTMLElement>(null);

  const { connection, error, status, config, data, logs, pending } = bridge;
  const { run, updateConfig, act: sendAction, searchItems, pictures, setRate, connect: connectBridge } = bridge;
  const confirmStop = account.confirmStop;
  const successToasts = account.successToasts;
  const running = status?.running ?? false;
  const characterName = status?.character?.name ?? null;
  const connected = connection === "connected";
  const game = useGameWindow({
    active: view === "actions",
    client: data?.client ?? null,
    suspended: connectionOpen || stopOpen || nativeStatusOpen || suspendGame,
    nativeView: account.nativeGameView,
    nativeWidth: account.gameViewWidth,
    nativeHeight: account.gameViewHeight,
  });

  useEffect(() => {
    onSummary({ connection, running });
  }, [connection, running, onSummary]);

  useEffect(() => {
    if (view !== "actions") setNativeStatusOpen(false);
  }, [view]);

  // Everywhere else once a second is plenty.
  const mapRate = account.mapRate;
  const rate = view === "dashboard" || view === "map" ? mapRate : 1;
  useEffect(() => setRate(rate), [setRate, rate]);

  /** Opens this account's own bot with its own bridge port and token. */
  const launchBot = useCallback(async () => {
    if (!account.botPath.trim()) {
      toast.error("Add the bot program first", {
        description: "Open this account's settings and set Bot program to the OasisBot exe, for example C:\\OasisBot\\OasisBot.exe.",
      });
      return;
    }
    const port = portOf(account.bridgeUrl);
    if (port === null) {
      toast.error("This account's bridge address has no port", {
        description: "Open Bridge connection and enter a full address such as http://127.0.0.1:7710.",
      });
      return;
    }

    setLaunching(true);
    try {
      await launchBotProcess({
        exePath: account.botPath.trim(),
        args: splitArgs(account.botArgs),
        workingDir: parentDir(account.botPath.trim()),
        instanceId: account.instanceId,
        token: account.token,
        port,
        bind: hostOf(account.bridgeUrl),
      });
      toast.success("OasisBot is opening", {
        description: "The hub connects to this account's bridge as soon as the bot is up.",
      });
      connectBridge();
    } catch (cause) {
      toast.error("The bot didn't open", {
        description: cause instanceof Error ? cause.message : String(cause),
      });
    } finally {
      setLaunching(false);
    }
  }, [account, connectBridge]);

  const execute = useCallback(
    async (command: BotCommand) => {
      const { ok, message } = await run(command);
      const { done, failed } = COMMANDS[command];
      if (!ok) toast.error(failed, { description: message || undefined });
      else if (successToasts) toast.success(done, { description: message || undefined });
    },
    [run, successToasts],
  );

  const handleRun = useCallback(
    (command: BotCommand) => {
      if (command === "stop" && confirmStop) setStopOpen(true);
      else void execute(command);
    },
    [confirmStop, execute],
  );

  const update = useCallback<Bot["update"]>(
    async (change) => {
      const { ok, message } = await updateConfig(change);
      if (!ok) toast.error("That setting wasn't saved", { description: message || undefined });
      else if (message) toast.info(message);
    },
    [updateConfig],
  );

  const act = useCallback<Bot["act"]>(
    async (action, done) => {
      const result = await sendAction(action);
      if (!result.ok) toast.error("OasisBot couldn't do that", { description: result.message || undefined });
      else if (done && successToasts) toast.success(done, { description: result.message || undefined });
      return result;
    },
    [sendAction, successToasts],
  );

  const bot = useMemo(
    () => config && { config, running, characterName, update, act, searchItems, pictures, mapRate },
    [config, running, characterName, update, act, searchItems, pictures, mapRate],
  );

  const manageConnection = useCallback(() => setConnectionOpen(true), []);
  const showNativeStatus = useCallback(() => {
    setNativeStatusOpen(true);
    void game.showDiagnostics();
  }, [game.showDiagnostics]);
  const focusGame = useCallback(() => {
    void game.focus();
  }, [game.focus]);
  const openLog = useCallback(() => navigate("log"), [navigate]);
  const changeSoundAlerts = useCallback(
    (soundAlerts: SoundAlertSettings) => onUpdate({ soundAlerts }),
    [onUpdate],
  );
  const setRecording = useCallback((enableLog: boolean) => void update({ log: { enableLog } }), [update]);

  const island = account.island ?? defaultIslandSettings();
  const islandVisible =
    isTauri() &&
    island.enabled &&
    island.mode !== "off" &&
    (island.scope === "all" || view === "actions");

  // The island lives in its own always-on-top window, so it stays over the
  // embedded game too. The Hub decides when it is there. When that window
  // cannot open, the island is drawn inside the Hub instead.
  const [islandWindow, setIslandWindowOpen] = useState<boolean | null>(null);
  const islandWindowWarned = useRef(false);
  useEffect(() => {
    if (!isTauri()) return;
    let alive = true;
    void setIslandWindow(islandVisible).then((result) => {
      if (!alive) return;
      setIslandWindowOpen(result.ok);
      if (!result.ok && islandVisible && !islandWindowWarned.current) {
        islandWindowWarned.current = true;
        toast.error("The island window couldn't open", {
          description: result.error || undefined,
        });
      }
    });
    return () => {
      alive = false;
    };
  }, [islandVisible]);

  // It always reads the current settings: the window itself opened once.
  useEffect(() => {
    if (!isTauri() || !islandVisible) return;
    void emit("island-settings", island);
  }, [island, islandVisible]);

  // Dragged over the Hub window: keep the new spot, and make it free.
  useEffect(() => {
    if (!isTauri()) return;
    let stop: (() => void) | undefined;
    void listen<{ x: number; y: number }>("island-moved", (event) => {
      onUpdate({ island: { ...island, position: "free", freeX: event.payload.x, freeY: event.payload.y } });
    })
      .then((unlisten) => {
        stop = unlisten;
      })
      .catch(() => undefined);
    return () => stop?.();
  }, [island, onUpdate]);

  // A line in the island that points at a page opens it here.
  useEffect(() => {
    if (!isTauri()) return;
    let stop: (() => void) | undefined;
    void listen<View>("island-navigate", (event) => navigate(event.payload))
      .then((unlisten) => {
        stop = unlisten;
      })
      .catch(() => undefined);
    return () => stop?.();
  }, [navigate]);

  const Menu = MENUS[view];
  // Both of these have a map that keeps moving, so they do without.
  const dunes = view !== "dashboard" && view !== "map";

  return (
    <SoundAlertProvider
      connection={connection}
      logs={logs}
      chat={data?.chat ?? []}
      vitals={data?.vitals ?? null}
      queue={data?.queue ?? null}
      drops={status?.drops ?? NO_DROPS}
      statistics={data?.statistics?.values ?? null}
      characterName={characterName}
      settings={account.soundAlerts ?? defaultSoundAlertSettings()}
      onChange={changeSoundAlerts}
    >
      <MotionConfig reducedMotion="user">
        <TooltipProvider delayDuration={250}>
        <div
          data-dunes={dunes || undefined}
          className="relative isolate flex h-full min-h-0 md:gap-3 md:p-3 lg:gap-4 lg:p-4"
        >
          {dunes && <SandBackdrop />}
          <Sidebar view={view} />

          <div className="flex min-w-0 flex-1 flex-col md:-mt-1.5">
            <Header
              view={view}
              connection={connection}
              status={status}
              pending={pending}
              savedAt={bridge.savedAt}
              onRun={handleRun}
              onManageConnection={manageConnection}
              onLaunch={isTauri() && !connected ? () => void launchBot() : undefined}
              launching={launching}
              gameControls={
                view === "actions"
                  ? {
                      handle: game.handle,
                      embedded: game.embedded,
                      ready: game.ready,
                      diagnostics: game.diagnostics,
                      onFocus: focusGame,
                      onNativeStatus: showNativeStatus,
                      onToggleEmbed: game.toggleEmbed,
                    }
                  : undefined
              }
              nativeStatusOpen={nativeStatusOpen}
              onNativeStatusOpenChange={setNativeStatusOpen}
            />

            {/* The negative margins give shadows and focus rings room before they're cut off. */}
            <main
              ref={mainRef}
              className={cn(
                "@container/main min-h-0 flex-1 px-3 pb-24 max-md:mask-b-from-[calc(100%-6rem)] max-md:mask-b-to-[calc(100%-2.25rem)] md:-mx-3 md:-mb-3 md:pb-3 lg:-mb-4 lg:pb-4",
                view === "actions" ? "overflow-hidden" : "overflow-x-hidden overflow-y-auto",
              )}
            >
              <AnimatePresence
                mode="wait"
                initial={false}
                onExitComplete={() => mainRef.current?.scrollTo(0, 0)}
              >
                <motion.div
                  key={view}
                  className="h-full"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0, transition: { duration: 0.08 } }}
                  transition={{ duration: 0.18 }}
                >
                  {view === "dashboard" && (
                    <HubDashboard
                      connection={connection}
                      error={error}
                      status={status}
                      logs={logs}
                      pending={pending}
                      pictures={pictures}
                      animateMap={account.animateMap}
                      mapRate={mapRate}
                      onRun={handleRun}
                      onConnect={connectBridge}
                      onManageConnection={manageConnection}
                      onOpenLogs={openLog}
                    />
                  )}
                  {view === "actions" && <ActionsView game={game} />}
                  {view === "sounds" && <SoundAlertsView />}
                  {Menu && (
                    <MenuFrame
                      view={view}
                      connection={connection}
                      inGame={status?.character != null}
                      missing={bridge.missing}
                      onConnect={connectBridge}
                    >
                      {bot && data && status && (
                        <BotContext value={bot}>
                          <BotDataContext value={data}>
                            <BotStatusContext value={status}>
                              <Menu />
                            </BotStatusContext>
                          </BotDataContext>
                        </BotContext>
                      )}
                    </MenuFrame>
                  )}
                  {view === "log" && (
                    <LogsView
                      logs={logs}
                      recording={config?.log.enableLog ?? null}
                      onRecordingChange={setRecording}
                      onClear={bridge.clearLogs}
                      onRestore={bridge.restoreLogs}
                    />
                  )}
                  {view === "settings" && (
                    <SettingsView
                      settings={account}
                      onChange={onUpdate}
                      onManageConnection={manageConnection}
                    />
                  )}
                </motion.div>
              </AnimatePresence>
            </main>
          </div>

          <BottomNav view={view} />
        </div>

        {islandVisible && islandWindow === false && (
          <DynamicIsland
            settings={island}
            connection={connection}
            status={status}
            data={data}
            logs={logs}
            onNavigate={navigate}
            onCommand={handleRun}
          />
        )}

        <ConnectionDialog
          open={connectionOpen}
          onOpenChange={setConnectionOpen}
          connection={connection}
          error={error}
          settings={account}
          onChange={onUpdate}
          onConnect={connectBridge}
          onDisconnect={bridge.disconnect}
        />
        <StopDialog
          open={stopOpen}
          onOpenChange={setStopOpen}
          onConfirm={() => void execute("stop")}
        />
          <Toaster position="bottom-right" mobileOffset={{ bottom: 88 }} />
          <SoundAlertOverlays />
        </TooltipProvider>
      </MotionConfig>
    </SoundAlertProvider>
  );
}

/** Splits a typed argument line the way a shell mostly would: quotes group words. */
function splitArgs(line: string): string[] {
  const args: string[] = [];
  const pattern = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(line)) !== null) {
    args.push(match[1] ?? match[2] ?? match[3] ?? "");
  }
  return args;
}

function parentDir(path: string): string {
  const cut = Math.max(path.lastIndexOf("\\"), path.lastIndexOf("/"));
  return cut > 0 ? path.slice(0, cut) : "";
}
