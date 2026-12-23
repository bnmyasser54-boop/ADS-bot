import type { ReactNode } from "react";

import { StatusDot, type DotTone } from "@/components/StatusDot";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import type { ConnectionState, HubStatus } from "@/lib/bridge/types";
import { BOT_BASE_ICONS } from "@/lib/commands";
import { cn } from "@/lib/utils";

interface StatusCardsProps {
  connection: ConnectionState;
  status: HubStatus | null;
  /** Demo data is labelled so nobody mistakes it for a real session. */
  isDemo: boolean;
  onManageConnection: () => void;
}

const CONNECTION: Record<ConnectionState, { label: string; tone: DotTone }> = {
  connected: { label: "Connected", tone: "live" },
  connecting: { label: "Connecting", tone: "waiting" },
  disconnected: { label: "Disconnected", tone: "off" },
};

export function StatusCards({ connection, status, isDemo, onManageConnection }: StatusCardsProps) {
  // Keep the last known values on screen, but don't let them pass for live ones.
  const stale = connection !== "connected";
  const BaseIcon = status && BOT_BASE_ICONS[status.botBase];
  const online = !stale && status?.server.online;

  return (
    <div className="grid gap-3 lg:gap-4 @min-[34rem]/main:grid-cols-2 @min-[43rem]/main:grid-cols-1">
      <Card className="gap-3 px-4 lg:px-5">
        <dl
          className={cn(
            "flex items-start justify-between gap-4 transition-opacity",
            stale && "opacity-55",
          )}
        >
          <Field label="Profile">
            <span className="type-display block truncate text-lg font-semibold">
              {status?.profile ?? "–"}
            </span>
          </Field>
          <Field label="Bot base" className="shrink-0">
            {status && BaseIcon ? (
              <Badge variant="place" className="mt-0.5">
                <BaseIcon />
                {status.botBase}
              </Badge>
            ) : (
              "–"
            )}
          </Field>
        </dl>
        <Separator />
        <p className={cn("truncate transition-opacity", stale && "opacity-55")}>
          {status?.character ? (
            <>
              <span className="font-medium">{status.character.name}</span>
              <span className="text-muted-foreground">
                {` level ${status.character.level}, ${status.character.region}`}
              </span>
            </>
          ) : (
            <span className="text-muted-foreground">No character in game</span>
          )}
        </p>
      </Card>

      <Card className="justify-center gap-3 px-4 lg:px-5">
        <div className="flex items-center justify-between gap-3">
          <p className="min-w-0 truncate">
            <span className="text-muted-foreground">Server: </span>
            <span className="font-medium">{status?.server.name ?? "–"}</span>
          </p>
          <Badge variant={online ? "live" : stale ? "outline" : "alert"}>
            {stale ? "Unknown" : online ? "Online" : "Offline"}
          </Badge>
        </div>
        <Separator />
        <div className="flex items-center justify-between gap-3">
          <p className="flex min-w-0 items-center gap-2.5">
            <StatusDot tone={CONNECTION[connection].tone} />
            <span className="truncate font-medium">{CONNECTION[connection].label}</span>
            {isDemo && <Badge variant="outline">Demo</Badge>}
          </p>
          <Button
            variant="ghost"
            size="sm"
            className="-my-1 -mr-3"
            onClick={onManageConnection}
            aria-label="Manage bridge connection"
          >
            Manage
          </Button>
        </div>
      </Card>
    </div>
  );
}

function Field({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("min-w-0", className)}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1">{children}</dd>
    </div>
  );
}
