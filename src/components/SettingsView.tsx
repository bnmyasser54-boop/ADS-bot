import { useId, type ReactNode } from "react";
import { Monitor, Moon, Sun } from "lucide-react";

import { Segmented } from "@/components/Segmented";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import type { HubSettings, UpdateSettings } from "@/hooks/use-settings";
import { setTheme, useTheme } from "@/hooks/use-theme";
import {
  BOT_BASES,
  type BotBase,
  type ConnectionState,
  type DemoControls,
  type HubStatus,
} from "@/lib/bridge/types";
import { BOT_BASE_ICONS } from "@/lib/commands";
import { centerOf } from "@/lib/utils";

interface SettingsViewProps {
  settings: HubSettings;
  onChange: UpdateSettings;
  connection: ConnectionState;
  status: HubStatus | null;
  /** Present while the hub runs on demo data. */
  demo?: DemoControls;
  onManageConnection: () => void;
}

export function SettingsView({
  settings,
  onChange,
  connection,
  status,
  demo,
  onManageConnection,
}: SettingsViewProps) {
  const { preference } = useTheme();
  const demoReady = connection === "connected" && status !== null;

  return (
    <div className="mx-auto grid max-w-3xl gap-4 pb-2">
      <p className="px-1 text-muted-foreground">
        These only affect the hub. OasisBot&apos;s own settings stay as they are.
      </p>

      <Section title="Bridge">
        <Row
          title={settings.source === "demo" ? "Demo data" : settings.bridgeUrl}
          description={
            settings.source === "demo"
              ? "A simulated bot. Switch to a live bridge once the plugin is running."
              : "The live bridge this hub talks to."
          }
        >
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

      {demo && (
        <Section title="Demo data">
          <Row
            title="Bot base"
            description={
              status?.running ? "Stop the bot to change it." : "What the simulated bot does."
            }
          >
            {(id) => (
              <Select
                value={status?.botBase}
                onValueChange={(next) => demo.setBotBase(next as BotBase)}
                disabled={!demoReady || status?.running}
              >
                <SelectTrigger id={id} className="w-36">
                  <SelectValue placeholder="–" />
                </SelectTrigger>
                <SelectContent position="popper" align="end">
                  {BOT_BASES.map((base) => {
                    const Icon = BOT_BASE_ICONS[base];
                    return (
                      <SelectItem key={base} value={base}>
                        <Icon />
                        {base}
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            )}
          </Row>
          <Row title="Character in game" description="Off shows the hub before a character logs in.">
            {(id) => (
              <Switch
                id={id}
                checked={status?.character != null}
                onCheckedChange={demo.setInGame}
                disabled={!demoReady}
              />
            )}
          </Row>
          <Row title="Server online">
            {(id) => (
              <Switch
                id={id}
                checked={status?.server.online ?? false}
                onCheckedChange={demo.setServerOnline}
                disabled={!demoReady}
              />
            )}
          </Row>
        </Section>
      )}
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
