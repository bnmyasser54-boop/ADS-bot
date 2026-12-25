import { useId, type ReactNode } from "react";
import { Monitor, Moon, Sun } from "lucide-react";

import { NumberField } from "@/components/fields";
import { Segmented } from "@/components/Segmented";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { GAME_VIEW, MAP_RATE, type HubSettings, type UpdateSettings } from "@/hooks/use-settings";
import { setTheme, useTheme } from "@/hooks/use-theme";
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
