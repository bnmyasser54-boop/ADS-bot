import {
  useEffect,
  useId,
  useState,
  type ComponentProps,
  type FormEvent,
} from "react";
import { createPortal } from "react-dom";
import { Music2, Play, Plus, Trash2, Volume2 } from "lucide-react";

import { Field, Panel, Row, Stack } from "@/components/fields";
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
  BUILTIN_SOUNDS,
  createPresetRule,
  DEFAULT_SOUND_PRESETS,
  getSoundPreset,
  hasSound,
  inferSoundPreset,
  isGoldSoundRule,
  makeSoundId,
  patternFromMessage,
  registerSoundAudio,
  ruleMatchesChat,
  ruleMatchesLog,
  saveSoundAudio,
  SOUND_COOLDOWN_MAX,
  SOUND_GROUPS,
  SOUND_PAGE_PRESETS,
  SOUND_PRESETS,
  soundLabel,
  type SoundAlertRule,
} from "@/lib/sound-alerts";
import { cn } from "@/lib/utils";

/** A local, Hub-side sound page. It does not depend on the bot being online. */
export function SoundAlertsView() {
  const { settings, applyPreset } = useSoundAlerts();
  const [presetPickerOpen, setPresetPickerOpen] = useState(false);
  const onCount = settings.rules.filter((rule) => rule.enabled && hasSound(rule)).length;

  const groups = [
    ...SOUND_GROUPS.map((group) => ({
      group,
      rules: settings.rules.filter((rule) => getSoundPreset(rule.preset)?.group === group),
    })),
    {
      group: "Custom",
      rules: settings.rules.filter((rule) => rule.preset === "custom"),
    },
  ].filter((section) => section.rules.length > 0);

  return (
    <>
      <div className="grid items-start gap-3 lg:gap-4 @min-[46rem]/main:grid-cols-[minmax(0,1fr)_19rem]">
        <Stack>
          <Panel
            title="Quick presets"
            note="One press decides which events are on. Every event keeps its own sound and volume."
          >
            <div className="flex flex-wrap gap-2">
              {SOUND_PAGE_PRESETS.map((preset) => (
                <Button
                  key={preset.id}
                  type="button"
                  size="sm"
                  variant="secondary"
                  title={preset.description}
                  onClick={() => applyPreset(preset.id)}
                >
                  {preset.name}
                </Button>
              ))}
            </div>
            <p className="mt-3 text-[13px] text-muted-foreground">
              {onCount} of {settings.rules.length} events are on.
            </p>
          </Panel>

          {groups.map(({ group, rules }) => (
            <Panel
              key={group}
              title={group}
              action={
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => setPresetPickerOpen(true)}
                >
                  <Plus />
                  Add event
                </Button>
              }
            >
              <ul className="divide-y">
                {rules.map((rule) => (
                  <SoundRuleRow key={rule.id} rule={rule} />
                ))}
              </ul>
            </Panel>
          ))}
        </Stack>

        <Stack>
          <Panel title="How it works">
            <ol className="grid list-decimal gap-2 pl-5 text-[13px] leading-snug text-muted-foreground">
              <li>Turn an event on with its switch. Every event already has a built-in tone.</li>
              <li>Press the sound button to pick another built-in tone, or a file from your computer.</li>
              <li>Test plays the sound now. The volume bar and cooldown belong to that event alone.</li>
            </ol>
            <p className="mt-3 text-[13px] leading-snug text-muted-foreground">
              Right-click Gold, a log line or a chat message to give it a sound of its own.
            </p>
            <p className="mt-3 text-[13px] leading-snug text-muted-foreground">
              These Hub sounds are separate from OasisBot&apos;s own per-character sounds in General.
            </p>
          </Panel>
        </Stack>
      </div>

      <PresetPicker open={presetPickerOpen} onClose={() => setPresetPickerOpen(false)} />
    </>
  );
}

function SoundRuleRow({ rule }: { rule: SoundAlertRule }) {
  const { patchRule, removeRule, openEditor, playTest } = useSoundAlerts();
  const volumeId = useId();
  const preset = getSoundPreset(rule.preset);
  const isDefault = DEFAULT_SOUND_PRESETS.includes(rule.preset as (typeof DEFAULT_SOUND_PRESETS)[number]);
  const sound = hasSound(rule);
  const label = soundLabel(rule);

  return (
    <li className="grid gap-3 py-4 first:pt-1 last:pb-1">
      <div className="flex items-start gap-3">
        <Switch
          checked={rule.enabled}
          onCheckedChange={(enabled) => patchRule(rule.id, { enabled })}
          aria-label={`${rule.enabled ? "Turn off" : "Turn on"} ${rule.name}`}
          className="mt-1 shrink-0"
        />
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{rule.name}</p>
          <p className="mt-0.5 text-[13px] leading-snug text-muted-foreground">
            {preset?.description ?? "Custom event from an activity you right-clicked."}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={!sound}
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
            aria-label={`Sound settings for ${rule.name}`}
          >
            <Music2 />
            <span className="max-lg:sr-only">Sound</span>
          </Button>
          {!isDefault && (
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
          )}
        </div>
      </div>

      <div className="flex items-center gap-3 pl-10">
        <Volume2 aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        <input
          id={volumeId}
          type="range"
          min={0}
          max={100}
          step={1}
          value={rule.volume}
          onChange={(event) => patchRule(rule.id, { volume: Number(event.target.value) })}
          className="min-w-0 flex-1 accent-primary"
          aria-label={`${rule.name} volume`}
        />
        <output htmlFor={volumeId} className="w-10 text-right text-sm tabular-nums">
          {rule.volume}%
        </output>
      </div>
      <p className="pl-10 text-xs text-muted-foreground">
        {rule.cooldown ? `${rule.cooldown} s cooldown` : "No cooldown"}
        <span className="mx-1.5">·</span>
        {label || "No sound chosen yet"}
      </p>
    </li>
  );
}

function PresetPicker({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { settings, openEditor } = useSoundAlerts();
  const available = SOUND_PRESETS.filter((preset) => !settings.rules.some((rule) => rule.preset === preset.id));

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-h-[88dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Add a sound event</DialogTitle>
          <DialogDescription>
            Pick an event. It comes with a built-in tone; you can change the sound, volume and
            cooldown next.
          </DialogDescription>
        </DialogHeader>
        {available.length ? (
          <div className="grid gap-4">
            {SOUND_GROUPS.map((group) => {
              const list = available.filter((preset) => preset.group === group);
              if (!list.length) return null;
              return (
                <section key={group} className="grid gap-2">
                  <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                    {group}
                  </h3>
                  {list.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        onClose();
                        openEditor({ preset: preset.id });
                      }}
                      className="rounded-lg border px-3.5 py-3 text-left outline-none transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50"
                    >
                      <span className="block text-sm font-medium">{preset.name}</span>
                      <span className="mt-1 block text-[13px] text-muted-foreground">
                        {preset.description}
                      </span>
                    </button>
                  ))}
                </section>
              );
            })}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            All ready-made events are already on this page.
          </p>
        )}
      </DialogContent>
    </Dialog>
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
    ? settings.rules.find((rule) => {
        if (source === "gold") return isGoldSoundRule(rule);
        if (source === "chat") {
          return (
            ruleMatchesChat(rule, contextTarget.message, channel ?? "") ||
            ruleMatchesChat(rule, `${contextTarget.label ?? ""}: ${contextTarget.message}`, channel ?? "")
          );
        }
        return ruleMatchesLog(rule, contextTarget.message);
      })
    : undefined;
  const inferred = contextTarget
    ? inferSoundPreset(source, channel, contextTarget.message)
    : "custom";

  return (
    <>
      {contextTarget && (
        <SoundContextMenu
          target={contextTarget}
          existing={existing}
          preset={inferred}
          onClose={closeContextMenu}
          onChoose={() => {
            if (existing) {
              openEditor({ rule: existing });
            } else if (inferred !== "custom") {
              openEditor({ preset: inferred });
            } else {
              const message = contextTarget.message;
              openEditor({
                source,
                channel,
                pattern: patternFromMessage(message),
                name: contextTarget.label || message.slice(0, 80) || "Custom event",
              });
            }
          }}
        />
      )}
      {editor && (
        <SoundRuleEditor
          key={editor.rule?.id ?? editor.preset ?? "new-sound-event"}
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
  preset,
  onClose,
  onChoose,
}: {
  target: SoundContextTarget;
  existing?: SoundAlertRule;
  preset: ReturnType<typeof inferSoundPreset>;
  onClose: () => void;
  onChoose: () => void;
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
  const presetName = getSoundPreset(preset)?.name;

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
          onClick={onChoose}
          className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm outline-none hover:bg-accent focus:bg-accent"
        >
          <Music2 className="size-4 shrink-0" />
          {existing
            ? "Edit sound for this event"
            : presetName
              ? `Add ${presetName} sound`
              : "Choose a sound & cooldown"}
        </button>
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
  const { playTest } = useSoundAlerts();
  const existing = request.rule;
  const [draft, setDraft] = useState<SoundAlertRule>(() => {
    if (existing) return { ...existing };
    if (request.preset) return createPresetRule(request.preset);
    return {
      id: makeSoundId(),
      preset: "custom",
      name: request.name || "Custom event",
      source: request.source ?? "log",
      channel: request.channel,
      pattern: request.pattern || "",
      enabled: false,
      cooldown: 1,
      volume: 100,
      audioId: null,
      audioName: "",
      builtin: null,
    };
  });
  const [file, setFile] = useState<File | null>(null);
  const [mode, setMode] = useState<"builtin" | "file">(() =>
    existing && (existing.audioId || existing.audioData) ? "file" : "builtin",
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nameId = useId();
  const cooldownId = useId();
  const volumeId = useId();
  const hasAudio = Boolean(file || draft.audioId || draft.audioData || draft.builtin);
  const preset = getSoundPreset(draft.preset);
  const isCustom = draft.preset === "custom";

  const patch = (next: Partial<SoundAlertRule>) => setDraft((current) => ({ ...current, ...next }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!draft.name.trim() || (isCustom && !draft.pattern.trim())) {
      setError(isCustom ? "Give the event a name." : "Choose an event preset.");
      return;
    }
    if (draft.enabled && !hasAudio) {
      setError("Choose a sound, or turn the event off until you do.");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      let audioId = draft.audioId;
      let audioData = draft.audioData;
      let audioName = draft.audioName;
      let builtin = draft.builtin ?? null;
      if (mode === "builtin") {
        audioId = null;
        audioData = undefined;
        audioName = "";
        builtin = draft.builtin ?? "chime";
      } else if (file) {
        audioId = makeSoundId();
        // Keep a session URL as well as the persistent copy. Playback does not
        // have to wait for IndexedDB after the user chooses the file.
        registerSoundAudio(audioId, file);
        const stored = await saveSoundAudio(audioId, file);
        audioData = stored.dataUrl;
        audioName = file.name;
        builtin = null;
      }
      onSave({
        ...draft,
        name: preset?.name ?? draft.name.trim(),
        audioId,
        audioName,
        audioData,
        builtin,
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
          <DialogTitle>{existing ? "Edit sound event" : preset ? `Add ${preset.name}` : "Add custom event"}</DialogTitle>
          <DialogDescription>
            Pick one of the Hub&apos;s tones, or a sound file on this computer. A file is copied into
            the Hub&apos;s local storage.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-4">
          {preset ? (
            <div className="rounded-lg border bg-secondary/40 px-3 py-2.5">
              <p className="text-sm font-medium">{preset.name}</p>
              <p className="mt-1 text-[13px] text-muted-foreground">{preset.description}</p>
            </div>
          ) : (
            <>
              <Field label="Event name" htmlFor={nameId}>
                <Input
                  id={nameId}
                  value={draft.name}
                  onChange={(event) => patch({ name: event.target.value })}
                  placeholder="My sound event"
                  autoFocus
                />
              </Field>
              <p className="text-[13px] text-muted-foreground">
                This event uses the activity you right-clicked. There is no pattern to type.
              </p>
            </>
          )}

          <div className="grid gap-3 rounded-lg border bg-secondary/40 p-3">
            <div className="flex items-center gap-2">
              <Music2 aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
              <p className="text-sm font-medium">Sound</p>
              <div className="ml-auto flex gap-1 rounded-md bg-secondary p-0.5">
                {(
                  [
                    ["builtin", "Built-in"],
                    ["file", "My file"],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setMode(value)}
                    className={cn(
                      "rounded px-2.5 py-1 text-xs font-medium transition-colors",
                      mode === value
                        ? "bg-background text-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {mode === "builtin" ? (
              <div className="grid gap-2 sm:grid-cols-2">
                {BUILTIN_SOUNDS.map((sound) => (
                  <button
                    key={sound.id}
                    type="button"
                    onClick={() => {
                      patch({ builtin: sound.id, audioId: null, audioData: undefined, audioName: "" });
                      void playTest({
                        ...draft,
                        enabled: true,
                        audioId: null,
                        audioData: undefined,
                        builtin: sound.id,
                      });
                    }}
                    className={cn(
                      "flex items-center gap-2 rounded-lg border px-3 py-2 text-left outline-none transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50",
                      draft.builtin === sound.id && "border-primary bg-primary/10",
                    )}
                  >
                    <Play className="size-4 shrink-0" />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium">{sound.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {sound.description}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <>
                <p className="truncate text-[13px] text-muted-foreground" title={draft.audioName}>
                  {file?.name || draft.audioName || "No file chosen"}
                </p>
                <input
                  type="file"
                  accept="audio/*,.mp3,.wav,.ogg,.m4a,.aac,.flac"
                  aria-label="Choose local sound file"
                  className="w-full cursor-pointer text-xs text-muted-foreground file:mr-3 file:rounded-md file:border-0 file:bg-secondary file:px-3 file:py-2 file:text-xs file:font-medium file:text-foreground hover:file:bg-accent"
                  onChange={(event) => {
                    const selected = event.target.files?.[0] ?? null;
                    setFile(selected);
                    setError(null);
                    // Choosing a file is also the natural way to turn on a new,
                    // previously empty event. An existing disabled rule stays off.
                    if (selected && !draft.enabled && !draft.audioId && !draft.audioData) {
                      patch({ enabled: true });
                    }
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
              </>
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
            <Field label={`Volume: ${draft.volume}%`} htmlFor={volumeId}>
              <input
                id={volumeId}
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
            <Switch
              checked={draft.enabled}
              onCheckedChange={(enabled) => patch({ enabled })}
              aria-label="Enable this sound event"
            />
          </Row>

          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" onClick={onCancel} disabled={saving}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={saving || !draft.name.trim() || (isCustom && !draft.pattern.trim()) || (draft.enabled && !hasAudio)}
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
