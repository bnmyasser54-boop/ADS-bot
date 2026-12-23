import type { ReactNode } from "react";
import { motion } from "motion/react";

import { ActionButtons } from "@/components/ActionButtons";
import { BotStatus } from "@/components/BotStatus";
import { RecentActivity } from "@/components/RecentActivity";
import { StatusCards } from "@/components/StatusCards";
import { TrainingMap } from "@/components/TrainingMap";
import { Card } from "@/components/ui/card";
import type { Entity } from "@/lib/bridge/data";
import type { Pictures } from "@/lib/bridge/pictures";
import type { BotCommand, ConnectionState, HubStatus, LogEntry } from "@/lib/bridge/types";
import { cn } from "@/lib/utils";

interface HubDashboardProps {
  connection: ConnectionState;
  /** Why the last connection attempt failed. */
  error?: string;
  status: HubStatus | null;
  logs: LogEntry[];
  pending: BotCommand[];
  pictures: Pictures;
  animateMap: boolean;
  mapRate: number;
  onRun: (command: BotCommand) => void;
  onConnect: () => void;
  onManageConnection: () => void;
  onOpenLogs: () => void;
}

const NOBODY: Entity[] = [];

export function HubDashboard({
  connection,
  error,
  status,
  logs,
  pending,
  pictures,
  animateMap,
  mapRate,
  onRun,
  onConnect,
  onManageConnection,
  onOpenLogs,
}: HubDashboardProps) {
  // Without a live connection the map is just sand.
  const live = connection === "connected" ? status : null;

  return (
    <div className="grid gap-3 lg:gap-4 @min-[43rem]/main:h-full @min-[43rem]/main:min-h-[30rem] @min-[43rem]/main:grid-cols-[minmax(0,1fr)_17.5rem] @min-[58rem]/main:grid-cols-[minmax(0,1fr)_19rem] @min-[74rem]/main:grid-cols-[minmax(0,1fr)_24rem]">
      <Rise className="flex min-h-0">
        <Card className="@container w-full gap-0 overflow-hidden py-0">
          <section
            aria-label="Bot status"
            className="relative min-h-80 flex-1 overflow-hidden border-b bg-(image:--map-ground) @min-[43rem]/main:min-h-56"
          >
            <TrainingMap
              online={live !== null}
              character={live?.character ?? null}
              trainingArea={live?.trainingArea ?? null}
              entities={live?.entities ?? NOBODY}
              pictures={pictures}
              running={live?.running ?? false}
              buffing={live?.activity === "Buffing"}
              animate={animateMap}
              rate={mapRate}
            />
            <BotStatus
              connection={connection}
              error={error}
              status={status}
              onConnect={onConnect}
            />
          </section>
          <ActionButtons
            connection={connection}
            status={status}
            pending={pending}
            onRun={onRun}
            className="p-3 @xl:p-4"
          />
        </Card>
      </Rise>

      <Rise delay={0.07} className="flex min-h-0 flex-col gap-3 lg:gap-4">
        <StatusCards
          connection={connection}
          status={status}
          onManageConnection={onManageConnection}
        />
        <RecentActivity logs={logs} onOpenLogs={onOpenLogs} className="min-h-0 flex-1" />
      </Rise>
    </div>
  );
}

function Rise({
  delay = 0,
  className,
  children,
}: {
  delay?: number;
  className?: string;
  children: ReactNode;
}) {
  return (
    <motion.div
      className={cn("min-w-0", className)}
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 260, damping: 30, delay }}
    >
      {children}
    </motion.div>
  );
}
