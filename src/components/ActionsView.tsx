import { useState, type ReactNode } from "react";
import { Check, Gamepad2, ScrollText, X } from "lucide-react";

import { CommandButton } from "@/components/CommandButton";
import { GamePanel } from "@/components/GamePanel";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import type { CommandRun } from "@/hooks/use-bridge";
import type { ClientState } from "@/lib/bridge/data";
import {
  BOT_COMMANDS,
  type BotCommand,
  type ConnectionState,
  type HubStatus,
} from "@/lib/bridge/types";
import { COMMANDS, getAvailability } from "@/lib/commands";
import { formatClock } from "@/lib/format";
import { cn } from "@/lib/utils";

interface ActionsViewProps {
  connection: ConnectionState;
  status: HubStatus | null;
  pending: BotCommand[];
  lastRuns: Partial<Record<BotCommand, CommandRun>>;
  onRun: (command: BotCommand) => void;
  client: ClientState | null;
  suspended: boolean;
  nativeGameView: boolean;
  gameViewWidth: number;
  gameViewHeight: number;
}

const VARIANTS = {
  start: "default",
  stop: "destructive",
  here: "combo",
  area: "secondary",
  buff: "secondary",
  show: "secondary",
} as const;

/** The game is the main page; the old command reference remains one click away. */
export function ActionsView(props: ActionsViewProps) {
  const [tab, setTab] = useState<"game" | "commands">("game");
  return (
    <div className={cn("mx-auto max-w-7xl", tab === "game" ? "flex h-full min-h-0 flex-col gap-3" : "")}>
      <div className="flex shrink-0 gap-2 px-1">
        <Button size="sm" variant={tab === "game" ? "secondary" : "ghost"} onClick={() => setTab("game")}>
          <Gamepad2 /> Game
        </Button>
        <Button size="sm" variant={tab === "commands" ? "secondary" : "ghost"} onClick={() => setTab("commands")}>
          <ScrollText /> Commands
        </Button>
      </div>
      {tab === "game" ? (
        <GamePanel
          client={props.client}
          suspended={props.suspended}
          nativeView={props.nativeGameView}
          nativeWidth={props.gameViewWidth}
          nativeHeight={props.gameViewHeight}
        />
      ) : (
        <CommandList {...props} />
      )}
    </div>
  );
}

/** Every command in full: what it does and how to trigger it from inside the game. */
function CommandList({ connection, status, pending, lastRuns, onRun }: ActionsViewProps) {
  return (
    <div className="mx-auto grid max-w-7xl gap-4">
      <p className="max-w-[62ch] px-1 text-muted-foreground">
        These also work from inside the game. Type the command in chat or use the emote, as long as
        the Command Center plugin is enabled.
      </p>

      {/* One shared grid on wide windows, so the columns line up across rows. */}
      <Card className="dunes:veiled gap-0 py-0 @min-[60rem]/main:grid @min-[60rem]/main:grid-cols-[minmax(0,1fr)_repeat(4,auto)] @min-[60rem]/main:gap-x-10">
        <div
          aria-hidden="true"
          className="hidden border-b px-5 py-3 text-xs text-muted-foreground @min-[60rem]/main:col-span-full @min-[60rem]/main:grid @min-[60rem]/main:grid-cols-subgrid"
        >
          <span>Command</span>
          <span>In chat</span>
          <span>Emote</span>
          <span>Last run</span>
        </div>
        <ul className="divide-y @min-[60rem]/main:col-span-full @min-[60rem]/main:grid @min-[60rem]/main:grid-cols-subgrid">
          {BOT_COMMANDS.map((command) => {
            const { label, description, chat, emotes } = COMMANDS[command];
            return (
              <li
                key={command}
                className="grid items-center gap-x-6 gap-y-3 px-4 py-4 @min-[36rem]/main:grid-cols-[minmax(0,1fr)_auto] @min-[60rem]/main:col-span-full @min-[60rem]/main:grid-cols-subgrid @min-[60rem]/main:gap-x-10 @min-[60rem]/main:px-5"
              >
                <div>
                  <h2 className="text-[15px] font-semibold">{label}</h2>
                  <p className="mt-0.5 max-w-[60ch] text-pretty text-muted-foreground">
                    {description}
                  </p>
                </div>
                <dl className="flex flex-wrap items-center gap-x-6 gap-y-2 @min-[60rem]/main:contents">
                  <Fact label="Chat">
                    <code className="rounded-sm border bg-secondary px-2 py-1 font-mono text-[13px]">
                      {chat}
                    </code>
                  </Fact>
                  <Fact label="Emote">
                    {emotes.length ? emotes.join(" or ") : <Muted>None</Muted>}
                  </Fact>
                  <Fact label="Last run" className="@max-[36rem]/main:hidden">
                    <LastRun run={lastRuns[command]} />
                  </Fact>
                </dl>
                <CommandButton
                  command={command}
                  availability={getAvailability(command, connection, status)}
                  pending={pending.includes(command)}
                  onRun={onRun}
                  variant={VARIANTS[command]}
                  className="w-full @min-[36rem]/main:col-start-2 @min-[36rem]/main:row-span-2 @min-[36rem]/main:row-start-1 @min-[36rem]/main:w-48 @min-[60rem]/main:col-start-auto @min-[60rem]/main:row-span-1 @min-[60rem]/main:row-start-auto"
                />
              </li>
            );
          })}
        </ul>
      </Card>
    </div>
  );
}

/** The label is visible until the shared column headings take over. */
function Fact({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("flex items-center gap-2 whitespace-nowrap", className)}>
      <dt className="text-muted-foreground @min-[60rem]/main:sr-only">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function Muted({ children }: { children: ReactNode }) {
  return <span className="text-muted-foreground">{children}</span>;
}

function LastRun({ run }: { run?: CommandRun }) {
  if (!run) return <Muted>Not yet</Muted>;
  const Icon = run.ok ? Check : X;
  return (
    <span className="flex items-center gap-1.5 tabular-nums">
      <Icon
        role="img"
        aria-label={run.ok ? "Succeeded at" : "Failed at"}
        className={run.ok ? "size-4 text-primary" : "size-4 text-destructive-text"}
      />
      {formatClock(run.time)}
    </span>
  );
}
