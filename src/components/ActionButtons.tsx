import type { ComponentProps } from "react";

import { CommandButton } from "@/components/CommandButton";
import type { BotCommand, ConnectionState, HubStatus } from "@/lib/bridge/types";
import { getAvailability } from "@/lib/commands";
import { cn } from "@/lib/utils";

interface ActionButtonsProps {
  connection: ConnectionState;
  status: HubStatus | null;
  pending: BotCommand[];
  onRun: (command: BotCommand) => void;
  className?: string;
}

type ButtonStyle = Pick<ComponentProps<typeof CommandButton>, "variant" | "size" | "className">;

const UTILITY: ButtonStyle = {
  variant: "secondary",
  size: "tile",
  className:
    "col-span-2 @min-[42rem]:h-11 @min-[42rem]:min-h-0 @min-[42rem]:flex-row @min-[42rem]:justify-center @min-[42rem]:gap-2 @min-[42rem]:py-0 @min-[42rem]:text-sm",
};

const BUTTONS: [BotCommand, ButtonStyle][] = [
  ["start", { variant: "default", size: "xl", className: "col-span-3 @min-[42rem]:col-span-2" }],
  ["stop", { variant: "destructive", size: "xl", className: "col-span-3 @min-[42rem]:col-span-2" }],
  ["here", { variant: "combo", size: "xl", className: "col-span-6 max-@min-[42rem]:h-12 @min-[42rem]:col-span-2" }],
  ["area", UTILITY],
  ["buff", UTILITY],
  ["show", UTILITY],
];

/** The six Command Center functions. Lays itself out by its container's width, not the window's. */
export function ActionButtons({
  connection,
  status,
  pending,
  onRun,
  className,
}: ActionButtonsProps) {
  return (
    <div
      role="group"
      aria-label="Bot actions"
      className={cn("grid grid-cols-6 gap-2 @min-[42rem]:gap-2.5", className)}
    >
      {BUTTONS.map(([command, style]) => (
        <CommandButton
          key={command}
          command={command}
          availability={getAvailability(command, connection, status)}
          pending={pending.includes(command)}
          onRun={onRun}
          {...style}
        />
      ))}
    </div>
  );
}
