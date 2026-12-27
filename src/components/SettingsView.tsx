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
  INSIGHT_KIND_HINTS,
  INSIGHT_KIND_LABELS,
  INSIGHT_KINDS,
  ISLAND_HOLD,
  ISLAND_POSITION_LABELS,
  ISLAND_POSITIONS,
  STUCK_MINUTES,
  GOAL_LEVEL,
  type IslandPosition,
} from "@/lib/island";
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

      <Section title="Dynamic island">
        <Row
          title="Show the assistant"
          description="A small pill with the numbers that matter, and a line whenever something is worth noticing."
        >
          {(id) => (
            <Switch
              id={id}
              checked={settings.island.enabled}
              onCheckedChange={(enabled) => onChange({ island: { ...settings.island, enabled } })}
            />
          )}
        </Row>
        <Row
          title="Mode"
          description="Dynamic folds into a pill and opens by itself; notifications drop the lines in like a notification."
        >
          {() => (
            <Segmented
              label="Island mode"
              value={settings.island.mode}
              options={[
                { value: "dynamic", label: "Dynamic" },
                { value: "notifications", label: "Notifications" },
                { value: "off", label: "Off" },
              ]}
              onChange={(mode) => onChange({ island: { ...settings.island, mode } })}
            />
          )}
        </Row>
        <Row title="Position" description="Where the island sits on the window.">
          {(id) => (
            <SelectField<IslandPosition>
              id={id}
              label="Island position"
              value={settings.island.position}
              options={ISLAND_POSITIONS.map((position) => ({
                value: position,
                label: ISLAND_POSITION_LABELS[position],
              }))}
              onChange={(position) => onChange({ island: { ...settings.island, position } })}
            />
          )}
        </Row>
        <Row
          title="Where the island lives"
          description="Inside the Hub window, or in its own small always-on-top window over the desktop."
        >
          {() => (
            <Segmented
              label="Where the island lives"
              value={settings.island.surface}
              options={[
                { value: "hub", label: "In the Hub" },
                { value: "desktop", label: "On the desktop" },
              ]}
              onChange={(surface) => onChange({ island: { ...settings.island, surface } })}
            />
          )}
        </Row>
        <Row
          title="Level goal"
          description="The level you are working towards. 0 hides the goal line."
        >
          {(id) => (
            <NumberField
              id={id}
              label="Level goal"
              value={settings.island.goalLevel}
              min={GOAL_LEVEL.min}
              max={GOAL_LEVEL.max}
              onChange={(goalLevel) => onChange({ island: { ...settings.island, goalLevel } })}
            />
          )}
        </Row>
        <Row title="Time to the next level" description="An estimate from the EXP per hour.">
          {(id) => (
            <Switch
              id={id}
              checked={settings.island.eta}
              onCheckedChange={(eta) => onChange({ island: { ...settings.island, eta } })}
            />
          )}
        </Row>
        <Row
          title="EXP chart"
          description="A small line of EXP per hour over the last few minutes."
        >
          {(id) => (
            <Switch
              id={id}
              checked={settings.island.sparkline}
              onCheckedChange={(sparkline) => onChange({ island: { ...settings.island, sparkline } })}
            />
          )}
        </Row>
        <Row
          title="Buttons in the island"
          description="Start bot, Stop bot and Train here, right inside the open island."
        >
          {(id) => (
            <Switch
              id={id}
              checked={settings.island.actions}
              onCheckedChange={(actions) => onChange({ island: { ...settings.island, actions } })}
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
              value={settings.island.stuckMinutes}
              min={STUCK_MINUTES.min}
              max={STUCK_MINUTES.max}
              onChange={(stuckMinutes) => onChange({ island: { ...settings.island, stuckMinutes } })}
            />
          )}
        </Row>
        <Row
          title="Chat mentions"
          description="Tells you when a chat line names your character."
        >
          {(id) => (
            <Switch
              id={id}
              checked={settings.island.mentions}
              onCheckedChange={(mentions) => onChange({ island: { ...settings.island, mentions } })}
            />
          )}
        </Row>
        <Row title="Where it shows" description="On every page of the Hub, or only on Actions.">
          {() => (
            <Segmented
              label="Where the island shows"
              value={settings.island.scope}
              options={[
                { value: "all", label: "Every page" },
                { value: "actions", label: "Actions only" },
              ]}
              onChange={(scope) => onChange({ island: { ...settings.island, scope } })}
            />
          )}
        </Row>
        <Row
          title="Stay open for (seconds)"
          description="How long an insight keeps the island open before it folds again."
        >
          {(id) => (
            <NumberField
              id={id}
              label="Island open seconds"
              value={settings.island.hold}
              min={ISLAND_HOLD.min}
              max={ISLAND_HOLD.max}
              onChange={(hold) => onChange({ island: { ...settings.island, hold } })}
            />
          )}
        </Row>
        <Row
          title="Show the rates"
          description="EXP per hour and the rest of the session numbers inside the island."
        >
          {(id) => (
            <Switch
              id={id}
              checked={settings.island.showRates}
              onCheckedChange={(showRates) => onChange({ island: { ...settings.island, showRates } })}
            />
          )}
        </Row>
        {INSIGHT_KINDS.map((kind) => {
          const on = settings.island.kinds.includes(kind);
          return (
            <Row key={kind} title={INSIGHT_KIND_LABELS[kind]} description={INSIGHT_KIND_HINTS[kind]}>
              {(id) => (
                <Switch
                  id={id}
                  checked={on}
                  onCheckedChange={(next) => {
                    const kinds = next
                      ? INSIGHT_KINDS.filter((item) => item === kind || settings.island.kinds.includes(item))
                      : settings.island.kinds.filter((item) => item !== kind);
                    onChange({ island: { ...settings.island, kinds } });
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
