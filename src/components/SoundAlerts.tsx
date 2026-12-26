import {
  useEffect,
  useId,
  useState,
  type ComponentProps,
  type FormEvent,
} from "react";
import { createPortal } from "react-dom";
import { Music2, Play, Plus, Trash2, Volume2 } from "lucide-react";

import { EmptyNote, Field, Panel, Row, Stack } from "@/components/fields";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  useOptionalSoundAlerts,
  useSoundAlerts,
  type SoundContextTarget,
  type SoundEditorRequest,
} from "@/hooks/use-sound-alerts";
import {
  makeSoundId,
  matchesSoundPattern,
  patternFromMessage,
  saveSoundAudio,
  SOUND_COOLDOWN_MAX,
  type SoundAlertRule,
} from "@/lib/sound-alerts";
import { cn } from "@/lib/utils";

/** A local, Hub-side sound page. It does not depend on the bot being online. */
export function SoundAlertsView() {
  const { settings, updateSettings, patchRule, removeRule, openEditor, playTest } = useSoundAlerts();

  return (
    <div className="grid items-start gap-3 lg:gap-4 @min-[46rem]/main:grid-cols-[minmax(0,1fr)_20rem]">
      <Panel
        title="Sound events"
        action={
          <Button type="button" size="sm" variant="secondary" onClick={() => openEditor()}>
            <Plus />
            Add event
          </Button>
        }
        note="Each event has its own switch, local sound, volume and cooldown."
      >
        {settings.rules.length ? (
          <ul className="divide-y">
            {settings.rules.map((rule) => (
              <li key={rule.id} className="grid gap-3 py-3 first:pt-1 last:pb-1 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:items-center">
                <Switch
                  checked={rule.enabled}
                  onCheckedChange={(enabled) => patchRule(rule.id, { enabled })}
                  aria-label={`${rule.enabled ? "Disable" : "Enable"} ${rule.name}`}
                />
                <div className="min-w-0">
                  <p className="truncate font-medium">{rule.name}</p>
                  <p className="mt-0.5 truncate text-[13px] text-muted-foreground" title={rule.pattern}>
                    {rule.source === "gold"
                      ? "Plays when Gold increases"
                      : rule.source === "chat"
                        ? `Chat${rule.channel ? ` · ${rule.channel}` : ""} · Matches: ${rule.pattern || "any text"}`
                        : `Matches: ${rule.pattern || "No log text yet"}`}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {rule.cooldown ? `${rule.cooldown} s cooldown` : "No cooldown"} · {rule.volume}% volume
                    <span className="mx-1.5">·</span>
                    {rule.audioId || rule.audioData ? rule.audioName || "Local sound" : "No sound selected"}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1 sm:justify-end">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={!rule.audioId && !rule.audioData}
                    onClick={() => void playTest(rule)}
                    aria-label={`Test ${rule.name}`}
                    title="Test this sound"
                  >
                    <Play />
                    <span className="max-lg:sr-only">Test</span>
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => openEditor({ rule })}
                    aria-label={`Edit ${rule.name}`}
                  >
                    Edit
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => removeRule(rule.id)}
                    aria-label={`Remove ${rule.name}`}
                    title="Remove event"
                    className="text-muted-foreground hover:text-destructive"
                  >
                    <Trash2 />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyNote>
            No sound events yet. Right-click a line in Recent activity, Log, or Chat, or choose Add event.
          </EmptyNote>
        )}
      </Panel>

      <Stack>
        <Panel title="Playback">
          <Row
            label="Sound alerts"
            hint="Turn all Hub sound events on or off."
          >
            <Switch
              checked={settings.enabled}
              onCheckedChange={(enabled) => updateSettings({ ...settings, enabled })}
              aria-label="Enable sound alerts"
            />
          </Row>
          <Field label="Master volume" htmlFor="sound-master-volume">
            <div className="flex items-center gap-3">
              <Volume2 aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
              <input
                id="sound-master-volume"
                type="range"
                min={0}
                max={100}
                step={1}
                value={settings.volume}
                onChange={(event) => updateSettings({ ...settings, volume: Number(event.target.value) })}
                className="min-w-0 flex-1 accent-primary"
              />
              <output htmlFor="sound-master-volume" className="w-10 text-right text-sm tabular-nums">
                {settings.volume}%
              </output>
            </div>
          </Field>
          <p className="mt-2 text-[13px] leading-snug text-muted-foreground">
            If your browser blocks automatic audio, press Test on an event once.
          </p>
        </Panel>

        <Panel title="Add from activity">
          <ol className="grid list-decimal gap-2 pl-5 text-[13px] leading-snug text-muted-foreground">
            <li>Open Dashboard, Log, or Chat.</li>
            <li>Right-click the event you want, such as a gold drop line or a unique message.</li>
            <li>Choose a sound file on your computer and enter a cooldown like 1.8 seconds.</li>
          </ol>
          <p className="mt-3 text-[13px] leading-snug text-muted-foreground">
            You can also right-click Gold in General. These Hub sounds are separate from OasisBot&apos;s existing unique alarms.
          </p>
        </Panel>
      </Stack>
    </div>
  );
}

/** Right-click target for a visible event label, such as Gold in General. */
export function SoundEventTarget({
  event,
  label,
  source = "log",
  channel,
  children,
  className,
  ...props
}: ComponentProps<"span"> & {
  event: string;
  label?: string;
  source?: SoundAlertRule["source"];
  channel?: string;
}) {
  const sound = useOptionalSoundAlerts();
  return (
    <span
      {...props}
      title={props.title ?? "Right-click to choose a sound for this event"}
      className={cn("cursor-context-menu", className)}
      onContextMenu={(click) => {
        if (!sound) return;
        click.preventDefault();
        sound.openContextMenu({ message: event, label: label ?? event, source, channel }, click.clientX, click.clientY);
      }}
    >
      {children}
    </span>
  );
}

/** The dialog and the small right-click menu live above the account pages. */
export function SoundAlertOverlays() {
  const {
    settings,
    editor,
    contextTarget,
    saveRule,
    openEditor,
    closeEditor,
    closeContextMenu,
  } = useSoundAlerts();

  const source = contextTarget?.source ?? "log";
  const channel = contextTarget?.channel;
  const existing = contextTarget
    ? settings.rules.find(
        (rule) =>
          rule.source === source &&
          (source !== "chat" || !rule.channel || rule.channel === channel) &&
          (source === "gold" || matchesSoundPattern(rule.pattern, contextTarget.message)),
      )
    : undefined;

  return (
    <>
      {contextTarget && (
        <SoundContextMenu
          target={contextTarget}
          existing={existing}
          onClose={closeContextMenu}
          onChoose={(rule) => {
            if (rule) openEditor({ rule });
            else {
              const message = contextTarget.message;
              openEditor({
                source,
                channel,
                pattern: source === "gold" ? "gold" : patternFromMessage(message),
                name: contextTarget.label || message.slice(0, 80) || "New sound event",
              });
            }
          }}
        />
      )}
      {editor && (
        <SoundRuleEditor
          key={editor.rule?.id ?? "new-sound-event"}
          request={editor}
          onCancel={closeEditor}
          onSave={(rule) => {
            saveRule(rule);
            closeEditor();
          }}
        />
      )}
    </>
  );
}

function SoundContextMenu({
  target,
  existing,
  onClose,
  onChoose,
}: {
  target: SoundContextTarget;
  existing?: SoundAlertRule;
  onClose: () => void;
  onChoose: (rule?: SoundAlertRule) => void;
}) {
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    const resize = () => onClose();
    window.addEventListener("keydown", key);
    window.addEventListener("resize", resize);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("resize", resize);
    };
  }, [onClose]);

  if (typeof document === "undefined") return null;
  const left = Math.max(8, Math.min(target.x, window.innerWidth - 288));
  const top = Math.max(8, Math.min(target.y, window.innerHeight - 190));

  return createPortal(
    <div
      className="fixed inset-0 z-[70]"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onContextMenu={(event) => event.preventDefault()}
    >
      <div
        role="menu"
        aria-label="Sound alert for this event"
        style={{ left, top }}
        className="absolute w-72 rounded-lg border bg-popover p-1.5 text-popover-foreground shadow-xl"
      >
        <p className="truncate px-2.5 pt-1.5 pb-2 text-xs text-muted-foreground" title={target.message}>
          {target.label || target.message}
        </p>
        <button
          type="button"
          role="menuitem"
          onClick={() => onChoose(existing)}
          className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm outline-none hover:bg-accent focus:bg-accent"
        >
          <Music2 className="size-4 shrink-0" />
          {existing ? "Edit sound for this event" : "Choose local sound & cooldown"}
        </button>
        {existing && (
          <button
            type="button"
            role="menuitem"
            onClick={() => onChoose()}
            className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm outline-none hover:bg-accent focus:bg-accent"
          >
            <Plus className="size-4 shrink-0" />
            Add another sound
          </button>
        )}
      </div>
    </div>,
    document.body,
  );
}

function SoundRuleEditor({
  request,
  onCancel,
  onSave,
}: {
  request: SoundEditorRequest;
  onCancel: () => void;
  onSave: (rule: SoundAlertRule) => void;
}) {
  const existing = request.rule;
  const [draft, setDraft] = useState<SoundAlertRule>(() =>
    existing
      ? { ...existing, source: existing.source ?? "log" }
      : {
          id: makeSoundId(),
          name: request.name || "New sound event",
          source: request.source ?? "log",
          channel: request.channel,
          pattern: request.pattern || "",
          enabled: true,
          cooldown: 1,
          volume: 100,
          audioId: null,
          audioName: "",
        },
  );
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nameId = useId();
  const patternId = useId();
  const cooldownId = useId();
  const hasAudio = Boolean(file || draft.audioId || draft.audioData);
  const audioName = file?.name || draft.audioName;
  const isGold = draft.source === "gold";
  const isChat = draft.source === "chat";

  const patch = (next: Partial<SoundAlertRule>) => setDraft((current) => ({ ...current, ...next }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!draft.name.trim() || (!isGold && !draft.pattern.trim())) {
      setError(isGold ? "Give the Gold event a name." : "Give the event a name and some text to match.");
      return;
    }
    if (draft.enabled && !hasAudio) {
      setError("Choose a local sound file, or turn the event off until you do.");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      let audioId = draft.audioId;
      let audioData = draft.audioData;
      let audioName = draft.audioName;
      if (file) {
        audioId = makeSoundId();
        const stored = await saveSoundAudio(audioId, file);
        audioData = stored.dataUrl;
        audioName = file.name;
      }
      onSave({
        ...draft,
        name: draft.name.trim(),
        pattern: isGold ? "gold" : draft.pattern.trim(),
        audioId,
        audioName,
        audioData,
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onCancel()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{existing ? "Edit sound event" : "New sound event"}</DialogTitle>
          <DialogDescription>
            Choose a sound on this computer. The file is copied into the Hub&apos;s local storage.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-4">
          <Field label="Event name" htmlFor={nameId}>
            <Input
              id={nameId}
              value={draft.name}
              onChange={(event) => patch({ name: event.target.value })}
              placeholder="Gold drop"
              autoFocus
            />
          </Field>
          {isGold ? (
            <div className="rounded-lg border bg-secondary/40 px-3 py-2.5 text-[13px] text-muted-foreground">
              Plays when your Gold total increases. Spending Gold does not trigger it.
            </div>
          ) : (
            <Field
              label={isChat ? "Match chat text" : "Match log text"}
              htmlFor={patternId}
              hint={
                isChat
                  ? `Case-insensitive${draft.channel ? `, limited to the ${draft.channel} channel` : ", any channel"}. Use * for changing details.`
                  : "Case-insensitive. Use * for changing numbers or details; for example: Gold drop *"
              }
            >
              <Input
                id={patternId}
                value={draft.pattern}
                onChange={(event) => patch({ pattern: event.target.value })}
                placeholder={isChat ? "Unique appeared *" : "Gold drop *"}
                spellCheck={false}
              />
            </Field>
          )}

          <div className="grid gap-3 rounded-lg border bg-secondary/40 p-3">
            <div className="flex items-center gap-2">
              <Music2 aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
              <div className="min-w-0">
                <p className="text-sm font-medium">Local sound</p>
                <p className="truncate text-[13px] text-muted-foreground" title={audioName}>
                  {audioName || "No file chosen"}
                </p>
              </div>
            </div>
            <input
              type="file"
              accept="audio/*,.mp3,.wav,.ogg,.m4a,.aac,.flac"
              aria-label="Choose local sound file"
              className="w-full cursor-pointer text-xs text-muted-foreground file:mr-3 file:rounded-md file:border-0 file:bg-secondary file:px-3 file:py-2 file:text-xs file:font-medium file:text-foreground hover:file:bg-accent"
              onChange={(event) => {
                setFile(event.target.files?.[0] ?? null);
                setError(null);
                event.target.value = "";
              }}
            />
            {file && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="w-fit px-0 text-muted-foreground"
                onClick={() => setFile(null)}
              >
                Cancel new file selection
              </Button>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Cooldown (seconds)" htmlFor={cooldownId} hint="0 means no cooldown. Decimals are welcome.">
              <DecimalInput
                id={cooldownId}
                label="Cooldown in seconds"
                value={draft.cooldown}
                onChange={(cooldown) => patch({ cooldown })}
              />
            </Field>
            <Field label={`Rule volume: ${draft.volume}%`} htmlFor={`${cooldownId}-volume`}>
              <input
                id={`${cooldownId}-volume`}
                type="range"
                min={0}
                max={100}
                step={1}
                value={draft.volume}
                onChange={(event) => patch({ volume: Number(event.target.value) })}
                className="mt-2 w-full accent-primary"
              />
            </Field>
          </div>

          <Row label="Event enabled" hint="You can change this later from the events list.">
            <Switch checked={draft.enabled} onCheckedChange={(enabled) => patch({ enabled })} />
          </Row>

          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" onClick={onCancel} disabled={saving}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={
                saving ||
                !draft.name.trim() ||
                (!isGold && !draft.pattern.trim()) ||
                (draft.enabled && !hasAudio)
              }
            >
              {saving ? "Saving…" : "Save event"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function DecimalInput({
  id,
  label,
  value,
  onChange,
}: {
  id: string;
  label: string;
  value: number;
  onChange: (value: number) => void;
}) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);

  const commit = () => {
    const parsed = Number(draft);
    if (!Number.isFinite(parsed)) {
      setDraft(String(value));
      return;
    }
    const next = Math.min(SOUND_COOLDOWN_MAX, Math.max(0, parsed));
    onChange(next);
    setDraft(String(next));
  };

  return (
    <Input
      id={id}
      aria-label={label}
      type="number"
      inputMode="decimal"
      min={0}
      max={SOUND_COOLDOWN_MAX}
      step={0.1}
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          event.currentTarget.blur();
        }
      }}
    />
  );
}
