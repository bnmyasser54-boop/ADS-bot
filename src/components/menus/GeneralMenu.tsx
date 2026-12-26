import { memo, useId, useState, type FormEvent } from "react";
import { Trash2 } from "lucide-react";

import {
  Columns,
  EmptyNote,
  Field,
  IconButton,
  NumberSetting,
  Panel,
  PathField,
  Row,
  SelectField,
  SelectSetting,
  Stack,
  TextSetting,
  ToggleRow,
} from "@/components/fields";
import { Meter } from "@/components/Meter";
import { SoundEventTarget } from "@/components/SoundAlerts";
import { Segmented } from "@/components/Segmented";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useBot, useBotData, useBotStatus, useSetting } from "@/hooks/use-bot";
import { ALARMS, CLIENT_TYPES, type AlarmId, type ClientType } from "@/lib/bridge/config";
import type { AccountInput } from "@/lib/bridge/data";
import { formatDuration, formatNumber, plural } from "@/lib/format";

const CLIENT_LABELS: Record<ClientType, string> = {
  Global: "Global (iSRO)",
  Rigid: "Rigid (iSRO 2015)",
  Vietnam: "Vietnam (vSRO 188)",
  Vietnam193: "Vietnam (vSRO 193)",
  Vietnam274: "Vietnam (vSRO 274)",
  VTC_Game: "Vietnam (VTC Game)",
  Turkey: "Turkey (TRSRO)",
  Thailand: "Thailand (Blackrogue)",
  Chinese: "China (ICCGame)",
  Chinese_Old: "China, old (cSRO)",
  Taiwan: "Taiwan (Digeam)",
  Taiwan_Old: "Taiwan, old (TSRO 110)",
  Japanese: "Japan (JSRO)",
  Japanese_Old: "Japan, old (JSRO_SL)",
  Korean: "Korea (KSRO)",
  RuSro: "Russia (RuSro)",
};
const CLIENT_OPTIONS = CLIENT_TYPES.map((value) => ({ value, label: CLIENT_LABELS[value] }));

const ALARM_LABELS: Record<AlarmId, string> = {
  general: "Unique appeared",
  uniqueInRange: "Unique in range",
  tigerGirl: "Tiger Girl",
  cerberus: "Cerberus",
  captainIvy: "Captain Ivy",
  uruchi: "Uruchi",
  isyutaru: "Isyutaru",
  lordYarkan: "Lord Yarkan",
  demonShaitan: "Demon Shaitan",
};

const NOT_SELECTED = { value: "", label: "Not selected" };

export const GeneralMenu = memo(function GeneralMenu() {
  return (
    <Stack>
      <CharacterStrip />
      <Columns>
        <Stack>
          <ClientPanel />
          <QueuePanel />
        </Stack>
        <Stack>
          <LoginPanel />
          <SoundPanel />
        </Stack>
      </Columns>
    </Stack>
  );
});

/** The bot keeps these numbers above every menu. */
function CharacterStrip() {
  const { vitals } = useBotData();
  if (!vitals) return null;

  const { hp, maxHp, mp, maxMp, exp, strength, intelligence, gold, skillPoints } = vitals;
  const numbers = [
    ["STR", strength],
    ["INT", intelligence],
    ["Gold", gold],
    ["SP", skillPoints],
  ] as const;

  return (
    <Card className="dunes:veiled gap-4 px-4 py-4 lg:px-5">
      <div className="grid gap-x-8 gap-y-3 @min-[46rem]/main:grid-cols-3">
        <Meter
          label="HP"
          value={hp}
          max={maxHp}
          text={`${formatNumber(hp)} / ${formatNumber(maxHp)}`}
          color="var(--hp)"
        />
        <Meter
          label="MP"
          value={mp}
          max={maxMp}
          text={`${formatNumber(mp)} / ${formatNumber(maxMp)}`}
          color="var(--mp)"
        />
        <Meter label="EXP" value={exp} max={100} text={`${exp.toFixed(2)}%`} color="var(--sand)" />
      </div>
      <dl className="flex flex-wrap gap-x-8 gap-y-1.5">
        {numbers.map(([label, value]) => (
          <div key={label} className="flex gap-2">
            <dt className="text-muted-foreground">
              {label === "Gold" ? (
                <SoundEventTarget event="Gold" label="Gold" source="gold">
                  {label}
                </SoundEventTarget>
              ) : (
                label
              )}
            </dt>
            <dd className="font-medium tabular-nums">
              {label === "Gold" ? (
                <SoundEventTarget event="Gold" label="Gold" source="gold">
                  {formatNumber(value)}
                </SoundEventTarget>
              ) : (
                formatNumber(value)
              )}
            </dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}

function ClientPanel() {
  const id = useId();
  const { act } = useBot();
  const { mode, visible, version } = useBotData().client;
  const [path, setPath] = useSetting<string>("general.silkroadExecutable");

  return (
    <Panel title="Game client" action={version && <Badge variant="outline">v{version}</Badge>}>
      <Field label="Silkroad executable path" htmlFor={id}>
        <PathField
          id={id}
          label="Silkroad executable path"
          target="client"
          value={path}
          onChange={setPath}
        />
      </Field>
      <Row label="Client type" hint="Most private servers use one of the Vietnam types.">
        <SelectSetting
          setting="general.clientType"
          label="Client type"
          options={CLIENT_OPTIONS}
          className="w-48"
        />
      </Row>
      <div className="grid grid-cols-2 gap-2 py-2">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={mode !== "none"}
          onClick={() => act({ type: "start-client" }, "Client started")}
        >
          Start client
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={mode !== "none"}
          onClick={() => act({ type: "start-clientless" }, "Started clientless")}
        >
          Start clientless
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={mode !== "client"}
          onClick={() => act({ type: "toggle-client" })}
        >
          {visible ? "Hide client" : "Show client"}
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={mode !== "client"}
          onClick={() => act({ type: "go-clientless" }, "Now running clientless")}
        >
          Go clientless
        </Button>
      </div>
      <ToggleRow
        setting="general.stayConnected"
        label="Stay connected if client exits unexpectedly"
        hint="After a crash, the bot switches to clientless mode and continues its tasks."
      />
      <ToggleRow
        setting="general.trayWhenMinimize"
        label="Move bot to system tray when minimized"
        hint="It keeps running there."
      />
    </Panel>
  );
}

/* ------------------------------------------------------------------- login */

function LoginPanel() {
  const [open, setOpen] = useState(false);
  const { config, update } = useBot();
  const { accounts } = useBotData();
  const { autoLoginAccountUsername, autoLoginCharacter, characterAutoSelectHigher } = config.general;
  const account = accounts.find(({ username }) => username === autoLoginAccountUsername);

  return (
    <Panel
      title="Automated login"
      action={
        <Button type="button" variant="secondary" size="sm" onClick={() => setOpen(true)}>
          Accounts
        </Button>
      }
    >
      <ToggleRow setting="general.enableAutomatedLogin" label="Enable automated login" />
      <Row label="Account">
        <SelectField
          label="Account"
          value={autoLoginAccountUsername}
          options={[
            NOT_SELECTED,
            ...accounts.map(({ username }) => ({ value: username, label: username })),
          ]}
          onChange={(username) =>
            update({ general: { autoLoginAccountUsername: username, autoLoginCharacter: "" } })
          }
        />
      </Row>
      <Row label="Player">
        <SelectField
          label="Player"
          value={autoLoginCharacter}
          options={[
            NOT_SELECTED,
            ...(account?.characters ?? []).map((name) => ({ value: name, label: name })),
          ]}
          onChange={(name) => update({ general: { autoLoginCharacter: name } })}
        />
      </Row>
      <ToggleRow setting="general.characterAutoSelect" label="Auto character select">
        <Segmented
          size="sm"
          label="Which character"
          value={characterAutoSelectHigher ? "higher" : "first"}
          options={[
            { value: "first", label: "First" },
            { value: "higher", label: "Higher" },
          ]}
          onChange={(choice) =>
            update({ general: { characterAutoSelectHigher: choice === "higher" } })
          }
        />
      </ToggleRow>
      <ToggleRow setting="general.enableLoginDelay" label="Login delay">
        <NumberSetting
          setting="general.loginDelay"
          label="Login delay in seconds"
          min={1}
          max={60}
          after="seconds"
        />
      </ToggleRow>
      <ToggleRow setting="general.enableWaitAfterDc" label="Wait after DC">
        <NumberSetting
          setting="general.waitAfterDc"
          label="Wait after a disconnect in minutes"
          min={1}
          max={10}
          after="minutes"
        />
      </ToggleRow>
      <ToggleRow setting="general.startBot" label="Auto start bot" />
      <ToggleRow setting="general.useReturnScroll" label="Use return scroll" />
      <ToggleRow setting="general.hideOnStartClient" label="Auto hide client" />
      <ToggleRow
        setting="general.enableStaticCaptcha"
        label="Static captcha"
        hint="Only if the captcha never changes."
      >
        <TextSetting setting="general.staticCaptcha" aria-label="Captcha" className="w-28" />
      </ToggleRow>

      <AccountsDialog open={open} onOpenChange={setOpen} />
    </Panel>
  );
}

const NEW_ACCOUNT: AccountInput = { username: "", server: "", channel: "Joymax" };

function AccountsDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const id = useId();
  const { act } = useBot();
  const { accounts } = useBotData();
  const [draft, setDraft] = useState(NEW_ACCOUNT);
  const [reveal, setReveal] = useState(false);
  const known = accounts.some(({ username }) => username === draft.username);
  const kept = known ? "Leave empty to keep it" : undefined;

  async function save(event: FormEvent) {
    event.preventDefault();
    const { ok } = await act({ type: "save-account", account: draft }, "Account saved");
    if (ok) setDraft(NEW_ACCOUNT);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Accounts</DialogTitle>
          <DialogDescription>
            Passwords are sent to the bot and stored there. The hub never gets them back.
          </DialogDescription>
        </DialogHeader>

        {accounts.length ? (
          <ul className="grid gap-1">
            {accounts.map(({ username, server, channel }) => (
              <li key={username} className="flex items-center gap-1">
                <button
                  type="button"
                  aria-pressed={username === draft.username}
                  onClick={() => setDraft({ username, server, channel })}
                  className="flex h-9 min-w-0 flex-1 cursor-pointer items-center justify-between gap-3 rounded-md px-3 text-left outline-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-pressed:bg-accent"
                >
                  <span className="truncate font-medium">{username}</span>
                  <span className="text-[13px] text-muted-foreground">
                    {server}, {channel}
                  </span>
                </button>
                <IconButton
                  label={`Remove ${username}`}
                  icon={Trash2}
                  onClick={() => act({ type: "remove-account", username }, "Account removed")}
                />
              </li>
            ))}
          </ul>
        ) : (
          <EmptyNote>No accounts yet. Add the first one below.</EmptyNote>
        )}

        <form onSubmit={save} className="grid gap-3 border-t pt-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Username" htmlFor={`${id}-user`}>
              <Input
                id={`${id}-user`}
                required
                autoComplete="off"
                spellCheck={false}
                value={draft.username}
                onChange={(event) => setDraft({ ...draft, username: event.target.value })}
              />
            </Field>
            <Field label="Server name" htmlFor={`${id}-server`}>
              <Input
                id={`${id}-server`}
                autoComplete="off"
                spellCheck={false}
                value={draft.server}
                onChange={(event) => setDraft({ ...draft, server: event.target.value })}
              />
            </Field>
            <Field label="Password" htmlFor={`${id}-password`}>
              <Input
                id={`${id}-password`}
                type={reveal ? "text" : "password"}
                required={!known}
                autoComplete="new-password"
                placeholder={kept}
                value={draft.password ?? ""}
                onChange={(event) =>
                  setDraft({ ...draft, password: event.target.value || undefined })
                }
              />
            </Field>
            <Field label="Secondary password (Global)" htmlFor={`${id}-secondary`}>
              <Input
                id={`${id}-secondary`}
                type={reveal ? "text" : "password"}
                autoComplete="new-password"
                placeholder={kept}
                value={draft.secondaryPassword ?? ""}
                onChange={(event) =>
                  setDraft({ ...draft, secondaryPassword: event.target.value || undefined })
                }
              />
            </Field>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Segmented
              size="sm"
              label="Channel"
              value={draft.channel}
              options={[
                { value: "Joymax", label: "Joymax" },
                { value: "JCPlanet", label: "JCPlanet" },
              ]}
              onChange={(channel) => setDraft({ ...draft, channel })}
            />
            <label className="flex cursor-pointer items-center gap-2.5 text-[13px]">
              Show passwords
              <Switch checked={reveal} onCheckedChange={setReveal} />
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-1">
            {known && (
              <Button type="button" variant="ghost" onClick={() => setDraft(NEW_ACCOUNT)}>
                New account
              </Button>
            )}
            <Button type="submit">{known ? "Save changes" : "Add account"}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------- queue */

function QueuePanel() {
  const { act } = useBot();
  const { queue } = useBotData();

  return (
    <Panel
      title="Server pending"
      action={
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={!queue}
          onClick={() => act({ type: "toggle-pending-window" })}
        >
          Toggle pending window
        </Button>
      }
    >
      {queue ? (
        <div className="mb-2 flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-secondary px-3.5 py-2.5">
          <p className="text-pretty">
            {plural(queue.waiting, "player")} waiting for {queue.server}. You&apos;ve waited{" "}
            {formatDuration(queue.secondsWaited * 1000)}, the average is{" "}
            {formatDuration(queue.averageSeconds * 1000)}.
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => act({ type: "cancel-queue" }, "Stopped waiting")}
          >
            Cancel the waiting
          </Button>
        </div>
      ) : (
        <p className="pb-1.5 text-[13px] text-muted-foreground">Not waiting for a server right now.</p>
      )}
      <ToggleRow setting="general.autoHidePendingWindow" label="Auto hide the pending window" />
      <ToggleRow setting="general.pendingEnableQueueLogs" label="Enable pending queue logs" />
      <ToggleRow setting="general.enableQueueNotification" label="Queue notification at">
        <NumberSetting
          setting="general.queueLeft"
          label="People left in the queue"
          min={0}
          max={9999}
          after="people left"
        />
      </ToggleRow>
    </Panel>
  );
}

/* ------------------------------------------------------------------ sounds */

function SoundPanel() {
  const [open, setOpen] = useState(false);
  const { config, update } = useBot();
  const { sounds } = config.alarms;
  // The only part of this page the bot keeps per character.
  const inGame = useBotStatus().character !== null;
  const active = ALARMS.filter((id) => sounds[id].play).map((id) => ALARM_LABELS[id]);

  const change = (id: AlarmId, next: Partial<(typeof sounds)[AlarmId]>) =>
    update({ alarms: { sounds: { ...sounds, [id]: { ...sounds[id], ...next } } } });

  return (
    <Panel
      title="Sound notifications"
      action={
        <Button type="button" variant="secondary" size="sm" disabled={!inGame} onClick={() => setOpen(true)}>
          Open settings
        </Button>
      }
    >
      <p className="text-muted-foreground">
        {!inGame
          ? "Log a character in to see its sounds."
          : active.length
            ? `Plays a sound for: ${active.join(", ")}.`
            : "No sounds are on."}
      </p>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[88dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Sound notifications</DialogTitle>
            <DialogDescription>
              Pick a sound file on the bot&apos;s PC for each unique you want to hear about.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            {ALARMS.map((id) => (
              <div
                key={id}
                className="grid items-center gap-x-4 gap-y-1.5 py-1 sm:grid-cols-[11rem_minmax(0,1fr)]"
              >
                <label className="flex cursor-pointer items-center gap-3">
                  <Switch
                    checked={sounds[id].play}
                    onCheckedChange={(play) => change(id, { play })}
                  />
                  {ALARM_LABELS[id]}
                </label>
                <PathField
                  label={`Sound for ${ALARM_LABELS[id]}`}
                  target="sound"
                  placeholder="No file"
                  value={sounds[id].path}
                  onChange={(path) => change(id, { path })}
                />
                {id === "general" && (
                  <label className="flex items-center gap-3 text-[13px] text-muted-foreground sm:col-start-2">
                    <span className="shrink-0">Match (Regex)</span>
                    <TextSetting setting="alarms.regexGeneral" />
                  </label>
                )}
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </Panel>
  );
}
