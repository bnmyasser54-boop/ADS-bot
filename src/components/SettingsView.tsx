import { useId, type ReactNode } from "react";
import { Monitor, Moon, Sun } from "lucide-react";

import { NumberField, SelectField } from "@/components/fields";
import { Segmented } from "@/components/Segmented";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { GAME_VIEW, MAP_RATE, type HubSettings, type UpdateSettings } from "@/hooks/use-settings";
import { setTheme, useTheme } from "@/hooks/use-theme";
import {
  ASSISTANT_HOTKEYS,
  ASSISTANT_HOTKEY_LABELS,
  GOAL_LEVEL,
  INSIGHT_KIND_HINTS,
  INSIGHT_KIND_LABELS,
  INSIGHT_KINDS,
  STUCK_MINUTES,
  type AssistantHotkey,
} from "@/lib/assistant";
import { centerOf } from "@/lib/utils";

interface SettingsViewProps {
  settings: HubSettings;
  onChange: UpdateSettings;
  onManageConnection: () => void;
}

export function SettingsView({ settings, onChange, onManageConnection }: SettingsViewProps) {
  const { preference } = useTheme();

  return (
    <div className="mx-auto grid max-w-3xl gap-4 pb-2">
      <p className="px-1 text-muted-foreground">
        These only affect the hub. OasisBot&apos;s own settings stay as they are.
      </p>

      <Section title="Bridge">
        <Row title={settings.bridgeUrl} description="Where this account's bot listens.">
          {() => (
            <Button variant="outline" onClick={onManageConnection}>
              Change
            </Button>
          )}
        </Row>
      </Section>

      <Section title="Appearance">
        <Row title="Theme">
          {() => (
            <Segmented
              label="Theme"
              value={preference}
              options={[
                { value: "dark", label: "Dark", icon: Moon },
                { value: "light", label: "Light", icon: Sun },
                { value: "system", label: "System", icon: Monitor },
              ]}
              onChange={(next, element) => setTheme(next, centerOf(element))}
            />
          )}
        </Row>
        <Row
          title="Map frames per second"
          description="For the Dashboard and Map pages. Higher is smoother and uses more CPU."
        >
          {(id) => (
            <NumberField
              id={id}
              label="Map frames per second"
              value={settings.mapRate}
              min={MAP_RATE.min}
              max={MAP_RATE.max}
              onChange={(mapRate) => onChange({ mapRate })}
            />
          )}
        </Row>
        <Row
          title="Animate the training map"
          description="Turn this off to save CPU while the game is open."
        >
          {(id) => (
            <Switch
              id={id}
              checked={settings.animateMap}
              onCheckedChange={(animateMap) => onChange({ animateMap })}
            />
          )}
        </Row>
      </Section>

      <Section title="Game view">
        <Row
          title="Native-size view"
          description="Keep the entered frame size. The Hub resizes around it when the screen allows; if it cannot fit, use scrolling instead of cropping. Turn this off to fill the Hub instead."
        >
          {(id) => (
            <Switch
              id={id}
              checked={settings.nativeGameView}
              onCheckedChange={(nativeGameView) => onChange({ nativeGameView })}
            />
          )}
        </Row>
        {settings.nativeGameView && (
          <>
            <Row
              title="Frame width"
              description="Embedded frame width in Hub pixels. This does not change Silkroad's Option/Video resolution."
            >
              {(id) => (
                <NumberField
                  id={id}
                  label="Frame width"
                  value={settings.gameViewWidth}
                  min={GAME_VIEW.min}
                  max={GAME_VIEW.max}
                  onChange={(gameViewWidth) => onChange({ gameViewWidth })}
                />
              )}
            </Row>
            <Row
              title="Frame height"
              description="Use the same height as the game's own client for an uncropped view."
            >
              {(id) => (
                <NumberField
                  id={id}
                  label="Frame height"
                  value={settings.gameViewHeight}
                  min={GAME_VIEW.min}
                  max={GAME_VIEW.max}
                  onChange={(gameViewHeight) => onChange({ gameViewHeight })}
                />
              )}
            </Row>
          </>
        )}
      </Section>

      <Section title="Assistant">
        <Row
          title="Show the assistant"
          description="One shortcut opens a palette with quick actions, every page and the notes it noticed."
        >
          {(id) => (
            <Switch
              id={id}
              checked={settings.assistant.enabled}
              onCheckedChange={(enabled) => onChange({ assistant: { ...settings.assistant, enabled } })}
            />
          )}
        </Row>
        <Row title="Shortcut" description="The keys that open the assistant from anywhere in the Hub.">
          {(id) => (
            <SelectField<AssistantHotkey>
              id={id}
              label="Assistant shortcut"
              value={settings.assistant.hotkey}
              options={ASSISTANT_HOTKEYS.map((hotkey) => ({
                value: hotkey,
                label: ASSISTANT_HOTKEY_LABELS[hotkey],
              }))}
              onChange={(hotkey) => onChange({ assistant: { ...settings.assistant, hotkey } })}
            />
          )}
        </Row>
        <Row
          title="Announce notes"
          description="A small notification drops in for each new note: a level, a death, a unique, a better spot."
        >
          {(id) => (
            <Switch
              id={id}
              checked={settings.assistant.announce}
              onCheckedChange={(announce) => onChange({ assistant: { ...settings.assistant, announce } })}
            />
          )}
        </Row>
        <Row title="Show the rates" description="EXP per hour, gold, kills and the session time at the top of the palette.">
          {(id) => (
            <Switch
              id={id}
              checked={settings.assistant.showRates}
              onCheckedChange={(showRates) => onChange({ assistant: { ...settings.assistant, showRates } })}
            />
          )}
        </Row>
        <Row title="Time to the next level" description="An estimate from the EXP per hour.">
          {(id) => (
            <Switch
              id={id}
              checked={settings.assistant.eta}
              onCheckedChange={(eta) => onChange({ assistant: { ...settings.assistant, eta } })}
            />
          )}
        </Row>
        <Row title="EXP chart" description="A small line of EXP per hour over the last few minutes.">
          {(id) => (
            <Switch
              id={id}
              checked={settings.assistant.sparkline}
              onCheckedChange={(sparkline) => onChange({ assistant: { ...settings.assistant, sparkline } })}
            />
          )}
        </Row>
        <Row title="Level goal" description="The level you are working towards. 0 hides the goal line.">
          {(id) => (
            <NumberField
              id={id}
              label="Level goal"
              value={settings.assistant.goalLevel}
              min={GOAL_LEVEL.min}
              max={GOAL_LEVEL.max}
              onChange={(goalLevel) => onChange({ assistant: { ...settings.assistant, goalLevel } })}
            />
          )}
        </Row>
        <Row
          title="Stuck watch (minutes)"
          description="Warns when the bot runs but nothing dies for this long."
        >
          {(id) => (
            <NumberField
              id={id}
              label="Stuck watch minutes"
              value={settings.assistant.stuckMinutes}
              min={STUCK_MINUTES.min}
              max={STUCK_MINUTES.max}
              onChange={(stuckMinutes) => onChange({ assistant: { ...settings.assistant, stuckMinutes } })}
            />
          )}
        </Row>
        <Row title="Chat mentions" description="Tells you when a chat line names your character.">
          {(id) => (
            <Switch
              id={id}
              checked={settings.assistant.mentions}
              onCheckedChange={(mentions) => onChange({ assistant: { ...settings.assistant, mentions } })}
            />
          )}
        </Row>
        {INSIGHT_KINDS.map((kind) => {
          const on = settings.assistant.kinds.includes(kind);
          return (
            <Row key={kind} title={INSIGHT_KIND_LABELS[kind]} description={INSIGHT_KIND_HINTS[kind]}>
              {(id) => (
                <Switch
                  id={id}
                  checked={on}
                  onCheckedChange={(next) => {
                    const kinds = next
                      ? INSIGHT_KINDS.filter((item) => item === kind || settings.assistant.kinds.includes(item))
                      : settings.assistant.kinds.filter((item) => item !== kind);
                    onChange({ assistant: { ...settings.assistant, kinds } });
                  }}
                />
              )}
            </Row>
          );
        })}
      </Section>

      <Section title="Commands">
        <Row title="Ask before stopping" description="Shows a confirmation when you press Stop bot.">
          {(id) => (
            <Switch
              id={id}
              checked={settings.confirmStop}
              onCheckedChange={(confirmStop) => onChange({ confirmStop })}
            />
          )}
        </Row>
        <Row
          title="Notify when a command finishes"
          description="Failed commands always notify you."
        >
          {(id) => (
            <Switch
              id={id}
              checked={settings.successToasts}
              onCheckedChange={(successToasts) => onChange({ successToasts })}
            />
          )}
        </Row>
      </Section>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card className="dunes:veiled gap-0 py-0">
      <CardTitle className="px-4 pt-4 pb-1 lg:px-5">{title}</CardTitle>
      <div className="divide-y px-4 lg:px-5">{children}</div>
    </Card>
  );
}

function Row({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  /** Receives the id the row's label points at. */
  children: (id: string) => ReactNode;
}) {
  const id = useId();

  return (
    <div className="flex min-h-16 flex-wrap items-center justify-between gap-x-6 gap-y-3 py-3">
      <div className="min-w-0 flex-1 basis-56">
        <label htmlFor={id} className="font-medium wrap-anywhere">
          {title}
        </label>
        {description && <p className="text-[13px] text-muted-foreground">{description}</p>}
      </div>
      {children(id)}
    </div>
  );
}
